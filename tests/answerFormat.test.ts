import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  compactBigUsd,
  fmtUsdShort,
  roundForDisplay,
  roundNumbersDeep,
  shortenAddresses,
  toPlainAnswer,
} from "@/lib/answerFormat";
import { rankForSolana, relevanceScore } from "@/lib/newsRelevance";
import { concentrationVerdictFor } from "@/lib/tokenAudit";
import { isCoreMint } from "@/lib/coreAssets";

describe("Assistant answer formatting", () => {
  it("rounds numbers for display", () => {
    assert.equal(roundForDisplay(4.51945911754881), 4.52);
    assert.equal(roundForDisplay(89.6103896103896), 89.61);
    assert.equal(roundForDisplay(0.000123456), 0.000123);
    assert.equal(roundForDisplay(0), 0);
  });

  it("rounds every number in nested data and keeps strings", () => {
    const r = roundNumbersDeep({ a: 5.8794163349, b: [1.23456, "x"], c: { d: null } });
    assert.deepEqual(r, { a: 5.88, b: [1.23, "x"], c: { d: null } });
  });

  it("turns the Markdown seen on the Seeker into plain text", () => {
    const raw = [
      "Here is the safety breakdown of your portfolio:",
      "",
      "",
      "* **Portfolio Risk:** Your wallet holds 0 risk holdings (`riskHoldingsCount: 0`) and $0 in long-tail assets (`longTailValueUsd: 0`).",
      "* **Core Asset:** Your only holding is native SOL, valued at $4.51945911754881.",
      "* GT Score is strong at 89.6103896103896.",
      "* **Price Movement:** SOL is up 5.8794163349% over 24 hours, but down -14.51% over 7 days.",
    ].join("\n");
    const out = toPlainAnswer(raw);
    assert.equal(
      out,
      [
        "Here is the safety breakdown of your portfolio:",
        "",
        "• Portfolio Risk: Your wallet holds 0 risk holdings and $0 in long-tail assets.",
        "• Core Asset: Your only holding is native SOL, valued at $4.52.",
        "• GT Score is strong at 89.61.",
        "• Price Movement: SOL is up 5.88% over 24 hours, but down 14.51% over 7 days.",
      ].join("\n")
    );
    assert.ok(!out.includes("*"));
    assert.ok(!out.includes("`"));
  });

  it("adds thousands separators to dollar amounts", () => {
    assert.equal(
      toPlainAnswer("Core assets worth $107055.31 and $51367.2, pool $3885.94, total $16.06B."),
      "Core assets worth $107,055.31 and $51,367.2, pool $3,885.94, total $16.06B."
    );
    assert.equal(toPlainAnswer("Already $2,529.11."), "Already $2,529.11.");
  });

  it("puts the minus sign before the dollar", () => {
    assert.equal(fmtUsdShort(-751.8), "-$751.80");
    assert.equal(fmtUsdShort(2529.11), "$2.53K");
    assert.equal(fmtUsdShort(-2529.11), "-$2.53K");
    assert.equal(fmtUsdShort(-0.0123), "-$0.0123");
    assert.equal(fmtUsdShort(0), "$0.00");
    assert.equal(fmtUsdShort(16_056_390_000), "$16.06B");
  });

  it("shortens millions and billions", () => {
    assert.equal(
      compactBigUsd("liquidity of $16,056,390,000. and $2450000.5 vs $107,055.31"),
      "liquidity of $16.06B. and $2.45M vs $107,055.31"
    );
  });

  it("leaves clean text and addresses alone", () => {
    const clean = "SOL is up 2.5% today.\n• Pool: Blep / SOL";
    assert.equal(toPlainAnswer(clean), clean);
    const addr = "Top holder 5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1 holds 30.59%.";
    assert.equal(toPlainAnswer(addr), addr);
  });
});

describe("Address shortening (screenshots)", () => {
  it("shortens wallet and mint addresses in endpoints", () => {
    assert.equal(
      shortenAddresses("/onchain/wallets/ExH22MBBZ3qg3Qg5A4uNicxLJTt1Cs1gBjjKK8XngFtM/pnl?networks=solana"),
      "/onchain/wallets/ExH2…gFtM/pnl?networks=solana"
    );
    assert.equal(shortenAddresses("/news?page=1"), "/news?page=1");
    assert.equal(shortenAddresses("/coins/wrapped-solana/market_chart"), "/coins/wrapped-solana/market_chart");
  });
});

describe("News ranking for a Solana wallet", () => {
  const item = (title: string, extra: Partial<{ relatedCoinIds: string[]; matchesWallet: boolean }> = {}) => ({
    title,
    relatedCoinIds: [],
    matchesWallet: false,
    ...extra,
  });

  it("puts wallet matches, then Solana news, before the rest and drops non-Latin titles", () => {
    const ranked = rankForSolana(
      [
        item("Bitcoin mining hashprice hits record low"),
        item("数据：12月6日午后至少1850枚中本聪时代BTC发生转移"),
        item("Jupiter launches a new perps market"),
        item("Blip launches zero-fee API for Solana cards", { matchesWallet: true }),
        item("Nvidia earnings beat", {}),
        item("Raydium volume jumps", { relatedCoinIds: ["raydium"] }),
      ],
      10
    ).map((i) => i.title);
    assert.deepEqual(ranked, [
      "Blip launches zero-fee API for Solana cards",
      "Jupiter launches a new perps market",
      "Raydium volume jumps",
      "Bitcoin mining hashprice hits record low",
      "Nvidia earnings beat",
    ]);
  });

  it("does not read 'solid' or 'console' as SOL", () => {
    assert.equal(relevanceScore(item("A solid quarter for consoles")), 0);
  });
});

describe("Token audit concentration verdict", () => {
  it("never calls a core asset a whale risk", () => {
    assert.equal(concentrationVerdictFor(59.52, true), "core-liquidity");
    assert.equal(concentrationVerdictFor(59.52, false), "high-whale-risk");
    assert.equal(concentrationVerdictFor(30, false), "moderate");
    assert.equal(concentrationVerdictFor(10, false), "healthy");
  });

  it("knows native SOL, wSOL, USDC, USDT and JUP as core", () => {
    assert.ok(isCoreMint("11111111111111111111111111111111"));
    assert.ok(isCoreMint("So11111111111111111111111111111111111111112"));
    assert.ok(isCoreMint("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"));
    assert.ok(isCoreMint("Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"));
    assert.ok(isCoreMint("JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN"));
    assert.ok(!isCoreMint("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263")); // BONK
  });
});

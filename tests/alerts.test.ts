import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PREFS,
  isWorthTelling,
  newsAlerts,
  parsePrefs,
  prefsToQuery,
  receivedAlerts,
  solMoveAlert,
  tokenDropAlerts,
  whaleAlerts,
} from "@/lib/alerts";

const NOW = "2026-12-07T14:00:00.000Z";
const ago = (min: number) => new Date(Date.parse(NOW) - min * 60_000).toISOString();

describe("Weather alerts", () => {
  it("keeps only the offered choices in prefs", () => {
    const q = new URLSearchParams("sol=3&tok=7&whale=100000&news=2&rx=0");
    const p = parsePrefs((k) => q.get(k));
    assert.deepEqual(p, { sol: 3, tok: DEFAULT_PREFS.tok, whale: 100000, news: 2, rx: 0 });
    assert.equal(prefsToQuery(p), "sol=3&tok=10&whale=100000&news=2&rx=0");
  });

  it("raises a SOL alert once per step of the threshold", () => {
    assert.equal(solMoveAlert(-4.9, 60, 5, NOW), null);
    const a = solMoveAlert(-6.2, 58.1, 5, NOW)!;
    assert.equal(a.id, "sol:2026-12-07:down:1");
    assert.equal(a.mood, "storm");
    assert.match(a.title, /down 6\.2%/);
    assert.equal(solMoveAlert(-11, 55, 5, NOW)!.id, "sol:2026-12-07:down:2");
    assert.equal(solMoveAlert(-20, 50, 0, NOW), null);
  });

  it("warns about my own tokens that fall, ignoring dust", () => {
    const out = tokenDropAlerts(
      [
        { mint: "A", symbol: "BONK", valueUsd: 14.2, change24h: -12.5 },
        { mint: "B", symbol: "DUST", valueUsd: 0.3, change24h: -50 },
        { mint: "C", symbol: "JUP", valueUsd: 30, change24h: -2 },
      ],
      10,
      NOW
    );
    assert.equal(out.length, 1);
    assert.equal(out[0].title, "BONK is down 13% today");
  });

  it("reports the biggest recent whale trades only", () => {
    const out = whaleAlerts(
      [
        { txHash: "old", kind: "sell", volumeUsd: 900_000, solAmount: 14_000, dex: "Orca", at: ago(180) },
        { txHash: "small", kind: "buy", volumeUsd: 20_000, solAmount: 300, dex: "Orca", at: ago(5) },
        { txHash: "big", kind: "sell", volumeUsd: 86_000, solAmount: 1402, dex: "Orca", at: ago(12) },
      ],
      50_000,
      NOW
    );
    assert.deepEqual(out.map((a) => a.id), ["whale:big"]);
    assert.equal(out[0].title, "Whale sold $86K of SOL");
    assert.equal(out[0].body, "1,402 SOL in one trade on Orca.");
  });

  it("keeps recent Solana news, storms only unless asked for all", () => {
    const items = [
      { title: "Solana DEX exploited, funds drained", url: "https://n/1", source: "X", postedAt: ago(30), relatedCoinIds: [] },
      { title: "Solana partners with a bank", url: "https://n/2", source: "Y", postedAt: ago(60), relatedCoinIds: [] },
      { title: "Bitcoin slides", url: "https://n/3", source: "Z", postedAt: ago(10), relatedCoinIds: ["bitcoin"] },
      { title: "Solana hacked last week", url: "https://n/4", source: "W", postedAt: ago(60 * 20), relatedCoinIds: [] },
    ];
    assert.deepEqual(newsAlerts(items, 1, NOW).map((a) => a.id), ["news:https://n/1"]);
    assert.deepEqual(newsAlerts(items, 2, NOW).map((a) => a.id), ["news:https://n/1", "news:https://n/2"]);
    assert.deepEqual(newsAlerts(items, 0, NOW), []);
  });

  it("tells me about funds received in the last hours", () => {
    const out = receivedAlerts(
      [
        { signature: "s1", amount: "0.5 SOL", from: "2qwdAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA8DHa", at: ago(20) },
        { signature: "s0", amount: "1 SOL", from: null, at: ago(60 * 8) },
        { signature: "dust", amount: "0.00288 SOL", from: null, at: ago(5) },
        { signature: "airdrop", amount: "194 B32o…", from: null, at: ago(5) },
      ],
      1,
      NOW
    );
    assert.equal(out.length, 1);
    assert.equal(out[0].title, "You received 0.5 SOL");
    assert.equal(out[0].body, "From 2qwd…8DHa.");
    assert.equal(isWorthTelling("1,250 BONK"), true);
    assert.equal(isWorthTelling("0.01 SOL"), true);
  });
});

import { sentenceCase } from "@/lib/briefAgent";
describe("AI brief text", () => {
  it("turns Title Case into sentence case and keeps names", () => {
    assert.equal(sentenceCase("Sharp Declines Across Solana Trending Pools"), "Sharp declines across Solana trending pools");
    assert.equal(sentenceCase("Portfolio Anchored in SOL at $4.57 with Strong Health"), "Portfolio anchored in SOL at $4.57 with strong health");
    assert.equal(sentenceCase("SOL is down 6% today"), "SOL is down 6% today");
  });
});

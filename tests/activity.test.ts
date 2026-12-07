import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { describeActivity, withTokenNames, WSOL_MINT, type ActivityTx } from "@/lib/activity";
import { auditSky } from "@/lib/weatherUi";

const ME = "MeWa11et1111111111111111111111111111111111";
const BOB = "4k9PbobXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX9xQr";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sym = (m: string) => (m === WSOL_MINT ? "SOL" : m === USDC ? "USDC" : "???");

function tx(p: Partial<ActivityTx>): ActivityTx {
  return {
    signature: "sig",
    blockTime: 1_700_000_000,
    failed: false,
    accountKeys: [ME, BOB],
    preBalances: [0, 0],
    postBalances: [0, 0],
    fee: 5000,
    preTokenBalances: [],
    postTokenBalances: [],
    ...p,
  };
}

describe("Recent activity", () => {
  it("names native staking moves", () => {
    const STAKE = "Stake11111111111111111111111111111111111111";
    const ACC = "StakeAcct1111111111111111111111111111111111";
    const staked = describeActivity(
      tx({ accountKeys: [ME, ACC, STAKE], preBalances: [3e9, 0, 1], postBalances: [2e9 - 5000, 1e9, 1] }),
      ME,
      sym
    );
    assert.equal(staked.kind, "stake");
    assert.equal(staked.title, "Staked SOL");
    assert.equal(staked.amount, "-1 SOL");
    const unstaked = describeActivity(
      tx({ accountKeys: [ME, ACC, STAKE], preBalances: [2e9, 1e9, 1], postBalances: [2e9 - 5000, 1e9, 1] }),
      ME,
      sym
    );
    assert.equal(unstaked.title, "Unstaked SOL");
  });

  it("reads a SOL payment received, with the sender", () => {
    const a = describeActivity(
      tx({ accountKeys: [BOB, ME], preBalances: [2e9, 1e9], postBalances: [1.5e9 - 5000, 1.5e9] }),
      ME,
      sym
    );
    assert.equal(a.kind, "received");
    assert.equal(a.title, "Received from 4k9P…9xQr");
    assert.equal(a.amount, "+0.5 SOL");
  });

  it("reads a token sent, without counting the fee", () => {
    const a = describeActivity(
      tx({
        preBalances: [1e9, 0],
        postBalances: [1e9 - 5000, 0],
        preTokenBalances: [
          { accountIndex: 2, mint: USDC, owner: ME, uiAmount: 100 },
          { accountIndex: 3, mint: USDC, owner: BOB, uiAmount: 0 },
        ],
        postTokenBalances: [
          { accountIndex: 2, mint: USDC, owner: ME, uiAmount: 75 },
          { accountIndex: 3, mint: USDC, owner: BOB, uiAmount: 25 },
        ],
      }),
      ME,
      sym
    );
    assert.equal(a.kind, "sent");
    assert.equal(a.title, "Sent to 4k9P…9xQr");
    assert.equal(a.amount, "-25 USDC");
  });

  it("reads a swap SOL → USDC", () => {
    const a = describeActivity(
      tx({
        preBalances: [2e9, 0],
        postBalances: [1e9 - 5000, 0],
        preTokenBalances: [],
        postTokenBalances: [{ accountIndex: 2, mint: USDC, owner: ME, uiAmount: 74.2 }],
      }),
      ME,
      sym
    );
    assert.equal(a.kind, "swap");
    assert.equal(a.title, "Swap SOL → USDC");
    assert.equal(a.amount, "+74.2 USDC");
  });

  it("calls a fee-only or failed transaction what it is", () => {
    const fee = tx({ preBalances: [1e9, 0], postBalances: [1e9 - 5000, 0] });
    assert.equal(describeActivity(fee, ME, sym).title, "App interaction");
    assert.equal(describeActivity({ ...fee, failed: true }, ME, sym).title, "Transaction failed");
  });
});

describe("Audit sky", () => {
  const base = { gtScore: 90, liquidityUsd: 42_800_000, coreAsset: false };
  it("gives clear sky to a healthy token", () => {
    assert.equal(auditSky({ ...base, concentrationVerdict: "healthy" }).tone, "clear");
  });
  it("warns about whales or thin liquidity", () => {
    assert.equal(auditSky({ ...base, concentrationVerdict: "high-whale-risk" }).tone, "storm");
    assert.equal(auditSky({ ...base, liquidityUsd: 2_000, concentrationVerdict: "healthy" }).tone, "storm");
  });
  it("shows clouds for moderate concentration or a low score", () => {
    assert.equal(auditSky({ ...base, concentrationVerdict: "moderate" }).tone, "clouds");
    assert.equal(auditSky({ ...base, gtScore: 30, concentrationVerdict: "healthy" }).tone, "clouds");
  });
});

describe("Token names in activity", () => {
  const GRASS = "Grass7B4RdKfBCjTKgSqnXkqjwiGvQyFbuSCUJr3XXjs";
  const FAKE = "GcWRWosocdUrJQ88RW3wTGC5y5EXqNxFUmCPe1LktprZ";
  const short = (m: string) => (m === USDC ? "USDC" : `${m.slice(0, 4)}…`);
  const t = tx({
    postTokenBalances: [
      { accountIndex: 2, mint: GRASS, owner: ME, uiAmount: 5 },
      { accountIndex: 3, mint: FAKE, owner: ME, uiAmount: 1 },
      { accountIndex: 4, mint: USDC, owner: ME, uiAmount: 1 },
    ],
  });

  it("asks only for unknown mints and uses the names it gets", async () => {
    let asked: string[] = [];
    const named = await withTokenNames([t, null], short, async (m) => {
      asked = m;
      return { [GRASS]: "GRASS" };
    });
    assert.deepEqual(asked.sort(), [FAKE, GRASS].sort());
    assert.equal(named(GRASS), "GRASS");
    assert.equal(named(FAKE), "GcWR…");
    assert.equal(named(USDC), "USDC");
  });

  it("keeps the short form when the lookup fails", async () => {
    const named = await withTokenNames([t], short, async () => {
      throw new Error("down");
    });
    assert.equal(named(FAKE), "GcWR…");
  });
});

describe("NFT purchases", () => {
  const NFT = "FH5jvGCCHn4MmEFVjhdvrTXGXi3vKSKWArPeKkMEEt3";
  const names = (m: string) => (m === WSOL_MINT ? "SOL" : m === NFT ? "DealSeeker" : "???");

  it("calls paying SOL for one NFT a purchase", () => {
    const a = describeActivity(
      tx({
        preBalances: [1_000_000_000, 0],
        postBalances: [950_000_000, 50_000_000 - 5000],
        postTokenBalances: [{ accountIndex: 2, mint: NFT, owner: ME, uiAmount: 1, decimals: 0 }],
      }),
      ME,
      names
    );
    assert.equal(a.kind, "buy");
    assert.equal(a.title, "Bought DealSeeker");
    assert.equal(a.amount, "-0.05 SOL");
  });

  it("calls getting SOL for one NFT a sale", () => {
    const a = describeActivity(
      tx({
        preBalances: [1_000_000_000, 0],
        postBalances: [1_200_000_000, 0],
        preTokenBalances: [{ accountIndex: 2, mint: NFT, owner: ME, uiAmount: 1, decimals: 0 }],
        postTokenBalances: [{ accountIndex: 2, mint: NFT, owner: ME, uiAmount: 0, decimals: 0 }],
      }),
      ME,
      names
    );
    assert.equal(a.kind, "sell");
    assert.equal(a.title, "Sold DealSeeker");
  });

  it("keeps a swap when the token has decimals", () => {
    const a = describeActivity(
      tx({
        preBalances: [1_000_000_000, 0],
        postBalances: [950_000_000, 0],
        postTokenBalances: [{ accountIndex: 2, mint: NFT, owner: ME, uiAmount: 1, decimals: 6 }],
      }),
      ME,
      names
    );
    assert.equal(a.kind, "swap");
  });
});

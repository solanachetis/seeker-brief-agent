import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { estimateApr, pickValidators, stakeStatus, type VoteAccountLite } from "@/lib/staking";

const NEVER = "18446744073709551615";
const SOL = 1_000_000_000;

describe("Staking", () => {
  it("tells where a stake account stands this epoch", () => {
    assert.equal(stakeStatus(null, 800), "inactive");
    assert.equal(stakeStatus({ activationEpoch: "800", deactivationEpoch: NEVER }, 800), "activating");
    assert.equal(stakeStatus({ activationEpoch: "799", deactivationEpoch: NEVER }, 800), "active");
    assert.equal(stakeStatus({ activationEpoch: "700", deactivationEpoch: "800" }, 800), "deactivating");
    assert.equal(stakeStatus({ activationEpoch: "700", deactivationEpoch: "799" }, 800), "inactive");
  });

  it("spreads validator inflation over staked SOL, minus commission", () => {
    const base = { validatorInflation: 0.045, totalSupplyLamports: 600, totalActiveStakeLamports: 400 };
    assert.ok(Math.abs(estimateApr({ ...base, commissionPct: 0 }) - 0.0675) < 1e-9);
    assert.ok(Math.abs(estimateApr({ ...base, commissionPct: 10 }) - 0.06075) < 1e-9);
    assert.equal(estimateApr({ ...base, totalActiveStakeLamports: 0, commissionPct: 0 }), 0);
  });

  it("offers named, low-fee, reliable validators outside the 20 largest", () => {
    const mk = (i: number, commission: number, credits: number, stake: number): VoteAccountLite => ({
      votePubkey: `vote${i}`,
      nodePubkey: `node${i}`,
      commission,
      activatedStake: stake * SOL,
      epochCredits: [
        [99, 1000, 0],
        [100, 1000 + credits, 1000],
        [101, 1500 + credits, 1000 + credits],
      ],
    });
    // 20 giants first, then the candidates.
    const votes = Array.from({ length: 20 }, (_, i) => mk(i, 0, 400, 10_000_000 - i));
    votes.push(mk(20, 5, 400, 200_000)); // good
    votes.push(mk(21, 0, 395, 200_000)); // good, slightly fewer credits
    votes.push(mk(22, 8, 400, 200_000)); // fee too high
    votes.push(mk(23, 0, 300, 200_000)); // misses votes
    votes.push(mk(24, 0, 400, 1_000)); // too small
    votes.push(mk(25, 0, 400, 200_000)); // no name
    const names = new Map(
      [0, 20, 21, 22, 23, 24].map((i) => [`node${i}`, { name: `Val ${i}`, iconUrl: null, website: null }])
    );
    const picked = pickValidators(votes, names, 0.07);
    assert.deepEqual(picked.map((v) => v.vote), ["vote20", "vote21"]);
    assert.equal(picked[0].aprPct, 6.65);
    assert.equal(picked[1].uptimePct, 98.8);
  });
});

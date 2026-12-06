import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeSwapGuard, type GuardAudit, type GuardInput } from "@/lib/swapGuard";

const holders = [{}, {}, {}];
const audit = (a: Partial<GuardAudit>): GuardAudit => ({
  gtScore: 80,
  concentrationVerdict: "healthy",
  holders,
  ...a,
});
const guard = (input: Partial<GuardInput>) =>
  computeSwapGuard({ isCore: false, loading: false, audit: null, priceImpactPct: null, ...input });

describe("Swap Guard levels", () => {
  it("core assets skip the audit", () => {
    const r = guard({ isCore: true, audit: null, priceImpactPct: 50 });
    assert.equal(r.level, "core");
    assert.equal(r.requiresAck, false);
  });

  it("is loading while the audit runs", () => {
    const r = guard({ loading: true });
    assert.equal(r.level, "loading");
    assert.equal(r.requiresAck, false);
  });

  it("is safe for a healthy, well-scored token with a small price impact", () => {
    const r = guard({ audit: audit({}), priceImpactPct: 0.5 });
    assert.equal(r.level, "safe");
    assert.equal(r.requiresAck, false);
  });

  it("is high on whale concentration, a low GT Score or a big price impact", () => {
    assert.equal(guard({ audit: audit({ concentrationVerdict: "high-whale-risk" }) }).level, "high");
    assert.equal(guard({ audit: audit({ gtScore: 34.9 }) }).level, "high");
    assert.equal(guard({ audit: audit({}), priceImpactPct: 5.1 }).level, "high");
    assert.equal(guard({ audit: audit({}), priceImpactPct: -7 }).level, "high");
  });

  it("is warn on moderate concentration, a middling GT Score or a medium impact", () => {
    assert.equal(guard({ audit: audit({ concentrationVerdict: "moderate" }) }).level, "warn");
    assert.equal(guard({ audit: audit({ gtScore: 50 }) }).level, "warn");
    assert.equal(guard({ audit: audit({}), priceImpactPct: 3 }).level, "warn");
  });

  it("is warn when CoinGecko gave a GT Score but no holders (concentration unknown)", () => {
    const r = guard({ audit: audit({ holders: [], gtScore: 90 }) });
    assert.equal(r.level, "warn");
    assert.equal(r.holdersKnown, false);
    assert.equal(r.auditHasData, true);
  });

  it("uses the exact thresholds: 35 and 60 for GT Score, 2% and 5% for impact", () => {
    assert.equal(guard({ audit: audit({ gtScore: 35 }) }).level, "warn");
    assert.equal(guard({ audit: audit({ gtScore: 60 }) }).level, "safe");
    assert.equal(guard({ audit: audit({}), priceImpactPct: 2 }).level, "safe");
    assert.equal(guard({ audit: audit({}), priceImpactPct: 5 }).level, "warn");
  });
});

describe("Swap Guard never calls an unchecked token safe", () => {
  it("is unverified when the audit failed", () => {
    const r = guard({ audit: null });
    assert.equal(r.level, "unverified");
    assert.equal(r.requiresAck, true);
  });

  it("is unverified when CoinGecko answered with no data at all", () => {
    // The route answers 200 with empty holders and a null GT Score; the empty
    // holder list also yields a "healthy" verdict that must not be trusted.
    const r = guard({ audit: audit({ holders: [], gtScore: null, concentrationVerdict: "healthy" }) });
    assert.equal(r.level, "unverified");
    assert.equal(r.auditHasData, false);
    assert.equal(r.requiresAck, true);
  });

  it("ignores a whale verdict computed from an empty holder list", () => {
    const r = guard({ audit: audit({ holders: [], gtScore: null, concentrationVerdict: "high-whale-risk" }) });
    assert.equal(r.level, "unverified");
  });

  it("is high (with confirmation) when there is no audit but a big price impact", () => {
    const r = guard({ audit: null, priceImpactPct: 8 });
    assert.equal(r.level, "high");
    assert.equal(r.requiresAck, true);
  });
});

describe("Swap Guard confirmation", () => {
  it("is required only for high and unverified", () => {
    const cases: Array<[Partial<GuardInput>, boolean]> = [
      [{ isCore: true }, false],
      [{ loading: true }, false],
      [{ audit: audit({}) }, false],
      [{ audit: audit({ gtScore: 50 }) }, false],
      [{ audit: audit({ gtScore: 10 }) }, true],
      [{ audit: null }, true],
    ];
    for (const [input, expected] of cases) {
      assert.equal(guard(input).requiresAck, expected, JSON.stringify(input));
    }
  });
});

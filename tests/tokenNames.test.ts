import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cleanSymbol, isReservedSymbol } from "@/lib/tokenNames";

describe("cleanSymbol", () => {
  it("keeps normal tickers", () => {
    assert.equal(cleanSymbol("BONK"), "BONK");
    assert.equal(cleanSymbol("$WIF"), "$WIF");
    assert.equal(cleanSymbol("JitoSOL"), "JitoSOL");
  });
  it("strips links and long scam names", () => {
    assert.equal(cleanSymbol("claim-at scam.com"), "claim-atsc");
    assert.equal(cleanSymbol("www.x/y"), "wwwxy");
  });
  it("rejects empty or non-string values", () => {
    assert.equal(cleanSymbol("  "), null);
    assert.equal(cleanSymbol("🚀🚀"), null);
    assert.equal(cleanSymbol(undefined), null);
  });
});

describe("isReservedSymbol", () => {
  it("flags copies of famous tickers", () => {
    assert.equal(isReservedSymbol("USDC"), true);
    assert.equal(isReservedSymbol("usdc"), true);
    assert.equal(isReservedSymbol("$SOL"), true);
    assert.equal(isReservedSymbol("GRASS"), false);
  });
});

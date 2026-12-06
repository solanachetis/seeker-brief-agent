import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseSolanaQrPayload } from "@/lib/qrPayload";

const ADDR = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

describe("parseSolanaQrPayload", () => {
  it("reads a bare base58 address", () => {
    assert.deepEqual(parseSolanaQrPayload(ADDR), { recipient: ADDR, fromUri: false });
    assert.deepEqual(parseSolanaQrPayload(`  ${USDC}\n`), { recipient: USDC, fromUri: false });
  });

  it("reads a .skr Seeker ID in any case", () => {
    assert.deepEqual(parseSolanaQrPayload("alice.skr"), { recipient: "alice.skr", fromUri: false });
    assert.deepEqual(parseSolanaQrPayload("Bob-42.SKR"), { recipient: "Bob-42.SKR", fromUri: false });
  });

  it("reads a Solana Pay link with an amount", () => {
    assert.deepEqual(parseSolanaQrPayload(`solana:${ADDR}?amount=1.5&label=Coffee`), {
      recipient: ADDR,
      amount: "1.5",
      fromUri: true,
    });
  });

  it("reads a Solana Pay link without an amount, whatever the scheme case", () => {
    assert.deepEqual(parseSolanaQrPayload(`SOLANA:${ADDR}`), {
      recipient: ADDR,
      amount: undefined,
      fromUri: true,
    });
  });

  it("drops an amount that is not a plain decimal", () => {
    for (const bad of ["1e5", "-1", "abc", "1,5", ""]) {
      const r = parseSolanaQrPayload(`solana:${ADDR}?amount=${bad}`);
      assert.equal(r?.amount, undefined, `amount "${bad}" should be ignored`);
      assert.equal(r?.recipient, ADDR);
    }
  });

  it("rejects empty and non-Solana payloads", () => {
    for (const bad of [
      "",
      "   ",
      "solana:",
      "solana:?amount=1",
      "hello world",
      "https://example.com",
      "0xAbC0000000000000000000000000000000000000", // EVM address
      `${ADDR.slice(0, 20)}0OIl${ADDR.slice(24)}`, // 0 O I l are not base58
      "abc", // too short for an address
      "a".repeat(45), // too long for an address
      "alice.sol",
    ]) {
      assert.equal(parseSolanaQrPayload(bad), null, `expected null for "${bad}"`);
    }
  });
});

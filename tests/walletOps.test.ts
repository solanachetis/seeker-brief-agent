import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PublicKey, SystemProgram } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import {
  SOL_MINT,
  isMintAccountData,
  maxSpendableRaw,
  normalizeSignature,
  rawToDecimalString,
  toRawAmount,
  type WalletToken,
} from "@/lib/walletOps";

function token(partial: Partial<WalletToken>): WalletToken {
  return {
    mint: SOL_MINT,
    isNative: true,
    programId: null,
    decimals: 9,
    amountRaw: BigInt(0),
    uiAmount: 0,
    symbol: "SOL",
    name: "Solana",
    priceUsd: null,
    ...partial,
  };
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
function base58Decode(s: string): Uint8Array {
  let n = BigInt(0);
  for (const c of s) {
    const i = B58.indexOf(c);
    assert.ok(i >= 0, `invalid base58 char ${c}`);
    n = n * BigInt(58) + BigInt(i);
  }
  const bytes: number[] = [];
  while (n > BigInt(0)) {
    bytes.unshift(Number(n % BigInt(256)));
    n /= BigInt(256);
  }
  for (const c of s) {
    if (c !== "1") break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

describe("toRawAmount", () => {
  it("converts decimals without float rounding", () => {
    assert.equal(toRawAmount("1.5", 9), BigInt(1_500_000_000));
    assert.equal(toRawAmount("0.000001", 6), BigInt(1));
    assert.equal(toRawAmount("0.1", 9), BigInt(100_000_000));
  });
  it("accepts a comma and surrounding spaces", () => {
    assert.equal(toRawAmount(" 1,5 ", 6), BigInt(1_500_000));
    assert.equal(toRawAmount("2", 0), BigInt(2));
  });
  it("rejects zero, too many decimals and anything that is not a plain number", () => {
    for (const bad of ["0", "0.000", "", "abc", "1e3", ".5", "1.", "-1", "1.2.3"]) {
      assert.equal(toRawAmount(bad, 6), null, `expected null for "${bad}"`);
    }
    assert.equal(toRawAmount("1.1234567", 6), null);
  });
});

describe("rawToDecimalString", () => {
  it("prints exact decimals, never exponent notation", () => {
    assert.equal(rawToDecimalString(BigInt(1_500_000_000), 9), "1.5");
    assert.equal(rawToDecimalString(BigInt(5), 9), "0.000000005");
    assert.equal(rawToDecimalString(BigInt(1_000_000), 6), "1");
    assert.equal(rawToDecimalString(BigInt(100), 0), "100");
    assert.equal(rawToDecimalString(BigInt(0), 6), "0");
  });
  it("round-trips with toRawAmount", () => {
    for (const v of ["1.5", "0.000001", "123456.789", "42"]) {
      assert.equal(rawToDecimalString(toRawAmount(v, 6)!, 6), v);
    }
  });
});

describe("maxSpendableRaw", () => {
  it("keeps 0.005 SOL for fees on native SOL", () => {
    assert.equal(maxSpendableRaw(token({ amountRaw: BigInt(1_000_000_000) })), BigInt(995_000_000));
  });
  it("never goes below zero", () => {
    assert.equal(maxSpendableRaw(token({ amountRaw: BigInt(1_000_000) })), BigInt(0));
    assert.equal(maxSpendableRaw(token({ amountRaw: BigInt(5_000_000) })), BigInt(0));
  });
  it("lets SPL tokens be spent in full", () => {
    const usdc = token({ isNative: false, mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6, amountRaw: BigInt(12_345) });
    assert.equal(maxSpendableRaw(usdc), BigInt(12_345));
  });
});

describe("normalizeSignature", () => {
  const sigBytes = Uint8Array.from({ length: 64 }, (_, i) => (i * 37 + 11) % 256);
  const base64 = Buffer.from(sigBytes).toString("base64");

  it("turns a Mobile Wallet Adapter base64 signature into base58", () => {
    const out = normalizeSignature(base64);
    assert.match(out, /^[1-9A-HJ-NP-Za-km-z]{80,90}$/);
    assert.deepEqual(base58Decode(out), sigBytes);
  });
  it("keeps leading zero bytes as leading 1s", () => {
    const withZeros = Uint8Array.from({ length: 64 }, (_, i) => (i < 2 ? 0 : i));
    const out = normalizeSignature(Buffer.from(withZeros).toString("base64"));
    assert.ok(out.startsWith("11"));
    assert.deepEqual(base58Decode(out), withZeros);
  });
  it("leaves a base58 signature untouched", () => {
    const b58 = normalizeSignature(base64);
    assert.equal(normalizeSignature(b58), b58);
  });
  it("returns anything else as is", () => {
    assert.equal(normalizeSignature("not-a-signature"), "not-a-signature");
    assert.equal(normalizeSignature(Buffer.from("short").toString("base64")), Buffer.from("short").toString("base64"));
  });
});

describe("isMintAccountData (scan: token mint or not)", () => {
  const bytes = (len: number, typeByte?: number) => {
    const d = new Uint8Array(len);
    if (typeByte !== undefined) d[165] = typeByte;
    return d;
  };

  it("recognises an 82-byte SPL Token mint", () => {
    assert.equal(isMintAccountData(TOKEN_PROGRAM_ID, bytes(82)), true);
  });
  it("recognises a Token-2022 mint, with or without extensions", () => {
    assert.equal(isMintAccountData(TOKEN_2022_PROGRAM_ID, bytes(82)), true);
    assert.equal(isMintAccountData(TOKEN_2022_PROGRAM_ID, bytes(234, 1)), true);
  });
  it("rejects token accounts, which the token programs also own", () => {
    assert.equal(isMintAccountData(TOKEN_PROGRAM_ID, bytes(165)), false);
    assert.equal(isMintAccountData(TOKEN_2022_PROGRAM_ID, bytes(165)), false);
    assert.equal(isMintAccountData(TOKEN_2022_PROGRAM_ID, bytes(170, 2)), false);
  });
  it("rejects a legacy account longer than 82 bytes even if byte 165 says Mint", () => {
    assert.equal(isMintAccountData(TOKEN_PROGRAM_ID, bytes(234, 1)), false);
  });
  it("rejects accounts owned by any other program (wallets, programs)", () => {
    assert.equal(isMintAccountData(SystemProgram.programId, bytes(82)), false);
    assert.equal(isMintAccountData(new PublicKey(SOL_MINT), bytes(82)), false);
  });
});

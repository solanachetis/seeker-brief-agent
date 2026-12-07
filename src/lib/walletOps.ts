"use client";

import {
  Connection,
  PublicKey,
  SystemProgram,
  Transaction,
  LAMPORTS_PER_SOL,
} from "@solana/web3.js";
import {
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction,
  createTransferCheckedInstruction,
} from "@solana/spl-token";

export const SOL_MINT = "So11111111111111111111111111111111111111112";

export interface WalletToken {
  mint: string; // SOL_MINT for native SOL
  isNative: boolean;
  programId: string | null;
  decimals: number;
  amountRaw: bigint;
  uiAmount: number;
  symbol: string;
  name: string;
  priceUsd: number | null;
}

export interface KnownTokenMeta {
  symbol: string;
  name: string;
  priceUsd: number | null;
}

/** Popular output tokens offered in the Swap picker. */
/** Liquid staking token: SOL that keeps earning staking rewards, any amount. */
export const JITOSOL_MINT = "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn";

export const POPULAR_TOKENS: Array<{ mint: string; symbol: string; name: string }> = [
  { mint: SOL_MINT, symbol: "SOL", name: "Solana" },
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin" },
  { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether USD" },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter" },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk" },
  { mint: JITOSOL_MINT, symbol: "JitoSOL", name: "Jito Staked SOL" },
];

/** Keep a small SOL reserve so the wallet can always pay fees and rent. */
export const SOL_FEE_RESERVE = 0.005;
const SOL_FEE_RESERVE_LAMPORTS = BigInt(5_000_000);

/** Largest amount (raw units) the user may send or swap from this token. */
export function maxSpendableRaw(token: WalletToken): bigint {
  if (!token.isNative) return token.amountRaw;
  const left = token.amountRaw - SOL_FEE_RESERVE_LAMPORTS;
  return left > BigInt(0) ? left : BigInt(0);
}

/** Exact decimal string for raw units (never exponent notation). */
export function rawToDecimalString(raw: bigint, decimals: number): string {
  const s = raw.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return s;
  const whole = s.slice(0, s.length - decimals);
  const frac = s.slice(s.length - decimals).replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : whole;
}

/** Converts a user-typed decimal string to raw base units without float rounding. */
export function toRawAmount(input: string, decimals: number): bigint | null {
  const v = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(v)) return null;
  const [whole, frac = ""] = v.split(".");
  if (frac.length > decimals) return null;
  const raw = BigInt(whole + frac.padEnd(decimals, "0"));
  return raw > BigInt(0) ? raw : null;
}

export function fromRawAmount(raw: bigint | string, decimals: number): number {
  const big = typeof raw === "string" ? BigInt(raw) : raw;
  return Number(big) / 10 ** decimals;
}

export function formatAmount(v: number, maxDecimals = 6): string {
  if (!Number.isFinite(v)) return "0";
  if (v === 0) return "0";
  if (Math.abs(v) >= 1000) return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (Math.abs(v) >= 1) return v.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return v.toLocaleString("en-US", { maximumFractionDigits: maxDecimals });
}

type ParsedAccounts = Awaited<
  ReturnType<Connection["getParsedTokenAccountsByOwner"]>
>["value"];

type ParsedTokenInfo = {
  mint: string;
  tokenAmount: { amount: string; decimals: number; uiAmount: number | null };
};

/** Reads native SOL + every non-empty SPL / Token-2022 balance of the wallet. */
export async function fetchWalletTokens(
  connection: Connection,
  owner: PublicKey,
  known: Map<string, KnownTokenMeta>
): Promise<WalletToken[]> {
  const [lamports, legacy, t22] = await Promise.all([
    connection.getBalance(owner, "confirmed"),
    connection.getParsedTokenAccountsByOwner(owner, { programId: TOKEN_PROGRAM_ID }),
    connection
      .getParsedTokenAccountsByOwner(owner, { programId: TOKEN_2022_PROGRAM_ID })
      .catch(() => ({ value: [] as ParsedAccounts })),
  ]);

  const solMeta = known.get(SOL_MINT);
  const tokens: WalletToken[] = [
    {
      mint: SOL_MINT,
      isNative: true,
      programId: null,
      decimals: 9,
      amountRaw: BigInt(lamports),
      uiAmount: lamports / LAMPORTS_PER_SOL,
      symbol: "SOL",
      name: "Solana",
      priceUsd: solMeta?.priceUsd ?? null,
    },
  ];

  const add = (accounts: ParsedAccounts, programId: PublicKey) => {
    for (const acc of accounts) {
      const info = (acc.account.data as { parsed?: { info?: ParsedTokenInfo } }).parsed
        ?.info;
      if (!info) continue;
      const raw = BigInt(info.tokenAmount.amount);
      if (raw === BigInt(0)) continue;
      const meta = known.get(info.mint);
      tokens.push({
        mint: info.mint,
        isNative: false,
        programId: programId.toBase58(),
        decimals: info.tokenAmount.decimals,
        amountRaw: raw,
        uiAmount: fromRawAmount(raw, info.tokenAmount.decimals),
        symbol: meta?.symbol || `${info.mint.slice(0, 4)}…`,
        name: meta?.name || "Unknown token",
        priceUsd: meta?.priceUsd ?? null,
      });
    }
  };
  add(legacy.value, TOKEN_PROGRAM_ID);
  add(t22.value, TOKEN_2022_PROGRAM_ID);

  // Known/priced tokens first, then by USD value, then by amount.
  return [
    tokens[0],
    ...tokens
      .slice(1)
      .sort((a, b) => {
        const av = a.priceUsd != null ? a.uiAmount * a.priceUsd : -1;
        const bv = b.priceUsd != null ? b.uiAmount * b.priceUsd : -1;
        return bv - av || b.uiAmount - a.uiAmount;
      }),
  ];
}

/** Builds an unsigned SOL or SPL transfer; the device wallet signs it. */
export async function buildSendTransaction(
  connection: Connection,
  from: PublicKey,
  to: PublicKey,
  token: WalletToken,
  amountRaw: bigint
): Promise<Transaction> {
  const tx = new Transaction();
  if (token.isNative) {
    tx.add(
      SystemProgram.transfer({
        fromPubkey: from,
        toPubkey: to,
        lamports: amountRaw,
      })
    );
  } else {
    const programId = new PublicKey(token.programId ?? TOKEN_PROGRAM_ID);
    const mint = new PublicKey(token.mint);
    const fromAta = getAssociatedTokenAddressSync(mint, from, true, programId);
    const toAta = getAssociatedTokenAddressSync(mint, to, true, programId);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(from, toAta, to, mint, programId),
      createTransferCheckedInstruction(
        fromAta,
        mint,
        toAta,
        from,
        amountRaw,
        token.decimals,
        [],
        programId
      )
    );
  }
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed");
  tx.recentBlockhash = blockhash;
  tx.lastValidBlockHeight = lastValidBlockHeight;
  tx.feePayer = from;
  return tx;
}

/**
 * Wallet adapters do not all encode the returned signature the same way: the
 * Mobile Wallet Adapter (@solana-mobile/wallet-adapter-mobile 2.x) returns it
 * in base64, Wallet Standard adapters in base58. RPC and explorers need base58.
 */
export function normalizeSignature(sig: string): string {
  // A 64-byte base58 signature is 86-88 chars from the base58 alphabet only.
  if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(sig)) return sig;
  try {
    const bytes = base64ToBytes(sig);
    if (bytes.length === 64) return base58Encode(bytes);
  } catch {
    // not base64 either: return as is
  }
  return sig;
}

const B58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58Encode(bytes: Uint8Array): string {
  let n = BigInt(0);
  for (const b of bytes) n = (n << BigInt(8)) + BigInt(b);
  let out = "";
  const base = BigInt(58);
  while (n > BigInt(0)) {
    out = B58_ALPHABET[Number(n % base)] + out;
    n /= base;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

/** Polls signature status (no websocket needed through the RPC relay). */
export async function waitForConfirmation(
  connection: Connection,
  signature: string,
  timeoutMs = 60_000
): Promise<"confirmed" | "failed" | "timeout"> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const { value } = await connection.getSignatureStatuses([signature]);
      const s = value[0];
      if (s?.err) return "failed";
      if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") {
        return "confirmed";
      }
    } catch {
      // Transient RPC/relay error (e.g. 429): keep polling until the timeout.
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return "timeout";
}

/**
 * Checks that a Send can succeed before the wallet is opened. Blocks sending
 * to a token account (funds would be locked forever in an ATA owned by that
 * token account) and explains the SOL needed for rent and fees.
 */
export async function checkSendRecipient(
  connection: Connection,
  from: PublicKey,
  to: PublicKey,
  token: WalletToken,
  amountRaw: bigint,
  solBalanceRaw: bigint
): Promise<{ error: string | null; warning: string | null }> {
  const toInfo = await connection.getAccountInfo(to, "confirmed");
  if (
    toInfo &&
    (toInfo.owner.equals(TOKEN_PROGRAM_ID) || toInfo.owner.equals(TOKEN_2022_PROGRAM_ID))
  ) {
    return {
      error:
        "This is a token account or token mint, not a wallet address. Ask the recipient for their wallet address.",
      warning: null,
    };
  }
  const warning = PublicKey.isOnCurve(to.toBytes())
    ? null
    : "This address is a program-derived account (no private key), e.g. a multisig vault. Only continue if you are sure.";

  const feeLamports = BigInt(10_000);
  if (token.isNative) {
    if (!toInfo) {
      const rent = BigInt(await connection.getMinimumBalanceForRentExemption(0, "confirmed"));
      if (amountRaw < rent) {
        return {
          error: `This address is new on Solana: send at least ${rawToDecimalString(rent, 9)} SOL.`,
          warning,
        };
      }
    }
    return { error: null, warning };
  }

  const programId = new PublicKey(token.programId ?? TOKEN_PROGRAM_ID);
  const toAta = getAssociatedTokenAddressSync(new PublicKey(token.mint), to, true, programId);
  const ataInfo = await connection.getAccountInfo(toAta, "confirmed");
  let needed = feeLamports;
  if (!ataInfo) {
    const size = programId.equals(TOKEN_2022_PROGRAM_ID) ? 170 : 165;
    needed += BigInt(await connection.getMinimumBalanceForRentExemption(size, "confirmed"));
  }
  if (solBalanceRaw < needed) {
    return {
      error: `Not enough SOL for fees${ataInfo ? "" : " and the recipient's token account"}: ${rawToDecimalString(needed, 9)} SOL needed.`,
      warning,
    };
  }
  return { error: null, warning };
}

/**
 * True when the address is an SPL Token / Token-2022 mint, and false for a wallet,
 * a token account or an unknown address. A token account (165 bytes) is also owned
 * by the token program, so the owner check alone is not enough:
 * - a mint without extensions is exactly 82 bytes;
 * - a Token-2022 mint with extensions stores its account type at byte 165 (1 = Mint, 2 = Account).
 */
export function isMintAccountData(owner: PublicKey, data: Uint8Array): boolean {
  const isLegacy = owner.equals(TOKEN_PROGRAM_ID);
  const isToken2022 = owner.equals(TOKEN_2022_PROGRAM_ID);
  if (!isLegacy && !isToken2022) return false;
  if (data.length === 82) return true;
  return isToken2022 && data.length > 165 && data[165] === 1;
}

export async function isTokenMint(connection: Connection, address: string): Promise<boolean> {
  const info = await connection.getAccountInfo(new PublicKey(address), "confirmed");
  return info ? isMintAccountData(info.owner, info.data) : false;
}

/** Reads a mint's decimals (for showing Swap output amounts). */
export async function fetchMintDecimals(
  connection: Connection,
  mint: string
): Promise<number | null> {
  if (mint === SOL_MINT) return 9;
  const info = await connection.getParsedAccountInfo(new PublicKey(mint));
  const parsed = (info.value?.data as { parsed?: { info?: { decimals?: number } } })?.parsed;
  return typeof parsed?.info?.decimals === "number" ? parsed.info.decimals : null;
}

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function explorerTxUrl(signature: string): string {
  return `https://orbmarkets.io/tx/${signature}`;
}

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
export const POPULAR_TOKENS: Array<{ mint: string; symbol: string; name: string }> = [
  { mint: SOL_MINT, symbol: "SOL", name: "Solana" },
  { mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", symbol: "USDC", name: "USD Coin" },
  { mint: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", symbol: "USDT", name: "Tether USD" },
  { mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", symbol: "JUP", name: "Jupiter" },
  { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", name: "Bonk" },
];

/** Keep a small SOL reserve so the wallet can always pay fees and rent. */
export const SOL_FEE_RESERVE = 0.005;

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

/** Polls signature status (no websocket needed through the RPC relay). */
export async function waitForConfirmation(
  connection: Connection,
  signature: string,
  timeoutMs = 60_000
): Promise<"confirmed" | "failed" | "timeout"> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const { value } = await connection.getSignatureStatuses([signature]);
    const s = value[0];
    if (s?.err) return "failed";
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") {
      return "confirmed";
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  return "timeout";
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

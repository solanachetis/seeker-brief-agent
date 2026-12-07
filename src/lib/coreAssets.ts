/** Wrapped SOL mint (native SOL is audited through it). */
export const WSOL_MINT = "So11111111111111111111111111111111111111112";

/** Address CoinGecko uses for native SOL in wallet balances. */
export const SOL_NATIVE_PLACEHOLDER = "11111111111111111111111111111111";

/**
 * Core liquid Solana assets. Their largest holders are DEX pools, bridges and
 * exchange custody, so a "top holders" share says nothing about whale risk.
 */
export const CORE_VERIFIED_MINTS: ReadonlySet<string> = new Set([
  WSOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
  // JitoSOL: liquid staked SOL the app offers for staking; held mostly by
  // pools and protocols, so its GT Score and top holders mislead like SOL's.
  "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn",
]);

export function isCoreMint(mint: string): boolean {
  const m = mint.trim();
  return m === SOL_NATIVE_PLACEHOLDER || CORE_VERIFIED_MINTS.has(m);
}

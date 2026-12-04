const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Returns the Solana RPC endpoint. SOLANA_RPC_URL may be a full URL, or just a
 * Helius API key (UUID), which is expanded to the Helius mainnet endpoint.
 */
export function getSolanaRpcUrl(): string {
  const raw = process.env.SOLANA_RPC_URL?.trim();
  if (!raw) return PUBLIC_RPC;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (UUID_RE.test(raw)) {
    return `https://mainnet.helius-rpc.com/?api-key=${raw}`;
  }
  return PUBLIC_RPC;
}

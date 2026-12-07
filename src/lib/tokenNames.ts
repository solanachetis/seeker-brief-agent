import { getSolanaRpcUrl } from "./solanaRpc";

/**
 * Token symbols come from on-chain metadata that anyone can write, so only a
 * short ticker-like string is kept: letters, digits and $ _ -, at most 10.
 * No dots or slashes, so a scam token cannot pass a link off as its name.
 */
export function cleanSymbol(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.normalize("NFKC").replace(/[^A-Za-z0-9$_-]/g, "").slice(0, 10);
  return s.length > 0 ? s : null;
}

/**
 * Tickers scam tokens like to copy. A token using one of them is only named if
 * Jupiter has verified it; otherwise it keeps its short address, so a fake
 * "USDC" never reads as the real thing.
 */
const RESERVED = new Set(
  ["SOL", "WSOL", "USDC", "USDT", "PYUSD", "USDG", "JUP", "BONK", "WIF", "JITOSOL", "MSOL", "BSOL", "SKR", "BTC", "WBTC", "CBBTC", "ETH", "WETH", "RAY", "ORCA"]
);

export function isReservedSymbol(sym: string): boolean {
  return RESERVED.has(sym.replace(/^\$/, "").toUpperCase());
}

interface DasAssetLite {
  id?: string;
  content?: { metadata?: { symbol?: string; name?: string } };
  token_info?: { symbol?: string };
}

/** Jupiter's token list knows fungible tokens (the DAS index here only has NFTs). */
async function fromJupiter(mints: string[]): Promise<Record<string, string>> {
  const res = await fetch(`https://lite-api.jup.ag/tokens/v2/search?query=${mints.join(",")}`, {
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`jupiter tokens: HTTP ${res.status}`);
  const list = (await res.json()) as { id?: string; symbol?: string; isVerified?: boolean | null }[];
  const wanted = new Set(mints);
  const out: Record<string, string> = {};
  for (const t of Array.isArray(list) ? list : []) {
    const sym = cleanSymbol(t.symbol);
    if (!t.id || !wanted.has(t.id) || !sym) continue;
    if (isReservedSymbol(sym) && t.isVerified !== true) continue;
    out[t.id] = sym;
  }
  return out;
}

/** NFTs and anything else with Metaplex metadata. */
async function fromDas(mints: string[]): Promise<Record<string, string>> {
  const res = await fetch(getSolanaRpcUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetBatch", params: { ids: mints } }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`getAssetBatch: HTTP ${res.status}`);
  const json = (await res.json()) as { result?: (DasAssetLite | null)[]; error?: { message?: string } };
  if (json.error || !Array.isArray(json.result)) throw new Error(json.error?.message ?? "DAS unavailable");
  const out: Record<string, string> = {};
  for (const a of json.result) {
    if (!a?.id) continue;
    const sym =
      cleanSymbol(a.token_info?.symbol) ?? cleanSymbol(a.content?.metadata?.symbol) ?? cleanSymbol(a.content?.metadata?.name);
    if (sym && !isReservedSymbol(sym)) out[a.id] = sym;
  }
  return out;
}

/** mint → symbol: Jupiter first, then DAS for what is left. Unknown mints are left out. */
export async function getTokenSymbols(mints: string[]): Promise<Record<string, string>> {
  if (mints.length === 0) return {};
  const jup = await fromJupiter(mints).catch(() => ({} as Record<string, string>));
  const rest = mints.filter((m) => !jup[m]);
  if (rest.length === 0) return jup;
  const das = await fromDas(rest).catch((err) => {
    if (Object.keys(jup).length === 0) throw err;
    return {} as Record<string, string>;
  });
  return { ...jup, ...das };
}

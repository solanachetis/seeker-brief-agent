/**
 * Collectibles (NFTs) held by a wallet, read with the DAS API of the Helius
 * RPC. Scam airdrops are set apart instead of shown next to real NFTs.
 */
import { getSolanaRpcUrl } from "./solanaRpc";

export interface Collectible {
  id: string;
  name: string;
  collection: string | null;
  image: string | null;
  description: string | null;
  compressed: boolean;
  /** NFT standard as DAS names it (V1_NFT, ProgrammableNFT, MplCoreAsset…). */
  kind: string;
  spam: boolean;
}

export interface DasAsset {
  id?: string;
  interface?: string;
  burnt?: boolean;
  content?: {
    metadata?: { name?: string; description?: string };
    links?: { image?: string };
    files?: Array<{ uri?: string; cdn_uri?: string; mime?: string }>;
  };
  grouping?: Array<{
    group_key?: string;
    group_value?: string;
    collection_metadata?: { name?: string };
  }>;
  compression?: { compressed?: boolean };
}

const FUNGIBLE = new Set(["FungibleToken", "FungibleAsset"]);
// Airdropped scams lure people to a site: links, "claim", rewards, prices.
const SPAM_RE =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|xyz|app|net|org|fun|site|online|top|pro|gg|me|cc|vip|lol)\b|\bclaim|\bairdrop|\breward|\bvoucher|\bgiveaway|\bvisit\b|\bredeem|\bfree\b|\$\s?\d|\d+\s?(sol|usdc)\b|✅|🎁)/i;

// Invisible characters split words ("J\u200bU\u200bP") to fake a brand and dodge filters.
const INVISIBLE_RE = /[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g;

function httpsOnly(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

function clip(s: unknown, max: number): string | null {
  if (typeof s !== "string") return null;
  const t = s.replace(INVISIBLE_RE, "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

/**
 * Likely an unsolicited airdrop: bait in its name (or in its text when it has
 * no collection), or a compressed NFT. Compressed NFTs cost almost nothing to
 * mint, so mass airdrops use them, and the sender can create its own
 * "verified" collection, so a collection proves nothing there.
 */
export function isLikelySpam(a: { name: string; description: string | null; collection: string | null; compressed: boolean }): boolean {
  if (SPAM_RE.test(a.name)) return true;
  // Real collections often link their site in the description: only judge it without one.
  if (!a.collection && SPAM_RE.test(a.description ?? "")) return true;
  return a.compressed;
}

export function toCollectible(item: DasAsset): Collectible | null {
  if (!item.id || item.burnt || (item.interface && FUNGIBLE.has(item.interface))) return null;
  const meta = item.content?.metadata ?? {};
  const file = item.content?.files?.find((f) => !f.mime || f.mime.startsWith("image/")) ?? item.content?.files?.[0];
  // Prefer the RPC's image CDN: one known host, resized, no SVG scripts.
  const image = httpsOnly(file?.cdn_uri) ?? httpsOnly(item.content?.links?.image) ?? httpsOnly(file?.uri);
  const group = item.grouping?.find((g) => g.group_key === "collection");
  const disguised = INVISIBLE_RE.test(`${meta.name ?? ""}${group?.collection_metadata?.name ?? ""}`);
  INVISIBLE_RE.lastIndex = 0;
  const collection = clip(group?.collection_metadata?.name, 60);
  const name = clip(meta.name, 60) ?? collection ?? `${item.id.slice(0, 4)}…${item.id.slice(-4)}`;
  const description = clip(meta.description, 400);
  const compressed = Boolean(item.compression?.compressed);
  return {
    id: item.id,
    name,
    collection,
    image,
    description,
    compressed,
    kind: item.interface ?? "NFT",
    spam: disguised || isLikelySpam({ name, description, collection, compressed }),
  };
}

export async function getCollectibles(owner: string): Promise<{ items: Collectible[]; total: number }> {
  const res = await fetch(getSolanaRpcUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getAssetsByOwner",
      params: {
        ownerAddress: owner,
        page: 1,
        limit: 200,
        options: { showFungible: false, showCollectionMetadata: true, showUnverifiedCollections: false },
      },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`getAssetsByOwner: HTTP ${res.status}`);
  const json = (await res.json()) as { result?: { items?: DasAsset[]; total?: number }; error?: { message?: string } };
  if (json.error || !json.result) throw new Error(json.error?.message ?? "DAS unavailable");
  const items = (json.result.items ?? []).map(toCollectible).filter((c): c is Collectible => c !== null);
  return { items, total: json.result.total ?? items.length };
}

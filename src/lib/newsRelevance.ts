/**
 * Orders CoinGecko news and insights for a Solana wallet app:
 * items about the user's tokens first, then Solana ecosystem items, then the
 * rest. Titles not written in Latin script (e.g. a Chinese headline tagged
 * "PANews (EN)") are dropped, since the app is in English.
 */

const SOLANA_COIN_IDS = new Set([
  "solana",
  "wrapped-solana",
  "jupiter-exchange-solana",
  "jito-governance-token",
  "bonk",
  "dogwifcoin",
  "raydium",
  "pyth-network",
  "helium",
  "render-token",
  "marinade",
  "orca",
]);

const SOLANA_WORDS_RE =
  /\b(solana|sol|seeker|saga|jupiter|jito|raydium|phantom|pump\.?fun|bonk|helius|firedancer|anza|spl|memecoins?)\b/i;

/** Han, Hiragana/Katakana, Hangul, Cyrillic, Arabic, Thai, Devanagari… */
const NON_LATIN_RE =
  /[Ѐ-ӿ؀-ۿऀ-ॿ฀-๿぀-ヿ㐀-鿿가-힯]/;

export interface RankableNews {
  title: string;
  text?: string;
  relatedCoinIds: string[];
  matchesWallet: boolean;
}

export function isLatinTitle(title: string): boolean {
  return !NON_LATIN_RE.test(title);
}

export function isSolanaRelated(item: RankableNews): boolean {
  if (item.relatedCoinIds.some((id) => SOLANA_COIN_IDS.has(id.toLowerCase()))) return true;
  return SOLANA_WORDS_RE.test(`${item.title} ${item.text ?? ""}`);
}

/** 2 = about the user's tokens, 1 = Solana ecosystem, 0 = general market. */
export function relevanceScore(item: RankableNews): number {
  if (item.matchesWallet) return 2;
  return isSolanaRelated(item) ? 1 : 0;
}

/** Drops non-Latin titles, then sorts by relevance (stable: keeps CoinGecko's order within a level). */
export function rankForSolana<T extends RankableNews>(items: T[], limit: number): T[] {
  return items
    .filter((i) => isLatinTitle(i.title))
    .map((item, idx) => ({ item, idx, score: relevanceScore(item) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .slice(0, limit)
    .map((x) => x.item);
}

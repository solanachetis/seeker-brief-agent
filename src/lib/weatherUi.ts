/**
 * Pure helpers behind the "iOS Weather" screens (Option A): token 24h ranges,
 * weather moods for price changes and news, the Solana "temperatures" strip
 * and the 10-second bulletin. No React here so it stays easy to test.
 */

import { SOL_NATIVE_PLACEHOLDER, WSOL_MINT } from "./coreAssets";

export type Mood = "hot" | "sunny" | "fair" | "cloudy" | "rainy" | "stormy" | "unknown";

/** Weather mood for a 24h % change (same thresholds as the hero card). */
export function moodFor(changePct: number | null | undefined): Mood {
  if (changePct === null || changePct === undefined || !Number.isFinite(changePct)) return "unknown";
  if (changePct >= 10) return "hot";
  if (changePct >= 3) return "sunny";
  if (changePct >= 0) return "fair";
  if (changePct > -3) return "cloudy";
  if (changePct > -8) return "rainy";
  return "stormy";
}

export interface Range24h {
  low: number;
  high: number;
  now: number;
  /** 0..1 position of the current price between low and high. */
  position: number;
  /** true when low/high are real 24h extremes (SOL curve), false for "24h ago → now". */
  exact: boolean;
}

function makeRange(low: number, high: number, now: number, exact: boolean): Range24h {
  const span = high - low;
  const position = span > 0 ? Math.min(1, Math.max(0, (now - low) / span)) : 0.5;
  return { low, high, now, position, exact };
}

/**
 * 24h price range for a token row.
 * - SOL: true low/high from the 24h curve CoinGecko already sent.
 * - Others: the price 24h ago (from the 24h change) and the price now.
 * - null when there is no price or no change to work from.
 */
export function range24hFor(
  h: { address: string; priceUsd: number; change24hPct: number | null },
  solCurve: number[]
): Range24h | null {
  const now = h.priceUsd;
  if (!Number.isFinite(now) || now <= 0) return null;
  // By address, never by symbol: anyone can mint a token called "SOL".
  if ((h.address === SOL_NATIVE_PLACEHOLDER || h.address === WSOL_MINT) && solCurve.length >= 2) {
    const low = Math.min(...solCurve, now);
    const high = Math.max(...solCurve, now);
    return makeRange(low, high, now, true);
  }
  const pct = h.change24hPct;
  if (pct === null || !Number.isFinite(pct) || pct <= -100) return null;
  const before = now / (1 + pct / 100);
  return makeRange(Math.min(before, now), Math.max(before, now), now, false);
}

/** Token price for small labels: "$151", "$1.00", "$0.0123", "$0.00000123". */
export function fmtPrice(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1000) return `$${Math.round(v).toLocaleString("en-US")}`;
  if (a >= 100) return `$${v.toFixed(0)}`;
  if (a >= 1) return `$${v.toFixed(2)}`;
  if (a === 0) return "$0";
  // 3 significant digits without scientific notation: 0.5 -> 0.50, 0.0123 -> 0.0123
  const digits = Math.min(12, Math.max(2, Math.ceil(-Math.log10(a)) + 2));
  const s = Number(v.toPrecision(3)).toFixed(digits).replace(/(\.\d\d\d*?)0+$/, "$1");
  return `$${s}`;
}

const SUBSCRIPT = "₀₁₂₃₄₅₆₇₈₉";

/**
 * Price that fits a narrow column: "$151", "$62.78", "$0.50", "$0.012",
 * and for tiny prices the usual crypto shorthand "$0.0₅12" (5 zeros, then 12).
 */
export function fmtPriceShort(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1000) return `$${(v / 1000).toFixed(a >= 10_000 ? 0 : 1)}K`;
  if (a >= 100) return `$${v.toFixed(0)}`;
  if (a >= 1) return `$${v.toFixed(2)}`;
  if (a === 0) return "$0";
  if (a >= 0.001) return `$${Number(v.toPrecision(2))}`;
  const zeros = Math.floor(-Math.log10(a));
  const sig = String(Math.min(Math.round(a * 10 ** (zeros + 2)), 99));
  const sub = String(zeros).split("").map((d) => SUBSCRIPT[Number(d)]).join("");
  return `$0.0${sub}${sig}`;
}

/** Token amount: "6.42", "1.7K", "202.0K", "6.8M", "4.8B". */
export function fmtAmount(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(1)}K`;
  return String(Number(v.toPrecision(3)));
}

export interface Temperature {
  symbol: string;
  changePct: number;
  mood: Mood;
}

/**
 * "Solana temperatures": SOL first, then the base token of each trending
 * Solana pool ("Blep / SOL" -> "BLEP"), hottest first, no duplicates.
 */
export function solanaTemperatures(
  solChangePct: number | null,
  pools: Array<{ name: string; change24hPct: number | null }>,
  limit = 5
): Temperature[] {
  const seen = new Set<string>();
  const out: Temperature[] = [];
  if (solChangePct !== null && Number.isFinite(solChangePct)) {
    out.push({ symbol: "SOL", changePct: solChangePct, mood: moodFor(solChangePct) });
    seen.add("SOL");
  }
  const fromPools = pools
    .map((p) => ({ symbol: (p.name.split("/")[0] || "").trim().toUpperCase(), changePct: p.change24hPct }))
    .filter((p): p is { symbol: string; changePct: number } =>
      Boolean(p.symbol) && p.symbol.length <= 12 && p.changePct !== null && Number.isFinite(p.changePct)
    )
    .sort((a, b) => b.changePct - a.changePct);
  for (const p of fromPools) {
    if (out.length >= limit) break;
    if (seen.has(p.symbol)) continue;
    seen.add(p.symbol);
    out.push({ ...p, mood: moodFor(p.changePct) });
  }
  return out;
}

const STORM_WORDS_RE =
  /\b(hack(ed|s)?|exploit(ed|s)?|scams?|fraud|crash(es|ed)?|plunges?|plummets?|dumps?|drops?|falls?|fell|slides?|sinks?|sell-?off|selling|loss(es)?|lawsuits?|sued|sues|ban(s|ned)?|warns?|warning|liquidat\w*|outage|halt(s|ed)?|record low|fears?|delays?|delayed|slams?|threats?|vulnerab\w*|security (incident|risk|breach|flaw)s?|breach(es|ed)?|outflows?|suspend\w*|incidents?|attack(s|ed)?|drain(s|ed)?|stolen|theft)\b/i;
const SUN_WORDS_RE =
  /\b(surges?|soars?|jumps?|rall(y|ies)|rises?|rose|climbs?|rebounds?|gains?|record high|all-time high|ath|launch(es|ed)?|partners?(hip)?|approv(es|ed|al)|adopts?|adoption|upgrades?|integrat\w*|growth|grows?|beats?|raises?|funding|financing|completes?)\b/i;

/** Weather badge for a headline: storm for bad news, sun for good news, cloud otherwise. */
export function newsMood(title: string): "sunny" | "cloudy" | "stormy" {
  if (STORM_WORDS_RE.test(title)) return "stormy";
  if (SUN_WORDS_RE.test(title)) return "sunny";
  return "cloudy";
}

/** One-line forecast for a token audit sheet: clear sky, clouds or storm. */
export function auditSky(a: {
  concentrationVerdict: "healthy" | "moderate" | "high-whale-risk" | "core-liquidity";
  gtScore: number | null;
  liquidityUsd: number | null;
  coreAsset: boolean;
}): { tone: "clear" | "clouds" | "storm"; title: string; body: string } {
  const thin = !a.coreAsset && a.liquidityUsd !== null && a.liquidityUsd < 10_000;
  if (a.concentrationVerdict === "high-whale-risk" || thin) {
    return {
      tone: "storm",
      title: "Storm watch",
      body: thin
        ? "Very thin liquidity: a swap could move the price a lot. Swap Guard will warn you first."
        : "A few wallets hold most of the supply. Swap Guard will warn you before any swap.",
    };
  }
  if (a.concentrationVerdict === "moderate" || (a.gtScore !== null && a.gtScore < 50)) {
    return {
      tone: "clouds",
      title: "Clouds ahead",
      body: "Some holder concentration or a low trust score. Check the details below before swapping.",
    };
  }
  return {
    tone: "clear",
    title: "Clear sky",
    body: "Deep liquidity and healthy distribution. No red flag for a standard swap.",
  };
}

/** "just now", "12m ago", "2h ago", "3d ago"; "" for a bad or future date. */
export function timeAgo(iso: string, now: number = Date.now()): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "";
  const min = Math.floor((now - t) / 60_000);
  if (min < 0) return "";
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/** Day change in dollars with cents: "-$0.04", "+$135.99", "+$1.25K", "$0.00". */
export function fmtDayChange(deltaUsd: number): string {
  if (!Number.isFinite(deltaUsd) || Math.abs(deltaUsd) < 0.005) return "$0.00";
  const sign = deltaUsd > 0 ? "+" : "-";
  const a = Math.abs(deltaUsd);
  if (a < 1000) return `${sign}$${a.toFixed(2)}`;
  if (a < 1_000_000) return `${sign}$${(a / 1000).toFixed(2)}K`;
  return `${sign}$${(a / 1_000_000).toFixed(2)}M`;
}

/** Dollar change of a wallet over 24h, and the token that moved it most. */
export function walletDayChange(
  holdings: Array<{ symbol: string; valueUsd: number; change24hPct: number | null }>
): { deltaUsd: number; leader: { symbol: string; changePct: number } | null } {
  const moves: Array<{ symbol: string; changePct: number; d: number }> = [];
  for (const h of holdings) {
    const pct = h.change24hPct;
    if (pct === null || !Number.isFinite(pct) || pct <= -100 || !(h.valueUsd > 0)) continue;
    moves.push({ symbol: h.symbol, changePct: pct, d: h.valueUsd - h.valueUsd / (1 + pct / 100) });
  }
  const deltaUsd = moves.reduce((s, m) => s + m.d, 0);
  // The leader moved the same way as the total ("+$136, led by ADA", never by a token that fell).
  let leader: (typeof moves)[number] | null = null;
  for (const m of moves) {
    if (Math.sign(m.d) !== Math.sign(deltaUsd) || m.d === 0) continue;
    if (!leader || Math.abs(m.d) > Math.abs(leader.d)) leader = m;
  }
  return { deltaUsd, leader: leader ? { symbol: leader.symbol, changePct: leader.changePct } : null };
}

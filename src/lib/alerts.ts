/**
 * "Solana weather" alerts. Pure builders (tested) that turn market and wallet
 * data into alerts with stable ids, so the phone notifies each one once.
 */
import { newsMood } from "./weatherUi";
import { isSolanaRelated } from "./newsRelevance";

export type AlertMood = "storm" | "cloud" | "sun";
export type AlertKind = "sol" | "token" | "whale" | "news" | "received";

export interface WeatherAlert {
  id: string;
  kind: AlertKind;
  mood: AlertMood;
  title: string;
  body: string;
  /** ISO time of the event. */
  at: string;
  url?: string;
}

/** What each person wants to hear about. 0 turns an alert off. */
export interface AlertPrefs {
  /** SOL moved at least this many % in 24h. */
  sol: number;
  /** One of my tokens fell at least this many % in 24h. */
  tok: number;
  /** A SOL trade of at least this many USD just went through. */
  whale: number;
  /** 0 off, 1 storms only (bad Solana news), 2 all Solana news. */
  news: number;
  /** 1: tell me when I receive funds. */
  rx: number;
}

export const DEFAULT_PREFS: AlertPrefs = { sol: 5, tok: 10, whale: 50_000, news: 1, rx: 1 };
export const PREF_CHOICES = {
  sol: [0, 3, 5, 10],
  tok: [0, 5, 10, 20],
  whale: [0, 25_000, 50_000, 100_000],
  news: [0, 1, 2],
  rx: [0, 1],
} as const;

/** Reads prefs from query params / storage, keeping only the offered choices. */
export function parsePrefs(get: (k: keyof AlertPrefs) => string | null | undefined): AlertPrefs {
  const out = { ...DEFAULT_PREFS };
  for (const k of Object.keys(PREF_CHOICES) as Array<keyof AlertPrefs>) {
    const raw = get(k);
    if (raw == null || raw === "") continue;
    const n = Number(raw);
    if ((PREF_CHOICES[k] as readonly number[]).includes(n)) out[k] = n;
  }
  return out;
}

export function prefsToQuery(p: AlertPrefs): string {
  return (Object.keys(PREF_CHOICES) as Array<keyof AlertPrefs>).map((k) => `${k}=${p[k]}`).join("&");
}

function day(iso: string): string {
  return iso.slice(0, 10);
}

function pct(v: number): string {
  return `${Math.abs(v) >= 10 ? Math.abs(v).toFixed(0) : Math.abs(v).toFixed(1)}%`;
}

export function usdShort(v: number): string {
  if (v >= 1e6) return `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M`;
  if (v >= 1e3) return `$${Math.round(v / 1e3)}K`;
  return `$${v.toFixed(2)}`;
}

/**
 * SOL moved past the threshold today. One alert per step of the threshold
 * (5%, then 10%…), so a bigger move is news again but jitter is not.
 */
export function solMoveAlert(change24h: number | null, priceUsd: number | null, threshold: number, nowIso: string): WeatherAlert | null {
  if (!threshold || change24h == null || !Number.isFinite(change24h)) return null;
  const steps = Math.floor(Math.abs(change24h) / threshold);
  if (steps < 1) return null;
  const down = change24h < 0;
  return {
    id: `sol:${day(nowIso)}:${down ? "down" : "up"}:${steps}`,
    kind: "sol",
    mood: down ? "storm" : "sun",
    title: down ? `Storm on Solana: SOL is down ${pct(change24h)}` : `Sunny Solana: SOL is up ${pct(change24h)}`,
    body: priceUsd != null ? `SOL trades at $${priceUsd.toFixed(2)}, ${down ? "down" : "up"} ${pct(change24h)} in 24 hours.` : `In the last 24 hours.`,
    at: nowIso,
  };
}

export interface HoldingLite {
  mint: string;
  symbol: string;
  valueUsd: number;
  change24h: number | null;
}

/** My tokens worth at least $1 that fell past the threshold today. */
export function tokenDropAlerts(holdings: HoldingLite[], threshold: number, nowIso: string): WeatherAlert[] {
  if (!threshold) return [];
  return holdings
    .filter((h) => h.valueUsd >= 1 && h.change24h != null && h.change24h <= -threshold)
    .sort((a, b) => (a.change24h ?? 0) - (b.change24h ?? 0))
    .slice(0, 3)
    .map((h) => {
      const steps = Math.floor(Math.abs(h.change24h!) / threshold);
      return {
        id: `tok:${h.mint}:${day(nowIso)}:${steps}`,
        kind: "token" as const,
        mood: "storm" as const,
        title: `${h.symbol} is down ${pct(h.change24h!)} today`,
        body: `Your ${h.symbol} is now worth ${usdShort(h.valueUsd)}. Tap to check it before you act.`,
        at: nowIso,
      };
    });
}

export interface TradeLite {
  txHash: string;
  kind: "buy" | "sell";
  volumeUsd: number;
  solAmount: number;
  dex: string;
  at: string;
}

/** Biggest SOL trades above the threshold in the last 2 hours. */
export function whaleAlerts(trades: TradeLite[], threshold: number, nowIso: string): WeatherAlert[] {
  if (!threshold) return [];
  const since = Date.parse(nowIso) - 2 * 3600_000;
  return trades
    .filter((t) => t.volumeUsd >= threshold && Date.parse(t.at) >= since)
    .sort((a, b) => b.volumeUsd - a.volumeUsd)
    .slice(0, 3)
    .map((t) => ({
      id: `whale:${t.txHash}`,
      kind: "whale" as const,
      mood: t.kind === "sell" ? ("storm" as const) : ("sun" as const),
      title: `Whale ${t.kind === "sell" ? "sold" : "bought"} ${usdShort(t.volumeUsd)} of SOL`,
      body: `${Math.round(t.solAmount).toLocaleString("en-US")} SOL in one trade on ${t.dex}.`,
      at: t.at,
      url: `https://orbmarkets.io/tx/${t.txHash}`,
    }));
}

export interface NewsLite {
  title: string;
  url: string;
  source: string;
  postedAt: string;
  relatedCoinIds: string[];
}

/** Solana news of the last 12 hours: storms only, or all of it. */
export function newsAlerts(items: NewsLite[], mode: number, nowIso: string): WeatherAlert[] {
  if (!mode) return [];
  const since = Date.parse(nowIso) - 12 * 3600_000;
  return items
    .filter((n) => Date.parse(n.postedAt) >= since)
    .filter((n) => isSolanaRelated({ title: n.title, relatedCoinIds: n.relatedCoinIds, matchesWallet: false }))
    .map((n) => ({ n, mood: newsMood(n.title) }))
    .filter(({ mood }) => mode === 2 || mood === "stormy")
    .slice(0, 3)
    .map(({ n, mood }) => ({
      id: `news:${n.url}`,
      kind: "news" as const,
      mood: mood === "stormy" ? ("storm" as const) : mood === "sunny" ? ("sun" as const) : ("cloud" as const),
      title: mood === "stormy" ? `Storm warning: ${n.title}` : n.title,
      body: `${n.source} · Solana news`,
      at: n.postedAt,
      url: n.url,
    }));
}

export interface ReceivedLite {
  signature: string;
  amount: string;
  from: string | null;
  at: string;
}

/**
 * Worth a notification: at least 0.01 SOL, or a token the wallet already
 * values. Dust and unknown airdrops are often scams (address poisoning,
 * fake tokens), so they never ping the phone.
 */
export function isWorthTelling(amount: string): boolean {
  const m = /^([\d,.]+) (\S+)$/.exec(amount.trim());
  if (!m) return false;
  const n = Number(m[1].replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return false;
  return m[2] === "SOL" ? n >= 0.01 : !m[2].endsWith("…");
}

/** Funds that arrived in the last 6 hours. */
export function receivedAlerts(items: ReceivedLite[], on: number, nowIso: string): WeatherAlert[] {
  if (!on) return [];
  const since = Date.parse(nowIso) - 6 * 3600_000;
  return items
    .filter((r) => Date.parse(r.at) >= since && isWorthTelling(r.amount))
    .slice(0, 3)
    .map((r) => ({
      id: `rx:${r.signature}`,
      kind: "received" as const,
      mood: "sun" as const,
      title: `You received ${r.amount}`,
      body: r.from ? `From ${r.from.slice(0, 4)}…${r.from.slice(-4)}.` : "A transfer arrived in your wallet.",
      at: r.at,
      url: `https://orbmarkets.io/tx/${r.signature}`,
    }));
}

/** Newest first; storms before sun at the same time. */
export function sortAlerts(alerts: WeatherAlert[]): WeatherAlert[] {
  const rank: Record<AlertMood, number> = { storm: 0, cloud: 1, sun: 2 };
  return [...alerts].sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || rank[a.mood] - rank[b.mood]);
}

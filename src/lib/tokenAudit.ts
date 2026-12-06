import type { ApiTrace } from "./coingecko";
import {
  safeHttpUrl,
  safeTwitterHandle,
  sanitizeCoinGeckoId,
} from "./security";
import { SOL_NATIVE_PLACEHOLDER, WSOL_MINT, isCoreMint } from "./coreAssets";

const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";

export interface TopHolderItem {
  rank: number;
  address: string;
  label: string | null;
  percentage: number;
  valueUsd: number;
}

export interface TopTraderItem {
  address: string;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number | null;
  buyCount: number;
  sellCount: number;
}

export interface TokenAuditResult {
  mint: string;
  name: string;
  symbol: string;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  gtScore: number | null;
  websites: string[];
  twitterHandle: string | null;
  description: string | null;
  top5ConcentrationPct: number;
  top10ConcentrationPct: number;
  /**
   * "core-liquidity": SOL, USDC, USDT, JUP. Their top holders are pools and
   * exchanges, so the concentration is not a whale-risk signal.
   */
  concentrationVerdict: "healthy" | "moderate" | "high-whale-risk" | "core-liquidity";
  /** The token is a core liquid Solana asset (see coreAssets.ts). */
  coreAsset: boolean;
  holders: TopHolderItem[];
  traders: TopTraderItem[];
  sparkline7d: number[];
  change7dPct: number | null;
  traces: ApiTrace[];
  auditedAt: string;
}

function toNum(v: unknown): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

function toNullableNum(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function fetchCg<T>(
  id: string,
  label: string,
  path: string,
  apiKey: string,
  traces: ApiTrace[]
): Promise<T | null> {
  const started = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${COINGECKO_PRO_BASE}${path}`, {
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        "x-cg-pro-api-key": apiKey,
      },
      cache: "no-store",
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      traces.push({
        id,
        label,
        endpoint: path,
        status: "error",
        httpStatus: res.status,
        latencyMs,
        recordCount: 0,
        timestamp: new Date().toISOString(),
        error: `HTTP ${res.status}`,
      });
      return null;
    }
    const json = (await res.json()) as T;
    traces.push({
      id,
      label,
      endpoint: path,
      status: "ok",
      httpStatus: res.status,
      latencyMs,
      recordCount: 1,
      timestamp: new Date().toISOString(),
    });
    return json;
  } catch (err) {
    traces.push({
      id,
      label,
      endpoint: path,
      status: "error",
      httpStatus: null,
      latencyMs: Date.now() - started,
      recordCount: 0,
      timestamp: new Date().toISOString(),
      error: err instanceof Error ? err.message : String(err),
    });
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

interface RawTokenInfo {
  data?: {
    attributes?: {
      name?: string;
      symbol?: string;
      image_url?: string;
      coingecko_coin_id?: string | null;
      gt_score?: number | null;
      websites?: string[];
      twitter_handle?: string | null;
      description?: string | null;
    };
  };
}

interface RawTopHolders {
  data?: {
    attributes?: {
      holders?: Array<{
        rank?: number;
        address?: string;
        label?: string | null;
        percentage?: string | number;
        value?: string | number;
      }>;
    };
  };
}

interface RawTopTraders {
  data?: {
    attributes?: {
      traders?: Array<{
        address?: string;
        realized_pnl_usd?: string | number;
        unrealized_pnl_usd?: string | number | null;
        total_buy_count?: number;
        total_sell_count?: number;
      }>;
    };
  };
}

interface RawMarketChart {
  prices?: Array<[number, number]>;
}

/** Concentration verdict from the top-10 share; core assets are never "whale risk". */
export function concentrationVerdictFor(
  top10Pct: number,
  coreAsset: boolean
): TokenAuditResult["concentrationVerdict"] {
  if (coreAsset) return "core-liquidity";
  return top10Pct >= 50 ? "high-whale-risk" : top10Pct >= 25 ? "moderate" : "healthy";
}

export async function auditSolanaToken(
  rawMint: string,
  knownCoinId?: string | null
): Promise<TokenAuditResult> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("Missing COINGECKO_API_KEY server environment variable.");
  }

  const mint =
    rawMint === SOL_NATIVE_PLACEHOLDER ? WSOL_MINT : rawMint.trim();
  const traces: ApiTrace[] = [];

  const [rawInfo, rawHolders, rawTraders] = await Promise.all([
    fetchCg<RawTokenInfo>(
      "token-info",
      "Token Metadata & GT Score",
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/info`,
      apiKey,
      traces
    ),
    fetchCg<RawTopHolders>(
      "top-holders",
      "Top 10 Whale Holders",
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/top_holders?holders=10`,
      apiKey,
      traces
    ),
    fetchCg<RawTopTraders>(
      "top-traders",
      "Top 5 Smart Money Traders",
      `/onchain/networks/solana/tokens/${encodeURIComponent(mint)}/top_traders?traders=5`,
      apiKey,
      traces
    ),
  ]);

  const info = rawInfo?.data?.attributes;
  const resolvedCoinId =
    sanitizeCoinGeckoId(info?.coingecko_coin_id) ||
    sanitizeCoinGeckoId(knownCoinId) ||
    (mint === WSOL_MINT ? "solana" : null);

  let sparkline7d: number[] = [];
  let change7dPct: number | null = null;

  if (resolvedCoinId) {
    const rawChart = await fetchCg<RawMarketChart>(
      "market-chart-7d",
      "7-Day Price History",
      `/coins/${encodeURIComponent(resolvedCoinId)}/market_chart?vs_currency=usd&days=7`,
      apiKey,
      traces
    );
    const pts = rawChart?.prices ?? [];
    if (pts.length >= 2) {
      const step = Math.max(1, Math.floor(pts.length / 36));
      sparkline7d = pts
        .filter((_, idx) => idx % step === 0 || idx === pts.length - 1)
        .map((p) => p[1]);
      const first = pts[0][1];
      const last = pts[pts.length - 1][1];
      if (first > 0) {
        change7dPct = ((last - first) / first) * 100;
      }
    }
  }

  const holders: TopHolderItem[] = (rawHolders?.data?.attributes?.holders ?? [])
    .slice(0, 10)
    .map((h, i) => ({
      rank: h.rank ?? i + 1,
      address: h.address || "",
      label: h.label || null,
      percentage: toNum(h.percentage),
      valueUsd: toNum(h.value),
    }));

  const top5ConcentrationPct = holders
    .slice(0, 5)
    .reduce((sum, h) => sum + h.percentage, 0);
  const top10ConcentrationPct = holders.reduce(
    (sum, h) => sum + h.percentage,
    0
  );

  const coreAsset = isCoreMint(mint);
  const concentrationVerdict = concentrationVerdictFor(top10ConcentrationPct, coreAsset);

  const traders: TopTraderItem[] = (rawTraders?.data?.attributes?.traders ?? [])
    .slice(0, 5)
    .map((t) => ({
      address: t.address || "",
      realizedPnlUsd: toNum(t.realized_pnl_usd),
      unrealizedPnlUsd: toNullableNum(t.unrealized_pnl_usd),
      buyCount: toNum(t.total_buy_count),
      sellCount: toNum(t.total_sell_count),
    }));

  const safeWebsites = Array.isArray(info?.websites)
    ? info.websites
        .map((w) => safeHttpUrl(w))
        .filter((w): w is string => Boolean(w))
        .slice(0, 2)
    : [];

  return {
    mint,
    name: info?.name || "Solana Token",
    symbol: info?.symbol || "TOKEN",
    imageUrl: safeHttpUrl(info?.image_url),
    coingeckoCoinId: resolvedCoinId,
    gtScore: toNullableNum(info?.gt_score),
    websites: safeWebsites,
    twitterHandle: safeTwitterHandle(info?.twitter_handle),
    description: info?.description ? info.description.slice(0, 280) : null,
    top5ConcentrationPct: Math.round(top5ConcentrationPct * 100) / 100,
    top10ConcentrationPct: Math.round(top10ConcentrationPct * 100) / 100,
    concentrationVerdict,
    coreAsset,
    holders,
    traders,
    sparkline7d,
    change7dPct:
      change7dPct !== null ? Math.round(change7dPct * 100) / 100 : null,
    traces,
    auditedAt: new Date().toISOString(),
  };
}

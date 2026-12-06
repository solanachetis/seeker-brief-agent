import { fetchNativeSolStaking } from "./solanaStaking";
import { safeHttpUrl } from "./security";
import { rankForSolana } from "./newsRelevance";

const COINGECKO_PRO_BASE = "https://pro-api.coingecko.com/api/v3";

export interface ApiTrace {
  id: string;
  label: string;
  endpoint: string;
  status: "ok" | "error";
  httpStatus: number | null;
  latencyMs: number;
  recordCount: number;
  timestamp: string;
  error?: string;
}

export interface WalletHolding {
  address: string;
  tokenType: string;
  name: string;
  symbol: string;
  coingeckoCoinId: string | null;
  balance: number;
  priceUsd: number;
  valueUsd: number;
  change24hPct: number | null;
  liquidityUsd: number | null;
  tier: "core" | "long-tail" | "illiquid-risk";
}

export interface WalletPnlSummary {
  totalRealizedPnlUsd: number;
  totalUnrealizedPnlUsd: number;
  totalTokensTracked: number;
  tokenStats: Array<{
    symbol?: string;
    name?: string;
    address?: string;
    realizedPnlUsd: number;
    unrealizedPnlUsd: number;
  }>;
}

export interface NewsItem {
  title: string;
  url: string;
  sourceName: string;
  postedAt: string;
  relatedCoinIds: string[];
  matchesWallet: boolean;
  matchedSymbols: string[];
}

export interface InsightItem {
  title: string;
  description: string;
  postedAt: string;
  relatedCoinIds: string[];
  matchesWallet: boolean;
  matchedSymbols: string[];
}

export interface TrendingCoin {
  id: string;
  name: string;
  symbol: string;
  marketCapRank: number | null;
  priceUsd: number | null;
  change24hPct: number | null;
  matchesWallet: boolean;
}

export interface TopMover {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number;
  direction: "gainer" | "loser";
  matchesWallet: boolean;
}

export interface SolanaTrendingPool {
  poolAddress: string;
  name: string;
  baseTokenPriceUsd: number;
  change24hPct: number | null;
  volume24hUsd: number | null;
  reserveUsd: number | null;
  fdvUsd: number | null;
}

export interface TokenizedStockItem {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number | null;
  marketCapUsd: number | null;
  matchesWallet: boolean;
}

export interface WalletHealthScore {
  score: number;
  grade: "Strong" | "Balanced" | "Elevated Risk" | "High Risk";
  factors: string[];
}

export interface MarketSnapshot {
  walletAddress: string;
  totalValueUsd: number;
  totalHoldingsCount: number;
  coreValueUsd: number;
  longTailValueUsd: number;
  stakedSol: number;
  stakedSolUsd: number;
  stakeAccountsCount: number;
  riskHoldingsCount: number;
  health: WalletHealthScore;
  holdings: WalletHolding[];
  pnl: WalletPnlSummary;
  news: NewsItem[];
  insights: InsightItem[];
  trending: TrendingCoin[];
  movers: TopMover[];
  solanaTrendingPools: SolanaTrendingPool[];
  tokenizedStocks: TokenizedStockItem[];
  traces: ApiTrace[];
  /** SOL spot price and 24h change, always filled when CoinGecko answers (drives the Solana weather card). */
  solPriceUsd: number;
  solChange24hPct: number | null;
  /** 24h hourly SOL USD price points from CoinGecko market_chart (drives the weather curve). */
  solSparkline24h: number[];
  fetchedAt: string;
}

const CORE_SYMBOLS = new Set([
  "SOL",
  "WSOL",
  "USDC",
  "USDT",
  "JITOSOL",
  "MSOL",
  "BSOL",
  "JUP",
  "WBTC",
  "WETH",
  "PYUSD",
]);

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
    let recordCount = 1;
    if (Array.isArray(json)) {
      recordCount = json.length;
    } else if (json && typeof json === "object") {
      const obj = json as Record<string, unknown>;
      if (Array.isArray(obj.data)) recordCount = obj.data.length;
      else if (Array.isArray(obj.coins)) recordCount = obj.coins.length;
      else if (
        obj.data &&
        typeof obj.data === "object" &&
        Array.isArray(
          (obj.data as { attributes?: { balances?: unknown[] } }).attributes
            ?.balances
        )
      ) {
        recordCount = (
          obj.data as { attributes: { balances: unknown[] } }
        ).attributes.balances.length;
      } else if (Array.isArray(obj.top_gainers)) {
        recordCount =
          obj.top_gainers.length +
          (Array.isArray(obj.top_losers) ? obj.top_losers.length : 0);
      }
    }
    traces.push({
      id,
      label,
      endpoint: path,
      status: "ok",
      httpStatus: res.status,
      latencyMs,
      recordCount,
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

interface RawBalancesResponse {
  data?: {
    attributes?: {
      total_value_usd?: string | number;
      total_holdings?: number;
      balances?: Array<{
        address?: string;
        token_type?: string;
        name?: string;
        symbol?: string;
        coingecko_coin_id?: string | null;
        balance?: string | number;
        price_usd?: string | number;
        value_usd?: string | number;
        h24_price_change_percentage?: string | number | null;
        total_reserve_in_usd?: string | number | null;
      }>;
    };
  };
}

interface RawPnlResponse {
  data?: {
    attributes?: {
      total_realized_pnl_usd?: string | number;
      total_unrealized_pnl_usd?: string | number;
      total_tokens?: number;
      token_stats?: Array<{
        symbol?: string;
        name?: string;
        address?: string;
        realized_pnl_usd?: string | number;
        unrealized_pnl_usd?: string | number;
      }>;
    };
  };
}

interface RawNewsItem {
  title?: string;
  url?: string;
  source_name?: string;
  author?: string;
  posted_at?: string;
  related_coin_ids?: string[];
}

interface RawInsightItem {
  title?: string;
  description?: string;
  posted_at?: string;
  related_coin_ids?: string[];
}

interface RawTrendingResponse {
  coins?: Array<{
    item?: {
      id?: string;
      name?: string;
      symbol?: string;
      market_cap_rank?: number | null;
      data?: {
        price?: number;
        price_change_percentage_24h?: { usd?: number };
      };
    };
  }>;
}

interface RawGainersLosersResponse {
  top_gainers?: Array<{
    id?: string;
    symbol?: string;
    name?: string;
    usd?: number;
    usd_24h_change?: number;
  }>;
  top_losers?: Array<{
    id?: string;
    symbol?: string;
    name?: string;
    usd?: number;
    usd_24h_change?: number;
  }>;
}

interface RawTrendingPoolsResponse {
  data?: Array<{
    attributes?: {
      address?: string;
      name?: string;
      base_token_price_usd?: string | number;
      price_change_percentage?: { h24?: string | number };
      volume_usd?: { h24?: string | number };
      reserve_in_usd?: string | number;
      fdv_usd?: string | number;
    };
  }>;
}

interface RawTokenizedStock {
  id?: string;
  symbol?: string;
  name?: string;
  current_price?: number;
  price_change_percentage_24h?: number | null;
  market_cap?: number | null;
}

interface RawSolMarketChart {
  prices?: Array<[number, number]>;
}

export async function gatherMarketSnapshot(
  walletAddress: string
): Promise<MarketSnapshot> {
  const apiKey = process.env.COINGECKO_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "Missing COINGECKO_API_KEY server environment variable. Add it to .env.local or Cloudflare secrets."
    );
  }

  const traces: ApiTrace[] = [];

  const [
    rawBalances,
    rawPnl,
    rawNews,
    rawInsights,
    rawTrending,
    rawMovers,
    rawSolPools,
    rawTokenizedStocks,
    rawSolChart24h,
    nativeStake,
  ] = await Promise.all([
    fetchCg<RawBalancesResponse>(
      "wallet-balances",
      "Solana Wallet Balances",
      `/onchain/wallets/${encodeURIComponent(walletAddress)}/balances?networks=solana`,
      apiKey,
      traces
    ),
    fetchCg<RawPnlResponse>(
      "wallet-pnl",
      "Solana Wallet PnL",
      `/onchain/wallets/${encodeURIComponent(walletAddress)}/pnl?networks=solana`,
      apiKey,
      traces
    ),
    fetchCg<RawNewsItem[]>(
      "market-news",
      "Live Crypto News",
      `/news?page=1`,
      apiKey,
      traces
    ),
    fetchCg<RawInsightItem[]>(
      "market-insights",
      "CoinGecko Analyst Insights",
      `/insights?page=1`,
      apiKey,
      traces
    ),
    fetchCg<RawTrendingResponse>(
      "search-trending",
      "Trending Coins",
      `/search/trending`,
      apiKey,
      traces
    ),
    fetchCg<RawGainersLosersResponse>(
      "top-movers",
      "24h Top Gainers & Losers",
      `/coins/top_gainers_losers?vs_currency=usd&duration=24h&top_coins=300`,
      apiKey,
      traces
    ),
    fetchCg<RawTrendingPoolsResponse>(
      "solana-pools",
      "Solana Long-Tail DEX Pools",
      `/onchain/networks/solana/trending_pools?include=base_token`,
      apiKey,
      traces
    ),
    fetchCg<RawTokenizedStock[]>(
      "tokenized-stocks",
      "Tokenized Stocks & RWA Markets",
      `/coins/markets?vs_currency=usd&category=tokenized-stock&order=market_cap_desc&per_page=5&page=1`,
      apiKey,
      traces
    ),
    fetchCg<RawSolMarketChart>(
      "sol-chart-24h",
      "SOL 24h Weather Curve",
      `/coins/solana/market_chart?vs_currency=usd&days=1`,
      apiKey,
      traces
    ),
    fetchNativeSolStaking(walletAddress),
  ]);

  traces.push({
    id: "native-sol-staking",
    label: "Solana Native Stake Accounts",
    endpoint: "RPC getProgramAccounts(Stake111…)",
    status: nativeStake.status,
    httpStatus: nativeStake.status === "ok" ? 200 : null,
    latencyMs: nativeStake.latencyMs,
    recordCount: nativeStake.stakeAccountsCount,
    timestamp: new Date().toISOString(),
    error: nativeStake.error,
  });

  const balAttrs = rawBalances?.data?.attributes;
  const rawList = balAttrs?.balances ?? [];

  const holdings: WalletHolding[] = rawList
    .map((b): WalletHolding => {
      const symbol = (b.symbol || "UNKNOWN").trim();
      const upper = symbol.toUpperCase();
      const liquidityUsd = toNullableNum(b.total_reserve_in_usd);
      const isNative = b.token_type === "native" || upper === "SOL";
      const isCore = isNative || CORE_SYMBOLS.has(upper);
      const isIlliquid =
        !isCore && liquidityUsd !== null && liquidityUsd < 5000;

      return {
        address: b.address || "",
        tokenType: b.token_type || "spl",
        name: (b.name || symbol).trim(),
        symbol,
        coingeckoCoinId: b.coingecko_coin_id || null,
        balance: toNum(b.balance),
        priceUsd: toNum(b.price_usd),
        valueUsd: toNum(b.value_usd),
        change24hPct: toNullableNum(b.h24_price_change_percentage),
        liquidityUsd,
        tier: isCore ? "core" : isIlliquid ? "illiquid-risk" : "long-tail",
      };
    })
    .filter((h) => h.valueUsd >= 0.01)
    .sort((a, b) => b.valueUsd - a.valueUsd);

  const walletCoinIds = new Map<string, string>();
  const walletSymbols = new Set<string>();
  for (const h of holdings.slice(0, 40)) {
    if (h.coingeckoCoinId) {
      walletCoinIds.set(h.coingeckoCoinId.toLowerCase(), h.symbol);
    }
    walletSymbols.add(h.symbol.toUpperCase());
  }

  // Include native delegated SOL stake accounts priced at CoinGecko's live SOL price
  let solPriceUsd =
    holdings.find((h) => h.symbol.toUpperCase() === "SOL")?.priceUsd ?? 0;
  let solChange24h =
    holdings.find((h) => h.symbol.toUpperCase() === "SOL")?.change24hPct ?? null;

  if ((nativeStake.stakedSol > 0 && solPriceUsd <= 0) || solChange24h === null) {
    const solSpot = await fetchCg<{
      solana?: { usd?: number; usd_24h_change?: number };
    }>(
      "sol-spot-price",
      "SOL Spot Price (for Staking)",
      "/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true",
      apiKey,
      traces
    );
    const spot = toNum(solSpot?.solana?.usd);
    if (spot > 0) solPriceUsd = spot;
    solChange24h = toNullableNum(solSpot?.solana?.usd_24h_change) ?? solChange24h;
  }

  const stakedSolUsd = nativeStake.stakedSol * solPriceUsd;
  if (nativeStake.stakedSol > 0 && stakedSolUsd >= 0.01) {
    holdings.push({
      address: "So11111111111111111111111111111111111111112",
      tokenType: "native-stake",
      name: `Native Staked SOL (${nativeStake.stakeAccountsCount} acct${
        nativeStake.stakeAccountsCount > 1 ? "s" : ""
      })`,
      symbol: "SOL (Staked)",
      coingeckoCoinId: "solana",
      balance: nativeStake.stakedSol,
      priceUsd: solPriceUsd,
      valueUsd: stakedSolUsd,
      change24hPct: solChange24h,
      liquidityUsd: null,
      tier: "core",
    });
    holdings.sort((a, b) => b.valueUsd - a.valueUsd);
  }

  let coreValueUsd = 0;
  let longTailValueUsd = 0;
  let riskHoldingsCount = 0;
  for (const h of holdings) {
    if (h.tier === "core") coreValueUsd += h.valueUsd;
    else if (h.tier === "long-tail") longTailValueUsd += h.valueUsd;
    else riskHoldingsCount += 1;
  }

  const pnlAttrs = rawPnl?.data?.attributes;
  const pnl: WalletPnlSummary = {
    totalRealizedPnlUsd: toNum(pnlAttrs?.total_realized_pnl_usd),
    totalUnrealizedPnlUsd: toNum(pnlAttrs?.total_unrealized_pnl_usd),
    totalTokensTracked: toNum(pnlAttrs?.total_tokens),
    tokenStats: (pnlAttrs?.token_stats ?? []).slice(0, 10).map((s) => ({
      symbol: s.symbol,
      name: s.name,
      address: s.address,
      realizedPnlUsd: toNum(s.realized_pnl_usd),
      unrealizedPnlUsd: toNum(s.unrealized_pnl_usd),
    })),
  };

  const matchCoins = (ids: string[] = [], text = ""): string[] => {
    const matched = new Set<string>();
    for (const id of ids) {
      const sym = walletCoinIds.get(id.toLowerCase());
      if (sym) matched.add(sym);
      if (id.toLowerCase() === "solana" && walletSymbols.has("SOL")) {
        matched.add("SOL");
      }
    }
    if (text && walletSymbols.has("SOL") && /\bsolana\b/i.test(text)) {
      matched.add("SOL");
    }
    return Array.from(matched);
  };

  // Whole page first, then keep the 10 most relevant to a Solana wallet.
  const allNews: NewsItem[] = (Array.isArray(rawNews) ? rawNews : [])
    .slice(0, 50)
    .map((n) => {
      const related = Array.isArray(n.related_coin_ids)
        ? n.related_coin_ids
        : [];
      const matchedSymbols = matchCoins(related, n.title || "");
      return {
        title: n.title || "Untitled",
        url: safeHttpUrl(n.url) || "https://www.coingecko.com",
        sourceName: n.source_name || n.author || "CoinGecko News",
        postedAt: n.posted_at || new Date().toISOString(),
        relatedCoinIds: related,
        matchesWallet: matchedSymbols.length > 0,
        matchedSymbols,
      };
    });
  const news = rankForSolana(allNews, 10);

  const allInsights: InsightItem[] = (Array.isArray(rawInsights) ? rawInsights : [])
    .slice(0, 50)
    .map((i) => {
      const related = Array.isArray(i.related_coin_ids)
        ? i.related_coin_ids
        : [];
      const matchedSymbols = matchCoins(
        related,
        `${i.title || ""} ${i.description || ""}`
      );
      return {
        title: i.title || "Market Insight",
        description: i.description || "",
        postedAt: i.posted_at || new Date().toISOString(),
        relatedCoinIds: related,
        matchesWallet: matchedSymbols.length > 0,
        matchedSymbols,
      };
    });
  const insights = rankForSolana(
    allInsights.map((i) => ({ ...i, text: i.description })),
    8
  ).map(({ text: _text, ...i }) => i);

  const trending: TrendingCoin[] = (rawTrending?.coins ?? [])
    .slice(0, 8)
    .map((c) => {
      const item = c.item;
      const id = item?.id || "";
      const sym = (item?.symbol || "").toUpperCase();
      return {
        id,
        name: item?.name || sym,
        symbol: sym,
        marketCapRank: item?.market_cap_rank ?? null,
        priceUsd: toNullableNum(item?.data?.price),
        change24hPct: toNullableNum(
          item?.data?.price_change_percentage_24h?.usd
        ),
        matchesWallet: walletCoinIds.has(id.toLowerCase()) || walletSymbols.has(sym),
      };
    });

  const gainers: TopMover[] = (rawMovers?.top_gainers ?? [])
    .slice(0, 5)
    .map((m) => ({
      id: m.id || "",
      symbol: (m.symbol || "").toUpperCase(),
      name: m.name || "",
      priceUsd: toNum(m.usd),
      change24hPct: toNum(m.usd_24h_change),
      direction: "gainer" as const,
      matchesWallet:
        walletCoinIds.has((m.id || "").toLowerCase()) ||
        walletSymbols.has((m.symbol || "").toUpperCase()),
    }));

  const losers: TopMover[] = (rawMovers?.top_losers ?? [])
    .slice(0, 5)
    .map((m) => ({
      id: m.id || "",
      symbol: (m.symbol || "").toUpperCase(),
      name: m.name || "",
      priceUsd: toNum(m.usd),
      change24hPct: toNum(m.usd_24h_change),
      direction: "loser" as const,
      matchesWallet:
        walletCoinIds.has((m.id || "").toLowerCase()) ||
        walletSymbols.has((m.symbol || "").toUpperCase()),
    }));

  const solanaTrendingPools: SolanaTrendingPool[] = (rawSolPools?.data ?? [])
    .slice(0, 6)
    .map((p) => ({
      poolAddress: p.attributes?.address || "",
      name: p.attributes?.name || "Solana Pool",
      baseTokenPriceUsd: toNum(p.attributes?.base_token_price_usd),
      change24hPct: toNullableNum(p.attributes?.price_change_percentage?.h24),
      volume24hUsd: toNullableNum(p.attributes?.volume_usd?.h24),
      reserveUsd: toNullableNum(p.attributes?.reserve_in_usd),
      fdvUsd: toNullableNum(p.attributes?.fdv_usd),
    }));

  const tokenizedStocks: TokenizedStockItem[] = (
    Array.isArray(rawTokenizedStocks) ? rawTokenizedStocks : []
  )
    .slice(0, 5)
    .map((s) => {
      const id = s.id || "";
      const sym = (s.symbol || "").toUpperCase();
      return {
        id,
        symbol: sym,
        name: s.name || sym,
        priceUsd: toNum(s.current_price),
        change24hPct: toNullableNum(s.price_change_percentage_24h),
        marketCapUsd: toNullableNum(s.market_cap),
        matchesWallet:
          walletCoinIds.has(id.toLowerCase()) || walletSymbols.has(sym),
      };
    });

  // Compute deterministic Wallet Health Score (0-100) from real onchain data
  let score = 100;
  const factors: string[] = [];
  const totalLiquid = coreValueUsd + longTailValueUsd;
  const topHolding = holdings[0];

  if (totalLiquid > 0 && topHolding) {
    const topShare = (topHolding.valueUsd / totalLiquid) * 100;
    if (topShare >= 70) {
      score -= 20;
      factors.push(`Single-asset concentration (${topHolding.symbol} = ${Math.round(topShare)}%)`);
    } else if (topShare >= 50) {
      score -= 10;
      factors.push(`High top position (${topHolding.symbol} = ${Math.round(topShare)}%)`);
    }

    const longTailShare = (longTailValueUsd / totalLiquid) * 100;
    if (longTailShare >= 80) {
      score -= 20;
      factors.push(`Heavy long-tail weight (${Math.round(longTailShare)}%)`);
    } else if (longTailShare >= 60) {
      score -= 10;
      factors.push(`Elevated long-tail weight (${Math.round(longTailShare)}%)`);
    }
  }

  if (riskHoldingsCount > 0) {
    const penalty = Math.min(20, riskHoldingsCount * 3);
    score -= penalty;
    factors.push(`${riskHoldingsCount} thin-liquidity token(s) (< $5K pool)`);
  }

  const exitMismatch = holdings.find(
    (h) =>
      h.tier !== "core" &&
      h.liquidityUsd !== null &&
      h.liquidityUsd > 0 &&
      h.valueUsd > h.liquidityUsd * 1.5
  );
  if (exitMismatch) {
    score -= 15;
    factors.push(`Exit liquidity gap on ${exitMismatch.symbol}`);
  }

  if (nativeStake.stakedSol > 0 || coreValueUsd >= totalLiquid * 0.4) {
    score = Math.min(100, score + 5);
    factors.push(
      nativeStake.stakedSol > 0
        ? `Anchored with ${nativeStake.stakedSol.toFixed(2)} native staked SOL`
        : "Solid core SOL / stablecoin anchor"
    );
  }

  score = Math.max(10, Math.min(100, Math.round(score)));
  const grade: WalletHealthScore["grade"] =
    score >= 80
      ? "Strong"
      : score >= 60
      ? "Balanced"
      : score >= 40
      ? "Elevated Risk"
      : "High Risk";

  const rawPrices = rawSolChart24h?.prices ?? [];
  const step = Math.max(1, Math.floor(rawPrices.length / 24));
  const solSparkline24h: number[] = [];
  for (let i = 0; i < rawPrices.length; i += step) {
    const p = rawPrices[i]?.[1];
    if (typeof p === "number" && Number.isFinite(p)) solSparkline24h.push(p);
  }
  if (rawPrices.length > 0) {
    const last = rawPrices[rawPrices.length - 1]?.[1];
    if (
      typeof last === "number" &&
      Number.isFinite(last) &&
      solSparkline24h[solSparkline24h.length - 1] !== last
    ) {
      solSparkline24h.push(last);
    }
  }

  return {
    walletAddress,
    // Sum of the listed holdings (staked SOL included), so the brief, the
    // Assistant and the wallet card agree; CoinGecko's total_value_usd also
    // counts sub-cent dust the Holdings list hides.
    totalValueUsd: holdings.reduce((s, h) => s + h.valueUsd, 0),
    // Count what the Holdings list shows (worth at least $0.01), not the
    // dust and spam tokens CoinGecko's total_holdings also includes.
    totalHoldingsCount: holdings.length + (nativeStake.stakedSol > 0 ? 1 : 0),
    coreValueUsd,
    longTailValueUsd,
    stakedSol: nativeStake.stakedSol,
    stakedSolUsd,
    stakeAccountsCount: nativeStake.stakeAccountsCount,
    riskHoldingsCount,
    health: { score, grade, factors: factors.slice(0, 3) },
    holdings: holdings.slice(0, 15),
    pnl,
    news,
    insights,
    trending,
    movers: [...gainers, ...losers],
    solanaTrendingPools,
    tokenizedStocks,
    traces,
    solPriceUsd,
    solChange24hPct: solChange24h,
    solSparkline24h,
    fetchedAt: new Date().toISOString(),
  };
}

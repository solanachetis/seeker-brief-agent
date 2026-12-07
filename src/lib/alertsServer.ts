/**
 * Server side of the weather alerts: gathers market data (CoinGecko) and the
 * wallet's state (CoinGecko balances + RPC), then builds the alerts.
 * Market data is shared by every user and cached for a few minutes.
 */
import { getSolanaRpcUrl } from "./solanaRpc";
import { describeActivity, WSOL_MINT, type ActivityTx } from "./activity";
import {
  newsAlerts,
  receivedAlerts,
  solMoveAlert,
  sortAlerts,
  tokenDropAlerts,
  whaleAlerts,
  type AlertPrefs,
  type HoldingLite,
  type NewsLite,
  type ReceivedLite,
  type TradeLite,
  type WeatherAlert,
} from "./alerts";

const CG = "https://pro-api.coingecko.com/api/v3";
const MARKET_TTL = 3 * 60_000;

async function cg<T>(path: string): Promise<T | null> {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) return null;
  try {
    const res = await fetch(`${CG}${path}`, {
      headers: { Accept: "application/json", "x-cg-pro-api-key": key },
      signal: AbortSignal.timeout(9000),
    });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

function num(v: unknown): number | null {
  const n = Number(v);
  return v == null || v === "" || !Number.isFinite(n) ? null : n;
}

// ------------------------------------------------------------ market (shared)

interface Market {
  solPrice: number | null;
  solChange24h: number | null;
  news: NewsLite[];
  trades: TradeLite[];
  /** Smallest trade size fetched; a lower threshold needs a new fetch. */
  tradesFrom: number;
  at: number;
}
let market: Market | null = null;

/** The 3 busiest real SOL/USDC and SOL/USDT pools (fake "MONERO / SOL" pools top the liquidity sort). */
async function solPools(): Promise<Array<{ address: string; dex: string }>> {
  type R = {
    data?: Array<{
      attributes?: { address?: string; name?: string };
      relationships?: { dex?: { data?: { id?: string } } };
    }>;
  };
  const r = await cg<R>(`/onchain/networks/solana/tokens/${WSOL_MINT}/pools?sort=h24_volume_usd_desc`);
  return (r?.data ?? [])
    .filter((p) => /^W?SOL \/ (USDC|USDT)\b/.test(p.attributes?.name ?? ""))
    .slice(0, 3)
    .map((p) => ({ address: p.attributes!.address!, dex: p.relationships?.dex?.data?.id ?? "a DEX" }))
    .filter((p) => p.address);
}

const DEX_NAMES: Record<string, string> = {
  orca: "Orca",
  "raydium-clmm": "Raydium",
  raydium: "Raydium",
  humidifi: "HumidiFi",
  meteora: "Meteora",
  "meteora-dlmm": "Meteora",
  "pump-swap": "PumpSwap",
};

async function bigTrades(minUsd: number): Promise<TradeLite[]> {
  type R = {
    data?: Array<{
      attributes?: {
        tx_hash?: string;
        kind?: string;
        block_timestamp?: string;
        volume_in_usd?: string;
        from_token_address?: string;
        from_token_amount?: string;
        to_token_amount?: string;
      };
    }>;
  };
  const pools = await solPools();
  const lists = await Promise.all(
    pools.map(async (p) => {
      const r = await cg<R>(`/onchain/networks/solana/pools/${p.address}/trades?trade_volume_in_usd_greater_than=${minUsd}`);
      return (r?.data ?? []).map((t): TradeLite | null => {
        const a = t.attributes ?? {};
        const vol = num(a.volume_in_usd);
        if (!a.tx_hash || !a.block_timestamp || vol == null) return null;
        // A sell gives SOL away, a buy receives it.
        const sol = a.from_token_address === WSOL_MINT ? num(a.from_token_amount) : num(a.to_token_amount);
        return {
          txHash: a.tx_hash,
          kind: a.kind === "sell" ? "sell" : "buy",
          volumeUsd: vol,
          solAmount: sol ?? 0,
          dex: DEX_NAMES[p.dex] ?? p.dex,
          at: a.block_timestamp,
        };
      });
    })
  );
  return lists.flat().filter((t): t is TradeLite => t !== null);
}

async function getMarket(minWhaleUsd: number): Promise<Market> {
  const fresh = market && Date.now() - market.at < MARKET_TTL;
  if (fresh && (!minWhaleUsd || market!.tradesFrom <= minWhaleUsd)) return market!;

  type P = { solana?: { usd?: number; usd_24h_change?: number } };
  type N = Array<{ title?: string; url?: string; source_name?: string; author?: string; posted_at?: string; related_coin_ids?: string[] }>;
  const from = minWhaleUsd ? Math.min(minWhaleUsd, 25_000) : 0;
  const [price, rawNews, trades] = await Promise.all([
    cg<P>("/simple/price?ids=solana&vs_currencies=usd&include_24hr_change=true"),
    cg<N>("/news?page=1"),
    from ? bigTrades(from).catch(() => []) : Promise.resolve([]),
  ]);
  market = {
    solPrice: num(price?.solana?.usd),
    solChange24h: num(price?.solana?.usd_24h_change),
    news: (rawNews ?? [])
      .filter((n) => n.title && n.url && /^https:\/\//.test(n.url) && n.posted_at)
      .map((n) => ({
        title: n.title!,
        url: n.url!,
        source: n.source_name || n.author || "CoinGecko News",
        postedAt: n.posted_at!,
        relatedCoinIds: Array.isArray(n.related_coin_ids) ? n.related_coin_ids : [],
      })),
    trades,
    tradesFrom: from || Number.POSITIVE_INFINITY,
    at: Date.now(),
  };
  return market;
}

// -------------------------------------------------------------- wallet (own)

async function holdings(owner: string): Promise<HoldingLite[]> {
  type R = {
    data?: {
      attributes?: {
        balances?: Array<{ address?: string; symbol?: string; value_usd?: unknown; h24_price_change_percentage?: unknown }>;
      };
    };
  };
  const r = await cg<R>(`/onchain/wallets/${encodeURIComponent(owner)}/balances?networks=solana`);
  return (r?.data?.attributes?.balances ?? [])
    .filter((b) => b.address && b.symbol)
    .map((b) => ({
      mint: b.address!,
      symbol: b.symbol!.slice(0, 12),
      valueUsd: num(b.value_usd) ?? 0,
      change24h: num(b.h24_price_change_percentage),
    }));
}

async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  try {
    const res = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(9000),
    });
    const j = (await res.json()) as { result?: T };
    return j.result ?? null;
  } catch {
    return null;
  }
}

type ParsedTx = {
  blockTime?: number | null;
  meta?: {
    err?: unknown;
    fee?: number;
    preBalances?: number[];
    postBalances?: number[];
    preTokenBalances?: Array<{ accountIndex: number; mint: string; owner?: string; uiTokenAmount?: { uiAmount?: number | null } }>;
    postTokenBalances?: Array<{ accountIndex: number; mint: string; owner?: string; uiTokenAmount?: { uiAmount?: number | null } }>;
  } | null;
  transaction?: { message?: { accountKeys?: Array<{ pubkey: string } | string> } };
};

export function toActivityTxFromRpc(signature: string, t: ParsedTx): ActivityTx {
  const lite = (list: NonNullable<ParsedTx["meta"]>["preTokenBalances"]) =>
    (list ?? []).map((b) => ({
      accountIndex: b.accountIndex,
      mint: b.mint,
      owner: b.owner,
      uiAmount: b.uiTokenAmount?.uiAmount ?? null,
    }));
  return {
    signature,
    blockTime: t.blockTime ?? null,
    failed: Boolean(t.meta?.err),
    accountKeys: (t.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey)),
    preBalances: t.meta?.preBalances ?? [],
    postBalances: t.meta?.postBalances ?? [],
    fee: t.meta?.fee ?? 0,
    preTokenBalances: lite(t.meta?.preTokenBalances),
    postTokenBalances: lite(t.meta?.postTokenBalances),
  };
}

/** Transfers received in the last 6 hours (at most 8 transactions read). */
async function received(owner: string, symbolOf: (mint: string) => string): Promise<ReceivedLite[]> {
  const since = Date.now() / 1000 - 6 * 3600;
  const sigs = await rpc<Array<{ signature: string; blockTime?: number | null; err?: unknown }>>(
    "getSignaturesForAddress",
    [owner, { limit: 8 }]
  );
  const recent = (sigs ?? []).filter((s) => !s.err && (s.blockTime ?? 0) >= since);
  const txs = await Promise.all(
    recent.map((s) =>
      rpc<ParsedTx>("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }])
    )
  );
  const out: ReceivedLite[] = [];
  txs.forEach((t, i) => {
    if (!t) return;
    const a = describeActivity(toActivityTxFromRpc(recent[i].signature, t), owner, symbolOf);
    if (a.kind !== "received" || !a.blockTime) return;
    out.push({
      signature: a.signature,
      amount: a.amount.replace(/^\+/, ""),
      from: senderOf(t, owner),
      at: new Date(a.blockTime * 1000).toISOString(),
    });
  });
  return out;
}

/** Fee payer of a transfer that is not the owner: the usual sender. */
function senderOf(t: ParsedTx, owner: string): string | null {
  const keys = (t.transaction?.message?.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
  return keys[0] && keys[0] !== owner ? keys[0] : null;
}

// ---------------------------------------------------------------------- all

export async function buildAlerts(owner: string | null, prefs: AlertPrefs): Promise<WeatherAlert[]> {
  const nowIso = new Date().toISOString();
  const [m, hold] = await Promise.all([
    getMarket(prefs.whale),
    owner && (prefs.tok || prefs.rx) ? holdings(owner) : Promise.resolve([] as HoldingLite[]),
  ]);
  // Only tokens worth something get a name; the rest show as "Abcd…" and are not announced.
  const symbols = new Map(hold.filter((h) => h.valueUsd >= 1).map((h) => [h.mint, h.symbol]));
  const symbolOf = (mint: string) =>
    mint === WSOL_MINT ? "SOL" : (symbols.get(mint) ?? `${mint.slice(0, 4)}…`);
  const rx = owner && prefs.rx ? await received(owner, symbolOf) : [];

  const alerts = [
    solMoveAlert(m.solChange24h, m.solPrice, prefs.sol, nowIso),
    ...tokenDropAlerts(hold.filter((h) => h.mint !== WSOL_MINT && h.mint !== "11111111111111111111111111111111"), prefs.tok, nowIso),
    ...whaleAlerts(m.trades, prefs.whale, nowIso),
    ...newsAlerts(m.news, prefs.news, nowIso),
    ...receivedAlerts(rx, prefs.rx, nowIso),
  ].filter((a): a is WeatherAlert => a !== null);
  return sortAlerts(alerts);
}

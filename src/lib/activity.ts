/**
 * Turns a parsed Solana transaction into one plain line of "Recent activity":
 * "Swap SOL → USDC", "Received from 4k9P…9xQr", "Sent to …".
 * Works only from balance changes, so it never needs to know the program used.
 */

export const WSOL_MINT = "So11111111111111111111111111111111111111112";

export interface TokenBalanceLite {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiAmount: number | null;
  /** 0 for NFTs; absent when unknown. */
  decimals?: number;
}

/** The few fields of a parsed transaction this module reads. */
export interface ActivityTx {
  signature: string;
  blockTime: number | null;
  failed: boolean;
  accountKeys: string[];
  preBalances: number[];
  postBalances: number[];
  fee: number;
  preTokenBalances: TokenBalanceLite[];
  postTokenBalances: TokenBalanceLite[];
}

export interface ActivityItem {
  signature: string;
  kind: "swap" | "buy" | "sell" | "received" | "sent" | "stake" | "other";
  title: string;
  /** "+0.5 SOL", "-25 USDC", "" when nothing moved but the fee. */
  amount: string;
  positive: boolean;
  failed: boolean;
  blockTime: number | null;
}

const LAMPORTS = 1_000_000_000;
const DUST = 1e-9;

function short(addr: string): string {
  return `${addr.slice(0, 4)}…${addr.slice(-4)}`;
}

/** 0.5 → "0.5", 1234.5 → "1,234.5", 0.000123 → "0.000123". */
export function fmtActivityAmount(v: number): string {
  const a = Math.abs(v);
  if (a >= 1000) return a.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (a >= 1) return a.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return a.toLocaleString("en-US", { maximumSignificantDigits: 3 });
}

function tokenDeltas(tx: ActivityTx, owner: string): Map<string, number> {
  const out = new Map<string, number>();
  const add = (list: TokenBalanceLite[], sign: number) => {
    for (const b of list) {
      if (b.owner !== owner) continue;
      out.set(b.mint, (out.get(b.mint) ?? 0) + sign * (b.uiAmount ?? 0));
    }
  };
  add(tx.postTokenBalances, 1);
  add(tx.preTokenBalances, -1);
  return out;
}

/** Biggest opposite move of the same asset by someone else: the other side. */
function counterparty(tx: ActivityTx, owner: string, mint: string, ownerGot: boolean): string | null {
  let best: { who: string; d: number } | null = null;
  if (mint === WSOL_MINT) {
    tx.accountKeys.forEach((k, i) => {
      if (k === owner) return;
      const d = ((tx.postBalances[i] ?? 0) - (tx.preBalances[i] ?? 0)) / LAMPORTS;
      const moved = ownerGot ? -d : d;
      if (moved > DUST && (!best || moved > best.d)) best = { who: k, d: moved };
    });
  } else {
    const others = new Map<string, number>();
    for (const b of tx.postTokenBalances) {
      if (b.mint !== mint || !b.owner || b.owner === owner) continue;
      others.set(b.owner, (others.get(b.owner) ?? 0) + (b.uiAmount ?? 0));
    }
    for (const b of tx.preTokenBalances) {
      if (b.mint !== mint || !b.owner || b.owner === owner) continue;
      others.set(b.owner, (others.get(b.owner) ?? 0) - (b.uiAmount ?? 0));
    }
    for (const [who, d] of others) {
      const moved = ownerGot ? -d : d;
      if (moved > DUST && (!best || moved > best.d)) best = { who, d: moved };
    }
  }
  return best ? (best as { who: string }).who : null;
}

/** A mint with 0 decimals moved by exactly one: an NFT (or an app/collectible token). */
function isSingleNft(tx: ActivityTx, mint: string, d: number): boolean {
  if (mint === WSOL_MINT || Math.abs(Math.abs(d) - 1) > DUST) return false;
  const b = [...tx.postTokenBalances, ...tx.preTokenBalances].find((x) => x.mint === mint);
  return b?.decimals === 0;
}

const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";

export function describeActivity(
  tx: ActivityTx,
  owner: string,
  symbolOf: (mint: string) => string
): ActivityItem {
  const base = { signature: tx.signature, failed: tx.failed, blockTime: tx.blockTime };
  const idx = tx.accountKeys.indexOf(owner);
  const deltas = tokenDeltas(tx, owner);

  if (idx >= 0) {
    // The network fee is not a transfer: add it back when the owner paid it.
    const feeBack = idx === 0 ? tx.fee : 0;
    const sol = ((tx.postBalances[idx] ?? 0) - (tx.preBalances[idx] ?? 0) + feeBack) / LAMPORTS;
    // Wrapped SOL and native SOL are the same asset for the user.
    deltas.set(WSOL_MINT, (deltas.get(WSOL_MINT) ?? 0) + sol);
  }

  // Ignore rent-sized SOL moves (opening/closing token accounts) when a token moved.
  const tokenMoved = [...deltas].some(([m, d]) => m !== WSOL_MINT && Math.abs(d) > DUST);
  const moves = [...deltas]
    .filter(([m, d]) => Math.abs(d) > (m === WSOL_MINT && tokenMoved ? 0.0025 : DUST))
    .map(([mint, d]) => ({ mint, d }));
  const ins = moves.filter((m) => m.d > 0).sort((a, b) => b.d - a.d);
  const outs = moves.filter((m) => m.d < 0).sort((a, b) => a.d - b.d);

  // Native staking: SOL goes into (or comes back from) a stake account.
  if (!tx.failed && tx.accountKeys.includes(STAKE_PROGRAM)) {
    const solOut = outs.find((m) => m.mint === WSOL_MINT);
    const solIn = ins.find((m) => m.mint === WSOL_MINT);
    if (solOut) {
      return { ...base, kind: "stake", title: "Staked SOL", amount: `-${fmtActivityAmount(solOut.d)} SOL`, positive: false };
    }
    if (solIn) {
      return { ...base, kind: "stake", title: "Withdrew stake", amount: `+${fmtActivityAmount(solIn.d)} SOL`, positive: true };
    }
    return { ...base, kind: "stake", title: "Unstaked SOL", amount: "", positive: false };
  }

  if (!tx.failed && ins.length > 0 && outs.length > 0) {
    const i = ins[0];
    const o = outs[0];
    // Paying for one NFT is a purchase, not a swap; the line shows the price.
    if (isSingleNft(tx, i.mint, i.d) && !isSingleNft(tx, o.mint, o.d)) {
      return {
        ...base,
        kind: "buy",
        title: `Bought ${symbolOf(i.mint)}`,
        amount: `-${fmtActivityAmount(o.d)} ${symbolOf(o.mint)}`,
        positive: false,
      };
    }
    if (isSingleNft(tx, o.mint, o.d) && !isSingleNft(tx, i.mint, i.d)) {
      return {
        ...base,
        kind: "sell",
        title: `Sold ${symbolOf(o.mint)}`,
        amount: `+${fmtActivityAmount(i.d)} ${symbolOf(i.mint)}`,
        positive: true,
      };
    }
    return {
      ...base,
      kind: "swap",
      title: `Swap ${symbolOf(o.mint)} → ${symbolOf(i.mint)}`,
      amount: `+${fmtActivityAmount(i.d)} ${symbolOf(i.mint)}`,
      positive: true,
    };
  }
  if (!tx.failed && ins.length > 0) {
    const i = ins[0];
    const from = counterparty(tx, owner, i.mint, true);
    return {
      ...base,
      kind: "received",
      title: from ? `Received from ${short(from)}` : `Received ${symbolOf(i.mint)}`,
      amount: `+${fmtActivityAmount(i.d)} ${symbolOf(i.mint)}`,
      positive: true,
    };
  }
  if (!tx.failed && outs.length > 0) {
    const o = outs[0];
    const to = counterparty(tx, owner, o.mint, false);
    return {
      ...base,
      kind: "sent",
      title: to ? `Sent to ${short(to)}` : `Sent ${symbolOf(o.mint)}`,
      amount: `-${fmtActivityAmount(o.d)} ${symbolOf(o.mint)}`,
      positive: false,
    };
  }
  return {
    ...base,
    kind: "other",
    title: tx.failed ? "Transaction failed" : "App interaction",
    amount: "",
    positive: false,
  };
}

/** Names learned from token metadata, kept for the whole visit. */
const knownNames = new Map<string, string>();

type NamesFetch = (mints: string[]) => Promise<Record<string, string>>;

const fetchNames: NamesFetch = async (mints) => {
  const res = await fetch(`/api/token-names?mints=${encodeURIComponent(mints.join(","))}`);
  if (!res.ok) return {};
  const { symbols } = (await res.json()) as { symbols?: Record<string, string> };
  return symbols ?? {};
};

/**
 * Tokens the price feed does not know would show as "FH5j…". Their symbols are
 * looked up once (Jupiter, then on-chain metadata) before the lines are
 * written; if that fails, the short form stays.
 */
export async function withTokenNames(
  txs: (ActivityTx | null)[],
  symbolOf: (mint: string) => string,
  load: NamesFetch = fetchNames
): Promise<(mint: string) => string> {
  const lookup = (mint: string) => knownNames.get(mint) ?? symbolOf(mint);
  const missing = new Set<string>();
  for (const tx of txs) {
    for (const b of [...(tx?.preTokenBalances ?? []), ...(tx?.postTokenBalances ?? [])]) {
      if (lookup(b.mint).endsWith("…")) missing.add(b.mint);
    }
  }
  if (missing.size > 0) {
    try {
      const symbols = await load([...missing].slice(0, 50));
      for (const [mint, sym] of Object.entries(symbols)) knownNames.set(mint, sym);
    } catch {
      // keep the short form
    }
  }
  return lookup;
}

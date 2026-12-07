"use client";

import React, { useCallback, useEffect, useState } from "react";
import { PublicKey, type Connection, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  Loader2,
  ShoppingBag,
  Sprout,
  Tag,
  type LucideIcon,
} from "lucide-react";
import { Modal } from "./WalletActions";
import { describeActivity, withTokenNames, type ActivityItem, type ActivityTx } from "@/lib/activity";
import { explorerTxUrl } from "@/lib/walletOps";
import { timeAgo } from "@/lib/weatherUi";

const ICONS: Record<ActivityItem["kind"], LucideIcon> = {
  swap: ArrowLeftRight,
  buy: ShoppingBag,
  sell: Tag,
  received: ArrowDownToLine,
  sent: ArrowUpRight,
  stake: Sprout,
  other: Activity,
};

function toActivityTx(signature: string, t: ParsedTransactionWithMeta): ActivityTx {
  const meta = t.meta;
  const lite = (list: NonNullable<typeof meta>["preTokenBalances"]) =>
    (list ?? []).map((b) => ({
      accountIndex: b.accountIndex,
      mint: b.mint,
      owner: b.owner,
      uiAmount: b.uiTokenAmount.uiAmount,
      decimals: b.uiTokenAmount.decimals,
    }));
  return {
    signature,
    blockTime: t.blockTime ?? null,
    failed: Boolean(meta?.err),
    accountKeys: t.transaction.message.accountKeys.map((k) => k.pubkey.toBase58()),
    preBalances: meta?.preBalances ?? [],
    postBalances: meta?.postBalances ?? [],
    fee: meta?.fee ?? 0,
    preTokenBalances: lite(meta?.preTokenBalances),
    postTokenBalances: lite(meta?.postTokenBalances),
  };
}

/** Reads `limit` transactions after `before` and describes them for the owner. */
async function loadActivity(
  connection: Connection,
  owner: string,
  symbolOf: (mint: string) => string,
  limit: number,
  before?: string
): Promise<{ items: ActivityItem[]; last: string | null; more: boolean }> {
  const sigs = await connection.getSignaturesForAddress(new PublicKey(owner), { limit, before });
  const txs = await Promise.all(
    sigs.map((s) =>
      connection.getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null)
    )
  );
  const parsed = txs.map((t, i) => (t ? toActivityTx(sigs[i].signature, t) : null));
  const named = await withTokenNames(parsed, symbolOf);
  const items: ActivityItem[] = [];
  for (const tx of parsed) if (tx) items.push(describeActivity(tx, owner, named));
  return { items, last: sigs.at(-1)?.signature ?? null, more: sigs.length === limit };
}

function ActivityRows({ items }: { items: ActivityItem[] }) {
  return (
    <div className="divide-y divide-white/10">
      {items.map((a) => {
        const Icon = ICONS[a.kind];
        const when = a.blockTime ? timeAgo(new Date(a.blockTime * 1000).toISOString()) : "";
        return (
          <a
            key={a.signature}
            href={explorerTxUrl(a.signature)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
              <Icon className="h-4 w-4 text-white" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-white">{a.title}</span>
              <span className={`block text-[11px] ${a.failed ? "text-[#FCA5A5]" : "text-white/65"}`}>
                {a.failed ? "Failed" : "Confirmed"}
                {when && ` · ${when}`}
              </span>
            </span>
            {a.amount && (
              <span
                className={`shrink-0 font-mono-num text-sm font-semibold ${
                  a.positive ? "text-[#FFE27A]" : "text-white"
                }`}
              >
                {a.amount}
              </span>
            )}
          </a>
        );
      })}
    </div>
  );
}

/** Full history, 15 at a time. */
function HistorySheet({
  owner,
  symbolOf,
  onClose,
}: {
  owner: string;
  symbolOf: (mint: string) => string;
  onClose: () => void;
}) {
  const { connection } = useConnection();
  const [items, setItems] = useState<ActivityItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [more, setMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  const loadMore = useCallback(
    async (before?: string) => {
      setLoading(true);
      setFailed(false);
      try {
        const page = await loadActivity(connection, owner, symbolOf, 15, before);
        setItems((prev) => [...prev, ...page.items]);
        setCursor(page.last);
        setMore(page.more);
      } catch {
        setFailed(true);
      } finally {
        setLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [connection, owner]
  );

  useEffect(() => {
    void loadMore();
  }, [loadMore]);

  return (
    <Modal title="Activity" subtitle="Every transaction of this wallet, newest first" onClose={onClose}>
      <div className="-mx-5 border-y border-white/10">
        {items.length > 0 && <ActivityRows items={items} />}
        {!loading && !failed && items.length === 0 && (
          <p className="px-5 py-4 text-xs text-white/70">No activity yet.</p>
        )}
      </div>
      {failed && <p className="mt-3 text-xs text-[#FCA5A5]">Could not load more. Try again.</p>}
      {(more || failed) && (
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadMore(cursor ?? undefined)}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border border-white/20 text-sm font-medium text-white disabled:opacity-60"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {loading ? "Reading the chain…" : "Load more"}
        </button>
      )}
    </Modal>
  );
}

/** Last 5 transactions of the connected wallet, read from the chain. */
export function RecentActivity({
  owner,
  symbolOf,
  refreshKey,
}: {
  owner: string;
  symbolOf: (mint: string) => string;
  /** Changes after a send/swap or a refresh, to read the chain again. */
  refreshKey: string;
}) {
  const { connection } = useConnection();
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    loadActivity(connection, owner, symbolOf, 5)
      .then((page) => alive && setItems(page.items))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
    // symbolOf is rebuilt every render; the owner and refreshKey are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, owner, refreshKey]);

  return (
    <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
          Recent activity
        </span>
        {items && items.length > 0 && (
          <button type="button" onClick={() => setShowAll(true)} className="text-[11px] font-semibold text-[#FFE27A]">
            See all
          </button>
        )}
      </div>
      {failed ? (
        <p className="px-4 py-4 text-xs text-white/70">Activity is unavailable right now.</p>
      ) : items === null ? (
        <div className="flex items-center gap-2 px-4 py-4 text-xs text-white/70">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Reading your last transactions…
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 py-4 text-xs text-white/70">No activity yet.</p>
      ) : (
        <ActivityRows items={items} />
      )}
      {showAll && <HistorySheet owner={owner} symbolOf={symbolOf} onClose={() => setShowAll(false)} />}
    </section>
  );
}

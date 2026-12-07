"use client";

import React, { useEffect, useState } from "react";
import { PublicKey, type ParsedTransactionWithMeta } from "@solana/web3.js";
import { useConnection } from "@solana/wallet-adapter-react";
import {
  Activity,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpRight,
  Loader2,
  type LucideIcon,
} from "lucide-react";
import { describeActivity, type ActivityItem, type ActivityTx } from "@/lib/activity";
import { explorerTxUrl } from "@/lib/walletOps";
import { timeAgo } from "@/lib/weatherUi";

const ICONS: Record<ActivityItem["kind"], LucideIcon> = {
  swap: ArrowLeftRight,
  received: ArrowDownToLine,
  sent: ArrowUpRight,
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

  useEffect(() => {
    let alive = true;
    setFailed(false);
    (async () => {
      const sigs = await connection.getSignaturesForAddress(new PublicKey(owner), { limit: 5 });
      const txs = await Promise.all(
        sigs.map((s) =>
          connection
            .getParsedTransaction(s.signature, { maxSupportedTransactionVersion: 0 })
            .catch(() => null)
        )
      );
      const out: ActivityItem[] = [];
      txs.forEach((t, i) => {
        if (t) out.push(describeActivity(toActivityTx(sigs[i].signature, t), owner, symbolOf));
      });
      if (alive) setItems(out);
    })().catch(() => {
      if (alive) setFailed(true);
    });
    return () => {
      alive = false;
    };
    // symbolOf is rebuilt every render; the owner and refreshKey are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection, owner, refreshKey]);

  return (
    <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
      <div className="border-b border-white/10 px-4 py-2.5">
        <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
          Recent activity
        </span>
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
      )}
    </section>
  );
}

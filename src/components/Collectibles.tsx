"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, ImageOff, Loader2, ShieldAlert } from "lucide-react";
import { Modal } from "./WalletActions";
import type { Collectible } from "@/lib/collectibles";

const PREVIEW = 6;

/** Last list per wallet: shown at once on the next visit while a fresh one loads (DAS takes 3-6 s). */
const lastByOwner = new Map<string, Collectible[]>();

function nftUrl(id: string) {
  return `https://solscan.io/token/${id}`;
}

function Thumb({ c, onOpen }: { c: Collectible; onOpen: () => void }) {
  const [broken, setBroken] = useState(false);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative aspect-square overflow-hidden rounded-2xl border border-white/10 bg-white/[0.06] text-left"
      aria-label={c.name}
    >
      {c.image && !broken && !c.spam ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={c.image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="h-full w-full object-cover transition group-active:scale-[0.98]"
        />
      ) : (
        <span className="flex h-full w-full items-center justify-center">
          {c.spam ? <ShieldAlert className="h-6 w-6 text-[#F59E0B]" /> : <ImageOff className="h-6 w-6 text-white/40" />}
        </span>
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 to-transparent px-2 pb-1.5 pt-4 text-[10px] font-medium text-white">
        {c.name}
      </span>
    </button>
  );
}

function Grid({ items, onOpen }: { items: Collectible[]; onOpen: (c: Collectible) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {items.map((c) => (
        <Thumb key={c.id} c={c} onOpen={() => onOpen(c)} />
      ))}
    </div>
  );
}

function DetailSheet({ c, onClose }: { c: Collectible; onClose: () => void }) {
  const [broken, setBroken] = useState(false);
  return (
    <Modal title={c.name} subtitle={c.collection ?? (c.compressed ? "Compressed NFT" : "NFT")} onClose={onClose}>
      <div className="space-y-4">
        {c.spam ? (
          <div className="flex gap-3 rounded-2xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3.5 text-sm text-white/90">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#F59E0B]" />
            <p>
              Sent to you unasked. Many airdrops like this are scams: do not visit sites it mentions and never
              sign anything it asks for. You can simply ignore it.
            </p>
          </div>
        ) : (
          c.image &&
          !broken && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={c.image}
              alt={c.name}
              referrerPolicy="no-referrer"
              onError={() => setBroken(true)}
              className="mx-auto max-h-[42dvh] w-full rounded-2xl object-contain"
            />
          )
        )}
        {c.description && !c.spam && <p className="text-sm leading-relaxed text-white/80">{c.description}</p>}
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-xs">
          <div className="flex justify-between gap-3">
            <span className="text-white/65">Type</span>
            <span>{c.compressed ? "Compressed NFT" : c.kind.replace("ProgrammableNFT", "Programmable NFT").replace("MplCoreAsset", "Core NFT").replace(/^V1_NFT$/, "NFT")}</span>
          </div>
          <div className="mt-2 flex justify-between gap-3">
            <span className="text-white/65">Address</span>
            <span className="font-mono-num">{`${c.id.slice(0, 4)}…${c.id.slice(-4)}`}</span>
          </div>
        </div>
        {!c.spam && (
          <a
            href={nftUrl(c.id)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border border-white/20 text-sm font-medium text-white"
          >
            View on Solscan <ExternalLink className="h-4 w-4" />
          </a>
        )}
      </div>
    </Modal>
  );
}

export function Collectibles({ owner, refreshKey }: { owner: string; refreshKey: unknown }) {
  const [items, setItems] = useState<Collectible[] | null>(() => lastByOwner.get(owner) ?? null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState<Collectible | null>(null);
  const [all, setAll] = useState<"real" | "spam" | null>(null);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    setItems(lastByOwner.get(owner) ?? null);
    fetch(`/api/collectibles?owner=${encodeURIComponent(owner)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()) as { items: Collectible[] };
      })
      .then((d) => {
        lastByOwner.set(owner, d.items);
        if (alive) setItems(d.items);
      })
      // Keep showing the last list if a refresh fails.
      .catch(() => alive && !lastByOwner.has(owner) && setFailed(true));
    return () => {
      alive = false;
    };
  }, [owner, refreshKey]);

  const real = (items ?? []).filter((c) => !c.spam);
  const spam = (items ?? []).filter((c) => c.spam);

  return (
    <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
          Collectibles{items ? ` · ${real.length}` : ""}
        </span>
        {real.length > PREVIEW && (
          <button type="button" onClick={() => setAll("real")} className="text-[11px] font-semibold text-[#FFE27A]">
            See all
          </button>
        )}
      </div>
      <div className="px-4 py-3">
        {failed ? (
          <p className="text-xs text-white/70">Collectibles are unavailable right now.</p>
        ) : items === null ? (
          <div className="flex items-center gap-2 text-xs text-white/70">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Looking for your NFTs…
          </div>
        ) : real.length === 0 ? (
          <p className="text-xs text-white/70">No NFTs yet.</p>
        ) : (
          <Grid items={real.slice(0, PREVIEW)} onOpen={setOpen} />
        )}
        {spam.length > 0 && (
          <button
            type="button"
            onClick={() => setAll("spam")}
            className="mt-3 flex items-center gap-1.5 text-[11px] text-white/70"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B]" />
            {spam.length} unasked {spam.length === 1 ? "airdrop" : "airdrops"} hidden
          </button>
        )}
      </div>

      {all && (
        <Modal
          title={all === "real" ? "Collectibles" : "Hidden airdrops"}
          subtitle={
            all === "real"
              ? `${real.length} NFTs in your wallet`
              : "Sent to you unasked, often scams. Never follow their links."
          }
          onClose={() => setAll(null)}
        >
          <Grid items={all === "real" ? real : spam} onOpen={setOpen} />
        </Modal>
      )}
      {open && <DetailSheet c={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

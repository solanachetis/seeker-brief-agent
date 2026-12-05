"use client";

import React from "react";
import {
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Loader2,
  Sun,
  type LucideIcon,
} from "lucide-react";
import type { MarketSnapshot } from "@/lib/coingecko";
import type { MorningBrief } from "@/lib/briefAgent";

/**
 * "Solana weather": one glance at how the market and your wallet are doing,
 * expressed as a weather forecast. Driven by live CoinGecko data (SOL 24h
 * change, news, wallet holdings) and the AI brief's warning signals.
 */

type Sky = { label: string; Icon: LucideIcon };

function skyFor(changePct: number | null): Sky {
  if (changePct === null) return { label: "Clear skies", Icon: CloudSun };
  if (changePct >= 3) return { label: "Sunny", Icon: Sun };
  if (changePct >= 0) return { label: "Mostly sunny", Icon: CloudSun };
  if (changePct > -3) return { label: "Cloudy", Icon: Cloud };
  if (changePct > -8) return { label: "Rainy", Icon: CloudRain };
  return { label: "Stormy", Icon: CloudLightning };
}

function fmtChange(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "";
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function SolanaWeather({
  snapshot,
  brief,
  loading,
  isOwnWallet,
  onOpenAlerts,
  onOpenNews,
  onOpenTokens,
}: {
  snapshot: MarketSnapshot | null;
  brief: MorningBrief | null;
  loading: boolean;
  /** True when the snapshot belongs to the connected wallet (not the demo). */
  isOwnWallet: boolean;
  onOpenAlerts: () => void;
  onOpenNews: () => void;
  onOpenTokens: () => void;
}) {
  if (!snapshot) {
    return (
      <section className="mb-4 flex min-h-[168px] items-center justify-center gap-2 rounded-[28px] bg-gradient-to-br from-[#9945FF] to-[#14F195]/80 p-5 text-sm text-white">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudSun className="h-5 w-5" />}
        Reading the Solana sky…
      </section>
    );
  }

  const change = snapshot.solChange24hPct ?? null;
  const sky = skyFor(change);
  const warnings = brief?.signals.filter((s) => s.severity === "warning").length ?? 0;
  const walletNews = snapshot.news.filter((n) => n.matchesWallet).length;
  const dropping = snapshot.holdings.filter(
    (h) => h.change24hPct !== null && h.change24hPct <= -10 && h.valueUsd >= 1
  );
  const time = new Date(snapshot.fetchedAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  const mood =
    change === null
      ? "Market data is loading."
      : change >= 3
        ? "Strong market today."
        : change >= 0
          ? "Calm market."
          : change > -3
            ? "Market is a bit soft."
            : change > -8
              ? "Market is falling."
              : "Heavy sell-off on Solana.";
  const alertLine = warnings > 0 ? `${plural(warnings, "AI alert")} to read` : "No AI alert";
  const walletLine = !isOwnWallet
    ? "connect to watch your wallet."
    : dropping.length > 0
      ? `${plural(dropping.length, "token")} in your wallet down over 10%.`
      : "nothing in your wallet at risk.";

  const tiles: Array<{
    key: string;
    title: string;
    Icon: LucideIcon;
    value: string;
    onClick: () => void;
  }> = [
    {
      key: "alerts",
      title: "AI alerts",
      Icon: warnings > 0 ? CloudRain : Sun,
      value: warnings > 0 ? plural(warnings, "alert") : "All clear",
      onClick: onOpenAlerts,
    },
    {
      key: "news",
      title: "News",
      Icon: walletNews > 0 ? CloudSun : Cloud,
      value: walletNews > 0 ? `${walletNews} for you` : `${snapshot.news.length} new`,
      onClick: onOpenNews,
    },
    {
      key: "tokens",
      title: "My tokens",
      Icon: !isOwnWallet ? Cloud : dropping.length > 0 ? CloudLightning : Sun,
      value: !isOwnWallet
        ? "Connect"
        : dropping.length > 0
          ? `${dropping.length} falling`
          : "All good",
      onClick: onOpenTokens,
    },
  ];

  return (
    <>
      <section className="relative mb-4 overflow-hidden rounded-[28px] bg-gradient-to-br from-[#9945FF] via-[#6B5CF6] to-[#14F195] p-5 text-white shadow-lg shadow-[#9945FF]/20">
        <sky.Icon
          aria-hidden
          className="pointer-events-none absolute -right-4 -top-4 h-28 w-28 text-white/90 drop-shadow"
          strokeWidth={1.5}
        />
        <p className="text-xs text-white/85">Solana today · {time}</p>
        <h2 className="mt-1 text-[28px] font-bold leading-tight">
          {sky.label}
          {change !== null ? `, ${fmtChange(change)}` : ""}
        </h2>
        <p className="mt-1 max-w-[230px] text-sm leading-snug text-white/95">
          {mood} {alertLine}, {walletLine}
        </p>
        {snapshot.solPriceUsd > 0 && (
          <p className="mt-3 inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-semibold">
            SOL ${snapshot.solPriceUsd.toFixed(2)}
          </p>
        )}
      </section>

      <div className="mb-4 grid grid-cols-3 gap-2">
        {tiles.map(({ key, title, Icon, value, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-[18px] bg-white/[0.08] px-2 py-3 text-center text-[11px] text-[#C9CEEA] transition hover:bg-white/[0.14]"
          >
            <span>{title}</span>
            <Icon className="h-6 w-6 text-white" />
            <span className="font-semibold text-white">{value}</span>
          </button>
        ))}
      </div>
    </>
  );
}

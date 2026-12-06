"use client";

import React, { useEffect } from "react";
import {
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Loader2,
  ShieldCheck,
  Sun,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { MarketSnapshot } from "@/lib/coingecko";
import type { MorningBrief } from "@/lib/briefAgent";
import type { ResolvedIdentity } from "@/lib/solanaIdentity";

/**
 * "Solana weather": one glance at how the market and your wallet are doing,
 * expressed as an iOS-Weather-inspired dynamic forecast. Driven by live
 * CoinGecko Pro data (SOL 24h change, 24h curve, news, holdings) and Seeker
 * identity (SGT + .skr).
 */

type SkyTheme = "clear" | "storm" | "night";
type Sky = { label: string; Icon: LucideIcon; theme: SkyTheme };

function skyFor(changePct: number | null, hasDanger: boolean): Sky {
  if (hasDanger) return { label: "Storm watch", Icon: CloudLightning, theme: "storm" };
  if (changePct === null) return { label: "Clear night", Icon: CloudSun, theme: "night" };
  if (changePct >= 3) return { label: "Sunny", Icon: Sun, theme: "clear" };
  if (changePct >= 1) return { label: "Clear skies", Icon: CloudSun, theme: "clear" };
  if (changePct > -3) return { label: "Calm night", Icon: Cloud, theme: "night" };
  if (changePct > -8) return { label: "Rainy", Icon: CloudRain, theme: "storm" };
  return { label: "Stormy", Icon: CloudLightning, theme: "storm" };
}

function fmtChange(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "";
  return `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function SolCurve24h({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 300;
  const h = 68;
  const padY = 8;

  const coords = points.map((p, i) => {
    const x = (i / (points.length - 1)) * w;
    const y = padY + (1 - (p - min) / span) * (h - padY * 2);
    return { x, y };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(" ");
  const areaPath = `${linePath} L${w} ${h} L0 ${h} Z`;
  const last = coords[coords.length - 1];

  return (
    <div className="mb-4 rounded-[22px] border border-white/15 bg-white/[0.10] p-4 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between text-[11px] uppercase tracking-wider text-white/75">
        <span>SOL 24h curve · CoinGecko</span>
        <span className="font-mono-num">
          L ${min.toFixed(2)} · H ${max.toFixed(2)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-[68px] w-full overflow-visible"
        role="img"
        aria-label="Solana 24 hour price curve"
      >
        <defs>
          <linearGradient id="solWeatherGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#14F195" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#14F195" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#solWeatherGrad)" />
        <path
          d={linePath}
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx={last.x} cy={last.y} r="3.5" fill="#14F195" stroke="#FFFFFF" strokeWidth="1.5" />
      </svg>
    </div>
  );
}

export function SolanaWeather({
  snapshot,
  brief,
  identity,
  loading,
  isOwnWallet,
  onOpenAlerts,
  onOpenNews,
  onOpenTokens,
}: {
  snapshot: MarketSnapshot | null;
  brief: MorningBrief | null;
  identity: ResolvedIdentity | null;
  loading: boolean;
  /** True when the snapshot belongs to the connected wallet (not the demo). */
  isOwnWallet: boolean;
  onOpenAlerts: () => void;
  onOpenNews: () => void;
  onOpenTokens: () => void;
}) {
  const change = snapshot?.solChange24hPct ?? null;
  const warnings = brief?.signals.filter((s) => s.severity === "warning").length ?? 0;
  const dropping =
    snapshot?.holdings.filter(
      (h) => h.change24hPct !== null && h.change24hPct <= -10 && h.valueUsd >= 1
    ) ?? [];
  const hasDanger = (isOwnWallet && dropping.length > 0) || warnings >= 3;
  const sky = skyFor(change, hasDanger);

  // Sync page sky gradient with live Solana weather state
  useEffect(() => {
    document.documentElement.dataset.sky = snapshot ? sky.theme : "night";
  }, [snapshot, sky.theme]);

  if (!snapshot) {
    return (
      <section className="mb-4 flex min-h-[168px] items-center justify-center gap-2 rounded-[28px] bg-gradient-to-br from-[#9945FF] to-[#14F195]/80 p-5 text-sm text-white">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudSun className="h-5 w-5" />}
        Reading the Solana sky…
      </section>
    );
  }

  const walletNews = snapshot.news.filter((n) => n.matchesWallet).length;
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

  const heroGradient =
    sky.theme === "clear"
      ? "from-[#2F80D8] via-[#4596E6] to-[#14F195]/85 shadow-[#2F80D8]/25"
      : sky.theme === "storm"
        ? "from-[#353D4D] via-[#4C5568] to-[#232936] shadow-black/30"
        : "from-[#9945FF] via-[#6B5CF6] to-[#14F195] shadow-[#9945FF]/20";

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

  const topMovers = snapshot.holdings.filter((h) => h.valueUsd >= 0.5).slice(0, 4);

  return (
    <>
      <section
        className={`relative mb-4 overflow-hidden rounded-[28px] bg-gradient-to-br ${heroGradient} p-5 text-white shadow-lg`}
      >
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
        <p className="mt-1 max-w-[240px] text-sm leading-snug text-white/95">
          {mood} {alertLine}, {walletLine}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {snapshot.solPriceUsd > 0 && (
            <span className="inline-block rounded-full bg-white/20 px-3 py-1 font-mono-num text-xs font-semibold">
              SOL ${snapshot.solPriceUsd.toFixed(2)}
            </span>
          )}
          {identity?.hasSgt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#14F195]/25 px-3 py-1 text-xs font-semibold text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-[#14F195]" />
              Seeker Genesis
            </span>
          )}
          {identity?.domain && (
            <span className="inline-block rounded-full bg-black/25 px-3 py-1 font-mono-num text-xs font-semibold text-white">
              {identity.domain}
            </span>
          )}
        </div>
      </section>

      <div className="mb-4 grid grid-cols-3 gap-2">
        {tiles.map(({ key, title, Icon, value, onClick }) => (
          <button
            key={key}
            type="button"
            onClick={onClick}
            className="flex min-h-[96px] flex-col items-center justify-center gap-1 rounded-[18px] border border-white/10 bg-white/[0.10] px-2 py-3 text-center text-[11px] text-white/80 backdrop-blur-md transition hover:bg-white/[0.16]"
          >
            <span>{title}</span>
            <Icon className="h-6 w-6 text-white" />
            <span className="font-semibold text-white">{value}</span>
          </button>
        ))}
      </div>

      {/* 24h SOL Weather Curve from CoinGecko */}
      <SolCurve24h points={snapshot.solSparkline24h ?? []} />

      {/* Compact iOS-Weather-style cards: Seeker Identity + Network/Staking */}
      <div className="mb-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-[20px] border border-white/10 bg-white/[0.10] p-3.5 backdrop-blur-md">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-white/70">
            Seeker Identity
          </p>
          <p className="mt-1 truncate text-lg font-semibold text-white">
            {identity?.domain ? identity.domain : identity?.hasSgt ? "SGT ✓" : "Standard"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/75">
            {identity?.hasSgt
              ? "Genesis Token verified on-chain"
              : identity?.domain
                ? "AllDomains .skr active"
                : "Connect Seeker for SGT & .skr"}
          </p>
        </div>

        <div className="rounded-[20px] border border-white/10 bg-white/[0.10] p-3.5 backdrop-blur-md">
          <p className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-white/70">
            <Zap className="h-3 w-3 text-[#14F195]" />
            {snapshot.stakedSol > 0 ? "Native Staking" : "Network Fees"}
          </p>
          <p className="mt-1 font-mono-num text-lg font-semibold text-white">
            {snapshot.stakedSol > 0 ? `${snapshot.stakedSol.toFixed(2)} SOL` : "Low"}
          </p>
          <p className="mt-0.5 text-[11px] leading-snug text-white/75">
            {snapshot.stakedSol > 0
              ? `${plural(snapshot.stakeAccountsCount, "stake account")} active`
              : "≈ $0.0003 / tx · Solana fast"}
          </p>
        </div>
      </div>

      {/* Compact 24h Token Bars (iOS Weather forecast list style) */}
      {topMovers.length > 0 && (
        <div className="mb-4 rounded-[22px] border border-white/10 bg-white/[0.10] px-4 py-3 backdrop-blur-md">
          <p className="mb-2 border-b border-white/15 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/70">
            Wallet Forecast · 24h Momentum
          </p>
          <div className="divide-y divide-white/10">
            {topMovers.map((h) => {
              const pct = h.change24hPct ?? 0;
              // Map -15%..+15% into bar width/position
              const clamped = Math.max(-15, Math.min(15, pct));
              const fillPct = Math.round(((clamped + 15) / 30) * 100);
              return (
                <div
                  key={`${h.address}-${h.symbol}`}
                  className="flex items-center gap-3 py-2 text-xs"
                >
                  <span className="w-14 truncate font-semibold text-white">{h.symbol}</span>
                  <span className="w-16 text-right font-mono-num text-[11px] text-white/75">
                    ${h.priceUsd >= 1 ? h.priceUsd.toFixed(2) : h.priceUsd.toFixed(4)}
                  </span>
                  <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-black/25">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#FF9A5A] via-[#FFE27A] to-[#14F195]"
                      style={{ width: `${Math.max(8, fillPct)}%` }}
                    />
                  </div>
                  <span
                    className={`w-14 text-right font-mono-num text-[11px] font-semibold ${
                      pct >= 0 ? "text-[#14F195]" : "text-[#FCA5A5]"
                    }`}
                  >
                    {h.change24hPct != null ? fmtChange(h.change24hPct) : "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}

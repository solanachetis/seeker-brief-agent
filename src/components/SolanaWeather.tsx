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
  type LucideIcon,
} from "lucide-react";
import type { MarketSnapshot } from "@/lib/coingecko";
import type { MorningBrief } from "@/lib/briefAgent";
import type { ResolvedIdentity } from "@/lib/solanaIdentity";

/**
 * Pure iOS-Weather-inspired Solana forecast:
 * - Zero neon green, 100% weather sky palette (Clear blue, Storm slate, Starry night).
 * - Designed so anyone understands the state of Solana and their wallet in 3 seconds.
 */

type SkyTheme = "clear" | "storm" | "night";
type Sky = { label: string; Icon: LucideIcon; theme: SkyTheme; iconColor: string };

function skyFor(changePct: number | null, hasDanger: boolean): Sky {
  if (hasDanger) {
    return { label: "Storm watch", Icon: CloudLightning, theme: "storm", iconColor: "text-[#FDE68A]" };
  }
  if (changePct === null) {
    return { label: "Clear night", Icon: CloudSun, theme: "night", iconColor: "text-[#E0E7FF]" };
  }
  if (changePct >= 3) {
    return { label: "Sunny", Icon: Sun, theme: "clear", iconColor: "text-[#FFE27A]" };
  }
  if (changePct >= 1) {
    return { label: "Clear skies", Icon: CloudSun, theme: "clear", iconColor: "text-[#FFE27A]" };
  }
  if (changePct > -3) {
    return { label: "Calm night", Icon: Cloud, theme: "night", iconColor: "text-[#DBEAFE]" };
  }
  if (changePct > -8) {
    return { label: "Rainy", Icon: CloudRain, theme: "storm", iconColor: "text-[#CBD5E1]" };
  }
  return { label: "Stormy", Icon: CloudLightning, theme: "storm", iconColor: "text-[#FDE68A]" };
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
  const h = 64;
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
    <div className="mb-4 rounded-[24px] border border-white/15 bg-white/[0.14] p-4 backdrop-blur-md">
      <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-white/80">
        <span>SOL · Last 24h</span>
        <span className="font-mono-num">
          ${min.toFixed(2)} – ${max.toFixed(2)}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-[64px] w-full overflow-visible"
        role="img"
        aria-label="Solana 24 hour price curve"
      >
        <defs>
          <linearGradient id="solWeatherGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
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
        <circle cx={last.x} cy={last.y} r="3.5" fill="#FFFFFF" />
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
  onOpenNews,
}: {
  snapshot: MarketSnapshot | null;
  brief: MorningBrief | null;
  identity: ResolvedIdentity | null;
  loading: boolean;
  isOwnWallet: boolean;
  onOpenNews: () => void;
}) {
  const change = snapshot?.solChange24hPct ?? null;
  const warnings = brief?.signals.filter((s) => s.severity === "warning").length ?? 0;
  const dropping =
    snapshot?.holdings.filter(
      (h) => h.change24hPct !== null && h.change24hPct <= -10 && h.valueUsd >= 1
    ) ?? [];
  const hasDanger = (isOwnWallet && dropping.length > 0) || warnings >= 3;
  const sky = skyFor(change, hasDanger);

  useEffect(() => {
    document.documentElement.dataset.sky = snapshot ? sky.theme : "night";
  }, [snapshot, sky.theme]);

  if (!snapshot) {
    return (
      <section className="mb-4 flex min-h-[156px] items-center justify-center gap-2 rounded-[28px] border border-white/15 bg-white/[0.14] p-5 text-sm text-white backdrop-blur-md">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudSun className="h-5 w-5" />}
        Checking Solana weather…
      </section>
    );
  }

  const time = new Date(snapshot.fetchedAt).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });

  const simpleLine = !isOwnWallet
    ? "Connect your Seeker wallet to watch your tokens."
    : dropping.length > 0
      ? `${plural(dropping.length, "token")} down over 10% today.`
      : warnings > 0
        ? `${plural(warnings, "alert")} to read in News.`
        : "Everything in your wallet looks calm today.";

  const heroGradient =
    sky.theme === "clear"
      ? "from-[#3588E0] via-[#5AA9EC] to-[#7BC2F5] shadow-[#1e5fa8]/30"
      : sky.theme === "storm"
        ? "from-[#2F3542] via-[#475063] to-[#5D677A] shadow-black/30"
        : "from-[#171E4F] via-[#262B66] to-[#3A357A] shadow-black/30";

  return (
    <>
      <section
        className={`relative mb-4 overflow-hidden rounded-[28px] border border-white/20 bg-gradient-to-br ${heroGradient} p-5 text-white shadow-lg`}
      >
        <sky.Icon
          aria-hidden
          className={`pointer-events-none absolute -right-3 -top-3 h-24 w-24 ${sky.iconColor} opacity-90 drop-shadow`}
          strokeWidth={1.5}
        />
        <p className="text-xs font-medium text-white/80">Solana today · {time}</p>
        <h2 className="mt-1 text-[28px] font-semibold tracking-tight leading-tight">
          {sky.label}
          {change !== null ? `, ${fmtChange(change)}` : ""}
        </h2>
        <p className="mt-1.5 max-w-[250px] text-sm leading-snug text-white/90">
          {simpleLine}
        </p>

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {snapshot.solPriceUsd > 0 && (
            <span className="inline-block rounded-full bg-white/20 px-3 py-1 font-mono-num text-xs font-semibold backdrop-blur-sm">
              SOL ${snapshot.solPriceUsd.toFixed(2)}
            </span>
          )}
          {identity?.domain && (
            <span className="inline-block rounded-full bg-black/20 px-3 py-1 font-mono-num text-xs font-medium text-white">
              {identity.domain}
            </span>
          )}
          {identity?.hasSgt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-xs font-medium text-white">
              <ShieldCheck className="h-3.5 w-3.5 text-[#FFE27A]" />
              Seeker ✓
            </span>
          )}
          {warnings > 0 && (
            <button
              type="button"
              onClick={onOpenNews}
              className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#1B2240] transition hover:bg-white/90"
            >
              Read {plural(warnings, "alert")}
            </button>
          )}
        </div>
      </section>

      <SolCurve24h points={snapshot.solSparkline24h ?? []} />
    </>
  );
}

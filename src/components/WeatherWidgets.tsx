"use client";

import React from "react";
import {
  ArrowUpRight,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Flame,
  Lightbulb,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Sun,
  type LucideIcon,
} from "lucide-react";
import type { MarketSnapshot, WalletHolding } from "@/lib/coingecko";
import type { MorningBrief } from "@/lib/briefAgent";
import { fmtUsdShort } from "@/lib/answerFormat";
import {
  fmtAmount,
  fmtDayChange,
  fmtPriceShort,
  moodFor,
  range24hFor,
  walletDayChange,
  type Mood,
  type Temperature,
} from "@/lib/weatherUi";

const MOOD_ICON: Record<Mood, { Icon: LucideIcon; color: string; label: string }> = {
  hot: { Icon: Flame, color: "text-[#FDBA74]", label: "Hot" },
  sunny: { Icon: Sun, color: "text-[#FFE27A]", label: "Sunny" },
  fair: { Icon: CloudSun, color: "text-[#FFE27A]", label: "Fair" },
  cloudy: { Icon: Cloud, color: "text-white/85", label: "Cloudy" },
  rainy: { Icon: CloudRain, color: "text-[#CBD5E1]", label: "Rainy" },
  stormy: { Icon: CloudLightning, color: "text-[#FCA5A5]", label: "Stormy" },
  unknown: { Icon: Cloud, color: "text-white/50", label: "No data" },
};

export function MoodIcon({ mood, className = "h-4 w-4" }: { mood: Mood; className?: string }) {
  const { Icon, color, label } = MOOD_ICON[mood];
  return <Icon aria-label={label} className={`${className} ${color}`} strokeWidth={1.8} />;
}

function fmtPct(v: number | null | undefined, digits = 1): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(digits)}%`;
}

const tile = "rounded-[22px] border border-white/15 bg-slate-950/35 p-3.5 backdrop-blur-md";
const eyebrow = "text-[10px] font-semibold uppercase tracking-[0.12em] text-white/75";

/* ---------------- Wallet tab ---------------- */

/** Weather shown in the wallet hero ("Sunny +$64.20 (+4.5%)", "SOL $148.40 · H: $151 L: $141"). */
export interface HeroWeather {
  skyLabel: string;
  SkyIcon: LucideIcon;
  dayDeltaUsd: number | null;
  dayPct: number | null;
  solPrice: number;
  solLow: number | null;
  solHigh: number | null;
  alerts: number;
  hasSgt: boolean;
}

/** One centered block like the weather app's home: place, big number, sky, high/low. */
export function WalletHero({
  eyebrow,
  balance,
  detail,
  weather,
  demo = false,
  corner,
  chip,
  masked = false,
  onOpenNews,
}: {
  eyebrow: string;
  balance: string;
  detail?: React.ReactNode;
  weather: HeroWeather | null;
  demo?: boolean;
  corner?: React.ReactNode;
  /** Small pill above the eyebrow (wallet name + copy). */
  chip?: React.ReactNode;
  /** Hide every dollar amount (balance and day change). */
  masked?: boolean;
  onOpenNews?: () => void;
}) {
  const up = (weather?.dayDeltaUsd ?? 0) >= 0;
  return (
    <div className="relative px-2 pb-1 pt-1 text-center">
      {corner && <div className="absolute -right-1 -top-1">{corner}</div>}
      {chip && <div className="mb-2 flex justify-center px-20">{chip}</div>}
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/85">
        {eyebrow}
        {weather ? ` · ${weather.skyLabel}` : ""}
      </p>
      {demo && (
        <span className="mt-1.5 inline-block rounded-full border border-[#FFE27A]/50 bg-[#FFE27A]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-[#FFE27A]">
          Demo preview
        </span>
      )}
      <p className="mt-1 font-mono-num text-[48px] font-light leading-[1.05] tracking-tight text-white">
        {masked ? "••••••" : balance}
      </p>
      {weather && (
        <p
          className={`mt-1.5 inline-flex items-center gap-1.5 text-[15px] font-semibold ${
            up ? "text-[#FFE27A]" : "text-[#FCA5A5]"
          }`}
        >
          <weather.SkyIcon className="h-4 w-4" />
          {weather.skyLabel}
          {weather.dayDeltaUsd !== null && !masked && (
            <span className="font-mono-num">
              {" "}
              {fmtDayChange(weather.dayDeltaUsd)}
              {weather.dayPct !== null ? ` (${fmtPct(weather.dayPct, Math.abs(weather.dayPct) < 0.1 ? 2 : 1)})` : ""}
            </span>
          )}
        </p>
      )}
      {weather && weather.solPrice > 0 && (
        <p className="mt-0.5 font-mono-num text-xs text-white/80">
          SOL ${weather.solPrice.toFixed(2)}
          {weather.solHigh !== null && weather.solLow !== null
            ? ` · H: ${fmtPriceShort(weather.solHigh)} L: ${fmtPriceShort(weather.solLow)}`
            : ""}
        </p>
      )}
      {detail && <p className="mt-1 font-mono-num text-[11px] text-white/65">{detail}</p>}
      {weather && (weather.hasSgt || weather.alerts > 0) && (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          {weather.hasSgt && (
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white">
              <ShieldCheck className="h-3 w-3 text-[#FFE27A]" />
              Seeker ✓
            </span>
          )}
          {weather.alerts > 0 && onOpenNews && (
            <button
              type="button"
              onClick={onOpenNews}
              className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#1B2240]"
            >
              Read {weather.alerts} {weather.alerts === 1 ? "alert" : "alerts"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function MiniCurve({ points }: { points: number[] }) {
  if (points.length < 2) {
    return <div className="mt-3 h-[44px] rounded-lg bg-white/5" />;
  }
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const w = 160;
  const h = 44;
  const coords = points.map((p, i) => ({
    x: (i / (points.length - 1)) * w,
    y: 4 + (1 - (p - min) / span) * (h - 8),
  }));
  const line = coords.map((c, i) => `${i ? "L" : "M"}${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const last = coords[coords.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-[44px] w-full overflow-visible" role="img" aria-label="SOL price over the last 24 hours">
      <defs>
        <linearGradient id="solTileGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#FFE27A" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#FFE27A" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill="url(#solTileGrad)" />
      <path d={line} fill="none" stroke="#FFE27A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last.x} cy={last.y} r="3" fill="#FFE27A" />
    </svg>
  );
}

/** Two widgets side by side: SOL 24h curve and wallet safety. */
export function WalletTiles({ snapshot }: { snapshot: MarketSnapshot }) {
  const curve = snapshot.solSparkline24h ?? [];
  const change = snapshot.solChange24hPct;
  const trend =
    change === null ? "No trend yet" : change >= 0 ? "Trending up" : "Trending down";
  const risky = snapshot.riskHoldingsCount;
  const priced = snapshot.holdings.length;
  return (
    <div className="mb-4 grid grid-cols-2 gap-3">
      <div className={tile}>
        <div className="flex items-center justify-between">
          <span className={eyebrow}>SOL 24h</span>
          <MoodIcon mood={moodFor(change)} className="h-4 w-4" />
        </div>
        <MiniCurve points={curve} />
        <div className="mt-2 text-xs text-white/85">
          {trend}
          {change !== null && <span className="font-mono-num text-white"> · {fmtPct(change)}</span>}
        </div>
      </div>

      <div className={tile}>
        <div className="flex items-center justify-between">
          <span className={eyebrow}>Safety</span>
          {risky === 0 ? (
            <ShieldCheck className="h-4 w-4 text-[#FFE27A]" />
          ) : (
            <ShieldAlert className="h-4 w-4 text-[#FCA5A5]" />
          )}
        </div>
        <div className={`mt-3 text-xl font-semibold leading-tight ${risky === 0 ? "text-[#FFE27A]" : "text-[#FCA5A5]"}`}>
          {risky === 0 ? "Clear sky" : "Clouds ahead"}
        </div>
        <div className="mt-1.5 text-xs leading-snug text-white/85">
          {risky === 0
            ? `${priced} ${priced === 1 ? "token" : "tokens"} with real liquidity`
            : `${risky} thin-liquidity ${risky === 1 ? "token" : "tokens"}`}
        </div>
        <div className="mt-0.5 text-xs text-white/70">Swap Guard on</div>
      </div>
    </div>
  );
}

function RangeBar({ position, up }: { position: number | null; up: boolean }) {
  const gradient = up
    ? "bg-gradient-to-r from-[#7DD3FC] to-[#FFE27A]"
    : "bg-gradient-to-r from-[#94A3B8] to-[#FCA5A5]";
  return (
    <div className="relative h-1.5 w-full rounded-full bg-white/15">
      {position !== null && (
        <>
          <div className={`absolute inset-0 rounded-full ${gradient}`} />
          <div
            className="absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#1B2240] bg-white"
            style={{ left: `${position * 100}%` }}
          />
        </>
      )}
    </div>
  );
}

/** Token rows like the "10-day forecast" of a weather app (phones). */
export function TokenForecastList({
  holdings,
  solCurve,
  onSelect,
  masked = false,
}: {
  holdings: WalletHolding[];
  solCurve: number[];
  onSelect: (h: WalletHolding) => void;
  /** "Hide balance" is on: no amounts, no dollar values. */
  masked?: boolean;
}) {
  return (
    <ul className="divide-y divide-white/15 md:hidden">
      {holdings.map((h) => {
        const r = range24hFor(h, solCurve);
        const up = (h.change24hPct ?? 0) >= 0;
        return (
          <li key={`f-${h.address}-${h.symbol}`}>
            <button
              type="button"
              onClick={() => onSelect(h)}
              className="flex min-h-[60px] w-full items-center gap-2.5 px-4 py-2.5 text-left active:bg-white/10"
            >
              <div className="w-[68px] min-w-0 shrink-0">
                <div className="flex items-center gap-1">
                  <span className="truncate text-sm font-semibold text-white">{h.symbol}</span>
                  {h.tier === "illiquid-risk" && (
                    <ShieldAlert aria-label="Thin liquidity" className="h-3 w-3 shrink-0 text-[#FCA5A5]" />
                  )}
                </div>
                <div className="truncate font-mono-num text-[10px] text-white/70">
                  {masked ? "•••" : fmtAmount(h.balance)}
                </div>
              </div>

              <MoodIcon mood={moodFor(h.change24hPct)} className="h-4 w-4 shrink-0" />

              <div className="flex min-w-0 flex-1 items-center gap-1.5 font-mono-num text-[10px] text-white/75">
                <span className="w-[50px] shrink-0 whitespace-nowrap text-right">{r ? fmtPriceShort(r.low) : "Low"}</span>
                <div className="min-w-[24px] flex-1">
                  <RangeBar position={r ? r.position : null} up={up} />
                </div>
                <span className="w-[50px] shrink-0 whitespace-nowrap">{r ? fmtPriceShort(r.high) : "High"}</span>
              </div>

              <div className="w-[62px] shrink-0 text-right">
                <div className="font-mono-num text-sm text-white">{masked ? "••••" : fmtUsdShort(h.valueUsd)}</div>
                <div
                  className={`font-mono-num text-[11px] ${
                    h.change24hPct === null ? "text-white/50" : up ? "text-[#FFE27A]" : "text-[#FCA5A5]"
                  }`}
                >
                  {fmtPct(h.change24hPct)}
                </div>
              </div>
              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-white/60" />
            </button>
          </li>
        );
      })}
      {holdings.length === 0 && (
        <li className="px-4 py-6 text-center text-xs text-white/80">No priced holdings found on this wallet.</li>
      )}
    </ul>
  );
}

/* ---------------- News tab ---------------- */

/** Gold card at the top of News: today's weather in two lines. */
export function DailyWeatherPoint({
  skyLabel,
  solChangePct,
  headline,
  time,
}: {
  skyLabel: string;
  solChangePct: number | null;
  headline: string;
  time: string;
}) {
  return (
    <section className="mb-4 rounded-[24px] border border-[#FFE27A]/45 bg-[#FFE27A]/[0.12] p-4 backdrop-blur-md">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#FFE27A]">
          <Sun className="h-3.5 w-3.5" />
          Today&apos;s weather report
        </span>
        <span className="font-mono-num text-[11px] text-white/70">{time}</span>
      </div>
      <p className="mt-2 text-sm font-semibold leading-snug text-white">
        Solana: {skyLabel.toLowerCase()}
        {solChangePct !== null ? ` (${fmtPct(solChangePct)} in 24h).` : "."}
      </p>
      <p className="mt-1 text-sm leading-snug text-white/90">{headline}</p>
    </section>
  );
}

/** Horizontal strip of hot and cold Solana tokens. */
export function TemperatureStrip({ temps }: { temps: Temperature[] }) {
  if (temps.length === 0) return null;
  return (
    <section className="mb-4 rounded-[24px] border border-white/15 bg-slate-950/35 p-3.5 backdrop-blur-md">
      <div className="mb-2.5 flex items-center justify-between">
        <span className={eyebrow}>Solana temperatures · 24h</span>
        <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-white/60">Hot / Cold</span>
      </div>
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {temps.map((t) => (
          <div
            key={t.symbol}
            className="flex min-w-[74px] flex-1 flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.06] px-2 py-2.5"
          >
            <span className="max-w-full truncate text-xs font-semibold text-white">{t.symbol}</span>
            {t.changePct >= 10 ? (
              <Flame aria-label="Hot" className="h-5 w-5 text-[#FDBA74]" />
            ) : t.changePct >= 0 ? (
              <Sun aria-label="Warm" className="h-5 w-5 text-[#FFE27A]" />
            ) : (
              <Snowflake aria-label="Cold" className="h-5 w-5 text-[#BFDBFE]" />
            )}
            <span className={`font-mono-num text-[11px] ${t.changePct >= 0 ? "text-[#FFE27A]" : "text-[#FCA5A5]"}`}>
              {fmtPct(t.changePct)}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

const NEWS_MOOD: Record<"sunny" | "cloudy" | "stormy", Mood> = {
  sunny: "sunny",
  cloudy: "cloudy",
  stormy: "stormy",
};

export function NewsMoodBadge({ mood }: { mood: "sunny" | "cloudy" | "stormy" }) {
  return (
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/10">
      <MoodIcon mood={NEWS_MOOD[mood]} className="h-3.5 w-3.5" />
    </span>
  );
}

/* ---------------- Assistant tab ---------------- */

/** "Your report in 10 seconds": 3 short lines from data already loaded. */
export function AssistantBulletin({
  snapshot,
  brief,
  isOwnWallet,
}: {
  snapshot: MarketSnapshot;
  brief: MorningBrief;
  isOwnWallet: boolean;
}) {
  const { deltaUsd, leader } = walletDayChange(snapshot.holdings);
  const who = isOwnWallet ? "Your wallet" : "This wallet";
  const moneyLine =
    snapshot.holdings.length === 0
      ? "no priced tokens yet."
      : `${fmtDayChange(deltaUsd)} today${
          leader ? `, led by ${leader.symbol} (${fmtPct(leader.changePct)})` : ""
        }.`;
  // Icon follows the wallet's own day: sun when it rises, cloud or rain when it falls.
  const walletValue = snapshot.holdings.reduce((s, h) => s + (h.valueUsd > 0 ? h.valueUsd : 0), 0);
  const base = walletValue - deltaUsd;
  const dayMood = moodFor(
    snapshot.holdings.length === 0 || !(base > 0) ? null : (deltaUsd / base) * 100
  );
  const risky = snapshot.riskHoldingsCount;
  const safetyLine =
    risky === 0
      ? "no thin-liquidity tokens, Swap Guard is on."
      : `${risky} ${risky === 1 ? "token has" : "tokens have"} thin liquidity, check before swapping.`;
  const tip =
    brief.signals.find((s) => s.severity === "warning") ?? brief.signals[0] ?? null;
  const time = new Date(snapshot.fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  return (
    <section className="mb-4 rounded-[24px] border border-white/15 bg-slate-950/35 p-4 backdrop-blur-md">
      <div className="mb-3 flex items-center justify-between">
        <span className={eyebrow}>Your report in 10 seconds</span>
        <span className="font-mono-num text-[11px] text-white/70">{time}</span>
      </div>
      <ul className="space-y-2.5 text-sm leading-snug text-white/90">
        <li className="flex gap-2.5">
          <MoodIcon mood={dayMood} className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong className="font-semibold text-white">{who}:</strong> {moneyLine}
          </span>
        </li>
        <li className="flex gap-2.5">
          {risky === 0 ? (
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#FFE27A]" />
          ) : (
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#FCA5A5]" />
          )}
          <span>
            <strong className="font-semibold text-white">Safety:</strong> {safetyLine}
          </span>
        </li>
        {tip && (
          <li className="flex gap-2.5">
            <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[#FFE27A]" />
            <span>
              <strong className="font-semibold text-white">Remember:</strong> {tip.title.replace(/[.!\s]+$/, "")}.
            </span>
          </li>
        )}
      </ul>
    </section>
  );
}

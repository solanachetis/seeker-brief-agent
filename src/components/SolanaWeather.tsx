"use client";

import React, { useEffect } from "react";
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

/** Sky shown on the hero card; News reuses it so both screens tell the same weather. */
export function skyForSnapshot(
  snapshot: MarketSnapshot,
  brief: MorningBrief | null,
  isOwnWallet: boolean
): Sky & { warnings: number; dropping: MarketSnapshot["holdings"] } {
  const change = snapshot.solChange24hPct ?? null;
  const warnings = brief?.signals.filter((s) => s.severity === "warning").length ?? 0;
  const dropping = snapshot.holdings.filter(
    (h) => h.change24hPct !== null && h.change24hPct <= -10 && h.valueUsd >= 1
  );
  const hasDanger = (isOwnWallet && dropping.length > 0) || warnings >= 3;
  return { ...skyFor(change, hasDanger), warnings, dropping };
}

/** Tints the whole page with today's sky (clear / storm / night); shows a loader before data. */
export function SolanaWeather({
  snapshot,
  brief,
  loading,
  isOwnWallet,
}: {
  snapshot: MarketSnapshot | null;
  brief: MorningBrief | null;
  loading: boolean;
  isOwnWallet: boolean;
}) {
  const change = snapshot?.solChange24hPct ?? null;
  const sky = snapshot ? skyForSnapshot(snapshot, brief, isOwnWallet) : skyFor(change, false);

  useEffect(() => {
    document.documentElement.dataset.sky = snapshot ? sky.theme : "night";
  }, [snapshot, sky.theme]);

  if (!snapshot) {
    return (
      <section className="mb-4 flex items-center justify-center gap-2 py-6 text-sm text-white">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CloudSun className="h-5 w-5" />}
        Checking Solana weather…
      </section>
    );
  }

  // The sky itself is drawn in the wallet hero; this only tints the page.
  return null;
}

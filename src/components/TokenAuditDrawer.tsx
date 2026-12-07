"use client";

import React from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeftRight,
  CloudLightning,
  CloudSun,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Sun,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import type { WalletHolding } from "@/lib/coingecko";
import type { TokenAuditResult } from "@/lib/tokenAudit";
import { SOL_NATIVE_PLACEHOLDER } from "@/lib/coreAssets";
import { fmtUsdShort, shortenAddresses } from "@/lib/answerFormat";
import { auditSky, fmtAmount } from "@/lib/weatherUi";
import { CloseOnBack } from "@/lib/closeOnBack";

interface TokenAuditDrawerProps {
  holding: WalletHolding | null;
  audit: TokenAuditResult | null;
  loading: boolean;
  error: string | null;
  showApi: boolean;
  onClose: () => void;
  /** When set (a token you hold, or one scanned), shows a "Swap this token" button. */
  onSwap?: () => void;
}

function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return fmtUsdShort(v);
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function Sparkline({ points, positive }: { points: number[]; positive: boolean }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const width = 320;
  const height = 72;
  const coords = points
    .map((p, i) => {
      const x = (i / (points.length - 1)) * width;
      const y = height - 6 - ((p - min) / range) * (height - 12);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-20 w-full rounded-xl border border-white/10 bg-black/20"
      preserveAspectRatio="none"
    >
      <polyline
        fill="none"
        stroke={positive ? "#FFE27A" : "#EF4444"}
        strokeWidth="2"
        points={coords}
      />
    </svg>
  );
}

export function TokenAuditDrawer({
  holding,
  audit,
  loading,
  error,
  showApi,
  onClose,
  onSwap,
}: TokenAuditDrawerProps) {
  if (!holding || typeof document === "undefined") return null;

  const isCore = holding.tier === "core" || audit?.coreAsset === true;
  const isNativeSol =
    holding.tokenType === "native" || holding.address === SOL_NATIVE_PLACEHOLDER;

  // Portal to <body>: a backdrop-filter ancestor (the glass wallet card) would
  // otherwise trap this fixed drawer inside the card.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70" onClick={onClose}>
      <CloseOnBack onClose={onClose} />
      <div
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-[28px] border border-white/10 bg-[#1B1F45] text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5">
          <span className="h-1 w-10 rounded-full bg-white/25" />
        </div>
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-3">
          <div className="min-w-0">
            <h2 className="truncate text-xl font-semibold text-white">
              {isNativeSol
                ? "Solana (SOL)"
                : audit?.name && audit.name !== holding.symbol
                ? `${audit.name} (${holding.symbol})`
                : holding.name && holding.name !== holding.symbol
                  ? `${holding.name} (${holding.symbol})`
                  : holding.symbol}
            </h2>
            <p className="mt-0.5 font-mono-num text-xs text-white/70">
              {holding.balance > 0
                ? `${fmtAmount(holding.balance)} ${holding.symbol} in your wallet · ${fmtUsd(holding.valueUsd)}`
                : "Not in your wallet"}
              {holding.change24hPct !== null && holding.change24hPct !== undefined
                ? ` (${fmtPct(holding.change24hPct)})`
                : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close token audit"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 pb-4 pt-2">
          {audit && !loading && (() => {
            const sky = auditSky({
              concentrationVerdict: audit.concentrationVerdict,
              gtScore: audit.gtScore,
              liquidityUsd: holding.liquidityUsd,
              coreAsset: isCore,
            });
            const SkyIcon = sky.tone === "clear" ? Sun : sky.tone === "clouds" ? CloudSun : CloudLightning;
            const tone =
              sky.tone === "storm"
                ? "border-[#FCA5A5]/45 bg-[#7F1D1D]/25"
                : "border-[#FFE27A]/40 bg-[#FFE27A]/[0.08]";
            return (
              <>
                <div className={`rounded-2xl border p-3.5 ${tone}`}>
                  <p className={`inline-flex items-center gap-1.5 text-sm font-semibold ${sky.tone === "storm" ? "text-[#FCA5A5]" : "text-[#FFE27A]"}`}>
                    <SkyIcon className="h-4 w-4" />
                    {sky.title} (CoinGecko audit)
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-white/90">{sky.body}</p>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { k: "GT score", v: audit.gtScore !== null ? `${Math.round(audit.gtScore)}/100` : "—" },
                    { k: "Liquidity", v: fmtUsd(holding.liquidityUsd) },
                    { k: "Top 5", v: `${audit.top5ConcentrationPct}%` },
                  ].map((t) => (
                    <div key={t.k} className="rounded-2xl border border-white/10 bg-black/20 px-2 py-3 text-center">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-white/65">{t.k}</div>
                      <div className="mt-1 font-mono-num text-lg font-semibold text-[#FFE27A]">{t.v}</div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-black/20 px-3.5 py-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-white/85">
                    {isCore && <ShieldCheck className="h-3.5 w-3.5 text-[#FFE27A]" />}
                    {isNativeSol ? "Native SOL" : isCore ? "Verified Solana mint" : "Solana mint"}
                  </span>
                  {!isNativeSol && (
                    <span className="font-mono-num text-white/70">
                      {holding.address.slice(0, 4)}…{holding.address.slice(-4)}
                    </span>
                  )}
                </div>
              </>
            );
          })()}

          {loading && (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-4 font-mono-num text-xs text-[#FFE27A]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Running live onchain whale, trader &amp; chart audit...
            </div>
          )}

          {error && (
            <div className="flex items-center gap-2 border border-[#EF4444]/50 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {audit && !loading && (
            <>
              {/* 7D Sparkline */}
              {audit.sparkline7d.length >= 2 && (
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono-num text-[10px] uppercase tracking-wider text-[#B4BAD9]">
                    <span>7-Day Price Trend</span>
                    <span
                      className={
                        (audit.change7dPct ?? 0) >= 0
                          ? "text-[#FFE27A]"
                          : "text-[#EF4444]"
                      }
                    >
                      {fmtPct(audit.change7dPct)} (7d)
                    </span>
                  </div>
                  <Sparkline
                    points={audit.sparkline7d}
                    positive={(audit.change7dPct ?? 0) >= 0}
                  />
                </div>
              )}

              {/* Whale Concentration */}
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wider text-white">
                    <Users className="h-3.5 w-3.5 text-[#FFE27A]" />
                    Whale Concentration
                  </span>
                  {audit.concentrationVerdict === "high-whale-risk" && (
                    <span className="border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#F59E0B]">
                      HIGH WHALE RISK
                    </span>
                  )}
                  {audit.concentrationVerdict === "moderate" && (
                    <span className="border border-[#60A5FA]/40 bg-[#60A5FA]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#60A5FA]">
                      MODERATE
                    </span>
                  )}
                  {audit.concentrationVerdict === "core-liquidity" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#FFE27A]">
                      <ShieldCheck className="h-3 w-3" />
                      POOLS &amp; EXCHANGES
                    </span>
                  )}
                  {audit.concentrationVerdict === "healthy" && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#FFE27A]">
                      <ShieldCheck className="h-3 w-3" />
                      HEALTHY
                    </span>
                  )}
                </div>

                {audit.concentrationVerdict === "core-liquidity" && (
                  <p className="mt-2 text-[11px] leading-snug text-[#B4BAD9]">
                    Core Solana asset: its largest holders are DEX pools, bridges and
                    exchange wallets, not whales. Not a risk signal.
                  </p>
                )}

                <div className="mt-2.5 space-y-2 font-mono-num text-xs">
                  <div>
                    <div className="flex justify-between text-[11px] text-[#B4BAD9]">
                      <span>Top 5 Holders</span>
                      <span className="text-white">
                        {audit.top5ConcentrationPct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-white/10">
                      <div
                        className="h-full bg-[#FFE27A]"
                        style={{
                          width: `${Math.min(100, audit.top5ConcentrationPct)}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] text-[#B4BAD9]">
                      <span>Top 10 Holders</span>
                      <span className="text-white">
                        {audit.top10ConcentrationPct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full bg-white/10">
                      <div
                        className={`h-full ${
                          audit.concentrationVerdict === "high-whale-risk"
                            ? "bg-[#F59E0B]"
                            : "bg-[#60A5FA]"
                        }`}
                        style={{
                          width: `${Math.min(100, audit.top10ConcentrationPct)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {audit.holders.length > 0 && (
                  <div className="mt-3 divide-y divide-[#26292E] border-t border-white/10 pt-2 font-mono-num text-[11px]">
                    {audit.holders.slice(0, 5).map((h) => (
                      <div
                        key={h.address}
                        className="flex items-center justify-between py-1"
                      >
                        <span className="text-[#B4BAD9]">
                          #{h.rank} {h.address.slice(0, 4)}…{h.address.slice(-4)}
                        </span>
                        <span className="text-white">
                          {h.percentage.toFixed(2)}% ({fmtUsd(h.valueUsd)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Smart Money Top Traders */}
              {audit.traders.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                  <div className="mb-2 flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wider text-white">
                    <TrendingUp className="h-3.5 w-3.5 text-[#FFE27A]" />
                    Top Smart Money Traders
                  </div>
                  <div className="divide-y divide-[#26292E] font-mono-num text-[11px]">
                    {audit.traders.map((t) => (
                      <div
                        key={t.address}
                        className="flex items-center justify-between py-1.5"
                      >
                        <div>
                          <div className="text-white">
                            {t.address.slice(0, 5)}…{t.address.slice(-4)}
                          </div>
                          <div className="text-[10px] text-[#8189B3]">
                            {t.buyCount} buys / {t.sellCount} sells
                          </div>
                        </div>
                        <div className="text-right">
                          <div
                            className={
                              t.realizedPnlUsd >= 0
                                ? "text-[#FFE27A]"
                                : "text-[#EF4444]"
                            }
                          >
                            {fmtUsd(t.realizedPnlUsd)}
                          </div>
                          <div className="text-[10px] text-[#8189B3]">
                            realized PnL
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadata & Links */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2 font-mono-num text-[11px]">
                <span className="text-[#B4BAD9]">
                  GT Score:{" "}
                  <strong className="text-white">
                    {audit.gtScore !== null
                      ? `${audit.gtScore.toFixed(1)} / 100`
                      : "N/A"}
                  </strong>
                </span>
                <div className="flex items-center gap-3">
                  {audit.twitterHandle &&
                    /^[A-Za-z0-9_]{1,15}$/.test(audit.twitterHandle) && (
                      <a
                        href={`https://x.com/${audit.twitterHandle}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#FFE27A] hover:underline"
                      >
                        @{audit.twitterHandle}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  {audit.websites[0] &&
                    /^https?:\/\//i.test(audit.websites[0]) && (
                      <a
                        href={audit.websites[0]}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#FFE27A] hover:underline"
                      >
                        Website
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                </div>
              </div>

              {/* Show API Traces */}
              {showApi && audit.traces.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-black/20 p-3 font-mono-num text-[10px]">
                  <div className="mb-1.5 uppercase tracking-wider text-[#FFE27A]">
                    LIVE AUDIT ENDPOINTS
                  </div>
                  <div className="space-y-1 text-[#B4BAD9]">
                    {audit.traces.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between gap-2"
                      >
                        <span className="truncate">{shortenAddresses(t.endpoint)}</span>
                        <span
                          className={
                            t.status === "ok"
                              ? "shrink-0 text-[#FFE27A]"
                              : "shrink-0 text-[#EF4444]"
                          }
                        >
                          {t.httpStatus ?? "ERR"} · {t.latencyMs}ms
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {onSwap && (
          <div className="border-t border-white/10 px-5 pb-1 pt-3">
            <button
              type="button"
              onClick={onSwap}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-[#131C38] shadow-md transition active:scale-[0.98] hover:bg-white/95"
            >
              <ArrowLeftRight className="h-4 w-4" />
              Swap this token
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="border-t border-white/10 bg-black/20 px-4 py-2 text-right font-mono-num text-[10px] text-[#B4BAD9]">
          Data by Coingecko API
        </div>
      </div>
    </div>,
    document.body
  );
}

"use client";

import React, { useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Layers,
  Loader2,
  Newspaper,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { MarketSnapshot } from "@/lib/coingecko";
import type { MorningBrief } from "@/lib/briefAgent";
import type { ResolvedIdentity } from "@/lib/solanaIdentity";

interface BriefResponse {
  identity: ResolvedIdentity;
  snapshot: MarketSnapshot;
  brief: MorningBrief;
}

const SAMPLE_WALLETS = [
  {
    label: "Active Long-Tail Wallet",
    address: "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY",
  },
  {
    label: "Solana Treasury Sample",
    address: "vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg",
  },
];

function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(2)}K`;
  if (Math.abs(v) >= 1) return `$${v.toFixed(2)}`;
  if (v === 0) return "$0.00";
  return `$${v.toFixed(4)}`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function BriefDashboard() {
  const [walletInput, setWalletInput] = useState(SAMPLE_WALLETS[0].address);
  const [lang, setLang] = useState<"en" | "fr">("fr");
  const [showApi, setShowApi] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<BriefResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const fr = lang === "fr";

  async function runBrief(targetWallet?: string, targetLang?: "en" | "fr") {
    const w = (targetWallet ?? walletInput).trim();
    const l = targetLang ?? lang;
    if (!w) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: w, lang: l }),
      });
      const json = (await res.json()) as BriefResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }

  function handleCopyShare() {
    if (!data?.brief.shareText) return;
    void navigator.clipboard.writeText(data.brief.shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen bg-[#0D0E10] text-[#F3F4F6]">
      {/* Top Specification Bar */}
      <header className="border-b border-[#26292E] bg-[#141619]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center border border-[#14F195] bg-[#0D0E10] text-[#14F195]">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs font-semibold tracking-wider text-[#F3F4F6]">
                  SEEKER BRIEF AGENT
                </span>
                <span className="border border-[#26292E] bg-[#0D0E10] px-1.5 py-0.5 font-mono-num text-[10px] uppercase tracking-wider text-[#14F195]">
                  LONG TAIL // AI AGENT
                </span>
              </div>
              <p className="text-[11px] text-[#9CA3AF]">
                {fr
                  ? "Briefing quotidien Solana & actifs long-tail par wallet / .skr"
                  : "Daily Solana & long-tail portfolio briefing by wallet or .skr"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowApi((v) => !v)}
              className={`flex items-center gap-1.5 border px-2.5 py-1 font-mono-num text-[11px] uppercase tracking-wider transition ${
                showApi
                  ? "border-[#14F195] bg-[#14F195]/10 text-[#14F195]"
                  : "border-[#26292E] bg-[#0D0E10] text-[#9CA3AF] hover:border-[#3E434C]"
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              Show API
            </button>

            <div className="flex border border-[#26292E] bg-[#0D0E10]">
              {(["fr", "en"] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => {
                    setLang(code);
                    if (data) void runBrief(walletInput, code);
                  }}
                  className={`px-2.5 py-1 font-mono-num text-[11px] uppercase transition ${
                    lang === code
                      ? "bg-[#14F195] font-semibold text-[#0D0E10]"
                      : "text-[#9CA3AF] hover:text-white"
                  }`}
                >
                  {code}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        {/* Input Bar */}
        <section className="border border-[#26292E] bg-[#141619] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="wallet-input"
              className="font-mono-num text-[11px] uppercase tracking-wider text-[#9CA3AF]"
            >
              {fr
                ? "Adresse Solana ou domaine .skr Seeker ID"
                : "Solana Wallet Address or .skr Seeker ID"}
            </label>
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono-num text-[11px] text-[#9CA3AF] hover:text-[#14F195]"
            >
              Data by Coingecko API
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runBrief();
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
              <input
                id="wallet-input"
                type="text"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder={
                  fr
                    ? "Ex: nom.skr ou adresse base58 Solana..."
                    : "e.g. name.skr or base58 Solana address..."
                }
                className="w-full border border-[#26292E] bg-[#0D0E10] py-2.5 pl-9 pr-3 font-mono-num text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:border-[#14F195] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 border border-[#14F195] bg-[#14F195] px-5 py-2.5 font-mono-num text-xs font-semibold uppercase tracking-wider text-[#0D0E10] transition hover:bg-[#2ef5a3] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {fr ? "Scan en cours..." : "Scanning..."}
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {fr ? "Générer le Brief" : "Run Morning Brief"}
                </>
              )}
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-mono-num text-[11px] text-[#6B7280]">
              {fr ? "Démo rapide :" : "Quick demo:"}
            </span>
            {SAMPLE_WALLETS.map((s) => (
              <button
                key={s.address}
                type="button"
                onClick={() => {
                  setWalletInput(s.address);
                  void runBrief(s.address);
                }}
                className="border border-[#26292E] bg-[#0D0E10] px-2.5 py-1 font-mono-num text-[11px] text-[#D1D5DB] transition hover:border-[#14F195] hover:text-[#14F195]"
              >
                {s.label}
              </button>
            ))}
          </div>

          {error && (
            <div className="mt-3 flex items-center gap-2 border border-[#EF4444]/50 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </section>

        {/* Empty State */}
        {!data && !loading && (
          <section className="mt-6 grid gap-4 md:grid-cols-3">
            {[
              {
                icon: Layers,
                title: fr ? "1. Scan On-Chain & Long-Tail" : "1. Onchain & Long-Tail Scan",
                desc: fr
                  ? "Lit chaque token SPL / Token-2022 du wallet, sépare actifs majeurs vs long-tail et signale les pools illiquides."
                  : "Reads every SPL / Token-2022 balance, splits core vs long-tail holdings, and flags thin-liquidity spam.",
              },
              {
                icon: Newspaper,
                title: fr ? "2. Croisement News & Insights" : "2. News & Insights Matching",
                desc: fr
                  ? "Croise tes positions avec les flux CoinGecko /news, /insights, /search/trending et les pools DEX Solana en direct."
                  : "Cross-references your holdings with live CoinGecko /news, /insights, /search/trending and Solana DEX pools.",
              },
              {
                icon: Cpu,
                title: fr ? "3. Briefing Vérifiable" : "3. Verifiable AI Brief",
                desc: fr
                  ? "Chaque chiffre et signal affiche l'endpoint exact de l'API CoinGecko qui l'a produit (mode Show API)."
                  : "Every metric and signal cites the exact CoinGecko API endpoint and latency behind it (Show API mode).",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="border border-[#26292E] bg-[#141619] p-4"
              >
                <card.icon className="mb-3 h-5 w-5 text-[#14F195]" />
                <h2 className="text-sm font-semibold text-[#F3F4F6]">
                  {card.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9CA3AF]">
                  {card.desc}
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Live Brief Results */}
        {data && (
          <div className="mt-6 space-y-6">
            {/* Executive Brief Card */}
            <section className="border border-[#26292E] bg-[#141619]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26292E] px-4 py-2.5">
                <div className="flex items-center gap-2 font-mono-num text-[11px] uppercase tracking-wider text-[#14F195]">
                  <Activity className="h-3.5 w-3.5" />
                  {fr ? "Briefing Agent" : "Agent Morning Brief"}
                  <span className="border border-[#26292E] bg-[#0D0E10] px-1.5 py-0.5 text-[10px] text-[#9CA3AF]">
                    {data.brief.engine}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="inline-flex items-center gap-1.5 border border-[#26292E] bg-[#0D0E10] px-2.5 py-1 font-mono-num text-[11px] text-[#D1D5DB] hover:border-[#14F195] hover:text-[#14F195]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#14F195]" />
                      {fr ? "Copié" : "Copied"}
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      {fr ? "Copier le résumé X" : "Copy X Brief"}
                    </>
                  )}
                </button>
              </div>

              <div className="p-4">
                <h1 className="text-lg font-semibold tracking-tight text-[#F3F4F6] sm:text-xl">
                  {data.brief.headline}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-[#D1D5DB]">
                  {data.brief.summary}
                </p>

                {/* 4 Architectural KPI Cells */}
                <div className="mt-4 grid grid-cols-2 border border-[#26292E] bg-[#0D0E10] md:grid-cols-4">
                  <div className="border-b border-r border-[#26292E] p-3 md:border-b-0">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                      {fr ? "Valeur Solana" : "Solana Value"}
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-[#F3F4F6]">
                      {fmtUsd(data.snapshot.totalValueUsd)}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6B7280]">
                      {data.snapshot.totalHoldingsCount}{" "}
                      {fr ? "actifs" : "holdings"}
                    </div>
                  </div>

                  <div className="border-b border-[#26292E] p-3 md:border-b-0 md:border-r">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                      {fr ? "Exposition Long-Tail" : "Long-Tail Exposure"}
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-[#14F195]">
                      {data.brief.longTailExposurePct}%
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6B7280]">
                      {fmtUsd(data.snapshot.longTailValueUsd)}{" "}
                      {fr ? "liquides" : "liquid"}
                    </div>
                  </div>

                  <div className="border-r border-[#26292E] p-3">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                      {fr ? "PnL Wallet (Réalisé)" : "Wallet PnL (Realized)"}
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-[#F3F4F6]">
                      {fmtUsd(data.snapshot.pnl.totalRealizedPnlUsd)}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6B7280]">
                      {fr ? "Latent :" : "Unrealized:"}{" "}
                      {fmtUsd(data.snapshot.pnl.totalUnrealizedPnlUsd)}
                    </div>
                  </div>

                  <div className="p-3">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                      {fr ? "Alertes Liquidité" : "Liquidity Flags"}
                    </div>
                    <div
                      className={`mt-1 font-mono-num text-lg font-semibold ${
                        data.snapshot.riskHoldingsCount > 0
                          ? "text-[#F59E0B]"
                          : "text-[#14F195]"
                      }`}
                    >
                      {data.snapshot.riskHoldingsCount}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#6B7280]">
                      {fr ? "pools < $5K" : "pools < $5K"}
                    </div>
                  </div>
                </div>

                {/* Actionable Signals */}
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {data.brief.signals.map((sig) => {
                    const borderClass =
                      sig.severity === "opportunity"
                        ? "border-l-[#14F195]"
                        : sig.severity === "warning"
                        ? "border-l-[#F59E0B]"
                        : "border-l-[#60A5FA]";
                    return (
                      <div
                        key={sig.id}
                        className={`border border-[#26292E] border-l-2 ${borderClass} bg-[#0D0E10] p-3`}
                      >
                        <div className="text-xs font-semibold text-[#F3F4F6]">
                          {sig.title}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                          {sig.body}
                        </p>
                        {showApi && (
                          <div className="mt-2 font-mono-num text-[10px] text-[#6B7280]">
                            SOURCE: <span className="text-[#14F195]">{sig.citationEndpoint}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Holdings + Solana DEX Radar */}
            <div className="grid gap-6 lg:grid-cols-3">
              {/* Wallet Holdings Table */}
              <section className="border border-[#26292E] bg-[#141619] lg:col-span-2">
                <div className="flex items-center justify-between border-b border-[#26292E] px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-[#F3F4F6]">
                    {fr ? "Positions Solana (Top 15)" : "Solana Holdings (Top 15)"}
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#14F195]">
                      GET /onchain/wallets/…/balances
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#26292E] bg-[#0D0E10] font-mono-num text-[10px] uppercase tracking-wider text-[#9CA3AF]">
                        <th className="px-3 py-2">Token</th>
                        <th className="px-3 py-2">Tier</th>
                        <th className="px-3 py-2 text-right">
                          {fr ? "Valeur" : "Value"}
                        </th>
                        <th className="px-3 py-2 text-right">24h</th>
                        <th className="px-3 py-2 text-right">
                          {fr ? "Liquidité DEX" : "DEX Liq."}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#26292E]">
                      {data.snapshot.holdings.map((h) => (
                        <tr
                          key={`${h.address}-${h.symbol}`}
                          className="hover:bg-[#191C20]"
                        >
                          <td className="px-3 py-2">
                            <div className="font-semibold text-[#F3F4F6]">
                              {h.symbol}
                            </div>
                            <div className="max-w-[160px] truncate text-[11px] text-[#6B7280]">
                              {h.name}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {h.tier === "core" && (
                              <span className="border border-[#26292E] bg-[#0D0E10] px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#D1D5DB]">
                                CORE
                              </span>
                            )}
                            {h.tier === "long-tail" && (
                              <span className="border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#14F195]">
                                LONG-TAIL
                              </span>
                            )}
                            {h.tier === "illiquid-risk" && (
                              <span className="inline-flex items-center gap-1 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#F59E0B]">
                                <ShieldAlert className="h-3 w-3" />
                                THIN LIQ
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-[#F3F4F6]">
                            {fmtUsd(h.valueUsd)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono-num ${
                              (h.change24hPct ?? 0) >= 0
                                ? "text-[#14F195]"
                                : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(h.change24hPct)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-[#9CA3AF]">
                            {fmtUsd(h.liquidityUsd)}
                          </td>
                        </tr>
                      ))}
                      {data.snapshot.holdings.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-6 text-center text-xs text-[#6B7280]"
                          >
                            {fr
                              ? "Aucun token valorisé trouvé sur ce wallet."
                              : "No priced holdings found on this wallet."}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Solana Long-Tail DEX Pools */}
              <section className="border border-[#26292E] bg-[#141619]">
                <div className="flex items-center justify-between border-b border-[#26292E] px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wider text-[#F3F4F6]">
                    <Radar className="h-3.5 w-3.5 text-[#14F195]" />
                    {fr ? "Radar DEX Solana" : "Solana DEX Radar"}
                  </span>
                </div>
                <div className="divide-y divide-[#26292E]">
                  {data.snapshot.solanaTrendingPools.map((pool) => (
                    <div key={pool.poolAddress} className="p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#F3F4F6]">
                          {pool.name}
                        </span>
                        <span
                          className={`font-mono-num text-xs ${
                            (pool.change24hPct ?? 0) >= 0
                              ? "text-[#14F195]"
                              : "text-[#EF4444]"
                          }`}
                        >
                          {fmtPct(pool.change24hPct)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-[#9CA3AF]">
                        <span>Vol 24h: {fmtUsd(pool.volume24hUsd)}</span>
                        <span>Liq: {fmtUsd(pool.reserveUsd)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                {showApi && (
                  <div className="border-t border-[#26292E] bg-[#0D0E10] px-3 py-2 font-mono-num text-[10px] text-[#14F195]">
                    GET /onchain/networks/solana/trending_pools
                  </div>
                )}
              </section>
            </div>

            {/* News & CoinGecko Insights */}
            <div className="grid gap-6 md:grid-cols-2">
              <section className="border border-[#26292E] bg-[#141619]">
                <div className="flex items-center justify-between border-b border-[#26292E] px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-[#F3F4F6]">
                    {fr ? "Actus Marché (Croisées Wallet)" : "Live Market News"}
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#14F195]">
                      GET /news
                    </span>
                  )}
                </div>
                <div className="divide-y divide-[#26292E]">
                  {data.snapshot.news.slice(0, 5).map((item, idx) => (
                    <a
                      key={`${item.url}-${idx}`}
                      href={item.url}
                      target="_blank"
                      rel="noreferrer"
                      className="block p-3 transition hover:bg-[#191C20]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-[#F3F4F6]">
                          {item.title}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono-num text-[10px] text-[#9CA3AF]">
                        <span>{item.sourceName}</span>
                        {item.matchesWallet && (
                          <span className="border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 text-[#14F195]">
                            WALLET MATCH: {item.matchedSymbols.join(", ")}
                          </span>
                        )}
                      </div>
                    </a>
                  ))}
                </div>
              </section>

              <section className="border border-[#26292E] bg-[#141619]">
                <div className="flex items-center justify-between border-b border-[#26292E] px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-[#F3F4F6]">
                    {fr ? "Insights CoinGecko" : "CoinGecko Analyst Insights"}
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#14F195]">
                      GET /insights
                    </span>
                  )}
                </div>
                <div className="divide-y divide-[#26292E]">
                  {data.snapshot.insights.slice(0, 4).map((ins, idx) => (
                    <div key={`${ins.title}-${idx}`} className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#F3F4F6]">
                          {ins.title}
                        </span>
                        {ins.matchesWallet && (
                          <span className="border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 font-mono-num text-[10px] text-[#14F195]">
                            {ins.matchedSymbols.join(", ")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#9CA3AF]">
                        {ins.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Live Agent API Trace ("Show the API") */}
            {showApi && (
              <section className="border border-[#26292E] bg-[#141619]">
                <div className="flex items-center justify-between border-b border-[#26292E] px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-[#14F195]">
                    AGENT TOOL TRACE // COINGECKO PRO ANALYST API
                  </span>
                  <span className="font-mono-num text-[10px] text-[#9CA3AF]">
                    {data.snapshot.traces.length} LIVE CALLS
                  </span>
                </div>
                <div className="divide-y divide-[#26292E] font-mono-num text-[11px]">
                  {data.snapshot.traces.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 ${
                            t.status === "ok" ? "bg-[#14F195]" : "bg-[#EF4444]"
                          }`}
                        />
                        <span className="text-[#F3F4F6]">{t.label}</span>
                        <span className="text-[#6B7280]">{t.endpoint}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[#9CA3AF]">
                        <span>{t.recordCount} rec</span>
                        <span>{t.latencyMs}ms</span>
                        <span
                          className={
                            t.status === "ok"
                              ? "text-[#14F195]"
                              : "text-[#EF4444]"
                          }
                        >
                          {t.httpStatus ?? "ERR"}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Mandatory CoinGecko Attribution Footer */}
      <footer className="mt-12 border-t border-[#26292E] bg-[#141619] py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 font-mono-num text-[11px] text-[#9CA3AF]">
          <span>
            Seeker Brief Agent — Built for Long Tail: A Solana Hackathon (AI Agents Track)
          </span>
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="text-[#14F195] hover:underline"
          >
            Data by Coingecko API
          </a>
        </div>
      </footer>
    </div>
  );
}

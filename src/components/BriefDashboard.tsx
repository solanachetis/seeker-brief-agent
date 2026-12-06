"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CloudSun,
  Copy,
  Cpu,
  ExternalLink,
  Loader2,
  LogOut,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  Wallet,
  Newspaper,
  Bot,
} from "lucide-react";
import { SeekerConnectWalletName } from "./SolanaWalletProvider";
import type { MarketSnapshot, WalletHolding } from "@/lib/coingecko";
import type { MorningBrief } from "@/lib/briefAgent";
import type { ResolvedIdentity } from "@/lib/solanaIdentity";
import type { TokenAuditResult } from "@/lib/tokenAudit";
import { TokenAuditDrawer } from "./TokenAuditDrawer";
import { AgentChatPanel } from "./AgentChatPanel";
import { WalletActions } from "./WalletActions";
import { SolanaWeather } from "./SolanaWeather";
import { shortenAddresses } from "@/lib/answerFormat";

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
  if (Math.abs(v) >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(2)}B`;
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

type AppTab = "wallet" | "news" | "agent";

const APP_TABS: Array<{ id: AppTab; label: string; Icon: typeof Wallet }> = [
  { id: "wallet", label: "Wallet", Icon: Wallet },
  { id: "news", label: "News", Icon: Newspaper },
  { id: "agent", label: "Assistant", Icon: Bot },
];

export function BriefDashboard() {
  const {
    wallets,
    wallet,
    select,
    connect,
    disconnect,
    publicKey,
    connected,
    connecting,
  } = useWallet();
  const { setVisible: setWalletModalVisible } = useWalletModal();
  const pendingSeekerConnectRef = useRef(false);
  const lastConnectedAddrRef = useRef<string | null>(null);

  const [walletInput, setWalletInput] = useState(SAMPLE_WALLETS[0].address);
  const [showApi, setShowApi] = useState(false);
  const [showMoreNews, setShowMoreNews] = useState(false);
  // The extra News sections open above the "Explore more" button, out of sight:
  // bring the first one into view so the tap visibly does something.
  const moreNewsRef = useRef<HTMLDivElement | null>(null);
  const scrollToMoreNews = useRef(false);
  useEffect(() => {
    if (!showMoreNews || !scrollToMoreNews.current) return;
    scrollToMoreNews.current = false;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() =>
      moreNewsRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" })
    );
  }, [showMoreNews]);
  const [tab, setTab] = useState<AppTab>("wallet");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<BriefResponse | null>(null);
  const [copied, setCopied] = useState(false);

  // Token Deep-Dive Audit Drawer state
  const [selectedHolding, setSelectedHolding] = useState<WalletHolding | null>(
    null
  );
  const [auditResult, setAuditResult] = useState<TokenAuditResult | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  const autoLoadedRef = useRef(false);

  // Only the most recent brief request may update the screen (the demo
  // auto-load must never overwrite the brief of a wallet that just connected).
  const briefSeqRef = useRef(0);

  async function runBrief(targetWallet?: string) {
    const w = (targetWallet ?? walletInput).trim();
    if (!w) return;
    const seq = ++briefSeqRef.current;
    setLoading(true);
    setError(null);
    setSelectedHolding(null);
    setAuditResult(null);
    try {
      const res = await fetch("/api/brief", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: w }),
      });
      const json = (await res.json()) as BriefResponse & { error?: string };
      if (seq !== briefSeqRef.current) return;
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setData(json);
    } catch (err) {
      if (seq !== briefSeqRef.current) return;
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      if (seq === briefSeqRef.current) setLoading(false);
    }
  }

  // Auto-load live sample wallet on first visit so judges see live data immediately.
  useEffect(() => {
    if (autoLoadedRef.current) return;
    autoLoadedRef.current = true;
    void runBrief(SAMPLE_WALLETS[0].address);
  }, []);

  // Complete 1-tap Seeker Connect once selected on Android/Seeker devices.
  useEffect(() => {
    if (
      pendingSeekerConnectRef.current &&
      wallet?.adapter.name === SeekerConnectWalletName
    ) {
      pendingSeekerConnectRef.current = false;
      void connect().catch(() => {});
    }
  }, [wallet, connect]);

  // When a Solana wallet connects, immediately scan that wallet (read-only).
  useEffect(() => {
    if (connected && publicKey) {
      const addr = publicKey.toBase58();
      if (lastConnectedAddrRef.current !== addr) {
        lastConnectedAddrRef.current = addr;
        setWalletInput(addr);
        setTab("wallet");
        void runBrief(addr);
      }
    } else if (!connected) {
      lastConnectedAddrRef.current = null;
    }
  }, [connected, publicKey]);

  function handleConnectWallet() {
    const seekerWallet = wallets.find(
      (w) => w.adapter.name === SeekerConnectWalletName
    );
    const isAndroid =
      typeof navigator !== "undefined" && /android/i.test(navigator.userAgent);
    if (seekerWallet && isAndroid) {
      if (wallet?.adapter.name === SeekerConnectWalletName) {
        void connect().catch(() => {});
      } else {
        pendingSeekerConnectRef.current = true;
        select(seekerWallet.adapter.name);
      }
      return;
    }
    setWalletModalVisible(true);
  }

  async function handleAuditToken(holding: WalletHolding) {
    setSelectedHolding(holding);
    setAuditResult(null);
    setAuditError(null);
    setAuditLoading(true);
    try {
      const res = await fetch("/api/token-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mint: holding.address,
          coingeckoCoinId: holding.coingeckoCoinId,
        }),
      });
      const json = (await res.json()) as TokenAuditResult & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setAuditResult(json);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : String(err));
    } finally {
      setAuditLoading(false);
    }
  }

  function handleCopyShare() {
    if (!data?.brief.shareText) return;
    void navigator.clipboard.writeText(data.brief.shareText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="min-h-screen text-white">
      {/* Minimal Weather Top Bar */}
      <header className="border-b border-white/15 bg-black/15 backdrop-blur-md">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-[#FFE27A]">
              <CloudSun className="h-4 w-4" />
            </div>
            <span className="truncate text-sm font-semibold tracking-tight text-white">
              Seeker Weather
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {connected && publicKey ? (
              <div className="flex items-center overflow-hidden rounded-full border border-white/25 bg-white/15 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => {
                    const addr = publicKey.toBase58();
                    setWalletInput(addr);
                    void runBrief(addr);
                  }}
                  className="flex min-h-[40px] items-center gap-1.5 px-3 py-1 font-mono-num text-xs text-white hover:bg-white/10"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  {data?.identity.domain && data.identity.address === publicKey.toBase58()
                    ? data.identity.domain
                    : `${publicKey.toBase58().slice(0, 4)}…${publicKey.toBase58().slice(-4)}`}
                </button>
                <button
                  type="button"
                  onClick={() => void disconnect()}
                  title="Disconnect wallet"
                  aria-label="Disconnect wallet"
                  className="flex min-h-[40px] min-w-[40px] items-center justify-center border-l border-white/15 px-2 text-white/80 hover:text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectWallet}
                className="flex min-h-[40px] items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1B2240] shadow-sm transition hover:bg-white/90 disabled:opacity-60"
              >
                {connecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wallet className="h-3.5 w-3.5" />
                )}
                Connect
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-24 pt-5">
        {/* Main Wallet Tab: Weather + Send/Receive/Swap + My Tokens */}
        <div hidden={tab !== "wallet"}>
        <SolanaWeather
          snapshot={data?.snapshot ?? null}
          brief={data?.brief ?? null}
          identity={data?.identity ?? null}
          loading={loading}
          isOwnWallet={Boolean(
            data && publicKey && data.identity.address === publicKey.toBase58()
          )}
          onOpenNews={() => setTab("news")}
        />
        <WalletActions
          holdings={
            data && publicKey && data.identity.address === publicKey.toBase58()
              ? data.snapshot.holdings
              : null
          }
          onConnect={handleConnectWallet}
          connecting={connecting}
          onActivity={() => {
            if (publicKey) void runBrief(publicKey.toBase58());
          }}
          showApi={showApi}
        />
        </div>

        {/* Wallet Lookup Bar (hidden behind Explore more so News stays clean) */}
        <section hidden={tab !== "news" || !showMoreNews} className="overflow-hidden rounded-[24px] border border-white/15 bg-slate-950/35 p-4 backdrop-blur-md">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="wallet-input"
              className="font-mono-num text-[11px] uppercase tracking-wider text-white/85"
            >
              Solana Wallet Address or .skr Seeker ID
            </label>
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1 font-mono-num sm:min-h-0 text-[11px] text-white/85 hover:text-[#FFE27A]"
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
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/80" />
              <input
                id="wallet-input"
                type="text"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder="e.g. name.skr or base58 Solana address..."
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-slate-950/35 py-2.5 pl-9 pr-3 font-mono-num text-sm text-white placeholder-white/60 focus:border-[#FFE27A] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-white bg-white px-5 py-2.5 font-mono-num text-xs font-semibold uppercase tracking-wider text-[#1A1240] transition hover:bg-[#E9E4FF] disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Run Morning Brief
                </>
              )}
            </button>
          </form>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="font-mono-num text-[11px] text-white/80">
              Quick demo:
            </span>
            {SAMPLE_WALLETS.map((s) => (
              <button
                key={s.address}
                type="button"
                onClick={() => {
                  setWalletInput(s.address);
                  void runBrief(s.address);
                }}
                className="rounded-xl border border-white/10 bg-slate-950/35 px-3 py-1 min-h-[44px] sm:min-h-0 font-mono-num text-[11px] text-white/95 transition hover:border-[#FFE27A] hover:text-[#FFE27A]"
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

        {/* Initial Loading Skeleton */}
        {!data && loading && (
          <section className="mt-6 overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md p-6">
            <div className="flex items-center gap-3 font-mono-num text-xs text-[#FFE27A]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Querying 8 live CoinGecko Pro Analyst endpoints for Solana wallet...
            </div>
          </section>
        )}

        {/* Live Brief Results */}
        {data && (
          <div className="mt-6 space-y-6">
            {/* Executive Brief Card */}
            <section hidden={tab !== "news"} className="overflow-hidden rounded-[24px] border border-white/15 bg-slate-950/35 backdrop-blur-md">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                <div className="flex items-center gap-2 font-mono-num text-[11px] uppercase tracking-wider text-[#FFE27A]">
                  <Activity className="h-3.5 w-3.5" />
                  Agent Morning Brief
                  <span className="rounded-xl border border-white/10 bg-slate-950/35 px-1.5 py-0.5 text-[10px] text-white/85">
                    {data.brief.engine}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-slate-950/35 px-3 py-1 min-h-[44px] sm:min-h-0 font-mono-num text-[11px] text-white/95 hover:border-[#FFE27A] hover:text-[#FFE27A]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#FFE27A]" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy X Brief
                    </>
                  )}
                </button>
              </div>

              <div className="p-4">
                <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                  {data.brief.headline}
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-white/95">
                  {data.brief.summary}
                </p>

                {/* 4 Architectural KPI Cells */}
                <div className="mt-4 grid grid-cols-2 rounded-xl border border-white/10 bg-slate-950/35 md:grid-cols-4">
                  <div className="border-b border-r border-white/10 p-3 md:border-b-0">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-white/85">
                      Solana Value
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-white">
                      {fmtUsd(data.snapshot.totalValueUsd)}
                    </div>
                    <div className="font-mono-num text-[11px] text-white/80">
                      {data.snapshot.totalHoldingsCount}{" "}
                      {data.snapshot.totalHoldingsCount === 1 ? "holding" : "holdings"}
                      {data.snapshot.stakedSol > 0 && (
                        <span className="text-[#FFE27A]">
                          {" "}
                          · {data.snapshot.stakedSol.toFixed(2)} SOL staked
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="border-b border-white/10 p-3 md:border-b-0 md:border-r">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-white/85">
                      Long-Tail Exposure
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-[#FFE27A]">
                      {data.brief.longTailExposurePct}%
                    </div>
                    <div className="font-mono-num text-[11px] text-white/80">
                      {fmtUsd(data.snapshot.longTailValueUsd)} liquid
                    </div>
                  </div>

                  <div className="border-r border-white/10 p-3">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-white/85">
                      Wallet PnL (Realized)
                    </div>
                    {data.snapshot.pnl.totalTokensTracked > 0 ? (
                      <>
                        <div className="mt-1 font-mono-num text-lg font-semibold text-white">
                          {fmtUsd(data.snapshot.pnl.totalRealizedPnlUsd)}
                        </div>
                        <div className="font-mono-num text-[11px] text-white/80">
                          Unrealized: {fmtUsd(data.snapshot.pnl.totalUnrealizedPnlUsd)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-1 font-mono-num text-lg font-semibold text-white/80">
                          —
                        </div>
                        <div className="font-mono-num text-[11px] text-white/80">
                          No DEX trades tracked
                        </div>
                      </>
                    )}
                  </div>

                  <div className="p-3">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-white/85">
                      Wallet Health Score
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span
                        className={`font-mono-num text-lg font-semibold ${
                          data.snapshot.health.score >= 80
                            ? "text-[#FFE27A]"
                            : data.snapshot.health.score >= 60
                            ? "text-[#60A5FA]"
                            : data.snapshot.health.score >= 40
                            ? "text-[#F59E0B]"
                            : "text-[#EF4444]"
                        }`}
                      >
                        {data.snapshot.health.score}/100
                      </span>
                      <span className="font-mono-num text-[10px] uppercase text-white/85">
                        {data.snapshot.health.grade}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          data.snapshot.health.score >= 80
                            ? "bg-[#FFE27A]"
                            : data.snapshot.health.score >= 60
                            ? "bg-[#60A5FA]"
                            : data.snapshot.health.score >= 40
                            ? "bg-[#F59E0B]"
                            : "bg-[#EF4444]"
                        }`}
                        style={{ width: `${data.snapshot.health.score}%` }}
                      />
                    </div>
                    <div className="mt-1 truncate font-mono-num text-[10px] text-white/80">
                      {data.snapshot.health.factors[0] ||
                        `${data.snapshot.riskHoldingsCount} thin pools`}
                    </div>
                  </div>
                </div>

                {/* Portfolio Allocation Bar (Core vs Long-Tail) */}
                {data.snapshot.totalValueUsd > 0 && (
                  <div className="mt-3 rounded-xl border border-white/10 bg-slate-950/35 px-3 py-2.5">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px] uppercase tracking-wider">
                      <span className="text-white/85">Allocation Split</span>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 text-[#60A5FA]">
                          <span className="h-2 w-2 bg-[#60A5FA]" />
                          Core {Math.max(0, 100 - data.brief.longTailExposurePct)}%
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#FFE27A]">
                          <span className="h-2 w-2 bg-[#FFE27A]" />
                          Long-Tail {data.brief.longTailExposurePct}%
                        </span>
                        {data.snapshot.riskHoldingsCount > 0 && (
                          <span className="inline-flex items-center gap-1.5 text-[#F59E0B]">
                            <span className="h-2 w-2 bg-[#F59E0B]" />
                            {data.snapshot.riskHoldingsCount} Thin Liq Flags
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex h-1.5 w-full overflow-hidden bg-white/10">
                      <div
                        className="h-full bg-[#60A5FA]"
                        style={{
                          width: `${Math.max(
                            0,
                            100 - data.brief.longTailExposurePct
                          )}%`,
                        }}
                      />
                      <div
                        className="h-full bg-[#FFE27A]"
                        style={{ width: `${data.brief.longTailExposurePct}%` }}
                      />
                    </div>
                  </div>
                )}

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
                        className={`min-w-0 border border-white/10 border-l-2 ${borderClass} bg-slate-950/35 p-3`}
                      >
                        <div className="text-xs font-semibold text-white">
                          {sig.title}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-white/85">
                          {sig.body}
                        </p>
                        {showApi && (
                          <div className="mt-2 break-all font-mono-num text-[10px] text-white/80">
                            SOURCE: <span className="text-[#FFE27A]">{shortenAddresses(sig.citationEndpoint)}</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Interactive Follow-Up Agent Chat */}
            <div hidden={tab !== "agent"}>
              <AgentChatPanel
                key={data.snapshot.walletAddress}
                snapshot={data.snapshot}
                showApi={showApi}
              />
            </div>

            {/* Holdings (Wallet tab) + Solana DEX Radar (Market tab) */}
            <div className="space-y-6">
              {/* Wallet Holdings Table */}
              <section id="holdings" hidden={tab !== "wallet"} className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                    Holdings
                    <span className="ml-2 normal-case tracking-normal text-white/80">
                      Tap a token for the whale &amp; trader audit
                    </span>
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#FFE27A]">
                      GET /onchain/wallets/…/balances
                    </span>
                  )}
                </div>

                {/* Phones: one large tappable row per token */}
                <ul className="divide-y divide-white/15 md:hidden">
                  {data.snapshot.holdings.map((h) => (
                    <li key={`m-${h.address}-${h.symbol}`}>
                      <button
                        type="button"
                        onClick={() => void handleAuditToken(h)}
                        className="flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left active:bg-white/10"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-sm font-semibold text-white">
                              {h.symbol}
                            </span>
                            {h.tier === "illiquid-risk" && (
                              <span className="inline-flex shrink-0 items-center gap-1 border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-1.5 font-mono-num text-[10px] uppercase text-[#F59E0B]">
                                <ShieldAlert className="h-3 w-3" />
                                Thin liq
                              </span>
                            )}
                            {h.tier === "long-tail" && (
                              <span className="shrink-0 rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 font-mono-num text-[10px] uppercase text-[#FFE27A]">
                                Long-tail
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs text-white/80">{h.name}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-mono-num text-sm text-white">
                            {fmtUsd(h.valueUsd)}
                          </div>
                          <div
                            className={`font-mono-num text-xs ${
                              (h.change24hPct ?? 0) >= 0 ? "text-[#FFE27A]" : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(h.change24hPct)}
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-white/80" />
                      </button>
                    </li>
                  ))}
                  {data.snapshot.holdings.length === 0 && (
                    <li className="px-4 py-6 text-center text-xs text-white/80">
                      No priced holdings found on this wallet.
                    </li>
                  )}
                </ul>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-slate-950/35 font-mono-num text-[10px] uppercase tracking-wider text-white/85">
                        <th className="px-3 py-2">Token</th>
                        <th className="px-3 py-2">Tier</th>
                        <th className="px-3 py-2 text-right">Value</th>
                        <th className="px-3 py-2 text-right">24h</th>
                        <th className="px-3 py-2 text-right">DEX Liq.</th>
                        <th className="px-3 py-2 text-right">Audit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/15">
                      {data.snapshot.holdings.map((h) => (
                        <tr
                          key={`${h.address}-${h.symbol}`}
                          onClick={() => void handleAuditToken(h)}
                          className="cursor-pointer transition hover:bg-white/10"
                        >
                          <td className="px-3 py-2">
                            <div className="font-semibold text-white">
                              {h.symbol}
                            </div>
                            <div className="max-w-[150px] truncate text-[11px] text-white/80">
                              {h.name}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {h.tier === "core" && (
                              <span className="rounded-xl border border-white/10 bg-slate-950/35 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-white/95">
                                CORE
                              </span>
                            )}
                            {h.tier === "long-tail" && (
                              <span className="rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#FFE27A]">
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
                          <td className="px-3 py-2 text-right font-mono-num text-white">
                            {fmtUsd(h.valueUsd)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono-num ${
                              (h.change24hPct ?? 0) >= 0
                                ? "text-[#FFE27A]"
                                : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(h.change24hPct)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-white/85">
                            {fmtUsd(h.liquidityUsd)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <span className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/35 px-2 py-0.5 font-mono-num text-[10px] uppercase text-[#FFE27A]">
                              Inspect
                              <ArrowUpRight className="h-3 w-3" />
                            </span>
                          </td>
                        </tr>
                      ))}
                      {data.snapshot.holdings.length === 0 && (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-3 py-6 text-center text-xs text-white/80"
                          >
                            No priced holdings found on this wallet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Solana Long-Tail DEX Pools + Tokenized Stocks RWA (behind Explore more) */}
              <div
                ref={moreNewsRef}
                hidden={tab !== "news" || !showMoreNews}
                className="scroll-mt-20 space-y-6"
              >
              <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wider text-white">
                    <Radar className="h-3.5 w-3.5 text-[#FFE27A]" />
                    Solana DEX Radar
                  </span>
                </div>
                <div className="divide-y divide-white/15">
                  {data.snapshot.solanaTrendingPools.map((pool) => (
                    <div key={pool.poolAddress} className="p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
                          {pool.name}
                        </span>
                        <span
                          className={`font-mono-num text-xs ${
                            (pool.change24hPct ?? 0) >= 0
                              ? "text-[#FFE27A]"
                              : "text-[#EF4444]"
                          }`}
                        >
                          {fmtPct(pool.change24hPct)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-white/85">
                        <span>Vol 24h: {fmtUsd(pool.volume24hUsd)}</span>
                        <span>Liq: {fmtUsd(pool.reserveUsd)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                {showApi && (
                  <div className="border-t border-white/10 bg-slate-950/35 px-3 py-2 font-mono-num text-[10px] text-[#FFE27A]">
                    GET /onchain/networks/solana/trending_pools
                  </div>
                )}
              </section>

              {/* Tokenized Stocks & RWA Pulse */}
              {data.snapshot.tokenizedStocks.length > 0 && (
                <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                    <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                      Tokenized Stocks &amp; RWA
                    </span>
                    <span className="rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 py-0.5 font-mono-num text-[10px] text-[#FFE27A]">
                      LONG TAIL
                    </span>
                  </div>
                  <div className="divide-y divide-white/15">
                    {data.snapshot.tokenizedStocks.map((stock) => (
                      <div key={stock.id} className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {stock.symbol}{" "}
                            <span className="font-normal text-white/85">
                              · {stock.name.replace(/\s*\(.*?\)\s*/g, "")}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 font-mono-num text-xs ${
                              (stock.change24hPct ?? 0) >= 0
                                ? "text-[#FFE27A]"
                                : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(stock.change24hPct)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-white/85">
                          <span>{fmtUsd(stock.priceUsd)}</span>
                          <span>MCap: {fmtUsd(stock.marketCapUsd)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {showApi && (
                    <div className="border-t border-white/10 bg-slate-950/35 px-3 py-2 font-mono-num text-[10px] text-[#FFE27A]">
                      GET /coins/markets?category=tokenized-stock
                    </div>
                  )}
                </section>
              )}
              </div>
            </div>

            {/* News & CoinGecko Insights */}
            <div hidden={tab !== "news"} className="grid gap-6 md:grid-cols-2">
              <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                    Live Market News
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#FFE27A]">
                      GET /news
                    </span>
                  )}
                </div>
                <div className="divide-y divide-white/15">
                  {data.snapshot.news.slice(0, 5).map((item, idx) => (
                    <a
                      key={`${item.url}-${idx}`}
                      href={
                        /^https?:\/\//i.test(item.url)
                          ? item.url
                          : "https://www.coingecko.com"
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block p-3 transition hover:bg-white/10"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-medium text-white">
                          {item.title}
                        </span>
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-white/80" />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono-num text-[10px] text-white/85">
                        <span>{item.sourceName}</span>
                        {item.matchesWallet && (
                          <span className="rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 py-0.5 text-[#FFE27A]">
                            WALLET MATCH: {item.matchedSymbols.join(", ")}
                          </span>
                        )}
                      </div>
                    </a>
                  ))}
                </div>
              </section>

              <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                    CoinGecko Analyst Insights
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#FFE27A]">
                      GET /insights
                    </span>
                  )}
                </div>
                <div className="divide-y divide-white/15">
                  {data.snapshot.insights.slice(0, 4).map((ins, idx) => (
                    <div key={`${ins.title}-${idx}`} className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-white">
                          {ins.title}
                        </span>
                        {ins.matchesWallet && (
                          <span className="rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/10 px-1.5 py-0.5 font-mono-num text-[10px] text-[#FFE27A]">
                            {ins.matchedSymbols.join(", ")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-white/85">
                        {ins.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Clean expandable toggle for advanced tools in News */}
            {tab === "news" && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    if (!showMoreNews) scrollToMoreNews.current = true;
                    setShowMoreNews((v) => !v);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 bg-slate-950/35 px-5 py-2 text-xs font-medium text-white backdrop-blur-md transition hover:bg-slate-950/50"
                >
                  {showMoreNews
                    ? "Show less"
                    : "Explore more · DEX Trends, RWA & Wallet Lookup"}
                </button>
              </div>
            )}

            {/* Live Agent API Trace ("Show API" — toggled from footer for judges) */}
            {showApi && (
              <section className="overflow-hidden rounded-[24px] border border-white/15 bg-black/25 backdrop-blur-md">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-[#FFE27A]">
                    AGENT TOOL TRACE // COINGECKO PRO ANALYST API
                  </span>
                  <span className="font-mono-num text-[10px] text-white/85">
                    {data.snapshot.traces.length} LIVE CALLS
                  </span>
                </div>
                <div className="divide-y divide-white/15 font-mono-num text-[11px]">
                  {data.snapshot.traces.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 shrink-0 ${
                            t.status === "ok" ? "bg-[#FFE27A]" : "bg-[#EF4444]"
                          }`}
                        />
                        <span className="text-white">{t.label}</span>
                        <span className="min-w-0 break-all text-white/80">{shortenAddresses(t.endpoint)}</span>
                      </div>
                      <div className="flex items-center gap-3 text-white/85">
                        <span>{t.recordCount} rec</span>
                        <span>{t.latencyMs}ms</span>
                        <span
                          className={
                            t.status === "ok"
                              ? "text-[#FFE27A]"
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

      {/* Token Deep-Dive Audit Drawer */}
      <TokenAuditDrawer
        holding={selectedHolding}
        audit={auditResult}
        loading={auditLoading}
        error={auditError}
        showApi={showApi}
        onClose={() => setSelectedHolding(null)}
      />

      {/* Bottom tab bar (3 simple mobile-first tabs in pure Weather glass) */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-black/25 backdrop-blur-xl"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-3">
          {APP_TABS.map(({ id, label, Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setTab(id);
                  window.scrollTo({ top: 0 });
                }}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-[58px] flex-col items-center justify-center gap-1 py-2 text-[11px] font-medium transition ${
                  active ? "text-white" : "text-white/55 hover:text-white/85"
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? "stroke-[2.2]" : "stroke-[1.7]"}`} />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Subtle Footer with CoinGecko Attribution & Show API toggle for judges */}
      <footer className="mb-20 mt-10 border-t border-white/10 py-4">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-2 px-4 text-[11px] text-white/70">
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[40px] items-center font-medium text-white/90 hover:underline"
          >
            Data by Coingecko API
          </a>
          <button
            type="button"
            onClick={() => setShowApi((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] text-white/85 transition hover:bg-white/20"
          >
            <Cpu className="h-3.5 w-3.5" />
            {showApi ? "Hide API" : "Show API"}
          </button>
        </div>
      </footer>
    </div>
  );
}

"use client";

import React, { useEffect, useRef, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Cpu,
  ExternalLink,
  Loader2,
  LogOut,
  Radar,
  Search,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wallet,
  Newspaper,
  Bot,
  FileText,
  Sun,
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

type AppTab = "wallet" | "brief" | "market" | "agent";

const APP_TABS: Array<{ id: AppTab; label: string; Icon: typeof Wallet }> = [
  { id: "wallet", label: "Today", Icon: Sun },
  { id: "brief", label: "Brief", Icon: FileText },
  { id: "market", label: "Market", Icon: Newspaper },
  { id: "agent", label: "Agent", Icon: Bot },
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
  const [showApi, setShowApi] = useState(true);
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
    <div className="min-h-screen bg-black/20 text-white">
      {/* Top Specification Bar */}
      <header className="border-b border-white/10 bg-[#120D33]/70 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-2 sm:py-3">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#14F195] bg-black/20 text-[#14F195]">
              <Terminal className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs font-semibold tracking-wider text-white">
                  SEEKER BRIEF AGENT
                </span>
                <span className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-black/20 px-1.5 py-0.5 font-mono-num text-[10px] uppercase tracking-wider text-[#14F195] sm:inline-flex">
                  <span className="h-1.5 w-1.5 animate-pulse bg-[#14F195]" />
                  LIVE // 12 ENDPOINTS
                </span>
              </div>
              <p className="hidden text-[11px] text-[#B4BAD9] sm:block">
                Daily Solana &amp; long-tail portfolio briefing, whale audit &amp; tool-calling chat
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setShowApi((v) => !v)}
              aria-label="Show API calls"
              aria-pressed={showApi}
              className={`flex min-w-[44px] items-center justify-center gap-1.5 border px-2.5 py-1 min-h-[44px] sm:min-h-0 font-mono-num text-[11px] uppercase tracking-wider transition ${
                showApi
                  ? "border-[#14F195] bg-[#14F195]/10 text-[#14F195]"
                  : "border-white/10 bg-black/20 text-[#B4BAD9] hover:border-white/20"
              }`}
            >
              <Cpu className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              <span className="hidden sm:inline">Show API</span>
            </button>

            {connected && publicKey ? (
              <div className="flex items-center overflow-hidden rounded-full border border-[#14F195]/50 bg-black/20">
                <button
                  type="button"
                  onClick={() => {
                    const addr = publicKey.toBase58();
                    setWalletInput(addr);
                    void runBrief(addr);
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 font-mono-num text-[11px] text-[#14F195] hover:bg-[#14F195]/10 min-h-[44px] sm:min-h-0"
                >
                  <Wallet className="h-3.5 w-3.5" />
                  {publicKey.toBase58().slice(0, 4)}…{publicKey.toBase58().slice(-4)}
                </button>
                <button
                  type="button"
                  onClick={() => void disconnect()}
                  title="Disconnect wallet"
                  aria-label="Disconnect wallet"
                  className="flex min-w-[44px] items-center justify-center border-l border-white/10 px-2 py-1 text-[#B4BAD9] hover:text-white min-h-[44px] sm:min-h-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={connecting}
                onClick={handleConnectWallet}
                className="flex items-center gap-1.5 rounded-full border border-white bg-white px-3 py-1 min-h-[44px] sm:min-h-0 font-mono-num text-[11px] font-semibold uppercase tracking-wider text-[#1A1240] transition hover:bg-[#E9E4FF] disabled:opacity-60"
              >
                {connecting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Wallet className="h-3.5 w-3.5" />
                )}
                Connect Wallet
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-24 pt-6">
        {/* In-app wallet: Send / Receive / Swap (signed by the Seeker wallet) */}
        <div hidden={tab !== "wallet"}>
        <SolanaWeather
          snapshot={data?.snapshot ?? null}
          brief={data?.brief ?? null}
          identity={data?.identity ?? null}
          loading={loading}
          isOwnWallet={Boolean(
            data && publicKey && data.identity.address === publicKey.toBase58()
          )}
          onOpenAlerts={() => setTab("brief")}
          onOpenNews={() => setTab("market")}
          onOpenTokens={() =>
            publicKey
              ? document.getElementById("holdings")?.scrollIntoView({ behavior: "smooth" })
              : handleConnectWallet()
          }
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
        />
        </div>

        {/* Input Bar */}
        <section hidden={tab !== "brief"} className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <label
              htmlFor="wallet-input"
              className="font-mono-num text-[11px] uppercase tracking-wider text-[#B4BAD9]"
            >
              Solana Wallet Address or .skr Seeker ID
            </label>
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center gap-1 font-mono-num sm:min-h-0 text-[11px] text-[#B4BAD9] hover:text-[#14F195]"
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
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8189B3]" />
              <input
                id="wallet-input"
                type="text"
                value={walletInput}
                onChange={(e) => setWalletInput(e.target.value)}
                placeholder="e.g. name.skr or base58 Solana address..."
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/20 py-2.5 pl-9 pr-3 font-mono-num text-sm text-white placeholder-[#8189B3] focus:border-[#14F195] focus:outline-none"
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
            <span className="font-mono-num text-[11px] text-[#8189B3]">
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
                className="rounded-xl border border-white/10 bg-black/20 px-3 py-1 min-h-[44px] sm:min-h-0 font-mono-num text-[11px] text-[#E4E7F7] transition hover:border-[#14F195] hover:text-[#14F195]"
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
          <section className="mt-6 overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07] p-6">
            <div className="flex items-center gap-3 font-mono-num text-xs text-[#14F195]">
              <Loader2 className="h-4 w-4 animate-spin" />
              Querying 8 live CoinGecko Pro Analyst endpoints for Solana wallet...
            </div>
          </section>
        )}

        {/* Live Brief Results */}
        {data && (
          <div className="mt-6 space-y-6">
            {/* Executive Brief Card */}
            <section hidden={tab !== "brief"} className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                <div className="flex items-center gap-2 font-mono-num text-[11px] uppercase tracking-wider text-[#14F195]">
                  <Activity className="h-3.5 w-3.5" />
                  Agent Morning Brief
                  <span className="rounded-xl border border-white/10 bg-black/20 px-1.5 py-0.5 text-[10px] text-[#B4BAD9]">
                    {data.brief.engine}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyShare}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-black/20 px-3 py-1 min-h-[44px] sm:min-h-0 font-mono-num text-[11px] text-[#E4E7F7] hover:border-[#14F195] hover:text-[#14F195]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#14F195]" />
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
                <p className="mt-2 text-sm leading-relaxed text-[#E4E7F7]">
                  {data.brief.summary}
                </p>

                {/* 4 Architectural KPI Cells */}
                <div className="mt-4 grid grid-cols-2 rounded-xl border border-white/10 bg-black/20 md:grid-cols-4">
                  <div className="border-b border-r border-white/10 p-3 md:border-b-0">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#B4BAD9]">
                      Solana Value
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-white">
                      {fmtUsd(data.snapshot.totalValueUsd)}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#8189B3]">
                      {data.snapshot.totalHoldingsCount} holdings
                      {data.snapshot.stakedSol > 0 && (
                        <span className="text-[#14F195]">
                          {" "}
                          · {data.snapshot.stakedSol.toFixed(2)} SOL staked
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="border-b border-white/10 p-3 md:border-b-0 md:border-r">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#B4BAD9]">
                      Long-Tail Exposure
                    </div>
                    <div className="mt-1 font-mono-num text-lg font-semibold text-[#14F195]">
                      {data.brief.longTailExposurePct}%
                    </div>
                    <div className="font-mono-num text-[11px] text-[#8189B3]">
                      {fmtUsd(data.snapshot.longTailValueUsd)} liquid
                    </div>
                  </div>

                  <div className="border-r border-white/10 p-3">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#B4BAD9]">
                      Wallet PnL (Realized)
                    </div>
                    {data.snapshot.pnl.totalTokensTracked > 0 ? (
                      <>
                        <div className="mt-1 font-mono-num text-lg font-semibold text-white">
                          {fmtUsd(data.snapshot.pnl.totalRealizedPnlUsd)}
                        </div>
                        <div className="font-mono-num text-[11px] text-[#8189B3]">
                          Unrealized: {fmtUsd(data.snapshot.pnl.totalUnrealizedPnlUsd)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-1 font-mono-num text-lg font-semibold text-[#8189B3]">
                          —
                        </div>
                        <div className="font-mono-num text-[11px] text-[#8189B3]">
                          No DEX trades tracked
                        </div>
                      </>
                    )}
                  </div>

                  <div className="p-3">
                    <div className="font-mono-num text-[10px] uppercase tracking-wider text-[#B4BAD9]">
                      Wallet Health Score
                    </div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span
                        className={`font-mono-num text-lg font-semibold ${
                          data.snapshot.health.score >= 80
                            ? "text-[#14F195]"
                            : data.snapshot.health.score >= 60
                            ? "text-[#60A5FA]"
                            : data.snapshot.health.score >= 40
                            ? "text-[#F59E0B]"
                            : "text-[#EF4444]"
                        }`}
                      >
                        {data.snapshot.health.score}/100
                      </span>
                      <span className="font-mono-num text-[10px] uppercase text-[#B4BAD9]">
                        {data.snapshot.health.grade}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1 w-full bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          data.snapshot.health.score >= 80
                            ? "bg-[#14F195]"
                            : data.snapshot.health.score >= 60
                            ? "bg-[#60A5FA]"
                            : data.snapshot.health.score >= 40
                            ? "bg-[#F59E0B]"
                            : "bg-[#EF4444]"
                        }`}
                        style={{ width: `${data.snapshot.health.score}%` }}
                      />
                    </div>
                    <div className="mt-1 truncate font-mono-num text-[10px] text-[#8189B3]">
                      {data.snapshot.health.factors[0] ||
                        `${data.snapshot.riskHoldingsCount} thin pools`}
                    </div>
                  </div>
                </div>

                {/* Portfolio Allocation Bar (Core vs Long-Tail) */}
                {data.snapshot.totalValueUsd > 0 && (
                  <div className="mt-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px] uppercase tracking-wider">
                      <span className="text-[#B4BAD9]">Allocation Split</span>
                      <div className="flex items-center gap-3">
                        <span className="inline-flex items-center gap-1.5 text-[#60A5FA]">
                          <span className="h-2 w-2 bg-[#60A5FA]" />
                          Core {Math.max(0, 100 - data.brief.longTailExposurePct)}%
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-[#14F195]">
                          <span className="h-2 w-2 bg-[#14F195]" />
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
                        className="h-full bg-[#14F195]"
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
                        className={`min-w-0 border border-white/10 border-l-2 ${borderClass} bg-black/20 p-3`}
                      >
                        <div className="text-xs font-semibold text-white">
                          {sig.title}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#B4BAD9]">
                          {sig.body}
                        </p>
                        {showApi && (
                          <div className="mt-2 break-all font-mono-num text-[10px] text-[#8189B3]">
                            SOURCE: <span className="text-[#14F195]">{sig.citationEndpoint}</span>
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
              <section id="holdings" hidden={tab !== "wallet"} className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                    Holdings
                    <span className="ml-2 normal-case tracking-normal text-[#8189B3]">
                      Tap a token for the whale &amp; trader audit
                    </span>
                  </span>
                  {showApi && (
                    <span className="font-mono-num text-[10px] text-[#14F195]">
                      GET /onchain/wallets/…/balances
                    </span>
                  )}
                </div>

                {/* Phones: one large tappable row per token */}
                <ul className="divide-y divide-[#26292E] md:hidden">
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
                              <span className="shrink-0 rounded-full border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 font-mono-num text-[10px] uppercase text-[#14F195]">
                                Long-tail
                              </span>
                            )}
                          </div>
                          <div className="truncate text-xs text-[#8189B3]">{h.name}</div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="font-mono-num text-sm text-white">
                            {fmtUsd(h.valueUsd)}
                          </div>
                          <div
                            className={`font-mono-num text-xs ${
                              (h.change24hPct ?? 0) >= 0 ? "text-[#14F195]" : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(h.change24hPct)}
                          </div>
                        </div>
                        <ArrowUpRight className="h-4 w-4 shrink-0 text-[#8189B3]" />
                      </button>
                    </li>
                  ))}
                  {data.snapshot.holdings.length === 0 && (
                    <li className="px-4 py-6 text-center text-xs text-[#8189B3]">
                      No priced holdings found on this wallet.
                    </li>
                  )}
                </ul>

                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-black/20 font-mono-num text-[10px] uppercase tracking-wider text-[#B4BAD9]">
                        <th className="px-3 py-2">Token</th>
                        <th className="px-3 py-2">Tier</th>
                        <th className="px-3 py-2 text-right">Value</th>
                        <th className="px-3 py-2 text-right">24h</th>
                        <th className="px-3 py-2 text-right">DEX Liq.</th>
                        <th className="px-3 py-2 text-right">Audit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#26292E]">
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
                            <div className="max-w-[150px] truncate text-[11px] text-[#8189B3]">
                              {h.name}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {h.tier === "core" && (
                              <span className="rounded-xl border border-white/10 bg-black/20 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#E4E7F7]">
                                CORE
                              </span>
                            )}
                            {h.tier === "long-tail" && (
                              <span className="rounded-full border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 font-mono-num text-[10px] uppercase text-[#14F195]">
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
                                ? "text-[#14F195]"
                                : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(h.change24hPct)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono-num text-[#B4BAD9]">
                            {fmtUsd(h.liquidityUsd)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <span className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-black/20 px-2 py-0.5 font-mono-num text-[10px] uppercase text-[#14F195]">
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
                            className="px-3 py-6 text-center text-xs text-[#8189B3]"
                          >
                            No priced holdings found on this wallet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Solana Long-Tail DEX Pools + Tokenized Stocks RWA */}
              <div hidden={tab !== "market"} className="space-y-6">
              <section className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 font-mono-num text-[11px] uppercase tracking-wider text-white">
                    <Radar className="h-3.5 w-3.5 text-[#14F195]" />
                    Solana DEX Radar
                  </span>
                </div>
                <div className="divide-y divide-[#26292E]">
                  {data.snapshot.solanaTrendingPools.map((pool) => (
                    <div key={pool.poolAddress} className="p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">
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
                      <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-[#B4BAD9]">
                        <span>Vol 24h: {fmtUsd(pool.volume24hUsd)}</span>
                        <span>Liq: {fmtUsd(pool.reserveUsd)}</span>
                      </div>
                    </div>
                  ))}
                </div>
                {showApi && (
                  <div className="border-t border-white/10 bg-black/20 px-3 py-2 font-mono-num text-[10px] text-[#14F195]">
                    GET /onchain/networks/solana/trending_pools
                  </div>
                )}
              </section>

              {/* Tokenized Stocks & RWA Pulse */}
              {data.snapshot.tokenizedStocks.length > 0 && (
                <section className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
                  <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                    <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                      Tokenized Stocks &amp; RWA
                    </span>
                    <span className="rounded-full border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 font-mono-num text-[10px] text-[#14F195]">
                      LONG TAIL
                    </span>
                  </div>
                  <div className="divide-y divide-[#26292E]">
                    {data.snapshot.tokenizedStocks.map((stock) => (
                      <div key={stock.id} className="p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold text-white">
                            {stock.symbol}{" "}
                            <span className="font-normal text-[#B4BAD9]">
                              · {stock.name.replace(/\s*\(.*?\)\s*/g, "")}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 font-mono-num text-xs ${
                              (stock.change24hPct ?? 0) >= 0
                                ? "text-[#14F195]"
                                : "text-[#EF4444]"
                            }`}
                          >
                            {fmtPct(stock.change24hPct)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between font-mono-num text-[11px] text-[#B4BAD9]">
                          <span>{fmtUsd(stock.priceUsd)}</span>
                          <span>MCap: {fmtUsd(stock.marketCapUsd)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                  {showApi && (
                    <div className="border-t border-white/10 bg-black/20 px-3 py-2 font-mono-num text-[10px] text-[#14F195]">
                      GET /coins/markets?category=tokenized-stock
                    </div>
                  )}
                </section>
              )}
              </div>
            </div>

            {/* News & CoinGecko Insights */}
            <div hidden={tab !== "market"} className="grid gap-6 md:grid-cols-2">
              <section className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                    Live Market News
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
                        <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#8189B3]" />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 font-mono-num text-[10px] text-[#B4BAD9]">
                        <span>{item.sourceName}</span>
                        {item.matchesWallet && (
                          <span className="rounded-full border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 text-[#14F195]">
                            WALLET MATCH: {item.matchedSymbols.join(", ")}
                          </span>
                        )}
                      </div>
                    </a>
                  ))}
                </div>
              </section>

              <section className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">
                    CoinGecko Analyst Insights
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
                        <span className="text-xs font-semibold text-white">
                          {ins.title}
                        </span>
                        {ins.matchesWallet && (
                          <span className="rounded-full border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 font-mono-num text-[10px] text-[#14F195]">
                            {ins.matchedSymbols.join(", ")}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#B4BAD9]">
                        {ins.description}
                      </p>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            {/* Live Agent API Trace ("Show the API") */}
            {showApi && (
              <section hidden={tab !== "brief"} className="overflow-hidden rounded-[24px] border border-white/10 bg-white/[0.07]">
                <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
                  <span className="font-mono-num text-[11px] uppercase tracking-wider text-[#14F195]">
                    AGENT TOOL TRACE // COINGECKO PRO ANALYST API
                  </span>
                  <span className="font-mono-num text-[10px] text-[#B4BAD9]">
                    {data.snapshot.traces.length} LIVE CALLS
                  </span>
                </div>
                <div className="divide-y divide-[#26292E] font-mono-num text-[11px]">
                  {data.snapshot.traces.map((t) => (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-2"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span
                          className={`inline-block h-2 w-2 shrink-0 ${
                            t.status === "ok" ? "bg-[#14F195]" : "bg-[#EF4444]"
                          }`}
                        />
                        <span className="text-white">{t.label}</span>
                        <span className="min-w-0 break-all text-[#8189B3]">{t.endpoint}</span>
                      </div>
                      <div className="flex items-center gap-3 text-[#B4BAD9]">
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

      {/* Token Deep-Dive Audit Drawer */}
      <TokenAuditDrawer
        holding={selectedHolding}
        audit={auditResult}
        loading={auditLoading}
        error={auditError}
        showApi={showApi}
        onClose={() => setSelectedHolding(null)}
      />

      {/* Bottom tab bar (mobile-first, like the Seeker's native apps) */}
      <nav
        aria-label="Sections"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0B1226]/90 backdrop-blur"
      >
        <div className="mx-auto grid max-w-6xl grid-cols-4">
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
                className={`flex min-h-[56px] flex-col items-center justify-center gap-1 py-2 font-mono-num text-[11px] uppercase tracking-wider transition ${
                  active ? "text-[#14F195]" : "text-[#8189B3] hover:text-white"
                }`}
              >
                <Icon className="h-5 w-5" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mandatory CoinGecko Attribution Footer */}
      <footer className="mb-16 mt-12 border-t border-white/10 py-4">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 font-mono-num text-[11px] text-[#B4BAD9]">
          <span>
            Seeker Brief Agent — Built for Long Tail: A Solana Hackathon (AI Agents Track)
          </span>
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-[44px] items-center text-[#14F195] hover:underline sm:min-h-0"
          >
            Data by Coingecko API
          </a>
        </div>
      </footer>
    </div>
  );
}

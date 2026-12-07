"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wallet,
  X,
} from "lucide-react";
import type { WalletHolding } from "@/lib/coingecko";
import type { TokenAuditResult } from "@/lib/tokenAudit";
import { BASE58_ADDRESS_RE, QrScannerModal, type ScannedQr } from "./QrScannerModal";
import { TokenAuditDrawer } from "./TokenAuditDrawer";
import { WalletHero, type HeroWeather } from "./WeatherWidgets";
import { haptic } from "@/lib/haptics";
import { computeSwapGuard } from "@/lib/swapGuard";
import { CORE_VERIFIED_MINTS } from "@/lib/coreAssets";
import {
  POPULAR_TOKENS,
  SOL_FEE_RESERVE,
  SOL_MINT,
  base64ToBytes,
  buildSendTransaction,
  bytesToBase64,
  checkSendRecipient,
  explorerTxUrl,
  fetchMintDecimals,
  fetchWalletTokens,
  formatAmount,
  fromRawAmount,
  isTokenMint,
  maxSpendableRaw,
  normalizeSignature,
  rawToDecimalString,
  toRawAmount,
  waitForConfirmation,
  type KnownTokenMeta,
  type WalletToken,
} from "@/lib/walletOps";

type Panel = "send" | "receive" | "swap" | "scan" | null;

const btnPrimary =
  "flex min-h-[48px] items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-semibold text-[#131C38] shadow-md transition active:scale-[0.98] hover:bg-white/95 disabled:cursor-not-allowed disabled:opacity-45";
const inputCls =
  "min-h-[48px] w-full rounded-2xl border border-white/15 bg-white/[0.08] px-4 py-3 text-sm text-white outline-none placeholder:text-white/50 focus:border-white/50 focus:bg-white/[0.12] transition";
const labelCls = "mb-1.5 block text-xs font-medium text-white/80";

/** Jupiter Ultra router ids ("iris", "jupiterz"…) as readable route names. */
const ROUTER_LABELS: Record<string, string> = {
  iris: "Jupiter aggregator",
  metis: "Jupiter aggregator",
  jupiterz: "Jupiter RFQ (market makers)",
  dflow: "Jupiter via DFlow",
  okx: "Jupiter via OKX",
  hashflow: "Jupiter via Hashflow",
};

function routeLabel(router: string): string {
  const key = router.trim().toLowerCase();
  return ROUTER_LABELS[key] ?? `Jupiter · ${router}`;
}

function usdOf(t: WalletToken | undefined): number | null {
  if (!t || t.priceUsd == null) return null;
  return t.uiAmount * t.priceUsd;
}

function fmtUsd(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}

function TxResult({ signature, status }: { signature: string; status: string }) {
  const ok = status === "confirmed";
  return (
    <div
      className={`mt-3 border p-3 font-mono-num text-xs ${
        ok ? "border-[#FFE27A]/50 text-[#FFE27A]" : "border-[#F59E0B]/50 text-[#F59E0B]"
      }`}
    >
      {ok
        ? "Confirmed on Solana."
        : status === "failed"
          ? "Transaction failed on-chain."
          : "Sent. Confirmation is taking longer than usual."}
      <a
        href={explorerTxUrl(signature)}
        target="_blank"
        rel="noreferrer"
        className="ml-2 inline-flex items-center gap-1 underline"
      >
        View transaction <ExternalLink className="h-3 w-3" />
      </a>
    </div>
  );
}

function Modal({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  const sheet = (
    <div
      className="sheet-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-black/65 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="sheet-panel max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[32px] border border-white/20 bg-gradient-to-b from-[#1A2852] to-[#111938] px-5 pb-8 pt-3 text-white shadow-2xl sm:rounded-[32px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Native-style grab handle */}
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/25 sm:hidden" />
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold tracking-tight text-white">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-white/70">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-1 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/85 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(sheet, document.body);
}

function TokenSelect({
  tokens,
  value,
  onChange,
  id,
}: {
  tokens: WalletToken[];
  value: string;
  onChange: (mint: string) => void;
  id: string;
}) {
  return (
    <select id={id} className={inputCls} value={value} onChange={(e) => onChange(e.target.value)}>
      {tokens.map((t) => (
        <option key={t.mint} value={t.mint} className="bg-[#162044] text-white">
          {t.symbol} — {formatAmount(t.uiAmount)}
          {t.priceUsd != null ? ` (${fmtUsd(usdOf(t))})` : ""}
        </option>
      ))}
    </select>
  );
}

/* ----------------------------- Receive ----------------------------- */

function ReceivePanel({ address, onClose }: { address: string; onClose: () => void }) {
  const [qr, setQr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    QRCode.toDataURL(`solana:${address}`, {
      margin: 1,
      width: 240,
      color: { dark: "#0D0E10", light: "#F3F4F6" },
    })
      .then(setQr)
      .catch(() => setQr(null));
  }, [address]);

  return (
    <Modal title="Receive" subtitle="Share your Solana address or QR code" onClose={onClose}>
      <div className="flex flex-col items-center gap-4">
        <div className="rounded-[24px] bg-white p-4 shadow-lg">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr} alt="Wallet address QR code" width={216} height={216} className="rounded-xl" />
          ) : (
            <div className="flex h-[216px] w-[216px] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[#1B5EA8]" />
            </div>
          )}
        </div>
        <div className="w-full rounded-2xl border border-white/15 bg-white/[0.07] px-4 py-3 text-center">
          <p className="break-all font-mono-num text-xs leading-relaxed text-white/95">{address}</p>
        </div>
        <button
          type="button"
          className={`${btnPrimary} w-full`}
          onClick={() => {
            void navigator.clipboard.writeText(address).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Address copied" : "Copy address"}
        </button>
        <p className="text-center text-xs text-white/70">
          Only send Solana (SOL or SPL tokens) to this address.
        </p>
      </div>
    </Modal>
  );
}

/* ------------------------------- Send ------------------------------ */

function SendPanel({
  tokens,
  initialRecipient,
  initialAmount,
  onClose,
  onDone,
}: {
  tokens: WalletToken[];
  initialRecipient?: string;
  initialAmount?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [mint, setMint] = useState(tokens[0]?.mint ?? SOL_MINT);
  const [recipient, setRecipient] = useState(initialRecipient ?? "");
  const [amount, setAmount] = useState(initialAmount ?? "");
  const [step, setStep] = useState<"form" | "review" | "sending">("form");
  const [resolved, setResolved] = useState<{ address: string; domain: string | null } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [result, setResult] = useState<{ signature: string; status: string } | null>(null);
  const [scanningQr, setScanningQr] = useState(false);

  const token = tokens.find((t) => t.mint === mint);
  const maxRaw = token ? maxSpendableRaw(token) : BigInt(0);
  const maxUi = token ? fromRawAmount(maxRaw, token.decimals) : 0;

  async function review() {
    setError(null);
    setWarning(null);
    if (!token || !publicKey) return;
    const raw = toRawAmount(amount, token.decimals);
    if (!raw) return setError("Enter a valid amount.");
    if (raw > maxRaw) {
      return setError(
        token.isNative
          ? `Not enough SOL (keep ${SOL_FEE_RESERVE} SOL for fees).`
          : "Not enough balance."
      );
    }
    try {
      const res = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: recipient }),
      });
      const json = (await res.json()) as { address?: string; domain?: string | null; error?: string };
      if (!res.ok || !json.address) throw new Error(json.error || "Invalid recipient.");
      if (json.address === publicKey.toBase58()) throw new Error("That is your own address.");
      const check = await checkSendRecipient(
        connection,
        publicKey,
        new PublicKey(json.address),
        token,
        raw,
        tokens[0]?.isNative ? tokens[0].amountRaw : BigInt(0)
      );
      if (check.error) throw new Error(check.error);
      setWarning(check.warning);
      setResolved({ address: json.address, domain: json.domain ?? null });
      setStep("review");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function confirmSend() {
    if (!token || !publicKey || !resolved) return;
    const raw = toRawAmount(amount, token.decimals);
    if (!raw) return;
    setStep("sending");
    setError(null);
    try {
      const tx = await buildSendTransaction(
        connection,
        publicKey,
        new PublicKey(resolved.address),
        token,
        raw
      );
      // MWA returns a base64 signature; RPC and explorers need base58.
      const signature = normalizeSignature(await sendTransaction(tx, connection));
      setResult({ signature, status: "pending" });
      const status = await waitForConfirmation(connection, signature);
      setResult({ signature, status });
      if (status === "confirmed") {
        haptic("success");
        onDone();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction was not sent.");
      setStep("review");
    }
  }

  return (
    <Modal title="Send" subtitle="Transfer SOL or tokens to any address or .skr" onClose={onClose}>
      {step === "form" && (
        <div className="space-y-3">
          <div>
            <label htmlFor="send-token" className={labelCls}>
              Token
            </label>
            <TokenSelect id="send-token" tokens={tokens} value={mint} onChange={setMint} />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="send-to" className={labelCls}>
                Recipient (address or name.skr)
              </label>
              <button
                type="button"
                onClick={() => setScanningQr(true)}
                className="-my-2 inline-flex items-center gap-1 py-2 pl-3 text-xs font-medium text-white underline-offset-2 hover:underline"
              >
                <QrCode className="h-3.5 w-3.5" />
                Scan QR
              </button>
            </div>
            <input
              id="send-to"
              className={inputCls}
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="Address or name.skr"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {scanningQr && (
            <QrScannerModal
              onDetected={({ recipient: scanned, amount: scannedAmount }) => {
                setRecipient(scanned);
                if (scannedAmount) setAmount(scannedAmount);
                setScanningQr(false);
              }}
              onClose={() => setScanningQr(false)}
            />
          )}
          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="send-amount" className={labelCls}>
                Amount
              </label>
              <button
                type="button"
                className="-my-2 py-2 pl-3 text-xs font-medium text-white/90 hover:text-white"
                onClick={() => token && setAmount(rawToDecimalString(maxRaw, token.decimals))}
              >
                Max {formatAmount(maxUi)}
              </button>
            </div>
            <input
              id="send-amount"
              className={inputCls}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.0"
              inputMode="decimal"
            />
          </div>
          {error && <p className="font-mono-num text-xs text-[#F87171]">{error}</p>}
          <button
            type="button"
            className={`${btnPrimary} w-full`}
            disabled={!recipient.trim() || !amount.trim()}
            onClick={() => void review()}
          >
            Review
          </button>
        </div>
      )}

      {(step === "review" || step === "sending") && resolved && token && (
        <div className="space-y-3">
          <div className="rounded-xl border border-white/10 bg-black/20 p-3 font-mono-num text-xs">
            <div className="flex justify-between">
              <span className="text-[#B4BAD9]">Send</span>
              <span>
                {amount} {token.symbol}
              </span>
            </div>
            <div className="mt-2 flex justify-between gap-3">
              <span className="text-[#B4BAD9]">To</span>
              <span className="break-all text-right">
                {resolved.domain ? `${resolved.domain} · ` : ""}
                {resolved.address}
              </span>
            </div>
            <div className="mt-2 flex justify-between">
              <span className="text-[#B4BAD9]">Network</span>
              <span>Solana mainnet</span>
            </div>
          </div>
          <p className="text-[11px] text-[#B4BAD9]">
            Your Seeker wallet will ask you to approve. Solana transfers cannot be reversed.
          </p>
          {warning && <p className="font-mono-num text-xs text-[#F59E0B]">{warning}</p>}
          {error && <p className="font-mono-num text-xs text-[#F87171]">{error}</p>}
          {result ? (
            <TxResult signature={result.signature} status={result.status} />
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                className="flex-1 border border-white/10 px-3 py-2 font-mono-num text-xs uppercase text-[#B4BAD9] hover:text-white"
                disabled={step === "sending"}
                onClick={() => setStep("form")}
              >
                Back
              </button>
              <button
                type="button"
                className={`${btnPrimary} flex-1`}
                disabled={step === "sending"}
                onClick={() => void confirmSend()}
              >
                {step === "sending" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Confirm in wallet
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------- Swap ------------------------------ */

interface SwapQuote {
  transaction: string | null;
  requestId: string | null;
  outAmount: string | null;
  priceImpactPct: number | string | null;
  router: string | null;
  outUsdValue: number | null;
  errorMessage: string | null;
  fetchedAt: number;
  /** inputMint|outputMint|rawAmount the quote was made for. */
  key: string;
}


function SwapPanel({
  tokens,
  initialOutputMint,
  initialInputMint,
  onClose,
  onDone,
}: {
  tokens: WalletToken[];
  /** Pre-selected output token (e.g. a mint scanned from a QR code). */
  initialOutputMint?: string;
  /** Pre-selected token to swap from (a token you hold, opened from its audit sheet). */
  initialInputMint?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { connection } = useConnection();
  const { publicKey, signTransaction } = useWallet();
  const initialIsPopular =
    initialOutputMint != null && POPULAR_TOKENS.some((p) => p.mint === initialOutputMint);
  const [fromMint, setFromMint] = useState(() => {
    if (initialInputMint && tokens.some((t) => t.mint === initialInputMint)) return initialInputMint;
    const first = tokens[0]?.mint ?? SOL_MINT;
    // Never start with the scanned token on both sides.
    return first === initialOutputMint ? (tokens[1]?.mint ?? first) : first;
  });
  const [toMint, setToMint] = useState(
    initialOutputMint
      ? initialIsPopular
        ? initialOutputMint
        : "custom"
      : initialInputMint && initialInputMint !== SOL_MINT
        ? SOL_MINT
        : POPULAR_TOKENS[1].mint
  );
  const [customTo, setCustomTo] = useState(
    initialOutputMint && !initialIsPopular ? initialOutputMint : ""
  );
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<SwapQuote | null>(null);
  const [outDecimals, setOutDecimals] = useState<number | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [swapping, setSwapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ signature: string; status: string } | null>(null);
  const [guardAudit, setGuardAudit] = useState<TokenAuditResult | null>(null);
  const [guardLoading, setGuardLoading] = useState(false);
  const [riskAck, setRiskAck] = useState(false);
  const reqSeq = useRef(0);
  const guardSeq = useRef(0);

  // Never quote a token against itself.
  useEffect(() => {
    if (toMint === fromMint) {
      const next = POPULAR_TOKENS.find((p) => p.mint !== fromMint);
      if (next) setToMint(next.mint);
    }
  }, [fromMint, toMint]);

  const from = tokens.find((t) => t.mint === fromMint);
  const outputMint = toMint === "custom" ? customTo.trim() : toMint;
  const outputSymbol =
    toMint === "custom"
      ? tokens.find((t) => t.mint === outputMint)?.symbol || `${outputMint.slice(0, 4)}…`
      : POPULAR_TOKENS.find((p) => p.mint === toMint)?.symbol ?? "";
  const maxRaw = from ? maxSpendableRaw(from) : BigInt(0);
  const maxUi = from ? fromRawAmount(maxRaw, from.decimals) : 0;
  const currentRaw = from ? toRawAmount(amount, from.decimals) : null;
  const currentKey = from && currentRaw ? `${from.mint}|${outputMint}|${currentRaw}` : "";

  const fetchQuote = useCallback(async () => {
    setError(null);
    setQuote(null);
    if (!from || !publicKey) return null;
    const raw = toRawAmount(amount, from.decimals);
    if (!raw || !outputMint) return null;
    if (raw > maxRaw) {
      setError(from.isNative ? `Keep ${SOL_FEE_RESERVE} SOL for fees.` : "Not enough balance.");
      return null;
    }
    let outKey: PublicKey;
    try {
      outKey = new PublicKey(outputMint);
    } catch {
      setError("Invalid token address.");
      return null;
    }
    const seq = ++reqSeq.current;
    setQuoting(true);
    try {
      const [res, dec] = await Promise.all([
        fetch("/api/swap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "order",
            inputMint: from.mint,
            outputMint: outKey.toBase58(),
            amount: raw.toString(),
            taker: publicKey.toBase58(),
          }),
        }),
        fetchMintDecimals(connection, outKey.toBase58()).catch(() => null),
      ]);
      const json = (await res.json()) as Omit<SwapQuote, "fetchedAt" | "key"> & {
        error?: string;
      };
      if (seq !== reqSeq.current) return null;
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const q: SwapQuote = {
        ...json,
        fetchedAt: Date.now(),
        key: `${from.mint}|${outputMint}|${raw}`,
      };
      setQuote(q);
      setOutDecimals(dec);
      if (!q.transaction && q.errorMessage) setError(String(q.errorMessage));
      return q;
    } catch (err) {
      if (seq === reqSeq.current) setError(err instanceof Error ? err.message : String(err));
      return null;
    } finally {
      if (seq === reqSeq.current) setQuoting(false);
    }
  }, [amount, connection, from, maxRaw, outputMint, publicKey]);

  // Live quote while typing (debounced).
  useEffect(() => {
    if (result) return;
    const t = setTimeout(() => void fetchQuote(), 600);
    return () => clearTimeout(t);
  }, [fetchQuote, result]);

  // Swap Guard: automatically run a live CoinGecko Pro audit on non-core output tokens.
  useEffect(() => {
    setRiskAck(false);
    setGuardAudit(null);
    if (!outputMint || CORE_VERIFIED_MINTS.has(outputMint)) {
      setGuardLoading(false);
      return;
    }
    try {
      new PublicKey(outputMint);
    } catch {
      setGuardLoading(false);
      return;
    }
    const seq = ++guardSeq.current;
    setGuardLoading(true);
    const timer = setTimeout(() => {
      void fetch("/api/token-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint: outputMint }),
      })
        .then((r) => (r.ok ? (r.json() as Promise<TokenAuditResult>) : null))
        .then((data) => {
          if (seq === guardSeq.current) setGuardAudit(data);
        })
        .catch(() => {
          if (seq === guardSeq.current) setGuardAudit(null);
        })
        .finally(() => {
          if (seq === guardSeq.current) setGuardLoading(false);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [outputMint]);

  async function doSwap() {
    if (!signTransaction) {
      setError("This wallet cannot sign swap transactions.");
      return;
    }
    setSwapping(true);
    setError(null);
    try {
      // Quotes expire quickly: refresh if older than 20s, and never sign a
      // quote made for another amount or token (input changed < 600 ms ago).
      let q = quote;
      if (
        !q ||
        !q.transaction ||
        q.key !== currentKey ||
        Date.now() - q.fetchedAt > 20_000
      ) {
        q = await fetchQuote();
      }
      if (!q?.transaction || !q.requestId) throw new Error("No route available for this swap.");
      const tx = VersionedTransaction.deserialize(base64ToBytes(q.transaction));
      const signed = await signTransaction(tx);
      const res = await fetch("/api/swap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "execute",
          signedTransaction: bytesToBase64(signed.serialize()),
          requestId: q.requestId,
        }),
      });
      const json = (await res.json()) as {
        status?: string;
        signature?: string | null;
        error?: string | null;
      };
      if (json.signature) {
        const ok = json.status === "Success";
        setResult({ signature: json.signature, status: ok ? "confirmed" : "failed" });
        if (ok) {
          haptic("success");
          onDone();
        }
      } else {
        throw new Error(json.error || "Swap failed.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Swap was not sent.");
    } finally {
      setSwapping(false);
    }
  }

  const outUi =
    quote?.outAmount && outDecimals != null ? fromRawAmount(quote.outAmount, outDecimals) : null;
  const impact = quote?.priceImpactPct != null ? Number(quote.priceImpactPct) : null;

  const {
    level: guardLevel,
    requiresAck,
    holdersKnown,
    auditHasData,
  } = computeSwapGuard({
    isCore: CORE_VERIFIED_MINTS.has(outputMint),
    loading: guardLoading,
    audit: guardAudit,
    priceImpactPct: impact,
  });

  // Buzz once each time Swap Guard turns to a risk level (not on every re-render).
  const lastGuardLevel = useRef(guardLevel);
  useEffect(() => {
    const prev = lastGuardLevel.current;
    lastGuardLevel.current = guardLevel;
    const risky = (l: string) => l === "high" || l === "unverified";
    if (risky(guardLevel) && !risky(prev)) haptic("alert");
  }, [guardLevel]);

  return (
    <Modal title="Swap" subtitle="Best route via Jupiter · protected by CoinGecko" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="swap-from" className={labelCls}>
              From
            </label>
            <button
              type="button"
              className="-my-2 py-2 pl-3 font-mono-num text-[11px] uppercase text-[#FFE27A]"
              onClick={() => from && setAmount(rawToDecimalString(maxRaw, from.decimals))}
            >
              Max {formatAmount(maxUi)}
            </button>
          </div>
          <TokenSelect
            id="swap-from"
            tokens={tokens}
            value={fromMint}
            onChange={(m) => {
              setFromMint(m);
              setResult(null);
            }}
          />
          <input
            aria-label="Amount to swap"
            className={`${inputCls} mt-2`}
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setResult(null);
            }}
            placeholder="0.0"
            inputMode="decimal"
          />
        </div>
        <div>
          <label htmlFor="swap-to" className={labelCls}>
            To
          </label>
          <select
            id="swap-to"
            className={inputCls}
            value={toMint}
            onChange={(e) => {
              setToMint(e.target.value);
              setResult(null);
            }}
          >
            {POPULAR_TOKENS.filter((p) => p.mint !== fromMint).map((p) => (
              <option key={p.mint} value={p.mint} className="bg-[#162044] text-white">
                {p.symbol} — {p.name}
              </option>
            ))}
            <option value="custom" className="bg-[#162044] text-white">Other token (paste address)…</option>
          </select>
          {toMint === "custom" && (
            <input
              aria-label="Token mint address"
              className={`${inputCls} mt-2`}
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              placeholder="Token mint address"
              spellCheck={false}
            />
          )}
        </div>

        <div className="rounded-2xl border border-white/15 bg-white/[0.07] p-4 text-xs">
          <div className="flex justify-between">
            <span className="text-white/75">You receive (est.)</span>
            <span className="font-semibold text-white">
              {quoting ? (
                <Loader2 className="inline h-3.5 w-3.5 animate-spin text-white" />
              ) : outUi != null ? (
                `${formatAmount(outUi)} ${outputSymbol}`
              ) : (
                "—"
              )}
            </span>
          </div>
          {quote?.outUsdValue != null && (
            <div className="mt-1.5 flex justify-between text-white/75">
              <span>Value</span>
              <span>{fmtUsd(Number(quote.outUsdValue))}</span>
            </div>
          )}
          {impact != null && Number.isFinite(impact) && (
            <div
              className={`mt-1.5 flex justify-between ${
                Math.abs(impact) > 1 ? "text-[#FFE27A]" : "text-white/75"
              }`}
            >
              <span>Price impact</span>
              <span>{Math.abs(impact).toFixed(2)}%</span>
            </div>
          )}
          {quote?.router && (
            <div className="mt-1.5 flex justify-between text-white/65">
              <span>Route</span>
              <span>{routeLabel(quote.router)}</span>
            </div>
          )}
        </div>

        {/* Swap Guard (CoinGecko Pro pre-swap safety check) */}
        {outputMint && (
          <div
            className={`rounded-xl border p-3 text-xs ${
              guardLevel === "high"
                ? "border-[#EF4444]/50 bg-[#EF4444]/10 text-[#FECACA]"
                : guardLevel === "warn" || guardLevel === "unverified"
                  ? "border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#FDE68A]"
                  : "border-[#FFE27A]/30 bg-[#FFE27A]/10 text-white"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold">
                {guardLevel === "loading" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : guardLevel === "high" || guardLevel === "warn" || guardLevel === "unverified" ? (
                  <ShieldAlert className="h-3.5 w-3.5" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                Swap Guard · CoinGecko Pro
              </span>
              <span className="font-mono-num text-[10px] uppercase opacity-80">
                {guardLevel === "core"
                  ? "Core asset"
                  : guardLevel === "loading"
                    ? "Scanning…"
                    : guardLevel === "high"
                      ? "High risk"
                      : guardLevel === "warn"
                        ? "Caution"
                        : guardLevel === "unverified"
                          ? "Unverified"
                          : "Clear"}
              </span>
            </div>
            {guardLevel === "core" ? (
              <p className="mt-1 text-[11px] opacity-85">
                Verified liquid Solana core asset.
              </p>
            ) : guardLevel === "loading" ? (
              <p className="mt-1 text-[11px] opacity-85">
                Checking GT Score &amp; Top-5 whale concentration…
              </p>
            ) : guardAudit && auditHasData ? (
              <p className="mt-1 text-[11px]">
                GT Score:{" "}
                <strong className="font-mono-num">
                  {guardAudit.gtScore != null ? `${Math.round(guardAudit.gtScore)}/100` : "N/A"}
                </strong>{" "}
                · Top 5 holders:{" "}
                <strong className="font-mono-num">
                  {holdersKnown ? `${guardAudit.top5ConcentrationPct.toFixed(1)}%` : "N/A"}
                </strong>
              </p>
            ) : (
              <p className="mt-1 text-[11px] opacity-85">
                No CoinGecko risk data for this token — verify the mint before signing.
              </p>
            )}
            {requiresAck && (
              <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11px] text-white">
                <input
                  type="checkbox"
                  checked={riskAck}
                  onChange={(e) => setRiskAck(e.target.checked)}
                  className="h-4 w-4 accent-[#EF4444]"
                />
                {guardLevel === "unverified"
                  ? "I understand this token could not be checked."
                  : "I understand the CoinGecko risk signals for this token."}
              </label>
            )}
          </div>
        )}

        {error && <p className="font-mono-num text-xs text-[#F87171]">{error}</p>}
        {result ? (
          <TxResult signature={result.signature} status={result.status} />
        ) : (
          <button
            type="button"
            className={`${btnPrimary} w-full`}
            disabled={
              swapping ||
              quoting ||
              !quote?.transaction ||
              quote.key !== currentKey ||
              guardLevel === "loading" ||
              (requiresAck && !riskAck)
            }
            onClick={() => void doSwap()}
          >
            {swapping ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowLeftRight className="h-4 w-4" />
            )}
            Swap in wallet
          </button>
        )}
        <p className="text-center text-xs text-white/65">
          Your Seeker wallet signs every swap — this app never holds your keys.
        </p>
      </div>
    </Modal>
  );
}

/* ----------------------------- Wallet card ----------------------------- */

export function WalletActions({
  holdings,
  onConnect,
  connecting,
  onActivity,
  showApi = false,
  weather = null,
  demoTotalUsd = null,
  onOpenNews,
  domain = null,
  swapRequest = null,
}: {
  holdings: WalletHolding[] | null;
  onConnect: () => void;
  connecting: boolean;
  onActivity: () => void;
  showApi?: boolean;
  /** Sky, day change and SOL high/low shown in the centered hero. */
  weather?: HeroWeather | null;
  /** Value of the sample wallet shown before the user connects. */
  demoTotalUsd?: number | null;
  onOpenNews?: () => void;
  /** .skr name of the connected wallet, shown in the address pill. */
  domain?: string | null;
  /** "Swap this token" from an audit sheet: opens Swap from that mint. */
  swapRequest?: { mint: string; n: number } | null;
}) {
  const { connection } = useConnection();
  const { publicKey, connected } = useWallet();
  const [tokens, setTokens] = useState<WalletToken[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [prefillSend, setPrefillSend] = useState<{
    recipient: string;
    amount?: string;
  } | null>(null);
  const [prefillSwapMint, setPrefillSwapMint] = useState<string | null>(null);
  const [swapFromMint, setSwapFromMint] = useState<string | null>(null);
  const [addrCopied, setAddrCopied] = useState(false);
  // Hidden balance is remembered on this phone only.
  const [hideBalance, setHideBalance] = useState(false);
  useEffect(() => {
    try {
      setHideBalance(localStorage.getItem("sw.hideBalance") === "1");
    } catch {
      /* private mode: keep it visible */
    }
  }, []);
  const toggleHide = useCallback(() => {
    setHideBalance((v) => {
      try {
        localStorage.setItem("sw.hideBalance", v ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !v;
    });
  }, []);
  // Token mint opened from a QR scan, with its live CoinGecko audit.
  const [scannedMint, setScannedMint] = useState<string | null>(null);
  const [scanAudit, setScanAudit] = useState<TokenAuditResult | null>(null);
  const [scanAuditLoading, setScanAuditLoading] = useState(false);
  const [scanAuditError, setScanAuditError] = useState<string | null>(null);
  // Bumped when the scanner closes, so a late answer cannot reopen a sheet.
  const scanSession = useRef(0);

  const openScannedToken = useCallback(async (mint: string) => {
    const session = scanSession.current;
    setPanel(null);
    setScannedMint(mint);
    setScanAudit(null);
    setScanAuditError(null);
    setScanAuditLoading(true);
    try {
      const res = await fetch("/api/token-audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mint }),
      });
      const json = (await res.json()) as TokenAuditResult & { error?: string };
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      if (session === scanSession.current) setScanAudit(json);
    } catch (err) {
      if (session === scanSession.current) {
        setScanAuditError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (session === scanSession.current) setScanAuditLoading(false);
    }
  }, []);

  // A bare base58 address can be a wallet or a token mint: ask the chain which one.
  // Solana Pay links, amounts and .skr names always mean "send to someone".
  const handleScanned = useCallback(
    async (scanned: ScannedQr) => {
      const session = scanSession.current;
      if (!scanned.fromUri && !scanned.amount && BASE58_ADDRESS_RE.test(scanned.recipient)) {
        let mint = false;
        try {
          mint = await Promise.race([
            isTokenMint(connection, scanned.recipient),
            new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 6_000)),
          ]);
        } catch {
          mint = false; // RPC hiccup: fall back to the Send sheet, as before.
        }
        if (session !== scanSession.current) return;
        if (mint) {
          void openScannedToken(scanned.recipient);
          return;
        }
      }
      if (session !== scanSession.current) return;
      setPrefillSend({ recipient: scanned.recipient, amount: scanned.amount });
      setPanel("send");
    },
    [connection, openScannedToken]
  );

  const closeScanner = useCallback(() => {
    scanSession.current += 1;
    setPanel(null);
  }, []);

  const known = useMemo(() => {
    const m = new Map<string, KnownTokenMeta>();
    for (const h of holdings ?? []) {
      const key = h.tokenType === "native" ? SOL_MINT : h.address;
      if (!key || m.has(key)) continue;
      m.set(key, { symbol: h.symbol, name: h.name, priceUsd: h.priceUsd || null });
    }
    return m;
  }, [holdings]);

  const refresh = useCallback(async () => {
    if (!publicKey) return;
    setLoading(true);
    setError(null);
    try {
      setTokens(await fetchWalletTokens(connection, publicKey, known));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load balances.");
    } finally {
      setLoading(false);
    }
  }, [connection, known, publicKey]);

  useEffect(() => {
    if (connected && publicKey) void refresh();
    else setTokens(null);
  }, [connected, publicKey, refresh]);

  useEffect(() => {
    if (!swapRequest || !tokens) return;
    setPrefillSwapMint(null);
    setSwapFromMint(swapRequest.mint);
    setPanel("swap");
    // Only a new request (new n) should reopen the sheet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [swapRequest?.n, Boolean(tokens)]);

  const handleDone = useCallback(() => {
    void refresh();
    onActivity();
  }, [onActivity, refresh]);

  if (!connected || !publicKey) {
    return (
      <section className="mb-5">
        <WalletHero
          eyebrow="Sample wallet"
          balance={demoTotalUsd != null ? fmtUsd(demoTotalUsd) : "…"}
          weather={weather}
          demo
          onOpenNews={onOpenNews}
        />
        <div className="mt-4 flex flex-col items-center gap-2">
          <button type="button" className={btnPrimary} onClick={onConnect} disabled={connecting}>
            {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
            Connect my Seeker wallet
          </button>
          <p className="text-xs text-white/75">To send, receive or swap your own tokens safely.</p>
        </div>
      </section>
    );
  }

  const sol = tokens?.[0];
  const totalUsd =
    tokens && tokens.some((t) => t.priceUsd != null)
      ? tokens.reduce((s, t) => s + (usdOf(t) ?? 0), 0)
      : null;
  const address = publicKey.toBase58();
  // Same rule as the Holdings list: an asset counts once it is worth at least $0.01.
  // Native SOL always counts; the rest (dust, spam, unpriced) is shown apart.
  const pricedCount = tokens
    ? tokens.filter((t, i) => i === 0 || (usdOf(t) ?? 0) >= 0.01).length
    : 0;
  const otherCount = tokens ? tokens.length - pricedCount : 0;
  const isEmpty = Boolean(tokens && tokens.every((t) => t.amountRaw === BigInt(0)));

  // The audit drawer is built around a wallet holding: describe the scanned token
  // with what we know (your balance if you hold it, otherwise zero).
  const scannedHeld = scannedMint ? tokens?.find((t) => t.mint === scannedMint) : undefined;
  const scannedHolding: WalletHolding | null = scannedMint
    ? {
        address: scannedMint,
        tokenType: "token",
        name: scanAudit?.name ?? scannedHeld?.name ?? "Scanned token",
        symbol: scanAudit?.symbol ?? scannedHeld?.symbol ?? `${scannedMint.slice(0, 4)}…`,
        coingeckoCoinId: scanAudit?.coingeckoCoinId ?? null,
        balance: scannedHeld?.uiAmount ?? 0,
        priceUsd: scannedHeld?.priceUsd ?? 0,
        valueUsd: usdOf(scannedHeld) ?? 0,
        change24hPct: null,
        liquidityUsd: null,
        tier: "long-tail",
      }
    : null;

  return (
    <section className="mb-5">
      <WalletHero
        eyebrow="My wallet"
        masked={hideBalance}
        chip={
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(address).then(() => {
                haptic("scan");
                setAddrCopied(true);
                setTimeout(() => setAddrCopied(false), 1500);
              });
            }}
            aria-label="Copy wallet address"
            className="inline-flex min-h-[32px] max-w-full items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 text-[11px] font-medium text-white"
          >
            {addrCopied ? <Check className="h-3 w-3 text-[#FFE27A]" /> : <Copy className="h-3 w-3" />}
            <span className="truncate">
              {addrCopied
                ? "Address copied"
                : `${domain ? `${domain} · ` : ""}${address.slice(0, 4)}…${address.slice(-4)}`}
            </span>
          </button>
        }
        balance={
          totalUsd != null
            ? fmtUsd(totalUsd)
            : sol
              ? `${formatAmount(sol.uiAmount)} SOL`
              : loading
                ? "…"
                : "—"
        }
        detail={
          <>
            {hideBalance
              ? "Balance hidden · "
              : sol && totalUsd != null
                ? `${formatAmount(sol.uiAmount)} SOL · `
                : ""}
            {tokens ? `${pricedCount} asset${pricedCount > 1 ? "s" : ""}` : ""}
            {otherCount > 0 && ` · +${otherCount} unpriced`}
          </>
        }
        weather={weather}
        onOpenNews={onOpenNews}
        corner={
          <div className="flex items-center">
          <button
            type="button"
            onClick={toggleHide}
            aria-label={hideBalance ? "Show balance" : "Hide balance"}
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/75 hover:text-white"
          >
            {hideBalance ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              // Balances from the chain, and prices + weather from CoinGecko.
              void refresh();
              onActivity();
            }}
            aria-label="Refresh wallet and weather"
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/75 hover:text-white"
            disabled={loading}
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
          </div>
        }
      />

      <div className="mt-5 grid grid-cols-4 gap-2">
        {(
          [
            { key: "send", label: "Send", Icon: Send, needsTokens: true },
            { key: "receive", label: "Receive", Icon: ArrowDownToLine, needsTokens: false },
            { key: "swap", label: "Swap", Icon: ArrowLeftRight, needsTokens: true },
            { key: "scan", label: "Scan", Icon: QrCode, needsTokens: true },
          ] as const
        ).map(({ key, label, Icon, needsTokens }) => (
          <button
            key={key}
            type="button"
            disabled={
              (needsTokens && !tokens) || (isEmpty && (key === "send" || key === "swap"))
            }
            onClick={() => {
              setPrefillSend(null);
              setPrefillSwapMint(null);
              setSwapFromMint(null);
              setPanel(key);
            }}
            className="flex flex-col items-center gap-1.5 text-xs font-medium text-white disabled:opacity-50"
          >
            <span
              className={`flex h-[54px] w-[54px] items-center justify-center rounded-full text-[#1B2240] shadow-md transition active:scale-95 ${
                isEmpty && key === "receive" ? "bg-[#FFE27A]" : "bg-white"
              }`}
            >
              <Icon className="h-5 w-5" />
            </span>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 font-mono-num text-xs text-[#F87171]">{error}</p>}

      {isEmpty && (
        <div className="mt-5 flex flex-col items-center rounded-[24px] border border-white/15 bg-slate-950/35 px-5 py-7 text-center backdrop-blur-md">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-white/10">
            <Sun className="h-6 w-6 text-[#FFE27A]" />
          </span>
          <p className="mt-3 text-lg font-semibold text-white">Your sky is ready</p>
          <p className="mt-1.5 max-w-[280px] text-sm leading-relaxed text-white/80">
            Receive your first SOL on your Solana Seeker to see your weather live and swap safely.
          </p>
          <button
            type="button"
            className={`${btnPrimary} mt-5 w-full`}
            onClick={() => setPanel("receive")}
          >
            <ArrowDownToLine className="h-4 w-4" />
            Receive SOL
          </button>
        </div>
      )}

      {panel === "receive" && <ReceivePanel address={address} onClose={() => setPanel(null)} />}
      {panel === "scan" && tokens && (
        <QrScannerModal onDetected={handleScanned} onClose={closeScanner} />
      )}
      <TokenAuditDrawer
        holding={scannedHolding}
        audit={scanAudit}
        loading={scanAuditLoading}
        error={scanAuditError}
        showApi={showApi}
        onClose={() => {
          scanSession.current += 1;
          setScannedMint(null);
        }}
        onSwap={
          scannedMint
            ? () => {
                setPrefillSwapMint(scannedMint);
                setScannedMint(null);
                setPanel("swap");
              }
            : undefined
        }
      />
      {panel === "send" && tokens && (
        <SendPanel
          tokens={tokens}
          initialRecipient={prefillSend?.recipient}
          initialAmount={prefillSend?.amount}
          onClose={() => {
            setPrefillSend(null);
            setPanel(null);
          }}
          onDone={handleDone}
        />
      )}
      {panel === "swap" && tokens && (
        <SwapPanel
          tokens={tokens}
          initialOutputMint={prefillSwapMint ?? undefined}
          initialInputMint={swapFromMint ?? undefined}
          onClose={() => {
            setPrefillSwapMint(null);
            setSwapFromMint(null);
            setPanel(null);
          }}
          onDone={handleDone}
        />
      )}
    </section>
  );
}

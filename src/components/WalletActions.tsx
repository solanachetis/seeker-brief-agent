"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { PublicKey, VersionedTransaction } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import type { WalletHolding } from "@/lib/coingecko";
import type { TokenAuditResult } from "@/lib/tokenAudit";
import { QrScannerModal } from "./QrScannerModal";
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
  "flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-white bg-white px-4 py-2 text-xs font-semibold text-[#1B2240] shadow-sm transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-50";
const inputCls =
  "min-h-[44px] w-full rounded-xl border border-white/20 bg-black/20 px-3 py-2 font-mono-num text-sm text-white outline-none placeholder:text-white/55 focus:border-white/60";
const labelCls = "mb-1 block text-[11px] font-medium text-white/80";

function usdOf(t: WalletToken | undefined): number | null {
  if (!t || t.priceUsd == null) return null;
  return t.uiAmount * t.priceUsd;
}

function fmtUsd(v: number | null): string {
  if (v == null || !Number.isFinite(v)) return "—";
  return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2, minimumFractionDigits: 2 })}`;
}

function TxResult({ signature, status }: { signature: string; status: string }) {
  const ok = status === "confirmed";
  return (
    <div
      className={`mt-3 border p-3 font-mono-num text-xs ${
        ok ? "border-[#14F195]/50 text-[#14F195]" : "border-[#F59E0B]/50 text-[#F59E0B]"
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
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 sm:items-center"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-[28px] border border-white/20 bg-[#1B2440]/95 p-5 pb-8 backdrop-blur-xl sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-mono-num text-sm font-semibold uppercase tracking-wider">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mr-2 flex h-11 w-11 items-center justify-center text-[#B4BAD9] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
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
        <option key={t.mint} value={t.mint}>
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
    <Modal title="Receive" onClose={onClose}>
      <div className="flex flex-col items-center gap-3">
        {qr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt="Wallet address QR code" width={240} height={240} />
        ) : (
          <div className="flex h-[240px] w-[240px] items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-[#14F195]" />
          </div>
        )}
        <p className="break-all text-center font-mono-num text-xs text-white">{address}</p>
        <button
          type="button"
          className={btnPrimary}
          onClick={() => {
            void navigator.clipboard.writeText(address).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            });
          }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? "Copied" : "Copy address"}
        </button>
        <p className="text-center text-[11px] text-[#8189B3]">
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
      if (status === "confirmed") onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transaction was not sent.");
      setStep("review");
    }
  }

  return (
    <Modal title="Send" onClose={onClose}>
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

/** Core liquid assets that skip the long-tail Swap Guard audit call. */
const CORE_VERIFIED_MINTS = new Set([
  SOL_MINT,
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", // USDT
  "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", // JUP
]);

function SwapPanel({
  tokens,
  onClose,
  onDone,
}: {
  tokens: WalletToken[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { connection } = useConnection();
  const { publicKey, signTransaction } = useWallet();
  const [fromMint, setFromMint] = useState(tokens[0]?.mint ?? SOL_MINT);
  const [toMint, setToMint] = useState(POPULAR_TOKENS[1].mint);
  const [customTo, setCustomTo] = useState("");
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
        if (ok) onDone();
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

  const isCoreOutput = CORE_VERIFIED_MINTS.has(outputMint);
  const guardLevel: "core" | "loading" | "safe" | "warn" | "high" = isCoreOutput
    ? "core"
    : guardLoading
      ? "loading"
      : guardAudit?.concentrationVerdict === "high-whale-risk" ||
          (guardAudit?.gtScore != null && guardAudit.gtScore < 35) ||
          (impact != null && Math.abs(impact) > 5)
        ? "high"
        : guardAudit?.concentrationVerdict === "moderate" ||
            (guardAudit?.gtScore != null && guardAudit.gtScore < 60) ||
            (impact != null && Math.abs(impact) > 2)
          ? "warn"
          : "safe";
  const requiresAck = guardLevel === "high";

  return (
    <Modal title="Swap" onClose={onClose}>
      <div className="space-y-3">
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="swap-from" className={labelCls}>
              From
            </label>
            <button
              type="button"
              className="-my-2 py-2 pl-3 font-mono-num text-[11px] uppercase text-[#14F195]"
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
              <option key={p.mint} value={p.mint}>
                {p.symbol} — {p.name}
              </option>
            ))}
            <option value="custom">Other token (paste address)…</option>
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

        <div className="rounded-xl border border-white/10 bg-black/20 p-3 font-mono-num text-xs">
          <div className="flex justify-between">
            <span className="text-[#B4BAD9]">You receive (est.)</span>
            <span>
              {quoting ? (
                <Loader2 className="inline h-3.5 w-3.5 animate-spin text-[#14F195]" />
              ) : outUi != null ? (
                `${formatAmount(outUi)} ${outputSymbol}`
              ) : (
                "—"
              )}
            </span>
          </div>
          {quote?.outUsdValue != null && (
            <div className="mt-1 flex justify-between text-[#B4BAD9]">
              <span>Value</span>
              <span>{fmtUsd(Number(quote.outUsdValue))}</span>
            </div>
          )}
          {impact != null && Number.isFinite(impact) && (
            <div
              className={`mt-1 flex justify-between ${
                Math.abs(impact) > 1 ? "text-[#F59E0B]" : "text-[#B4BAD9]"
              }`}
            >
              <span>Price impact</span>
              <span>{Math.abs(impact).toFixed(2)}%</span>
            </div>
          )}
          {quote?.router && (
            <div className="mt-1 flex justify-between text-[#8189B3]">
              <span>Route</span>
              <span>Jupiter · {quote.router}</span>
            </div>
          )}
        </div>

        {/* Swap Guard (CoinGecko Pro pre-swap safety check) */}
        {outputMint && (
          <div
            className={`rounded-xl border p-3 text-xs ${
              guardLevel === "high"
                ? "border-[#EF4444]/50 bg-[#EF4444]/10 text-[#FECACA]"
                : guardLevel === "warn"
                  ? "border-[#F59E0B]/50 bg-[#F59E0B]/10 text-[#FDE68A]"
                  : "border-[#14F195]/30 bg-[#14F195]/10 text-[#D1FAE5]"
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-semibold">
                {guardLevel === "loading" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : guardLevel === "high" || guardLevel === "warn" ? (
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
            ) : guardAudit ? (
              <div className="mt-1 space-y-1 text-[11px]">
                <p>
                  GT Score:{" "}
                  <strong className="font-mono-num">
                    {guardAudit.gtScore != null ? `${Math.round(guardAudit.gtScore)}/100` : "N/A"}
                  </strong>{" "}
                  · Top 5 holders:{" "}
                  <strong className="font-mono-num">
                    {guardAudit.top5ConcentrationPct.toFixed(1)}%
                  </strong>
                </p>
                {requiresAck && (
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 text-[11px] text-white">
                    <input
                      type="checkbox"
                      checked={riskAck}
                      onChange={(e) => setRiskAck(e.target.checked)}
                      className="h-4 w-4 accent-[#EF4444]"
                    />
                    I understand the CoinGecko risk signals for this token.
                  </label>
                )}
              </div>
            ) : (
              <p className="mt-1 text-[11px] opacity-85">
                Token not indexed yet on CoinGecko — verify mint before signing.
              </p>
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
        <p className="text-[11px] text-[#8189B3]">
          Best route by Jupiter. Your Seeker wallet signs; this app never holds your keys.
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
}: {
  holdings: WalletHolding[] | null;
  onConnect: () => void;
  connecting: boolean;
  onActivity: () => void;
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

  const handleDone = useCallback(() => {
    void refresh();
    onActivity();
  }, [onActivity, refresh]);

  if (!connected || !publicKey) {
    return (
      <section className="mb-4 overflow-hidden rounded-[24px] border border-white/20 bg-slate-950/35 p-4 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white/80">
              My Seeker Wallet
            </p>
            <p className="mt-1 text-sm text-white">
              Connect to send, receive, or swap tokens safely.
            </p>
          </div>
          <button type="button" className={btnPrimary} onClick={onConnect} disabled={connecting}>
            {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
            Connect
          </button>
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

  return (
    <section className="mb-4 rounded-[24px] border border-white/20 bg-slate-950/35 p-4 backdrop-blur-md">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-white/85">
            My wallet · {address.slice(0, 4)}…{address.slice(-4)}
          </p>
          <p className="mt-1 text-[34px] font-semibold tracking-tight leading-tight text-white">
            {totalUsd != null
              ? fmtUsd(totalUsd)
              : sol
                ? `${formatAmount(sol.uiAmount)} SOL`
                : loading
                  ? "…"
                  : "—"}
          </p>
          <p className="text-xs font-medium text-white/85">
            {sol && totalUsd != null ? `${formatAmount(sol.uiAmount)} SOL · ` : ""}
            {tokens ? `${tokens.length} asset${tokens.length > 1 ? "s" : ""}` : ""}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void refresh()}
          aria-label="Refresh balances"
          className="-mr-2 -mt-2 flex h-11 w-11 items-center justify-center rounded-full text-white/75 hover:text-white"
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2">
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
            disabled={needsTokens && !tokens}
            onClick={() => {
              setPrefillSend(null);
              setPanel(key);
            }}
            className="flex flex-col items-center gap-1.5 text-xs font-medium text-white disabled:opacity-50"
          >
            <span className="flex h-[54px] w-[54px] items-center justify-center rounded-full bg-white text-[#1B2240] shadow-md transition active:scale-95">
              <Icon className="h-5 w-5" />
            </span>
            {label}
          </button>
        ))}
      </div>
      {error && <p className="mt-2 font-mono-num text-xs text-[#F87171]">{error}</p>}

      {panel === "receive" && <ReceivePanel address={address} onClose={() => setPanel(null)} />}
      {panel === "scan" && tokens && (
        <QrScannerModal
          onDetected={(scanned) => {
            setPrefillSend(scanned);
            setPanel("send");
          }}
          onClose={() => setPanel(null)}
        />
      )}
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
        <SwapPanel tokens={tokens} onClose={() => setPanel(null)} onDone={handleDone} />
      )}
    </section>
  );
}

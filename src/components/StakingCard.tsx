"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { ArrowLeftRight, Check, Loader2, Lock, Sprout, Unlock } from "lucide-react";
import { Modal, TxResult, btnPrimary, inputCls, labelCls } from "./WalletActions";
import { haptic } from "@/lib/haptics";
import { normalizeSignature, waitForConfirmation, formatAmount, SOL_FEE_RESERVE } from "@/lib/walletOps";
import {
  LAMPORTS_PER_SOL,
  buildStakeTx,
  buildUnstakeTx,
  buildWithdrawTx,
  stakeRentLamports,
} from "@/lib/stakeTx";
import type { StakeStatus, ValidatorChoice } from "@/lib/staking";

interface StakeAccountRow {
  address: string;
  sol: number;
  lamports: number;
  voter: string | null;
  status: StakeStatus;
  validatorName: string | null;
}

interface StakingData {
  epoch: number;
  networkAprPct: number;
  minDelegationLamports: number;
  validators: ValidatorChoice[];
  accounts: StakeAccountRow[];
}

const STATUS: Record<StakeStatus, { label: string; tone: string }> = {
  activating: { label: "Starts earning next epoch", tone: "text-white/70" },
  active: { label: "Earning", tone: "text-[#FFE27A]" },
  deactivating: { label: "Unstaking · free next epoch", tone: "text-white/70" },
  inactive: { label: "Ready to withdraw", tone: "text-[#7DD3FC]" },
};

function initials(name: string): string {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/);
  return (words[0]?.[0] ?? "?").toUpperCase() + (words[1]?.[0] ?? "").toUpperCase();
}

function shortAddr(a: string) {
  return `${a.slice(0, 4)}…${a.slice(-4)}`;
}

/* --------------------------------------------------------------- card */

export function StakingCard({
  owner,
  masked,
  refreshKey,
  onLiquidStake,
  onChanged,
}: {
  owner: string;
  masked: boolean;
  refreshKey: unknown;
  /** Opens Swap SOL → JitoSOL (liquid staking, any amount). */
  onLiquidStake: () => void;
  /** A stake transaction landed: refresh balances. */
  onChanged: () => void;
}) {
  const { connection } = useConnection();
  const [data, setData] = useState<StakingData | null>(null);
  const [failed, setFailed] = useState(false);
  const [balanceLamports, setBalanceLamports] = useState<number | null>(null);
  const [sheet, setSheet] = useState<
    | { kind: "stake" }
    | { kind: "unstake" | "withdraw"; account: StakeAccountRow }
    | null
  >(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    fetch(`/api/staking?owner=${encodeURIComponent(owner)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        return (await r.json()) as StakingData;
      })
      .then((d) => alive && setData(d))
      .catch(() => alive && setFailed(true));
    connection
      .getBalance(new PublicKey(owner))
      .then((b) => alive && setBalanceLamports(b))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [connection, owner, refreshKey, reload]);

  const stakedSol = useMemo(
    () => (data?.accounts ?? []).filter((a) => a.status !== "inactive").reduce((s, a) => s + a.sol, 0),
    [data]
  );

  const done = useCallback(() => {
    setReload((n) => n + 1);
    onChanged();
  }, [onChanged]);

  return (
    <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <span className="font-mono-num text-[11px] uppercase tracking-wider text-white">Staking</span>
        {data && (
          <span className="font-mono-num text-[11px] text-[#FFE27A]">
            ≈ {data.networkAprPct.toFixed(1)}% a year
          </span>
        )}
      </div>

      {failed ? (
        <p className="px-4 py-4 text-xs text-white/70">Staking is unavailable right now.</p>
      ) : !data ? (
        <div className="flex items-center gap-2 px-4 py-4 text-xs text-white/70">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Reading your stake…
        </div>
      ) : (
        <>
          {data.accounts.length === 0 ? (
            <div className="flex items-center gap-3 px-4 py-3.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FFE27A]/15">
                <Sprout className="h-4 w-4 text-[#FFE27A]" />
              </span>
              <p className="text-xs leading-relaxed text-white/80">
                Put your SOL to work: it earns about {data.networkAprPct.toFixed(1)}% a year, and stays yours.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              <div className="flex items-baseline justify-between px-4 py-3">
                <span className="text-xs text-white/70">Staked</span>
                <span className="font-mono-num text-lg font-semibold text-white">
                  {masked ? "•••" : `${formatAmount(stakedSol, 4)} SOL`}
                </span>
              </div>
              {data.accounts.map((a) => {
                const st = STATUS[a.status];
                const action =
                  a.status === "active" || a.status === "activating"
                    ? ({ kind: "unstake", label: "Unstake", Icon: Unlock } as const)
                    : a.status === "inactive"
                      ? ({ kind: "withdraw", label: "Withdraw", Icon: ArrowLeftRight } as const)
                      : null;
                const name = a.validatorName ?? (a.voter ? shortAddr(a.voter) : "Not delegated");
                return (
                  <div key={a.address} className="flex items-center gap-3 px-4 py-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] font-semibold text-white">
                      {initials(name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-white">{name}</span>
                      <span className={`block text-[11px] ${st.tone}`}>{st.label}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block font-mono-num text-sm font-semibold text-white">
                        {masked ? "•••" : `${formatAmount(a.sol, 4)} SOL`}
                      </span>
                      {action && (
                        <button
                          type="button"
                          onClick={() => setSheet({ kind: action.kind, account: a })}
                          className="mt-1 inline-flex min-h-[32px] items-center gap-1 rounded-full border border-white/20 px-2.5 text-[11px] font-medium text-white/90 hover:border-white/50"
                        >
                          <action.Icon className="h-3 w-3" />
                          {action.label}
                        </button>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          <div className="border-t border-white/10 px-4 py-3">
            <button type="button" className={`${btnPrimary} w-full`} onClick={() => setSheet({ kind: "stake" })}>
              <Sprout className="h-4 w-4" />
              Stake SOL
            </button>
          </div>
        </>
      )}

      {sheet?.kind === "stake" && data && (
        <StakeSheet
          data={data}
          balanceLamports={balanceLamports}
          onClose={() => setSheet(null)}
          onLiquid={() => {
            setSheet(null);
            onLiquidStake();
          }}
          onDone={done}
        />
      )}
      {(sheet?.kind === "unstake" || sheet?.kind === "withdraw") && (
        <StakeAccountSheet
          kind={sheet.kind}
          account={sheet.account}
          onClose={() => setSheet(null)}
          onDone={done}
        />
      )}
    </section>
  );
}

/* --------------------------------------------------------- stake sheet */

function StakeSheet({
  data,
  balanceLamports,
  onClose,
  onLiquid,
  onDone,
}: {
  data: StakingData;
  balanceLamports: number | null;
  onClose: () => void;
  onLiquid: () => void;
  onDone: () => void;
}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [rent, setRent] = useState<number | null>(null);
  const [amount, setAmount] = useState("");
  const [vote, setVote] = useState(data.validators[0]?.vote ?? "");
  const [step, setStep] = useState<"form" | "review" | "sending">("form");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ signature: string; status: string } | null>(null);

  useEffect(() => {
    stakeRentLamports(connection).then(setRent).catch(() => setRent(2_282_880));
  }, [connection]);

  const minSol = data.minDelegationLamports / LAMPORTS_PER_SOL;
  const reserve = SOL_FEE_RESERVE * LAMPORTS_PER_SOL;
  const maxLamports =
    balanceLamports != null && rent != null ? Math.max(balanceLamports - rent - reserve, 0) : null;
  const canNative = maxLamports != null && maxLamports >= data.minDelegationLamports;
  const [mode, setMode] = useState<"native" | "liquid">("native");
  useEffect(() => {
    if (maxLamports != null && !canNative) setMode("liquid");
  }, [maxLamports, canNative]);

  const amt = Number(amount);
  const lamports = Number.isFinite(amt) ? Math.round(amt * LAMPORTS_PER_SOL) : 0;
  const validator = data.validators.find((v) => v.vote === vote) ?? null;
  const amountError =
    !amount
      ? null
      : !(amt > 0)
        ? "Enter an amount."
        : lamports < data.minDelegationLamports
          ? `Solana needs at least ${formatAmount(minSol, 4)} SOL per stake.`
          : maxLamports != null && lamports > maxLamports
            ? "More than you can stake (fees and deposit included)."
            : null;
  const yearly = validator && amt > 0 ? (amt * validator.aprPct) / 100 : null;

  async function confirm() {
    if (!publicKey || !validator || rent == null) return;
    setStep("sending");
    setError(null);
    try {
      const { tx } = await buildStakeTx(connection, publicKey, new PublicKey(validator.vote), lamports, rent);
      const signature = normalizeSignature(await sendTransaction(tx, connection));
      setResult({ signature, status: "pending" });
      const status = await waitForConfirmation(connection, signature);
      setResult({ signature, status });
      if (status === "confirmed") {
        haptic("success");
        onDone();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stake was not sent.");
      setStep("review");
    }
  }

  return (
    <Modal title="Stake SOL" subtitle="Earn rewards while your SOL stays yours" onClose={onClose}>
      {step === "form" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/[0.06] p-1">
            {(
              [
                ["native", `Native · ${formatAmount(minSol, 2)} SOL min`],
                ["liquid", "Liquid · any amount"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`min-h-[40px] rounded-xl text-xs font-semibold transition ${
                  mode === id ? "bg-white text-[#131C38]" : "text-white/75"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {mode === "liquid" ? (
            <div className="space-y-3">
              <p className="text-sm leading-relaxed text-white/85">
                Swap SOL for <b>JitoSOL</b>: it keeps earning staking rewards (about{" "}
                {data.networkAprPct.toFixed(1)}% a year, plus tips) and you can swap back at any time,
                with no waiting.
              </p>
              {!canNative && maxLamports != null && (
                <p className="text-xs text-white/65">
                  Native staking needs {formatAmount(minSol, 2)} SOL. Liquid staking works with what you have.
                </p>
              )}
              <button type="button" className={`${btnPrimary} w-full`} onClick={onLiquid}>
                <ArrowLeftRight className="h-4 w-4" />
                Continue to Swap
              </button>
              <p className="text-[11px] text-white/60">Swap Guard checks JitoSOL before you swap.</p>
            </div>
          ) : (
            <>
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="stake-amount" className={labelCls}>
                    Amount (SOL)
                  </label>
                  {maxLamports != null && (
                    <button
                      type="button"
                      className="mb-1.5 text-xs font-semibold text-[#FFE27A]"
                      onClick={() => setAmount(String(Math.floor(maxLamports / 1000) / 1_000_000))}
                    >
                      Max {formatAmount(maxLamports / LAMPORTS_PER_SOL, 4)}
                    </button>
                  )}
                </div>
                <input
                  id="stake-amount"
                  inputMode="decimal"
                  className={inputCls}
                  placeholder={`${formatAmount(minSol, 2)} or more`}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))}
                />
                {amountError && <p className="mt-1.5 text-xs text-[#F59E0B]">{amountError}</p>}
              </div>

              <div>
                <span className={labelCls}>Validator</span>
                <p className="-mt-1 mb-2 text-[11px] text-white/60">
                  Reliable, low-fee validators outside the 20 largest, so stake stays spread out.
                </p>
                <div className="max-h-[38dvh] space-y-1.5 overflow-y-auto pr-1">
                  {data.validators.map((v) => {
                    const on = v.vote === vote;
                    return (
                      <button
                        key={v.vote}
                        type="button"
                        onClick={() => setVote(v.vote)}
                        className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition ${
                          on ? "border-[#FFE27A]/70 bg-[#FFE27A]/10" : "border-white/10 bg-white/[0.04]"
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-semibold">
                          {initials(v.name)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-white">{v.name}</span>
                          <span className="block text-[11px] text-white/65">
                            Fee {v.commission}% · Votes {v.uptimePct}%
                          </span>
                        </span>
                        <span className="shrink-0 font-mono-num text-xs text-[#FFE27A]">{v.aprPct.toFixed(1)}%</span>
                        {on && <Check className="h-4 w-4 shrink-0 text-[#FFE27A]" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                className={`${btnPrimary} w-full`}
                disabled={!canNative || !validator || !amount || amountError != null || rent == null}
                onClick={() => setStep("review")}
              >
                Review
              </button>
              {maxLamports != null && !canNative && (
                <p className="text-xs text-white/65">
                  You need {formatAmount(minSol, 2)} SOL (plus a small deposit) to stake natively. Try Liquid.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {(step === "review" || step === "sending") && validator && (
        <div className="space-y-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-sm">
            <div className="flex justify-between gap-3">
              <span className="text-white/65">Stake</span>
              <span className="font-mono-num">{formatAmount(amt, 6)} SOL</span>
            </div>
            <div className="mt-2 flex justify-between gap-3">
              <span className="text-white/65">Validator</span>
              <span className="truncate text-right">{validator.name}</span>
            </div>
            <div className="mt-2 flex justify-between gap-3">
              <span className="text-white/65">Estimated reward</span>
              <span className="font-mono-num text-[#FFE27A]">
                {yearly != null ? `≈ ${formatAmount(yearly, 4)} SOL a year` : "—"}
              </span>
            </div>
            <div className="mt-2 flex justify-between gap-3">
              <span className="text-white/65">Refundable deposit</span>
              <span className="font-mono-num">{formatAmount((rent ?? 0) / LAMPORTS_PER_SOL, 6)} SOL</span>
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-white/65">
            Rewards start next epoch (about 2 days). To get your SOL back, unstake, then withdraw once the epoch
            ends. Rewards are an estimate, not a promise. Your Seeker wallet will ask you to approve.
          </p>
          {error && <p className="font-mono-num text-xs text-[#F87171]">{error}</p>}
          {result ? (
            <TxResult signature={result.signature} status={result.status} />
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                className="flex-1 rounded-2xl border border-white/15 px-3 py-2 text-xs font-semibold text-white/80"
                disabled={step === "sending"}
                onClick={() => setStep("form")}
              >
                Back
              </button>
              <button
                type="button"
                className={`${btnPrimary} flex-1`}
                disabled={step === "sending"}
                onClick={() => void confirm()}
              >
                {step === "sending" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
                Confirm in wallet
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------ unstake / withdraw */

function StakeAccountSheet({
  kind,
  account,
  onClose,
  onDone,
}: {
  kind: "unstake" | "withdraw";
  account: StakeAccountRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ signature: string; status: string } | null>(null);
  const name = account.validatorName ?? "this validator";

  async function confirm() {
    if (!publicKey) return;
    setSending(true);
    setError(null);
    try {
      const stake = new PublicKey(account.address);
      const tx =
        kind === "unstake"
          ? await buildUnstakeTx(connection, publicKey, stake)
          : await buildWithdrawTx(connection, publicKey, stake, account.lamports);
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
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal
      title={kind === "unstake" ? "Unstake SOL" : "Withdraw SOL"}
      subtitle={kind === "unstake" ? `Stop staking with ${name}` : "Move it back to your wallet"}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-sm">
          <div className="flex justify-between gap-3">
            <span className="text-white/65">Amount</span>
            <span className="font-mono-num">{formatAmount(account.sol, 6)} SOL</span>
          </div>
          <div className="mt-2 flex justify-between gap-3">
            <span className="text-white/65">Stake account</span>
            <span className="font-mono-num">{shortAddr(account.address)}</span>
          </div>
        </div>
        <p className="text-[11px] leading-relaxed text-white/65">
          {kind === "unstake"
            ? "Rewards stop now. Your SOL is free to withdraw when the epoch ends (about 2 days)."
            : "Everything in this stake account, deposit included, comes back to your wallet."}{" "}
          Your Seeker wallet will ask you to approve.
        </p>
        {error && <p className="font-mono-num text-xs text-[#F87171]">{error}</p>}
        {result ? (
          <TxResult signature={result.signature} status={result.status} />
        ) : (
          <button type="button" className={`${btnPrimary} w-full`} disabled={sending} onClick={() => void confirm()}>
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlock className="h-4 w-4" />}
            Confirm in wallet
          </button>
        )}
      </div>
    </Modal>
  );
}

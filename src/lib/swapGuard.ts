import type { TokenAuditResult } from "./tokenAudit";

export type GuardLevel = "core" | "loading" | "safe" | "warn" | "high" | "unverified";

export type GuardAudit = Pick<TokenAuditResult, "gtScore" | "concentrationVerdict"> & {
  holders: readonly unknown[];
};

export interface GuardInput {
  /** Output token is a verified core asset (SOL, USDC, USDT, JUP, JitoSOL). */
  isCore: boolean;
  /** The CoinGecko audit is still running. */
  loading: boolean;
  /** CoinGecko audit of the output token, or null when it failed / was not run. */
  audit: GuardAudit | null;
  /** Jupiter price impact in percent, or null when there is no quote yet. */
  priceImpactPct: number | null;
}

export interface GuardResult {
  level: GuardLevel;
  /** The swap button stays disabled until the user ticks the risk checkbox. */
  requiresAck: boolean;
  /** CoinGecko returned the top holders (otherwise the concentration is unknown). */
  holdersKnown: boolean;
  /** CoinGecko returned at least a GT Score or the top holders. */
  auditHasData: boolean;
}

/**
 * Swap Guard: how risky the output token of a swap looks before signing.
 * The audit route answers 200 even when CoinGecko returned nothing (empty holders,
 * null GT Score), so an empty audit counts as "unverified", never as "safe".
 */
export function computeSwapGuard({ isCore, loading, audit, priceImpactPct }: GuardInput): GuardResult {
  const holdersKnown = (audit?.holders.length ?? 0) > 0;
  const auditHasData = audit != null && (audit.gtScore != null || holdersKnown);
  const impact = priceImpactPct != null ? Math.abs(priceImpactPct) : null;
  const gt = audit?.gtScore ?? null;

  let level: GuardLevel;
  if (isCore) level = "core";
  else if (loading) level = "loading";
  else if (
    (holdersKnown && audit?.concentrationVerdict === "high-whale-risk") ||
    (gt != null && gt < 35) ||
    (impact != null && impact > 5)
  )
    level = "high";
  else if (!auditHasData) level = "unverified";
  else if (
    !holdersKnown ||
    audit?.concentrationVerdict === "moderate" ||
    (gt != null && gt < 60) ||
    (impact != null && impact > 2)
  )
    level = "warn";
  else level = "safe";

  return {
    level,
    requiresAck: level === "high" || level === "unverified",
    holdersKnown,
    auditHasData,
  };
}

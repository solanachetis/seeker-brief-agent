/**
 * Native SOL staking, read side: validators to pick from, the user's stake
 * accounts and their state. Pure helpers are exported for tests; the fetchers
 * run server-side (they need the private RPC URL).
 */
import { getSolanaRpcUrl } from "./solanaRpc";

export const STAKE_PROGRAM_ID = "Stake11111111111111111111111111111111111111";
const CONFIG_PROGRAM_ID = "Config1111111111111111111111111111111111111";
const U64_MAX = BigInt("18446744073709551615");
const LAMPORTS = 1_000_000_000;

export type StakeStatus = "activating" | "active" | "deactivating" | "inactive";

/** Where a stake account stands this epoch (stake changes take effect at the next epoch). */
export function stakeStatus(
  delegation: { activationEpoch: string | number; deactivationEpoch: string | number } | null,
  currentEpoch: number
): StakeStatus {
  if (!delegation) return "inactive";
  const epoch = BigInt(currentEpoch);
  const deact = BigInt(delegation.deactivationEpoch);
  if (deact !== U64_MAX) return epoch > deact ? "inactive" : "deactivating";
  return BigInt(delegation.activationEpoch) >= epoch ? "activating" : "active";
}

/**
 * Yearly reward rate paid to stakers: new SOL minted for validators, spread
 * over all staked SOL, minus the validator's commission. MEV tips not included.
 */
export function estimateApr(input: {
  validatorInflation: number;
  totalSupplyLamports: number;
  totalActiveStakeLamports: number;
  commissionPct: number;
}): number {
  const { validatorInflation, totalSupplyLamports, totalActiveStakeLamports, commissionPct } = input;
  if (!(totalActiveStakeLamports > 0) || !(totalSupplyLamports > 0)) return 0;
  const gross = (validatorInflation * totalSupplyLamports) / totalActiveStakeLamports;
  return gross * (1 - Math.min(Math.max(commissionPct, 0), 100) / 100);
}

export interface VoteAccountLite {
  votePubkey: string;
  nodePubkey: string;
  commission: number;
  activatedStake: number;
  epochCredits: Array<[number, number, number]>;
}

export interface ValidatorChoice {
  vote: string;
  name: string;
  iconUrl: string | null;
  website: string | null;
  commission: number;
  aprPct: number;
  stakeSol: number;
  /** Votes landed last epoch versus the best validators, 0-100: how reliably it votes. */
  uptimePct: number;
}

/** Vote credits earned in the last full epoch. */
function lastEpochCredits(v: VoteAccountLite): number {
  const ec = v.epochCredits;
  if (!ec || ec.length < 2) return 0;
  const [, credits, prev] = ec[ec.length - 2];
  return Math.max(credits - prev, 0);
}

/**
 * Validators worth offering: named, low commission (≤ 5%), voting reliably,
 * and not among the very largest, to keep stake spread out. Best voters first.
 */
export function pickValidators(
  votes: VoteAccountLite[],
  names: Map<string, { name: string; iconUrl: string | null; website: string | null }>,
  aprBase: number,
  limit = 12
): ValidatorChoice[] {
  const credits = votes.map(lastEpochCredits);
  const sorted = [...credits].sort((a, b) => b - a);
  const best = sorted[0] ?? 0;
  if (best === 0) return [];
  // Since votes are paid by stake, credits grow with stake: compare credits per
  // staked SOL instead. Older networks pay a flat amount per vote.
  const median = sorted[Math.floor(sorted.length / 2)];
  const stakeWeighted = best > 3 * median;
  const metric = votes.map((v, i) =>
    stakeWeighted ? (v.activatedStake > 0 ? credits[i] / v.activatedStake : 0) : credits[i]
  );
  // Reference = 90th percentile, so one odd account (stake just moved) does not set the bar.
  const ranked = [...metric].sort((a, b) => b - a);
  const ref = ranked[Math.floor(ranked.length * 0.1)] || ranked[0];
  if (!(ref > 0)) return [];
  const bySize = [...votes].sort((a, b) => b.activatedStake - a.activatedStake);
  const giants = new Set(bySize.slice(0, 20).map((v) => v.votePubkey));

  return votes
    .map((v, i) => ({ v, uptime: Math.min(100, (metric[i] / ref) * 100) }))
    .filter(
      ({ v, uptime }) =>
        v.commission <= 5 &&
        uptime >= 97 &&
        !giants.has(v.votePubkey) &&
        v.activatedStake >= 50_000 * LAMPORTS &&
        names.get(v.nodePubkey)?.name
    )
    .sort((a, b) => b.uptime - a.uptime || a.v.commission - b.v.commission)
    .slice(0, limit)
    .map(({ v, uptime }) => {
      const info = names.get(v.nodePubkey)!;
      return {
        vote: v.votePubkey,
        name: info.name,
        iconUrl: info.iconUrl,
        website: info.website,
        commission: v.commission,
        aprPct: Math.round(aprBase * (1 - v.commission / 100) * 10000) / 100,
        stakeSol: Math.round(v.activatedStake / LAMPORTS),
        uptimePct: Math.round(uptime * 10) / 10,
      };
    });
}

// ---------------------------------------------------------------- fetchers

/**
 * Total SOL supply, in lamports. From CoinGecko (fast); the RPC's getSupply
 * can take over 25 s on large providers, so it is only the fallback.
 */
async function totalSupplyLamports(): Promise<number> {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (key) {
    try {
      const res = await fetch(
        "https://pro-api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana",
        { headers: { Accept: "application/json", "x-cg-pro-api-key": key }, signal: AbortSignal.timeout(8000) }
      );
      if (res.ok) {
        const [sol] = (await res.json()) as Array<{ total_supply?: number | null }>;
        if (sol?.total_supply && sol.total_supply > 0) return sol.total_supply * LAMPORTS;
      }
    } catch {
      /* fall back to the RPC */
    }
  }
  const supply = await rpc<{ value: { total: number } }>("getSupply", [{ excludeNonCirculatingAccountsList: true }]);
  return supply.value.total;
}

async function rpc<T>(method: string, params: unknown[] = []): Promise<T> {
  const t0 = Date.now();
  const res = await fetch(getSolanaRpcUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(25_000),
  }).catch((err) => {
    throw new Error(`${method} after ${Date.now() - t0}ms: ${err instanceof Error ? err.message : err}`);
  });
  if (!res.ok) throw new Error(`${method}: HTTP ${res.status}`);
  const json = (await res.json()) as { result?: T; error?: { message?: string } };
  if (json.error) throw new Error(`${method}: ${json.error.message ?? "RPC error"}`);
  return json.result as T;
}

function safeUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

async function fetchValidatorNames() {
  type Parsed = {
    account: {
      data: {
        parsed?: {
          type?: string;
          info?: {
            keys?: Array<{ pubkey: string; signer: boolean }>;
            configData?: { name?: string; iconUrl?: string; website?: string };
          };
        };
      };
    };
  };
  const rows = await rpc<Parsed[]>("getProgramAccounts", [
    CONFIG_PROGRAM_ID,
    { encoding: "jsonParsed" },
  ]);
  const names = new Map<string, { name: string; iconUrl: string | null; website: string | null }>();
  for (const r of rows) {
    const p = r.account?.data?.parsed;
    if (p?.type !== "validatorInfo") continue;
    const identity = p.info?.keys?.find((k) => k.signer)?.pubkey;
    const name = p.info?.configData?.name?.trim().slice(0, 40);
    if (!identity || !name) continue;
    names.set(identity, {
      name,
      iconUrl: safeUrl(p.info?.configData?.iconUrl),
      website: safeUrl(p.info?.configData?.website),
    });
  }
  return names;
}

export interface ValidatorsSnapshot {
  epoch: number;
  networkAprPct: number;
  /** Smallest amount a native stake account may delegate (network rule). */
  minDelegationLamports: number;
  validators: ValidatorChoice[];
  /** Validator name by vote account, to label stake accounts with any validator. */
  nameByVote: Map<string, string>;
  fetchedAt: number;
}

let cache: ValidatorsSnapshot | null = null;
const CACHE_MS = 30 * 60_000;

export async function getValidatorsSnapshot(): Promise<ValidatorsSnapshot> {
  if (cache && Date.now() - cache.fetchedAt < CACHE_MS) return cache;

  const [voteAccounts, inflation, supply, epochInfo, names, minDelegation] = await Promise.all([
    rpc<{ current: VoteAccountLite[] }>("getVoteAccounts", [{ keepUnstakedDelinquents: false }]),
    rpc<{ validator: number }>("getInflationRate"),
    totalSupplyLamports(),
    rpc<{ epoch: number }>("getEpochInfo"),
    fetchValidatorNames(),
    rpc<{ value: number }>("getStakeMinimumDelegation").catch(() => ({ value: 1_000_000_000 })),
  ]);

  const totalStake = voteAccounts.current.reduce((s, v) => s + v.activatedStake, 0);
  const aprBase = estimateApr({
    validatorInflation: inflation.validator,
    totalSupplyLamports: supply,
    totalActiveStakeLamports: totalStake,
    commissionPct: 0,
  });

  cache = {
    epoch: epochInfo.epoch,
    networkAprPct: Math.round(aprBase * 10000) / 100,
    minDelegationLamports: minDelegation.value,
    validators: pickValidators(voteAccounts.current, names, aprBase),
    nameByVote: new Map(
      voteAccounts.current
        .filter((v) => names.has(v.nodePubkey))
        .map((v) => [v.votePubkey, names.get(v.nodePubkey)!.name])
    ),
    fetchedAt: Date.now(),
  };
  return cache;
}

export interface StakeAccountView {
  address: string;
  sol: number;
  lamports: number;
  voter: string | null;
  status: StakeStatus;
}

/** Stake accounts this wallet can withdraw from. */
export async function getStakeAccounts(owner: string, epoch: number): Promise<StakeAccountView[]> {
  type Row = {
    pubkey: string;
    account: {
      lamports: number;
      data: {
        parsed?: {
          info?: {
            stake?: {
              delegation?: {
                voter: string;
                activationEpoch: string;
                deactivationEpoch: string;
              };
            } | null;
          };
        };
      };
    };
  };
  const rows = await rpc<Row[]>("getProgramAccounts", [
    STAKE_PROGRAM_ID,
    {
      encoding: "jsonParsed",
      filters: [{ dataSize: 200 }, { memcmp: { offset: 44, bytes: owner } }],
    },
  ]);
  return rows
    .map((r) => {
      const d = r.account.data.parsed?.info?.stake?.delegation ?? null;
      return {
        address: r.pubkey,
        lamports: r.account.lamports,
        sol: r.account.lamports / LAMPORTS,
        voter: d?.voter ?? null,
        status: stakeStatus(d, epoch),
      };
    })
    .sort((a, b) => b.lamports - a.lamports);
}

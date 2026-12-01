export interface NativeStakeSummary {
  stakedSol: number;
  stakeAccountsCount: number;
  latencyMs: number;
  status: "ok" | "error";
  error?: string;
}

const STAKE_PROGRAM_ID = "Stake11111111111111111111111111111111111111";

interface RpcStakeAccount {
  pubkey?: string;
  account?: {
    lamports?: number;
  };
}

async function queryStakeByOffset(
  rpcUrl: string,
  walletAddress: string,
  offset: number,
  signal: AbortSignal
): Promise<RpcStakeAccount[]> {
  const res = await fetch(rpcUrl, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getProgramAccounts",
      params: [
        STAKE_PROGRAM_ID,
        {
          encoding: "base64",
          dataSlice: { offset: 0, length: 0 },
          filters: [
            { dataSize: 200 },
            { memcmp: { offset, bytes: walletAddress } },
          ],
        },
      ],
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    result?: RpcStakeAccount[];
    error?: { message?: string };
  };
  if (json.error) {
    throw new Error(json.error.message || "RPC error");
  }
  return Array.isArray(json.result) ? json.result : [];
}

/**
 * Fetches native delegated SOL stake accounts where the wallet is authorized staker (offset 12)
 * or withdrawer (offset 44), deduplicated by stake account pubkey.
 */
export async function fetchNativeSolStaking(
  walletAddress: string
): Promise<NativeStakeSummary> {
  const started = Date.now();
  const rpcUrl =
    process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const [asStaker, asWithdrawer] = await Promise.all([
      queryStakeByOffset(rpcUrl, walletAddress, 12, controller.signal),
      queryStakeByOffset(rpcUrl, walletAddress, 44, controller.signal),
    ]);

    const seen = new Map<string, number>();
    for (const acc of [...asStaker, ...asWithdrawer]) {
      if (acc.pubkey && typeof acc.account?.lamports === "number") {
        seen.set(acc.pubkey, acc.account.lamports);
      }
    }

    let totalLamports = 0;
    for (const lamports of seen.values()) {
      totalLamports += lamports;
    }

    return {
      stakedSol: totalLamports / 1e9,
      stakeAccountsCount: seen.size,
      latencyMs: Date.now() - started,
      status: "ok",
    };
  } catch (err) {
    return {
      stakedSol: 0,
      stakeAccountsCount: 0,
      latencyMs: Date.now() - started,
      status: "error",
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timeout);
  }
}

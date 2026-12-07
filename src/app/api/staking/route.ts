import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getStakeAccounts, getValidatorsSnapshot } from "@/lib/staking";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

/** Staking screen data: validators to pick from, network reward rate, and (with ?owner=) the wallet's stake accounts. */
export async function GET(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`staking:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const ownerRaw = request.nextUrl.searchParams.get("owner")?.trim() ?? "";
  let owner: string | null = null;
  if (ownerRaw) {
    try {
      owner = new PublicKey(ownerRaw).toBase58();
    } catch {
      return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
    }
  }

  try {
    const snap = await getValidatorsSnapshot();
    const accounts = owner ? await getStakeAccounts(owner, snap.epoch) : [];
    return NextResponse.json(
      {
        epoch: snap.epoch,
        networkAprPct: snap.networkAprPct,
        minDelegationLamports: snap.minDelegationLamports,
        validators: snap.validators,
        accounts: accounts.map((a) => ({
          ...a,
          validatorName: a.voter ? (snap.nameByVote.get(a.voter) ?? null) : null,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("staking", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Staking data is unavailable right now." }, { status: 502 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getCollectibles } from "@/lib/collectibles";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

/** The wallet's NFTs (DAS via the private RPC), scam airdrops flagged. */
export async function GET(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const rl = checkRateLimit(`collectibles:${getClientIp(request.headers)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  let owner: string;
  try {
    owner = new PublicKey(request.nextUrl.searchParams.get("owner")?.trim() ?? "").toBase58();
  } catch {
    return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
  }
  try {
    const data = await getCollectibles(owner);
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("collectibles", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Collectibles are unavailable right now." }, { status: 502 });
  }
}

import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { getTokenSymbols } from "@/lib/tokenNames";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

/** Symbols of tokens the price feed does not know (DAS metadata), for the activity list. */
export async function GET(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const rl = checkRateLimit(`token-names:${getClientIp(request.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  const raw = (request.nextUrl.searchParams.get("mints") ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  let mints: string[];
  try {
    mints = [...new Set(raw.map((m) => new PublicKey(m).toBase58()))];
  } catch {
    return NextResponse.json({ error: "Invalid mint address." }, { status: 400 });
  }
  if (mints.length === 0 || mints.length > 50) {
    return NextResponse.json({ error: "Send 1 to 50 mints." }, { status: 400 });
  }
  try {
    const symbols = await getTokenSymbols(mints);
    return NextResponse.json({ symbols }, { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (err) {
    console.error("token-names", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Token names are unavailable right now." }, { status: 502 });
  }
}

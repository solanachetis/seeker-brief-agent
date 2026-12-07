import { NextRequest, NextResponse } from "next/server";
import { resolveSolanaInput, verifySeekerIdentity } from "@/lib/solanaIdentity";
import { gatherMarketSnapshot } from "@/lib/coingecko";
import { buildDeterministicBrief, generateMorningBrief } from "@/lib/briefAgent";
import {
  BadRequestError,
  PayloadTooLargeError,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  readSafeJsonBody,
  redactSensitiveText,
} from "@/lib/security";

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`brief:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many brief requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await readSafeJsonBody<{ wallet?: string; quick?: boolean }>(request, 4_096);
    const rawWallet = typeof body.wallet === "string" ? body.wallet.trim() : "";
    if (!rawWallet || rawWallet.length > 120) {
      return NextResponse.json(
        { error: "Valid Solana wallet address or .skr domain required." },
        { status: 400 }
      );
    }

    const baseIdentity = await resolveSolanaInput(rawWallet);
    const [snapshot, seekerProfile] = await Promise.all([
      gatherMarketSnapshot(baseIdentity.address),
      verifySeekerIdentity(baseIdentity.address, baseIdentity.domain),
    ]);
    const identity = {
      ...baseIdentity,
      domain: baseIdentity.domain ?? seekerProfile.skrDomain,
      hasSgt: seekerProfile.hasSgt,
      sgtMint: seekerProfile.sgtMint,
    };
    // quick: the app shows the wallet at once with the instant brief, then
    // asks again for the AI brief (Gemini takes ~6 s) and swaps it in.
    const brief = body.quick === true
      ? buildDeterministicBrief(identity, snapshot)
      : await generateMorningBrief(identity, snapshot);

    return NextResponse.json(
      { identity, snapshot, brief },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return NextResponse.json({ error: err.message }, { status: 413 });
    }
    if (err instanceof BadRequestError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    const rawMsg =
      err instanceof Error ? err.message : "Failed to generate morning brief.";
    if (rawMsg.includes("COINGECKO_API_KEY")) {
      return NextResponse.json(
        { error: "Server configuration error: missing market data key." },
        { status: 500 }
      );
    }
    return NextResponse.json(
      { error: redactSensitiveText(rawMsg) },
      { status: 400 }
    );
  }
}

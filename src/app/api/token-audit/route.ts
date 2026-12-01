import { NextRequest, NextResponse } from "next/server";
import { auditSolanaToken } from "@/lib/tokenAudit";
import {
  BadRequestError,
  PayloadTooLargeError,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  isValidMintInput,
  readSafeJsonBody,
  sanitizeCoinGeckoId,
} from "@/lib/security";

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`token-audit:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many token audit requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await readSafeJsonBody<{
      mint?: string;
      coingeckoCoinId?: string | null;
    }>(request, 4_096);

    const mint = typeof body.mint === "string" ? body.mint.trim() : "";
    if (!isValidMintInput(mint)) {
      return NextResponse.json(
        { error: "Valid Solana token mint address is required." },
        { status: 400 }
      );
    }

    const safeCoinId = sanitizeCoinGeckoId(body.coingeckoCoinId);
    const audit = await auditSolanaToken(mint, safeCoinId);
    return NextResponse.json(audit, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return NextResponse.json({ error: err.message }, { status: 413 });
    }
    if (err instanceof BadRequestError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Unable to complete onchain token audit right now." },
      { status: 500 }
    );
  }
}

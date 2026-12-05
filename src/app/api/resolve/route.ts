import { NextRequest, NextResponse } from "next/server";
import { resolveSolanaInput } from "@/lib/solanaIdentity";
import {
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  readSafeJsonBody,
} from "@/lib/security";

/** Resolves a recipient (base58 address or .skr domain) for the Send flow. */
export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`resolve:${ip}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }
  try {
    const body = await readSafeJsonBody<{ input?: unknown } | null>(request, 1_024);
    const input = body && typeof body.input === "string" ? body.input.trim() : "";
    if (!input || input.length > 120) {
      return NextResponse.json({ error: "Recipient required." }, { status: 400 });
    }
    const identity = await resolveSolanaInput(input);
    return NextResponse.json({ address: identity.address, domain: identity.domain });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Unable to resolve recipient." },
      { status: 400 }
    );
  }
}

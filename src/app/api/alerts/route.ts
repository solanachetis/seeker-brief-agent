import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { parsePrefs, type AlertPrefs } from "@/lib/alerts";
import { buildAlerts } from "@/lib/alertsServer";
import { checkRateLimit, getClientIp, isAllowedOrigin } from "@/lib/security";

/**
 * Weather alerts for one wallet (or market only without ?owner=). Read by the
 * app and, every 15 minutes, by the Seeker app in the background.
 */
export async function GET(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const rl = checkRateLimit(`alerts:${getClientIp(request.headers)}`, 30, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }
  const q = request.nextUrl.searchParams;
  let owner: string | null = null;
  const rawOwner = q.get("owner")?.trim();
  if (rawOwner) {
    try {
      owner = new PublicKey(rawOwner).toBase58();
    } catch {
      return NextResponse.json({ error: "Invalid wallet address." }, { status: 400 });
    }
  }
  const prefs = parsePrefs((k: keyof AlertPrefs) => q.get(k));
  try {
    const alerts = await buildAlerts(owner, prefs);
    return NextResponse.json(
      { alerts, checkedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("alerts", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Alerts are unavailable right now." }, { status: 502 });
  }
}

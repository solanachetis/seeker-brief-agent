import { NextRequest, NextResponse } from "next/server";
import { getSolanaRpcUrl } from "@/lib/solanaRpc";
import {
  PayloadTooLargeError,
  BadRequestError,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  readSafeJsonBody,
} from "@/lib/security";

/**
 * Read/submit-only JSON-RPC relay used by the in-app wallet. Keeps the
 * dedicated RPC key server-side and only forwards the methods the wallet needs.
 */
const ALLOWED_METHODS = new Set([
  "getLatestBlockhash",
  "getBalance",
  "getAccountInfo",
  "getTokenAccountsByOwner",
  "getSignatureStatuses",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);

type RpcCall = { jsonrpc?: string; id?: unknown; method?: unknown; params?: unknown };

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`rpc:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: 429, message: "Too many requests" } },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  let body: RpcCall | RpcCall[];
  try {
    body = await readSafeJsonBody<RpcCall | RpcCall[]>(request, 65_536);
  } catch (err) {
    const status = err instanceof PayloadTooLargeError ? 413 : 400;
    const msg = err instanceof BadRequestError || err instanceof PayloadTooLargeError
      ? err.message
      : "Invalid request.";
    return NextResponse.json({ error: msg }, { status });
  }

  const calls = Array.isArray(body) ? body : [body];
  if (calls.length === 0 || calls.length > 10) {
    return NextResponse.json({ error: "Invalid batch size." }, { status: 400 });
  }
  for (const c of calls) {
    if (typeof c.method !== "string" || !ALLOWED_METHODS.has(c.method)) {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: c.id ?? null,
          error: { code: -32601, message: "Method not allowed" },
        },
        { status: 400 }
      );
    }
  }

  try {
    const upstream = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const text = await upstream.text();
    return new NextResponse(text, {
      status: upstream.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { jsonrpc: "2.0", id: null, error: { code: -32000, message: "RPC unavailable" } },
      { status: 502 }
    );
  }
}

import { NextRequest, NextResponse } from "next/server";
import { getSolanaRpcUrl } from "@/lib/solanaRpc";
import {
  PayloadTooLargeError,
  BadRequestError,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  readSafeJsonBody,
  redactSensitiveText,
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
  // Read-only, for the wallet's "Recent activity" list.
  "getSignaturesForAddress",
  "getTransaction",
  "getMinimumBalanceForRentExemption",
  "getFeeForMessage",
  "isBlockhashValid",
  "sendTransaction",
  "simulateTransaction",
]);

type RpcCall = { jsonrpc?: string; id?: unknown; method?: unknown; params?: unknown };

function tooMany(retryAfterSec: number) {
  return NextResponse.json(
    { jsonrpc: "2.0", id: null, error: { code: 429, message: "Too many requests" } },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } }
  );
}

export async function POST(request: NextRequest) {
  // Browsers always send Origin on a POST fetch; requiring it here (unlike the
  // other routes) keeps casual scripts from using the relay as a free RPC.
  if (!request.headers.get("origin") || !isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`rpc:${ip}`, 120, 60_000);
  if (!rl.allowed) return tooMany(rl.retryAfterSec);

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
    if (!c || typeof c !== "object" || typeof c.method !== "string" || !ALLOWED_METHODS.has(c.method)) {
      return NextResponse.json(
        {
          jsonrpc: "2.0",
          id: c && typeof c === "object" ? (c.id ?? null) : null,
          error: { code: -32601, message: "Method not allowed" },
        },
        { status: 400 }
      );
    }
  }

  // A batch counts as one request per call against the per-IP budget.
  for (let i = 1; i < calls.length; i++) {
    const extra = checkRateLimit(`rpc:${ip}`, 120, 60_000);
    if (!extra.allowed) return tooMany(extra.retryAfterSec);
  }
  const sendCount = calls.filter((c) => c.method === "sendTransaction").length;
  if (sendCount > 0) {
    for (let i = 0; i < sendCount; i++) {
      const s = checkRateLimit(`rpc-send:${ip}`, 10, 60_000);
      if (!s.allowed) return tooMany(s.retryAfterSec);
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const upstream = await fetch(getSolanaRpcUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
    const text = await upstream.text();
    const safeText = upstream.ok ? text : redactSensitiveText(text);
    return new NextResponse(safeText, {
      status: upstream.status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32000, message: aborted ? "RPC timeout" : "RPC unavailable" },
      },
      { status: aborted ? 504 : 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}

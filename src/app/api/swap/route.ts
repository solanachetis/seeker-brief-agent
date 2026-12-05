import { NextRequest, NextResponse } from "next/server";
import { isValidSolanaAddress } from "@/lib/solanaIdentity";
import {
  BadRequestError,
  PayloadTooLargeError,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  readSafeJsonBody,
} from "@/lib/security";

/**
 * Jupiter Swap API V2 relay (order + execute). The Jupiter key stays
 * server-side; the user's wallet signs the transaction on the device.
 */
const JUP_BASE = "https://api.jup.ag/swap/v2";

type SwapBody =
  | {
      action: "order";
      inputMint?: string;
      outputMint?: string;
      amount?: string;
      taker?: string;
    }
  | { action: "execute"; signedTransaction?: string; requestId?: string };

function jupKey(): string | null {
  return process.env.JUPITER_API_KEY?.trim() || null;
}

async function withTimeout(url: string, init: RequestInit, ms: number) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(t);
  }
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }
  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`swap:${ip}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many swap requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  // Optional: Jupiter allows keyless access (same limits as a "publishable"
  // key). A secret key, if configured, is sent for its own rate limits.
  const key = jupKey();
  const authHeaders: Record<string, string> = key ? { "x-api-key": key } : {};

  let body: SwapBody;
  try {
    body = await readSafeJsonBody<SwapBody>(request, 16_384);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return NextResponse.json({ error: err.message }, { status: 413 });
    }
    if (err instanceof BadRequestError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  try {
    if (body.action === "order") {
      const { inputMint, outputMint, amount, taker } = body;
      if (
        typeof inputMint !== "string" ||
        typeof outputMint !== "string" ||
        !isValidSolanaAddress(inputMint) ||
        !isValidSolanaAddress(outputMint) ||
        inputMint === outputMint
      ) {
        return NextResponse.json({ error: "Invalid token pair." }, { status: 400 });
      }
      if (typeof amount !== "string" || !/^[1-9][0-9]{0,24}$/.test(amount)) {
        return NextResponse.json({ error: "Invalid amount." }, { status: 400 });
      }
      if (taker !== undefined && (typeof taker !== "string" || !isValidSolanaAddress(taker))) {
        return NextResponse.json({ error: "Invalid wallet." }, { status: 400 });
      }
      const params = new URLSearchParams({ inputMint, outputMint, amount });
      if (taker) params.set("taker", taker);
      const res = await withTimeout(
        `${JUP_BASE}/order?${params}`,
        { headers: authHeaders },
        8_000
      );
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        return NextResponse.json(
          { error: String(json.error ?? json.errorMessage ?? `Jupiter HTTP ${res.status}`) },
          { status: res.status === 429 ? 429 : 502 }
        );
      }
      return NextResponse.json({
        transaction: json.transaction ?? null,
        requestId: json.requestId ?? null,
        inAmount: json.inAmount ?? null,
        outAmount: json.outAmount ?? null,
        // `priceImpact` is already a percentage; `priceImpactPct` is a fraction.
        priceImpactPct:
          json.priceImpact != null
            ? Number(json.priceImpact)
            : json.priceImpactPct != null
              ? Number(json.priceImpactPct) * 100
              : null,
        router: json.router ?? null,
        feeBps: json.feeBps ?? null,
        inUsdValue: json.inUsdValue ?? null,
        outUsdValue: json.outUsdValue ?? null,
        errorMessage: json.errorMessage ?? json.error ?? null,
      });
    }

    if (body.action === "execute") {
      const { signedTransaction, requestId } = body;
      if (
        typeof signedTransaction !== "string" ||
        signedTransaction.length > 12_000 ||
        !/^[A-Za-z0-9+/=]+$/.test(signedTransaction) ||
        typeof requestId !== "string" ||
        !/^[A-Za-z0-9_-]{1,200}$/.test(requestId)
      ) {
        return NextResponse.json({ error: "Invalid signed transaction." }, { status: 400 });
      }
      const res = await withTimeout(
        `${JUP_BASE}/execute`,
        {
          method: "POST",
          headers: { ...authHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ signedTransaction, requestId }),
        },
        30_000
      );
      const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      return NextResponse.json(
        {
          status: json.status ?? (res.ok ? "Unknown" : "Failed"),
          signature: json.signature ?? null,
          code: json.code ?? null,
          error: json.error != null ? String(json.error) : null,
          inputAmountResult: json.inputAmountResult ?? null,
          outputAmountResult: json.outputAmountResult ?? null,
        },
        { status: res.ok ? 200 : 502 }
      );
    }

    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      { error: aborted ? "Jupiter timed out, please retry." : "Swap service unavailable." },
      { status: 504 }
    );
  }
}

import type { NextRequest } from "next/server";
import { isValidSolanaAddress } from "./solanaIdentity";

const buckets = new Map<string, { count: number; resetAt: number }>();
const SOL_NATIVE_PLACEHOLDER = "11111111111111111111111111111111";

export function getClientIp(headers: Headers): string {
  return (
    headers.get("cf-connecting-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown"
  );
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  // Periodic cleanup to prevent unbounded memory growth
  if (buckets.size > 2000) {
    for (const [k, v] of buckets.entries()) {
      if (v.resetAt <= now) buckets.delete(k);
    }
  }

  const entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }

  if (entry.count >= limit) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }

  entry.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

/**
 * Blocks cross-site browser POST requests while allowing same-origin and server/CLI calls without Origin.
 */
export function isAllowedOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    const originHost = new URL(origin).host;
    const reqHost =
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      request.nextUrl.host;
    return originHost === reqHost;
  } catch {
    return false;
  }
}

export async function readSafeJsonBody<T>(
  request: NextRequest,
  maxBytes = 65_536
): Promise<T> {
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > maxBytes) {
    throw new PayloadTooLargeError("Request payload too large.");
  }
  const raw = await request.text();
  if (raw.length > maxBytes) {
    throw new PayloadTooLargeError("Request payload too large.");
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new BadRequestError("Invalid JSON request body.");
  }
}

export class BadRequestError extends Error {}
export class PayloadTooLargeError extends Error {}

export function safeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    return u.toString();
  } catch {
    return null;
  }
}

export function safeTwitterHandle(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(cleaned)) return null;
  return cleaned;
}

export function isValidMintInput(raw: string): boolean {
  const v = raw.trim();
  if (!v || v.length > 64) return false;
  if (v === SOL_NATIVE_PLACEHOLDER) return true;
  return isValidSolanaAddress(v);
}

export function sanitizeCoinGeckoId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const v = raw.trim().toLowerCase();
  if (!/^[a-z0-9-]{1,80}$/.test(v)) return null;
  return v;
}

export function redactSensitiveText(msg: string): string {
  return msg.replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted-url]");
}

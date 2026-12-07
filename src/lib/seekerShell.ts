/** User-Agent marker injected by the Solana Mobile Android Web Shell. */
export const WEB_SHELL_USER_AGENT = "Solana Mobile Web Shell";

/**
 * True when the app is running inside the Solana Mobile Android Web Shell APK.
 * SSR-safe: returns false on the server unless an explicit userAgent is passed.
 */
export function isSolanaWebShell(userAgent?: string): boolean {
  const ua =
    userAgent !== undefined
      ? userAgent
      : typeof navigator !== "undefined"
        ? navigator.userAgent
        : "";
  return ua.includes(WEB_SHELL_USER_AGENT);
}

/**
 * True when the user voluntarily closed or cancelled a wallet prompt.
 * Walks nested `Error.cause` chains because wallet-standard-mobile and
 * Seeker Connect wrap MWA protocol errors inside outer adapter errors.
 */
export function isWalletCancel(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;

  while (current instanceof Error && !seen.has(current)) {
    seen.add(current);

    const withCode = current as Error & { code?: unknown };
    if (withCode.code === "ERROR_SESSION_CLOSED") {
      return true;
    }

    if (current.name === "WalletAccountError" && !current.message) {
      return true;
    }

    const msg = (current.message || "").toLowerCase();
    if (
      msg.includes("user rejected") ||
      msg.includes("user cancelled") ||
      msg.includes("user canceled") ||
      msg === "cancelled" ||
      msg === "canceled"
    ) {
      return true;
    }

    current = current.cause;
  }

  return false;
}

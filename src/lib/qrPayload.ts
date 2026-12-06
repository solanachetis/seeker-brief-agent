/** What a scanned Solana QR code asks for. */
export type ScannedQr = {
  recipient: string;
  amount?: string;
  /** True for a `solana:` Solana Pay link, false for a bare address or .skr name. */
  fromUri: boolean;
};

export const BASE58_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Extracts a Solana recipient (base58 address or .skr domain) and optional
 * Solana Pay amount from a scanned QR payload.
 */
export function parseSolanaQrPayload(raw: string): ScannedQr | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.toLowerCase().startsWith("solana:")) {
    const withoutScheme = trimmed.slice(7);
    const [targetPart, queryPart] = withoutScheme.split("?");
    const recipient = (targetPart || "").trim();
    if (!recipient) return null;
    let amount: string | undefined;
    if (queryPart) {
      const params = new URLSearchParams(queryPart);
      const a = params.get("amount")?.trim();
      if (a && /^\d+(\.\d+)?$/.test(a)) amount = a;
    }
    return { recipient, amount, fromUri: true };
  }

  // Raw base58 Solana address or .skr domain
  if (BASE58_ADDRESS_RE.test(trimmed) || /^[a-z0-9-]{1,64}\.skr$/i.test(trimmed)) {
    return { recipient: trimmed, fromUri: false };
  }
  return null;
}

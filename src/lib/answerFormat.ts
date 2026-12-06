/**
 * Helpers that keep the Assistant's answers readable on a phone:
 * numbers are rounded before the model sees them, and any Markdown the model
 * still writes is turned into plain text (the chat bubble does not render Markdown).
 */

/** Rounds a number for display: 2 decimals from 1 up, 3 significant digits below. */
export function roundForDisplay(n: number): number {
  if (!Number.isFinite(n)) return n;
  if (n === 0) return 0;
  if (Math.abs(n) >= 1) return Math.round(n * 100) / 100;
  return Number(n.toPrecision(3));
}

/** Deep copy of a JSON-like value with every number rounded by roundForDisplay. */
export function roundNumbersDeep<T>(value: T): T {
  if (typeof value === "number") return roundForDisplay(value) as T;
  if (Array.isArray(value)) return value.map((v) => roundNumbersDeep(v)) as T;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = roundNumbersDeep(v);
    }
    return out as T;
  }
  return value;
}

const LONG_DECIMAL_RE = /(\d+\.\d{3,})/g;

/**
 * "/onchain/wallets/ExH22MBB…K8XngFtM/pnl" -> "/onchain/wallets/ExH2…gFtM/pnl":
 * full addresses on screen end up in screenshots and demo videos.
 */
export function shortenAddresses(text: string): string {
  return text.replace(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g, (a) => `${a.slice(0, 4)}…${a.slice(-4)}`);
}

/**
 * Short dollar amount with the minus sign before the "$":
 * -751.8 -> "-$751.80", 2529.11 -> "$2.53K", 16.06e9 -> "$16.06B", 0.0123 -> "$0.0123".
 */
export function fmtUsdShort(v: number): string {
  const sign = v < 0 ? "-" : "";
  const a = Math.abs(v);
  if (a >= 1_000_000_000) return `${sign}$${(a / 1_000_000_000).toFixed(2)}B`;
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(2)}M`;
  if (a >= 1_000) return `${sign}$${(a / 1_000).toFixed(2)}K`;
  if (a >= 1) return `${sign}$${a.toFixed(2)}`;
  if (a === 0) return "$0.00";
  return `${sign}$${a.toFixed(4)}`;
}

/** "$16,056,390,000" -> "$16.06B", "$2,450,000.5" -> "$2.45M"; smaller amounts unchanged. */
export function compactBigUsd(text: string): string {
  return text.replace(/\$(\d{1,3}(?:,\d{3})+|\d{7,})(\.\d+)?/g, (m, int: string, dec = "") => {
    const v = Number(int.replace(/,/g, "") + dec);
    if (!Number.isFinite(v) || v < 1_000_000) return m;
    return v >= 1_000_000_000
      ? `$${(v / 1_000_000_000).toFixed(2)}B`
      : `$${(v / 1_000_000).toFixed(2)}M`;
  });
}

/** Turns Markdown into plain text with "•" bullets and trims over-long decimals. */
export function toPlainAnswer(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => {
      let l = line.replace(/^\s*#{1,6}\s+/, "");
      const bullet = /^\s*[*\-+]\s+/.test(l);
      if (bullet) l = l.replace(/^\s*[*\-+]\s+/, "");
      l = l
        .replace(/\*\*(.+?)\*\*/g, "$1")
        .replace(/__(.+?)__/g, "$1")
        .replace(/(^|[^*])\*(?!\s)([^*\n]+?)\*(?!\*)/g, "$1$2")
        // "(`riskHoldingsCount: 0`)": internal JSON field names mean nothing to users.
        .replace(/\s*\(\s*`?[a-z]+[A-Z][A-Za-z0-9]*`?\s*[:=][^()]*\)/g, "")
        .replace(/`([^`\n]*)`/g, "$1")
        .replace(/\*\*/g, "")
        .replace(/\b(up|down|fell|dropped|rose|gained|lost)\s+-(\d)/gi, "$1 $2")
        .replace(LONG_DECIMAL_RE, (m) => String(roundForDisplay(Number(m))))
        // "$107055.31" -> "$107,055.31"
        .replace(/\$(\d{4,})(\.\d+)?/g, (_m, int: string, dec = "") =>
          `$${int.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}${dec}`
        );
      l = compactBigUsd(l);
      return bullet ? `• ${l.trim()}` : l;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

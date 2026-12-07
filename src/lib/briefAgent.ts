import type { MarketSnapshot } from "./coingecko";
import type { ResolvedIdentity } from "./solanaIdentity";
import { compactBigUsd, fmtUsdShort } from "./answerFormat";

export interface BriefSignal {
  id: string;
  severity: "info" | "opportunity" | "warning";
  title: string;
  body: string;
  citationLabel: string;
  citationEndpoint: string;
}

export interface MorningBrief {
  engine: "gemini-3.8-flash" | "gemini-flash-lite" | "deterministic-analyst";
  headline: string;
  summary: string;
  longTailExposurePct: number;
  signals: BriefSignal[];
  shareText: string;
  generatedAt: string;
}

function fmtUsd(v: number): string {
  if (!Number.isFinite(v)) return "$0";
  return fmtUsdShort(v);
}

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "N/A";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

export function buildDeterministicBrief(
  identity: ResolvedIdentity,
  snapshot: MarketSnapshot
): MorningBrief {
  const label = identity.domain
    ? identity.domain
    : `${identity.address.slice(0, 4)}...${identity.address.slice(-4)}`;

  const totalLiquid = snapshot.coreValueUsd + snapshot.longTailValueUsd;
  const longTailPct =
    totalLiquid > 0
      ? Math.round((snapshot.longTailValueUsd / totalLiquid) * 100)
      : 0;

  const topHolding = snapshot.holdings[0];
  const biggestMover = [...snapshot.holdings]
    .filter((h) => h.change24hPct !== null && h.valueUsd >= 1)
    .sort(
      (a, b) =>
        Math.abs(b.change24hPct ?? 0) - Math.abs(a.change24hPct ?? 0)
    )[0];

  const matchedNews = snapshot.news.filter((n) => n.matchesWallet);
  const matchedInsights = snapshot.insights.filter((i) => i.matchesWallet);
  const topSolPool = snapshot.solanaTrendingPools[0];

  const headline = `${label}: ${fmtUsd(snapshot.totalValueUsd)} tracked on Solana (${longTailPct}% long-tail)`;

  const summary = `The agent scanned ${snapshot.totalHoldingsCount} onchain Solana positions and cross-referenced your holdings against live CoinGecko feeds (news, analyst insights, Solana DEX pools, and 24h top movers). ${
    topHolding
      ? `Your largest holding is ${topHolding.symbol} (${fmtUsd(topHolding.valueUsd)}, ${fmtPct(topHolding.change24hPct)} in 24h).`
      : "No holdings priced above $0.01 were found on this address."
  }`;

  const signals: BriefSignal[] = [];

  if (biggestMover) {
    const up = (biggestMover.change24hPct ?? 0) >= 0;
    signals.push({
      id: "wallet-driver",
      severity: up ? "opportunity" : "warning",
      title: `24h Portfolio Driver: ${biggestMover.symbol} (${fmtPct(biggestMover.change24hPct)})`,
      body: `${biggestMover.name} represents ${fmtUsd(biggestMover.valueUsd)} in your wallet and is your biggest 24h mover among liquid holdings.`,
      citationLabel: "Wallet Balances",
      citationEndpoint: `/onchain/wallets/${identity.address}/balances?networks=solana`,
    });
  }

  if (snapshot.riskHoldingsCount > 0) {
    signals.push({
      id: "illiquid-risk",
      severity: "warning",
      title: `${snapshot.riskHoldingsCount} low-liquidity token(s) flagged`,
      body: `Some tokens in this wallet have under $5,000 in onchain DEX liquidity. Displayed values may be unreliable (spam airdrops or thin pools) — exclude them from spendable liquidity.`,
      citationLabel: "Onchain Reserve Check",
      citationEndpoint: `/onchain/wallets/${identity.address}/balances?networks=solana`,
    });
  } else {
    signals.push({
      id: "allocation-split",
      severity: "info",
      title: `Long-Tail Exposure: ${longTailPct}% (${fmtUsd(snapshot.longTailValueUsd)})`,
      body: `Split between core Solana assets (${fmtUsd(snapshot.coreValueUsd)}) and liquid long-tail assets (${fmtUsd(snapshot.longTailValueUsd)}).`,
      citationLabel: "Wallet Balances",
      citationEndpoint: `/onchain/wallets/${identity.address}/balances?networks=solana`,
    });
  }

  if (matchedNews.length > 0 || matchedInsights.length > 0) {
    const firstNews = matchedNews[0];
    const firstInsight = matchedInsights[0];
    const syms = Array.from(
      new Set([
        ...(firstNews?.matchedSymbols ?? []),
        ...(firstInsight?.matchedSymbols ?? []),
      ])
    ).join(", ");

    signals.push({
      id: "news-overlap",
      severity: "info",
      title: `Direct Market Intel for your holdings (${syms || "Solana"})`,
      body: firstNews
        ? `${firstNews.title} (${firstNews.sourceName}).`
        : `${firstInsight.title}: ${firstInsight.description}`,
      citationLabel: firstNews ? "CoinGecko News" : "CoinGecko Insights",
      citationEndpoint: firstNews ? "/news?page=1" : "/insights?page=1",
    });
  }

  if (topSolPool) {
    signals.push({
      id: "solana-longtail-radar",
      severity: "opportunity",
      title: `Solana Long-Tail Radar: ${topSolPool.name} (${fmtPct(topSolPool.change24hPct)})`,
      body: `Top trending Solana DEX pool right now with ${fmtUsd(topSolPool.volume24hUsd ?? 0)} in 24h volume and ${fmtUsd(topSolPool.reserveUsd ?? 0)} in onchain liquidity.`,
      citationLabel: "Solana Trending Pools",
      citationEndpoint: "/onchain/networks/solana/trending_pools?include=base_token",
    });
  }

  const shareText = `Seeker Morning Brief (${label})\n- Solana Value: ${fmtUsd(snapshot.totalValueUsd)} (${longTailPct}% long-tail)\n${topHolding ? `- Top Holding: ${topHolding.symbol} (${fmtPct(topHolding.change24hPct)} 24h)\n` : ""}${topSolPool ? `- Solana DEX Radar: ${topSolPool.name} (${fmtPct(topSolPool.change24hPct)})\n` : ""}Data by Coingecko API`;

  return {
    engine: "deterministic-analyst",
    headline,
    summary,
    longTailExposurePct: longTailPct,
    signals,
    shareText,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * "Sharp Declines Across Solana Trending Pools" → "Sharp declines across Solana
 * trending pools". Only rewrites text in Title Case; keeps names (SOL, Solana,
 * Seeker, CoinGecko) and anything with a digit or inner capital.
 */
export function sentenceCase(text: string): string {
  const words = text.split(" ");
  // Title Case leaves short words (in, at, of) alone, so judge the longer ones.
  const long = words.filter((w) => /^[A-Za-z]{4,}/.test(w));
  const capped = long.filter((w) => /^[A-Z]/.test(w));
  if (long.length < 3 || capped.length / long.length < 0.75) return text;
  const KEEP = /^(Solana|Seeker|CoinGecko|Jupiter|Orca|Raydium|Bitcoin|Ethereum|Phantom|Solflare|Swap Guard)$/;
  return words
    .map((w, i) => {
      if (i === 0 || !/^[A-Z][a-z]+[,.:;!?)]*$/.test(w)) return w;
      const bare = w.replace(/[^A-Za-z]/g, "");
      return KEEP.test(bare) ? w : w.charAt(0).toLowerCase() + w.slice(1);
    })
    .join(" ");
}

export async function generateMorningBrief(
  identity: ResolvedIdentity,
  snapshot: MarketSnapshot
): Promise<MorningBrief> {
  const fallback = buildDeterministicBrief(identity, snapshot);
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) {
    return fallback;
  }

  // Round every figure before it reaches the model so the brief never shows
  // raw floats like "$154,750.511471446" or "-12.3638239183696%".
  const r2 = (v: number | null | undefined) =>
    typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : v;

  const compactContext = {
    wallet: identity.domain || identity.address,
    totalValueUsd: r2(snapshot.totalValueUsd),
    coreValueUsd: r2(snapshot.coreValueUsd),
    longTailValueUsd: r2(snapshot.longTailValueUsd),
    stakedSol: r2(snapshot.stakedSol),
    stakedSolUsd: r2(snapshot.stakedSolUsd),
    stakeAccountsCount: snapshot.stakeAccountsCount,
    riskHoldingsCount: snapshot.riskHoldingsCount,
    healthScore: snapshot.health,
    topHoldings: snapshot.holdings.slice(0, 6).map((h) => ({
      symbol: h.symbol,
      valueUsd: r2(h.valueUsd),
      change24hPct: r2(h.change24hPct),
      tier: h.tier,
      liquidityUsd: r2(h.liquidityUsd),
    })),
    pnl:
      snapshot.pnl.totalTokensTracked > 0
        ? {
            realizedUsd: r2(snapshot.pnl.totalRealizedPnlUsd),
            unrealizedUsd: r2(snapshot.pnl.totalUnrealizedPnlUsd),
          }
        : { note: "No DEX trades tracked for this wallet; do not mention PnL." },
    news: snapshot.news.slice(0, 4).map((n) => ({
      title: n.title,
      source: n.sourceName,
      matchesWallet: n.matchesWallet,
    })),
    insights: snapshot.insights.slice(0, 3).map((i) => ({
      title: i.title,
      description: i.description.slice(0, 180),
      matchesWallet: i.matchesWallet,
    })),
    solanaTrendingPools: snapshot.solanaTrendingPools.slice(0, 3).map((p) => ({
      name: p.name,
      change24hPct: r2(p.change24hPct),
      volume24hUsd: r2(p.volume24hUsd),
    })),
  };

  const prompt = `You are Seeker Brief Agent, a concise, grounded Solana portfolio & long-tail market analyst.
Write in clear, natural English.
STRICT RULES:
- Use ONLY numbers present in the JSON context below. Never invent prices, percentages, or claims.
- Format USD amounts with thousands separators and at most 2 decimals (e.g. $154,750.51), shorten millions and billions ($4.35M, $16.06B), and percentages with at most 2 decimals (e.g. -12.36%).
- Do not give financial advice.
- Keep it crisp and useful for a Solana Seeker user.
- Write the headline and every title in sentence case (only the first word and names capitalized), never Title Case.
- Return valid JSON with keys: "headline" (string, <= 110 chars), "summary" (string, 2-3 sentences), "signals" (array of 3 objects with keys: "id", "severity" ("info"|"opportunity"|"warning"), "title", "body", "citationLabel", "citationEndpoint").
- For "citationEndpoint", ONLY use real CoinGecko API paths from this list: "/onchain/wallets/${identity.address}/balances?networks=solana", "/onchain/wallets/${identity.address}/pnl?networks=solana", "/news?page=1", "/insights?page=1", "/onchain/networks/solana/trending_pools?include=base_token".

Context JSON:
${JSON.stringify(compactContext)}`;

  const modelsToTry: Array<{
    model: string;
    label: MorningBrief["engine"];
    timeoutMs: number;
    extraConfig: Record<string, unknown>;
  }> = [
    {
      model: "gemini-3.8-flash",
      label: "gemini-3.8-flash",
      timeoutMs: 9_500,
      extraConfig: { thinkingConfig: { thinkingLevel: "LOW" } },
    },
    {
      model: "gemini-flash-lite-latest",
      label: "gemini-flash-lite",
      timeoutMs: 6_500,
      extraConfig: {},
    },
  ];

  for (const candidate of modelsToTry) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), candidate.timeoutMs);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${candidate.model}:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              temperature: 0.2,
              ...candidate.extraConfig,
            },
          }),
        }
      );
      clearTimeout(timeout);
      if (!res.ok) continue;

      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawText) continue;

      const parsed = JSON.parse(rawText) as Partial<MorningBrief>;
      if (
        typeof parsed.headline !== "string" ||
        typeof parsed.summary !== "string" ||
        !Array.isArray(parsed.signals) ||
        parsed.signals.length === 0
      ) {
        continue;
      }

      return {
        ...fallback,
        engine: candidate.label,
        headline: sentenceCase(compactBigUsd(parsed.headline)),
        summary: compactBigUsd(parsed.summary),
        signals: parsed.signals.slice(0, 4).map((s, idx) => ({
          id: s.id || `sig-${idx}`,
          severity:
            s.severity === "opportunity" || s.severity === "warning"
              ? s.severity
              : "info",
          title: sentenceCase(compactBigUsd(String(s.title || ""))),
          body: compactBigUsd(String(s.body || "")),
          citationLabel: String(s.citationLabel || "CoinGecko API"),
          citationEndpoint: String(s.citationEndpoint || "/onchain/wallets"),
        })),
      };
    } catch {
      // Try next fast Gemini model before falling back
    }
  }

  return fallback;
}

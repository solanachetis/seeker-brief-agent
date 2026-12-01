import type { MarketSnapshot } from "./coingecko";
import type { ResolvedIdentity } from "./solanaIdentity";

export interface BriefSignal {
  id: string;
  severity: "info" | "opportunity" | "warning";
  title: string;
  body: string;
  citationLabel: string;
  citationEndpoint: string;
}

export interface MorningBrief {
  engine: "gemini-2.5-flash" | "deterministic-analyst";
  lang: "fr" | "en";
  headline: string;
  summary: string;
  longTailExposurePct: number;
  signals: BriefSignal[];
  shareText: string;
  generatedAt: string;
}

function fmtUsd(v: number): string {
  if (!Number.isFinite(v)) return "$0";
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(2)}K`;
  if (Math.abs(v) >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(4)}`;
}

function fmtPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "N/A";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function buildDeterministicBrief(
  identity: ResolvedIdentity,
  snapshot: MarketSnapshot,
  lang: "fr" | "en"
): MorningBrief {
  const fr = lang === "fr";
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

  const headline = fr
    ? `${label} : ${fmtUsd(snapshot.totalValueUsd)} suivis sur Solana (${longTailPct}% long-tail)`
    : `${label}: ${fmtUsd(snapshot.totalValueUsd)} tracked on Solana (${longTailPct}% long-tail)`;

  const summary = fr
    ? `L'agent a scanné ${snapshot.totalHoldingsCount} positions on-chain sur Solana et croisé tes actifs avec les flux CoinGecko (news, insights, pools DEX Solana et top movers 24h). ${
        topHolding
          ? `Ta position principale est ${topHolding.symbol} (${fmtUsd(topHolding.valueUsd)}, ${fmtPct(topHolding.change24hPct)} sur 24h).`
          : "Aucun actif valorisé au-dessus de $0.01 n'a été détecté sur cette adresse."
      }`
    : `The agent scanned ${snapshot.totalHoldingsCount} onchain Solana positions and cross-referenced your holdings against live CoinGecko feeds (news, analyst insights, Solana DEX pools, and 24h top movers). ${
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
      title: fr
        ? `Moteur 24h du wallet : ${biggestMover.symbol} (${fmtPct(biggestMover.change24hPct)})`
        : `24h Portfolio Driver: ${biggestMover.symbol} (${fmtPct(biggestMover.change24hPct)})`,
      body: fr
        ? `${biggestMover.name} représente ${fmtUsd(biggestMover.valueUsd)} dans ton portefeuille et affiche le plus fort mouvement sur 24h parmi tes actifs liquides.`
        : `${biggestMover.name} represents ${fmtUsd(biggestMover.valueUsd)} in your wallet and is your biggest 24h mover among liquid holdings.`,
      citationLabel: "Wallet Balances",
      citationEndpoint: `/onchain/wallets/${identity.address}/balances?networks=solana`,
    });
  }

  if (snapshot.riskHoldingsCount > 0) {
    signals.push({
      id: "illiquid-risk",
      severity: "warning",
      title: fr
        ? `${snapshot.riskHoldingsCount} token(s) à faible liquidité détecté(s)`
        : `${snapshot.riskHoldingsCount} low-liquidity token(s) flagged`,
      body: fr
        ? `Des tokens de ce wallet ont moins de $5,000 de liquidité DEX on-chain. Leur valorisation affichée peut être trompeuse (airdrops spam ou pools illiquides) : ne pas compter dessus pour un swap.`
        : `Some tokens in this wallet have under $5,000 in onchain DEX liquidity. Displayed values may be unreliable (spam airdrops or thin pools) — exclude them from spendable liquidity.`,
      citationLabel: "Onchain Reserve Check",
      citationEndpoint: `/onchain/wallets/${identity.address}/balances?networks=solana`,
    });
  } else {
    signals.push({
      id: "allocation-split",
      severity: "info",
      title: fr
        ? `Exposition Long-Tail : ${longTailPct}% (${fmtUsd(snapshot.longTailValueUsd)})`
        : `Long-Tail Exposure: ${longTailPct}% (${fmtUsd(snapshot.longTailValueUsd)})`,
      body: fr
        ? `Répartition entre actifs majeurs Solana (${fmtUsd(snapshot.coreValueUsd)}) et actifs long-tail liquides (${fmtUsd(snapshot.longTailValueUsd)}).`
        : `Split between core Solana assets (${fmtUsd(snapshot.coreValueUsd)}) and liquid long-tail assets (${fmtUsd(snapshot.longTailValueUsd)}).`,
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
      title: fr
        ? `Actu directe sur tes actifs (${syms || "Solana"})`
        : `Direct Market Intel for your holdings (${syms || "Solana"})`,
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
      title: fr
        ? `Radar Long-Tail Solana : ${topSolPool.name} (${fmtPct(topSolPool.change24hPct)})`
        : `Solana Long-Tail Radar: ${topSolPool.name} (${fmtPct(topSolPool.change24hPct)})`,
      body: fr
        ? `Pool DEX Solana en tendance en ce moment avec ${fmtUsd(topSolPool.volume24hUsd ?? 0)} de volume sur 24h et ${fmtUsd(topSolPool.reserveUsd ?? 0)} de liquidité on-chain.`
        : `Top trending Solana DEX pool right now with ${fmtUsd(topSolPool.volume24hUsd ?? 0)} in 24h volume and ${fmtUsd(topSolPool.reserveUsd ?? 0)} in onchain liquidity.`,
      citationLabel: "Solana Trending Pools",
      citationEndpoint: "/onchain/networks/solana/trending_pools?include=base_token",
    });
  }

  const shareText = fr
    ? `Seeker Morning Brief (${label})\n- Valeur Solana : ${fmtUsd(snapshot.totalValueUsd)} (${longTailPct}% long-tail)\n${topHolding ? `- Top position : ${topHolding.symbol} (${fmtPct(topHolding.change24hPct)} 24h)\n` : ""}${topSolPool ? `- Radar DEX Solana : ${topSolPool.name} (${fmtPct(topSolPool.change24hPct)})\n` : ""}Data by Coingecko API`
    : `Seeker Morning Brief (${label})\n- Solana Value: ${fmtUsd(snapshot.totalValueUsd)} (${longTailPct}% long-tail)\n${topHolding ? `- Top Holding: ${topHolding.symbol} (${fmtPct(topHolding.change24hPct)} 24h)\n` : ""}${topSolPool ? `- Solana DEX Radar: ${topSolPool.name} (${fmtPct(topSolPool.change24hPct)})\n` : ""}Data by Coingecko API`;

  return {
    engine: "deterministic-analyst",
    lang,
    headline,
    summary,
    longTailExposurePct: longTailPct,
    signals,
    shareText,
    generatedAt: new Date().toISOString(),
  };
}

export async function generateMorningBrief(
  identity: ResolvedIdentity,
  snapshot: MarketSnapshot,
  lang: "fr" | "en"
): Promise<MorningBrief> {
  const fallback = buildDeterministicBrief(identity, snapshot, lang);
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (!geminiKey) {
    return fallback;
  }

  const compactContext = {
    wallet: identity.domain || identity.address,
    totalValueUsd: snapshot.totalValueUsd,
    coreValueUsd: snapshot.coreValueUsd,
    longTailValueUsd: snapshot.longTailValueUsd,
    riskHoldingsCount: snapshot.riskHoldingsCount,
    topHoldings: snapshot.holdings.slice(0, 6).map((h) => ({
      symbol: h.symbol,
      valueUsd: Number(h.valueUsd.toFixed(2)),
      change24hPct: h.change24hPct,
      tier: h.tier,
      liquidityUsd: h.liquidityUsd,
    })),
    pnl: {
      realizedUsd: snapshot.pnl.totalRealizedPnlUsd,
      unrealizedUsd: snapshot.pnl.totalUnrealizedPnlUsd,
    },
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
      change24hPct: p.change24hPct,
      volume24hUsd: p.volume24hUsd,
    })),
  };

  const prompt = `You are Seeker Brief Agent, a concise, grounded Solana portfolio & long-tail market analyst.
Write in ${lang === "fr" ? "French" : "English"}.
STRICT RULES:
- Use ONLY numbers present in the JSON context below. Never invent prices, percentages, or claims.
- Do not give financial advice.
- Keep it crisp, plain-English (or plain-French), useful for a Solana Seeker user.
- Return valid JSON with keys: "headline" (string, <= 110 chars), "summary" (string, 2-3 sentences), "signals" (array of 3 objects with keys: "id", "severity" ("info"|"opportunity"|"warning"), "title", "body", "citationLabel", "citationEndpoint").

Context JSON:
${JSON.stringify(compactContext)}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12_000);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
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
          },
        }),
      }
    );
    clearTimeout(timeout);
    if (!res.ok) return fallback;

    const payload = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return fallback;

    const parsed = JSON.parse(rawText) as Partial<MorningBrief>;
    if (
      typeof parsed.headline !== "string" ||
      typeof parsed.summary !== "string" ||
      !Array.isArray(parsed.signals) ||
      parsed.signals.length === 0
    ) {
      return fallback;
    }

    return {
      ...fallback,
      engine: "gemini-2.5-flash",
      headline: parsed.headline,
      summary: parsed.summary,
      signals: parsed.signals.slice(0, 4).map((s, idx) => ({
        id: s.id || `sig-${idx}`,
        severity:
          s.severity === "opportunity" || s.severity === "warning"
            ? s.severity
            : "info",
        title: String(s.title || ""),
        body: String(s.body || ""),
        citationLabel: String(s.citationLabel || "CoinGecko API"),
        citationEndpoint: String(s.citationEndpoint || "/onchain/wallets"),
      })),
    };
  } catch {
    return fallback;
  }
}

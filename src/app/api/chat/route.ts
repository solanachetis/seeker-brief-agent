import { NextRequest, NextResponse } from "next/server";
import type { ApiTrace, MarketSnapshot, WalletHolding } from "@/lib/coingecko";
import { auditSolanaToken, type TokenAuditResult } from "@/lib/tokenAudit";

interface ChatRequest {
  question?: string;
  snapshot?: MarketSnapshot;
}

interface ChatResponse {
  answer: string;
  engine: "gemini-3.8-flash" | "deterministic-agent";
  citations: string[];
  toolTraces: ApiTrace[];
  auditedToken?: { symbol: string; mint: string } | null;
}

function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "$0";
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2)}M`;
  if (Math.abs(v) >= 1_000) return `$${(v / 1_000).toFixed(2)}K`;
  if (Math.abs(v) >= 1) return `$${v.toFixed(2)}`;
  return `$${v.toFixed(4)}`;
}

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "N/A";
  return `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`;
}

function pickTargetToken(
  question: string,
  holdings: WalletHolding[]
): WalletHolding | null {
  const q = question.toLowerCase();
  for (const h of holdings) {
    if (
      h.symbol.length >= 2 &&
      new RegExp(`\\b${h.symbol.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(q)
    ) {
      return h;
    }
    if (h.name.length >= 3 && q.includes(h.name.toLowerCase())) {
      return h;
    }
  }
  if (/(deep[- ]?dive|whale|holder|trader|audit|top long[- ]?tail|biggest)/i.test(q)) {
    return (
      holdings.find((h) => h.tier === "long-tail") || holdings[0] || null
    );
  }
  if (/(risk|illiquid|spam|safe|danger)/i.test(q)) {
    return (
      holdings.find((h) => h.tier === "illiquid-risk") ||
      holdings.find((h) => h.tier === "long-tail") ||
      holdings[0] ||
      null
    );
  }
  return null;
}

function buildDeterministicAnswer(
  question: string,
  snapshot: MarketSnapshot,
  target: WalletHolding | null,
  audit: TokenAuditResult | null
): { answer: string; citations: string[] } {
  const q = question.toLowerCase();
  const citations = new Set<string>([
    `/onchain/wallets/${snapshot.walletAddress}/balances?networks=solana`,
  ]);

  if (audit && target) {
    for (const t of audit.traces) {
      if (t.status === "ok") citations.add(t.endpoint);
    }
    const topTrader = audit.traders[0];
    const verdictText =
      audit.concentrationVerdict === "high-whale-risk"
        ? "HIGH whale concentration risk"
        : audit.concentrationVerdict === "moderate"
        ? "moderate holder concentration"
        : "healthy holder distribution";

    const lines = [
      `Live onchain audit for ${target.symbol} (${target.name}) — currently ${fmtUsd(target.valueUsd)} in this wallet (${fmtPct(target.change24hPct)} in 24h, DEX liquidity ${fmtUsd(target.liquidityUsd)}):`,
      `• Whale Concentration: Top 5 holders control ${audit.top5ConcentrationPct}% and Top 10 control ${audit.top10ConcentrationPct}% (${verdictText}).`,
      audit.change7dPct !== null
        ? `• 7-Day Trend: ${fmtPct(audit.change7dPct)} over the last 7 days.`
        : `• 7-Day Trend: No CoinGecko 7d market chart linked to this mint.`,
      topTrader
        ? `• Smart Money: Top trader (${topTrader.address.slice(0, 4)}...${topTrader.address.slice(-4)}) sits on ${fmtUsd(topTrader.realizedPnlUsd)} realized PnL (${topTrader.buyCount} buys / ${topTrader.sellCount} sells).`
        : `• Smart Money: No top trader PnL stats reported for this mint yet.`,
      audit.gtScore !== null
        ? `• GeckoTerminal Score: ${audit.gtScore.toFixed(1)} / 100.`
        : "",
    ].filter(Boolean);

    return { answer: lines.join("\n"), citations: Array.from(citations) };
  }

  if (/(pool|dex|trend|hot|radar)/i.test(q)) {
    citations.add("/onchain/networks/solana/trending_pools?include=base_token");
    const topPools = snapshot.solanaTrendingPools.slice(0, 4);
    const lines = [
      `Top trending Solana DEX pools right now on CoinGecko Onchain:`,
      ...topPools.map(
        (p, i) =>
          `${i + 1}. ${p.name} — ${fmtPct(p.change24hPct)} (24h vol: ${fmtUsd(p.volume24hUsd)}, liq: ${fmtUsd(p.reserveUsd)})`
      ),
    ];
    return { answer: lines.join("\n"), citations: Array.from(citations) };
  }

  if (/(news|insight|headline|catalyst)/i.test(q)) {
    citations.add("/news?page=1");
    citations.add("/insights?page=1");
    const matched = snapshot.news.filter((n) => n.matchesWallet);
    const items = (matched.length > 0 ? matched : snapshot.news).slice(0, 3);
    const lines = [
      matched.length > 0
        ? `Found ${matched.length} live news headline(s) matching tokens in this wallet:`
        : `No direct token-specific news matches right now. Top live market headlines:`,
      ...items.map((n, i) => `${i + 1}. ${n.title} (${n.sourceName})`),
    ];
    return { answer: lines.join("\n"), citations: Array.from(citations) };
  }

  const riskTokens = snapshot.holdings.filter((h) => h.tier === "illiquid-risk");
  const top3 = snapshot.holdings.slice(0, 3);
  const lines = [
    `Portfolio summary for ${snapshot.walletAddress.slice(0, 4)}...${snapshot.walletAddress.slice(-4)}:`,
    `• Total Value: ${fmtUsd(snapshot.totalValueUsd)} across ${snapshot.totalHoldingsCount} holdings (Core: ${fmtUsd(snapshot.coreValueUsd)}, Liquid Long-Tail: ${fmtUsd(snapshot.longTailValueUsd)}).`,
    `• Top 3 Positions: ${top3.map((h) => `${h.symbol} (${fmtUsd(h.valueUsd)}, ${fmtPct(h.change24hPct)})`).join(", ")}.`,
    riskTokens.length > 0
      ? `• Risk Watch: ${riskTokens.length} holding(s) have under $5K in DEX liquidity (${riskTokens.slice(0, 3).map((r) => r.symbol).join(", ")}).`
      : `• Risk Watch: No thin-liquidity (< $5K) tokens detected in your top holdings.`,
  ];
  return { answer: lines.join("\n"), citations: Array.from(citations) };
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ChatRequest;
    const question = (body.question || "").trim();
    const snapshot = body.snapshot;

    if (!question || !snapshot) {
      return NextResponse.json(
        { error: "Both question and active wallet snapshot are required." },
        { status: 400 }
      );
    }

    const targetToken = pickTargetToken(question, snapshot.holdings);
    let audit: TokenAuditResult | null = null;
    let toolTraces: ApiTrace[] = [];

    if (targetToken && targetToken.address) {
      try {
        audit = await auditSolanaToken(
          targetToken.address,
          targetToken.coingeckoCoinId
        );
        toolTraces = audit.traces;
      } catch {
        // Continue with wallet snapshot if token audit fails
      }
    }

    const fallback = buildDeterministicAnswer(
      question,
      snapshot,
      targetToken,
      audit
    );

    const geminiKey = process.env.GEMINI_API_KEY?.trim();
    if (!geminiKey) {
      const response: ChatResponse = {
        answer: fallback.answer,
        engine: "deterministic-agent",
        citations: fallback.citations,
        toolTraces,
        auditedToken: targetToken
          ? { symbol: targetToken.symbol, mint: targetToken.address }
          : null,
      };
      return NextResponse.json(response, {
        headers: { "Cache-Control": "no-store" },
      });
    }

    const prompt = `You are Seeker Brief Agent, a concise, grounded Solana portfolio analyst answering a follow-up question.
STRICT RULES:
- Use ONLY numbers present in the JSON data below. Never invent prices or metrics.
- No financial advice.
- Keep your answer under 120 words, structured with short bullet points.

User Question: ${question}

Wallet Snapshot:
${JSON.stringify({
  totalValueUsd: snapshot.totalValueUsd,
  coreValueUsd: snapshot.coreValueUsd,
  longTailValueUsd: snapshot.longTailValueUsd,
  riskHoldingsCount: snapshot.riskHoldingsCount,
  topHoldings: snapshot.holdings.slice(0, 8),
  solanaTrendingPools: snapshot.solanaTrendingPools.slice(0, 4),
  news: snapshot.news.slice(0, 4).map((n) => n.title),
})}

Live Token Audit Tool Output:
${audit ? JSON.stringify(audit) : "null"}`;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 18_000);
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${encodeURIComponent(
          geminiKey
        )}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              thinkingConfig: { thinkingLevel: "LOW" },
            },
          }),
        }
      );
      clearTimeout(timeout);
      if (res.ok) {
        const payload = (await res.json()) as {
          candidates?: Array<{
            content?: { parts?: Array<{ text?: string }> };
          }>;
        };
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          const response: ChatResponse = {
            answer: text,
            engine: "gemini-3.8-flash",
            citations: fallback.citations,
            toolTraces,
            auditedToken: targetToken
              ? { symbol: targetToken.symbol, mint: targetToken.address }
              : null,
          };
          return NextResponse.json(response, {
            headers: { "Cache-Control": "no-store" },
          });
        }
      }
    } catch {
      // Fall back cleanly
    }

    const response: ChatResponse = {
      answer: fallback.answer,
      engine: "deterministic-agent",
      citations: fallback.citations,
      toolTraces,
      auditedToken: targetToken
        ? { symbol: targetToken.symbol, mint: targetToken.address }
        : null,
    };
    return NextResponse.json(response, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Agent chat request failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

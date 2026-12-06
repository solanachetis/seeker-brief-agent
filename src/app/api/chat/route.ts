import { NextRequest, NextResponse } from "next/server";
import type { ApiTrace, MarketSnapshot, WalletHolding } from "@/lib/coingecko";
import { auditSolanaToken, type TokenAuditResult } from "@/lib/tokenAudit";
import {
  BadRequestError,
  PayloadTooLargeError,
  checkRateLimit,
  getClientIp,
  isAllowedOrigin,
  isValidMintInput,
  readSafeJsonBody,
  sanitizeCoinGeckoId,
} from "@/lib/security";
import { roundNumbersDeep, toPlainAnswer } from "@/lib/answerFormat";

interface ChatRequest {
  question?: string;
  snapshot?: MarketSnapshot;
}

interface ChatResponse {
  answer: string;
  engine: "gemini-3.8-flash" | "gemini-flash-lite" | "deterministic-agent";
  citations: string[];
  toolTraces: ApiTrace[];
  auditedToken?: { symbol: string; mint: string } | null;
}

function fmtUsd(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "$0";
  if (Math.abs(v) >= 1_000_000_000) return `$${(v / 1_000_000_000).toFixed(2)}B`;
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
      audit.concentrationVerdict === "core-liquidity"
        ? "core asset: these are DEX pools and exchange wallets, not whales"
        : audit.concentrationVerdict === "high-whale-risk"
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
    `• Total Value: ${fmtUsd(snapshot.totalValueUsd)} across ${snapshot.totalHoldingsCount} holding${snapshot.totalHoldingsCount === 1 ? "" : "s"} (Core: ${fmtUsd(snapshot.coreValueUsd)}, Liquid Long-Tail: ${fmtUsd(snapshot.longTailValueUsd)}).`,
    `• Top 3 Positions: ${top3.map((h) => `${h.symbol} (${fmtUsd(h.valueUsd)}, ${fmtPct(h.change24hPct)})`).join(", ")}.`,
    riskTokens.length > 0
      ? `• Risk Watch: ${riskTokens.length} holding(s) have under $5K in DEX liquidity (${riskTokens.slice(0, 3).map((r) => r.symbol).join(", ")}).`
      : `• Risk Watch: No thin-liquidity (< $5K) tokens detected in your top holdings.`,
  ];
  return { answer: lines.join("\n"), citations: Array.from(citations) };
}

export async function POST(request: NextRequest) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: "Forbidden origin." }, { status: 403 });
  }

  const ip = getClientIp(request.headers);
  const rl = checkRateLimit(`chat:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many chat requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const body = await readSafeJsonBody<ChatRequest>(request, 65_536);
    const question =
      typeof body.question === "string" ? body.question.trim() : "";
    const snapshot = body.snapshot;

    if (
      !question ||
      question.length > 400 ||
      !snapshot ||
      typeof snapshot !== "object" ||
      !Array.isArray(snapshot.holdings)
    ) {
      return NextResponse.json(
        {
          error:
            "Valid question (max 400 chars) and active wallet snapshot are required.",
        },
        { status: 400 }
      );
    }

    const safeHoldings = snapshot.holdings.slice(0, 15);
    const targetToken = pickTargetToken(question, safeHoldings);
    let audit: TokenAuditResult | null = null;
    let toolTraces: ApiTrace[] = [];

    if (
      targetToken &&
      typeof targetToken.address === "string" &&
      isValidMintInput(targetToken.address)
    ) {
      try {
        audit = await auditSolanaToken(
          targetToken.address,
          sanitizeCoinGeckoId(targetToken.coingeckoCoinId)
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

    // Numbers are rounded before the model sees them, so it cannot echo
    // "$4.51945911754881"; traces are left out (they are shown as sources).
    const promptAudit = audit
      ? roundNumbersDeep({
          symbol: audit.symbol,
          name: audit.name,
          coreAsset: audit.coreAsset,
          gtScore: audit.gtScore,
          top5ConcentrationPct: audit.top5ConcentrationPct,
          top10ConcentrationPct: audit.top10ConcentrationPct,
          concentrationVerdict: audit.concentrationVerdict,
          change7dPct: audit.change7dPct,
          topHolders: audit.holders.slice(0, 5).map((h) => ({
            rank: h.rank,
            label: h.label,
            percentage: h.percentage,
            valueUsd: h.valueUsd,
          })),
          topTraders: audit.traders.slice(0, 3).map((t) => ({
            realizedPnlUsd: t.realizedPnlUsd,
            buyCount: t.buyCount,
            sellCount: t.sellCount,
          })),
        })
      : null;

    const prompt = `You are Seeker Weather's assistant, a concise, grounded Solana portfolio analyst answering a question on a phone screen.
STRICT RULES:
- Use ONLY numbers present in the JSON data below. Never invent prices or metrics.
- No financial advice.
- Under 100 words: one short sentence, then 2 to 4 bullet lines starting with "• ".
- Plain text only: no Markdown, no asterisks, no backticks, no headings.
- Never write JSON field names (like riskHoldingsCount or longTailValueUsd); say it in plain words.
- Dollar amounts with 2 decimals ($4.52), large ones shortened ($16.06B). Percentages with at most 2 decimals.
- For a drop write "down 14.51%", never "down -14.51%".
- If concentrationVerdict is "core-liquidity", explain that the biggest holders of this core asset are DEX pools and exchanges, so it is not a whale risk.

User Question: ${question}

Wallet Snapshot:
${JSON.stringify(
  roundNumbersDeep({
    totalValueUsd: snapshot.totalValueUsd,
    coreValueUsd: snapshot.coreValueUsd,
    longTailValueUsd: snapshot.longTailValueUsd,
    thinLiquidityTokenCount: snapshot.riskHoldingsCount,
    topHoldings: snapshot.holdings.slice(0, 8).map((h) => ({
      symbol: h.symbol,
      name: h.name,
      tier: h.tier,
      valueUsd: h.valueUsd,
      change24hPct: h.change24hPct,
      liquidityUsd: h.liquidityUsd,
    })),
    solanaTrendingPools: snapshot.solanaTrendingPools.slice(0, 4),
    news: snapshot.news.slice(0, 4).map((n) => n.title),
  })
)}

Live Token Audit Tool Output:
${promptAudit ? JSON.stringify(promptAudit) : "null"}`;

    const modelsToTry: Array<{
      model: string;
      label: ChatResponse["engine"];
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
                temperature: 0.2,
                ...candidate.extraConfig,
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
          const raw =
            payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          const text = raw ? toPlainAnswer(raw) : "";
          if (text) {
            const response: ChatResponse = {
              answer: text,
              engine: candidate.label,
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
        // Try fast Gemini Flash-Lite next
      }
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
    if (err instanceof PayloadTooLargeError) {
      return NextResponse.json({ error: err.message }, { status: 413 });
    }
    if (err instanceof BadRequestError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return NextResponse.json(
      { error: "Agent chat request failed." },
      { status: 500 }
    );
  }
}

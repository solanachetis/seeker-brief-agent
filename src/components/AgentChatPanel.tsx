"use client";

import React, { useState } from "react";
import { Cpu, Loader2, MessageSquare, Send } from "lucide-react";
import type { ApiTrace, MarketSnapshot } from "@/lib/coingecko";

interface ChatMessage {
  role: "user" | "agent";
  text: string;
  engine?: string;
  citations?: string[];
  toolTraces?: ApiTrace[];
  auditedToken?: { symbol: string; mint: string } | null;
}

interface AgentChatPanelProps {
  snapshot: MarketSnapshot;
  showApi: boolean;
}

const QUICK_PROMPTS = [
  "Deep-dive my biggest long-tail holding",
  "Which token in my wallet is riskiest?",
  "What Solana DEX pools are trending right now?",
  "Summarize my news catalysts",
];

export function AgentChatPanel({ snapshot, showApi }: AgentChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  async function sendQuestion(rawQuestion?: string) {
    const q = (rawQuestion ?? input).trim();
    if (!q || loading) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, snapshot }),
      });
      const json = (await res.json()) as {
        answer?: string;
        engine?: string;
        citations?: string[];
        toolTraces?: ApiTrace[];
        auditedToken?: { symbol: string; mint: string } | null;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(json.error || `HTTP ${res.status}`);
      }
      setMessages((prev) => [
        ...prev,
        {
          role: "agent",
          text: json.answer || "No answer returned.",
          engine: json.engine,
          citations: json.citations,
          toolTraces: json.toolTraces,
          auditedToken: json.auditedToken,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "agent",
          text: `Error: ${err instanceof Error ? err.message : String(err)}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-2.5">
        <div className="flex items-center gap-2 font-mono-num text-[11px] uppercase tracking-wider text-[#FFE27A]">
          <MessageSquare className="h-3.5 w-3.5" />
          Ask Seeker Agent (Live Tool Calling)
        </div>
        <span className="font-mono-num text-[10px] text-white/85">
          Mention any token symbol to trigger live whale &amp; trader audit
        </span>
      </div>

      <div className="p-4">
        {/* Quick Prompt Chips */}
        <div className="flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void sendQuestion(q)}
              className="rounded-xl border border-white/10 bg-slate-950/35 px-3 py-1 min-h-[44px] sm:min-h-0 text-left font-mono-num text-[11px] text-white/95 transition hover:border-[#FFE27A] hover:text-[#FFE27A] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Conversation History */}
        {messages.length > 0 && (
          <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={
                  m.role === "user"
                    ? "border border-white/10 bg-white/10 p-3"
                    : "border border-white/10 border-l-2 border-l-[#14F195] bg-slate-950/35 p-3"
                }
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px] uppercase tracking-wider">
                  <span
                    className={
                      m.role === "user" ? "text-white/85" : "text-[#FFE27A]"
                    }
                  >
                    {m.role === "user" ? "YOU" : `AGENT // ${m.engine || "live"}`}
                  </span>
                  {m.auditedToken && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#FFE27A]/40 bg-[#14F195]/10 px-1.5 py-0.5 text-[#FFE27A]">
                      <Cpu className="h-3 w-3" />
                      TOOL CALLED: AUDIT {m.auditedToken.symbol}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-white/95">
                  {m.text}
                </p>
                {showApi && m.citations && m.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono-num text-[10px] text-white/80">
                    {m.citations.slice(0, 4).map((c) => (
                      <span
                        key={c}
                        className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md px-1.5 py-0.5 text-[#FFE27A]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendQuestion();
          }}
          className="mt-4 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a token, whales or trending pools…"
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/35 px-3 py-2 font-mono-num text-sm text-white placeholder-[#8189B3] focus:border-[#FFE27A] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white bg-white px-4 py-2 font-mono-num text-xs font-semibold uppercase tracking-wider text-[#1A1240] transition hover:bg-[#E9E4FF] disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Ask
          </button>
        </form>
      </div>
    </section>
  );
}

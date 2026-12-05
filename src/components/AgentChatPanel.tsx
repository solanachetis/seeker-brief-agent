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
    <section className="border border-[#26292E] bg-[#141619]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26292E] px-4 py-2.5">
        <div className="flex items-center gap-2 font-mono-num text-[11px] uppercase tracking-wider text-[#14F195]">
          <MessageSquare className="h-3.5 w-3.5" />
          Ask Seeker Agent (Live Tool Calling)
        </div>
        <span className="font-mono-num text-[10px] text-[#9CA3AF]">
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
              className="border border-[#26292E] bg-[#0D0E10] px-3 py-1 min-h-[44px] sm:min-h-0 text-left font-mono-num text-[11px] text-[#D1D5DB] transition hover:border-[#14F195] hover:text-[#14F195] disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Conversation History */}
        {messages.length > 0 && (
          <div className="mt-4 space-y-3 border-t border-[#26292E] pt-4">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={
                  m.role === "user"
                    ? "border border-[#26292E] bg-[#191C20] p-3"
                    : "border border-[#26292E] border-l-2 border-l-[#14F195] bg-[#0D0E10] p-3"
                }
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 font-mono-num text-[10px] uppercase tracking-wider">
                  <span
                    className={
                      m.role === "user" ? "text-[#9CA3AF]" : "text-[#14F195]"
                    }
                  >
                    {m.role === "user" ? "YOU" : `AGENT // ${m.engine || "live"}`}
                  </span>
                  {m.auditedToken && (
                    <span className="inline-flex items-center gap-1 border border-[#14F195]/40 bg-[#14F195]/10 px-1.5 py-0.5 text-[#14F195]">
                      <Cpu className="h-3 w-3" />
                      TOOL CALLED: AUDIT {m.auditedToken.symbol}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-[#E5E7EB]">
                  {m.text}
                </p>
                {showApi && m.citations && m.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono-num text-[10px] text-[#6B7280]">
                    {m.citations.slice(0, 4).map((c) => (
                      <span
                        key={c}
                        className="border border-[#26292E] bg-[#141619] px-1.5 py-0.5 text-[#14F195]"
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
            className="min-h-[44px] min-w-0 flex-1 border border-[#26292E] bg-[#0D0E10] px-3 py-2 font-mono-num text-sm text-[#F3F4F6] placeholder-[#6B7280] focus:border-[#14F195] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex min-h-[44px] items-center gap-1.5 border border-[#14F195] bg-[#14F195] px-4 py-2 font-mono-num text-xs font-semibold uppercase tracking-wider text-[#0D0E10] transition hover:bg-[#2ef5a3] disabled:opacity-50"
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

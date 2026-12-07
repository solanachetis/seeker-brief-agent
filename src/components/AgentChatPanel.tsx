"use client";

import React, { useState } from "react";
import {
  CloudLightning,
  CloudSun,
  Cpu,
  Flame,
  Loader2,
  MessageSquare,
  Send,
  ShieldCheck,
  Sun,
} from "lucide-react";
import type { ApiTrace, MarketSnapshot } from "@/lib/coingecko";
import { shortenAddresses } from "@/lib/answerFormat";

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

const QUICK_PROMPTS: Array<{ q: string; Icon: typeof Sun }> = [
  { q: "Are my tokens safe today?", Icon: ShieldCheck },
  { q: "Which token is the riskiest?", Icon: CloudLightning },
  { q: "Why is Solana moving today?", Icon: Sun },
  { q: "What's trending on Solana right now?", Icon: Flame },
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/15 px-4 py-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-white">
          <MessageSquare className="h-4 w-4 text-[#FFE27A]" />
          Seeker Assistant
        </div>
        <span className="text-[11px] text-white/80">
          Ask anything about your wallet or a Solana token
        </span>
      </div>

      <div className="p-4">
        {/* Quick Prompt Chips */}
        <div className="grid grid-cols-2 gap-2">
          {QUICK_PROMPTS.map(({ q, Icon }) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void sendQuestion(q)}
              className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.07] px-3 py-2 text-left text-xs font-medium leading-snug text-white transition hover:border-[#FFE27A]/60 active:bg-white/15 disabled:opacity-50"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#FFE27A]" />
              <span>{q}</span>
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
                    ? "rounded-2xl border border-white/15 bg-white/15 p-3.5"
                    : "rounded-2xl border border-[#FFE27A]/35 bg-[#FFE27A]/[0.07] p-3.5"
                }
              >
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium">
                  {m.role === "user" ? (
                    <span className="text-white/85">You</span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-[0.12em] text-[#FFE27A]">
                      <CloudSun className="h-3.5 w-3.5" />
                      Weather note
                    </span>
                  )}
                  {m.auditedToken && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#FFE27A]/40 bg-[#FFE27A]/15 px-2 py-0.5 text-[10px] text-[#FFE27A]">
                      <Cpu className="h-3 w-3" />
                      Checked {m.auditedToken.symbol}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-line text-sm leading-relaxed text-white">
                  {m.text}
                </p>
                {showApi && m.citations && m.citations.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono-num text-[10px] text-white/80">
                    {m.citations.slice(0, 4).map((c) => (
                      <span
                        key={c}
                        className="overflow-hidden rounded-[24px] border border-white/10 bg-slate-950/35 backdrop-blur-md px-1.5 py-0.5 text-[#FFE27A]"
                      >
                        {shortenAddresses(c)}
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
            placeholder="Ask anything about your wallet or a token…"
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/20 bg-slate-950/40 px-3 py-2 text-sm text-white placeholder-white/60 focus:border-white/60 focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#1B2240] shadow-sm transition hover:bg-white/90 disabled:opacity-50"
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

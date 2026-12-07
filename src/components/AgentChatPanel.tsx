"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CloudSun,
  Cpu,
  Loader2,
  Repeat,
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
  /** A question sent from elsewhere (an alert's "Ask the assistant"); n makes each one new. */
  ask?: { q: string; n: number } | null;
}

// Short label on the button, full question sent to the assistant.
const QUICK_PROMPTS: Array<{ label: string; q: string; Icon: typeof Sun }> = [
  { label: "Sum up my day", q: "Sum up my wallet's day: what moved, and is it safe?", Icon: CloudSun },
  { label: "Check a token", q: "Deep dive on my biggest token: is it safe?", Icon: ShieldCheck },
  { label: "Good time to swap?", q: "What are the risks before I swap today?", Icon: Repeat },
  { label: "Explain SOL", q: "Why is Solana moving today? Explain the SOL news.", Icon: Sun },
];

export function AgentChatPanel({ snapshot, showApi, ask }: AgentChatPanelProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  // Bring each new question and answer into view (the answer lands below the fold).
  const lastRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (messages.length > 0) lastRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [messages.length]);

  // A question sent from an alert: ask it once, when it arrives.
  const askedRef = useRef<number | null>(null);
  useEffect(() => {
    if (!ask || askedRef.current === ask.n) return;
    askedRef.current = ask.n;
    void sendQuestion(ask.q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask?.n]);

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
    <section>
      <div>
        {/* Quick Prompt Chips */}
        <div className="grid grid-cols-2 gap-2">
          {QUICK_PROMPTS.map(({ label, q, Icon }) => (
            <button
              key={label}
              type="button"
              disabled={loading}
              onClick={() => void sendQuestion(q)}
              className="flex min-h-[52px] items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.07] px-3 py-2 text-left text-xs font-medium leading-snug text-white transition hover:border-[#FFE27A]/60 active:bg-white/15 disabled:opacity-50"
            >
              <Icon className="h-4 w-4 shrink-0 text-[#FFE27A]" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Conversation History */}
        {messages.length > 0 && (
          <div className="mt-4 space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                ref={idx === messages.length - 1 ? lastRef : undefined}
                className={
                  m.role === "user"
                    ? "scroll-mt-24 rounded-2xl border border-white/15 bg-white/15 p-3.5"
                    : "scroll-mt-24 rounded-2xl border border-[#FFE27A]/35 bg-[#FFE27A]/[0.07] p-3.5"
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
          className="sticky bottom-[66px] z-30 mt-4 flex gap-2 rounded-full border border-white/20 bg-slate-950/60 p-1.5 backdrop-blur-xl"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about your wallet or a token…"
            className="min-h-[44px] min-w-0 flex-1 rounded-full bg-transparent px-3 py-2 text-sm text-white placeholder-white/60 focus:outline-none"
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

"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell, ExternalLink, Loader2, MessageCircle } from "lucide-react";
import { Modal } from "./WalletActions";
import { MoodIcon } from "./WeatherWidgets";
import {
  DEFAULT_PREFS,
  PREF_CHOICES,
  parsePrefs,
  prefsToQuery,
  usdShort,
  type AlertMood,
  type AlertPrefs,
  type WeatherAlert,
} from "@/lib/alerts";
import { timeAgo, type Mood } from "@/lib/weatherUi";

const PREFS_KEY = "sw.alertPrefs";
const SEEN_KEY = "sw.alertSeen";
const PUSH_KEY = "sw.alertPush";
const REFRESH_MS = 5 * 60_000;

/** Bridge added by the Seeker app (Android WebView); absent on the web. */
interface SeekerNativeBridge {
  setAlertConfig(json: string): void;
  notificationsAllowed(): boolean;
  requestNotifications(): void;
  openNotificationSettings(): void;
}
declare global {
  interface Window {
    SeekerNative?: SeekerNativeBridge;
  }
}

function bridge(): SeekerNativeBridge | null {
  return typeof window !== "undefined" && window.SeekerNative ? window.SeekerNative : null;
}

function readPrefs(): AlertPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Record<string, unknown>;
    return parsePrefs((k) => (raw[k] == null ? null : String(raw[k])));
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function readSeen(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

const MOOD: Record<AlertMood, Mood> = { storm: "stormy", cloud: "cloudy", sun: "sunny" };

const ROWS: Array<{
  key: keyof AlertPrefs;
  label: string;
  hint: string;
  fmt: (v: number) => string;
  needsWallet?: boolean;
}> = [
  { key: "sol", label: "SOL price moves", hint: "Up or down in 24 hours", fmt: (v) => (v ? `${v}%` : "Off") },
  {
    key: "tok",
    label: "My tokens drop",
    hint: "Tokens worth $1 or more",
    fmt: (v) => (v ? `-${v}%` : "Off"),
    needsWallet: true,
  },
  { key: "whale", label: "Whale trades", hint: "One SOL trade of at least", fmt: (v) => (v ? usdShort(v) : "Off") },
  {
    key: "news",
    label: "Solana news",
    hint: "Storms are hacks, outages and other bad news",
    fmt: (v) => ["Off", "Storms", "All"][v] ?? String(v),
  },
  { key: "rx", label: "Funds received", hint: "SOL or tokens sent to you", fmt: (v) => (v ? "On" : "Off"), needsWallet: true },
];

function AlertRow({ a, isNew, onAsk }: { a: WeatherAlert; isNew: boolean; onAsk?: (a: WeatherAlert) => void }) {
  return (
    <li className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-3.5">
      <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10">
        <MoodIcon mood={MOOD[a.mood]} className="h-4 w-4" />
        {isNew && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-[#FFE27A]" aria-label="New" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold leading-snug text-white">{a.title}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-white/75">{a.body}</p>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
          <span className="text-white/55">{timeAgo(a.at) || "today"}</span>
          {a.url && (
            <a
              href={a.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-white/85"
            >
              Details <ExternalLink className="h-3 w-3" />
            </a>
          )}
          {onAsk && (
            <button
              type="button"
              onClick={() => onAsk(a)}
              className="inline-flex min-h-[32px] items-center gap-1 font-semibold text-[#FFE27A]"
            >
              <MessageCircle className="h-3 w-3" /> Ask the assistant
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? "bg-[#FFE27A]" : "bg-white/20"}`}
    >
      <span
        className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`}
      />
    </button>
  );
}

/**
 * Bell in the header with the unread count, and the sheet that lists the
 * Solana weather alerts and lets each person choose what to hear about.
 * In the Seeker app it also turns on phone notifications (native bridge).
 */
export function WeatherAlerts({ owner, onAsk }: { owner: string | null; onAsk?: (question: string) => void }) {
  const [prefs, setPrefs] = useState<AlertPrefs>(DEFAULT_PREFS);
  const [seen, setSeen] = useState<string[]>([]);
  const [push, setPush] = useState(false);
  const [hasBridge, setHasBridge] = useState(false);
  const [allowed, setAllowed] = useState(false);
  const [ready, setReady] = useState(false);
  const [alerts, setAlerts] = useState<WeatherAlert[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"list" | "settings">("list");
  const [newAtOpen, setNewAtOpen] = useState<Set<string>>(new Set());

  // Stored choices are read once on the phone (never on the server render).
  useEffect(() => {
    setPrefs(readPrefs());
    setSeen(readSeen());
    setPush(localStorage.getItem(PUSH_KEY) === "1");
    const b = bridge();
    setHasBridge(Boolean(b));
    try {
      setAllowed(Boolean(b?.notificationsAllowed()));
    } catch {
      setAllowed(false);
    }
    setReady(true);
    const onPermission = (e: Event) => setAllowed(Boolean((e as CustomEvent<boolean>).detail));
    // A tap on a phone notification opens the list (?alerts=1 on a cold start).
    const onOpen = () => {
      setNewAtOpen(new Set());
      setView("list");
      setOpen(true);
    };
    if (new URLSearchParams(window.location.search).get("alerts") === "1") {
      window.history.replaceState(window.history.state, "", window.location.pathname);
      onOpen();
    }
    window.addEventListener("seeker-notif", onPermission);
    window.addEventListener("seeker-open-alerts", onOpen);
    return () => {
      window.removeEventListener("seeker-notif", onPermission);
      window.removeEventListener("seeker-open-alerts", onOpen);
    };
  }, []);

  const load = useCallback(async () => {
    try {
      const qs = `${owner ? `owner=${encodeURIComponent(owner)}&` : ""}${prefsToQuery(prefs)}`;
      const r = await fetch(`/api/alerts?${qs}`);
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as { alerts: WeatherAlert[]; checkedAt: string };
      setAlerts(d.alerts);
      setCheckedAt(d.checkedAt);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [owner, prefs]);

  useEffect(() => {
    if (!ready) return;
    void load();
    const tick = () => document.visibilityState === "visible" && void load();
    const id = window.setInterval(tick, REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ready, load]);

  // The phone checks on its own every 15 minutes with the same choices.
  useEffect(() => {
    if (!ready) return;
    try {
      bridge()?.setAlertConfig(JSON.stringify({ owner, prefs, enabled: push, seen: seen.slice(-50) }));
    } catch {
      /* older app without the bridge method */
    }
  }, [ready, owner, prefs, push, seen]);

  const unread = (alerts ?? []).filter((a) => !seen.includes(a.id));

  // While the sheet is open, every alert shown counts as read (also ones that arrive then).
  const unreadKey = unread.map((a) => a.id).join(",");
  useEffect(() => {
    if (!open || !unreadKey) return;
    const ids = unreadKey.split(",");
    setNewAtOpen((prev) => new Set([...prev, ...ids]));
    setSeen((prev) => {
      const next = [...prev.filter((id) => !ids.includes(id)), ...ids].slice(-200);
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
      return next;
    });
  }, [open, unreadKey]);

  function openSheet() {
    setNewAtOpen(new Set());
    setView("list");
    setOpen(true);
  }

  function choose(key: keyof AlertPrefs, value: number) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  }

  function togglePush(on: boolean) {
    setPush(on);
    localStorage.setItem(PUSH_KEY, on ? "1" : "0");
    const b = bridge();
    if (on && b && !allowed) {
      try {
        b.requestNotifications();
      } catch {
        /* ignore */
      }
    }
  }

  const ask = onAsk
    ? (a: WeatherAlert) => {
        setOpen(false);
        // The assistant takes questions of up to 400 characters.
        onAsk(`Explain this Solana weather alert and what I should do about it: "${`${a.title}. ${a.body}`.slice(0, 300)}"`);
      }
    : undefined;

  const pushStatus = !hasBridge
    ? "Available in the Seeker app."
    : !push
      ? "Off. Alerts show here only."
      : allowed
        ? "On. Your phone checks every 15 minutes."
        : "Allow notifications for Seeker Weather to get them.";

  return (
    <>
      <button
        type="button"
        onClick={openSheet}
        aria-label={unread.length ? `Weather alerts, ${unread.length} new` : "Weather alerts"}
        className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-sm hover:bg-white/20"
      >
        <Bell className="h-4 w-4" />
        {unread.length > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#FFE27A] px-1 font-mono-num text-[10px] font-bold text-[#1B2240]">
            {unread.length > 9 ? "9+" : unread.length}
          </span>
        )}
      </button>

      {open && (
        <Modal title="Weather alerts" subtitle="Storms and sunshine on Solana, picked for you." onClose={() => setOpen(false)}>
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-full bg-white/10 p-1 text-xs font-semibold">
            {(["list", "settings"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`min-h-[36px] rounded-full ${view === v ? "bg-white text-[#1B2240]" : "text-white/80"}`}
              >
                {v === "list" ? "Alerts" : "Settings"}
              </button>
            ))}
          </div>

          {view === "list" ? (
            <div className="space-y-3">
              {alerts === null && !failed ? (
                <div className="flex items-center gap-2 text-xs text-white/70">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking the sky…
                </div>
              ) : failed && !alerts ? (
                <p className="text-xs text-white/70">Alerts are unavailable right now.</p>
              ) : alerts && alerts.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-center">
                  <MoodIcon mood="sunny" className="mx-auto h-6 w-6" />
                  <p className="mt-2 text-sm font-semibold text-white">Clear skies</p>
                  <p className="mt-0.5 text-xs text-white/70">Nothing to report right now.</p>
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {(alerts ?? []).map((a) => (
                    <AlertRow key={a.id} a={a} isNew={newAtOpen.has(a.id)} onAsk={ask} />
                  ))}
                </ul>
              )}
              {checkedAt && <p className="text-center text-[11px] text-white/55">Checked {timeAgo(checkedAt) || "just now"}</p>}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-white">Phone notifications</p>
                  <p className="mt-0.5 text-xs text-white/70">{pushStatus}</p>
                  {hasBridge && push && !allowed && (
                    <button
                      type="button"
                      onClick={() => bridge()?.openNotificationSettings()}
                      className="mt-1.5 min-h-[32px] text-xs font-semibold text-[#FFE27A]"
                    >
                      Open notification settings
                    </button>
                  )}
                </div>
                {hasBridge && <Switch on={push} onChange={togglePush} label="Phone notifications" />}
              </div>

              {ROWS.map((row) => {
                const off = row.needsWallet && !owner;
                return (
                  <div key={row.key} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
                    <p className="text-sm font-semibold text-white">{row.label}</p>
                    <p className="mt-0.5 text-xs text-white/70">
                      {off ? "Connect your wallet to use this." : row.hint}
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {(PREF_CHOICES[row.key] as readonly number[]).map((v) => {
                        const on = prefs[row.key] === v;
                        return (
                          <button
                            key={v}
                            type="button"
                            disabled={off}
                            aria-pressed={on}
                            onClick={() => choose(row.key, v)}
                            className={`min-h-[36px] rounded-full px-3.5 text-xs font-semibold transition disabled:opacity-40 ${
                              on ? "bg-white text-[#1B2240]" : "border border-white/20 text-white/80"
                            }`}
                          >
                            {row.fmt(v)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}


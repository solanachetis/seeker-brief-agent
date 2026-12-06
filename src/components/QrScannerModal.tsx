"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, Loader2, X } from "lucide-react";
import { haptic } from "@/lib/haptics";

type DetectedBarcode = { rawValue?: string };
type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
};
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * Extracts a Solana recipient (base58 address or .skr domain) and optional
 * Solana Pay amount from a scanned QR payload.
 */
export type ScannedQr = {
  recipient: string;
  amount?: string;
  /** True for a `solana:` Solana Pay link, false for a bare address or .skr name. */
  fromUri: boolean;
};

export const BASE58_ADDRESS_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export function parseSolanaQrPayload(raw: string): ScannedQr | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.toLowerCase().startsWith("solana:")) {
    const withoutScheme = trimmed.slice(7);
    const [targetPart, queryPart] = withoutScheme.split("?");
    const recipient = (targetPart || "").trim();
    if (!recipient) return null;
    let amount: string | undefined;
    if (queryPart) {
      const params = new URLSearchParams(queryPart);
      const a = params.get("amount")?.trim();
      if (a && /^\d+(\.\d+)?$/.test(a)) amount = a;
    }
    return { recipient, amount, fromUri: true };
  }

  // Raw base58 Solana address or .skr domain
  if (BASE58_ADDRESS_RE.test(trimmed) || /^[a-z0-9-]{1,64}\.skr$/i.test(trimmed)) {
    return { recipient: trimmed, fromUri: false };
  }
  return null;
}

export function QrScannerModal({
  onDetected,
  onClose,
}: {
  /** May return a promise: the sheet shows "Checking address…" until the parent moves on. */
  onDetected: (result: ScannedQr) => void | Promise<void>;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "checking" | "error">("starting");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;

    async function start() {
      const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
        .BarcodeDetector;
      if (!Ctor) {
        setStatus("error");
        setErrorMsg(
          "Live QR scanning requires Chrome or the Solana Seeker Android WebView. Paste the address or .skr domain manually."
        );
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatus("error");
        setErrorMsg("Camera access is not available on this device.");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setStatus("scanning");

        const detector = new Ctor({ formats: ["qr_code"] });
        let lastScan = 0;

        const tick = (now: number) => {
          if (cancelled) return;
          if (now - lastScan >= 220 && video.readyState >= 2) {
            lastScan = now;
            void detector
              .detect(video)
              .then((codes) => {
                if (cancelled) return;
                for (const code of codes) {
                  if (!code.rawValue) continue;
                  const parsed = parseSolanaQrPayload(code.rawValue);
                  if (parsed) {
                    cancelled = true;
                    stream?.getTracks().forEach((t) => t.stop());
                    haptic("scan");
                    setStatus("checking");
                    void onDetected(parsed);
                    return;
                  }
                }
              })
              .catch(() => {
                // ignore transient frame decode errors
              });
          }
          rafId = requestAnimationFrame(tick);
        };
        rafId = requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          setStatus("error");
          setErrorMsg("Camera permission denied or unavailable. Check Android camera permissions.");
        }
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  const sheet = (
    <div
      className="sheet-backdrop fixed inset-0 z-[110] flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan Solana QR Code"
        className="sheet-panel w-full max-w-md overflow-hidden rounded-t-[32px] border border-white/20 bg-gradient-to-b from-[#1A2852] to-[#111938] px-5 pb-8 pt-3 text-white shadow-2xl sm:rounded-[32px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/25 sm:hidden" />
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-[#FFE27A]">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-lg font-semibold tracking-tight text-white">Scan QR code</h3>
              <p className="text-xs text-white/70">Solana address or Solana Pay</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white/85 transition hover:bg-white/20 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative aspect-square w-full overflow-hidden rounded-[24px] bg-black shadow-inner">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          {status === "scanning" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-52 w-52 rounded-3xl border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
          )}
          {status === "starting" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-xs text-white">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
              Starting Seeker camera…
            </div>
          )}
          {status === "checking" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-xs text-white">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
              Checking address…
            </div>
          )}
          {status === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-6 text-center text-xs leading-relaxed text-[#FCA5A5]">
              <p>{errorMsg}</p>
            </div>
          )}
        </div>

        <p className="mt-4 text-center text-xs text-white/75">
          Point your Seeker camera at any Solana QR code.
        </p>
      </div>
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(sheet, document.body);
}

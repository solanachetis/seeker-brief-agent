"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, Loader2, X } from "lucide-react";

type DetectedBarcode = { rawValue?: string };
type BarcodeDetectorLike = {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
};
type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => BarcodeDetectorLike;

/**
 * Extracts a Solana recipient (base58 address or .skr domain) and optional
 * Solana Pay amount from a scanned QR payload.
 */
export function parseSolanaQrPayload(raw: string): {
  recipient: string;
  amount?: string;
} | null {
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
    return { recipient, amount };
  }

  // Raw base58 Solana address or .skr domain
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed) || /^[a-z0-9-]{1,64}\.skr$/i.test(trimmed)) {
    return { recipient: trimmed };
  }
  return null;
}

export function QrScannerModal({
  onDetected,
  onClose,
}: {
  onDetected: (result: { recipient: string; amount?: string }) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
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
                    onDetected(parsed);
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

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scan Solana QR Code"
        className="w-full max-w-sm overflow-hidden rounded-[28px] border border-white/20 bg-[#1B2440]/95 p-4 backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 font-mono-num text-xs font-semibold uppercase tracking-wider text-white">
            <Camera className="h-4 w-4 text-white" />
            Scan Solana QR
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scanner"
            className="flex h-11 w-11 items-center justify-center text-[#B4BAD9] hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full object-cover"
          />
          {status === "scanning" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="h-48 w-48 rounded-2xl border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
          )}
          {status === "starting" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-xs text-white">
              <Loader2 className="h-5 w-5 animate-spin text-white" />
              Starting Seeker camera…
            </div>
          )}
          {status === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 p-5 text-center text-xs text-[#FCA5A5]">
              <p>{errorMsg}</p>
            </div>
          )}
        </div>

        <p className="mt-3 text-center text-[11px] text-[#B4BAD9]">
          Point at a Solana wallet QR code or Solana Pay request.
        </p>
      </div>
    </div>
  );
}

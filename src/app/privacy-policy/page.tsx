import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy — Seeker Weather",
  description: "How Seeker Weather handles wallet addresses, market data, and device alerts.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-sm leading-relaxed text-white/90">
      <div className="mb-8 flex items-center justify-between border-b border-white/15 pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-300">
            Seeker Weather
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-white">Privacy Policy</h1>
        </div>
        <Link
          href="/"
          className="rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-white/20"
        >
          Back to app
        </Link>
      </div>

      <p className="mb-6 text-xs text-white/60">Last updated: December 7, 2026</p>

      <section className="space-y-4">
        <h2 className="text-base font-semibold text-white">1. Non-Custodial by Design</h2>
        <p>
          Seeker Weather never sees, requests, or stores your recovery phrase or private keys.
          Wallet connections and transaction approvals are handled exclusively by your wallet app
          through Seeker Connect and Mobile Wallet Adapter (MWA).
        </p>

        <h2 className="pt-2 text-base font-semibold text-white">2. Data We Process</h2>
        <ul className="list-disc space-y-2 pl-5 text-white/85">
          <li>
            <strong>Public wallet address:</strong> Used strictly to read public Solana on-chain
            balances, tokens, staking accounts, collectibles, .skr domains, and Seeker Genesis
            Token (SGT) ownership.
          </li>
          <li>
            <strong>Market &amp; token data:</strong> Prices, 24h/7d trends, token metadata, and
            Swap Guard checks are fetched from third-party data providers such as CoinGecko and
            Solana RPC endpoints via our server relay.
          </li>
          <li>
            <strong>Weather alerts (optional):</strong> If you enable notifications in the Android
            app, your alert thresholds and public wallet address are stored locally on your device
            to poll alert updates.
          </li>
          <li>
            <strong>Camera (optional):</strong> Used solely on-device when you open the QR code
            scanner to read a Solana address or payment request. No images or video are uploaded.
          </li>
        </ul>

        <h2 className="pt-2 text-base font-semibold text-white">3. No Tracking or Ad Sales</h2>
        <p>
          We do not sell personal data, run third-party advertising SDKs, or build cross-app
          tracking profiles. Standard server logs may temporarily record technical request metadata
          (such as IP address and error codes) to protect API rate limits and reliability.
        </p>

        <h2 className="pt-2 text-base font-semibold text-white">4. Contact</h2>
        <p>
          For privacy questions or removal requests, reach out via our official X account{" "}
          <span className="font-mono text-sky-300">@SolanaChetis</span> or through the Solana dApp
          Store publisher contact.
        </p>
      </section>
    </main>
  );
}

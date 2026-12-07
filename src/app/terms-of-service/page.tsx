import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service — Seeker Weather",
  description: "Terms of use for Seeker Weather on Solana.",
};

export default function TermsOfServicePage() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-10 text-sm leading-relaxed text-white/90">
      <div className="mb-8 flex items-center justify-between border-b border-white/15 pb-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-sky-300">
            Seeker Weather
          </p>
          <h1 className="mt-1 text-2xl font-semibold text-white">Terms of Service</h1>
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
        <h2 className="text-base font-semibold text-white">1. Acceptance of Terms</h2>
        <p>
          By using Seeker Weather (web app or Android Web Shell), you agree to these Terms of
          Service. If you do not agree, do not use the application.
        </p>

        <h2 className="pt-2 text-base font-semibold text-white">
          2. Informational Use Only — No Financial Advice
        </h2>
        <p>
          Market weather indicators, price charts, token audits, Swap Guard warnings, and AI
          assistant summaries are provided strictly for informational purposes. Nothing in Seeker
          Weather constitutes financial, investment, tax, or legal advice.
        </p>

        <h2 className="pt-2 text-base font-semibold text-white">
          3. Non-Custodial Wallet Responsibility
        </h2>
        <p>
          Seeker Weather is an interface to the public Solana blockchain and third-party market
          data APIs. You remain solely responsible for reviewing and approving every transaction in
          your wallet via Seeker Connect or Mobile Wallet Adapter. Blockchain transactions are
          irreversible once confirmed.
        </p>

        <h2 className="pt-2 text-base font-semibold text-white">4. Third-Party Services</h2>
        <p>
          Market data, token quotes, swap routes, and RPC nodes are supplied by independent
          third-party providers (including CoinGecko and Solana RPC infrastructure). Availability,
          latency, and accuracy depend on those providers and on Solana network conditions.
        </p>

        <h2 className="pt-2 text-base font-semibold text-white">5. No Warranty</h2>
        <p>
          The application is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo; without
          warranties of any kind. To the maximum extent permitted by law, the publisher is not
          liable for losses arising from market volatility, smart-contract risks, or network
          outages.
        </p>
      </section>
    </main>
  );
}

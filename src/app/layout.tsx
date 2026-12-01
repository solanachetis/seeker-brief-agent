import type { Metadata } from "next";
import "./globals.css";
import { SolanaWalletProvider } from "@/components/SolanaWalletProvider";

export const metadata: Metadata = {
  title: "Seeker Brief Agent — Solana Long-Tail Morning Brief",
  description:
    "AI portfolio & long-tail market briefing agent for Solana Seeker wallets, powered by live CoinGecko Pro Analyst API data and Gemini 3.8 Flash.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0D0E10] text-[#F3F4F6] antialiased">
        <SolanaWalletProvider>{children}</SolanaWalletProvider>
      </body>
    </html>
  );
}

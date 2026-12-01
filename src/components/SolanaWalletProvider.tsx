"use client";

import React, { useMemo } from "react";
import "@solana/wallet-adapter-react-ui/styles.css";
import {
  ConnectionProvider,
  WalletProvider,
} from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import {
  SeekerConnectWalletName,
  registerSeekerConnect,
} from "@solana-mobile/seeker-connect-wallet-standard";

const SEEKER_REG_KEY = "__seeker_brief_seeker_connect__";

function ensureSeekerConnectRegistered() {
  if (typeof window === "undefined") return;
  const win = window as unknown as Record<string, unknown>;
  if (win[SEEKER_REG_KEY]) return;

  try {
    win[SEEKER_REG_KEY] = registerSeekerConnect({
      identity: {
        name: "Seeker Brief Agent",
        uri: window.location.origin,
      },
      relayDomain: "relay.solanamobile.com",
      chain: "solana:mainnet",
    });
  } catch {
    // Best-effort registration
  }
}

ensureSeekerConnectRegistered();

export { SeekerConnectWalletName };

export function SolanaWalletProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  // Read-only connection endpoint (wallet connection only reads publicKey; all balances come from CoinGecko API).
  const endpoint = "https://api.mainnet-beta.solana.com";
  const wallets = useMemo(() => [], []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect={false}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

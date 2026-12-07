"use client";

import React, { useCallback, useEffect, useMemo } from "react";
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
import { isWalletCancel } from "@/lib/seekerShell";

const SEEKER_REG_KEY = "__seeker_brief_seeker_connect__";

function ensureSeekerConnectRegistered() {
  if (typeof window === "undefined") return;
  const win = window as unknown as Record<string, unknown>;
  if (win[SEEKER_REG_KEY]) return;

  try {
    win[SEEKER_REG_KEY] = registerSeekerConnect({
      identity: {
        name: "Seeker Weather",
        uri: window.location.origin,
        icon: "/icon.svg",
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
  // All wallet RPC traffic goes through our server relay (/api/rpc) so the
  // dedicated RPC key never reaches the browser.
  const endpoint = useMemo(
    () =>
      typeof window !== "undefined"
        ? `${window.location.origin}/api/rpc`
        : "https://api.mainnet-beta.solana.com",
    []
  );
  const wallets = useMemo(() => [], []);

  useEffect(() => {
    ensureSeekerConnectRegistered();
  }, []);

  const handleWalletError = useCallback((err: Error) => {
    if (isWalletCancel(err)) {
      return;
    }
    console.warn("[Seeker Brief Wallet]", err?.name, err?.message);
  }, []);

  return (
    <ConnectionProvider endpoint={endpoint}>
      <WalletProvider wallets={wallets} autoConnect onError={handleWalletError}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

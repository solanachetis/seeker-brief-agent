import { Connection, PublicKey } from "@solana/web3.js";
import { TldParser } from "@onsol/tldparser";

export interface ResolvedIdentity {
  input: string;
  address: string;
  domain: string | null;
  resolutionSource: "direct" | "alldomains-mainnet";
}

export function isValidSolanaAddress(value: string): boolean {
  try {
    const pk = new PublicKey(value.trim());
    return PublicKey.isOnCurve(pk.toBytes()) || pk.toBase58() === value.trim();
  } catch {
    return false;
  }
}

export async function resolveSolanaInput(rawInput: string): Promise<ResolvedIdentity> {
  const input = rawInput.trim();
  if (!input) {
    throw new Error("Please provide a Solana wallet address or .skr domain.");
  }

  if (isValidSolanaAddress(input)) {
    return {
      input,
      address: new PublicKey(input).toBase58(),
      domain: null,
      resolutionSource: "direct",
    };
  }

  const normalized = input.toLowerCase();
  if (!/^[a-z0-9-]{1,64}\.[a-z0-9]{2,16}$/.test(normalized)) {
    throw new Error(
      "Invalid Solana address. Paste a base58 address or a .skr domain (e.g. name.skr)."
    );
  }

  // .skr Seeker ID domains live exclusively on Solana Mainnet (AllDomains ANS).
  const rpcUrl =
    process.env.SOLANA_RPC_URL?.trim() || "https://api.mainnet-beta.solana.com";
  const connection = new Connection(rpcUrl, "confirmed");
  const parser = new TldParser(connection);

  try {
    const owner = await parser.getOwnerFromDomainTld(normalized);
    if (!owner) {
      throw new Error(`Domain "${normalized}" was not found on Solana Mainnet.`);
    }
    const address = typeof owner === "string" ? owner : owner.toBase58();
    return {
      input,
      address,
      domain: normalized,
      resolutionSource: "alldomains-mainnet",
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes("was not found")) {
      throw err;
    }
    throw new Error(
      `Unable to resolve domain "${normalized}" on Solana Mainnet.`
    );
  }
}

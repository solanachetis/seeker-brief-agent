import { Connection, PublicKey } from "@solana/web3.js";
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token";
import { TldParser } from "@onsol/tldparser";
import { getSolanaRpcUrl } from "./solanaRpc";

/** Official Seeker Genesis Token (SGT) Token-2022 group address on Solana Mainnet. */
export const SGT_GROUP_ADDRESS = "GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te";

export interface ResolvedIdentity {
  input: string;
  address: string;
  domain: string | null;
  resolutionSource: "direct" | "alldomains-mainnet";
  hasSgt?: boolean;
  sgtMint?: string | null;
}

export interface SeekerIdentityProfile {
  hasSgt: boolean;
  sgtMint: string | null;
  skrDomain: string | null;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

type ParsedTokenInfo = {
  mint?: string;
  tokenAmount?: { amount?: string; decimals?: number };
};

type ParsedMintExtension = {
  extension?: string;
  state?: { group?: string };
};

/**
 * Verifies Seeker Genesis Token (SGT) ownership via Token-2022 group membership
 * and reverse-resolves any .skr Seeker ID domain on Solana Mainnet.
 * Non-fatal: always returns a safe fallback if RPC is slow or rate-limited.
 */
export async function verifySeekerIdentity(
  address: string,
  knownDomain?: string | null
): Promise<SeekerIdentityProfile> {
  const fallback: SeekerIdentityProfile = {
    hasSgt: false,
    sgtMint: null,
    skrDomain: knownDomain && knownDomain.endsWith(".skr") ? knownDomain : null,
  };

  let ownerPk: PublicKey;
  try {
    ownerPk = new PublicKey(address);
  } catch {
    return fallback;
  }

  const connection = new Connection(getSolanaRpcUrl(), "confirmed");

  const sgtTask = withTimeout(
    (async (): Promise<{ hasSgt: boolean; sgtMint: string | null }> => {
      try {
        const res = await connection.getParsedTokenAccountsByOwner(ownerPk, {
          programId: TOKEN_2022_PROGRAM_ID,
        });
        const candidateMints: string[] = [];
        for (const acc of res.value) {
          const info = (acc.account.data as { parsed?: { info?: ParsedTokenInfo } })
            .parsed?.info;
          if (
            info?.mint &&
            info.tokenAmount?.amount === "1" &&
            info.tokenAmount?.decimals === 0
          ) {
            candidateMints.push(info.mint);
          }
        }
        if (candidateMints.length === 0) return { hasSgt: false, sgtMint: null };

        // Inspect up to 12 Token-2022 NFT mints for the official SGT group extension.
        const mintInfos = await Promise.all(
          candidateMints.slice(0, 12).map((mint) =>
            connection
              .getParsedAccountInfo(new PublicKey(mint), "confirmed")
              .then((r) => ({ mint, value: r.value }))
              .catch(() => ({ mint, value: null }))
          )
        );
        for (const item of mintInfos) {
          const parsed = (
            item.value?.data as {
              parsed?: { info?: { extensions?: ParsedMintExtension[] } };
            } | null
          )?.parsed;
          const exts = parsed?.info?.extensions;
          if (!Array.isArray(exts)) continue;
          const match = exts.find(
            (e) =>
              e.extension === "tokenGroupMember" &&
              e.state?.group === SGT_GROUP_ADDRESS
          );
          if (match) {
            return { hasSgt: true, sgtMint: item.mint };
          }
        }
        return { hasSgt: false, sgtMint: null };
      } catch {
        return { hasSgt: false, sgtMint: null };
      }
    })(),
    4_500,
    { hasSgt: false, sgtMint: null }
  );

  const skrTask = fallback.skrDomain
    ? Promise.resolve(fallback.skrDomain)
    : withTimeout(
        (async (): Promise<string | null> => {
          try {
            const parser = new TldParser(connection);
            const domains = await parser.getParsedAllUserDomainsFromTld(ownerPk, "skr");
            if (Array.isArray(domains) && domains.length > 0) {
              const first = domains[0] as { domain?: string };
              if (first?.domain) {
                return first.domain.endsWith(".skr")
                  ? first.domain
                  : `${first.domain}.skr`;
              }
            }
            return null;
          } catch {
            return null;
          }
        })(),
        4_000,
        null
      );

  const [sgt, skrDomain] = await Promise.all([sgtTask, skrTask]);
  return {
    hasSgt: sgt.hasSgt,
    sgtMint: sgt.sgtMint,
    skrDomain,
  };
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
  const rpcUrl = getSolanaRpcUrl();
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

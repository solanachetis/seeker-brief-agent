import { NextRequest, NextResponse } from "next/server";
import { resolveSolanaInput } from "@/lib/solanaIdentity";
import { gatherMarketSnapshot } from "@/lib/coingecko";
import { generateMorningBrief } from "@/lib/briefAgent";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      wallet?: string;
      lang?: string;
    };
    const rawWallet = (body.wallet || "").trim();
    const lang: "fr" | "en" = body.lang === "fr" ? "fr" : "en";

    const identity = await resolveSolanaInput(rawWallet);
    const snapshot = await gatherMarketSnapshot(identity.address);
    const brief = await generateMorningBrief(identity, snapshot, lang);

    return NextResponse.json(
      { identity, snapshot, brief },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate morning brief.";
    const status = message.includes("COINGECKO_API_KEY") ? 500 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

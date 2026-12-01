import { NextRequest, NextResponse } from "next/server";
import { auditSolanaToken } from "@/lib/tokenAudit";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      mint?: string;
      coingeckoCoinId?: string | null;
    };
    const mint = (body.mint || "").trim();
    if (!mint) {
      return NextResponse.json(
        { error: "Token mint address is required." },
        { status: 400 }
      );
    }

    const audit = await auditSolanaToken(mint, body.coingeckoCoinId);
    return NextResponse.json(audit, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to audit Solana token.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

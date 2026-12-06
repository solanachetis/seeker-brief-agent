# Seeker Brief Agent — Solana Seeker Weather Wallet

**Long Tail: A Solana Hackathon (CoinGecko API × Superteam) — Seeker Mobile Apps & AI Agents**

- **Live Demo**: https://seeker-brief-agent.meme-war-server.workers.dev
- **Solana Seeker Android APK**: `android-webshell/build/SeekerBrief.apk` (`app.seekerbrief.wallet`)

**Seeker Brief Agent** is a Solana Seeker mobile wallet companion and verifiable AI morning brief agent. It greets users with a live **Solana Weather** forecast (adaptive Clear / Storm / Night sky + 24h SOL curve + wallet momentum), lets them **Send** (with `.skr` resolution & **Seeker Camera QR Scanner**), **Receive**, and **Swap** via Jupiter V2 protected by **Swap Guard** (pre-swap CoinGecko Pro GT Score & whale concentration audit), while verifying **Seeker Genesis Token (SGT)** ownership on-chain.

> **Data by Coingecko API** — All market, onchain wallet, PnL, 24h curve, news, insights, and Solana DEX pool data are fetched live from the CoinGecko Pro API (Analyst plan), with a **"Show API"** verification drawer citing every endpoint called.

---

## Features

- **Dynamic Solana Weather UI**: Adaptive sky theme (`Clear` / `Storm` / `Night`), live **SOL 24h SVG curve**, 24h wallet momentum bars, and one-tap alert/news/token tiles.
- **In-App Seeker Wallet (Send, Receive, Swap)**:
  - Connects via **Seeker Connect / Mobile Wallet Adapter (MWA 2.0)** — never touches private keys.
  - **Swap Guard (CoinGecko Pro)**: Automatically audits non-core output tokens before Jupiter V2 swaps (GT Score, Top-5 whale concentration, price impact) with explicit confirmation on high-risk long-tail tokens.
  - **Camera QR Scanner**: Scan Solana wallet QR codes and `solana:` Solana Pay URIs directly with the Seeker camera (`BarcodeDetector` + Android WebView `CAMERA` runtime permission).
- **Seeker Identity (SGT + `.skr`)**: Verifies **Seeker Genesis Token (SGT)** Token-2022 group membership (`GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`) and resolves `.skr` Seeker ID domains forward & reverse on Solana Mainnet via AllDomains (`@onsol/tldparser`).
- **Core vs Long-Tail & Liquidity Risk Audit**: Splits holdings into **Core Solana**, **Liquid Long-Tail**, and **Thin-Liquidity Risk** (`< $5,000` onchain DEX reserve).
- **13-Endpoint Live CoinGecko Analyst Pipeline** (9 for the brief & weather, 4 for the token audit & Swap Guard):
  1. `GET /onchain/wallets/{address}/balances?networks=solana`
  2. `GET /onchain/wallets/{address}/pnl?networks=solana`
  3. `GET /news?page=1`
  4. `GET /insights?page=1`
  5. `GET /search/trending`
  6. `GET /coins/top_gainers_losers?vs_currency=usd&duration=24h&top_coins=300`
  7. `GET /onchain/networks/solana/trending_pools?include=base_token`
  8. `GET /coins/markets?vs_currency=usd&category=tokenized-stock` (Tokenized Stocks & RWA Pulse)
  9. `GET /coins/solana/market_chart?vs_currency=usd&days=1` (SOL 24h Weather Curve)
  10. `GET /onchain/networks/solana/tokens/{address}/info`
  11. `GET /onchain/networks/solana/tokens/{address}/top_holders?holders=10`
  12. `GET /onchain/networks/solana/tokens/{address}/top_traders?traders=5`
  13. `GET /coins/{id}/market_chart?vs_currency=usd&days=7`
- **1-Click Long-Tail Token Audit Drawer**: Click any holding to inspect whale concentration (Top 5 & Top 10), smart-money top traders PnL, GT Score, and a 7-day price sparkline.
- **Interactive Tool-Calling Agent Chat**: Ask follow-up questions about risk, trending Solana DEX pools, or any specific token in the wallet to trigger live CoinGecko audit tool calls with cited endpoints.
- **Grounded AI Synthesis**: Uses Gemini (`gemini-3.8-flash`) when `GEMINI_API_KEY` is provided, with an automatic deterministic analyst fallback so the app works out-of-the-box with zero hallucinations.
- **"Show API" Verification Mode**: Displays every live endpoint called, HTTP status, latency, and record count alongside each signal.

---

## Local Setup

```bash
npm install
cp .env.example .env.local
# Add your COINGECKO_API_KEY (and optional GEMINI_API_KEY) to .env.local
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Deploy to Cloudflare Workers

```bash
npx wrangler secret put COINGECKO_API_KEY
# Optional:
npx wrangler secret put GEMINI_API_KEY
# Recommended: dedicated Solana RPC (e.g. Helius). The public mainnet RPC
# returns 403 to Cloudflare Workers for getProgramAccounts, so native
# staking and .skr resolution need a dedicated endpoint in production.
npx wrangler secret put SOLANA_RPC_URL
npm run cf:deploy
```

> **Security**: Never commit `.env.local` or expose `COINGECKO_API_KEY` in client-side (`NEXT_PUBLIC_*`) variables.

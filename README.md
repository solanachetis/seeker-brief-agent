# Seeker Brief Agent

**Long Tail: A Solana Hackathon (CoinGecko API × Superteam) — AI Agents Track**

- **Live Demo**: https://seeker-brief-agent.meme-war-server.workers.dev

**Seeker Brief Agent** is a transparent, verifiable Solana & long-tail morning brief agent designed for **Solana Seeker** users. Paste any Solana wallet address or `.skr` Seeker ID domain and the agent scans onchain holdings, checks DEX liquidity risk, cross-references live CoinGecko news, analyst insights, and trending Solana DEX pools, and outputs a bilingual (**EN / FR**) briefing where **every signal cites the exact CoinGecko API call behind it**.

> **Data by Coingecko API** — All market, onchain wallet, PnL, news, insights, and Solana DEX pool data are fetched live from the CoinGecko Pro API (Analyst plan).

---

## Features

- **Solana Wallet & `.skr` Seeker ID Resolution**: Accepts base58 addresses or `.skr` domains resolved directly on Solana Mainnet via AllDomains (`@onsol/tldparser`).
- **Core vs Long-Tail & Liquidity Risk Audit**: Splits holdings into **Core Solana**, **Liquid Long-Tail**, and **Thin-Liquidity Risk** (`< $5,000` onchain DEX reserve) so users aren't misled by spoofed airdrop dust.
- **7-Endpoint Live CoinGecko Analyst Pipeline**:
  1. `GET /onchain/wallets/{address}/balances?networks=solana`
  2. `GET /onchain/wallets/{address}/pnl?networks=solana`
  3. `GET /news?page=1`
  4. `GET /insights?page=1`
  5. `GET /search/trending`
  6. `GET /coins/top_gainers_losers?vs_currency=usd&duration=24h&top_coins=300`
  7. `GET /onchain/networks/solana/trending_pools?include=base_token`
- **Grounded AI Synthesis**: Uses Gemini (`gemini-2.5-flash`) when `GEMINI_API_KEY` is provided, with an automatic deterministic analyst fallback so the app works out-of-the-box with zero hallucinations.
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
npm run cf:deploy
```

> **Security**: Never commit `.env.local` or expose `COINGECKO_API_KEY` in client-side (`NEXT_PUBLIC_*`) variables.

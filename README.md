# Seeker Weather — the Solana wallet that tells you the weather

**Long Tail: A Solana Hackathon (CoinGecko API × Superteam) — Track: Seeker Mobile Apps**

> **Data by Coingecko API** — every price, wallet balance, PnL, chart, news item and DEX pool in the app comes live from the CoinGecko Pro API.

- **Live demo (web):** https://seeker-brief-agent.meme-war-server.workers.dev
- **Android APK for the Solana Seeker:** see the [latest GitHub Release](https://github.com/solanachetis/seeker-brief-agent/releases/latest) (`app.seekerbrief.wallet`)
- **Demo video (≤ 3 min):** _coming soon_

| Wallet | News | Assistant |
|---|---|---|
| ![Wallet](docs/screenshots/wallet.png) | ![News](docs/screenshots/news.png) | ![Assistant](docs/screenshots/assistant.png) |

---

## Why

Most people open their wallet and see a list of numbers. Seeker Weather opens on a forecast instead:
is the Solana market **clear, stormy or quiet tonight**, how did **my** wallet move in the last 24 hours,
and is the token I am about to swap into **safe or a whale trap**? It is built for the Solana Seeker, one-handed, in three tabs.

## What it does

**Wallet tab**
- **Solana Weather:** a sky that changes with the market (Clear / Storm / Night), the live SOL 24h curve and your wallet's 24h momentum.
- **Send, Receive, Swap, Scan** — four round buttons on the wallet card.
  - Connects with **Mobile Wallet Adapter 2.0 / Seeker Connect**: the app never sees a private key.
  - **Send** accepts a Solana address or a **`.skr` Seeker ID**, typed or scanned.
  - **Smart Scan** with the Seeker camera: the app checks on-chain what the QR code points to. A wallet, a `.skr` name or a `solana:` Solana Pay link opens **Send**, already filled in. A **token mint** (SPL Token or Token-2022) opens its **CoinGecko audit** straight away, with a **Swap this token** button. Token accounts are told apart from mints, so scanning someone's deposit address still opens Send.
  - **Swap** goes through Jupiter, protected by **Swap Guard**: before swapping into a long-tail token, the app checks its CoinGecko GT Score, top-holder concentration and price impact. A risky token, or one CoinGecko has no data on, is never shown as safe: the user must tick an explicit confirmation, and the Swap button stays locked while the check is running.
  - **Feels native:** short vibrations when a QR code is read, when Swap Guard raises an alert and when a transfer or swap is confirmed; sheets slide up from the bottom (no animation when the phone asks for reduced motion).
- **Seeker identity:** verifies the **Seeker Genesis Token** (Token-2022 group `GT22s89nU4iWFkNXj1Bw6uYhJJWDRPpShHt4Bk8f99Te`) and shows your `.skr` name.
- **Holdings sorted by risk:** Core Solana, liquid long-tail, and thin-liquidity tokens (less than $5,000 of on-chain DEX liquidity). Tap any token for its audit: top-5/top-10 holders, top traders' PnL, GT Score, 7-day chart.

**News tab** — CoinGecko news and insights ranked for your wallet & Solana, plus an *Explore more* drawer for trending Solana DEX pools, tokenized stocks & RWA, and wallet lookup.

**Assistant tab** — ask in plain words ("Are my tokens safe today?", "What's trending on Solana right now?"). The assistant calls the CoinGecko tools live and cites every endpoint it used. With a `GEMINI_API_KEY` it writes with Gemini; without one, a built-in rule-based analyst answers, so the app works out of the box.

**Show API** (footer) — lists every endpoint called, with HTTP status, latency and number of records, so judges can check that nothing is made up.

## CoinGecko API — 13 endpoints

| # | Endpoint | Used for |
|---|---|---|
| 1 | `/onchain/wallets/{address}/balances?networks=solana` | wallet holdings |
| 2 | `/onchain/wallets/{address}/pnl?networks=solana` | wallet PnL and momentum |
| 3 | `/news` | News tab |
| 4 | `/insights` | News tab |
| 5 | `/search/trending` | trending coins |
| 6 | `/coins/top_gainers_losers` | gainers / losers |
| 7 | `/onchain/networks/solana/trending_pools` | trending Solana pools |
| 8 | `/coins/markets?category=tokenized-stock` | tokenized stocks & RWA |
| 9 | `/coins/solana/market_chart?days=1` | SOL 24h weather curve |
| 10 | `/onchain/networks/solana/tokens/{address}/info` | token audit, Swap Guard (GT Score) |
| 11 | `/onchain/networks/solana/tokens/{address}/top_holders` | whale concentration |
| 12 | `/onchain/networks/solana/tokens/{address}/top_traders` | smart-money PnL |
| 13 | `/coins/{id}/market_chart?days=7` | 7-day token chart |

## Built with

Next.js on **Cloudflare Workers** (OpenNext) · `@solana/web3.js` + Mobile Wallet Adapter · Jupiter swap API · AllDomains (`@onsol/tldparser`) for `.skr` · CoinGecko Pro API · optional Gemini for the assistant · a small Android WebView shell (`android-webshell/`, v1.0.0) with camera and vibration permissions and verified App Links.

**Tested:** `npm test` runs 47 unit tests (no network) on the parts that move money, rank news, format answers, or judge risk: amount conversions and the SOL fee reserve, signature encoding, QR / Solana Pay parsing, mint vs token-account detection, address shortening, and every Swap Guard level with its exact thresholds.

**Security:** the CoinGecko key and the Solana RPC URL stay on the server (Cloudflare secrets); the browser only talks to the app's own `/api/*` routes. The RPC relay has a 10-second timeout and hides secret URLs from logs. No private key ever leaves the user's wallet.

## Run it yourself

```bash
npm install
cp .env.example .env.local   # add COINGECKO_API_KEY (GEMINI_API_KEY, SOLANA_RPC_URL optional)
npm run dev                  # http://localhost:3000
npm test                     # 47 unit tests, no network needed
```

Deploy to Cloudflare Workers:

```bash
npx wrangler secret put COINGECKO_API_KEY
npx wrangler secret put SOLANA_RPC_URL     # recommended: dedicated RPC such as Helius
npx wrangler secret put GEMINI_API_KEY     # optional
npm run cf:deploy
```

Never commit `.env.local`, and never put the CoinGecko key in a `NEXT_PUBLIC_*` variable.

## License

MIT © 2026 SolanaChetis

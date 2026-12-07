# Seeker Weather — Solana dApp Store 2.0 Listing Copy

> Ready to copy-paste into the **Solana Mobile Publisher Portal** (`app.seekerbrief.wallet`).
> Compliant with Solana dApp Store 2.0 guidelines (uses **Seeker Connect / Mobile Wallet Adapter**, zero mention of Seed Vault SDK, includes CoinGecko API attribution).

---

## App Name
`Seeker Weather`

## Package Name
`app.seekerbrief.wallet`

## Version
`1.0.0` (`versionCode: 2`)

## Category
`Finance` / `Wallets & Portfolio`

## Short Description (≤ 80 chars)
`A weather-simple Solana Seeker wallet with live CoinGecko Swap Guard & QR scan.`

## Full Description

**Seeker Weather** makes Solana as simple as checking the weather.

Instead of overwhelming charts and jargon, Seeker Weather greets you with a live **Solana Weather forecast** (Clear skies, Stormy, or Calm night) alongside a real-time 24-hour SOL curve and a plain-English summary of how your wallet is doing today.

### Built for Solana Seeker
- **One-Tap Non-Custodial Connection**: Connects securely via **Seeker Connect / Mobile Wallet Adapter (MWA 2.0)** on Solana Mainnet. Seeker Weather never accesses or stores your private keys.
- **Send, Receive, Swap & Smart Scan**: Four clean actions right on the home screen — send SOL, SPL, or Token-2022 assets to any Solana address or **`.skr` Seeker ID**, share your QR code, or swap via Jupiter.
- **Smart QR Scanner (Seeker Camera)**: Point your camera at a wallet or Solana Pay QR code to pre-fill a transfer — or scan any SPL / Token-2022 **token mint QR** to open an instant **CoinGecko Pro audit** with a one-tap **Swap this token** button.
- **Swap Guard (Powered by CoinGecko Pro API)**: Before you sign a swap into any long-tail token, Seeker Weather checks its CoinGecko GT Score, top-5 holder concentration, and price impact — flagging high-risk or unverified tokens with an explicit confirmation step.
- **Seeker Identity**: Verifies your on-chain **Seeker Genesis Token (SGT)** (Token-2022) and resolves your **`.skr`** domain on Solana Mainnet.
- **News & Plain-English Assistant**: Stay on top of Solana headlines tailored to your holdings, or ask the built-in Assistant simple questions about your portfolio and trending Solana tokens.
- **Native Seeker Feel**: Haptic feedback on QR scans, risk alerts, and confirmed transactions, with smooth mobile bottom sheets.

*Market, wallet, PnL, and on-chain DEX data by CoinGecko API. Seeker Weather provides informational market analytics only and does not offer financial advice.*

---

## What's New (`v1.0.0`)
- Initial Solana Seeker release of Seeker Weather (`v1.0.0`).
- Live dynamic Solana Weather sky + 24h SOL curve.
- Send (with `.skr` resolution), Receive QR, Jupiter Swap with CoinGecko Pro **Swap Guard**, and Smart QR Scanner (Wallet & Token Mint detection).
- On-chain Seeker Genesis Token (SGT) & `.skr` identity verification, haptic feedback, and verified App Links.

---

## Assets Checklist
- [x] `icon-512x512.png` (512×512 PNG — Option A Wallet & Sun)
- [x] `banner-1200x600.png` (1200×600 PNG — Store Feature Graphic)
- [ ] 4 phone screenshots from Solana Seeker (`wallet.png`, `swap-guard.png`, `news.png`, `assistant.png`)
- [ ] Public HTTPS `/privacy` and `/terms` URLs
- [x] Signed Release APK (`android-webshell/build/SeekerBrief.apk`) + `/.well-known/assetlinks.json`

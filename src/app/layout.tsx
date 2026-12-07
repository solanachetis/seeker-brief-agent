import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { SolanaWalletProvider } from "@/components/SolanaWalletProvider";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#0D1333",
};

export const metadata: Metadata = {
  title: "Seeker Weather — Solana Seeker Wallet",
  description:
    "A simple, weather-inspired Solana Seeker wallet with live CoinGecko Pro Swap Guard, SGT & .skr identity, and AI assistant.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icon-512.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Seeker Weather",
  },
};

const RELOAD_ON_STALE_FILES = `(function(){
  function stale(){
    try {
      var last = Number(sessionStorage.getItem("sw.staleReload") || 0);
      if (Date.now() - last < 30000) return;
      sessionStorage.setItem("sw.staleReload", String(Date.now()));
    } catch (e) {}
    location.reload();
  }
  window.addEventListener("error", function(e){
    var t = e && e.target;
    if (t && t.tagName === "SCRIPT" && String(t.src).indexOf("/_next/") !== -1) stale();
    else if (e && e.message && /ChunkLoadError|Loading chunk/.test(e.message)) stale();
  }, true);
  window.addEventListener("unhandledrejection", function(e){
    var r = e && e.reason;
    if (r && (r.name === "ChunkLoadError" || /Loading chunk/.test(String(r.message)))) stale();
  });
})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <head>
        {/* After an update, a phone may still hold the old page that points to
            files that no longer exist. Reload once instead of showing an error. */}
        <script dangerouslySetInnerHTML={{ __html: RELOAD_ON_STALE_FILES }} />
      </head>
      <body className="min-h-screen bg-[#0D1333] text-white antialiased">
        <SolanaWalletProvider>{children}</SolanaWalletProvider>
      </body>
    </html>
  );
}

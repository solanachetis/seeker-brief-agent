import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SOL_NATIVE_PLACEHOLDER as SOL } from "@/lib/coreAssets";
import {
  fmtAmount,
  fmtDayChange,
  fmtPrice,
  fmtPriceShort,
  moodFor,
  newsMood,
  timeAgo,
  range24hFor,
  solanaTemperatures,
  walletDayChange,
} from "@/lib/weatherUi";

describe("Weather moods", () => {
  it("maps 24h changes to weather", () => {
    assert.equal(moodFor(162), "hot");
    assert.equal(moodFor(4.8), "sunny");
    assert.equal(moodFor(0), "fair");
    assert.equal(moodFor(-2.4), "cloudy");
    assert.equal(moodFor(-5), "rainy");
    assert.equal(moodFor(-53), "stormy");
    assert.equal(moodFor(null), "unknown");
  });

  it("reads news headlines as sun, cloud or storm", () => {
    assert.equal(newsMood("Bitcoin Price Rebounds Above $47,000"), "sunny");
    assert.equal(newsMood("Bitcoin Short-Term Holders Continue Selling at a Loss"), "stormy");
    assert.equal(newsMood("Protocol hacked for $12M"), "stormy");
    assert.equal(newsMood("Critical vulnerability found in a Solana wallet library"), "stormy");
    assert.equal(newsMood("Security risk sparks $40M outflow from lending protocol"), "stormy");
    assert.equal(newsMood("Exchange suspends withdrawals after security incident"), "stormy");
    assert.equal(newsMood("Pool drained, funds stolen"), "stormy");
    assert.equal(newsMood("Goldman Sachs sees S&P 500 earnings below consensus"), "cloudy");
  });

  it("says how old a news item is", () => {
    const now = Date.parse("2026-12-07T12:00:00Z");
    assert.equal(timeAgo("2026-12-07T11:59:40Z", now), "just now");
    assert.equal(timeAgo("2026-12-07T11:48:00Z", now), "12m ago");
    assert.equal(timeAgo("2026-12-07T10:00:00Z", now), "2h ago");
    assert.equal(timeAgo("2026-12-04T11:00:00Z", now), "3d ago");
    assert.equal(timeAgo("not a date", now), "");
    assert.equal(timeAgo("2026-12-07T13:00:00Z", now), "");
  });
});

describe("Token 24h range", () => {
  it("uses the real SOL curve low and high", () => {
    const r = range24hFor({ address: SOL, priceUsd: 62, change24hPct: 8.6 }, [54.45, 60, 62.87]);
    assert.ok(r);
    assert.equal(r.low, 54.45);
    assert.equal(r.high, 62.87);
    assert.equal(r.exact, true);
    assert.ok(r.position > 0.85 && r.position < 0.95);
  });

  it("never gives the SOL curve to a fake token called SOL", () => {
    const r = range24hFor({ address: "FakeSoL1111111111111111111111111111111111111", priceUsd: 0.000001, change24hPct: 0 }, [54, 62]);
    assert.ok(r);
    assert.equal(r.exact, false);
    assert.ok(r.high < 1);
  });

  it("uses price 24h ago and now for other tokens", () => {
    const up = range24hFor({ address: "JUP", priceUsd: 1.1, change24hPct: 10 }, []);
    assert.ok(up);
    assert.equal(up.low.toFixed(2), "1.00");
    assert.equal(up.high, 1.1);
    assert.equal(up.position, 1);
    assert.equal(up.exact, false);
    const down = range24hFor({ address: "BONK", priceUsd: 0.9, change24hPct: -10 }, []);
    assert.ok(down);
    assert.equal(down.position, 0);
  });

  it("gives no range without a price or a change", () => {
    assert.equal(range24hFor({ address: "X", priceUsd: 0, change24hPct: 5 }, []), null);
    assert.equal(range24hFor({ address: "X", priceUsd: 2, change24hPct: null }, []), null);
  });

  it("writes prices and amounts short enough for a phone row", () => {
    assert.equal(fmtPriceShort(62.78), "$62.78");
    assert.equal(fmtPriceShort(133.2), "$133");
    assert.equal(fmtPriceShort(0.5), "$0.5");
    assert.equal(fmtPriceShort(0.0123), "$0.012");
    assert.equal(fmtPriceShort(0.00000123), "$0.0₅12");
    assert.equal(fmtPriceShort(0.0000999), "$0.0₄99");
    assert.equal(fmtAmount(6.4213), "6.42");
    assert.equal(fmtAmount(1700), "1.7K");
    assert.equal(fmtAmount(202047500), "202.0M");
    assert.equal(fmtAmount(4_761_000_000), "4.8B");
  });

  it("formats small and large prices without scientific notation", () => {
    assert.equal(fmtPrice(151.4), "$151");
    assert.equal(fmtPrice(62.11), "$62.11");
    assert.equal(fmtPrice(0.5), "$0.50");
    assert.equal(fmtPrice(0.0123), "$0.0123");
    assert.equal(fmtPrice(0.00000123), "$0.00000123");
    assert.equal(fmtPrice(107055), "$107,055");
  });
});

describe("Solana temperatures", () => {
  it("puts SOL first, then pool tokens hottest first, without duplicates", () => {
    const t = solanaTemperatures(8.6, [
      { name: "FEPE / SOL", change24hPct: -53.24 },
      { name: "Blep / SOL", change24hPct: 162.87 },
      { name: "SOL / USDC", change24hPct: 8.5 },
      { name: "P=NIS / SOL", change24hPct: -82.61 },
      { name: "Blep / USDC", change24hPct: 150 },
      { name: "Odd / SOL", change24hPct: null },
    ]);
    assert.deepEqual(
      t.map((x) => `${x.symbol} ${x.mood}`),
      ["SOL sunny", "BLEP hot", "FEPE stormy", "P=NIS stormy"]
    );
  });
});

describe("Wallet day change", () => {
  it("adds the dollar change of each token and names the biggest mover", () => {
    const r = walletDayChange([
      { symbol: "SOL", valueUsd: 110, change24hPct: 10 },
      { symbol: "BONK", valueUsd: 45, change24hPct: -10 },
      { symbol: "X", valueUsd: 5, change24hPct: null },
    ]);
    assert.equal(r.deltaUsd.toFixed(2), "5.00");
    assert.deepEqual(r.leader, { symbol: "SOL", changePct: 10 });
  });

  it("writes the day change with cents and a sign", () => {
    assert.equal(fmtDayChange(-0.0354), "-$0.04");
    assert.equal(fmtDayChange(135.987), "+$135.99");
    assert.equal(fmtDayChange(1250), "+$1.25K");
    assert.equal(fmtDayChange(-2_400_000), "-$2.40M");
    assert.equal(fmtDayChange(0.001), "$0.00");
  });

  it("never names a falling token as the leader of a rising day", () => {
    const r = walletDayChange([
      { symbol: "SOL", valueUsd: 105_000, change24hPct: -0.8 },
      { symbol: "ADA", valueUsd: 26_770, change24hPct: 3.1 },
      { symbol: "MEI", valueUsd: 3_270, change24hPct: 13.7 },
    ]);
    assert.ok(r.deltaUsd > 0);
    assert.equal(r.leader?.symbol, "ADA");
  });
});

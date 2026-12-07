import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { isLikelySpam, toCollectible } from "@/lib/collectibles";

describe("Collectibles", () => {
  it("reads a DAS NFT with its collection and CDN image", () => {
    const c = toCollectible({
      id: "NFT1111111111111111111111111111111111111111",
      interface: "ProgrammableNFT",
      content: {
        metadata: { name: "Mad Lad #42", description: "Visit madlads.com" },
        links: { image: "https://arweave.net/abc" },
        files: [{ uri: "https://arweave.net/abc", cdn_uri: "https://cdn.helius-rpc.com/cdn-cgi/image//https://arweave.net/abc", mime: "image/png" }],
      },
      grouping: [{ group_key: "collection", group_value: "J1S9", collection_metadata: { name: "Mad Lads" } }],
      compression: { compressed: false },
    });
    assert.ok(c);
    assert.equal(c.name, "Mad Lad #42");
    assert.equal(c.collection, "Mad Lads");
    assert.match(c.image ?? "", /^https:\/\/cdn\.helius-rpc\.com\//);
    assert.equal(c.spam, false);
  });

  it("skips fungible tokens, burnt NFTs and non-https images", () => {
    assert.equal(toCollectible({ id: "A", interface: "FungibleToken" }), null);
    assert.equal(toCollectible({ id: "B", burnt: true }), null);
    const c = toCollectible({ id: "C", content: { links: { image: "javascript:alert(1)" } } });
    assert.equal(c?.image, null);
  });

  it("sets scam airdrops apart", () => {
    assert.equal(isLikelySpam({ name: "🎁 Claim 500 USDC", description: null, collection: null, compressed: false }), true);
    assert.equal(isLikelySpam({ name: "Voucher", description: "Go to jup-reward.xyz", collection: null, compressed: false }), true);
    assert.equal(isLikelySpam({ name: "Ticket", description: null, collection: null, compressed: true }), true);
    assert.equal(isLikelySpam({ name: "Saga Genesis", description: "Visit solanamobile.com", collection: "Saga", compressed: false }), false);
    assert.equal(isLikelySpam({ name: "Punk #5294", description: null, collection: "BananaZone", compressed: true }), true);
    assert.equal(isLikelySpam({ name: "NOMADZ Suitcase", description: null, collection: null, compressed: false }), false);
  });

  it("unmasks names split with invisible characters", () => {
    const c = toCollectible({
      id: "FAKEJUP111111111111111111111111111111111111",
      content: { metadata: { name: "J\u200bU\u200bP" } },
      grouping: [{ group_key: "collection", collection_metadata: { name: "J\u200bU\u200bP" } }],
    });
    assert.equal(c?.name, "JUP");
    assert.equal(c?.spam, true);
  });
});

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  WEB_SHELL_USER_AGENT,
  isSolanaWebShell,
  isWalletCancel,
} from "@/lib/seekerShell";

describe("isSolanaWebShell", () => {
  it("detects the Solana Mobile Web Shell user agent", () => {
    const ua = `Mozilla/5.0 (Linux; Android 15; Seeker) AppleWebKit/537.36 ${WEB_SHELL_USER_AGENT}`;
    assert.equal(isSolanaWebShell(ua), true);
  });

  it("returns false for regular mobile or desktop browsers", () => {
    assert.equal(
      isSolanaWebShell(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36"
      ),
      false
    );
    assert.equal(isSolanaWebShell(""), false);
  });
});

describe("isWalletCancel", () => {
  it("detects direct ERROR_SESSION_CLOSED errors", () => {
    const err = Object.assign(new Error("Session closed"), {
      code: "ERROR_SESSION_CLOSED",
    });
    assert.equal(isWalletCancel(err), true);
  });

  it("detects nested ERROR_SESSION_CLOSED inside Error.cause", () => {
    const inner = Object.assign(new Error("Relay closed"), {
      code: "ERROR_SESSION_CLOSED",
    });
    const outer = new Error("Wallet connection failed", { cause: inner });
    assert.equal(isWalletCancel(outer), true);
  });

  it("detects empty WalletAccountError and explicit user rejections", () => {
    const emptyAccountErr = new Error("");
    emptyAccountErr.name = "WalletAccountError";
    assert.equal(isWalletCancel(emptyAccountErr), true);
    assert.equal(isWalletCancel(new Error("User rejected the request.")), true);
    assert.equal(isWalletCancel(new Error("cancelled")), true);
  });

  it("does not swallow genuine RPC or network errors", () => {
    assert.equal(isWalletCancel(new Error("429 Too Many Requests")), false);
    assert.equal(isWalletCancel(new Error("Network request failed")), false);
    assert.equal(isWalletCancel(null), false);
    assert.equal(isWalletCancel("ERROR_SESSION_CLOSED"), false);
  });

  it("handles cyclic error causes safely", () => {
    const a: Error & { cause?: unknown } = new Error("Outer");
    const b: Error & { cause?: unknown } = new Error("Inner", { cause: a });
    a.cause = b;
    assert.equal(isWalletCancel(a), false);
  });
});

"use client";

import { useEffect, useRef } from "react";

/**
 * Android "Back" closes the open sheet instead of leaving the app.
 *
 * The phone app is a WebView: Back goes back in the page history, and leaves
 * the app when there is none. So while any sheet is open we keep ONE extra
 * history entry; Back pops it and we close the top sheet. Closing with ✕
 * removes that entry again, so the next Back still means "leave".
 *
 * Sync is deferred one tick so a sheet that replaces another (Scan → Send)
 * keeps the same entry instead of popping and pushing.
 */
const stack: Array<() => void> = [];
let pushed = false;
let skipPop = false;
let listening = false;

function sync() {
  if (stack.length > 0 && !pushed) {
    history.pushState({ ...(history.state ?? {}), swSheet: true }, "");
    pushed = true;
  } else if (stack.length === 0 && pushed) {
    pushed = false;
    if (history.state?.swSheet) {
      skipPop = true;
      history.back();
    }
  }
}

function onPop() {
  if (skipPop) {
    skipPop = false;
    return;
  }
  pushed = false;
  stack[stack.length - 1]?.();
  setTimeout(sync, 0);
}

export function useCloseOnBack(onClose: () => void) {
  const ref = useRef(onClose);
  ref.current = onClose;

  useEffect(() => {
    if (!listening) {
      window.addEventListener("popstate", onPop);
      listening = true;
    }
    const close = () => ref.current();
    stack.push(close);
    setTimeout(sync, 0);
    return () => {
      const i = stack.lastIndexOf(close);
      if (i >= 0) stack.splice(i, 1);
      setTimeout(sync, 0);
    };
  }, []);
}

/** Same as useCloseOnBack, for sheets that render conditionally. */
export function CloseOnBack({ onClose }: { onClose: () => void }) {
  useCloseOnBack(onClose);
  return null;
}

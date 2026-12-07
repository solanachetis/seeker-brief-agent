"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * "Hide balance" eye, shared by every part of the screen that shows money.
 * Remembered on this phone only (localStorage); other components follow
 * through a window event.
 */
const KEY = "sw.hideBalance";
const EVENT = "sw-hide-balance";

export function useHiddenBalance(): [boolean, () => void] {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const read = () => {
      try {
        setHidden(localStorage.getItem(KEY) === "1");
      } catch {
        /* private mode: keep it visible */
      }
    };
    read();
    window.addEventListener(EVENT, read);
    return () => window.removeEventListener(EVENT, read);
  }, []);

  const toggle = useCallback(() => {
    try {
      localStorage.setItem(KEY, localStorage.getItem(KEY) === "1" ? "0" : "1");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [hidden, toggle];
}

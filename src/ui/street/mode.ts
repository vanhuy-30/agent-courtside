import { useCallback, useState } from "react";

/** Moving, a picture that stands still, or no street at all. */
export type StreetMode = "moving" | "still" | "hidden";
const KEY = "courtside.street";

function remembered(): StreetMode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "moving" || saved === "still" || saved === "hidden") return saved;
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "still" : "moving";
}

export function useStreetMode(): [StreetMode, (mode: StreetMode) => void] {
  const [mode, setMode] = useState(remembered);
  const choose = useCallback((next: StreetMode): void => {
    setMode(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // See above.
    }
  }, []);
  return [mode, choose];
}

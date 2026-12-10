import { useSyncExternalStore } from "react";

/**
 * The game's phone-only query (`GameScreen.css`), the compact rows' layout: the stacked query
 * less the tall windows.
 */
export const PHONE_LAYOUT_QUERY =
  "((max-width: 768px) or (aspect-ratio < 5/4) or (max-height: 500px)) and (not ((min-width: 700px) and (aspect-ratio < 5/4)))";

/** Whether the roster draws the phones' compact rows. */
const isPhoneLayout = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia(PHONE_LAYOUT_QUERY).matches;

function onLayoutChange(change: () => void): () => void {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const query = window.matchMedia(PHONE_LAYOUT_QUERY);
  query.addEventListener("change", change);
  return () => query.removeEventListener("change", change);
}

/** `isPhoneLayout`, followed as the window changes size. */
export const usePhoneLayout = (): boolean => useSyncExternalStore(onLayoutChange, isPhoneLayout);

import { useLayoutEffect, type RefObject } from "react";
import { watchSize } from "../custom-alert/watchSize";

/**
 * The height of what is pinned at the top of the page (the header, and on the stats pages the bar
 * under it), in px on the document's root. `App.css` gives `html` `scroll-padding-top` from it, so a
 * scroll into view, a keyboard focus and an in-page link land below what is pinned.
 */
export const PINNED_TOP = "--pinned-top";
/** The pinned header's height alone, in px on the document's root: the roster pill keeps below it. */
export const PAGE_HEADER_HEIGHT = "--page-header-height";

/**
 * Publishes the pinned element's height (`--pinned-top`) and its header's (`--page-header-height`,
 * the element itself when it is a `header`, else its first `header`) on the document's root while
 * mounted, measured before the first paint and again whenever either changes size, and removes both
 * on unmount. A transform does not change either: a bar slid away keeps its height in
 * `--pinned-top`, so a scroll into view never lands under it when it comes back. Imports nothing
 * from the stats, which use it too: the lobby, the game and the login page pin their headers with it.
 */
export function usePinnedTop(ref: RefObject<HTMLElement>): void {
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const header = element.tagName === "HEADER" ? element : element.querySelector("header") ?? element;
    const root = document.documentElement.style;
    const stop = watchSize([element, header], () => {
      root.setProperty(PINNED_TOP, `${element.getBoundingClientRect().height}px`);
      root.setProperty(PAGE_HEADER_HEIGHT, `${header.getBoundingClientRect().height}px`);
    });
    return () => {
      stop();
      root.removeProperty(PINNED_TOP);
      root.removeProperty(PAGE_HEADER_HEIGHT);
    };
  }, [ref]);
}

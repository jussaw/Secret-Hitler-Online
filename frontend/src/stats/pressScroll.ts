import { HOLD_QUIET_MS } from "../pinned/useSlideAway";

/**
 * Where the browser says when a scroll ends (`scrollend`), how long a press waits for its scroll's
 * next move before taking it as ended: a press with nothing to scroll, or a `scrollend` that never
 * came.
 */
export const PRESS_SCROLL_WAIT_MS = 1000;

/** A scroll event of the window's own, which the document is the target of, and not an element's. */
const isTheWindows = (event: Event) => !(event.target instanceof Element);

/**
 * Follows the scroll a press has just started (a section button's smooth scroll): `onScroll` on
 * each of its window scroll events, before the page's own listeners (a capture listener on the
 * window), then `onEnd` once, when it has ended. Where the browser has `scrollend`, that is its
 * end, so a slow device's pause mid-scroll, longer than a quiet timer would wait, never ends it
 * early; where it has none, the page still for `HOLD_QUIET_MS`, as the pinned bar's own hold
 * waits. Only the window's own scroll counts: an element's `scroll` or `scrollend`, which a capture
 * listener hears too (a phone's row of buttons scrolled sideways to show the pressed one), neither
 * moves nor ends it. Returns a stop, which ends it at once without `onEnd` (a newer press, an
 * unmount).
 */
export function followPressScroll(onScroll: () => void, onEnd: () => void): () => void {
  const toldTheEnd = "onscrollend" in window;
  const wait = toldTheEnd ? PRESS_SCROLL_WAIT_MS : HOLD_QUIET_MS;
  let timer = setTimeout(finish, wait);
  const options = { capture: true, passive: true };
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener("scroll", move, options);
    window.removeEventListener("scrollend", end, options);
  };
  function finish(): void {
    stop();
    onEnd();
  }
  function end(event: Event): void {
    if (isTheWindows(event)) finish();
  }
  function move(event: Event): void {
    if (!isTheWindows(event)) return;
    onScroll();
    clearTimeout(timer);
    timer = setTimeout(finish, wait);
  }
  window.addEventListener("scroll", move, options);
  if (toldTheEnd) window.addEventListener("scrollend", end, options);
  return stop;
}

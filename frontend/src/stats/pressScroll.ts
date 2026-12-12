import { HOLD_QUIET_MS } from "../pinned/useSlideAway";

/**
 * Where the browser says when a scroll ends (`scrollend`), how long a press waits for its scroll's
 * next move before taking it as ended: a press with nothing to scroll, or a `scrollend` that never
 * came.
 */
export const PRESS_SCROLL_WAIT_MS = 1000;

/**
 * Follows the scroll a press has just started (a section button's smooth scroll): `onScroll` on
 * each of its window scroll events, before the page's own listeners (a capture listener on the
 * window), then `onEnd` once, when it has ended. Where the browser has `scrollend`, that is its
 * end, so a slow device's pause mid-scroll, longer than a quiet timer would wait, never ends it
 * early; where it has none, the page still for `HOLD_QUIET_MS`, as the pinned bar's own hold
 * waits. Returns a stop, which ends it at once without `onEnd` (a newer press, an unmount).
 */
export function followPressScroll(onScroll: () => void, onEnd: () => void): () => void {
  const toldTheEnd = "onscrollend" in window;
  const wait = toldTheEnd ? PRESS_SCROLL_WAIT_MS : HOLD_QUIET_MS;
  let timer = setTimeout(() => end(), wait);
  const options = { capture: true, passive: true };
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener("scroll", move, options);
    window.removeEventListener("scrollend", end, options);
  };
  function end(): void {
    stop();
    onEnd();
  }
  function move(): void {
    onScroll();
    clearTimeout(timer);
    timer = setTimeout(end, wait);
  }
  window.addEventListener("scroll", move, options);
  if (toldTheEnd) window.addEventListener("scrollend", end, options);
  return stop;
}

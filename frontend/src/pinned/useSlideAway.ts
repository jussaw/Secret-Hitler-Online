import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/** How far the page must scroll down, past the band and since it last turned, to hide the band. */
export const SLIDE_DOWN_PX = 8;
/** How far a scroll up must go to bring the band back. */
export const SLIDE_UP_PX = 4;
/** How long a hold lasts once the page stops scrolling. */
export const HOLD_QUIET_MS = 150;

export interface SlideAwayOptions {
  /** Whether the band slides away at all (phones only). */
  enabled: boolean;
  /** Keeps the band shown, whatever the page does, while true. */
  keepShown?: boolean;
}

export interface SlideAway {
  /** Whether the band is slid away. */
  hidden: boolean;
  /** Keeps the band shown through a scroll the page is about to make (a section button's). */
  hold: () => void;
}

/**
 * A pinned band's slide-away on phones: it hides once the page has scrolled down past the band's
 * own height by `SLIDE_DOWN_PX` and has moved down at least that far since it last turned, and
 * comes back on any move up of `SLIDE_UP_PX` or more. It never hides near the top of the page, and
 * ignores the overscroll bounce (positions above the top or past the end). It stays shown while
 * `keepShown`, and after `hold()` until `HOLD_QUIET_MS` pass with no scroll, the position then
 * taken as a new start. Disabled, it never hides and does not listen. Imports nothing from the
 * stats.
 */
export function useSlideAway(ref: RefObject<HTMLElement>, options: SlideAwayOptions): SlideAway {
  const { enabled, keepShown = false } = options;
  const [hidden, setHidden] = useState(false);
  // `hidden` as last set, read without waiting for a render, so each change renders once.
  const away = useRef(false);
  // The last position read, where the scroll last turned, and which way it was going.
  const track = useRef({ last: 0, turn: 0, direction: 0 });
  const held = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kept = useRef(keepShown);
  kept.current = keepShown;

  /** Slides the band away (true) or back (false), rendering only on a change. */
  const slideAway = useCallback((next: boolean) => {
    if (away.current === next) return;
    away.current = next;
    setHidden(next);
  }, []);

  /** Starts again from where the page is now. */
  const restart = useCallback(() => {
    const y = window.scrollY;
    track.current = { last: y, turn: y, direction: 0 };
  }, []);

  const release = useCallback(() => {
    held.current = setTimeout(() => {
      held.current = null;
      restart();
    }, HOLD_QUIET_MS);
  }, [restart]);

  const hold = useCallback(() => {
    if (held.current !== null) clearTimeout(held.current);
    slideAway(false);
    release();
  }, [release, slideAway]);

  // Kept shown: shown at once, and a hide afterwards needs a new move down from where it ended.
  useEffect(() => {
    if (!keepShown) return;
    slideAway(false);
    restart();
  }, [keepShown, restart, slideAway]);

  useEffect(() => {
    if (!enabled) {
      slideAway(false);
      return undefined;
    }
    restart();
    const onScroll = () => {
      const y = window.scrollY;
      const end = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      if (y < 0 || y > end) return; // the bounce
      if (held.current !== null) {
        clearTimeout(held.current);
        release();
        return;
      }
      if (kept.current) {
        track.current = { last: y, turn: y, direction: 0 };
        return;
      }
      const at = track.current;
      const band = ref.current?.getBoundingClientRect().height ?? 0;
      const direction = Math.sign(y - at.last);
      if (direction !== 0 && direction !== at.direction) {
        at.turn = at.last;
        at.direction = direction;
      }
      at.last = y;
      if (y <= band + SLIDE_DOWN_PX) slideAway(false);
      else if (direction > 0 && y - at.turn >= SLIDE_DOWN_PX) slideAway(true);
      else if (direction < 0 && at.turn - y >= SLIDE_UP_PX) slideAway(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled, ref, release, restart, slideAway]);

  useEffect(
    () => () => {
      if (held.current !== null) clearTimeout(held.current);
    },
    []
  );

  return { hidden: enabled && hidden && !keepShown, hold };
}

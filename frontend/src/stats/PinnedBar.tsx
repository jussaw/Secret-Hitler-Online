import { createContext, useCallback, useContext, useMemo, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePhoneLayout } from "../game/phoneLayout";
import { useSlideAway } from "../pinned/useSlideAway";
import "./PinnedBar.css";

/** The slot under the site header that a page's bar is drawn in (StatsApp's `div.stats-bar-slot`). */
export const PinnedSlotContext = createContext<HTMLElement | null>(null);

/** What a bar's contents can ask of it: a hold through a scroll the page is about to make. */
const BarContext = createContext<{ hold: () => void }>({ hold: () => undefined });

export interface PinnedBarProps {
  children: ReactNode;
  /** Keeps the bar shown on a phone, whatever the page does, while true (an open panel). */
  keepShown?: boolean;
  /** A class for the band, beside `pinned-bar`. */
  className?: string;
}

/** The `input` types a person types into: a field among them keeps the bar shown while focused. */
const TEXT_TYPES = new Set(["text", "search", "email", "url", "tel", "password", "number"]);

/**
 * Whether a focus keeps the bar shown: a text field's, however it came (a tap on a phone opens its
 * keyboard), or a keyboard's (`:focus-visible`), never a tap on a button or a switch, which would
 * otherwise hold the bar until the next tap elsewhere.
 */
function isKeyboardFocus(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement && TEXT_TYPES.has(el.type)) return true;
  try {
    return el.matches(":focus-visible");
  } catch {
    return false; // a browser that does not know the selector
  }
}

/**
 * A page's bar, pinned under the site header: drawn through a portal into the pinned top's slot
 * (`PinnedSlotContext`, which `StatsApp` provides), so the page keeps the bar's state and the slot
 * holds only the bar of the page on screen; nothing without a slot. The band (`div.pinned-bar`) is
 * as wide as the window, its content (`div.pinned-bar-inner`) in `.stats-main`'s column. On phones
 * it slides away under the header while the page scrolls down and comes back on any scroll up
 * (`useSlideAway`), staying shown while `keepShown`, while a keyboard focus or a text field's
 * focus is inside it, and through a scroll its contents ask it to hold for (`usePinnedBar`).
 */
export function PinnedBar({ children, keepShown = false, className }: PinnedBarProps): JSX.Element | null {
  const slot = useContext(PinnedSlotContext);
  const band = useRef<HTMLDivElement>(null);
  const phone = usePhoneLayout();
  const [focused, setFocused] = useState(false);
  const { hidden, hold } = useSlideAway(band, { enabled: phone, keepShown: keepShown || focused });
  const bar = useMemo(() => ({ hold }), [hold]);

  const onFocus = useCallback((event: FocusEvent) => setFocused(isKeyboardFocus(event.target)), []);
  const onBlur = useCallback((event: FocusEvent) => {
    const next = event.relatedTarget;
    // Focus moving within the band is followed by its own focus event.
    if (!(next instanceof Node) || !band.current?.contains(next)) setFocused(false);
  }, []);

  if (!slot) return null;
  const classes = ["pinned-bar", className, hidden ? "is-hidden" : null].filter(Boolean).join(" ");
  return createPortal(
    <div ref={band} className={classes} onFocus={onFocus} onBlur={onBlur}>
      <div className="pinned-bar-inner">
        <BarContext.Provider value={bar}>{children}</BarContext.Provider>
      </div>
    </div>,
    slot
  );
}

/** For what a PinnedBar holds: keeps its bar shown through a scroll the page is about to make. */
export function usePinnedBar(): { hold: () => void } {
  return useContext(BarContext);
}

export default PinnedBar;

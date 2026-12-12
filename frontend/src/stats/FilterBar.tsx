import { ChevronDown } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from "react";
import { usePhoneLayout } from "../game/phoneLayout";
import { compareNames, togglePlayer, type StatsFilter } from "./counting";
import type { Player } from "./record";
import "./greyButtons.css";
import "./FilterBar.css";

export interface FilterBarProps {
  players: Player[];
  /** The address's filter: the chips and the switch show it, and keep no copy of it. */
  filter: StatsFilter;
  onChange: (filter: StatsFilter) => void;
  /** The Players dropdown; false leaves the CPU switch alone (PLAYERS, a player's page). */
  showPlayers?: boolean;
  /** What stands left of the switch in the switch-only bar (PLAYERS' search box); nothing by default. */
  beforeSwitch?: ReactNode;
  /** After each change of the panel's open state, never on mount (a pinned bar stays shown with it). */
  onOpenChange?: (open: boolean) => void;
}

const isOn = (filter: StatsFilter, player: number) => filter.players === null || filter.players.has(player);

/** The Players button's words: "Players: 7 of 10", counting only numbers some player has. */
export function playersSummary(players: Player[], filter: StatsFilter): string {
  const on = players.filter((player) => isOn(filter, player.number)).length;
  return `Players: ${on} of ${players.length}`;
}

/** The phone's line, which also says the switch inside its panel: "Players: 7 of 8 · Bots off". */
export function filterSummary(players: Player[], filter: StatsFilter): string {
  return `${playersSummary(players, filter)} · Bots ${filter.cpu ? "on" : "off"}`;
}

/** The room between the Players button and the open panel on desktop, in px. */
export const PANEL_GAP = 6;
/** The room the open panel leaves below it in the window on desktop, in px. */
export const PANEL_MARGIN = 8;

/** The Players button's edges that place the open desktop panel (a `DOMRect` has them). */
export interface Edges {
  left: number;
  bottom: number;
}

/** The open desktop panel's largest size, in px. */
export interface PanelLimits {
  maxWidth: number;
  maxHeight: number;
}

/**
 * The open desktop panel's limits: from the button's left to the column's right, and from under
 * the button to the window's bottom less `PANEL_MARGIN`; never below 0.
 */
export function panelLimits(button: Edges, columnRight: number, viewHeight: number): PanelLimits {
  return {
    maxWidth: Math.max(0, columnRight - button.left),
    maxHeight: Math.max(0, viewHeight - (button.bottom + PANEL_GAP) - PANEL_MARGIN),
  };
}

/**
 * The right edge of the page's column: the stats' `main` content box, looked for on the document
 * (a pinned bar is not inside it), or the window's width less 16px where there is none.
 */
function columnRight(): number {
  const main = document.querySelector(".stats-main");
  if (main) {
    const padding = parseFloat(window.getComputedStyle(main).paddingRight) || 0;
    return main.getBoundingClientRect().right - padding;
  }
  return (document.documentElement.clientWidth || window.innerWidth) - 16;
}

const viewHeight = () => document.documentElement.clientHeight || window.innerHeight;

/** The open panel's place under the button, which only the desktop's absolute panel reads. */
const PANEL_TOP = `calc(100% + ${PANEL_GAP}px)`;

/**
 * The filter at the top of the stats: the Players dropdown, a chip per player in its panel (on by
 * default; a game counts only when every person in it is on), and the switch that counts games
 * with CPU players, "Include games with Bots" (the address's `cpu`). It shows the filter it is
 * given and hands every change to `onChange`, which puts it in the address. On desktop and in tall
 * windows the button reads "Players: 7 of 10" with the switch beside it and its panel drops over
 * the page; on phones it is one line that also says the switch, which is in its panel below it.
 * The panel stays open while chips are pressed and closes on the button, on Escape or on a press
 * outside the bar, or when the keyboard's focus moves to something outside the bar, which the
 * desktop panel may lie over. Without the chips, the switch stands alone in its bar, after
 * `beforeSwitch` when there is one.
 */
export function FilterBar({
  players,
  filter,
  onChange,
  showPlayers = true,
  beforeSwitch,
  onOpenChange,
}: FilterBarProps): JSX.Element {
  const phone = usePhoneLayout();
  const [open, setOpenState] = useState(false);
  const [limits, setLimits] = useState<PanelLimits | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const labelId = useId();

  // The latest `onOpenChange`, so the listeners below need not be added again for a new one, and
  // whether the panel is open, for the unmount below.
  const openChange = useRef(onOpenChange);
  const isOpen = useRef(false);
  useLayoutEffect(() => {
    openChange.current = onOpenChange;
  });
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    isOpen.current = next;
    openChange.current?.(next);
  }, []);
  // A bar that goes while open (a page with no filter, say) says it closed.
  useEffect(
    () => () => {
      if (isOpen.current) openChange.current?.(false);
    },
    []
  );

  // While open: Escape anywhere closes it and puts the focus on the button (unless something else
  // took that Escape, such as a chart clearing its details), and so does a press outside the bar (a
  // click, so a finger that lands on the page to scroll it closes nothing).
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event: MouseEvent) => {
      const bar = barRef.current;
      if (bar && event.target instanceof Node && !bar.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, setOpen]);

  // The open desktop panel's room, measured before it is drawn and again as the window moves; the
  // phones' panel, in the flow, takes none.
  useLayoutEffect(() => {
    if (!open || phone) {
      setLimits(null);
      return undefined;
    }
    const measure = () => {
      const button = buttonRef.current;
      if (!button) return;
      const next = panelLimits(button.getBoundingClientRect(), columnRight(), viewHeight());
      setLimits((last) => (last && last.maxWidth === next.maxWidth && last.maxHeight === next.maxHeight ? last : next));
    };
    measure();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, { capture: true });
    };
  }, [open, phone]);

  // The keyboard's focus moving to something outside the bar closes it, as the desktop panel may
  // lie over what it lands on; a blur with nothing new focused (the window left, or Safari's press
  // on a chip, which takes no focus) closes nothing.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (open && next instanceof Node && !event.currentTarget.contains(next)) setOpen(false);
  };

  const all = players.map((player) => player.number);
  const sorted = [...players].sort((a, b) => compareNames(a.name, b.name) || a.number - b.number);

  const cpuSwitch = (
    <button
      type="button"
      role="switch"
      aria-checked={filter.cpu}
      className="filter-switch stats-grey"
      onClick={() => onChange({ players: filter.players, cpu: !filter.cpu })}
    >
      <span className="filter-switch-track" aria-hidden="true" />
      Include games with Bots
    </button>
  );

  if (!showPlayers) {
    return (
      <div className={beforeSwitch ? "filter-bar is-switch-only has-before-switch" : "filter-bar is-switch-only"}>
        {beforeSwitch}
        {cpuSwitch}
      </div>
    );
  }
  return (
    <div className="filter-bar" ref={barRef} onBlur={onBlur}>
      <div className="filter-dropdown">
        <button
          ref={buttonRef}
          type="button"
          className="filter-summary stats-grey"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          <span className="filter-summary-text">{phone ? filterSummary(players, filter) : playersSummary(players, filter)}</span>
          <ChevronDown className="filter-summary-chevron" aria-hidden="true" />
        </button>
        <div id={panelId} className="filter-panel" hidden={!open} style={{ top: PANEL_TOP, ...limits }}>
          <div className="filter-players" role="group" aria-labelledby={labelId}>
            <span className="filter-label" id={labelId}>
              Players
            </span>
            {sorted.map((player) => {
              const on = isOn(filter, player.number);
              return (
                <button
                  key={player.number}
                  type="button"
                  className="filter-chip stats-grey"
                  aria-pressed={on}
                  onClick={() => onChange(togglePlayer(filter, player.number, all))}
                >
                  {player.name}
                </button>
              );
            })}
          </div>
          {phone && cpuSwitch}
        </div>
      </div>
      {!phone && cpuSwitch}
    </div>
  );
}

export default FilterBar;

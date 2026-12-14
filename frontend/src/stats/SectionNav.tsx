import { useEffect, useRef, type MouseEvent } from "react";
import { countLabel } from "./countLabel";
import { followPressScroll } from "./pressScroll";
import { usePinnedBar } from "./PinnedBar";
import { routePath, type TabId } from "./routes";
import StatsLink, { isPlainClick } from "./StatsLink";
import { TABS } from "./tabs/tabs";
import "./greyButtons.css";
import "./SectionNav.css";

export interface SectionNavProps {
  /** The section on screen, whose button is lit. */
  lit: TabId;
  /** The address's filter (`filterSearch`), which every button's address carries. */
  search: string;
  /** A plain press of a section's button: the page scrolls there and puts it in the address. */
  onPress: (id: TabId) => void;
  /** The end of the scroll the latest press made (`followPressScroll`), when the page's lit rule takes over again. */
  onPressEnd?: () => void;
  /**
   * While the stats are searched: how many of each section's cards match. Each button then shows
   * its count, and a button at 0 is greyed and does nothing. A section left out shows none.
   */
  counts?: Partial<Record<TabId, number>>;
}

/** A section's count of matches in words, after its label in its button's name: "1 match", "no matches". */
function matchWords(count: number): string {
  return count === 0 ? "no matches" : countLabel(count, ["match", "matches"]);
}

/** Stops a press of a button at 0, whatever it is: a plain, modified or middle click, or Enter. */
const pressNothing = (event: MouseEvent<HTMLAnchorElement>) => event.preventDefault();

/** A shown section and the top of its box in the window, in px. */
export interface SectionTop {
  id: TabId;
  top: number;
}

/**
 * The section whose button is lit: of the shown sections, in order, the last whose top has
 * reached the pinned top's bottom edge (`pinnedTop`, with 1px to spare), the first when none has,
 * and the last once the page is scrolled to its end (`atEnd`), so a short last section can be lit;
 * OVERVIEW when none is shown.
 */
export function litSection(tops: SectionTop[], pinnedTop: number, atEnd: boolean): TabId {
  if (tops.length === 0) return "overview";
  if (atEnd) return tops[tops.length - 1].id;
  let lit = tops[0].id;
  for (const { id, top } of tops) {
    if (top <= pinnedTop + 1) lit = id;
  }
  return lit;
}

/**
 * The stats page's section buttons, in the pinned bar: a link per section in the button look, to
 * the section's own address carrying the filter (`search`), so a modified or middle click opens
 * that section in a new tab (`isPlainClick`). A plain press is the page's (`onPress`), after
 * holding the bar shown through the scroll it makes (`usePinnedBar`, held again at each move until
 * `followPressScroll` says the scroll has ended, then `onPressEnd`; a newer press ends the last
 * one's quietly). The lit one, the section on screen, has the orange
 * face (`aria-current="location"`), the others the grey; when it changes the row, which scrolls
 * sideways on phones, scrolls to show it. While the stats are searched (`counts`), each button
 * ends with its section's count, a pill, and its name (`aria-label`) says it in words ("ROLES &
 * CARDS 1 match"); one at 0 is grey whether lit or not, `aria-disabled`, and every click on it is
 * stopped.
 */
export function SectionNav({ lit, search, onPress, onPressEnd, counts }: SectionNavProps): JSX.Element {
  const row = useRef<HTMLElement>(null);
  const bar = usePinnedBar();
  // The latest press's follower of its scroll (its stop), which holds the bar through all of it.
  const following = useRef<(() => void) | null>(null);
  useEffect(
    () => () => {
      following.current?.();
      following.current = null;
    },
    []
  );
  useEffect(() => {
    // Only the row scrolls, never the page, which the lit button follows.
    const show = () => {
      const nav = row.current;
      const button = nav?.querySelector<HTMLElement>('[aria-current="location"]');
      if (!nav || !button) return;
      const edges = nav.getBoundingClientRect();
      const box = button.getBoundingClientRect();
      if (box.left < edges.left) nav.scrollLeft -= edges.left - box.left;
      else if (box.right > edges.right) nav.scrollLeft += box.right - edges.right;
    };
    show();
    // The web fonts widen the labels when they come, which can push the button out of view again.
    let live = true;
    document.fonts?.ready.then(() => {
      if (live) show();
    });
    return () => {
      live = false;
    };
  }, [lit]);
  return (
    <nav className="section-nav" aria-label="Stats sections" ref={row}>
      {TABS.map((tab) => {
        const count = counts?.[tab.id];
        const disabled = count === 0;
        const isLit = tab.id === lit && !disabled;
        const press = (event: MouseEvent<HTMLAnchorElement>) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          // The bar's own hold ends after a quiet moment, which a slow device's pause mid-scroll
          // can be: held again at each move until the scroll ends, before the bar reads it.
          bar.hold();
          following.current?.();
          following.current = followPressScroll(bar.hold, () => {
            following.current = null;
            onPressEnd?.();
          });
          onPress(tab.id);
        };
        return (
          <StatsLink
            key={tab.id}
            href={routePath({ page: "tab", tab: tab.id }) + search}
            className={isLit ? "button-link section-link" : "button-link section-link stats-grey"}
            aria-current={isLit ? "location" : undefined}
            aria-label={count === undefined ? undefined : `${tab.label} ${matchWords(count)}`}
            aria-disabled={disabled ? "true" : undefined}
            onClick={disabled ? pressNothing : press}
            onAuxClick={disabled ? pressNothing : undefined}
          >
            {tab.label}
            {count !== undefined && (
              <span className="section-count" aria-hidden="true">
                {count}
              </span>
            )}
          </StatsLink>
        );
      })}
    </nav>
  );
}

export default SectionNav;

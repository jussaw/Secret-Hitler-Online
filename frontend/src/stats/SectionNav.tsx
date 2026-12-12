import { useEffect, useRef, type MouseEvent } from "react";
import { usePinnedBar } from "./PinnedBar";
import { routePath, type TabId } from "./routes";
import StatsLink from "./StatsLink";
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
}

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

/** A click the browser keeps: another button, a modifier key (a new tab or window, a download). */
const isPlainClick = (event: MouseEvent) =>
  event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey;

/**
 * The stats page's section buttons, in the pinned bar: a link per section in the button look, to
 * the section's own address carrying the filter (`search`), so a modified or middle click opens
 * that section in a new tab. A plain press is the page's (`onPress`), after holding the bar shown
 * through the scroll it makes (`usePinnedBar`). The lit one, the section on screen, has the orange
 * face (`aria-current="location"`), the others the grey; when it changes the row, which scrolls
 * sideways on phones, scrolls to show it.
 */
export function SectionNav({ lit, search, onPress }: SectionNavProps): JSX.Element {
  const row = useRef<HTMLElement>(null);
  const bar = usePinnedBar();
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
        const isLit = tab.id === lit;
        const press = (event: MouseEvent<HTMLAnchorElement>) => {
          if (!isPlainClick(event)) return;
          event.preventDefault();
          bar.hold();
          onPress(tab.id);
        };
        return (
          <StatsLink
            key={tab.id}
            href={routePath({ page: "tab", tab: tab.id }) + search}
            className={isLit ? "button-link section-link" : "button-link section-link stats-grey"}
            aria-current={isLit ? "location" : undefined}
            onClick={press}
          >
            {tab.label}
          </StatsLink>
        );
      })}
    </nav>
  );
}

export default SectionNav;

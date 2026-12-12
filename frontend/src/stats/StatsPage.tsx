import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from "react";
import { HOLD_QUIET_MS } from "../pinned/useSlideAway";
import { filterSearch } from "./counting";
import { FilterBar } from "./FilterBar";
import { PinnedBar } from "./PinnedBar";
import { followPressScroll } from "./pressScroll";
import { lastNavigation, navigate, routePath, SCROLL_STATE_KEY, useLocation, type PageProps, type TabId } from "./routes";
import { litSection, SectionNav, type SectionTop } from "./SectionNav";
import { TitleLevelContext } from "./StatCard";
import { TABS, type StatsTab } from "./tabs/tabs";
import { useStats, type StatsContext } from "./useStats";
import "./StatsPage.css";

/** A section's element (`section#stats-<id>`) and its heading's. */
const sectionId = (id: TabId) => `stats-${id}`;
const headingId = (id: TabId) => `stats-${id}-heading`;

/**
 * One section of the stats page: a region named by its heading, the section's name in words
 * (`TABS`' `heading`), then its tab's cards. Drawn again only for a new tab or new stats, so the
 * bar's own changes (a press, an open panel) draw no section.
 */
export const StatsSection = memo(function StatsSection({ tab, stats }: { tab: StatsTab; stats: StatsContext }) {
  const Tab = tab.Component;
  return (
    <section id={sectionId(tab.id)} className="stats-section" aria-labelledby={headingId(tab.id)}>
      <h2 id={headingId(tab.id)} className="stats-section-heading">
        {tab.heading}
      </h2>
      <Tab stats={stats} />
    </section>
  );
});

/** Where the page lands: a section's heading under the bar, or a place the reader left. */
type Landing = { section: TabId } | { y: number };

/** The place an entry was left at (`SCROLL_STATE_KEY` in its state), or null. */
function savedPlace(): number | null {
  const state: unknown = window.history.state;
  if (state === null || typeof state !== "object") return null;
  const y = (state as Record<string, unknown>)[SCROLL_STATE_KEY];
  return typeof y === "number" && Number.isFinite(y) ? y : null;
}

/** Writes the window's `scrollY` in the current entry's state, keeping the rest of it. */
function savePlace(): void {
  const state: unknown = window.history.state;
  const kept = state !== null && typeof state === "object" ? state : {};
  window.history.replaceState({ ...kept, [SCROLL_STATE_KEY]: window.scrollY }, "");
}

/** Goes to `landing` at once. */
function goTo(landing: Landing): void {
  if ("y" in landing) window.scrollTo(0, landing.y);
  else document.getElementById(headingId(landing.section))?.scrollIntoView({ block: "start", behavior: "auto" });
}

/** The pinned top's height (`--pinned-top`, which `usePinnedTop` sets on the root), 0 without it. */
function pinnedTop(): number {
  return parseFloat(document.documentElement.style.getPropertyValue("--pinned-top")) || 0;
}

/** The section on screen, by `litSection`'s rule, from the sections' boxes now. */
function sectionOnScreen(): TabId {
  const tops: SectionTop[] = [];
  for (const tab of TABS) {
    const section = document.getElementById(sectionId(tab.id));
    if (section && !section.hidden) tops.push({ id: tab.id, top: section.getBoundingClientRect().top });
  }
  const root = document.documentElement;
  const atEnd = window.scrollY + window.innerHeight >= root.scrollHeight - 1;
  return litSection(tops, pinnedTop(), atEnd);
}

/** What a reader does to move the page: after one, the page no longer lands by itself. */
const READER_MOVES = ["wheel", "touchmove", "keydown", "pointerdown"] as const;

/**
 * The stats' home, `/stats` and `/stats/<tab>`: every tab as a section of one page, in `TABS`'
 * order, under a pinned bar (`PinnedBar`) of the filter, which lives in the address, and the
 * section buttons (`SectionNav`), which carry it. Around the sections the card titles are `h4`
 * (`TitleLevelContext`), under each tab's `h3` groups and the sections' `h2` headings.
 *
 * - A press of a section's button lights it at once and keeps it lit until the scroll it makes
 *   has ended (`followPressScroll`), puts its address in the history (`navigate`, leaving the
 *   scroll to the page) and scrolls its heading to just under the bar (OVERVIEW to the top),
 *   smoothly unless the reader asks for less motion.
 * - Otherwise the lit button is the section on screen (`litSection`), followed as the page
 *   scrolls and after each draw.
 * - The page scrolls itself only on mount and on back or forward (`lastNavigation`), once the
 *   sections are drawn with the stats and two frames have let the charts measure: a load or a
 *   link lands a section's address at its heading (`/stats` stays where the browser puts it), and
 *   back or forward, to another section or another filter, goes to the place the entry was left
 *   at, kept fresh while the reader scrolls. When the web fonts come it lands again, unless the
 *   reader has moved the page since. A filter change of its own (a chip) scrolls nothing: the
 *   browser's scroll anchoring keeps the reader's place.
 * - The sections read the stats through `useDeferredValue`: a filter change redraws the bar at
 *   once and the sections after, which say so with `aria-busy` while they lag.
 */
export default function StatsPage({ route }: PageProps): JSX.Element {
  const stats = useStats();
  const deferred = useDeferredValue(stats);
  const { pathname } = useLocation();
  const [panelOpen, setPanelOpen] = useState(false);
  const routed: TabId = route.page === "tab" ? route.tab : "overview";
  const [lit, setLit] = useState<TabId>(routed);
  const drawn = stats !== null;

  // A press's hold: its button stays lit until the scroll it made has ended (`followPressScroll`;
  // the follower's stop while it lasts, else null).
  const hold = useRef<(() => void) | null>(null);
  // A landing waiting for its frames, its frames' cancel, the count of landings and presses (only
  // the latest lands again when the fonts come), and whether the reader has moved the page since
  // the last landing.
  const pending = useRef<Landing | null>(null);
  const cancelFrames = useRef<() => void>(() => undefined);
  const landings = useRef(0);
  const moved = useRef(false);
  // The section and filter the page last decided where to land for, null before the first draw.
  const scrolledFor = useRef<{ routed: TabId; search: string } | null>(null);
  const live = useRef(true);

  const updateLit = useCallback(() => {
    if (hold.current === null) setLit(sectionOnScreen());
  }, []);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      hold.current?.();
      hold.current = null;
      cancelFrames.current();
    };
  }, []);

  // The lit button follows the page, once a frame at most, but through a press's hold.
  useEffect(() => {
    let frame = 0;
    const onMove = () => {
      if (hold.current !== null) return;
      if (frame === 0) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          updateLit();
        });
      }
    };
    window.addEventListener("scroll", onMove, { passive: true });
    window.addEventListener("resize", onMove, { passive: true });
    return () => {
      window.removeEventListener("scroll", onMove);
      window.removeEventListener("resize", onMove);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [updateLit]);

  // And after each draw (the first, a deferred one, a new filter's).
  useLayoutEffect(() => {
    if (drawn) updateLit();
  });

  // The place stays fresh: written in the current entry once the scroll has been still a while
  // (one write a pause), at once when the page is left for another document, and forgotten when
  // back or forward has made another entry the current one.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const onScroll = () => {
      stop();
      timer = setTimeout(() => {
        timer = null;
        savePlace();
      }, HOLD_QUIET_MS);
    };
    const onLeave = () => {
      if (timer === null) return;
      stop();
      savePlace();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("popstate", stop);
    window.addEventListener("pagehide", onLeave);
    return () => {
      stop();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", stop);
      window.removeEventListener("pagehide", onLeave);
    };
  }, []);

  /** Lands once two frames have passed, and again when the web fonts come unless the reader moves. */
  const landSoon = useCallback((landing: Landing) => {
    cancelFrames.current();
    pending.current = landing;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (pending.current !== landing) return;
        pending.current = null;
        const landed = ++landings.current;
        moved.current = false;
        goTo(landing);
        const onMove = () => {
          moved.current = true;
        };
        const options = { capture: true, passive: true };
        for (const kind of READER_MOVES) window.addEventListener(kind, onMove, options);
        const done = () => {
          for (const kind of READER_MOVES) window.removeEventListener(kind, onMove, options);
        };
        const fonts = document.fonts?.ready;
        if (!fonts) {
          done();
          return;
        }
        fonts.then(() => {
          done();
          if (live.current && !moved.current && landings.current === landed) goTo(landing);
        });
      });
    });
    cancelFrames.current = () => {
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
    };
  }, []);

  // Where the page scrolls itself: on its first draw, and when back or forward changes the
  // section or the filter; never for a press, a link or a chip (a push), which scroll themselves
  // or keep the place. It lands once the sections have caught up with the stats (a pop to another
  // filter redraws them a moment after the bar), so what they change moves nothing after it.
  const search = stats ? filterSearch(stats.filter) : "";
  const caughtUp = stats !== null && (deferred ?? stats) === stats;
  useLayoutEffect(() => {
    if (!drawn) return undefined;
    const before = scrolledFor.current;
    scrolledFor.current = { routed, search };
    if (before === null || before.routed !== routed || before.search !== search) {
      const kind = lastNavigation();
      const newSection = before === null || before.routed !== routed;
      if (before !== null && kind !== "pop") {
        pending.current = null;
      } else {
        const y = kind === "pop" ? savedPlace() : null;
        pending.current = y !== null ? { y } : routed === "overview" || !newSection ? null : { section: routed };
      }
    }
    // A landing still waiting (for the sections, or StrictMode's second run) is scheduled again.
    if (pending.current !== null && caughtUp) landSoon(pending.current);
    return () => cancelFrames.current();
  }, [drawn, routed, search, caughtUp, landSoon]);

  const onPress = useCallback(
    (id: TabId) => {
      // The press is the reader's: no landing comes after it, not even the fonts'.
      cancelFrames.current();
      pending.current = null;
      landings.current += 1;
      moved.current = true;
      setLit(id);
      hold.current?.();
      hold.current = followPressScroll(
        () => undefined,
        () => {
          hold.current = null;
          updateLit();
        }
      );
      navigate(routePath({ page: "tab", tab: id }) + search, { scroll: "none" });
      const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
      if (id === "overview") window.scrollTo({ top: 0, behavior });
      else document.getElementById(headingId(id))?.scrollIntoView({ block: "start", behavior });
    },
    [search, updateLit]
  );

  if (!stats) return <></>; // the records are on their way (StatsApp shows them once they come)
  const shown = deferred ?? stats;
  return (
    <>
      <PinnedBar keepShown={panelOpen}>
        <div className="stats-bar">
          <div className="stats-bar-row">
            <FilterBar
              players={stats.data.players}
              filter={stats.filter}
              onChange={(next) => navigate(pathname + filterSearch(next))}
              onOpenChange={setPanelOpen}
            />
          </div>
          <SectionNav lit={lit} search={search} onPress={onPress} />
        </div>
      </PinnedBar>
      <TitleLevelContext.Provider value={4}>
        <div className="stats-sections" aria-busy={shown !== stats ? "true" : undefined}>
          {TABS.map((tab) => (
            <StatsSection key={tab.id} tab={tab} stats={shown} />
          ))}
        </div>
      </TitleLevelContext.Provider>
    </>
  );
}

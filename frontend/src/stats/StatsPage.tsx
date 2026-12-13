import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { HOLD_QUIET_MS } from "../pinned/useSlideAway";
import { filterSearch } from "./counting";
import { FilterBar } from "./FilterBar";
import { PinnedBar } from "./PinnedBar";
import {
  lastNavigation,
  navigate,
  routePath,
  savedScrollPlace,
  saveScrollPlace,
  sectionHeadingId,
  sectionId,
  useLocation,
  type PageProps,
  type TabId,
} from "./routes";
import { litSection, SectionNav, type SectionTop } from "./SectionNav";
import { TitleLevelContext } from "./StatCard";
import { normalizeQuery } from "./statSearch";
import { countLabel } from "./countLabel";
import {
  createMatchRegistry,
  MatchScope,
  StatQueryContext,
  useHiddenBySearch,
  type MatchCount,
  type MatchRegistry,
} from "./statMatches";
import { StatSearchBox } from "./StatSearchBox";
import { TABS, type StatsTab } from "./tabs/tabs";
import { useStats, type StatsContext } from "./useStats";
import "./StatsPage.css";

/**
 * A section's frame: a region named by its heading, the section's name in words (`TABS`'
 * `heading`), then its tab (`children`). Its cards report to its registry (`MatchScope`), and
 * under a search it is `hidden`, its heading with it, when none of them matches. It reads the
 * query, so a keystroke draws it again, but its `children` is the element `StatsSection` made
 * last, which React leaves alone: no tab and no table is drawn again for a keystroke.
 */
function SectionFrame(props: { tab: StatsTab; registry: MatchRegistry; children: ReactNode }): JSX.Element {
  const { tab, registry, children } = props;
  const hidden = useHiddenBySearch(registry);
  return (
    <section
      id={sectionId(tab.id)}
      className="stats-section"
      aria-labelledby={sectionHeadingId(tab.id)}
      hidden={hidden}
    >
      <h2 id={sectionHeadingId(tab.id)} className="stats-section-heading">
        {tab.heading}
      </h2>
      <MatchScope registry={registry}>{children}</MatchScope>
    </section>
  );
}

/**
 * One section of the stats page, its tab in its frame (`SectionFrame`). Drawn again only for a new
 * tab or new stats, so the bar's own changes (a press, an open panel, the search) draw no tab.
 */
const StatsSection = memo(function StatsSection(props: { tab: StatsTab; stats: StatsContext; registry: MatchRegistry }) {
  const { tab, stats, registry } = props;
  const Tab = tab.Component;
  return (
    <SectionFrame tab={tab} registry={registry}>
      <Tab stats={stats} />
    </SectionFrame>
  );
});

/** Where the page lands: a section's heading under the bar, the sections' top, or a place the reader left. */
type Landing = { section: TabId } | { sections: true } | { y: number };

/**
 * Goes to `landing` at once. A section the search hides has no heading to land at: the page goes
 * to the sections' top instead, where the matches start.
 */
function goTo(landing: Landing): void {
  const at = { block: "start", behavior: "auto" } as const;
  if ("y" in landing) window.scrollTo(0, landing.y);
  else if ("section" in landing && !document.getElementById(sectionId(landing.section))?.hidden) {
    document.getElementById(sectionHeadingId(landing.section))?.scrollIntoView(at);
  } else document.querySelector(".stats-sections")?.scrollIntoView(at);
}

/**
 * The key, in a history entry's state, of the search the reader had there (normalized, `""` for
 * none), beside `SCROLL_STATE_KEY`'s place: back and forward restore a place only under the
 * search it was left under, as another hides other cards.
 */
export const QUERY_STATE_KEY = "statsQuery";

/** The search the current entry was left under (`QUERY_STATE_KEY`), `""` when it has none. */
function savedQuery(): string {
  const state: unknown = window.history.state;
  if (state === null || typeof state !== "object") return "";
  const query = (state as Record<string, unknown>)[QUERY_STATE_KEY];
  return typeof query === "string" ? query : "";
}

/** Writes `query` in the current entry's state (`QUERY_STATE_KEY`), keeping the rest, if it is not there. */
function saveQuery(query: string): void {
  const state: unknown = window.history.state;
  const kept = state !== null && typeof state === "object" ? (state as Record<string, unknown>) : {};
  if (kept[QUERY_STATE_KEY] === query) return;
  try {
    window.history.replaceState({ ...kept, [QUERY_STATE_KEY]: query }, "");
  } catch {
    // A browser that limits how often the state may change (Safari) keeps the last one written.
  }
}

/** The first card shown whose bottom is below the pinned top: the one a reader sees first under the bar. */
function firstCardUnderBar(): Element | null {
  const edge = pinnedTop();
  for (const card of Array.from(document.querySelectorAll(".stats-sections .stats-card"))) {
    const box = card.getBoundingClientRect();
    if (box.height > 0 && box.bottom > edge) return card;
  }
  return null;
}

/** The words of the search's hidden status line: "1 stat matches", "3 stats match". */
function statusWords(count: number): string {
  return `${countLabel(count, ["stat", "stats"])} ${count === 1 ? "matches" : "match"}`;
}

type SectionCounts = Record<TabId, number>;
/** Each section's registry, made once. */
type SectionRegistries = Readonly<Record<TabId, MatchRegistry>>;

/**
 * Each section's count of matching cards, from its registry, followed as they change: the same
 * object until one does, as `useSyncExternalStore` needs.
 */
function useSectionCounts(registries: SectionRegistries): SectionCounts {
  const last = useRef<{ snapshots: MatchCount[]; counts: SectionCounts } | null>(null);
  const subscribe = useCallback(
    (onChange: () => void) => {
      const stops = TABS.map((tab) => registries[tab.id].subscribe(onChange));
      return () => stops.forEach((stop) => stop());
    },
    [registries]
  );
  const read = useCallback(() => {
    const snapshots = TABS.map((tab) => registries[tab.id].snapshot());
    const before = last.current;
    if (before && before.snapshots.every((snapshot, i) => snapshot === snapshots[i])) return before.counts;
    const counts = Object.fromEntries(TABS.map((tab, i) => [tab.id, snapshots[i].matches])) as SectionCounts;
    last.current = { snapshots, counts };
    return counts;
  }, [registries]);
  return useSyncExternalStore(subscribe, read);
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
 * Keeps the place fresh: the window's `scrollY` written in the current entry (`saveScrollPlace`)
 * once the scroll has been still for `HOLD_QUIET_MS` (one write a pause), at once when the page is
 * left for another document, and forgotten when back or forward has made another entry the
 * current one.
 */
function useFreshPlace(): void {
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
        saveScrollPlace();
      }, HOLD_QUIET_MS);
    };
    const onLeave = () => {
      if (timer === null) return;
      stop();
      saveScrollPlace();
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
}

/**
 * The stats' home, `/stats` and `/stats/<tab>`: every tab as a section of one page, in `TABS`'
 * order, under a pinned bar (`PinnedBar`) of the filter, which lives in the address, and the
 * section buttons (`SectionNav`), which carry it. Around the sections the card titles are `h4`
 * (`TitleLevelContext`), under each tab's `h3` groups and the sections' `h2` headings.
 *
 * - A press of a section's button lights it at once and keeps it lit until the scroll it makes
 *   has ended (`SectionNav`'s `onPressEnd`), puts its address in the history (`navigate`, leaving the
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
 * - The search box (`StatSearchBox`) narrows the page to the cards whose title matches its query
 *   (`StatQueryContext`, normalized): each section counts its matches (a registry each), which its
 *   button shows while there is a query, and hides with none; with no match anywhere the page says
 *   so, and a hidden status line says how many match. The query is this page's state, never the
 *   address: a filter change, a press and back and forward keep it, a reload or another page
 *   forgets it. Each change to another query scrolls the sections' top just under the bar; clearing
 *   it brings the card that was first under the bar back there. Each entry keeps the query it was
 *   left under (`QUERY_STATE_KEY`), and back or forward restores an entry's place only under that
 *   query, else lands as a load does (its section, or the sections' top under a query).
 */
export default function StatsPage({ route }: PageProps): JSX.Element {
  const stats = useStats();
  const deferred = useDeferredValue(stats);
  const { pathname, search: locationSearch } = useLocation();
  const [panelOpen, setPanelOpen] = useState(false);
  const [typedQuery, setTypedQuery] = useState("");
  const query = normalizeQuery(typedQuery);
  const [registries] = useState(
    () => Object.fromEntries(TABS.map((tab) => [tab.id, createMatchRegistry()])) as SectionRegistries
  );
  const counts = useSectionCounts(registries);
  const routed: TabId = route.page === "tab" ? route.tab : "overview";
  const [lit, setLit] = useState<TabId>(routed);
  const hasStats = stats !== null;

  // Whether a press's scroll is under way: its button stays lit until SectionNav says the scroll
  // has ended (`onPressEnd`).
  const pressScrolling = useRef(false);
  // A landing waiting for its frames, its frames' cancel, the count of landings and presses (only
  // the latest lands again when the fonts come), whether the reader has moved the page since the
  // last landing, and the stop of the listeners that tell.
  const pending = useRef<Landing | null>(null);
  const cancelFrames = useRef<() => void>(() => undefined);
  const landings = useRef(0);
  const moved = useRef(false);
  const stopWatchingReader = useRef<() => void>(() => undefined);
  // The section and filter the page last decided where to land for, null before the first draw.
  const scrolledFor = useRef<{ routed: TabId; filter: string } | null>(null);
  const live = useRef(true);
  // The query now, for the landing (which a new query does not run again); the query the page
  // last scrolled for; and the card to bring back under the bar once a cleared search has drawn.
  const queryNow = useRef(query);
  const scrolledForQuery = useRef(query);
  const keepInView = useRef<Element | null>(null);

  const updateLit = useCallback(() => {
    if (!pressScrolling.current) setLit(sectionOnScreen());
  }, []);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      cancelFrames.current();
      stopWatchingReader.current();
    };
  }, []);

  // The lit button follows the page, once a frame at most, but not through a press's scroll.
  useEffect(() => {
    let frame = 0;
    const onMove = () => {
      if (pressScrolling.current) return;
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
    if (hasStats) updateLit();
  });

  useFreshPlace();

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
        stopWatchingReader.current();
        for (const kind of READER_MOVES) window.addEventListener(kind, onMove, options);
        const done = () => {
          for (const kind of READER_MOVES) window.removeEventListener(kind, onMove, options);
        };
        stopWatchingReader.current = done;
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

  useLayoutEffect(() => {
    queryNow.current = query;
  });

  // Where the page scrolls itself: on its first draw, and when back or forward changes the
  // section or the filter; never for a press, a link or a chip (a push), which scroll themselves
  // or keep the place. It lands once the sections have caught up with the stats (a pop to another
  // filter redraws them a moment after the bar), so what they change moves nothing after it. A
  // place left under another search names cards that may be hidden now: back or forward to it lands
  // as a load does.
  const filterInAddress = stats ? filterSearch(stats.filter) : "";
  const caughtUp = stats !== null && (deferred ?? stats) === stats;
  useLayoutEffect(() => {
    if (!hasStats) return undefined;
    const before = scrolledFor.current;
    scrolledFor.current = { routed, filter: filterInAddress };
    if (before === null || before.routed !== routed || before.filter !== filterInAddress) {
      const kind = lastNavigation();
      const newSection = before === null || before.routed !== routed;
      if (before !== null && kind !== "pop") {
        pending.current = null;
      } else {
        const y = kind === "pop" ? savedScrollPlace() : null;
        if (y !== null && savedQuery() !== queryNow.current) {
          pending.current = routed !== "overview" ? { section: routed } : queryNow.current !== "" ? { sections: true } : null;
        } else {
          pending.current = y !== null ? { y } : routed === "overview" || !newSection ? null : { section: routed };
        }
      }
    }
    // A landing still waiting (for the sections, or StrictMode's second run) is scheduled again.
    if (pending.current !== null && caughtUp) landSoon(pending.current);
    return () => cancelFrames.current();
  }, [hasStats, routed, filterInAddress, caughtUp, landSoon]);

  const onPress = useCallback(
    (id: TabId) => {
      // The press is the reader's: no landing comes after it, not even the fonts'.
      cancelFrames.current();
      pending.current = null;
      landings.current += 1;
      moved.current = true;
      setLit(id);
      pressScrolling.current = true;
      navigate(routePath({ page: "tab", tab: id }) + filterInAddress, { scroll: "none" });
      const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const behavior: ScrollBehavior = reduced ? "auto" : "smooth";
      if (id === "overview") window.scrollTo({ top: 0, behavior });
      else document.getElementById(sectionHeadingId(id))?.scrollIntoView({ block: "start", behavior });
    },
    [filterInAddress]
  );

  const onPressEnd = useCallback(() => {
    pressScrolling.current = false;
    updateLit();
  }, [updateLit]);

  // A change to another query scrolls the sections' top just under the bar, so the matches show
  // from the first; clearing it brings back under the bar the card that was first there. Either
  // is the reader's: no landing comes after it, not even the fonts'.
  useLayoutEffect(() => {
    if (scrolledForQuery.current === query) return;
    scrolledForQuery.current = query;
    cancelFrames.current();
    pending.current = null;
    landings.current += 1;
    moved.current = true;
    const card = keepInView.current;
    keepInView.current = null;
    if (query !== "") goTo({ sections: true });
    else card?.scrollIntoView({ block: "start", behavior: "auto" });
  }, [query]);

  // The current entry keeps the query (once the landing has read the one it was left under).
  useLayoutEffect(() => {
    if (hasStats) saveQuery(query);
  }, [hasStats, query, pathname, locationSearch]);

  const onType = (next: string) => {
    if (query !== "" && normalizeQuery(next) === "") keepInView.current = firstCardUnderBar();
    setTypedQuery(next);
  };

  if (!stats) return <></>; // the records are on their way (StatsApp shows them once they come)
  const shown = deferred ?? stats;
  const matching = TABS.reduce((sum, tab) => sum + counts[tab.id], 0);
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
            <StatSearchBox value={typedQuery} onChange={onType} />
          </div>
          <SectionNav
            lit={lit}
            search={filterInAddress}
            onPress={onPress}
            onPressEnd={onPressEnd}
            counts={query !== "" ? counts : undefined}
          />
        </div>
      </PinnedBar>
      <div className="stats-search-status" role="status">
        {query !== "" ? statusWords(matching) : ""}
      </div>
      <StatQueryContext.Provider value={query}>
        <TitleLevelContext.Provider value={4}>
          <div className="stats-sections" aria-busy={shown !== stats ? "true" : undefined}>
            {query !== "" && matching === 0 && <p className="stats-no-match">{`No stats match “${query}”.`}</p>}
            {TABS.map((tab) => (
              <StatsSection key={tab.id} tab={tab} stats={shown} registry={registries[tab.id]} />
            ))}
          </div>
        </TitleLevelContext.Provider>
      </StatQueryContext.Provider>
    </>
  );
}

import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStatsData } from "./api";
import type { StatsData } from "./record";
import { parseRoute, resetNavigationForTests, SCROLL_STATE_KEY, useLocation, type TabId } from "./routes";
import StatsPage, { QUERY_STATE_KEY } from "./StatsPage";
import { RivalsTab } from "./tabs/RivalsTab";
import { renderWithSlot } from "./testPinnedSlot";
import { makeData, makeRecord, makeSeats } from "./testRecords";

vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useStatsData: vi.fn(),
}));
// Every tab but ROLES & CARDS is a stub, so the page's own parts are what these tests draw: a line
// and a few cards by their real titles, for the search. RIVALS' stub counts its draws, and ENDINGS'
// draws one card only while games count, so a filter change moves the counts.
vi.mock("./tabs/OverviewTab", async () => {
  const { StatCard } = await import("./StatCard");
  return {
    OverviewTab: () => (
      <>
        <p>overview tab</p>
        <StatCard title="Win streak" definition="d" />
        <StatCard title="Win rate" definition="d" />
        <StatCard title="Hot hand" definition="d" />
      </>
    ),
  };
});
vi.mock("./tabs/VotesTab", async () => {
  const { StatCard } = await import("./StatCard");
  return {
    VotesTab: () => (
      <>
        <p>votes tab</p>
        <StatCard title="JA RATE" definition="d" />
        <StatCard title="TIMES EXECUTED" definition="d" />
      </>
    ),
  };
});
vi.mock("./tabs/RivalsTab", async () => {
  const { StatCard } = await import("./StatCard");
  return {
    RivalsTab: vi.fn(() => (
      <>
        <p>rivals tab</p>
        <StatCard title="Closest rivalry" definition="d" />
      </>
    )),
  };
});
vi.mock("./tabs/EndingsTab", async () => {
  const { StatCard } = await import("./StatCard");
  return {
    EndingsTab: ({ stats }: { stats: { counted: readonly unknown[] } }) => (
      <>
        <p>endings tab</p>
        <StatCard title="Liberal win rate by player count" definition="d" />
        <StatCard title="Game length" definition="d" />
        {stats.counted.length > 0 && <StatCard title="Rate of fastest wins" definition="d" />}
      </>
    ),
  };
});
vi.mock("./tabs/ActivityTab", async () => {
  const { StatCard } = await import("./StatCard");
  return {
    ActivityTab: () => (
      <>
        <p>activity tab</p>
        <StatCard title="Decision times" definition="d" />
      </>
    ),
  };
});
vi.mock("./tabs/RecordsTab", async () => {
  const { StatCard } = await import("./StatCard");
  return {
    RecordsTab: () => (
      <>
        <p>records tab</p>
        <StatCard title="Longest win streak" definition="d" />
        <StatCard title="Current streaks" definition="d" />
      </>
    ),
  };
});

const IDS: TabId[] = ["overview", "roles", "votes", "rivals", "endings", "activity", "records"];
const HEADINGS = ["Overview", "Roles & cards", "Votes & powers", "Rivals", "Endings", "Activity", "Records"];

const HOUR = 60 * 60 * 1000;
const start = new Date(2026, 10, 1, 20, 0).getTime();
/** Ten games of players 1 to 5, an hour apart. */
const data: StatsData = makeData(
  Array.from({ length: 10 }, (_, i) =>
    makeRecord({
      id: `g${i + 1}`,
      startedAt: start + i * HOUR,
      endedAt: start + i * HOUR + 30 * 60_000,
      seats: makeSeats(["LIBERAL", "LIBERAL", "FASCIST", "LIBERAL", "HITLER"]),
    })
  )
);

let loaded = true;

/** The page as StatsApp draws it: its route from the address. */
function Page(): JSX.Element {
  const { pathname } = useLocation();
  return <StatsPage data={data} route={parseRoute(pathname)} />;
}

function openAt(path: string) {
  history.replaceState(null, "", path);
  return renderWithSlot(<Page />);
}

/** Animation frames, run by the test: `frames(2)` runs what two frames would. */
let queued = new Map<number, FrameRequestCallback>();
let nextFrame = 1;
function frames(count: number): void {
  for (let i = 0; i < count; i++) {
    const now = Array.from(queued.values());
    queued = new Map();
    act(() => now.forEach((run) => run(0)));
  }
}

const nav = () => within(screen.getByRole("navigation", { name: "Stats sections" }));
const button = (label: string) => nav().getByRole("link", { name: label });
const litLabels = () =>
  nav()
    .getAllByRole("link")
    .filter((a) => a.getAttribute("aria-current") === "location")
    .map((a) => a.textContent);
const scrollIntoView = () => vi.mocked(Element.prototype.scrollIntoView);
/** The ids of the elements `scrollIntoView` was called on, in order. */
const scrolledTo = () => scrollIntoView().mock.contexts.map((el) => (el as Element).id);
const openPlayers = () => fireEvent.click(screen.getByRole("button", { name: /^Players: / }));
const chip = (name: string) => within(screen.getByRole("group", { name: "Players" })).getByRole("button", { name });
/** Whether the Players panel's chip for `name` is on (the panel opened if it is shut). */
function chipPressed(name: string): boolean {
  if (!screen.queryByRole("group", { name: "Players" })) openPlayers();
  return chip(name).getAttribute("aria-pressed") === "true";
}

const field = () => screen.getByRole<HTMLInputElement>("searchbox", { name: "Search stats" });
/** Types `text` in the search box, as one change. */
const type = (text: string) => fireEvent.change(field(), { target: { value: text } });
/** The titles of the cards shown, in the page's order. */
const shownTitles = () =>
  Array.from(document.querySelectorAll<HTMLElement>(".stats-sections .stats-card"))
    .filter((card) => card.closest("[hidden]") === null)
    .map((card) => card.querySelector(".stats-card-title")!.textContent);
const sectionHidden = (id: TabId) => document.getElementById(`stats-${id}`)!.hidden;
const statusLine = () => document.querySelector(".stats-search-status")!.textContent;
const sectionsTop = () => document.querySelector(".stats-sections");

/** Puts each section's top at the given place in the window (others far below), the page tall. */
function placeSections(tops: Partial<Record<TabId, number>>): void {
  Object.defineProperty(document.documentElement, "scrollHeight", { value: 100_000, configurable: true });
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const id = this.id.replace(/^stats-/, "") as TabId;
    const top = IDS.includes(id) ? tops[id] ?? 50_000 : 0;
    return { top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top } as DOMRect;
  });
}

beforeEach(() => {
  loaded = true;
  vi.mocked(useStatsData).mockImplementation(() => ({ data: loaded ? data : null, error: null }));
  vi.mocked(RivalsTab).mockClear();
  resetNavigationForTests();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("scrollTo", vi.fn());
  queued = new Map();
  vi.stubGlobal("requestAnimationFrame", (run: FrameRequestCallback) => {
    queued.set(nextFrame, run);
    return nextFrame++;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => queued.delete(id));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  delete (document.documentElement as { scrollHeight?: unknown }).scrollHeight;
  delete (document as { fonts?: unknown }).fonts;
  history.replaceState(null, "", "/stats");
});

describe("StatsPage", () => {
  it("drawsTheSevenSectionsInOrder", () => {
    const { container } = openAt("/stats");
    const sections = Array.from(container.querySelectorAll(".stats-sections > section"));
    expect(sections.map((s) => s.id)).toEqual(IDS.map((id) => `stats-${id}`));
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(HEADINGS);
    for (const id of IDS) {
      expect(screen.getByRole("region", { name: HEADINGS[IDS.indexOf(id)] })).toHaveAttribute("id", `stats-${id}`);
    }
    expect(screen.getByText("rivals tab")).toBeInTheDocument();
  });

  it("nestsTheHeadings", () => {
    openAt("/stats");
    const roles = within(document.getElementById("stats-roles")!);
    expect(roles.getByRole("heading", { name: "Roles" })).toHaveProperty("tagName", "H3");
    expect(roles.getByRole("heading", { name: "Role split" })).toHaveProperty("tagName", "H4");
  });

  it("putsTheFilterAndButtonsInTheBar", () => {
    const { container } = openAt("/stats");
    const bar = within(container.querySelector<HTMLElement>(".stats-bar-slot .pinned-bar")!);
    expect(bar.getByRole("button", { name: /^Players: / })).toBeInTheDocument();
    expect(bar.getByRole("switch", { name: "Include games with Bots" })).toBeInTheDocument();
    expect(bar.getByRole("navigation", { name: "Stats sections" })).toBeInTheDocument();
    expect(container.querySelector(".stats-bar-row .filter-bar")).not.toBeNull();
  });

  it("aSectionAddressLightsItsButton", () => {
    placeSections({ overview: -2000, roles: 0, votes: 600 });
    openAt("/stats/roles");
    expect(litLabels()).toEqual(["ROLES & CARDS"]);
  });

  it("aChipChangesTheAddressAndKeepsThePath", () => {
    openAt("/stats/roles");
    openPlayers();
    fireEvent.click(chip("P1"));
    expect(location.pathname + location.search).toBe("/stats/roles?players=2,3,4,5");
  });

  it("aChipChangeKeepsTheRestOfTheFilter", () => {
    openAt("/stats?players=1,2,3&cpu=1");
    openPlayers();
    fireEvent.click(chip("P2"));
    expect(location.pathname + location.search).toBe("/stats?players=1,3&cpu=1");
  });

  it("theButtonsCarryTheFilter", () => {
    openAt("/stats?players=1,3");
    for (const link of nav().getAllByRole("link")) expect(link.getAttribute("href")).toMatch(/\?players=1,3$/);
    expect(button("ENDINGS")).toHaveAttribute("href", "/stats/endings?players=1,3");
  });

  it("theButtonsCarryTheFilterAsTheAddressSpellsIt", () => {
    openAt("/stats?cpu=1&players=3,1");
    expect(button("RIVALS")).toHaveAttribute("href", "/stats/rivals?players=1,3&cpu=1");
  });

  it("nothingUntilTheRecordsArrive", () => {
    loaded = false;
    const { container } = openAt("/stats");
    expect(container.querySelector("section")).toBeNull();
    expect(container.querySelector(".stats-bar-slot")).toBeEmptyDOMElement();
  });

  it("aPressLightsScrollsAndPushes", () => {
    openAt("/stats?players=1,2,3");
    fireEvent.click(button("VOTES & POWERS"));
    expect(litLabels()).toEqual(["VOTES & POWERS"]);
    expect(scrolledTo()).toEqual(["stats-votes-heading"]);
    expect(scrollIntoView()).toHaveBeenCalledWith({ block: "start", behavior: "smooth" });
    expect(location.pathname + location.search).toBe("/stats/votes?players=1,2,3");
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("aPressHoldsItsButtonUntilItsScrollEnds", () => {
    openAt("/stats");
    // ACTIVITY on screen once the scroll is done, and on the way there.
    placeSections({ overview: -3000, roles: -2000, votes: -1000, rivals: -500, endings: -200, activity: 0 });
    fireEvent.click(button("VOTES & POWERS"));
    fireEvent.scroll(window);
    frames(1);
    expect(litLabels(), "held through the scroll").toEqual(["VOTES & POWERS"]);
    // A phone's row of buttons ending its own sideways scroll is not the page's end.
    fireEvent(nav().getByRole("link", { name: "RECORDS" }).parentElement!, new Event("scrollend"));
    frames(1);
    expect(litLabels(), "held past the row's scroll").toEqual(["VOTES & POWERS"]);
    fireEvent(document, new Event("scrollend", { bubbles: true }));
    expect(litLabels(), "the lit rule once the scroll ends").toEqual(["ACTIVITY"]);
  });

  it("overviewsPressGoesToTheTop", () => {
    openAt("/stats/endings");
    frames(2);
    scrollIntoView().mockClear();
    fireEvent.click(button("OVERVIEW"));
    expect(window.scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }));
    expect(scrollIntoView()).not.toHaveBeenCalled();
    expect(location.pathname).toBe("/stats");
    expect(litLabels()).toEqual(["OVERVIEW"]);
  });

  it("aLoadOfASectionAddressScrollsToIt", () => {
    openAt("/stats/votes");
    frames(1);
    expect(scrollIntoView(), "not before the second frame").not.toHaveBeenCalled();
    frames(1);
    expect(scrolledTo()).toEqual(["stats-votes-heading"]);
    expect(scrollIntoView()).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
  });

  it("aLoadOfTheHomeScrollsNothing", () => {
    openAt("/stats");
    frames(3);
    expect(scrollIntoView()).not.toHaveBeenCalled();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("aPopRestoresThePlaceLeft", () => {
    openAt("/stats");
    frames(2);
    act(() => {
      history.replaceState({ [SCROLL_STATE_KEY]: 1200 }, "", "/stats/endings");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    frames(1);
    expect(window.scrollTo).not.toHaveBeenCalled();
    frames(1);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 1200);
    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  it("aPopToAnotherFilterRestoresThePlace", () => {
    openAt("/stats/votes?players=1,2,3");
    frames(2);
    scrollIntoView().mockClear();
    act(() => {
      history.replaceState({ [SCROLL_STATE_KEY]: 900 }, "", "/stats/votes?players=1,2");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(chipPressed("P3")).toBe(false);
    frames(1);
    expect(window.scrollTo).not.toHaveBeenCalled();
    frames(1);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 900);
    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  it("aPopToAnotherFilterWithNoPlaceScrollsNothing", () => {
    openAt("/stats/votes?players=1,2,3");
    frames(2);
    scrollIntoView().mockClear();
    act(() => {
      history.replaceState(null, "", "/stats/votes?players=1,2");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    frames(3);
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  it("aChipScrollsNothing", () => {
    openAt("/stats/votes");
    frames(2);
    scrollIntoView().mockClear();
    openPlayers();
    fireEvent.click(chip("P2"));
    expect(window.location.search).toBe("?players=1,3,4,5");
    frames(3);
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(scrollIntoView()).not.toHaveBeenCalled();
  });

  it("aPopWithNoPlaceLandsAtItsSection", () => {
    openAt("/stats");
    frames(2);
    act(() => {
      history.replaceState(null, "", "/stats/endings");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    frames(2);
    expect(scrolledTo()).toEqual(["stats-endings-heading"]);
  });

  it("aPressScrollsNothingFromTheEffect", () => {
    openAt("/stats");
    frames(2);
    fireEvent.click(button("VOTES & POWERS"));
    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
    frames(3);
    expect(scrollIntoView()).toHaveBeenCalledTimes(1);
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it("theFontsLandItAgainUnlessTheReaderMoved", async () => {
    for (const reader of ["still", "wheel"]) {
      let fontsIn!: () => void;
      const ready = new Promise<void>((resolve) => (fontsIn = resolve));
      Object.defineProperty(document, "fonts", { value: { ready }, configurable: true });
      scrollIntoView().mockClear();
      const { unmount } = openAt("/stats/records");
      frames(2);
      expect(scrollIntoView(), reader).toHaveBeenCalledTimes(1);
      if (reader === "wheel") dispatchEvent(new WheelEvent("wheel"));
      await act(async () => {
        fontsIn();
        await ready;
      });
      expect(scrolledTo(), reader).toEqual(
        reader === "still" ? ["stats-records-heading", "stats-records-heading"] : ["stats-records-heading"]
      );
      unmount();
    }
  });

  it("keepsThePlaceFresh", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openAt("/stats");
    const scrollY = vi.spyOn(window, "scrollY", "get").mockReturnValue(500);
    dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(149));
    expect(history.state?.[SCROLL_STATE_KEY]).toBeUndefined();
    act(() => vi.advanceTimersByTime(1));
    expect(history.state?.[SCROLL_STATE_KEY]).toBe(500);
    expect(location.pathname).toBe("/stats");

    const replace = vi.spyOn(history, "replaceState");
    scrollY.mockReturnValue(700);
    dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(50));
    dispatchEvent(new Event("scroll"));
    act(() => vi.advanceTimersByTime(150));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(history.state?.[SCROLL_STATE_KEY]).toBe(700);
  });

  it("aBackForgetsAPlaceNotYetWritten", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    openAt("/stats");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(900);
    dispatchEvent(new Event("scroll"));
    act(() => {
      history.replaceState({ [SCROLL_STATE_KEY]: 40 }, "", "/stats/votes");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    act(() => vi.advanceTimersByTime(200));
    expect(history.state?.[SCROLL_STATE_KEY], "the entry gone back to keeps its own place").toBe(40);
  });

  it("isBusyWhileTheSectionsLag", async () => {
    const { container } = openAt("/stats");
    const sections = container.querySelector(".stats-sections")!;
    expect(sections).not.toHaveAttribute("aria-busy");
    // Each change's old value: none, then "true".
    const seen: (string | null)[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) seen.push(record.oldValue);
    });
    observer.observe(sections, { attributes: true, attributeFilter: ["aria-busy"], attributeOldValue: true });
    openPlayers();
    fireEvent.click(chip("P1"));
    await act(async () => undefined);
    for (const record of observer.takeRecords()) seen.push(record.oldValue);
    observer.disconnect();
    expect(seen, "aria-busy set, then taken off").toEqual([null, "true"]);
    expect(sections).not.toHaveAttribute("aria-busy");
    expect(location.search).toBe("?players=2,3,4,5");
  });

  it("aBarRenderDrawsNoSection", () => {
    openAt("/stats");
    const draws = vi.mocked(RivalsTab).mock.calls.length;
    expect(draws).toBeGreaterThan(0);
    openPlayers();
    expect(screen.getByRole("group", { name: "Players" })).toBeVisible();
    fireEvent.click(button("VOTES & POWERS"));
    expect(vi.mocked(RivalsTab).mock.calls.length).toBe(draws);
  });
  describe("search", () => {
    it("theBoxIsInTheBarRow", () => {
      const { container } = openAt("/stats");
      const row = within(container.querySelector<HTMLElement>(".stats-bar-slot .stats-bar-row")!);
      const players = row.getByRole("button", { name: /^Players: / });
      const box = row.getByRole("searchbox", { name: "Search stats" });
      expect(players.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(box).toHaveValue("");
    });

    it("aSearchNarrowsThePage", () => {
      openAt("/stats");
      expect(shownTitles()).toContain("Role split");
      type("streak");
      expect(shownTitles()).toEqual(["Win streak", "Longest win streak", "Current streaks"]);
      for (const title of shownTitles()) expect(title!.toLowerCase()).toContain("streak");
      expect(sectionHidden("overview")).toBe(false);
      expect(sectionHidden("records")).toBe(false);
      expect(sectionHidden("roles")).toBe(true);
      expect(screen.getByRole("heading", { name: "Win streak" }).querySelector("mark")).toHaveTextContent("streak");
    });

    it("theButtonsCountTheirMatches", () => {
      openAt("/stats");
      expect(nav().getByRole("link", { name: "OVERVIEW" })).toBeInTheDocument();
      type("streak");
      expect(nav().getByRole("link", { name: "OVERVIEW 1 match" })).not.toHaveAttribute("aria-disabled");
      expect(nav().getByRole("link", { name: "RECORDS 2 matches" })).not.toHaveAttribute("aria-disabled");
      const roles = nav().getByRole("link", { name: "ROLES & CARDS no matches" });
      expect(roles).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(roles);
      expect(location.pathname, "a button at 0 does nothing").toBe("/stats");
      type("");
      expect(nav().getByRole("link", { name: "ROLES & CARDS" })).not.toHaveAttribute("aria-disabled");
    });

    it("theNoMatchLine", () => {
      openAt("/stats");
      expect(screen.queryByText(/^No stats match/)).toBeNull();
      type("zzz");
      expect(screen.getByText("No stats match “zzz”.")).toBeInTheDocument();
      for (const id of IDS) expect(sectionHidden(id), id).toBe(true);
      expect(statusLine()).toBe("0 stats match");
    });

    it("theStatusCounts", () => {
      openAt("/stats");
      expect(statusLine()).toBe("");
      type("streak");
      expect(statusLine()).toBe("3 stats match");
      type("hot hand");
      expect(statusLine()).toBe("1 stat matches");
      type("   ");
      expect(statusLine()).toBe("");
      expect(shownTitles()).toContain("Role split");
    });

    it("aFilterChangeKeepsTheSearch", async () => {
      openAt("/stats");
      type("rate");
      // OVERVIEW 1, ROLES & CARDS' four win rates, VOTES 1 and ENDINGS 2.
      expect(statusLine()).toBe("8 stats match");
      expect(nav().getByRole("link", { name: "ENDINGS 2 matches" })).toBeInTheDocument();
      openPlayers();
      fireEvent.click(chip("P1"));
      await act(async () => undefined);
      expect(location.search).toBe("?players=2,3,4,5");
      expect(field()).toHaveValue("rate");
      expect(statusLine(), "the counts follow the new stats").toBe("7 stats match");
      expect(nav().getByRole("link", { name: "ENDINGS 1 match" })).toBeInTheDocument();
      for (const title of shownTitles()) expect(title!.toLowerCase()).toContain("rate");
    });

    it("aPressKeepsTheSearch", () => {
      openAt("/stats");
      type("rate");
      fireEvent.click(nav().getByRole("link", { name: /^ENDINGS / }));
      expect(location.pathname).toBe("/stats/endings");
      expect(field()).toHaveValue("rate");
      expect(statusLine()).toBe("8 stats match");
    });

    it("aChangeScrollsToTheSections", () => {
      openAt("/stats");
      frames(3);
      scrollIntoView().mockClear();
      type("r");
      expect(scrollIntoView().mock.contexts).toEqual([sectionsTop()]);
      expect(scrollIntoView()).toHaveBeenCalledWith({ block: "start", behavior: "auto" });
      type("ra");
      expect(scrollIntoView().mock.contexts).toEqual([sectionsTop(), sectionsTop()]);
      type("ra ");
      expect(scrollIntoView(), "the same query once trimmed").toHaveBeenCalledTimes(2);
      frames(3);
      expect(scrollIntoView(), "no landing after it").toHaveBeenCalledTimes(2);
      expect(window.scrollTo).not.toHaveBeenCalled();
    });

    it("aKeystrokeDrawsNoTabAgain", () => {
      openAt("/stats");
      const draws = vi.mocked(RivalsTab).mock.calls.length;
      expect(draws).toBeGreaterThan(0);
      type("r");
      type("ri");
      type("riv");
      expect(sectionHidden("rivals")).toBe(false);
      type("zzz");
      expect(sectionHidden("rivals")).toBe(true);
      expect(vi.mocked(RivalsTab).mock.calls.length).toBe(draws);
    });

    it("aHiddenSectionIsNeverLit", () => {
      placeSections({ overview: -2000, roles: 0, votes: 600 });
      openAt("/stats");
      expect(litLabels()).toEqual(["ROLES & CARDS"]);
      type("streak");
      expect(sectionHidden("roles")).toBe(true);
      expect(nav().getByRole("link", { name: "OVERVIEW 1 match" })).toHaveAttribute("aria-current", "location");
      expect(litLabels()).toHaveLength(1);
      expect(nav().getByRole("link", { name: "ROLES & CARDS no matches" })).not.toHaveAttribute("aria-current");
    });

    it("aPopUnderAnotherQueryLandsOnTheSection", () => {
      openAt("/stats");
      frames(2);
      act(() => {
        history.replaceState({ [SCROLL_STATE_KEY]: 1200, [QUERY_STATE_KEY]: "rate" }, "", "/stats/endings");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      frames(2);
      expect(window.scrollTo).not.toHaveBeenCalled();
      expect(scrolledTo()).toEqual(["stats-endings-heading"]);

      scrollIntoView().mockClear();
      act(() => {
        history.replaceState({ [SCROLL_STATE_KEY]: 1200, [QUERY_STATE_KEY]: "" }, "", "/stats/votes");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      frames(2);
      expect(window.scrollTo, "left under the same search").toHaveBeenCalledWith(0, 1200);
      expect(scrollIntoView()).not.toHaveBeenCalled();
    });

    it("aPopToTheTopUnderAnotherQueryLandsOnTheSections", () => {
      openAt("/stats/votes");
      frames(2);
      type("rate");
      frames(2);
      scrollIntoView().mockClear();
      vi.mocked(window.scrollTo).mockClear();
      act(() => {
        history.replaceState({ [SCROLL_STATE_KEY]: 700, [QUERY_STATE_KEY]: "" }, "", "/stats");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      frames(2);
      expect(window.scrollTo).not.toHaveBeenCalled();
      expect(scrollIntoView().mock.contexts).toEqual([sectionsTop()]);

      scrollIntoView().mockClear();
      act(() => {
        history.replaceState({ [SCROLL_STATE_KEY]: 300, [QUERY_STATE_KEY]: "rate" }, "", "/stats/roles");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      frames(2);
      expect(window.scrollTo, "left under this search").toHaveBeenCalledWith(0, 300);
      expect(scrollIntoView()).not.toHaveBeenCalled();
    });

    it("aPopToASectionTheSearchHidesLandsOnTheSections", () => {
      openAt("/stats/records");
      frames(2);
      type("streak");
      frames(2);
      expect(sectionHidden("roles")).toBe(true);
      scrollIntoView().mockClear();
      act(() => {
        history.replaceState({ [SCROLL_STATE_KEY]: 500, [QUERY_STATE_KEY]: "" }, "", "/stats/roles");
        dispatchEvent(new PopStateEvent("popstate"));
      });
      frames(2);
      expect(window.scrollTo).not.toHaveBeenCalled();
      expect(scrollIntoView().mock.contexts, "ROLES & CARDS has no heading to land at").toEqual([sectionsTop()]);
    });

    it("theQueryIsKeptInTheEntry", () => {
      openAt("/stats");
      expect(history.state?.[QUERY_STATE_KEY]).toBe("");
      type("  rate ");
      expect(history.state?.[QUERY_STATE_KEY]).toBe("rate");
      fireEvent.click(nav().getByRole("link", { name: /^ENDINGS / }));
      expect(location.pathname).toBe("/stats/endings");
      expect(history.state?.[QUERY_STATE_KEY], "the new entry too").toBe("rate");
      type("");
      expect(history.state?.[QUERY_STATE_KEY]).toBe("");
    });

    it("clearingBringsBackTheFirstCardUnderTheBar", () => {
      openAt("/stats");
      frames(3);
      type("streak");
      // The first card under the bar: every card's box at the top but RECORDS' "Current streaks".
      vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const current = this.textContent?.startsWith("Current streaks") && this.classList.contains("stats-card");
        const top = current ? 40 : -500;
        return { top, bottom: top + 100, left: 0, right: 100, width: 100, height: 100, x: 0, y: top } as DOMRect;
      });
      scrollIntoView().mockClear();
      fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
      expect(field()).toHaveValue("");
      const card = screen.getByText("Current streaks").closest("section");
      expect(scrollIntoView().mock.contexts).toEqual([card]);
      expect(shownTitles()).toContain("Role split");
    });
  });
});

import { act, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useStatsData } from "./api";
import type { StatsData } from "./record";
import { parseRoute, resetNavigationForTests, SCROLL_STATE_KEY, useLocation, type TabId } from "./routes";
import StatsPage from "./StatsPage";
import { RivalsTab } from "./tabs/RivalsTab";
import { renderWithSlot } from "./testPinnedSlot";
import { makeData, makeRecord, makeSeats } from "./testRecords";

vi.mock("./api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./api")>()),
  useStatsData: vi.fn(),
}));
// Every tab but ROLES & CARDS is a stub, so the page's own parts are what these tests draw; RIVALS'
// stub counts its draws.
vi.mock("./tabs/OverviewTab", () => ({ OverviewTab: () => <p>overview tab</p> }));
vi.mock("./tabs/VotesTab", () => ({ VotesTab: () => <p>votes tab</p> }));
vi.mock("./tabs/RivalsTab", () => ({ RivalsTab: vi.fn(() => <p>rivals tab</p>) }));
vi.mock("./tabs/EndingsTab", () => ({ EndingsTab: () => <p>endings tab</p> }));
vi.mock("./tabs/ActivityTab", () => ({ ActivityTab: () => <p>activity tab</p> }));
vi.mock("./tabs/RecordsTab", () => ({ RecordsTab: () => <p>records tab</p> }));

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
});

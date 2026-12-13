import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  lastNavigation,
  navigate,
  parseRoute,
  resetNavigationForTests,
  routePath,
  savedScrollPlace,
  saveScrollPlace,
  SCROLL_STATE_KEY,
  sectionHeadingId,
  sectionId,
  TAB_IDS,
  useLocation,
  type StatsRoute,
} from "./routes";

const cases: [string, StatsRoute][] = [
  ["/stats", { page: "tab", tab: "overview" }],
  ["/stats/", { page: "tab", tab: "overview" }],
  ["/stats/roles", { page: "tab", tab: "roles" }],
  ["/stats/records", { page: "tab", tab: "records" }],
  ["/games", { page: "games" }],
  ["/games/", { page: "games" }],
  ["/games/abc-123", { page: "game", id: "abc-123" }],
  ["/games/a%20b", { page: "game", id: "a b" }],
  ["/players", { page: "players" }],
  ["/players/7", { page: "player", number: 7 }],
  ...[
    "/players/07",
    "/players/0",
    "/players/x",
    "/players/-1",
    "/stats/overview",
    "/stats/nope",
    "/games/a/b",
    "/games/%E0%A4%A",
    // GAMES' and PLAYERS' old addresses: the entry sends them on before the page reads them
    // (followMovedStatsPath).
    "/stats/games",
    "/stats/players/7",
    "/gamesx",
    "/game",
  ].map((p) => [p, { page: "notFound" }] as [string, StatsRoute]),
];

describe("parseRoute", () => {
  it("reads every stats path", () => {
    for (const [path, route] of cases) {
      expect(parseRoute(path), path).toEqual(route);
    }
  });

  it("reads every tab", () => {
    for (const tab of TAB_IDS) {
      expect(parseRoute(routePath({ page: "tab", tab }))).toEqual({ page: "tab", tab });
    }
  });
});

describe("routePath", () => {
  it("writes each route's path, which reads back as the route", () => {
    const paths = cases.map(([, route]) => routePath(route));
    expect(paths).toEqual([
      "/stats",
      "/stats",
      "/stats/roles",
      "/stats/records",
      "/games",
      "/games",
      "/games/abc-123",
      "/games/a%20b",
      "/players",
      "/players/7",
      ...Array.from({ length: 12 }, () => "/stats"),
    ]);
    for (const [, route] of cases) {
      if (route.page !== "notFound") expect(parseRoute(routePath(route))).toEqual(route);
    }
    expect(routePath({ page: "game", id: "a/b?c" })).toBe("/games/a%2Fb%3Fc");
    expect(parseRoute(routePath({ page: "game", id: "a/b?c" }))).toEqual({ page: "game", id: "a/b?c" });
  });
});

describe("navigate and useLocation", () => {
  let scrollTo: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    history.replaceState(null, "", "/games");
    scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    resetNavigationForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("navigate pushes once and tells useLocation", () => {
    const { result } = renderHook(() => useLocation());
    expect(result.current).toEqual({ pathname: "/games", search: "" });
    const first = result.current;
    const length = history.length;

    act(() => navigate("/games/g1?x=1"));
    expect(result.current).toEqual({ pathname: "/games/g1", search: "?x=1" });
    expect(result.current).not.toBe(first);
    expect(history.length).toBe(length + 1);

    const second = result.current;
    act(() => navigate("/games/g1?x=1"));
    expect(history.length).toBe(length + 1);
    expect(result.current).toBe(second);
  });

  it("navigate scrolls to the top only for a new page", () => {
    act(() => navigate("/games/g1"));
    expect(scrollTo).toHaveBeenCalledWith(0, 0);

    history.replaceState(null, "", "/games");
    scrollTo.mockClear();
    act(() => navigate("/games?size=7"));
    expect(location.search).toBe("?size=7");
    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("the back button tells useLocation", async () => {
    const { result } = renderHook(() => useLocation());
    act(() => navigate("/players"));
    expect(result.current.pathname).toBe("/players");
    act(() => history.back());
    await waitFor(() => expect(result.current.pathname).toBe("/games"));
  });

  it("navigateCanLeaveTheScroll", () => {
    act(() => navigate("/games/g1", { scroll: "none" }));
    expect(location.pathname).toBe("/games/g1");
    expect(scrollTo).not.toHaveBeenCalled();
    act(() => navigate("/players"));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("navigateSavesThePlaceItLeaves", () => {
    history.replaceState({ kept: "yes" }, "", "/games");
    vi.spyOn(window, "scrollY", "get").mockReturnValue(640);
    const calls: string[] = [];
    const replace = vi.spyOn(history, "replaceState");
    const push = vi.spyOn(history, "pushState");
    replace.mockImplementation(function (this: History, ...args: Parameters<History["replaceState"]>) {
      calls.push("replace");
      return History.prototype.replaceState.apply(this, args);
    });
    push.mockImplementation(function (this: History, ...args: Parameters<History["pushState"]>) {
      calls.push("push");
      return History.prototype.pushState.apply(this, args);
    });
    act(() => navigate("/games/g1"));
    expect(calls).toEqual(["replace", "push"]);
    expect(replace.mock.calls[0][0]).toEqual({ kept: "yes", [SCROLL_STATE_KEY]: 640 });
    act(() => history.back());

    replace.mockClear();
    push.mockClear();
    act(() => navigate(location.pathname + location.search));
    expect(replace).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

describe("the scroll place and the sections' ids", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    history.replaceState(null, "", "/stats");
  });

  it("savesAndReadsThePlaceKeepingTheRestOfTheState", () => {
    history.replaceState({ kept: "yes" }, "", "/stats");
    expect(savedScrollPlace(), "none yet").toBeNull();
    vi.spyOn(window, "scrollY", "get").mockReturnValue(321);
    saveScrollPlace();
    expect(history.state).toEqual({ kept: "yes", [SCROLL_STATE_KEY]: 321 });
    expect(savedScrollPlace()).toBe(321);
    for (const state of [null, "a string", { [SCROLL_STATE_KEY]: "12" }, { [SCROLL_STATE_KEY]: Number.NaN }]) {
      history.replaceState(state, "", "/stats");
      expect(savedScrollPlace(), JSON.stringify(state)).toBeNull();
    }
  });

  it("namesEachSectionAndItsHeading", () => {
    expect(TAB_IDS.map(sectionId)).toEqual(TAB_IDS.map((tab) => `stats-${tab}`));
    expect(sectionHeadingId("votes")).toBe("stats-votes-heading");
  });
});

describe("lastNavigation", () => {
  beforeEach(() => {
    history.replaceState(null, "", "/stats");
    vi.stubGlobal("scrollTo", vi.fn());
    resetNavigationForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetNavigationForTests();
  });

  it("lastNavigationFollowsLoadPushAndPop", () => {
    expect(lastNavigation()).toBe("load");
    navigate("/stats/votes");
    expect(lastNavigation()).toBe("push");
    // Before any component listens: routes.ts follows the history itself.
    dispatchEvent(new PopStateEvent("popstate"));
    expect(lastNavigation()).toBe("pop");
    navigate("/stats/roles");
    expect(lastNavigation()).toBe("push");
  });

  it("aBackFromAnotherDocumentStartsAsAPop", () => {
    // jsdom has no navigation timing: the test gives the page its navigation entry.
    const entries = vi.fn((): unknown[] => [{ type: "back_forward" }]);
    Object.defineProperty(performance, "getEntriesByType", { value: entries, configurable: true });
    try {
      resetNavigationForTests();
      expect(lastNavigation()).toBe("pop");
      entries.mockReturnValue([{ type: "reload" }]);
      resetNavigationForTests();
      expect(lastNavigation()).toBe("load");
      entries.mockReturnValue([]);
      resetNavigationForTests();
      expect(lastNavigation()).toBe("load");
    } finally {
      delete (performance as { getEntriesByType?: unknown }).getEntriesByType;
    }
  });
});

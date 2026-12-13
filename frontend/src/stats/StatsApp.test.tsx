import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStatsDataForTests, STATS_LOAD_ERROR } from "./api";
import { outcomeLabel } from "./format";
import StatsApp from "./StatsApp";
import { makeData, makeRecord } from "./testRecords";

const HOUR = 60 * 60 * 1000;
const start = new Date(2026, 10, 1, 20, 0).getTime();
/** 25 games, g01 to g25, an hour apart, oldest first. */
const games = Array.from({ length: 25 }, (_, i) =>
  makeRecord({
    id: `g${String(i + 1).padStart(2, "0")}`,
    startedAt: start + i * HOUR,
    endedAt: start + i * HOUR + 30 * 60_000,
    ...(i % 2 === 1 ? { outcome: "HITLER_ELECTED" as const, winner: "FASCIST" as const } : {}),
  })
);
const data = makeData(games);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function stubFetch(...answers: Response[]) {
  const fn = vi.fn();
  for (const answer of answers) fn.mockResolvedValueOnce(answer);
  vi.stubGlobal("fetch", fn);
  return fn;
}

function openAt(path: string) {
  history.replaceState(null, "", path);
  return render(<StatsApp />);
}

const nav = () => within(screen.getByRole("navigation", { name: "Site" }));
/** The stats page's first section, once the games are shown. */
const overviewTab = () => screen.findByRole("region", { name: "Overview" });
/** Moves the page to `path` in place, as a link would (the stats home links to no game). */
const moveTo = (path: string) =>
  act(() => {
    history.pushState(null, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  });

describe("StatsApp", () => {
  beforeEach(() => {
    resetStatsDataForTests();
    vi.stubGlobal("scrollTo", vi.fn());
    // jsdom has none: the stats page lands a section's address at its heading.
    Element.prototype.scrollIntoView = vi.fn();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("the header and a loading line until the games come", async () => {
    let answer!: (r: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((r) => (answer = r)))
    );
    openAt("/stats");
    expect(screen.getByRole("banner")).toHaveTextContent("SECRET-HITLER");
    expect(screen.getByRole("status")).toHaveTextContent("Loading the games…");
    await act(async () => answer(json(data)));
    expect(await overviewTab()).toBeInTheDocument();
    expect(screen.queryByText("Loading the games…")).toBeNull();
  });

  it("a game in place, and back", async () => {
    stubFetch(json(data));
    openAt("/stats");
    await overviewTab();
    moveTo("/games/g25");
    expect(location.pathname).toBe("/games/g25");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(outcomeLabel(games[24]));
    act(() => history.back());
    await waitFor(() => expect(location.pathname).toBe("/stats"));
    expect(await overviewTab()).toBeInTheDocument();
  });

  it("the games are fetched once", async () => {
    const fetch = stubFetch(json(data));
    openAt("/stats");
    await overviewTab();
    moveTo("/games/g25");
    expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    fireEvent.click(nav().getByRole("link", { name: "GAMES" }));
    expect(await screen.findByText("25 games recorded · showing 1–20")).toBeInTheDocument();
    fireEvent.click(nav().getByRole("link", { name: "PLAYERS" }));
    expect(location.pathname).toBe("/players");
    fireEvent.click(nav().getByRole("link", { name: "STATS" }));
    expect(await overviewTab()).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("an error line when the games cannot be loaded", async () => {
    stubFetch(json({}, 503));
    openAt("/stats");
    expect(await screen.findByRole("alert")).toHaveTextContent(STATS_LOAD_ERROR);
    expect(screen.getByRole("banner")).toHaveTextContent("SECRET-HITLER");
    expect(screen.queryByRole("region", { name: "Overview" })).toBeNull();
    expect(screen.queryByRole("link", { name: "OVERVIEW" })).toBeNull();
  });

  it("a short page for an address that names nothing", async () => {
    for (const path of ["/stats/nowhere", "/players/07"]) {
      resetStatsDataForTests();
      stubFetch(json(data));
      const { unmount } = openAt(path);
      expect(await screen.findByText("This page was not found."), path).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the stats" })).toHaveAttribute("href", "/stats");
      unmount();
    }
  });

  it("pins the header and the page's bar", async () => {
    stubFetch(json(data));
    const { container } = openAt("/stats");
    expect(await overviewTab()).toHaveAttribute("id", "stats-overview");
    const top = container.querySelector(".stats-top")!;
    expect(Array.from(top.children, (el) => el.className)).toEqual(["site-header", "stats-bar-slot"]);
    const bar = top.querySelector<HTMLElement>(".stats-bar-slot > .pinned-bar")!;
    expect(within(bar).getByRole("navigation", { name: "Stats sections" })).toBeInTheDocument();
    expect(top.nextElementSibling).toBe(container.querySelector("main.stats-main"));
    // A page with no bar of its own leaves the slot empty.
    moveTo("/games/g25");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(outcomeLabel(games[24]));
    expect(top.querySelector(".stats-bar-slot")).toBeEmptyDOMElement();
  });

  it("a section's address draws the one page, and lands at its section", async () => {
    stubFetch(json(data));
    const { container } = openAt("/stats/records");
    expect(await overviewTab()).toBeInTheDocument();
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts[0]).toHaveProperty("id", "stats-records-heading");
    const sections = Array.from(container.querySelectorAll(".stats-sections > section"), (s) => s.id);
    expect(sections).toEqual([
      "stats-overview",
      "stats-roles",
      "stats-votes",
      "stats-rivals",
      "stats-endings",
      "stats-activity",
      "stats-records",
    ]);
    expect(document.title).toBe("Stats · Secret Hitler Online");
  });

  it("GAMES leaves no bar behind for a game's page", async () => {
    stubFetch(json(data));
    const { container } = openAt("/games");
    expect(await screen.findByText("25 games recorded · showing 1–20")).toBeInTheDocument();
    const slot = container.querySelector(".stats-bar-slot")!;
    expect(slot.querySelector(".pinned-bar")).not.toBeNull();
    moveTo("/games/g25");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(outcomeLabel(games[24]));
    expect(slot).toBeEmptyDOMElement();
  });

  it("the page title follows the page", async () => {
    stubFetch(json(data));
    openAt("/stats");
    await overviewTab();
    expect(document.title).toBe("Stats · Secret Hitler Online");
    moveTo("/games/g25");
    await waitFor(() => expect(document.title).toBe("Game · Secret Hitler Online"));
    act(() => {
      history.pushState(null, "", "/stats/nowhere");
      dispatchEvent(new PopStateEvent("popstate"));
    });
    await waitFor(() => expect(document.title).toBe("Not found · Secret Hitler Online"));
  });
});

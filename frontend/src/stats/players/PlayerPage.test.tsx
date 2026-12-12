import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetStatsDataForTests } from "../api";
import { DEFAULT_FILTER, parseFilter, type StatsFilter } from "../counting";
import { resetDiscordPlayersForTests, STATS_DISCORD_PATH, type DiscordPlayer } from "../discord";
import { formatLocalDate } from "../format";
import { filterGames, parseGamesFilter } from "../games/gamesFilter";
import { formatRating } from "../numbers";
import { ratingGameLine } from "../overview";
import { computePlayer } from "../player";
import { navigate } from "../routes";
import StatsApp from "../StatsApp";
import { renderWithSlot } from "../testPinnedSlot";
import { TROPHIES } from "../trophies";
import { buildStats } from "../useStats";
import PlayerPage, { PlayerView } from "./PlayerPage";
import type { StatsData } from "../record";
import { asFormatTwo } from "../testRecords";
import { formatShortDate } from "./playerText";
import { played, SAMPLE_NOW, sampleData, TZ } from "./testStats";

const data = sampleData();

/** The page's titles, in order. */
const TITLES = ["Elo", "Win rate", "Roles", "Cards as president", "As chancellor", "Votes & powers", "People", "Timing", "Latest games"];

function view(player = 1, filter: StatsFilter = DEFAULT_FILTER, records: StatsData = data, discord: DiscordPlayer | null = null) {
  const playerStats = computePlayer(buildStats(records, filter), player, SAMPLE_NOW, TZ);
  return render(<PlayerView player={playerStats} cpu={filter.cpu} now={SAMPLE_NOW} timeZone={TZ} discord={discord} />);
}

/** Ann's (player 1's) Discord account. */
const ANN_DISCORD: DiscordPlayer = {
  number: 1,
  id: "80351110224678912",
  username: "ann.on.discord",
  avatarUrl: "https://cdn.discordapp.com/avatars/80351110224678912/a1b2c3.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/5.png",
};

/** Answers the games with `data` and the Discord accounts with `discord` (a status for a failure). */
function stubRoutes(discord: { players: DiscordPlayer[] } | number = { players: [] }) {
  const fn = vi.fn(async (url: string) => {
    if (String(url).endsWith(STATS_DISCORD_PATH)) {
      return typeof discord === "number"
        ? new Response("Stats are unavailable right now.", { status: discord })
        : new Response(JSON.stringify(discord), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
  });
  vi.stubGlobal("fetch", fn);
  return fn;
}

const card = (name: string) => screen.getByRole("region", { name });
const regionNames = () => screen.getAllByRole("region").map((region) => region.querySelector("h3")?.textContent);

describe("PlayerView", () => {
  it("theCardsFollowTheSpec", () => {
    view();
    expect(regionNames()).toEqual(TITLES);
  });

  it("theHeaderSaysGamesCpuGamesAndLastPlayed", () => {
    view();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Ann$/);
    expect(within(screen.getByRole("heading", { level: 1 })).queryByRole("link")).toBeNull();
    expect(screen.getByText("6 games since 2 Oct · +1 with Bots, not counted · last played 2 days ago")).toBeInTheDocument();
    for (const label of ["Hitler Hunter", "Chancellor Hitler"]) {
      const trophy = TROPHIES.find((t) => t.label === label)!;
      expect(screen.getByText(label)).toHaveAttribute("title", trophy.rule);
    }
    expect(screen.getByRole("list", { name: "Trophies" }).children).toHaveLength(2);
  });

  it("theDiscordPillSitsBesideTheNameAndTheLineUnderIt", () => {
    const { container } = view(1, DEFAULT_FILTER, data, ANN_DISCORD);
    const title = container.querySelector(".player-title")!;
    const pill = screen.getByRole("link", { name: "ann.on.discord on Discord" });
    expect(title).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(title).toContainElement(pill);
    expect(pill).toHaveAttribute("href", "https://discord.com/users/80351110224678912");
    const line = screen.getByText(/^6 games since 2 Oct/);
    expect(title).not.toContainElement(line);
    expect(within(screen.getByRole("heading", { level: 1 })).queryByRole("link")).toBeNull();
  });

  it("noDiscordAccountMeansNoPill", () => {
    const { container } = view();
    expect(container.querySelector(".player-discord")).toBeNull();
    expect(screen.queryByRole("link", { name: /on Discord$/ })).toBeNull();
    // The line takes its own line under the name with no pill too.
    expect(container.querySelector(".player-title")).not.toContainElement(screen.getByText(/^6 games since 2 Oct/));
  });

  it("theToggleDropsTheCpuNote", () => {
    view(1, { players: null, cpu: true });
    expect(screen.getByText("7 games since 2 Oct · last played 2 days ago")).toBeInTheDocument();
    expect(screen.queryByText(/with Bots/)).toBeNull();
  });

  it("eloShowsRatingRankAndPeak", () => {
    const ann = computePlayer(buildStats(data, DEFAULT_FILTER), 1, SAMPLE_NOW, TZ);
    view();
    const elo = card("Elo");
    expect(elo).toHaveTextContent(formatRating(ann.elo!.rating));
    expect(ann.elo!.rank).not.toBeNull();
    expect(elo).toHaveTextContent(`#${ann.elo!.rank}`);
    expect(elo).toHaveTextContent(`peak ${formatRating(ann.elo!.peak)}`);
    expect(within(elo).getByRole("img", { name: "Rating history" })).toBeInTheDocument();
    expect(elo.querySelector(".player-big")).not.toHaveTextContent("provisional");
  });

  it("theEloChartHasTheCrosshairThe1500LineAndTheDaysButNoLegend", () => {
    const ann = computePlayer(buildStats(data, DEFAULT_FILTER), 1, SAMPLE_NOW, TZ);
    const games = ann.elo!.history.slice(1).map((point) => point.game!);
    view();
    const elo = card("Elo");
    const chart = within(elo).getByRole("img", { name: "Rating history" });
    expect(within(elo).getByRole("group", { name: "Rating history" })).toHaveAttribute("tabindex", "0");
    expect(within(elo).queryByRole("list", { name: "Rating history legend" })).toBeNull();
    expect(within(elo).queryAllByRole("button")).toHaveLength(0);
    expect(chart.querySelectorAll(".chart-baseline")).toHaveLength(1);
    // The days of the first, middle and last games under the plot: the start before them has none.
    const day = (i: number) => formatShortDate(games[i].startedAt, SAMPLE_NOW, TZ);
    expect(Array.from(chart.querySelectorAll(".chart-day"), (text) => text.textContent)).toEqual([day(0), day(2), day(5)]);
    const title = () => elo.querySelector(".line-chart-tooltip-title")?.textContent;
    const rows = () =>
      Array.from(elo.querySelectorAll(".line-chart-row"), (row) => [
        row.querySelector(".line-chart-row-name")?.textContent,
        row.querySelector(".line-chart-row-value")?.textContent,
      ]);
    // A tap at the right edge: the last game and the rating after it.
    fireEvent.pointerDown(chart, { clientX: 312, clientY: 2, pointerType: "touch" });
    expect(title()).toBe(ratingGameLine(games[5], TZ));
    expect(rows()).toEqual([["Ann", formatRating(ann.elo!.rating)]]);
    // The keys: Home is the start.
    fireEvent.keyDown(within(elo).getByRole("group", { name: "Rating history" }), { key: "Home" });
    expect(title()).toBe("Start");
    expect(rows()).toEqual([["Ann", "1500"]]);
  });

  it("aProvisionalPlayersEloSaysSo", () => {
    view(6);
    expect(card("Elo").querySelector(".player-big")).toHaveTextContent("provisional");
    expect(card("Elo")).not.toHaveTextContent("#");
  });

  it("latestGamesLinkToTheirGames", () => {
    view();
    const rows = within(card("Latest games")).getAllByRole("row");
    expect(rows).toHaveLength(5);
    expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/games/unf");
    const cpuRow = rows.find((row) => within(row).getByRole("link").getAttribute("href") === "/games/cpu")!;
    expect(cpuRow.querySelector(".games-row-cpu")).toHaveTextContent(/^Bots$/);
    expect(rows.filter((row) => row.textContent!.includes("Bots"))).toHaveLength(1);
    expect(rows[0]).toHaveTextContent("unfinished");
    expect(rows[1]).toHaveTextContent(/Liberal.*won.*Liberal policies/);
  });

  it("latestGamesNameTheirBotsLevel", () => {
    const seats: [number | null, "LIBERAL" | "FASCIST" | "HITLER"][] = [[1, "LIBERAL"], [2, "LIBERAL"], [null, "LIBERAL"], [null, "FASCIST"], [null, "HITLER"]];
    // An hour after "unf", Ann's newest game.
    const base = played("hard", [2026, 11, 14], seats, "LIBERAL_POLICIES");
    const hard = asFormatTwo({ ...base, startedAt: base.startedAt + 3_600_000, endedAt: base.endedAt + 3_600_000 }, "HARD");
    view(1, DEFAULT_FILTER, { players: data.players, games: [...data.games, hard] });
    const rows = within(card("Latest games")).getAllByRole("row");
    expect(within(rows[0]).getByRole("link")).toHaveAttribute("href", "/games/hard");
    const tagOf = (id: string) =>
      rows.find((row) => within(row).getByRole("link").getAttribute("href") === `/games/${id}`)!.querySelector(".games-row-cpu");
    expect(tagOf("hard")).toHaveTextContent(/^Hard bots$/);
    expect(tagOf("cpu")).toHaveTextContent(/^Bots$/);
  });

  it("aGamePastMidnightShowsTheDayItStartedAsGamesDoes", () => {
    // Ann's newest game starts at 23:50 UTC on 14 Nov and ends at 00:30 on the 15th.
    const late = {
      ...played("late", [2026, 11, 14], [[1, "LIBERAL"], [2, "LIBERAL"], [3, "LIBERAL"], [4, "FASCIST"], [5, "HITLER"]], "LIBERAL_POLICIES"),
      startedAt: Date.UTC(2026, 10, 14, 23, 50),
      endedAt: Date.UTC(2026, 10, 15, 0, 30),
    };
    view(1, DEFAULT_FILTER, { players: data.players, games: [...data.games, late] });
    const first = within(card("Latest games")).getAllByRole("row")[0];
    expect(within(first).getByRole("link")).toHaveAttribute("href", "/games/late");
    expect(within(first).getByRole("link")).toHaveTextContent(/^14 Nov$/);
    expect(formatLocalDate(late.startedAt, TZ)).toContain("14 Nov");
  });

  it("allGamesOpensGamesFilteredToThem", () => {
    view();
    const all = within(card("Latest games")).getByRole("link", { name: /^All 8 games/ });
    const href = all.getAttribute("href")!;
    expect(href.startsWith("/games?")).toBe(true);
    const search = href.slice(href.indexOf("?"));
    const ids = filterGames(data.games, parseGamesFilter(search)).map((g) => g.id).sort();
    expect(ids).toEqual(["cpu", "g1", "g2", "g3", "g4", "g5", "g6", "unf"]);
    expect(all.querySelector('[aria-hidden="true"]')).toHaveTextContent("›");
  });

  it("peopleLinkToPlayers", () => {
    view();
    const people = card("People");
    const most = within(people).getByRole("rowheader", { name: "Most played with" }).closest("tr")!;
    expect(within(most).getByRole("link", { name: "Bo" })).toHaveAttribute("href", "/players/2");
    expect(people).toHaveTextContent(/Most played with\s*Bo · 6 games/);
  });

  it("aPlayerWithNoCountedGamesShowsEmptyCards", () => {
    view(7);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Gus$/);
    expect(screen.getByText("No counted games · +1 with Bots, not counted")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Trophies" })).toBeNull();
    const empty = screen.getAllByRole("region").filter((region) => region.textContent!.includes("No counted games yet."));
    expect(empty.map((region) => region.querySelector("h3")?.textContent)).toEqual(TITLES.slice(0, 8));
    const latest = card("Latest games");
    expect(within(latest).getAllByRole("row")).toHaveLength(1);
    expect(within(latest).getAllByRole("link")[0]).toHaveAttribute("href", "/games/cpu");
    expect(within(latest).getByRole("link", { name: /^All 1 game$/ })).toBeInTheDocument();
  });

  it("aPlayerWithOnlyAnUnfinishedGameShowsEmptyCards", () => {
    const unfinished = played("hal", [2026, 11, 14], [[8, "LIBERAL"], [2, "LIBERAL"], [3, "LIBERAL"], [4, "FASCIST"], [5, "HITLER"]], "UNFINISHED");
    view(8, DEFAULT_FILTER, { players: [...data.players, { number: 8, name: "Hal" }], games: [...data.games, unfinished] });
    expect(screen.getByText("No counted games")).toHaveClass("player-summary");
    const empty = screen.getAllByRole("region").filter((region) => region.textContent!.includes("No counted games yet."));
    expect(empty.map((region) => region.querySelector("h3")?.textContent)).toEqual(TITLES.slice(0, 8));
    const latest = card("Latest games");
    expect(within(latest).getAllByRole("row")).toHaveLength(1);
    expect(within(latest).getAllByRole("row")[0]).toHaveTextContent("unfinished");
    expect(within(latest).getAllByRole("link")[0]).toHaveAttribute("href", "/games/hal");
    expect(within(latest).getByRole("link", { name: /^All 1 game$/ })).toBeInTheDocument();
  });

  it("aPlayerWithNoRecordsShowsEveryCardEmpty", () => {
    view(9, DEFAULT_FILTER, { players: [...data.players, { number: 9, name: "Ivy" }], games: data.games });
    const empty = screen.getAllByRole("region").filter((region) => region.textContent!.includes("No counted games yet."));
    expect(empty.map((region) => region.querySelector("h3")?.textContent)).toEqual(TITLES);
    expect(within(card("Latest games")).queryByRole("link")).toBeNull();
  });
});

describe("PlayerPage", () => {
  it("anUnknownPlayerIsNotFound", () => {
    for (const number of [99, 0]) {
      // A route the page is given; the address /players/0 never makes one (theAppsNotFoundPages).
      const { unmount } = render(<PlayerPage data={data} route={{ page: "player", number }} />);
      expect(screen.getByText("This player was not found.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "All players" })).toHaveAttribute("href", "/players");
      expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
      unmount();
    }
  });

  describe("in the app", () => {
    beforeEach(() => {
      resetStatsDataForTests();
      resetDiscordPlayersForTests();
      vi.stubGlobal("scrollTo", vi.fn());
      stubRoutes();
    });

    it("theSwitchIsPinned", async () => {
      history.replaceState(null, "", "/players/1");
      renderWithSlot(<PlayerPage data={data} route={{ page: "player", number: 1 }} />);
      const name = await screen.findByRole("heading", { level: 1 });
      const bar = document.querySelector(".stats-bar-slot > .pinned-bar")!;
      expect(bar).toContainElement(screen.getByRole("switch", { name: "Include games with Bots" }));
      expect(bar).not.toContainElement(name);
    });

    it("aSignedInVisitorSeesThePillOnceTheListComes", async () => {
      stubRoutes({ players: [ANN_DISCORD] });
      history.replaceState(null, "", "/players/1");
      render(<StatsApp />);
      await screen.findByRole("heading", { level: 1 });
      expect(await screen.findByRole("link", { name: "ann.on.discord on Discord" })).toBeInTheDocument();
    });

    it("aSlowListHoldsNothingUp", async () => {
      const fn = vi.fn((url: string) =>
        String(url).endsWith(STATS_DISCORD_PATH)
          ? new Promise<Response>(() => {}) // never answers
          : Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }))
      );
      vi.stubGlobal("fetch", fn);
      history.replaceState(null, "", "/players/1");
      render(<StatsApp />);
      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Ann");
      expect(regionNames()).toEqual(TITLES);
      expect(fn.mock.calls.some(([url]) => String(url).endsWith(STATS_DISCORD_PATH))).toBe(true);
      expect(screen.queryByRole("link", { name: /on Discord$/ })).toBeNull();
    });

    it("movingToAnotherPlayerAfterAFailureAsksAgain", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const bo: DiscordPlayer = { ...ANN_DISCORD, number: 2, id: "222", username: "bo.on.discord" };
      const answers = [new Response("down", { status: 503 }), new Response(JSON.stringify({ players: [ANN_DISCORD, bo] }))];
      const fn = vi.fn(async (url: string) =>
        String(url).endsWith(STATS_DISCORD_PATH)
          ? answers.shift()!
          : new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } })
      );
      vi.stubGlobal("fetch", fn);
      history.replaceState(null, "", "/players/1");
      render(<StatsApp />);
      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Ann");
      await waitFor(() => expect(console.warn).toHaveBeenCalled());
      expect(screen.queryByRole("link", { name: /on Discord$/ })).toBeNull();
      act(() => navigate("/players/2"));
      expect(await screen.findByRole("link", { name: "bo.on.discord on Discord" })).toBeInTheDocument();
      expect(fn.mock.calls.filter(([url]) => String(url).endsWith(STATS_DISCORD_PATH))).toHaveLength(2);
    });

    it("aFailedListLeavesThePageAsItIs", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      stubRoutes(503);
      history.replaceState(null, "", "/players/1");
      render(<StatsApp />);
      expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Ann");
      await waitFor(() => expect(warn).toHaveBeenCalled());
      expect(screen.queryByRole("link", { name: /on Discord$/ })).toBeNull();
      expect(screen.getByRole("main")).not.toHaveTextContent(/Could not|unavailable/i);
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("theAppsNotFoundPages", async () => {
      history.replaceState(null, "", "/players/99");
      const { unmount } = render(<StatsApp />);
      expect(await screen.findByText("This player was not found.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "All players" })).toHaveAttribute("href", "/players");
      unmount();
      // 0 is no player's number, so the address names no page at all.
      history.replaceState(null, "", "/players/0");
      render(<StatsApp />);
      expect(await screen.findByText("This page was not found.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the stats" })).toHaveAttribute("href", "/stats");
    });

    it("aPlayerFilterLeavesTheNumbersAlone", async () => {
      vi.spyOn(Date, "now").mockReturnValue(SAMPLE_NOW);
      const pageText = async (address: string) => {
        history.replaceState(null, "", address);
        const { unmount } = render(<StatsApp />);
        await screen.findByRole("heading", { level: 1 });
        const text = screen.getByRole("main").textContent;
        unmount();
        return text;
      };
      const all = await pageText("/players/1");
      expect(all).toContain("6 games since 2 Oct");
      expect(await pageText("/players/1?players=2,3")).toBe(all);
    });

    it("theCpuToggleStandsAlone", async () => {
      history.replaceState(null, "", "/players/1?players=2,3");
      render(<StatsApp />);
      const toggle = await screen.findByRole("switch", { name: "Include games with Bots" });
      expect(screen.queryByRole("group", { name: "Players" })).toBeNull();
      expect(screen.queryByRole("button", { name: /^Players:/ })).toBeNull();
      // PLAYERS' search box is PLAYERS' alone.
      expect(screen.queryByRole("searchbox")).toBeNull();
      expect(toggle.closest(".filter-bar")).not.toHaveClass("has-before-switch");
      expect(screen.getByText(/^6 games since 2 Oct/)).toBeInTheDocument();
      fireEvent.click(toggle);
      expect(location.pathname).toBe("/players/1");
      expect(parseFilter(location.search).cpu).toBe(true);
      expect(screen.getByText(/^7 games since 2 Oct/)).toBeInTheDocument();
    });
  });
});

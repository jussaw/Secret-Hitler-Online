import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { replayElo } from "../elo";
import type { GameRecord, Role, Side } from "../record";
import { DEFAULT_FILTER } from "../counting";
import { SAMPLE_NOW, sampleData, TZ } from "../players/testStats";
import { NO_GAMES } from "../StatCard";
import { TROPHIES } from "../trophies";
import { buildStats } from "../useStats";
import { makeRecord, makeSeats } from "../testRecords";
import type { StatsContext } from "../useStats";
import { RecordsTab } from "./RecordsTab";

const NAMES = ["Bo", "Ann", "Cy", "Di", "Ed"];
const PLAYERS = NAMES.map((name, i) => ({ number: i + 1, name }));

/** A side's roles for `n` seats: Liberals, or the Fascist side with Hitler in its first seat. */
function rolesOf(side: Side, n: number): Role[] {
  return Array.from({ length: n }, (_, i): Role => (side === "LIBERAL" ? "LIBERAL" : i === 0 ? "HITLER" : "FASCIST"));
}

/**
 * A finished 30-minute game started at `start` and won by `side`: `winners` seated on it and
 * `losers` on the other side, then CPU seats up to five, on the winning side when `winners` is
 * empty and on the losing side otherwise.
 */
function played(id: string, start: string, winners: number[], losers: number[] = [], side: Side = "LIBERAL"): GameRecord {
  const other: Side = side === "LIBERAL" ? "FASCIST" : "LIBERAL";
  const cpus: null[] = Array(Math.max(0, 5 - winners.length - losers.length)).fill(null);
  const winning: (number | null)[] = winners.length === 0 ? cpus : winners;
  const losing: (number | null)[] = winners.length === 0 ? losers : [...losers, ...cpus];
  const startedAt = Date.parse(start);
  return makeRecord({
    id,
    startedAt,
    endedAt: startedAt + 30 * 60_000,
    outcome: side === "LIBERAL" ? "LIBERAL_POLICIES" : "FASCIST_POLICIES",
    winner: side,
    hasCpu: cpus.length > 0,
    seats: makeSeats([...rolesOf(side, winning.length), ...rolesOf(other, losing.length)], [...winning, ...losing]),
  });
}

const NOW = Date.parse("2026-11-20T12:00:00Z");

const MONTHS = [
  played("aug", "2026-08-10T20:00:00Z", [2]),
  played("o1", "2026-10-12T20:00:00Z", [3]),
  played("o2", "2026-10-13T20:00:00Z", [3]),
  played("o3", "2026-10-14T20:00:00Z", [1]),
  ...[2, 3, 4, 5].map((d) => played(`n${d}`, `2026-11-0${d}T20:00:00Z`, [1, 2])),
  played("n6", "2026-11-06T20:00:00Z", [3]),
];

/** MONTHS with two more August wins for Ann: August (Ann, 3 wins) beats October (Cy, 2 wins). */
const MORE_AUGUST = [
  ...MONTHS,
  played("aug2", "2026-08-11T20:00:00Z", [2]),
  played("aug3", "2026-08-12T20:00:00Z", [2]),
];

const GAMES_A_TO_D = [
  played("a", "2026-11-01T20:00:00Z", [1, 2, 3], [4, 5]),
  played("b", "2026-11-02T20:00:00Z", [4, 5], [1, 2, 3], "FASCIST"),
  played("c", "2026-11-03T20:00:00Z", [1, 2, 3], [4, 5]),
  played("d", "2026-11-04T20:00:00Z", [1, 2, 3], [4, 5]),
];

/** The context for `games`, all of them counted (CPU games too), with Elo replayed over them. */
function stats(games: GameRecord[]): StatsContext {
  return {
    data: { players: PLAYERS, games },
    filter: { players: null, cpu: false },
    counted: games,
    elo: replayElo(games),
    names: new Map(PLAYERS.map((p) => [p.number, p.name])),
  };
}
const tab = (games: GameRecord[], now = NOW) => render(<RecordsTab stats={stats(games)} now={now} timeZone="UTC" />);
const card = (slug: string) => document.querySelector<HTMLElement>(`[data-card="${slug}"]`)!;
/** A card's table rows: the rank ("" for none), the period or month, each name, and the wins, in reading order. */
const rowsOf = (slug: string) =>
  Array.from(card(slug).querySelectorAll("table.ranked-table tbody tr")).map((row) => [
    row.querySelector(".ranked-rank")?.textContent ?? "",
    ...Array.from(row.querySelectorAll(".records-sub, .player-name")).map((e) => e.textContent ?? ""),
    row.querySelector(".ranked-value")?.textContent ?? "",
  ]);
/** Text as it reads, every run of whitespace (a no-break space too) one space. */
const plain = (text: string | null) => (text ?? "").replace(/\s+/g, " ").trim();

const SLUGS = [
  "longest-win-streak",
  "longest-losing-streak",
  "current-streaks",
  "most-wins-week",
  "most-wins-month",
  "player-of-the-month",
  "players-of-the-month",
  "most-games-session",
  "rating-records",
  "trophy-holders",
];

afterEach(() => window.history.replaceState(null, "", "/"));

describe("RecordsTab", () => {
  it("playerOfTheMonthListsEveryTiedPlayer", () => {
    tab(MONTHS);
    expect(Array.from(document.querySelectorAll(".records-cell")).map((c) => c.getAttribute("data-card"))).toEqual(SLUGS);
    // Bo and Ann both won 4 in 5 counted games: by name
    expect(
      within(card("player-of-the-month"))
        .getAllByText(/^(Ann|Bo)$/)
        .map((e) => e.textContent)
    ).toEqual(["Ann", "Bo"]);
    expect(within(card("player-of-the-month")).getByText("4 wins")).toBeInTheDocument();
    expect(card("player-of-the-month")).toHaveTextContent("The most counted wins this month (November 2026); ties all shown.");
  });

  it("theUpsetLinksToItsGame", () => {
    tab(GAMES_A_TO_D);
    const links = within(card("rating-records")).getAllByRole("link", { name: "See the game" });
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute("href")).toMatch(/^\/games\/[abcd]$/);
    fireEvent.click(links[0]);
    expect(window.location.pathname).toBe(links[0].getAttribute("href"));
  });

  it("currentStreaksReadAsWinsAndLosses", () => {
    tab(GAMES_A_TO_D);
    const streaks = within(card("current-streaks"));
    expect(streaks.getAllByText("2 wins")).toHaveLength(3);
    expect(streaks.getAllByText("2 losses")).toHaveLength(2);
  });

  it("noGamesEmptiesEveryCard", () => {
    tab([]);
    for (const slug of SLUGS) expect(card(slug), slug).toHaveTextContent(NO_GAMES);
  });

  it("theStreaksNameTheirHoldersAndDays", () => {
    tab(GAMES_A_TO_D);
    // Bo, Ann and Cy won c and d together, and Di and Ed lost them: every teammate holds the record.
    expect(card("longest-win-streak")).toHaveTextContent("Ann, Bo, Cy · 2 wins · Tue 3 Nov 2026 to Wed 4 Nov 2026");
    expect(card("longest-losing-streak")).toHaveTextContent("Di, Ed · 2 losses · Tue 3 Nov 2026 to Wed 4 Nov 2026");
  });

  it("theBestPeriodsAndTheHistory", () => {
    tab(MONTHS);
    // Ann and Bo tie on 4 wins in a week and a month (and 5 games each): by name; Cy's best is October's.
    expect(rowsOf("most-wins-week")).toEqual([
      ["1.", "Ann", "Week of 2 Nov 2026", "4 wins"],
      ["1.", "Bo", "Week of 2 Nov 2026", "4 wins"],
      ["3.", "Cy", "Week of 12 Oct 2026", "2 wins"],
    ]);
    expect(rowsOf("most-wins-month")).toEqual([
      ["1.", "Ann", "November 2026", "4 wins"],
      ["1.", "Bo", "November 2026", "4 wins"],
      ["3.", "Cy", "October 2026", "2 wins"],
    ]);
    expect(rowsOf("players-of-the-month")).toEqual([
      ["", "October 2026", "Cy", "2 wins"],
      ["", "August 2026", "Ann", "1 win"],
    ]);
  });

  it("theBestWeekSortsByPlayerAndWins", () => {
    // Cy's best week has 3 wins, Bo's 2 and Ann's 1: rank order is the reverse of name order.
    tab([
      ...[12, 13, 14].map((d) => played(`c${d}`, `2026-10-${d}T20:00:00Z`, [3])),
      ...[19, 20].map((d) => played(`b${d}`, `2026-10-${d}T20:00:00Z`, [1])),
      played("a26", "2026-10-26T20:00:00Z", [2]),
    ]);
    const week = within(card("most-wins-week"));
    expect(week.getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["#", "Player", "Wins"]);
    for (const name of ["Rank", "Player", "Wins"]) {
      expect(week.getByRole("columnheader", { name }).querySelector("button")).toHaveAttribute("type", "button");
    }
    expect(week.getByRole("columnheader", { name: "Rank" })).toHaveAttribute("aria-sort", "ascending");
    expect(rowsOf("most-wins-week")).toEqual([
      ["1.", "Cy", "Week of 12 Oct 2026", "3 wins"],
      ["2.", "Bo", "Week of 19 Oct 2026", "2 wins"],
      ["3.", "Ann", "Week of 26 Oct 2026", "1 win"],
    ]);
    fireEvent.click(week.getByRole("button", { name: "Player" }));
    expect(week.getByRole("columnheader", { name: "Player" })).toHaveAttribute("aria-sort", "ascending");
    expect(week.getByRole("columnheader", { name: "Rank" })).not.toHaveAttribute("aria-sort");
    // Names A to Z, each keeping its rank and its period under it.
    expect(rowsOf("most-wins-week")).toEqual([
      ["3.", "Ann", "Week of 26 Oct 2026", "1 win"],
      ["2.", "Bo", "Week of 19 Oct 2026", "2 wins"],
      ["1.", "Cy", "Week of 12 Oct 2026", "3 wins"],
    ]);
    for (const row of card("most-wins-week").querySelectorAll("tbody tr")) {
      const name = row.querySelector(".ranked-name")!;
      expect(name.querySelector(".player-name")!.nextElementSibling).toHaveClass("records-sub");
    }
    // Wins, most first, then fewest first.
    fireEvent.click(week.getByRole("button", { name: "Wins" }));
    expect(week.getByRole("columnheader", { name: "Wins" })).toHaveAttribute("aria-sort", "descending");
    expect(rowsOf("most-wins-week").map((row) => row[1])).toEqual(["Cy", "Bo", "Ann"]);
    fireEvent.click(week.getByRole("button", { name: "Wins" }));
    expect(week.getByRole("columnheader", { name: "Wins" })).toHaveAttribute("aria-sort", "ascending");
    expect(rowsOf("most-wins-week").map((row) => row[1])).toEqual(["Ann", "Bo", "Cy"]);
    // The month's table is the same kind, sorted on its own.
    expect(within(card("most-wins-month")).getByRole("columnheader", { name: "Rank" })).toHaveAttribute("aria-sort", "ascending");
    expect(rowsOf("most-wins-month").map((row) => row[1])).toEqual(["Cy", "Bo", "Ann"]);
  });

  it("theMonthsHaveHeadsAndOpenLatestFirst", () => {
    tab(MONTHS);
    const months = within(card("players-of-the-month"));
    expect(months.getAllByRole("columnheader").map((th) => th.textContent)).toEqual(["Month", "Wins"]);
    for (const name of ["Month", "Wins"]) {
      expect(months.getByRole("columnheader", { name }).querySelector("button")).toHaveAttribute("type", "button");
    }
    expect(months.getByRole("columnheader", { name: "Month" })).toHaveAttribute("aria-sort", "descending");
    expect(months.getByRole("columnheader", { name: "Wins" })).not.toHaveAttribute("aria-sort");
    expect(rowsOf("players-of-the-month")).toEqual([
      ["", "October 2026", "Cy", "2 wins"],
      ["", "August 2026", "Ann", "1 win"],
    ]);
  });

  it("theMonthsSortByWinsWithTheirHolders", () => {
    tab(MORE_AUGUST);
    const months = within(card("players-of-the-month"));
    const sortOf = (name: string) => months.getByRole("columnheader", { name }).getAttribute("aria-sort");
    expect(rowsOf("players-of-the-month")).toEqual([
      ["", "October 2026", "Cy", "2 wins"],
      ["", "August 2026", "Ann", "3 wins"],
    ]);
    // Wins, most first: August above October, each month's holders under it.
    fireEvent.click(months.getByRole("button", { name: "Wins" }));
    expect(sortOf("Wins")).toBe("descending");
    expect(sortOf("Month")).toBeNull();
    expect(rowsOf("players-of-the-month")).toEqual([
      ["", "August 2026", "Ann", "3 wins"],
      ["", "October 2026", "Cy", "2 wins"],
    ]);
    for (const row of card("players-of-the-month").querySelectorAll("tbody tr")) {
      const month = row.querySelector(".ranked-name")!;
      expect(month.firstElementChild).toHaveClass("records-sub");
      expect(month.firstElementChild!.nextElementSibling).toHaveClass("records-holders");
    }
    // Month: the latest first again, then the earliest first.
    fireEvent.click(months.getByRole("button", { name: "Month" }));
    expect(sortOf("Month")).toBe("descending");
    expect(rowsOf("players-of-the-month").map((row) => row[1])).toEqual(["October 2026", "August 2026"]);
    fireEvent.click(months.getByRole("button", { name: "Month" }));
    expect(sortOf("Month")).toBe("ascending");
    expect(rowsOf("players-of-the-month").map((row) => row[1])).toEqual(["August 2026", "October 2026"]);
  });

  it("theMonthsOpenAgainLatestFirst", () => {
    const { rerender } = tab(MORE_AUGUST);
    fireEvent.click(within(card("players-of-the-month")).getByRole("button", { name: "Wins" }));
    expect(rowsOf("players-of-the-month").map((row) => row[1])).toEqual(["August 2026", "October 2026"]);
    // A filter that counts no game empties the card...
    rerender(<RecordsTab stats={stats([])} now={NOW} timeZone="UTC" />);
    expect(card("players-of-the-month")).toHaveTextContent(NO_GAMES);
    expect(card("players-of-the-month").querySelector("table")).toBeNull();
    // ...and when the games come back it opens in its own order, not the sort it had.
    rerender(<RecordsTab stats={stats(MORE_AUGUST)} now={NOW} timeZone="UTC" />);
    const months = within(card("players-of-the-month"));
    expect(months.getByRole("columnheader", { name: "Month" })).toHaveAttribute("aria-sort", "descending");
    expect(months.getByRole("columnheader", { name: "Wins" })).not.toHaveAttribute("aria-sort");
    expect(rowsOf("players-of-the-month")).toEqual([
      ["", "October 2026", "Cy", "2 wins"],
      ["", "August 2026", "Ann", "3 wins"],
    ]);
  });

  it("theMonthsSortAcrossAYear", () => {
    tab([played("dec", "2025-12-10T20:00:00Z", [4]), ...MONTHS]);
    const months = within(card("players-of-the-month"));
    const shown = () => rowsOf("players-of-the-month").map((row) => row[1]);
    expect(shown()).toEqual(["October 2026", "August 2026", "December 2025"]);
    // Month again: the earliest first, December 2025 before 2026's months.
    fireEvent.click(months.getByRole("button", { name: "Month" }));
    expect(months.getByRole("columnheader", { name: "Month" })).toHaveAttribute("aria-sort", "ascending");
    expect(shown()).toEqual(["December 2025", "August 2026", "October 2026"]);
  });

  it("aTiedMonthListsEachHolder", () => {
    tab(MONTHS, Date.parse("2026-12-02T12:00:00Z"));
    expect(rowsOf("players-of-the-month")[0]).toEqual(["", "November 2026", "Ann", "Bo", "4 wins"]);
  });

  it("aMonthWithNoWinsYetSaysSo", () => {
    tab(MONTHS, Date.parse("2026-12-02T12:00:00Z"));
    expect(card("player-of-the-month")).toHaveTextContent("No wins yet this month.");
    expect(card("players-of-the-month").querySelector("tbody tr")).toHaveTextContent("November 2026");
  });

  it("theLongestSessions", () => {
    tab([...GAMES_A_TO_D, played("e", "2026-11-04T20:40:00Z", [4, 5], [1, 2, 3], "FASCIST")]);
    const lines = Array.from(card("most-games-session").querySelectorAll("li")).map((li) => plain(li.textContent));
    expect(lines).toEqual([
      "2 games · Wed 4 Nov 2026 · 1 h 10 min",
      "1 game · Tue 3 Nov 2026 · 30 min",
      "1 game · Mon 2 Nov 2026 · 30 min",
      "1 game · Sun 1 Nov 2026 · 30 min",
    ]);
  });

  it("theRatingRecords", () => {
    tab(GAMES_A_TO_D);
    const ratings = card("rating-records");
    expect(ratings.querySelector(".records-peak")).toHaveTextContent(/^Highest peak: Ann, Bo, Cy · \d{4}$/);
    // b: the Fascists won against the odds; Di and Ed gained what Bo, Ann and Cy lost.
    expect(ratings.querySelector(".records-upset")).toHaveTextContent(
      /^Biggest upset: Fascists won with a \d+% chance · Di, Ed \+(\d+) · Ann, Bo, Cy −\1$/
    );
    expect(within(ratings).getByRole("link", { name: "See the game" })).toHaveAttribute("href", "/games/b");
  });

  it("aSideWithNoPeopleIsLeftOut", () => {
    // The CPU seats lost b: only the winners' side is named.
    tab([played("a", "2026-11-01T20:00:00Z", [1, 2, 3], [4, 5]), played("b", "2026-11-02T20:00:00Z", [4, 5], [], "FASCIST")]);
    expect(card("rating-records").querySelector(".records-upset")).toHaveTextContent(/chance · Di, Ed \+\d+$/);
  });

  it("eachHeadingGroupsItsCards", () => {
    tab(MONTHS);
    /** The titles of the cards inside the region `name`, in order. */
    const titles = (name: string) =>
      Array.from(screen.getByRole("region", { name }).querySelectorAll(".stat-card .stats-card-title"), (t) => t.textContent);
    expect(within(screen.getByRole("region", { name: "Streaks" })).getByRole("heading", { level: 2 })).toHaveTextContent(
      /^Streaks$/
    );
    expect(titles("Streaks")).toEqual(["Longest win streak", "Longest losing streak", "Current streaks"]);
    expect(titles("Wins")).toEqual(["Most wins in a week", "Most wins in a month", "Player of the month", "Players of the month"]);
    expect(titles("Sessions")).toEqual(["Most games in one session"]);
    expect(titles("Ratings")).toEqual(["Rating records"]);
    expect(titles("Trophies")).toEqual(["Trophy holders"]);
    for (const name of ["Streaks", "Wins", "Sessions", "Ratings", "Trophies"]) {
      expect(screen.getByRole("region", { name })).toHaveClass("records-group");
    }
    // Every card is in a group, and the groups are the tab's own children, in its one grid.
    const groups = Array.from(document.querySelectorAll(".records-tab > section.records-group"));
    expect(groups).toHaveLength(5);
    expect(document.querySelectorAll(".records-group .records-cell")).toHaveLength(SLUGS.length);
    expect(Array.from(document.querySelector(".records-tab")!.children)).toEqual(groups);
  });

  it("trophyHoldersIsTheLastCard", () => {
    render(<RecordsTab stats={buildStats(sampleData(), DEFAULT_FILTER)} now={SAMPLE_NOW} timeZone={TZ} />);
    const regions = Array.from(document.querySelectorAll<HTMLElement>("section.stat-card"));
    const last = regions[regions.length - 1];
    expect(within(last).getByRole("heading", { level: 3 })).toHaveTextContent(/^Trophy holders$/);
    expect(last).toHaveTextContent("Worked out from the counted games. Most need 8 of them.");
    const rows = Array.from(last.querySelectorAll("tbody tr"));
    expect(rows).toHaveLength(15);
    expect(rows.map((row) => row.querySelector(".trophy-badge")!.textContent)).toEqual(TROPHIES.map((t) => t.label));
    expect(rows.map((row) => row.querySelector(".trophy-rule")!.textContent)).toEqual(TROPHIES.map((t) => t.rule));
    const rowOf = (label: string) => rows[TROPHIES.findIndex((t) => t.label === label)];
    for (const label of ["Hitler Hunter", "Chancellor Hitler"]) {
      const links = within(rowOf(label) as HTMLElement).getAllByRole("link");
      expect(links.map((a) => a.textContent), label).toEqual(["Ann"]);
      expect(links[0]).toHaveAttribute("href", "/players/1");
    }
    expect(rowOf("Regular")).toHaveTextContent("No one yet.");
    expect(within(rowOf("Regular") as HTMLElement).queryByRole("link")).toBeNull();
  });

  it("theCardIsEmptyWithNoGames", () => {
    render(
      <RecordsTab stats={buildStats(sampleData(), { players: new Set([7]), cpu: false })} now={SAMPLE_NOW} timeZone={TZ} />
    );
    expect(card("trophy-holders")).toHaveTextContent(NO_GAMES);
    expect(card("trophy-holders").querySelector("table")).toBeNull();
  });
});

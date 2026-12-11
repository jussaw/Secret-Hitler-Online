import { expect, test, type Locator, type Page } from "@playwright/test";
import { game, seatsOf } from "../src/stats/testGames";
import { NARROW_PHONE } from "./layout";
import { settle } from "./lobby";
import { bigStatsData, checkStatsPage, statsSizesFor, stubStats } from "./stats";

/**
 * OVERVIEW in the browser: it fits every stats size, follows the filter, and its rating history has
 * a crosshair, a legend that hides lines, the keys and a tap outside that clears it.
 */

/** A `GET /api/stats/games` response (this spec imports only `./stats`, `./lobby`, `./layout` and `testGames`). */
type StatsData = ReturnType<typeof bigStatsData>;

/** The game's phone-only query (GameScreen.css), where the filter folds into one line. */
const PHONE_ONLY =
  "((max-width: 768px) or (aspect-ratio < 5/4) or (max-height: 500px)) and (not ((min-width: 700px) and (aspect-ratio < 5/4)))";
const DAY = 24 * 60 * 60 * 1000;
const H = 60 * 60 * 1000;

/** Fixes the page's clock two days after the last game in `data` ends. */
async function twoDaysOn(page: Page, data: StatsData): Promise<void> {
  const last = Math.max(...data.games.map((g) => g.endedAt));
  await page.clock.setFixedTime(last + 2 * DAY);
}

/** Opens `path` with `data` stubbed, and waits for OVERVIEW's dashboard. */
async function open(page: Page, data: StatsData, path: string): Promise<void> {
  await stubStats(page, data);
  await page.goto(path);
  await expect(page.getByRole("region", { name: "At a glance" })).toBeVisible();
  await settle(page);
}

const card = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const phoneLayout = (page: Page) => page.evaluate((query) => matchMedia(query).matches, PHONE_ONLY);

/** A card's table rows, each as its cells' text. */
function rows(table: Locator): Promise<string[][]> {
  return table
    .locator("tbody tr")
    .evaluateAll((trs) => trs.map((tr) => Array.from(tr.querySelectorAll("td"), (td) => (td.textContent ?? "").trim())));
}

test("OVERVIEW fits every stats size", async ({ page }) => {
  test.slow();
  const data = bigStatsData();
  await twoDaysOn(page, data);
  for (const path of ["/stats", "/stats?cpu=1"]) {
    await open(page, data, path);
    // The dashboard names its leaders (twelve-character names) and the chart is drawn.
    await expect(card(page, "Win streak").locator(".player-name").first()).toBeVisible();
    await expect(card(page, "Rating history").getByRole("img", { name: "Rating history" })).toBeVisible();
    for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
      await checkStatsPage(page, size);
    }
  }
});

/**
 * Three players: four games of all three won by the Liberals, two of Ann and Cy won by the
 * Fascists, and two of Ann, Bo and a CPU seat won by the Liberals.
 */
const T0 = Date.UTC(2026, 10, 1, 20, 0);
const LLF = ["LIBERAL", "LIBERAL", "FASCIST"] as const;
const FILTERED: StatsData = {
  players: [
    { number: 1, name: "Ann" },
    { number: 2, name: "Bo" },
    { number: 3, name: "Cy" },
  ],
  games: [
    ...[0, 1, 2, 3].map((i) => game(`all${i}`, T0 + i * H, seatsOf([1, 2, 3], [...LLF]), "LIBERAL")),
    ...[4, 5].map((i) => game(`ac${i}`, T0 + i * H, seatsOf([1, 3], ["LIBERAL", "FASCIST"]), "FASCIST")),
    ...[6, 7].map((i) => game(`cpu${i}`, T0 + i * H, seatsOf([1, 2, null], [...LLF]), "LIBERAL")),
  ],
};

test("the numbers follow the filter and the toggle", async ({ page }) => {
  test.slow();
  const gamesPlayed = card(page, "Games played");
  /** On phones, opens the filter's panel from its line. */
  const openPanel = async () => {
    if (!(await phoneLayout(page))) return;
    const summary = page.locator(".filter-summary");
    if ((await summary.getAttribute("aria-expanded")) !== "true") await summary.click();
    await expect(page.locator(".filter-panel")).toBeVisible();
  };
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    const at = `at ${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await open(page, FILTERED, "/stats");
    await expect.poll(() => rows(gamesPlayed), at).toEqual([
      ["1.", "Ann", "6"],
      ["1.", "Cy", "6"],
      ["3.", "Bo", "4"],
    ]);

    await openPanel();
    await page.getByRole("switch", { name: "Include games with Bots" }).click();
    await expect(page, at).toHaveURL(/\/stats\?cpu=1$/);
    await expect.poll(() => rows(gamesPlayed), at).toEqual([
      ["1.", "Ann", "8"],
      ["2.", "Bo", "6"],
      ["2.", "Cy", "6"],
    ]);

    await openPanel();
    await page.getByRole("group", { name: "Players" }).getByRole("button", { name: "Bo", exact: true }).click();
    await expect(page, at).toHaveURL(/\/stats\?players=1,3&cpu=1$/);
    await expect.poll(() => rows(gamesPlayed), at).toEqual([
      ["1.", "Ann", "2"],
      ["1.", "Cy", "2"],
    ]);
    await expect(card(page, "Liberal / Fascist wins"), at).toContainText("0 / 2");

    // Review Focus 3: back follows the address, and so does every number.
    await page.goBack();
    await expect(page, at).toHaveURL(/\/stats\?cpu=1$/);
    await expect.poll(async () => (await rows(gamesPlayed))[0], at).toEqual(["1.", "Ann", "8"]);
    await expect(card(page, "Liberal / Fascist wins"), at).toContainText("6 / 2");

    // A fresh load of the filtered address.
    await page.goto("/stats?players=1,3&cpu=1");
    await expect(page.getByRole("region", { name: "At a glance" })).toBeVisible();
    await expect.poll(async () => (await rows(gamesPlayed))[0], at).toEqual(["1.", "Ann", "2"]);
  }
});

/** A game as the crosshair names it: its start, then its result. */
const GAME_TITLE = / · (Liberals|Fascists) win · /;

/** The crosshair's tooltip: the game's title, then a row per shown player, their name and rating. */
function crosshairTooltip(tooltip: Locator): Promise<{ title: string; rows: string[][] }> {
  return tooltip.evaluate((el) => ({
    title: el.querySelector(".line-chart-tooltip-title")?.textContent ?? "",
    rows: Array.from(el.querySelectorAll(".line-chart-row"), (row) => [
      row.querySelector(".line-chart-row-name")?.textContent ?? "",
      row.querySelector(".line-chart-row-value")?.textContent ?? "",
    ]),
  }));
}

/** Expects the crosshair's rows to name players with whole ratings, highest first. */
function expectRatingRows(rows: string[][], at: string): void {
  expect(rows.length, at).toBeGreaterThan(0);
  for (const [name, rating] of rows) {
    expect(name, at).not.toBe("");
    expect(rating, at).toMatch(/^\d+$/);
  }
  const ratings = rows.map(([, rating]) => Number(rating));
  expect(ratings, at).toEqual([...ratings].sort((a, b) => b - a));
}

/** The Rating history card's parts. */
function ratingHistory(page: Page) {
  const ratings = card(page, "Rating history");
  const chart = ratings.getByRole("img", { name: "Rating history" });
  return {
    chart,
    group: ratings.getByRole("group", { name: "Rating history" }),
    legend: ratings.getByRole("list", { name: "Rating history legend" }),
    tooltip: ratings.locator(".line-chart-tooltip"),
    crosshair: chart.locator(".chart-crosshair"),
    title: ratings.locator("h3"),
  };
}

const isPhone = () => test.info().project.name.startsWith("phone");

/** Points at `x`, `y` in `chart`: a tap on a phone, a hover (or a click at the edge) on a desktop. */
async function pointAt(chart: Locator, x: number, y: number, press = false): Promise<void> {
  if (isPhone()) await chart.tap({ position: { x, y } });
  else if (press) await chart.click({ position: { x, y } });
  else await chart.hover({ position: { x, y } });
}

test("the rating history's crosshair shows every shown player's rating at a game on hover or tap", async ({ page }) => {
  test.slow();
  const data = bigStatsData();
  await twoDaysOn(page, data);
  const { chart, tooltip, crosshair } = ratingHistory(page);

  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    const at = `at ${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await open(page, data, "/stats");
    await chart.scrollIntoViewIfNeeded();
    await expect(tooltip, at).toBeHidden();
    await expect(crosshair, at).toHaveCount(0);
    // The 1500 line, and the days of the first, middle and last games under the plot.
    await expect(chart.locator(".chart-baseline"), at).toHaveCount(1);
    await expect(chart.locator(".chart-day"), at).toHaveCount(3);
    const box = (await chart.boundingBox())!;
    await pointAt(chart, box.width / 2, box.height / 2);
    await expect(tooltip, at).toBeVisible();
    await expect(crosshair, at).toHaveCount(1);
    const { title, rows } = await crosshairTooltip(tooltip);
    expect(title, at).toMatch(GAME_TITLE);
    expectRatingRows(rows, at);
    // A dot on every shown line at that game.
    await expect(chart.locator(".chart-marker"), at).toHaveCount(rows.length);
    // The tooltip stays inside the page.
    await checkStatsPage(page, size);
  }

  // Review Focus 5: the rightmost game's tooltip at 320px pushes nothing past the page's edge.
  await page.setViewportSize(NARROW_PHONE);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await chart.scrollIntoViewIfNeeded();
  const narrow = (await chart.boundingBox())!;
  await pointAt(chart, narrow.width - 2, narrow.height / 2, true);
  await expect(tooltip).toBeVisible();
  expectRatingRows((await crosshairTooltip(tooltip)).rows, "at the right edge");
  await checkStatsPage(page, NARROW_PHONE);
});

test("a press on a name in the rating history's legend hides its line, and another brings it back", async ({ page }) => {
  const data = bigStatsData();
  await twoDaysOn(page, data);
  await open(page, data, "/stats");
  const { chart, legend, tooltip } = ratingHistory(page);
  const names = await legend.getByRole("button").allTextContents();
  expect(names).toHaveLength(data.players.length);
  expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" })));
  const first = legend.getByRole("button").first();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(chart.locator(".chart-series")).toHaveCount(names.length);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "false");
  await expect(chart.locator(".chart-series")).toHaveCount(names.length - 1);
  // The crosshair no longer lists them.
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await pointAt(chart, box.width / 2, box.height / 2);
  await expect(tooltip).toBeVisible();
  const { rows } = await crosshairTooltip(tooltip);
  expect(rows.map(([name]) => name)).not.toContain(names[0]);
  // With a name crossed out, the page still fits.
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) await checkStatsPage(page, size);
  await first.click();
  await expect(first).toHaveAttribute("aria-pressed", "true");
  await expect(chart.locator(".chart-series")).toHaveCount(names.length);
});

test("the keys move the rating history's crosshair a game at a time", async ({ page }) => {
  test.skip(isPhone(), "the keys are a desktop's");
  const data = bigStatsData();
  await twoDaysOn(page, data);
  await open(page, data, "/stats");
  const { group, tooltip } = ratingHistory(page);
  const title = async () => (await crosshairTooltip(tooltip)).title;
  const status = group.getByRole("status");
  await group.focus();
  await page.keyboard.press("ArrowRight");
  await expect(tooltip).toBeVisible();
  const first = await title();
  expect(first).toMatch(GAME_TITLE);
  // A screen reader hears the game and each rating.
  const heard = (await status.textContent()) ?? "";
  expect(heard.startsWith(`${first}: `), heard).toBe(true);
  expect(heard).toMatch(/ \d+\.$/);
  await page.keyboard.press("ArrowRight");
  await expect.poll(title).not.toBe(first);
  await page.keyboard.press("End");
  const last = await title();
  await page.keyboard.press("ArrowRight");
  await expect.poll(title).toBe(last);
  await page.keyboard.press("Home");
  await expect.poll(title).toBe(first);
  await page.keyboard.press("Escape");
  await expect(tooltip).toBeHidden();
  await expect(status).toHaveText("");
  await expect(group).toBeFocused();
});

test("a tap outside the rating history clears its crosshair", async ({ page }) => {
  test.skip(!isPhone(), "a phone's");
  const data = bigStatsData();
  await twoDaysOn(page, data);
  await open(page, data, "/stats");
  const { chart, tooltip, crosshair, title } = ratingHistory(page);
  await chart.scrollIntoViewIfNeeded();
  const box = (await chart.boundingBox())!;
  await chart.tap({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(tooltip).toBeVisible();
  await expect(crosshair).toHaveCount(1);
  await title.tap();
  await expect(tooltip).toBeHidden();
  await expect(crosshair).toHaveCount(0);
});

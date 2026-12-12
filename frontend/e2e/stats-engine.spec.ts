import { expect, test, type Locator, type Page } from "@playwright/test";
import { fileURLToPath } from "node:url";
import { routePath } from "../src/stats/routes";
import { game, seatsOf } from "../src/stats/testGames";
import { NARROW_PHONE } from "./layout";
import { settle } from "./lobby";
import { bigStatsData, checkStatsPage, STACKED_QUERY, statsSizesFor, stubStats, type Size } from "./stats";

/**
 * The stats engine in the browser: the filter (the Players dropdown and the CPU toggle) and the tab
 * row, at every size.
 */

/** A `GET /api/stats/games` response (this spec imports only `./stats`, `./lobby`, `./layout`, `routes` and `testGames`). */
type StatsData = ReturnType<typeof bigStatsData>;

/** The game's phone-only query (GameScreen.css), where the filter folds and the tab row scrolls. */
const PHONE_ONLY =
  "((max-width: 768px) or (aspect-ratio < 5/4) or (max-height: 500px)) and (not ((min-width: 700px) and (aspect-ratio < 5/4)))";
/**
 * FilterBar's PANEL_GAP and PANEL_MARGIN, mirrored as PHONE_ONLY mirrors the game's query (this
 * spec cannot import FilterBar.tsx, which imports its stylesheet): the room between the button and
 * the open desktop panel, and the room the panel leaves below it in the window.
 */
const PANEL_GAP = 6;
const PANEL_MARGIN = 8;

const T0 = Date.UTC(2026, 10, 1, 20, 0);
const H = 3_600_000;
/** Three players and a few games, every one with CPU seats. */
const SMALL: StatsData = {
  players: [
    { number: 1, name: "Ann" },
    { number: 2, name: "Bo" },
    { number: 3, name: "Cy" },
  ],
  games: [
    game("s1", T0, seatsOf([1, 2, 3, null, null]), "LIBERAL"),
    game("s2", T0 + H, seatsOf([1, 3, null, null, null]), "FASCIST"),
    game("s3", T0 + 2 * H, seatsOf([2, 3, 1, null, null]), "LIBERAL"),
  ],
};

const phoneLayout = (page: Page) => page.evaluate((query) => matchMedia(query).matches, PHONE_ONLY);
const tabRow = (page: Page) => page.getByRole("navigation", { name: "Stats sections" });
const summary = (page: Page) => page.locator(".filter-summary");
const panel = (page: Page) => page.locator(".filter-panel");
const chip = (page: Page, name: string) =>
  page.getByRole("group", { name: "Players", includeHidden: true }).getByRole("button", { name, exact: true, includeHidden: true });
const cpuSwitch = (page: Page) => page.getByRole("switch", { name: "Include games with Bots", includeHidden: true });

/** Opens `path` with `data` stubbed and waits for the tab row. */
async function open(page: Page, data: StatsData, path: string): Promise<void> {
  await stubStats(page, data);
  await page.goto(path);
  await expect(tabRow(page)).toBeVisible();
  await settle(page);
}

/** Opens the filter's Players panel from its button, at any size. */
async function openPanel(page: Page): Promise<void> {
  if ((await summary(page).getAttribute("aria-expanded")) !== "true") await summary(page).click();
  await expect(panel(page)).toBeVisible();
}

test("the tab row and the filter fit every stats size", async ({ page }) => {
  test.slow();
  const data = bigStatsData();
  for (const path of ["/stats", "/stats/roles?cpu=1"]) {
    await open(page, data, path);
    for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
      await checkStatsPage(page, size);

      // The open panel, ten twelve-character chips, still fits (at 320x568 too), over the page on
      // desktop and in tall windows, and in the bar on phones.
      await summary(page).click();
      await expect(panel(page)).toBeVisible();
      await checkStatsPage(page, size);
      await summary(page).click();
      await expect(panel(page)).toBeHidden();
      if (!(await phoneLayout(page))) continue;
      const at = `${path} at ${size.width}x${size.height}`;

      // The tab row is one row that scrolls sideways.
      const row = await tabRow(page).evaluate((nav) => ({
        tops: Array.from(nav.querySelectorAll("a"), (a) => Math.round(a.getBoundingClientRect().top)),
        scrollWidth: nav.scrollWidth,
        clientWidth: nav.clientWidth,
      }));
      expect(row.tops, `the tabs on one row, ${at}`).toHaveLength(7);
      expect(new Set(row.tops).size, `the tabs on one row, ${at}`).toBe(1);
      expect(row.scrollWidth, `the tab row scrolls, ${at}`).toBeGreaterThan(row.clientWidth);
    }
  }
});

/** The open panel's box, its button's, every chip's, the window's and the column's content box. */
function panelBoxes(page: Page) {
  return page.evaluate(() => {
    const edges = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    };
    const panel = document.querySelector(".filter-panel")!;
    const main = document.querySelector(".stats-main")!;
    const mainStyle = getComputedStyle(main);
    return {
      panel: edges(panel),
      button: edges(document.querySelector(".filter-summary")!),
      chips: Array.from(panel.querySelectorAll(".filter-chip"), edges),
      window: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
      columnRight: main.getBoundingClientRect().right - parseFloat(mainStyle.paddingRight),
      scroll: { height: panel.scrollHeight, clientHeight: panel.clientHeight, width: panel.scrollWidth, clientWidth: panel.clientWidth },
    };
  });
}

test("the open panel stays inside the window and the column", async ({ page }) => {
  test.slow();
  await open(page, bigStatsData(), "/stats");
  const tabRowTop = () => tabRow(page).evaluate((nav) => nav.getBoundingClientRect().top);
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    await page.setViewportSize(size);
    if ((await summary(page).getAttribute("aria-expanded")) === "true") await summary(page).click();
    await expect(panel(page)).toBeHidden();
    await page.evaluate(() => scrollTo(0, 0));
    const closedTop = await tabRowTop();
    await openPanel(page);
    const at = `at ${size.width}x${size.height}`;
    const boxes = await panelBoxes(page);
    expect(boxes.panel.left, `the panel's left ${at}`).toBeGreaterThanOrEqual(0);
    expect(boxes.panel.right, `the panel's right ${at}`).toBeLessThanOrEqual(boxes.window.width + 0.5);
    if (!(await phoneLayout(page))) {
      // Over the page from under the button: the tab row below it stays where it was.
      expect(Math.abs((await tabRowTop()) - closedTop), `the page under the panel stays put ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(boxes.panel.top - boxes.button.bottom - PANEL_GAP), `the panel under the button ${at}`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(boxes.panel.left - boxes.button.left), `the panel's left at the button's ${at}`).toBeLessThanOrEqual(0.5);
      expect(boxes.panel.bottom, `the panel's foot ${at}`).toBeLessThanOrEqual(boxes.window.height - PANEL_MARGIN + 0.5);
      expect(boxes.panel.right, `the panel inside the column ${at}`).toBeLessThanOrEqual(boxes.columnRight + 0.5);
    }
    for (const chip of boxes.chips) {
      expect(chip.left, `a chip's left ${at}`).toBeGreaterThanOrEqual(boxes.panel.left - 0.5);
      expect(chip.right, `a chip's right ${at}`).toBeLessThanOrEqual(boxes.panel.right + 0.5);
    }
  }
});

/** `bigStatsData()`'s games with their seats spread over `count` players, `WWWWWWWWWW01` and on. */
function manyPlayers(count: number): StatsData {
  const data = bigStatsData();
  const players = Array.from({ length: count }, (_, i) => ({ number: i + 1, name: `WWWWWWWWWW${String(i + 1).padStart(2, "0")}` }));
  const games = data.games.map((record, k) => ({
    ...record,
    seats: record.seats.map((seat, s) => (seat.player === null ? seat : { ...seat, player: ((k * 7 + s) % count) + 1 })),
  }));
  return { ...data, players, games };
}

test("a long list scrolls inside the panel", async ({ page }) => {
  test.skip(!["desktop", "firefox"].includes(test.info().project.name), "a desktop window's panel");
  await open(page, manyPlayers(60), "/stats");
  for (const size of [
    { width: 1280, height: 720 },
    { width: 820, height: 1180 },
  ]) {
    const at = `at ${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await page.evaluate(() => scrollTo(0, 0));
    await openPanel(page);
    await expect(page.getByRole("group", { name: "Players" }).getByRole("button")).toHaveCount(60);
    const boxes = await panelBoxes(page);
    expect(boxes.scroll.height, `the panel scrolls ${at}`).toBeGreaterThan(boxes.scroll.clientHeight);
    expect(boxes.panel.bottom, `the panel's foot ${at}`).toBeLessThanOrEqual(boxes.window.height - PANEL_MARGIN + 0.5);
    expect(boxes.panel.right, `the panel inside the column ${at}`).toBeLessThanOrEqual(boxes.columnRight + 0.5);
    expect(boxes.scroll.width, `nothing sideways in the panel ${at}`).toBeLessThanOrEqual(boxes.scroll.clientWidth);
    await checkStatsPage(page, size);

    // A wheel over the panel scrolls the panel, never the page behind it.
    const box = (await panel(page).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 400);
    await expect.poll(() => panel(page).evaluate((element) => element.scrollTop), at).toBeGreaterThan(0);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => scrollY), `the page stays put ${at}`).toBe(0);
    await page.keyboard.press("Escape");
    await expect(panel(page)).toBeHidden();
  }
});

/** Waits two frames, for a new window size's layout. */
const twoFrames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** Whether the stacked query and the phone-only query match. */
const layoutOf = (page: Page) =>
  page.evaluate(
    ([stacked, phone]) => (matchMedia(phone).matches ? "phone" : matchMedia(stacked).matches ? "stacked" : "desktop"),
    [STACKED_QUERY, PHONE_ONLY]
  );

test("the bar does not grow with the players", async ({ page }) => {
  test.slow();
  const heights = async (data: StatsData, sizes: Size[]) => {
    await open(page, data, "/stats");
    const out: { height: number; buttonTop: number; switchTop: number | null }[] = [];
    for (const size of sizes) {
      await page.setViewportSize(size);
      await twoFrames(page);
      out.push(
        await page.evaluate(() => ({
          height: document.querySelector(".filter-bar")!.getBoundingClientRect().height,
          buttonTop: document.querySelector(".filter-summary")!.getBoundingClientRect().top,
          switchTop: document.querySelector(".filter-switch")?.getBoundingClientRect().top ?? null,
        }))
      );
    }
    return out;
  };
  const sizes = statsSizesFor(test.info().project.name, page.viewportSize()!);
  const long = await heights(bigStatsData(), sizes);
  const short = await heights(SMALL, sizes);
  for (const [i, size] of sizes.entries()) {
    const at = `at ${size.width}x${size.height}`;
    expect(Math.abs(long[i].height - short[i].height), `the bar's height ${at}`).toBeLessThanOrEqual(0.5);
    await page.setViewportSize(size);
    if ((await layoutOf(page)) === "phone") continue;
    expect(long[i].switchTop, `the switch beside the button ${at}`).not.toBeNull();
    expect(Math.abs(long[i].buttonTop - long[i].switchTop!), `the button and the switch on one line ${at}`).toBeLessThanOrEqual(1);
  }
});

/** A box's place and height in the bar, and its width where it is checked. */
type Place = { x: number; y: number; width?: number | "whole"; height: number | null };

/**
 * PLAYERS' and a player page's switch-only bars as `development` drew them before the dropdown, by
 * layout. In the bar's content box (its box less its padding): that box's height, and the places
 * of the search box and the switch in it, the search box "whole" as wide as the box. The switch's
 * width is its words', which each system's fonts set, so it is left out, and so is the search
 * box's height on desktop (null), its text's, which each browser sets (30.8px in Chromium, 32px in
 * Firefox); the content box's height holds it there. `box` is the bar's place in the page's column
 * and its padding, checked only while the bar is in the column: Phase 29A moves these bars into its
 * pinned band and takes their own box away.
 */
const SWITCH_ONLY: Record<
  "desktop" | "stacked" | "phone",
  {
    box: { x: number; y: number; padTop: number; padLeft: number };
    players: { height: number; search: Place; switch: Place };
    player: { height: number; switch: Place };
  }
> = {
  desktop: {
    box: { x: 16, y: 16, padTop: 8, padLeft: 12 },
    players: { height: 33.8, search: { x: 0, y: 0, width: 256, height: null }, switch: { x: 272, y: 0, height: 33.8 } },
    player: { height: 33.8, switch: { x: 0, y: 0, height: 33.8 } },
  },
  stacked: {
    box: { x: 16, y: 16, padTop: 8, padLeft: 12 },
    players: { height: 47, search: { x: 0, y: 0, width: 256, height: 44 }, switch: { x: 272, y: 0, height: 47 } },
    player: { height: 47, switch: { x: 0, y: 0, height: 47 } },
  },
  phone: {
    box: { x: 8, y: 8, padTop: 6, padLeft: 8 },
    players: { height: 99, search: { x: 0, y: 0, width: "whole", height: 44 }, switch: { x: 0, y: 52, height: 47 } },
    player: { height: 47, switch: { x: 0, y: 0, height: 47 } },
  },
};

test("the switch-only bars do not change", async ({ page }) => {
  test.slow();
  const data = bigStatsData();
  await page.clock.setFixedTime(Math.max(...data.games.map((g) => g.endedAt)) + H);
  // Any player's page draws the same bar.
  for (const [which, address] of [
    ["players", routePath({ page: "players" })],
    ["player", routePath({ page: "player", number: 1 })],
  ] as const) {
    await stubStats(page, data);
    await page.goto(address);
    await expect(page.locator(".stats-main .stats-card").first()).toBeVisible();
    await settle(page);
    for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
      await page.setViewportSize(size);
      await twoFrames(page);
      const at = `${which} at ${size.width}x${size.height}`;
      const want = SWITCH_ONLY[await layoutOf(page)];
      const got = await page.evaluate(() => {
        const bar = document.querySelector(".filter-bar")!;
        const barStyle = getComputedStyle(bar);
        const barBox = bar.getBoundingClientRect();
        const inset = (side: "Top" | "Right" | "Bottom" | "Left") =>
          parseFloat(barStyle.getPropertyValue(`padding-${side.toLowerCase()}`)) +
          parseFloat(barStyle.getPropertyValue(`border-${side.toLowerCase()}-width`));
        const content = {
          x: barBox.x + inset("Left"),
          y: barBox.y + inset("Top"),
          width: barBox.width - inset("Left") - inset("Right"),
          height: barBox.height - inset("Top") - inset("Bottom"),
        };
        const placeOf = (selector: string) => {
          const rect = document.querySelector(selector)?.getBoundingClientRect();
          return rect ? { x: rect.x - content.x, y: rect.y - content.y, width: rect.width, height: rect.height } : null;
        };
        const main = document.querySelector(".stats-main")!;
        const mainStyle = getComputedStyle(main);
        const column = main.getBoundingClientRect();
        return {
          content,
          search: placeOf(".players-search"),
          switch: placeOf(".filter-switch")!,
          inColumn: bar.parentElement === main,
          box: {
            x: barBox.x - column.x,
            y: barBox.y - column.y,
            width: barBox.width,
            columnWidth: column.width - parseFloat(mainStyle.paddingLeft) - parseFloat(mainStyle.paddingRight),
            padTop: parseFloat(barStyle.paddingTop),
            padLeft: parseFloat(barStyle.paddingLeft),
          },
        };
      });
      const near = (actual: number, expected: number, what: string) =>
        expect(Math.abs(actual - expected), `${what} ${at}: ${actual}`).toBeLessThanOrEqual(0.5);
      const expectPlace = (actual: { x: number; y: number; width: number; height: number }, place: Place, what: string) => {
        near(actual.x, place.x, `${what}'s left`);
        near(actual.y, place.y, `${what}'s top`);
        if (place.width === "whole") near(actual.width, got.content.width, `${what}'s width`);
        else if (place.width !== undefined) near(actual.width, place.width, `${what}'s width`);
        if (place.height !== null) near(actual.height, place.height, `${what}'s height`);
      };
      near(got.content.height, want[which].height, "the bar's content height");
      expectPlace(got.switch, want[which].switch, "the switch");
      if (which === "players") {
        expect(got.search, `the search box ${at}`).not.toBeNull();
        expectPlace(got.search!, want.players.search, "the search box");
      }
      if (got.inColumn) {
        near(got.box.x, want.box.x, "the bar's left in the column");
        near(got.box.y, want.box.y, "the bar's top in the column");
        near(got.box.width, got.box.columnWidth, "the bar's width");
        near(got.box.padTop, want.box.padTop, "the bar's top padding");
        near(got.box.padLeft, want.box.padLeft, "the bar's left padding");
      }
    }
  }
});

test("the filter and the CPU toggle change the address", async ({ page }) => {
  await open(page, SMALL, "/stats");
  await openPanel(page);
  for (const name of ["Ann", "Bo", "Cy"]) await expect(chip(page, name)).toHaveAttribute("aria-pressed", "true");
  await expect(cpuSwitch(page)).toHaveAttribute("aria-checked", "false");

  await cpuSwitch(page).click();
  await expect(page).toHaveURL(/\/stats\?cpu=1$/);
  await expect(cpuSwitch(page)).toHaveAttribute("aria-checked", "true");

  await chip(page, "Bo").click();
  await expect(page).toHaveURL(/\/stats\?players=1,3&cpu=1$/);
  await expect(chip(page, "Bo")).toHaveAttribute("aria-pressed", "false");
  await expect(panel(page), "a chip keeps the panel open").toBeVisible();
  await expect(summary(page)).toHaveText((await phoneLayout(page)) ? "Players: 2 of 3 · Bots on" : "Players: 2 of 3");

  // Back follows the address, and closes nothing.
  await page.goBack();
  await expect(page).toHaveURL(/\/stats\?cpu=1$/);
  await expect(chip(page, "Bo")).toHaveAttribute("aria-pressed", "true");
  await expect(cpuSwitch(page)).toHaveAttribute("aria-checked", "true");
  await expect(panel(page), "back keeps the panel open").toBeVisible();

  await page.goto("/stats?players=1,3&cpu=1");
  await expect(tabRow(page)).toBeVisible();
  await openPanel(page);
  await expect(chip(page, "Bo")).toHaveAttribute("aria-pressed", "false");
  await expect(chip(page, "Ann")).toHaveAttribute("aria-pressed", "true");
  await expect(cpuSwitch(page)).toHaveAttribute("aria-checked", "true");
});

test("the tabs keep the filter", async ({ page }) => {
  await open(page, SMALL, "/stats?players=1,3&cpu=1");
  const tab = (name: string) => tabRow(page).getByRole("link", { name, exact: true });

  await tab("ROLES & CARDS").click();
  await expect(page).toHaveURL(/\/stats\/roles\?players=1,3&cpu=1$/);
  await expect(tab("ROLES & CARDS")).toHaveAttribute("aria-current", "page");
  await expect(cpuSwitch(page)).toHaveAttribute("aria-checked", "true");
  await expect(chip(page, "Bo")).toHaveAttribute("aria-pressed", "false");

  await tab("RECORDS").click(); // scrolled to on phones
  await expect(page).toHaveURL(/\/stats\/records\?players=1,3&cpu=1$/);
  await expect(tab("RECORDS")).toHaveAttribute("aria-current", "page");
  await expect(tab("RECORDS")).toBeInViewport();

  await tab("OVERVIEW").click();
  await expect(page).toHaveURL(/\/stats\?players=1,3&cpu=1$/);
  await expect(tab("OVERVIEW")).toHaveAttribute("aria-current", "page");

  await page.goBack();
  await expect(page).toHaveURL(/\/stats\/records\?players=1,3&cpu=1$/);
  await expect(tab("RECORDS")).toHaveAttribute("aria-current", "page");
});

/**
 * A finger dragging up from `(x, y)` by `distance`, through Chromium's own touch events (Playwright's
 * touchscreen only taps), so the page scrolls as under a real finger.
 */
async function drag(page: Page, x: number, y: number, distance: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at: number) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: at }] });
  await touch("touchStart", y);
  for (let step = 1; step <= 10; step++) await touch("touchMove", y - (distance * step) / 10);
  await touch("touchEnd", y - distance);
  await session.detach();
}

test("the Players dropdown opens and closes", async ({ page }) => {
  test.slow();
  const project = test.info().project.name;
  const group = page.getByRole("group", { name: "Players" });
  const visibleSwitch = page.getByRole("switch", { name: "Include games with Bots" });
  await open(page, SMALL, "/stats");
  for (const size of statsSizesFor(project, page.viewportSize()!)) {
    await page.setViewportSize(size);
    await page.evaluate(() => scrollTo(0, 0));
    const at = `at ${size.width}x${size.height}`;
    const phone = await phoneLayout(page);
    await expect(summary(page), at).toHaveText(phone ? /^Players: \d+ of \d+ · Bots (off|on)$/ : /^Players: \d+ of \d+$/);
    await expect(group, at).toBeHidden();
    if (phone) await expect(visibleSwitch, `no switch on the closed line ${at}`).toBeHidden();
    else await expect(visibleSwitch, `the switch beside the button ${at}`).toBeVisible();

    await summary(page).click();
    await expect(group, at).toBeVisible();
    await expect(summary(page), at).toHaveAttribute("aria-expanded", "true");
    await expect(visibleSwitch, at).toBeVisible();
    await chip(page, "Bo").click();
    await expect(page, at).toHaveURL(/\/stats\?players=1,3$/);
    await expect(group, `a chip keeps it open ${at}`).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(group, `Escape closes it ${at}`).toBeHidden();
    await expect(summary(page), at).toBeFocused();
    await expect(summary(page), at).toHaveAttribute("aria-expanded", "false");

    // A press outside the bar, at the right of a card the desktop panel may lie over at its left.
    await summary(page).click();
    await expect(group, at).toBeVisible();
    const glance = page.getByRole("region", { name: "At a glance" });
    const box = (await glance.boundingBox())!;
    await glance.click({ position: { x: box.width - 4, y: 4 } });
    await expect(group, `a press outside closes it ${at}`).toBeHidden();

    // The keyboard's focus moving out of the bar closes it: the desktop panel may lie over the tab
    // row, which the switch's Tab reaches next (its first link, or in Firefox on phones the row
    // itself, which scrolls).
    await summary(page).click();
    await expect(group, at).toBeVisible();
    await visibleSwitch.focus();
    await page.keyboard.press("Tab");
    const focusInTabRow = () =>
      tabRow(page).evaluate((nav) => document.activeElement !== null && nav.contains(document.activeElement));
    await expect.poll(focusInTabRow, `the focus in the tab row ${at}`).toBe(true);
    await expect(group, `the focus leaving closes it ${at}`).toBeHidden();

    if (project.startsWith("phone")) {
      // A finger that lands outside the bar to scroll the page leaves the panel open.
      await summary(page).click();
      await expect(group, at).toBeVisible();
      const view = page.viewportSize()!;
      await drag(page, view.width / 2, view.height * 0.8, view.height * 0.4);
      await expect.poll(() => page.evaluate(() => scrollY), `the page scrolls ${at}`).toBeGreaterThan(0);
      await expect(group, `a drag closes nothing ${at}`).toBeVisible();
      await summary(page).click();
      await expect(group, at).toBeHidden();
    }
    await summary(page).click();
    await chip(page, "Bo").click();
    await expect(page, at).toHaveURL(/\/stats$/);
    await page.keyboard.press("Escape");
    await expect(group, at).toBeHidden();
  }
});

/** The charts' shared stylesheet, which a chart's tooltip and marks take their look from. */
const CHARTS_CSS = fileURLToPath(new URL("../src/stats/charts/charts.css", import.meta.url));
/** The game's colours and fonts, which every page loads before the charts' stylesheet. */
const VARIABLES_CSS = fileURLToPath(new URL("../src/variables.css", import.meta.url));

test("a chart's tooltip keeps its width at either edge", async ({ page }) => {
  // Review Focus 5: the rightmost point's details stay whole and inside the chart, as
  // StackedBarChart places them (left at the point's share, moved back by as much), and LineChart
  // where its crosshair has no room beside it.
  const tooltip = (id: string, share: number) =>
    `<div class="chart-tooltip" id="${id}" style="left: ${share}%; top: 100px; transform: translateX(-${share}%)">` +
    "<div>WWWWWWWWWW01</div><div>+19 \u00b7 1612</div></div>";
  await page.setContent(
    `<div class="chart" id="chart" style="width: 300px; height: 220px; margin: 0 10px">${tooltip("left", 0)}${tooltip(
      "middle",
      50
    )}${tooltip("right", 100)}</div>`
  );
  await page.addStyleTag({ path: VARIABLES_CSS });
  await page.addStyleTag({ path: CHARTS_CSS });
  const chart = (await page.locator("#chart").boundingBox())!;
  for (const id of ["left", "middle", "right"]) {
    const box = (await page.locator(`#${id}`).boundingBox())!;
    expect(box.width, `the ${id} tooltip's width`).toBeGreaterThan(120);
    expect(box.x, `the ${id} tooltip's left edge`).toBeGreaterThanOrEqual(chart.x - 0.5);
    expect(box.x + box.width, `the ${id} tooltip's right edge`).toBeLessThanOrEqual(chart.x + chart.width + 0.5);
    const lines = await page.locator(`#${id} > div`).evaluateAll((all) => all.map((line) => line.getClientRects().length));
    expect(lines, `the ${id} tooltip's lines each on one line`).toEqual([1, 1]);
  }
});

test("a chart's hovered bar is marked", async ({ page }) => {
  await page.setContent(
    '<div class="chart"><svg width="200" height="100"><rect class="chart-bar" id="still" width="20" height="40" fill="#5a9ba6" />' +
      '<rect class="chart-bar is-active" id="hovered" x="40" width="20" height="40" fill="#5a9ba6" /></svg></div>'
  );
  await page.addStyleTag({ path: VARIABLES_CSS });
  await page.addStyleTag({ path: CHARTS_CSS });
  const stroke = (id: string) =>
    page.locator(`#${id}`).evaluate((rect) => {
      const style = getComputedStyle(rect);
      return { stroke: style.stroke, width: parseFloat(style.strokeWidth) };
    });
  expect((await stroke("still")).stroke).toBe("none");
  const hovered = await stroke("hovered");
  expect(hovered.stroke).not.toBe("none");
  expect(hovered.width).toBeGreaterThanOrEqual(2);
});

test("a link to a tab shows that tab in the row", async ({ page }) => {
  await open(page, SMALL, "/stats/records?cpu=1");
  const boxes = await tabRow(page).evaluate((nav) => {
    const current = nav.querySelector('[aria-current="page"]')!.getBoundingClientRect();
    const row = nav.getBoundingClientRect();
    return { current: { left: current.left, right: current.right }, row: { left: row.left, right: row.right }, page: scrollY };
  });
  expect(boxes.current.left).toBeGreaterThanOrEqual(boxes.row.left - 0.5);
  expect(boxes.current.right).toBeLessThanOrEqual(boxes.row.right + 0.5);
  expect(boxes.page, "the page itself stays at the top").toBe(0);
});

test("every flex and grid child with text can shrink", async ({ page }) => {
  // "Names never overflow": a flex or grid item's min-width is auto unless set, which lets a long
  // name widen its row instead of wrapping in it.
  await open(page, bigStatsData(), "/stats");
  const sizes = test.info().project.name === "phone-360" ? [page.viewportSize()!, NARROW_PHONE] : [page.viewportSize()!];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await openPanel(page);
    const stuck = await page.evaluate(() =>
      Array.from(document.querySelectorAll(".stats-main *"))
        .filter((el) => {
          const parent = el.parentElement;
          if (!parent || (el.textContent ?? "").trim() === "") return false;
          const display = getComputedStyle(parent).display;
          return /flex|grid/.test(display) && getComputedStyle(el).minWidth === "auto";
        })
        .map((el) => `${el.tagName.toLowerCase()}.${el.className}`)
    );
    expect(stuck, `at ${size.width}x${size.height}`).toEqual([]);
  }
});

test("the grey controls share one look", async ({ page }) => {
  // The lobby's grey (App.css's button look): chips, the CPU switch, the phone's line and the tabs
  // not shown, with one hover and focus look for all of them.
  await open(page, SMALL, "/stats");
  const face = (control: Locator) =>
    control.evaluate((el) => getComputedStyle(el).getPropertyValue("--button-face").trim().toLowerCase());
  const desktop = !test.info().project.name.startsWith("phone");
  // The button first, before a tap leaves it hovered, as a phone does with any tapped button.
  if (desktop) await page.mouse.move(0, 0);
  expect(await face(summary(page)), "the Players button at rest").toBe("#6e655e");
  await openPanel(page);
  // The button again on desktop, where the pointer leaves it; a phone's tap leaves it hovered.
  const controls = [
    ...(desktop ? [summary(page)] : []),
    chip(page, "Ann"),
    cpuSwitch(page),
    tabRow(page).getByRole("link", { name: "RIVALS", exact: true }),
  ];
  for (const control of controls) {
    if (desktop) await page.mouse.move(0, 0);
    expect(await face(control), `${await control.textContent()} at rest`).toBe("#6e655e");
    if (!desktop) continue;
    await control.hover();
    expect(await face(control), `${await control.textContent()} under the pointer`).toBe("#857b73");
  }
  if (!desktop) return;

  // A click leaves no hover face behind once the pointer has gone.
  await cpuSwitch(page).click();
  await page.mouse.move(0, 0);
  expect(await face(cpuSwitch(page))).toBe("#6e655e");
  // The keyboard's focus shows the hover face and an outline: from the switch, back into the open
  // panel, which comes before it in the bar.
  await expect(panel(page), "the switch keeps the panel open").toBeVisible();
  await cpuSwitch(page).focus();
  await page.keyboard.press("Shift+Tab");
  const focused = chip(page, "Cy");
  await expect(focused).toBeFocused();
  expect(await face(focused)).toBe("#857b73");
  expect(await focused.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const tab = tabRow(page).getByRole("link", { name: "ROLES & CARDS", exact: true });
  await page.keyboard.press("Tab");
  await expect(tab).toBeFocused();
  expect(await face(tab)).toBe("#857b73");
  expect(await tab.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");

  // The focus leaving the bar for the tab row closed the panel, and the button opens it again.
  await expect(panel(page)).toBeHidden();
  await summary(page).click();
  await expect(panel(page)).toBeVisible();

  // A chip turned off keeps its darker face, focused by the click or under the pointer.
  await chip(page, "Bo").click();
  await expect(chip(page, "Bo")).toHaveAttribute("aria-pressed", "false");
  expect(await face(chip(page, "Bo")), "off, under the pointer").toBe("#564e48");
  await page.mouse.move(0, 0);
  expect(await face(chip(page, "Bo")), "off, focused by the click").toBe("#463f3a");
});

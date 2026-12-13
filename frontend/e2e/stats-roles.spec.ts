import { expect, test, type Page } from "@playwright/test";
import { game, seatsOf } from "../src/stats/testGames";
import { NARROW_PHONE } from "./layout";
import { settle } from "./lobby";
import {
  bigStatsData,
  card,
  checkStatsPage,
  expectWholeTables,
  headingGap,
  pressPinned,
  sectionScope,
  statsSizesFor,
  stubStats,
  type WholeTable,
} from "./stats";

/**
 * ROLES & CARDS in the browser: seventeen cards that fit every stats size, wide tables scrolling in
 * their card, and the split tables that fitted their cards before their heads sorted (#109) still
 * whole there.
 */

/** ROLES & CARDS' section of the stats page, which its checks and card look-ups look inside. */
const SCOPE = sectionScope("roles");

/** StatCard's line for a filter with no games (StatCard imports CSS, so it is not imported here). */
const NO_GAMES = "No games yet with these players.";

const TITLES = [
  "Role split",
  "Role luck",
  "Times as Hitler",
  "Longest run of one role",
  "Win rate as Liberal",
  "Win rate as Fascist",
  "Win rate as Hitler",
  "Win rate by player count",
  "First president",
  "Hands drawn",
  "Liberal accuracy",
  "Deep cover (president)",
  "Given one of each",
  "Policies enacted",
  "Vetoes asked for",
  "Fascist choices",
  "Forced Fascists",
];

const SECTIONS = ["Roles", "As president", "As chancellor", "Blame"];

/** Split tables that fit their card without scrolling, at every size but those they scrolled at
 *  before their heads sorted (#109). */
const WHOLE: WholeTable[] = [
  { region: "Role split table", scrollsAt: [] },
  { region: "Given one of each table", scrollsAt: [] },
  { region: "Vetoes asked for table", scrollsAt: [] },
  { region: "Forced Fascists table", scrollsAt: ["320x568"] },
];

/** Goes to `path` (the response already stubbed) and waits for the tab. */
async function show(page: Page, path = "/stats/roles"): Promise<void> {
  await page.goto(path);
  await expect(page.locator(".roles-tab")).toBeVisible();
  await settle(page);
}

/** Opens `path` against the big stubbed response and waits for the tab. */
async function open(page: Page, path = "/stats/roles"): Promise<void> {
  await stubStats(page, bigStatsData());
  await show(page, path);
}

test("ROLES & CARDS fits every stats size", async ({ page }) => {
  test.slow(); // the tab at every size, twice
  await stubStats(page, bigStatsData());
  // Without CPU games and with them, which make the counts larger.
  for (const path of ["/stats/roles", "/stats/roles?cpu=1"]) {
    await show(page, path);
    for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
      await page.setViewportSize(size);
      await checkStatsPage(page, size, SCOPE);
      await expectWholeTables(page, WHOLE, size, SCOPE);
      const at = `${path} at ${size.width}x${size.height}`;
      for (const title of TITLES) {
        await expect(card(page, title, SCOPE), `${title} on ${at}`).toHaveCount(1);
      }
      await expect(page.locator(SCOPE).getByText(NO_GAMES), `no card without games on ${at}`).toHaveCount(0);
    }
  }
});

test("a wide table scrolls inside its card on a 320px phone", async ({ page }) => {
  test.skip(test.info().project.name !== "phone-360", "phone-360 only");
  await open(page);
  await checkStatsPage(page, NARROW_PHONE, SCOPE);
  const table = card(page, "Win rate by player count table", SCOPE);
  const { scrollWidth, clientWidth } = await table.evaluate((box) => ({ scrollWidth: box.scrollWidth, clientWidth: box.clientWidth }));
  expect(scrollWidth, "the table scrolls rather than squeezing").toBeGreaterThan(clientWidth);
});

test("a split table's names wrap whole inside their column at 320px", async ({ page }) => {
  // Two twelve-character names that differ only in their last letter, and three short ones.
  const names = ["WWWWWWWWWWW1", "WWWWWWWWWWW2", "Cy", "Di", "Ed"];
  const T0 = Date.UTC(2026, 10, 1, 20, 0);
  await stubStats(page, {
    players: names.map((name, i) => ({ number: i + 1, name })),
    games: [1, 2, 3].map((i) => game(`w${i}`, T0 + i * 3_600_000, seatsOf([1, 2, 3, 4, 5]), "LIBERAL")),
  });
  await page.setViewportSize(NARROW_PHONE);
  await page.goto("/stats/roles");
  await expect(page.locator(".roles-tab")).toBeVisible();
  await settle(page);
  const table = card(page, "Role split table", SCOPE);
  for (const name of names.slice(0, 2)) {
    const cell = table.getByRole("rowheader", { name, exact: true });
    // Where the name's text is drawn, line by line, against the cell's box: none of it outside.
    const drawn = await cell.evaluate((th) => {
      const box = th.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(th.querySelector(".player-name")!);
      const lines = Array.from(range.getClientRects());
      return {
        left: Math.min(...lines.map((r) => r.left)) - box.left,
        right: box.right - Math.max(...lines.map((r) => r.right)),
        clip: getComputedStyle(th).textOverflow,
      };
    });
    expect(drawn.left, `${name} starts inside its cell`).toBeGreaterThanOrEqual(-0.5);
    expect(drawn.right, `${name} ends inside its cell`).toBeGreaterThanOrEqual(-0.5);
    expect(drawn.clip, `${name} is never cut short`).not.toBe("ellipsis");
    await expect(cell).toHaveAttribute("title", name);
  }
});

test("the section button brings ROLES & CARDS under the bar and keeps the filter", async ({ page }) => {
  await stubStats(page, bigStatsData());
  await page.goto("/stats?cpu=1");
  const buttons = page.getByRole("navigation", { name: "Stats sections" });
  await expect(buttons).toBeVisible();
  await settle(page);
  const button = buttons.getByRole("link", { name: "ROLES & CARDS", exact: true });
  await pressPinned(page, button);
  await expect(page).toHaveURL(/\/stats\/roles\?cpu=1$/);
  await expect(button).toHaveAttribute("aria-current", "location");
  // The section's heading just under the bar, where a scroll into view lands (App.css's scroll-padding-top).
  await expect(page.locator(SCOPE).getByRole("heading", { level: 2, name: "Roles & cards", exact: true })).toBeVisible();
  await expect.poll(async () => Math.abs(await headingGap(page, "roles"))).toBeLessThanOrEqual(1);
  for (const section of SECTIONS) {
    await expect(page.locator(SCOPE).getByRole("heading", { level: 3, name: section, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("switch", { name: "Include games with Bots", includeHidden: true })).toHaveAttribute(
    "aria-checked",
    "true"
  );
});

import { expect, test, type Page } from "@playwright/test";
import { routePath, sectionHeadingId, sectionId, type TabId } from "../src/stats/routes";
import { NARROW_PHONE } from "./layout";
import { settle } from "./lobby";
import {
  bigStatsData,
  card,
  checkStatsPage,
  dataCard,
  headingGap,
  pressPinned as press,
  sectionScope,
  statsSizesFor,
  stubStats,
  waitForPage,
} from "./stats";

/**
 * The stats page's search (#140, Phase 29D): a box in the pinned bar shows only the cards whose
 * title matches what is typed (a part anywhere, or with `*` and `?` the whole title), marks the
 * part that matched, hides the groups and sections left with none, and counts each section's
 * matches on its button, a button at 0 doing nothing. The search stays through a filter change, a
 * press and back and forward, and a reload forgets it. Every scroll a test makes itself is
 * `scrollBy` in steps of 100px.
 */

const data = bigStatsData();
const LATEST = Math.max(...data.games.map((g) => g.endedAt));
/** The clock, an hour after the last game. */
const NOW = LATEST + 3_600_000;
/** How long the sections may take to catch up with a new filter (stats-page.spec.ts' reasons). */
const CATCH_UP_MS = 20_000;

/** The sections in order, with their buttons' labels. */
const SECTIONS: { id: TabId; label: string }[] = [
  { id: "overview", label: "OVERVIEW" },
  { id: "roles", label: "ROLES & CARDS" },
  { id: "votes", label: "VOTES & POWERS" },
  { id: "rivals", label: "RIVALS" },
  { id: "endings", label: "ENDINGS" },
  { id: "activity", label: "ACTIVITY" },
  { id: "records", label: "RECORDS" },
];
const label = (id: TabId) => SECTIONS.find((section) => section.id === id)!.label;
const sectionPath = (id: TabId) => routePath({ page: "tab", tab: id });

/**
 * Each query's matches by section, from the tabs' titles: a title added or renamed later changes
 * them, and the section it is in shows where.
 */
type Counts = Partial<Record<TabId, number>>;
const STREAK: Counts = { overview: 3, records: 3 };
const RATE: Counts = { overview: 1, roles: 4, votes: 1, endings: 1 };
const RIVALRY: Counts = { rivals: 2 };
const TIME: Counts = { roles: 1, votes: 2 };

const isPhone = () => test.info().project.name.startsWith("phone");

/** The game's phone-only query, which puts the search box on a line of its own on a phone. */
const PHONE_ONLY =
  "((max-width: 768px) or (aspect-ratio < 5/4) or (max-height: 500px)) and (not ((min-width: 700px) and (aspect-ratio < 5/4)))";

const nav = (page: Page) => page.getByRole("navigation", { name: "Stats sections" });
const searchBox = (page: Page) => page.getByRole("searchbox", { name: "Search stats" });
const statusLine = (page: Page) => page.locator(".stats-search-status");
/** A section's button by its whole name, its count's words included while there is a search. */
const button = (page: Page, name: string) => nav(page).getByRole("link", { name, exact: true });
/** A section's button's name with its count in words: "RIVALS 2 matches", "ROLES & CARDS no matches". */
const countedName = (id: TabId, count: number) =>
  `${label(id)} ${count === 0 ? "no matches" : count === 1 ? "1 match" : `${count} matches`}`;

/** The page's `scrollY` once it has stopped moving: the same for ten frames in a row. */
const stillScroll = (page: Page) =>
  page.evaluate(async () => {
    let last = Number.NaN;
    let same = 0;
    while (same < 10) {
      await new Promise((done) => requestAnimationFrame(done));
      if (window.scrollY === last) same += 1;
      else {
        same = 0;
        last = window.scrollY;
      }
    }
    return last;
  });

/** Scrolls the window by `distance` in steps of 100px (the last one shorter), two frames after each. */
const scrollInSteps = (page: Page, distance: number) =>
  page.evaluate(async (total) => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    let left = Math.round(total);
    while (left !== 0) {
      const by = Math.abs(left) >= 100 ? Math.sign(left) * 100 : left;
      window.scrollBy(0, by);
      left -= by;
      await frame();
      await frame();
    }
  }, distance);

/** Opens `path` against the big response, the clock an hour after its last game, and settles it. */
async function open(page: Page, path: string): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await stubStats(page, data);
  await page.goto(path);
  await waitForPage(page.locator(sectionScope("records")), "attached");
  await settle(page);
  await stillScroll(page);
}

/**
 * Puts `text` in the search box as one change, in place of what it held: the field focused where
 * it is drawn (no scroll to it, as Playwright's own `fill` would make), then typed.
 */
async function search(page: Page, text: string): Promise<void> {
  await searchBox(page).evaluate((el: HTMLInputElement) => {
    el.focus({ preventScroll: true });
    el.select();
  });
  if (text === "") await page.keyboard.press("Backspace");
  else await page.keyboard.insertText(text);
  await expect(searchBox(page)).toHaveValue(text);
}

/** Each shown card's title and the part of it marked, by section: an element is shown when it has a box. */
const shownCards = (page: Page) =>
  page.evaluate((ids) => {
    const shown = (el: Element) => el.getClientRects().length > 0;
    const bySection: Record<string, { title: string; marked: string | null }[]> = {};
    for (const id of ids) {
      const section = document.getElementById(id)!;
      bySection[id] = Array.from(section.querySelectorAll(".stats-card"))
        .filter(shown)
        .map((el) => {
          const title = el.querySelector(".stats-card-title")!;
          return { title: title.textContent ?? "", marked: title.querySelector("mark")?.textContent ?? null };
        });
    }
    return bySection;
  }, SECTIONS.map((s) => sectionId(s.id)));

/**
 * Checks the page under `query`: each section shows exactly its count of cards, each title
 * matching (`matches`) and marked (`marked`, the part a title should have in its `mark`); a
 * section with none hidden and its button greyed; each button's count; and the status line.
 */
async function expectMatches(
  page: Page,
  query: string,
  counts: Counts,
  matches: (title: string) => boolean,
  marked: (title: string) => string
): Promise<void> {
  const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);
  await expect(statusLine(page), query).toHaveText(`${total} stat${total === 1 ? " matches" : "s match"}`);
  const cards = await shownCards(page);
  for (const { id } of SECTIONS) {
    const count = counts[id] ?? 0;
    const at = `${query}: ${label(id)}`;
    const shown = cards[sectionId(id)];
    expect(shown.length, at).toBe(count);
    for (const { title, marked: mark } of shown) {
      expect(matches(title), `${at}: ${title}`).toBe(true);
      expect(mark, `${at}: ${title}'s mark`).toBe(marked(title));
    }
    const link = button(page, countedName(id, count));
    await expect(link, at).toBeVisible();
    if (count === 0) {
      await expect(link, at).toHaveAttribute("aria-disabled", "true");
      await expect(page.locator(sectionScope(id)), at).toBeHidden();
    } else {
      await expect(link, at).not.toHaveAttribute("aria-disabled", "true");
      await expect(page.locator(sectionScope(id)), at).toBeVisible();
    }
  }
}

/** Matches a plain query: the title holds it, ignoring case, and the first place it does is marked. */
const plain = (query: string) =>
  [
    (title: string) => title.toLowerCase().includes(query),
    (title: string) => {
      const at = title.toLowerCase().indexOf(query);
      return title.slice(at, at + query.length);
    },
  ] as const;

/** The text of each shown heading in `selector`. */
const shownHeadings = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => els.filter((el) => el.getClientRects().length > 0).map((el) => el.textContent));

test("searching narrows the page and counts", async ({ page }) => {
  test.slow();
  await open(page, "/stats");
  await expect(statusLine(page)).toHaveText("");
  await search(page, "rate");
  await expectMatches(page, "rate", RATE, ...plain("rate"));
  await search(page, "streak");
  await expectMatches(page, "streak", STREAK, ...plain("streak"));
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    await checkStatsPage(page, size);
  }
});

test("wildcards match whole titles", async ({ page }) => {
  await open(page, "/stats");
  const whole = (title: string) => title;
  await search(page, "*rivalry");
  await expectMatches(page, "*rivalry", RIVALRY, (title) => /^.*rivalry$/i.test(title), whole);
  expect((await shownCards(page))[sectionId("rivals")].map((c) => c.title)).toEqual(["Closest rivalry", "Most lopsided rivalry"]);
  await search(page, "t?me*");
  await expectMatches(page, "t?me*", TIME, (title) => /^t.me.*$/i.test(title), whole);
});

test("grid cells and group headings hide with their cards", async ({ page }) => {
  await open(page, "/stats");
  await search(page, "times");
  await expect(statusLine(page)).toHaveText("5 stats match");
  // ACTIVITY: no grid cell takes room without a shown card in it.
  const cells = await page.locator(`${sectionScope("activity")} .activity-cell`).evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      const card = el.querySelector(".stats-card");
      return { slug: el.getAttribute("data-card"), shown: card !== null && card.getClientRects().length > 0, w: box.width, h: box.height };
    })
  );
  expect(cells.filter((c) => c.shown).map((c) => c.slug)).toEqual(["busiest-times", "decision-times"]);
  for (const cell of cells.filter((c) => !c.shown)) expect([cell.w, cell.h], cell.slug ?? "").toEqual([0, 0]);
  // "Busiest times" is in When, "Decision times" in Timing.
  expect(await shownHeadings(page, `${sectionScope("activity")} .activity-heading`)).toEqual(["When", "Timing"]);
  expect(await shownHeadings(page, `${sectionScope("votes")} .votes-heading`)).toEqual(["POWERS AND SURVIVAL"]);
  expect(await shownHeadings(page, `${sectionScope("roles")} .roles-heading`)).toEqual(["Roles"]);
  await expect(page.locator(sectionScope("records"))).toBeHidden();
});

test("the box's place", async ({ page }) => {
  test.slow();
  await open(page, "/stats");
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    await page.setViewportSize(size);
    await stillScroll(page);
    const at = `${size.width}x${size.height}`;
    const phone = await page.evaluate((query) => matchMedia(query).matches, PHONE_ONLY);
    const box = (await searchBox(page).boundingBox())!;
    const row = (await page.locator(".stats-bar-row").boundingBox())!;
    const players = (await page.locator(".filter-bar").boundingBox())!;
    const buttons = (await nav(page).boundingBox())!;
    if (phone) {
      expect(box.y, `the box under the Players line at ${at}`).toBeGreaterThanOrEqual(players.y + players.height - 0.5);
      expect(box.y + box.height, `the box above the buttons at ${at}`).toBeLessThanOrEqual(buttons.y + 0.5);
      expect(Math.abs(box.x - row.x), `the box across the bar at ${at}`).toBeLessThanOrEqual(1);
      expect(Math.abs(box.x + box.width - (row.x + row.width)), `the box across the bar at ${at}`).toBeLessThanOrEqual(1);
    } else {
      // The Players button's face: its box less the shadow drawn under it (App.css' --button-depth).
      const players = page.getByRole("button", { name: /^Players: / });
      const summary = (await players.boundingBox())!;
      const depth = await players.evaluate((el) => parseFloat(getComputedStyle(el).getPropertyValue("--button-depth")) || 0);
      const faceMiddle = summary.y + (summary.height - depth) / 2;
      expect(box.x, `the box after the Players button at ${at}`).toBeGreaterThan(summary.x + summary.width);
      expect(Math.abs(box.y + box.height / 2 - faceMiddle), `the box in line with the Players button at ${at}`).toBeLessThanOrEqual(2);
      expect(Math.abs(box.x + box.width - (row.x + row.width)), `the box at the row's right at ${at}`).toBeLessThanOrEqual(1);
    }
  }
});

test("a button at 0 does nothing", async ({ page, context }) => {
  await open(page, "/stats");
  await search(page, "streak");
  const roles = button(page, countedName("roles", 0));
  await expect(roles).toHaveAttribute("aria-disabled", "true");
  const url = page.url();
  const place = await stillScroll(page);
  const pages = context.pages().length;
  const unchanged = async (how: string) => {
    await page.waitForTimeout(300);
    expect(page.url(), how).toBe(url);
    expect(await stillScroll(page), how).toBe(place);
    expect(context.pages().length, how).toBe(pages);
  };

  await roles.evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
  await page.keyboard.press("Enter");
  await unchanged("Enter");
  await press(page, roles);
  await unchanged("a press");
  if (!isPhone()) {
    const box = (await roles.boundingBox())!;
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await page.keyboard.down(modifier);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.up(modifier);
    await unchanged(`${modifier}+click`);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: "middle" });
    await unchanged("a middle click");
  }
  await expect(roles).not.toHaveAttribute("aria-current", /./);
});

test("the charts come back whole", async ({ page }) => {
  await open(page, "/stats");
  await search(page, "zzz");
  await expect(page.locator(sectionScope("overview"))).toBeHidden();
  await search(page, "");
  await expect(page.locator(sectionScope("activity"))).toBeVisible();
  const charts = [
    card(page, "Rating history", sectionScope("overview")).locator(".chart"),
    dataCard(page, "games-over-time", sectionScope("activity")).locator(".chart"),
  ];
  for (const chart of charts) {
    await expect
      .poll(
        () =>
          chart.evaluate((el) => {
            const svg = el.querySelector("svg")!;
            return Math.abs(svg.viewBox.baseVal.width - el.getBoundingClientRect().width);
          }),
        "drawn at its frame's width"
      )
      .toBeLessThanOrEqual(1);
  }
});

test("the no-match line", async ({ page }) => {
  test.slow();
  await open(page, "/stats");
  await search(page, "zzz");
  await expect(page.locator("p.stats-no-match")).toHaveText("No stats match “zzz”.");
  await expect(statusLine(page)).toHaveText("0 stats match");
  for (const { id } of SECTIONS) {
    await expect(page.locator(sectionScope(id))).toBeHidden();
    await expect(button(page, countedName(id, 0))).toHaveAttribute("aria-disabled", "true");
  }
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    await checkStatsPage(page, size);
  }
});

test("a filter change keeps the search", async ({ page }) => {
  await open(page, "/stats");
  await search(page, "rate");
  await press(page, page.locator(".filter-summary"));
  const chip = page.getByRole("group", { name: "Players" }).getByRole("button", { name: "WWWWWWWWWW01", exact: true });
  await expect(chip).toBeVisible();
  await press(page, chip);
  await expect(page).toHaveURL("/stats?players=2,3,4,5,6,7,8,9,10");
  await expect(page.locator(".stats-sections")).not.toHaveAttribute("aria-busy", "true", { timeout: CATCH_UP_MS });
  await expect(searchBox(page)).toHaveValue("rate");
  await expectMatches(page, "rate", RATE, ...plain("rate"));
});

test("a section press keeps the search", async ({ page }) => {
  await open(page, "/stats");
  await search(page, "rate");
  await press(page, button(page, countedName("roles", 4)));
  await expect(page).toHaveURL(sectionPath("roles"));
  await expect(searchBox(page)).toHaveValue("rate");
  await expect
    .poll(async () => {
      await stillScroll(page);
      return Math.abs(await headingGap(page, "roles"));
    }, "ROLES & CARDS' heading under the bar")
    .toBeLessThanOrEqual(1);
  await expectMatches(page, "rate", RATE, ...plain("rate"));
});

test("back and forward keep the search", async ({ page }) => {
  await open(page, sectionPath("endings"));
  await search(page, "rate");
  const place = await stillScroll(page);
  await press(page, button(page, countedName("roles", 4)));
  await expect(page).toHaveURL(sectionPath("roles"));
  await stillScroll(page);
  await page.waitForTimeout(300); // the place written in the entry
  await page.goBack();
  await expect(page).toHaveURL(sectionPath("endings"));
  await expect(searchBox(page)).toHaveValue("rate");
  await expect.poll(async () => Math.abs((await stillScroll(page)) - place), "back at the place left").toBeLessThanOrEqual(2);
  await expectMatches(page, "rate", RATE, ...plain("rate"));
  await page.goForward();
  await expect(page).toHaveURL(sectionPath("roles"));
  await expect(searchBox(page)).toHaveValue("rate");
  await expect
    .poll(async () => {
      await stillScroll(page);
      return Math.abs(await headingGap(page, "roles"));
    }, "forward at ROLES & CARDS")
    .toBeLessThanOrEqual(1);
});

test("clearing keeps the first card in view", async ({ page }) => {
  await open(page, "/stats");
  for (const clear of ["Clear search", "Escape"]) {
    await search(page, "e");
    await stillScroll(page);
    // Deep into RECORDS: its heading just past the bar, so one of its cards is first under it.
    await scrollInSteps(
      page,
      await page.evaluate((id) => {
        const landing = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
        return document.getElementById(id)!.getBoundingClientRect().top - landing + 60;
      }, sectionHeadingId("records"))
    );
    await stillScroll(page);
    const first = await page.evaluate(() => {
      const pinnedTop = parseFloat(document.documentElement.style.getPropertyValue("--pinned-top")) || 0;
      for (const el of Array.from(document.querySelectorAll("[data-first-under-bar]"))) el.removeAttribute("data-first-under-bar");
      const found = Array.from(document.querySelectorAll(".stats-sections .stats-card")).find((el) => {
        const box = el.getBoundingClientRect();
        return box.height > 0 && box.bottom > pinnedTop;
      });
      found?.setAttribute("data-first-under-bar", "");
      return found ? { title: found.querySelector(".stats-card-title")!.textContent, records: found.closest("#stats-records") !== null } : null;
    });
    expect(first?.records, `a RECORDS card first under the bar (${clear})`).toBe(true);
    if (clear === "Escape") {
      await searchBox(page).evaluate((el: HTMLElement) => el.focus({ preventScroll: true }));
      await page.keyboard.press("Escape");
    } else {
      await press(page, page.getByRole("button", { name: "Clear search" }));
    }
    await expect(searchBox(page)).toHaveValue("");
    await expect(page.locator(sectionScope("roles"))).toBeVisible();
    await stillScroll(page);
    const gap = await page.evaluate(() => {
      const landing = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
      return document.querySelector("[data-first-under-bar]")!.getBoundingClientRect().top - landing;
    });
    expect(Math.abs(gap), `${first?.title} back under the bar (${clear})`).toBeLessThanOrEqual(2);
  }
});

test("the box on phones", async ({ page }) => {
  test.skip(!isPhone(), "the phones' bar and targets");
  await open(page, "/stats");
  const box = searchBox(page);
  expect(await box.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
  expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await box.tap();
  await expect(box).toBeFocused();
  await page.keyboard.insertText("rate");
  const clear = page.getByRole("button", { name: "Clear search" });
  const clearBox = (await clear.boundingBox())!;
  expect(clearBox.width).toBeGreaterThanOrEqual(44);
  expect(clearBox.height).toBeGreaterThanOrEqual(44);
  await stillScroll(page);
  const bar = page.locator(".pinned-bar");
  for (let i = 0; i < 6; i++) {
    await scrollInSteps(page, 100);
    await expect(bar, `shown after ${(i + 1) * 100}px with the field focused`).not.toHaveClass(/is-hidden/);
  }

  if (test.info().project.name === "phone-360") {
    await page.setViewportSize(NARROW_PHONE);
    await stillScroll(page);
    const field = (await box.boundingBox())!;
    const row = (await page.locator(".stats-bar-row").boundingBox())!;
    const players = (await page.locator(".filter-bar").boundingBox())!;
    expect(field.y, "a line of its own at 320x568").toBeGreaterThanOrEqual(players.y + players.height - 0.5);
    expect(Math.abs(field.width - row.width), "across the bar at 320x568").toBeLessThanOrEqual(1);
    await checkStatsPage(page, NARROW_PHONE);
  }
});

test("a reload forgets the search", async ({ page }) => {
  await open(page, "/stats");
  await search(page, "rate");
  await expect(page.locator(sectionScope("rivals"))).toBeHidden();
  await page.reload();
  await waitForPage(page.locator(sectionScope("records")), "attached");
  await settle(page);
  await expect(searchBox(page)).toHaveValue("");
  await expect(statusLine(page)).toHaveText("");
  for (const { id } of SECTIONS) {
    await expect(page.locator(sectionScope(id))).toBeVisible();
    await expect(button(page, label(id))).toBeVisible();
  }
});

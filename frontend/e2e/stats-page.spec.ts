import { expect, test, type Locator, type Page } from "@playwright/test";
import { routePath, sectionId, type TabId } from "../src/stats/routes";
import { settle } from "./lobby";
import {
  bigStatsData,
  card,
  checkStatsPage,
  headingGap,
  pressPinned as press,
  sectionScope,
  statsSizesFor,
  stubStats,
  waitForPage,
} from "./stats";

/**
 * The one stats page (#140, Phase 29C-B): every tab a section of `/stats`, under a pinned bar of
 * the filter and the section buttons. The page fits every size whole; a button brings its section's
 * heading under the bar and lights; the lit button follows the scroll; a section's address lands
 * at its section; and back and forward return to the place left, from a press, a link, another
 * document or a chip. Every scroll a test makes itself is `scrollBy` in steps of 100px.
 */

const data = bigStatsData();
const LATEST = Math.max(...data.games.map((g) => g.endedAt));
/** The clock, an hour after the last game. */
const NOW = LATEST + 3_600_000;
/**
 * How long the sections may take to catch up with a new filter: a few hundred milliseconds alone,
 * but up to 3.5 s seen in Firefox while the other workers' browsers load the machine.
 */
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

const isPhone = () => test.info().project.name.startsWith("phone");
const isDesktop = () => !isPhone();

const nav = (page: Page) => page.getByRole("navigation", { name: "Stats sections" });
const button = (page: Page, text: string) => nav(page).getByRole("link", { name: text, exact: true });
const lit = (page: Page) => nav(page).locator('[aria-current="location"]').allTextContents();

/** Two animation frames. */
const frames = (page: Page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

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

/**
 * The title of the card at the bar's edge (`--pinned-top`): the first card of the page whose
 * bottom is below it, the card a reader sees first under the bar.
 */
const cardAtBarEdge = (page: Page) =>
  page.evaluate(() => {
    const pinnedTop = parseFloat(document.documentElement.style.getPropertyValue("--pinned-top")) || 0;
    const cards = Array.from(document.querySelectorAll(".stats-sections .stats-card"));
    const card = cards.find((el) => el.getBoundingClientRect().bottom > pinnedTop);
    return card?.querySelector(".stats-card-title")?.textContent ?? null;
  });

/** An element's top in the window. */
const topOf = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().top);

/** Goes to `path`, waits for every section, settles the page (its fonts in) and its scroll. */
async function go(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await waitForPage(page.locator(sectionScope("records")), "attached");
  await settle(page);
  await stillScroll(page);
}

/** Opens `path` against the big response, the clock an hour after its last game. */
async function open(page: Page, path: string): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await stubStats(page, data);
  await go(page, path);
}

/** Presses the section button labelled `text`. */
const pressButton = (page: Page, text: string) => press(page, button(page, text));

/** On a phone, scrolls up a little so a bar slid away comes back, and waits for it. */
async function barBack(page: Page): Promise<void> {
  if (!isPhone()) return;
  await scrollInSteps(page, -40);
  await expect(page.locator(".pinned-bar")).not.toHaveClass(/is-hidden/);
}

for (const [which, path] of [
  ["without CPU games", "/stats"],
  ["with CPU games", "/stats?cpu=1"],
]) {
  test(`the whole page fits every size, ${which}`, async ({ page }) => {
    test.slow();
    await open(page, path);
    for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
      await checkStatsPage(page, size);
    }
  });
}

test("each button brings its heading under the bar", async ({ page }) => {
  test.slow();
  await open(page, "/stats?cpu=1");
  for (const { id, label: text } of SECTIONS) {
    await pressButton(page, text);
    await expect(button(page, text), `${text} lit at once`).toHaveAttribute("aria-current", "location");
    await stillScroll(page);
    if (id === "overview") expect(await page.evaluate(() => scrollY), "OVERVIEW at the top").toBe(0);
    else expect(Math.abs(await headingGap(page, id)), `${text}'s heading under the bar`).toBeLessThanOrEqual(1);
    await expect(page).toHaveURL(`${sectionPath(id)}?cpu=1`);
    await page.waitForTimeout(300);
    expect(await lit(page), `${text} lit once the scroll has ended`).toEqual([text]);
  }

  // With less motion, at once.
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const { id, label: text } of [...SECTIONS].reverse()) {
    await pressButton(page, text);
    await frames(page);
    if (id === "overview") expect(await page.evaluate(() => scrollY), "OVERVIEW at once").toBe(0);
    else expect(Math.abs(await headingGap(page, id)), `${text}'s heading at once`).toBeLessThanOrEqual(1);
  }
});

test("a press mid-scroll goes to the last button pressed", async ({ page }) => {
  await open(page, "/stats");
  await pressButton(page, "ACTIVITY");
  await pressButton(page, "RIVALS");
  await stillScroll(page);
  await page.waitForTimeout(300);
  expect(Math.abs(await headingGap(page, "rivals")), "RIVALS' heading under the bar").toBeLessThanOrEqual(1);
  expect(await lit(page)).toEqual(["RIVALS"]);
  await expect(page).toHaveURL(sectionPath("rivals"));
});

test("the lit button follows the scroll", async ({ page }) => {
  test.slow();
  await open(page, "/stats");
  const sectionIds = SECTIONS.map(({ id, label }) => ({ id: sectionId(id), label }));
  const result = await page.evaluate(async (sections) => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    const root = document.documentElement;
    /** The rule: the last section whose top has reached the bar, the first before, the last at the end. */
    const expected = () => {
      const pinnedTop = parseFloat(root.style.getPropertyValue("--pinned-top")) || 0;
      if (window.scrollY + window.innerHeight >= root.scrollHeight - 1) return sections[sections.length - 1].label;
      let found = sections[0].label;
      for (const { id, label } of sections) {
        if (document.getElementById(id)!.getBoundingClientRect().top <= pinnedTop + 1) found = label;
      }
      return found;
    };
    const shown = () => document.querySelector('nav[aria-label="Stats sections"] [aria-current="location"]')?.textContent ?? "";
    const order: string[] = [];
    const wrong: string[] = [];
    for (let step = 0; step < 2000; step++) {
      const want = expected();
      let got = shown();
      // The lit button follows within a frame or two of the scroll.
      for (let wait = 0; wait < 6 && got !== want; wait++) {
        await frame();
        got = shown();
      }
      if (got !== want) wrong.push(`at ${Math.round(window.scrollY)}: ${got}, not ${want}`);
      if (order[order.length - 1] !== got) order.push(got);
      if (window.scrollY + window.innerHeight >= root.scrollHeight - 1) break;
      window.scrollBy(0, 100);
      await frame();
      await frame();
    }
    return { order, wrong };
  }, sectionIds);
  expect(result.wrong).toEqual([]);
  expect(result.order, "each section lit in turn, RECORDS at the end").toEqual(SECTIONS.map((s) => s.label));
});

test("the last section stays lit at the page's end", async ({ page }) => {
  await open(page, "/stats");
  const sizes = [...(isDesktop() ? [{ width: 1600, height: 900 }] : []), page.viewportSize()!];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await pressButton(page, "OVERVIEW");
    await stillScroll(page);
    await pressButton(page, "RECORDS");
    expect(await lit(page), `RECORDS lit at once at ${size.width}x${size.height}`).toEqual(["RECORDS"]);
    await stillScroll(page);
    await page.waitForTimeout(300);
    expect(await lit(page), `RECORDS lit after the scroll at ${size.width}x${size.height}`).toEqual(["RECORDS"]);
  }

  // With no counted game every section is a line or a few.
  await go(page, "/stats?players=");
  await pressButton(page, "RECORDS");
  expect(await lit(page), "RECORDS at once, no games").toEqual(["RECORDS"]);
  await stillScroll(page);
  await page.waitForTimeout(300);
  expect(await lit(page), "RECORDS after the press, no games").toEqual(["RECORDS"]);
  await barBack(page);
  await pressButton(page, "ENDINGS");
  expect(await lit(page), "ENDINGS at once, no games").toEqual(["ENDINGS"]);
});

test("a section address loads and reloads at its section", async ({ page }) => {
  await open(page, sectionPath("votes"));
  for (const id of ["votes", "records"] as const) {
    if (id !== "votes") await go(page, sectionPath(id));
    expect(Math.abs(await headingGap(page, id)), `${id} loads at its section`).toBeLessThanOrEqual(1);
    expect(await lit(page)).toEqual([label(id)]);
    await page.reload();
    await waitForPage(page.locator(sectionScope("records")), "attached");
    await settle(page);
    await stillScroll(page);
    expect(Math.abs(await headingGap(page, id)), `${id} reloads at its section`).toBeLessThanOrEqual(1);
  }
  await go(page, "/stats");
  expect(await page.evaluate(() => scrollY), "/stats at the top").toBe(0);
  expect(await lit(page)).toEqual(["OVERVIEW"]);
});

test("the fonts coming late keep the landing", async ({ page }) => {
  test.skip(isPhone(), "a desktop browser's fonts");
  await page.clock.setFixedTime(NOW);
  await stubStats(page, data);
  // Every font the page asks for is held back until the test lets the fonts in.
  let letIn = () => undefined as void;
  let held = Promise.resolve();
  const holdFonts = () => {
    held = new Promise<void>((resolve) => (letIn = resolve));
  };
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "font") await held;
    await route.fallback();
  });
  const fontsIn = async () => {
    letIn();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
  };

  // Landed before the fonts come, and again once they are in. Neither load waits for the load
  // event, which Firefox holds back until the fonts are in.
  holdFonts();
  await page.goto(sectionPath("records"), { waitUntil: "commit" });
  await waitForPage(page.locator(sectionScope("records")), "attached");
  await expect.poll(async () => Math.abs(await headingGap(page, "records")), "landed before the fonts").toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.fonts.status), "the fonts still on their way").toBe("loading");
  await fontsIn();
  await stillScroll(page);
  expect(Math.abs(await headingGap(page, "records")), "under the bar once the fonts are in").toBeLessThanOrEqual(1);

  // A wheel turn before the fonts come: the page stays where the reader put it.
  holdFonts();
  await page.reload({ waitUntil: "commit" });
  await waitForPage(page.locator(sectionScope("records")), "attached");
  await expect.poll(async () => Math.abs(await headingGap(page, "records"))).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => document.fonts.status), "the fonts still on their way").toBe("loading");
  await page.mouse.move(400, 400);
  await page.mouse.wheel(0, -400);
  await expect.poll(() => headingGap(page, "records"), "the wheel moved the page").toBeGreaterThan(200);
  await fontsIn();
  await stillScroll(page);
  expect(await headingGap(page, "records"), "no landing after the reader's wheel").toBeGreaterThan(200);
});

test("back and forward return to the place left", async ({ page }) => {
  await open(page, "/stats");
  await scrollInSteps(page, 1500);
  await barBack(page);
  const place = await stillScroll(page);
  await pressButton(page, "ENDINGS");
  await stillScroll(page);
  await expect(page).toHaveURL(sectionPath("endings"));

  await page.goBack();
  await expect(page).toHaveURL("/stats");
  await expect.poll(async () => Math.abs((await stillScroll(page)) - place), "back at the place left").toBeLessThanOrEqual(2);
  await page.goForward();
  await expect(page).toHaveURL(sectionPath("endings"));
  await expect
    .poll(async () => {
      await stillScroll(page);
      return Math.abs(await headingGap(page, "endings"));
    }, "forward at ENDINGS")
    .toBeLessThanOrEqual(1);
});

test("back from a player's page returns to the card", async ({ page }) => {
  await open(page, sectionPath("rivals"));
  const people = card(page, "People", sectionScope("rivals"));
  await scrollInSteps(page, await people.evaluate((el) => el.getBoundingClientRect().top - window.innerHeight / 3));
  await stillScroll(page);
  const peopleTop = await topOf(people);
  await people.locator("tbody a.player-link").first().click();
  await expect(page).toHaveURL(/\/players\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(sectionPath("rivals"));
  await expect
    .poll(async () => {
      await stillScroll(page);
      return Math.abs((await topOf(people)) - peopleTop);
    }, "People where it was")
    .toBeLessThanOrEqual(2);

  // The same into RECORDS, through its See the game link.
  const link = page.locator(sectionScope("records")).locator("a.records-game-link");
  await scrollInSteps(page, await link.evaluate((el) => el.getBoundingClientRect().top - window.innerHeight / 2));
  await stillScroll(page);
  const linkTop = await topOf(link);
  await link.click();
  await expect(page).toHaveURL(/\/games\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(sectionPath("rivals"));
  await expect
    .poll(async () => {
      await stillScroll(page);
      return Math.abs((await topOf(link)) - linkTop);
    }, "See the game where it was")
    .toBeLessThanOrEqual(2);
});

test("back from another document returns to the place", async ({ page }) => {
  // No clock here: Playwright's clock replaces `performance`, whose navigation entry tells the
  // page it came back by Back.
  await stubStats(page, data);
  await go(page, sectionPath("activity"));
  await scrollInSteps(page, 700);
  const place = await stillScroll(page);
  await page.waitForTimeout(300); // the place written in the entry
  await page.goto("/");
  await expect(page.getByRole("button", { name: "CREATE LOBBY" })).toBeVisible();
  await page.goBack();
  await waitForPage(page.locator(sectionScope("records")), "attached");
  await expect(page).toHaveURL(sectionPath("activity"));
  await expect
    .poll(async () => Math.abs((await stillScroll(page)) - place), "back at ACTIVITY's place")
    .toBeLessThanOrEqual(2);
});

test("a chip far down keeps the place, and back undoes it there", async ({ page }) => {
  await open(page, sectionPath("votes"));
  await scrollInSteps(page, 1200);
  await barBack(page);
  // The Players panel open first: on a phone it opens in the bar, which the page makes room for.
  await press(page, page.locator(".filter-summary"));
  const chip = page.getByRole("group", { name: "Players" }).getByRole("button", { name: "WWWWWWWWWW01", exact: true });
  await expect(chip).toBeVisible();
  const place = await stillScroll(page);
  const seenFirst = await cardAtBarEdge(page);
  expect(seenFirst, "a card under the bar").not.toBeNull();
  // The page scrolls nothing itself for a filter change.
  await page.evaluate(() => {
    const calls: string[] = [];
    (window as unknown as { scrollCalls: string[] }).scrollCalls = calls;
    for (const name of ["scrollTo", "scroll", "scrollBy"] as const) {
      const original = window[name].bind(window) as (...args: unknown[]) => void;
      (window as unknown as Record<string, unknown>)[name] = (...args: unknown[]) => {
        calls.push(name);
        original(...args);
      };
    }
    const into = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element, ...args: Parameters<Element["scrollIntoView"]>) {
      calls.push("scrollIntoView");
      into.apply(this, args);
    };
  });
  await press(page, chip);
  await expect(page).toHaveURL(`${sectionPath("votes")}?players=2,3,4,5,6,7,8,9,10`);
  await expect(page.locator(".stats-sections")).not.toHaveAttribute("aria-busy", "true", { timeout: CATCH_UP_MS });
  await stillScroll(page);
  expect(await page.evaluate(() => (window as unknown as { scrollCalls: string[] }).scrollCalls)).toEqual([]);
  expect(await lit(page), "still at VOTES & POWERS").toEqual(["VOTES & POWERS"]);
  // The sections above it change with the filter, and `scrollY` with them (the browser's scroll
  // anchoring, which keeps what is on screen in place): the reader still sees the same card first.
  expect(await cardAtBarEdge(page), "the same card under the bar").toBe(seenFirst);

  await page.goBack();
  await expect(page).toHaveURL(sectionPath("votes"));
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".stats-sections")).not.toHaveAttribute("aria-busy", "true", { timeout: CATCH_UP_MS });
  await expect
    .poll(async () => Math.abs((await stillScroll(page)) - place), { message: "back at the place", timeout: CATCH_UP_MS })
    .toBeLessThanOrEqual(2);
});

test("the bar stays on a section press", async ({ page }) => {
  test.skip(!isPhone(), "the bar slides away on phones");
  await open(page, "/stats");
  const bar = page.locator(".pinned-bar");
  await scrollInSteps(page, 1500);
  await expect(bar).toHaveClass(/is-hidden/);
  await barBack(page);
  await bar.evaluate((el) => {
    const seen = { hidden: false };
    (window as unknown as { barSeen: typeof seen }).barSeen = seen;
    new MutationObserver(() => {
      if (el.classList.contains("is-hidden")) seen.hidden = true;
    }).observe(el, { attributes: true, attributeFilter: ["class"] });
  });
  await pressButton(page, "RECORDS");
  await stillScroll(page);
  await page.waitForTimeout(300);
  expect(Math.abs(await headingGap(page, "records"))).toBeLessThanOrEqual(1);
  expect(await page.evaluate(() => (window as unknown as { barSeen: { hidden: boolean } }).barSeen.hidden)).toBe(false);
});

test("the section buttons keep the filter", async ({ page }) => {
  const search = "?players=1,3,4&cpu=1";
  await open(page, `/stats${search}`);
  for (const { id, label: text } of SECTIONS) {
    await expect(button(page, text)).toHaveAttribute("href", `${sectionPath(id)}${search}`);
  }
  await pressButton(page, "VOTES & POWERS");
  await expect(page).toHaveURL(`${sectionPath("votes")}${search}`);
  await expect(page.getByRole("switch", { name: "Include games with Bots", includeHidden: true })).toHaveAttribute(
    "aria-checked",
    "true"
  );
});

test("a section address lights its button", async ({ page }) => {
  await open(page, sectionPath("endings"));
  expect(await lit(page)).toEqual(["ENDINGS"]);
  for (const { label: text } of SECTIONS.filter((s) => s.id !== "endings")) {
    await expect(button(page, text)).not.toHaveAttribute("aria-current", /./);
  }
});

test("on phones the buttons scroll sideways in one row", async ({ page }) => {
  test.skip(!isPhone(), "a phone's row");
  await open(page, sectionPath("records"));
  const row = await nav(page).evaluate((el) => {
    const box = el.getBoundingClientRect();
    const records = el.querySelector('[aria-current="location"]')!.getBoundingClientRect();
    return {
      tops: Array.from(el.querySelectorAll("a"), (a) => Math.round(a.getBoundingClientRect().top)),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      records: { left: records.left, right: records.right },
      row: { left: box.left, right: box.right },
      scrollX: window.scrollX,
    };
  });
  expect(row.tops).toHaveLength(7);
  expect(new Set(row.tops).size, "one row").toBe(1);
  expect(row.scrollWidth, "the row scrolls").toBeGreaterThan(row.clientWidth);
  expect(row.records.left, "RECORDS inside the row").toBeGreaterThanOrEqual(row.row.left - 0.5);
  expect(row.records.right, "RECORDS inside the row").toBeLessThanOrEqual(row.row.right + 0.5);
  expect(row.scrollX, "the page itself not scrolled sideways").toBe(0);
});

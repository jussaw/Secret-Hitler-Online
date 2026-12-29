import { expect, test, type Page } from "@playwright/test";
import { PHONE_LAYOUT_QUERY } from "../src/game/phoneLayout";
import { routePath } from "../src/stats/routes";
import { LobbyState } from "../src/types";
import { TEN, discordAccounts, gamePacket, openFakeGame } from "./fakeGame";
import { NARROW_PHONE, overflowX, rosterPillProblems, twoFrames as frames } from "./layout";
import { longestLogin, settle } from "./lobby";
import { bigStatsData, busiestPlayer, checkStatsPage, statsPageProblems, statsSizesFor, stubStats, waitForPage, type Size } from "./stats";

/*
 * Phase 29A's pins (#140): every page's header stays at the top of the window while the page
 * scrolls, the stats pages' bars stay under the site header (and slide away on phones), and
 * nothing pinned covers what the page brings into view or takes a press meant for the page. Every
 * scroll goes through `window.scrollBy`, 100px at a time with two frames after each, never the
 * mouse wheel, which the phone projects' touch emulation does not take alike.
 */

const data = bigStatsData();
const DAY = 24 * 60 * 60 * 1000;
const LAST_END = Math.max(...data.games.map((g) => g.endedAt));

const BUSIEST = busiestPlayer(data);
const PHONES = ["phone-360", "phone-412"];
const isPhone = () => PHONES.includes(test.info().project.name);
const project = () => test.info().project.name;

type Box = { top: number; bottom: number; left: number; right: number; height: number };

/**
 * Scrolls the window by `by` pixels (up when negative), at most 100px a step with two frames after
 * each, stopping early at either end of the page.
 */
async function scrollPage(page: Page, by: number): Promise<void> {
  for (let left = by; left !== 0; ) {
    const step = Math.abs(left) <= 100 ? left : Math.sign(left) * 100;
    const moved = await page.evaluate((step) => {
      const before = window.scrollY;
      window.scrollBy(0, step);
      return window.scrollY !== before;
    }, step);
    await frames(page);
    left -= step;
    if (!moved) break;
  }
}

/** Scrolls the window down to the page's end, 100px a step. */
const scrollToEnd = (page: Page): Promise<void> => scrollPage(page, 100_000);

/** Back to the top of the page in one move (a pinned bar shows again there). */
async function scrollToTop(page: Page): Promise<void> {
  await page.evaluate(() => window.scrollTo(0, 0));
  await frames(page);
}

/** The first element `selector` finds, as a box in the window. */
const boxOf = (page: Page, selector: string): Promise<Box> =>
  page.evaluate((selector) => {
    const r = document.querySelector(selector)!.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
  }, selector);

/** The computed height of what is pinned at the top, `--pinned-top`, in px. */
const pinnedTop = (page: Page): Promise<number> =>
  page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--pinned-top")) || 0);

const scrollY = (page: Page): Promise<number> => page.evaluate(() => window.scrollY);

/** Whether the window matches the phone-only query, where a pinned bar slides away. */
const phoneLayout = (page: Page): Promise<boolean> => page.evaluate((query) => matchMedia(query).matches, PHONE_LAYOUT_QUERY);

/** Opens a stats page with the big response stubbed, two days after its last game, settled. */
async function openStats(page: Page, path: string): Promise<void> {
  await page.clock.setFixedTime(LAST_END + 2 * DAY);
  await stubStats(page, data);
  await page.goto(path);
  await waitForPage(page.locator(".stats-main .stats-card, .stats-main .games-summary").first());
  await settle(page);
}

const STATS_PAGES: [string, string][] = [
  ["the stats home", routePath({ page: "tab", tab: "overview" })],
  ["GAMES", routePath({ page: "games" })],
  ["a game", routePath({ page: "game", id: data.games[data.games.length - 1].id })],
  ["PLAYERS", routePath({ page: "players" })],
  ["a player", routePath({ page: "player", number: BUSIEST })],
  ["a page not found", "/stats/nowhere"],
];
const WITH_BAR = new Set(["GAMES", "PLAYERS", "a player"]);

test("clip still shows a page too wide", async ({ page }) => {
  await openStats(page, routePath({ page: "games" }));
  await page.evaluate(() => {
    const wide = document.createElement("div");
    wide.id = "wide";
    wide.style.cssText = "width: 2000px; height: 10px";
    document.querySelector("main")!.appendChild(wide);
  });
  const { scrollWidth } = await overflowX(page);
  const clientWidth = await page.evaluate(() => document.documentElement.clientWidth);
  expect(scrollWidth, "the scroll width shows the wide div").toBeGreaterThan(clientWidth);
  expect((await statsPageProblems(page)).sideways.join(" "), "the page check names it").toContain("div#wide");
  expect(await scrollY(page), "and the page never scrolled sideways").toBe(0);
  expect(await page.evaluate(() => window.scrollX), "and the page never scrolled sideways").toBe(0);
});

test("the site header stays put on the login page", async ({ page }) => {
  test.skip(project() !== "phone-360", "phone-360 checks the login page at 320x568");
  await page.setViewportSize(NARROW_PHONE);
  await longestLogin(page, "signed in");
  await settle(page);
  const top = await boxOf(page, ".site-header");
  await scrollPage(page, 600);
  const scrolled = await boxOf(page, ".site-header");
  expect(await scrollY(page), "the page scrolled").toBeGreaterThan(0);
  expect(Math.abs(scrolled.top), `the header's top, scrolled ${await scrollY(page)}px`).toBeLessThanOrEqual(0.5);
  expect(scrolled.height, "the header's height").toBeCloseTo(top.height, 1);
});

for (const [name, path] of STATS_PAGES) {
  test(`the site header stays put on ${name}`, async ({ page }) => {
    test.setTimeout(300_000);
    await openStats(page, path);
    let scrolledAt = 0;
    for (const size of statsSizesFor(project(), page.viewportSize()!)) {
      const at = `${size.width}x${size.height}`;
      await page.setViewportSize(size);
      await scrollToTop(page);
      const top = await boxOf(page, ".site-header");
      await scrollPage(page, 600);
      // Where the page is taller than the window it has scrolled, so the header's place says
      // something.
      const room = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
      if (room > 1) {
        expect(await scrollY(page), `the page scrolled at ${at}`).toBeGreaterThan(0);
        scrolledAt++;
      }
      const header = await boxOf(page, ".site-header");
      expect(Math.abs(header.top), `the header's top at ${at}, scrolled ${await scrollY(page)}px`).toBeLessThanOrEqual(0.5);
      expect(header.height, `the header's height at ${at}`).toBeCloseTo(top.height, 1);
      if (WITH_BAR.has(name) && !(await phoneLayout(page))) {
        const band = await boxOf(page, ".pinned-bar");
        expect(Math.abs(band.top - header.bottom), `the band under the header at ${at}`).toBeLessThanOrEqual(0.5);
      }
      await checkStatsPage(page, size);
    }
    // Every page but the one-line not-found page is taller than the window somewhere.
    if (name !== "a page not found") expect(scrolledAt, "the sizes the page scrolled at").toBeGreaterThan(0);
  });
}

/** The sizes this project scrolls the lobby's and the game's header at, from its viewport. */
function scriptedSizes(page: Page): Size[] {
  const own = page.viewportSize()!;
  const sideways = { width: own.height, height: own.width };
  if (project() === "phone-360") return [NARROW_PHONE, sideways];
  if (project() === "phone-412") return [sideways];
  return [{ width: 900, height: 480 }];
}

test("the lobby's and the game's header stays put", async ({ page }) => {
  test.setTimeout(120_000);
  const sizes = scriptedSizes(page);
  const game = await openFakeGame(page);
  await settle(page);
  const check = async (where: string) => {
    for (const size of sizes) {
      const at = `${where} at ${size.width}x${size.height}`;
      await page.setViewportSize(size);
      await scrollToTop(page);
      const header = await boxOf(page, ".App-header");
      const speaker = await boxOf(page, ".sound-control");
      await scrollToEnd(page);
      expect(await scrollY(page), `the page scrolled, ${at}`).toBeGreaterThan(0);
      const scrolled = await boxOf(page, ".App-header");
      expect(Math.abs(scrolled.top), `the header's top, ${at}`).toBeLessThanOrEqual(0.5);
      expect(scrolled.height, `the header's height, ${at}`).toBeCloseTo(header.height, 1);
      expect(await boxOf(page, ".sound-control"), `the speaker where it was, ${at}`).toEqual(speaker);
    }
  };
  await check("the lobby");
  game.send(gamePacket({ state: LobbyState.CHANCELLOR_NOMINATION, president: TEN[1] }));
  await page.locator(".game-screen").waitFor();
  await settle(page);
  await check("the game");
});

test("the band's room takes no press once it hides", async ({ page }) => {
  test.skip(!isPhone(), "the phones' bar slides away");
  await openStats(page, routePath({ page: "games" }));
  for (let i = 0; i < 40 && !(await page.locator(".pinned-bar.is-hidden").count()); i++) await scrollPage(page, 100);
  await expect(page.locator(".pinned-bar"), "the band slid away").toHaveClass(/is-hidden/);

  const header = await boxOf(page, ".site-header");
  const y = header.bottom + 10;
  const middle = page.viewportSize()!.width / 2;
  const underMiddle = await page.evaluate(
    ([x, y]) => {
      const el = document.elementFromPoint(x, y);
      return { inTop: !!el?.closest(".stats-top"), what: el ? `${el.tagName.toLowerCase()}.${el.className}` : "nothing" };
    },
    [middle, y]
  );
  expect(underMiddle.inTop, `under the header, ${underMiddle.what}`).toBe(false);

  // The point under the header on a game row's link: scroll on down (the band stays away) until a
  // row's link is there, then tap it.
  let target: { x: number; href: string } | null = null;
  for (let i = 0; i < 20 && !target; i++) {
    target = await page.evaluate((y) => {
      for (let x = 4; x < document.documentElement.clientWidth; x += 8) {
        const link = document.elementFromPoint(x, y)?.closest<HTMLAnchorElement>("a.games-row-link");
        if (link) return { x, href: link.getAttribute("href")! };
      }
      return null;
    }, y);
    if (!target) await scrollPage(page, 20);
  }
  expect(target, "a game row's link under the header").not.toBeNull();
  await expect(page.locator(".pinned-bar")).toHaveClass(/is-hidden/);
  await page.touchscreen.tap(target!.x, y);
  await expect(page).toHaveURL(target!.href);
});

test("a tall bar scrolls inside itself", async ({ page }) => {
  const sizes: Size[] =
    project() === "phone-412" ? [{ width: 915, height: 412 }] : project() === "phone-360" ? [NARROW_PHONE] : [];
  test.skip(sizes.length === 0, "phone-412 held sideways, and phone-360 at 320x568");
  // Every player chosen, so the filter is as tall as it gets.
  const everyone = data.players.map((p) => p.number).join(",");
  await openStats(page, `${routePath({ page: "games" })}?players=${everyone}`);
  for (const size of sizes) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await scrollToTop(page);
    const header = await boxOf(page, ".site-header");
    const band = await boxOf(page, ".pinned-bar");
    expect(Math.abs(band.top - header.bottom), `the band pinned under the header at ${at}`).toBeLessThanOrEqual(0.5);
    expect(band.bottom, `the band inside the window at ${at}`).toBeLessThanOrEqual(size.height + 0.5);
    const scroll = await page.locator(".pinned-bar").evaluate((el) => {
      const overflows = el.scrollHeight > el.clientHeight;
      const before = window.scrollY;
      el.scrollBy(0, 100);
      return { overflows, band: el.scrollTop, page: window.scrollY - before };
    });
    if (size.width === NARROW_PHONE.width) expect(scroll.overflows, `the band overflows at ${at}`).toBe(true);
    if (scroll.overflows) {
      expect(scroll.band, `the band scrolled at ${at}`).toBeGreaterThan(0);
      expect(scroll.page, `the page stayed at ${at}`).toBe(0);
    }
    await checkStatsPage(page, size);
  }
});

/*
 * The scroll padding is 8px more than what is pinned (App.css). A control the keyboard focuses
 * from out of view comes in below it in both browsers. One partly in view: Chromium brings it down
 * to the padding's edge, wholly below what is pinned, while Firefox leaves it where it is as long
 * as any of it shows below that edge, so at least 8px of it shows below what is pinned.
 */
test("a focused control lands below what is pinned", async ({ page, browserName }) => {
  // Hundreds of presses, each measured: Firefox under load takes minutes.
  test.setTimeout(300_000);
  const sizes: Size[] = isPhone() ? [page.viewportSize()!] : [{ width: 1600, height: 900 }, { width: 360, height: 740 }];
  test.skip(project() === "phone-412", "phone-360 and the desktop projects cover it");
  await openStats(page, `${routePath({ page: "games" })}?per=100`);
  for (const size of sizes) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await page.locator("a.games-row-link").last().focus();
    await scrollToEnd(page);
    let ups = 0;
    let presses = 0;
    for (let last = await scrollY(page); ups < 5 && presses < 400; presses++) {
      await page.keyboard.press("Shift+Tab");
      await frames(page);
      const focused = await page.evaluate(() => {
        const el = document.activeElement!;
        const { top, bottom } = el.getBoundingClientRect();
        return { top, bottom, what: `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"` };
      });
      const pinned = await pinnedTop(page);
      if (browserName === "firefox") {
        expect(focused.bottom, `8px of ${focused.what} below what is pinned at ${at}`).toBeGreaterThanOrEqual(pinned + 8 - 0.5);
      } else {
        expect(focused.top, `${focused.what} below what is pinned at ${at}`).toBeGreaterThanOrEqual(pinned - 0.5);
      }
      const now = await scrollY(page);
      if (now < last) ups++;
      last = now;
    }
    expect(ups, `the page scrolled up at least five times at ${at}`).toBeGreaterThanOrEqual(5);
  }

  // A new page from the bottom of the last: the summary comes into view under what is pinned.
  const summaryLine = page.locator(".games-summary");
  for (const size of sizes) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await page.goto(routePath({ page: "games" }));
    await waitForPage(summaryLine);
    await expect(summaryLine).toContainText("showing 1–20");
    await scrollToEnd(page);
    await page.getByRole("link", { name: "Next ›" }).click();
    await expect(summaryLine).toContainText("showing 21–40");
    await frames(page);
    const summary = await boxOf(page, ".games-summary");
    expect(summary.top, `the summary below what is pinned at ${at}`).toBeGreaterThanOrEqual((await pinnedTop(page)) - 0.5);
    expect(summary.bottom, `the summary in the window at ${at}`).toBeLessThanOrEqual(size.height);
  }
});

test("the bar slides away on phones", async ({ page }) => {
  test.skip(project() === "firefox", "the desktop project checks a desktop's bar");
  const bar = page.locator(".pinned-bar");
  await openStats(page, routePath({ page: "player", number: BUSIEST }));
  if (!isPhone()) {
    await page.setViewportSize({ width: 1600, height: 900 });
    for (let i = 0; i < 6; i++) {
      await scrollPage(page, 100);
      await expect(bar, `shown after ${(i + 1) * 100}px`).not.toHaveClass(/is-hidden/);
    }
    return;
  }

  const hiddenRight = async (at: string) => {
    await expect(bar, at).toHaveClass(/is-hidden/);
    const header = await boxOf(page, ".site-header");
    const band = await boxOf(page, ".pinned-bar");
    expect(band.bottom, `the band under the header, ${at}`).toBeLessThanOrEqual(header.bottom + 0.5);
    expect(await bar.evaluate((el) => getComputedStyle(el).boxShadow), `no shadow, ${at}`).toBe("none");
  };
  await scrollPage(page, 600);
  await hiddenRight("scrolled down 600px");
  await scrollPage(page, -40);
  await expect(bar, "back up 40px").not.toHaveClass(/is-hidden/);

  // The switch focused by the keyboard keeps it shown.
  const cpuSwitch = page.getByRole("switch", { name: "Include games with Bots" });
  await page.locator(".site-header a").last().focus();
  await page.keyboard.press("Tab");
  await expect(cpuSwitch).toBeFocused();
  await scrollPage(page, 600);
  await expect(bar, "the switch focused by the keyboard").not.toHaveClass(/is-hidden/);

  // A tap on it does not.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await cpuSwitch.tap();
  await expect(page).toHaveURL(/cpu=1/);
  await expect(cpuSwitch).toBeFocused();
  await scrollPage(page, 600);
  await hiddenRight("the switch tapped, then down 600px");
});

test("a text field's focus keeps the bar shown on phones", async ({ page }) => {
  test.skip(!isPhone(), "the phones' bar slides away");
  // As short as the narrowest phone, so PLAYERS scrolls well past its bar.
  await page.setViewportSize({ width: page.viewportSize()!.width, height: NARROW_PHONE.height });
  await openStats(page, routePath({ page: "players" }));
  const bar = page.locator(".pinned-bar");
  const search = page.locator('.pinned-bar input[type="search"]');
  await search.tap();
  await expect(search, "the tapped search box").toBeFocused();
  await scrollPage(page, 600);
  const band = await boxOf(page, ".pinned-bar");
  expect(await scrollY(page), "scrolled past where the bar would hide").toBeGreaterThan(band.height + 16);
  await expect(bar, "the bar stays while its field has the focus").not.toHaveClass(/is-hidden/);

  // Once the field lets the focus go, a move down hides it.
  await search.blur();
  await scrollPage(page, -40);
  await scrollPage(page, 40);
  await expect(bar, "the field blurred, then down 40px").toHaveClass(/is-hidden/);
});

test("a roster pill never covers the header", async ({ page }) => {
  test.skip(project() !== "phone-360", "phone-360 taps the compact rows at 320x568");
  await page.setViewportSize(NARROW_PHONE);
  const game = await openFakeGame(page);
  game.send({
    ...gamePacket({ state: LobbyState.CHANCELLOR_NOMINATION, president: TEN[1] }),
    discord: discordAccounts(),
  });
  await page.locator(".game-screen").waitFor();
  await settle(page);
  const second = page.locator("li.roster-row[data-player]").nth(1);
  const name = (await second.getAttribute("data-player"))!;
  const header = await boxOf(page, ".App-header");
  const row = (await second.boundingBox())!;
  await page.evaluate((by) => window.scrollBy(0, by), row.y - header.bottom - 5);
  await frames(page);
  const moved = (await second.boundingBox())!;
  expect(moved.y - header.bottom, "the row just under the header").toBeLessThanOrEqual(10);
  expect(moved.y - header.bottom, "the row just under the header").toBeGreaterThanOrEqual(0);
  await page.touchscreen.tap(moved.x + moved.width / 2, moved.y + moved.height / 2);
  await expect(page.locator(".roster-discord")).toBeVisible();
  expect((await rosterPillProblems(page, name)).problems).toEqual([]);
  const pill = await boxOf(page, ".roster-discord .player-discord-pill");
  expect(pill.top, "the pill clear of the header").toBeGreaterThanOrEqual((await boxOf(page, ".App-header")).bottom);
});

import { expect, test, type Page } from "@playwright/test";
import { outcomeLabel } from "../src/stats/format";
import { BOT_SKILLS, EVENT_FIELDS, parseStatsData, STATS_GAMES_PATH, type Outcome } from "../src/stats/record";
import { routePath } from "../src/stats/routes";
import { signedOutMe, stubMe } from "./accounts";
import { NARROW_PHONE, smallLinks } from "./layout";
import { settle } from "./lobby";
import {
  bigStatsData,
  checkStatsPage,
  downloads,
  sectionScope,
  STATS_ONLY_STRINGS,
  statsPageProblems,
  statsSizesFor,
  stubStats,
  waitForPage,
} from "./stats";

/** The stats pages' shell: the header, the routes and the placeholders, at every size. */

const data = bigStatsData();
const tenSeatCpuGame = data.games.find((g) => g.seats.length === 10 && g.hasCpu)!;
const tenSeatGame = data.games.find((g) => g.seats.length === 10 && !g.hasCpu)!;
const newest = data.games[data.games.length - 1];
/** GAMES' summary line as it opens: the finished games only, as it lists by default. */
const gamesSummary = `400 games recorded · ${data.games.filter((g) => g.outcome !== "UNFINISHED").length} finished · showing 1–20`;

const desktopOnly = () => test.skip(test.info().project.name !== "desktop", "one browser is enough");

/** Checks the open page at every size its project checks. */
async function checkEverySize(page: Page): Promise<void> {
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    await checkStatsPage(page, size);
  }
}

/** Text in the page's main part, below the header. */
const inMain = (page: Page, text: string) => page.locator("main").getByText(text, { exact: true }).first();

/** Moves the page to `path` in place, as a link would (the stats home links to no game). */
async function moveTo(page: Page, path: string): Promise<void> {
  await page.evaluate((to) => {
    history.pushState(null, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Opens `path` with the big response stubbed, waits for `ready` in the main part, and settles the page. */
async function open(page: Page, path: string, ready: string): Promise<void> {
  await stubStats(page, data);
  await page.goto(path);
  await waitForPage(inMain(page, ready));
  await settle(page);
}

test("bigStatsData() is a valid response", () => {
  desktopOnly();
  const big = bigStatsData();
  expect(() => parseStatsData(big)).not.toThrow();
  expect(JSON.stringify(bigStatsData()), "the same on every call").toBe(JSON.stringify(big));
  expect(big.games.length).toBe(400);
  expect(big.games.map((g) => g.id).slice(0, 2)).toEqual(["big-001", "big-002"]);
  expect(big.games[399].id).toBe("big-400");
  expect(big.players.map((p) => p.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const player of big.players) expect(player.name).toMatch(/^W{10}\d\d$/);

  const outcomes = new Set<Outcome>(big.games.map((g) => g.outcome));
  expect([...outcomes].sort()).toEqual(
    ["FASCIST_POLICIES", "HITLER_ELECTED", "HITLER_EXECUTED", "LIBERAL_POLICIES", "UNFINISHED"].sort()
  );
  const types = new Set(big.games.flatMap((g) => g.events.map((e) => e.type)));
  expect([...types].sort()).toEqual(Object.keys(EVENT_FIELDS).sort());
  expect(big.games.some((g) => g.hasCpu && g.seats.some((s) => s.cpu && s.player === null))).toBe(true);
  expect(big.games.some((g) => g.seats.some((s) => s.cpu && s.role === "HITLER")), "a CPU Hitler").toBe(true);
  expect(big.games.find((g) => g.id === "big-025")!.outcome).toBe("UNFINISHED");
  const restored = big.games.find((g) => g.id === "big-200")!;
  expect(restored.complete).toBe(false);
  expect(restored.events[0].type).toBe("restored");

  // Both formats, as a database that has stored games since before levels holds them: 1 to 200 in
  // format 1, with no level, and 201 to 400 in format 2, a level exactly when bots sat.
  const levels = new Set<string>();
  big.games.forEach((game, i) => {
    if (i < 200) {
      expect(game.format, `${game.id}'s format`).toBe(1);
      expect("botSkill" in game, `${game.id} has no botSkill key`).toBe(false);
    } else {
      expect(game.format, `${game.id}'s format`).toBe(2);
      expect(game.botSkill === null, `${game.id}: no level exactly when no bots`).toBe(!game.hasCpu);
      if (game.botSkill) levels.add(game.botSkill);
    }
  });
  expect([...levels].sort(), "every level among format 2's games with bots").toEqual([...BOT_SKILLS].sort());

  for (let i = 1; i < big.games.length; i++) {
    expect(big.games[i].endedAt, `${big.games[i].id} after the one before`).toBeGreaterThan(big.games[i - 1].endedAt);
  }
  for (const game of big.games) {
    const last = game.events[game.events.length - 1];
    expect(last, `${game.id}'s last event`).toMatchObject({ type: "end", outcome: game.outcome });
    const enacts = game.events.filter((e) => e.type === "enact");
    const board = enacts.length > 0 ? enacts[enacts.length - 1] : { liberal: 0, fascist: 0 };
    expect([board.liberal, board.fascist], `${game.id}'s board`).toEqual([game.liberalPolicies, game.fascistPolicies]);
    const minutes = (game.endedAt - game.startedAt) / 60_000;
    expect(minutes >= 15 && minutes <= 60, `${game.id} lasts ${minutes} minutes`).toBe(true);

    // The election tracker moves up one at a time from 0 after every policy, and only a
    // policy puts it back: a third failed election, or a veto accepted at 2, is 3 and a chaos
    // policy. A record that starts at a restore may find it anywhere at first.
    let tracker: number | null = game.complete ? 0 : null;
    for (let i = 0; i < game.events.length; i++) {
      const event = game.events[i];
      if (event.type === "tracker") {
        if (tracker !== null) expect(event.value, `${game.id}'s tracker at event ${i}`).toBe(tracker + 1);
        tracker = event.value;
        const next = game.events[i + 1];
        if (event.value === 3) expect(next, `${game.id}'s chaos at event ${i + 1}`).toMatchObject({ type: "enact", by: "chaos" });
      } else if (event.type === "enact") {
        if (event.by === "chaos") expect(tracker, `${game.id}'s tracker before chaos at event ${i}`).toBe(3);
        tracker = 0;
      }
    }
  }
});

test("the page check catches what it should", async ({ page }) => {
  desktopOnly();
  const at = async (width: number, height: number, body: string, scope?: string) => {
    await page.setViewportSize({ width, height });
    await page.setContent(`
      <style>html, body { margin: 0; overflow-x: clip; } p { margin: 0; font-size: 16px; }</style>
      <div class="stats-screen"><main class="stats-main">${body}</main></div>`);
    return statsPageProblems(page, scope);
  };
  /** A page of two parts, the scope `#inside` and the rest `#outside`. */
  const parts = (inside: string, outside: string) =>
    `<section id="inside">${inside}</section><section id="outside">${outside}</section>`;
  const wide = `<div id="wide" style="width: 2000px; height: 10px"></div>`;

  for (const [width, height] of [
    [360, 740],
    [1600, 900],
  ]) {
    expect((await at(width, height, wide)).sideways.join(" "), "a wide div").toContain("div#wide");
    expect(
      (await at(width, height, `<div style="width: 300px; overflow-x: auto">${wide}</div>`)).sideways,
      "a wide div in a box that scrolls sideways"
    ).toEqual([]);
    await page.setContent(`
      <style>html, body { margin: 0; overflow-x: clip; }</style>
      <div class="stats-screen"><main class="stats-main" style="overflow-y: auto">${wide}</main></div>`);
    expect((await statsPageProblems(page)).sideways.join(" "), "a wide div in a vertical scroller").toContain(
      "div#wide"
    );

    // A scope: the elements past the window's edges are looked for inside it and the pinned top
    // only, while the page's own sideways scroll counts wherever it comes from.
    expect((await at(width, height, parts("<p>Fits.</p>", wide), "#inside")).sideways, "a wide div outside the scope").toEqual(
      []
    );
    expect((await at(width, height, parts("<p>Fits.</p>", wide))).sideways.join(" "), "no scope").toContain("div#wide");
    expect((await at(width, height, parts(wide, "<p>Fits.</p>"), "#inside")).sideways.join(" "), "inside it").toContain(
      "div#wide"
    );
    // A page without App.css's clip scrolls sideways itself, which counts whatever the scope.
    await page.setContent(`
      <style>html, body { margin: 0; } p { margin: 0; font-size: 16px; }</style>
      <div class="stats-screen"><main class="stats-main">${parts("<p>Fits.</p>", wide)}</main></div>`);
    expect((await statsPageProblems(page, "#inside")).sideways, "the page scrolls sideways").toEqual([
      expect.stringMatching(/^scrollWidth \d+$/),
    ]);
    await page.setContent(`
      <style>html, body { margin: 0; overflow-x: clip; }</style>
      <div class="stats-screen"><div class="stats-top"><div id="bar" style="width: 2000px; height: 10px"></div></div>
      <main class="stats-main"><section id="inside"><p>Fits.</p></section></main></div>`);
    expect((await statsPageProblems(page, "#inside")).sideways.join(" "), "the pinned top is in every scope").toContain(
      "div#bar"
    );
    await expect(statsPageProblems(page, "#nowhere"), "a scope that matches nothing").rejects.toThrow(
      "no element matches the scope #nowhere"
    );
  }

  const controls = `
    <button id="short" style="height: 30px; width: 100px">Short</button>
    <p>Read the <a id="inline" href="/x">rules</a> first.</p>
    <table><tr>
      <td>Name <a id="cell" href="/y" style="display: inline-block; height: 20px">Ann</a></td>
      <td><p>Name <a id="cell-sentence" href="/z">Bo</a> won</p></td>
    </tr></table>
    <input id="small" type="text" style="font-size: 14px; height: 50px; width: 200px">`;
  const phone = await at(360, 740, controls);
  expect(phone.smallTargets.join(" ")).toContain("button#short");
  expect(phone.smallTargets.join(" ")).not.toContain("a#inline");
  expect(phone.smallTargets.join(" ")).toContain("a#cell ");
  expect(phone.smallTargets.join(" "), "a link in a sentence in a table cell").toContain("a#cell-sentence");
  expect(phone.smallText.join(" ")).toContain("input#small");
  expect((await at(360, 740, "<p>No fields here.</p>")).smallText).toEqual([]);

  const desktop = await at(1600, 900, controls);
  expect(desktop.smallTargets).toEqual([]);
  expect(desktop.smallText).toEqual([]);

  // A ranked table past its card's content box: the card is 300px wide with 16px of padding and a
  // 2px border each side, so its content box is 264px wide, from 18px to 282px.
  const card = (table: string, title = `<h3 class="stats-card-title">Wins</h3>`) => `
    <section class="stats-card" style="box-sizing: border-box; width: 300px; padding: 12px 16px; border: 2px solid">
      ${title}${table}
    </section>`;
  const ranked = (width: number, style = "") =>
    `<table class="ranked-table" style="width: ${width}px; border-collapse: collapse; ${style}"><tr><td>Ann</td></tr></table>`;
  for (const [width, height] of [
    [360, 740],
    [1600, 900],
  ]) {
    expect((await at(width, height, card(ranked(264)))).outsideCards, "a table that fills its card").toEqual([]);
    expect((await at(width, height, card(ranked(265)))).outsideCards, "within the 1px slack").toEqual([]);
    const over = await at(width, height, card(ranked(270)));
    expect(over.outsideCards, "a table over the card's padding").toEqual(["Wins: [18.0, 288.0] outside [18.0, 282.0]"]);
    expect(over.sideways, "still inside the window").toEqual([]);
    const scrolls = await at(width, height, card(`<div style="overflow-x: auto">${ranked(400)}</div>`));
    expect(scrolls.outsideCards.join(" "), "a table that makes its scroll region scroll").toContain("Wins: ");
    expect(scrolls.sideways, "inside a box that scrolls sideways").toEqual([]);
    expect((await at(width, height, card(ranked(400, "display: none")))).outsideCards, "a hidden table").toEqual([]);
    expect((await at(width, height, ranked(400))).outsideCards, "a table in no card").toEqual([]);
    expect(
      (await at(width, height, card(ranked(270), `<h4 class="stats-card-title">Wins</h4>`))).outsideCards,
      "a card whose title is an h4"
    ).toEqual(["Wins: [18.0, 288.0] outside [18.0, 282.0]"]);
    expect(
      (await at(width, height, parts(card(ranked(270)), "<p>Fits.</p>"), "#inside")).outsideCards,
      "a table over its card's padding inside the scope"
    ).toEqual(["Wins: [18.0, 288.0] outside [18.0, 282.0]"]);
    expect(
      (await at(width, height, parts("<p>Fits.</p>", card(ranked(270))), "#inside")).outsideCards,
      "one outside the scope"
    ).toEqual([]);
  }
});

test.describe("every page fits every size", () => {
  test("the stats home", async ({ page }) => {
    test.slow();
    // Its seven sections are one page, checked whole.
    await open(page, "/stats", "Overview");
    await checkEverySize(page);
  });

  test("GAMES", async ({ page }) => {
    test.slow();
    await open(page, "/games", gamesSummary);
    await checkEverySize(page);
  });

  test("a game's page", async ({ page }) => {
    test.slow();
    await open(page, routePath({ page: "game", id: tenSeatCpuGame.id }), "Bot 1");
    await checkEverySize(page);
  });

  test("an unknown game", async ({ page }) => {
    test.slow();
    await open(page, "/games/no-such-game", "This game was not found.");
    await checkEverySize(page);
  });

  test("PLAYERS", async ({ page }) => {
    test.slow();
    await open(page, "/players", "Win rate");
    await checkEverySize(page);
  });

  test("a player's page", async ({ page }) => {
    test.slow();
    await open(page, "/players/1", "Latest games");
    await checkEverySize(page);
  });

  test("an unknown address", async ({ page }) => {
    test.slow();
    await open(page, "/stats/nowhere", "This page was not found.");
    await checkEverySize(page);
  });

  test("the loading line", async ({ page }) => {
    test.slow();
    await page.route(`**${STATS_GAMES_PATH}`, () => {
      // Never answered.
    });
    await page.goto("/stats");
    const loading = page.getByRole("status");
    await waitForPage(loading);
    await expect(loading).toHaveText("Loading the games…");
    await settle(page);
    await checkEverySize(page);
  });

  test("the error line", async ({ page }) => {
    test.slow();
    await page.route(`**${STATS_GAMES_PATH}`, (route) => route.fulfill({ status: 503, body: "" }));
    await page.goto("/stats");
    const error = page.getByRole("alert");
    await waitForPage(error);
    await expect(error).toHaveText("Could not load the games. Reload the page to try again.");
    await settle(page);
    await checkEverySize(page);
  });
});

/** The header's nav, on the stats pages and the login page alike. */
const HEADER_NAV = 'header nav[aria-label="Site"]';

test("the header's links are 44px targets at every size", async ({ page }) => {
  test.slow();
  await open(page, "/stats", "Overview");
  await expect(page.locator(`${HEADER_NAV} a`)).toHaveCount(4);
  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    await page.setViewportSize(size);
    expect(await smallLinks(page, HEADER_NAV), `small header links at ${size.width}x${size.height}`).toEqual([]);
  }
});

/** The page's header, its title and each of its links, as sizes and offsets from the header's edges. */
function headerLayout(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector("body header")!;
    const h = header.getBoundingClientRect();
    const place = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, height: r.height, top: r.top - h.top, left: r.left - h.left, right: h.right - r.right };
    };
    return {
      header: { width: h.width, height: h.height },
      title: place(header.querySelector(".site-title")!),
      links: Array.from(header.querySelectorAll("nav a"), (a) => ({ text: a.textContent, ...place(a) })),
      current: Array.from(header.querySelectorAll('[aria-current="page"]'), (a) => a.textContent),
    };
  });
}

test("the login page has the stats' header at every size", async ({ page, context }) => {
  test.slow();
  // A stats page that never scrolls, so its header has the window's whole width, as the login page's.
  await open(page, "/stats/nowhere", "This page was not found.");
  const login = await context.newPage();
  await stubMe(login, signedOutMe({ discord: true }));
  await login.goto("/");
  await expect(login.getByRole("link", { name: "SIGN IN WITH DISCORD" })).toBeVisible();
  await settle(login);
  await expect(login.locator(".sound-control"), "no sound control on the login page").toHaveCount(0);

  for (const size of statsSizesFor(test.info().project.name, page.viewportSize()!)) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await login.setViewportSize(size);
    const stats = await headerLayout(page);
    const home = await headerLayout(login);
    expect(stats.current, `nothing marked on a page that was not found, ${at}`).toEqual([]);
    expect(home.current, `PLAY marked on the login page, ${at}`).toEqual(["PLAY"]);
    // PLAY first, then the stats' sections, on both pages.
    expect(stats.links.map((l) => l.text), `the stats page's links, ${at}`).toEqual(["PLAY", "STATS", "GAMES", "PLAYERS"]);
    expect(home.links.map((l) => l.text), `the login page's links, ${at}`).toEqual(["PLAY", "STATS", "GAMES", "PLAYERS"]);
    const same = (a: number, b: number, what: string) => expect(a, `${what}, ${at}`).toBeCloseTo(b, 0);
    same(home.header.width, stats.header.width, "the header's width");
    same(home.header.height, stats.header.height, "the header's height");
    for (const key of ["width", "height", "top", "left"] as const) same(home.title[key], stats.title[key], `the title's ${key}`);
    home.links.forEach((link, i) => {
      for (const key of ["width", "height", "top", "right"] as const) {
        same(link[key], stats.links[i][key], `${link.text}'s ${key}`);
      }
    });
    expect(await smallLinks(login, HEADER_NAV), `small header links on the login page, ${at}`).toEqual([]);
    expect((await statsPageProblems(login)).sideways, `the login page past the edge, ${at}`).toEqual([]);
  }
  await login.close();
});

test("a twelve-character name stays inside its line at 320px", async ({ page }) => {
  test.slow();
  await page.setViewportSize(NARROW_PHONE);
  await open(page, routePath({ page: "game", id: tenSeatGame.id }), tenSeatGame.seats[0].name);
  const { seats, names } = await page.evaluate(() => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const line = document.querySelector(".game-seats")!;
    return { seats: box(line), names: Array.from(line.querySelectorAll(".player-name"), box) };
  });
  expect(names.length).toBe(10);
  for (const name of names) {
    expect(name.left, "a name's left edge").toBeGreaterThanOrEqual(seats.left - 1);
    expect(name.right, "a name's right edge").toBeLessThanOrEqual(seats.right + 1);
  }
  expect((await statsPageProblems(page)).sideways).toEqual([]);
});

test("the game's first download holds no stats code", async ({ browser, baseURL }) => {
  desktopOnly();
  const isClip = (url: string) => /\.(ogg|mp3)(\?|$)/.test(url);

  const game = await browser.newPage({ baseURL });
  const gameFiles = await downloads(game, "/");
  for (const file of gameFiles) {
    for (const text of STATS_ONLY_STRINGS) expect(file.body.includes(text), `${file.url} holds "${text}"`).toBe(false);
  }
  expect(gameFiles.some((f) => isClip(f.url)), "the game fetches its sound clips").toBe(true);
  await game.close();

  const stats = await browser.newPage({ baseURL });
  await stubStats(stats, data);
  const statsFiles = await downloads(stats, "/stats");
  expect(
    statsFiles.some((f) => f.body.includes(STATS_GAMES_PATH)),
    "a script of the stats chunk"
  ).toBe(true);
  expect(statsFiles.filter((f) => isClip(f.url)).map((f) => f.url), "no sound clip on the stats").toEqual([]);
  await stats.close();
});

test("the header moves between the pages in place", async ({ page }) => {
  desktopOnly();
  await open(page, "/stats", "Overview");
  await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
  const nav = page.getByRole("navigation", { name: "Site" });
  const current = nav.locator('[aria-current="page"]');

  for (const [label, path, ready] of [
    ["GAMES", "/games", gamesSummary],
    ["PLAYERS", "/players", "Win rate"],
    ["STATS", "/stats", "Overview"],
  ]) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(current).toHaveText(label);
    await expect(page.getByText(ready, { exact: true })).toBeVisible();
  }
  await moveTo(page, routePath({ page: "game", id: newest.id }));
  await expect(page).toHaveURL(routePath({ page: "game", id: newest.id }));
  await expect(current).toHaveText("GAMES");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(outcomeLabel(newest));
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(true);

  await nav.getByRole("link", { name: "PLAY", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("button", { name: "CREATE LOBBY" })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBeUndefined();
});

test("back, forward, reload and a deep link", async ({ page }) => {
  desktopOnly();
  const gamePath = routePath({ page: "game", id: newest.id });
  const heading = page.getByRole("heading", { level: 1 });
  await open(page, "/stats", "Overview");
  await moveTo(page, gamePath);
  await expect(heading).toHaveText(outcomeLabel(newest));

  await page.goBack();
  await expect(page).toHaveURL("/stats");
  await expect(page.locator(sectionScope("overview"))).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Stats sections" }).getByRole("link", { name: "OVERVIEW", exact: true })
  ).toHaveAttribute("aria-current", "location");

  await page.goForward();
  await expect(page).toHaveURL(gamePath);
  await expect(heading).toHaveText(outcomeLabel(newest));

  // A reload asks the server for the game's address, which its fallback answers with the page.
  await page.reload();
  await waitForPage(heading);
  await expect(page).toHaveURL(gamePath);
  await expect(heading).toHaveText(outcomeLabel(newest));
  await expect(page).toHaveTitle("Game · Secret Hitler Online");

  await page.goto("/players/1");
  await waitForPage(inMain(page, "Latest games"));
});

import { expect, test, type Page } from "@playwright/test";
import { makeGameState } from "../src/game/testGameState";
import { LobbyState, type Role } from "../src/types";
import { LONG_WATCHERS, TEN, discordAccounts, gamePacket, lobbyPacket, openFakeGame, watching } from "./fakeGame";
import {
  BOARD_FLOOR,
  DESKTOP_SIZES,
  LONG_STATUS,
  NARROW_WINDOWS,
  SQUARE_DESKTOPS,
  overflowX,
  overlaps,
  pageHeight,
  crossOntoPill,
  rosterDiscordLineProblems,
  rosterPillProblems,
  rowShift,
  smallFieldText,
  smallLinks,
  smallTargets,
  settledPageBoxes,
  trackerReserved,
  watchingListProblems,
  withStatus,
  wrappedLabels,
  type Box,
} from "./layout";
import {
  LOGIN_STATES,
  accountTargets,
  actionLabels,
  lobbyCode,
  lobbyStatusCard,
  botRowMismatches,
  longestLineViewers,
  playerButtonRows,
  skillRowLines,
  skillShown,
  longestLogin,
  settle,
  startGame,
  watchLobby,
  type LobbyViewer,
} from "./lobby";
import { LONGEST_DISCORD_NAME } from "./accounts";

type Size = { width: number; height: number };

/** The game page's parts, in viewport px, and the height the table keeps for the tracker. */
async function measureTable(page: Page) {
  const parts = await page.evaluate(() => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const one = (selector: string) => box(document.querySelector(selector)!);
    const fit = (el: Element) => ({
      text: (el.textContent ?? "").trim(),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    });
    const endTerm = document.querySelector(".game-decks .end-term")!;
    const status = document.querySelector("#status-bar-text")!.textContent ?? "";
    return {
      roster: one(".game-body > .roster"),
      rows: Array.from(document.querySelectorAll(".roster-row"), box),
      userRows: document.querySelectorAll(".roster-row.is-user").length,
      // A name's own text box: a name cut short has more text than box.
      names: Array.from(document.querySelectorAll(".roster-name-text"), fit),
      // Where each row's name, its role icon and its vote slot sit.
      nameBoxes: Array.from(document.querySelectorAll(".roster-row"), (row) => {
        const icon = row.querySelector(".roster-role-icon");
        return {
          player: row.getAttribute("data-player") ?? "",
          title: row.getAttribute("title") ?? "",
          row: box(row),
          name: box(row.querySelector(".roster-name")!),
          text: box(row.querySelector(".roster-name-text")!),
          icon: icon ? box(icon) : null,
          slot: box(row.querySelector(".roster-status")!),
        };
      }),
      tracker: one(".game-table > .round-tracker"),
      status,
      boards: one("#board-container"),
      boardWidth: document.querySelector("#board")!.getBoundingClientRect().width,
      decks: one(".game-decks"),
      endTerm: box(endTerm),
      endTermVisibility: getComputedStyle(endTerm).visibility,
      draw: one(".game-deck.draw #deck-container"),
      discard: one(".game-deck.discard #deck-container"),
      countsBox: one(".game-decks #pps-container"),
      // The counts box, and each of its lines.
      counts: [
        fit(document.querySelector("#pps-container")!),
        ...Array.from(document.querySelectorAll("#pps-container > *"), fit),
      ],
      // Cards still in a pile (hidden ones fade out to the left).
      deckCards: Array.from(document.querySelectorAll(".game-decks #deck-policy.deck-final-show"), box),
    };
  });
  return { ...parts, trackerReserved: await trackerReserved(page) };
}

/** Waits for a status line in words, in place of the "---" the page starts with. */
async function statusUp(page: Page) {
  await expect(page.locator("#status-bar-text"), "the status line").toHaveText(/[a-z]/i);
}

/** The furthest any edge of `b` lies from the same edge of `a`, in px. */
const moved = (a: Box, b: Box) =>
  Math.max(
    Math.abs(a.left - b.left),
    Math.abs(a.right - b.right),
    Math.abs(a.top - b.top),
    Math.abs(a.bottom - b.bottom)
  );

const centreX = (b: Box) => (b.left + b.right) / 2;

/**
 * The decks column, top to bottom: on desktops END TERM, the counts box, the draw pile and the
 * discard pile; tall windows keep the counts box between the piles. No pile's cards reach the
 * counts box.
 */
function checkDecksOrder(table: Awaited<ReturnType<typeof measureTable>>, desktop: boolean, at: string) {
  const { endTerm, countsBox, draw, discard } = table;
  if (desktop) {
    expect(endTerm.bottom, `END TERM above the counts box at ${at}`).toBeLessThanOrEqual(countsBox.top + 1);
    expect(countsBox.bottom, `the counts box above the draw pile at ${at}`).toBeLessThanOrEqual(draw.top + 1);
    expect(draw.bottom, `the draw pile above the discard pile at ${at}`).toBeLessThanOrEqual(discard.top + 1);
  } else {
    expect(endTerm.bottom, `END TERM above the draw pile at ${at}`).toBeLessThanOrEqual(draw.top + 1);
    expect(draw.bottom, `the draw pile above the counts box at ${at}`).toBeLessThanOrEqual(countsBox.top + 1);
    expect(countsBox.bottom, `the counts box above the discard pile at ${at}`).toBeLessThanOrEqual(discard.top + 1);
  }
  for (const card of table.deckCards) {
    expect(overlaps(card, countsBox), `a deck card over the counts box at ${at}`).toBe(false);
  }
}

/**
 * Every layout check at one window size. Desktop sizes put the roster at the left of the boards;
 * the narrow windows put it across the top, above the tracker, and are touch screens.
 */
async function checkLayout(
  page: Page,
  size: Size,
  { players, desktop, spectator = false }: { players: number; desktop: boolean; spectator?: boolean }
) {
  await page.setViewportSize(size);
  const at = `${size.width}x${size.height}`;

  // The page.
  expect(await pageHeight(page), `scrollHeight at ${at}`).toBeLessThanOrEqual(size.height);
  const overflow = await overflowX(page);
  expect(overflow.scrollWidth, `scrollWidth at ${at}`).toBeLessThanOrEqual(size.width);
  expect(overflow.offscreen, `past the edge at ${at}`).toEqual([]);

  const table = await measureTable(page);

  // The boards.
  expect(BOARD_FLOOR[at], `a board floor for ${at}`).toBeDefined();
  expect(table.boardWidth, `board width at ${at}`).toBeGreaterThanOrEqual(BOARD_FLOOR[at]);

  // The roster.
  expect(table.rows, `roster rows at ${at}`).toHaveLength(players);
  expect(table.userRows, `the viewer's own row at ${at}`).toBe(spectator ? 0 : 1);
  expect(overlaps(table.roster, table.tracker), `roster over the tracker at ${at}`).toBe(false);
  expect(overlaps(table.roster, table.boards), `roster over the boards at ${at}`).toBe(false);
  expect(overlaps(table.roster, table.decks), `roster over the decks at ${at}`).toBe(false);
  table.rows.forEach((row, i) => {
    table.rows.slice(i + 1).forEach((other, j) => {
      expect(overlaps(row, other), `rows ${i} and ${i + 1 + j} overlap at ${at}`).toBe(false);
    });
  });
  for (const name of table.names) {
    expect(name.scrollWidth, `"${name.text}" is cut off at ${at}`).toBeLessThanOrEqual(name.clientWidth + 1);
  }
  if (desktop) {
    expect(table.roster.right, `roster left of the boards at ${at}`).toBeLessThanOrEqual(table.boards.left);
  } else {
    expect(table.roster.bottom, `roster above the tracker at ${at}`).toBeLessThanOrEqual(table.tracker.top + 1);
    expect(table.tracker.top - table.roster.bottom, `gap under the roster at ${at}`).toBeLessThanOrEqual(24);
  }

  // The tracker, exactly as tall as the room the table keeps for it.
  expect(
    Math.abs(table.tracker.bottom - table.tracker.top - table.trackerReserved),
    `tracker height against its reserved ${table.trackerReserved}px at ${at}`
  ).toBeLessThanOrEqual(0.5);
  expect(Math.abs(centreX(table.tracker) - centreX(table.boards)), `tracker centred on the boards at ${at}`).toBeLessThanOrEqual(1);
  expect(table.tracker.bottom, `tracker above the boards at ${at}`).toBeLessThanOrEqual(table.boards.top + 1);

  // The decks.
  expect(overlaps(table.decks, table.boards), `decks over the boards at ${at}`).toBe(false);
  expect(overlaps(table.decks, table.tracker), `decks over the tracker at ${at}`).toBe(false);
  checkDecksOrder(table, desktop, at);
  expect(Math.abs(centreX(table.endTerm) - centreX(table.draw)), `END TERM centred on the draw pile at ${at}`).toBeLessThanOrEqual(1);
  for (const card of table.deckCards) {
    expect(overlaps(card, table.boards), `a deck card over the boards at ${at}`).toBe(false);
    expect(overlaps(card, table.endTerm), `a deck card over END TERM at ${at}`).toBe(false);
  }
  for (const line of table.counts) {
    expect(line.scrollWidth, `"${line.text}" fits the counts box at ${at}`).toBeLessThanOrEqual(line.clientWidth + 1);
  }
  if (spectator) {
    expect(table.endTermVisibility, `a spectator's END TERM at ${at}`).toBe("hidden");
  }

  // The longest status, or none, leaves the boards where they were.
  const withLong = (await withStatus(page, LONG_STATUS)).boards;
  expect(moved(table.boards, withLong), `boards move with the longest status at ${at}`).toBeLessThanOrEqual(0.5);
  const withNone = (await withStatus(page, "")).boards;
  expect(moved(table.boards, withNone), `boards move with no status at ${at}`).toBeLessThanOrEqual(0.5);

  // A label filling in moves no row and not the boards.
  expect(await rowShift(page), `a filled label moves a row at ${at}`).toBeLessThanOrEqual(0.5);

  // What was measured is the final layout, not one still animating from the last size. The card
  // is as wide as its line, so when a new line arrives in the live game meanwhile, measure again
  // until two measurements 500ms apart show the same line, then compare them exactly.
  let before = table;
  await page.waitForTimeout(500);
  let later = await measureTable(page);
  for (let tries = 0; later.status !== before.status && tries < 10; tries++) {
    before = later;
    await page.waitForTimeout(500);
    later = await measureTable(page);
  }
  expect(later.status, `the status line settles at ${at}`).toBe(before.status);
  expect(later.tracker, `the tracker settles at ${at}`).toEqual(before.tracker);
  expect(later.boards, `the boards settle at ${at}`).toEqual(table.boards);
  expect(later.endTerm, `END TERM settles at ${at}`).toEqual(table.endTerm);
  if (before !== table) {
    // The tracker checks above measured the earlier line's card; the new line's card holds them too.
    expect(
      Math.abs(later.tracker.bottom - later.tracker.top - later.trackerReserved),
      `the new line's tracker height at ${at}`
    ).toBeLessThanOrEqual(0.5);
    expect(Math.abs(centreX(later.tracker) - centreX(later.boards)), `the new line's tracker centred at ${at}`).toBeLessThanOrEqual(1);
    expect(later.tracker.bottom, `the new line's tracker above the boards at ${at}`).toBeLessThanOrEqual(later.boards.top + 1);
  }

  // Tall windows are touch screens; a spectator's hidden END TERM is no target.
  if (!desktop) {
    expect(await smallTargets(page, ".game-screen"), `small touch targets at ${at}`).toEqual([]);
  }
}

for (const players of [5, 7, 10]) {
  test(`${players} players fit every desktop size without scrolling`, async ({ page, baseURL }) => {
    const guests = await startGame(page, baseURL!, players);
    try {
      // Prompts are overlays above the table; this test measures the table under them, as laid
      // out for each size rather than mid-transition from the previous one.
      await settle(page);
      for (const size of DESKTOP_SIZES) await checkLayout(page, size, { players, desktop: true });
    } finally {
      guests.forEach((ws) => ws.close());
    }
  });

  test(`${players} players fit narrow windows and upright tablets without scrolling`, async ({
    page,
    baseURL,
  }) => {
    const guests = await startGame(page, baseURL!, players);
    try {
      await settle(page);
      for (const size of NARROW_WINDOWS) await checkLayout(page, size, { players, desktop: false });
    } finally {
      guests.forEach((ws) => ws.close());
    }
  });
}

/**
 * Twelve characters each, the longest a name can be. Names in capitals and in wide mixed
 * case must fit whole wherever the game is shown. Twelve Ws cannot fit at 12px or more, so that
 * name is cut short inside its own box.
 */
const WIDE_NAMES = [
  "WOLFGANG MAX",
  "ALEXANDRA MW",
  "Wilma Wombat",
  "MARGARET ANN",
  "Long Guest 4",
  "Long Guest 5",
  "Long Guest 6",
  "Long Guest 7",
  "Long Guest 8",
];
const TOO_WIDE = "WWWWWWWWWWWW";

test("every name fits beside its role icon, on 16:9 and squarer desktops and in narrow windows", async ({
  page,
}) => {
  // A scripted game at its end, when everyone sees every role, with two players in office and one
  // executed: every name has its icon, and every kind of detail line shows. Settling hides the
  // victory screen.
  const names = [...WIDE_NAMES, TOO_WIDE];
  const game = await openFakeGame(page, names);
  const state = makeGameState(names, {
    state: LobbyState.FASCIST_VICTORY_POLICY,
    president: names[3],
    chancellor: names[6],
  });
  const roles = ["FASCIST", "HITLER", "LIBERAL", "FASCIST", "LIBERAL"] as Role[];
  names.forEach((name, i) => (state.players[name].id = roles[i % roles.length]));
  state.players[names[7]].alive = false;
  game.send({ type: "game", ...state, you: names[0] });
  await page.locator(".game-screen").waitFor();
  await settle(page);
  expect(await page.locator(".roster-name .roster-role-icon").count(), "role icons").toBe(names.length);

  for (const [sizes, desktop] of [
    [DESKTOP_SIZES, true],
    [SQUARE_DESKTOPS, true],
    [NARROW_WINDOWS, false],
  ] as const) {
    for (const size of sizes) {
      await page.setViewportSize(size);
      const at = `${size.width}x${size.height}`;
      expect(await pageHeight(page), `scrollHeight at ${at}`).toBeLessThanOrEqual(size.height);
      const overflow = await overflowX(page);
      expect(overflow.scrollWidth, `scrollWidth at ${at}`).toBeLessThanOrEqual(size.width);
      expect(overflow.offscreen, `past the edge at ${at}`).toEqual([]);

      const table = await measureTable(page);
      for (const name of table.names.filter((n) => n.text !== TOO_WIDE)) {
        expect(name.scrollWidth, `"${name.text}" is cut off at ${at}`).toBeLessThanOrEqual(name.clientWidth + 1);
      }
      // Every name, cut short or not, its icon included, stays inside its row and clear of the
      // vote slot, and the row's title holds the whole name.
      for (const row of table.nameBoxes) {
        const of = `"${row.player}" at ${at}`;
        expect(row.title, `the title of ${of}`).toBe(row.player);
        expect(row.icon, `the role icon of ${of}`).not.toBeNull();
        for (const [part, b] of [["name", row.name], ["text", row.text], ["icon", row.icon!]] as const) {
          expect(b.right, `${part} right of ${of}, against its vote slot`).toBeLessThanOrEqual(row.slot.left);
          expect(b.left, `${part} left of ${of}, against its row`).toBeGreaterThanOrEqual(row.row.left);
        }
        expect(row.icon!.left, `the role icon after the name of ${of}`).toBeGreaterThanOrEqual(row.text.right);
      }
      for (const line of table.counts) {
        expect(line.scrollWidth, `"${line.text}" fits the counts box at ${at}`).toBeLessThanOrEqual(line.clientWidth + 1);
      }
      checkDecksOrder(table, desktop, at);
      if (desktop) {
        expect(table.roster.right, `roster left of the boards at ${at}`).toBeLessThanOrEqual(table.boards.left);
      } else {
        expect(table.roster.bottom, `roster above the tracker at ${at}`).toBeLessThanOrEqual(table.tracker.top + 1);
      }
      expect(
        Math.abs(table.tracker.bottom - table.tracker.top - table.trackerReserved),
        `tracker height against its reserved ${table.trackerReserved}px at ${at}`
      ).toBeLessThanOrEqual(0.5);
    }
  }

  // At the smallest desktop size twelve Ws really are cut short, so the checks above held for a
  // name that does not fit.
  await page.setViewportSize({ width: 1280, height: 720 });
  const tooWide = (await measureTable(page)).names.find((n) => n.text === TOO_WIDE)!;
  expect(tooWide.scrollWidth, "twelve Ws at 1280x720 are cut short").toBeGreaterThan(tooWide.clientWidth + 1);
  // Its box clips the text with an ellipsis, so none of it paints past the box.
  const clip = await page.evaluate((name) => {
    const text = document.querySelector(`.roster-row[data-player="${name}"] .roster-name-text`)!;
    const style = getComputedStyle(text);
    return { overflow: style.overflowX, ellipsis: style.textOverflow };
  }, TOO_WIDE);
  expect(clip, "how twelve Ws are cut short").toEqual({ overflow: "hidden", ellipsis: "ellipsis" });

  // The executed player's line is as readable as their greyed name.
  const executed = await page.evaluate(() => {
    const row = document.querySelector(".roster-row.is-disabled")!;
    const detail = row.querySelector(".roster-detail")!;
    return {
      text: detail.textContent,
      colour: getComputedStyle(detail).color,
      name: getComputedStyle(row.querySelector(".roster-name")!).color,
    };
  });
  expect(executed.text).toBe("EXECUTED");
  expect(executed.colour, "the EXECUTED line's colour").toBe(executed.name);
});

test("windows narrower than 5:4 put the roster above the tracker; 5:4 keeps it at the left", async ({
  page,
  baseURL,
}) => {
  const guests = await startGame(page, baseURL!, 10);
  try {
    await settle(page);
    for (const [size, layout] of [
      [{ width: 1280, height: 1024 }, "left"],
      [{ width: 1279, height: 1024 }, "top"],
      [{ width: 960, height: 1080 }, "top"],
    ] as const) {
      await page.setViewportSize(size);
      const at = `${size.width}x${size.height}`;
      expect((await overflowX(page)).offscreen, `overflow at ${at}`).toEqual([]);
      const table = await measureTable(page);
      if (layout === "left") {
        expect(table.roster.right, `roster left of the boards at ${at}`).toBeLessThanOrEqual(table.boards.left);
      } else {
        expect(table.roster.bottom, `roster above the tracker at ${at}`).toBeLessThanOrEqual(table.tracker.top + 1);
      }
      expect(overlaps(table.roster, table.boards), `roster over the boards at ${at}`).toBe(false);
    }
  } finally {
    guests.forEach((ws) => ws.close());
  }
});

test("every media query in the page's styles parses, the phone-only query among them", async ({ page }) => {
  const game = await openFakeGame(page);
  game.send(gamePacket());
  await page.locator(".game-screen").waitFor();
  const queries = await page.evaluate(() => {
    const found: string[] = [];
    const collect = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) found.push(rule.media.mediaText);
        // Grouping rules (@media, @supports, @layer) hold more rules.
        const inner = (rule as CSSGroupingRule).cssRules;
        if (inner) collect(inner);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        collect(sheet.cssRules);
      } catch {
        // A cross-origin sheet (a font stylesheet) can't be read.
      }
    }
    return Array.from(new Set(found));
  });
  expect(queries.length).toBeGreaterThan(0);
  // A browser serializes a query it can't parse as "not all", also inside a comma list.
  const parts = queries.flatMap((text) => text.split(",").map((part) => part.trim()));
  expect(parts.filter((part) => part === "not all")).toEqual([]);

  // The phone-only query is the one that matches phones, in either orientation, and not a tall
  // window. The stacked query also matches the tall window, and App.css's (max-width: 768px) misses
  // the phone held sideways.
  const matches = async (size: Size) => {
    await page.setViewportSize(size);
    return page.evaluate((texts) => texts.map((text) => matchMedia(text).matches), queries);
  };
  const portrait = await matches({ width: 360, height: 740 });
  const sideways = await matches({ width: 915, height: 412 });
  const tall = await matches({ width: 960, height: 1080 });
  const phoneOnly = queries.filter((_, i) => portrait[i] && sideways[i] && !tall[i]);
  expect(phoneOnly.length, "a query that matches phones but not tall windows").toBeGreaterThan(0);
});

test("a spectator's view of 10 players fits every desktop size and narrow window", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  // The host plays in a page of its own; this page watches, with the project's browser settings.
  const host = await browser.newPage();
  const sockets = await startGame(host, baseURL!, 10, { spectators: 0 });
  try {
    await watchLobby(page, await lobbyCode(host));
    await expect(page.locator(".game-screen .spectator-count")).toHaveText("1");
    await settle(page);
    await statusUp(page);
    const options = { players: 10, spectator: true };
    for (const size of DESKTOP_SIZES) await checkLayout(page, size, { ...options, desktop: true });
    for (const size of NARROW_WINDOWS) await checkLayout(page, size, { ...options, desktop: false });
  } finally {
    sockets.forEach((ws) => ws.close());
    await host.close();
  }
});

/** The lobby page's parts, in viewport px. */
function measureLobby(page: Page) {
  return page.evaluate(() => {
    const box = (selector: string) => {
      const r = document.querySelector(selector)!.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    return {
      players: box(".lobby-players"),
      main: box(".lobby-main"),
      codeCard: box(".lobby-code-card"),
      rows: document.querySelectorAll(".lobby-players .roster-row").length,
      // A name's own text box: a name cut short has more text than box.
      names: Array.from(document.querySelectorAll(".lobby-players .roster-name-text"), (el) => ({
        text: (el.textContent ?? "").trim(),
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      })),
    };
  });
}

/**
 * Every lobby check at one window size, for one of longestLineViewers' viewers. Windows 5:4 or
 * wider put the roster in the column at the left; narrower ones put it across the top, and are
 * touch screens.
 */
async function checkLobby({ page, viewer, players, bots, player }: LobbyViewer, size: Size) {
  await page.setViewportSize(size);
  const wide = size.width * 4 >= size.height * 5;
  const at = `${size.width}x${size.height} for the ${viewer}`;

  expect(await pageHeight(page), `scrollHeight at ${at}`).toBeLessThanOrEqual(size.height);
  const overflow = await overflowX(page);
  expect(overflow.scrollWidth, `scrollWidth at ${at}`).toBeLessThanOrEqual(size.width);
  expect(overflow.offscreen, `past the edge at ${at}`).toEqual([]);

  const lobby = await measureLobby(page);
  expect(lobby.rows, `roster rows at ${at}`).toBe(players + bots);
  // A bot's row (#70) is a person's row's size.
  expect(await botRowMismatches(page), `bot rows unlike a person's at ${at}`).toEqual([]);
  // The status card keeps two lines' height, so the longest line does not grow it.
  const status = await lobbyStatusCard(page);
  expect(
    Math.abs(status.height - status.minHeight),
    `status card ${status.height}px against its min-height ${status.minHeight}px at ${at}`
  ).toBeLessThanOrEqual(1);
  expect(await wrappedLabels(page, ".lobby-screen"), `wrapped button labels at ${at}`).toEqual([]);
  // The buttons under the status line are 44px targets at every size.
  expect(await smallTargets(page, ".lobby-actions"), `small buttons at ${at}`).toEqual([]);
  // The host's BOT SKILL row, or everyone else's line, is one line (#72).
  expect(await skillRowLines(page), `the bot skill row's lines at ${at}`).toBe(1);
  // A player's four buttons are one row where they fit the column at their own widths, and two
  // rows of two where they do not: never three and one. Today that is one row in every narrow
  // window and two rows of two at every desktop size (CLAUDE.md). The browser decides by the
  // buttons' widths: a column a px wider than the four makes one row, and one a px narrower two
  // rows of two.
  if (player) {
    const { rows, room } = await playerButtonRows(page);
    const spare = `${room.toFixed(1)}px to spare for one row`;
    expect(rows, `the player buttons' rows at ${at}, ${spare}`).toEqual(room >= 0 ? [4] : [2, 2]);
    expect(rows, `the player buttons' rows at ${at}, ${spare}`).toEqual(wide ? [2, 2] : [4]);
    expect((await playerButtonRows(page, 1)).rows, `a px to spare at ${at}`).toEqual([4]);
    expect((await playerButtonRows(page, -1)).rows, `a px short at ${at}`).toEqual([2, 2]);
  }
  // Twelve-character names fit whole, as they do in the game.
  for (const name of lobby.names) {
    expect(name.scrollWidth, `"${name.text}" is cut off at ${at}`).toBeLessThanOrEqual(name.clientWidth + 1);
  }
  if (wide) {
    expect(Math.abs(lobby.players.left), `roster at the left edge at ${at}`).toBeLessThanOrEqual(0.5);
    expect(lobby.players.right, `roster left of the main column at ${at}`).toBeLessThanOrEqual(lobby.main.left);
  } else {
    expect(lobby.players.bottom, `roster above the code card at ${at}`).toBeLessThanOrEqual(lobby.codeCard.top);
    expect(await smallTargets(page, ".lobby-screen"), `small touch targets at ${at}`).toEqual([]);
    expect(await smallFieldText(page, ".lobby-screen"), `small text in text fields at ${at}`).toEqual([]);
  }
}

test("the lobby fits every desktop size and narrow window, for the host, a guest and spectators", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  // Each viewer has a page (and cookies) of its own, with the project's browser settings.
  const others = await Promise.all(Array.from({ length: 6 }, () => browser.newPage()));
  const [guest, signedIn, signedOut, noDiscord, botHost, failed] = others;
  try {
    const { sockets, viewers } = await longestLineViewers(baseURL!, {
      host: page,
      guest,
      signedIn,
      signedOut,
      noDiscord,
      botHost,
      failed,
    });
    try {
      for (const lobbyViewer of viewers) {
        const { viewer, page: viewerPage, buttons, skill, note } = lobbyViewer;
        expect(await actionLabels(viewerPage), `the ${viewer}'s buttons`).toEqual(buttons);
        expect(await skillShown(viewerPage), `the ${viewer}'s bot skill`).toBe(skill);
        await settle(viewerPage);
        for (const size of [...DESKTOP_SIZES, ...SQUARE_DESKTOPS, ...NARROW_WINDOWS]) {
          await checkLobby(lobbyViewer, size);
        }
        // The note measured is the one meant.
        if (note !== undefined) await expect(viewerPage.locator("#lobby-note")).toHaveText(note);
      }
    } finally {
      sockets.forEach((ws) => ws.close());
    }
  } finally {
    await Promise.all(others.map((other) => other.close()));
  }
});

/** The login page's header, cards and footer, top to bottom, in viewport px. */
function measureLogin(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll(".login-screen > header, .login-card, .login-footer"), (el) => {
      const r = el.getBoundingClientRect();
      return { name: el.className, top: r.top, bottom: r.bottom };
    })
  );
}

for (const state of LOGIN_STATES) {
  test(`the login page fits every desktop size and narrow window, ${state}`, async ({ page }) => {
    await longestLogin(page, state);
    await settle(page);
    for (const size of [...DESKTOP_SIZES, ...SQUARE_DESKTOPS, ...NARROW_WINDOWS]) {
      await page.setViewportSize(size);
      const at = `${size.width}x${size.height}`;
      expect(await pageHeight(page), `scrollHeight at ${at}`).toBeLessThanOrEqual(size.height);
      const overflow = await overflowX(page);
      expect(overflow.scrollWidth, `scrollWidth at ${at}`).toBeLessThanOrEqual(size.width);
      expect(overflow.offscreen, `past the edge at ${at}`).toEqual([]);
      expect(await wrappedLabels(page, ".login-screen"), `wrapped button labels at ${at}`).toEqual([]);
      // Sign out among them, a 44px target like every control on the page, the header's links too.
      expect(await smallTargets(page, ".login-screen"), `small targets at ${at}`).toEqual([]);
      expect(await smallLinks(page, ".login-screen > header nav"), `small header links at ${at}`).toEqual([]);
      if (state.startsWith("signed in")) {
        const { signOut, changeName } = await accountTargets(page);
        expect(overlaps(signOut, changeName), `Sign out's target over CHANGE NAME at ${at}`).toBe(false);
      }
      expect(await smallFieldText(page, ".login-body"), `small text in text fields at ${at}`).toEqual([]);
      // The header, the account, then joining, then starting a game, then the footer, none over
      // the next.
      const parts = await measureLogin(page);
      expect(parts.map((part) => part.name), `the parts at ${at}`).toEqual([
        "site-header",
        "login-card login-account",
        "login-card login-join",
        "login-card login-start",
        "login-footer",
      ]);
      for (let i = 1; i < parts.length; i++) {
        expect(parts[i].top, `${parts[i].name} below ${parts[i - 1].name} at ${at}`).toBeGreaterThanOrEqual(
          parts[i - 1].bottom
        );
      }
    }
  });
}

test("a short window's compact rows open the Discord pill under or over the row the mouse is over, which stays while the mouse crosses onto it", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const game = await openFakeGame(page);
  game.send({ ...lobbyPacket(), discord: discordAccounts() });
  await settle(page);
  const pill = page.locator(".roster-discord");
  const check = async (where: string) => {
    // Under 500px tall: the phones' compact rows, here with a mouse.
    for (const size of [
      { width: 1280, height: 480 },
      { width: 900, height: 480 },
    ]) {
      await page.setViewportSize(size);
      for (const name of TEN) {
        await page.locator(`li.roster-row[data-player="${name}"]`).hover();
        await expect(pill).toBeVisible();
        const at = `${name}'s pill in the ${where} at ${size.width}x${size.height}`;
        const { side, problems } = await rosterPillProblems(page, name);
        expect(problems, at).toEqual([]);
        expect(["is-below", "is-above"], at).toContain(side);
        await expect(page.locator(".roster-discord-line"), at).toHaveCount(0);
        // The crossing never comes over the next row, which lies under the gap.
        const back = await crossOntoPill(page, name, side);
        expect((await rosterPillProblems(page, name)).problems, `${at}, the mouse on the pill`).toEqual([]);
        await back();
        await page.keyboard.press("Escape");
        await expect(pill).toHaveCount(0);
      }
    }
  };
  await check("lobby");
  game.send({
    ...gamePacket({ state: LobbyState.CHANCELLOR_NOMINATION, president: TEN[1] }),
    discord: discordAccounts(),
  });
  await page.locator(".game-screen").waitFor();
  await check("game");
});

test("every roster row's Discord account, with the longest username, takes the line under its name at every size, moving nothing, in the lobby and the game", async ({
  page,
}) => {
  test.setTimeout(360_000);
  const game = await openFakeGame(page);
  game.send({ ...lobbyPacket(), discord: discordAccounts() });
  await settle(page);
  const line = page.locator(".roster-discord-line");
  // Every row's box, and the boards' in the game.
  const boxes = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll(".roster-row, #board-container")).map((el) => {
        const b = el.getBoundingClientRect();
        return [b.left, b.top, b.right, b.bottom];
      })
    );
  // The boxes once a new window size has settled: the same two frames apart.
  const settledBoxes = async () => {
    for (let last = await boxes(); ; ) {
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const next = await boxes();
      if (JSON.stringify(next) === JSON.stringify(last)) return next;
      last = next;
    }
  };
  const check = async (where: string) => {
    for (const size of [...DESKTOP_SIZES, ...SQUARE_DESKTOPS, ...NARROW_WINDOWS]) {
      await page.setViewportSize(size);
      for (const name of TEN) {
        const row = page.locator(`li.roster-row[data-player="${name}"]`);
        const detail = await row.locator(".roster-detail").textContent();
        const before = await settledBoxes();
        await row.hover();
        await expect(line).toBeVisible();
        const at = `${name}'s Discord account in the ${where} at ${size.width}x${size.height}`;
        await expect(line, at).toHaveText(LONGEST_DISCORD_NAME);
        await expect(line, at).toHaveAttribute("title", `Discord: ${LONGEST_DISCORD_NAME}`);
        expect(await rosterDiscordLineProblems(page, name), at).toEqual([]);
        const after = await boxes();
        const moved = Math.max(0, ...after.flatMap((b, i) => b.map((edge, j) => Math.abs(edge - before[i][j]))));
        expect(moved, `${at}: how far a row or the boards moved`).toBeLessThan(0.5);
        await page.keyboard.press("Escape");
        await expect(line).toHaveCount(0);
        await expect(row.locator(".roster-detail"), at).toHaveText(detail ?? "");
      }
    }
  };
  await check("lobby");
  game.send({
    ...gamePacket({ state: LobbyState.CHANCELLOR_NOMINATION, president: TEN[1] }),
    discord: discordAccounts(),
  });
  await page.locator(".game-screen").waitFor();
  await check("game");
});

/** The game's stacked query, which tall windows, narrow windows and phones match. */
const STACKED_QUERY = "(max-width: 768px), (aspect-ratio < 5/4), (max-height: 500px)";

test("the watching list, ten twelve-character watchers with the longest Discord username, opens inside the window and over the page at every size, moving nothing, in the lobby and the game", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const game = await openFakeGame(page);
  game.send({ ...lobbyPacket(), ...watching() });
  await settle(page);
  const eye = page.getByRole("button", { name: `${LONG_WATCHERS.length + 1} spectators watching` });
  const list = page.getByRole("region", { name: "Watching" });
  const check = async (where: string) => {
    for (const size of [...DESKTOP_SIZES, ...SQUARE_DESKTOPS, ...NARROW_WINDOWS]) {
      await page.setViewportSize(size);
      const at = `the watching list in the ${where} at ${size.width}x${size.height}`;
      const before = await settledPageBoxes(page);
      await eye.click();
      await expect(list.locator(".watching-row"), at).toHaveCount(LONG_WATCHERS.length);
      await expect(list.locator(".player-discord-name").first(), at).toHaveText(LONGEST_DISCORD_NAME);
      expect(await watchingListProblems(page), at).toEqual([]);
      // Where the stacked query matches (tall windows are touch screens), the eye and the pills
      // are 44px targets.
      if (await page.evaluate((query) => matchMedia(query).matches, STACKED_QUERY)) {
        expect(await smallTargets(page, "header"), `${at}: small targets in the header`).toEqual([]);
        expect(await smallLinks(page, ".watching-list"), `${at}: small links in the list`).toEqual([]);
      }
      expect(await settledPageBoxes(page), `${at}: nothing moved`).toEqual(before);
      await page.keyboard.press("Escape");
      await expect(list, at).toHaveCount(0);
    }
  };
  await check("lobby");
  game.send({ ...gamePacket({ state: LobbyState.CHANCELLOR_NOMINATION, president: TEN[1] }), ...watching() });
  await page.locator(".game-screen").waitFor();
  await check("game");
});

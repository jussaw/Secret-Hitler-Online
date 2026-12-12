import { expect, test, type Page } from "@playwright/test";
import { LobbyState as S, type GameState } from "../src/types";
import { isVictory, openTable, play } from "./driveGame";
import {
  EVERY_ROLE,
  TEN,
  WATCHED_LOBBY,
  WATCHER,
  gamePacket,
  lobbyPacket,
  openFakeGame,
  openFakeWatch,
  spectatorPacket,
  watching,
} from "./fakeGame";
import { LONGEST_DISCORD_NAME, signInPage, uniqueName } from "./accounts";
import { DESKTOP_SIZES, NARROW_WINDOWS, overlaps, settledPageBoxes } from "./layout";
import { codeField, createLobby, joinSpectator, settle, waitForPlayers, watchLobby } from "./lobby";
import { findSecrets } from "./secrets";
import { heard, recordSounds } from "./soundLog";

/**
 * Logs the full text of every prompt that opens (#alert-box gains appear-custom-alert), so a test
 * can prove a spectator sees none before the victory screen. The log lives in the test, so it
 * keeps what opened before a reload.
 */
async function recordAlerts(page: Page): Promise<string[]> {
  const opened: string[] = [];
  await page.exposeFunction("__alertOpened", (text: string) => opened.push(text));
  await page.addInitScript(() => {
    const w = window as unknown as { __alertOpened(text: string): void };
    let open = false;
    new MutationObserver(() => {
      const box = document.querySelector("#alert-box.appear-custom-alert");
      if (box && !open) w.__alertOpened((box.textContent ?? "").trim());
      open = box !== null;
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  });
  return opened;
}

/**
 * Logs every text the status line shows, in order, skipping repeats, the empty line and the
 * placeholder ("---") the game screen opens with.
 */
async function recordStatus(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __status: string[] };
    w.__status = [];
    new MutationObserver(() => {
      const text = document.querySelector("#status-bar-text")?.textContent ?? "";
      if (text && text !== "---" && text !== w.__status[w.__status.length - 1]) w.__status.push(text);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

const statusLog = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __status: string[] }).__status);

test("a spectator gets the player's error for an unknown lobby", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one browser is enough");
  await page.goto("/");
  await codeField(page).fill("ZZZZ");
  await page.getByRole("button", { name: "WATCH" }).click();
  await expect(page.getByText("The lobby could not be found.")).toBeVisible();

  await signInPage(page, uniqueName("Ann"));
  await page.reload();
  await codeField(page).fill("ZZZZ");
  await page.getByRole("button", { name: "JOIN" }).click();
  await expect(page.getByText("The lobby could not be found.")).toBeVisible();
});

test("a spectator watches a scripted game without prompts", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "the scripted game runs in one browser");
  test.setTimeout(120_000);
  await recordSounds(page);
  const alerts = await recordAlerts(page);
  const game = await openFakeWatch(page);

  // The lobby, read-only.
  await expect(page.locator("#lobby-status-text")).toBeVisible();
  await expect(page.locator("#lobby-status-text")).toHaveText(
    `You are watching. Waiting for ${TEN[0]} to start the game.`
  );
  await expect(page.getByRole("button", { name: "LEAVE LOBBY" })).toBeVisible();
  await expect(page.getByRole("button", { name: "PLAY INSTEAD" })).toBeVisible();
  await expect(page.getByRole("button", { name: "PLAY INSTEAD" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "CHANGE LOOK" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "START GAME" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "WATCH INSTEAD" })).toHaveCount(0);

  const [, P, C] = TEN;
  const T = TEN[5];
  const status = page.locator("#status-bar-text");
  const step = async (overrides: Partial<GameState>, text: string) => {
    game.send(spectatorPacket(overrides));
    await expect(status).toHaveText(text, { timeout: 30_000 });
  };
  const allVotes = Object.fromEntries(TEN.map((name) => [name, true]));

  await step({ president: P }, `Waiting for ${P} to nominate a chancellor.`);
  await step(
    { state: S.CHANCELLOR_VOTING, president: P, chancellor: C },
    `${P} nominated ${C}. Waiting for all players to vote.`
  );
  game.send(spectatorPacket({ state: S.CHANCELLOR_VOTING, president: P, chancellor: C, userVotes: { [TEN[3]]: true } }));
  await heard(page, 3);
  await step(
    { state: S.LEGISLATIVE_PRESIDENT, president: P, chancellor: C, userVotes: allVotes },
    `Waiting for ${P} to choose a policy to discard.`
  );
  await step(
    { state: S.LEGISLATIVE_CHANCELLOR, president: P, chancellor: C, userVotes: allVotes },
    `Waiting for ${C} to choose a policy to enact.`
  );
  await step(
    { state: S.PP_INVESTIGATE, president: P, chancellor: C, fascistPolicies: 1, lastPolicy: "FASCIST" },
    `Investigation: ${P} is choosing a player to investigate.`
  );
  const investigated = spectatorPacket({
    state: S.POST_LEGISLATIVE,
    lastState: S.PP_INVESTIGATE,
    president: P,
    chancellor: C,
    targetUser: T,
    fascistPolicies: 1,
    lastPolicy: "FASCIST",
  }) as { players: Record<string, { investigated: boolean }> };
  investigated.players[T].investigated = true;
  game.send(investigated);
  await expect(status).toHaveText(`${P} investigated ${T}.`, { timeout: 30_000 });
  await expect(status).toHaveText(`Waiting for ${P} to end their term.`, { timeout: 30_000 });
  expect(alerts, "prompts before the end").toEqual([]);

  const end = spectatorPacket({
    state: S.FASCIST_VICTORY_POLICY,
    lastState: S.LEGISLATIVE_CHANCELLOR,
    president: P,
    chancellor: C,
    fascistPolicies: 6,
    lastPolicy: "FASCIST",
  }) as { players: Record<string, { id?: string }> };
  for (const [name, role] of Object.entries(EVERY_ROLE)) end.players[name].id = role;
  game.send(end);
  const returnToLobby = page.getByRole("button", { name: "RETURN TO LOBBY" });
  await expect(returnToLobby).toBeVisible({ timeout: 30_000 });
  expect(alerts, "the victory screen is the only prompt").toHaveLength(1);
  expect(alerts[0]).toContain("Fascists successfully passed six policies!");

  const sounds = (await heard(page, 12)).map((sound) => sound.name);
  expect(sounds).toEqual([
    "gameStart",
    "nominate",
    "voteCast",
    "voteCast",
    "votePassed",
    "cardDraw",
    "cardDiscard",
    "policyFascist",
    "power",
    "investigate",
    "policyFascist",
    "victory",
  ]);

  await returnToLobby.click();
  await expect.poll(() => game.urls.length).toBe(2);
  for (const url of game.urls) {
    const query = new URL(url).searchParams;
    expect(query.get("spectator"), url).toBe("true");
    expect(query.has("name"), url).toBe(false);
  }
});

test("a spectator who leaves finds their account on the login page", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one browser is enough");
  // openFakeWatch signs the page in as WATCHER.
  const name = page.locator(".login-account-name");

  const game = await openFakeWatch(page);
  await page.getByRole("button", { name: "LEAVE LOBBY" }).click();
  await expect(page.getByRole("button", { name: "WATCH" })).toBeVisible();
  await expect(name, "after LEAVE LOBBY").toHaveText(WATCHER);

  // The same after the server restarts without the lobby and refuses the reconnect.
  const sockets = game.urls.length;
  await page.getByRole("button", { name: "WATCH" }).click();
  await expect.poll(() => game.urls.length).toBe(sockets + 1);
  game.send(WATCHED_LOBBY);
  await waitForPlayers(page, TEN.length);
  game.down(true);
  await expect(page.getByText("Disconnected from the lobby.")).toBeVisible();
  await expect(name, "after a disconnect").toHaveText(WATCHER);
});

/**
 * A socket's first packet describes the table as it is, so a spectator who joins or reloads
 * mid-game is not shown again what has already happened: no policy, tracker or result line and
 * no vote reveal, only what the table waits for.
 */
for (const { name, first, waiting } of [
  {
    name: "after an investigation",
    first: spectatorPacket({
      state: S.POST_LEGISLATIVE,
      lastState: S.PP_INVESTIGATE,
      president: TEN[1],
      chancellor: TEN[2],
      targetUser: TEN[5],
      liberalPolicies: 2,
      fascistPolicies: 1,
      lastPolicy: "FASCIST",
    }),
    waiting: `Waiting for ${TEN[1]} to end their term.`,
  },
  {
    name: "after a vote",
    first: spectatorPacket({
      state: S.LEGISLATIVE_PRESIDENT,
      president: TEN[1],
      chancellor: TEN[2],
      userVotes: Object.fromEntries(TEN.map((player) => [player, true])),
    }),
    waiting: `Waiting for ${TEN[1]} to choose a policy to discard.`,
  },
]) {
  test(`a spectator who joins ${name} sees only what the table waits for`, async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "desktop", "one browser is enough");
    await recordStatus(page);
    await openFakeWatch(page, first);
    await expect(page.locator("#status-bar-text")).toHaveText(waiting, { timeout: 30_000 });
    expect(await statusLog(page)).toEqual([waiting]);
  });
}

test("a held status line from a cleared queue does not cut the next one short", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one browser is enough");
  await page.clock.install();
  const game = await openFakeWatch(page);
  const [, P, C] = TEN;
  const status = page.locator("#status-bar-text");
  game.send(spectatorPacket({ president: P }));
  await expect(status).toHaveText(`Waiting for ${P} to nominate a chancellor.`);

  // From here the page's clock moves only when the test moves it.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 50));
  game.send(
    spectatorPacket({
      state: S.POST_LEGISLATIVE,
      lastState: S.LEGISLATIVE_CHANCELLOR,
      president: P,
      chancellor: C,
      fascistPolicies: 1,
      lastPolicy: "FASCIST",
    })
  );
  await page.clock.runFor(400);
  await expect(status).toHaveText("A fascist policy was enacted.");
  await page.clock.runFor(1600); // 2 s into the line's 3 s hold

  // The server restarts without the lobby: the client gives up and clears its queue. WATCH again.
  game.down(true);
  await expect(page.getByText("Disconnected from the lobby.")).toBeVisible();
  game.down(false);
  const sockets = game.urls.length;
  await page.getByRole("button", { name: "WATCH" }).click();
  await expect.poll(() => game.urls.length).toBe(sockets + 1);
  game.send(WATCHED_LOBBY);
  await waitForPlayers(page, TEN.length);

  // The next policy holds its line 3 s, then the board moves (0.5 s) and the power's line
  // shows. The old line's hold ends 1 s in, and must not end this one.
  game.send(
    spectatorPacket({ state: S.PP_INVESTIGATE, president: P, chancellor: C, fascistPolicies: 2, lastPolicy: "FASCIST" })
  );
  await page.clock.runFor(2500);
  await expect(status, "2.5 s in, the policy line still holds").toHaveText("A fascist policy was enacted.");
  await page.clock.runFor(1500);
  await expect(status, "4 s in, the power's line shows").toHaveText(
    `Investigation: ${P} is choosing a player to investigate.`
  );
});

test("a spectator joins a running game and never receives a secret", async ({ page, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one browser is enough");
  test.setTimeout(180_000);
  // The page's clock runs as usual until the end, when the test runs it on (below).
  await page.clock.install();
  const alerts = await recordAlerts(page);
  const table = await openTable(baseURL!, 7);
  try {
    const policies = (g: GameState) => g.liberalPolicies + g.fascistPolicies;
    await play(table, { until: (g) => policies(g) >= 1 });

    const frames: { state?: string; packet: unknown }[] = [];
    const sockets: string[] = [];
    page.on("websocket", (ws) => {
      if (!ws.url().includes("/game")) return;
      sockets.push(ws.url());
      ws.on("framereceived", (frame) => {
        const packet = JSON.parse(String(frame.payload));
        frames.push({ state: packet.state, packet });
      });
    });
    await watchLobby(page, table.lobby);
    await expect(page.locator(".game-screen")).toBeVisible();

    await play(table, { until: (g) => policies(g) >= 2 });
    await page.reload();
    await expect(page.locator(".game-screen")).toBeVisible();
    await play(table);

    await expect.poll(() => frames.some((f) => f.state && isVictory(f.state)), { timeout: 10_000 }).toBe(true);
    const end = frames.findIndex((f) => f.state && isVictory(f.state));
    const before = frames.slice(0, end);
    expect(before.filter((f) => f.state).length, "game frames before the end").toBeGreaterThan(5);
    expect(before.flatMap((f) => findSecrets(f.packet)), "secrets before the end").toEqual([]);
    const victory = frames[end].packet as GameState;
    for (const name of victory.playerOrder) {
      expect(victory.players[name].id, `${name}'s role at the end`).toBeTruthy();
    }

    expect(sockets.length, "the reload opened a new socket").toBeGreaterThanOrEqual(2);
    for (const url of sockets) {
      const query = new URL(url).searchParams;
      expect(query.get("spectator"), url).toBe("true");
      expect(query.has("name"), url).toBe(false);
    }

    // The spectator's animations trail the game, so run them on to the victory screen.
    const returnToLobby = page.getByRole("button", { name: "RETURN TO LOBBY" });
    await expect(async () => {
      await page.clock.runFor(10_000);
      await expect(returnToLobby).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 60_000 });
    expect(alerts, "only the victory screen opens").toHaveLength(1);
    expect(alerts[0], "only the victory screen opens").toContain("RETURN TO LOBBY");
  } finally {
    table.close();
  }
});

/**
 * The spectator count, its button (#142), the header, its title's text and the sound control (fixed
 * over the header's right end, beside it in the markup), as boxes, and whether the button is what a
 * pointer at the count's centre hits.
 */
function countFit(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | Range) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const header = document.querySelector("header")!;
    const count = header.querySelector<HTMLElement>(".spectator-count")!;
    const title = document.createRange();
    title.selectNodeContents(
      Array.from(header.childNodes).find((node) => node.nodeType === 3 && node.textContent!.trim())!
    );
    const c = count.getBoundingClientRect();
    const toggle = count.querySelector(".spectator-toggle")!;
    const hit = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
    const height = header.getBoundingClientRect().height;
    count.style.display = "none";
    const heightWithout = header.getBoundingClientRect().height;
    count.style.display = "";
    return {
      header: box(header),
      count: box(count),
      button: box(toggle),
      icon: box(count.querySelector("svg")!),
      title: box(title),
      speaker: box(document.querySelector(".sound-control")!),
      hitsCount: hit === toggle,
      height,
      heightWithout,
    };
  });
}

test("the spectator count fits every header", async ({ page, isMobile }) => {
  test.setTimeout(240_000);
  const sizes = isMobile ? [page.viewportSize()!] : [...DESKTOP_SIZES, ...NARROW_WINDOWS];
  const game = await openFakeGame(page);
  await settle(page);
  // The title's own font, not a wider fallback, is what the count must clear.
  await page.evaluate(async () => {
    await document.fonts.load(getComputedStyle(document.querySelector("header")!).font, "SECRET-HITLER");
  });
  const check = async (where: string) => {
    for (const size of sizes) {
      if (!isMobile) await page.setViewportSize(size);
      const at = `${where} at ${size.width}x${size.height}`;
      const fit = await countFit(page);
      expect(fit.count.left, `count inside the header, ${at}`).toBeGreaterThanOrEqual(fit.header.left);
      expect(fit.count.right, `count inside the header, ${at}`).toBeLessThanOrEqual(fit.header.right);
      expect(fit.icon.top, `eye inside the header, ${at}`).toBeGreaterThanOrEqual(fit.header.top - 0.5);
      expect(fit.icon.bottom, `eye inside the header, ${at}`).toBeLessThanOrEqual(fit.header.bottom + 0.5);
      expect(overlaps(fit.count, fit.title), `count clear of the title, ${at}`).toBe(false);
      expect(overlaps(fit.count, fit.speaker), `count clear of the speaker, ${at}`).toBe(false);
      expect(fit.button.left, `button inside the header, ${at}`).toBeGreaterThanOrEqual(fit.header.left);
      expect(overlaps(fit.button, fit.title), `button clear of the title, ${at}`).toBe(false);
      expect(overlaps(fit.button, fit.speaker), `button clear of the speaker, ${at}`).toBe(false);
      expect(fit.height, `header height, ${at}`).toBeCloseTo(fit.heightWithout, 1);
      expect(fit.hitsCount, `a pointer at the count's centre reaches its button, ${at}`).toBe(true);
    }
  };

  for (const spectatorCount of [1, 12]) {
    game.send({ ...lobbyPacket(), spectatorCount });
    await expect(page.locator("header .spectator-count")).toHaveText(String(spectatorCount));
    await check(`lobby watched by ${spectatorCount}`);
  }
  for (const spectatorCount of [1, 12]) {
    game.send({ ...gamePacket({ president: TEN[1] }), spectatorCount });
    await expect(page.locator(".game-screen header .spectator-count")).toHaveText(String(spectatorCount));
    await check(`game watched by ${spectatorCount}`);
  }
});

test("a press on the eye opens the list of who is watching; the eye again, a press outside and Escape close it", async ({
  page,
  isMobile,
}) => {
  const game = await openFakeGame(page);
  game.send({ ...lobbyPacket(), ...watching(["Rowan", "Sam"], { unnamed: 1 }) });
  await settle(page);
  const eye = page.getByRole("button", { name: "3 spectators watching" });
  const list = page.getByRole("region", { name: "Watching" });
  const press = (target: ReturnType<Page["locator"]>) => (isMobile ? target.tap() : target.click());
  // The header's title, which does nothing when pressed: outside the eye and its list.
  const title = page.locator("header").first();
  const check = async (where: string) => {
    const before = await settledPageBoxes(page);
    await expect(eye, where).toHaveAttribute("aria-expanded", "false");
    await press(eye);
    await expect(list, where).toBeVisible();
    await expect(eye, where).toHaveAttribute("aria-expanded", "true");
    await expect(list.locator(".watching-head"), where).toHaveText(/^WATCHING\s*3$/);
    await expect(list.locator(".watching-name"), where).toHaveText(["Rowan", "Sam"]);
    await expect(list.locator(".watching-more"), where).toHaveText("and 1 more, not signed in");
    const pills = list.getByRole("link", { name: `${LONGEST_DISCORD_NAME} on Discord` });
    await expect(pills, where).toHaveCount(2);
    await expect(pills.first(), where).toHaveAttribute("href", /^https:\/\/discord\.com\/users\/\d+$/);
    expect(await settledPageBoxes(page), `nothing moves when the list opens in the ${where}`).toEqual(before);

    await press(eye);
    await expect(list, where).toHaveCount(0);
    await press(eye);
    await press(title);
    await expect(list, where).toHaveCount(0);

    await eye.focus();
    await page.keyboard.press("Enter");
    await expect(list, where).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list, where).toHaveCount(0);
    await expect(eye, where).toBeFocused();
  };
  await check("lobby");
  game.send({ ...gamePacket({ president: TEN[1] }), ...watching(["Rowan", "Sam"], { unnamed: 1 }) });
  await page.locator(".game-screen").waitFor();
  await check("game");
});

test("a spectator's own list marks them, and a signed-out one's carries no Discord pill", async ({ page, isMobile }) => {
  const watch = await openFakeWatch(page, { ...WATCHED_LOBBY, ...watching(["Rowan", WATCHER], { unnamed: 1, you: WATCHER }) });
  await settle(page);
  const list = page.getByRole("region", { name: "Watching" });
  const eye = page.getByRole("button", { name: "3 spectators watching" });
  await (isMobile ? eye.tap() : eye.click());
  await expect(list.locator(".watching-name")).toHaveText(["Rowan", `${WATCHER} (you)`]);
  await expect(list.getByRole("link")).toHaveCount(2);
  // A signed-out spectator's packets carry no `discord`, and no `you`.
  watch.send({ ...WATCHED_LOBBY, spectatorCount: 3, watchers: { names: ["Rowan", WATCHER], unnamed: 1 } });
  await expect(list.locator(".watching-name")).toHaveText(["Rowan", WATCHER]);
  await expect(list.getByRole("link")).toHaveCount(0);
});

test("the server lists a signed-in spectator by name and counts a signed-out one", async ({ page, browser, baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== "desktop", "one browser is enough");
  const lobby = await createLobby(page, uniqueName("Host Player"));
  const watcherName = uniqueName("Watcher");
  const watcherPage = await browser.newPage();
  const signedOut = await joinSpectator(baseURL!, lobby);
  try {
    await signInPage(watcherPage, watcherName);
    await watchLobby(watcherPage, lobby);
    const eye = page.getByRole("button", { name: "2 spectators watching" });
    await eye.click();
    const list = page.getByRole("region", { name: "Watching" });
    await expect(list.locator(".watching-name")).toHaveText([watcherName]);
    await expect(list.locator(".watching-more")).toHaveText("and 1 more, not signed in");
    // Test accounts have no Discord account.
    await expect(list.getByRole("link")).toHaveCount(0);

    await watcherPage.getByRole("button", { name: "2 spectators watching" }).click();
    const own = watcherPage.getByRole("region", { name: "Watching" });
    await expect(own.locator(".watching-name")).toHaveText([`${watcherName} (you)`]);

    signedOut.close();
    await expect(list.locator(".watching-more")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "1 spectator watching" })).toBeVisible();
  } finally {
    signedOut.close();
    await watcherPage.close();
  }
});

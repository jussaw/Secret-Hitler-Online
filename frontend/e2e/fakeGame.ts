import type { Page, WebSocketRoute } from "@playwright/test";
import { makeGameState } from "../src/game/testGameState";
import { LONGEST_DISCORD_NAME, signedInMe, stubMe } from "./accounts";
import { codeField, waitForPlayers } from "./lobby";
import { LobbyState, type GameState, type PolicyType, type Role } from "../src/types";

/**
 * A scripted game server for opening prompts from known game states. It stands in for the
 * /game socket (and answers /new-lobby), so no real game, no randomness and no server timing
 * are involved. A player's packets have the shape Lobby.updatePlayer sends: the lobby, or the
 * game state, plus `type` and `you` (the player's name, or their seat's in a game). A spectator's
 * are Lobby.updateSpectator's: the same with no `you`, and with `spectatorCount`.
 */

/** The user, then nine players with twelve-character names, the longest a name can be. */
export const TEN = ["Host Player", ...Array.from({ length: 9 }, (_, i) => `Long Guest ${i + 1}`)];
const [USER, G1, G2, G3] = TEN;
const G5 = TEN[5];

const LIBERAL = "LIBERAL" as Role;
const FASCIST = "FASCIST" as Role;
const HITLER = "HITLER" as Role;
const L = "LIBERAL" as PolicyType;
const F = "FASCIST" as PolicyType;

/** Every role known, as players see them at the end of a game, with the user a fascist. */
const ALL_ROLES: Record<string, Role> = Object.fromEntries(
  TEN.map((name) => [name, name === G1 ? HITLER : [USER, G2, G3].includes(name) ? FASCIST : LIBERAL])
);

export type FakeGame = {
  send(packet: object): void;
  /** Every socket the page opened, oldest first. */
  urls: string[];
  /** Every message the page sent, on any socket, oldest first. */
  received: Record<string, unknown>[];
};

/**
 * Answers the page's pings with pongs, as the server does, and gives its other messages no answer.
 * The page drops a socket that leaves a ping unanswered for REPLY_TIMEOUT.
 * @param record when given, every message the page sends is added to it.
 */
export function answerPings(ws: WebSocketRoute, record?: Record<string, unknown>[]): void {
  ws.onMessage((message) => {
    const data = JSON.parse(String(message));
    record?.push(data);
    if (data.command === "ping") ws.send(JSON.stringify({ type: "pong" }));
  });
}

/** The close code and reason the server refuses a socket for a lobby it no longer has. */
export const LOBBY_GONE = { code: 1002, reason: "The lobby 'FAKE' does not exist." };

/** The scripted lobby, `names` with portraits chosen, as anyone sees it. */
function lobbyState(names: string[]) {
  const icon = Object.fromEntries(names.map((name, i) => [name, `p${i + 1}`]));
  return { type: "lobby", usernames: names, icon };
}

/** The lobby packet of the scripted lobby, `names` with portraits chosen, as names[0] gets it. */
export function lobbyPacket(names: string[] = TEN): object {
  return { ...lobbyState(names), you: names[0] };
}

/**
 * Creates a lobby of `names` (TEN by default) as names[0] through the login page, signed in (a
 * stubbed /me) as an account of that name, with every portrait already chosen, and returns the
 * scripted socket. The client's own messages are recorded and get no answer, but for its pings,
 * which are answered.
 */
export async function openFakeGame(page: Page, names: string[] = TEN): Promise<FakeGame> {
  await stubMe(page, signedInMe(names[0]));
  await page.route("**/new-lobby", (route) => route.fulfill({ body: "FAKE" }));
  const urls: string[] = [];
  const received: Record<string, unknown>[] = [];
  let latest: WebSocketRoute | undefined;
  let connect!: () => void;
  const connected = new Promise<void>((resolve) => (connect = resolve));
  await page.routeWebSocket(/\/game\?/, (ws) => {
    urls.push(ws.url());
    answerPings(ws, received);
    latest = ws;
    connect();
  });

  await page.goto("/");
  await page.getByRole("button", { name: "CREATE LOBBY" }).click();
  await connected;
  latest!.send(JSON.stringify(lobbyPacket(names)));
  await waitForPlayers(page, names.length);
  return { send: (packet) => latest!.send(JSON.stringify(packet)), urls, received };
}

/** A game-state packet for TEN without `you`: gamePacket's, as any viewer's packet holds it. */
function gameState(overrides: Partial<GameState>, roles: Record<string, Role>, dead: string[]) {
  const state = makeGameState(TEN, overrides);
  for (const [name, id] of Object.entries(roles)) state.players[name].id = id;
  for (const name of dead) state.players[name].alive = false;
  return { type: "game", ...state };
}

/**
 * A game-state packet for TEN, as the user (TEN[0], `you`) gets it: as makeGameState builds it
 * (the user is president, nobody has a role, policy counts and the tracker are 0), with
 * `overrides` applied.
 * @param roles the roles the user can see; by default only their own, liberal.
 * @param dead players who have been executed.
 */
export function gamePacket(
  overrides: Partial<GameState> = {},
  roles: Record<string, Role> = { [USER]: LIBERAL },
  dead: string[] = []
): object {
  return { ...gameState(overrides, roles, dead), you: USER };
}

/** The scripted game's record ID, which its victory packet carries as `gameId`. */
export const FAKE_GAME_ID = "0f5e2c1a-7b3d-4e8f-9a6b-2c4d6e8f0a1b";

/**
 * One entry per prompt, in its longest form. Each fixture only changes what opens its own prompt
 * (App.tsx shows a policy-enacted alert whenever the policy counts change in a policy state).
 */
export const PROMPTS: { name: string; packets: object[]; button: string }[] = [
  {
    name: "role",
    packets: [gamePacket({ president: G1 }, ALL_ROLES)],
    button: "OKAY",
  },
  {
    name: "nomination",
    packets: [gamePacket({ electionTracker: 1 })],
    button: "CONFIRM",
  },
  {
    name: "vote",
    packets: [
      gamePacket({
        state: LobbyState.CHANCELLOR_VOTING,
        president: G1,
        chancellor: G2,
        fascistPolicies: 3,
        electionTracker: 2,
      }),
    ],
    button: "CONFIRM",
  },
  {
    name: "president-legislative",
    packets: [
      gamePacket({ state: LobbyState.LEGISLATIVE_PRESIDENT, chancellor: G2, presidentChoices: [F, L, F] }),
    ],
    button: "DISCARD",
  },
  {
    name: "chancellor-legislative",
    packets: [
      gamePacket({
        state: LobbyState.LEGISLATIVE_CHANCELLOR,
        president: G1,
        chancellor: USER,
        fascistPolicies: 5,
        chancellorChoices: [F, L],
      }),
    ],
    button: "ENACT",
  },
  {
    name: "veto",
    packets: [
      gamePacket({
        state: LobbyState.LEGISLATIVE_PRESIDENT_VETO,
        chancellor: G2,
        fascistPolicies: 5,
        electionTracker: 2,
      }),
    ],
    button: "ACCEPT",
  },
  {
    name: "peek",
    packets: [gamePacket({ state: LobbyState.PP_PEEK, chancellor: G2, peek: [F, L, F] })],
    button: "OKAY",
  },
  {
    name: "investigate",
    packets: [gamePacket({ state: LobbyState.PP_INVESTIGATE, chancellor: G2 })],
    button: "CONFIRM",
  },
  {
    name: "investigation-card",
    packets: [
      gamePacket({ state: LobbyState.PP_INVESTIGATE, president: G1 }),
      { type: "investigation", investigation: "FASCIST", target: G5 },
    ],
    button: "OKAY",
  },
  {
    name: "special-election",
    packets: [gamePacket({ state: LobbyState.PP_ELECTION, chancellor: G2 })],
    button: "CONFIRM",
  },
  {
    name: "execution",
    packets: [gamePacket({ state: LobbyState.PP_EXECUTION, chancellor: G2 })],
    button: "CONFIRM",
  },
  {
    name: "special-election-result",
    packets: [
      gamePacket({
        state: LobbyState.POST_LEGISLATIVE,
        lastState: LobbyState.PP_ELECTION,
        president: G1,
        chancellor: G2,
        targetUser: G5,
      }),
    ],
    button: "OKAY",
  },
  {
    name: "execution-result",
    packets: [
      gamePacket(
        {
          state: LobbyState.POST_LEGISLATIVE,
          lastState: LobbyState.PP_EXECUTION,
          president: G1,
          chancellor: G2,
          targetUser: G5,
        },
        undefined,
        [G5]
      ),
    ],
    button: "OKAY",
  },
  {
    name: "executed",
    packets: [
      gamePacket(
        {
          state: LobbyState.POST_LEGISLATIVE,
          lastState: LobbyState.PP_EXECUTION,
          president: G1,
          chancellor: G2,
          targetUser: USER,
        },
        undefined,
        [USER]
      ),
    ],
    button: "CONFIRM",
  },
  {
    name: "investigation-result",
    packets: [
      gamePacket({
        state: LobbyState.POST_LEGISLATIVE,
        lastState: LobbyState.PP_INVESTIGATE,
        president: G1,
        chancellor: G2,
        targetUser: G5,
      }),
    ],
    button: "OKAY",
  },
  {
    name: "policy-enacted",
    packets: [
      gamePacket({
        state: LobbyState.POST_LEGISLATIVE,
        lastState: LobbyState.LEGISLATIVE_CHANCELLOR,
        president: G1,
        liberalPolicies: 1,
        lastPolicy: "LIBERAL",
      }),
    ],
    button: "OKAY",
  },
  {
    // The tracker alert only shows when a policy state moves the tracker: the third failed election.
    name: "election-tracker",
    packets: [
      gamePacket({ president: G1, electionTracker: 2 }),
      gamePacket({
        state: LobbyState.POST_LEGISLATIVE,
        president: G1,
        electionTracker: 0,
        electionTrackerAdvanced: true,
        fascistPolicies: 1,
        lastPolicy: "FASCIST",
      }),
    ],
    button: "OKAY",
  },
  {
    name: "victory",
    packets: [
      gamePacket(
        { state: LobbyState.FASCIST_VICTORY_POLICY, president: G1, chancellor: G2, gameId: FAKE_GAME_ID },
        ALL_ROLES
      ),
    ],
    button: "RETURN TO LOBBY",
  },
];

/** The lobby packet a spectator of the scripted lobby gets: TEN with portraits, one spectator, no `you`. */
export const WATCHED_LOBBY = { ...lobbyState(TEN), spectatorCount: 1 };

export type FakeWatch = FakeGame & {
  /**
   * While down, the server has restarted without the lobby: it closes the open socket, and refuses
   * every new one as LOBBY_GONE, so the page gives up at once.
   */
  down(on: boolean): void;
};

/** The account a scripted spectator is signed in as (a stubbed /me), so the lobby offers PLAY INSTEAD. */
export const WATCHER = "Watcher";

/**
 * Watches the scripted lobby "FAKE" through the login page's WATCH button, signed in (a stubbed
 * /me) as WATCHER. The socket's first packet is `first`: by default WATCHED_LOBBY; a game packet
 * joins a game already running. `send` goes to the newest socket.
 */
export async function openFakeWatch(page: Page, first: object = WATCHED_LOBBY): Promise<FakeWatch> {
  await stubMe(page, signedInMe(WATCHER));
  await page.route(/\/check-login\?/, (route) => route.fulfill({ body: "Spectator login valid." }));
  const urls: string[] = [];
  const received: Record<string, unknown>[] = [];
  let latest: WebSocketRoute | undefined;
  let down = false;
  let connect!: () => void;
  const connected = new Promise<void>((resolve) => (connect = resolve));
  await page.routeWebSocket(/\/game\?/, (ws) => {
    urls.push(ws.url());
    if (down) return void ws.close(LOBBY_GONE);
    answerPings(ws, received);
    latest = ws;
    connect();
  });

  await page.goto("/");
  await codeField(page).fill("FAKE");
  await page.getByRole("button", { name: "WATCH" }).click();
  await connected;
  latest!.send(JSON.stringify(first));
  if ((first as { type?: string }).type === "lobby") {
    await waitForPlayers(page, TEN.length);
  } else {
    await page.locator(".game-screen").waitFor();
  }
  return {
    send: (packet) => latest!.send(JSON.stringify(packet)),
    urls,
    received,
    down: (on) => {
      down = on;
      if (on) latest?.close();
    },
  };
}

/**
 * A game-state packet as a spectator receives it: no `you`, one spectator watching.
 * @param roles the roles shown: none until the game is over (then EVERY_ROLE).
 */
export function spectatorPacket(
  overrides: Partial<GameState> = {},
  dead: string[] = [],
  roles: Record<string, Role> = {}
): object {
  return { ...gameState(overrides, roles, dead), spectatorCount: 1 };
}

/** Every role, as everyone sees them at the end of a game. */
export const EVERY_ROLE = ALL_ROLES;

/** A Discord picture that needs no network: a filled circle. */
const DISCORD_PICTURE =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="32" fill="#8f7fd6"/></svg>'
  );

/**
 * A lobby or game packet's `discord` (#141), as a player or a signed-in spectator gets it: every
 * one of `names` with a Discord account of the longest username, LONGEST_DISCORD_NAME.
 */
export function discordAccounts(names: string[] = TEN): Record<string, object> {
  return Object.fromEntries(
    names.map((name, i) => [
      name,
      {
        id: String(80351110224678912n + BigInt(i)),
        username: LONGEST_DISCORD_NAME,
        avatarUrl: DISCORD_PICTURE,
        defaultAvatarUrl: DISCORD_PICTURE,
      },
    ])
  );
}

/** Ten watchers named with twelve characters of the widest letters (#142), for the watching list's fit. */
export const LONG_WATCHERS = Array.from({ length: 10 }, (_, i) => `WWWWWWWWWW${String(i + 1).padStart(2, "0")}`);

/**
 * A lobby or game packet's watchers (#142), as a player or a signed-in spectator gets them: `names`
 * signed in, each with a Discord account of LONGEST_DISCORD_NAME beside the players' own
 * (`discordAccounts()`), then `unnamed` more, not signed in, and `you`, the viewer among them.
 */
export function watching(
  names: string[] = LONG_WATCHERS,
  { unnamed = 1, you }: { unnamed?: number; you?: string } = {}
): object {
  return {
    spectatorCount: names.length + unnamed,
    watchers: { names, unnamed, ...(you ? { you } : {}) },
    discord: discordAccounts([...TEN, ...names]),
  };
}

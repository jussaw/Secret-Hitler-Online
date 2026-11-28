import type { GameState, PolicyType, Role } from "../src/types";
import { playerSocket, signInRaw, uniqueName } from "./accounts";

/**
 * A real game on the server, played by raw WebSocket players with the moves of the backend's
 * GameDriver: presidents discard a liberal, chancellors enact a fascist, the first election
 * fails, the chancellor vetoes once at five fascist policies, Hitler is never executed, and after
 * three fascist policies he is nominated only when nobody else may be chancellor (`nominee`).
 * Every socket pings so the server's idle timeout never drops it.
 */

const PING_MS = 10_000;
const WAIT_MS = 30_000;
const VICTORIES = [
  "FASCIST_VICTORY_POLICY",
  "FASCIST_VICTORY_ELECTION",
  "LIBERAL_VICTORY_POLICY",
  "LIBERAL_VICTORY_EXECUTION",
];

const HITLER = "HITLER" as Role;

type Packet = GameState & { type: string; usernames?: string[]; icon: Record<string, string> };
type Seat = { name: string; ws: WebSocket; send(command: string, params?: object): void };

export type Table = {
  lobby: string;
  /** The last game state the first seat received. */
  latest(): GameState | undefined;
  /** Each hand or peek a seat received that was another seat's ("Ann got Bo's peek in …"). */
  handsLeaked(): string[];
  /** The fields that reached the seat holding them: presidentChoices, chancellorChoices, peek. */
  handsHeld(): string[];
  close(): void;
};

type Internal = Table & {
  seats: Seat[];
  /** Why the server closed a seat, if it did: a refused move closes the mover's socket. */
  closed: string[];
  /** Every role any seat has seen (fascists see them all). */
  roles: Record<string, Role>;
  /** The last game state this seat received: only its own packets carry its hand. */
  latestFor(name: string): GameState | undefined;
  changed(): Promise<void>;
};

export const isVictory = (state: string): boolean => VICTORIES.includes(state);

/**
 * Signs in an account per seat, named uniqueName("Long Guest 1").., creates a lobby as the first,
 * seats them all with portraits p1.., and starts the game.
 */
export async function openTable(baseURL: string, players: number): Promise<Table> {
  const names = Array.from({ length: players }, (_, i) => uniqueName(`Long Guest ${i + 1}`));
  const cookies: string[] = [];
  for (const name of names) cookies.push(await signInRaw(baseURL, name));
  // /new-lobby needs a signed-in account with a name.
  const made = await fetch(new URL("/new-lobby", baseURL), { headers: { Cookie: cookies[0] } });
  if (!made.ok) throw new Error(`/new-lobby answered ${made.status}`);
  const lobby = await made.text();
  let latest: Packet | undefined;
  const latestBySeat: Record<string, Packet> = {};
  const leaked: string[] = [];
  const held = new Set<string>();
  let lastLobby: Packet | undefined;
  const roles: Record<string, Role> = {};
  let wake: () => void = () => {};
  let tick = new Promise<void>((resolve) => (wake = resolve));
  const notify = () => {
    wake();
    tick = new Promise<void>((resolve) => (wake = resolve));
  };

  const seats: Seat[] = [];
  const closed: string[] = [];
  for (let i = 1; i <= players; i++) {
    const name = names[i - 1];
    let ws: WebSocket;
    try {
      ws = await playerSocket(baseURL, lobby, cookies[i - 1]);
    } catch (error) {
      seats.forEach((seat) => seat.ws.close()); // the seats already taken must not ping on
      throw error;
    }
    ws.addEventListener("message", (event) => {
      const packet = JSON.parse(String(event.data)) as Packet;
      if (packet.type === "game") {
        // Seats get each broadcast at different moments, so only the first seat's packets, which
        // arrive in order, say what the game's state is. Every seat's say what roles are known,
        // and only the president's or chancellor's own carry their hand.
        if (i === 1) latest = packet;
        latestBySeat[name] = packet;
        const holders = [
          ["presidentChoices", packet.president],
          ["chancellorChoices", packet.chancellor],
          ["peek", packet.president],
        ] as const;
        for (const [field, holder] of holders) {
          if (packet[field] === undefined) continue;
          if (name === holder) held.add(field);
          else leaked.push(`${name} got ${holder}'s ${field} in ${packet.state}`);
        }
        for (const [player, state] of Object.entries(packet.players)) {
          if (state.id) roles[player] = state.id;
        }
      } else if (packet.type === "lobby") {
        lastLobby = packet;
      }
      notify();
    });
    const send = (command: string, params: object = {}) =>
      ws.send(JSON.stringify({ name, lobby, command, ...params }));
    const ping = setInterval(() => send("ping"), PING_MS);
    ws.addEventListener(
      "close",
      (event) => {
        clearInterval(ping);
        closed.push(`${name}: ${event.code} ${event.reason}`);
      },
      { once: true }
    );
    send("select-icon", { icon: `p${i}` });
    seats.push({ name, ws, send });
  }

  const table: Internal = {
    lobby,
    seats,
    closed,
    roles,
    latest: () => latest,
    latestFor: (seatName) => latestBySeat[seatName],
    handsLeaked: () => [...leaked],
    handsHeld: () => [...held].sort(),
    changed: () => tick,
    close: () => seats.forEach((seat) => seat.ws.close()),
  };
  const ready = () =>
    lastLobby?.usernames?.length === players &&
    Object.values(lastLobby.icon).every((icon) => icon !== "p_default");
  await waitUntil(table, ready, "every seat to pick a portrait");
  seats[0].send("start-game");
  await waitUntil(table, () => latest !== undefined, "the game to start");
  return table;
}

async function waitUntil(table: Table, done: () => boolean, what: string): Promise<void> {
  const deadline = Date.now() + WAIT_MS;
  while (!done()) {
    const left = deadline - Date.now();
    if (left <= 0) {
      const t = table as Internal;
      const g = t.latest();
      throw new Error(
        `Timed out waiting for ${what}; last state ${g ? key(g) : "none"}; closed: ${t.closed.join("; ") || "none"}`
      );
    }
    await Promise.race([
      (table as Internal).changed(),
      new Promise((resolve) => setTimeout(resolve, Math.min(left, 500))),
    ]);
  }
}

/** The living seats, in seat order. */
const living = (g: GameState) => g.playerOrder.filter((name) => g.players[name].alive);

const isHitler = (roles: Record<string, Role>, name: string) => roles[name] === HITLER;

/** Everything a move depends on, so a packet that changes none of it is not acted on twice. */
const key = (g: GameState) =>
  JSON.stringify([
    g.state,
    g.president,
    g.chancellor,
    g.liberalPolicies,
    g.fascistPolicies,
    g.electionTracker,
    Object.keys(g.userVotes).length,
    g.vetoOccurred,
    living(g),
  ]);

/**
 * Plays until `until` holds for the current state, or the game ends.
 * @param pace awaited before every move, with the state the move answers.
 * @return the state where it stopped.
 */
export async function play(
  table: Table,
  opts: { until?: (g: GameState) => boolean; pace?: (g: GameState) => Promise<void> } = {}
): Promise<GameState> {
  const t = table as Internal;
  const state = t as Internal & { voted?: Set<string>; failedOnce?: boolean; vetoed?: boolean };
  let acted = "";
  for (;;) {
    await waitUntil(t, () => t.latest() !== undefined && key(t.latest()!) !== acted, "the next state");
    const g = t.latest()!;
    if (isVictory(g.state) || opts.until?.(g)) return g;
    acted = key(g);
    if (opts.pace) await opts.pace(g);
    move(state, g, await handFor(t, g));
  }
}

/** The field of its holder's packet that carries a state's hand. */
const HAND_FIELDS: Partial<Record<string, "presidentChoices" | "chancellorChoices">> = {
  LEGISLATIVE_PRESIDENT: "presidentChoices",
  LEGISLATIVE_CHANCELLOR: "chancellorChoices",
};

/**
 * The hand the president or chancellor holds in this state, read from their own packet of it
 * (the server sends it to no one else), once that packet has come; undefined in a state with no
 * hand.
 */
async function handFor(t: Internal, g: GameState): Promise<PolicyType[] | undefined> {
  const field = HAND_FIELDS[g.state];
  if (!field) return undefined;
  const holder = field === "presidentChoices" ? g.president : g.chancellor;
  const own = () => t.latestFor(holder);
  const arrived = () => own() !== undefined && key(own()!) === key(g) && own()![field] !== undefined;
  await waitUntil(t, arrived, `${holder}'s hand`);
  return own()![field];
}

/**
 * The president's nominee, as the backend's GameDriver.nominee picks it: the first living seat
 * after the president that is not term-limited. After three fascist policies Hitler is passed
 * over, unless nobody else may be chancellor (late in a small game): then the fascists win the
 * election.
 * @param roles every role a seat has seen.
 */
export function nominee(g: GameState, roles: Record<string, Role>): string {
  const alive = living(g);
  const start = g.playerOrder.indexOf(g.president);
  const eligible = [...g.playerOrder.slice(start + 1), ...g.playerOrder.slice(0, start)].filter(
    (name) =>
      g.players[name].alive && name !== g.lastChancellor && !(name === g.lastPresident && alive.length > 5)
  );
  const hitlerWouldWin = (name: string) => isHitler(roles, name) && g.fascistPolicies >= 3;
  // There is one Hitler, so with nobody else eligible the first eligible seat is his.
  const choice = eligible.find((name) => !hitlerWouldWin(name)) ?? eligible[0];
  if (choice === undefined) throw new Error(`Nobody can be nominated; state ${key(g)}`);
  return choice;
}

function move(
  t: Internal & { voted?: Set<string>; failedOnce?: boolean; vetoed?: boolean },
  g: GameState,
  hand: PolicyType[] | undefined
) {
  const seat = (name: string) => t.seats.find((s) => s.name === name)!;
  const alive = living(g);
  const others = alive.filter((name) => name !== g.president);
  if (g.state !== "CHANCELLOR_VOTING") t.voted = undefined;

  switch (g.state) {
    case "CHANCELLOR_NOMINATION":
      seat(g.president).send("nominate-chancellor", { target: nominee(g, t.roles) });
      break;
    case "CHANCELLOR_VOTING": {
      if (!t.voted) {
        t.voted = new Set();
      }
      const vote = t.failedOnce === true;
      for (const name of alive) {
        if (!t.voted.has(name) && !(name in g.userVotes)) {
          t.voted.add(name);
          seat(name).send("register-vote", { vote });
        }
      }
      t.failedOnce = true;
      break;
    }
    case "LEGISLATIVE_PRESIDENT":
      seat(g.president).send("register-president-choice", {
        choice: Math.max(0, (hand ?? []).indexOf("LIBERAL" as never)),
      });
      break;
    case "LEGISLATIVE_CHANCELLOR":
      if (g.fascistPolicies === 5 && !g.vetoOccurred && !t.vetoed) {
        t.vetoed = true;
        seat(g.chancellor).send("chancellor-veto");
      } else {
        seat(g.chancellor).send("register-chancellor-choice", {
          choice: Math.max(0, (hand ?? []).indexOf("FASCIST" as never)),
        });
      }
      break;
    case "LEGISLATIVE_PRESIDENT_VETO":
      seat(g.president).send("president-veto", { veto: true });
      break;
    case "PRESIDENTIAL_POWER_PEEK":
      seat(g.president).send("register-peek");
      break;
    case "PRESIDENTIAL_POWER_INVESTIGATE":
      seat(g.president).send("get-investigation", {
        target: others.find((name) => !g.players[name].investigated),
      });
      break;
    case "PRESIDENTIAL_POWER_ELECTION":
      seat(g.president).send("register-special-election", { target: others[0] });
      break;
    case "PRESIDENTIAL_POWER_EXECUTION":
      seat(g.president).send("register-execution", { target: others.find((name) => !isHitler(t.roles, name)) });
      break;
    case "POST_LEGISLATIVE":
      seat(g.president).send("end-term");
      break;
    default:
      throw new Error(`No move for ${g.state}`);
  }
}

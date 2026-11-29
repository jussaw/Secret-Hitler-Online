import { useEffect, useState } from "react";
import { SERVER_ADDRESS_HTTP } from "../constants";

/**
 * Players' Discord accounts (Phase 28), which a player's page shows beside the name to a signed-in
 * visitor. The server answers a signed-out request with no players, so this never needs to know
 * who is signed in.
 */
export const STATS_DISCORD_PATH = "/api/stats/discord";

/** One player's Discord account, as `GET /api/stats/discord` gives it. */
export interface DiscordPlayer {
  /** The player's number, as in the games. */
  number: number;
  /** Their Discord user ID, which their profile's address holds. */
  id: string;
  username: string;
  /** Their picture, or Discord's default one. */
  avatarUrl: string;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Checks the route's answer and gives its players.
 * @throws Error naming the first field that is not what it should be.
 */
export function parseDiscordPlayers(json: unknown): DiscordPlayer[] {
  if (!isObject(json) || !Array.isArray(json.players)) {
    throw new Error("Malformed Discord players: players");
  }
  return json.players.map((player: unknown, i) => {
    const at = `players[${i}]`;
    if (!isObject(player)) throw new Error(`Malformed Discord players: ${at}`);
    if (typeof player.number !== "number" || !Number.isInteger(player.number)) {
      throw new Error(`Malformed Discord players: ${at}.number`);
    }
    for (const key of ["id", "username", "avatarUrl"] as const) {
      if (typeof player[key] !== "string") throw new Error(`Malformed Discord players: ${at}.${key}`);
    }
    return {
      number: player.number,
      id: player.id as string,
      username: player.username as string,
      avatarUrl: player.avatarUrl as string,
    };
  });
}

/** Discord's default picture for a user, as the server works it out: `(id >> 22) % 6`, or 0 for an ID that is no 64-bit number. */
export function defaultAvatarUrl(id: string): string {
  let index = 0n;
  if (/^[0-9]+$/.test(id) && BigInt(id) < 2n ** 64n) index = (BigInt(id) >> 22n) % 6n;
  return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

/** A Discord user's profile, which opens in Discord for anyone who shares a server with them. */
export const discordProfileUrl = (id: string): string => `https://discord.com/users/${id}`;

/** The page load's one request, shared by every player page; forgotten when it fails. */
let request: Promise<Map<number, DiscordPlayer> | null> | null = null;
/** Its answer, once it has come. */
let loaded: Map<number, DiscordPlayer> | null = null;

/** Forgets the request and its answer, as a new page load would (tests only). */
export function resetDiscordPlayersForTests(): void {
  request = null;
  loaded = null;
}

async function fetchDiscordPlayers(): Promise<Map<number, DiscordPlayer>> {
  const response = await fetch(SERVER_ADDRESS_HTTP + STATS_DISCORD_PATH);
  if (!response.ok) throw new Error(`${STATS_DISCORD_PATH} answered ${response.status}`);
  const players = parseDiscordPlayers(await response.json());
  return new Map(players.map((player) => [player.number, player]));
}

/** The list, asked for once; a failure warns, gives null and is forgotten, so the next player page asks again. */
function requestDiscordPlayers(): Promise<Map<number, DiscordPlayer> | null> {
  if (!request) {
    request = fetchDiscordPlayers().then(
      (players) => {
        loaded = players;
        return players;
      },
      (error: unknown) => {
        console.warn("Could not load the players' Discord accounts:", error);
        request = null;
        return null;
      }
    );
  }
  return request;
}

/**
 * The player's Discord account: null while the list comes, when it failed, when the visitor is
 * signed out (the list is empty), and for a player with none (a test account). The page never
 * waits for it.
 */
export function useDiscordPlayer(number: number): DiscordPlayer | null {
  const [players, setPlayers] = useState(loaded);
  useEffect(() => {
    if (players) return;
    let live = true;
    void requestDiscordPlayers().then((list) => {
      if (live && list) setPlayers(list);
    });
    return () => {
      live = false;
    };
    // Asked once per mount: a failure stays until the next mount (a new page) asks again.
  }, []);
  return players?.get(number) ?? null;
}

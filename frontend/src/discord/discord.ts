/**
 * Discord accounts (#141), which a player's stats page (Phase 28) and the roster rows of the lobby
 * and the game show. A leaf module: the game and the stats chunk both import it, and it imports
 * nothing of either.
 */

/** A person's Discord account, as the server sends it. */
export interface DiscordAccount {
  /** Their Discord user ID, which their profile's address holds. */
  id: string;
  username: string;
  /** Their picture, or Discord's default one. */
  avatarUrl: string;
  /** Discord's default picture for them, which the pill shows when `avatarUrl` fails to load. */
  defaultAvatarUrl: string;
}

/** A Discord user's profile, which opens in Discord for anyone who shares a server with them. */
export const discordProfileUrl = (id: string): string => `https://discord.com/users/${id}`;

/**
 * What a Discord account is called where its picture and username show it, which say nothing of
 * Discord themselves (no Discord logo: no new art): a pill's or a roster line's title, and a
 * roster name's description for screen readers.
 */
export const discordTitle = (username: string): string => `Discord: ${username}`;

/** Whether a parsed JSON value is an object (not null, not an array). */
export const isJsonObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A `DiscordAccount`'s keys, each a string in every answer that carries one. */
export const DISCORD_ACCOUNT_KEYS = ["id", "username", "avatarUrl", "defaultAvatarUrl"] as const;

/** The account in an entry already checked to hold `DISCORD_ACCOUNT_KEYS` as strings, and nothing else of it. */
export const accountOf = (entry: Record<string, unknown>): DiscordAccount => ({
  id: entry.id as string,
  username: entry.username as string,
  avatarUrl: entry.avatarUrl as string,
  defaultAvatarUrl: entry.defaultAvatarUrl as string,
});

/**
 * A lobby or game packet's `discord`: each person's account by the name the packet shows. A packet
 * without one (a signed-out spectator's, or an older server's) gives none, and an entry that is not
 * an account is left out, so a bad entry costs one pill and never the page.
 */
export function discordAccountsOf(value: unknown): Record<string, DiscordAccount> {
  if (!isJsonObject(value)) return {};
  const accounts: Record<string, DiscordAccount> = {};
  for (const [name, entry] of Object.entries(value)) {
    if (!isJsonObject(entry) || !DISCORD_ACCOUNT_KEYS.every((key) => typeof entry[key] === "string")) continue;
    accounts[name] = accountOf(entry);
  }
  return accounts;
}

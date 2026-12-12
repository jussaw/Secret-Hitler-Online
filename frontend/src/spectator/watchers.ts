/**
 * Who is watching (#142), as every lobby and game packet's `watchers` says, beside its
 * `spectatorCount`.
 */
export interface Watchers {
  /** The signed-in watchers' names, each account once, in the order they began watching. */
  names: string[];
  /** The viewer's own name among `names`, when the viewer's account is watching; else null. */
  you: string | null;
  /** How many watchers have no name to show: signed out, or signed in with no name chosen yet. */
  unnamed: number;
}

/** Nobody watching. */
export const NO_WATCHERS: Watchers = { names: [], you: null, unnamed: 0 };

const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;

/**
 * A packet's `watchers`. A packet without them (an older server's) names nobody and counts its
 * `spectatorCount`, and a malformed one is read as far as it goes: a name that is not a string is
 * left out, and a count that is not a whole number is 0.
 */
export function watchersOf(value: unknown, spectatorCount: unknown): Watchers {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { names: [], you: null, unnamed: isCount(spectatorCount) ? spectatorCount : 0 };
  }
  const entry = value as Record<string, unknown>;
  const names = Array.isArray(entry.names)
    ? entry.names.filter((name): name is string => typeof name === "string")
    : [];
  const you = typeof entry.you === "string" && names.includes(entry.you) ? entry.you : null;
  return { names, you, unnamed: isCount(entry.unnamed) ? entry.unnamed : 0 };
}

/** How many are watching: every name, and every watcher with none. */
export const watcherCount = (watchers: Watchers): number => watchers.names.length + watchers.unnamed;

/** The list's last line, for the watchers it cannot name. */
export function unnamedLine(watchers: Watchers): string {
  const { unnamed } = watchers;
  return watchers.names.length > 0 ? `and ${unnamed} more, not signed in` : `${unnamed} not signed in`;
}

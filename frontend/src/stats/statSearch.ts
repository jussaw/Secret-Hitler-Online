/**
 * The stats page's search (#140, Phase 29D): whether a card's title matches what the reader typed,
 * and which part of it to mark, as harborstats' `matchesWildcard` does. Pure, and imports nothing.
 *
 * - The query is trimmed of spaces at either end (`normalizeQuery`); a blank one is no search,
 *   matching every title with nothing to mark.
 * - Without `*` or `?` it matches a title that contains it anywhere, ignoring case, and marks the
 *   first place it occurs.
 * - With either it must match the whole title, ignoring case: `*` any run of characters (none
 *   included), `?` any one. Every other character, a regular expression's included, matches
 *   itself. It marks the whole title.
 *
 * The stats' titles are fixed English, so lower-casing one keeps every character's place.
 */

/** The part of a title to mark, `start` to `end` (not included); empty for a blank query. */
export interface TitleMatch {
  start: number;
  end: number;
}

/** What a query is matched as: the reader's text without the spaces at either end. */
export function normalizeQuery(query: string): string {
  return query.trim();
}

/** Whether a query holds a wildcard (`*` or `?`), and so must match a whole title. */
export function hasWildcard(query: string): boolean {
  return query.includes("*") || query.includes("?");
}

/** A regular expression's own characters, each escaped to match itself. */
const SPECIAL = /[.*+?^${}()|[\]\\]/g;

/** The whole-title pattern of a wildcard query: `*` any run, `?` any one, the rest themselves. */
function wildcardPattern(query: string): RegExp {
  const body = Array.from(query, (char) =>
    char === "*" ? "[\\s\\S]*" : char === "?" ? "[\\s\\S]" : char.replace(SPECIAL, "\\$&")
  ).join("");
  return new RegExp(`^${body}$`);
}

/**
 * Whether `title` matches `query` (`normalizeQuery`d here), and the part of it to mark: the first
 * place the query occurs, the whole title for a wildcard query, nothing for a blank one; null when
 * it does not match.
 */
export function matchTitle(title: string, query: string): TitleMatch | null {
  const wanted = normalizeQuery(query).toLowerCase();
  if (wanted === "") return { start: 0, end: 0 };
  const text = title.toLowerCase();
  if (hasWildcard(wanted)) return wildcardPattern(wanted).test(text) ? { start: 0, end: title.length } : null;
  const start = text.indexOf(wanted);
  return start < 0 ? null : { start, end: start + wanted.length };
}

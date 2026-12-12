import { useSyncExternalStore } from "react";
import type { StatsData } from "./record";

/**
 * The stats pages' addresses, read and written with the History API (no router library): one
 * route per path, `navigate` to move without a reload, `useLocation` to follow the address, the
 * back and forward buttons included, and `lastNavigation` to say how the page came to it.
 *
 * This module imports React and the record's types only, never `src/constants`, so the browser
 * tests can use `routePath`.
 */

export type TabId = "overview" | "roles" | "votes" | "rivals" | "endings" | "activity" | "records";
export type StatsRoute =
  | { page: "tab"; tab: TabId }
  | { page: "games" }
  | { page: "game"; id: string }
  | { page: "players" }
  | { page: "player"; number: number }
  | { page: "notFound" };

/**
 * Every tab, in the order of the stats page's sections and their buttons. OVERVIEW is `/stats`;
 * each other tab `/stats/<tab>`, a place on the one stats page.
 */
export const TAB_IDS: TabId[] = ["overview", "roles", "votes", "rivals", "endings", "activity", "records"];

/** The id of a tab's section on the stats page (`section#stats-<tab>`), which the browser tests look inside. */
export const sectionId = (tab: TabId): string => `stats-${tab}`;

/** The id of that section's heading, which a press or a landing scrolls to just under the bar. */
export const sectionHeadingId = (tab: TabId): string => `stats-${tab}-heading`;

/** The props of every stats page component. */
export interface PageProps {
  data: StatsData;
  route: StatsRoute;
}

const NOT_FOUND: StatsRoute = { page: "notFound" };

/** A player's number in an address: no sign, no leading zero, not 0. */
const PLAYER_NUMBER = /^[1-9][0-9]*$/;

/**
 * The route of a stats address's path; anything that names no page is `notFound`. The tabs are
 * under `/stats`, GAMES and each game under `/games`, PLAYERS and each player under `/players`.
 * GAMES' and PLAYERS' old addresses (`/stats/games…`, `/stats/players…`) name nothing here: the
 * entry moves them to their new ones before the page reads the address (`followMovedStatsPath`).
 */
export function parseRoute(pathname: string): StatsRoute {
  const segments = pathname.split("/");
  if (segments[0] !== "") return NOT_FOUND;
  const rest = segments.slice(2);
  if (rest.length > 0 && rest[rest.length - 1] === "") rest.pop(); // a trailing slash
  const [first] = rest;
  switch (segments[1]) {
    case "stats":
      if (rest.length === 0) return { page: "tab", tab: "overview" };
      if (rest.length === 1 && first !== "overview" && (TAB_IDS as string[]).includes(first)) {
        return { page: "tab", tab: first as TabId };
      }
      return NOT_FOUND;
    case "games":
      if (rest.length === 0) return { page: "games" };
      if (rest.length === 1 && first !== "") {
        try {
          return { page: "game", id: decodeURIComponent(first) };
        } catch {
          return NOT_FOUND; // a bad % escape
        }
      }
      return NOT_FOUND;
    case "players":
      if (rest.length === 0) return { page: "players" };
      if (rest.length === 1 && PLAYER_NUMBER.test(first)) return { page: "player", number: Number(first) };
      return NOT_FOUND;
    default:
      return NOT_FOUND;
  }
}

/** The path of a route; `notFound` gives the stats' home, `/stats`. */
export function routePath(route: StatsRoute): string {
  switch (route.page) {
    case "tab":
      return route.tab === "overview" ? "/stats" : `/stats/${route.tab}`;
    case "games":
      return "/games";
    case "game":
      return `/games/${encodeURIComponent(route.id)}`;
    case "players":
      return "/players";
    case "player":
      return `/players/${route.number}`;
    case "notFound":
      return "/stats";
  }
}

/** The event `navigate` dispatches on `window` after it changes the address. */
const LOCATION_EVENT = "stats-location";

/**
 * The key, in a history entry's state, of the window's `scrollY` when the reader was last there:
 * `navigate` writes it in the entry it leaves, and the stats page keeps it fresh while the reader
 * scrolls, so back and forward can put the reader back.
 */
export const SCROLL_STATE_KEY = "statsScrollY";

/** The place the current entry was left at (`SCROLL_STATE_KEY` in its state), or null for none. */
export function savedScrollPlace(): number | null {
  const state: unknown = window.history.state;
  if (state === null || typeof state !== "object") return null;
  const y = (state as Record<string, unknown>)[SCROLL_STATE_KEY];
  return typeof y === "number" && Number.isFinite(y) ? y : null;
}

/** Writes the window's `scrollY` in the current entry's state (`SCROLL_STATE_KEY`), keeping the rest of it. */
export function saveScrollPlace(): void {
  const state: unknown = window.history.state;
  const kept = state !== null && typeof state === "object" ? state : {};
  window.history.replaceState({ ...kept, [SCROLL_STATE_KEY]: window.scrollY }, "");
}

/** How the page came to its address: a load or reload, `navigate`, or back or forward. */
export type NavigationKind = "load" | "push" | "pop";

/**
 * The kind a document starts with: `"pop"` when the browser brought it back with back or forward
 * from another document (the entry's state kept), else `"load"` (a load, a reload, or no timing).
 */
function startingNavigation(): NavigationKind {
  if (typeof performance === "undefined" || typeof performance.getEntriesByType !== "function") return "load";
  const entry = performance.getEntriesByType("navigation")[0] as { type?: string } | undefined;
  return entry?.type === "back_forward" ? "pop" : "load";
}

let navigation: NavigationKind = startingNavigation();

// Followed from when this module loads, before any component listens, so a page that reads it in
// its own popstate handling reads it right. (The browser tests load this module in Node, where
// there is no window.)
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    navigation = "pop";
  });
}

/** How the page came to its address last: `"load"`, `"push"` (`navigate`) or `"pop"`. */
export function lastNavigation(): NavigationKind {
  return navigation;
}

/** For tests only: the kind back to the document's starting one. */
export function resetNavigationForTests(): void {
  navigation = startingNavigation();
}

/** What `navigate` does with the scroll: `"top"` for a new path (the default), or `"none"`. */
export interface NavigateOptions {
  scroll?: "top" | "none";
}

/**
 * Moves to `pathAndSearch` without a reload: one new history entry (none for the address the
 * page is at), then the scroll back to the top for a new page, unless `options.scroll` is
 * `"none"` (the stats page's section buttons, which scroll the page themselves). A change of the
 * search alone, such as a filter, keeps the scroll position. Before it pushes, it saves the
 * window's `scrollY` in the entry it leaves (`saveScrollPlace`).
 */
export function navigate(pathAndSearch: string, options: NavigateOptions = {}): void {
  const before = window.location.pathname;
  if (pathAndSearch === before + window.location.search) return;
  saveScrollPlace();
  window.history.pushState(null, "", pathAndSearch);
  navigation = "push";
  window.dispatchEvent(new Event(LOCATION_EVENT));
  if ((options.scroll ?? "top") === "top" && window.location.pathname !== before) window.scrollTo(0, 0);
}

let snapshot: { pathname: string; search: string } = { pathname: "", search: "" };

/** The address now, the same object until it changes (as `useSyncExternalStore` needs). */
function currentLocation(): { pathname: string; search: string } {
  const { pathname, search } = window.location;
  if (pathname !== snapshot.pathname || search !== snapshot.search) snapshot = { pathname, search };
  return snapshot;
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  window.addEventListener(LOCATION_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(LOCATION_EVENT, onChange);
  };
}

/** The address's path and search, following `navigate` and the back and forward buttons. */
export function useLocation(): { pathname: string; search: string } {
  return useSyncExternalStore(subscribe, currentLocation);
}

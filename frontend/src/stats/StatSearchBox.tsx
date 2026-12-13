import { Search, X } from "lucide-react";
import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { matchTitle, type TitleMatch } from "./statSearch";
import "./StatSearchBox.css";

/**
 * The stats page's search (#140, Phase 29D): the query every card reads, the registries its groups
 * and sections count their matches in, and the box in the page's bar.
 *
 * `StatsPage` provides the query (normalized, `normalizeQuery`); each `StatCard` reads it to hide
 * itself and mark its title (`useTitleMatch`), and tells every registry it is inside whether it
 * matches. A `StatGroup` and each section hold a registry, which they count to hide themselves
 * and to give the section buttons their counts. Outside the stats page the query is `""`, so
 * nothing hides or marks.
 */

/** The query the cards match their titles with, normalized; `""` for none (every card shows). */
export const StatQueryContext = createContext<string>("");

/** How many of a registry's cards match the query, of how many it holds. */
export interface MatchCount {
  matches: number;
  cards: number;
}

/** Which cards inside a group or a section match the query, by card id. */
export interface MatchRegistry {
  /** Records whether the card `id` matches; tells the subscribers only when that changes. */
  set(id: string, matches: boolean): void;
  /** Forgets the card `id` (unmounted). */
  remove(id: string): void;
  /** Calls `onChange` after each change; returns the unsubscribe. */
  subscribe(onChange: () => void): () => void;
  /** The count now: the same object until a change, as `useSyncExternalStore` needs. */
  snapshot(): MatchCount;
}

/** A new, empty registry. */
export function createMatchRegistry(): MatchRegistry {
  const cards = new Map<string, boolean>();
  const listeners = new Set<() => void>();
  let count: MatchCount = { matches: 0, cards: 0 };
  const changed = (matches: number) => {
    count = { matches, cards: cards.size };
    for (const listener of Array.from(listeners)) listener();
  };
  return {
    set(id, matches) {
      const before = cards.get(id);
      if (before === matches) return;
      cards.set(id, matches);
      changed(count.matches + (matches ? 1 : 0) - (before ? 1 : 0));
    },
    remove(id) {
      const before = cards.get(id);
      if (before === undefined) return;
      cards.delete(id);
      changed(count.matches - (before ? 1 : 0));
    },
    subscribe(onChange) {
      listeners.add(onChange);
      return () => {
        listeners.delete(onChange);
      };
    },
    snapshot: () => count,
  };
}

/** The registries a card is inside, outermost first (its section's, then its group's); none by default. */
export const MatchRegistryContext = createContext<readonly MatchRegistry[]>([]);

/** A registry's count, followed as it changes. */
export function useMatchCount(registry: MatchRegistry): MatchCount {
  return useSyncExternalStore(registry.subscribe, registry.snapshot);
}

/**
 * Puts `registry` at the end of the chain its children's cards report to. The chain is made again
 * only when the outer chain or the registry changes, so a render of the scope draws nothing below.
 */
export function MatchScope({ registry, children }: { registry: MatchRegistry; children: ReactNode }): JSX.Element {
  const outer = useContext(MatchRegistryContext);
  const chain = useMemo(() => [...outer, registry], [outer, registry]);
  return <MatchRegistryContext.Provider value={chain}>{children}</MatchRegistryContext.Provider>;
}

/**
 * A card's match for its title (`matchTitle` with the page's query), told to every registry it is
 * inside before the page paints, and forgotten there when it unmounts; null when it does not match.
 */
export function useTitleMatch(title: string): TitleMatch | null {
  const query = useContext(StatQueryContext);
  const chain = useContext(MatchRegistryContext);
  const id = useId();
  const match = useMemo(() => matchTitle(title, query), [title, query]);
  const matches = match !== null;
  useLayoutEffect(() => {
    for (const registry of chain) registry.set(id, matches);
  }, [chain, id, matches]);
  useLayoutEffect(
    () => () => {
      for (const registry of chain) registry.remove(id);
    },
    [chain, id]
  );
  return match;
}

export interface StatSearchBoxProps {
  /** What the field holds, as typed. */
  value: string;
  /** What the field should hold next: each keystroke, or `""` from the clear button or Escape. */
  onChange: (value: string) => void;
}

/**
 * The stats page's search box: a search field, "Search stats", with Lucide's Search inside it at the
 * left and, while it holds text, a clear button (Lucide's X, "Clear search") at its right, which
 * empties it and puts the focus back in it; Escape in the field empties it too. PLAYERS' search
 * box's look (StatSearchBox.css).
 */
export function StatSearchBox({ value, onChange }: StatSearchBoxProps): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Escape" || value === "") return;
    event.preventDefault();
    onChange("");
  };
  return (
    <div className="stat-search">
      <Search className="stat-search-icon" aria-hidden="true" />
      <input
        ref={field}
        type="search"
        aria-label="Search stats"
        placeholder="Search stats"
        enterKeyHint="search"
        autoComplete="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {value !== "" && (
        <button
          type="button"
          className="stat-search-clear"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            field.current?.focus();
          }}
        >
          <X className="stat-search-clear-icon" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

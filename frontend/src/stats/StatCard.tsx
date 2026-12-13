import { createContext, useContext, useId, type ReactNode } from "react";
import { useTitleMatch } from "./StatSearchBox";
import type { TitleMatch } from "./statSearch";
import "./StatCard.css";

/** What a card says when the filter leaves it no games. */
export const NO_GAMES = "No games yet with these players.";

/** The level of a card's title: 3 under a tab's `h2` sub-headings, 4 where those are `h3`. */
export type TitleLevel = 3 | 4;

/**
 * The level every card's title takes below it, 3 unless a page provides another; a `StatGroup`'s
 * heading takes the level above it. Each heading's look is its class's, whatever its element.
 */
export const TitleLevelContext = createContext<TitleLevel>(3);

/** The element of a heading at `level`: `h4` at 4, `h3` at 3 and `h2` at 2 or below. */
export function headingTag(level: number): "h2" | "h3" | "h4" {
  return level >= 4 ? "h4" : level === 3 ? "h3" : "h2";
}

export interface StatCardProps {
  title: string;
  /** One line in plain words: what the stat counts. */
  definition: string;
  /**
   * In place of the children: `true` says `NO_GAMES`, a string says that string (a card with games
   * but nothing to show says why).
   */
  empty?: boolean | string;
  className?: string;
  children?: ReactNode;
}

/** A title with the part of it that matched the search in a `mark`; the plain title for none. */
function MarkedTitle({ title, match }: { title: string; match: TitleMatch | null }): JSX.Element {
  if (match === null || match.end <= match.start) return <>{title}</>;
  return (
    <>
      {title.slice(0, match.start)}
      <mark className="stat-search-mark">{title.slice(match.start, match.end)}</mark>
      {title.slice(match.end)}
    </>
  );
}

/**
 * One stat in the game's card look: a region named by its title (a heading at
 * `TitleLevelContext`'s level), the definition, then the stat (a table or a chart), or the empty
 * line. Under the stats page's search (`StatQueryContext`, `useTitleMatch`) it is `hidden` when
 * its title does not match, and the part that matched is a `mark`; the heading's text, and so the
 * card's name, stays the title.
 */
export function StatCard({ title, definition, empty, className, children }: StatCardProps): JSX.Element {
  const titleId = useId();
  const Title = headingTag(useContext(TitleLevelContext));
  const match = useTitleMatch(title);
  const emptyLine = empty === true ? NO_GAMES : typeof empty === "string" ? empty : null;
  return (
    <section
      className={`stats-card stat-card${className ? ` ${className}` : ""}`}
      aria-labelledby={titleId}
      hidden={match === null}
    >
      <Title className="stats-card-title" id={titleId}>
        <MarkedTitle title={title} match={match} />
      </Title>
      <p className="stat-card-definition">{definition}</p>
      {emptyLine !== null ? <p className="stat-card-empty">{emptyLine}</p> : children}
    </section>
  );
}

export default StatCard;

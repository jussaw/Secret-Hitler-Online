import { describe, expect, it } from "vitest";
import { hasWildcard, matchTitle, normalizeQuery } from "./statSearch";

/** The whole of `title`, the part a wildcard query marks. */
const whole = (title: string) => ({ start: 0, end: title.length });

describe("statSearch", () => {
  it("matchesEverythingForABlankQuery", () => {
    for (const query of ["", "   ", "\t"]) {
      expect(matchTitle("Average Score", query), JSON.stringify(query)).toEqual({ start: 0, end: 0 });
    }
    expect(normalizeQuery("   ")).toBe("");
  });

  it("findsAPartIgnoringCase", () => {
    expect(matchTitle("Average Score", "score")).toEqual({ start: 8, end: 13 });
    expect(matchTitle("Average Score", "SCORE")).toEqual({ start: 8, end: 13 });
    expect(matchTitle("average score", "Score")).toEqual({ start: 8, end: 13 });
    expect(matchTitle("Average Score", "avg")).toBeNull();
  });

  it("marksTheFirstPlaceItOccurs", () => {
    expect(matchTitle("Win rate as Liberal", "a")).toEqual({ start: 5, end: 6 });
  });

  it("trimsTheQuery", () => {
    expect(normalizeQuery("  rate ")).toBe("rate");
    expect(matchTitle("Win rate", "  rate ")).toEqual({ start: 4, end: 8 });
    // Spaces inside the query are its own.
    expect(matchTitle("Win rate", "win rate")).toEqual({ start: 0, end: 8 });
    expect(matchTitle("Win rate", "win  rate")).toBeNull();
  });

  it("starMatchesAnyRunAndAnchors", () => {
    expect(matchTitle("Score Histogram", "score*")).toEqual(whole("Score Histogram"));
    expect(matchTitle("Average Score", "score*")).toBeNull();
    expect(matchTitle("Closest Rivalry", "*rivalry*")).toEqual(whole("Closest Rivalry"));
    expect(matchTitle("Most Lopsided Rivalry", "*rivalry")).toEqual(whole("Most Lopsided Rivalry"));
    // A run of none.
    expect(matchTitle("Rivalry", "*rivalry*")).toEqual(whole("Rivalry"));
    expect(matchTitle("Rivalry", "riv*alry")).toEqual(whole("Rivalry"));
    // Anchored at both ends.
    expect(matchTitle("Closest Rivalry", "*rival")).toBeNull();
    expect(matchTitle("Closest Rivalry", "rivalry*")).toBeNull();
  });

  it("questionMatchesOneCharacter", () => {
    expect(matchTitle("Tier Showdown", "t?er*")).toEqual(whole("Tier Showdown"));
    expect(matchTitle("Tier Showdown", "t?er")).toBeNull();
    expect(matchTitle("Ter Showdown", "t?er*")).toBeNull();
    expect(matchTitle("Time to vote", "t?me*")).toEqual(whole("Time to vote"));
  });

  it("regexCharactersMatchThemselves", () => {
    expect(matchTitle("Winning vs Losing Score", "winning vs*")).toEqual(whole("Winning vs Losing Score"));
    expect(matchTitle("A.B", "a.b")).toEqual({ start: 0, end: 3 });
    expect(matchTitle("AxB", "a.b")).toBeNull();
    expect(matchTitle("Liberal / Fascist wins", "/")).toEqual({ start: 8, end: 9 });
    expect(matchTitle("Deep cover (president)", "(")).toEqual({ start: 11, end: 12 });
    for (const query of ["(", "[", "+", "\\", ")", "]", "{", "}", "^", "$", "|", "."]) {
      expect(() => matchTitle("Win rate", query), query).not.toThrow();
      expect(matchTitle("Win rate", query), query).toBeNull();
      expect(matchTitle(`a${query}b`, query), query).toEqual({ start: 1, end: 2 });
    }
  });

  it("regexCharactersBesideWildcards", () => {
    expect(matchTitle("Deep cover (president)", "*(president)")).toEqual(whole("Deep cover (president)"));
    expect(matchTitle("Deep cover president", "*(president)")).toBeNull();
    expect(matchTitle("(a", "(*")).toEqual(whole("(a"));
    expect(matchTitle("a(", "(*")).toBeNull();
    expect(matchTitle("A.B c", "a.b*")).toEqual(whole("A.B c"));
    expect(matchTitle("AxB c", "a.b*")).toBeNull();
    for (const query of ["[*", "+?", "\\*", "*)", "*\\", "?{2}", "*^", "$*", "*|*"]) {
      expect(() => matchTitle("Win rate", query), query).not.toThrow();
    }
    expect(matchTitle("[x]", "[*")).toEqual(whole("[x]"));
    expect(matchTitle("a\\b", "*\\*")).toEqual(whole("a\\b"));
    expect(matchTitle("ab", "*|*")).toBeNull();
    expect(matchTitle("a|b", "*|*")).toEqual(whole("a|b"));
  });

  it("blankAndWildcardOnlyQueries", () => {
    for (const title of ["Win rate", "W", ""]) expect(matchTitle(title, "*"), title).toEqual(whole(title));
    expect(matchTitle("Win rate", "  *  ")).toEqual(whole("Win rate"));
    expect(matchTitle("Win rate", "?")).toBeNull();
    expect(matchTitle("W", "?")).toEqual({ start: 0, end: 1 });
    expect(matchTitle("", "?")).toBeNull();
  });

  it("saysWhetherAQueryHasAWildcard", () => {
    expect(hasWildcard("rate")).toBe(false);
    expect(hasWildcard("ra*")).toBe(true);
    expect(hasWildcard("r?te")).toBe(true);
    expect(hasWildcard("")).toBe(false);
  });
});

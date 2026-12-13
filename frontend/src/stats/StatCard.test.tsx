import { act, render, screen, within } from "@testing-library/react";
import { useState, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { headingTag, NO_GAMES, StatCard, TitleLevelContext } from "./StatCard";
import { createMatchRegistry, MatchRegistryContext, StatQueryContext } from "./StatSearchBox";

describe("StatCard", () => {
  it("showsItsTitleDefinitionAndContent", () => {
    render(
      <StatCard title="Win rate" definition="Games won of games played." className="extra">
        <p>the table</p>
      </StatCard>
    );
    const card = screen.getByRole("region", { name: "Win rate" });
    expect(card.tagName).toBe("SECTION");
    expect(card).toHaveClass("stats-card", "stat-card", "extra");
    expect(within(card).getByRole("heading", { level: 3, name: "Win rate" })).toHaveClass("stats-card-title");
    expect(within(card).getByText("Games won of games played.")).toHaveClass("stat-card-definition");
    expect(within(card).getByText("the table")).toBeInTheDocument();
  });

  it("namesTheElementOfEachHeadingLevel", () => {
    expect([1, 2, 3, 4, 5].map(headingTag)).toEqual(["h2", "h2", "h3", "h4", "h4"]);
  });

  it("takesItsTitleLevelFromTheContext", () => {
    render(
      <TitleLevelContext.Provider value={4}>
        <StatCard title="Win rate" definition="Games won of games played." />
      </TitleLevelContext.Provider>
    );
    const card = screen.getByRole("region", { name: "Win rate" });
    expect(within(card).getByRole("heading", { level: 4, name: "Win rate" })).toHaveClass("stats-card-title");
    expect(within(card).queryByRole("heading", { level: 3 })).toBeNull();
  });

  it("anEmptyCardSaysSoInstead", () => {
    render(
      <StatCard title="Win rate" definition="Games won of games played." empty>
        <p>the table</p>
      </StatCard>
    );
    const card = screen.getByRole("region", { name: "Win rate" });
    expect(NO_GAMES).toBe("No games yet with these players.");
    expect(within(card).getByText("No games yet with these players.")).toHaveClass("stat-card-empty");
    expect(within(card).queryByText("the table")).toBeNull();
  });

  it("anEmptyCardCanSayWhy", () => {
    render(
      <StatCard title="Player of the month" definition="The most wins this month." empty="No wins yet this month.">
        <p>the table</p>
      </StatCard>
    );
    const card = screen.getByRole("region", { name: "Player of the month" });
    expect(within(card).getByText("No wins yet this month.")).toBeInTheDocument();
    expect(within(card).queryByText(NO_GAMES)).toBeNull();
    expect(within(card).queryByText("the table")).toBeNull();
  });

  it("anEmptyFalseShowsTheChildren", () => {
    render(
      <StatCard title="Win rate" definition="Games won of games played." empty={false}>
        <p>the table</p>
      </StatCard>
    );
    expect(screen.getByText("the table")).toBeInTheDocument();
    expect(screen.queryByText(NO_GAMES)).toBeNull();
  });

  it("twoCardsKeepTheirOwnNames", () => {
    render(
      <>
        <StatCard title="One" definition="First." />
        <StatCard title="Two" definition="Second." />
      </>
    );
    expect(screen.getAllByRole("region").map((r) => r.getAttribute("aria-labelledby"))).toHaveLength(2);
    expect(screen.getByRole("region", { name: "Two" })).toHaveTextContent("Second.");
  });

  it("marksTheMatchedPart", () => {
    render(
      <StatQueryContext.Provider value="rate">
        <StatCard title="Win rate as Liberal" definition="Games won as a Liberal." />
      </StatQueryContext.Provider>
    );
    const card = screen.getByRole("region", { name: "Win rate as Liberal" });
    const title = within(card).getByRole("heading", { level: 3, name: "Win rate as Liberal" });
    const marks = title.querySelectorAll("mark");
    expect(Array.from(marks, (m) => m.textContent)).toEqual(["rate"]);
    expect(marks[0]).toHaveClass("stat-search-mark");
    expect(title.textContent).toBe("Win rate as Liberal");
    expect(card).not.toHaveAttribute("hidden");
  });

  it("marksAWildcardMatchWhole", () => {
    render(
      <StatQueryContext.Provider value="*liberal">
        <StatCard title="Win rate as Liberal" definition="Games won as a Liberal." />
      </StatQueryContext.Provider>
    );
    const title = screen.getByRole("heading", { name: "Win rate as Liberal" });
    expect(Array.from(title.querySelectorAll("mark"), (m) => m.textContent)).toEqual(["Win rate as Liberal"]);
  });

  it("hidesWhenItDoesNotMatch", () => {
    render(
      <StatQueryContext.Provider value="zzz">
        <StatCard title="Win rate" definition="Games won of games played." />
      </StatQueryContext.Provider>
    );
    expect(screen.queryByRole("region", { name: "Win rate" })).toBeNull();
    // A hidden region has no accessible name: found by its title's text.
    const card = screen.getByText("Win rate").closest("section")!;
    expect(card).toHaveClass("stat-card");
    expect(card).toHaveAttribute("hidden");
    expect(card.querySelector("mark")).toBeNull();
  });

  it("nothingChangesWithoutAQuery", () => {
    render(<StatCard title="Win rate" definition="Games won of games played." />);
    const card = screen.getByRole("region", { name: "Win rate" });
    expect(card).not.toHaveAttribute("hidden");
    expect(card.querySelector("mark")).toBeNull();
    expect(within(card).getByRole("heading").innerHTML).toBe("Win rate");
  });

  it("reportsToEveryRegistryItIsIn", () => {
    const section = createMatchRegistry();
    const group = createMatchRegistry();
    const cards = (query: string) => (
      <StatQueryContext.Provider value={query}>
        <MatchRegistryContext.Provider value={[section, group]}>
          <StatCard title="Win rate" definition="Games won of games played." />
          <StatCard title="Hot hand" definition="Won at least 3 of their last 5." />
        </MatchRegistryContext.Provider>
      </StatQueryContext.Provider>
    );
    const { rerender, unmount } = render(cards(""));
    expect(section.snapshot()).toEqual({ matches: 2, cards: 2 });
    expect(group.snapshot()).toEqual({ matches: 2, cards: 2 });
    rerender(cards("rate"));
    expect(section.snapshot()).toEqual({ matches: 1, cards: 2 });
    expect(group.snapshot()).toEqual({ matches: 1, cards: 2 });
    unmount();
    expect(section.snapshot()).toEqual({ matches: 0, cards: 0 });
    expect(group.snapshot()).toEqual({ matches: 0, cards: 0 });
  });

  it("aKeystrokeDrawsNoTableAgain", () => {
    let draws = 0;
    function Table(): JSX.Element {
      draws += 1;
      return <table />;
    }
    let setQuery!: (query: string) => void;
    function Page({ children }: { children: ReactNode }): JSX.Element {
      const [query, set] = useState("");
      setQuery = set;
      return <StatQueryContext.Provider value={query}>{children}</StatQueryContext.Provider>;
    }
    render(
      <Page>
        <StatCard title="Win rate" definition="Games won of games played.">
          <Table />
        </StatCard>
      </Page>
    );
    expect(draws).toBe(1);
    for (const query of ["r", "ra", "rat"]) act(() => setQuery(query));
    expect(screen.getByRole("heading", { name: "Win rate" }).querySelector("mark")?.textContent).toBe("rat");
    expect(draws, "the card's content drawn once").toBe(1);
  });
});

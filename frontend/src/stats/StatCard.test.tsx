import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { headingTag, NO_GAMES, StatCard, TitleLevelContext } from "./StatCard";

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
});

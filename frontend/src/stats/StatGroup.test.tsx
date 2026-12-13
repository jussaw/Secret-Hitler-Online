import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatCard, TitleLevelContext } from "./StatCard";
import { StatGroup } from "./StatGroup";
import { createMatchRegistry, MatchRegistryContext, StatQueryContext } from "./StatSearchBox";

describe("StatGroup", () => {
  it("aHeadingOneAboveItsCards", () => {
    const { unmount } = render(
      <StatGroup heading="Ratings">
        <StatCard title="Power ranking" definition="Elo ratings." />
        <StatCard title="Rating history" definition="Each rating." />
      </StatGroup>
    );
    const group = screen.getByRole("region", { name: "Ratings" });
    expect(group.tagName).toBe("SECTION");
    expect(within(group).getByRole("heading", { level: 2, name: "Ratings" })).toBeInTheDocument();
    expect(within(group).getAllByRole("region").map((card) => card.querySelector("h3")?.textContent)).toEqual([
      "Power ranking",
      "Rating history",
    ]);
    unmount();

    render(
      <TitleLevelContext.Provider value={4}>
        <StatGroup heading="Ratings">
          <StatCard title="Power ranking" definition="Elo ratings." />
        </StatGroup>
      </TitleLevelContext.Provider>
    );
    const nested = screen.getByRole("region", { name: "Ratings" });
    expect(within(nested).getByRole("heading", { level: 3, name: "Ratings" })).toBeInTheDocument();
    expect(within(nested).getByRole("heading", { level: 4, name: "Power ranking" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  it("aLabelAndNoHeading", () => {
    render(
      <StatGroup label="At a glance">
        <StatCard title="Last game" definition="The most recent counted game." />
      </StatGroup>
    );
    const group = screen.getByRole("region", { name: "At a glance" });
    expect(group).toHaveAttribute("aria-label", "At a glance");
    expect(group).not.toHaveAttribute("aria-labelledby");
    expect(within(group).getAllByRole("heading").map((h) => h.textContent)).toEqual(["Last game"]);
    expect(within(group).getByRole("region", { name: "Last game" })).toBeInTheDocument();
  });

  it("itsClassesGoWhereTheySay", () => {
    render(
      <StatGroup heading="Streaks" className="records-group" headingClassName="records-heading">
        <p>a card</p>
      </StatGroup>
    );
    const group = screen.getByRole("region", { name: "Streaks" });
    expect(group).toHaveClass("records-group");
    expect(group).not.toHaveClass("records-heading");
    const heading = within(group).getByRole("heading", { name: "Streaks" });
    expect(heading).toHaveClass("records-heading");
    expect(heading).not.toHaveClass("records-group");
    expect(group.firstElementChild).toBe(heading);
    expect(within(group).getByText("a card")).toBeInTheDocument();
  });

  it("twoGroupsKeepTheirOwnNames", () => {
    render(
      <>
        <StatGroup heading="Wins">
          <p>one</p>
        </StatGroup>
        <StatGroup heading="Sessions">
          <p>two</p>
        </StatGroup>
      </>
    );
    expect(screen.getByRole("region", { name: "Wins" })).toHaveTextContent("one");
    expect(screen.getByRole("region", { name: "Sessions" })).toHaveTextContent("two");
  });

  it("hidesWithNoMatchLeft", () => {
    const group = (query: string) => (
      <StatQueryContext.Provider value={query}>
        <StatGroup heading="Ratings">
          <StatCard title="Power ranking" definition="Elo ratings." />
          <StatCard title="Rating history" definition="Each rating." />
        </StatGroup>
      </StatQueryContext.Provider>
    );
    const { rerender } = render(group(""));
    // A hidden region has no accessible name: found by its heading's text.
    const region = () => screen.getByText("Ratings").closest("section")!;
    expect(region()).not.toHaveAttribute("hidden");
    rerender(group("zzz"));
    expect(region(), "no card left").toHaveAttribute("hidden");
    expect(screen.queryByRole("heading", { name: "Ratings" }), "its heading hidden with it").toBeNull();
    rerender(group("history"));
    expect(region(), "one card left").not.toHaveAttribute("hidden");
    expect(within(region()).getAllByRole("region").map((card) => card.querySelector("h3")?.textContent)).toEqual([
      "Rating history",
    ]);
    rerender(group(""));
    expect(region(), "no search").not.toHaveAttribute("hidden");
  });

  it("aGroupWithNoTitleHidesToo", () => {
    render(
      <StatQueryContext.Provider value="zzz">
        <StatGroup label="At a glance">
          <StatCard title="Last game" definition="The most recent counted game." />
        </StatGroup>
      </StatQueryContext.Provider>
    );
    expect(screen.queryByRole("region", { name: "At a glance" })).toBeNull();
    expect(document.querySelector('section[aria-label="At a glance"]')).toHaveAttribute("hidden");
  });

  it("registersItsCardsWithTheSectionToo", () => {
    const section = createMatchRegistry();
    const page = (query: string) => (
      <StatQueryContext.Provider value={query}>
        <MatchRegistryContext.Provider value={[section]}>
          <StatGroup heading="Ratings">
            <StatCard title="Power ranking" definition="Elo ratings." />
            <StatCard title="Rating history" definition="Each rating." />
          </StatGroup>
          <StatCard title="Win rate" definition="Games won." />
        </MatchRegistryContext.Provider>
      </StatQueryContext.Provider>
    );
    const { rerender } = render(page(""));
    expect(section.snapshot()).toEqual({ matches: 3, cards: 3 });
    rerender(page("rat"));
    expect(section.snapshot(), "Win rate and Rating history").toEqual({ matches: 2, cards: 3 });
  });
});

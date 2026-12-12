import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatCard, TitleLevelContext } from "./StatCard";
import { StatGroup } from "./StatGroup";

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
});

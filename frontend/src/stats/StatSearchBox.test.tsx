import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { StatSearchBox } from "./StatSearchBox";

/** The box with its value held, as the page holds it, and every change it asks for. */
function Box({ start = "", changes }: { start?: string; changes: string[] }): JSX.Element {
  const [value, setValue] = useState(start);
  return (
    <StatSearchBox
      value={value}
      onChange={(next) => {
        changes.push(next);
        setValue(next);
      }}
    />
  );
}

describe("StatSearchBox", () => {
  it("theBoxIsNamedAndClears", () => {
    const changes: string[] = [];
    render(<Box changes={changes} />);
    const field = screen.getByRole("searchbox", { name: "Search stats" });
    expect(field).toHaveAttribute("type", "search");
    expect(field).toHaveAttribute("placeholder", "Search stats");
    expect(field).toHaveAttribute("autocomplete", "off");
    expect(field).toHaveAttribute("enterkeyhint", "search");
    expect(screen.queryByRole("button", { name: "Clear search" }), "no clear button while empty").toBeNull();

    fireEvent.change(field, { target: { value: "r" } });
    fireEvent.change(field, { target: { value: "ra" } });
    expect(changes).toEqual(["r", "ra"]);
    const clear = screen.getByRole("button", { name: "Clear search" });
    clear.focus();
    fireEvent.click(clear);
    expect(changes[changes.length - 1]).toBe("");
    expect(field).toHaveValue("");
    expect(field, "the focus back in the field").toHaveFocus();
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();

    fireEvent.change(field, { target: { value: "veto" } });
    fireEvent.keyDown(field, { key: "Escape" });
    expect(changes[changes.length - 1]).toBe("");
    expect(field).toHaveValue("");
  });

  it("escapeInAnEmptyFieldAsksForNothing", () => {
    const changes: string[] = [];
    render(<Box changes={changes} />);
    fireEvent.keyDown(screen.getByRole("searchbox", { name: "Search stats" }), { key: "Escape" });
    expect(changes).toEqual([]);
  });
});

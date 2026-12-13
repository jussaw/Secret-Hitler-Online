import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { createMatchRegistry, StatSearchBox } from "./StatSearchBox";

describe("the match registry", () => {
  it("theRegistryCountsItsCards", () => {
    const registry = createMatchRegistry();
    const onChange = vi.fn();
    const stop = registry.subscribe(onChange);
    expect(registry.snapshot()).toEqual({ matches: 0, cards: 0 });
    registry.set("a", true);
    registry.set("b", false);
    registry.set("c", true);
    expect(registry.snapshot()).toEqual({ matches: 2, cards: 3 });
    expect(onChange).toHaveBeenCalledTimes(3);
    registry.set("b", true);
    expect(registry.snapshot()).toEqual({ matches: 3, cards: 3 });
    registry.remove("a");
    expect(registry.snapshot()).toEqual({ matches: 2, cards: 2 });
    registry.set("c", false);
    expect(registry.snapshot()).toEqual({ matches: 1, cards: 2 });
    expect(onChange).toHaveBeenCalledTimes(6);
    stop();
    registry.remove("b");
    expect(registry.snapshot()).toEqual({ matches: 0, cards: 1 });
    expect(onChange, "no call once unsubscribed").toHaveBeenCalledTimes(6);
  });

  it("aRegistrySetToTheSameValueIsSilent", () => {
    const registry = createMatchRegistry();
    registry.set("a", true);
    const onChange = vi.fn();
    registry.subscribe(onChange);
    const before = registry.snapshot();
    registry.set("a", true);
    registry.remove("nobody");
    expect(onChange).not.toHaveBeenCalled();
    expect(registry.snapshot()).toBe(before);
    registry.set("a", false);
    expect(registry.snapshot()).not.toBe(before);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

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

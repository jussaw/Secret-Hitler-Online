import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createMatchRegistry, StatQueryContext, useHiddenBySearch, type MatchRegistry } from "./statMatches";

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

/** Says whether a part holding `registry` hides under `query`. */
function Part({ registry }: { registry: MatchRegistry }): JSX.Element {
  return <p>{useHiddenBySearch(registry) ? "hidden" : "shown"}</p>;
}

describe("useHiddenBySearch", () => {
  it("hidesOnlyUnderASearchWithNoMatch", () => {
    const registry = createMatchRegistry();
    registry.set("a", false);
    const { rerender } = render(
      <StatQueryContext.Provider value="">
        <Part registry={registry} />
      </StatQueryContext.Provider>
    );
    expect(screen.getByText("shown"), "no search").toBeInTheDocument();
    rerender(
      <StatQueryContext.Provider value="rate">
        <Part registry={registry} />
      </StatQueryContext.Provider>
    );
    expect(screen.getByText("hidden"), "a search, no match").toBeInTheDocument();
    act(() => registry.set("b", true));
    expect(screen.getByText("shown"), "a match came").toBeInTheDocument();
  });
});

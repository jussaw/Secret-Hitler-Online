import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PinnedBar } from "./PinnedBar";
import { litSection, SectionNav } from "./SectionNav";
import { renderWithSlot } from "./testPinnedSlot";

const LABELS = ["OVERVIEW", "ROLES & CARDS", "VOTES & POWERS", "RIVALS", "ENDINGS", "ACTIVITY", "RECORDS"];
const PATHS = ["/stats", "/stats/roles", "/stats/votes", "/stats/rivals", "/stats/endings", "/stats/activity", "/stats/records"];

const nav = () => screen.getByRole("navigation", { name: "Stats sections" });
const links = () => within(nav()).getAllByRole("link");

beforeEach(() => {
  history.replaceState(null, "", "/stats");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SectionNav", () => {
  it("sevenLinksCarryingTheFilter", () => {
    render(<SectionNav lit="overview" search="?players=1,3" onPress={() => undefined} />);
    expect(links().map((a) => a.textContent)).toEqual(LABELS);
    expect(links().map((a) => a.getAttribute("href"))).toEqual(PATHS.map((path) => `${path}?players=1,3`));
    for (const a of links()) expect(a).toHaveClass("button-link", "section-link");
  });

  it("noFilterNoSearch", () => {
    render(<SectionNav lit="overview" search="" onPress={() => undefined} />);
    expect(links().map((a) => a.getAttribute("href"))).toEqual(PATHS);
  });

  it("theLitOneIsTheLocation", () => {
    render(<SectionNav lit="roles" search="" onPress={() => undefined} />);
    const lit = links().filter((a) => a.hasAttribute("aria-current"));
    expect(lit.map((a) => [a.textContent, a.getAttribute("aria-current")])).toEqual([["ROLES & CARDS", "location"]]);
    expect(lit[0]).not.toHaveClass("stats-grey");
    for (const a of links().filter((link) => link !== lit[0])) expect(a).toHaveClass("stats-grey");
  });

  it("scrollsOnlyTheRowToTheLitOne", () => {
    // The row scrolls sideways on phones; the page itself never moves for it.
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    let rowScroll = 0;
    // A 300px row of 90px buttons, 100px apart.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.tagName === "NAV") return { left: 0, right: 300 } as DOMRect;
      const left = LABELS.indexOf(this.textContent ?? "") * 100 - rowScroll;
      return { left, right: left + 90 } as DOMRect;
    });
    const press = () => undefined;
    const { rerender } = render(<SectionNav lit="overview" search="" onPress={press} />);
    Object.defineProperty(nav(), "scrollLeft", {
      get: () => rowScroll,
      set: (value: number) => (rowScroll = value),
    });
    rerender(<SectionNav lit="records" search="" onPress={press} />);
    expect(rowScroll, "RECORDS's right edge at the row's").toBe(390);
    rerender(<SectionNav lit="activity" search="" onPress={press} />);
    expect(rowScroll, "ACTIVITY already in view").toBe(390);
    rerender(<SectionNav lit="roles" search="" onPress={press} />);
    expect(rowScroll, "ROLES & CARDS's left edge at the row's").toBe(100);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(scrollTo).not.toHaveBeenCalled();
    delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });

  it("aPlainClickPresses", () => {
    const onPress = vi.fn();
    renderWithSlot(
      <PinnedBar>
        <SectionNav lit="overview" search="?cpu=1" onPress={onPress} />
      </PinnedBar>
    );
    const votes = within(nav()).getByRole("link", { name: "VOTES & POWERS" });
    const allowed = fireEvent.click(votes);
    expect(allowed, "the click's default prevented").toBe(false);
    expect(onPress).toHaveBeenCalledWith("votes");
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(location.pathname + location.search, "the nav itself moves nothing").toBe("/stats");
  });

  it("aModifiedClickIsTheBrowsers", () => {
    const onPress = vi.fn();
    render(<SectionNav lit="overview" search="" onPress={onPress} />);
    const votes = within(nav()).getByRole("link", { name: "VOTES & POWERS" });
    // Whether the page left each click's default alone, read after React's handlers; then the
    // test prevents it, as jsdom cannot open another document.
    const left: boolean[] = [];
    const after = (event: Event) => {
      left.push(!event.defaultPrevented);
      event.preventDefault();
    };
    window.addEventListener("click", after);
    try {
      for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) {
        fireEvent.click(votes, init);
      }
    } finally {
      window.removeEventListener("click", after);
    }
    expect(left).toEqual([true, true, true, true, true]);
    expect(onPress).not.toHaveBeenCalled();
    expect(location.pathname).toBe("/stats");
  });

  it("litSectionFollowsTheRule", () => {
    const tops = [
      { id: "overview" as const, top: -900 },
      { id: "roles" as const, top: -100 },
      { id: "votes" as const, top: 90 },
      { id: "rivals" as const, top: 800 },
    ];
    expect(litSection(tops, 98, false), "the last at or above the bar's bottom edge").toBe("votes");
    expect(litSection(tops, 89, false), "1px over the edge still counts").toBe("votes");
    expect(litSection(tops, 88, false)).toBe("roles");
    const below = tops.map((t) => ({ id: t.id, top: t.top + 1000 }));
    expect(litSection(below, 98, false), "none reached: the first").toBe("overview");
    const atEnd = [...tops.slice(0, 3), { id: "rivals" as const, top: 600 }];
    expect(litSection(atEnd, 98, true), "at the page's end: the last").toBe("rivals");
    expect(litSection([], 98, false), "none shown").toBe("overview");
    expect(litSection([], 98, true), "none shown, at the end").toBe("overview");
  });
});

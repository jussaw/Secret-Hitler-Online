import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearFakeLayout, fakeLayout } from "../game/testPhoneLayout";
import { HOLD_QUIET_MS } from "../pinned/useSlideAway";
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

  it("aPressHoldsTheBarThroughItsWholeScroll", () => {
    // A phone's bar, which slides away as the page scrolls down.
    fakeLayout(true);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: 100 } as DOMRect);
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 700 });
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 5000 });
    const scrollTo = (y: number) => {
      Object.defineProperty(window, "scrollY", { configurable: true, value: y });
      fireEvent.scroll(window);
    };
    try {
      renderWithSlot(
        <PinnedBar>
          <SectionNav lit="overview" search="" onPress={() => undefined} />
        </PinnedBar>
      );
      const hidden = () => document.querySelector(".pinned-bar")!.classList.contains("is-hidden");
      fireEvent.click(within(nav()).getByRole("link", { name: "RECORDS" }));
      for (let y = 40; y <= 600; y += 40) scrollTo(y);
      // A slow device's pause mid-scroll, longer than the bar's own hold.
      act(() => vi.advanceTimersByTime(HOLD_QUIET_MS * 3));
      for (let y = 640; y <= 1200; y += 40) scrollTo(y);
      expect(hidden(), "held through the pause").toBe(false);
      // Once the scroll has ended, the bar slides away again as the reader scrolls on.
      fireEvent(document, new Event("scrollend", { bubbles: true }));
      act(() => vi.advanceTimersByTime(HOLD_QUIET_MS));
      for (let y = 1220; y <= 1300; y += 20) scrollTo(y);
      expect(hidden(), "free after the scroll").toBe(true);
    } finally {
      vi.useRealTimers();
      clearFakeLayout();
      delete (document.documentElement as { scrollHeight?: number }).scrollHeight;
      Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    }
  });

  it("tellsThePageWhenTheLatestPressHasEnded", () => {
    const onPressEnd = vi.fn();
    render(<SectionNav lit="overview" search="" onPress={() => undefined} onPressEnd={onPressEnd} />);
    const scrollEnd = () => fireEvent(document, new Event("scrollend", { bubbles: true }));
    fireEvent.click(within(nav()).getByRole("link", { name: "RIVALS" }));
    // A second press before the first's scroll ends: only its end is told.
    fireEvent.click(within(nav()).getByRole("link", { name: "RECORDS" }));
    expect(onPressEnd).not.toHaveBeenCalled();
    scrollEnd();
    expect(onPressEnd).toHaveBeenCalledTimes(1);
    scrollEnd();
    expect(onPressEnd, "once a press").toHaveBeenCalledTimes(1);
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

  it("showsCountsWhileSearching", () => {
    const { rerender } = render(
      <SectionNav lit="overview" search="" onPress={() => undefined} counts={{ overview: 2, roles: 1, votes: 3, rivals: 0 }} />
    );
    const name = (label: string) => within(nav()).getByRole("link", { name: new RegExp(`^${label} `) });
    expect(name("ROLES & CARDS")).toHaveAccessibleName("ROLES & CARDS 1 match");
    expect(name("VOTES & POWERS")).toHaveAccessibleName("VOTES & POWERS 3 matches");
    expect(name("RIVALS")).toHaveAccessibleName("RIVALS no matches");
    const pill = name("VOTES & POWERS").querySelector(".section-count")!;
    expect(pill.textContent).toBe("3");
    expect(pill).toHaveAttribute("aria-hidden", "true");
    // A section the counts leave out shows none.
    expect(within(nav()).getByRole("link", { name: "ENDINGS" }).querySelector(".section-count")).toBeNull();
    expect(name("OVERVIEW"), "the lit one keeps its face").toHaveAttribute("aria-current", "location");

    rerender(<SectionNav lit="overview" search="" onPress={() => undefined} />);
    expect(links().map((a) => a.textContent)).toEqual(LABELS);
    expect(nav().querySelector(".section-count")).toBeNull();
    for (const a of links()) expect(a).not.toHaveAttribute("aria-disabled");
  });

  it("aDisabledButtonDoesNothing", () => {
    const onPress = vi.fn();
    render(<SectionNav lit="roles" search="" onPress={onPress} counts={{ overview: 2, roles: 0, votes: 1 }} />);
    const roles = within(nav()).getByRole("link", { name: "ROLES & CARDS no matches" });
    expect(roles).toHaveAttribute("aria-disabled", "true");
    expect(roles, "grey, never the orange, lit or not").toHaveClass("stats-grey");
    expect(roles).not.toHaveAttribute("aria-current");
    expect(within(nav()).getByRole("link", { name: "VOTES & POWERS 1 match" })).not.toHaveAttribute("aria-disabled");

    const allowed = [fireEvent.click(roles), fireEvent(roles, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }))];
    expect(allowed, "each one's default prevented").toEqual([false, false]);
    expect(fireEvent.click(roles, { ctrlKey: true }), "a modified click's too").toBe(false);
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

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PHONE_LAYOUT_QUERY } from "../game/phoneLayout";
import { PinnedBar, usePinnedBar } from "./PinnedBar";
import { renderWithSlot } from "./testPinnedSlot";

/** The band's height, and how far the page scrolls. */
const BAND = 100;
const WINDOW = 700;
const PAGE = 5000;

/** Makes the window a phone's (the phone-only query matches) or a desktop's. */
function layout(phone: boolean) {
  window.matchMedia = ((media: string) => ({
    media,
    matches: media === PHONE_LAYOUT_QUERY && phone,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  })) as unknown as typeof window.matchMedia;
}

/** Puts the page at `y`, as a scroll would, and tells the window. */
function scrollTo(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  fireEvent.scroll(window);
}

/** Scrolls down from the top to `to` in steps of 20px. */
function scrollDown(to: number) {
  for (let y = 20; y <= to; y += 20) scrollTo(y);
}

/**
 * Makes `:focus-visible` match the focused element only where `keyboard` says so: jsdom matches it
 * for every focus, while a browser does for a keyboard's and a text field's, never a tap's.
 */
function focusVisible(keyboard: boolean) {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? keyboard && this === document.activeElement : matches.call(this, selector);
  });
}

const band = () => document.querySelector<HTMLElement>(".pinned-bar");
const hidden = () => band()!.classList.contains("is-hidden");

/** A bar child that holds the bar when pressed, as a section button will. */
function HoldButton() {
  const { hold } = usePinnedBar();
  return (
    <button type="button" onClick={hold}>
      Jump
    </button>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: BAND } as DOMRect);
  Object.defineProperty(window, "innerHeight", { configurable: true, value: WINDOW });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: PAGE });
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as { matchMedia?: unknown }).matchMedia;
  delete (document.documentElement as { scrollHeight?: number }).scrollHeight;
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});

describe("PinnedBar", () => {
  it("portalsIntoTheSlot", () => {
    layout(false);
    renderWithSlot(
      <main>
        <PinnedBar>
          <span>the filter</span>
        </PinnedBar>
      </main>
    );
    const child = screen.getByText("the filter");
    expect(child.parentElement).toHaveClass("pinned-bar-inner");
    expect(child.parentElement!.parentElement).toHaveClass("pinned-bar");
    expect(child.parentElement!.parentElement!.parentElement).toHaveClass("stats-bar-slot");
    expect(document.querySelector("main")).toBeEmptyDOMElement();
  });

  it("rendersNothingWithoutASlot", () => {
    layout(false);
    expect(() =>
      render(
        <PinnedBar>
          <span>the filter</span>
        </PinnedBar>
      )
    ).not.toThrow();
    expect(screen.queryByText("the filter")).toBeNull();
    expect(band()).toBeNull();
  });

  it("theSlotHoldsOnlyTheCurrentBar", () => {
    layout(false);
    const { rerender } = renderWithSlot(
      <PinnedBar key="games">
        <span>the games filter</span>
      </PinnedBar>
    );
    rerender(
      <PinnedBar key="players">
        <span>the players search</span>
      </PinnedBar>
    );
    expect(document.querySelectorAll(".pinned-bar")).toHaveLength(1);
    expect(band()).toHaveTextContent(/^the players search$/);
  });

  it("holdReachesTheBar", () => {
    layout(true);
    renderWithSlot(
      <PinnedBar>
        <HoldButton />
      </PinnedBar>
    );
    fireEvent.click(screen.getByRole("button", { name: "Jump" }));
    for (let y = 100; y <= 900; y += 100) {
      act(() => vi.advanceTimersByTime(50));
      scrollTo(y);
      expect(hidden(), `at ${y}`).toBe(false);
    }
  });

  it("aKeyboardFocusKeepsItShown", () => {
    layout(true);
    renderWithSlot(
      <PinnedBar>
        <input type="search" aria-label="Search" />
        <button type="button">Switch</button>
      </PinnedBar>
    );
    // A text field keeps it shown however it was focused (a tap on a phone).
    focusVisible(false);
    act(() => screen.getByRole("searchbox", { name: "Search" }).focus());
    scrollDown(600);
    expect(hidden(), "a text field focused").toBe(false);
    vi.mocked(Element.prototype.matches).mockRestore();

    // A button focused by the keyboard (:focus-visible matches).
    focusVisible(true);
    act(() => screen.getByRole("button", { name: "Switch" }).focus());
    scrollTo(0);
    scrollDown(600);
    expect(hidden(), "a button focused by the keyboard").toBe(false);
  });

  it("aTappedButtonDoesNotKeepItShown", () => {
    layout(true);
    renderWithSlot(
      <PinnedBar>
        <button type="button">Switch</button>
      </PinnedBar>
    );
    // Focused with no :focus-visible, as a tap on Android leaves it.
    focusVisible(false);
    act(() => screen.getByRole("button", { name: "Switch" }).focus());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Switch" }));
    scrollDown(600);
    expect(hidden()).toBe(true);
  });

  it("putsItsClassOnTheBand", () => {
    layout(false);
    renderWithSlot(
      <PinnedBar className="x">
        <span>the filter</span>
      </PinnedBar>
    );
    expect(band()).toHaveClass("pinned-bar", "x");
  });

  it("hidesOnAPhoneScrollDown", () => {
    layout(true);
    const { unmount } = renderWithSlot(
      <PinnedBar>
        <span>the filter</span>
      </PinnedBar>
    );
    scrollDown(300);
    expect(hidden(), "on a phone").toBe(true);
    unmount();

    layout(false);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    renderWithSlot(
      <PinnedBar>
        <span>the filter</span>
      </PinnedBar>
    );
    scrollDown(300);
    expect(hidden(), "on a desktop").toBe(false);
  });
});

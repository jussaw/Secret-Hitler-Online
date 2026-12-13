import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOLD_QUIET_MS } from "../pinned/useSlideAway";
import { followPressScroll, PRESS_SCROLL_WAIT_MS } from "./pressScroll";

const scroll = () => document.dispatchEvent(new Event("scroll", { bubbles: true }));
const scrollEnd = () => document.dispatchEvent(new Event("scrollend", { bubbles: true }));

/** jsdom's window has `onscrollend`, as Chrome's and Firefox's do: taken away for a browser without. */
const SCROLL_END = Object.getOwnPropertyDescriptor(window, "onscrollend");
const withoutScrollEnd = () => delete (window as { onscrollend?: unknown }).onscrollend;

describe("followPressScroll", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    vi.useRealTimers();
    if (SCROLL_END && !("onscrollend" in window)) Object.defineProperty(window, "onscrollend", SCROLL_END);
  });

  it("jsdomHasScrollEnd", () => {
    expect("onscrollend" in window).toBe(true);
  });

  it("withoutScrollEndItEndsOnceStill", () => {
    withoutScrollEnd();
    const onScroll = vi.fn();
    const onEnd = vi.fn();
    followPressScroll(onScroll, onEnd);
    scroll();
    vi.advanceTimersByTime(HOLD_QUIET_MS - 1);
    scroll();
    vi.advanceTimersByTime(HOLD_QUIET_MS - 1);
    expect(onScroll).toHaveBeenCalledTimes(2);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
    scroll();
    expect(onScroll, "nothing after its end").toHaveBeenCalledTimes(2);
  });

  it("withoutScrollEndAPressThatScrollsNothingEndsAsSoon", () => {
    withoutScrollEnd();
    const onEnd = vi.fn();
    followPressScroll(() => undefined, onEnd);
    vi.advanceTimersByTime(HOLD_QUIET_MS);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("withScrollEndAPauseDoesNotEndIt", () => {
    const onScroll = vi.fn();
    const onEnd = vi.fn();
    followPressScroll(onScroll, onEnd);
    scroll();
    // A slow device's pause mid-scroll, longer than the bar's own hold.
    vi.advanceTimersByTime(HOLD_QUIET_MS * 3);
    scroll();
    expect(onScroll).toHaveBeenCalledTimes(2);
    expect(onEnd).not.toHaveBeenCalled();
    scrollEnd();
    expect(onEnd).toHaveBeenCalledTimes(1);
    scrollEnd();
    expect(onEnd, "once").toHaveBeenCalledTimes(1);
  });

  it("withScrollEndItEndsWhenNothingMoves", () => {
    const onEnd = vi.fn();
    followPressScroll(() => undefined, onEnd);
    vi.advanceTimersByTime(PRESS_SCROLL_WAIT_MS - 1);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it("itsScrollComesFirst", () => {
    const order: string[] = [];
    const page = () => order.push("page");
    window.addEventListener("scroll", page, { passive: true });
    try {
      followPressScroll(() => order.push("press"), () => undefined);
      scroll();
      expect(order).toEqual(["press", "page"]);
    } finally {
      window.removeEventListener("scroll", page);
    }
  });

  it("anElementsScrollNeitherMovesNorEndsIt", () => {
    // A phone's row of buttons, scrolled sideways to show the one pressed, as the page scrolls.
    const row = document.createElement("nav");
    document.body.append(row);
    try {
      const onScroll = vi.fn();
      const onEnd = vi.fn();
      followPressScroll(onScroll, onEnd);
      scroll();
      row.dispatchEvent(new Event("scroll"));
      row.dispatchEvent(new Event("scrollend"));
      expect(onScroll, "the window's scroll only").toHaveBeenCalledTimes(1);
      expect(onEnd, "the row's end is not the page's").not.toHaveBeenCalled();
      scrollEnd();
      expect(onEnd).toHaveBeenCalledTimes(1);
    } finally {
      row.remove();
    }
  });

  it("aStopEndsItQuietly", () => {
    const onScroll = vi.fn();
    const onEnd = vi.fn();
    const stop = followPressScroll(onScroll, onEnd);
    stop();
    scroll();
    scrollEnd();
    vi.advanceTimersByTime(PRESS_SCROLL_WAIT_MS);
    expect(onScroll).not.toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });
});

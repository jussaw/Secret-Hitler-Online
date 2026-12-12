import { act, fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { HOLD_QUIET_MS, SLIDE_DOWN_PX, SLIDE_UP_PX, useSlideAway, type SlideAway, type SlideAwayOptions } from "./useSlideAway";

/** The band's height. */
const BAND = 100;
/** The window's height; the page is END plus this tall, so END is as far as it scrolls. */
const WINDOW = 700;
const END = 1000;

/** What the hook gave the band at its last render. */
let latest: SlideAway;

function Band(props: SlideAwayOptions) {
  const ref = useRef<HTMLDivElement>(null);
  latest = useSlideAway(ref, props);
  return <div ref={ref} />;
}

/** Puts the page at `y`, as a scroll would, and tells the window. */
function scrollTo(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
  fireEvent.scroll(window);
}

/** Scrolls from `from` to `to` in steps of `step`, each a scroll event. */
function scrollSteps(from: number, to: number, step: number) {
  const sign = Math.sign(to - from);
  for (let y = from + sign * step; sign > 0 ? y <= to : y >= to; y += sign * step) scrollTo(y);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ height: BAND } as DOMRect);
  Object.defineProperty(window, "innerHeight", { configurable: true, value: WINDOW });
  Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: END + WINDOW });
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (document.documentElement as { scrollHeight?: number }).scrollHeight;
  Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
});

it("staysShownAtTheTop", () => {
  render(<Band enabled />);
  for (const y of [50, 100, BAND + SLIDE_DOWN_PX]) {
    scrollTo(y);
    expect(latest.hidden, `at ${y}`).toBe(false);
  }
});

it("hidesOnceScrolledPastTheBar", () => {
  render(<Band enabled />);
  scrollSteps(0, 300, 20);
  expect(latest.hidden).toBe(true);
});

it("showsOnAScrollUp", () => {
  render(<Band enabled />);
  scrollSteps(0, 300, 20);
  expect(latest.hidden).toBe(true);
  scrollTo(300 - SLIDE_UP_PX);
  expect(latest.hidden).toBe(false);
  scrollTo(400);
  expect(latest.hidden).toBe(true);
  scrollTo(399);
  scrollTo(398);
  expect(latest.hidden, "2px up in all").toBe(true);
});

it("ignoresTheBounce", () => {
  render(<Band enabled />);
  scrollSteps(0, 300, 20);
  expect(latest.hidden).toBe(true);
  // Past the end and back: nothing new.
  scrollTo(END + 20);
  expect(latest.hidden).toBe(true);
  scrollTo(END);
  expect(latest.hidden).toBe(true);
  // Up to the top, past it and back: shown throughout.
  scrollTo(0);
  expect(latest.hidden).toBe(false);
  scrollTo(-30);
  expect(latest.hidden).toBe(false);
  scrollTo(0);
  expect(latest.hidden).toBe(false);
});

it("keepShownHoldsIt", () => {
  const { rerender } = render(<Band enabled keepShown />);
  scrollSteps(0, 400, 20);
  expect(latest.hidden).toBe(false);
  rerender(<Band enabled keepShown={false} />);
  scrollTo(400 + SLIDE_DOWN_PX - 1);
  expect(latest.hidden, "under a new move down of 8").toBe(false);
  scrollTo(400 + SLIDE_DOWN_PX);
  expect(latest.hidden).toBe(true);
  // Kept shown again: shown at once, with no scroll.
  rerender(<Band enabled keepShown />);
  expect(latest.hidden).toBe(false);
});

it("holdKeepsItThroughItsScroll", () => {
  render(<Band enabled />);
  act(() => latest.hold());
  for (let y = 100; y <= 900; y += 100) {
    act(() => vi.advanceTimersByTime(100));
    scrollTo(y);
    expect(latest.hidden, `at ${y}`).toBe(false);
  }
  act(() => vi.advanceTimersByTime(HOLD_QUIET_MS));
  scrollTo(900 + SLIDE_DOWN_PX);
  expect(latest.hidden).toBe(true);
});

it("holdEndsWithNoScrollAtAll", () => {
  render(<Band enabled />);
  scrollTo(400);
  act(() => latest.hold());
  expect(latest.hidden).toBe(false);
  act(() => vi.advanceTimersByTime(HOLD_QUIET_MS));
  scrollTo(400 + SLIDE_DOWN_PX);
  expect(latest.hidden).toBe(true);
});

it("disabledNeverHides", () => {
  render(<Band enabled={false} />);
  scrollSteps(0, 600, 20);
  expect(latest.hidden).toBe(false);
});

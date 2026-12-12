import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { stubResizeObserver } from "../custom-alert/testResizeObserver";
import { PAGE_HEADER_HEIGHT, PINNED_TOP, usePinnedTop } from "./usePinnedTop";

/** Each element's height, by tag: the pinned box and the header in it. */
let heights: Record<string, number>;

beforeEach(() => {
  heights = { DIV: 98, HEADER: 44 };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return { height: heights[this.tagName] ?? 0 } as DOMRect;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const property = (name: string) => document.documentElement.style.getPropertyValue(name);

/** A pinned box holding a header, as the stats pages' `.stats-top` does. */
function PinnedBox() {
  const ref = useRef<HTMLDivElement>(null);
  usePinnedTop(ref);
  return (
    <div ref={ref}>
      <header>SECRET-HITLER</header>
      <div>the bar</div>
    </div>
  );
}

/** A header pinned on its own, as the lobby's and the login page's are. */
function PinnedHeader() {
  const ref = useRef<HTMLElement>(null);
  usePinnedTop(ref);
  return <header ref={ref}>SECRET-HITLER</header>;
}

it("publishesBothHeights", () => {
  stubResizeObserver();
  render(<PinnedBox />);
  expect(property(PINNED_TOP)).toBe("98px");
  expect(property(PAGE_HEADER_HEIGHT)).toBe("44px");
});

it("aHeaderItselfIsBoth", () => {
  stubResizeObserver();
  render(<PinnedHeader />);
  expect(property(PINNED_TOP)).toBe("44px");
  expect(property(PAGE_HEADER_HEIGHT)).toBe("44px");
});

it("followsTheElementsHeight", () => {
  const { resize } = stubResizeObserver();
  const { container } = render(<PinnedBox />);
  heights.DIV = 120;
  resize(container.firstElementChild!);
  expect(property(PINNED_TOP)).toBe("120px");
  heights.HEADER = 77;
  resize(container.querySelector("header")!);
  expect(property(PAGE_HEADER_HEIGHT)).toBe("77px");
});

it("removesBothOnUnmount", () => {
  stubResizeObserver();
  const { unmount } = render(<PinnedBox />);
  unmount();
  expect(property(PINNED_TOP)).toBe("");
  expect(property(PAGE_HEADER_HEIGHT)).toBe("");
});

it("measuresOnceWithoutAnObserver", () => {
  vi.stubGlobal("ResizeObserver", undefined);
  expect(() => render(<PinnedBox />)).not.toThrow();
  expect(property(PINNED_TOP)).toBe("98px");
  expect(property(PAGE_HEADER_HEIGHT)).toBe("44px");
});

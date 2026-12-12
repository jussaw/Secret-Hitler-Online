import { render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RosterPill from "./RosterPill";

const ACCOUNT = {
  id: "111",
  username: "ann.d",
  avatarUrl: "https://cdn.discordapp.com/avatars/111/a1.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

/**
 * A compact row near the bottom of a short window, so its pill opens above it, its top the row's
 * less the gap less its own height: at this top, Firefox's sixtieths flip with that height.
 */
const ROW = { left: 8, top: 202.474997, width: 190, height: 26 };

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

const viewport = (width: number, height: number) => {
  Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: height });
};

beforeEach(() => viewport(412, 260));
afterEach(() => {
  vi.restoreAllMocks();
  delete (document.documentElement as { clientWidth?: number }).clientWidth;
  delete (document.documentElement as { clientHeight?: number }).clientHeight;
});

it("settles where Firefox's layout snaps it, its height changing a hair with its place", () => {
  // Firefox lays out in sixtieths of a pixel, and the pill's height came out a hair taller or
  // shorter by the step its top landed on: placing it again by that height moved it a step, which
  // changed its height back, and the pill measured itself until React gave up.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "LI") return rect(ROW.left, ROW.top, ROW.width, ROW.height);
    const wrapper = this.closest<HTMLElement>(".roster-discord");
    if (!wrapper) return rect(0, 0, 0, 0);
    // Firefox's sixtieths, worked out in single precision as Firefox does.
    const top = Math.fround(parseFloat(wrapper.style.top) || 0);
    const steps = Math.round(Math.fround(top * 60));
    const height = steps % 2 === 0 ? 42.399993896484375 : 42.40000915527344;
    return rect(parseFloat(wrapper.style.left) || 0, steps / 60, 260, height);
  });

  const { container } = render(
    <ul>
      <li>
        <RosterPill account={ACCOUNT} />
      </li>
    </ul>
  );

  const wrapper = container.querySelector<HTMLElement>(".roster-discord")!;
  expect(wrapper.className).toBe("roster-discord is-above");
  expect(parseFloat(wrapper.style.left)).toBe(8);
  expect(parseFloat(wrapper.style.top)).toBeCloseTo(ROW.top - 8 - 42.4, 2);
  expect(wrapper.style.visibility).toBe("");
});

it("keeps clear of the pinned header", () => {
  // A row whose pill, 100px tall, has no room below it in the 260px window, and above it would
  // reach over a pinned header 60px tall: it opens on the side with more room (below: 104px,
  // above: 70px), not over the header. With no header pinned it opens above, as before.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    if (this.tagName === "LI") return rect(8, 130, 190, 26);
    return this.closest(".roster-discord") ? rect(0, 0, 260, 100) : rect(0, 0, 0, 0);
  });
  const pill = (
    <ul>
      <li>
        <RosterPill account={ACCOUNT} />
      </li>
    </ul>
  );

  const unpinned = render(pill);
  expect(unpinned.container.querySelector(".roster-discord")!.className).toBe("roster-discord is-above");
  unpinned.unmount();

  document.documentElement.style.setProperty("--page-header-height", "60px");
  try {
    const { container } = render(pill);
    const wrapper = container.querySelector<HTMLElement>(".roster-discord")!;
    expect(wrapper.className).toBe("roster-discord is-below");
    expect(parseFloat(wrapper.style.top)).toBe(156 + 8);
  } finally {
    document.documentElement.style.removeProperty("--page-header-height");
  }
});

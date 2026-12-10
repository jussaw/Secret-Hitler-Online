import { render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import RosterPill from "./RosterPill";

const ACCOUNT = {
  id: "111",
  username: "ann.d",
  avatarUrl: "https://cdn.discordapp.com/avatars/111/a1.png?size=64",
  defaultAvatarUrl: "https://cdn.discordapp.com/embed/avatars/0.png",
};

/** A roster row in the lobby at 1366x768, as Firefox measured Long Guest 1's. */
const ROW = { left: 8, top: 141.5833282470703, width: 325.5, height: 63.383331298828125 };

const rect = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top }) as DOMRect;

const viewport = (width: number, height: number) => {
  Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: width });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: height });
};

beforeEach(() => viewport(1366, 768));
afterEach(() => {
  vi.restoreAllMocks();
  delete (document.documentElement as { clientWidth?: number }).clientWidth;
  delete (document.documentElement as { clientHeight?: number }).clientHeight;
});

it("settles where Firefox's layout snaps it, its height changing a hair with its place", () => {
  // Firefox lays out in sixtieths of a pixel, and the pill's height came out a hair taller or
  // shorter by the step its top landed on: centring it again moved it a step, which changed its
  // height back, and the pill measured itself until React gave up.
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
  expect(wrapper.className).toBe("roster-discord is-right");
  expect(parseFloat(wrapper.style.left)).toBe(ROW.left + ROW.width + 8);
  expect(parseFloat(wrapper.style.top)).toBeCloseTo(ROW.top + ROW.height / 2 - 42.4 / 2, 2);
  expect(wrapper.style.visibility).toBe("");
});

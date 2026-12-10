import { describe, expect, it } from "vitest";
import { PILL_GAP, PILL_MARGIN, pillBridge, placePill } from "./pillPlacement";

const VIEW = { width: 1600, height: 900 };
const PILL = { width: 200, height: 34 };

/** A row's box from its left, top, width and height. */
const row = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe("placePill", () => {
  it("stands to the right of a desktop row, centred on it, its caret at its middle", () => {
    expect(placePill(row(8, 100, 380, 80), PILL, VIEW, false)).toEqual({
      side: "right",
      left: 388 + PILL_GAP,
      top: 140 - 17,
      caret: 17,
    });
  });

  it("stands to the left where the right has no room, as a tall window's last column has", () => {
    const placement = placePill(row(1300, 100, 292, 50), PILL, VIEW, false);
    expect(placement).toEqual({ side: "left", left: 1300 - PILL_GAP - 200, top: 125 - 17, caret: 17 });
  });

  it("opens below where neither side has room, centred on the row and inside the window", () => {
    const view = { width: 700, height: 900 };
    const placement = placePill(row(360, 10, 332, 50), { width: 360, height: 34 }, view, false);
    expect(placement.side).toBe("below");
    expect(placement.top).toBe(60 + PILL_GAP);
    // Centred on the row's middle (526) it would end at 706, past the window less its margin.
    expect(placement.left).toBe(700 - PILL_MARGIN - 360);
    expect(placement.caret).toBe(526 - 332);
  });

  it("always opens below a phone's compact row, even with room beside it", () => {
    const view = { width: 360, height: 740 };
    const placement = placePill(row(6, 60, 170, 26), { width: 120, height: 44 }, view, true);
    expect(placement).toEqual({ side: "below", left: 91 - 60, top: 86 + PILL_GAP, caret: 60 });
  });

  it("keeps a phone's pill inside the window, its caret still pointing at the row", () => {
    const view = { width: 360, height: 740 };
    const placement = placePill(row(184, 60, 170, 26), { width: 250, height: 44 }, view, true);
    expect(placement.left).toBe(360 - PILL_MARGIN - 250);
    expect(placement.left + placement.caret).toBe(269); // the row's middle
  });

  it("keeps the caret on the pill's straight edge, never on its rounded end", () => {
    const view = { width: 360, height: 740 };
    const placement = placePill(row(6, 60, 40, 26), { width: 250, height: 44 }, view, true);
    expect(placement.left).toBe(PILL_MARGIN);
    expect(placement.caret).toBe(22);
  });

  it("opens above a row with no room below it", () => {
    const view = { width: 360, height: 740 };
    const placement = placePill(row(6, 690, 170, 26), { width: 120, height: 44 }, view, true);
    expect(placement).toEqual({ side: "above", left: 31, top: 690 - PILL_GAP - 44, caret: 60 });
  });

  it("stays inside the window by its margin at the top and bottom", () => {
    expect(placePill(row(8, 0, 380, 40), PILL, VIEW, false).top).toBe(PILL_MARGIN);
    expect(placePill(row(8, 860, 380, 40), PILL, VIEW, false).top).toBe(900 - PILL_MARGIN - 34);
  });

  it("opens below or above a row whose middle is too near the window's edge for a side pill's caret to reach", () => {
    // Beside it, kept inside the window, the pill's middle (25) would be past the row's bottom (10).
    expect(placePill(row(8, -30, 380, 40), PILL, VIEW, false)).toMatchObject({ side: "below", top: 10 + PILL_GAP });
    expect(placePill(row(8, 890, 380, 40), PILL, VIEW, false)).toMatchObject({
      side: "above",
      top: 890 - PILL_GAP - 34,
    });
  });
});

describe("pillBridge", () => {
  const pillBox = (left: number, top: number) => ({ left, top, right: left + PILL.width, bottom: top + PILL.height });

  it("spans the gap beside the row, as tall as the row and the pill together", () => {
    const desk = row(8, 100, 380, 80);
    const right = placePill(desk, PILL, VIEW, false);
    expect(pillBridge(desk, pillBox(right.left, right.top), right.side)).toEqual({
      left: 388,
      right: 388 + PILL_GAP,
      top: 100,
      bottom: 180,
    });
    const last = row(1300, 100, 292, 20); // shorter than the pill
    const left = placePill(last, PILL, VIEW, false);
    expect(pillBridge(last, pillBox(left.left, left.top), left.side)).toEqual({
      left: 1300 - PILL_GAP,
      right: 1300,
      top: 110 - 17,
      bottom: 110 + 17,
    });
  });

  it("spans the gap below or above the row, as wide as the row and the pill together", () => {
    const view = { width: 360, height: 740 };
    const pill = { width: 120, height: 44 };
    const phoneRow = row(6, 60, 170, 26);
    const below = placePill(phoneRow, pill, view, true);
    const box = { left: below.left, top: below.top, right: below.left + 120, bottom: below.top + 44 };
    expect(pillBridge(phoneRow, box, below.side)).toEqual({ left: 6, right: 176, top: 86, bottom: 86 + PILL_GAP });
    const lowRow = row(184, 690, 170, 26);
    const above = placePill(lowRow, { width: 250, height: 44 }, view, true);
    const high = { left: above.left, top: above.top, right: above.left + 250, bottom: above.top + 44 };
    expect(pillBridge(lowRow, high, above.side)).toEqual({ left: 102, right: 354, top: 690 - PILL_GAP, bottom: 690 });
  });
});

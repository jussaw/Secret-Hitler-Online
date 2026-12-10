import { describe, expect, it } from "vitest";
import { PILL_GAP, PILL_MARGIN, pillBridge, placePill } from "./pillPlacement";

const VIEW = { width: 360, height: 740 };

/** A row's box from its left, top, width and height. */
const row = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
});

describe("placePill", () => {
  it("opens below a phone's compact row, centred on it, its caret at the row's middle", () => {
    const placement = placePill(row(6, 60, 170, 26), { width: 120, height: 44 }, VIEW);
    expect(placement).toEqual({ side: "below", left: 91 - 60, top: 86 + PILL_GAP, caret: 60 });
  });

  it("keeps the pill inside the window, its caret still pointing at the row", () => {
    const placement = placePill(row(184, 60, 170, 26), { width: 250, height: 44 }, VIEW);
    expect(placement.left).toBe(360 - PILL_MARGIN - 250);
    expect(placement.left + placement.caret).toBe(269); // the row's middle
  });

  it("keeps the caret on the pill's straight edge, never on its rounded end", () => {
    const placement = placePill(row(6, 60, 40, 26), { width: 250, height: 44 }, VIEW);
    expect(placement.left).toBe(PILL_MARGIN);
    expect(placement.caret).toBe(22);
  });

  it("opens above a row with no room below it", () => {
    const placement = placePill(row(6, 690, 170, 26), { width: 120, height: 44 }, VIEW);
    expect(placement).toEqual({ side: "above", left: 31, top: 690 - PILL_GAP - 44, caret: 60 });
  });
});

describe("pillBridge", () => {
  it("spans the gap below or above the row, as wide as the row and the pill together", () => {
    const pill = { width: 120, height: 44 };
    const phoneRow = row(6, 60, 170, 26);
    const below = placePill(phoneRow, pill, VIEW);
    const box = { left: below.left, top: below.top, right: below.left + 120, bottom: below.top + 44 };
    expect(pillBridge(phoneRow, box, below.side)).toEqual({ left: 6, right: 176, top: 86, bottom: 86 + PILL_GAP });
    const lowRow = row(184, 690, 170, 26);
    const above = placePill(lowRow, { width: 250, height: 44 }, VIEW);
    const high = { left: above.left, top: above.top, right: above.left + 250, bottom: above.top + 44 };
    expect(pillBridge(lowRow, high, above.side)).toEqual({ left: 102, right: 354, top: 690 - PILL_GAP, bottom: 690 });
  });
});

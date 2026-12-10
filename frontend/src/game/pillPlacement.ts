/**
 * Where a roster row's Discord pill (#141) stands: beside the row on desktop and in tall windows,
 * below a phone's compact row, and always inside the window. Pure: the pill's component measures
 * the boxes and asks.
 */

/** The room between the row and the pill, which the caret spans. */
export const PILL_GAP = 8;
/** The least room the pill keeps from the window's edges. */
export const PILL_MARGIN = 8;

/**
 * The game's phone-only query (`GameScreen.css`), the compact rows' layout: the stacked query
 * less the tall windows.
 */
export const PHONE_LAYOUT_QUERY =
  "((max-width: 768px) or (aspect-ratio < 5/4) or (max-height: 500px)) and (not ((min-width: 700px) and (aspect-ratio < 5/4)))";

/** Whether the roster draws the phones' compact rows. */
export const isPhoneLayout = (): boolean =>
  typeof window.matchMedia === "function" && window.matchMedia(PHONE_LAYOUT_QUERY).matches;

export type PillSide = "right" | "left" | "below" | "above";

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface PillPlacement {
  /** Which side of the row the pill stands on; its caret points back at the row. */
  side: PillSide;
  /** The pill's top-left corner in the window, in CSS pixels. */
  left: number;
  top: number;
  /**
   * The caret's middle along the pill's edge that faces the row: from the pill's top for a side,
   * from its left below or above, where it points at the row's middle.
   */
  caret: number;
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(value, most));

/**
 * Places a pill of `pill`'s size by a row with the box `row`, in a window of `view`'s size. Beside
 * the row it stands to the right, centred on the row, or to the left where the right has no room;
 * where neither side has room, and always in the phones' compact rows (`phone`), it opens below the
 * row, or above it with no room below, centred on the row's middle as far as the window allows.
 * It keeps `PILL_MARGIN` from the window's edges, and its caret stays on the straight part of its
 * edge, never on a rounded end. A side pill's caret is its rounded end's middle, so a row whose
 * middle is too near the window's top or bottom for that to reach it gets its pill below or above.
 */
export function placePill(row: Box, pill: Size, view: Size, phone: boolean): PillPlacement {
  const middleY = (row.top + row.bottom) / 2;
  const sideTop = clamp(middleY - pill.height / 2, PILL_MARGIN, view.height - PILL_MARGIN - pill.height);
  const sideCaret = sideTop + pill.height / 2;
  if (!phone && sideCaret >= row.top && sideCaret <= row.bottom) {
    const right = row.right + PILL_GAP;
    if (right + pill.width <= view.width - PILL_MARGIN) {
      return { side: "right", left: right, top: sideTop, caret: pill.height / 2 };
    }
    const left = row.left - PILL_GAP - pill.width;
    if (left >= PILL_MARGIN) {
      return { side: "left", left, top: sideTop, caret: pill.height / 2 };
    }
  }
  const middleX = (row.left + row.right) / 2;
  const left = clamp(middleX - pill.width / 2, PILL_MARGIN, view.width - PILL_MARGIN - pill.width);
  const caret = clamp(middleX - left, pill.height / 2, pill.width - pill.height / 2);
  const below = row.bottom + PILL_GAP;
  if (below + pill.height <= view.height - PILL_MARGIN) {
    return { side: "below", left, top: below, caret };
  }
  return { side: "above", left, top: row.top - PILL_GAP - pill.height, caret };
}

/**
 * The box between a row and its pill, both in the window (`pill` the drawn pill's box, on `side`):
 * the gap from the row's facing edge to the pill's, as long as the row and the pill together. The
 * pill covers it with a part of its own, so a pointer crossing from the row to the pill stays in
 * the row (which holds the pill) and never passes over another row: a tall window's next column
 * is nearer than `PILL_GAP`, and a phone's next row is under the gap below.
 */
export function pillBridge(row: Box, pill: Box, side: PillSide): Box {
  const across = { top: Math.min(row.top, pill.top), bottom: Math.max(row.bottom, pill.bottom) };
  const along = { left: Math.min(row.left, pill.left), right: Math.max(row.right, pill.right) };
  switch (side) {
    case "right":
      return { left: row.right, right: pill.left, ...across };
    case "left":
      return { left: pill.right, right: row.left, ...across };
    case "below":
      return { top: row.bottom, bottom: pill.top, ...along };
    case "above":
      return { top: pill.bottom, bottom: row.top, ...along };
  }
}

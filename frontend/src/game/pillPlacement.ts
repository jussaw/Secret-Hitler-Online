/**
 * Where a roster row's Discord pill (#141) stands on a phone's compact rows: below the row, or
 * above it with no room below, clear of the window's edges and of the pinned header. (Desktops and
 * tall windows show the account in the row itself, under the name: RosterRow.) Pure: the pill's
 * component measures the boxes and asks.
 */

/** The room between the row and the pill, which the caret spans. */
export const PILL_GAP = 8;
/** The least room the pill keeps from the window's edges. */
export const PILL_MARGIN = 8;

export type PillSide = "below" | "above";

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
  /** The caret's middle along the pill's edge that faces the row, from the pill's left. */
  caret: number;
}

const clamp = (value: number, least: number, most: number) => Math.max(least, Math.min(value, most));

/**
 * Places a pill of `pill`'s size by a row with the box `row`, in a window of `view`'s size whose
 * room starts at `roomTop`, the pinned header's bottom (0 for no header): below the row where it
 * fits, else above it where it clears the header by `PILL_MARGIN`, else on the side with more room
 * (below on a tie), where it runs past the window's bottom or, above, goes under the header, which
 * covers it. It is centred on the row's middle as far as the window allows, keeps `PILL_MARGIN`
 * from the window's sides, and its caret points at the row's middle but stays on the straight part
 * of its edge, never on a rounded end.
 */
export function placePill(row: Box, pill: Size, view: Size, roomTop = 0): PillPlacement {
  const middleX = (row.left + row.right) / 2;
  const left = clamp(middleX - pill.width / 2, PILL_MARGIN, view.width - PILL_MARGIN - pill.width);
  const caret = clamp(middleX - left, pill.height / 2, pill.width - pill.height / 2);
  const below = { side: "below" as const, left, top: row.bottom + PILL_GAP, caret };
  const above = { side: "above" as const, left, top: row.top - PILL_GAP - pill.height, caret };
  if (below.top + pill.height <= view.height - PILL_MARGIN) return below;
  if (above.top >= roomTop + PILL_MARGIN) return above;
  return view.height - row.bottom >= row.top - roomTop ? below : above;
}

/**
 * The box between a row and its pill, both in the window (`pill` the drawn pill's box, on `side`):
 * the gap from the row's facing edge to the pill's, as wide as the row and the pill together. The
 * pill covers it with a part of its own, so a mouse crossing from the row to the pill (a short
 * window's compact rows) stays in the row, which holds the pill, and never passes over the next
 * row, which lies under the gap.
 */
export function pillBridge(row: Box, pill: Box, side: PillSide): Box {
  const along = { left: Math.min(row.left, pill.left), right: Math.max(row.right, pill.right) };
  return side === "below" ? { top: row.bottom, bottom: pill.top, ...along } : { top: pill.bottom, bottom: row.top, ...along };
}

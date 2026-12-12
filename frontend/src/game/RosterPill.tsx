import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { DiscordAccount } from "../discord/discord";
import { DiscordPill } from "../discord/DiscordPill";
import { PAGE_HEADER_HEIGHT } from "../pinned/usePinnedTop";
import { pillBridge, placePill, type Box, type PillPlacement } from "./pillPlacement";
import "./RosterPill.css";

/** Where the pill stands, and the bridge over the gap to its row. */
type Place = { at: PillPlacement; bridge: Box };

/**
 * Within half a pixel. Firefox lays out in sixtieths of a pixel, and a pill's height can come out
 * a hair different by the step it lands on: placing it above its row again by that height would
 * move it a step, which changes its height back, so a place that close counts as the same, or the
 * pill would measure itself for ever.
 */
const near = (a: number, b: number) => Math.abs(a - b) < 0.5;
const sameBox = (a: Box, b: Box) =>
  near(a.left, b.left) && near(a.top, b.top) && near(a.right, b.right) && near(a.bottom, b.bottom);
const samePlace = (a: Place | null, b: Place) =>
  a !== null &&
  a.at.side === b.at.side &&
  near(a.at.left, b.at.left) &&
  near(a.at.top, b.at.top) &&
  near(a.at.caret, b.at.caret) &&
  sameBox(a.bridge, b.bridge);

/**
 * A roster row's Discord pill on a phone's compact rows (#141), drawn in the row it belongs to;
 * fixed to the window, so no column or card clips it. It is no link, and screen readers skip it, as
 * the row's name is described with the account (RosterRow). It measures the row and the drawn pill,
 * which is the wrapper's whole box, before each paint, and again when the window scrolls or changes
 * size, and stands where `placePill` says, below or above the row and clear of the pinned header
 * (`--page-header-height`), its caret pointing at the row. A bridge, part of the pill, covers the
 * gap to the row (`pillBridge`), so a mouse on its way to the pill (a short window's compact rows)
 * never leaves the row for another one.
 */
export default function RosterPill({ account }: { account: DiscordAccount }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);

  const measure = useCallback(() => {
    const wrapper = box.current;
    const row = wrapper?.parentElement;
    const drawn = wrapper?.querySelector(".player-discord-pill");
    if (!wrapper || !row || !drawn) return;
    const pill = drawn.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    // The pinned header's bottom, which the pill never opens over (usePinnedTop measures it).
    const header = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(PAGE_HEADER_HEIGHT)) || 0;
    const at = placePill(
      rowBox,
      { width: pill.width, height: pill.height },
      { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
      header
    );
    const placed = { left: at.left, top: at.top, right: at.left + pill.width, bottom: at.top + pill.height };
    const next = { at, bridge: pillBridge(rowBox, placed, at.side) };
    setPlace((shown) => (samePlace(shown, next) ? shown : next));
  }, []);

  // Every render, as a vote bubble or a new layout can move the row; equal places draw nothing new.
  useLayoutEffect(measure);

  useLayoutEffect(() => {
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, { capture: true, passive: true });
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, { capture: true });
    };
  }, [measure]);

  const style = {
    left: place?.at.left ?? 0,
    top: place?.at.top ?? 0,
    visibility: place ? undefined : "hidden",
    "--caret": `${place?.at.caret ?? 0}px`,
  } as CSSProperties;
  return (
    <div ref={box} className={"roster-discord is-" + (place?.at.side ?? "below")} style={style} aria-hidden="true">
      {place && (
        <span
          className="roster-discord-bridge"
          style={{
            left: place.bridge.left,
            top: place.bridge.top,
            width: place.bridge.right - place.bridge.left,
            height: place.bridge.bottom - place.bridge.top,
          }}
        />
      )}
      <DiscordPill account={account} link={false}>
        <span className="roster-discord-caret" />
      </DiscordPill>
    </div>
  );
}

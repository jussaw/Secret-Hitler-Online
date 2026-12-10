import { useCallback, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { DiscordAccount } from "../discord/discord";
import { DiscordPill } from "../discord/DiscordPill";
import { isPhoneLayout, pillBridge, placePill, type Box, type PillPlacement } from "./pillPlacement";
import "./RosterPill.css";

/** Where the pill stands, its wrapper's corner, and the bridge over the gap to its row. */
type Place = { at: PillPlacement; left: number; top: number; bridge: Box };

/**
 * Within half a pixel. Firefox lays out in sixtieths of a pixel, and a pill's height can come out
 * a hair different by the step it lands on: centring it again by that height would move it a step,
 * which changes its height back, so a place that close counts as the same, or the pill would
 * measure itself for ever.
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
  near(a.left, b.left) &&
  near(a.top, b.top) &&
  sameBox(a.bridge, b.bridge);

/**
 * A roster row's Discord pill (#141), drawn in the row it belongs to, after its name, so the
 * name's Tab reaches the link next; fixed to the window, so no column or card clips it. It measures
 * the row and the drawn pill before each paint, and again when the window scrolls or changes size,
 * and stands where `placePill` says, its caret pointing at the row. A bridge, part of the pill,
 * covers the gap to the row (`pillBridge`), so the pointer on its way to the pill never leaves the
 * row for another one.
 */
export default function RosterPill({ account }: { account: DiscordAccount }) {
  const box = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<Place | null>(null);

  const measure = useCallback(() => {
    const wrapper = box.current;
    const row = wrapper?.parentElement;
    const drawn = wrapper?.querySelector(".player-discord-pill");
    if (!wrapper || !row || !drawn) return;
    const outer = wrapper.getBoundingClientRect();
    const pill = drawn.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const at = placePill(
      rowBox,
      { width: pill.width, height: pill.height },
      { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight },
      isPhoneLayout()
    );
    // The link around the drawn pill is a 44px target in the stacked query: place the drawn pill.
    const left = at.left - (pill.left - outer.left);
    const top = at.top - (pill.top - outer.top);
    const placed = { left: at.left, top: at.top, right: at.left + pill.width, bottom: at.top + pill.height };
    const next = { at, left, top, bridge: pillBridge(rowBox, placed, at.side) };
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
    left: place?.left ?? 0,
    top: place?.top ?? 0,
    visibility: place ? undefined : "hidden",
    "--caret": `${place?.at.caret ?? 0}px`,
  } as CSSProperties;
  return (
    <div ref={box} className={"roster-discord is-" + (place?.at.side ?? "right")} style={style}>
      {place && (
        <span
          className="roster-discord-bridge"
          aria-hidden="true"
          style={{
            left: place.bridge.left,
            top: place.bridge.top,
            width: place.bridge.right - place.bridge.left,
            height: place.bridge.bottom - place.bridge.top,
          }}
        />
      )}
      <DiscordPill account={account}>
        <span className="roster-discord-caret" aria-hidden="true" />
      </DiscordPill>
    </div>
  );
}

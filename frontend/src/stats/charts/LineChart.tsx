import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { compareNames } from "../counting";
import { formatRating, wholeRating } from "../numbers";
import { niceTicks } from "./axis";
import { ChartFocus, stepTo } from "./ChartFocus";
import { ChartFrame, nearest, px, YAxis } from "./chartParts";
import { LABEL_CHAR_PX, LABEL_GAP_PX } from "./labelStep";
import { useChartWidth } from "./useChartWidth";
import "./LineChart.css";

/** A point of a line; `dashed` draws the segment that ends at it dashed (a provisional rating). */
export interface LinePoint {
  x: number;
  y: number;
  dashed?: boolean;
}

export interface LineSeries {
  key: string;
  label: string;
  points: LinePoint[];
}

/** Ten line colours that read on the dark card, the office orange first. */
export const SERIES_COLORS = [
  "#f08a5d",
  "#5a9ba6",
  "#e8604a",
  "#f6b53f",
  "#8cc084",
  "#c3a6e0",
  "#7abcca",
  "#e889b5",
  "#d9d4c7",
  "#b8a07a",
];

/** Room round the plot, in px: the y axis's labels at the left. */
export const LINE_PADDING = { top: 8, right: 8, bottom: 8, left: 40 };
/** The row of days under the plot, when the chart has one, in px. */
export const DAY_ROOM = 16;
/** A line within this many px of the pointer, at the crosshair's game, stands out… */
export const STAND_OUT_PX = 20;
/** …and the other lines fade to this. */
export const FADED = 0.25;
/** The tooltip's gap from the crosshair, in px. */
export const TOOLTIP_GAP = 10;
/**
 * The tooltip's widest (charts.css' `.chart-tooltip` max-width): beside the crosshair, room this
 * wide holds it whole.
 */
const TOOLTIP_MAX = 240;
/**
 * A tooltip row's height (charts.css' 13px text at a line height of 1.35), and the rest of the
 * tooltip: its padding, four lines of title and the gap above the rows. The chart is at least
 * tall enough for a tooltip with a row per line from the plot's top, so every player's fits.
 */
export const TOOLTIP_ROW_PX = 18;
export const TOOLTIP_CHROME_PX = 88;

/**
 * The image's height for `lines` lines: `height`, or more where a tooltip of that many rows would
 * not fit under the plot's top.
 */
export function lineChartHeight(height: number, lines: number): number {
  return Math.max(height, LINE_PADDING.top + TOOLTIP_CHROME_PX + TOOLTIP_ROW_PX * lines);
}

/** Two lines in the legend's and the tooltip's order of names: A to Z, then by key. */
function byName(a: { key: string; label: string }, b: { key: string; label: string }): number {
  return compareNames(a.label, b.label) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

export interface LineGeometry {
  xScale: (x: number) => number;
  yScale: (y: number) => number;
  yTicks: number[];
  /** Every x of any series, ascending: the games the crosshair stops at. */
  xs: number[];
  /** The plot's edges, in px. */
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** Each series' runs of solid or dashed segments. */
  paths: { key: string; d: string; dashed: boolean }[];
  /** Every point, in px. */
  points: { key: string; index: number; x: number; y: number }[];
}

export interface GeometryOptions {
  /** A y the y axis always reaches (the rating every player starts from). */
  baseline?: number;
  /** Whether a row of days goes under the plot (`DAY_ROOM`). */
  days?: boolean;
}

/**
 * Where everything goes in a `width` by `height` chart: x across the plot (every x the same puts
 * the points in its middle), y up it to `niceTicks`' range of the values and the baseline, and
 * each series as runs of segments, a segment dashed when its later point is.
 */
export function lineChartGeometry(
  series: LineSeries[],
  width: number,
  height: number,
  options: GeometryOptions = {}
): LineGeometry {
  const left = LINE_PADDING.left;
  const right = width - LINE_PADDING.right;
  const top = LINE_PADDING.top;
  const bottom = height - LINE_PADDING.bottom - (options.days ? DAY_ROOM : 0);
  const edges = { left, right, top, bottom };
  const all = series.reduce<LinePoint[]>((out, s) => out.concat(s.points), []);
  if (all.length === 0) {
    const middle = (top + bottom) / 2;
    return { xScale: () => (left + right) / 2, yScale: () => middle, yTicks: [], xs: [], ...edges, paths: [], points: [] };
  }
  const xs = Array.from(new Set(all.map((p) => p.x))).sort((a, b) => a - b);
  const ys = all.map((p) => p.y);
  if (options.baseline !== undefined) ys.push(options.baseline);
  const xMin = xs[0];
  const xMax = xs[xs.length - 1];
  const yTicks = niceTicks(Math.min(...ys), Math.max(...ys));
  const yLow = yTicks[0];
  const yHigh = yTicks[yTicks.length - 1];
  const xScale = (x: number) => (xMax === xMin ? (left + right) / 2 : left + ((x - xMin) / (xMax - xMin)) * (right - left));
  const yScale = (y: number) => bottom - ((y - yLow) / (yHigh - yLow)) * (bottom - top);

  const paths: LineGeometry["paths"] = [];
  const points: LineGeometry["points"] = [];
  for (const s of series) {
    s.points.forEach((p, index) => points.push({ key: s.key, index, x: xScale(p.x), y: yScale(p.y) }));
    let run: LinePoint[] = [];
    let dashed = false;
    const flush = () => {
      if (run.length > 1) {
        const d = run.map((p, i) => `${i === 0 ? "M" : "L"}${px(xScale(p.x))} ${px(yScale(p.y))}`).join(" ");
        paths.push({ key: s.key, d, dashed });
      }
    };
    s.points.forEach((p, i) => {
      if (i === 0) {
        run = [p];
        return;
      }
      const segmentDashed = p.dashed === true;
      if (run.length > 1 && segmentDashed !== dashed) {
        flush();
        run = [s.points[i - 1]];
      }
      dashed = segmentDashed;
      run.push(p);
    });
    flush();
  }
  return { xScale, yScale, yTicks, xs, ...edges, paths, points };
}

/** A day under the plot: its game's x, its words, where it stands in px and how it is anchored there. */
export interface DayLabel {
  x: number;
  text: string;
  at: number;
  anchor: "start" | "middle" | "end";
}

/**
 * The days under the plot: those of the first, middle and last games that have one (`day` gives
 * null for a point that is no game, the player page's start). Each is anchored to stay inside the
 * plot: at its left edge from its start, at its right edge from its end, centred elsewhere. The
 * middle one is left out where it would come within `LABEL_GAP_PX` of another (as `LABEL_CHAR_PX`
 * a character guesses), and the first where it would run into the last.
 */
export function dayLabels(geometry: LineGeometry, day: (x: number) => string | null): DayLabel[] {
  const dated = geometry.xs.filter((x) => day(x) !== null);
  if (dated.length === 0) return [];
  const label = (x: number): DayLabel => {
    const at = geometry.xScale(x);
    const anchor = at <= geometry.left + 0.5 ? "start" : at >= geometry.right - 0.5 ? "end" : "middle";
    return { x, text: day(x)!, at, anchor };
  };
  const span = (l: DayLabel): [number, number] => {
    const width = LABEL_CHAR_PX * l.text.length;
    if (l.anchor === "start") return [l.at, l.at + width];
    if (l.anchor === "end") return [l.at - width, l.at];
    return [l.at - width / 2, l.at + width / 2];
  };
  const clash = (a: DayLabel, b: DayLabel) => {
    const [aFrom, aTo] = span(a);
    const [bFrom, bTo] = span(b);
    return aFrom < bTo + LABEL_GAP_PX && bFrom < aTo + LABEL_GAP_PX;
  };
  const first = label(dated[0]);
  const last = label(dated[dated.length - 1]);
  const middle = label(dated[Math.floor((dated.length - 1) / 2)]);
  if (first.x === last.x) return [first];
  const out = !clash(first, last) ? [first] : [];
  if (middle.x !== first.x && middle.x !== last.x && out.length > 0 && !clash(first, middle) && !clash(middle, last)) {
    out.push(middle);
  }
  out.push(last);
  return out;
}

/** The words a screen reader reads: "<label>: from <first> to <last>, highest <max>." per series. */
export function describeLines(series: LineSeries[], formatY: (y: number) => string): string {
  return series
    .filter((s) => s.points.length > 0)
    .map((s) => {
      const first = s.points[0].y;
      const last = s.points[s.points.length - 1].y;
      const highest = Math.max(...s.points.map((p) => p.y));
      return `${s.label}: from ${formatY(first)} to ${formatY(last)}, highest ${formatY(highest)}.`;
    })
    .join(" ");
}

export interface LineChartProps {
  /** Ratings over games: each series' points at the x of a game. */
  series: LineSeries[];
  /** The chart's name for screen readers. */
  label: string;
  /** A colour per series key; `SERIES_COLORS` in order otherwise. */
  colors?: Record<string, string>;
  /** The game at `x`, as the crosshair's tooltip names it: its start and result. */
  title: (x: number) => string;
  /** The day under the plot of the game at `x`, null for a point that is no game; no days without it. */
  day?: (x: number) => string | null;
  /** A dashed line at this rating, which the y axis always reaches: 1500, every player's start. */
  baseline?: number;
  /** A button per line that hides it or brings it back; false for one line the card names. */
  legend?: boolean;
  /** The image's least height, the days included, in px: taller where its tooltip needs it (`lineChartHeight`). */
  height?: number;
}

/** A line's rating at the crosshair's game, as the tooltip and the screen reader give it. */
interface Row {
  key: string;
  label: string;
  y: number;
}

/**
 * The stats' line chart, made for ratings (it writes each as `formatRating` does): ratings over
 * games, sized from its card's width, each line in its colour and dashed where its points say. A
 * hover (mouse or pen) or a tap puts a crosshair on the nearest game by x alone, with a dot on
 * every shown line there and a tooltip of the game and each shown line's rating, highest first; a
 * sideways drag on a phone slides it along (a vertical one scrolls the page), and a tap outside
 * the chart or a mouse leaving it clears it. The line nearest the pointer at that game, within
 * `STAND_OUT_PX`, stands out and the others fade. The box around the image (`ChartFocus`) takes
 * the keyboard's focus: ← and → move the crosshair a game, Home and End to the first and last,
 * Escape clears it (on the legend too), and a screen reader hears each game's ratings; the focus
 * leaving the chart and its legend clears it. The legend's buttons, A to Z, hide a line or bring
 * it back (the chart's own state: no number and no axis changes), and a name hovered or focused
 * from the keyboard makes its line stand out. The image grows to hold a tooltip of every line,
 * and the tooltip moves up where it would still run past the image's foot.
 */
export function LineChart({
  series,
  label,
  colors,
  title,
  day,
  baseline,
  legend = true,
  height: least = 236,
}: LineChartProps): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const width = useChartWidth(box);
  const height = lineChartHeight(least, series.length);
  /** The x the crosshair was put on, which a filter may have taken away. */
  const [pickedX, setPickedX] = useState<number | null>(null);
  /**
   * The tooltip as drawn: the least width that keeps each of its rows on one line (`need`, 0 for
   * none measured), so it stands beside the crosshair where that fits, and its height, so it moves
   * up to end inside the image.
   */
  const [tipSize, setTipSize] = useState({ need: 0, height: 0 });
  const [pointerKey, setPointerKey] = useState<string | null>(null);
  const [legendHover, setLegendHover] = useState<string | null>(null);
  const [legendFocus, setLegendFocus] = useState<string | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const days = day !== undefined;
  const geometry = useMemo(
    () => lineChartGeometry(series, width, height, { baseline, days }),
    [series, width, height, baseline, days]
  );
  /** Each series' points by x. */
  const byX = useMemo(() => new Map(series.map((s) => [s.key, new Map(s.points.map((p) => [p.x, p]))])), [series]);
  const colorOf = (key: string) => {
    const index = series.findIndex((s) => s.key === key);
    return colors?.[key] ?? SERIES_COLORS[(index < 0 ? 0 : index) % SERIES_COLORS.length];
  };

  const shown = series.filter((s) => !hidden.has(s.key));
  /** The game the crosshair is on, null for none. */
  const crosshairX = pickedX !== null && geometry.xs.includes(pickedX) ? pickedX : null;
  const standOut = [legendHover, legendFocus, pointerKey].find((key) => key !== null && shown.some((s) => s.key === key)) ?? null;
  /** The shown lines' ratings at the game at `x`, highest first by the rating shown, then by name. */
  const rowsAt = (x: number): Row[] =>
    shown
      .flatMap((s) => {
        const point = byX.get(s.key)?.get(x);
        return point ? [{ key: s.key, label: s.label, y: point.y }] : [];
      })
      .sort((a, b) => wholeRating(b.y) - wholeRating(a.y) || byName(a, b));
  const rows = crosshairX === null ? [] : rowsAt(crosshairX);

  const clear = () => {
    setPickedX(null);
    setPointerKey(null);
  };

  // A press anywhere outside the chart and its legend clears the crosshair.
  useEffect(() => {
    if (crosshairX === null) return;
    const away = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || !root.current?.contains(event.target)) clear();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [crosshairX]);

  // The tooltip's size as drawn, read before the browser paints, so it is placed by it at once.
  // A row's parts never wrap or shrink (LineChart.css), so its least width is theirs, however wide
  // the tooltip stands.
  useLayoutEffect(() => {
    const drawn = tip.current;
    let widest = 0;
    drawn?.querySelectorAll<HTMLElement>(".line-chart-row").forEach((row) => {
      const parts = Array.from(row.children, (part) => (part as HTMLElement).offsetWidth);
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      widest = Math.max(widest, parts.reduce((sum, part) => sum + part, 0) + gap * (parts.length - 1));
    });
    const box = drawn ? getComputedStyle(drawn) : null;
    const padding = box ? (parseFloat(box.paddingLeft) || 0) + (parseFloat(box.paddingRight) || 0) : 0;
    const need = widest > 0 ? Math.ceil(widest + padding) : 0;
    const height = drawn?.offsetHeight ?? 0;
    if (need !== tipSize.need || height !== tipSize.height) setTipSize({ need, height });
  });

  const onPoint = (pointer: { x: number; y: number }) => {
    const x = nearest(geometry.xs, (value) => Math.abs(geometry.xScale(value) - pointer.x));
    if (x === null) return;
    setPickedX(x);
    const near = nearest(rowsAt(x), (row) => Math.abs(geometry.yScale(row.y) - pointer.y));
    setPointerKey(near && Math.abs(geometry.yScale(near.y) - pointer.y) <= STAND_OUT_PX ? near.key : null);
  };

  // The arrows, Home and End on the chart's box move the crosshair a game.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const next = stepTo(event.key, crosshairX === null ? null : geometry.xs.indexOf(crosshairX), geometry.xs.length);
    if (next === null) return;
    event.preventDefault();
    setPickedX(geometry.xs[next]);
    setPointerKey(null);
  };

  // Escape, on the chart's box or a legend button, clears the crosshair.
  const onEscape = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || crosshairX === null) return;
    event.preventDefault();
    clear();
  };

  // The focus going from the chart or its legend to another part of the page clears the
  // crosshair; between them, or nowhere (a press the browser gives no focus), it stays.
  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    const next = event.relatedTarget;
    if (next instanceof Node && !root.current?.contains(next)) clear();
  };

  const toggle = (key: string) =>
    setHidden((was) => {
      const next = new Set(was);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  // The standing-out line drawn last, over the others.
  const drawOrder = [...shown.filter((s) => s.key !== standOut), ...shown.filter((s) => s.key === standOut)];
  const cx = crosshairX === null ? 0 : geometry.xScale(crosshairX);
  const status =
    crosshairX === null
      ? ""
      : `${title(crosshairX)}${rows.length > 0 ? `: ${rows.map((r) => `${r.label} ${formatRating(r.y)}`).join(", ")}` : ""}.`;

  let tooltip: JSX.Element | null = null;
  if (crosshairX !== null) {
    // Beside the crosshair, so it covers none of its dots: on its right where it fits there whole,
    // else on its left; else on the roomier side, as wide as the room there, where that keeps
    // every row on one line (its title wraps more). Where neither side has that room (a narrow
    // chart, near its middle), it slides along with the crosshair's share of the plot instead, as
    // the other charts' tooltips do. Either way it never leaves the chart. From the plot's top, it
    // moves up as far as it must to end inside the image.
    const roomRight = width - cx - TOOLTIP_GAP;
    const roomLeft = cx - TOOLTIP_GAP;
    const least = tipSize.need || TOOLTIP_MAX;
    const right = roomRight >= TOOLTIP_MAX || (roomLeft < TOOLTIP_MAX && roomRight >= roomLeft);
    const room = right ? roomRight : roomLeft;
    const place: CSSProperties = { top: `${px(Math.max(0, Math.min(geometry.top, height - tipSize.height)))}px` };
    if (room >= least) {
      place.left = `${px(right ? cx + TOOLTIP_GAP : cx - TOOLTIP_GAP)}px`;
      if (!right) place.transform = "translateX(-100%)";
      if (room < TOOLTIP_MAX) place.maxWidth = `${px(room)}px`;
    } else {
      const plot = geometry.right - geometry.left;
      const share = px(Math.min(100, Math.max(0, plot > 0 ? ((cx - geometry.left) / plot) * 100 : 50)));
      place.left = `${share}%`;
      place.transform = `translateX(-${share}%)`;
    }
    tooltip = (
      // The status line says the same to a screen reader.
      <div className="chart-tooltip line-chart-tooltip" ref={tip} style={place} aria-hidden="true">
        <div className="line-chart-tooltip-title">{title(crosshairX)}</div>
        {rows.length > 0 && (
          <ul className="line-chart-rows">
            {rows.map((row) => (
              <li key={row.key} className={row.key === standOut ? "line-chart-row is-strong" : "line-chart-row"}>
                <span className="chart-swatch" style={{ backgroundColor: colorOf(row.key) }} />
                <span className="line-chart-row-name">{row.label}</span>
                <span className="line-chart-row-value">{formatRating(row.y)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="line-chart" ref={root} onKeyDown={onEscape} onBlur={onBlur}>
      <ChartFocus className="line-chart-focus" label={label} status={status} onKeyDown={onKeyDown}>
        <ChartFrame
          className="line-chart-frame"
          boxRef={box}
          label={label}
          description={describeLines(series, formatRating)}
          width={width}
          height={height}
          onPoint={onPoint}
          onLeave={clear}
          touchDrag
        >
          <YAxis ticks={geometry.yTicks} y={geometry.yScale} left={geometry.left} right={geometry.right} format={formatRating} />
          {baseline !== undefined && geometry.xs.length > 0 && (
            <line
              className="chart-baseline"
              x1={geometry.left}
              x2={geometry.right}
              y1={px(geometry.yScale(baseline))}
              y2={px(geometry.yScale(baseline))}
            />
          )}
          {day &&
            dayLabels(geometry, day).map((d) => (
              <text
                key={d.x}
                className="chart-axis-text chart-day"
                x={px(d.at)}
                y={geometry.bottom + LINE_PADDING.bottom + DAY_ROOM / 2}
                textAnchor={d.anchor}
                dominantBaseline="middle"
              >
                {d.text}
              </text>
            ))}
          {drawOrder.map((s) => (
            <g
              key={s.key}
              className="chart-series"
              data-series={s.key}
              opacity={standOut === null || standOut === s.key ? undefined : FADED}
            >
              {geometry.paths
                .filter((path) => path.key === s.key)
                .map((path, i) => (
                  <path
                    key={i}
                    className={path.dashed ? "chart-line is-dashed" : "chart-line"}
                    d={path.d}
                    stroke={colorOf(s.key)}
                  />
                ))}
              {s.points.length === 1 && (
                <circle
                  className="chart-dot"
                  cx={px(geometry.xScale(s.points[0].x))}
                  cy={px(geometry.yScale(s.points[0].y))}
                  r={3.5}
                  fill={colorOf(s.key)}
                />
              )}
            </g>
          ))}
          {crosshairX !== null && (
            <g className="chart-crosshair-group">
              <line className="chart-crosshair" x1={px(cx)} x2={px(cx)} y1={geometry.top} y2={geometry.bottom} />
              {drawOrder.map((s) => {
                const point = byX.get(s.key)?.get(crosshairX);
                if (!point) return null;
                return (
                  <circle
                    key={s.key}
                    className="chart-marker"
                    data-series={s.key}
                    cx={px(cx)}
                    cy={px(geometry.yScale(point.y))}
                    r={s.key === standOut ? 5 : 3.5}
                    fill={colorOf(s.key)}
                  />
                );
              })}
            </g>
          )}
        </ChartFrame>
        {tooltip}
      </ChartFocus>
      {legend && series.length > 0 && (
        <ul className="chart-legend line-chart-legend" aria-label={`${label} legend`}>
          {[...series]
            .sort(byName)
            .map((s) => {
              const off = hidden.has(s.key);
              return (
                <li key={s.key}>
                  <button
                    type="button"
                    className={off ? "line-chart-toggle is-hidden" : "line-chart-toggle"}
                    aria-pressed={!off}
                    onClick={() => toggle(s.key)}
                    onPointerEnter={(event) => {
                      if (event.pointerType !== "touch") setLegendHover(s.key);
                    }}
                    onPointerLeave={(event) => {
                      if (event.pointerType !== "touch") setLegendHover(null);
                    }}
                    onFocus={(event) => {
                      // From the keyboard only: a click or a tap focuses the button too, and its
                      // line would go on standing out after the pointer had left.
                      if (event.currentTarget.matches(":focus-visible")) setLegendFocus(s.key);
                    }}
                    onBlur={() => setLegendFocus(null)}
                  >
                    <span className="chart-swatch" style={{ backgroundColor: colorOf(s.key) }} />
                    <span className="line-chart-toggle-name">{s.label}</span>
                  </button>
                </li>
              );
            })}
        </ul>
      )}
    </div>
  );
}

export default LineChart;

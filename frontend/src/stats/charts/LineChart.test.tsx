import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAY_ROOM,
  dayLabels,
  describeLines,
  FADED,
  LINE_PADDING,
  LineChart,
  lineChartGeometry,
  lineChartHeight,
  SERIES_COLORS,
  STAND_OUT_PX,
  TOOLTIP_CHROME_PX,
  TOOLTIP_GAP,
  TOOLTIP_ROW_PX,
  type LineSeries,
} from "./LineChart";

afterEach(() => vi.restoreAllMocks());

const ann: LineSeries = {
  key: "1",
  label: "Ann",
  points: [
    { x: 0, y: 1500, dashed: true },
    { x: 1, y: 1620 },
    { x: 2, y: 1612 },
  ],
};
const bo: LineSeries = {
  key: "2",
  label: "Bo",
  points: [
    { x: 0, y: 1500 },
    { x: 1, y: 1480 },
  ],
};

/** The points of a path's `d`, as [x, y] pairs. */
const pathPoints = (d: string) =>
  d
    .trim()
    .split(/[ML]/)
    .filter((part) => part.trim() !== "")
    .map((part) => part.trim().split(/[ ,]+/).map(Number));

/** Every element's box `width` px wide from the page's top left, as a chart's box measures. */
function widthIs(width: number) {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    right: width,
    bottom: 0,
    width,
    height: 0,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  } as DOMRect);
}

type Props = ComponentProps<typeof LineChart>;
/** The chart over `series`, each game titled "Game <x>", in a page with a button outside it. */
function draw(series: LineSeries[] = [ann, bo], props: Partial<Props> = {}) {
  return render(
    <>
      <LineChart series={series} label="Rating history" title={(x) => `Game ${x}`} {...props} />
      <button type="button">Outside</button>
    </>
  );
}

/** The chart's svg, and the box around it that takes the focus. */
const chart = () => screen.getByRole("img", { name: "Rating history" });
const group = () => screen.getByRole("group", { name: "Rating history" });
/** The geometry the chart draws at jsdom's width (its box measures 0, so the fallback, 320). */
const drawn = (series: LineSeries[] = [ann, bo], height = 236) => lineChartGeometry(series, 320, height);
/** The crosshair's x, or null with none. */
const crosshairX = () => {
  const line = document.querySelector(".chart-crosshair");
  return line ? Number(line.getAttribute("x1")) : null;
};
const tooltip = () => document.querySelector<HTMLElement>(".line-chart-tooltip");
const tooltipTitle = () => tooltip()?.querySelector(".line-chart-tooltip-title")?.textContent ?? null;
/** The tooltip's rows, each its name and its rating. */
const tooltipRows = () =>
  Array.from(document.querySelectorAll(".line-chart-row"), (row) => [
    row.querySelector(".line-chart-row-name")?.textContent,
    row.querySelector(".line-chart-row-value")?.textContent,
  ]);
const strongRows = () =>
  Array.from(document.querySelectorAll(".line-chart-row.is-strong"), (row) => row.querySelector(".line-chart-row-name")?.textContent);
const status = () => group().querySelector('[role="status"]')?.textContent;
/** Each drawn line's key and its opacity ("1" for full strength), in drawing order. */
const lineOpacities = () =>
  Array.from(document.querySelectorAll("g.chart-series"), (g) => [g.getAttribute("data-series"), g.getAttribute("opacity") ?? "1"]);
/** Each crosshair dot's key and radius. */
const markers = () =>
  Array.from(document.querySelectorAll("circle.chart-marker"), (c) => [c.getAttribute("data-series"), Number(c.getAttribute("r"))]);
/**
 * Whether a focused element is focused as the keyboard focuses it (`:focus-visible`), which a
 * click or a tap is not: jsdom works it out from the events before, so a test says.
 */
function focusVisible(visible: boolean) {
  const matches = Element.prototype.matches;
  vi.spyOn(Element.prototype, "matches").mockImplementation(function (this: Element, selector: string) {
    return selector === ":focus-visible" ? visible : matches.call(this, selector);
  });
}
const legend = () => screen.getByRole("list", { name: "Rating history legend" });
const toggle = (name: string) => within(legend()).getByRole("button", { name });

describe("the geometry", () => {
  it("mapsTheDataInsideThePadding", () => {
    const g = lineChartGeometry([{ key: "a", label: "A", points: [{ x: 0, y: 1500 }, { x: 10, y: 1600 }] }], 400, 200);
    expect(LINE_PADDING).toEqual({ top: 8, right: 8, bottom: 8, left: 40 });
    expect(g.xScale(0)).toBe(40);
    expect(g.xScale(10)).toBe(392);
    expect(g.yTicks).toEqual([1500, 1520, 1540, 1560, 1580, 1600]);
    expect(g.yScale(1600)).toBe(8);
    expect(g.yScale(1500)).toBe(192);
    expect([g.left, g.right, g.top, g.bottom]).toEqual([40, 392, 8, 192]);
    expect(g.points).toEqual([
      { key: "a", index: 0, x: 40, y: 192 },
      { key: "a", index: 1, x: 392, y: 8 },
    ]);
  });

  it("theGamesAreEveryXOfAnyLineInOrder", () => {
    const g = lineChartGeometry(
      [
        { key: "a", label: "A", points: [{ x: 2, y: 1500 }, { x: 5, y: 1510 }] },
        { key: "b", label: "B", points: [{ x: 0, y: 1500 }, { x: 2, y: 1490 }] },
      ],
      400,
      200
    );
    expect(g.xs).toEqual([0, 2, 5]);
  });

  it("theYAxisAlwaysReachesTheBaseline", () => {
    const high: LineSeries = { key: "a", label: "A", points: [{ x: 0, y: 1600 }, { x: 1, y: 1700 }] };
    expect(lineChartGeometry([high], 400, 200).yTicks[0]).toBe(1600);
    const g = lineChartGeometry([high], 400, 200, { baseline: 1500 });
    expect(g.yTicks[0]).toBeLessThanOrEqual(1500);
    expect(g.yTicks[g.yTicks.length - 1]).toBeGreaterThanOrEqual(1700);
  });

  it("theDaysTakeARowUnderThePlot", () => {
    const g = lineChartGeometry([ann], 400, 200, { days: true });
    expect(DAY_ROOM).toBe(16);
    expect(g.bottom).toBe(200 - LINE_PADDING.bottom - DAY_ROOM);
    expect(g.yScale(g.yTicks[0])).toBe(g.bottom);
  });

  it("oneXSitsInTheMiddle", () => {
    const g = lineChartGeometry(
      [
        { key: "a", label: "A", points: [{ x: 0, y: 1500 }] },
        { key: "b", label: "B", points: [{ x: 0, y: 1516 }] },
      ],
      400,
      200
    );
    expect(g.xScale(0)).toBe(216);
    expect(g.paths).toEqual([]);
    for (const p of g.points) {
      expect(Number.isNaN(p.x) || Number.isNaN(p.y)).toBe(false);
      expect(p.x).toBe(216);
    }
  });

  it("aSegmentTakesItsLaterPointsDashes", () => {
    const g = lineChartGeometry(
      [
        {
          key: "a",
          label: "A",
          points: [
            { x: 0, y: 1500, dashed: true },
            { x: 1, y: 1510, dashed: true },
            { x: 2, y: 1520 },
            { x: 3, y: 1530 },
          ],
        },
      ],
      400,
      200
    );
    expect(g.paths.map((p) => p.dashed)).toEqual([true, false]);
    expect(pathPoints(g.paths[0].d)).toHaveLength(2);
    expect(pathPoints(g.paths[1].d)).toHaveLength(3);
    expect(pathPoints(g.paths[0].d)[1]).toEqual(pathPoints(g.paths[1].d)[0]);
  });

  it("noPointsNoNaN", () => {
    const g = lineChartGeometry([{ key: "a", label: "A", points: [] }], 400, 200, { baseline: 1500, days: true });
    expect(g.points).toEqual([]);
    expect(g.paths).toEqual([]);
    expect(g.xs).toEqual([]);
    expect(Number.isNaN(g.yScale(1500))).toBe(false);
  });
});

describe("the days under the plot", () => {
  const g = lineChartGeometry([ann], 320, 236, { days: true });

  it("areTheFirstMiddleAndLastGamesEachInsideThePlot", () => {
    const labels = dayLabels(g, (x) => `D${x}`);
    expect(labels.map((l) => [l.text, l.anchor, l.at])).toEqual([
      ["D0", "start", 40],
      ["D1", "middle", 176],
      ["D2", "end", 312],
    ]);
  });

  it("skipAGameWithNoDay", () => {
    // The player page's start comes before any game.
    const labels = dayLabels(g, (x) => (x === 0 ? null : `D${x}`));
    expect(labels.map((l) => [l.text, l.anchor])).toEqual([
      ["D1", "middle"],
      ["D2", "end"],
    ]);
  });

  it("dropTheMiddleOneWhereItWouldRunIntoAnother", () => {
    const four = lineChartGeometry([{ key: "a", label: "A", points: [0, 1, 2, 3].map((x) => ({ x, y: 1500 + x })) }], 320, 236, {
      days: true,
    });
    const labels = dayLabels(four, (x) => (x === 0 ? null : `${10 + x} Oct 2025`));
    expect(labels.map((l) => l.text)).toEqual(["11 Oct 2025", "13 Oct 2025"]);
  });

  it("oneGameIsOneDayInTheMiddle", () => {
    const one = lineChartGeometry([{ key: "a", label: "A", points: [{ x: 0, y: 1500 }] }], 320, 236, { days: true });
    expect(dayLabels(one, () => "2 Oct").map((l) => [l.text, l.anchor])).toEqual([["2 Oct", "middle"]]);
  });
});

describe("LineChart", () => {
  it("isAnImageDescribedInWordsInABoxThatTakesTheFocus", () => {
    draw();
    expect(chart()).toHaveAccessibleDescription("Ann: from 1500 to 1612, highest 1620. Bo: from 1500 to 1480, highest 1500.");
    expect(describeLines([ann], (y) => `${y}!`)).toBe("Ann: from 1500! to 1612!, highest 1620!.");
    expect(chart()).toHaveAttribute("width", "100%");
    expect(chart()).toHaveAttribute("viewBox", "0 0 320 236");
    expect(group()).toHaveAttribute("tabindex", "0");
    expect(group()).toContainElement(chart());
    expect(status()).toBe("");
  });

  it("drawsALineEachInItsColour", () => {
    const { container } = draw([ann, bo], { colors: { "2": "#123456" } });
    const paths = Array.from(container.querySelectorAll("path.chart-line"));
    expect(paths.map((p) => p.getAttribute("stroke"))).toEqual([SERIES_COLORS[0], "#123456"]);
    expect(SERIES_COLORS.slice(0, 3)).toEqual(["#f08a5d", "#5a9ba6", "#e8604a"]);
    expect(SERIES_COLORS).toHaveLength(10);
    expect(lineOpacities()).toEqual([
      ["1", "1"],
      ["2", "1"],
    ]);
  });

  it("aOnePointSeriesIsADot", () => {
    const { container } = draw([{ key: "1", label: "Ann", points: [{ x: 0, y: 1516 }] }]);
    expect(container.querySelectorAll("circle.chart-dot")).toHaveLength(1);
  });

  it("aDashedLineAt1500AndTheDaysUnderThePlot", () => {
    const { container } = draw([ann, bo], { baseline: 1500, day: (x) => `D${x}` });
    const g = lineChartGeometry([ann, bo], 320, 236, { baseline: 1500, days: true });
    const line = container.querySelector("line.chart-baseline")!;
    expect([line.getAttribute("x1"), line.getAttribute("x2")].map(Number)).toEqual([g.left, g.right]);
    expect(Number(line.getAttribute("y1"))).toBeCloseTo(g.yScale(1500), 1);
    const days = Array.from(container.querySelectorAll("text.chart-day"), (t) => [t.textContent, t.getAttribute("text-anchor")]);
    expect(days).toEqual([
      ["D0", "start"],
      ["D1", "middle"],
      ["D2", "end"],
    ]);
  });

  it("noBaselineNoDaysUnlessAsked", () => {
    const { container } = draw();
    expect(container.querySelector(".chart-baseline")).toBeNull();
    expect(container.querySelector(".chart-day")).toBeNull();
  });

  it("aPointerPutsTheCrosshairOnTheNearestGameByXAlone", () => {
    draw();
    const g = drawn();
    expect(crosshairX()).toBeNull();
    expect(tooltip()).toBeNull();
    // Nearer game 1 than game 2, at the top of the plot, far from every line.
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1) + 30, clientY: 2, pointerType: "mouse" });
    expect(crosshairX()).toBe(g.xScale(1));
    expect(tooltipTitle()).toBe("Game 1");
    expect(tooltipRows()).toEqual([
      ["Ann", "1620"],
      ["Bo", "1480"],
    ]);
    expect(markers()).toEqual([
      ["1", 3.5],
      ["2", 3.5],
    ]);
    expect(status()).toBe("Game 1: Ann 1620, Bo 1480.");
  });

  it("aGameALineDoesNotReachShowsOnlyTheOthers", () => {
    draw();
    fireEvent.pointerMove(chart(), { clientX: 300, clientY: 100, pointerType: "pen" });
    expect(tooltipTitle()).toBe("Game 2");
    expect(tooltipRows()).toEqual([["Ann", "1612"]]);
    expect(markers()).toEqual([["1", 3.5]]);
  });

  it("theRowsGoHighestFirstByTheRatingShownThenByName", () => {
    const zed: LineSeries = { key: "1", label: "zed", points: [{ x: 0, y: 1600.4 }] };
    const amy: LineSeries = { key: "2", label: "Amy", points: [{ x: 0, y: 1600 }] };
    const top: LineSeries = { key: "3", label: "Top", points: [{ x: 0, y: 1650 }] };
    draw([zed, amy, top]);
    fireEvent.pointerMove(chart(), { clientX: 176, clientY: 2, pointerType: "mouse" });
    expect(tooltipRows()).toEqual([
      ["Top", "1650"],
      ["Amy", "1600"],
      ["zed", "1600"],
    ]);
  });

  it("theLineNearestThePointerStandsOut", () => {
    draw();
    const g = drawn();
    const boAt1 = g.yScale(1480);
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1), clientY: boAt1 - (STAND_OUT_PX - 2), pointerType: "mouse" });
    // Bo's line is drawn last, over the others, which fade.
    expect(lineOpacities()).toEqual([
      ["1", String(FADED)],
      ["2", "1"],
    ]);
    expect(markers()).toEqual([
      ["1", 3.5],
      ["2", 5],
    ]);
    expect(strongRows()).toEqual(["Bo"]);
    // Away from every line, all of them at full strength.
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1), clientY: boAt1 - (STAND_OUT_PX + 2), pointerType: "mouse" });
    expect(lineOpacities()).toEqual([
      ["1", "1"],
      ["2", "1"],
    ]);
    expect(strongRows()).toEqual([]);
    expect(FADED).toBe(0.25);
    expect(STAND_OUT_PX).toBe(20);
  });

  it("theLegendIsAButtonPerLineAToZ", () => {
    draw([bo, ann]);
    const buttons = within(legend()).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Ann", "Bo"]);
    for (const button of buttons) expect(button).toHaveAttribute("aria-pressed", "true");
  });

  it("aPressHidesALineAndAnotherBringsItBack", () => {
    const { container } = draw([ann, bo], { baseline: 1500 });
    const ticks = () => Array.from(container.querySelectorAll("text.chart-axis-text"), (t) => t.textContent);
    const before = ticks();
    fireEvent.click(toggle("Bo"));
    expect(toggle("Bo")).toHaveAttribute("aria-pressed", "false");
    expect(toggle("Bo")).toHaveClass("is-hidden");
    expect(lineOpacities()).toEqual([["1", "1"]]);
    // The y axis stays where it was.
    expect(ticks()).toEqual(before);
    fireEvent.pointerMove(chart(), { clientX: 176, clientY: 2, pointerType: "mouse" });
    expect(tooltipRows()).toEqual([["Ann", "1620"]]);
    expect(markers()).toEqual([["1", 3.5]]);
    fireEvent.click(toggle("Bo"));
    expect(toggle("Bo")).toHaveAttribute("aria-pressed", "true");
    expect(tooltipRows()).toEqual([
      ["Ann", "1620"],
      ["Bo", "1480"],
    ]);
  });

  it("hoveringOrFocusingANameMakesItsLineStandOut", () => {
    focusVisible(true);
    draw();
    fireEvent.pointerEnter(toggle("Ann"), { pointerType: "mouse" });
    expect(lineOpacities()).toEqual([
      ["2", String(FADED)],
      ["1", "1"],
    ]);
    fireEvent.pointerLeave(toggle("Ann"), { pointerType: "mouse" });
    expect(lineOpacities()).toEqual([
      ["1", "1"],
      ["2", "1"],
    ]);
    act(() => toggle("Bo").focus());
    expect(lineOpacities()).toEqual([
      ["1", String(FADED)],
      ["2", "1"],
    ]);
    // A hidden line stands out from nothing.
    fireEvent.click(toggle("Bo"));
    expect(lineOpacities()).toEqual([["1", "1"]]);
    act(() => toggle("Bo").blur());
    expect(lineOpacities()).toEqual([["1", "1"]]);
  });

  it("aNameFocusedByAPressMakesNoLineStandOut", () => {
    // A click or a tap focuses the button too, but not as the keyboard does: its line would
    // otherwise go on standing out after the pointer had left.
    focusVisible(false);
    draw();
    act(() => toggle("Bo").focus());
    expect(lineOpacities()).toEqual([
      ["1", "1"],
      ["2", "1"],
    ]);
  });

  it("noLegendWhenAsked", () => {
    draw([ann], { legend: false });
    expect(screen.queryByRole("list", { name: "Rating history legend" })).toBeNull();
    expect(screen.queryAllByRole("button")).toHaveLength(1);
  });

  it("theKeysMoveTheCrosshairAGameAtATime", () => {
    draw();
    const g = drawn();
    const key = (name: string) => fireEvent.keyDown(group(), { key: name });
    expect(key("ArrowRight")).toBe(false);
    expect(crosshairX()).toBe(g.xScale(0));
    expect(status()).toBe("Game 0: Ann 1500, Bo 1500.");
    key("ArrowRight");
    expect(tooltipTitle()).toBe("Game 1");
    key("End");
    expect(tooltipTitle()).toBe("Game 2");
    key("ArrowRight");
    expect(tooltipTitle()).toBe("Game 2");
    key("ArrowLeft");
    expect(tooltipTitle()).toBe("Game 1");
    key("Home");
    expect(tooltipTitle()).toBe("Game 0");
    key("ArrowLeft");
    expect(tooltipTitle()).toBe("Game 0");
    // Another key is the page's.
    expect(key("a")).toBe(true);
    expect(key("Escape")).toBe(false);
    expect(crosshairX()).toBeNull();
    expect(status()).toBe("");
    expect(key("Escape")).toBe(true);
    // From nothing, ← starts at the last game.
    key("ArrowLeft");
    expect(tooltipTitle()).toBe("Game 2");
  });

  it("aKeyClearsWhichLineStoodOut", () => {
    draw();
    const g = drawn();
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1), clientY: g.yScale(1480), pointerType: "mouse" });
    expect(strongRows()).toEqual(["Bo"]);
    fireEvent.keyDown(group(), { key: "ArrowLeft" });
    expect(strongRows()).toEqual([]);
  });

  it("aTapPlacesTheCrosshairAndASidewaysDragSlidesIt", () => {
    draw();
    const g = drawn();
    fireEvent.pointerDown(chart(), { clientX: g.xScale(0), clientY: 100, pointerType: "touch" });
    expect(tooltipTitle()).toBe("Game 0");
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1) - 10, clientY: 100, pointerType: "touch" });
    expect(tooltipTitle()).toBe("Game 1");
    fireEvent.pointerMove(chart(), { clientX: g.xScale(2), clientY: 100, pointerType: "touch" });
    expect(tooltipTitle()).toBe("Game 2");
    // The page still scrolls on an up-and-down drag.
    expect(chart().style.touchAction).toBe("pan-y");
    // A touch ending leaves it.
    fireEvent.pointerLeave(chart(), { pointerType: "touch" });
    expect(tooltipTitle()).toBe("Game 2");
  });

  it("aTapOutsideTheChartClearsIt", () => {
    draw();
    fireEvent.pointerDown(chart(), { clientX: 176, clientY: 100, pointerType: "touch" });
    // A press on the legend is inside the chart.
    fireEvent.pointerDown(toggle("Bo"), { pointerType: "touch" });
    expect(tooltipTitle()).toBe("Game 1");
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }), { pointerType: "touch" });
    expect(tooltip()).toBeNull();
    expect(crosshairX()).toBeNull();
  });

  it("aMouseLeavingClearsIt", () => {
    draw();
    fireEvent.pointerMove(chart(), { clientX: 40, clientY: 100, pointerType: "mouse" });
    expect(tooltip()).not.toBeNull();
    fireEvent.pointerLeave(chart(), { pointerType: "mouse" });
    expect(tooltip()).toBeNull();
  });

  it("escapeOnALegendButtonClearsItToo", () => {
    draw();
    act(() => group().focus());
    fireEvent.keyDown(group(), { key: "ArrowRight" });
    act(() => toggle("Ann").focus());
    fireEvent.keyDown(toggle("Ann"), { key: "Escape" });
    expect(tooltip()).toBeNull();
    expect(status()).toBe("");
    expect(toggle("Ann")).toHaveFocus();
  });

  it("theFocusLeavingTheLegendForAnotherPartOfThePageClearsIt", () => {
    draw();
    act(() => group().focus());
    fireEvent.keyDown(group(), { key: "End" });
    act(() => toggle("Ann").focus());
    act(() => toggle("Bo").focus());
    expect(tooltipTitle()).toBe("Game 2");
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(tooltip()).toBeNull();
  });

  it("theFocusLeavingForAnotherPartOfThePageClearsIt", () => {
    draw();
    act(() => group().focus());
    fireEvent.keyDown(group(), { key: "ArrowRight" });
    // To the legend: kept.
    act(() => toggle("Ann").focus());
    expect(tooltipTitle()).toBe("Game 0");
    act(() => group().focus());
    act(() => screen.getByRole("button", { name: "Outside" }).focus());
    expect(tooltip()).toBeNull();
  });

  it("theTooltipStaysInsideTheChartBesideTheCrosshairWhereItFits", () => {
    // Until it has been measured (jsdom measures nothing) it counts as its widest, 240px.
    draw();
    const g = drawn();
    // At the left edge it stands to the crosshair's right, at the right edge to its left.
    fireEvent.pointerMove(chart(), { clientX: g.xScale(0), clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.left).toBe(`${g.xScale(0) + TOOLTIP_GAP}px`);
    expect(tooltip()!.style.transform).toBe("");
    expect(tooltip()!.style.top).toBe(`${g.top}px`);
    fireEvent.pointerMove(chart(), { clientX: g.xScale(2), clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.left).toBe(`${g.xScale(2) - TOOLTIP_GAP}px`);
    expect(tooltip()!.style.transform).toBe("translateX(-100%)");
    // In the middle of a narrow chart it fits on neither side: it slides along, as the others' do.
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1), clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.left).toBe("50%");
    expect(tooltip()!.style.transform).toBe("translateX(-50%)");
    expect(tooltip()).toHaveAttribute("aria-hidden", "true");
    // It never takes a width of the room's: its own, so no name wraps for want of room.
    expect(tooltip()!.style.maxWidth).toBe("");
  });

  it("withoutRoomForItWholeItStandsOnTheRoomierSideWhereEveryRowFitsOnALine", () => {
    // Game 1 at 176 of 320px: 166px on its left and 134px on its right, neither 240px. Each row's
    // parts: a 10px swatch, the name and a 34px rating, so a 100px name needs 144px.
    let name = 100;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("chart-swatch")) return 10;
      if (this.classList.contains("line-chart-row-name")) return name;
      if (this.classList.contains("line-chart-row-value")) return 34;
      return 0;
    });
    draw();
    fireEvent.pointerMove(chart(), { clientX: 176, clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.left).toBe(`${176 - TOOLTIP_GAP}px`);
    expect(tooltip()!.style.transform).toBe("translateX(-100%)");
    expect(tooltip()!.style.maxWidth).toBe("166px");
    // Another game's rows, measured again: a 130px name needs 174px, which neither side has.
    name = 130;
    fireEvent.pointerMove(chart(), { clientX: 40, clientY: 2, pointerType: "mouse" });
    fireEvent.pointerMove(chart(), { clientX: 176, clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.left).toBe("50%");
    expect(tooltip()!.style.maxWidth).toBe("");
  });

  it("aWideChartsTooltipStandsBesideTheCrosshairAnywhere", () => {
    widthIs(600);
    draw();
    const g = lineChartGeometry([ann, bo], 600, 236);
    fireEvent.pointerMove(chart(), { clientX: g.xScale(1), clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.left).toBe(`${g.xScale(1) + TOOLTIP_GAP}px`);
    expect(tooltip()!.style.transform).toBe("");
  });

  it("theImageGrowsToHoldATooltipOfEveryLine", () => {
    const players = (n: number): LineSeries[] =>
      Array.from({ length: n }, (_, i) => ({ key: String(i + 1), label: `P${i + 1}`, points: [{ x: 0, y: 1500 + i }] }));
    expect(lineChartHeight(236, 2)).toBe(236);
    expect(lineChartHeight(236, 12)).toBe(LINE_PADDING.top + TOOLTIP_CHROME_PX + 12 * TOOLTIP_ROW_PX);
    expect(lineChartHeight(236, 12)).toBeGreaterThan(236);
    draw(players(12));
    expect(chart()).toHaveAttribute("height", String(lineChartHeight(236, 12)));
    // Hiding a line keeps the height, as it keeps the axes.
    fireEvent.click(toggle("P1"));
    expect(chart()).toHaveAttribute("height", String(lineChartHeight(236, 12)));
  });

  it("aTooltipTooTallForTheRoomUnderThePlotsTopMovesUp", () => {
    let tall = 0;
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("line-chart-tooltip") ? tall : 0;
    });
    tall = 200;
    draw();
    fireEvent.pointerMove(chart(), { clientX: 40, clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.top).toBe(`${LINE_PADDING.top}px`);
    // 232px tall in a 236px image: 4px from its top, so it ends at the image's foot.
    tall = 232;
    fireEvent.pointerMove(chart(), { clientX: 176, clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.top).toBe("4px");
    // Taller than the image: from its top.
    tall = 300;
    fireEvent.pointerMove(chart(), { clientX: 312, clientY: 2, pointerType: "mouse" });
    expect(tooltip()!.style.top).toBe("0px");
  });

  it("aFilterThatDropsTheGameDropsTheCrosshair", () => {
    const { rerender } = draw();
    fireEvent.pointerMove(chart(), { clientX: 312, clientY: 2, pointerType: "mouse" });
    expect(tooltipTitle()).toBe("Game 2");
    rerender(
      <>
        <LineChart series={[bo]} label="Rating history" title={(x) => `Game ${x}`} />
        <button type="button">Outside</button>
      </>
    );
    expect(tooltip()).toBeNull();
    expect(crosshairX()).toBeNull();
  });
});

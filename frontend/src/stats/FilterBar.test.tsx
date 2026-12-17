import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearFakeLayout, fakeLayout } from "../game/testPhoneLayout";
import type { StatsFilter } from "./counting";
import { FilterBar, filterSummary, PANEL_GAP, panelLimits, playersSummary } from "./FilterBar";
import type { Player } from "./record";

const players: Player[] = [
  { number: 3, name: "Cy" },
  { number: 1, name: "ann" },
  { number: 2, name: "Bo" },
];
const everyone: StatsFilter = { players: null, cpu: false };

const group = () => screen.getByRole("group", { name: "Players" });
const chips = () => within(group()).getAllByRole("button");
const chip = (name: string) => within(group()).getByRole("button", { name });
const cpuSwitch = () => screen.getByRole("switch", { name: "Include games with Bots" });
/** The Players button, by its words on any layout. */
const playersButton = () => screen.getByRole("button", { name: /^Players: / });
const panel = (container: HTMLElement) => container.querySelector<HTMLElement>(".filter-panel")!;
/** Opens the panel with the Players button, as a reader does before pressing a chip. */
const openPanel = () => fireEvent.click(playersButton());

// Without fakeLayout, jsdom has no matchMedia, which usePhoneLayout reads as the desktop layout.
afterEach(() => {
  clearFakeLayout();
  document.querySelectorAll(".stats-main").forEach((element) => element.remove());
  vi.restoreAllMocks();
});

describe("FilterBar", () => {
  it("aChipPerPlayerAllOnByName", () => {
    render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    expect(chips().map((c) => c.textContent)).toEqual(["ann", "Bo", "Cy"]);
    for (const c of chips()) expect(c).toHaveAttribute("aria-pressed", "true");
  });

  it("turningAChipOffKeepsTheOthers", () => {
    const onChange = vi.fn();
    render(<FilterBar players={players} filter={everyone} onChange={onChange} />);
    openPanel();
    fireEvent.click(chip("Bo"));
    expect(onChange).toHaveBeenCalledWith({ players: new Set([1, 3]), cpu: false });
  });

  it("turningTheLastBackOnIsEveryone", () => {
    const onChange = vi.fn();
    render(<FilterBar players={players} filter={{ players: new Set([1, 3]), cpu: false }} onChange={onChange} />);
    openPanel();
    expect(chip("Bo")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(chip("Bo"));
    expect(onChange).toHaveBeenCalledWith({ players: null, cpu: false });
  });

  it("theCpuSwitch", () => {
    const onChange = vi.fn();
    render(<FilterBar players={players} filter={everyone} onChange={onChange} />);
    expect(cpuSwitch()).toHaveAttribute("aria-checked", "false");
    fireEvent.click(cpuSwitch());
    expect(onChange).toHaveBeenCalledWith({ players: null, cpu: true });
  });

  it("theCpuSwitchKeepsThePlayers", () => {
    const onChange = vi.fn();
    const filter = { players: new Set([1]), cpu: true };
    render(<FilterBar players={players} filter={filter} onChange={onChange} />);
    expect(cpuSwitch()).toHaveAttribute("aria-checked", "true");
    fireEvent.click(cpuSwitch());
    expect(onChange).toHaveBeenCalledWith({ players: new Set([1]), cpu: false });
  });

  it("followsTheFilterItIsGiven", () => {
    // The chips follow the address, never a copy of it.
    const { rerender } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    rerender(<FilterBar players={players} filter={{ players: new Set([1]), cpu: true }} onChange={() => undefined} />);
    expect(chip("ann")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Bo")).toHaveAttribute("aria-pressed", "false");
    expect(chip("Cy")).toHaveAttribute("aria-pressed", "false");
    expect(cpuSwitch()).toHaveAttribute("aria-checked", "true");
    rerender(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    expect(chip("Bo")).toHaveAttribute("aria-pressed", "true");
  });

  it("aClickChangesNothingByItself", () => {
    render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    fireEvent.click(chip("Bo"));
    fireEvent.click(cpuSwitch());
    expect(chip("Bo")).toHaveAttribute("aria-pressed", "true");
    expect(cpuSwitch()).toHaveAttribute("aria-checked", "false");
  });

  it("thePhoneLine", () => {
    expect(filterSummary(players, { players: new Set([1, 3]), cpu: false })).toBe("Players: 2 of 3 · Bots off");
    expect(filterSummary(players, { players: null, cpu: true })).toBe("Players: 3 of 3 · Bots on");
  });

  it("unknownNumbersAreNotCounted", () => {
    // A number no player has matches no chip.
    expect(filterSummary(players, { players: new Set([1, 99]), cpu: false })).toBe("Players: 1 of 3 · Bots off");
    expect(playersSummary(players, { players: new Set([1, 99]), cpu: false })).toBe("Players: 1 of 3");
    render(<FilterBar players={players} filter={{ players: new Set([1, 99]), cpu: false }} onChange={() => undefined} />);
    openPanel();
    expect(chips().filter((c) => c.getAttribute("aria-pressed") === "true").map((c) => c.textContent)).toEqual(["ann"]);
  });

  it("everyChipOff", () => {
    // ?players= turns every chip off.
    const filter = { players: new Set<number>(), cpu: false };
    render(<FilterBar players={players} filter={filter} onChange={() => undefined} />);
    expect(filterSummary(players, filter)).toBe("Players: 0 of 3 · Bots off");
    expect(screen.getByRole("button", { name: "Players: 0 of 3" })).toBeInTheDocument();
    openPanel();
    for (const c of chips()) expect(c).toHaveAttribute("aria-pressed", "false");
  });

  it("theButtonReadsPlayersOnDesktop", () => {
    const { container } = render(
      <FilterBar players={players} filter={{ players: new Set([1, 3]), cpu: false }} onChange={() => undefined} />
    );
    const button = playersButton();
    expect(button).toHaveClass("filter-summary");
    expect(button.textContent).toBe("Players: 2 of 3");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", panel(container).id);
    expect(panel(container)).not.toBeVisible();
    expect(screen.queryByRole("group", { name: "Players" })).toBeNull();
  });

  it("theSwitchStandsBesideTheButtonOnDesktop", () => {
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    const bar = container.querySelector(".filter-bar")!;
    expect(Array.from(bar.children).map((child) => child.className)).toEqual(["filter-dropdown", "filter-switch stats-grey"]);
    expect(panel(container)).not.toContainElement(cpuSwitch());
    expect(cpuSwitch()).toBeVisible();
  });

  it("thePhoneLineAddsTheBots", () => {
    fakeLayout(true);
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    expect(playersButton().textContent).toBe("Players: 3 of 3 · Bots off");
    expect(screen.queryByRole("switch")).toBeNull();
    openPanel();
    expect(panel(container)).toContainElement(cpuSwitch());
    expect(cpuSwitch()).toBeVisible();
  });

  it("theButtonOpensAndClosesThePanel", () => {
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    expect(playersButton()).toHaveAttribute("aria-expanded", "true");
    expect(panel(container)).toBeVisible();
    expect(chip("Bo")).toBeVisible();
    openPanel();
    expect(playersButton()).toHaveAttribute("aria-expanded", "false");
    expect(panel(container)).not.toBeVisible();
  });

  it("chipsKeepItOpen", () => {
    const onChange = vi.fn();
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={onChange} />);
    openPanel();
    fireEvent.click(chip("Bo"));
    expect(onChange).toHaveBeenCalled();
    expect(panel(container)).toBeVisible();
  });

  it("aFilterChangeClosesNothing", () => {
    const { container, rerender } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    rerender(<FilterBar players={players} filter={{ players: new Set([2]), cpu: false }} onChange={() => undefined} />);
    expect(panel(container)).toBeVisible();
    expect(chip("Bo")).toHaveAttribute("aria-pressed", "true");
    expect(chip("Cy")).toHaveAttribute("aria-pressed", "false");
  });

  it("theSwitchKeepsItOpen", () => {
    const onChange = vi.fn();
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={onChange} />);
    openPanel();
    fireEvent.click(cpuSwitch());
    expect(onChange).toHaveBeenCalledWith({ players: null, cpu: true });
    expect(panel(container)).toBeVisible();
  });

  it("escapeClosesItFromAnywhere", () => {
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(panel(container)).not.toBeVisible();
    expect(document.activeElement).toBe(playersButton());
  });

  it("aPressOutsideClosesIt", () => {
    const { container } = render(
      <div>
        <FilterBar players={players} filter={everyone} onChange={() => undefined} />
        <button type="button">Outside</button>
      </div>
    );
    openPanel();
    fireEvent.click(screen.getByRole("button", { name: "Outside" }));
    expect(panel(container)).not.toBeVisible();
    openPanel();
    fireEvent.click(chip("Cy"));
    expect(panel(container)).toBeVisible();
  });

  it("aPointerdownOutsideClosesNothing", () => {
    // A finger landing outside the bar to scroll the page makes no click.
    const { container } = render(
      <div>
        <FilterBar players={players} filter={everyone} onChange={() => undefined} />
        <button type="button">Outside</button>
      </div>
    );
    openPanel();
    fireEvent.pointerDown(screen.getByRole("button", { name: "Outside" }));
    expect(panel(container)).toBeVisible();
  });

  it("aBlurWithNothingFocusedClosesNothing", () => {
    // Safari's pressed buttons take no focus, so a press on a chip blurs the button; so does the
    // window losing the focus.
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    fireEvent.focusOut(playersButton(), { relatedTarget: null });
    expect(panel(container)).toBeVisible();
    fireEvent.focusOut(chip("ann"), { relatedTarget: cpuSwitch() });
    expect(panel(container)).toBeVisible();
  });

  it("theFocusMovingOutsideClosesIt", () => {
    // The desktop panel may lie over what the keyboard's focus lands on next, such as the section
    // buttons.
    const onOpenChange = vi.fn();
    const { container } = render(
      <div>
        <FilterBar players={players} filter={everyone} onChange={() => undefined} onOpenChange={onOpenChange} />
        <button type="button">Outside</button>
      </div>
    );
    openPanel();
    fireEvent.focusOut(cpuSwitch(), { relatedTarget: screen.getByRole("button", { name: "Outside" }) });
    expect(panel(container)).not.toBeVisible();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it("anEscapeTakenElsewhereClosesNothing", () => {
    // A chart clears its details on Escape and says so with preventDefault.
    const { container } = render(
      <div>
        <FilterBar players={players} filter={everyone} onChange={() => undefined} />
        <div role="group" aria-label="Chart" tabIndex={0} onKeyDown={(event) => event.key === "Escape" && event.preventDefault()} />
      </div>
    );
    openPanel();
    const chart = screen.getByRole("group", { name: "Chart" });
    fireEvent.keyDown(chart, { key: "Escape" });
    expect(panel(container)).toBeVisible();
    expect(document.activeElement).not.toBe(playersButton());
  });

  it("aBarThatGoesWhileOpenSaysItClosed", () => {
    const onOpenChange = vi.fn();
    const { unmount } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} onOpenChange={onOpenChange} />);
    openPanel();
    unmount();
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
    // Closed, it says nothing more.
    const closed = vi.fn();
    render(<FilterBar players={players} filter={everyone} onChange={() => undefined} onOpenChange={closed} />).unmount();
    expect(closed).not.toHaveBeenCalled();
  });

  it("onOpenChangeFollowsTheState", () => {
    const onOpenChange = vi.fn();
    render(<FilterBar players={players} filter={everyone} onChange={() => undefined} onOpenChange={onOpenChange} />);
    expect(onOpenChange).not.toHaveBeenCalled();
    openPanel();
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(onOpenChange).toHaveBeenCalledTimes(2);
  });

  it("theLayoutChangeMovesTheSwitch", () => {
    const toPhone = fakeLayout(false);
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    expect(panel(container)).not.toContainElement(cpuSwitch());
    toPhone(true);
    expect(panel(container)).toBeVisible();
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(panel(container)).toContainElement(cpuSwitch());
    expect(playersButton().textContent).toBe("Players: 3 of 3 · Bots off");
  });

  it("panelLimitsFitsTheRoom", () => {
    const button = { left: 100, bottom: 90 };
    expect(panelLimits(button, 1084, 720)).toEqual({ maxWidth: 984, maxHeight: 616 });
    expect(panelLimits(button, 50, 720).maxWidth).toBe(0);
    expect(panelLimits(button, 1084, 60).maxHeight).toBe(0);
  });

  it("theOpenPanelTakesItsLimits", () => {
    // jsdom's clientWidth and clientHeight are 0, so the window's inner size counts: 1024 by 768.
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    vi.spyOn(playersButton(), "getBoundingClientRect").mockReturnValue(
      { left: 100, top: 50, right: 260, bottom: 90, x: 100, y: 50, width: 160, height: 40 } as DOMRect
    );
    openPanel();
    expect(panel(container).style.top).toBe(`calc(100% + ${PANEL_GAP}px)`);
    expect(panel(container).style.maxWidth).toBe("908px");
    expect(panel(container).style.maxHeight).toBe("664px");
    // The page's column, where there is one: its right edge less its right padding.
    const main = document.createElement("main");
    main.className = "stats-main";
    main.style.paddingRight = "12px";
    vi.spyOn(main, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, right: 900, bottom: 768 } as DOMRect);
    document.body.append(main);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(panel(container).style.maxWidth).toBe("788px");
  });

  it("thePhonePanelHasNoLimits", () => {
    const toPhone = fakeLayout(true);
    const { container, unmount } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    expect(panel(container).style.maxWidth).toBe("");
    expect(panel(container).style.maxHeight).toBe("");
    unmount();
    toPhone(false);
    const desktop = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} />);
    openPanel();
    expect(panel(desktop.container).style.maxWidth).not.toBe("");
    toPhone(true);
    expect(panel(desktop.container).style.maxWidth).toBe("");
    expect(panel(desktop.container).style.maxHeight).toBe("");
  });

  it("theSwitchOnlyBarDoesNotChange", () => {
    const { container } = render(
      <FilterBar
        players={players}
        filter={everyone}
        onChange={() => undefined}
        showPlayers={false}
        beforeSwitch={<input type="search" aria-label="Search players" />}
      />
    );
    expect(screen.queryByRole("group", { name: "Players" })).toBeNull();
    expect(container.querySelector(".filter-summary")).toBeNull();
    expect(container.querySelector(".filter-panel")).toBeNull();
    expect(screen.queryAllByRole("button")).toEqual([]);
    const bar = container.querySelector(".filter-bar")!;
    expect(bar.className).toBe("filter-bar is-switch-only has-before-switch");
    expect(Array.from(bar.children).map((child) => child.tagName)).toEqual(["INPUT", "BUTTON"]);
    expect(cpuSwitch()).toBeInTheDocument();
  });

  it("showPlayersFalseShowsTheSwitchAlone", () => {
    const { container } = render(<FilterBar players={players} filter={everyone} onChange={() => undefined} showPlayers={false} />);
    expect(screen.queryByRole("group", { name: "Players" })).toBeNull();
    expect(container.querySelector(".filter-summary")).toBeNull();
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(container.querySelector(".filter-bar")!.className).toBe("filter-bar is-switch-only");
    expect(cpuSwitch()).toBeInTheDocument();
  });
});

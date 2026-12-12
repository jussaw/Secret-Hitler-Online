# Phase 29B: Players dropdown Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The stats' filter puts its player chips in a dropdown on every size, so the bar it will
sit in (Phase 29C-B) stays one row tall however many people play.

**Architecture:** `FilterBar` alone changes. With its chips (`showPlayers`, the default) it draws
one grey button, `filter-summary`, on every size, and a panel of chips that it opens and closes. On
desktop and in tall windows the button reads "Players: 7 of 10" with the Bots switch beside it, and
the panel drops over the page under the button, its size measured to the room it has. In the
phone-only query the button is today's line, "Players: 7 of 8 · Bots off", and the panel opens in
the flow below it with the switch inside, as today. The switch-only bar does not change.

**Tech Stack:** React 18, TypeScript 5, Vitest with Testing Library, Playwright (macOS and its Linux
image), Lucide (`lucide-react`, already a dependency). No new dependency.

**Spec:** [`docs/superpowers/specs/2026-12-11-one-stats-page-design.md`](../specs/2026-12-11-one-stats-page-design.md),
"The Players dropdown *(Phase 29B)*", "Approaches" (the bar on desktop, (b)), "Testing" (29B),
"Phasing" and "Names the phases share". Phase 29B's section of [`docs/PLAN.md`](../../PLAN.md)
holds the boxes this plan ticks. Phase 29A runs at the same time; 29C-B and 29D build on this
phase's Interfaces.

## Decisions

The spec settles what players see; these settle what it leaves to the build.

- **The layout decides in script, not in CSS.** The button's words and where the switch stands
  differ by layout, and the switch must exist once (one `role="switch"`), so `FilterBar` reads
  `usePhoneLayout()` from `src/game/phoneLayout.ts` (a leaf module: `PHONE_LAYOUT_QUERY`, the
  game's phone-only query, followed as the window changes). Without `matchMedia` (jsdom) it is the
  desktop layout. `usePhoneLayout` subscribes once, at mount, and only where `matchMedia` exists,
  so a unit test that needs the phone layout, or a change of layout, installs `fakeLayout(phone)`
  before the render and flips the layout with the function it returns. The review moved
  `fakeLayout` out of `src/game/RosterDiscord.test.tsx` into `src/game/testPhoneLayout.ts`, with
  `clearFakeLayout`, which both test files import, rather than copy it. The stats chunk may import
  that leaf module: it imports only React, and nothing of the game's pages.
- **Markup.** `div.filter-bar` holds `div.filter-dropdown` (the button and the panel) and, on
  desktop and in tall windows, the switch after it. The panel, `div.filter-panel`, is always
  rendered (so `aria-controls` names an element) with the `hidden` attribute while closed;
  `FilterBar.css` gives `.filter-panel[hidden]` `display: none`, since its own `display` would
  otherwise win over the browser's. It holds `div.filter-players` (`role="group"`, labelled by
  its `span.filter-label` "Players", then a chip per player in name order, as today) and, in the
  phone-only query, the switch after the group. The `is-open` class goes.
- **Words.** `playersSummary(players, filter)` gives "Players: 7 of 10" (people on of people,
  counting only numbers some player has, as `filterSummary` counts); `filterSummary`, the phone
  line, becomes `` `${playersSummary(…)} · Bots ${on|off}` `` and keeps its export and its words.
- **What closes it: the spec's three, and (the review's) the focus moving out.** The button (a
  second press), Escape anywhere on the page while it is open (a `keydown` listener on
  `document`; the focus then goes to the button), and a press outside the whole `div.filter-bar`: a `click` on `document` in the
  capture phase whose target is outside it. A `click` and not a `pointerdown`, so a finger landing
  on the page to scroll a phone, which makes no click, never collapses the in-flow phone panel under
  it (#142's list of watchers closes on a `pointerdown` outside, but it hangs over the page and
  moves nothing as it closes; this panel, on phones, is in the flow). The review added a fourth,
  the keyboard's counterpart of a press outside: the focus moving to something outside the bar
  (a `focusout` whose `relatedTarget` is outside it), since a Tab from the switch lands on the tab
  row under the open desktop panel; a blur with nothing new focused closes nothing (Safari's
  pressed buttons take no focus, and the window losing the focus). An Escape another handler took
  first (`defaultPrevented`, as a chart clearing its details does) closes nothing either, and a
  bar unmounted while open calls `onOpenChange(false)`. Inside the bar nothing closes it: chips, and
  on desktop the switch beside the button, so a filter change never closes it, whether by a press, a
  chip or back and forward (the bar stays mounted). Read the spec's "a press outside it" as outside
  the filter bar.
- **The desktop panel's size.** It is `position: absolute` under the button (`top: calc(100% +
  PANEL_GAP)`, `left: 0` in `div.filter-dropdown`, which is `position: relative`), `width:
  max-content`, and its inline `max-width` and `max-height` come from `panelLimits` (below),
  measured in a layout effect while it is open and again on the window's `resize` and on any
  `scroll` (capture, passive). `max-width` is the room from the button's left edge to the right
  edge of the page's column: `document.querySelector(".stats-main")`'s content box (its rect's
  right less its computed right padding), found on the document and not by `closest`, since from
  Phase 29C-B the bar is portalled out of `main` into the pinned slot; where the page has no
  `.stats-main` (a unit test), the window's width less 16px (`documentElement.clientWidth`, or
  `window.innerWidth` where that is 0, as in jsdom). `max-height` is the room from the panel's top
  to the window's bottom less `PANEL_MARGIN` (`documentElement.clientHeight`, or
  `window.innerHeight` where that is 0). It is `box-sizing: border-box` (the stats set it rule by
  rule), so its padding stays inside those limits, and it scrolls inside itself (`overflow-x:
  hidden; overflow-y: auto; overscroll-behavior: contain`: `hidden` and not `auto` sideways, so
  `statsPageProblems` excuses nothing inside it). Its chips wrap. In the phone layout no inline
  limit is set (the state is cleared), so the in-flow panel is as tall as its chips. `PANEL_GAP` is
  6 and `PANEL_MARGIN` 8, exported; the panel's `top` is inline, from `PANEL_GAP`, so the gap is
  written once (the review's).
- **The desktop panel's look.** `--backgroundDark`, `border-radius: 0.6em`, padding 8px 12px, the
  shadow `0 6px 16px rgba(0, 0, 0, 0.4)`, `z-index: 10` (above the page's content, which stays at 2
  or below; in Phase 29C-B the bar's own stacking context lifts it over the page as a whole). The
  chips keep today's look.
- **Desktop bar.** The bar with chips, `.filter-bar:not(.is-switch-only)` (never a rule that also
  reaches the switch-only bar), keeps its dark box and becomes one flex row (`flex-wrap: wrap;
  align-items: flex-start; gap: 8px 16px`), the dropdown, then the switch: the same row the
  switch-only bar with `beforeSwitch` uses. Phones keep today's look: the line across the column,
  the panel in a dark box under it.
- **`onOpenChange`.** `FilterBar` gains `onOpenChange?: (open: boolean) => void`, called after each
  change of its open state (never on mount). Nothing uses it in this phase; Phase 29C-B keeps its
  pinned bar shown on phones while the panel is open through it.
- **The tests that read the chips outside `FilterBar`.** `src/stats/TabsPage.test.tsx` and
  `frontend/e2e/stats-overview.spec.ts` press chips without opening the panel on desktop; this
  phase opens it there first and changes nothing else in them. In `e2e/stats-overview.spec.ts`
  its `openPanel` helper's phone-only early return goes, and with it `phoneLayout` and
  `PHONE_ONLY`, which nothing then uses: they were to stay, to keep the edit one line inside a
  file issue #144 rewrote, but #144 merged before this phase's tests were written.
- **Screenshots:** against `bigStatsData()` (ten twelve-character names) at `/stats`, the clock an
  hour after its last game, viewport shots at 1600x900 (`desktop`) and 412x915 (`phone-412`):
  `top` (the page as it opens) and `open` (after pressing the Players button; on `development`'s
  desktop, which has no button, the same page as `top`).
- **The pull request's title:** `feat(frontend): put the stats' player chips in a dropdown`.

## Global Constraints

- **The dropdown (spec), exactly:** one grey button, `filter-summary`, with `ChevronDown`,
  `aria-expanded` and `aria-controls`, on every size; "Players: 7 of 10" with the switch beside it
  on desktop and in tall windows; "Players: 7 of 8 · Bots off" across the bar with the switch in
  its panel in the phone-only query. The panel holds the "Players" label and a chip per player,
  each `aria-pressed`. On desktop and in tall windows it drops over the page from under the button,
  as wide as the page's column at most and no taller than the room below it in the window,
  scrolling inside itself; on phones it opens below the line, in the bar. It stays open while
  chips are pressed and closes on the button, on Escape (the focus back to the button) or on a
  press outside it. A filter change closes nothing.
- **The switch-only bar (`showPlayers={false}`, PLAYERS and a player's page) does not change**, in
  markup, look or behaviour.
- **The filter lives in the address**, as today: `FilterBar` keeps no copy of it, and a chip or the
  switch hands the whole next filter to `onChange` (`togglePlayer`, back to every player when the
  last chip comes back on).
- **Fit:** `checkStatsPage` passes at every `statsSizesFor` size in `desktop`, `firefox`,
  `phone-360` and `phone-412`, open and closed, 44px targets and 16px field text wherever the
  stacked query matches; phone fits checked in Playwright's Linux image too (CI's fonts).
- **Never touch:** `src/pinned/`, `PinnedBar`, `StatsApp`, `App.css`, `SiteHeader*`,
  `SoundControl*`, the lobby's, the game's and the login page's files, `pillPlacement.ts`,
  `GamesPage`, `PlayersPage`, `PlayerPage` and `e2e/layout.ts` (Phase 29A's), `TabsPage.tsx`,
  `TabRow*` and the tabs (Phases 29C-A's and 29C-B's), `backend/` and `docs/superpowers/specs/`. A
  change one of them seems to need: stop and ask.
- **ES2020** in code and tests; no `e2e/` file imports `src/constants` or anything that does.
- **Environment:** `export JAVA_HOME=<java-17-home>` (any installed Java 17, `ls
  ~/.sdkman/candidates/java`) for every `npm run e2e` run; `cd frontend && npm ci` once in the
  worktree; every browser run, and the jar the Linux image tests, on one `E2E_PORT` from 4546 to
  4999 that `lsof -nP -iTCP:<port> -sTCP:LISTEN` shows free (`<port>` below). Firefox does not
  launch on macOS here: run the `firefox` project in the Linux image (`DEVELOPMENT.md`, "Browser
  tests on Linux").
- **Branch and commits:** worktree and branch `phase-29b-players-dropdown`, cut from
  `origin/phase-29-one-stats-page` (the design), which also carries the five phases' plans and
  their `docs/PLAN.md` sections. Conventional Commits with a scope (`frontend`, `docs`, `claude`,
  `readme`, `plan`), each test in the commit with its code, files staged by name
  (`frontend/e2e/pr-shots.spec.ts` stays untracked and is deleted in Task 4). A box of Phase 29B
  in `docs/PLAN.md` is ticked in the commit that does its work. Every commit and the pull request
  say `Part of #140`, never a closing keyword near `#140`.
- **Public repo:** nothing about the home server in code, docs, commits or the pull request.

## Review Focus

1. **Safari's press on a chip** takes no focus and blurs the button: the panel must stay open,
   and so must a finger that lands outside the bar to scroll a phone. Task 2
   (`aBlurWithNothingFocusedClosesNothing`, `aPointerdownOutsideClosesNothing`) and Task 3 (the
   phone drag).
2. **A chip pressed in the open panel changes the address**, which renders `FilterBar` again with
   the new filter: the panel stays open and the chips show the new filter. Task 2
   (`aFilterChangeClosesNothing`) and Task 3 (the e2e address test).
3. **Many long names in a narrow tall window** (820x1180, 700x900): the panel wraps its chips
   inside the column and never past the window's bottom, scrolling inside itself. Task 3
   (`the open panel stays inside the window and the column`).
4. **The window crosses into the phone layout with the panel open** (a desktop window narrowed, a
   tablet turned): the panel stays open, moves into the flow and the switch into it, with one
   switch on the page throughout. Task 2 (`theLayoutChangeMovesTheSwitch`).
5. **Escape with the focus outside the bar** (after a mouse press on a chip in Safari, the focus is
   on the body): it still closes the panel and puts the focus on the button. Task 2
   (`escapeClosesItFromAnywhere`).

---

### Task 1: Start check and the "before" screenshots

**Files:**
- Modify: `docs/PLAN.md` (the Progress row of 29B reads "in progress")
- Create (never committed): `frontend/e2e/pr-shots.spec.ts`
- Create: `docs/pr/phase-29b-players-dropdown/before-{top,open}-{1600x900,412x915}.png`

- [ ] **Step 1: Check the start.** The branch has the spec, and the five plans and Phase 29A to
  29D's sections in `docs/PLAN.md` are committed (`git ls-files docs/superpowers/plans` lists the
  five; they are pushed in their own `docs(plan)` commit before this task, so 29A can start from
  them); `git log origin/development..HEAD` holds only the design's and the plans' commits, and the
  branch is rebased onto `origin/development`; `frontend/src/stats/FilterBar.tsx` has
  `filterSummary` and the `is-open` panel; `frontend/src/game/phoneLayout.ts` exports
  `usePhoneLayout` and `PHONE_LAYOUT_QUERY`. If any is missing, stop and ask. `cd frontend && npm
  ci`.
- [ ] **Step 2: Write `frontend/e2e/pr-shots.spec.ts`.** It starts with
  `test.skip(!process.env.PR_SHOTS)` and `const PREFIX = "before"`. One test, in `desktop` at
  1600x900 and `phone-412` at 412x915 (`test.info().project.name`; skip other projects):
  `stubStats(page, bigStatsData())`, `page.clock.setFixedTime` an hour after the latest `endedAt`,
  `page.goto("/stats")`, wait for the region "At a glance" and `settle(page)`, then a viewport shot
  `top`; then, if `.filter-summary` is visible, press it and wait for `.filter-panel`; a viewport
  shot `open`. Save to this worktree's
  `docs/pr/phase-29b-players-dropdown/${PREFIX}-<state>-${W}x${H}.png` (an absolute path).
- [ ] **Step 3: Take the shots** before any code changes: `cd frontend && PR_SHOTS=1
  E2E_PORT=<port> npx playwright test e2e/pr-shots.spec.ts --project=desktop --project=phone-412`.
  Expected: 2 passed, four PNGs. A second test in the same untracked spec prints, at every
  `statsSizesFor` size in `desktop` and both phone projects, PLAYERS' and the busiest player's
  page's bar, switch and search boxes as JSON, for Task 3's `the switch-only bars do not change`.
- [ ] **Step 4: Commit** `docs(plan): start phase 29b` (the Progress row), then `docs(docs): add
  phase 29b's before screenshots` (the four PNGs only).

---

### Task 2: The dropdown

**Files:**
- Modify: `frontend/src/stats/FilterBar.tsx`, `frontend/src/stats/FilterBar.css`,
  `frontend/src/stats/FilterBar.test.tsx`, `frontend/src/stats/TabsPage.test.tsx`

**Interfaces:**
- Consumes: `usePhoneLayout(): boolean` and `PHONE_LAYOUT_QUERY` from `src/game/phoneLayout.ts`;
  `togglePlayer`, `compareNames` and `StatsFilter` from `counting.ts`; `Player` from `record.ts`.
- Produces, in `FilterBar.tsx` (Phases 29C-B and 29D rely on these names):
  ```ts
  export interface FilterBarProps {
    players: Player[];
    filter: StatsFilter;
    onChange: (filter: StatsFilter) => void;
    showPlayers?: boolean;          // as today
    beforeSwitch?: ReactNode;       // as today (the switch-only bar)
    /** After each change of the panel's open state, never on mount (Phase 29C-B keeps its bar shown with it). */
    onOpenChange?: (open: boolean) => void;
  }
  export function playersSummary(players: Player[], filter: StatsFilter): string;  // "Players: 7 of 10"
  export function filterSummary(players: Player[], filter: StatsFilter): string;   // "Players: 7 of 8 · Bots off", as today
  export const PANEL_GAP = 6;
  export const PANEL_MARGIN = 8;
  export interface Edges { left: number; bottom: number }  // the review narrowed it to what panelLimits reads
  export interface PanelLimits { maxWidth: number; maxHeight: number }
  /** The open desktop panel's limits: from the button's left to the column's right, and from under the button to the window's bottom less PANEL_MARGIN; never below 0. */
  export function panelLimits(button: Edges, columnRight: number, viewHeight: number): PanelLimits;
  export function FilterBar(props: FilterBarProps): JSX.Element;
  ```
  `panelLimits` gives `maxWidth = columnRight − button.left` and `maxHeight = viewHeight −
  (button.bottom + PANEL_GAP) − PANEL_MARGIN`, each at least 0.

- [ ] **Step 1: Write the failing tests** in `FilterBar.test.tsx`. Keep today's cases that still
  hold (each chip case first presses the button `Players: 3 of 3`, since the panel is hidden until
  then; `thePhoneLine` and `unknownNumbersAreNotCounted` keep their words) and replace
  `theLineOpensThePanel` and `everyChipOff`'s button name. A `phone()` helper stubs
  `window.matchMedia` to match `PHONE_LAYOUT_QUERY` (the `fakeLayout` copy, Decisions, installed
  before the render, restored after each test). New cases:
  ```ts
  it("theButtonReadsPlayersOnDesktop")        // the button's text is exactly "Players: 2 of 3" for players 1,3 on; aria-expanded false; aria-controls = the panel's id; panel hidden
  it("theSwitchStandsBesideTheButtonOnDesktop") // the switch is a child of .filter-bar, after .filter-dropdown, not inside .filter-panel; visible while closed
  it("thePhoneLineAddsTheBots")               // phone(): button "Players: 3 of 3 · Bots off"; the switch inside .filter-panel, hidden until the button is pressed
  it("theButtonOpensAndClosesThePanel")       // press: aria-expanded true, panel not hidden, chips visible; press again: hidden
  it("chipsKeepItOpen")                       // open, press a chip: onChange called, panel still open
  it("aFilterChangeClosesNothing")            // open, rerender with another filter: still open, chips follow the new filter
  it("theSwitchKeepsItOpen")                  // desktop: open, press the switch: onChange { cpu: true }, still open
  it("escapeClosesItFromAnywhere")            // open, fire keyDown Escape on document.body: closed, document.activeElement is the button
  it("aPressOutsideClosesIt")                 // open, click on a sibling of the bar: closed; reopened, click on a chip: still open
  it("aPointerdownOutsideClosesNothing")      // open, pointerDown on a sibling of the bar with no click after it (a finger starting a scroll): still open
  it("aBlurWithNothingFocusedClosesNothing")  // open, focusOut from the button with relatedTarget null, and from a chip to the switch: still open (the review's, in place of theFocusLeavingClosesNothing)
  it("theFocusMovingOutsideClosesIt")         // open, focusOut from the switch with relatedTarget an outside button: closed, onOpenChange(false) (the review's)
  it("anEscapeTakenElsewhereClosesNothing")   // open, Escape on an element whose handler calls preventDefault: still open, the focus not moved (the review's)
  it("aBarThatGoesWhileOpenSaysItClosed")     // open, unmount: onOpenChange(false); unmounted closed: never called (the review's)
  it("onOpenChangeFollowsTheState")           // called with true on open, false on Escape; never on mount
  it("theLayoutChangeMovesTheSwitch")         // open on desktop, then the stub flips to phone and fires "change": still open, exactly one switch, now inside the panel
  it("panelLimitsFitsTheRoom")                // panelLimits({left:100, top:50, right:260, bottom:90}, 1084, 720) → { maxWidth: 984, maxHeight: 616 }; a column right of 50 → maxWidth 0
  it("theOpenPanelTakesItsLimits")            // desktop, no .stats-main: open with the button's getBoundingClientRect stubbed to {left:100,top:50,right:260,bottom:90} and window.innerWidth/innerHeight 1024/768 (jsdom's clientWidth/clientHeight are 0): maxWidth "908px" (1024 − 16 − 100) and maxHeight "664px" (768 − 96 − 8); with a .stats-main whose rect's right is 900 and right padding 12px: maxWidth "788px"
  it("thePhonePanelHasNoLimits")              // phone: open, the panel's style has no maxWidth or maxHeight; open on desktop, then flip to phone: both cleared
  it("theSwitchOnlyBarDoesNotChange")         // showPlayers={false}: no button, no panel, no group; the switch alone (today's showPlayersFalseShowsTheSwitchAlone), with beforeSwitch first
  ```
  In `TabsPage.test.tsx`, `showsTheFilterTheTabRowAndTheRoutesTab` and
  `aChipChangeKeepsTheRestOfTheFilter` press the button `Players: …` before reading the group;
  nothing else there changes.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/FilterBar.test.tsx
  src/stats/TabsPage.test.tsx`. Expected: FAIL (no `playersSummary`, `panelLimits` or button on
  desktop).
- [ ] **Step 3: Implement** as in Decisions and Interfaces. The open state is `FilterBar`'s; the
  document listeners (`click` in the capture phase, `keydown`) are added only while it is open and
  removed on close and unmount; `onOpenChange` is called from the code that changes the state, never
  from an effect on mount. The measuring is a `useLayoutEffect` keyed on the open state and the
  layout, storing `{ maxWidth, maxHeight }` in state only when it changes (as `RosterPill` keeps a
  place), so it never loops. Comments in the file's style: what each part is for, not how.
- [ ] **Step 4: The CSS** in `FilterBar.css`: `.filter-panel[hidden] { display: none }`; the
  desktop row and the panel's absolute place, look and overflow (Decisions); the phone-only block
  keeps today's line and in-flow panel (the panel's dark box) and undoes the absolute place; every
  flex child with text keeps `min-width: 0`; the stacked query's 44px rule covers the button on
  every size it matches. Remove the rules that hid the button on desktop.
- [ ] **Step 5: Run** the two files again, then `cd frontend && npm test -- --run`. Expected: PASS,
  every other suite unchanged (PlayersPage's and PlayerPage's switch-only cases included).
- [ ] **Step 6: Commit** `feat(frontend): put the stats' player chips in a dropdown` (FilterBar's
  three files and `TabsPage.test.tsx`), ticking 29B's first box.

---

### Task 3: The dropdown in the browser

**Files:**
- Modify: `frontend/e2e/stats-engine.spec.ts` (its filter tests only), `frontend/e2e/stats-overview.spec.ts`
  (its `openPanel` helper only)

**Interfaces:**
- Consumes: `bigStatsData`, `checkStatsPage`, `statsSizesFor`, `stubStats` from `e2e/stats.ts`;
  `settle` from `e2e/lobby.ts`; `NARROW_PHONE` from `e2e/layout.ts`.

- [ ] **Step 1: Write the tests** in `stats-engine.spec.ts`; its `openPanel` helper opens the panel
  at every size (not only on phones), and `summary` keeps reading `.filter-summary`:
  - `the tab row and the filter fit every stats size` keeps its name and its tab-row checks (Phase
    29C-B replaces them), and at every size and both addresses also opens the panel (press, wait for
    `.filter-panel` visible), runs `checkStatsPage` and closes it, not on phones only.
  - `the open panel stays inside the window and the column`: `bigStatsData()` at every
    `statsSizesFor` size, panel open: its box inside the window (left ≥ 0, right ≤
    `clientWidth`, bottom ≤ `clientHeight` + 0.5 where the phone-only query does not match); where
    it does not match, its left equal to the button's (±0.5px) and its right edge at most
    `.stats-main`'s content box's right + 0.5; and every chip's left and right inside the panel's.
    The review added, where the phone-only query does not match: the tab row's top the same with
    the panel open as closed (it lies over the page), its top `PANEL_GAP` under the button and its
    bottom at most the window's height less `PANEL_MARGIN`.
  - `a long list scrolls inside the panel` (`desktop` and `firefox`, at 1280x720 and 820x1180):
    `bigStatsData()` with its seats spread over 60 players, `WWWWWWWWWW01` to `WWWWWWWWWW60`, each
    in at least one counted game (built in the test by renumbering seats round-robin): open, the
    panel's `scrollHeight` greater than its `clientHeight`, its bottom at most the window's
    `clientHeight` − `PANEL_MARGIN` + 0.5, its right at most the column's right + 0.5, its
    `scrollWidth` at most its `clientWidth` (nothing sideways), and `checkStatsPage` passes; a
    wheel over it (`page.mouse.wheel`) scrolls the panel and leaves `scrollY` at 0.
  - `the bar does not grow with the players`: at every `statsSizesFor` size, the closed
    `.filter-bar`'s height is the same (±0.5px) with `bigStatsData()`'s ten long names as with
    `SMALL`'s three; and where the phone-only query does not match, the button and the switch on
    one line (tops within 1px).
  - `the switch-only bars do not change`: at every `statsSizesFor` size, PLAYERS' (`/players`) and
    a player's page's `.filter-bar` box, its switch's box and PLAYERS' search box are
    the boxes `development` draws, kept as literals in the test from Task 1, Step 3's recording,
    each to ±0.5px. As built (the review's): the height of the bar's content box and the places in
    it, by layout, and the bar's place and padding in the column only while the bar is in it, as
    29A moves these bars into its band; neither the switch's width nor the desktop search box's
    height, which each browser's text sets (Firefox's search box is 32px, Chromium's 30.8px); and
    player 1's page, as every player's page draws the same bar.
  - `the filter and the CPU toggle change the address` as today, plus: after the chip press the
    panel is still open (`toBeVisible`), and after `page.goBack()` too.
  - `the Players dropdown opens and closes`, in place of `phones fold the filter into one line`,
    at every `statsSizesFor` size (the review's: first at the project's own viewport, and
    `NARROW_PHONE` in `phone-360`): the button reads
    `/^Players: \d+ of \d+$/` where the phone-only query does not match and `/^Players: \d+ of \d+ ·
    Bots (off|on)$/` where it does; the group is hidden until the button is pressed; the switch is
    visible while closed except on phones, where it shows once the panel is open; a chip press
    keeps the panel open; Escape closes it and the button is focused; reopened, a click on the
    region "At a glance" closes it; reopened, a Tab from the switch reaches the tab row and closes
    it (the review's). In the phone projects, reopened, a finger drag that starts
    outside the bar (Playwright's `touchscreen` only taps, so send `Input.dispatchTouchEvent`'s
    `touchStart`, `touchMove` steps and `touchEnd` through a CDP session) scrolls the page and
    leaves the panel open. (Its sizes cover the phone line in `desktop` and `firefox`, which a
    412x915 check of its own did before the review.)
  - `every flex and grid child with text can shrink` and `the grey controls share one look` open
    the panel at every size first. In the second, the button's face at rest is `#6e655e` at every
    size; the keyboard part starts from the switch (focused with `focus()`) and `Shift+Tab`
    reaches the last chip "Cy" with the panel open (on desktop the panel sits before the switch
    in the bar). Where the test pressed the folded line closed before pressing the Bo chip, it now
    presses `Escape`, checks the panel is closed and the button focused, and opens it again with
    the button before the Bo chip. As built (the review's): the Tab from the switch to the tab
    row has closed the panel by then, so it checks the panel is closed and opens it again with
    the button; the dropdown's own test presses Escape.
  In `stats-overview.spec.ts`, its `openPanel` helper drops its phone-only early return, and with
  it the helpers nothing else used (Decisions).
- [ ] **Step 2: Run** `cd frontend && E2E_PORT=<port> npm run e2e -- --project=desktop
  --project=phone-360 --project=phone-412 e2e/stats-engine.spec.ts e2e/stats-overview.spec.ts`.
  Expected: PASS. Then every stats spec in those three projects (`e2e/stats-`). Expected: PASS.
- [ ] **Step 3: Run Linux's fonts and Firefox.** Serve the jar on the host with
  `TEST_SIGN_IN=true` on `<port>` and run `--config playwright.linux.config.ts` for `firefox`,
  `phone-360` and `phone-412` with `e2e/stats-` in the Playwright image (`DEVELOPMENT.md`, "Browser
  tests on Linux", `E2E_PORT=<port>`). Expected: PASS.
- [ ] **Step 4: Commit** `test(frontend): check the players dropdown in the browser`, ticking 29B's
  second box.

---

### Task 4: Docs, review, the "after" shots and the pull request

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `docs/PLAN.md`
- Create: `docs/pr/phase-29b-players-dropdown/after-{top,open}-{1600x900,412x915}.png`
- Delete: `frontend/e2e/pr-shots.spec.ts`

- [ ] **Step 1: `CLAUDE.md`.** The `FilterBar` sentence under the stats engine: the dropdown on
  every size (`filter-summary`, "Players: 7 of 10" with the switch beside it, the phone line with
  the switch in the panel), the panel over the page on desktop and in tall windows (`panelLimits`,
  `PANEL_GAP`, `PANEL_MARGIN`), what closes it, `onOpenChange`, `playersSummary`, and the
  switch-only bar as before. `stats-engine.spec.ts`' description: the dropdown's checks. Under
  Pointers, the one-page design: "one stats page, a stat search and pinned headers (#140, Phases
  29A to 29D): `docs/superpowers/specs/2026-12-11-one-stats-page-design.md`". Fix every sentence
  the phase made stale (search for `filter-panel`, "folds", "a chip per player").
- [ ] **Step 2: `README.md`.** The filter bullet: the chips are in a Players dropdown ("Players: 7
  of 10") beside the Bots switch; on phones it still folds into one line. The README's stats images
  show a player's page and the phone's folded line, which do not change.
- [ ] **Step 3: Review.** Run the `code-review` skill against `origin/development` with the spec's
  Phase 29B and this plan as the spec (CLAUDE.md's Workflow and "Issue work" say the rest). Fix
  every finding, Minor ones included, or write down why it needs no change; re-run the tests the
  fixes touch.
- [ ] **Step 4: The "after" shots.** Set `PREFIX = "after"` in `pr-shots.spec.ts`, run it as in
  Task 1, Step 3, then delete the spec. Expected: four PNGs; the phone's `top` matches its "before".
- [ ] **Step 5: Verify.** `cd frontend && npm test -- --run && npm run build && npm run
  first-download` (the game's first download unchanged: `FilterBar` is in the stats chunk);
  `cd backend && ./gradlew test` (nothing there changed, but CI runs it). Keep the counts.
- [ ] **Step 6: Commit and push.** `docs(claude): describe the players dropdown`, `docs(readme): say
  the stats' players are in a dropdown`, `docs(docs): add phase 29b's after screenshots`, ticking
  29B's docs box and its acceptance's tests box (Step 5 and Task 3's runs have passed) in the first;
  then `git push -u origin phase-29b-players-dropdown`.
- [ ] **Step 7: Open the pull request** with the title from Decisions and a body in
  this order (Before and after, a row per state and size, linked by raw URL pinned
  to the pushed head; Changes, which also list the five plans and the five `docs/PLAN.md` sections
  this branch carries; Decisions; Review; Tests with the counts; Docs), ending `Part of #140`.
- [ ] **Step 8: CI.** Watch it to green (CLAUDE.md's "Issue work", "CI and merging"). Tick "PR
  merged into `development`" in Phase 29B's section in the last commit before the merge
  (`docs(plan): mark phase 29b merged`), push, and see CI green again. The merge is a yes in chat
  (`gh pr merge --squash --admin --match-head-commit`), then the image check of "Issue work",
  "After a merge". Phase 29C-A starts once 29A and 29B have merged.

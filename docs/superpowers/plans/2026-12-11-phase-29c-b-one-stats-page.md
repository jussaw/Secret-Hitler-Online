# Phase 29C-B: One stats page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/stats` and `/stats/<tab>` show all seven stats sections on one scrolling page, under a
pinned bar of the filter and section buttons that jump to each section and light the one on screen.

**Architecture:** `StatsPage` replaces `TabsPage`: it puts the filter (Phase 29B's dropdown) and a
new `SectionNav` in Phase 29A's `PinnedBar`, and draws every tab's component in a
`section#stats-<tab>` under a heading. Around the sections it sets Phase 29C-A's title level to 4,
so the headings nest (sections `h2`, the tabs' groups `h3`, cards `h4`). `navigate` learns to leave
the scroll to the page and remembers where each history entry was left, so the page can scroll to a
section on a press or a load and put the reader back on back and forward. The sections read the
stats through `useDeferredValue`, so the bar answers a filter change at once.

**Tech Stack:** React 18 (`useDeferredValue`, `memo`, context), TypeScript 5, CSS, Vitest with
Testing Library, Playwright (macOS and its Linux image). No new dependency.

**Spec:** [`docs/superpowers/specs/2026-12-11-one-stats-page-design.md`](../specs/2026-12-11-one-stats-page-design.md),
"One page *(Phases 29C-A and 29C-B)*", "Pinned bars" (the stats bar and the slide-away's
keep-shown cases), "Testing" (29C-B), "Phasing", "Names the phases share" and "Left to the
builder". Phase 29C-B's section of [`docs/PLAN.md`](../../PLAN.md) holds the boxes this plan
ticks. It builds on Phase 29C-A's `StatGroup`, `TitleLevelContext`, `TABS`' `heading` and the
browser tests' scope ([plan](2026-12-11-phase-29c-a-stat-groups.md), Tasks 2 and 3 Interfaces),
Phase 29A's `src/pinned/` and `stats/PinnedBar.tsx`
([plan](2026-12-11-phase-29a-pinned-headers.md), Task 2 and Task 4 Interfaces) and Phase 29B's
`FilterBar` ([plan](2026-12-11-phase-29b-players-dropdown.md), Task 2 Interfaces); Phase 29D
([plan](2026-12-11-phase-29d-stat-search.md)) builds on this phase's Interfaces.

## Decisions

The spec settles what players see; these settle what it leaves to the build.

- **When.** This phase starts once 29C-A has merged (after 29A and 29B; #142 and #144 have
  merged too). It branches from `origin/development` and reads 29A's, 29B's and 29C-A's code there
  before Task 2. #144's crosshair tests in `stats-overview.spec.ts` (`CROSSHAIR_GAME`,
  `crosshairTooltip`, `pointAt` and `expectTooltipInsideChart` in `e2e/stats.ts`) read OVERVIEW's
  Rating history, which this phase moves down a longer page (Decisions' table).
- **Files.** Created: `stats/StatsPage.tsx` and `StatsPage.css`, `stats/SectionNav.tsx` and
  `SectionNav.css` (the tab row's look, from `TabRow.css`), their tests,
  `stats/statsPage.speed.test.ts`, and `e2e/stats-page.spec.ts`. The unit tests that draw the page
  render it through 29A's `src/stats/testPinnedSlot.tsx` (`renderWithSlot`), as the bar is
  portalled. Deleted: `TabsPage.tsx`,
  `TabsPage.css`, `TabsPage.test.tsx`, `TabRow.tsx`, `TabRow.css`, `TabRow.test.tsx`. `StatsApp`'s
  `PAGES.tab` becomes `StatsPage` (the one line this phase changes in `StatsApp.tsx`, which 29A
  owns).
- **Groups and levels are 29C-A's.** `StatsPage` provides `TitleLevelContext` 4 around every
  section, so each tab's `StatGroup` headings are `h3` and its cards' titles `h4`; each section's
  own heading is its `TABS` entry's `heading`. The tabs' files do not change here.
- **`StatsPage`'s markup.** `<PinnedBar keepShown={panelOpen}>` holding `div.stats-bar`:
  `div.stats-bar-row` (the `FilterBar`, with `onOpenChange` setting `panelOpen`; Phase 29D adds
  its search box after it) and `SectionNav`. Then, inside `TitleLevelContext.Provider value={4}`,
  `div.stats-sections` (`aria-busy="true"` while the deferred stats lag the address's) holding a
  memoized `StatsSection` per `TABS` entry: `section#stats-<id>.stats-section`
  (`aria-labelledby` its heading) with `h2.stats-section-heading#stats-<id>-heading` and the
  tab's component given the deferred stats. A chip or the switch calls `navigate(pathname +
  filterSearch(next))`, as `TabsPage` did.
- **The bar's look.** Desktop and tall windows: `.stats-bar-row` one flex row (`flex-wrap: wrap;
  align-items: flex-start; gap: 8px 16px`), then the section buttons wrapping, 8px below. Phones:
  the Players line across the bar, then the buttons in one row that scrolls sideways
  (`overflow-x: auto`, as `TabRow.css` did), 8px below. In the band, the phone panel's own dark
  box matches the band's colour, so its chips read as part of the bar; nothing restyles it.
- **The section heading.** `h2.stats-section-heading`: the header font (`--headerFont`), 32px (28px
  in the phone-only query), `line-height: 1.2`, `--headerTextColor`, normal weight and style,
  margin `8px 0 0` (the first section's 0), `overflow-wrap: anywhere`. `StatsPage.css`:
  `.stats-sections` a flex column, `gap: 32px` (24px in the phone-only query), `min-width: 0`;
  each `.stats-section` a flex column of its heading and its tab, `gap: 16px` (8px on phones), as
  `TabsPage.css`' column had; and every child of both `min-width: 0`, so a long name wraps inside
  its column.
- **`SectionNav`** draws `nav.section-nav[aria-label="Stats sections"]` of seven `StatsLink`s,
  `a.button-link.section-link` (`.stats-grey` unless lit), labelled `TABS`' `label`, each to
  `routePath({ page: "tab", tab: id }) + search`. A plain click (button 0, no Ctrl, Meta, Shift or
  Alt) calls `preventDefault`, then `usePinnedBar().hold()`, then `onPress(id)`; any other click is
  the browser's. The lit one has `aria-current="location"`, and `SectionNav.css`' rules copied from
  `TabRow.css` select `[aria-current="location"]` where those selected `[aria-current="page"]`. On
  phones the row scrolls itself (never the page) to keep the lit one in view, again once
  `document.fonts.ready` resolves, as `TabRow` did. 44px targets wherever the stacked query matches.
- **A press** (`StatsPage`'s `onPress(id)`): the button is lit at once and held lit by a timer
  that starts at the press and ends `HOLD_QUIET_MS` (150, from `src/pinned/useSlideAway.ts`) after
  the last scroll event since (or after the press when no scroll comes, as on a page too short to
  move); then the lit rule takes over. A second press restarts it for its own button.
  `navigate(routePath(...) + search, { scroll: "none" })`; then OVERVIEW scrolls the window to 0,
  and any other section calls `heading.scrollIntoView({ block: "start", behavior })`, which
  `scroll-padding-top` (29A) lands just under the bar. `behavior` is `"auto"` under
  `prefers-reduced-motion: reduce`, else `"smooth"`. The press scrolls in its own handler; the
  page's scroll effect (below) never runs for it.
- **`navigate(pathAndSearch, options?)`**: `options.scroll` is `"top"` (the default, today's
  behaviour: to the top for a new path) or `"none"` (no scroll). Before it pushes, it saves the
  window's `scrollY` in the entry being left (`history.replaceState({ ...history.state,
  statsScrollY }, "")`). `history.scrollRestoration` is never set.
- **`lastNavigation()`** gives `"load"` until the first `navigate` or `popstate`, then `"push"` or
  `"pop"` for the latest; a document whose navigation entry
  (`performance.getEntriesByType("navigation")[0]?.type`) is `"back_forward"` starts at `"pop"`
  (Back or Forward from another site, or from the login page's plain links, which load the page
  anew with the entry's `history.state` kept), and a reload starts at `"load"`. `routes.ts`
  registers its own `popstate` listener when it loads, so the kind is right before any component
  listens, and exports `resetNavigationForTests()` (back to `"load"`), which `routes.test.ts` and
  `StatsPage.test.tsx` call in `beforeEach`.
- **The place stays fresh.** While the stats page is mounted, it writes the window's `scrollY` into
  the current entry (`statsScrollY`, by `history.replaceState({ ...history.state, statsScrollY },
  "")`) once the scroll has been still for `HOLD_QUIET_MS`, so an entry left by the browser's own
  Back, a plain link or closing the tab keeps where the reader was, not where the last `navigate`
  left it. One write per pause, never one per scroll event (browsers limit `replaceState`'s
  rate).
- **Where the page scrolls itself**: only on mount and on a pop, never for a press (its handler
  scrolls) or a filter change (a push with the same path, which scrolls nothing). It lands once the
  records' first draw has settled: after the layout effect that sees the sections drawn, two
  animation frames, so the charts' first measure (`useChartWidth`, which draws again at its width)
  has moved what it moves.
  - On mount after a `"load"` or a `"push"` (a link from another page): a section address puts its
    heading under the bar at once (`behavior: "auto"`); `/stats` does nothing (a load leaves the
    browser's place, a push came with `navigate`'s scroll to the top).
  - On mount or a route change after a `"pop"`: to the entry's `statsScrollY` when it has one;
    without one (an entry made before this phase, or by a load), as a load.
  - Once `document.fonts.ready` resolves after a landing, it lands again on the same target unless
    the reader has scrolled since: a `wheel`, `touchmove`, `keydown` or `pointerdown` on the window
    since the landing (capture, passive). Scroll events alone never count, since the browser's
    scroll anchoring moves `scrollY` itself as the fonts swap in.
- **The lit section** (`litSection(tops, pinnedTop, atEnd)`, pure, exported from
  `SectionNav.tsx`): `tops` the shown sections' ids and `getBoundingClientRect().top` in order;
  the last whose top ≤ `pinnedTop + 1`, the first when none has, `overview` when none is shown
  (Phase 29D can hide them all), and the last when `atEnd`
  (`scrollY + innerHeight ≥ scrollHeight − 1`). `pinnedTop` is `--pinned-top` read from the
  document's root (`parseFloat`, 0 when unset). `StatsPage` runs it on `scroll` and `resize`
  (passive, one per animation frame) and after each draw.
- **Speed.** `StatsSection` is `memo` on its tab and the deferred stats, so a render of the bar
  (a press, an open panel, Phase 29D's keystrokes) draws no section again. The speed guard runs
  every module the sections call (`computeOverview`, `computeRoles`, `computeCards`,
  `computeVotes`, `computePowers`, `computeRivals`, `computeEndings`, `computeActivity`,
  `computeTiming`, `fastestVoter`, `computeRecords`, `trophyHolders(computeTrophies(…))`) inside
  `timeOnThread` and holds `ms` under 1,000. Its context is a fresh `buildStats(generateData(1000,
  7), DEFAULT_FILTER)` made before the timed part and read by no module before it, so the modules'
  memos (keyed on the counted games) start empty and the guard times real work.
- **The browser tests on one page.** 29C-A gave `checkStatsPage`, `statsPageProblems` and
  `expectWholeTables` a `scope`, `e2e/stats.ts` a shared `card(page, name, scope)`, and each tab's
  spec a `const SCOPE = ".stats-main"` that every check and card look-up passes. Task 4 sets each
  `SCOPE` to `"#stats-<tab>"` and opens its section's address: on the one page names repeat
  across sections (Player of the month, Ratings, Wins, Games, Sessions, and Teammates, Opponents
  and Who trusts whom twice in RIVALS) or match by part (Current streak and Current streaks).
- **Each spec on the one page** (Task 4), and what replaces what it loses:

  | Spec | Changes |
  |---|---|
  | `stats-shell` | `open`'s `ready` for the stats home is the section heading "Overview" in `main` (the buttons are in the bar now); `moveTo` stays; `back, forward, reload and a deep link` checks `#stats-overview` and the button OVERVIEW lit; `the stats home` fits as the whole page. |
  | `stats-engine` | its tab-row tests go (below); `the tab row and the filter fit every stats size` becomes `the bar fits every stats size` (`checkStatsPage(page, size, ".stats-top")`); `every flex and grid child with text can shrink` walks `.stats-top *` and `.stats-main *`; `the grey controls share one look` reads the section buttons in the bar. |
  | `stats-overview` | `SCOPE` `#stats-overview` (`card` and `ratingHistory`); the crosshair tests' `pointAt` positions are relative to the chart, so they hold once the chart is scrolled into view (`scrollIntoViewIfNeeded` before each). |
  | `stats-roles` | `NO_GAMES` counted inside `#stats-roles`; `the tab row opens ROLES & CARDS and keeps the filter` becomes `the section button brings ROLES & CARDS under the bar and keeps the filter`, its sub-headings level 3. |
  | `stats-votes` | `.votes-tab` look-ups unchanged (inside its section); the no-game case counts its 26 lines inside `#stats-votes`. |
  | `stats-rivals` | each of RIVALS' and ENDINGS' cases opens its own address and scopes to its section; `stuckChildren` walks its section. |
  | `stats-activity` | scoped to `#stats-activity`; the twenty-load test (`test.slow()` already) opens `/stats/activity` and reads Decision times inside the section. |
  | `stats-records` | scoped to `#stats-records`; the time-zone cases read the players of the month inside it. |
  | `stats-names` | `PAGES` lists `/stats` once (the seven tab addresses draw one page) beside GAMES, a game, PLAYERS and a player; the overlap check scopes to `.stats-main`. |
  | `stats-sort` | its `card` look-ups (29C-A's, at `.stats-main`) scope to the section its test opens. |

- **The deleted tests' successors.** `TabRow.test.tsx`' `sevenTabsInOrder`, `noFilterNoSearch`
  (a link with no filter has no `?`), `onlyTheCurrentTabIsMarked` and
  `scrollsOnlyTheRowToTheCurrentTab` become `SectionNav.test.tsx`' `sevenLinksCarryingTheFilter`,
  `noFilterNoSearch`, `theLitOneIsTheLocation` and `scrollsOnlyTheRowToTheLitOne`;
  `TabsPage.test.tsx`' `showsTheFilterTheTabRowAndTheRoutesTab`, `eachRouteShowsItsTab`,
  `aFilterChangeStaysOnTheTab`, `aChipChangeKeepsTheRestOfTheFilter`, `theTabsCarryTheFilter`,
  `theTabsCarryTheFilterAsTheAddressSpellsIt` and `nothingUntilTheRecordsArrive` become
  `StatsPage.test.tsx`' `putsTheFilterAndButtonsInTheBar`, `aSectionAddressLightsItsButton`,
  `aChipChangesTheAddressAndKeepsThePath`, `aChipChangeKeepsTheRestOfTheFilter`,
  `theButtonsCarryTheFilter`, `theButtonsCarryTheFilterAsTheAddressSpellsIt` and
  `nothingUntilTheRecordsArrive`; `stats-engine.spec.ts`' `the tabs keep the filter`, `a link to
  a tab shows that tab in the row` and, on phones, the row's one sideways line become
  `stats-page.spec.ts`' `the section buttons keep the filter`, `a section address lights its
  button` and `on phones the buttons scroll sideways in one row`.
- **Unit tests of the page in jsdom.** Every rect is 0 and `scrollHeight` 0, so `atEnd` is always
  true there and the lit rule lights RECORDS once a press's hold ends: a test of a press checks
  the button lit at once (before the hold), presses a section other than RECORDS (VOTES), and a
  test of the lit rule stubs `documentElement.scrollHeight` and the headings' rects. jsdom has no
  `Element.prototype.scrollIntoView` and no `document.fonts`: the tests stub the first (`vi.fn()`
  on the prototype, restored after) and the page reads `document.fonts?.ready`. `aria-busy` is
  read by a `MutationObserver` on `.stats-sections` registered before the chip's press, which
  sees it set and then removed.
- **Screenshots:** against `bigStatsData()`, the clock an hour after its last game, viewport shots
  at 1600x900 (`desktop`) and 412x915 (`phone-412`): `/stats` at its top (`top`), `/stats/roles`
  as it opens (`roles`), and, after the press of RECORDS, the page under the bar (`records`; on
  `development` the RECORDS tab). The pull request also quotes the page's first draw (Task 5),
  measured from the navigation entry's `responseEnd` to the moment the last section's last card
  is in the DOM.
- **README image.** `docs/images/stats-phone.png` shows the tab row; it is taken again at 412x915
  from `/stats` against `bigStatsData()` as it opens, its `alt` text describing the bar.
- **The pull request's title:** `feat(frontend): show every stats section on one page`.

## Global Constraints

- **One page (spec), exactly:** `/stats` and `/stats/<tab>` draw the bar and the seven sections in
  `TABS`' order, each `section#stats-<tab>` named by its `h2.stats-section-heading`; sections `h2`,
  sub-headings `h3`, card titles `h4` on this page, `h3` elsewhere; every heading looks as today.
  The route keeps `{ page: "tab", tab }`; `TABS` and `TabId` keep their names.
- **Section buttons (spec):** a `nav` "Stats sections" of seven links in the tab row's look and
  labels, each to its section's address with the filter; a modified or middle click opens it in a
  new tab; the lit one orange with `aria-current="location"`, the others grey; on phones the row
  scrolls sideways to keep it in view; 44px targets wherever the stacked query matches. A press
  pushes one entry (none for the same address), keeps the search, scrolls the heading to just
  under the bar (smoothly, or at once with reduced motion), OVERVIEW to the top; the pressed button
  lit at once.
- **Addresses (spec):** a load or reload of `/stats/<tab>` lands at its section once the records
  are drawn, again after the web fonts unless the reader scrolled; `/stats` where the browser puts
  it; back and forward return to the place left (after a press, a chip press, a player's or a
  game's page); a filter change keeps the scroll; scrolling never changes the address; GAMES and
  PLAYERS keep #98's behaviour.
- **The lit section (spec):** the last shown section whose top has reached the bar's bottom edge,
  the first at the top of the page, the last at its end.
- **Drawing (spec):** every section draws when the records arrive; a filter change updates the bar
  at once and the sections after, with `aria-busy` while they lag.
- **The tabs' files do not change** (29C-A grouped them) but for comments that name what this
  phase deletes (Task 3) and a heading rule a screen shows needs a declaration (29C-A's title-level
  check should have caught it: say so in the pull request); each tab's unit tests still test it
  alone, unchanged.
- **The stats stay a chunk of their own** (`npm run first-download` unchanged).
- **Fit:** `checkStatsPage` passes on the whole page at every `statsSizesFor` size in `desktop`,
  `firefox`, `phone-360` and `phone-412`, and every `expectWholeTables` case holds where it does
  today; phone fits checked in Playwright's Linux image too.
- **Never touch:** `src/pinned/`, `PinnedBar*`, `FilterBar*` (use their Interfaces as they are; a
  change one seems to need: stop and ask), `backend/`, `docs/superpowers/specs/`. Phase 29D's
  `statSearch.ts` and search box are not started here.
- **ES2020** in code and tests; no `e2e/` file imports `src/constants` or anything that does.
- **Environment:** `export JAVA_HOME=<java-17-home>` for every `npm run e2e` run; `cd frontend &&
  npm ci` once; one `E2E_PORT` from 4546 to 4999 that `lsof -nP -iTCP:<port> -sTCP:LISTEN` shows
  free (`<port>` below). Firefox does not launch on macOS here: run `firefox` in the Linux image
  (`DEVELOPMENT.md`, "Browser tests on Linux").
- **Branch and commits:** worktree and branch `phase-29c-b-one-stats-page`, from
  `origin/development`. Conventional Commits with a scope, each test with its code, files staged
  by name (`frontend/e2e/pr-shots.spec.ts` stays untracked). A box of Phase 29C-B in `docs/PLAN.md`
  is ticked in the commit that does its work. Every commit and the pull request say `Part of
  #140`, never a closing keyword near `#140`.
- **Public repo:** nothing about the home server in code, docs, commits or the pull request.

## Review Focus

1. **A press while the page is still settling** (a press of ACTIVITY just after a load, before the
   web fonts come, or while a smooth scroll is under way): the heading ends just under the bar and
   ACTIVITY stays lit; a press of another button mid-scroll goes to that one. Task 4 (`a press
   mid-scroll goes to the last button pressed`).
2. **The last, short section** (RECORDS at a tall window, or every section short under
   `?players=`): RECORDS is lit after its press and stays lit at the page's end. Task 2
   (`litSection`'s `atEnd` case) and Task 4 (`the last section stays lit at the page's end`).
3. **Back after following a name link from deep in the page** (a player's name in RIVALS' People
   table), and Back from another site into a deep section: the stats page comes back with every
   section drawn and the place where it was under the bar, not at the top, even when the web fonts
   come late. Task 4 (`back from a player's page returns to the card`, `back from another document
   returns to the place`, `the fonts coming late keep the landing`).
4. **A chip pressed far down the page** on a slow device: the bar updates at once, the page does
   not jump while the sections catch up, and back undoes the filter at the same place. Task 4
   (`a chip far down keeps the place, and back undoes it there`).
5. **A modified click on a section button** (Ctrl, Cmd, Shift, Alt or the middle button): a new
   tab opens at that section's address with the filter, and this page neither scrolls nor pushes.
   Task 2 (`aModifiedClickIsTheBrowsers`).

---

### Task 1: Start check and the "before" screenshots

**Files:**
- Modify: `docs/PLAN.md` (the Progress row of 29C-B reads "in progress")
- Create (never committed): `frontend/e2e/pr-shots.spec.ts`
- Create: `docs/pr/phase-29c-b-one-stats-page/before-{top,roles,records}-{1600x900,412x915}.png`

- [ ] **Step 1: Check the start.** `origin/development` has 29C-A's `stats/StatGroup.tsx`,
  `TitleLevelContext` in `StatCard.tsx`, `heading` in `TABS` and `checkStatsPage`'s `scope`, with
  the Interfaces its plan gives; `src/pinned/usePinnedTop.ts`, `src/pinned/useSlideAway.ts`,
  `stats/PinnedBar.tsx` and `stats/testPinnedSlot.tsx` with the Interfaces 29A's plan gives;
  `FilterBar` with `onOpenChange` and `playersSummary`; and #144's crosshair, checked by its code:
  `frontend/src/stats/charts/LineChart.css` exists and `frontend/e2e/stats.ts` exports
  `crosshairTooltip`. If any is missing, stop and ask. `cd frontend && npm ci`.
- [ ] **Step 2: Write `frontend/e2e/pr-shots.spec.ts`** (`test.skip(!process.env.PR_SHOTS)`, `const
  PREFIX = "before"`) for Decisions' three states in `desktop` and `phone-412`; on `development`
  the `records` state opens the RECORDS tab. Save viewport shots to this worktree's
  `docs/pr/phase-29c-b-one-stats-page/${PREFIX}-<state>-${W}x${H}.png`. Also, in `desktop` only, a
  test `first draw` that loads `/stats` five times (`stubStats` with `bigStatsData()`, a page of
  its own each time) and logs the median of the time from the navigation entry's `responseEnd` to
  the moment the last section's last card is in the DOM (on `development`, OVERVIEW's "Latest
  games" card; after, `#stats-records`' last `.stats-card`), read in the page by a
  `MutationObserver` installed with `page.addInitScript` that stores `performance.now()` the first
  time the card is there.
- [ ] **Step 3: Run** `cd frontend && PR_SHOTS=1 E2E_PORT=<port> npx playwright test
  e2e/pr-shots.spec.ts --project=desktop --project=phone-412`. Expected: six PNGs and the median,
  kept for the pull request.
- [ ] **Step 4: Commit** `docs(plan): start phase 29c-b`, then `docs(docs): add phase 29c-b's before
  screenshots`.

---

### Task 2: `navigate`'s scroll, the section buttons and the lit rule

**Files:**
- Create: `frontend/src/stats/SectionNav.tsx`, `SectionNav.css`, `SectionNav.test.tsx`
- Modify: `frontend/src/stats/routes.ts` (`TAB_IDS`' comment, "in the tab row's order", becomes
  the sections' order, too), `frontend/src/stats/routes.test.ts`

**Interfaces:**
- Consumes: `StatsLink`; `routePath`, `TabId`; `TABS` (29C-A); `usePinnedBar` from
  `stats/PinnedBar.tsx` (29A).
- Produces (29D adds `counts` to `SectionNav`'s props):
  ```ts
  // routes.ts
  export interface NavigateOptions { scroll?: "top" | "none" }
  export function navigate(pathAndSearch: string, options?: NavigateOptions): void;
  export type NavigationKind = "load" | "push" | "pop";
  export function lastNavigation(): NavigationKind;
  export function resetNavigationForTests(): void;
  export const SCROLL_STATE_KEY = "statsScrollY";
  // SectionNav.tsx
  export interface SectionNavProps { lit: TabId; search: string; onPress: (id: TabId) => void }
  export function SectionNav(props: SectionNavProps): JSX.Element;
  export interface SectionTop { id: TabId; top: number }
  export function litSection(tops: SectionTop[], pinnedTop: number, atEnd: boolean): TabId;
  ```

- [ ] **Step 1: Write the failing tests.**
  - `routes.test.ts` (`resetNavigationForTests()` in `beforeEach`): `navigateCanLeaveTheScroll`
    (`window.scrollTo` spied: a new path with `{ scroll: "none" }` calls it never; with no
    options, once with `(0, 0)` as today); `navigateSavesThePlaceItLeaves` (`window.scrollY`
    defined as 640, `history.replaceState` and `pushState` spied: `replaceState` is called first,
    with a state whose `SCROLL_STATE_KEY` is 640 and the entry's other state kept; a navigate to
    the address the page is at calls neither); `lastNavigationFollowsLoadPushAndPop` (load, then
    push after `navigate`, then pop after a `popstate` event dispatched before any component
    mounts); `aBackFromAnotherDocumentStartsAsAPop` (`performance.getEntriesByType` stubbed to give
    `[{ type: "back_forward" }]`, then `resetNavigationForTests()`: `"pop"`; `"reload"`: `"load"`).
  - `SectionNav.test.tsx`: `sevenLinksCarryingTheFilter` (labels OVERVIEW to RECORDS; hrefs
    `/stats?players=1,3`, `/stats/roles?players=1,3`, …); `noFilterNoSearch` (with `search` `""`,
    no href has a `?`); `theLitOneIsTheLocation` (`aria-current="location"` on ROLES & CARDS only,
    without `stats-grey`; the rest with it); `scrollsOnlyTheRowToTheLitOne` (as
    `TabRow.test.tsx`' case did: the row's `scrollLeft` moves, `window.scrollTo` and
    `scrollIntoView` are never called); `aPlainClickPresses` (`onPress("votes")`, the address
    unchanged by the nav itself); `aModifiedClickIsTheBrowsers` (Ctrl, Meta, Shift, Alt and button
    1: no `onPress`, the click's default not prevented); `litSectionFollowsTheRule`
    (`litSection([{overview, −900}, {roles, −100}, {votes, 90}, {rivals, 800}], 98, false)` is
    `votes`; every top below 99: the first; `atEnd` with the last's top at 600: the last; `[]`:
    `overview`).
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/routes.test.ts
  src/stats/SectionNav.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** as in Decisions and Interfaces. `SectionNav.css` takes `TabRow.css`'s
  rules under the new classes (the wrap on desktop and in tall windows, one sideways row on
  phones, 44px in the stacked query, `[aria-current="location"]`).
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): add the stats' section buttons and a scroll option`.

---

### Task 3: `StatsPage`

**Files:**
- Create: `frontend/src/stats/StatsPage.tsx`, `StatsPage.css`, `StatsPage.test.tsx`,
  `frontend/src/stats/statsPage.speed.test.ts`
- Modify: `frontend/src/stats/StatsApp.tsx` (`PAGES.tab`), `StatsApp.test.tsx`,
  `frontend/src/stats/nameLinks.test.tsx`; comments only in `tabs/tabs.ts` (`StatsTab`'s and
  `TABS`' "the tab row" become the section buttons) and `tabs/VotesTab.css` (its phone rule's "as
  TabsPage.css has" names `StatsPage.css`)
- Delete: `TabsPage.tsx`, `TabsPage.css`, `TabsPage.test.tsx`, `TabRow.tsx`, `TabRow.css`,
  `TabRow.test.tsx`

**Interfaces:**
- Consumes: Task 2 and 29C-A's `StatGroup`, `TitleLevelContext` and `TABS`' `heading`; `PinnedBar`
  and `renderWithSlot` (29A); `FilterBar` (29B); `useStats`, `filterSearch`, `useLocation`,
  `routePath`.
- Produces (29D edits `StatsPage` and relies on these):
  ```ts
  export default function StatsPage(props: PageProps): JSX.Element;
  export const StatsSection: React.MemoExoticComponent<(props: { tab: StatsTab; stats: StatsContext }) => JSX.Element>;
  ```
  The bar's row is `div.stats-bar-row`; the sections' container `div.stats-sections`.

- [ ] **Step 1: Write the failing tests** in `StatsPage.test.tsx`, over `makeData` records, the
  address set with `history.replaceState`, every render through `renderWithSlot`, and in
  `beforeEach` `resetNavigationForTests()`, a `vi.fn()` on `Element.prototype.scrollIntoView` and
  `window.scrollTo` (Decisions, "Unit tests of the page in jsdom"):
  ```ts
  it("drawsTheSevenSectionsInOrder")              // section ids stats-overview … stats-records; h2 names Overview … Records
  it("nestsTheHeadings")                          // in #stats-roles: "Roles" is level 3; a card title is level 4
  it("putsTheFilterAndButtonsInTheBar")           // .pinned-bar holds the Players button and the nav "Stats sections"
  it("aSectionAddressLightsItsButton")            // at /stats/roles with the headings' rects stubbed so ROLES' top is at the bar: ROLES & CARDS is aria-current="location"
  it("aChipChangesTheAddressAndKeepsThePath")     // on /stats/roles, a chip: the path stays, ?players= follows
  it("aChipChangeKeepsTheRestOfTheFilter")        // on ?players=1,2,3&cpu=1, a chip: cpu=1 stays
  it("theButtonsCarryTheFilter")                  // on ?players=1,3: every button's href ends ?players=1,3
  it("theButtonsCarryTheFilterAsTheAddressSpellsIt") // on ?cpu=1&players=3,1 the hrefs carry the filter as filterSearch writes it
  it("nothingUntilTheRecordsArrive")              // records not yet come: no section, no bar
  it("aPressLightsScrollsAndPushes")              // press VOTES & POWERS: lit at once; scrollIntoView called on #stats-votes-heading; the address /stats/votes?…
  it("overviewsPressGoesToTheTop")                // window.scrollTo called with top 0
  it("aLoadOfASectionAddressScrollsToIt")         // lastNavigation "load", /stats/votes: after two frames (fake rAF), scrollIntoView on #stats-votes-heading with behavior "auto"
  it("aPopRestoresThePlaceLeft")                  // history.state statsScrollY 1200, then popstate to that entry: after two frames, window.scrollTo(0, 1200)
  it("aPressScrollsNothingFromTheEffect")         // a press: scrollIntoView called once (the handler's), never again after two frames
  it("theFontsLandItAgainUnlessTheReaderMoved")   // document.fonts stubbed with a ready promise: resolved, scrollIntoView again; with a wheel event between, not again
  it("keepsThePlaceFresh")                        // scrollY 500, a scroll event, 150ms (fake timers): history.state[SCROLL_STATE_KEY] is 500; two scroll events 50ms apart write once
  it("isBusyWhileTheSectionsLag")                 // a MutationObserver on .stats-sections, then a chip: aria-busy "true" seen, then removed
  it("aBarRenderDrawsNoSection")                  // a section's tab component spied (vi.mock of one tab): opening the Players panel renders it no more
  ```
  `statsPage.speed.test.ts`: `theSectionsModulesStayWellUnderASecond` (Decisions' modules at 1,000
  games on a fresh context, `ms` under 1,000). `StatsApp.test.tsx`: its tab cases follow the one
  page (the stats route draws `#stats-overview`). `nameLinks.test.tsx` opens `/stats` once per
  data set in place of the seven tab addresses, which now draw the same page; `HEADLINES` becomes
  the selectors alone (the path column goes, every selector read on that one page), and each case
  that draws the page takes a 20 s timeout of its own, as `player.test.ts`' power-ranking case
  does.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/StatsPage.test.tsx
  src/stats/statsPage.speed.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `StatsPage` as in Decisions, `StatsPage.css` holding the bar's rows,
  the sections' column and the section heading; swap `PAGES.tab`; delete `TabsPage*` and
  `TabRow*`.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run && npm run build`. Expected: PASS (no
  browser test imports `TabsPage` or `TabRow`; Task 4 changes what they look for).
- [ ] **Step 5: Commit** `feat(frontend): show every stats section on one page`, ticking 29C-B's
  first box.

---

### Task 4: The one page in the browser

**Files:**
- Create: `frontend/e2e/stats-page.spec.ts`
- Modify: `frontend/playwright.config.ts` (only if `firefox`'s `testMatch` misses the new spec; its
  `stats-[a-z-]+` takes it), and every spec in Decisions' table: `stats-shell`, `stats-engine`,
  `stats-overview`, `stats-roles`, `stats-votes`, `stats-rivals`, `stats-activity`,
  `stats-records`, `stats-names`, `stats-sort`

**Interfaces:**
- Consumes: 29C-A's scopes and `card`; `bigStatsData`, `stubStats`, `checkStatsPage`,
  `statsSizesFor` (`e2e/stats.ts`); `settle` (`e2e/lobby.ts`).

- [ ] **Step 1: Write the tests** in `stats-page.spec.ts`, against `bigStatsData()` with the clock
  an hour after its last game; every scroll a test makes is `window.scrollBy` in steps of 100px,
  two frames after each:
  - `the whole page fits every size, without CPU games` and `…, with CPU games` (two tests, each
    `test.slow()`): `/stats` at every `statsSizesFor` size, `checkStatsPage` with no scope.
  - `each button brings its heading under the bar`: at the project's viewport, each button in
    turn: the heading's top within 1px of the computed `--pinned-top` (OVERVIEW: `scrollY` 0), the
    button `aria-current="location"`, the address its section's with the filter; and under
    `page.emulateMedia({ reducedMotion: "reduce" })`, there at once.
  - `a press mid-scroll goes to the last button pressed`: press ACTIVITY, then at once RIVALS:
    RIVALS' heading ends under the bar and RIVALS is lit.
  - `the lit button follows the scroll`: scrolled down in steps: each section lit once its heading
    reaches the bar; at the page's end RECORDS.
  - `the last section stays lit at the page's end`: at 1600x900 and the project's viewport, press
    RECORDS: lit, and still lit 300ms after the scroll ends; and on `?players=` (no counted game,
    every section a line), press RECORDS, then ENDINGS: each lit at once, and RECORDS lit 300ms
    after the press of RECORDS.
  - `a section address loads and reloads at its section`: `/stats/votes`, `/stats/records` and a
    reload of each: the heading under the bar (±1px) once the fonts are in; `/stats` loads at the
    top.
  - `the fonts coming late keep the landing` (`desktop`, `firefox`): every font answered
    `LATE_FONT_MS` late (as `stats-games.spec.ts` routes them): `/stats/records` lands its heading
    under the bar once the fonts are in; with a wheel turn before the fonts come, it stays where
    the reader put it.
  - `back and forward return to the place left`: after a press of ENDINGS from a scrolled place,
    back: the same `scrollY` (±2px) and `/stats`; forward: ENDINGS under the bar.
  - `back from a player's page returns to the card`: scroll RIVALS' People table under the bar,
    follow its first name link, then back: the table's top where it was (±2px); the same into
    RECORDS (its See the game link, then back).
  - `back from another document returns to the place`: scroll deep into ACTIVITY, wait 300ms (the
    place written), `page.goto` the login page (`/`), then `page.goBack()`: ACTIVITY's place (±2px)
    once the sections are drawn.
  - `a chip far down keeps the place, and back undoes it there`: deep in VOTES & POWERS, press a
    chip: `scrollY` unchanged (±2px) once the sections settle; back: the filter undone and
    `scrollY` unchanged.
  - `the bar stays on a section press` (phone projects): scroll down until the bar slides away,
    scroll up 40px, a `MutationObserver` on `.pinned-bar`'s class installed, press RECORDS: it
    never records `is-hidden` during the scroll that follows.
  - `the section buttons keep the filter`: on `?players=1,3,4&cpu=1`, every button's `href`
    carries it, and a press keeps it.
  - `a section address lights its button`: `/stats/endings` opened: ENDINGS lit, the others not.
  - `on phones the buttons scroll sideways in one row` (phone projects): the nav's buttons on one
    line, the nav's `scrollWidth` above its `clientWidth`, and `/stats/records` scrolls the row so
    RECORDS is inside it, the page's `scrollX` 0.
  Then each spec in Decisions' table: `SCOPE` becomes `"#stats-<tab>"` and the table's changes
  are made.
- [ ] **Step 2: Run** `cd frontend && E2E_PORT=<port> npm run e2e -- --project=desktop
  --project=phone-360 --project=phone-412`. Expected: PASS, every spec.
- [ ] **Step 3: Run Linux's fonts and Firefox**: serve the jar with `TEST_SIGN_IN=true` on
  `<port>` and run `--config playwright.linux.config.ts` for `firefox`, `phone-360` and
  `phone-412` with `e2e/stats-` in the Playwright image. Expected: PASS.
- [ ] **Step 4: Commit** `test(frontend): check the one stats page in the browser`, ticking 29C-B's
  second box.

---

### Task 5: Docs, review, the "after" shots and the pull request

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `docs/PLAN.md`, `docs/images/stats-phone.png`
- Create: `docs/pr/phase-29c-b-one-stats-page/after-*.png`
- Delete: `frontend/e2e/pr-shots.spec.ts`

- [ ] **Step 1: `CLAUDE.md`.** Replace `TabsPage` and `TabRow` with `StatsPage` and `SectionNav`
  (`litSection`); the section headings and the title level 4 the page sets (29C-A's sentences on
  `StatGroup` and `TitleLevelContext` say "on the stats page" where they said "on 29C-B's page");
  `navigate`'s `scroll` option, `SCROLL_STATE_KEY`, `lastNavigation` and the place kept fresh;
  where the page scrolls itself; the deferred stats and `aria-busy`; the speed guard; the tab
  specs' `SCOPE` on their sections and `stats-page.spec.ts`. Fix every stale
  sentence (search for "TabsPage", "TabRow", "tab row", "stats-tabs", "aria-current=\"page\"", "a
  filter change stays on the tab").
- [ ] **Step 2: `README.md`.** "Seven tabs" becomes one page of seven sections with buttons that
  jump to each, each with its own address; the filter "over the page". Take
  `docs/images/stats-phone.png` again (Decisions) and update its `alt`.
- [ ] **Step 3: Review.** The `code-review` skill against `origin/development`, with the spec's
  Phase 29C-B and this plan as the spec (CLAUDE.md's Workflow and "Issue work" say the rest). Fix
  every finding, Minor ones included, or write down why it needs no change; re-run the tests the
  fixes touch.
- [ ] **Step 4: The "after" shots and the first draw**: `PREFIX = "after"`, run as in Task 1, Step
  3, keep the median beside the "before" one, then delete the spec.
- [ ] **Step 5: Verify.** `cd frontend && npm test -- --run && npm run build && npm run
  first-download`; `cd backend && ./gradlew test`. Keep the counts.
- [ ] **Step 6: Commit and push** (`docs(claude): …`, `docs(readme): …` with the image,
  `docs(docs): add phase 29c-b's after screenshots`, ticking 29C-B's docs box and its acceptance's
  tests box, as Step 5 and the browser runs have passed), then `git push -u origin
  phase-29c-b-one-stats-page`.
- [ ] **Step 7: Open the pull request** with the title from Decisions, the body in this order
  (Before and after, pinned to the pushed head; Changes; Decisions; the first draw before and
  after; Review; Tests with the counts; Docs), ending `Part of #140`.
- [ ] **Step 8: CI** to green (CLAUDE.md's "Issue work", "CI and merging"); tick "PR merged into
  `development`" in the last commit before the merge (`docs(plan): mark phase 29c-b merged`). The
  merge is a yes in chat, then the image check ("Issue work", "After a merge"). Phase 29D starts
  once it has merged.

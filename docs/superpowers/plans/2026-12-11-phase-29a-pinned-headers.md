# Phase 29A: Pinned headers and bars Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every page's header stays at the top while the page scrolls, and GAMES', PLAYERS' and a
player page's filters stay pinned under the site header in one bar look that the stats page's bar
(Phase 29C-B) will share, sliding away on phones while the page scrolls down.

**Architecture:** `App.css` clips sideways overflow with `overflow-x: clip`, which, unlike
`hidden`, makes no scroll container, so `position: sticky` works. The site header and the lobby's
and the game's header are sticky; the speaker leaves the lobby's and the game's header and is fixed
over its right end, so it stays above the prompt overlay while the header is dimmed under it. A
hook in a new leaf folder, `src/pinned/`, measures what is pinned and publishes its height as CSS
properties, which `scroll-padding-top` and the roster pill's placement read. On the stats pages,
`StatsApp` pins a box holding the header and an empty slot, and a page puts its bar in the slot
through a portal, `PinnedBar`, which draws the band and runs the phones' slide-away.

**Tech Stack:** React 18 (`createPortal`, `forwardRef`), TypeScript 5, CSS (`position: sticky`,
`overflow-x: clip`, `scroll-padding-top`, `ResizeObserver`), Vitest with Testing Library,
Playwright (macOS and its Linux image). No new dependency.

**Spec:** [`docs/superpowers/specs/2026-12-11-one-stats-page-design.md`](../specs/2026-12-11-one-stats-page-design.md),
"Pinned headers *(Phase 29A)*", "Pinned bars", "Approaches" (pinning the lobby's and the game's
header, (d)), "Testing" (29A), "Phasing" and "Names the phases share". Phase 29A's section of
[`docs/PLAN.md`](../../PLAN.md) holds the boxes this plan ticks. Phase 29B
([`2026-12-11-phase-29b-players-dropdown.md`](2026-12-11-phase-29b-players-dropdown.md)) runs at
the same time on `FilterBar`; 29C-A, 29C-B and 29D build on this phase's Interfaces.

## Decisions

The spec settles what players see; these settle what it leaves to the build.

- **When and from where.** Issue #142 has merged (2edc141): it changed the lobby's and the game's
  header (the spectator count became a button opening a list of who is watching, drawn under the
  eye over the page, `.spectator-count` at z-index 50 inside the header). Read #142's
  `SpectatorCount.tsx` and `.css` before Task 3. The design, the five plans and Phases 29A to 29D's
  `docs/PLAN.md` sections are not on `development` yet: they are the first commits of
  `origin/phase-29b-players-dropdown` (the design's `docs(docs)` commit and the plans' `docs(plan)`
  commit, rebased onto `development` after #142 and #144). This phase's branch is cut from that
  `docs(plan)` commit, so it carries them too. Whichever of 29A's and 29B's pull requests merges
  second rebases onto `development` before its last commit: the design's and the plans' commits
  then apply as no change (git drops them, or they resolve to `development`'s text), and a conflict
  in `docs/PLAN.md`'s Progress rows (29A's and 29B's rows are neighbours) is resolved by keeping
  `development`'s rows and this branch's own 29A row. The first of the two lists the design and
  the plans in its pull request's Changes.
- **The stacking order** (the spec's, one change). Page content stays at z-index 2 or below. The
  site header on the login page, and `.stats-top` on the stats pages (which holds the header and
  the bar, so the bar takes no z-index of its own in the page; inside `.stats-top` the header is
  `position: relative; z-index: 1`, over the band as it slides under), are 30. The lobby's and the
  game's header are **45**, not 30: #142's list of watchers hangs from it over the page, and #142
  put that list above the roster pill (40); at 30 the header's stacking context would put the list
  under a pill. 45 keeps the pill under the header and the list, and the header under the prompt
  overlay (50 to 75). `RosterPill` 40, the speaker 80, the snackbar 100, unchanged. The spec's
  pinned bar at 20 sits under the header inside `.stats-top`'s own stacking context (the band
  `z-index: 0`, the header `position: relative; z-index: 1`), which comes to the same: the bar is
  under the header and over the page.
- **Only the two headers' classes pin.** App.css's `header` element rule also styles the game
  page's `header.stats-card.game-header` card, so every new rule selects `.App-header` or
  `.site-header`, never `header`.
- **`SiteHeader` forwards a ref** (`forwardRef`) to its `header`, for the login page's
  `usePinnedTop`. Its props, written inline in its signature today, become an exported type,
  `SiteHeaderProps` (`current`, `link`), so the `forwardRef<HTMLElement, SiteHeaderProps>` has a
  name to take.
- **`usePinnedTop(ref)`** measures in a layout effect, so the first paint has both properties:
  `--pinned-top` is the element's `getBoundingClientRect().height` and `--page-header-height` its
  header's (the element itself when it is a `header`, else its first `header` descendant), each in
  px on `document.documentElement`, measured again whenever either changes size through
  `src/custom-alert/watchSize.ts`' `watchSize([element, header], measure)` (a leaf function: it
  measures once and, where there is a `ResizeObserver`, again on each change; none in jsdom), and
  removed on unmount. Its tests stub the observer with `src/custom-alert/testResizeObserver.ts`'
  `stubResizeObserver()` (`resize(el)` fires it). A transform does not change either: a
  slid-away bar keeps its height in `--pinned-top`, as the spec asks. `App.css` gives `html`
  `scroll-padding-top: var(--pinned-top, 0px)`. Callers: `LoginScreen` (its `SiteHeader`),
  `LobbyScreen` and `GameScreen` (their `header.App-header`) and `StatsApp` (`div.stats-top`).
- **The speaker.** `LobbyScreen` and `GameScreen` draw `<SoundControl />` just after their
  `header`, no longer inside it. `SoundControl.css`: `position: fixed; top: 0; height:
  var(--page-header-height, 6vh)`, the rest as today (right edge, 44px wide, `container-type:
  size`, so `100cqh` is still the header's height and every rule under it keeps working), `z-index:
  80`. `SoundControl.tsx` does not change. The spectator count stays in the header.
- **`placePill(row, pill, view, top = 0)`**: below the row where it fits (as today); else above it
  where its top clears `top + PILL_MARGIN`; else, where neither fits, on the side with more room
  (`view.height − row.bottom` against `row.top − top`, below on a tie), placed on that side as
  today: below, it runs past the window's bottom; above, its top goes under the header, which
  (at 45) covers the pill (40). Its left and caret do not change. `RosterPill` passes `top`, read
  once per measure as
  `parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--page-header-height"))
  || 0`.
- **`StatsApp`** draws `div.stats-top` (`position: sticky; top: 0; z-index: 30`), holding
  `StatsHeader` and `div.stats-bar-slot`, then `main.stats-main`, all inside
  `PinnedSlotContext.Provider` whose value is the slot element (a callback ref into state). The
  site header inside `.stats-top` is not sticky itself (`.stats-top .site-header { position:
  relative; top: auto }`). `.stats-top` itself has `pointer-events: none`, and only
  `.stats-top > .site-header` and `.stats-top .pinned-bar` take `pointer-events: auto`: the box of
  `.stats-top` still covers the room a slid-away band leaves (the slot keeps the band's height, as
  a transform moves no box), and without this its empty box would take every press meant for the
  page under it. The slot is empty, and no taller than nothing, on a page with no bar.
- **`PinnedBar`** portals `div.pinned-bar` (the band) holding `div.pinned-bar-inner` (the column)
  into the slot, once the slot exists. The band: as wide as the window, `--backgroundDark`, the
  shadow `0 4px 8px rgba(0, 0, 0, 0.3)`, none while `is-hidden` (a band slid up under the header
  would otherwise leave its shadow showing below the header), `pointer-events: auto`. The column:
  `box-sizing: border-box; width: min(100%, 1100px); margin: 0 auto; padding: 8px 16px` (`8px` all
  round in the phone-only query), the same left and right as `.stats-main`'s content. In the
  phone-only query only, the band is at most `calc(100dvh - var(--page-header-height, 0px))` tall
  and scrolls inside itself with `overflow-x: hidden; overflow-y: auto; overscroll-behavior:
  contain` (`hidden`, not `auto`, sideways, so `statsPageProblems` excuses nothing inside it).
  Desktop and tall windows leave its overflow alone, so Phase 29B's Players panel can hang below it
  over the page; GAMES' filter, the tallest bar there (176px at 820x1180), fits every such window.
- **The slide-away** (`useSlideAway`, phones only, `enabled` from `usePhoneLayout()`): it hides once
  the page has scrolled down past the band's own height by `SLIDE_DOWN_PX` (8) and has moved down at
  least that far since it last turned; it shows on any move up of `SLIDE_UP_PX` (4) or more; it
  never hides at `scrollY ≤ band height + SLIDE_DOWN_PX`, and ignores positions below 0 or past the
  page's end (the bounce). It is shown while `keepShown`, and after `hold()`. `PinnedBar` passes
  `keepShown` true while the caller's `keepShown` is, or while the band holds a keyboard focus: an
  element in it that matches `:focus-visible`, or any text field in it (`input` of a text type,
  `textarea`), tracked with `focusin` and `focusout`. So a tap on the switch, which on Android
  focuses the button without `:focus-visible`, does not keep the bar shown until the next tap
  elsewhere; the spec's "a keyboard focus" (its Testing) and its search box ("while the box has the
  focus") are what the rule guards. The user chose this rule over the design's first wording, any
  focus inside the band (the plans' review, 2026-12-11), and the design now says so. `hold()` keeps
  it shown and ignores
  scrolling until `HOLD_QUIET_MS` (150) pass with no scroll event, the quiet timer starting at
  `hold()` and starting again at every scroll event while held, then takes the position at that
  moment as its new start. Hidden, the band is `transform: translateY(-100%)` (class `is-hidden`),
  with `transition: transform 200ms ease-out`, and none under `prefers-reduced-motion: reduce`.
- **The other pages' bars.** `GamesPage` puts its `section.stats-card.games-filter` in a
  `PinnedBar`; `GamesPage.css` drops the card's background, corners, shadow and padding inside the
  band (`.pinned-bar .games-filter`). `PlayersPage` and `PlayerPage` put their `FilterBar
  showPlayers={false}` in a `PinnedBar`; `PinnedBar.css` drops `.filter-bar`'s own box inside the
  band (`.stats-screen .pinned-bar .filter-bar`: no background, padding or corners, a selector
  that outranks `FilterBar.css`'s phone rule for `.filter-bar.is-switch-only`), without editing
  `FilterBar.css` (Phase 29B's). The stats home keeps its filter and tab row in `main` (Phase 29C-B
  moves them).
- **The new browser spec** is `e2e/pinned.spec.ts`; `playwright.config.ts`' `firefox` project adds
  `pinned` to its `testMatch`, and the phone projects run it as their `testIgnore` allows. Its
  scrolls go through `window.scrollBy` in steps of 100px, two frames after each (`page.evaluate`),
  never `page.mouse.wheel`, which the phone projects' touch emulation does not take alike.
- **The specs whose `open` waits for a card in `main`.** `e2e/stats-names.spec.ts` (`open`, line
  27) and `e2e/stats-players.spec.ts` (`open`, line 46) wait for `.stats-main .stats-card`, which
  GAMES no longer has once its filter card is in the band: both wait for `.stats-main .stats-card,
  .stats-main .games-summary` instead (the first of either). `e2e/stats-sort.spec.ts`' `open` opens
  only tabs and does not change.
- **The test pages of `e2e/stats-shell.spec.ts`** that mirror `App.css` (its `<style>html, body {
  margin: 0; overflow-x: hidden; }` at about lines 130 and 146) say `overflow-x: clip`, as `App.css`
  now does.
- **A slot provider for unit tests**, `src/stats/testPinnedSlot.tsx` (test only):
  `renderWithSlot(ui)` renders `div.stats-bar-slot` and `ui` inside `PinnedSlotContext.Provider`
  holding that slot, as `StatsApp` does, and returns Testing Library's result. `PinnedBar`'s
  `className` goes on `div.pinned-bar`.
- **Screenshots:** at 1600x900 (`desktop`) and 412x915 (`phone-412`), each scrolled 600px down
  (`window.scrollTo(0, 600)`, then two frames): `/games` (`games-scrolled`), the busiest player's
  page (`player-scrolled`), `/stats` (`stats-scrolled`), against `bigStatsData()`; `/players`
  (`players-scrolled`) at 412x915 only, as its ten rows do not scroll at 1600x900; and, at 320x568
  in `phone-360`, a scripted game (`e2e/fakeGame.ts`) scrolled to its end
  (`game-scrolled-320x568`). On phones the "after" shots are taken after a scroll back up of 40px,
  so the bar shows. Eight PNGs a prefix.
- **The pull request's title:** `feat(frontend): pin every page's header and the stats pages'
  filters`.

## Global Constraints

- **Pinned (spec), exactly:** the site header (login page, stats pages) and the lobby's and the
  game's header stay at the top of the window while the page scrolls, at every size; the speaker
  keeps its size and place, stays above a prompt's overlay and stays usable there, while the
  header (the spectator count included) is dimmed under it as #74 made it; GAMES' filter, PLAYERS'
  search box and switch and a player page's switch stay pinned under the site header; on phones
  their bar slides away under the header while the page scrolls down and comes back on any scroll
  up; nothing pinned covers what a scroll into view, a keyboard focus or an in-page link lands on.
- **No look changes at the top of a page** but the bars' band (as wide as the window, its content
  in `.stats-main`'s column). The lobby, the game and the login page look as they do today where
  they fit one screen.
- **Fit:** every stats page passes `checkStatsPage` at every `statsSizesFor` size in `desktop`,
  `firefox`, `phone-360` and `phone-412`; the existing no-scroll, phone, prompts, sounds,
  spectator and stats specs still pass; phone fits checked in Playwright's Linux image too.
- **The stats stay a chunk of their own:** `src/pinned/` imports nothing from `src/stats/`
  (`npm run first-download` unchanged but for the hook's few bytes).
- **Never touch:** `FilterBar.tsx`, `FilterBar.css` and their tests (Phase 29B's), `TabsPage*`,
  `TabRow*` and the tabs (Phases 29C-A's and 29C-B's), `backend/` and `docs/superpowers/specs/`. A
  change one of them seems to need: stop and ask.
- **ES2020** in code and tests; no `e2e/` file imports `src/constants` or anything that does.
- **Environment:** `export JAVA_HOME=<java-17-home>` for every `npm run e2e` run; `cd frontend &&
  npm ci` once in the worktree; one `E2E_PORT` from 4546 to 4999 that `lsof -nP -iTCP:<port>
  -sTCP:LISTEN` shows free (`<port>` below), for every browser run and the jar the Linux image
  tests. Firefox does not launch on macOS here: run `firefox` in the Linux image (`DEVELOPMENT.md`,
  "Browser tests on Linux").
- **Branch and commits:** worktree and branch `phase-29a-pinned-headers`, from
  `origin/development`. Conventional Commits with a scope (`frontend`, `docs`, `claude`, `readme`,
  `plan`), each test with its code, files staged by name (`frontend/e2e/pr-shots.spec.ts` stays
  untracked). A box of Phase 29A in `docs/PLAN.md` is ticked in the commit that does its work.
  Every commit and the pull request say `Part of #140`, never a closing keyword near `#140`.
- **Public repo:** nothing about the home server in code, docs, commits or the pull request.

## Review Focus

1. **The room a slid-away band leaves** on a phone: a tap just under the header reaches the page
   under it, never `.stats-top`'s empty box. Task 6 (`the band's room takes no press once it
   hides`).
2. **A prompt open over a scrolled phone page** (320x568, the game scrolled to its end): the
   overlay dims the pinned header, the speaker is above it and takes a tap, and the prompt's card
   keeps clear of the header (`--alert-header`). Task 6 (`sounds.spec.ts`' `the speaker stays
   usable over a prompt on a scrolled page`).
3. **A roster row just under the pinned header** on a phone (the game scrolled so a row's top
   meets the header's bottom): its pill opens below the row, or on the side with more room, and
   never over the header. Task 3 (`placePill`'s cases) and Task 6 (`a roster pill never covers
   the header`).
4. **Keyboard focus moving up a stats page** (Tab through GAMES' rows): each focused link lands
   below the pinned header and bar, never under them. Task 6 (`a focused control lands below what
   is pinned`).
5. **The overscroll bounce at either end on a phone** (a fling past the top, or past the end):
   the bar neither hides at the top nor flickers at the end. Task 2 (`ignoresTheBounce`).
6. **A page left and come back to** (GAMES to a game and back, PLAYERS to a player): the slot
   holds only the current page's bar, and `--pinned-top` follows the new bar's height at once.
   Task 4 (`theSlotHoldsOnlyTheCurrentBar`) and Task 2 (`followsTheElementsHeight`).

---

### Task 1: Start check and the "before" screenshots

**Files:**
- Modify: `docs/PLAN.md` (the Progress row of 29A reads "in progress")
- Create (never committed): `frontend/e2e/pr-shots.spec.ts`
- Create: `docs/pr/phase-29a-pinned-headers/before-*.png` (Decisions' states and sizes)

- [ ] **Step 1: Check the start.** The branch is cut from the plans' `docs(plan)` commit (Decisions,
  "When and from where"): it has this plan and #142's watcher list (the `SpectatorCount` button and
  its list); `frontend/src/App.css` has `overflow-x: hidden` on `html,body`; `SoundControl` is
  inside the `header.App-header` of `LobbyScreen.tsx` and `GameScreen.tsx`. If any is not so, stop
  and ask. `cd frontend && npm ci`.
- [ ] **Step 2: Write `frontend/e2e/pr-shots.spec.ts`** (`test.skip(!process.env.PR_SHOTS)`, `const
  PREFIX = "before"`), one test per state in Decisions' "Screenshots", each skipping projects it is
  not for, saving viewport shots to this worktree's
  `docs/pr/phase-29a-pinned-headers/${PREFIX}-<state>-${W}x${H}.png`.
- [ ] **Step 3: Take the shots**: `cd frontend && PR_SHOTS=1 E2E_PORT=<port> npx playwright test
  e2e/pr-shots.spec.ts --project=desktop --project=phone-412 --project=phone-360`. Expected: eight
  PNGs.
- [ ] **Step 4: Commit** `docs(plan): start phase 29a`, then `docs(docs): add phase 29a's before
  screenshots`.

---

### Task 2: The pinned measure and the slide-away (`src/pinned/`)

**Files:**
- Create: `frontend/src/pinned/usePinnedTop.ts`, `frontend/src/pinned/usePinnedTop.test.tsx`,
  `frontend/src/pinned/useSlideAway.ts`, `frontend/src/pinned/useSlideAway.test.tsx`

**Interfaces:**
- Produces (Phases 29C-B and 29D rely on these names):
  ```ts
  // usePinnedTop.ts
  export const PINNED_TOP = "--pinned-top";
  export const PAGE_HEADER_HEIGHT = "--page-header-height";
  /** Publishes the pinned element's height and its header's on the document's root while mounted. */
  export function usePinnedTop(ref: RefObject<HTMLElement>): void;
  // useSlideAway.ts
  export const SLIDE_DOWN_PX = 8;
  export const SLIDE_UP_PX = 4;
  export const HOLD_QUIET_MS = 150;
  export interface SlideAwayOptions { enabled: boolean; keepShown?: boolean }
  export interface SlideAway { hidden: boolean; hold: () => void }
  export function useSlideAway(ref: RefObject<HTMLElement>, options: SlideAwayOptions): SlideAway;
  ```
  Neither file imports from `src/stats/`.

- [ ] **Step 1: Write the failing tests.** `usePinnedTop.test.tsx`, a component that renders a
  `div` holding a `header` with the hook on the `div`, `getBoundingClientRect` stubbed (the `div`
  98px, the header 44px) and `stubResizeObserver()` (Decisions) to fire it:
  ```ts
  it("publishesBothHeights")           // --pinned-top "98px", --page-header-height "44px" on documentElement after render
  it("aHeaderItselfIsBoth")            // the hook on a header (44px): both "44px"
  it("followsTheElementsHeight")       // stub 120px, fire the observer: --pinned-top "120px"
  it("removesBothOnUnmount")           // unmount: neither property is set
  it("measuresOnceWithoutAnObserver")  // no ResizeObserver: still both, no throw
  ```
  `useSlideAway.test.tsx`, over a fake scroll (`window.scrollY` and the page's height set by the
  test, then `fireEvent.scroll(window)`), a band 100px tall, timers faked:
  ```ts
  it("staysShownAtTheTop")              // scroll to 50, 100, 108: shown
  it("hidesOnceScrolledPastTheBar")     // 0 → 300 in steps of 20: hidden
  it("showsOnAScrollUp")                // hidden at 300, then 296: shown; hidden again at 400, then 399 and 398 (2px up in all): still hidden
  it("ignoresTheBounce")                // hidden at 300 on a page whose end is 800: scrollY 820 then 800 shows nothing new (still hidden); at the top, −30 then 0: shown, never hidden
  it("keepShownHoldsIt")                // keepShown true: scrolling down never hides; set false: hides only after a new move down of 8
  it("holdKeepsItThroughItsScroll")     // hold() at 0, scroll down to 900 in steps 100ms apart: shown throughout (each scroll restarts the 150ms); 150ms with no scroll, then down 8 more: hidden
  it("holdEndsWithNoScrollAtAll")       // hold() at 400, no scroll for 150ms: the hold ends; down 8: hidden
  it("disabledNeverHides")              // enabled false: never hidden
  ```
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/pinned/`. Expected: FAIL (no modules).
- [ ] **Step 3: Implement** both as in Decisions and Interfaces. `useSlideAway` listens to the
  window's `scroll` (passive) only while `enabled`, keeps its turn point and hold timer in refs,
  and sets state only when `hidden` changes.
- [ ] **Step 4: Run** the folder's tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): measure what is pinned and slide a bar away on phones`.

---

### Task 3: Pinned headers, the speaker and the roster pill

**Files:**
- Modify: `frontend/src/App.css`, `frontend/src/header/SiteHeader.tsx`,
  `frontend/src/header/SiteHeader.css`, `frontend/src/login/LoginScreen.tsx`,
  `frontend/src/lobby/LobbyScreen.tsx`, `frontend/src/game/GameScreen.tsx`,
  `frontend/src/game/GameScreen.css`, `frontend/src/sound/SoundControl.css`,
  `frontend/src/spectator/SpectatorCount.css` (its comments only: App.css's `header` rule, which
  makes the header `position: relative`, now pins it),
  `frontend/src/game/pillPlacement.ts`, `frontend/src/game/RosterPill.tsx`, and their tests:
  `src/header/SiteHeader.test.tsx`, `src/lobby/LobbyScreen.test.tsx`,
  `src/game/GameScreen.test.tsx`, `src/game/pillPlacement.test.ts`, `src/game/RosterPill.test.tsx`,
  `src/login/LoginScreen.test.tsx`

**Interfaces:**
- Consumes: Task 2's `usePinnedTop`.
- Produces: `SiteHeader` with a forwarded ref (`forwardRef<HTMLElement, SiteHeaderProps>`, the
  props type exported, Decisions);
  `placePill(row: Box, pill: Size, view: Size, top?: number): PillPlacement`.

- [ ] **Step 1: Write the failing tests.**
  - `pillPlacement.test.ts`: `opensAboveOnlyWhereItClearsTheHeader` (no room below, room above
    below `top` 60: above); `opensOnTheSideWithMoreRoom` (no room below, and above would reach
    over `top`: the side with more room, each way, and below on a tie); today's cases unchanged
    with `top` left out.
  - `RosterPill.test.tsx`: `keepsClearOfThePinnedHeader` (`--page-header-height: 60px` on
    `documentElement`, a row near the window's bottom whose pill would fit above only by reaching
    over 60: the pill opens on the side with more room, not above under the header; with the
    property unset it opens above, as today).
  - `LobbyScreen.test.tsx` and `GameScreen.test.tsx`: `theSpeakerFollowsTheHeader` (the
    `.sound-control` group "Sound" is the header's next sibling, not inside it; the spectator count
    is still inside the header).
  - `SiteHeader.test.tsx`: `forwardsItsRef` (a ref given to `SiteHeader` is its `header`).
  - `LoginScreen.test.tsx`: `pinsItsHeader` (after render, `--page-header-height` is set on
    `documentElement`, and removed on unmount).
- [ ] **Step 2: Run** those files with `npx vitest run`. Expected: FAIL.
- [ ] **Step 3: Implement** as in Decisions: `overflow-x: clip` (in place of `hidden`) on
  `html,body` and `scroll-padding-top` on `html` in `App.css`; the sticky rules on `.site-header`
  (z-index 30) and `.App-header` (z-index 45), and their `top: 0`; `SiteHeader`'s ref; the hook in
  the three screens; the speaker after the header and fixed; `placePill`'s `top` and `RosterPill`
  reading `--page-header-height`. Comments that call `body` a scroll container, or the speaker part
  of the header (`SoundControl.css`, `SiteHeader.css`, `GameScreen.css`, `SpectatorCount.css`'s
  mention of the speaker), are corrected.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): pin the site header and the lobby and game headers`,
  ticking 29A's first box.

---

### Task 4: The stats pages' pinned top and `PinnedBar`

**Files:**
- Create: `frontend/src/stats/PinnedBar.tsx`, `frontend/src/stats/PinnedBar.css`,
  `frontend/src/stats/PinnedBar.test.tsx`
- Modify: `frontend/src/stats/StatsApp.tsx`, `frontend/src/stats/StatsApp.css`,
  `frontend/src/stats/StatsApp.test.tsx`

**Interfaces:**
- Consumes: Task 2's `usePinnedTop`, `useSlideAway`; `usePhoneLayout` from `src/game/phoneLayout.ts`.
- Produces, in `PinnedBar.tsx` (Phase 29C-B puts the stats bar in it; its section buttons call
  `hold`):
  ```ts
  export const PinnedSlotContext: React.Context<HTMLElement | null>;
  export interface PinnedBarProps { children: ReactNode; keepShown?: boolean; className?: string }
  export function PinnedBar(props: PinnedBarProps): JSX.Element | null;  // div.pinned-bar(.is-hidden) > div.pinned-bar-inner, portalled into the slot
  /** For what a PinnedBar holds: keeps its bar shown through a scroll the page is about to make. */
  export function usePinnedBar(): { hold: () => void };                  // a no-op outside a PinnedBar
  ```

- [ ] **Step 1: Write the failing tests.** `PinnedBar.test.tsx`, rendering a bar through
  `renderWithSlot` (Decisions; create `src/stats/testPinnedSlot.tsx` here):
  ```ts
  it("portalsIntoTheSlot")             // the bar's children are inside div.stats-bar-slot > div.pinned-bar > div.pinned-bar-inner
  it("rendersNothingWithoutASlot")     // no provider: nothing rendered, no throw
  it("theSlotHoldsOnlyTheCurrentBar")  // swap one page's bar for another's: one .pinned-bar, the new one's children
  it("holdReachesTheBar")              // a child calling usePinnedBar().hold() keeps the bar shown through a scroll down (phone layout stubbed)
  it("aKeyboardFocusKeepsItShown")     // phone layout: a text field in the bar focused, scroll down past it: no is-hidden; a button focused with :focus-visible matching (stub Element.prototype.matches for ":focus-visible"): no is-hidden
  it("aTappedButtonDoesNotKeepItShown") // phone layout: a button in the bar focused, :focus-visible not matching (jsdom's own), scroll down past it: is-hidden
  it("putsItsClassOnTheBand")          // className="x": div.pinned-bar.x
  it("hidesOnAPhoneScrollDown")        // phone layout, scroll down 300: .pinned-bar has is-hidden; desktop: never
  ```
  `StatsApp.test.tsx`: `pinsTheHeaderAndAnEmptySlot` (`div.stats-top` holds the site header then
  `div.stats-bar-slot`, empty, and comes before `main`) and `aGamesPageLeavesNoBarBehind` (at
  `/games`, then `navigate` to a game's page: the slot is empty).
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement** as in Decisions, `PinnedBar.css` holding the band, the column, the
  phones' max height and inner scroll, the slide, the reduced-motion rule and the `.filter-bar`
  undo; `StatsApp.css` holding `.stats-top` and the slot.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): give the stats pages a pinned top and a bar slot`.

---

### Task 5: GAMES', PLAYERS' and a player page's bars

**Files:**
- Modify: `frontend/src/stats/games/GamesPage.tsx`, `frontend/src/stats/games/GamesPage.css`,
  `frontend/src/stats/players/PlayersPage.tsx`, `frontend/src/stats/players/PlayerPage.tsx`, and
  their tests (`GamesPage.test.tsx`, `PlayersPage.test.tsx`, `PlayerPage.test.tsx`)

**Interfaces:**
- Consumes: Task 4's `PinnedBar` and `PinnedSlotContext`.

- [ ] **Step 1: Write the failing tests**, each page rendered through `renderWithSlot`:
  `theFilterIsPinned` (GAMES: the region "Filter games" is inside `.pinned-bar`),
  `theSearchAndSwitchArePinned` (PLAYERS: the search box and the switch inside `.pinned-bar`),
  `theSwitchIsPinned` (a player's page). The pages' other tests keep passing (wrap their render in
  the provider where they read the bar).
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement**: each page puts its bar in `<PinnedBar>`; GAMES' card look undone in
  the band (Decisions). Nothing else in the pages changes; GAMES' summary keeps its
  `scrollIntoView({ block: "nearest" })`, which `scroll-padding-top` now lands under the bar.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): pin the filters of games, players and a player's page`,
  ticking 29A's second box.

---

### Task 6: The pins in the browser

**Files:**
- Create: `frontend/e2e/pinned.spec.ts`
- Modify: `frontend/playwright.config.ts` (`firefox`'s `testMatch` adds `pinned`),
  `frontend/e2e/layout.ts` (`pageHeight`'s and `overflowX`'s comments), `frontend/e2e/stats.ts`
  (only `statsPageProblems`' comment, which says `body` computes `overflow-x: auto`),
  `frontend/e2e/sounds.spec.ts` and every spec that finds the speaker inside the header
  (`grep -rln "sound-control\|sound-toggle\|sound-volume" e2e`: `sounds`, `spectator`,
  `stats-games` and `stats-shell` today), `frontend/e2e/stats-shell.spec.ts`' test pages,
  `frontend/e2e/stats-names.spec.ts`' and `frontend/e2e/stats-players.spec.ts`' `open` (Decisions)

**Interfaces:**
- Consumes: `checkStatsPage`, `statsPageProblems`, `statsSizesFor`, `stubStats`, `bigStatsData`
  (`e2e/stats.ts`); `overflowX`, `NARROW_PHONE` (`e2e/layout.ts`); `settle`, `createLobby` and the
  lobby helpers (`e2e/lobby.ts`); `e2e/fakeGame.ts`'s scripted game; `rosterPillProblems`.

- [ ] **Step 1: Write the tests** in `pinned.spec.ts` (each at the sizes named, the project's own
  viewport on phones):
  - `clip still shows a page too wide`: a stats page with a 2000px `div` appended to `main`:
    `overflowX(page).scrollWidth` > `clientWidth` and `statsPageProblems(page).sideways` names it.
  - `the site header stays put`: the login page at 320x568 (`phone-360`) and every stats page
    (`/stats`, `/games`, a game, `/players`, a player, `/stats/nowhere`) at every `statsSizesFor`
    size where it scrolls: after `scrollTo(0, 600)` (or the end), the header's top is 0 (±0.5) and
    its height unchanged; on GAMES, PLAYERS and a player page the band's top is the header's
    bottom on desktop and in tall windows, and `checkStatsPage` passes scrolled.
  - `the lobby's and the game's header stays put`: a lobby and a scripted game at 320x568
    (`phone-360`), held sideways (the phone's viewport turned, in both phone projects) and at
    900x480 (`desktop` and `firefox`, so Firefox scrolls one too), scrolled to the end: `scrollY` is
    above 0 (the page did scroll), the header's top is 0, and the speaker's box matches its box at
    the top.
  - `the band's room takes no press once it hides` (phone projects): GAMES scrolled down until the
    band has `is-hidden`, then the point 10px under the header's bottom at the window's middle:
    `elementFromPoint` there is not inside `.stats-top`, and a tap there reaches what the page has
    under it (a game row's link: the address changes to that game's).
  - `a tall bar scrolls inside itself` (`phone-412` held sideways, 915x412, where the phone-only
    query matches by height): GAMES pins its band too; its bottom is at most the window's height +
    0.5, and where its `scrollHeight` passes its `clientHeight` a `scrollBy` on the band scrolls
    the band and leaves the page's `scrollY` as it was.
  - `a focused control lands below what is pinned`: GAMES at 100 a page, at 1600x900 and 360x740,
    scrolled to its end with the last row's link focused: `Shift+Tab` until `scrollY` has gone
    down at least five times (at most 400 presses), and after each press the focused element's top
    ≥ the computed `--pinned-top` − 0.5 (the keyboard brings each control from above into view
    under what is pinned); the test fails if `scrollY` went down fewer than five times, so it can
    never pass without scrolling. GAMES' Next page pressed from the bottom of page 1: the summary's
    top ≥ the computed `--pinned-top` − 0.5.
  - `the bar slides away on phones` (phone projects): the busiest player's page (long enough to
    scroll on every phone), scrolled down 600 in steps of 100: `.pinned-bar` has `is-hidden`, its
    bottom ≤ the header's bottom and its `box-shadow` `none`; up 40: shown; the switch focused by
    the keyboard (`Tab` from the header's last link), down 600: still shown; the switch tapped
    instead, down 600: hidden. At 1600x900 (`desktop`): never hidden.
  - In `sounds.spec.ts` (every project, as the spec puts it there), `the speaker stays usable
    over a prompt on a scrolled page`: the scripted game at 320x568 (`phone-360`) and at 1280x600
    (`desktop`, `firefox`), scrolled to its end with a prompt open: `elementFromPoint` at the
    header's left third is inside `#alert` (dimmed), at the speaker's centre is the speaker's
    button, and a press mutes.
  - `a roster pill never covers the header`: the scripted game at 320x568 scrolled so the second
    roster row's top is within 10px of the header's bottom; tap it: `rosterPillProblems` is empty
    and the pill's top ≥ the header's bottom.
  In `sounds.spec.ts` and the specs grep finds, the speaker is found as `.sound-control` (not
  `header .sound-…`); `headerFit` reads the control beside the header, and `the control fits every
  header` measures it against the header's box as today (its `heightWithout` check, which hid the
  control inside the header, becomes the control's height equal to the header's).
- [ ] **Step 2: Run** `cd frontend && E2E_PORT=<port> npm run e2e -- --project=desktop
  --project=phone-360 --project=phone-412`. Expected: PASS, every spec.
- [ ] **Step 3: Run Linux's fonts and Firefox**: serve the jar with `TEST_SIGN_IN=true` on
  `<port>` and run `--config playwright.linux.config.ts` for `firefox`, `phone-360` and
  `phone-412` in the Playwright image. Expected: PASS.
- [ ] **Step 4: Commit** `test(frontend): check the pinned headers and bars in the browser`.

---

### Task 7: Docs, review, the "after" shots and the pull request

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `DEVELOPMENT.md` (only if it describes the speaker inside the
  header or the page's overflow), `docs/PLAN.md`
- Create: `docs/pr/phase-29a-pinned-headers/after-*.png`
- Delete: `frontend/e2e/pr-shots.spec.ts`

- [ ] **Step 1: `CLAUDE.md`.** `App.css`' `overflow-x: clip` (and why not `hidden`), the stacking
  order, the pinned headers, the speaker fixed after the header, `src/pinned/` (`usePinnedTop`,
  `useSlideAway`, the two properties, `scroll-padding-top`), `placePill`'s `top`, `.stats-top`, the
  slot and `PinnedBar` (`usePinnedBar`), the three pages' bars, `pinned.spec.ts` and the changes to
  `sounds.spec.ts`. Fix every stale sentence (search for "overflow-x", "hidden on html", "position:
  relative)", "SoundControl", "speaker", "scrolls by itself", "games-filter").
- [ ] **Step 2: `README.md`.** The headers stay at the top; GAMES', PLAYERS' and a player page's
  filters stay pinned, sliding away on phones while scrolling down.
- [ ] **Step 3: Review.** The `code-review` skill against `origin/development`, with the spec's
  Phase 29A and this plan as the spec (CLAUDE.md's Workflow and "Issue work" say the rest). Fix
  every finding, Minor ones included, or write down why it needs no change; re-run the tests the
  fixes touch.
- [ ] **Step 4: The "after" shots**: `PREFIX = "after"`, run as in Task 1, Step 3, then delete the
  spec.
- [ ] **Step 5: Verify.** `cd frontend && npm test -- --run && npm run build && npm run
  first-download`; `cd backend && ./gradlew test`. Keep the counts.
- [ ] **Step 6: Commit and push** (`docs(claude): …`, `docs(readme): …`, `docs(docs): add phase
  29a's after screenshots`, ticking 29A's docs box and its acceptance's tests box, as Step 5 and the
  browser runs have passed), then `git push -u origin phase-29a-pinned-headers`.
- [ ] **Step 7: Open the pull request** with the title from Decisions, the body in this order
  (Before and after, pinned to the pushed head; Changes; Decisions;
  Review; Tests with the counts; Docs), ending `Part of #140`.
- [ ] **Step 8: CI** to green (CLAUDE.md's "Issue work", "CI and merging"); rebase first if 29B's
  pull request merged meanwhile (Decisions, "When and from where"); tick "PR merged into
  `development`" in the last commit before the merge (`docs(plan): mark phase 29a merged`). The
  merge is a yes in chat, then the image check ("Issue work", "After a merge").

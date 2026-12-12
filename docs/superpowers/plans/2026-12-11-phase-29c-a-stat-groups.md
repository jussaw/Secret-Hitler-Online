# Phase 29C-A: Stat groups and scopes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The stats tabs' cards are grouped under their headings, a card's title takes its heading
level from a context, `TABS` names each section's heading, and the stats browser tests learn to
look inside one part of the page. Nothing on screen changes: Phase 29C-B draws the seven tabs on
one page on these names.

**Architecture:** `StatCard.tsx` exports `TitleLevelContext` (3 by default) and draws its title at
that level. A new `StatGroup` wraps each sub-heading and its cards in a named region, its heading
one level above its cards' titles, so the headings nest on 29C-B's page (sections `h2`, groups
`h3`, cards `h4`) while each tab, drawn alone as today, keeps `h2` groups and `h3` cards. The CSS
that styled the tabs' sub-headings by element selects classes instead and states their whole look.
`e2e/stats.ts` gains a `scope` for `checkStatsPage`, `statsPageProblems` and `expectWholeTables`,
and a shared `card`; each tab's spec reads them through a `SCOPE` constant, `.stats-main` for now.

**Tech Stack:** React 18 (context), TypeScript 5, CSS, Vitest with Testing Library, Playwright
(macOS and its Linux image). No new dependency.

**Spec:** [`docs/superpowers/specs/2026-12-11-one-stats-page-design.md`](../specs/2026-12-11-one-stats-page-design.md),
"One page *(Phases 29C-A and 29C-B)*" (its headings, levels and groups), "Testing" (29C-A),
"Phasing" and "Names the phases share". Phase 29C-A's section of [`docs/PLAN.md`](../../PLAN.md)
holds the boxes this plan ticks. Phase 29C-B
([plan](2026-12-11-phase-29c-b-one-stats-page.md)) and Phase 29D
([plan](2026-12-11-phase-29d-stat-search.md)) build on this phase's Interfaces.

## Decisions

The spec settles what players see; these settle what it leaves to the build.

- **When.** This phase starts once 29A and 29B have merged (#142 and #144 have too). It branches
  from `origin/development` and reads their code there before Task 2. #144 changed OVERVIEW's
  Rating history (`LineChart`'s `title`, `day` and `baseline`, a crosshair) and gave `e2e/stats.ts`
  `CROSSHAIR_GAME`, `crosshairTooltip`, `pointAt` and `expectTooltipInsideChart`, which
  `stats-overview.spec.ts`' crosshair tests use; those tests' look-ups go through `SCOPE` like the
  rest, and its `ratingHistory` helper's `title: ratings.locator("h3")` becomes
  `.stats-card-title`, as card titles are `h4` on 29C-B's page.
- **Why a phase of its own.** The audit judged the one page too big for one session, and the user
  chose to split it (the plans' review, 2026-12-11): this half moves no pixel and leaves every test
  green with the tabs as they are, so 29C-B starts from fixed names.
- **Files.** Created: `stats/StatGroup.tsx`, `stats/StatGroup.test.tsx`. Changed: `StatCard.tsx`
  and its test, `tabs/tabs.ts` and its test, the five tabs with sub-headings (OVERVIEW, ROLES &
  CARDS, VOTES & POWERS, ACTIVITY, RECORDS) and their CSS, `tabs/sectionGrid.css`; `e2e/stats.ts`
  and the stats specs Task 3 lists.
- **`TABS`** gains `heading`: "Overview", "Roles & cards", "Votes & powers", "Rivals", "Endings",
  "Activity", "Records". `label` (the buttons' words, OVERVIEW to RECORDS) and `TabId` stay.
- **Heading levels.** `StatCard.tsx` exports `TitleLevelContext` (`3 | 4`, default 3); a card's
  title is `h{level}`. `StatGroup` draws its heading one level above its cards' (`h2` alone, `h3` on
  29C-B's page, whose `StatsPage` provides 4). Every heading keeps its look: the CSS that selects an
  `h2` or `h3` by element in `stats/tabs/` (`OverviewTab.css`' `h2.overview-heading`,
  `sectionGrid.css`' `h2.activity-heading` and `h2.records-heading`, `RolesTab.css`'
  `.roles-section > h2`, `VotesTab.css`' `.votes-section > h2`) selects a class instead, each
  heading given one (`roles-heading`, `votes-heading`): change the selector and keep every
  declaration, then add any of `font-weight`, `font-style`, `font-size`, `line-height` and
  `margin` the rule does not state yet, at App.css's `h2` value, since the browser's `h3` look
  differs from App.css's `h2`.
- **`StatGroup`** draws a `section` named by its heading (`aria-labelledby`) or, with `label` and
  no `heading`, by `aria-label`, holding the heading and its children: a region, as ROLES' and
  VOTES' sections and OVERVIEW's "At a glance" are today. Per tab:
  - OVERVIEW: "At a glance" is `<StatGroup label="At a glance" className="overview-grid
    overview-dashboard">` (the group is the grid, as the `section` is today); Ratings, Headline and
    Games each wrap their heading and grid in `<StatGroup heading=… className="overview-group"
    headingClassName="overview-heading">`, `.overview-group` a flex column with OVERVIEW's 16px gap
    and `min-width: 0` on its children, 8px in the phone-only query (added to the rule that sets
    `.overview-tab`'s and `.overview-grid`'s), so nothing moves; the heading keeps its margins.
  - ROLES & CARDS and VOTES & POWERS: their local `Section` draws a `StatGroup` with
    `className="roles-section"` / `"votes-section"` (the grid of cards stays its child).
  - ACTIVITY: its local `Section` draws `<StatGroup className="activity-section"
    headingClassName="activity-heading">` (the grid is the group, as today).
  - RECORDS: each heading and the cells under it to the next heading are one `<StatGroup
    className="records-group" headingClassName="records-heading">`, `.records-group { display:
    contents }`, so the cards stay in the tab's one grid, and `.records-group > * { min-width: 0
    }`, as `.records-tab > *` no longer reaches them.
  - RIVALS and ENDINGS have no sub-headings and no groups: their cards are their section's.
- **The browser tests' scope.** `checkStatsPage(page, size, scope?)` and
  `statsPageProblems(page, scope?)`: `scope` a CSS selector (`".stats-main"`, `"#stats-roles"`);
  with it, the per-element checks (`sideways`' elements, `outsideCards`, `smallTargets`,
  `smallText`) look only inside `.stats-top` (29A's pinned header and bar) and the scope, while
  the page's own `scrollWidth` check stays page-wide. `outsideCards` names a card by its
  `.stats-card-title` (it read the `h3`). `expectWholeTables(page, tables, size, scope?)` finds
  each region inside the scope. `e2e/stats.ts` also exports `card(page, name, scope =
  ".stats-main")`, the region `name` (exact) inside the scope, which every spec's own `card` helper
  becomes. Each tab's spec declares `const SCOPE = ".stats-main"` (29C-B makes it
  `"#stats-<tab>"`) and passes it to every check and card look-up, since on 29C-B's page names
  repeat across sections (Player of the month, Ratings, Wins, Games, Sessions, and Teammates,
  Opponents and Who trusts whom twice in RIVALS) or match by part (Current streak and Current
  streaks).
- **No screenshots: a screen check instead.** The pull request says it changes nothing on screen
  in place of the before-and-after table, and shows it: an untracked spec,
  `frontend/e2e/pr-shots.spec.ts` (`test.skip(!process.env.PR_SHOTS)`), takes each of the seven
  tab addresses against `bigStatsData()` with the clock an hour after its last game, full page, at
  1600x900 and 820x1180 (a tall window: desktop rules, other columns) in `desktop` and 412x915 in
  `phone-412`, 21 shots, through `expect(page).toHaveScreenshot(name, { fullPage: true,
  animations: "disabled", threshold: 0, maxDiffPixels: 0 })`. Before any code changes it runs with
  `--update-snapshots`, recording them in the untracked `e2e/pr-shots.spec.ts-snapshots/`; at the
  end it runs without, and passes only if every tab draws as before, pixel for pixel. It runs once
  more with `TitleLevelContext`'s default set to 4 for that run only (never committed), so the
  groups' headings are `h3` and the cards' titles `h4`, as on 29C-B's page, and must still match:
  that is what shows each heading rule states its whole look. All runs on this machine. The spec
  and its snapshots stay untracked (files are staged by path) and are deleted only once the pull
  request is green, so a later fix under `frontend/src/` is checked again first.
- **The pull request's title:** `refactor(frontend): group the stats tabs' cards under their
  headings`.

## Global Constraints

- **Nothing on screen changes:** every heading, group and card looks and sits as before at every
  size (Task 4's screen check); the accessible tree gains the groups' regions (ROLES & CARDS' and
  VOTES & POWERS' sections and OVERVIEW's "At a glance" are regions already).
- **The tabs' code changes only for groups and heading levels;** each tab's unit tests still test
  it alone, unchanged but for what those two require.
- **The browser tests check what they did:** every `checkStatsPage` and `expectWholeTables` case
  still runs at its sizes, now through `SCOPE`.
- **The stats stay a chunk of their own** (`npm run first-download` unchanged).
- **Never touch:** `src/pinned/`, `PinnedBar*`, `FilterBar*`, `StatsApp*`, `TabsPage*`, `TabRow*`,
  `routes.ts`, `backend/` and `docs/superpowers/specs/`. A change one of them seems to need: stop
  and ask.
- **ES2020** in code and tests; no `e2e/` file imports `src/constants` or anything that does.
- **Environment:** `export JAVA_HOME=<java-17-home>` for every `npm run e2e` run; `cd frontend &&
  npm ci` once; one `E2E_PORT` from 4546 to 4999 that `lsof -nP -iTCP:<port> -sTCP:LISTEN` shows
  free (`<port>` below). Firefox does not launch on macOS here: run `firefox` in the Linux image
  (`DEVELOPMENT.md`, "Browser tests on Linux").
- **Branch and commits:** worktree and branch `phase-29c-a-stat-groups`, from
  `origin/development`. Conventional Commits with a scope, each test with its code, files staged
  by name (`frontend/e2e/pr-shots.spec.ts` and its snapshots stay untracked). A box of Phase 29C-A
  in `docs/PLAN.md` is ticked in the commit that does its work. Every commit and the pull request
  say `Part of #140`, never a closing keyword near `#140`.
- **Public repo:** nothing about the home server in code, docs, commits or the pull request.

## Review Focus

1. **The sub-headings' look under class selectors.** App.css's `h2` rule stops reaching a
   heading that becomes an `h3` on 29C-B's page, and the browser's `h3` look differs: each heading
   rule states its font, weight, style, size, line height and margin, so it looks the same as an
   `h2` today and as an `h3` later. Task 2 (`StatGroup`'s level cases) and Task 4, Step 4 (the
   screen check with the title level at 4).
2. **RECORDS' groups with `display: contents`:** the cards stay in the tab's one grid, packed as
   before, and a long name still wraps inside its card (`.records-group > *`). Task 4 (the screen
   check at 820x1180 and 412x915).
3. **A scoped check still catches what it did:** a wide element or a ranked table over its card
   inside the scope, and the page's own sideways scroll anywhere. Task 3 (`the page check catches
   what it should`).

---

### Task 1: Start check and the screen's record

**Files:**
- Modify: `docs/PLAN.md` (the Progress row of 29C-A reads "in progress")
- Create (never committed): `frontend/e2e/pr-shots.spec.ts` and its snapshots

- [ ] **Step 1: Check the start.** `origin/development` has 29A's `src/pinned/` and
  `stats/PinnedBar.tsx`, 29B's `FilterBar` with `playersSummary`, and #144's crosshair, checked by
  its code (`frontend/src/stats/charts/LineChart.css` exists and `frontend/e2e/stats.ts` exports
  `crosshairTooltip`); `stats/TabsPage.tsx` still draws one tab. If any is not so, stop and ask.
  `cd frontend && npm ci`.
- [ ] **Step 2: Write `frontend/e2e/pr-shots.spec.ts`** as Decisions' screen check says: one test
  per tab address (`/stats`, `/stats/roles`, `/stats/votes`, `/stats/rivals`, `/stats/endings`,
  `/stats/activity`, `/stats/records`), skipping projects other than `desktop` (1600x900 and
  820x1180, each set with `page.setViewportSize`) and `phone-412` (412x915): `stubStats(page,
  bigStatsData())` and `bigStatsData` from `e2e/stats.ts`, `page.clock.setFixedTime` an hour after
  the latest `endedAt`, `page.goto`, the tab's first `.stats-card` visible, `settle(page)` from
  `e2e/lobby.ts`, then `toHaveScreenshot(\`<tab>-<W>x<H>.png\`, { fullPage: true, animations:
  "disabled", threshold: 0, maxDiffPixels: 0 })`.
- [ ] **Step 3: Record the screen:** `cd frontend && PR_SHOTS=1 E2E_PORT=<port> npx playwright test
  e2e/pr-shots.spec.ts --project=desktop --project=phone-412 --update-snapshots`. Expected: 21
  snapshots written.
- [ ] **Step 4: Commit** `docs(plan): start phase 29c-a` (the Progress row).

---

### Task 2: Heading levels, groups and the tabs' headings

**Files:**
- Create: `frontend/src/stats/StatGroup.tsx`, `frontend/src/stats/StatGroup.test.tsx`
- Modify: `frontend/src/stats/StatCard.tsx`, `StatCard.test.tsx`, `tabs/tabs.ts`,
  `tabs/tabs.test.tsx`, `tabs/OverviewTab.tsx` and `.css`, `tabs/RolesTab.tsx` and `.css`,
  `tabs/VotesTab.tsx` and `.css`, `tabs/ActivityTab.tsx`, `tabs/RecordsTab.tsx`,
  `tabs/sectionGrid.css`, and those tabs' tests only where a group's markup needs it

**Interfaces:**
- Produces (29C-B and 29D rely on these names):
  ```ts
  // StatCard.tsx
  export type TitleLevel = 3 | 4;
  export const TitleLevelContext: React.Context<TitleLevel>;   // default 3
  // StatGroup.tsx
  export interface StatGroupProps {
    heading?: string;            // the visible heading, one level above the cards'
    label?: string;              // with no heading: the group's accessible name ("At a glance")
    className?: string;          // the group's own element's classes
    headingClassName?: string;   // the heading's classes
    children: ReactNode;
  }
  export function StatGroup(props: StatGroupProps): JSX.Element;  // section[aria-labelledby|aria-label] > h{level−1}? + children
  // tabs/tabs.ts
  export interface StatsTab { id: TabId; label: string; heading: string; Component: (props: { stats: StatsContext }) => JSX.Element }
  ```

- [ ] **Step 1: Write the failing tests.**
  - `StatCard.test.tsx`: `takesItsTitleLevelFromTheContext` (under `TitleLevelContext.Provider
    value={4}`, the title is a level-4 heading with class `stats-card-title`); today's level-3
    case unchanged.
  - `StatGroup.test.tsx`: `aHeadingOneAboveItsCards` (alone: a level-2 heading "Ratings", the
    region "Ratings" holding it and its children; under the context 4: level 3);
    `aLabelAndNoHeading` (`label="At a glance"`: the region "At a glance", no heading);
    `itsClassesGoWhereTheySay` (`className` on the `section`, `headingClassName` on the heading).
  - `tabs.test.tsx`: `eachTabHasItsHeading` (the seven headings in order, as Decisions lists).
  - `RecordsTab.test.tsx`: `eachHeadingGroupsItsCards` (the region "Streaks" holds the three
    streak cards and no other; "Trophies" holds Trophy holders); `OverviewTab.test.tsx`:
    `eachHeadingGroupsItsCards` (the region "Ratings" holds Power ranking and Rating history).
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/StatCard.test.tsx
  src/stats/StatGroup.test.tsx src/stats/tabs/`. Expected: FAIL (no context, no `StatGroup`, no
  `heading`).
- [ ] **Step 3: Implement** as in Decisions and Interfaces: the context and `h{level}` in
  `StatCard`, `StatGroup`, `heading` in `TABS`, and each tab's groups and heading classes; the CSS
  moves off element selectors and states the heading's look in full.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`. Expected: PASS; every tab's other tests
  unchanged.
- [ ] **Step 5: Commit** `refactor(frontend): group the stats tabs' cards under their headings`,
  ticking 29C-A's first box.

---

### Task 3: The browser tests' scopes

Nothing on screen changes: the stats specs learn to look inside one part of the page, all still
pointed at `.stats-main`, so 29C-B only moves each to its section.

**Files:**
- Modify: `frontend/e2e/stats.ts` (`statsPageProblems`, `checkStatsPage`, `expectWholeTables`,
  `outsideCards`' title, a shared `card`), `frontend/e2e/stats-shell.spec.ts` (`the page check
  catches what it should` only), `frontend/e2e/stats-overview.spec.ts`,
  `stats-roles.spec.ts`, `stats-votes.spec.ts`, `stats-rivals.spec.ts`, `stats-activity.spec.ts`,
  `stats-records.spec.ts`, `stats-sort.spec.ts`

**Interfaces:**
- Produces, in `e2e/stats.ts`:
  ```ts
  export function statsPageProblems(page: Page, scope?: string): Promise<{ sideways: string[]; outsideCards: string[]; smallTargets: string[]; smallText: string[] }>;
  export async function checkStatsPage(page: Page, size: Size, scope?: string): Promise<void>;
  export async function expectWholeTables(page: Page, tables: WholeTable[], size: Size, scope?: string): Promise<void>;
  /** The region `name` (exact) inside `scope`. */
  export function card(page: Page, name: string, scope?: string): Locator;  // scope ".stats-main" by default
  ```

- [ ] **Step 1: Write the tests** in `stats-shell.spec.ts`' `the page check catches what it
  should`: a scope that leaves out the wide element no longer names it in `sideways`, while the
  page's own `scrollWidth` check still fails it; a ranked table over its card's padding inside the
  scope is caught, one outside it is not; `outsideCards` names a card whose title is an `h4`. The
  test's existing card fixture (`<h3>Wins</h3>`) gives its `h3` the class `stats-card-title`, or
  its expected `"Wins: …"` would read `": …"` once `outsideCards` reads that class.
- [ ] **Step 2: Run** `cd frontend && E2E_PORT=<port> npm run e2e -- --project=desktop
  e2e/stats-shell.spec.ts`. Expected: FAIL (no `scope`).
- [ ] **Step 3: Implement** the scope (Decisions, "The browser tests' scope") and `card`; in
  each listed tab spec, `const SCOPE = ".stats-main"`, every `checkStatsPage`, `expectWholeTables`
  and card look-up given it, and its own `card` helper replaced by `e2e/stats.ts`' with `SCOPE`.
  `stats-overview.spec.ts`' `ratingHistory` reads its title as `.stats-card-title`.
- [ ] **Step 4: Run** every stats spec: `cd frontend && E2E_PORT=<port> npm run e2e --
  --project=desktop --project=phone-360 --project=phone-412 e2e/stats-`. Expected: PASS, nothing
  else changed.
- [ ] **Step 5: Commit** `test(frontend): scope the stats checks to a part of the page`, ticking
  29C-A's second box.

---

### Task 4: Docs, review, the screen check and the pull request

**Files:**
- Modify: `CLAUDE.md`, `docs/PLAN.md`
- Delete (never committed): `frontend/e2e/pr-shots.spec.ts` and
  `frontend/e2e/pr-shots.spec.ts-snapshots/`, in Step 8

- [ ] **Step 1: `CLAUDE.md`.** `StatGroup`, `TitleLevelContext` (`StatCard`'s title level),
  `TABS`' `heading`, the class selectors that replaced the element ones (`overview-heading`,
  `activity-heading`, `records-heading`, `roles-heading`, `votes-heading`), `.overview-group` and
  `.records-group`; `checkStatsPage`'s, `statsPageProblems`' and `expectWholeTables`' `scope`,
  `e2e/stats.ts`' `card`, `outsideCards`' title, and the specs' `SCOPE`. Fix every stale sentence:
  search for "h2.records-heading", "Germania One heading", "an `h2` over", "its `h3` title" and
  "outsideCards", and read the OVERVIEW, ROLES & CARDS, VOTES & POWERS, ACTIVITY and RECORDS
  paragraphs and `e2e/stats.ts`' for any other sentence on their headings or a card's title.
- [ ] **Step 2: `README.md`** says nothing this phase changes; leave it, and say so in the pull
  request's Docs.
- [ ] **Step 3: Review.** The `code-review` skill against `origin/development`, with the spec's
  "One page" (its headings, levels and groups) and this plan as the spec (CLAUDE.md's Workflow and
  "Issue work" say the rest). Fix every finding, Minor ones included, or write down why it needs
  no change; re-run the tests the fixes touch.
- [ ] **Step 4: The screen check.** Run Task 1, Step 3's command without `--update-snapshots`.
  Expected: 21 passed, every tab drawn as before. Then set `TitleLevelContext`'s default to 4 in
  `StatCard.tsx` (uncommitted), run it again, expect the same 21 passed, and set it back to 3
  (`git -C <worktree> diff frontend/src/stats/StatCard.tsx` empty). A heading that differs states
  the declarations it lacks (Decisions, "Heading levels"); fix it in its tab's CSS and run both
  again.
- [ ] **Step 5: Verify.** `cd frontend && npm test -- --run && npm run build && npm run
  first-download`; `cd backend && ./gradlew test`; every stats spec in `desktop`, `phone-360` and
  `phone-412` (`E2E_PORT=<port> npm run e2e -- --project=desktop --project=phone-360
  --project=phone-412 e2e/stats-`), and in Playwright's Linux image for `firefox`, `phone-360`
  and `phone-412` (`DEVELOPMENT.md`, "Browser tests on Linux"). Keep the counts.
- [ ] **Step 6: Commit and push** `docs(claude): describe the stat groups and the tests' scopes`,
  ticking 29C-A's docs box and its acceptance's tests box (Step 5 has passed), then `git push -u
  origin phase-29c-a-stat-groups`.
- [ ] **Step 7: Open the pull request** with the title from Decisions and the body in this order:
  "Changes nothing on screen" with Task 4's screen check (21 full-page screenshots, the seven tabs
  at 1600x900, 820x1180 and 412x915, identical before and after, and again with the title level
  at 4) in place of the screenshot table; Changes; Decisions; Review; Tests with the counts; Docs;
  ending `Part of #140`.
- [ ] **Step 8: CI** to green (CLAUDE.md's "Issue work", "CI and merging"); after any fix under
  `frontend/src/`, run Step 4 again before pushing it. Once green, delete the spec and its snapshot
  folder, and tick "PR merged into `development`" in the last commit before the merge
  (`docs(plan): mark phase 29c-a merged`). The merge is a yes in chat, then the image check ("Issue
  work", "After a merge"). Phase 29C-B starts once it has merged.

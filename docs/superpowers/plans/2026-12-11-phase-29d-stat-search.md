# Phase 29D: Stat search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A search box in the stats page's bar narrows the one page to the cards whose title
matches, as harborstats' stat search does, with counts on the section buttons, the match
highlighted, and a line when nothing matches.

**Architecture:** A pure matcher, `statSearch.ts`, compares a query with a card's title (a part
anywhere, or the whole title with `*` and `?`) and gives the part to highlight. `StatsPage` keeps
the query and provides it through a context; each `StatCard` reads it, hides itself and marks its
title, and reports whether it matches to a registry its group and its section each hold, which
count their matches to hide themselves and give `SectionNav` its counts. The tabs do not change,
and a keystroke runs no stats module and draws no table again.

**Tech Stack:** React 18 (context, `useSyncExternalStore`, `useId`), TypeScript 5, CSS (`:has()`),
Vitest with Testing Library, Lucide (`Search`, `X`), Playwright (macOS and its Linux image). No
new dependency.

**Spec:** [`docs/superpowers/specs/2026-12-11-one-stats-page-design.md`](../specs/2026-12-11-one-stats-page-design.md),
"The stat search *(Phase 29D)*", "One page" (the bar's rows), "Pinned bars" (kept shown while the
focus is in the bar), "Testing" (29D), "Phasing", "Names the phases share" and "Left to the
builder"; harborstats' `web/lib/wildcard.ts` and its tests are the matcher's model (their cases
are copied into Task 2). Phase 29D's section of [`docs/PLAN.md`](../../PLAN.md) holds the boxes
this plan ticks. It builds on Phase 29C-A's `StatGroup` and `TitleLevelContext`
([plan](2026-12-11-phase-29c-a-stat-groups.md), Task 2 Interfaces) and Phase 29C-B's `StatsPage`
and `SectionNav` ([plan](2026-12-11-phase-29c-b-one-stats-page.md), Tasks 2 and 3 Interfaces).

## Decisions

The spec settles what players see; these settle what it leaves to the build.

- **When.** This phase starts once 29C-B has merged, from `origin/development`. It is the last of
  issue #140's five phases: its pull request closes #140.
- **Files.** Created: `stats/statSearch.ts` and its test; `stats/StatSearch.tsx` (the box, the
  query's context and the match registry), `StatSearch.css` and its test;
  `e2e/stats-search.spec.ts`. Changed: `StatCard.tsx`, `StatGroup.tsx`, `SectionNav.tsx` and
  `.css`, `StatsPage.tsx` and `.css`, and their tests. Nothing else in `src/` changes.
- **Matching.** `normalizeQuery(q)` is `q.trim()`. `matchTitle(title, query)` normalizes the
  query; a blank one matches with nothing to mark (`{ start: 0, end: 0 }`); without `*` or `?` it
  is the first place the lower-cased query occurs in the lower-cased title, else `null`; with
  either, a `RegExp` of the whole lower-cased title (`^…$`, `*` as `.*`, `?` as `.`, every other
  character escaped) and, on a match, the whole title (`{ start: 0, end: title.length }`). The
  stats' titles are fixed English, so lower-casing keeps their positions.
- **The query's context** (`StatQueryContext`, a string, `""` by default) holds the normalized
  query; outside `StatsPage` (a player's page, PLAYERS) it is `""`, so nothing hides or marks.
- **The registry.** `createMatchRegistry()` keeps a `Map` of card ids to whether each matches and
  notifies subscribers; `set` notifies nothing when the id's value is unchanged, and `snapshot()`
  returns the same `{ matches, cards }` object until a change (as `useSyncExternalStore` needs);
  `useMatchCount(registry)` reads it through `useSyncExternalStore`. `MatchRegistryContext` holds
  the chain of registries a card is inside (its section's, then its group's, if any). `StatsPage`
  makes the seven sections' registries once (`useState(() => new Map(TABS.map((t) => [t.id,
  createMatchRegistry()])))`) and hands each to its `StatsSection` as a prop; `StatGroup` makes its
  own (`useState(createMatchRegistry)`). Each provides the chain with its registry added, the
  array made with `useMemo` on the outer chain and the registry, so a provider's value changes
  only when its chain does. A card reports to every registry of its chain in a layout effect,
  keyed by `useId()`, and removes itself on unmount.
- **What re-renders on a keystroke.** Only what reads the query or a count: every `StatCard`,
  every `StatGroup`, each section's frame and the bar. 29C-B's `StatsSection` (a `memo` on its tab
  and the deferred stats) is split in two: `StatsSection` stays the memo, now also taking its
  `registry`, and renders `<SectionFrame tab={tab} registry={registry}>{<tab.Component stats={stats}
  />}</SectionFrame>`; `SectionFrame` draws the `section#stats-<id>` and its heading, provides the
  registry, reads its count and the query, and sets `hidden`. On a keystroke the context reaches
  `SectionFrame` through the memo, and its `children` is the element `StatsSection` made last
  time, so React draws no tab, no table and runs no module again. Unit tests hold it (Task 3,
  `aKeystrokeDrawsNoTableAgain`, and Task 4, `aKeystrokeDrawsNoTabAgain`).
- **Hiding.** A card with no match sets `hidden` on its `section`; a group with a search and no
  match left sets `hidden`, its heading with it; a section likewise. `StatsPage.css` makes
  `hidden` win over the stats' own `display` rules inside the sections (`.stats-sections
  [hidden] { display: none !important }`) and hides a tab's grid cell that holds a hidden card
  (`.stats-sections :is(.activity-cell, .records-cell):has(> .stat-card[hidden]) { display: none
  }`). The lit rule gets only shown sections: `StatsPage` leaves out of `litSection`'s `tops`
  every section with `hidden` (29C-B read every section, none of which could hide), so a hidden
  section is never lit.
- **The box** (`StatSearchBox`): `div.stat-search` holding Lucide's `Search` (`aria-hidden`), an
  `input type="search"` (`aria-label` and placeholder "Search stats", `enterKeyHint="search"`,
  `autoComplete="off"`, `spellCheck={false}`) and, while it holds text, a `button.stat-search-clear`
  ("Clear search", Lucide's `X`), which empties it and puts the focus back in the field. Escape in
  the field empties it. Its look copies `players/PlayersPage.css`' `.players-search` (the field,
  the icon, the placeholder, the focus outline), 16px text and 44px targets (the field and the
  clear button) wherever the stacked query matches. The browser's own clear button is hidden
  (`.stat-search input::-webkit-search-cancel-button { -webkit-appearance: none; display: none }`),
  so there is one. The clear button: no face of its own (App.css's button look undone as the
  header's speaker undoes it: `background: none`, no `::before`, no border), the `X` at 16px in
  `--textColorOnDark`, white on hover and focus, the stats' focus outline, standing inside the
  field's right end (`position: absolute`, the field's right padding leaving it room). Desktop
  and tall windows: after the `FilterBar` in `div.stats-bar-row`, `flex: 1 1 14em`, `min-width:
  min(100%, 12em)`, `max-width: 24em`, `margin-left: auto`; phones: a line of its own across the
  bar (`flex-basis: 100%`), between the Players line and the buttons.
- **Counts.** `SectionNav` takes `counts?: Partial<Record<TabId, number>>`, given by `StatsPage`
  only while the query is not blank. Each button then ends with `span.section-count`, the number
  in a pill (`rgba(0, 0, 0, 0.25)`, white Montserrat 700, `border-radius: 999px`, padding `0 6px`,
  6px after the label), `aria-hidden`, followed by a hidden `span.section-count-words` (" 1
  match", " 3 matches", " no matches", each starting with a space), so the link's name reads
  "ROLES & CARDS 1 match". At 0 the button is grey (`stats-grey`, never the orange) at `opacity:
  0.5`, `aria-disabled="true"`, and every `click` and `auxclick` on it is prevented and presses
  nothing (so neither Enter nor a middle or modified click opens it anywhere).
- **The no-match line and the status.** With a query and no match anywhere, `StatsPage` shows
  `p.stats-no-match` "No stats match “<query>”." (the normalized query, typographic quotes) as the
  first child of `div.stats-sections`, before the sections, all of which are hidden. A
  `div[role="status"].stats-search-status`, drawn out of sight (the clip pattern of
  `charts/charts.css`), says `${n} stat${n === 1 ? "" : "s"} match${n === 1 ? "es" : ""}` while
  there is a query, and nothing without one.
- **Scrolling.** `StatsPage` keeps the query (`useState`). After each change to a different
  non-blank normalized query, a layout effect scrolls `div.stats-sections`' top to just under the
  bar at once (`scrollIntoView({ block: "start" })`, which 29A's `scroll-padding-top` lands under
  the bar). When the query becomes blank, the handler first finds the first shown `.stat-card`
  whose bottom is below `--pinned-top`, and after the render that card is scrolled to just under
  the bar. A section press while searching goes to that section as in 29C-B.
- **Back and forward under a search.** The query stays through back and forward (the spec), but a
  place saved under another query names cards that may now be hidden. So `StatsPage` keeps the
  normalized query in the current entry beside 29C-B's `statsScrollY` (`statsQuery`, written by
  `history.replaceState({ ...history.state, statsQuery }, "")` after each query change and each
  change of address, and by 29C-B's place-keeping write), and 29C-B's pop restore uses an entry's
  `statsScrollY` only when its `statsQuery` (`""` when absent) equals the query now; otherwise it
  lands as a load does (the section's heading for `/stats/<tab>`, `div.stats-sections`' top under
  a query for `/stats`, else nothing). `routes.ts` does not change: `navigate`'s save spreads the
  entry's state, keeping `statsQuery`.
- **The highlight.** `StatCard`'s title is its text before the match, a `mark.stat-search-mark`
  (`background: #f08a5d; color: var(--backgroundDark); border-radius: 2px`) holding the matched
  part, and the rest; with no query or a blank range, the plain title. The heading's text, and so
  its accessible name, is the title either way.
- **The bar on phones** stays shown while the box has the focus: 29A's `PinnedBar` keeps its bar
  shown while a text field in it has the focus, so nothing is added; the e2e test holds it.
- **The counts the tests pin**, from the tabs' titles on `development`: `streak` 6 (OVERVIEW 3,
  RECORDS 3), `rate` 7 (OVERVIEW 1, ROLES & CARDS 4, VOTES & POWERS 1, ENDINGS 1), `*rivalry` 2
  (RIVALS), `t?me*` 3 (ROLES & CARDS 1, VOTES & POWERS 2). A title added or renamed later changes
  them; the tests name each section's count, so the change shows where.
- **Screenshots:** against `bigStatsData()`, the clock an hour after its last game, viewport shots
  at 1600x900 (`desktop`) and 412x915 (`phone-412`): `/stats` at its top (`top`); after typing
  `rate` (`search`); after typing `*rivalry` (`wildcard`); after typing `zzz` (`no-match`). On
  `development` only `top` exists; the pull request's table shows the others as "after" alone.
- **The pull request's title:** `feat(frontend): search the stats page by card title`; its body ends
  `Closes #140.`

## Global Constraints

- **The box (spec), exactly:** `input type="search"` named "Search stats", placeholder "Search
  stats", Lucide's `Search` inside it at the left, a clear button (Lucide's `X`, "Clear search")
  at its right while it holds text, Escape clearing it too; PLAYERS' search box's look, 16px text
  and a 44px target wherever the stacked query matches.
- **Matching (spec):** trimmed, ignoring case; blank is no search; without `*` or `?` a part
  anywhere; with either, the whole title, `*` any run (none included), `?` any one, every other
  character, regex characters included, itself; the part to highlight the first occurrence, or the
  whole title with a wildcard.
- **What hides (spec):** a card whose title does not match, its grid cell with it; a group with
  none left, its heading too; a section with none left, its heading too; nothing else moves.
- **Counts (spec):** while there is a search each section button shows its count; a button at 0
  is greyed, `aria-disabled="true"`, and does nothing; with no match anywhere, "No stats match
  “…”."; a hidden status line "N stats match" as the query changes.
- **State (spec):** the query is the page's state, never the address; it stays through filter
  changes, section presses and back and forward between section addresses, and goes with a reload
  or another page.
- **A keystroke runs no module and draws no table again.**
- **Fit:** `checkStatsPage` passes at every `statsSizesFor` size in `desktop`, `firefox`,
  `phone-360` and `phone-412`, searched and not; phone fits checked in Playwright's Linux image
  too.
- **Never touch:** the tabs (`stats/tabs/`), `FilterBar*`, `PinnedBar*`, `src/pinned/`,
  `routes.ts`, `e2e/stats.ts` beyond what Task 4 needs (none is expected), `backend/` and
  `docs/superpowers/specs/`. A change one of them seems to need: stop and ask.
- **ES2020** in code and tests; no `e2e/` file imports `src/constants` or anything that does.
- **Environment:** `export JAVA_HOME=<java-17-home>` for every `npm run e2e` run; `cd frontend &&
  npm ci` once; one `E2E_PORT` from 4546 to 4999 that `lsof -nP -iTCP:<port> -sTCP:LISTEN` shows
  free (`<port>` below). Firefox does not launch on macOS here: run `firefox` in the Linux image
  (`DEVELOPMENT.md`, "Browser tests on Linux").
- **Branch and commits:** worktree and branch `phase-29d-stat-search`, from `origin/development`.
  Conventional Commits with a scope, each test with its code, files staged by name
  (`frontend/e2e/pr-shots.spec.ts` stays untracked). A box of Phase 29D in `docs/PLAN.md` is
  ticked in the commit that does its work. Commits say `Part of #140`; the pull request's body
  ends `Closes #140.`
- **Public repo:** nothing about the home server in code, docs, commits or the pull request.

## Review Focus

1. **A filter change while searching** (a chip pressed with "rate" typed): the new cards that
   draw after the deferred stats catch up are hidden or shown by the same query, and the counts
   follow, with no card of the old filter left counted. Task 4 (`aFilterChangeKeepsTheSearch` and
   `a filter change keeps the search`).
2. **A query that is all spaces, or only wildcards** (`"   "`, `"*"`, `"?"`): spaces are no
   search; `*` matches every card and marks every title whole; `?` matches no title longer than
   one character, so the no-match line shows. Task 2 (`blankAndWildcardOnlyQueries`).
3. **Regex characters typed by a reader** (`(`, `[`, `+`, `.`, `\`), alone and beside a wildcard
   (`"(*"`, `"*(president)"`, `"a.b*"`): never throw, and match themselves (`"/"` matches
   "Liberal / Fascist wins"). Task 2 (`regexCharactersMatchThemselves`,
   `regexCharactersBesideWildcards`).
4. **Pressing a section button whose count is 0**, by mouse, by keyboard (Enter) and with a
   modifier key or the middle button: nothing scrolls, no history entry is made, no tab opens.
   Task 3 (`aDisabledButtonDoesNothing`) and Task 4 (`a button at 0 does nothing`).
5. **Clearing the search with the page scrolled deep into a section**: the card that was first
   under the bar stays just under it, rather than the page jumping to the top or to where it was
   before the search. Task 4 (`clearing keeps the first card in view`).
6. **Back to an entry left under another query**: the query stays and the page lands on the
   section, not on a place that named other cards. Task 4 (`aPopUnderAnotherQueryLandsOnTheSection`,
   `back and forward keep the search`).

---

### Task 1: Start check and the "before" screenshot

**Files:**
- Modify: `docs/PLAN.md` (the Progress row of 29D reads "in progress")
- Create (never committed): `frontend/e2e/pr-shots.spec.ts`
- Create: `docs/pr/phase-29d-stat-search/before-top-{1600x900,412x915}.png`

- [ ] **Step 1: Check the start.** `origin/development` has `StatsPage.tsx` (with `StatsSection`,
  `div.stats-bar-row` and `div.stats-sections`), `StatGroup.tsx`, `SectionNav.tsx` (with
  `litSection`) and `TitleLevelContext` in `StatCard.tsx`, as 29C-A's and 29C-B's plans give them.
  If any is missing, stop and ask. `cd frontend && npm ci`.
- [ ] **Step 2: Write `frontend/e2e/pr-shots.spec.ts`** (`test.skip(!process.env.PR_SHOTS)`, `const
  PREFIX = "before"`) for Decisions' states in `desktop` and `phone-412` (with `PREFIX` "before",
  only `top`), saving viewport shots to this worktree's
  `docs/pr/phase-29d-stat-search/${PREFIX}-<state>-${W}x${H}.png`.
- [ ] **Step 3: Run** `cd frontend && PR_SHOTS=1 E2E_PORT=<port> npx playwright test
  e2e/pr-shots.spec.ts --project=desktop --project=phone-412`. Expected: two PNGs.
- [ ] **Step 4: Commit** `docs(plan): start phase 29d`, then `docs(docs): add phase 29d's before
  screenshots`.

---

### Task 2: The matcher

**Files:**
- Create: `frontend/src/stats/statSearch.ts`, `frontend/src/stats/statSearch.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface TitleMatch { start: number; end: number }  // the part of the title to mark; empty for a blank query
  export function normalizeQuery(query: string): string;
  export function hasWildcard(query: string): boolean;
  export function matchTitle(title: string, query: string): TitleMatch | null;
  ```

- [ ] **Step 1: Write the failing tests** (harborstats' cases, with the ranges):
  ```ts
  it("matchesEverythingForABlankQuery")        // "" and "   " → { start: 0, end: 0 } on "Average Score"
  it("findsAPartIgnoringCase")                 // ("Average Score", "score") → { start: 8, end: 13 }; "SCORE" the same; "avg" → null
  it("marksTheFirstPlaceItOccurs")             // ("Win rate as Liberal", "a") → { start: 5, end: 6 }
  it("trimsTheQuery")                          // ("Win rate", "  rate ") → { start: 4, end: 8 }
  it("starMatchesAnyRunAndAnchors")            // "score*" on "Score Histogram" → { 0, 15 }; on "Average Score" → null; "*rivalry*" on "Closest Rivalry" → whole; "*rivalry" on "Most Lopsided Rivalry" → whole
  it("questionMatchesOneCharacter")            // "t?er*" on "Tier Showdown" → whole; "t?er" → null
  it("regexCharactersMatchThemselves")         // "winning vs*" on "Winning vs Losing Score" → whole; "a.b" on "A.B" → { 0, 3 } and on "AxB" → null; "/" on "Liberal / Fascist wins" → { 8, 9 }; "(", "[", "+", "\\" never throw and match only themselves
  it("regexCharactersBesideWildcards")         // "*(president)" on "Deep cover (president)" → whole, on "Deep cover president" → null; "(*" on "(a" → whole, on "a(" → null; "a.b*" on "A.B c" → whole, on "AxB c" → null; "[*", "+?", "\\*" and "*)" never throw
  it("blankAndWildcardOnlyQueries")            // "*" on any title → whole; "?" on "Win rate" → null, on "W" → { 0, 1 }
  ```
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/statSearch.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** as in Decisions and Interfaces.
- [ ] **Step 4: Run** it again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(frontend): match stat titles as harborstats does`.

---

### Task 3: The query, the registry, the cards, groups and buttons

**Files:**
- Create: `frontend/src/stats/StatSearch.tsx`, `StatSearch.css`, `StatSearch.test.tsx`
- Modify: `frontend/src/stats/StatCard.tsx` and `StatCard.test.tsx`, `StatGroup.tsx` and
  `StatGroup.test.tsx`, `SectionNav.tsx`, `SectionNav.css` and `SectionNav.test.tsx`

**Interfaces:**
- Consumes: Task 2; 29C-A's `StatGroup` and `TitleLevelContext`, and 29C-B's `SectionNav`.
- Produces:
  ```ts
  // StatSearch.tsx
  export const StatQueryContext: React.Context<string>;              // the normalized query, "" for none
  export interface MatchRegistry { set(id: string, matches: boolean): void; remove(id: string): void; subscribe(onChange: () => void): () => void; snapshot(): MatchCount }
  export interface MatchCount { matches: number; cards: number }
  export function createMatchRegistry(): MatchRegistry;
  export const MatchRegistryContext: React.Context<readonly MatchRegistry[]>;  // [] by default
  export function useMatchCount(registry: MatchRegistry): MatchCount;
  /** A card's match for its title, reported to every registry it is inside; null when it does not match. */
  export function useTitleMatch(title: string): TitleMatch | null;
  export interface StatSearchBoxProps { value: string; onChange: (value: string) => void }
  export function StatSearchBox(props: StatSearchBoxProps): JSX.Element;
  // SectionNav.tsx
  export interface SectionNavProps { lit: TabId; search: string; onPress: (id: TabId) => void; counts?: Partial<Record<TabId, number>> }
  ```

- [ ] **Step 1: Write the failing tests.**
  - `StatSearch.test.tsx`: `theRegistryCountsItsCards` (set three ids, two matching: `{ matches: 2,
    cards: 3 }`; remove one: follows; a subscriber called on each change);
    `theBoxIsNamedAndClears` (field "Search stats" with its placeholder; no "Clear search" while
    empty; typing calls `onChange`; with a value, "Clear search" calls `onChange("")` and focuses
    the field; Escape in the field calls `onChange("")`).
  - `StatCard.test.tsx`: `marksTheMatchedPart` (query "rate" on "Win rate": a `mark` holding
    "rate", the heading's name still "Win rate"); `hidesWhenItDoesNotMatch` (query "zzz": the
    region is hidden); `nothingChangesWithoutAQuery` (no `mark`, not hidden);
    `reportsToEveryRegistryItIsIn` (a chain of two registries: both count it);
    `aKeystrokeDrawsNoTableAgain` (a wrapper component holds the query in its own state and
    renders `<StatQueryContext.Provider value={query}>{children}</StatQueryContext.Provider>`, its
    `children` a `StatCard` holding a component that counts its renders, made once by the test;
    the wrapper's query set three times: the counter rendered once).
  - `StatSearch.test.tsx` also: `aRegistrySetToTheSameValueIsSilent` (a subscriber not called, and
    `snapshot()` the same object, after `set` with an unchanged value).
  - `StatGroup.test.tsx`: `hidesWithNoMatchLeft` (two cards, query matching neither: the group and
    its heading hidden; matching one: shown); `registersItsCardsWithTheSectionToo` (a section
    registry above the group counts the group's cards).
  - `SectionNav.test.tsx`: `showsCountsWhileSearching` (counts `{ roles: 1, votes: 3 }`: "ROLES &
    CARDS 1 match", "VOTES & POWERS 3 matches"; no counts prop: no count);
    `aDisabledButtonDoesNothing` (count 0: `aria-disabled="true"`, grey; a plain click and an
    `auxclick` call no `onPress` and each one's default is prevented; Enter and modified clicks,
    which jsdom does not turn into clicks, are Task 4's browser case).
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/StatSearch.test.tsx
  src/stats/StatCard.test.tsx src/stats/StatGroup.test.tsx src/stats/SectionNav.test.tsx`.
  Expected: FAIL.
- [ ] **Step 3: Implement** as in Decisions and Interfaces. `StatGroup` makes its registry,
  provides the chain with it added, reads its count and the query, and sets `hidden` when the
  query is not blank and the count is 0.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`. Expected: PASS; every tab's tests
  unchanged (no query outside `StatsPage`).
- [ ] **Step 5: Commit** `feat(frontend): hide, mark and count stat cards by a search`.

---

### Task 4: The search on the page

**Files:**
- Modify: `frontend/src/stats/StatsPage.tsx`, `StatsPage.css`, `StatsPage.test.tsx`
- Create: `frontend/e2e/stats-search.spec.ts`

**Interfaces:**
- Consumes: Tasks 2 and 3; 29C-B's `StatsSection`.

- [ ] **Step 1: Write the failing tests.**
  - `StatsPage.test.tsx`:
    ```ts
    it("theBoxIsInTheBarRow")                 // .stats-bar-row holds the Players button, then the field "Search stats"
    it("aSearchNarrowsThePage")               // type "streak": every shown card's title contains "streak" (any case); OVERVIEW's and RECORDS' sections shown, ROLES & CARDS' hidden
    it("theButtonsCountTheirMatches")         // "streak": the OVERVIEW and RECORDS buttons carry their counts; ROLES & CARDS "no matches", aria-disabled
    it("theNoMatchLine")                      // "zzz": "No stats match “zzz”."; every section hidden; status "0 stats match"
    it("theStatusCounts")                     // "streak": the status says the shown cards' number, "N stats match"
    it("aFilterChangeKeepsTheSearch")         // type "rate", press a chip: the field still "rate", the shown cards still match it, counts recomputed
    it("aPressKeepsTheSearch")                // type "rate", press ENDINGS: the field still "rate"
    it("aChangeScrollsToTheSections")         // scrollIntoView called on .stats-sections after "r", again after "ra"; not after "ra " (same normalized query)
    it("aKeystrokeDrawsNoTabAgain")           // one tab's component spied (vi.mock): typing three letters renders it no more
    it("aHiddenSectionIsNeverLit")            // "streak" typed, the headings' rects stubbed so ROLES' top is at the bar: litSection gets no hidden section, and ROLES & CARDS is not lit
    it("aPopUnderAnotherQueryLandsOnTheSection") // an entry with statsScrollY 1200 and statsQuery "rate", the query now "": a popstate to it lands on its section's heading, never scrollTo(0, 1200); with statsQuery "" it restores 1200
    it("theQueryIsKeptInTheEntry")            // type "rate": history.state.statsQuery is "rate"; clear: ""
    ```
  - `stats-search.spec.ts`, against `bigStatsData()` an hour after its last game:
    - `searching narrows the page and counts`: type `rate`: every visible `.stats-card-title`
      contains it (ignoring case), each match a `mark`; seven cards shown, the buttons' counts as
      Decisions pins them and summing to the visible cards; a section with none is hidden and its
      button `aria-disabled`; `streak` the same with its six; `checkStatsPage` at every
      `statsSizesFor` size, searched.
    - `wildcards match whole titles`: `*rivalry` shows exactly Closest rivalry and Most lopsided
      rivalry, each title marked whole; `t?me*` exactly its three.
    - `grid cells and group headings hide with their cards`: type `times`: in ACTIVITY no
      `.activity-cell` takes room without a shown card in it (each hidden cell's box 0×0), the
      group heading "Timing" shown and "Games", "When" and "Sessions and gaps" hidden; in VOTES &
      POWERS the group "POWERS AND SURVIVAL" shown and "ELECTIONS AND VOTES" hidden; in ROLES &
      CARDS "Roles" shown and "As president" hidden.
    - `the box's place`: where the phone-only query does not match, the field in the bar's first
      row after the Players button (their middles within 2px), its right edge at the row's right
      (±1px); where it matches, on a line of its own between the Players line and the buttons.
    - `a button at 0 does nothing`: `streak` typed, ROLES & CARDS focused and Enter pressed, then
      Ctrl+click (Meta on macOS) and a middle click on it: the address, `scrollY` and the number of
      pages in the context unchanged.
    - `the charts come back whole`: type `zzz`, then clear: ACTIVITY's Games over time and
      OVERVIEW's Rating history draw at their cards' width again (each `svg`'s width within 1px of
      its frame's).
    - `the no-match line`: `zzz`: the line, no section shown, `checkStatsPage` passes.
    - `a filter change keeps the search`, `a section press keeps the search`, and `back and forward
      keep the search` (between two section addresses).
    - `clearing keeps the first card in view`: with `e` typed (most cards still shown), scroll deep
      into RECORDS so a card is first under the bar, press Clear search: that card's top within 2px
      of the computed `--pinned-top`; again by Escape in the field.
    - `the box on phones` (phone projects): the field 16px and the field and clear button 44px
      targets; focus it, `window.scrollBy` down 600 in steps of 100: the bar never `is-hidden`; at
      320x568 in `phone-360` the field takes its own line, the page passing `checkStatsPage` with a
      query.
    - `a reload forgets the search`: type `rate`, reload: the field is empty and every section
      shown.
- [ ] **Step 2: Run** `cd frontend && npx vitest run src/stats/StatsPage.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement** as in Decisions: the query state, the box in the row, the seven
  registries and `StatsSection`'s split into the memo and `SectionFrame`, the counts, the line, the
  status, the scroll, the query kept in the entry and the pop's check; the CSS for the box's place
  and the hiding rules.
- [ ] **Step 4: Run** `cd frontend && npm test -- --run`, then `E2E_PORT=<port> npm run e2e --
  --project=desktop --project=phone-360 --project=phone-412`. Expected: PASS, every spec.
- [ ] **Step 5: Run Linux's fonts and Firefox**: serve the jar with `TEST_SIGN_IN=true` on
  `<port>` and run `--config playwright.linux.config.ts` for `firefox`, `phone-360` and
  `phone-412` with `e2e/stats-` in the Playwright image. Expected: PASS.
- [ ] **Step 6: Commit** `feat(frontend): search the stats page by card title`, ticking 29D's
  first two boxes.

---

### Task 5: Docs, review, the "after" shots and the pull request

**Files:**
- Modify: `CLAUDE.md`, `README.md`, `docs/PLAN.md`
- Create: `docs/pr/phase-29d-stat-search/after-{top,search,wildcard,no-match}-{1600x900,412x915}.png`
- Delete: `frontend/e2e/pr-shots.spec.ts`

- [ ] **Step 1: `CLAUDE.md`.** `statSearch.ts`, `StatSearch.tsx` (the box, `StatQueryContext`,
  the registry and `useTitleMatch`), `StatCard`'s mark and `hidden`, `StatGroup`'s and the
  sections' hiding, `SectionNav`'s `counts`, the no-match line and the status, where the page
  scrolls on a search, the hiding CSS, and `stats-search.spec.ts`. Fix every stale sentence.
- [ ] **Step 2: `README.md`.** The stats page: a search box finds stats by their title (with `*`
  and `?` for whole titles), each section button counting its matches.
- [ ] **Step 3: Review.** The `code-review` skill against `origin/development`, with the spec's
  Phase 29D, issue #140 and this plan as the spec (CLAUDE.md's Workflow and "Issue work" say the
  rest). Fix every finding, Minor ones included, or
  write down why it needs no change; re-run the tests the fixes touch.
- [ ] **Step 4: The "after" shots**: `PREFIX = "after"`, every state, run as in Task 1, Step 3,
  then delete the spec.
- [ ] **Step 5: Verify.** `cd frontend && npm test -- --run && npm run build && npm run
  first-download`; `cd backend && ./gradlew test`. Keep the counts.
- [ ] **Step 6: Commit and push** (`docs(claude): …`, `docs(readme): …`, `docs(docs): add phase
  29d's after screenshots`, ticking 29D's docs box and its acceptance's tests box, as Step 5 and the
  browser runs have passed), then `git push -u origin phase-29d-stat-search`.
- [ ] **Step 7: Open the pull request** with the title from Decisions, the body in this order
  (Before and after, pinned to the pushed head; Changes; Decisions;
  Review; Tests with the counts; Docs), ending `Closes #140.`
- [ ] **Step 8: CI** to green (CLAUDE.md's "Issue work", "CI and merging"); tick "PR merged into
  `development`" in the last commit before the merge (`docs(plan): mark phase 29d merged`). The
  merge is a yes in chat, then the image check ("Issue work", "After a merge") and that #140
  closed.

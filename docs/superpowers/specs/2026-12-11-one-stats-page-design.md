# One stats page, a stat search and pinned headers: design

Date: 2026-12-11
Status: approved design, planned as Phases 29A, 29B, 29C-A, 29C-B and 29D (`docs/PLAN.md`)
Issue: [#140](https://github.com/jussaw/Secret-Hitler-Online/issues/140)

## Why

The stats are seven tabs, one page each. Finding one stat means guessing which tab holds it, and
nothing stays at the top: the site header, the filter and the tab row all scroll away. The user
wants every stat on one page, with buttons that jump to each section, a search box that narrows
the page to the stats whose titles match, and the filter, the search and the section buttons
pinned under the header while the page scrolls. Every page's header stays pinned too, and so do
the other stats pages' filters. harborstats, the user's own stats site that these pages follow,
has the same thing: its stats page is one list of sections under a sticky bar holding a player
filter (a dropdown) and "Search stats", with `*` and `?` wildcards
(`web/components/StatsSearch.tsx`, `web/lib/wildcard.ts`).

The issue settles most of what players see (its "Change", "Add" and "Decided" sections). This
design adds what the user decided while it was written, the measurements behind those choices, and
how the work is built in five phases.

## What is there today

Paths are under `frontend/src/`, as of `development` at dde1324.

- **The stats' home** (`stats/TabsPage.tsx`): `FilterBar`, then `TabRow`, then the one tab the
  address names, at `/stats` (OVERVIEW) and `/stats/<tab>` (`parseRoute`, `stats/routes.ts`).
  `TABS` (`stats/tabs/tabs.ts`) lists the seven tabs in order with their labels and components.
  `document.title` is "Stats · Secret Hitler Online" on every tab (`StatsApp`'s `TITLES`).
- **The tabs.** Every stat is a `StatCard` (`stats/StatCard.tsx`): a `section` named by its `h3`
  title, the definition, then the stat. There are 98: OVERVIEW 14, ROLES & CARDS 17, VOTES & POWERS
  26, RIVALS 8, ENDINGS 8, ACTIVITY 15, RECORDS 10. Five tabs group their cards under `h2`
  sub-headings, each drawn its own way: OVERVIEW (an unlabelled "At a glance" `section`, then
  Ratings, Headline and Games, each `h2.overview-heading` before a grid), ROLES & CARDS and VOTES &
  POWERS (a `section` per sub-heading), ACTIVITY (a `Section` component; each card in a
  `div.activity-cell`) and RECORDS (one grid holding five `h2.records-heading`s and ten
  `div.records-cell`s). RIVALS and ENDINGS have none. One title repeats across tabs: Player of the
  month (OVERVIEW and RECORDS).
- **The filter** (`stats/FilterBar.tsx`): a dark box holding a chip per player and the switch
  "Include games with Bots", the address's `?players=…&cpu=1`. In the phone-only query it folds
  into one line, "Players: 7 of 8 · Bots off", that opens the chips and the switch below it.
  `showPlayers={false}` draws the switch alone (PLAYERS, with its search box before it, and a
  player's page).
- **The tab row** (`stats/TabRow.tsx`): seven links in the button look, the current tab orange with
  `aria-current="page"` and the others grey, wrapping on desktop and scrolling sideways in one row
  on phones, where the current tab is kept in view.
- **Headers.** `SiteHeader` (`header/SiteHeader.tsx`) on the login page and the stats pages; the
  lobby's and the game's own `header.App-header` (`lobby/LobbyScreen.tsx`, `game/GameScreen.tsx`),
  holding SECRET-HITLER, the spectator count and the speaker (`sound/SoundControl`). The speaker is
  positioned inside the header (`SoundControl.css`, z-index 80) so that it stays above the prompt
  overlay (`#alert`, z-index 75), which dims the page, header included.
- **What scrolls.** The login page, the lobby and the game are one-screen grids
  (`height: 100dvh`) on desktop and in tall windows; in the phone-only query they are
  `display: block; height: auto`, and the document scrolls (a phone held sideways, 320x568). The
  stats pages are ordinary documents.
- **`App.css` puts `overflow-x: hidden` on `html` and `body`.** That makes `body` a scroll
  container that never scrolls, so `position: sticky` sticks to `body` and never engages: a sticky
  header or bar scrolls away with the page. `overflow-x: clip` clips the same overflow without
  making a scroll container; with it the mockups' header and bar stayed put (below).
- **GAMES' filter** (`stats/games/GamesPage.tsx`, `section.stats-card.games-filter`), PLAYERS'
  search box and switch, and a player page's switch: each at the top of its page, scrolling away.

### Measured

On this Mac (Chromium), against `bigStatsData()` (400 games, ten players named with twelve wide
letters), from a throwaway build of `development` that draws every tab on one page:

| | OVERVIEW alone | All seven sections |
|---|---|---|
| First draw, after the records arrive | 51 ms | 243 ms (script 200, style and layout 37) |
| The same, CPU slowed 4x (a slower phone) | 232 ms | 1,010 ms |
| Cards | 14 | 98 |
| Page height at 1600x900 / 360x740 | 2,635 / 6,350 px | 30,265 / 70,280 px |

The seven sections' modules (`computeOverview`, `computeRoles`, `computeCards`, `computeVotes`,
`computePowers`, `computeRivals`, `computeEndings`, `computeActivity`, `computeTiming`,
`computeRecords`, `computeTrophies`) take 160 to 230 ms of thread time together at 1,000 games
(`generateData(1000, …)`, Vitest); most of the browser's time is React and the DOM.

The filter's height with chips in it: 171px at 1600x900 and 1280x720, 224px at 960x1080 and 277px
at 820x1180 with `bigStatsData()`'s ten names. A pinned bar holding the chips, the switch, the
search box and the section buttons came to 176px on desktop (header and bar 220px, 31% of a
1280x720 window), 136px with ten short names, and 385px at 820x1180, growing with every new player.
The same bar with the chips in a dropdown came to 98px on desktop and 173px at 820x1180. The site
header is 44px on desktop and 77px at 360x740. GAMES' filter card is 100px on desktop, 176px at
820x1180, 268px at 360x740 and 338px at 320x568; PLAYERS' bar 50px (111px on phones); a player
page's 50px (59px).

Mockups (the cards are real; the headings, the bar's look and the search box are rough):

| Chips in the bar, 1280x720 | Players dropdown, 1280x720 (chosen) | Phone, 360x740 |
|---|---|---|
| ![](2026-12-11-one-stats-page/bar-chips-1280x720.png) | ![](2026-12-11-one-stats-page/bar-dropdown-1280x720.png) | ![](2026-12-11-one-stats-page/bar-phone-360x740.png) |

## Goals

- **Every stat on one page**, `/stats`, the seven tabs as sections in today's order, each under its
  heading with its cards as the tab draws them today.
- **Section buttons** in place of the tab row: a press scrolls to the section, the button of the
  section on screen is lit as the page scrolls, and `/stats/<tab>` opens the page at that section.
- **A pinned bar** under the site header: the Players dropdown, the Bots switch, the search box and
  the section buttons. On phones it slides away while the page scrolls down and comes back on any
  scroll up.
- **A stat search** that narrows the page to the cards whose titles match, with `*` and `?`, counts
  on the section buttons and the match highlighted.
- **Every page's header pinned**: the site header (login page, stats pages) and the lobby's and the
  game's.
- **GAMES', PLAYERS' and a player page's filters pinned** under the header, as the stats bar is.
- **No stat changes**: every card shows what it shows today, for the same filter.

## Non-goals

- Changing any stat, card, table or chart, or a card's title or definition.
- Searching definitions, section names or table contents. The section buttons take you to a
  section; the search is for a card's title.
- Keeping the search in the address. It is the page's state, as PLAYERS' search is (#100).
- New addresses. `/stats` and `/stats/<tab>` keep their meaning, as places on the one page.
- A search on GAMES, PLAYERS (which has its own) or a player's page.
- Drawing sections lazily as they scroll into view. Measured above, the page draws fast enough
  whole, and a lazily drawn page could not count its matches or land on a section.

## Anti-goals

- A pinned bar that takes a big share of the window and grows with the players. (The reason the
  chips moved into a dropdown.)
- A chip press that freezes the bar while seven sections redraw.
- A pinned bar covering what a section button, a keyboard focus, a link or a scroll into view lands
  on.
- The lobby's or the game's speaker going under a prompt's dim, or the header no longer dimmed
  under it: #74's look stays.
- A table that fitted its card before now scrolling in it, or a page that scrolls sideways.

## Constraints

- The WebSocket protocol, the server and the stored records do not change. This is frontend only.
- No new dependency and no new art: Lucide's `Search`, `X` and `ChevronDown` are in the pack
  already.
- Every stats page passes `checkStatsPage` at every `statsSizesFor` size in all four Playwright
  projects, the stacked query's 44px targets and 16px field text included; phone fits are checked
  in Playwright's Linux image too (`DEVELOPMENT.md`).
- The stats stay a chunk of their own (`npm run first-download`): the pinned-header pieces the game
  and the login page use live outside `src/stats/` and import nothing from it.
- Each phase's pull request shows before-and-after screenshots at 1600x900 and 412x915.

## Approaches

**The bar on desktop.** (a) The issue's layout, every chip in the pinned bar: one press per chip,
but the bar is as tall as the chips need (176px with ten long names, 385px in an upright tablet
window) and grows as people join. (b) The chips in a dropdown from a "Players: 7 of 10" button,
harborstats' way, on every size: one more press to change players, and the bar stays two rows
(98px). (c) Chips while at the top, folding into the dropdown once the page scrolls: both, at the
cost of two filters and a bar that changes height under the reader's scroll. **The user chose (b)**
after the mockups above.

**Drawing the page.** (a) Every section at once, with a filter change rendered as React's deferred
value, so a chip or the switch updates at once and the sections follow. (b) Section by section, one
a frame, so the first screen shows sooner, but a `/stats/records` address waits for six sections
before it can scroll there and the search's counts fill in as sections come. (c) Only sections near
the screen, which cannot count matches or land on a section. **The user chose (a).**

**Pinning the lobby's and the game's header** *(my call)*. (a) `position: sticky` with a z-index
under the overlay: the speaker, inside the header's stacking context, would go under the overlay.
(b) The same with a z-index above it: the header would stop being dimmed under a prompt. (c) Keep
the document still and scroll the body row inside a one-screen grid: the header never moves, but a
phone's address bar stops collapsing as the page scrolls, which costs a sideways phone most of its
room. (d) A sticky header under the overlay, with the speaker taken out of the header and fixed to
the window over the header's right end, at the header's measured height: the look and the scrolling
stay as they are. **(d)**, since it is the only one that changes nothing anyone sees but the pin.

**Phasing** *(my call, which the user agreed)*: four phases, each a branch, a session and a pull
request (below); the plans then split the third in two (29C-A and 29C-B), the user's choice.

## Decided with the user

From the issue's "Decided":

- The section buttons go **in the pinned bar**, under the filter and the search box, not in a side
  list.
- **Every page's header** stays pinned: the site header on the login page and the stats pages, and
  the lobby's and the game's.
- **`/stats/<tab>` opens the one page scrolled to that section.** A section button's press changes
  the address to its section's; scrolling does not change the address.
- **GAMES' filter card, PLAYERS' search box and Bots switch, and a player page's Bots switch stay
  pinned** under the site header, as the stats bar does.
- **The search matches card titles only**, with `*` and `?` as wildcards.
- **The match is highlighted** in each title.

While this design was written:

- **The Players dropdown on every size** (Approaches, above): "i like player dropdown".
- **Draw every section at once, filter changes deferred** (Approaches, above).
- **Four phases**, later five (below).

## Design

### Pinned headers *(Phase 29A)*

- **`overflow-x: clip`** in place of `hidden` on `html` and `body` (`App.css`), so nothing becomes a
  scroll container that would stop a sticky element. Wide content is still clipped. Measured in
  Chromium on a standards-mode 400px page holding a 700px box: with `hidden` a sticky header
  scrolled away, with `clip` it stayed put, and `body.scrollWidth` read 700 with either, so the
  browser helpers that read it (`e2e/layout.ts`' `overflowX` and `pageHeight`, `e2e/stats.ts`'
  `statsPageProblems`) still see a page too wide. Their comments, which say `body` scrolls by
  itself, are corrected, and a test with a box made too wide on purpose shows `overflowX` and
  `statsPageProblems` still report it under `clip`, in Chromium and Firefox.
- **One stacking order for pinned things.** Page content stays at z-index 2 or below, as today
  (`SplitTable`'s held column, chart tooltips, GAMES' rows). A pinned bar is 20, a page header 30,
  `RosterPill` 40, the prompt overlay 50 to 75, the speaker 80, the snackbar 100.
- **The site header** (`SiteHeader.css`): `position: sticky; top: 0; z-index: 30`, on the login page
  and every stats page.
- **The lobby's and the game's header**: the same, at every size (where the page fits one screen it
  has nothing to do). `SoundControl` leaves the header and is drawn just after it, `position:
  fixed` at the window's top right, as tall as the header (the header's height, measured), so it
  keeps its size and place, stays above the overlay and keeps its container units. The spectator
  count stays in the header, dimmed under a prompt as today.
- **The pinned height.** A hook (`usePinnedTop`, below) measures the page's pinned part (the header,
  and on the stats pages the bar under it) with a `ResizeObserver` and sets two properties on
  `document.documentElement`: `--page-header-height` (the header alone) and `--pinned-top` (all of
  it). `App.css` gives `html` `scroll-padding-top: var(--pinned-top, 0px)`, so a scroll into view,
  a keyboard focus and an in-page link land below what is pinned. The hook removes both when its
  page unmounts.
- **`RosterPill`** never draws over the pinned header: `placePill`'s room starts at the header's
  bottom (`--page-header-height`), not the window's top, so a pill with no room below its row opens
  above it only where it clears the header, and where it fits on neither side it opens on the side
  with more room.
- **The prompt overlay** keeps measuring the header itself (`--alert-header`); nothing about prompts
  changes.

### Pinned bars *(Phase 29A, the stats bar's contents from Phases 29B to 29D)*

- **Where.** `StatsApp` draws `div.stats-top`, `position: sticky; top: 0; z-index: 30`, holding the
  site header and under it an empty slot for the page's bar; `main` follows. A page puts its bar in
  the slot with `PinnedBar` (a React portal), so each page keeps its own bar's state. A page with no
  bar leaves the slot empty and no taller than nothing. The site header inside `.stats-top` is not
  sticky itself.
- **Look.** One look for every bar: a band as wide as the window, `--backgroundDark`, with a soft
  shadow under it, its content lined up with `.stats-main`'s column (at most 1100px wide, 16px in, 8px
  on phones). The band paints to both edges without any box reaching past them (`checkStatsPage`'s
  sideways check stays as strict). GAMES' filter keeps its controls but loses its card's own
  background, corners and shadow inside the band.
- **Phones slide it away.** In the phone-only query the bar slides up under the header (a 200ms
  `transform`, none with reduced motion; the header stays on top) once the page has scrolled down
  past the bar's own place by a few pixels, and comes back on any scroll up of a few pixels. It
  never hides at the top of the page, ignores the overscroll bounce at either end, and stays shown
  while a keyboard focus or a text field's focus is inside it (the user's choice, so a tapped
  switch does not hold it), while its Players panel is open, and after a section button's press
  (the reader just used it). Desktop and tall windows never hide it. `--pinned-top` keeps the shown
  bar's height either way, so a scroll into view never lands under it when it comes back.
- **An open panel or a tall bar** never runs past the window: the bar is at most the window's height
  less the header's, and scrolls inside itself (`overscroll-behavior: contain`) if what it holds is
  taller (GAMES' filter at 320x568, an open Players panel of many names).
- **The pages' bars.** GAMES: the filter card's controls. PLAYERS: its search box and the switch
  (`FilterBar` with `showPlayers={false}` and `beforeSwitch`, as today). A player's page: the switch.
  The stats page: its bar from Phase 29C-B on; until then its filter and tab row stay
  where they are, at the top of the page, unpinned.
- **GAMES' scroll.** "A new page of the same filter scrolls the summary into view" lands the summary
  under the bar, through `scroll-padding-top`. #98's held scroll position on a filter change still
  holds.

### The Players dropdown *(Phase 29B)*

- `FilterBar` with its chips (`showPlayers`, the default) draws one control on every size: a grey
  button, `filter-summary`, with `ChevronDown`, `aria-expanded` and `aria-controls` as today. On
  desktop and in tall windows it reads "Players: 7 of 10" and the switch stands beside it; in the
  phone-only query it reads "Players: 7 of 8 · Bots off" across the bar, as today, and the switch is
  inside its panel, as today.
- **The panel** holds the "Players" label and a chip per player, each `aria-pressed`, as today. On
  desktop and in tall windows it drops down over the page from under the button, as wide as the
  page's column at most and no taller than the room below it in the window, scrolling inside itself
  if it must. On phones it opens below the line, in the bar, as today.
- It stays open while chips are pressed, and closes on the button, on Escape (the focus going back
  to the button) or on a press outside it. A filter change closes nothing.
- The switch-only bar (`showPlayers={false}`: PLAYERS, a player's page) does not change.
- Until Phase 29C-B the dropdown sits where the filter is today, at the top of the tabs page.

### One page *(Phases 29C-A and 29C-B)*

29C-A groups the tabs' cards under their headings, sets the card titles' level from a context and
scopes the browser tests' checks, changing nothing on screen; 29C-B draws the page.

- **`StatsPage`** (`stats/StatsPage.tsx`, in place of `TabsPage`) draws, for `/stats` and
  `/stats/<tab>`: its bar (`PinnedBar`) and the seven sections in `TABS`' order. Each is a
  `section#stats-<tab>` named by its heading, an `h2.stats-section-heading` in the header font, the
  section's name in words ("Overview", "Roles & cards", "Votes & powers", "Rivals", "Endings",
  "Activity", "Records", a new `heading` in each `TABS` entry), larger than the sub-headings, then
  the tab's component as it draws today. The route keeps its shape (`{ page: "tab", tab }`), and
  `TABS` and `TabId` keep their names: a tab is now a section.
- **Heading levels.** Sections are `h2`, their sub-headings `h3` and card titles `h4` on this page.
  `StatCard` takes its title's level from a context the page provides; without it (a player's page,
  PLAYERS) it stays `h3`. Every heading looks as it does today; only its element changes, and the
  tabs' CSS that selects `h2` follows.
- **Groups.** Each sub-heading and its cards become one `StatGroup` (`stats/StatGroup.tsx`): an `h3`
  (or, for OVERVIEW's "At a glance", an `aria-label` and no visible heading) and its cards, in one
  element. Where a tab lays its cards out in one grid across its sub-headings (RECORDS), the group's
  element takes no box of its own (`display: contents`), so the layout does not change. Phase 29D
  hides a group with no match through it.
- **The bar.** Desktop and tall windows: a first row of the Players dropdown, the switch and, from
  Phase 29D, the search box at the right, taking the room left; a second row of the section buttons,
  wrapping. Phones: the Players line, then (29D) the search box on a line of its own, then the
  section buttons in one row that scrolls sideways.
- **Section buttons** (`SectionNav`, `stats/SectionNav.tsx`, in place of `TabRow`): a `nav`
  "Stats sections" of seven links, `StatsLink`s in the tab row's look and labels, each to its
  section's address with the filter (`/stats/roles?players=1,3`), so a modified or middle click
  opens that section in a new tab. The lit one, the section on screen, is the orange face, the
  others grey, with `aria-current="location"`; on phones the row scrolls sideways to keep it in view,
  as `TabRow` does. 44px targets wherever the stacked query matches.
- **A press** puts the section's address in the history (one entry, none if the address is the
  same), keeps the search part, and scrolls the section's heading to just under the bar, smoothly,
  or at once with reduced motion. OVERVIEW's button goes to `/stats` and the top of the page. The
  pressed button is lit at once, even where the page cannot scroll its heading that far (a short last
  section). `navigate` gains a way to leave the scroll to the page, since it scrolls to the top for a
  new path.
- **Addresses** *(my call for back and forward)*. A load of `/stats/<tab>`, a reload too, scrolls
  to that section once the records are drawn, and again when the web fonts have loaded unless the
  reader has scrolled since; a load of `/stats` starts at the top (a reload where the browser puts
  it). Back and forward put the reader back where they were on that entry, as the browser does for
  the tabs today: after a section press, Back returns to where the press was made; from a player's
  or a game's page, Back returns to the card whose link was followed; and Back after a chip press
  undoes the filter and keeps the place. Where the browser's own restoring comes before the seven
  sections are drawn (a return from another page), the page restores the position itself once they
  are, and the stats page never sets `history.scrollRestoration`, so GAMES and PLAYERS keep #98's
  behaviour. A filter change keeps the scroll, as today. Scrolling never changes the address.
- **The lit section** is the last shown section whose top has reached the bar's bottom edge, the
  first one at the top of the page, and the last shown one once the page is scrolled to its end.
- **Drawing.** Every section draws when the records arrive. The sections take the stats context
  through `useDeferredValue`, so a chip or the switch updates the bar at once and the sections
  follow; while they catch up they keep the last filter's numbers and say so with `aria-busy` on
  their container. A change of the search (29D) never runs a module again.
- **Speed guard.** A Vitest check runs the seven sections' modules, as the page calls them, at 1,000
  games, and holds their thread time (`timeOnThread`) under 1,000 ms (measured: 160 to 230). The
  pull request quotes the page's first draw against `bigStatsData()` before and after.
- **The tabs' own code** changes only where the groups and heading levels need it. Each tab's unit
  tests keep testing it alone.

### The stat search *(Phase 29D)*

- **The box**: an `input type="search"` named "Search stats", its placeholder "Search stats",
  Lucide's `Search` inside it at the left, and while it holds text a clear button (Lucide's `X`,
  "Clear search") at its right; Escape clears it too. PLAYERS' search box's look, 16px text and a
  44px target wherever the stacked query matches.
- **Matching** (`stats/statSearch.ts`, pure, as harborstats' `matchesWildcard`): the query trimmed
  of spaces at either end and compared ignoring case. A blank query is no search. Without `*` or `?`
  it matches a title that contains it anywhere. With either, it must match the whole title: `*` any
  run of characters (none included), `?` any one; every other character, regex characters included,
  matches itself. It returns the part to highlight: the first place the query occurs, or the whole
  title with a wildcard.
- **What hides.** A card whose title does not match is hidden, and its grid cell with it
  (`div.activity-cell`, `div.records-cell`); a group with none left is hidden, its heading too; a
  section with none left is hidden, its heading too. Nothing else moves: grids close up as they do
  for fewer cards.
- **Counts.** While there is a search, each section button shows how many of its cards match ("ROLES
  & CARDS 1"); a button at 0 is greyed, `aria-disabled="true"`, and does nothing. With no match
  anywhere, the sections give way to "No stats match “…”." (the trimmed query). A hidden `role="status"`
  line says "N stats match" for screen readers as the query changes.
- **Highlight.** The matched part of each shown title is a `mark`, the switch's orange (`#f08a5d`)
  behind the card's dark colour; the title's accessible name does not change.
- **Scrolling.** Each change of a non-blank query scrolls the page to the top of the sections, just
  under the bar, so the matches show from the first. Clearing the search keeps in view the card that
  was first under the bar.
- **State.** The query is the page's state, never the address: it stays through filter changes,
  section presses and back and forward between section addresses, and goes with a reload or another
  page. On phones the bar stays shown while the box has the focus.
- **How it is wired.** The page provides the query through a context; `StatCard` reads it to hide
  itself and mark its title, and registers whether it matches with its group and section, which
  count their matches from that. The tabs do not change, and a keystroke draws no table again.

### Testing

Unit (Vitest): each new piece beside its file, `usePinnedTop` and the slide-away hook on a fake
scroll, the dropdown's open and close, `StatsPage` (sections, headings, address to section,
deferred filter), `SectionNav` (lit, links, counts, disabled), `statSearch` (harborstats' cases and
the highlight ranges), `StatCard` and `StatGroup` under a query, and the speed guard.

Browser (Playwright, the projects each spec runs in today; the phone fits also in the Linux image):

- **29A**: on the login page, every stats page, the lobby and the game, the header and the bar stay
  where they are after a scroll, at every size where the page scrolls (`statsSizesFor`, and the
  lobby and the game at 320x568 and on a phone held sideways); a focused control and GAMES' summary
  scrolled into view land below them; on phones the bar hides on a scroll down and comes back on a
  scroll up, and stays while its field has the focus; the speaker stays usable above a prompt with
  the header dimmed (`sounds.spec.ts`); a roster pill never covers the header; the existing no-scroll,
  phone, prompts and stats specs still pass.
- **29B**: the dropdown at every size: the bar's height with ten long names, the panel inside the
  window, opening and closing, the chips changing the address.
- **29C-A**: nothing on screen changes (every tab drawn as before at 1600x900, 820x1180 and
  412x915, and with the card titles a level lower); the page check's scope catches what it
  should, inside the scope and page-wide.
- **29C-B**: a new `e2e/stats-page.spec.ts` runs `checkStatsPage` on the whole page at every size,
  checks each button scrolls its heading to just under the bar, the lit button follows the scroll,
  `/stats/<tab>` loads (and reloads) at its section, back and forward return to the place left (after a
  section press, a chip press and a player's page), the bar stays on a section press on phones,
  and the address keeps the filter. Each tab's own spec opens its section's address and checks that
  section: `checkStatsPage` takes an optional section to scope its per-element checks to (the
  sideways check stays page-wide). Tests that find a card by its title look inside its section,
  since titles repeat (Player of the month) and match by part (Current streak, Current streaks).
  `expectWholeTables` keeps every table whole where it is today.
- **29D**: searching narrows the page, the counts and the greyed buttons, wildcards, the highlight,
  the no-match line, the search kept through a filter change and a section press, the box's 44px and
  16px on phones, the bar kept while typing on a phone, and `checkStatsPage` on a searched page.

### Docs

Each phase updates `CLAUDE.md` (the stats pages' paragraphs, the headers, the layout notes and the
browser tests it changes) and, where players see it, `README.md`'s stats description. The last phase
ticks the issue's box.

### Phasing

Five phases, each its own branch, session and pull request, none a bug, so each merges on the
user's yes (the one page is split in two, 29C-A and 29C-B, the user's choice once its plan proved
too big for one session):

| Phase | Builds | Starts after |
|---|---|---|
| **29A Pinned headers and bars** | `overflow-x: clip`, the stacking order, the sticky site header and lobby and game header, the speaker fixed over it, `usePinnedTop`, `.stats-top` and `PinnedBar` with the slide-away, `placePill`'s top, GAMES', PLAYERS' and a player page's bars | the docs, and #142 (it changes the lobby's and the game's header) |
| **29B Players dropdown** | the dropdown on every size, in `FilterBar` only | the docs; runs beside 29A |
| **29C-A Stat groups and scopes** | heading levels and `StatGroup`, `TABS`' `heading`, the tabs' groups, `checkStatsPage`'s scope and the specs' `SCOPE`; nothing on screen | 29A, 29B and #144 (it changes OVERVIEW's rating history card) |
| **29C-B One stats page** | `StatsPage`, sections and headings, `SectionNav`, the stats bar in `PinnedBar`, addresses and scrolling, the deferred filter, the speed guard, the stats specs on one page | 29C-A |
| **29D Stat search** | `statSearch`, the box, hiding and counts, the highlight, the no-match line | 29C-B |

## Names the phases share

So that 29A and 29B can run at once and 29C-A, 29C-B and 29D build on fixed names:

- **29A** creates `src/pinned/` (outside `stats/`, as the lobby, the game and the login page use it;
  it imports nothing from `stats/`): `usePinnedTop(ref)`; `useSlideAway(ref, options)` (the phones'
  hide and show, with `keepShown` for a focus, an open panel or a press); and the CSS properties
  `--page-header-height` and `--pinned-top`. It creates `stats/PinnedBar.tsx` (the portal into
  `StatsApp`'s slot, and the band's look in `PinnedBar.css`) and the slot itself
  (`div.stats-bar-slot` in `div.stats-top`). It owns `App.css`, `SiteHeader.css`, `StatsApp`,
  `SoundControl`, the lobby's, the game's and the login page's CSS, `pillPlacement.ts`, `GamesPage`,
  `PlayersPage` and `PlayerPage`, and `e2e/layout.ts`. It does not touch `FilterBar` or
  `TabsPage`.
- **29B** owns `FilterBar.tsx`, `FilterBar.css` and their tests, and the filter checks of
  `e2e/stats-engine.spec.ts`. It does not change the switch-only bar.
- **29C-A** creates `stats/StatGroup.tsx`, adds `heading` to `TABS`, the title level context to
  `StatCard` and `checkStatsPage`'s section scope to `e2e/stats.ts`. It is the only phase that
  changes the tabs' code (29C-B edits only their comments that name what it deletes).
- **29C-B** creates `stats/StatsPage.tsx`, `stats/SectionNav.tsx` and `e2e/stats-page.spec.ts`,
  deletes `TabsPage` and `TabRow`, and adds a way for `navigate` to leave the scroll alone.
- **29D** creates `stats/statSearch.ts` and the search box, and changes `StatCard`, `StatGroup`,
  `SectionNav` and `StatsPage` only.
- `CLAUDE.md` and `README.md` change in every phase; a phase that merges second rebases onto the
  first.

## Left to the builder

- The slide-away's thresholds (a few pixels), the band's shadow and how it paints to the window's
  edges, the dropdown panel's exact width and shadow, the section heading's size, and the count's
  look on a section button, each within the looks above and checked at every size.
- How `navigate` leaves the scroll alone (an option, or a function beside it).
- How the scroll on load waits for the fonts (`document.fonts.ready`, as `TabRow` does).
- Whether the lit section is found by `IntersectionObserver` or by reading the sections' boxes on
  scroll, as long as it follows the rule above.
- The exact registry `StatCard` registers with, as long as a keystroke runs no module and draws no
  table again.

# Discord usernames on player pages Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A signed-in visitor of `/players/<n>` sees a grey pill beside the name with the player's Discord picture and username, linking to their Discord profile; nobody signed out ever gets a Discord detail.

**Architecture:** A new signed-in route, `GET /api/stats/discord`, lists every Discord player's username, ID and picture by player number (an empty list when signed out, never cached), beside the untouched public `/api/stats/games`. The player page loads it once per page load, as `useStatsData` loads the games, and the header draws the pill when the list has the page's player.

**Tech Stack:** Java 17, Javalin 5, SQLite, JUnit 4; React 18, TypeScript 5, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-11-28-discord-on-player-page-design.md`

## Global Constraints

- Route: `GET /api/stats/discord`. Signed in: 200 `{"players": [{"number", "id", "username", "avatarUrl"}, …]}` by number, Discord accounts only (no `test-…`). Signed out (no cookie, or one matching no live session): 200 `{"players": []}`. Every answer, 503 included: `Cache-Control: no-store`. Before recording starts and on a database failure: 503 with `StatsRoutes.UNAVAILABLE`.
- `avatarUrl`: `https://cdn.discordapp.com/avatars/<id>/<hash>.png?size=64`; with no hash, `https://cdn.discordapp.com/embed/avatars/<(id >> 22) % 6>.png`.
- Profile link: `https://discord.com/users/<id>`, new tab, `rel="noopener noreferrer"`.
- The pill's accessible name `<username> on Discord`, its `title` `Discord: <username>`; picture 20px round, `alt=""`; pill a 1.5px `#6d655c` border on `#2d261f`, username Montserrat 600 13px white. No Discord logo (no new art).
- `/api/stats/games` and `StatsRoutes` do not change.
- The stats chunk imports nothing outside `src/stats/` but leaf modules (`src/constants` is one).
- No database call under a lobby's lock.
- Commits: `type(scope): summary`, scopes `backend`, `frontend`, `docs`, `plan`, `readme`, `claude`, `development`.

## Review Focus

1. A stored avatar hash with characters other than letters, digits and `_` (an old or odd row): the default picture, never a URL built from it. Test in Task 1.
2. A session cookie that is junk, empty or expired: a signed-out answer (200, empty list), never an error. Test in Task 1.
3. Moving from one player page to another in the same page load: one request in all, and the pill follows the page's player. Test in Task 2.
4. The list failing, refused (`503`), malformed or slow: the page draws at once with no pill and no error line. Tests in Task 2 and Task 3.
5. A 32-character username at 320px: it wraps inside the pill and nothing scrolls sideways. Test in Task 4.

---

### Task 1: The signed-in route

**Files:**
- Create: `backend/src/main/java/server/stats/DiscordPlayers.java`
- Modify: `backend/src/main/java/server/SecretHitlerServer.java` (route list near line 281; `startRecording`/`stopRecording` near 485; a handler beside `getStatsGames` near 857)
- Test: `backend/src/test/java/server/DiscordPlayersRouteTest.java`, `backend/src/test/java/server/stats/DiscordPlayersTest.java`

**Interfaces:**
- Produces: `GET /api/stats/discord` as in Global Constraints; `public final class DiscordPlayers` with `public DiscordPlayers(GameStore store, Function<String, Account> account)`, `public String body()` (the signed-in JSON), `public static final String SIGNED_OUT = "{\"players\":[]}"`, `static String avatarUrl(String id, String hash)`; `SecretHitlerServer.getStatsDiscord(Context)`.

- [x] **Step 1: Write the failing tests.** `DiscordPlayersTest` (no server): `avatarUrl("80351110224678912", "a1b2c3")` is `https://cdn.discordapp.com/avatars/80351110224678912/a1b2c3.png?size=64`; `avatarUrl("80351110224678912", null)` is `…/embed/avatars/<(80351110224678912 >> 22) % 6>.png` (work the index out in the test with `Long.parseUnsignedLong`); a hash with `/`, `?` or `.` in it gives the default; a non-numeric ID gives `…/embed/avatars/0.png`. `DiscordPlayersRouteTest` (a server on loopback with `SignedInPlayers` and `GameStore.open(null)` through `startRecording`, two Discord accounts made with `upsertDiscordAccount` and named, one test account, all three seated in a saved `TestRecords.record`): signed in, the list has the two Discord players by number with `id`, `username` and `avatarUrl` and no test account, and a signed-in account with no name yet gets it too; no cookie, a junk cookie and a signed-out session each get 200 `{"players":[]}`; every answer has `Cache-Control: no-store`; before `startRecording`, 503 with `UNAVAILABLE`; `/api/stats/games` holds neither Discord username nor ID.
- [x] **Step 2: Run them and see them fail.** `cd backend && ./gradlew test --tests '*DiscordPlayers*'`: compile failure (no `DiscordPlayers`).
- [x] **Step 3: Implement `DiscordPlayers`** (`GameStore.players()`, each row's account through the function, Discord accounts only, Jackson as `StatsRoutes` writes its players) **and `getStatsDiscord`**: `no-store` first; 503 when the `DiscordPlayers` that `startRecording` sets (and `stopRecording` clears) is null; `AuthRoutes.signedIn(ctx)` null → `SIGNED_OUT`; else `body()`; a `RuntimeException` → logged, 503. Register `.get("/api/stats/discord", SecretHitlerServer::getStatsDiscord)`.
- [x] **Step 4: Run them and see them pass,** then the whole suite: `./gradlew test`.
- [x] **Step 5: Commit** `feat(backend): list players' discord accounts for signed-in visitors`.

### Task 2: The page's loader

**Files:**
- Create: `frontend/src/stats/discord.ts`, `frontend/src/stats/discord.test.ts`

**Interfaces:**
- Produces: `STATS_DISCORD_PATH = "/api/stats/discord"`; `interface DiscordPlayer { number: number; id: string; username: string; avatarUrl: string }`; `parseDiscordPlayers(json: unknown): DiscordPlayer[]` (throws naming the first bad field); `defaultAvatarUrl(id: string): string` (BigInt, the server's formula, `0` for a non-numeric ID); `discordProfileUrl(id: string): string`; `useDiscordPlayer(number: number): DiscordPlayer | null`; `resetDiscordPlayersForTests(): void`.

- [x] **Step 1: Write the failing tests:** `parseDiscordPlayers` takes a good body and refuses a missing `players`, a non-number `number` and a non-string `username`; `defaultAvatarUrl` matches the server's numbers from Task 1's test; `useDiscordPlayer` (with `renderHook` and a stubbed `fetch`) gives null, then the player once the list comes; null for a number the list lacks; one `fetch` for two hooks and for a rerender with another number, which then gives that player; a non-2xx status, a network error and a malformed body each give null, warn once and are forgotten (a later mount fetches again).
- [x] **Step 2: Run and see them fail:** `cd frontend && npx vitest run src/stats/discord.test.ts`.
- [x] **Step 3: Implement** on `api.ts`' pattern (a module-level request and its answer; `SERVER_ADDRESS_HTTP + STATS_DISCORD_PATH`; a failure resolves to no list and clears the request).
- [x] **Step 4: Run and see them pass.**
- [x] **Step 5: Commit** `feat(frontend): load players' discord accounts on the stats pages`.

### Task 3: The pill in the header

**Files:**
- Create: `frontend/src/stats/players/DiscordPill.tsx`, `DiscordPill.css`, `DiscordPill.test.tsx`
- Modify: `frontend/src/stats/players/PlayerPage.tsx` (`PlayerHeader`, `PlayerView`, `KnownPlayer`), `PlayerPage.css` (`.player-title`), `PlayerPage.test.tsx`

**Interfaces:**
- Consumes: Task 2's `DiscordPlayer`, `useDiscordPlayer`, `defaultAvatarUrl`, `discordProfileUrl`.
- Produces: `DiscordPill({ player }: { player: DiscordPlayer })` drawing `a.player-discord`; `PlayerView` takes `discord?: DiscordPlayer | null` and `KnownPlayer` passes `useDiscordPlayer(number)`.

- [x] **Step 1: Write the failing tests.** `DiscordPill.test.tsx`: the link's name is `rowan.d on Discord`, `href` `https://discord.com/users/<id>`, `target="_blank"`, `rel="noopener noreferrer"`, `title` `Discord: rowan.d`; the image has `alt=""` and `src` the `avatarUrl`; after an `error` event its `src` is `defaultAvatarUrl(id)`; after a second the image is gone and the username stays. `PlayerPage.test.tsx`: with `discord` the h1 and the pill share `.player-title` and the summary is outside it; without, no `.player-discord` and the summary still outside `.player-title`; in the app (`fetch` answering the games for `/api/stats/games` and a list for `/api/stats/discord`), the pill shows once the list comes, and with `/api/stats/discord` failing the page draws with no pill and no error text.
- [x] **Step 2: Run and see them fail:** `npx vitest run src/stats/players`.
- [x] **Step 3: Implement** the pill (the link a 44px target wherever the stacked query matches, `(max-width: 768px), (aspect-ratio < 5/4), (max-height: 500px)`, its drawn pill keeping its size; `overflow-wrap: anywhere` inside it; `max-width: 100%`) and the header: `.player-title` holds the h1 and the pill, `align-items: center`, wrapping; the summary its own line after it.
- [x] **Step 4: Run and see them pass,** then `npm test -- --run` (stubs elsewhere that answer every URL with the games may need `/api/stats/discord` answered; a warning is not a failure) and `npm run build`.
- [x] **Step 5: Commit** `feat(frontend): show a player's discord account beside their name`.

### Task 4: Browser test, screenshots and docs

**Files:**
- Modify: `frontend/e2e/stats-players.spec.ts`; `README.md`; `CLAUDE.md`; `docs/PLAN.md` (Phase 28); `docs/superpowers/specs/2026-11-15-accounts-design.md` and `2026-11-15-game-stats-design.md` (a line pointing to this design)
- Create: `docs/pr/phase-28-discord-pill/` (the PR's before-and-after shots; the shots' spec is temporary and never committed)

- [x] **Step 1: Write the browser test:** with `/api/stats/discord` routed to a list giving every `bigStatsData` player a 32-character username and a `data:` picture (and `https://cdn.discordapp.com/**` aborted), the busiest player's page shows the pill with its link and passes `checkStatsPage` at every `statsSizesFor` size; with `{"players": []}`, no pill.
- [x] **Step 2: Run it:** `E2E_PORT=<port> npx playwright test e2e/stats-players.spec.ts` in every project (layout changed: all four, Firefox in the Linux image if it will not launch here). Expected: PASS.
- [x] **Step 3: Docs:** README's accounts and stats bullets (signed-in players see each other's Discord username and picture on player pages; the public stats hold none); CLAUDE.md (the route, `DiscordPlayers`, the loader, the pill, and the login page no longer "the only place the Discord username shows"); the two older designs; Phase 28's boxes ticked as their work lands.
- [x] **Step 4: Commit** each as its scope: `test(frontend): …`, `docs(readme): …`, `docs(claude): …`, `docs(docs): …`, `docs(plan): …`.

## Changed after the review

The branch review (standards and spec) changed these from the tasks above:

- The route sends `defaultAvatarUrl` beside `avatarUrl`, so Discord's default-picture rule lives only in `DiscordPlayers.defaultAvatarUrl`; the page has no `defaultAvatarUrl(id)` of its own.
- `DiscordPlayers.answer(ctx)` and `DiscordPlayers.unavailable(ctx)` handle the route, and `getStatsDiscord` only hands off, as `getStatsGames` does; `ServerLog.during(source, run)` reads `DiscordPlayers`' log.
- `useDiscordPlayer` asks again for a new `number` until the list has come, since a link from one player's page to another keeps the page mounted.
- The pill's 44px link takes no room back with negative margins: a wrapped username made the drawn pill run over the name. `stats-players.spec.ts`' `pillProblems` holds it.
- `DiscordPlayersRouteTest` checks the cookie set again, and the page tests a slow list and a move between players after a failure.

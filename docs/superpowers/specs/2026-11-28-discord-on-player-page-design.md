# Discord usernames on player pages: design

Date: 2026-11-28. A small change, settled with mockups in the brainstorming session; the chosen one
is [`2026-11-28-discord-on-player-page/discord-pill.jpg`](2026-11-28-discord-on-player-page/discord-pill.jpg)
(the purple circle stands in for a Discord picture; sizes and spacing are close, not exact).

## Why

A name chosen for the game can be anything ("NeinNeinNein"), so in a group whose members know each
other on Discord it is hard to tell which Discord account a name belongs to. A player's page
(`/players/<n>`) will show their Discord username and picture, so the group can tell.

## Goals

1. A signed-in visitor of a player's page sees, beside the name, a pill with the player's Discord
   picture and Discord username, which opens their Discord profile.
2. A signed-out visitor sees no Discord detail, on any page or in any response.
3. `/api/stats/games`, its cached body, gzip, `ETag` and headers do not change.

## Non-goals

- Discord details anywhere but a player's page (PLAYERS, GAMES, a game's page, the lobby, the game).
  Issue #141 has since added them to the lobby's and the game's roster, for signed-in viewers
  only: the picture and username, with no link, in place of the line under a person's name (a
  pill by the row on phones), from the `discord` field of the lobby and game packets.
- The Discord display name (`global_name`), which the server does not store: the user chose the
  username only.
- A per-player opt-in or opt-out.
- Keeping the details from signed-in people: anyone with a Discord account can sign in, so this
  keeps them from signed-out visitors, crawlers and strangers passing by, not from someone set on
  reading them.
- Fresher Discord details: the username and picture stay those of the player's last sign-in, as
  today.

## Anti-goals (a failure even if it works)

- A Discord username, ID or picture in any answer to a signed-out request, or in
  `/api/stats/games`.
- A signed-in answer kept by the browser or any cache and shown to someone else.
- A player's page that fails, waits or shows an error because the Discord list failed or is slow.
- The game's first download growing.

## What this changes in earlier designs

For signed-in visitors of a player's page only, this replaces the accounts design's non-goal
"Showing Discord avatars or the Discord name to other players" and the stats design's non-goal
"Discord names, avatars or IDs anywhere in the stats" and anti-goal "An account ID or Discord ID in
any response the stats read, or on any stats page". The public stats response stays as those
designs made it. The README's "Nothing from Discord is shown to anyone else" changes to say that
signed-in players see each other's Discord username and picture on player pages.

## Approaches

1. **A separate signed-in list (picked).** A new `GET /api/stats/discord`: every player's Discord
   details by player number for a signed-in request, an empty list otherwise, never cached. The
   page asks once per page load. The public games response keeps meaning one thing, the same for
   everyone. Costs a route and a second small request.
2. **The details in `/api/stats/games` for signed-in requests.** One request, but one address
   would serve two documents: two kept bodies, gzips and `ETag`s, headers that keep a shared cache
   from handing one to the other (`private` or `Vary: Cookie`), a rebuild at every sign-in, and the
   public response's "no Discord details" true only for signed-out requests. A single wrong header
   would leak signed-in details without a visible sign. Too much risk for one small request.
3. **One route per player** (`/api/stats/players/<n>/discord`). Sends one player, but a request
   per page visit, and nothing loaded to reuse if a later page wants the list.

The user picked 1, after asking why one public response would not be cleaner: it would be, if
everyone saw the same document, which is the "everyone sees it" choice turned down for privacy.

Pictures load from Discord's image server in all three. Proxying them through the server would
keep viewers' browsers from contacting Discord, but everyone who sees a picture is signed in with
Discord already.

## Design

### Server

`GET /api/stats/discord`, no `Content-Type` needed (a GET):

- **Signed in** (`AuthRoutes.signedIn` finds a live session, which renews it and sets the cookie
  again as every such read does; an account with no name yet counts): 200,
  `{"players": [{"number": 3, "id": "80351110224678912", "username": "rowan.d", "avatarUrl":
  "https://cdn.discordapp.com/avatars/80351110224678912/<hash>.png?size=64", "defaultAvatarUrl":
  "https://cdn.discordapp.com/embed/avatars/5.png"}, …]}`, one entry per numbered player
  (`GameStore.players()`) whose account is a Discord account, by number. Test accounts (`test-…`)
  are left out: they are no Discord account.
- `avatarUrl` is the stored hash's picture as a PNG (an animated one's first frame); with no hash,
  Discord's default picture, `defaultAvatarUrl`,
  `https://cdn.discordapp.com/embed/avatars/<(id >> 22) % 6>.png`. The server sends both, so the
  default's rule lives in one place (added after review, which found it written on both sides).
- **Signed out** (no cookie, or one that matches no live session): 200 `{"players": []}`, so a
  signed-out page logs no failed request.
- Every answer has `Cache-Control: no-store`. Nothing is kept on the server either: a few dozen rows
  from the two stores per request.
- 503 with `StatsRoutes.UNAVAILABLE` before recording starts and when a database read fails
  (logged).
- No lobby's lock is held, as for every database call.

### Page

- A loader beside `useStatsData` (in `src/stats/`, importing nothing outside the stats chunk but
  leaf modules): one shared request per page load, started by the first player page shown,
  checked like `parseStatsData` checks the games. A failure, a non-2xx status or a malformed body
  logs a warning and counts as an empty list, and is forgotten so the next player page asks again.
  The page never waits for it.
- The header (`PlayerHeader`): the name and the pill share the top line; the summary ("23 games
  since 2 Oct · last played 2 days ago") always takes the next line, on desktop too and with no
  pill, as the user asked; then the trophies. Where the pill does not fit beside the name, it
  wraps under it.
- The pill: a link to `https://discord.com/users/<id>` in a new tab (`rel="noopener noreferrer"`),
  holding a 20px round picture (`alt=""`) and the username in white Montserrat 600 13px, in a grey
  pill (a 1.5px `#6d655c` border on `#2d261f`, as the mockup). Its accessible name is
  "rowan.d on Discord" and its `title` "Discord: rowan.d", since it does not say Discord itself (no
  Discord logo: no new art). A 32-character username wraps inside the pill and never widens a
  320px page. Wherever the stacked query matches it is a 44px target, the drawn pill keeping its
  size.
- If the picture fails to load (the player changed it since their last sign-in), the default
  picture for their ID takes its place; if that fails too, the pill goes on without a picture.
- No pill when the visitor is signed out, the player's account is a test account, the player is
  not in the list, the list has not come yet, or it failed.

### Tests

- Backend: the route's answers signed in and out (every Discord player by number, the default
  picture with no hash, no test account, `no-store` on both), 503 before recording, and that
  `/api/stats/games` still holds no Discord detail.
- Vitest: the loader (one request, failures as empty, a malformed body refused) and the header with
  and without a pill (its link, names and title; the picture's fallback; the summary on its own
  line).
- Browser: `stats-players.spec.ts` with the route stubbed passes `checkStatsPage` at every size
  with a 32-character username's pill, and shows no pill with an empty list.

### Docs

README (the accounts bullet), CLAUDE.md (the route, the pill and "the only place the Discord
username shows"), and a line in the accounts and stats designs pointing here.

## Left to the builder

File and function names, the CSS beyond the pill's look, how the picture's fallback is wired, and
how the 44px target is drawn.

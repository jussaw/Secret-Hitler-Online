# CLAUDE.md

Guidance for Claude Code when working in this repository.

## What this is

A personal, self-hosted fork of [`ShrimpCryptid/Secret-Hitler-Online`](https://github.com/ShrimpCryptid/Secret-Hitler-Online),
a web adaptation of the Secret Hitler board game. Licence: CC BY-NC-SA 4.0 (`LICENSE`); the README
keeps credit to upstream and to the board game's creators.

- Remotes: `origin` is the fork (`jussaw/Secret-Hitler-Online`), `upstream` is the original.
- Default working branch: `development`. `main` is stale and not worked on.

## Layout

- `backend/`: Java 17, Gradle (7.4.2 wrapper), Javalin 5. Game rules and CPU players in
  `src/main/java/game/`; HTTP endpoints (`/check-login`, `/new-lobby`, `/ping`, `/api/stats/games`,
  `/api/stats/discord` and the account routes below), the `/game` WebSocket, lobbies and state serialization in
  `src/main/java/server/`, accounts in `src/main/java/server/accounts/` and game records in
  `src/main/java/server/stats/` (below). JUnit 4 tests in `src/test/java/game/` and
  `src/test/java/server/`. Lobbies are backed up to a SQLite file at `DATABASE_PATH`, which also
  holds the accounts and sessions and the game records (unset = no backup, and the accounts and the
  records each in an in-memory database that is gone at restart). `main` first puts that file in WAL
  mode, before anything else opens it (`useWriteAheadLog`: `PRAGMA journal_mode = WAL` with a busy
  timeout of 0, tried again every 100 ms while the file is busy or locked, for `WAL_TIMEOUT_MS`, 5
  s; any other failure gives up at once, and giving up logs one error and leaves the file in its old
  mode, so a busy file never keeps the server from starting: `DatabaseWalTest`), so a backup's read
  never blocks a write; all three connections (the backup's, the account store's and the game
  store's) keep their 5 s busy timeout. `startServer` starts the app and then logs
  `startupLine(port)`, "Secret Hitler Online is listening on port <port>.", the server's own line
  (not Javalin's, which a dependency update could change) that `devops/restore-db.sh` waits for
  (`StartupLineTest`): `startServer(port)`, which `main` calls, listens on every address, and
  `startServer(host, port)` on the one it is given (127.0.0.1 in `StartupLineTest`). The server
  also serves the built frontend from the classpath directory `/public`, which `processResources`
  fills from `frontend/dist` when it exists; CORS is enabled only in debug mode. `createApp()` is
  `createApp("/public")`; `createApp(frontendDir)` serves that classpath directory when it has an
  `index.html` and then adds Javalin's single-page fallback for the stats pages' roots,
  `PAGE_ROOTS` (`/stats`, `/games`, `/players`;
  `config.spaRoot.addHandler`), so a GET of a stats page's path that no route or file answered,
  whose `Accept` has `text/html` or `*/*` or is empty, gets `index.html`: a reload or a link to any
  stats page works. Javalin matches a root by its start alone, so the handler checks whole segments
  itself (`isPagePath`: `/gamesx` and `/statsx` stay 404, and the players' socket, `/game`, is never
  a page and still upgrades). Routes always answer first, other paths stay 404, and without a
  frontend there is no fallback (`StatsFallbackTest`, over the test classpath's `/spa-test`). Playing needs an account, made by signing in with Discord;
  watching needs none. `server.accounts` has `Usernames` (the page's name rules, which the server
  applies itself, with the messages both show: `normalize` makes each run of what JavaScript's `\s`
  matches one space and trims, a name has at most 12 UTF-16 code units, `key` lowers it with
  `Locale.ROOT` for uniqueness, and `Bot` with a number is a CPU player's), `Account` (`id`, the
  Discord user ID or `test-<id>`; `discordUsername` and `discordAvatar`; and `username`, null until
  chosen, which nothing from Discord ever fills), `AccountStore`, `AuthRoutes` and `DiscordSignIn`.
  `AccountStore` keeps two tables beside `backup`, `accounts` (a unique index on `username_key`
  decides two saves of one name at once) and `sessions`, on one connection with a 5 s busy timeout
  (the backup's connection waits 5 s too), every method synchronized. A session is the `session`
  cookie (HttpOnly, SameSite=Lax, path `/`, Secure when `DISCORD_REDIRECT_URI` starts with
  `https:`): a random 32-byte token, of which the database keeps only the SHA-256, so a copy of the
  file signs no one in. It lasts 30 days: a read with under 29 days left extends it back to 30
  (`AccountStore.lookup`, so at most one write a day), and the 60 s timer deletes the expired rows
  (`sweepExpiredSessions`). Every HTTP read that finds a session (`AuthRoutes.signedIn`: `/me`,
  `/me/username`, `/check-login`, `/new-lobby` and `/api/stats/discord`) sets the cookie again with the time the row has
  left, since a WebSocket handshake renews the row but cannot set a cookie (Javalin runs no HTTP
  before-handler on the upgrade). A cookie that matches no live session (junk, empty, signed out,
  expired) is signed out, never an error. `GET /me` says who is signed in (`signedIn`, `id`,
  `username`, `discordUsername`, `test`) and which sign-ins the server has (`discord`,
  `testSignIn`); `POST /me/username` renames (400 for a name the rules refuse, 401, 403 while seated
  in a running game, 409 taken, each with its message as the body); `POST /auth/sign-out` clears
  the cookie, then deletes the row, so a store that fails (a 500) still signs the browser out
  (`AuthRoutesTest.aFailedSignOutStillClearsTheCookie`), and sockets already open stay open.
  `/auth/discord[?lobby=CODE]` keeps a one-use state, with the lobby code, in the `oauth-state`
  cookie (path `/auth`, 10 minutes) and sends the browser to Discord (scope `identify`);
  `/auth/discord/callback` checks the state, trades the code for a token and reads the user (each
  call to Discord within one 10 s deadline, `DiscordSignIn.TIMEOUT`), makes or updates the account,
  starts a session and goes to `/` or `/?lobby=CODE`, and any failure goes to `/?signin=failed`. The
  code, the token and the client secret are never logged or stored, and only a 4-letter code from
  the code alphabet ever reaches a redirect (`DiscordSignInTest`, against a fake Discord:
  `authorizeUrl` and `apiBase` are fields).
  Discord sign-in is on when `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` and `DISCORD_REDIRECT_URI`
  are set (`ApplicationConfig.discordConfigured`); `/auth/discord` is 503 otherwise.
  `TEST_SIGN_IN=true` adds `POST /auth/test-sign-in` (JSON `{"id", "username"}`, 404 without it),
  which signs in as `test-<id>`, named if a name is given; `runLocal` (`game.ApplicationTest`) and
  the browser tests turn it on, and the image and CI's image job never do. The server warns at start
  while it is on, and when nobody can sign in at all. The three POSTs need `Content-Type:
  application/json` (415 otherwise), which a form on another site cannot send without the browser
  asking first. `/new-lobby` answers 401 "Sign in to play." to a request without a signed-in account
  with a name, before the sweep runs or a lobby is made. A player's `/check-login` takes only
  `lobby` and answers, in this order: 400 (no lobby), 401 "Sign in to play." (no session, or no name
  yet), 404, 403 "You're already in this lobby in another tab or window." (the account has a live
  connection there, even in a full lobby or a game), 200 (taking back its own seat), 489 (full), 488
  (in a game) and 200 (`AccountJoinServerTest.checkLoginStatuses`). A player's `/game` socket is the
  account of its `session` cookie, which browsers send on a same-origin handshake (`signedInPlayer`,
  read before any lock), and the `name` query parameter is ignored. No session, or an account with
  no name yet, is closed with 1002 "Sign in and choose a name to play." before any lobby is touched;
  outside debug mode, so is an `Origin` that is missing or not the server's own, which is the origin
  of `DISCORD_REDIRECT_URI` when it is set and otherwise the `Host`'s (`sameOrigin` reads both by
  hand, `SameOriginTest`), with "Connections from another site are not allowed.". A player's message
  still carries `name`, which the server never reads: it acts as the connection's account
  (`Lobby.accountOf`), under its seat's name in a game (`Lobby.seatName`), and a connection that is
  not a player's in the message's lobby is closed (`AccountJoinServerTest`).
  `SecretHitlerServer.ACCOUNTS_LOCK` is taken by every join (a player's, and a signed-in
  spectator's, #142), every rename (`renameAccount`) and every game start (`startGame`, the
  start-game command's only path), always before any lobby's lock, and no database call runs under
  a lobby's lock. A rename is refused if the account is seated in a running game in any lobby;
  otherwise it saves the name, then renames the account in every lobby it is in or watches and
  sends each lobby its state. So either a game seats the new name or the rename
  finds the seat and is refused (`RenameServerTest.renameAgainstGameStart`), and a join, which reads
  the account's name again under the lock (`currentName`), never records a name a rename has just
  replaced (`AccountJoinServerTest.aJoinNeverRecordsAStaleName`). `Lobby` keys everything on the
  account ID and keeps names only to show them. `userToAccount` (connection to account),
  `activeAccounts` (join order, the host first), `accountToName` (each account's current name, which
  packets show), `accountToDiscord` (#141, each account's `DiscordAccount`, below),
  `watchers` (#142, below), `accountToRejoinKey` and `pendingRemovals` are transient; `accountToIcon`,
  `accountToPreferredIcon` and `gameSeats` (the running game's human seats, account ID to seat name,
  which `seatAccounts()` turns round for game records, #31) are backed up. `updateAllUsers` clears
  `gameSeats` once it has sent a finished game's last packet, so `seatAccounts()` is empty from
  then on: the game's record (below) reads the seats just before that clear. `startNewGame` seats
  each live account under its current name, which the seat keeps until the game ends, and
  `Lobby.rename` (refused while seated) changes only the name packets show (`LobbyRenameTest`).
  Packets keep their shape (`usernames` and `icon` by name, game packets by seat name), and every
  player's packet adds `you`, their name or, in a game, their seat's; a spectator's gets none.
  Every lobby packet, a player's or a spectator's, adds `bots` (#70), the names of the CPU players
  a game started now would seat (`Bot 1`, `Bot 2`, …), so a page never counts or names them (the
  host's stepper works out only its own limits from the people), and `botSkill` (#72,
  `PARAM_BOT_SKILL`), the name of the level they would play at (`EASY`, `NORMAL` or `HARD`).
  Every game packet, a player's or a spectator's, the victory packet included, carries `gameId`,
  the running game's record ID (`Lobby.gameId()`, not a secret): `GameToJSONConverter.convert(game,
  name, gameId)` and `convertForSpectator(game, gameId)` put it in (org.json leaves a null out),
  and `Lobby.updatePlayer` and `updateSpectator` pass it (`LobbyGameIdTest`; `SpectatorStateTest`
  counts it among the keys every packet has).
  Every lobby and game packet to a player or a signed-in spectator adds `discord` (#141,
  `PARAM_DISCORD`), for the roster's Discord accounts: each person it names who has a Discord
  account, keyed by the name the packet shows (the seat's in a game), and each watcher its
  `watchers` names who has one (#142, by that name; names are unique, so a player who also
  watches is one entry), as `{"id", "username", "avatarUrl", "defaultAvatarUrl"}`
  (`Lobby.discordByName`), `{}` when nobody has one; a signed-out spectator's packets never carry
  it. `server.accounts.DiscordAccount` (a record of
  those four) is the one rule for them: `of(account)` is null for no account, an ID that is not all
  digits (a test account) or no Discord username; `avatarUrl(id, hash)` and `defaultAvatarUrl(id)`
  are below, under `/api/stats/discord`, which builds its rows with it too. A join reads the whole
  account under `ACCOUNTS_LOCK` (`accounts.find`, before the lobby's lock) and hands its name and
  `DiscordAccount.of` to `Lobby.addUser(context, accountId, name, rejoinKey, discord)`, which keeps
  it for the account (a takeover by rejoin key brings new details) beside `accountToName`; the
  shorter overloads, which only tests call, read no details and keep the account's; a rename
  moves nothing, as the map is by account. A seat keeps its entry for the whole game, an
  executed one's too: the grace window's removal drops it only for an account with no seat, and a
  start or `dropGame` drops those of accounts no longer in the lobby. A spectator's handshake reads
  the `session` cookie (`signedInSpectator`, the session's account ID: a live session, an account
  with no name yet included, and outside debug mode only on the server's own `Origin`, checked
  before the cookie is read, as a player's is, so another site's page cannot list anyone as
  watching; a lookup that fails is logged and watches signed out, as watching never needed the
  database; both handshakes read the cookie through `socketSession`). A signed-in one then reads
  its account again under `ACCOUNTS_LOCK` (`watcherOf`: `accounts.find`, before the lobby's lock,
  as a player's join does, so a rename either comes first or finds it watching; a read that fails
  or finds no account watches signed out) and joins with `addSpectator(ctx, watcher)`, a
  `Lobby.Watcher` (#142: the account ID, its name, null until chosen, and `DiscordAccount.of`);
  a signed-out one with `addSpectator(ctx)`, under the lobby's lock alone. `watchers` (transient,
  each signed-in spectator connection's `Watcher`, in the order it began watching) is who gets
  `discord` (`LobbyDiscordTest`, `DiscordAccountTest`, `AccountJoinServerTest`'s Discord section,
  its `aSpectatorWatchesSignedOutWhenTheirSessionCannotBeRead` too, and
  `RenameServerTest.theDiscordAccountsFollowARename`).
  Spectators connect with `/game?lobby=CODE&spectator=true`, with no `name` and a session only if
  they have one (checked first with `/check-login?lobby=CODE&spectator=true`). In `Lobby` they are a set
  of connections with no seat or icon (a signed-in one's account and name are its `Watcher`'s,
  above): never counted as users, never backed up, and they do
  not keep a lobby from timing out. Secrets are filtered on the server only:
  `GameToJSONConverter.convertForSpectator` sends no role, hand or peek until the game is over,
  and `convert` puts the president's hand and the peek only in the president's packet and the
  chancellor's hand only in the chancellor's (upstream's #208; `SpectatorStateTest`).
  Every command from a spectator except `ping` and `get-state` is logged and dropped, and every
  packet, lobby or game, a player's or a spectator's, carries `spectatorCount` (the spectator
  connections) and `watchers` (#142, `PARAM_WATCHERS`, `Lobby.watchersFor`): `names`, the
  signed-in watchers' names, each account once however many tabs it watches from, in the order it
  began watching; `unnamed`, those it does not name, each signed-out connection and each signed-in
  account with no name yet, once however many tabs (the list's last line calls them all "not
  signed in", the issue's words: a nameless account's CHOOSE A NAME opens at once in the lobby);
  and `you`, the viewer's own name among them, left out when the viewer's account is not
  watching (a player watching from another tab is their own `you`). `Lobby.rename` renames a
  watcher in place, keeping its place in the order, and a nameless one that chooses a name joins
  `names` (`LobbyWatchersTest`, `SpectatorServerTest`,
  `RenameServerTest.aWatcherIsRenamedInEveryLobbyItWatches`). `Lobby` pins its `serialVersionUID`, so backups
  written by earlier releases still load (`DatabaseBackupTest`). A backup from before accounts
  loads its name-keyed maps into no field, as `Lobby` no longer has those, and `readObject` makes
  the account maps that come back null and marks the lobby (`wasBackedUpBeforeAccounts`):
  `loadLobbies` keeps such a lobby if it is idle and drops it, logging its code, if it is in a
  game, whose seats belong to typed names that no account can take back
  (`aBackupFromBeforeAccountsKeepsIdleLobbies`; `seatsKeepTheirAccountsThroughABackup` checks that
  a game's seats keep their accounts). A player whose connection closes
  keeps their place in `activeAccounts` and their portrait for a 3 s grace window
  (`PLAYER_TIMEOUT_IN_SEC`), counted from that disconnect (in a game the seat itself is kept for
  the whole game). The removal a disconnect schedules is the account's only pending one
  (`pendingRemovals`), a new connection for the account calls it off, and it runs under the
  lobby's lock and does nothing unless it is still the pending one. So a removal never undoes a
  rejoin under way, and one left from an earlier drop never cuts a later window short, even if it
  fell due during a rejoin (`LobbyRejoinTest`, `LobbyGraceWindowTest`). `Lobby.startNewGame` seats
  only players with a live connection: an account still inside the 3 s grace window after a
  disconnect is dropped from `activeAccounts`, `accountToName` and `accountToIcon` (its preferred
  portrait is kept), so no seat is made for someone who cannot take it, and a start that fails
  leaves the lobby untouched (`LobbyStartTest`). The host (`Lobby.isHost`, the first of
  `activeAccounts`) chooses how many CPU players join (#70) with `set-bot-count` (`count`, a
  number, `PARAM_BOT_COUNT`). Another player's closes their socket with 1002, as a command they
  may not make does, a spectator's is dropped as every command of theirs but `ping` and
  `get-state` is, and the host's once a game runs (a press just after START GAME) is logged and
  dropped with no OK, as a late END TERM is (`setBotCount` itself throws in a game).
  `Lobby.chosenBots` is the host's aim, transient and null for the fewest that make `MIN_PLAYERS`:
  a new lobby's, one restored from a backup, and any pick at the fewest or below (`setBotCount`
  stores null then), which so goes on following the fewest as people come and go. Every read
  moves the aim into the range for the people (`botsFor(choice, people)`: from `max(0,
  MIN_PLAYERS − people)` to `MAX_PLAYERS − people`), and nothing else changes it: a join takes a
  bot's seat only when the table would pass ten, a leave adds a bot only when it would fall below
  five, and the host's number comes back when the people allow it, after a game too. Bots never
  fill the lobby: `isFull` counts people only. `startNewGame` seats `botNames(botsFor(chosenBots,
  seated))`, the names the lobby packet showed, worked out for the people seated after the grace
  window's are dropped (`LobbyBotCountTest`, `BotCountServerTest`). The host also chooses how well
  the bots play (#72) with `set-bot-skill` (`skill`, a `game.BotSkill`'s name, `PARAM_SKILL`),
  refused and dropped as `set-bot-count` is: a guest's closes their socket with 1002, a
  spectator's is dropped, and the host's once a game runs is logged and dropped with no OK; a
  level the server does not know (missing, lowercase, unknown or not a string) closes the host's
  socket with 1002 and changes nothing. `Lobby.chosenSkill`, transient, is `NORMAL` in a new lobby
  and in one restored from a backup, and stays after a game; `botSkill()` reads it and
  `setBotSkill` sets it (it throws in a game, and for null). `startNewGame` makes every bot
  `new CpuPlayer(name, chosenSkill)`, so a running game's bots keep their level whatever the host
  picks next, and a game restored from a backup keeps its bots' levels (they are backed up) while
  the lobby's choice goes back to `NORMAL`. `seatedBotSkills()`, package-private, is the running
  game's bots by seat name and level, for tests (`LobbyBotSkillTest`, `BotSkillServerTest`).
  `LobbyTesting` also has the
  lobby tests' shared `strings(JSONArray)` and `waitForUserCount`. A player who rejoins a running game after that
  window, or after a restore from a backup (`activeAccounts` is transient, so a restored lobby has
  no one in it), goes back at the end of `activeAccounts`, and to their seat by account: the lobby
  counts them at once, and lists and seats them when the game ends. So a host back after the
  window is host no longer, and after a restore the first player back is the host. One back inside
  the window keeps their place (`LobbyRejoinTest`,
  `AccountJoinServerTest.aRestoredGameIsRetakenByAccount`).
  While a game waits in `POST_LEGISLATIVE` for a human president, `Lobby` runs
  the END TERM countdown (`TermTimer`, `END_TERM_TIMER_IN_SEC`, 10 s): it starts with the first
  game packet that shows END TERM, and at zero it ends the term as END TERM would (one daemon
  thread keeps time for every lobby and hands each end to a pooled thread, so a lobby busy sending
  delays no other). The president's `pause-term-timer` and `resume-term-timer` pause it and
  run it on from the time left; every game packet carries `termTimer` (`remainingMs` and `paused`)
  while there is one. CPU presidents get none, since they end their own terms. It is transient, so
  a lobby restored from a backup starts a fresh countdown with its first packet. An END TERM, pause
  or resume from the president whose term the countdown has just ended is dropped instead of
  refused (`Lobby.isLateForTerm`), so that race never closes their socket (`LobbyTermTimerTest`,
  `TermTimerServerTest`). `SecretHitlerGame` pins no `serialVersionUID`, so a new field or
  non-private method on it would stop older backups loading: game-side state that is not part of
  the rules (accounts and seats included) belongs in `Lobby`. `CpuPlayer` pins
  `2392054316009854878L`, the value Java computed for it before Phase 24, which both backup
  fixtures' CPU players carry, so its methods may change, and a field added later comes back empty
  from an older backup and is filled in `readObject`, as `random` is
  (`testCpuPlayer.cpuPlayerPinsItsSerialVersionUid`). The bots (#72, which Phases 25A to 25D
  extend): each CPU tick is `game.CpuTurn.step(game, cpus, afterMove)`, every bot's `update`, then
  `act` in the collection's order (name order: the lobby's `ConcurrentSkipListSet`, a `TreeSet` in
  `CpuGames`; `step` does not sort) until a move moves the game on, a vote that leaves the election
  open going on to the next bot, so every bot votes in one step. `afterMove` runs after each move,
  each vote too, and `step` is true when the bots moved the game on, false when none acted or
  every act was a vote and the election still waits for people. `Lobby.updateAllUsers` calls it
  with `observeGame(false)` and schedules the next tick only on true; `CpuGames` calls it with its
  snapshots and guards (`CpuTurnTest`). A bot picks a player with `chooseRandomPlayerWeighted`,
  whose weights (a known role's, or the reputation interpolated between the fascist and liberal
  weights, plus `userBias` for a person, never below 0) `getWeightedRandomIndex(weights, draw)`
  draws from: among the list's living players other than the bot, each in proportion to its
  weight, a weight of 0 never unless every weight is 0, and then evenly; a list with no one else
  alive is refused. Investigation and execution pick once, among `investigationTargets` (living,
  not the bot, not investigated before) and `executionTargets` (living, not the bot, and for a
  fascist or Hitler no player it knows to be on its side; Hitler at 7 or more knows one only by
  investigating them), with no re-pick loop. `./gradlew botMatches` (`game.BotMatches`, in the test
  source set) plays all-bot games through `CpuGames` at each table size from 5 to 10, 2,000 a size
  or `-Pgames=N`, and prints a row per size and `All` (pooled): the games, the liberal side's win
  rate with its 95% interval (Wilson's, clamped to [0, 1]) and each ending's share (5 liberal
  policies, Hitler shot, 6 fascist policies, Hitler elected). A game past 2,000 moves, one no bot
  can move, a move that throws or that the timeline cannot read, or a bot that cannot be made fails
  the run, naming the size and the bots, with the game's timeline. The deck cannot be seeded, so runs differ: a change to the bots quotes the run before
  and after in its pull request. `CpuGames.play(seats, clock, startedAt, stopAtRound, makeBot)`
  makes each seat's bot after the deal, from its name and the role it was dealt (the four-argument
  `play` makes `new CpuPlayer(name)`). The tests: `CpuTurnTest`, `BotMatchesTest` (3 games a size,
  the guards, the interval, the table and the options) and `testCpuPlayer`'s pick cases (#72's
  shares within 0.01, every weight 0, no known teammate executed, a teammate Hitler found by
  investigating included, and investigation and execution with everyone left at +3), which reach a state with `GameDriver.playUntil` and pick on copies of
  it (`SerializationUtils.clone`). Every bot has a level (#72, Phase 25A), `game.BotSkill`
  (`EASY`, `NORMAL`, `HARD`, written by name): `CpuPlayer(name, skill)`, `CpuPlayer(name)` for
  Normal, and `skill()`; `readObject` gives a bot backed up before levels `NORMAL`
  (`DatabaseBackupTest.aBotFromBeforeLevelsPlaysNormal`, on `backup-before-recorder.db`). The lobby
  still seats Normal bots (`new CpuPlayer(name)`) until Phase 26A, and Hard is Normal plus the
  rules below (Phase 25B's 1, 2 and 4; 25C adds 3, 5, 6 and 7). Normal is held by `NormalBaselineTest`: twenty scenes at seeds
  0 to 19 against `src/test/resources/normal-baseline.txt`, recorded on Phase 24's code before
  levels and never recorded again to make a change pass (a difference writes
  `build/normal-baseline-actual.txt` and names the first line that differs). Easy is Normal with
  mistakes: once a decision is its own (a nomination, a vote, a discard, a chancellor's choice, a
  veto answer, a power's target) an Easy bot draws first, and at `CpuPlayer.EASY_MISTAKE_CHANCE`
  picks uniformly among that decision's legal moves (`anyOf`): the seats `nominateChancellor`
  allows; ja or nein; each of the president's three cards by place; each of the chancellor's two,
  and VETO where one may be asked for; accept or refuse; `investigationTargets`; the living seats
  but its own; and `executionTargets`, so no level shoots a known teammate. The peek and END TERM
  are not decisions. A mistake replaces only the move: what the bot learns (`chancellorChoices`
  from the card it discarded, the veto answer's score change, an investigation's party) stays
  Normal's, and Normal and Hard never draw the coin, so their draws are Phase 24's.
  `EASY_MISTAKE_CHANCE` is 0.15, set from `botMatches -Pladder` one 0.05 notch above 0.10, the
  lowest value at which both sides' Easy bots still won clearly less often than Normal ones
  (`EasyMistakesTest`: each decision kind's shares against Normal's over 10,000 seeds, never an
  illegal move (a second veto included), a known teammate shot or a skipped END TERM). Hard's
  rules (the spec's "Hard's rules") each read only what the bot's seat sees: rules 1, 2 and 4 and
  rule 5's arithmetic are small classes in `game` (`ClearedPlayers`, `ChancellorHand`,
  `PeekMemory`, `DeckOdds`), and rules 3, 5's bookkeeping, 6 and 7 are `CpuPlayer` methods. Each
  is gated in `CpuPlayer` by who runs it: `hardLiberal()` (Hard and dealt Liberal) runs rule 1;
  `readsTheGame(game)` (Hard and not knowing every role, `knowsEveryRole`, which `initialize`
  asks too: a liberal, or Hitler at 7 or more) runs rules 2, 3 and 5 and rule 4's blame; every
  Hard bot runs rule 6 (`trackerAtTwo`; its pull for `hardFascistSide()`) and follows its peek;
  the Hard fascist side, Hitler too, runs Phase 25D's rule 8 (`hardFascistSide()`); and only a
  Hard fascist runs rule 7 (`bluffs`) and Phase 25D's rule 9 (`hardFascist()`). Rule 1,
  `ClearedPlayers`: a chancellor seen in a legislative session (`CpuPlayer.inLegislativeSession`:
  `LEGISLATIVE_PRESIDENT`, `LEGISLATIVE_CHANCELLOR` or `LEGISLATIVE_PRESIDENT_VETO`, which rule 4
  shares) with 3 or more fascist policies down is cleared (not Hitler, or the
  election would have ended the game), kept in the order cleared (`names()`); nominating, a cleared
  seat's weight is multiplied by `NOMINATION_WEIGHT` (the liberal branch's `factor`, through a
  private overload of `chooseRandomPlayerWeighted`; the public one passes 1, so no Normal pick
  changes); voting, `vote(game, self, chancellorScore, known)` is ja for the chancellor the bot
  nominated as president (Phase 25D, the user's "Let 25D decide": a nein there failed its own
  government and skewed the self-play run by table size), ja for a cleared chancellor and, with 3
  or more down, nein for one not cleared below `TRUSTED_SCORE`, and leaves the vote to Normal
  otherwise, and always when the bot's own investigation found the president or the chancellor on
  the fascist side (`CpuPlayer.isFascistSide`). Rule 2, `ChancellorHand.presidentChange(hand, drop)`: as chancellor, two
  fascist cards lower the president by `chancellorHandDrop(game)` (`FF_DROP` scaled by rule 5,
  below) and two liberal ones raise them by `LL_RISE`, read once a
  round (`handReadRound`), so the choice after a refused veto reads nothing again. Rule 4,
  `PeekMemory`: every Hard president keeps its peek (`saw`, `cards()`) and follows it in `update`
  (`observe`): the first session it then sees drew those cards only if the draw pile is exactly 3
  smaller, and any other size (a chaos policy came first) forgets them; when that session ends, a
  reader that sat in neither office lowers both members by `PeekMemory.DROP` if they enacted a
  fascist policy (not an accepted veto) and the cards held a liberal, and the cards are forgotten
  either way. The amounts are `NOMINATION_WEIGHT` 3 (a `double`, a weight), the `int`
  `TRUSTED_SCORE` 3 and the `double`s `FF_DROP`, `LL_RISE` and `DROP`, 2.0 each (rules 2's and 4's
  changes go through `shiftReputation`, below), and every test reads them by name, so a retune
  edits no test (Phase 25D kept all five). `clearedPlayers`, `peekMemory` (each class pins
  `serialVersionUID` 1) and `handReadRound` are `CpuPlayer` fields that `initialize` resets; an
  older backup has none of them, and `readObject` fills the first two with empty ones while
  `handReadRound` reads 0 (`clearedPlayers()` and `peekMemory()` are package-private for the
  tests).
  `ClearedPlayersTest`, `ChancellorHandTest` and `PeekMemoryTest` hold the rules, alone and through
  `CpuPlayer` (`PeekMemoryTest` compares a Hard bot's scores with a Normal bot's in the same
  scene), and `CpuPlayerSkillTest.aHardBotKeepsWhatItRemembersThroughABackup` and
  `aHardChancellorReadsItsHandOnceThroughABackup` copy a game and its bot together, as a lobby
  backup does, and `aHardBotFromBeforeTheRulesStartsWithNothingRemembered` reads back a Hard bot
  whose stream lacks the two fields. Phase 25C adds rules 3, 5, 6 and 7. Rule 5, `DeckOdds`
  (`serialVersionUID` 1): a hand is three cards drawn at random from the cards a seat cannot
  place, the 17 (6 liberal, 11 fascist) less the board's policies and less the cards it saw go to
  the discard pile since the last reshuffle (`allFascist(liberals, fascists, cards)`,
  `allFascistHand`, and `liberalThirdCard`, a chancellor's chance that the card beside its two
  fascists was liberal, each falling back to the cards off the board for a pool that cannot be).
  It sees its own discard as president and the card it does not enact as chancellor (each noted
  just before the game call, `enact`), both cards of a veto it accepts, and its chancellor's
  discard of a pair it passed, deduced at its first look after that session (`passedRound`)
  unless the draw pile has grown since its last look (`reshuffledSince`: a reshuffle in the
  enactment took that card back in); `look(drawSize)` forgets the seen discards after a
  reshuffle, and the discard pile's size is never read. A reader runs it in `update`
  (`followTheDeck`, after rule 4's `observe`) and keeps, at its first look at a round's
  legislative session, the odds that hand was all fascist (`drawnRound`, `drawnAllFascist`):
  known from a peek it still holds (1 for FFF, else 0), else from the pool, and for a round it
  never saw drawn, the board less the enacted policy (`handAllFascist`). Its onlooker drop for a
  fascist policy (from round 2, as Normal's) is `−(1 − P(all fascist))`, the +1 for a liberal one
  stays whole, and rule 2's drop is `FF_DROP × liberalThirdCard`. So scores carry fractions:
  `shiftReputation(name, amount)` adds to the whole score (`playerReputation` plus
  `reputationCarry`), clamps it to [−5, 5], and keeps the nearest whole number in
  `playerReputation`, which every decision reads, and the rest in the carry; `updateReputation`
  goes through it for a name with a carry, and `score(name)` reads the sum. Rule 3: a reader
  records each election at its first look after the vote closes (never at a nomination, which
  still holds the last round's votes, nor while one is open), once a round, as
  `CpuPlayer.Election(round, president, chancellor, votes)` (a `TreeMap`; `elections()`), and
  where it judges a fascist policy as an onlooker (not chaos; a government it sat in is judged by
  Normal's own rules), through this round's `Election` only, lowers
  every other living yes voter (not the two members, nor itself) by `VOTE_DROP` × `(1 − P(all
  fascist))`. Rule 6, every Hard bot's: `chanceOfYes(game)` is the yes chance every voting path
  works out (rule 1's ja and nein as 1 and 0, the rest `chanceOfYesByScores`), which
  `handleChancellorVoting` votes with after Easy's coin (rule 1's own vote draws nothing); with
  two failed elections (`trackerAtTwo`) a Hard liberal's chance on the trust curve moves
  `LIBERAL_TRACKER_PUSH` of the way to 1 (`liberalTrackerPush`) while its untrusted 0.05 stays,
  and the Hard fascist side (fascists, and Hitler at every size) keeps `1 − FASCIST_TRACKER_PULL`
  of its chance for a government with no member it knows is on its side, itself included
  (`fascistTrackerPull`), the 0.99 for Hitler's winning election kept. Rule 7, Hard fascists' only
  (Hitler keeps its play), with fewer than 3 fascist and fewer than 4 liberal policies down: as
  chancellor holding one of each under a president it knows is liberal it plays the liberal with
  `CHANCELLOR_BLUFF_CHANCE`, and as president dealt FFL with a chancellor it knows is liberal it
  discards a fascist with `PRESIDENT_BLUFF_CHANCE`; `bluffs` draws only when a bluff is open. The
  amounts are package-private `static final`s in `CpuPlayer`: `VOTE_DROP` 0.25, the `float`s
  `LIBERAL_TRACKER_PUSH` and `FASCIST_TRACKER_PULL` 0.5, and `CHANCELLOR_BLUFF_CHANCE` and
  `PRESIDENT_BLUFF_CHANCE` 0.10 (Phase 25D lowered them from 0.35 to their floor: a bluff costs a
  policy, and Normal liberals, who read no hands, are not fooled by it). Phase 25D's extra
  fascist-side rules (the spec allows them where the fascist side fails the checks), each reading
  only the roles its seat knows: rule 8, fascists vote down liberal governments, keeps only `1 −
  LIBERAL_GOVERNMENT_PULL` (a `float`, 0.9) of the yes chance of a Hard bot on the fascist side
  (a fascist, or Hitler, who knows the liberals at a table of 5 or 6 and at 7 or more only those
  it investigated) for a government whose president and chancellor it knows are liberal
  (`liberalGovernmentPull`, on the fascist side's mix and on the trust curve, after rule 6's pull,
  so at tracker 2 both apply; a government of two known liberals is never untrusted, and the 0.99
  for Hitler's winning election stays; Normal's Hitler at 5 or 6 votes yes on known liberals to
  look liberal); rule 9, special
  elections to the side, Hard fascists' only, hands the special election to a living fascist
  teammate other than Hitler (Hitler as president nominates a liberal) with
  `SIDE_ELECTION_CHANCE` (0.9) when it has one, and otherwise picks as Normal
  (`electsToTheSide`, which draws only when a teammate is there). Every tuned amount stays
  in a range whose floor keeps its rule on (`HardAmountsTest.everyRuleStaysOn`): `VOTE_DROP`,
  `FF_DROP`, `LL_RISE` and `PeekMemory.DROP` 0.1 to 5, the tracker push and pull and
  `LIBERAL_GOVERNMENT_PULL` 0.1 to 0.9, the bluff chances and `SIDE_ELECTION_CHANCE` 0.10 to 0.90,
  and `NOMINATION_WEIGHT` 1.5 to 5; `TRUSTED_SCORE` and `EASY_MISTAKE_CHANCE` stay fixed. `deck`,
  `reputationCarry`, `drawnRound`, `drawnAllFascist`, `passedRound` and `elections` are fields
  `initialize` resets; `readObject` fills `deck`, `reputationCarry` and `elections` for a bot
  backed up before 25C, whose `int`s read 0 (`HardBotBackupTest`, on
  `src/test/resources/bots-before-25c.ser`: an unfinished seven-seat game and its bots, written by
  25B's classes, levels EASY, NORMAL, HARD, … by seat, a Hard liberal with a cleared player; they
  load, remember nothing new and play the game out). The tests: `DeckOddsTest`,
  `HardDeckOddsTest`, `HardVoteMemoryTest`, `HardTrackerTest` (its `normalChancesAreAsBefore` the
  refactor's guard), `HardBluffTest`, and `NoPeekingTest`'s `hardRule5DeckOdds`,
  `hardRule5PresidentsOwnCards` (its own discard and its chancellor's deduced one),
  `hardRule3Votes`, `hardRule3OpenBallots`, `hardRule6TrackerLiberal`, `…HitlerAtSeven` and
  `…Fascist`, and `hardRule7ChancellorBluffs` and `…PresidentBluffs`; Phase 25D's
  `HardFascistRulesTest` (rules 8 and 9 against Normal, and Easy for the fascist: Hitler at 5, 6
  and 7, a liberal that knows two liberals, and rules 6 and 8 together at tracker 2) and
  `NoPeekingTest`'s `hardRule8VotesDownLiberalGovernments`, `hardRule8HitlerAtFive` and
  `hardRule9SideElections` (each bot knows every role, so their twins hide an unseen card) and
  `hardRule8HitlerAtSevenAfterInvestigating` (Hitler at 7 knowing two liberals, the seats it does
  not know swapped; `votesByHitlerAtSeven` swaps the rest), and `HardTrackerTest`'s fascist cases
  on two liberals carry rule 8's factor. The bot tests build their games with
  `BotScenes` (test source): seats `P0`, `P1`, … in seat order, every one a bot, dealt the roles a
  string names (`game("LLLFH")`), the draw pile in one fixed order, and `board`, `drawTop`,
  `swapRoles`, `swapUnseenCards`, `voteAll` and `elect` (by reflection on `SecretHitlerGame`'s
  private `board` and `draw` only); builders that stop at each decision (`nomination`, `vote`,
  `presidentsHand`, `chancellorsHand`, `vetoAnswer`, `power`); `Played(game, bot)`, a game whose
  bot was made before its first move and is updated after every one (`then(move)`, `botActs()`,
  and `updateAgain()` for a tick with no move), with the Hard rules' builders `cleared(botSeat,
  skill, seed)` (`FLLFLLH` at 3 fascist policies: P3 and P4 elected in turn, waiting for P2's
  nomination) and `peeked(roles, peek, skill, seed)` (P0 elects P1, enacts the third fascist
  policy and peeks at `peek`, waiting for P1's nomination), whose games before their first move
  are `clearedStart()` and `peekStart(roles, peek)`; 25C's `secondRound(roles, bot, skill, seed)`
  (round 1 played by the others, P0 electing P1 from `LLL`, waiting for P1's nomination) and
  `presidentDiscards(game, type)` and `chancellorEnacts(game, type)`, each the first card of a
  kind;
  `policies("LFF")`, cards from letters; and
  `bot(…, skill, seed)`, seeded
  from `mix(seed)`, SplitMix64's finalizer, since consecutive seeds give `java.util.Random` almost
  the same first draw (`BotScenesTest.mixedSeedsLookRandom`). `Decision.of` writes a move as a line
  (`nominate P3`, `pass FL`, `accept veto`, …). `NoPeekingTest` holds the spec's rule that a bot
  knows no more than a person in its seat would: `Twins` runs one bot in each of two games its seat
  cannot tell apart (`Visible`: the board, the offices, the piles' sizes, deaths, investigations,
  the roles its own role reveals, the cards it holds or saw, and the ballots only once an election
  has closed) that differ in something hidden (another seat's role, for every pair `swaps` lists;
  an unseen card; another president's discard; ballots already in), and fails unless the two
  decide alike, serialize alike and draw as many random numbers, but for the party of a seat just
  investigated; it covers every decision kind at every level for seeds 0 to 199, and each Hard rule
  adds its scene inside `everyLevelAndSeed` (25B's: `hardRule1ClearedPlayers`, a longer scene
  driven through `playsAlike`, which `actsAlike`'s one act goes through too; `hardRule2TwoFascistCards`, `hardRule2TwoLiberalCards` and
  `hardRule2HitlerAtSeven`; and `hardRule4Peek`, which also swaps the cards under the six the bot
  saw and has the next government enact its fascist policy from different discards). `botMatches -Pliberals=LEVEL
  -Pfascists=LEVEL` (any case, Normal by default) plays the bots dealt liberal at one level and
  those dealt fascist or Hitler at another (`BotMatches.makeBots`, labelled `Liberals HARD,
  fascists NORMAL`, which a failed game names too), and `-Pladder`, which takes no level, plays
  E/N, N/N, H/N, N/E, N/H, E/E and H/H (liberals/fascists) side by side and prints `LadderCheck`'s
  verdicts: each side's Easy < Normal, Normal < Hard and Easy < Hard (whose sizes catch an Easy
  clearly above Hard where Normal overlaps both) clears when its pooled 95% intervals against
  Normal opponents do not overlap, the higher level's above, and at no size does the higher
  level's interval lie wholly below the lower's; the balance holds when all-Hard and all-Normal
  pooled liberal rates are within `BALANCE_BAND`, 10 points, and a `Balance target:` line holds
  them to `TUNING_BAND`, 8, the target a change tunes toward. The report ends with a tally block,
  `Tallies: N games at each table size` and a line per pairing and size (`E/N 5` and each ending's
  count in `ENDINGS`' order), which `BotMatches.readTallies` reads back; `-Ppool=<file>,<file>`
  (`--pool`, alone) adds two reports' tallies (`pool`, labelled `…, pooled`) and prints their
  report, playing nothing. A change to the bots is accepted on a full run that passes (`Ladder
  check: PASS`, `Balance target: PASS`), one confirmation on the same code, and the two pooled,
  whose ladder and balance checks must pass; a fix after review that touches `game/` is accepted
  again. Phase 25D's acceptance (runs 5 and 5c pooled, 4,000 games a size; its log, every run
  and the explorations, is `docs/pr/phase-25d-ladder-balance/tuning-log.md`): liberal win rates
  E/N 21.2%, N/N 28.4%, H/N 39.8%, N/E 31.9%, N/H 21.6%, E/E 24.8%, H/H 23.3%, so each side rises
  Easy, Normal, Hard (the liberals 21.2, 28.4, 39.8%; the fascists 68.1, 71.6, 78.4%), no size
  inverted, and all-Hard is 5.1 points from all-Normal. `BotMatchesTest` plays all nine pairings at 3 games a size and reads
  a report's tallies back and pools them, and `LadderCheckTest` reads verdicts from tallies made by
  hand. A player's `/game`
  query may carry `rejoinKey`, a random key the page keeps for its lifetime (sent to no client and
  not backed up). A connection that brings the key its account's live connection was opened with
  takes that connection's place, keeping the seat and portrait, and the old one is closed with
  4001 (`CLOSE_REPLACED`). So a page whose network dropped gets back in at once, although the
  server sees a dead socket close only at its 30 s idle timeout. Without the key (another tab, or
  an older client), a second connection for an account live in the lobby is refused with "You're
  already in this lobby in another tab or window." (`RejoinServerTest`,
  `AccountJoinServerTest.aSecondTabIsRefused`). `Lobby.joinRefusal` is the one rule for who may
  join, and `Lobby.addUser` enforces it too: `CLOSED`, `NO_ACCOUNT`, `ALREADY_IN`, `FULL` and
  `IN_GAME`, in that order. `onWebsocketConnect` reads the account's name, asks it and adds the
  connection in one step under `ACCOUNTS_LOCK` and the lobby's lock, so of two connections arriving
  at once for one account or for the last seat, the second is refused with 1002 and the reason it
  would get had it arrived later, not failed with 1011 by the add (`RejoinServerTest`). After
  `CLOSED` (below), its first refusal is a null or blank account ID (`NO_ACCOUNT`, "Sign in and
  choose a name to play."), which the handshake never passes, and `addUser` refuses a blank name
  too: a socket the handler closed but went on to add would hold a seat for good, as its close came
  before the add (`LobbyNoAccountTest`, `RejoinServerTest.aBlankNameIsRefusedAndNeverJoins`, and
  issue #63). A lobby times out after 10
  minutes with no message from a player (`LOBBY_TIMEOUT_DURATION_IN_MIN`). The sweep
  (`removeInactiveLobbies`), every 60 s and before each new lobby, holds no handler's lock: it
  closes each lobby that has timed out under the lobby's own lock (`Lobby.closeIfTimedOut`, which
  hands over the record of a game running in it and drops the game, below),
  removes it from `codeToLobby` and closes its connections, which stay in `userToLobby` until
  their close handlers run, so a spectator's message on its way is still known as a spectator's.
  Every handler looks a lobby up once and treats a closed one as gone: a join or a message is
  closed with 1002 and "The lobby 'CODE' does not exist." (`JoinRefusal.CLOSED` for a player's
  join), checked under the lobby's lock, and `/check-login` answers 404. So a sweep that lands
  between a handler's lookup and its work makes no handler throw and leaves no connection in a
  removed lobby (`LobbyTimeoutServerTest`, which runs the real sweep just before or just after a
  handler's lookup, while a join holds the lock, and while one waits for `ACCOUNTS_LOCK`;
  `LobbyCloseTest`). The accounts' own tests are `UsernamesTest` (the page's whitespace, Unicode
  spaces included, and the 12 code units), `AccountStoreTest` (on a clock the test moves: the
  unique name, two saves at once, hashed tokens, renewal and the sweep), `AuthRoutesTest` (every
  route's statuses and cookies, and no token in any log line), `DiscordSignInTest`,
  `AccountJoinServerTest` (the handshake, `/check-login`, the `Origin` check and messages by
  account), `RenameServerTest` (renames across lobbies, and against a game start),
  `SessionSweepTest` and `LobbyRenameTest`. The server tests sign players in with `SignedInPlayers`
  (a JUnit rule: a fresh in-memory `AccountStore` per test, and `session(name)` for the account
  `test-<name>` named so), and `TestSocket.connect(port, query, token)` sends the `session` cookie
  and the server's own `Origin`; the lobby tests name each player's account with `LobbyTesting`.
  Every test server, a fake Discord's too, listens on 127.0.0.1 alone (`ServerTesting.LOOPBACK`),
  started by `ServerTesting.startOnLoopback(app)` on any free port, never on every address, as
  Javalin's `start(port)` would: macOS lets a bind to every address take a port another program
  holds on 127.0.0.1, which then answers the tests' `localhost` (#106), and refuses a bind to
  127.0.0.1 on such a port. The tests still reach their servers at `localhost`, which Java
  resolves to 127.0.0.1 first. `LoopbackServerTest` holds it: the helper's server is on
  127.0.0.1 and answers at `localhost`, a port another socket holds there is refused, and no line
  under `src/test/java` starts a server with one argument that is not a string (`.start(port)` or
  `startServer(port)`; a `start()` with none reads as a thread's, and is not looked for).
  Game records (#31) are made in `server.stats` and `Lobby`, then stored and served (below):
  `GameSnapshot` (one look at a `SecretHitlerGame`: state,
  round, seats, roles, deaths, offices, votes, tracker, board, piles, and the hand or peek of the
  state that shows one; `of` reads `getState()` first, which notices a policy victory),
  `TimelineDiff` (`between(before, after, t)`: the events one game method made between two looks,
  in the game's order and the spec's format, keyed `type`, `t`, `r` and then the spec's fields, of
  JDK types only. A third failed election, or an accepted veto at tracker 2, is `tracker` 3 then
  the chaos `enact`, with no event for the reset; a `reshuffle` comes wherever the game shuffles
  discards back in; only living seats' votes are events or counted; `r` is `before.round()`, so
  an `endTerm` carries the term it ended. It throws for a change no single method makes, two looks
  in one state that differ in more than new votes included), `GameRecord` (the immutable copy a
  game hands over: header, seats in turn order with their accounts, null for a CPU's, the bots'
  level, `botSkill` (a `game.BotSkill`, null exactly when no seat is a CPU's, which the canonical
  constructor enforces with an `IllegalArgumentException`; `of`, the lobby's way in, never throws
  for it: `NORMAL` for CPU seats and no level, null with no CPU seat whatever was passed), and the
  timeline; `winner()`, `hasCpu()`, `accountIds()`) and `GameRecordSink` (where
  `Lobby.recordSink` hands each record, under the lobby's lock, so a sink never blocks;
  `DROPPING`, the sink until recording starts, drops it with a debug line). `Lobby` keeps the
  running game's `gameId` (a random UUID; `gameId()` gives it, then the last game's until the next
  starts), `gameStartedAt` (`recordClock`, epoch ms), `gameComplete` and `gameEvents`, all backed
  up, and the transient `lastSnapshot`; `timeline()` gives a copy of the running game's events.
  It takes a snapshot of the game (`observeGame`) first in
  `updateAllUsers` and after every CPU move, so CPU votes come one by one in name order; the END
  TERM countdown's look after `endPresidentialTerm` makes its `endTerm` `by` `countdown`. `t` is
  ms since the start on `recordClock`, never going back. `Lobby` adds its own events: `timerPause`
  and `timerResume` when the countdown changes, `disconnect` when a seated account's connection is
  removed, and `reconnect` when one comes back after a `disconnect` (looking back no further than
  the last `restored`; a takeover by rejoin key is neither), none after the game's `end`. A move it
  cannot read is logged in one warning line and left out, and the record is `complete: false`:
  nothing the recorder does stops a game. `handOverGame` makes every record, with the level of the
  running game's bots from `gameBotSkill()` (the first of `cpuPlayers`' `skill()`, null with none),
  never the lobby's own choice, so a restored game keeps its bots' level and a bot from a backup
  older than levels records `NORMAL`. A game that has ended
  keeps its outcome, with exactly one `end`, so a game a CPU won, which the next tick drops, keeps
  it when the sweep or a restart comes first; any other is `UNFINISHED`, with an `end` at the
  sweep. A record's `endedAt` is `startedAt` plus its `end`'s `t`, the sweep's time unless the
  clock stepped back.
  `updateAllUsers` hands a finished game over before it clears the seats, marks the lobbies changed
  (`SecretHitlerServer.markLobbiesChanged`, so the next backup holds no finished game) and drops it
  (`dropGame`); `closeIfTimedOut` hands over and drops a game in a swept lobby, so no CPU tick or
  countdown plays on in it. A record or sink that throws is logged, and the game is dropped as
  usual. `writeObject` writes a lobby under its own lock, so a backup's game and timeline match.
  `readObject` adds `restored` unless the timeline ends with `end`, gives a game from a backup
  before the recorder (`gameEvents` null; `backup-before-recorder.db`) a new ID, a start at the
  restore, `restored` at `t` 0 and `complete: false`, and marks the lobbies changed, so the next
  tick keeps what it changed. It reads the game no further than its round: the first snapshot after
  a restore is taken in `observeGame`, in `game()`, which every command goes through before it
  changes the game, or by the END TERM countdown just before it ends a term (the one change made
  without `game()`). The tests: `TimelineDiffTest` (every event type and the
  several-at-once moves, from hand-built looks, `Snapshots`), `RandomGamesReplayTest` (300 games of
  CPU players in every seat, `CpuGames`, which Phase 14B's fixture uses too, each replayed by
  `TimelineReplay`, which checks every event's place against the game's rules and its keys against
  `RecordFormat`, the spec's format; and games until every event type and outcome has come up),
  `LobbyRecordingTest`, and `DatabaseBackupTest`'s restores. Both of those take the records through
  `RecordedGames` (a JUnit rule: the records, a clock the test sets, and CPU ticks, countdowns and
  grace windows long enough that none ends by itself, all put back after; its
  `seatBotsAt(lobby, skill)` replaces a started game's bots with bots of that level, by
  reflection on `Lobby`'s private `cpuPlayers`, standing in for the host's choice). `GameDriver.stepCpus`
  plays a lobby's CPU players one tick at a time, `GameDriver.playUntil(game, state, onStep)` calls
  `onStep` after every move as `playOut` does, and `ServerTesting.lobbiesChanged()` and
  `clearLobbiesChanged()` read and reset the server's mark for the next backup.
  The records are stored by `GameStore`: three tables in the `DATABASE_PATH` file beside the
  accounts (or an in-memory database of its own without one), on one connection with a 5 s busy
  timeout, every public method synchronized, each SQL failure an `IllegalStateException`. `players`
  (`number`, an autoincrement key, `account_id` unique, `created_at`) numbers each account the first
  time one of its games is saved, in seat order; `games` (`id` the key, `format`, `started_at`,
  `ended_at` indexed, `outcome`, `has_cpu`, `record`, the JSON) and `game_seats` (`game_id` and
  `seat` the key, `player_number`, null for a CPU's and indexed, `name`, `role`). `save` is one
  transaction, its own `BEGIN IMMEDIATE`, `COMMIT` and `ROLLBACK` on a connection left in autocommit
  (the driver's own transactions begin again after each commit, and one whose begin timed out ran
  its next save outside any), taking the write lock at its start: a number for each account that has
  none (looked up before one is made, as an ignored `INSERT OR IGNORE` still uses up an
  autoincrement number), then the game, with `GameRecord.toJson(numbers)` (format 2, `GameRecord.FORMAT`,
  in the spec's key order: format 1's with `botSkill`, the level's name or null, after `hasCpu`;
  each seat's `player` its number, never an account ID), and its seats; an ID already
  there rolls it all back and returns false, so a game is recorded once. `recordedIds` asks for many
  IDs in one query, `players()` gives them by number and `recordsJson()` by `ended_at`, then `id`.
  A record keeps the format it was saved in (the `format` column; the tables keep their columns):
  one saved before Phase 26B stays format 1, with no `botSkill`, and is served as stored.
  `GameRecorder` is the sink: `submit` only queues (unbounded: it never blocks, throws or touches
  the store), one daemon thread, `game-recorder`, saves and then runs `afterSave` (the route's
  `invalidate`), even when the game was there already (a retry of a save that wrote but reported a
  failure, say), and a record whose save fails is logged and waits in memory (`waitingCount`) until
  `retryWaiting` queues it again, once a call: it takes every waiting record off before it queues
  any, so one the thread fails again meanwhile waits for the next call (#95); `flush` tries every
  queued and waiting record once on the calling thread, and `stop` interrupts the thread and waits
  up to 10 s for a save under way.
  `SecretHitlerServer` keeps `recorder` and `stats`: `startRecording(store)` makes the route and the
  writer and sets the writer as `Lobby.recordSink` (`stopRecording` puts `DROPPING` back), and
  `main` calls `startUp(GameStore.open(DATABASE_PATH))` (recording, `loadDatabaseBackup`,
  `dropRecordedGames`, then the start-up sweep, in that order), runs `everyMinute()` on its timer
  (the lobby sweep, the session sweep, `retryWaiting`, then the backup if lobbies changed) and
  `onShutdown()` in its hook (the writer stopped and flushed, then the last lobby backup, so a game
  whose record is saved never comes back running, then a second flush for the records of games that
  ended meanwhile, which that backup no longer holds). `dropRecordedGames` is the spec's "a finished
  game never comes back": it reads each restored game's ID under its lobby's lock, asks the store
  once under none, and drops each game that has a record (`Lobby.dropGame`), logging "Dropped the
  game in lobby CODE: it has a record already." and marking the lobbies changed; a read that fails
  keeps every game, with an error. No database call runs under a lobby's lock. `StatsRoutes` answers
  `GET /api/stats/games` with no sign-in: `{"players": [{"number", "name"}], "games": [record…]}`,
  each name the account's now (`currentName`, through the account store; `Player N` for none) and
  the games oldest first. It reads the games before the players, so a save between the two reads
  never serves a player number the list lacks. It keeps the serialized body, its gzip and its `ETag`
  (the body's SHA-256 in hex, quoted, so a restart keeps it) until `invalidate`, after each saved
  record and each rename `renameAccount` saves; it rebuilds under its own lock from a version read
  before the database, so a change during a build leaves it stale. Every answer has `Cache-Control:
  no-cache` and `Vary: Accept-Encoding`; a matching `If-None-Match` (any entry, `W/` or not, or `*`)
  gets 304; a request whose `Accept-Encoding` names gzip, read as Javalin's own compressor reads it
  (a substring), gets the kept gzip with `Content-Encoding: gzip`, which that compressor then leaves
  alone; a database failure is 503 with `UNAVAILABLE` ("Stats are unavailable right now."), as is
  every request before recording starts. It never holds a Discord detail. Those are
  `GET /api/stats/discord`'s (Phase 28), for a player's page to show who a name is on Discord:
  `SecretHitlerServer.getStatsDiscord` hands it to `DiscordPlayers.answer(ctx)`, as
  `getStatsGames` hands its route to `StatsRoutes`. A signed-in request (`AuthRoutes.signedIn`,
  which renews the session and sets the cookie again; an account with no name yet, or a test
  account, counts) gets `{"players": [{"number", "id", "username", "avatarUrl",
  "defaultAvatarUrl"}…]}`, every numbered player (`GameStore.players()`) whose account ID is all
  digits, a Discord ID (so no test account), and who has a Discord username, by number; a
  signed-out one (no cookie, or one matching no live session) gets `DiscordPlayers.SIGNED_OUT`,
  `{"players":[]}`, a 200 so a signed-out page logs no failed request. Each row is `number` and a
  `DiscordAccount`'s four (#141 moved the rule there from `DiscordPlayers`): `defaultAvatarUrl` is
  Discord's default picture, `https://cdn.discordapp.com/embed/avatars/<(id >> 22) % 6>.png` (0 for
  an ID too long for 64 bits), the one rule for it, which the page falls back to; `avatarUrl` is
  `…/avatars/<id>/<hash>.png?size=64`, or the default with no stored hash or one that is not
  letters, digits and `_`. Built on every request and kept nowhere: every answer has
  `Cache-Control: no-store`, and `DiscordPlayers.unavailable` (503 with `UNAVAILABLE`) answers
  before recording starts (`startRecording` makes the `DiscordPlayers`, `stopRecording` drops it)
  and while a read fails, logged by `DiscordPlayers`. Its tests are `DiscordPlayersTest` and
  `DiscordPlayersRouteTest` (which also checks the cookie set again, and that `/api/stats/games`
  holds no Discord detail for a signed-in request). The contract fixture,
  `frontend/src/stats/fixtures/recorded-games.json`, is the response for 62 or more `CpuGames`
  recorded as if twelve accounts (Ada to Maximilianus, twelve characters) held the seats: ten
  finished at each size from 5 to 10, two cut off once round 5 begins, two CPU seats in every sixth,
  and more games only if an outcome is missing, made by `./gradlew recordedGamesFixture`
  (`RecordedGamesFixture`, in the test source set) and committed. It is format 2, its games with
  CPU seats labelled Easy, Normal and Hard in turn (`BotSkill.values()[(k / 6) % 3]`): labels
  only, as the accounts are, since `CpuGames` plays every seat Normal. The games cannot be seeded,
  so every run changes it; `RecordedGamesFixtureTest` checks it against `RecordFormat` (formats 1
  and 2: `FORMAT_1_KEYS`, `RECORD_KEYS`, format 2's, and `recordKeys(format)`, which throws for
  any other, and `BOT_SKILLS`, the levels written out) and replays every timeline. The tests: `GameRecordJsonTest`, `GameStoreTest`, `GameRecorderTest` (over
  `TestStore`, a store that can fail, hold its saves back and count its calls, and, through
  `GameRecorder`'s package-private constructor, which refuses a queue that is not empty and
  unbounded, a queue on which the thread tries each record `retryWaiting` queues and puts it back
  to wait before that call goes on),
  `RecordingServerTest` (no database call under a lobby's lock, a stuck database, the start-up
  order, a database down at start-up, the shutdown's flush), `StatsRoutesTest` and
  `DatabaseBackupTest`'s drops; `TestRecords` builds their records and `ServerLog.during` collects
  what the server logs (`during(source, run)`, what one class of it logs). `ServerTesting` passes `dropRecordedGames`, `startUp`, `everyMinute` and
  `onShutdown` on.
- `frontend/`: React 18 and TypeScript 5, built with Vite and tested with Vitest. The entry is
  `src/main.tsx`, with `index.html` at the `frontend/` root, whose description is one plain line
  and which has no preview image, so an invite link previews as that line (`linkPreview.test.ts`).
  `main.tsx` first moves GAMES' and PLAYERS' old addresses to their new ones in place
  (`followMovedStatsPath`: `/stats/games…` to `/games…` and `/stats/players…` to `/players…`, with
  the query and hash, by `history.replaceState`), then checks the path once (`isStatsPath`,
  `src/statsPath.ts`: `/stats`, `/games` or `/players`, or a path under one, by whole segments) and
  renders either `App`, after starting the sound gesture listener and the clips'
  preload, or the stats pages, `React.lazy`'s `src/stats/StatsApp` in `Suspense`, with neither.
  The stats are a chunk of their own: nothing outside `src/stats/` imports from it but that
  `import()`, and nothing in it imports `App`, the game, lobby or login pages or `SoundManager`
  (leaf modules such as `src/constants`, `src/header/SiteHeader`, `src/discord/`,
  `src/game/phoneLayout`, which `FilterBar` and `PinnedBar` read, and `src/pinned/` are fine), so
  the game's first
  download holds none of it
  (`npm run first-download` gives its gzipped size). The web fonts are the app's own (#99):
  `src/fonts.css`, which `App.tsx` imports, so the stats pages have them too, declares Germania
  One (400) and Montserrat (500 and 700, one variable file for both) from `src/assets/fonts/`,
  with `font-display: swap`: the woff2 files Google Fonts serves Chrome on Windows and Linux, one
  per alphabet, under Google's `unicode-range`s and in its order, each font's OFL beside them.
  Every browser gets the same bytes, so two loads draw a page alike once its fonts are in (Google
  Fonts had answered the phones with one of two Montserrat builds at random, whose widths differ
  by hundredths of a pixel a line: enough to move ACTIVITY's decision-times columns, and at the
  desktop's sizes where a name breaks).
  These builds keep their hinting: macOS draws every build alike, while Linux draws the unhinted
  ones Google gave macOS, iOS and Android, Germania One about 9% wider. `src/stats/` (issue
  #31; the interfaces file names who fills what): `record.ts` (the record's types, formats 1
  and 2, with `ROLES`, `SIDES`,
  `OUTCOMES` and `BOT_SKILLS` (`EASY`, `NORMAL`, `HARD`, the stats' own list, never one from the
  game's code, the lobby's included, so the stats chunk imports nothing from it) the lists
  their unions come from, `STATS_GAMES_PATH`,
  `EVENT_FIELDS`, each event type's keys in the spec's order, `parseStatsData`, which checks a
  response, format 1 (no `botSkill`) or 2 (`botSkill` null or one of `BOT_SKILLS`, a level exactly
  when `hasCpu`), returns it unchanged and throws `Unsupported game record format: N` for any other
  format or the path of the first malformed field, `botSkillOf`, a record's level (null without
  bots and for every format 1 record: the one way a page reads it), `sideOf` and `playerName`,
  `Player N` for a number with no player; it imports nothing, so the browser tests use it),
  `testRecords.ts` (`makeRecord`, still format 1 with no `botSkill` key, as every record stored
  before Phase 26B, `asFormatTwo(record, skill)`, a copy in format 2 that checks nothing,
  `makeSeats`, `makeData`, for tests only), `format.ts` (`outcomeLabel`, which starts with
  `sideWord`'s "Liberals" or "Fascists" for a finished game, `botsLabel(skill)`, "Easy bots",
  "Normal bots", "Hard bots", or "Bots" for no level, `formatDuration`, and `wholeMinutes`, the
  whole minutes it shows, which a column of lengths sorts by (#109), `plural`, and
  `formatLocalDate`,
  `formatLocalTime`, `formatLocalDateTime` and `localDayKey`, English whatever the locale, each in
  a time zone it is passed, `viewerTimeZone()` by default, so tests pass one and never set
  `process.env.TZ`), `PlayerName` (the one way a name shows, with `overflow-wrap: anywhere`,
  coloured by role through `stats-liberal`, `stats-fascist` and `stats-hitler`, underlined, which
  any stats page may use for a side's word through `roleClass`, and `data-player`: since Phase 22A
  a player's name is a `StatsLink`, `a.player-name.player-link`, to their page at `playerHref(n,
  location)`, `/players/<n>` with the address's stats filter (`filterSearch(parseFilter(…))`)
  from a tab, PLAYERS or a player page and none from GAMES or a game page, whose address holds
  GAMES' own; a CPU seat's name, and one with `link={false}` (a name inside a sentence or a
  headline: OVERVIEW's At a glance, RIVALS' headlines, ACTIVITY's fastest voter and slowest
  president, RECORDS' one-line records), is a plain `span.player-name`. A link looks as the plain
  name does (`font` and `color` inherited, or its role's colour), underlined only as Hitler's and
  on hover, with a `--selectionHover` outline on keyboard focus; in the stacked query a name in a
  table cell, the game page's seats, a GAMES row's seats or ENDINGS' seats of a game is an
  `inline-flex` box at least 44px both ways (`PlayerName.css`), which makes its row or line taller
  rather than reaching over a neighbour, and a name in a sentence (a round's lines on a game page,
  which Phase 16 leaves as links) stays inline. No name is ever inside another link,
  a button or a label; `nameLinks.test.tsx` checks that across every page, and that headlines
  stay plain, with the clock at `SAMPLE_NOW` for the sample's pages, as OVERVIEW's headlines
  read the last seven days), `routes.ts` (`TabId`, `TAB_IDS`, `StatsRoute`,
  `PageProps`, `parseRoute`, `routePath`: the tabs under `/stats`, GAMES at `/games` and a game at
  `/games/<id>`, PLAYERS at `/players` and a player at `/players/<n>`, since Phase 23; `navigate`, which pushes one history entry, none for the
  address the page is at, first saving the window's `scrollY` in the entry it leaves
  (`saveScrollPlace`, which writes `SCROLL_STATE_KEY` keeping the rest of the entry's state, and
  `savedScrollPlace`, which reads it, null for none), and scrolls to the top only for a new path
  unless `{ scroll: "none" }` (the stats page's section buttons, Phase 29C-B); `lastNavigation`,
  below, with `resetNavigationForTests`, which puts it back to the document's starting kind;
  `sectionId(tab)` and `sectionHeadingId(tab)`, the ids of a tab's section and its heading on the
  stats page (`stats-<tab>` and `stats-<tab>-heading`), which the browser tests use too; and
  `useLocation`, which follows `navigate` and the back and forward buttons; no router library),
  `StatsLink` (the one in-page link: an `<a href>` whose plain click navigates in place, while a
  modified or middle click (`isPlainClick`, which the section buttons share), or a link with a
  `target`, is the browser's; every other prop goes to the `<a>`),
  `api.ts` (`fetchStatsData`, which rejects a non-2xx status, a network error, a body that is not
  JSON and a response `parseStatsData` refuses; `useStatsData`, one shared request per page load,
  forgotten when it fails so the next mount asks again; `STATS_LOAD_ERROR`;
  `resetStatsDataForTests`), `discord.ts` (Phase 28: `STATS_DISCORD_PATH`, `DiscordPlayer`, a
  `DiscordAccount` (`src/discord/`, below) with its `number`, `parseDiscordPlayers`, which throws
  naming the first bad field, and `useDiscordPlayer(number)`, a player's account or null,
  from one shared request per page load, on `api.ts`' pattern, first asked for by a player's page;
  a network error, a non-2xx status, a body that is not JSON or a malformed one warns once, gives
  null and is forgotten, so the next player shown asks again (a link from one player's page to
  another keeps the page mounted, so the hook asks again for a new `number` until the list has
  come), and the page never waits for it; `resetDiscordPlayersForTests`), `StatsApp` (the pinned
  top, then `main.stats-main`: `Loading the games…`
  while they come, `STATS_LOAD_ERROR` if they cannot, else the route's page, or for an address that
  names nothing "This page was not found." with Go to the stats, at once; `document.title` is
  `<Page> · Secret Hitler Online`; no later phase edits it; the pinned top, `div.stats-top`, is
  the site header and under it `div.stats-bar-slot`, below), `StatsHeader` (the site header,
  `src/header/SiteHeader`, which the login page shares, with STATS, GAMES and PLAYERS as
  `StatsLink`s and the route's place marked: a tab under STATS, a game under GAMES, a player under
  PLAYERS, nothing on a page that was not found) and `StatsApp.css`
  (`.stats-screen`, left-aligned, `.stats-main`, at most 1100px wide, `.stats-card` and
  `.stats-card-title`, the game's card look, and `.stats-link`, a 44px target in the stacked
  query, and `.stats-top`, below); PLAYERS and a player's page are `players/` (Phase 22B,
  below). App.css still styles the stats pages' `header`, `a`, `p`, `h2` and `div`, and the stats
  CSS sets what it needs over it (the tabs' sub-headings by their classes, each stating its
  font, weight, style, size, line height and margin, since Phase 29C-A, so a heading looks alike
  as an `h2` or an `h3`, where App.css's `h2` rule does not reach). The stats pages' pinned top
  (#140, Phase 29A): `.stats-top`,
  sticky at the window's top at z-index 30 (the site header inside it `position: relative; top:
  auto` at z-index 1, so it is not sticky itself and stands over the bar sliding under it), whose
  height is
  `--pinned-top` (`usePinnedTop`, below), holds the header and the slot a page's bar is drawn in,
  `div.stats-bar-slot`, empty and no taller than nothing on a page with no bar. It takes no
  presses (`pointer-events: none`) but for the header and the bar, so the room a slid-away bar
  leaves, which its slot keeps, takes no press meant for the page. `PinnedBar.tsx` (with
  `PinnedBar.css`): `PinnedSlotContext`, the slot (`StatsApp` provides it, a callback ref into
  state), and `PinnedBar` (`children`, `keepShown`, `className`), which portals `div.pinned-bar`
  (the band: as wide as the window, `--backgroundDark`, shadow `0 4px 8px rgba(0, 0, 0, 0.3)`,
  none while `is-hidden`) holding `div.pinned-bar-inner` (the column, `.stats-main`'s: at most
  1100px, 16px in, 8px in the phone-only query) into the slot once it exists, and nothing without
  one; so the page keeps the bar's state, and the slot holds only the page on screen's. On phones
  (`usePhoneLayout()`) it slides away under the header (`useSlideAway`, below: `is-hidden`,
  `translateY(-100%)` over 200 ms, none with reduced motion), and is shown while `keepShown`, while
  a text field in it or an element matching `:focus-visible` has the focus (`focusin` and
  `focusout`: a tap on the switch, which focuses it without `:focus-visible` on Android, does not
  keep it), and through a scroll its contents ask for with `usePinnedBar().hold` (a no-op outside
  a bar). In the phone-only query the band is at most `calc(100dvh - var(--page-header-height))`
  tall and scrolls inside itself (`overflow-x: hidden; overflow-y: auto; overscroll-behavior:
  contain`); desktop and tall windows leave its overflow alone, so a panel can hang below it.
  `.stats-screen .pinned-bar .filter-bar` takes off `FilterBar.css`'s own box inside the band.
  GAMES' filter, PLAYERS' search box and switch, a player page's switch and the stats page's
  filter and section buttons are its bars (below);
  `testPinnedSlot.tsx`'s `renderWithSlot(ui)`, test only, renders `ui` under a slot as `StatsApp`
  does.
  `rounds.ts` (Phase 16) turns a record into rounds, `rounds(record)`, which the game page draws
  and every stat phase reads instead of the raw events: one `Round` per round number in the
  timeline, ascending, an `endTerm`, a pause or a resume in its term and a chaos `enact` in the
  round of the failed election or accepted veto that caused it, and a finished record's round of
  only `end`, `restored`, `disconnect` and `reconnect` left out. A round with no recorded
  nomination takes its president from `SecretHitlerGame.endPresidentialTerm`'s rotation after the
  round before (a special election's target, the turn back to the first living seat after its
  caller, else the first living seat after its president), and the first round of a record that
  starts late from its president's first move, or is left out with none. `blame` is the president
  who discarded the one Liberal of their hand, when a chancellor enacted a Fascist from a hand with
  a Liberal, else that chancellor. Each decision time (`ms`, `Vote.ms`) runs from the event that
  asked for the decision to the one that made it, a nomination from the last END TERM or restart
  before it (in a complete record, the game's start without either), and is null for a CPU
  decider, a missing event or a `restored` event between the two; `formatDecisionTime` shows one
  in whole seconds (`8 s`, `1 min 05 s`). `rounds` reads only the record and never throws on a
  format-1 one. `game/sampleGames.ts` is test support: `ev.<type>(r, t, …)`, one builder per event
  type with its fields in the spec's order and cards as a string (later phases' tests use it),
  `fiveSeatGame`, and `SHOWCASE_PLAYERS` and `showcaseGame()`, a seven-seat game holding every
  kind of round, for the pull request's screenshots. The game page, `game/GamePage` (Phase 16):
  the record whose `id` is exactly the address's (else "This game was not found." and All games);
  `GameHeader`, a card with the result, its first word in the winners' colour, the start, length,
  rounds and final board, then for a game with bots whose record keeps their level its
  `botsLabel` (`… · board 5 L, 2 F · Hard bots`; nothing for a format 1 record), since Phase 22A the game's Elo change when it counted under the default
  filter (`Elo: Liberals +16 · Fascists −16`, `p.game-elo`, from `game/gameElo.ts`: `defaultElo(data)`,
  `replayElo` over `countedGames(data.games, DEFAULT_FILTER)` once per records in a `WeakMap`, and
  `gameEloChange(data, id)`, null for a CPU, unfinished or unknown game, whatever the tabs' filter),
  and the seats in turn order with their roles, Hitler's marked: "Seats in order:" naming an
  `ol.game-seats`, one `li` a seat, read as one dotted line on desktop and, in the stacked query,
  a wrapping list of rows at least 44px tall that each name's link fills; "The
  first rounds of this game were not recorded." for a `complete: false` record; an
  `ol.game-rounds` of `RoundBlock`s, each a card edged in the colour of the policy it enacted (grey
  for none) with a line per part of the round (the nomination and result, the votes by name, the
  tracker or chaos, the president's cards, the chancellor's cards, veto and choice, blame, the
  power, and the term's end, pauses, dropped connections and reshuffle), policies as tiles
  (`role="img"`, Liberal or Fascist) and each decision's time after it; and "Unfinished: the lobby
  closed" at the end of an unfinished game. A round with no nominee says "<P> had yet to nominate"
  when nothing came after the nomination, and "<P>'s nomination" before a result it has.
  `game/text.tsx` holds what the header and the rounds share: `joined` (a line's clauses or a
  list's names), `ROLE_WORDS`, `CARD_WORDS` and `RoleWord` (a role's word in its colour).
  The stats engine (Phase 17A), which every tab
  reads: `counting.ts` (the counting rules: `StatsFilter`, kept in the address as
  `?players=1,3,4&cpu=1`, numbers ascending with plain commas, no `players` for every player and
  `?players=` for none, and only `cpu=1` counting CPU games; `parseFilter` drops a token that is not
  a positive whole number and keeps a number no player has, which matches no seat; `filterSearch`,
  `DEFAULT_FILTER`, frozen, and `togglePlayer`, back to every player when the last chip comes back
  on; `countedGames`, the finished games with no CPU seat unless `cpu` and every human seat a player
  that is on, in `compareByEnd`'s order (`endedAt`, then `id`), which Elo replays in too; `nameOf`,
  a name or `Player N`; `MIN_GAMES` and `MIN_CHANCES`, both 5, and `rate`, null
  below its minimum; `rankRows`, competition ranks (1, 2, 2, 4), ties by count, then
  `compareNames` (English, ignoring case), then number, and rows below the minimum unranked at the
  bottom by count; `humanSeats`, `seatWon`, `sessions`, a new one where a game starts 3 h or more
  after the latest end so far, and `localDaysBetween(from, to, timeZone?)`, the days between two
  `localDayKey`s, so a span across a clock change counts whole days), `elo.ts` (`replayElo` over
  the counted games in order, from 1500: each side is the mean of its seats, a CPU seat counting
  1500 and never rated; `handicap`, added to the Fascists, from the earlier games of the same size
  pulled towards a half by five games each way; `expectedLiberal` and `eloChange`, K 32; ratings
  unrounded, `peak` the highest after a game, `provisional` under 5 games, `history` a point per
  game with every rated player's rating, and `games` each game's expected score, handicap and
  change), `useStats.ts` (`buildStats(data, filter)`, and `useStats()`, null until the records
  come, with the filter from `useLocation().search`: one `StatsContext` per records and filter
  however the address spells it, the last 8 filters kept per set of records), `numbers.ts`
  (`formatPercent`, and `wholePercent`, the whole percent it shows, which a percent column sorts
  by; `formatSigned` with U+2212 and `0` for anything that rounds to zero, and `wholeSigned`, the
  whole number it shows (0, never −0, for anything that rounds to zero), which a column of changes
  sorts by; `formatRating`, and `wholeRating`, the whole number it shows, which an Elo column sorts by;
  `formatDays`; and, each beside the format it mirrors so a column sorts by what its cells show
  (#109), `countFigure`, a count itself, `percentFigure`, a share that may be missing as its whole
  percent, null for none (Phase 27B: `tabs/cellText.ts`' `rateText` shows the same share through
  `formatPercent`, and both go through `wholePercent`, so a cell's text and its figure come from
  one rule), and `rateFigure`, a `Rate`'s `percentFigure`, null for one with
  no value; counts are `format.ts`'s `plural`), `StatCard` (a `section.stats-card`
  region named by its title, `.stats-card-title`, the definition, then the stat, or for `empty`
  `NO_GAMES`, "No games yet with these players.", or `empty`'s own line; the title's level is
  `TitleLevelContext`'s (Phase 29C-A: a `TitleLevel`, `3 | 4`, 3 unless a page provides 4, as the
  one stats page does since Phase 29C-B, so a player's page and PLAYERS keep `h3`), and its class states its whole
  look, whatever its element; `headingTag(level)`, `h4` at 4, `h3` at 3 and `h2` below, the one
  rule from a level to its element, which `StatGroup` shares; under the stats page's search
  (Phase 29D, `useTitleMatch`) it is `hidden` when its title does not match, and the part that
  matched is a `mark.stat-search-mark`, orange `#f08a5d` under `--backgroundDark` text, the
  heading's text, and so the card's name, the title either way), `StatGroup` (Phase 29C-A,
  `StatGroup.tsx`: a tab's sub-heading and the cards under it in one `section`, a region named by
  its `heading` (`aria-labelledby`) or, with `label` and no heading, by `aria-label`, as
  OVERVIEW's "At a glance" is; its heading one level above its cards' titles, `h2` over `h3`
  titles and `h3` over `h4`; `className` on the `section` and `headingClassName` on the heading,
  whose class gives it its look at either level; each tab with headings fixes its two classes once
  in a local `Section`, and `testGroups.ts`'s `cardTitlesIn(name)`, test only, lists the titles of
  a group's cards; its cards report to a registry of its own (Phase 29D, `MatchScope`) as well as
  to the section's, so under a search it is `hidden`, its heading with it, when none matches),
  `statSearch.ts` (Phase 29D, pure: `normalizeQuery`, a query trimmed; `hasWildcard`; and
  `matchTitle(title, query)`, harborstats' rule, ignoring case: a blank query matches with nothing
  to mark (`{ start: 0, end: 0 }`), a query without `*` or `?` the first place it occurs in the
  title, else null, and one with either the whole title, `*` any run of characters and `?` any
  one, every other character itself, marking the whole title), `statMatches.tsx` (Phase 29D, what the
  search tells the cards and what they tell back, drawing nothing, so a card's page loads no box:
  `StatQueryContext`, the normalized query, `""` outside the stats page, so a player's page and
  PLAYERS hide and mark nothing; `createMatchRegistry()`, a section's or a group's count of its
  cards that match (`set` and `remove` silent when nothing changes, and `snapshot()` the same
  `{ matches, cards }` until a change, as `useSyncExternalStore` needs), `useMatchCount`,
  `MatchRegistryContext`, the chain of registries a card is inside, and `MatchScope`, which adds
  one to it; `useTitleMatch(title)`, a card's match, reported to every registry of its chain in a
  layout effect, keyed by `useId`, and taken back on unmount; and `useHiddenBySearch(registry)`,
  the one rule by which a group or a section hides, a search with none of its cards matching),
  `StatSearchBox.tsx` (Phase 29D, with `StatSearchBox.css`; not `StatSearch.tsx`, which macOS's
  case-blind file system would resolve for `./statSearch`: the box, `div.stat-search`: Lucide's `Search`, an `input type="search"` named and
  placeholdered "Search stats" (`enterKeyHint="search"`, no autocomplete or spellcheck), whose
  Escape empties it (and stops there, `preventDefault`, so the Players panel stays open), and
  while it holds text `button.stat-search-clear`, "Clear search" (Lucide's `X`, no face of its own),
  which empties it and puts the focus back; the browser's own clear button hidden; PLAYERS' search
  look, its text 16px and the field and the clear button 44px targets in the stacked query),
  `sorting.ts` (#109, Phase 27A: the rules
  every sortable stats table shares, pure, importing only `compareNames`: `SortDirection`,
  `SortValue` (a number, a string compared as `compareNames` does, or null for a missing value,
  shown "—"), `SortColumn` (its `key`, the direction a first press sorts in, `first`, and `value`,
  the figure a row's cell shows), `TableSort`, the frozen `NAME_ORDER` (`name`, A to Z) and
  `RANK_ORDER` (`rank`, 1 first), `nextSort` (a press on the sorted head turns it round, on another
  sorts by its column in its first direction), `columnFor(columns, key)` (the one lookup of a
  column by its key, which throws `No column "<key>"` for a key none has; `sortRows` and
  `useTableSort`'s press both find their column with it) and `sortRows`, a stable sort into a new
  array: a missing value goes below every value whichever way it runs, ties, the missing values
  too, keep the order the rows came in (each table passes its own order), and a column it does
  not have throws), `SortHead.tsx` and `SortHead.css` (the heads: `HeadColumn`, a `SortColumn` with its
  `label`, `className`, `end` (its values stand at the right: the arrow before the words) and
  `name` (the `aria-label` of its button and its `th`); `SortHead`, a `th scope="col"` holding a
  `button.stats-sort` with Lucide's `ArrowUpDown`, dimmed, until it sorts the table, then `ArrowUp`
  or `ArrowDown`, and `aria-sort` on the sorted head only; `SortHeadRow`, a `thead` of them;
  `useTableSort(rows, columns, opening)`, the sort kept in the table's own state (never the
  address, nor stored) and the rows in its order, keeping its column and direction when a filter
  brings new rows; `rankColumn`, `#`, named Rank, 1 first, a row with no rank missing;
  `playerColumn`, A to Z; `numberColumn(key, label, value, className)`, a column of numbers, its
  values at the right (`end`) and most first, which the ranked tables' value and count columns
  are (INVESTIGATIONS' value column overrides `end` to false, its text standing at the left, and
  still sorts most first), as are the power ranking's Elo, Last and Games, the Wins of
  `periodColumns`, which serves both the best week's and the best month's table, and the players
  of the month's Wins (PLAYERS'
  columns are not: their sorts are `playersOrder.ts`' and their looks `HEADS`'); and
  `.stats-sort`, which PLAYERS'
  `.players-sort` became, undoing App.css's button look under `.stats-screen thead`: the head's
  own size and weight, the sorted head and a hovered one in `--headerTextColor` (but a split
  table's side and role heads, which keep their colours), a focus outline, words that never wrap, and a 44px target wherever the stacked query matches, an `end` head's
  content at its right),
  `RankedTable` (a head row of `#`, Player, the card's `valueHead` and, with `countHead`, the
  count's, each sorting by its column, the value by `sortValue`, the number a ranked row's shown
  value says (`numbers.ts`' `countFigure`, `rateFigure` or `wholePercent`), an unranked row's
  value missing; it takes its rows in `rankRows`' order and opens in it (`RANK_ORDER`, `#`
  marked), which ties keep under any other sort, and a row keeps its rank under every sort; then
  rank, `PlayerName`, the value or "—" below the minimum, and with
  `countHead` the count as a bare number on every row; `valueEnd={false}` for INVESTIGATIONS'
  left-standing value; `RankedHeads`, the head props that travel together (`valueHead`,
  `sortValue`, `countHead` and `countWords`), which a card's helper takes as one object
  (ROLES & CARDS' `ranked`, VOTES & POWERS' `rateTable`) and `RankedTable` takes flat among its
  props; three columns, four with a count, that fit 320px, rows 44px tall and heads 44px
  targets in the stacked query; the power ranking's head look, `.ranked-table thead th`, which
  never reaches Trophy holders' row heads; each card's head words as Phase 27A's plan, Task 4,
  lists them. The 18 cards with a count column are those whose rows could show a count before
  issue #109: OVERVIEW's Win rate, ACTIVITY's Participation, END TERM countdown and Dropped
  connections, ROLES & CARDS' three Win rate as … cards, Role luck, First president, Liberal
  accuracy and Deep cover, and VOTES & POWERS' seven rate cards. Wherever the stacked query
  matches, phones and tall windows alike (`RankedTable.css`'s one stacked-query block, which also
  makes the rows 44px tall), a count column's head and cells are hidden and
  `span.ranked-count-under` shows the count under the name ("12 games"), as PLAYERS' Last played
  does on phones, so sorting by the count is for wide windows only: the spec says phones only,
  and the user chose the whole stacked query once four count cards were seen running past their
  cards in tall windows. The line says each card's count in the nouns it had before #109: the
  head's own (`countNouns`), unless the card gives `countWords`, as LIBERAL FINDS and CHECKING A
  TEAMMATE do ("Checks", "3 investigations") and SPECIAL ELECTION PICKS does ("Elections", "3
  special elections")), `ScrollRegion` (a focusable region that scrolls sideways inside its card,
  named "<card title> table"; `ScrollRegion.css` draws the focus ring of a table's first head,
  which sits at the region's left edge with no padding, inside its button (`outline-offset:
  -2px`), where the region, and a split table's held column, would clip it: the power ranking's
  `#` too), `SplitTable` (players down, roles or sides across, in a `ScrollRegion`; its heads a
  `SortHeadRow` (#109, Phase 27B): Player (`playerColumn`, A to Z) and each column (a
  `numberColumn`: `end`, most first, by its cells' `value`), opening at `NAME_ORDER` with Player
  marked; it takes its rows in
  any order and puts them in name order first, which ties keep under any sort, and a column keyed
  `name`, Player's key, throws; a side's or role's head keeps its colour, sorted, hovered or not,
  drawn on its button (`SplitTable.css`' rules outrank `SortHead.css`'s white, and the `th` has no
  colour of its own), and Hitler's keeps its underline, the button's own, since a `th`'s would not
  reach an inline-flex button; so that each table fits wherever it did before its heads sorted,
  the Player head has no right padding at any size (the next head's left padding keeps them
  apart), and where the stacked query matches the other heads take 3px a side and every head's
  button, the Player head's too, a 1px gap beside its arrow, on phones (the phone-only query) the
  other heads 2px a side and the cells 5px, and every head's focus ring is drawn inside its button,
  as the first's is, so the held first column, which paints over what lies under it, the region's
  edge and the next head leave it whole; a sticky name column capped at 9em in which a long name wraps whole
  (never cut short) with the full name as its title; each cell, a `SplitCell`, its `text`, then
  its `count`, a 0 too, never sorted by, and its `value`, the figure its text shows (the one it
  leads with: "2 of 5" is 2, "2 L · 3 F" is 2), null exactly when the text is "—", which every
  caller gives; `rateCell(rate, count)`, a rate's cell (its `rateCellText` and its `rateFigure`,
  with `count` beside it, its chances unless given), and `countCell(n)`, a count's (the number and
  its `countFigure`, nothing beside it), the cells ROLES & CARDS' and VOTES & POWERS' tables share,
  which no caller writes out again; a cell the row lacks shows "—" and is missing, below every value either way; rows
  44px in the stacked query; `testSplitTables.ts`'s `dashesBeforeFigures(container)`, test only,
  presses every split head but Player both ways and lists each "—" above a figure, which ROLES &
  CARDS', VOTES & POWERS' and ACTIVITY's tests run on their pages, so a `value` that does not
  match its text shows),
  `charts/` (`LineChart`, the rating history of OVERVIEW and a player's page (#144, in
  `LineChart.css`), made for ratings (`formatRating` writes each): ratings over games, a line per
  series dashed where a point says so, `SERIES_COLORS`, `lineChartGeometry` (with `baseline`, a y
  the y axis always reaches, and `days`, `DAY_ROOM`'s row under the plot; `xs`, every x of any
  line, the games the crosshair stops at) and `describeLines`; the image is `height` tall (236px
  by default), or taller where a tooltip of a row per line would not fit under the plot's top
  (`lineChartHeight`, from `TOOLTIP_ROW_PX` and `TOOLTIP_CHROME_PX`: 276px for ten lines, and the
  same whichever lines are hidden); a hover (mouse or pen) or a tap puts a crosshair,
  `.chart-crosshair`, a dashed line, on the nearest game by x alone, with a dot (`.chart-marker`)
  on every shown line there, and its tooltip (`.line-chart-tooltip`, `aria-hidden`) names the game
  (`title(x)`) over a row per shown line with a point there, its swatch, name and `formatRating`,
  highest first by the rating shown (`wholeRating`), then `compareNames`, each row on one line
  (its parts never wrap or shrink, `LineChart.css`); it stands beside the crosshair, `TOOLTIP_GAP`
  from it, so it covers none of its dots: on its right where it fits whole (charts.css' 240px),
  else on its left, else on the roomier side as wide as the room there (its title wrapping more)
  where that still holds its widest row (measured before the browser paints), and where neither
  side has that room (a narrow chart, near its middle) it slides with the crosshair's share of the
  plot instead; from the plot's top, it moves up as far as it must to end inside the image, so it
  never leaves the chart; the line nearest the pointer at that game, within `STAND_OUT_PX` (20px),
  stands out: drawn last, its dot larger and its row bold, the others at `FADED` (0.25); away from
  every line none does. `ChartFrame`'s `touchDrag` lets a touch's moves slide the crosshair (a
  vertical drag still scrolls, pan-y), a press outside the chart and its legend or a mouse leaving
  clears it, and the box (`ChartFocus`) takes the keys: ← and → a game, Home and End the first and
  last (`stepTo`, each key clearing which line stood out), its status line the game and every
  row's rating; Escape, on the box or a legend button, clears it, and so does the focus going from
  the chart or its legend to another part of the page (the chart's whole box, `.line-chart`,
  listens). `baseline` draws `.chart-baseline` dashed at that rating, and `day(x)` the days under
  the plot, `dayLabels`: the first, middle and last games that have one (null for the player
  page's start), each anchored inside the plot, the middle left out where it would run into
  another. The legend (`legend={false}` for none) is a `ul` "<label> legend" of buttons A to Z,
  `aria-pressed` while the line shows: a press hides the line or brings it back (the chart's own
  state, never the address, so a reload shows every line; the axes stay as they were and no
  number changes), a hidden one's name crossed out and dimmed; hovering a shown name, or focusing
  it from the keyboard (`:focus-visible`, so a click's or a tap's focus leaves no line standing
  out once the pointer has gone), makes its line stand out; 44px targets in the stacked query;
  `StackedBarChart`, parts bottom-up with its own legend, the hovered part outlined,
  `stackedBarGeometry`, `describeBars`, and its labels thinned by Phase 21A's
  `charts/labelStep.ts` when they would overlap (every few bars; the tooltip and the description
  still name every bar); both hand-written SVG sized from their box by `useChartWidth`, inside
  `chartParts.tsx`'s `ChartFrame`: an image described in words, the legend, `touch-action: pan-y`,
  and the nearest point's or part's details on a hover, a pen or a tap in `.chart-tooltip`, as
  wide as its text and sliding with the point's share of the plot, so it never leaves the chart
  (`legend` and `tooltip` are optional: the line chart draws its own and passes neither);
  `chartParts.tsx` also has `YAxis`, `nearest` and `px`; `axis.ts`'s `niceTicks`; `charts.css`;
  Phase 21's charts share them all),
  `FilterBar` (Phase 29B, #140: the Players dropdown, `button.filter-summary` with
  `aria-expanded`, whose panel, `.filter-panel` with `hidden` while closed, holds a chip per
  player by name, `aria-pressed`, under "Players"; and the switch "Include games with Bots", the
  user's word for games with CPU players; all in the lobby's grey, `greyButtons.css`'s
  `.stats-grey`, which the tabs share; controlled, so the address is the filter's only copy. On
  desktop and in tall windows the button reads `playersSummary`'s "Players: 7 of 10" with the
  switch beside it on one row however many play, and the panel drops over the page from under the
  button (`PANEL_GAP`, 6px, its inline `top`), as wide as its chips on one line but no wider than
  from the button's left to the page's column's right, and no taller than the room below it less
  `PANEL_MARGIN` (8px), scrolling inside itself (`panelLimits(button, columnRight, viewHeight)`,
  a `PanelLimits`, measured before it is drawn and on every resize and scroll); in the phone-only
  query (`usePhoneLayout`) the button is `filterSummary`'s one line, "Players: 7 of 8 · Bots
  off", and the panel opens below it in the flow, with the switch inside it after the chips. A
  chip, the switch and a new address keep the panel open; the button, Escape anywhere (which puts
  the focus on the button; not an Escape something else took first with `preventDefault`, such as
  a chart clearing its details), a click outside the bar and the keyboard's focus moving to
  something outside the bar (which the desktop panel may lie over) close it, never a finger that
  lands outside to scroll, nor a blur with nothing new focused (Safari's press on a chip takes no
  focus); `onOpenChange` hears each change, and a bar that goes while open says it closed.
  `src/game/testPhoneLayout.ts`' `fakeLayout(phone)` and `clearFakeLayout` stub the phone-only
  query for its tests, the roster's and `PinnedBar`'s. `showPlayers={false}` shows the switch alone, as before
  the dropdown, after `beforeSwitch` when it is given, which only PLAYERS fills,
  `.has-before-switch`: one line where both fit, their tops in line), `SectionNav` (Phase 29C-B,
  with `SectionNav.css`: a `nav` "Stats sections" of seven `StatsLink`s in the button look, each to
  its section's address carrying the filter, so a modified or middle click opens it in a new tab;
  the lit one, the section on screen, orange and `aria-current="location"`, the others grey, and
  the row (never the page) scrolls to show the lit one, again once the web fonts load; it wraps on
  desktop and in tall windows and scrolls sideways in one row on phones, 44px targets in the
  stacked query. A plain press is the page's `onPress`, after `usePinnedBar().hold`, held again at
  each move of the scroll it makes until `pressScroll.ts`' `followPressScroll(onScroll, onEnd)`
  says the scroll has ended, and then the page's `onPressEnd`: at `scrollend` where the browser
  sends it (then `onEnd` after `PRESS_SCROLL_WAIT_MS`, 1 s, with no move), else once the page has
  been still for `HOLD_QUIET_MS`; its listeners capture, so they run before the page's own, and
  hear only the window's own scroll (an element's, such as the row's sideways one on phones,
  neither moves nor ends it), and it returns a stop that ends it quietly, which a newer press and
  an unmount call. `litSection(tops, pinnedTop, atEnd)` is the lit rule: of the shown
  sections, in order, the last whose top has reached the pinned top's bottom edge, with 1px to
  spare, the first when none has, and the last once the page is scrolled to its end, so a short
  last section can be lit; OVERVIEW when none is shown. While the stats are searched the page
  hands it `counts` (Phase 29D), and each button ends with its section's count in a pill,
  `span.section-count`, `aria-hidden`, its name (`aria-label`) saying it in words ("ROLES & CARDS 1
  match", "… 3 matches", "… no matches"); a button at 0 is greyed (`opacity: 0.5`, never orange or
  `aria-current`, its press look undone), `aria-disabled`, and every click on it, Enter, a modified
  or a middle click, is stopped) and `tabs/` (`tabs/tabs.ts`'s `TABS`, the
  seven tabs in order with their labels, OVERVIEW to RECORDS, which the section buttons show,
  each a file of its own, `OverviewTab` to `RecordsTab`, every one filled, and (Phase 29C-A) each
  one's `heading`, its name in words as a section of the one stats page: "Overview", "Roles &
  cards", "Votes & powers", "Rivals", "Endings", "Activity", "Records"). The stats page (#140,
  Phase 29C-B), `/stats` and `/stats/<tab>` alike, is `StatsPage` (with `StatsPage.css`): every
  tab as a section of one page in `TABS`' order (`StatsSection`, memoized on its tab, the stats and
  its registry, so a press, an open panel or a keystroke draws no tab; it hands its tab, as
  `children`, to `SectionFrame`, which reads the query and the section's count, so a keystroke
  draws the frame again with the element React leaves alone: `section#stats-<id>.stats-section`
  named by its `h2`,
  `#stats-<id>-heading.stats-section-heading` (`sectionId`, `sectionHeadingId`), its `heading` in
  Germania One at 32px, 28px on phones), under a `PinnedBar` (`keepShown` while the Players panel is open) of the filter
  (`FilterBar`) and the search box (Phase 29D, `StatSearchBox`, after it in `.stats-bar-row`: at
  the row's right end, `flex: 1 1 12em` up to 24em, a line of its own where 12em is not left, and
  on phones a line of its own across the bar) over the section buttons. The headings nest: the sections'
  `h2`, each tab's groups `h3` and, through `TitleLevelContext` at 4, the card titles `h4`. A
  filter change goes to the address (`navigate`) and stays on the path; the sections read the
  stats through `useDeferredValue`, so a chip redraws the bar at once and the sections after,
  `div.stats-sections` carrying `aria-busy` while they lag. A press of a section's button lights
  it at once and keeps it lit until its scroll ends (`pressScrolling`, until `onPressEnd`), pushes its address with
  `navigate(…, { scroll: "none" })` and scrolls its heading to just under the bar (OVERVIEW to the
  top), smoothly unless the reader asks for less motion; otherwise the lit button follows the page
  (`litSection`, once a frame on a scroll or a resize, and after each draw). The page scrolls
  itself only once the sections are drawn with the stats and two frames have let the charts
  measure, and only on mount and on back or forward (`routes.ts`' `lastNavigation()`, `"load"`,
  `"push"` or `"pop"`, a document brought back by back or forward from another one starting at
  `"pop"`): a load or a link lands a section's address at its heading (`/stats` stays where the
  browser puts it), and back or forward, to another section or another filter, at the place the
  entry was left at, `SCROLL_STATE_KEY` (`statsScrollY`) in its state, which `navigate` writes in
  the entry it leaves and the page keeps fresh (`useFreshPlace`: `HOLD_QUIET_MS` after the
  reader's last move, and on `pagehide`, forgetting a write still waiting when back or forward
  comes first); a pop with no place to another section lands at its
  heading, but one to OVERVIEW, or to another filter of the same section, scrolls nothing. When the web fonts come it lands
  again, unless the reader has moved the page since (a wheel, a touch move, a key or a press). A
  chip scrolls nothing: the browser's scroll anchoring keeps the reader's place. The search (#140,
  Phase 29D) narrows the page to the cards whose title matches (`StatQueryContext`, the typed
  query normalized): a card, group or section with no match is `hidden` (`StatsPage.css` makes
  `hidden` win over the tabs' own `display` inside `.stats-sections`, and hides ACTIVITY's and
  RECORDS' grid cells holding a hidden card, `:has()`), each section counts its matches in a
  registry of its own (seven, made once), which its button shows while there is a query, and the
  lit rule reads only the shown sections, so a hidden one is never lit. With no match anywhere
  `p.stats-no-match` says "No stats match “<query>”." before the sections, and a hidden
  `div.stats-search-status` (`role="status"`) says "N stats match" ("1 stat matches") while there
  is a query. The query is the page's state, never the address: a filter change, a press and back
  and forward keep it, and a reload or another page forgets it. Each change to another non-blank
  query scrolls `.stats-sections`' top just under the bar at once, ending any landing still to
  come; clearing it brings the card that was first under the bar (`firstCardUnderBar`) back
  there. Each entry keeps, beside its place, the query it was left under (`QUERY_STATE_KEY`,
  `statsQuery`, written after each query change and each change of address, the rest of the state
  kept, and a browser's limit on such writes ignored), and back or forward restores an entry's
  place only under that query; under another it lands as a load does: a section's address at its
  heading, `/stats` at the sections' top under a query, else nowhere (so back from a player's or
  a game's page left under a search, which that page forgot, lands at the section's heading, not
  at the card). A section the search now hides has no heading to land at: the page lands at the
  sections' top (`goTo`).
  `statsPage.speed.test.ts` holds the seven sections' modules, which all run on the first load,
  under a second together at 1,000 games (`timeOnThread`).
  `testGames.ts` holds test builders the browser tests may import too (`ROLES` per seat count,
  `seatsOf`, `game`, `match`, and `generateData`, seeded). The stats tests hold on a busy machine
  (#101): `testTiming.ts`'s `timeOnThread(run)`, test only, gives what `run` returns and the
  milliseconds of its thread's CPU time (`process.threadCpuUsage`, from Node 22.19 and 23.9;
  `hasThreadClock`, which `testTiming.test.ts` requires on those versions; the wall clock on an
  older Node), by which the five 1,000-game speed checks (in `overview`'s, `cards`', `powers`' and
  `records`' tests) hold the spec's "well under a second" to under 1,000 ms, so the time a worker
  waits for a core is not counted; a test that opens stats pages over the contract fixture opens
  one a test, as `nameLinks.test.tsx` does, so it stays far inside Vitest's 5 s default and one
  that runs out draws no later page over the next test's; and `player.test.ts`'s power-ranking
  test, which runs `computePlayer` for every ranked player, takes a 20 s timeout of its own.
  OVERVIEW (`/stats`, Phase 17B): `overview.ts`'s `computeOverview(stats, now, timeZone?)`, a
  pure function of the context, `now` and a time zone (the viewer's by default), over the counted
  games in one pass of each player's results: days since the last counted game ended
  (`localDaysBetween`, never below 0), the last game, the win streak's leaders (current wins in a
  row above 0, their last counted game started at most `RECENT_MS`, 7 days, before `now`), the hot
  hand's (5 or more counted games, at least 3 wins in the last 5, and played within 7 days; the
  most such wins), both with every tied player, by more counted games, then name, then number;
  the player of the month; the power ranking (`PowerRow`s: settled players ranked on rounded
  ratings, then the provisional ones unranked by rating); the rating history (a `RatingLine` per
  player from their first counted game, a point per counted game, the rating carried flat for a
  game they missed, `provisional` while they have under 5 games after it); the
  headline rows (games, wins, win rate from 5 games, current and longest win streak, each player's
  games their count) and the side's wins; and the ten latest counted games, newest first. It also
  exports what RECORDS (Phase 21B) shares: `winStreaks(counted)` (each player's `PlayerStreaks`:
  games, `current` wins in a row, 0 or more, and the longest win and losing `StreakRun`s, a tie to
  the later run) and `playerOfTheMonth(counted, now, timeZone?)` (most wins among counted games
  that started in `now`'s local month, later ones too, null with no person's win, ties by more
  counted games, then the name on the latest counted seat, then number), and
  `ratingGameLine(game, timeZone?)`, the game the rating history's crosshair names, on OVERVIEW
  and a player's page (its start, as every date on the stats pages, and result). `tabs/OverviewTab.tsx` (`now` from when it opened and the
  viewer's zone unless its tests pass them) draws it in `OverviewTab.css`: the dashboard "At a
  glance" (Since last game, Last game, a link with its result and start, Win streak, Hot hand and
  Player of the month, whose names are `link={false}`; two columns in the phone-only query, a lone
  last card across both), then Ratings (`tabs/PowerRanking`, a `ScrollRegion` "Power ranking table"
  of rank, name, Elo, the last change and games in `RankedTable`'s look, its classes and
  `RankedTable.css`, head row included, with `PowerRanking.css` adding provisional rows,
  `.is-provisional`, in italics, and tighter columns on phones (the left padding of its `#` and
  number heads dropped, `:not(.players-table)`, so it fits a 320px phone's card with Linux's
  fonts); its heads (`SortHeadRow`: `#`, Player, and Elo, Last and Games, `numberColumn`s) each
  sort by the figure its cell shows, the rounded rating (`wholeRating`) and change (`wholeSigned`), and it opens
  at `RANK_ORDER`, the one way back to its own order, under which provisional rows stay at the
  bottom either way, while under any other column they take their place; and
  the rating history's `LineChart`, a colour per player by number so a filter never changes it nor
  a hidden line, each line's x the counted game's index, the crosshair titled by
  `ratingGameLine`, the 1500 line, and the days under the plot by `formatShortDate` at the tab's
  `now`),
  Headline (five `RankedTable`s and Liberal / Fascist wins) and Games (the latest games, each a
  link of its start and result, no names in it). Each part is a `StatGroup` (Phase 29C-A): "At a
  glance" the dashboard's grid itself (`label`, no heading), and Ratings, Headline and Games each
  an `.overview-group`, a flex column with the tab's 16px gap (8px in the phone-only query), of
  its heading, `.overview-heading`, and its grid or card. Each card says `NO_GAMES` with no
  counted games,
  and the win streak, hot hand and month say why when they have no one. Power-ranking rows and
  game links are 44px in the stacked query. `testOverview.ts` is its test fixture
  (`overviewFixture`, `OVERVIEW_NOW`, `overviewDay`).
  ROLES & CARDS (Phase 18, `/stats/roles`) is `tabs/RolesTab.tsx`, from `computeRoles`
  (`roles.ts`, from each record's seats, winner and first round: `LIBERAL_SEATS` per size and
  `TABLE_SIZES`; each player's `split` by role, `expectedLiberalGames`, the sum over their games of
  Liberal seats ÷ seats, and `luck`, their Liberal share less that over their games, null under
  `MIN_GAMES`; `longestRun`; `winAs` by role, `bySize` and `firstPresident`, each `MIN_GAMES`) and
  `computeCards` (`cards.ts`, from `rounds(record)` only: `hands` by Liberals, `HAND_LABELS` FFF to
  LLL, beside the group's; `liberalAccuracy` and `deepCover` as president over mixed hands;
  `oneOfEach` and `enacted` per role that game, `vetoes` by the two cards, `fascistChoices` from
  each round's `blame`, and `forced`), both memoized per counted games; `byPlayer` never has a key
  for a CPU seat, whose choices credit no one. Four sections (Roles, As president, As chancellor,
  Blame, each a `StatGroup`, `.roles-section`, its heading, `.roles-heading`, over `.roles-grid`)
  hold seventeen `StatCard`s: one number per player through
  `rankRows` and `RankedTable` (a rate shown as its `rateCellText`, except Deep cover
  (president), which shows two shares, "63% · 37%"), and every split through
  `SplitTable`, each cell's `value` the figure its text shows (a rate's `rateCell` and a count's
  `countCell`, and Policies enacted's Liberals, never its Fascists or its total), with the
  group's hand shares
  on a line above Hands drawn (`.roles-group`); the four widest cards span the grid
  (`.roles-wide`). A card with games but no rows says its own line (the three win rates by role
  too). The choices it made: the group's hands include CPU presidents', First president skips
  `complete: false` records (their first recorded nomination is not the game's), a tie for the
  longest run goes to the later run and a game a player missed breaks no run, an accepted veto (and
  chaos) counts toward no chancellor's choice or policy while the enact after a refused one does,
  Forced Fascists counts every FF handed to a Liberal whatever followed, and each table size's cell
  needs `MIN_GAMES`.
  ACTIVITY (`/stats/activity`, Phase 21A) shows when the group plays and how long each decision
  takes, in the viewer's time zone. `activity.ts` (`computeActivity(counted, now, timeZone =
  viewerTimeZone())`): only `localDayKey` and `localHour(ms, timeZone)` (an `Intl` wall-clock hour)
  read the zone; weeks (Monday first, `weekKey`, its Monday's day key), months (`monthKey`),
  weekdays (`weekdayOf`, 0 for Monday) and `addDays` are arithmetic on the `YYYY-MM-DD` key, so a
  clock change moves no game. Every bucket is the game's start's (23:30 to 00:30 counts on its
  start's day, week, month and hour); only `daysSinceLast` reads an end, the last counted
  `endedAt`, through `localDaysBetween`, never below 0. It gives each player's games and share
  (`byPlayer`), games per week (the last `WEEKS_SHOWN`, 52) and per month (every month from the
  first game's) up to the latest game's, empty periods 0 and `cumulative` all-time, each period's
  games per player, the calendar's views (`heatmaps`: `LAST_12_MONTHS`, the 365 days ending on the
  latest start day, then each year with a game, newest first, a day's shade `ceil(games · 4 /
  busiest)` of its own view), `byWeekday`, `byHour`, `sessions` (from `sessionSummaries`, which
  Phase 21B reuses), the busiest day, week and month, and `longestGap` between sessions in whole
  local days; ties go to the later one. Labels are fixed English (`dayLabel` `14 Nov` and
  `Sat 14 Nov 2026`, `weekLabel`, `monthLabel`, `weekdayLabel`, `hourLabel` `21:00 to 22:00`,
  `MONTHS`), and it re-exports `countLabel.ts`'s `countLabel(n, [one, many])` ("1 loss", "2
  losses") and `GAME_NOUNS`, which the charts import from there. `timing.ts` (`computeTiming(counted)`) averages `rounds()`'s
  decision times by the seat that decided, a seat with a player only: nominate, vote, discard,
  chancellor (both choices around a refused veto), power, and END TERM (only terms the president
  ended), with `asPresident` pooling a president's nominate, discard, power and END TERM, the terms
  each president ended and how many the countdown did, pauses and dropped connections; a CPU
  president's term counts nowhere. `slowestPresident` is the highest `asPresident` of 5 or more
  samples (every one of a tie), `fastestVoter(timing, names)` the one rule the Speed Demon trophy
  reads (of players with 30 or more timed votes over 8 or more counted games, the lowest average;
  ties to more votes, then the name; one holder or null), `formatAverageTime` "4.2 s" (from a
  minute, `formatDecisionTime`'s), and `averageTimeTenths`, the tenths of a second it shows, which
  a column of average times sorts by (#109): at least 1 under a minute, and from a minute the whole
  seconds `formatDecisionTime` shows, ten tenths each, so "59.9 s" stays below "1 min 00 s" and two
  times that both show "1 min 05 s" tie. `charts/BarChart.tsx` (bars from their box's width, the y
  axis's 0 and maximum, x labels thinned by `labelStep` and kept inside the chart, the office
  orange by default) and `charts/CalendarHeatmap.tsx` (a column per week, Monday on top, cells up
  to 16px in `HEAT_COLORS`' five shades, drawn from the left of an image as wide as its box, each
  month's name over the column of its first day unless within 28px of the last, Mon, Wed and Fri
  where cells are 7px or more) draw in `ChartFrame`, inside `charts/ChartFocus.tsx`'s box (a
  `role="group"` named by the chart's label that takes the focus, with the stats' focus outline,
  and a hidden `role="status"` line a screen reader hears) whose arrow keys move the details (Home
  and End too, `ChartFocus.tsx`'s `stepTo`, which the line chart shares; the heatmap's up and down
  a day, left and right a week), cleared when it loses the focus. `tabs/ActivityTab.tsx` takes optional `now` (else the tab's first draw) and
  `timeZone` for its tests, memoizes both modules per counted set, and has four sections (Games,
  When, Sessions and gaps, Timing), each a `StatGroup` (`.activity-section`, the grid itself) of
  its heading over its cards (`tabs/sectionGrid.css`, which RECORDS shares: columns at least 300px
  wide, the Germania One heading, `.activity-heading`, across the row, its class stating its whole
  look, so it draws alike as an `h2` or an `h3`;
  `div.activity-cell` with
  `data-card`, `.activity-wide` across the grid, the rest packed `dense` within their section, each
  its own height): games over time with PER WEEK and PER MONTH (`button.activity-choice`,
  `aria-pressed`, 44px at every size), which redraw cumulative games and attendance too (a
  `StackedBarChart` coloured by `SERIES_COLORS` in the players' order), participation, the calendar
  with a choice per view, the day of the week, the hour of the day, busiest times, sessions, gaps,
  decision times (a `SplitTable`, "—" under 5 samples, each cell sorting by the `averageTimeTenths`
  of what it shows, its columns `DECISION_COLUMNS`, made once), the fastest voter and the slowest president
  (names with `link={false}`), the END TERM countdown and dropped connections.
  RIVALS (Phase 20, `tabs/RivalsTab.tsx`) reads `rivals.ts`'s `computeRivals(counted, names)`: each
  pair of people who shared a counted game, by `pairKey` (their games on the same side and won, both
  on the Fascist side and won, and on opposite sides and each one's wins; `pairOf`, `against`,
  `pairRecord`, a pair turned round to one player, and `namesInOrder`; a game nobody won is left
  out), the
  best duo and best Fascist duo (the best rate together over 5 or more games, ties by more games,
  then names), the closest and most lopsided rivalries, each player's people in `byPlayer`
  (`opponents`, `mostPlayedWith`, `bestTeammate`, `nemesis`, ties by more shared games, then name,
  and `favouriteOpponent`, which Phase 22 reads), and `nominations`, president to chancellor,
  passed or not, from `rounds`. People are human seats: a CPU seat is never paired, nominating or
  nominated, though its game still counts for the humans in it. A rivalry's closeness is
  `|2·aWins − opposed| / (2·opposed)`, compared from whole numbers, so 3 of 10 and 7 of 10 are
  exactly as close. The tab shows the four picks as headline cards (their names plain, never
  links), then the Teammates, Opponents and Who trusts whom matrices, which do not sort (#109
  leaves them as they are: their heads are name links, which no button may hold), and the People
  table, each card saying in words when it has nothing to show. The People table (`PeopleTable`, #109, Phase 27B)
  sorts by any column under a `SortHeadRow`: Player, A to Z, then Most played with, Nemesis and
  Favourite opponent, each by the count its cell shows (games together, losses, wins), most first,
  a cell with no one ("—") missing, below every count either way; it opens at `NAME_ORDER`, Player
  marked, `rivals.players`' own order, which ties keep; its columns and rows read each player's
  people through `peopleOf`. ENDINGS (`tabs/EndingsTab.tsx`) reads `endings.ts`'s
  `computeEndings(counted)`: games by player count and outcome (a `StackedBarChart` in
  `OUTCOME_COLORS` with `OUTCOME_LABELS`, its bars labelled by the seat count alone, so six fit
  under a phone's chart), the Liberal win rate from 5 games beside `smoothedLiberalRate`, the `p`
  the Elo handicap of the next game of that size uses, the average length and rounds per size and
  in all, the fastest win and the longest game, the closest finishes (the losers one policy from
  winning) and the most lopsided (the losers' track at 0), the 10 latest of each (`FINISHES_SHOWN`)
  under the count of all, and the most chaos policies, failed elections and vetoes in one game,
  counted by round from `rounds` (every chaos `enact`, whether a third failed election or an
  accepted veto caused it, and accepted vetoes only), ties to the earlier game. Length counts only
  complete games: a `complete: false` record starts at its restore, so it is never the fastest win,
  though it counts everywhere else (`gameLength`). Its two tables, Liberal win rate by player count
  (`WinRateTable`) and Game length (`LengthTable`), each a component of its own so its sort goes
  when its card empties, sort by any column under a `SortHeadRow` (#109, Phase 27B): Players by
  the table size, 5 first on its first press too (`SEATS_COLUMN`), since both open at
  `SEATS_ORDER`, Players marked, and a press on it from another column gives that order back; and
  every other column (`figureColumn`, a local helper: not `end`) by the figure its cell shows, most
  first (Games, Liberal wins, Win rate's `rateFigure`, Smoothed's `wholePercent`, and Game length's
  averages through `averageCell`, one per average, whose text the cell shows and whose figure the
  column sorts by, `NO_VALUE` and null with no game to average: `lengthCell`, `formatDuration` and
  `wholeMinutes`, and `roundsCell`, `roundsText` and `roundsFigure`, the rounds to one decimal, so
  7.25 and 7.33, both "7.3", tie), a "—" below every figure either way. Game length's All row is
  outside the sort, always the last row. So that both fit wherever they did before their heads
  sorted, `EndingsTab.css` gives their heads 2px a side and a 1px gap before each arrow where the
  stacked query matches and, on phones (the phone-only query), 1px a side and no gap (the Lucide
  arrow's own whitespace inside its 12px box keeps it off its words), every head's focus ring
  drawn inside its button there. Every game link there is a 44px `StatsLink` at
  every size. Both tabs lay out their cards in `tabs/cardGrid.css`'s columns at least 22em wide
  (two on desktop, one on phones), the wide ones across the row; both pick by `pick.ts`'s `firstBy`
  (never by the games' order), and their cells write a rate or `NO_VALUE` with `tabs/cellText.ts`'s
  `rateText` (`formatPercent`, or `NO_VALUE` for none) or `rateCellText`, a `Rate`'s `rateText`,
  which ROLES & CARDS' and VOTES & POWERS' rate cells and rate cards (all but Deep cover's two
  shares) show too since Phase 27B: the
  same `wholePercent` as `numbers.ts`' `percentFigure` and `rateFigure`, the figures a column sorts
  by, so a cell sorts by exactly what it says. `tabs/PlayerMatrix.tsx` is the player-by-player table: a
  `table.player-matrix` in a `ScrollRegion` that scrolls sideways inside its card, each row's name
  held at the left, the diagonal blank, a cell's text with an optional line under it and its title
  on hover, ahead white and bold, behind grey; a long name wraps in its head (6em, and 7em for a
  row's name on phones), and in the stacked query every row is at least 44px tall; its heads hold
  the names' links and no button, as the matrices do not sort. The tabs' other tables share its
  class, People's and ENDINGS' with `SortHeadRow`'s heads. `testRivals.ts` (`NAMES`, `repeat`, `played`, `together`, `beats`,
  `nominated`, `statsOf`) and `testEndings.ts` (`ended`, `failed`, `chaosRun`, `vetoed`) are
  test-only.
  VOTES & POWERS (`/stats/votes`, Phase 19) fills `tabs/VotesTab.tsx`: two sections, ELECTIONS AND
  VOTES and POWERS AND SURVIVAL (each a `StatGroup`, `.votes-section`, its heading
  `.votes-heading`), of 26 `StatCard`s (`.votes-card`) in a grid. `votes.ts`
  (`computeVotes`) and `powers.ts` (`computePowers`) read `rounds(record)` and the seats of every
  counted game, never the raw events, and key `byPlayer` by player number from `humanSeats`: a CPU
  seat gets no entry, but its vote counts in an election's totals, its role decides who is a
  teammate, and what it did to a person counts for that person. `PlayerVotes` has nominations,
  elections passed as president and as chancellor, picking a teammate by side, failed elections,
  chaos, the Ja rate by role, Liberal vote accuracy, Fascist loyalty, voted Hitler in, swing votes
  and lone dissent; `PlayerPowers` has investigations (what they saw, whom, with CPU targets left
  out of `investigatedPlayers` and counted in `investigatedCpu`, Liberal finds, checking a teammate,
  times investigated by role), peeks, special elections and their teammate picks, executions
  (targets by the executioner's side, Hitler executed, times executed, first to go), `vetoes` as
  president by role, and survival over games (`MIN_GAMES`) by role. In a `complete: false` record,
  a seat that ends dead with no recorded execution was executed before the record starts: it counts
  as executed, and as first to go when it is the only one. Both modules keep their counts through
  `tallies.ts` (`Count`, `addChance`, `countRate`, `seatTallies`, a game's seats with each person's
  tally, and `sideAt`). A swing vote is a Ja in an election that passed with exactly
  `floor(votes / 2) + 1` Ja, or a Nein in one that failed with one fewer (a tie fails), and a lone
  dissent the one vote of its kind among three or more. Chaos is every chaos `enact` (a third
  failed election, or an accepted veto with the tracker at two), counted for that round's
  president, and an accepted veto is no failed election. Voted Hitler in reads only the last
  election of a `HITLER_ELECTED` game that made Hitler chancellor. A count card ranks the players
  above zero (`RankedTable`, through `countTable(entries, value, valueHead)`, with no count
  column), a rate card those with a chance, unranked below `MIN_CHANCES` (`rateTable(entries,
  value, heads)`, `heads` a `RankedHeads` less its `sortValue`, as every rate sorts by
  `rateFigure`: the rate under `valueHead`, shown as its `rateCellText`, its chances in the count
  column under `countHead`, and `countWords` where the count's nouns are not the head's), and a
  split card (`SplitTable`, by role or by side) lists every player with a chance in any column,
  every cell given and sorting by the figure its text shows (`SplitTable`'s `rateCell` and
  `countCell`, and VETOES AS PRESIDENT's accepted vetoes, `vetoCell`, the 2 that "2 of 5" leads
  with, "0 of 0" a 0; `rateWithChance`, `countWithChance` and `vetoWithChance` give each cell with
  whether the player had a chance in its column, a `CellWithChance`);
  a card with no row shows its own line, and every card `NO_GAMES` when no game
  counts. A power's two sides can differ with CPU seats in, so the lines say whom: "None of these
  players has investigated anyone yet." (INVESTIGATIONS) and "has been investigated" (TIMES
  INVESTIGATED), "has executed anyone" (EXECUTIONS, EXECUTION TARGETS) and "has been executed"
  (TIMES EXECUTED, FIRST TO GO). INVESTIGATIONS names whom ("4 (3 F, 1 L) · Di 2, Bo 1, Bots ×1": most times first, then by
  name, the Bots last, their "×" so the count never reads as a seat's name, "Bot 1"); its value
  stands at the left (`valueEnd={false}`) and sorts by the investigations it starts with, its card
  spans the grid's row, and `VotesTab.css` lets its value wrap in
  65% of the table (`.votes-investigations`), the one place it styles a `RankedTable`.
  `votesTestRounds.ts` holds the tests' builders (`term`, `gameOf`, `investigate`, `execute`,
  `eventsOf`, `sum`).
  RECORDS (`/stats/records`, Phase 21B) reads `records.ts`'s `computeRecords(counted, elo, now,
  timeZone = viewerTimeZone())`, built on OVERVIEW's `winStreaks` and `playerOfTheMonth`, so the
  two tabs share one rule: `byPlayer` (`PlayerRecords`, which Phase 22 reads: `games`, `current`,
  the wins in a row that end a player's counted games or minus the losses in a row that do, and
  `longestWin` and `longestLoss`, OVERVIEW's runs as `Streak`s with `from` and `to`, the long day
  labels of their first and last game's start; and `bestWeek` and `bestMonth`, the period with the
  most wins, the later of a tie), the longest win and losing streak across players (a tie to the
  run whose last game is later, and `streakHolders` names every player tied at that end, as
  teammates are), this local month's player of the month (`MonthHolder`, `[]` and 0 when nobody
  won) and `monthHistory` (each completed month's, `playerOfTheMonth` of that month's own games at
  its latest start, so the months cost one pass in all, months with no holder left out, newest
  first), `topSessions` (`sessionSummaries`, the
  `TOP_SESSIONS`, 5, with the most games, a tie to the later), `highestPeak` (the highest rounded
  peak and every player at it) and `biggestUpset` (the lowest winners' chance, `E` for a Liberal
  win and `1 − E` for a Fascist one, among games a person won, so a win by CPU seats alone is
  none, a tie to the later game; `change` is each winner's gain and each loser's loss, and its
  `winners` and `losers` are the human players). Every period is the game's start's, in the zone
  (a win at 23:30 on a month's last day is that month's), and `now` is passed in.
  `tabs/RecordsTab.tsx` takes optional `now` (else the tab's first draw) and `timeZone` for its
  tests, memoizes the module per counted set and Elo, and lays out ten `StatCard`s, each in a
  `div.records-cell` with `data-card`, in one grid of `tabs/sectionGrid.css`'s columns (ACTIVITY's,
  though not packed `dense`, which could lift a card above its heading) under five
  `.records-heading`s (Streaks, Wins, Sessions, Ratings, Trophies), each heading and the cells
  under it a `StatGroup`, `.records-group` (Phase 29C-A), which takes no box of its own
  (`display: contents`), so the cards stay in the tab's one grid, `.records-group > *` keeping
  their `min-width: 0`: the longest win and losing streaks (a
  line per first and last day naming every tied holder), current streaks (a `RankedTable`, "3
  wins" or "2 losses", under Streak, sorting by the signed run (`countFigure`), losses below 0),
  the most wins in a week and in a month (`PeriodTable`, a table in `RankedTable`'s classes, as
  `PowerRanking` does, of the rank, the name over its period and the wins, so a long name keeps
  its width, under `SortHeadRow`'s `#`, Player and Wins (a `numberColumn`), opening at
  `RANK_ORDER`, with the period, which does not sort, staying under its name), the player of the
  month (every tied player) and the players of
  the month (`MonthsTable`, in `RankedTable`'s classes: the month over its holders, one a line,
  and the wins, under `SortHeadRow`'s Month, by its key itself ("2026-10", fixed width, so its
  text sorts as the months do), latest first, and Wins, a `numberColumn`; it opens at
  `MONTH_ORDER`, Month marked, latest first, and
  each month's holders stay under it and do not sort; #109, Phase 27B), the most games in one session
  (up to five lines of games, day and length), and
  the rating records (the highest peak, then the upset, its winners' gain and its losers' loss, a
  side with no person left out, and See the game, `a.records-game-link`, 44px at every size), and
  last (Phase 22A) Trophy holders ("Worked out from the counted games. Most need 8 of them.", the
  grid's whole width, `NO_GAMES` with no counted game): a `table.trophy-holders`, which does not
  sort (#109 leaves it, and a player's page, as they are), a row per trophy
  in `TROPHIES`' order, its `TrophyBadge` over its rule, then its holders by name, comma-separated
  and linked, or "No one yet."; on phones a row's holders take the card's whole width under the
  badge. It is `trophyHolders(computeTrophies(stats, now, timeZone), names)` with the tab's `now`
  and zone.
  Tied players are listed by more counted games, then name; names in a record's line are
  `link={false}`, names in its tables are not, and those tables' rows are 44px tall in the stacked
  query. A record's parts wrap only between them (a no-break space before each " · ").
  Trophies (Phase 22A, the spec's "Trophies") are worked out on every load, never stored.
  `allStats.ts`'s `allStats(stats, now, timeZone?)` runs each per-player module once on
  `stats.counted` (`computeRoles`, `computeCards`, `computeVotes`, `computePowers`,
  `computeRivals(counted, names)`, `computeRecords(counted, elo, now, timeZone)` and
  `computeTiming`), and `playerSlice(all, n)` is one player's entry in each `byPlayer`. `trophies.ts` holds `TROPHIES`
  (the spec's fifteen, labels and rules word for word, in its order), `TROPHY_MIN_GAMES` (8),
  `trophyFacts(stats, all)` (each player with a counted game: games, rating and provisional,
  longest win streak, `opponents` from RIVALS' `byPlayer`, executions of Hitler, wins as Hitler
  elected chancellor, counted from the records as no module does, `oneOfEach.FASCIST`,
  `liberalAccuracy`, `forced.president` as FFF hands as a Liberal president, VOTES' Liberal vote
  accuracy and survival), `awardTrophies(facts, totalGames, speedDemon)` (every key a list, `[]`
  for none, in `TROPHIES`' order; 8 counted games for all but Hitler Hunter, Chancellor Hitler and
  Speed Demon; ratings compared rounded, shares in whole numbers), `speedDemonOf`, ACTIVITY's
  `fastestVoter`, so the fastest voter and the Speed Demon are one holder,
  `trophiesOf(stats, all)`, `computeTrophies(stats, now, timeZone?)` and
  `trophyHolders(trophies, names)` (every trophy with its holders by name). `players/TrophyBadge.tsx` draws one as a pill of `#f08a5d` with its rule as
  its `title`. `player.ts` (for Phase 22B's pages; it imports `buildStats`, so no browser test can
  import it) has `computePlayer(stats, n, now, timeZone?)`, one
  player's `PlayerStats` on `withoutPlayerFilter(stats)` (the player filter dropped, the CPU toggle
  kept; the same context when it has no player filter): counted games and their first start and
  last end, CPU games not counted, every record of theirs, trophies, Elo (rating, rank as
  OVERVIEW's power ranking gives it (a copy of `overview.ts`'s rule, which `player.test.ts` holds
  to OVERVIEW's order), null while provisional, peak, and a history from 1500 (x 0, `game` null)
  that adds each counted game's `liberalChange` by side, each point's `game` its game, dashed while
  provisional), win rates, roles,
  streaks, cards, votes, powers, people (named), average decision times and their 5 latest
  records of any kind; a player with no counted game gets zeros, nulls and empty lists. Its
  `computePlayersList(stats)` gives PLAYERS' rows (every player with a counted game under the
  whole filter, in name order: `compareNames`, A to Z ignoring case, then by number, provisional
  players among the rest). `players/testStats.ts` is their test data
  (`sampleData()`, seven players and eight games, `SAMPLE_NOW`, `TZ`, `played`, `term` and
  `withRatings`), which Phase 22B's tests reuse. PLAYERS (`/players`,
  `players/PlayersPage`, Phase 22B) is the search box and the CPU switch (`FilterBar` with
  `showPlayers={false}`, as on a player's page: the user found a player filter unnecessary there,
  and `beforeSwitch`, the search box at the switch's left, #100), pinned under the header in a
  `PinnedBar` (Phase 29A), over `PlayersList`, the Players card: a row per player with a counted
  game under the switch,
  whatever `players` list the address carries (`withoutPlayerFilter`; the switch writes only
  `cpu`, so its next change drops that list), with their
  counted games, win rate (`formatRate`:
  a whole percent, or `— (N)` below 5 games), rounded Elo and when they last played
  (`formatLastPlayed`: `today`, `yesterday`, `N days ago`, in local days), in OVERVIEW's power
  ranking's look (`RankedTable.css`'s head row and `tabs/PowerRanking.css`'s provisional row,
  `.ranked-unranked.is-provisional`, grey and in italics wherever it falls), and `NO_GAMES` when the
  filter counts no game. It opens in `computePlayersList`'s name order. Each column's head is a
  `SortHead` (`SortHeadRow`, the stats tables' shared heads, which Phase 27A moved PLAYERS onto
  with nothing anyone can see changed: `.stats-sort`, once `.players-sort`, its arrow before the
  word in every column but Player's, which stand at the right; `HEADS`, a
  `Record<PlayersColumn, …>`, names each column's word, class and `end`) that sorts by its
  column, with `aria-sort` on the sorted head; a second press turns the order round.
  `players/playersOrder.ts` holds the columns and the search on `sorting.ts`' rules
  (`playersColumns(timeZone)`, each column's first direction and the figure it sorts by, the win
  rate's `rateFigure` and the Elo's `wholeRating` among them;
  `NAME_ORDER`, re-exported from `sorting.ts`; `PlayersSort`, a `TableSort<PlayersColumn>`;
  `pressHead`, `nextSort` with each column's first direction, and `sortPlayers`, `sortRows` over
  the rows put in name order first; `searchPlayers`, `noMatchLine`), and `PlayersList` sorts with
  `useTableSort` over `computePlayersList`'s rows, in name order: a first press puts names A to Z
  and every other column the most or the latest first; each column compares what it shows (the
  whole percent, the rounded Elo, the local day of the last game), ties keep the name order, so
  go by name, then number, whichever way it runs, and a win rate below 5 games stays below every
  rate either way. The search box (`input type="search"`, "Search
  players", Lucide's `Search` in it) shows only the rows whose name as shown (`Player N` too)
  contains what was typed, ignoring case and spaces at either end; with none, the card says "No
  players match “…”." in place of the table. The sort is `PlayersList`'s state and the search
  `PlayersPage`'s, never the address (a history entry per letter): both stay while the switch
  moves the address, as the page stays mounted, and a reload opens in name order with no search.
  In the phone-only query the Last played column, its head too, gives way to a `played 2
  days ago` line under the name, so the table fits 320px without a scroll of its own (sorting by
  it is a desktop thing), and the search box takes the bar's line above the switch unless it gets
  12em beside it (a phone held sideways); in the stacked
  query the box and each head are 44px targets and the box's text 16px. A player's
  page (`/players/<n>`, `players/PlayerPage`) is "This player was not found." and All
  players (`/players`) for a number no player has, decided before any hook
  (`/players/0` is no player's address: `parseRoute` gives the shell's not-found page);
  otherwise the CPU switch on its own (`FilterBar` with `showPlayers={false}`: a `players` list
  in the address is kept for the links out, and ignored), pinned under the header in a
  `PinnedBar` (Phase 29A), over `PlayerView`, which draws
  `computePlayer`'s numbers (memoized, with `now` from the page's mount): a header card with the
  name (an `h1`, not a link) and, for a signed-in visitor (`PlayerView`'s `discord`, which
  `KnownPlayer` reads with `useDiscordPlayer`; none by default), the player's Discord account
  beside it in `.player-title` (Phase 28: `src/discord/DiscordPill`, which a phone's roster pill
  shares without its link (#141, below), an `a.player-discord` to their
  profile in a new tab, named "<username> on Discord" with the title "Discord: <username>", since
  it shows no Discord logo, holding a grey pill of the trophies' shape, a 1.5px `#6d655c` border on
  `#2d261f`, with their 20px round picture, `alt=""`, and the username in white Montserrat 600
  13px; a picture that fails gives way to the account's `defaultAvatarUrl`, and that one to none;
  a 32-character username wraps inside the pill, which wraps under the name where it does not fit
  beside it; a 44px target wherever the stacked query matches, the drawn pill centred in it, with
  no margin taking the room back, since a wrapped username makes the pill as tall as the link and
  a take-back would draw it over the name or the line), then, on a line of its own at every size, the line `6 games since 2 Oct · +1
  with Bots, not counted · last played 2 days ago` (`No counted games` with none; the CPU part
  only while the switch is off and some CPU game was left out) and the trophies (`TrophyBadge`s in a `ul` "Trophies"), then
  nine `StatCard`s in a grid of `repeat(auto-fill, minmax(min(100%, 18em), 1fr))` (three columns
  on wide desktops, one on phones): Elo (the rating, `#rank` or provisional, the peak and the
  history as one `LineChart` line named for the player, with no legend (`legend={false}`): its
  crosshair titled "Start" before the first game and `ratingGameLine` after each, the 1500 line
  and their first, middle and last games' days under it), Win rate (overall, by role and by seats),
  Roles (a bar of their roles' games in the Liberal, Fascist and Hitler colours, the expected
  Liberal share, role luck and the current and longest streaks), Cards as president (hands FFF ·
  FFL · FLL · LLL, Liberal accuracy, deep cover, FFF as a Liberal), As chancellor (one of each by
  role, FF as a Liberal, Fascist choices), Votes & powers, People (most played with, best
  teammate, nemesis and favourite opponent, each a name link and its count), Timing
  (`formatAverageTime`) and Latest games (their 5 newest records of any kind: the day it started,
  `LatestGame.startedAt`, as GAMES dates it, linking the game, their role in its colour
  (`game/text`'s `RoleWord`), won, lost or unfinished, the ending and GAMES' tag of its bots'
  level, `botsLabel(LatestGame.botSkill)`; then `All
  N games ›` to GAMES filtered to them by `gamesFilterSearch`, with `ending=any`, since N counts
  their unfinished games too, the `›` after a no-break space
  and hidden from screen readers). A value that is not there is `tabs/cellText`'s `NO_VALUE` (`—`),
  and a rate below its minimum shows it and its count. With no counted games every card but
  Latest games says "No counted games yet." (Latest games too, for a player with no record at
  all). In the stacked query People's and Latest games' rows are 44px tall, and their links 44px
  targets. `players/playerText.ts` has the words both pages share (OVERVIEW's rating history its
  days too, `formatShortDate`): `formatRate`, `formatPoints`
  (signed points: `+7%`, `−3%`, `0%`), `formatShortDate` (`2 Oct`, with the year when it is not
  `now`'s, its month as `format.ts` writes it, `Sep` and not en-GB's `Sept`) and
  `formatLastPlayed`, each date in the zone it is passed, the viewer's by default.
  GAMES (`/games`, `src/stats/games/`) lists
  the recorded games, newest first, under a filter of its own kept in the address, the finished
  ones by default (an unfinished game, whose lobby closed mid-game, counts toward no stat, so
  it waits under Any ending or Unfinished):
  `gamesFilter.ts` (`GamesFilter`, `NO_GAMES_FILTER`, `PER_PAGE`, `EndingChoice`,
  `ENDING_CHOICES`, `ENDING_PARAM`,
  `parseGamesFilter`, `gamesFilterSearch`, `isFiltered` and `filterGames`: `players`, numbers in
  ascending order, a game matching if any of them sat in it, `from` and `to`, the local day of the
  start, both inclusive, `size`, `ending` (`finished`, the default, left out of the address;
  `any`, every game; `liberal-policies`, `hitler-executed`, `fascist-policies`,
  `hitler-elected`, `unfinished`), `cpu` (`without` or `with`), `per` (50 or
  100; 20 by default) and `page`, written in that order with defaults left out, any other value
  reading as the default; newest first is by `endedAt`, then `id`), `pages.ts` (`pageCount`,
  `pageLinks`, the first and last pages and the current one's neighbours with `null` for a gap,
  and `gamesSummary`, "142 games recorded · 37 match · showing 21–37", or with no filter but the
  default, which `isFiltered` does not count, "142 games recorded · 137 finished · showing
  1–20"), `GameRow` (an
  `li.games-row`: the date and the result, its winners' word in their colour and the bots' tag,
  `.games-row-cpu`, `botsLabel(botSkillOf(record))` ("Hard bots", or "Bots" for a format 1
  record; `white-space: nowrap`, so it wraps whole), are its one link, `a.games-row-link`, named for
  the date, the result and, with CPU players, `· with Hard bots` (`· with Bots` for format 1),
  whose `::after` covers the row; the time and length, the seats
  as `PlayerName`s (links of their own since Phase 22A, which `.games-row-seats a` lets take a
  press), above the link's area, and the seat and round counts sit outside it, so no anchor wraps
  a name; a subgrid of the row's columns on desktop, of its first three rows on
  phones) and `GamesPage` (the filter, `section.stats-card.games-filter`, pinned under the header in
  a `PinnedBar` since Phase 29A, where `.pinned-bar .games-filter` takes off the card's own box and
  `GamesPage.css` styles its fields by `.games-filter`, as they are no longer in `.games-page`:
  Players with a grey chip per chosen player, `Remove
  <name>`, and Add a player; From and To, whose typed day reaches the address once it is a whole
  day, its year from 1000, and typing has paused, or on Enter or leaving the field, so a day typed
  part by part is one step back; Seats, Ending (Finished games, Any ending, then each ending
  and Unfinished) and Bots (With or without Bots, Without Bots, With Bots); Clear filters, which keeps the page
  size; then the summary line with Games a page, the
  rows, an `ol` with `role="list"`, or "No games match these filters.", and the `Pages` nav, whose
  Previous and Next with nowhere to go are disabled links; unknown player numbers are dropped,
  a page past the last shows the last, every control but a page link goes back to page 1, and a
  new page of the same filter scrolls the summary into view, under what is pinned).
  `GamesPage.css` lays the controls in
  two columns in the phone-only query (From and To one each below 360px wide) and makes every
  control a 44px target with 16px text in the stacked query. The links in: the login page's header
  (the stats pages' own, `SiteHeader`) has STATS, GAMES and PLAYERS, and the victory screen, under
  its message, has "See this game"
  (`p.victory-game` in `App.tsx`, an `OutLink` to `statsGamePath(gameId)`, a 44px target whose
  margins take back all but its line's height, as Sign out's do); a packet with no `gameId`, from a
  server that does not record games, gets no link.
  Every page's header stays at the top of the window while the page scrolls (#140, Phase 29A).
  `App.css` clips `overflow-x` on `html` and `body` (`clip`, not `hidden`, which would make `body`
  a scroll container that never scrolls, and a sticky header would stick to it, not the window),
  so the window scrolls the page and `body.scrollWidth` still shows anything too wide. The login
  page's site header and the stats pages' `.stats-top` are sticky at z-index 30, the lobby's and
  the game's `.App-header` at 45: above the roster's pill (40), with #142's watching list (50)
  inside its stacking context, and under the prompts' overlay (50 to 75), the speaker (80) and
  the snackbar (100); page content stays at z-index 2 or below. The speaker (`SoundControl`) is a
  sibling after the lobby's and the game's header, fixed at the window's top right (`right:
  max(8px, 1vw)`) and `--page-header-height` tall (6vh until measured), still a size container, so
  it stays over the header's right end, and above a prompt's dim. `src/pinned/`: `usePinnedTop(ref)`
  measures what is pinned (`watchSize`) into two properties on `document.documentElement`,
  `--pinned-top` (its height, a bar's slot included, a slid-away bar's too) and
  `--page-header-height` (its header's), and removes them when it unmounts; the login page, the
  lobby, the game and `StatsApp` call it, and `SiteHeader` forwards its ref.
  `html { scroll-padding-top: calc(var(--pinned-top, 0px) + 8px) }` brings what the keyboard, a
  link or `scrollIntoView` shows in below what is pinned, with 8px to spare: about as far as the
  bar's shadow reaches, and Firefox leaves an element the keyboard focuses where it is while any of
  it shows below the padding's edge (Chromium brings it down to the edge), so at least 8px of it
  shows below what is pinned. `useSlideAway(ref, { enabled, keepShown })` is
  `PinnedBar`'s `{ hidden, hold }`: it hides once the page has scrolled down past the band's own
  height by `SLIDE_DOWN_PX` (8) and moved down that far since it last turned, shows on any move up
  of `SLIDE_UP_PX` (4) or more, never hides within the band's height and 8px of the top, ignores
  the bounce past either end, stays shown while `keepShown`, and after `hold()` ignores scrolling
  until `HOLD_QUIET_MS` (150) pass with no scroll event, then starts again from there.
  `src/App.tsx` owns the WebSocket, all state and the overlays; prompts live in `src/custom-alert/`,
  in one overlay (`CustomAlert`) that `render()` draws for every page, so a prompt open on the login
  page stays open when the page moves to the lobby (`toLoginPage` bumps `alertKey`, so the overlay
  it closes goes at once). The account is `App`'s `account`, `GET /me`'s answer (`Me`), undefined
  until it comes; `src/account/account.ts` has the calls (`fetchMe`, `saveUsername`, `signOut`,
  `testSignIn`, which signs in as a new random test account) and `discordSignInHref`, the link to
  `/auth/discord` with `?lobby=CODE` for a whole code. The page keeps no name of its own: the `name`
  cookie is gone (`lobby` and `spectator` stay), and neither `/check-login` nor `/game` is sent one.
  The login page is `src/login/LoginScreen` (markup and `LoginScreen.css`): the site header, then
  three cards in the lobby's look, the account card (`AccountCard`), JOIN A GAME (the lobby code,
  JOIN and WATCH, a hint and its error line) and OR START ONE (CREATE LOBBY and its error line),
  then a footer with How to play (the official rules), About this project, Report a bug and the
  credit line the licence asks for. The site header (`src/header/SiteHeader`, Phase 23, with
  `SiteHeader.css`, and `testClicks.ts`'s `heldBack` for its tests) is the stats pages' too:
  SECRET-HITLER, then a `nav` "Site" of PLAY, STATS, GAMES and PLAYERS (PLAY first, as the user
  asked), each a 44px target at every size, the current one `aria-current="page"`
  and underlined; one row on desktop and in tall windows, the title over a row of four equal
  columns in the phone-only query. It takes `current`, a `SitePlace` (`stats`, `games`, `players`,
  `play`) or null, and `link`, which draws STATS, GAMES and PLAYERS: a plain `<a>` by default, a
  full load, so on the login page they open the stats in the same tab, and `StatsLink` on the
  stats pages. PLAY is always a plain link to `/`, and the login page marks it. It is sticky at
  the window's top (below; on the stats pages `.stats-top` sticks in its place). The login page has
  no sound control: sounds are the lobby's and the game's (it still listens for the first gesture
  and preloads the clips, so the lobby's first sound plays). The account card is blank, at
  the signed-in card's height, until `/me`
  answers (and says `CONTACT_ERROR` if it fails); signed out it is YOUR ACCOUNT, with SIGN IN WITH
  DISCORD (a `.button-link` to `discordSignInHref` of the code field, in the same tab), "Sign in to
  play. Anyone can watch." and, where `/me` says `testSignIn`, a grey TEST SIGN-IN beside it; where
  `/me` says no `discord`, the button is off and the line reads "Sign-in is not set up on this
  server.". Signed in it is YOUR NAME: the name, a grey CHANGE NAME and "Signed in with Discord as
  rowan.d · Sign out", with the account's Discord username ("Signed in with a test account
  (test-…)" for a test account). Elsewhere the Discord username shows only to signed-in viewers:
  on a player's stats page (Phase 28), in the roster's rows (#141) and beside a watcher's name in
  the header's list of who is watching (#142). Sign out is a button
  drawn as a link, with a 44px target at every size whose margins take back all but its line's
  height (`lh`). After `/?signin=failed`, which `App` takes out of the address (keeping `?lobby=`),
  the card says "Signing in with Discord failed. Please try again.". JOIN needs a signed-in account
  with a name and the 4-letter code, WATCH only the code, CREATE LOBBY only the account with a name;
  the hint reads "JOIN needs you signed in · WATCH needs only the code" until then and "WATCH needs
  only the code" after. A 401 from JOIN, CREATE LOBBY or the name prompt's save says "Sign in to
  play." and asks `/me` again (a session that has ended closes the prompt). CHOOSE A NAME and CHANGE
  NAME are one prompt, `NamePrompt`: its title, "Others see it in lobbies and games. Up to 12
  characters.", the field, labelled "Your name" in the lobby's field-label look (`.lobby-invite-label`:
  Montserrat 500 in `--textColorOnDark`) and marking its focus with the lobby's and the login page's
  orange border (`LobbyScreen.css`), which takes `typedName` (`src/lobby/normalizeName.ts`: runs of whitespace
  one space, none at the start, twelve characters at most) and saves `normalizeName`'s, then the
  confirm button and the other on one row (`.name-prompt-buttons`, 44px targets on phones): CONTINUE
  and SIGN OUT, or SAVE and CANCEL. The server's message shows under the field and the prompt stays
  open, and a press counts once. CHOOSE A NAME opens by itself for a signed-in account with no name,
  on the login page and in the lobby only: never over the game page, where a game packet drops it,
  to be asked again on the login page or in the lobby. Nothing but CONTINUE and SIGN OUT puts it
  away. `syncNamePrompt` fits the prompt to each new account; `accountRequest` lets only the latest
  request that sets the account show (a saved name counts, so an older `/me` cannot take it back,
  but a sign-out's answer always shows); `namePromptSession` and the prompt's `key` keep a late
  reply from touching a later prompt; `testSigningIn` and `signingOut` take one press at a time; and
  `toLoginPage` asks `/me` again, keeping the account last known, with `CONTACT_ERROR`, if it
  cannot. The code field and a `?lobby=CODE` link take `normalizeCode` (no whitespace, capitals,
  four letters at most). In `App`, `loginForm` fills or empties the code field and the error lines
  together. The footer links are in `src/constants`:
  `RULES_URL`, and `ABOUT_URL` and `ISSUES_URL`, which the lobby's footer shares, each an `OutLink`
  (`src/util/`, a new tab). `src/constants` also has the site header's `STATS_PATH` (`/stats`),
  `STATS_GAME_LIST_PATH` (`/games`) and `STATS_PLAYER_LIST_PATH` (`/players`), and
  `statsGamePath(id)` (`/games/<id>`, the victory screen's link): the game's pages write the
  stats' paths out there rather than import `src/stats/routes.ts`, and `statsPaths.test.ts` checks
  they are the stats' own routes. `GameScreen.css` lists `.login-screen` beside the lobby and the
  game for the page (its header is `SiteHeader.css`'s), and `LobbyScreen.css` lists the login page's selectors beside the
  lobby's for the cards' look, the fields' focus, the centred column, the grey buttons and the
  footer; `LoginScreen.css` holds the rest. The cards are a column centred both ways on desktop and
  in tall windows, and start at the top on phones (`LoginScreen.css` writes out the phone-only
  query). It fits one screen at every tested size but 320x568, where it may scroll down. The game
  page is `src/game/`: `GameScreen` (markup and the three layouts), `PlayerRoster` (a row per player
  in `playerOrder`: portrait, name, office or role, and the vote or busy bubble), `RoundTracker`
  (the four steps of a round, the current one lit, over the status line `#status-bar-text`; its line
  always keeps two lines' height, and `--round-tracker-ems` is the whole card's height in its own
  ems, which the layouts reserve) and `roundStep` (a pure function from the game state and
  `lastState` to the step; `App` queues the step with each status line). The tracker is the only
  phase cue: no band crosses the screen when the phase changes (#104), so the status line or
  prompt that follows a phase change no longer waits 2.5 s behind one (a vote's reveal, an alert
  or the board's move before it still runs first). Every viewer gets each phase's status line,
  the president during a presidential power too, so EXECUTIVE ACTION lights for everyone; the
  president's prompt opens just after it. `TermTimer` is the END
  TERM countdown: an icon and the seconds left, counted down on the page from each packet's
  `remainingMs`. The page takes the time passed since the packet from `remainingMs`, not the page
  time from a deadline, whose fractions could show a second too many: the first frame shows the
  server's seconds exactly. It is the president's pause and resume button, and shows everyone
  else (spectators too) whether it is paused; the seconds left are its accessible description, so
  its name stays put. `GameScreen` puts it in `.end-term-slot` with END TERM, which flashes
  (an outline, held steady with reduced motion) while the countdown runs. It stands just above END
  TERM on desktop and in tall windows, in the room the table keeps there beside the tracker, and
  at its right on phones, so it moves nothing.
  `RosterRow` (`src/game/`) draws one row and is shared by `PlayerRoster` and `LobbyRoster`
  (whose bots take its `bot` option). A person the packet's `discord` names can show their
  Discord account, picture and username with no link (#141, the user's choice; `App`'s
  `discordAccounts`, from `src/discord/discord.ts`' `discordAccountsOf`, which drops a malformed
  entry and gives `{}` for a packet without one, handed through `LobbyScreen` and `GameScreen` to
  the rosters' `discordAccounts` and the header's `SpectatorCount` (#142), and as each row's `discord`, a `RowDiscord`, from
  `useRowDiscord(names, accounts)`, in `src/game/useRosterDiscord.ts`): a bot's row and a test
  account's never, an executed player's still (on desktop dimmed with the row; a phone's pill keeps
  its look). A row that can show one has no `title`, whose tooltip would cover it, and its name
  (`.roster-name-text`) takes the focus and is described with the account for screen readers
  (`aria-describedby`, a never-drawn `.roster-discord-description` of `discordTitle(username)`,
  "Discord: <username>"), which skip what is drawn (`aria-hidden`). `useShownAccount(names)`, the
  row's `discord.shown`, shows one row's account at a time per roster, each call naming the row
  and passing its element (`show`, `leave`, `pin`, `close`): a mouse or a pen over the row shows it
  until the pointer has left the row (and its pill) for `DISCORD_CLOSE_DELAY_MS` (200 ms), unless
  the focus is inside the row, and then it goes back to the row whose name has the focus, if one
  does; a tap or a click pins it until a press outside the row, a tap on another row moving it
  there; the name's focus shows it until the focus leaves the row; Escape closes it. On desktop and
  in tall windows the account takes the detail line's place under the name while it shows
  (`.roster-detail.roster-discord-line`), the HOST, office or role line covered meanwhile
  (`.roster-detail-covered`: never drawn, still read) and back when it closes: `DiscordPicture`
  (`src/discord/DiscordPill`), one line tall and round, then the username in Montserrat 600 in the
  detail line's colour, ending in an ellipsis where it does not fit, with "Discord: <username>" as
  the line's title. The line adds no width of its own (`contain: inline-size`), so no row changes
  size, not even in the lobby's roster column, which takes its content's width at 1920x1080. The
  phones' compact rows, which have no detail line (`usePhoneLayout()`, `src/game/phoneLayout.ts`,
  which follows `PHONE_LAYOUT_QUERY` as the window changes), get `RosterPill` instead:
  `src/discord/DiscordPill` with `link={false}` (a `span.player-discord` with its title), drawn in
  the row and fixed to the window at z-index 40 (above the table, under the prompts), with a caret
  pointing at the row and the game's flat shadow, its text three quarters of the roster's (never
  below 13px), at most 260px wide, so a 32-character username wraps. It measures before each
  paint and on scroll and resize, keeping its place unless the new one is half a pixel or more
  away (Firefox lays out in sixtieths of a pixel, and a pill's height there changes by a hair with
  the step it lands on, so placing it again would flip between two steps until React gave up:
  `RosterPill.test.tsx`), and stands where `pillPlacement.ts`' `placePill(row, pill, view, roomTop)`
  says: below the row, or above it with no room below where it clears `roomTop` (the pinned header,
  `--page-header-height`, which `RosterPill` reads) by `PILL_MARGIN`, else on the side with more
  room, centred on the row as far as the window allows, `PILL_MARGIN` (8px)
  inside the window and `PILL_GAP` (8px) from the row, its caret at the row's middle but never on
  its rounded end. A transparent bridge, `.roster-discord-bridge`, part of the pill, covers the
  gap to the row (`pillBridge`: as wide as the row and the pill together), so a mouse crossing it
  (a short window's compact rows) stays in the row and never comes over the next. `src/discord/`
  is a leaf module the game and the stats both import: `discord.ts` (`DiscordAccount`,
  `discordProfileUrl(id)`, `https://discord.com/users/<id>`, `discordTitle`, `discordAccountsOf`,
  and `isJsonObject`, `DISCORD_ACCOUNT_KEYS` and `accountOf`, which the stats' `parseDiscordPlayers`
  checks with too) and `DiscordPill` (a link to the profile unless `link={false}`, its
  `children`, such as the caret, drawn inside the drawn pill) and `DiscordPicture` (a picture
  that fails gives way to the default, and that one to none), which the pill and the roster's line
  share.
  `usePlayerRows` (`src/player/`) is the per-player state the roster rows and the prompts' card
  tiles share. Desktops get the roster as a column at the left, the tracker over the boards, and
  END TERM, the counts box, the draw pile and the discard pile in a column beside them, on one
  screen (`.game-table` is a size container, and the boards' width comes from its container units). Phones, windows narrower
  than 5:4 and windows under 500px tall get one column from the phone-only query in
  `GameScreen.css` and `PlayerRoster.css`, which is the stacked query
  `(max-width: 768px), (aspect-ratio < 5/4), (max-height: 500px)` less tall windows (written out in
  those files): compact rows about 26px tall in two columns (`PRES` or `CHAN` after the name), the
  tracker, a decks row with END TERM over the counts box, and the boards at full width. With ten
  players and the longest status it fits 360x740 and 412x915 without scrolling; a phone held
  sideways scrolls. The phone layout holds down to 320px wide, where the page may scroll: the login
  page, the lobby, every prompt and the game are tested at 320x568 (narrower phones are out of
  scope); the longest status keeps to two lines at every width from 320 to 412px, with Linux-drawn
  fonts too (before #99 it took a third at 335 and 363–364px there; `docs/PLAN.md`, Phase 9).
  `SoundControl.css` (44px header targets), `SpectatorCount.css` (the eye's, #142) and
  `RoundTracker.css` (the smaller step line) keep the stacked query itself, so tall windows get
  those too, on purpose. Among the stacked windows, those at least 700px wide and narrower than 5:4
  (half-screen desktop windows, upright monitors, tablets held upright) fit one screen instead, with
  the roster across the top in two columns (three in near-square windows) and the counts box
  between the draw and discard piles (`order` moves it there), from a later block,
  `(min-width: 700px) and (aspect-ratio < 5/4)`, in `GameScreen.css` alone (`PlayerRoster.css` has
  no tall block). That block holds only what differs from desktop, and no longer undoes the phone
  block, which never reaches those windows. On desktop and in tall windows a twelve-character name
  fits whole, and only a name too wide for its row ends in an ellipsis, with the full name in the
  row's title on hover (none on a row that can show a Discord account); the phones' compact rows end
  any name that does not fit in an ellipsis.
  The lobby is `src/lobby/`, built like the game page and on the same three layouts: `LobbyScreen`
  (markup and `LobbyScreen.css`: the header, the roster column, then a code card with the invite
  link and COPY, a status card kept two lines tall, the buttons by viewer, the note, and a footer
  with About this project and Report a bug, each in a new tab, so the lobby stays open; the lobby
  keeps its own header, `App-header`, with the spectator count, and the speaker over it),
  `LobbyRoster` (a `RosterRow` per player, `Picking a look…`
  for a player on the default portrait, HOST on the host's row, then, for every viewer, a row per
  name in the lobby packet's `bots`, a `RosterRow` with `bot` (`li.roster-row.is-bot` with
  `data-bot` in place of `data-player`, so a person's size in every layout, dashed by an outline
  drawn inside the row, with Lucide's `Bot` in place of a portrait)), `lobbyStatus` (a pure function from the usernames, portraits, viewer and
  the number of bots to the status line; it names who START GAME waits for and says how many bots
  will join: "4 players. 2 bots will join to make 6." for the host, "Waiting for Ann to start. 2
  bots will join." for the others), `joinError` (`joinErrorMessage`, `CONTACT_ERROR`, `CONNECT_ERROR`: the
  `/check-login` messages JOIN and PLAY INSTEAD share, 401 "Sign in to play." and 403 "You're
  already in this lobby in another tab or window." among them), `normalizeName` (runs of whitespace
  made one space, then trimmed, as the server's `Usernames.normalize` does: the name prompt saves
  every name through it, and its field takes at most `MAX_NAME_LENGTH` characters) and `copyText`
  (the Clipboard API, with a select-and-copy fallback).
  `GameScreen.css` lists the lobby's selectors beside the game's for the page, header and roster
  column, so the roster cannot drift between the lobby and the game; `LobbyScreen.css` holds only
  what the lobby has (and the login page shares), with its own phone-only and tall-window blocks
  written out as in the game's files. With ten players and the longest status it fits one screen at
  the same sizes the game does, for every kind of viewer. The roster's heading counts every seat,
  bots too (`6 / 10`), while the full lobby's note and PLAY INSTEAD count people only, since a bot
  gives its seat up to a person. The buttons: the host gets the bot stepper (`BotStepper`, a
  `role="group"` "Bots": Lucide's `Minus`, "Fewer bots", the count and its word, `2 BOTS`, and
  `Plus`, "More bots"; − off at the fewest bots that make five and + at the most that keep ten,
  each press sending `set-bot-count` with one fewer or more; the stepper shows the count it asked
  for until the next lobby packet, a new `bots`, answers, so a second quick press steps on from
  the first, while the roster's rows follow the packets alone; App's `onClickSetBots`) at the
  left of START GAME (off until every player has picked a look) on one row, `.lobby-start-row`,
  as tall as START GAME's face (on phones the stepper's buttons fill its height, 44px wide at
  least, and START GAME takes the rest). START GAME never shrinks below its label: where the two
  do not fit, the row wraps and the stepper takes a line of its own above it. Under that row the
  host gets the BOT SKILL row (#72, `BotSkillSwitch`, a `role="group"` "Bot skill": the label, then
  EASY, NORMAL and HARD, each `aria-pressed`, the pressed one in START GAME's orange and the others
  dark with grey labels, on a darker track, in a card of the stepper's look, the label's middle
  the faces' middle). A press shows the new level at once and sends `set-bot-skill`, and the row
  holds that level until the next lobby packet, a new `bots`, answers with the server's level, as
  the stepper holds its count (both through `useHeldUntilNextPacket`); a press of the level shown
  sends nothing. It stays on with no bots to seat (with ten people the stepper
  reads 0 and is off), so the level is ready when someone leaves. START GAME's row and the BOT
  SKILL row share a column, `.lobby-host-controls`, as wide as the wider of the two on desktop and
  in tall windows, which the BOT SKILL row stretches across; on phones it is the column's width,
  the label at the left and the options in equal columns. Its buttons are 44px targets at every
  size. Everyone else (guests and spectators) gets the level on a line in the same place, first in
  `.lobby-actions` (`BotSkillLine`, `p.lobby-skill-line`: BOT SKILL, then the level in white,
  `.lobby-skill-level`, their middles in line); the roster's bot rows and the status line never
  show the level. `App` keeps the lobby packet's level as `botSkill` (`botSkillOf`, in
  `src/types/commands.ts` with `BotSkill` and `BOT_SKILLS`: `NORMAL` for a missing or unknown one,
  and on a socket to another lobby) and sends the host's press with `onClickSetBotSkill`. Every
  player gets
  CHANGE NAME (the CHANGE NAME prompt,
  which starts from the roster's name, `nameToChange`), CHANGE LOOK, WATCH INSTEAD and LEAVE LOBBY
  (`.lobby-player-buttons`: one row of four where all four fit the column at their own widths, as
  in every tested tall window, and otherwise two rows of two in equal columns across it, as at
  every desktop size; never three and one. They come in two pairs, `.lobby-button-pair`, so the row
  wraps only between the pairs and the browser decides it by their widths, not by the window's
  size; on phones, held sideways too, the pairs draw no box and the four are always two rows of
  two); a signed-in spectator gets PLAY INSTEAD (off when the lobby is full) and LEAVE LOBBY;
  and a signed-out spectator gets SIGN IN TO PLAY (a `.button-link` to `/auth/discord?lobby=CODE`,
  off where `/me` says there is no Discord sign-in) and LEAVE LOBBY. Under a spectator's buttons the
  note (`#lobby-note`, `.lobby-note`, `role="status"`) is always mounted, empty and out of the flow
  when there is nothing to say, so a note is announced as it comes: signed in, the full lobby's note
  (`.lobby-full-note`) while it is full, otherwise PLAY INSTEAD's error (`playInsteadError`, which a
  press, a new socket and a packet that shows the lobby full, or the one after it, clear); signed
  out, a failed sign-in, then "Sign-in is not set up on this server.", then the full lobby's note. A
  player's packets carry `you`, which `App` keeps as `state.name`, so the roster's mark, START GAME
  and CHANGE NAME's name follow a rename made in another tab, and `onGameStateChanged` takes the
  name from the packet itself; a spectator's name stays `""`. The switch between playing and
  watching is offered in the lobby only, and works by reconnecting: WATCH INSTEAD reopens the socket
  as a spectator and sets the `spectator` cookie; PLAY INSTEAD takes a seat under the account's name
  at once, with no prompt: it checks `/check-login`, reopens the socket as a player and saves the
  cookies as JOIN does, and the portrait picker opens unless the server restores the account's
  remembered portrait. An account with no name yet answers CHOOSE A NAME first, and its CONTINUE
  takes the seat (`playInsteadAwaitsName`). Just after WATCH INSTEAD the server may still count the
  page's closing player socket as the account's connection, and would answer 403, so PLAY INSTEAD's
  check first waits for that socket's close event (`closingSeat`, `seatClosed`),
  `SEAT_CLOSE_WAIT_MS` (2 s) at the most, and forgets a socket whose close never came.
  `playInsteadPending` names the PLAY INSTEAD under way: LEAVE LOBBY, a game starting, the login
  page and a name prompt closed unanswered end it (`cancelPlayInstead`), so a late answer takes no
  seat. If the server closes PLAY INSTEAD's player socket before its first message (the seat went
  between the check and the join), `seatPending` sends the person back to watching with a snackbar.
  A signed-out spectator's SIGN IN TO PLAY comes back, through the `spectator` cookie, to watching
  the same lobby signed in, with PLAY INSTEAD ready (and CHOOSE A NAME there after a first sign-in).
  In `App`, `openSeat`, `openWatch` and `closeSocket` do this, and `tryOpenWebSocket` builds the new
  socket before it closes the old one, keeping the lobby's players on screen when it reopens to the
  same lobby. `alertShowCount` and `pickerShownAt` keep a late reply from touching the wrong prompt:
  the picker updates only while it is the alert on screen. `animationStep` names the running queue
  step, and every queue timer (`finishStepAfter`, for the board, the vote tally and a held status
  line, and the fade in `hideAlertAndFinish`) finishes only the step it belongs to, so a
  timer left from a cleared queue never cuts short the next one's step. A prompt's server-OK
  listener (`addServerOKListener`) is tied to its step the same way: an OK goes to the first
  listener whose step is still the current one, and `clearAnimationQueue` drops them all (and a name
  prompt still queued). A lost socket is reopened at once, then after each wait in
  `RECONNECT_DELAYS` (1, 2, 4, 8 and 15 s). The page gives up with "Disconnected from the lobby."
  when the last attempt fails, or at once when the server refuses a socket outright (1002 before its
  first message: the lobby is gone, full, or playing without this account, or the session has
  ended). The server must answer a new socket or a ping within `REPLY_TIMEOUT` (10 s), or
  `onNoReply` drops the socket as dead, and a page coming back into view pings at once. While
  `reconnecting`, a press in a game waits in `pendingCommands` until the server takes a new socket
  (its first message), and a press in the lobby with no socket shows the retrying snackbar instead.
  Every close is logged with the time, its code and reason and the page's visibility, without the
  URL's key. Unmounting `App` (each test's page at its end; a page in use only by StrictMode's
  remount in development, before any socket) closes its socket and stops the ping, the reply
  timer, a waiting reconnect and a PLAY INSTEAD waiting for the old seat, and `tryOpenWebSocket`
  opens nothing while it is unmounted (`unmounted`, which `componentDidMount` clears), so a page
  a test has unmounted opens no socket in a later test, not even for a check that answers late
  (#96; `AppSwitch.test.tsx`'s unmounted-page tests).
  Prompts are a fixed overlay (`CustomAlert`, issue #74): the page, header included, dimmed with
  `--alertDim` (`#141414` at 55%) and blurred by 5px (`backdrop-filter`; a browser without it gets
  the dim alone), the header's speaker above it, and over it the lobby's card (`--backgroundDark`,
  and the corners, 0.6em, and flat shadow, `0 0.4vh 0`, that `LobbyScreen.css` and
  `RoundTracker.css` give theirs; `--alertFill` stays the snackbar's and the charts'
  tooltips'). The card is as tall as its prompt, up to the room between the page's header
  and the window's bottom, 16px clear of each, and centred in it: the header's height is
  `--alert-header` on `#alert`, which `CustomAlert` measures from the first `header` beside it
  (never one inside a prompt), looked for again after every render (a prompt open from the login
  page to the lobby keeps clear of the new header) and measured again by a `ResizeObserver`
  (`watchSize`, which the overlay and `PromptLayout` share). It is 80vmin wide on desktop and in
  tall windows, and the window's width less 16px each side in the phone-only query, a phone held
  sideways included. Every prompt is drawn in `PromptLayout`'s three parts: `.prompt-title` (its
  title, centred), `.prompt-body` (the middle, whose text is left-aligned where it carries
  `.left-align`, as before) and `.prompt-buttons`. A `ButtonPrompt`'s label is its title, its
  header, children and footer the middle and its button (or `renderButton`'s) the foot;
  `RoleAlert` and `NamePrompt` use `PromptLayout` themselves; the portrait picker's title holds
  PLAYER LOOK and its line, so only its grid scrolls (#25); and the victory screen's header image
  is its title (at most 25vh tall, `#victory-header`). Once the card is as tall as it can be, only
  the middle scrolls, and while it does (`scrollHeight > clientHeight`, the browser's own test for
  a scroll bar) the prompt takes `prompt-scrolls` (a `ResizeObserver` on the middle and on what it
  holds, `.prompt-content`), which draws a thin line over the buttons and a shade above it, as the
  agreed mockups do, neither taking room; a prompt that fits shows neither, and no scroll bar. The
  policy alert's folder has 4vmin above and below it, as it grows by up to a tenth of its height
  while it turns over in 3D, which would otherwise make the middle scroll for a moment. The box
  scrolls as a whole only in a window too short even for a title and its buttons. As the card is
  as tall as its prompt, `CustomAlert` holds the height it last had while shown (`useHeldHeight`,
  measured only once the last hold has let go) through the fade-out, so a prompt the server's OK
  empties at once fades out at its size. `#alert` itself fades nothing: the background
  and the box fade on their own, since a fading ancestor would keep the blur from seeing the page
  (its backdrop root) until the fade ended. `CustomAlert`
  fades the overlay in and out with CSS classes, and once a closed prompt's fade-out has had its
  `ALERT_FADE_OUT_MS` (1 s, which `hideAlertAndFinish` also waits) it sets `hidden` on `#alert`
  (`display: none`). So a closed prompt is never drawn and never takes a press, however the browser
  left its animations (Firefox could leave the empty box up until a reload, issue #27), and an
  overlay that was never shown starts hidden, with no fade-out when a page opens. While it fades
  out, `#alert` and everything in it take no pointer events, so a press goes through to the page
  (issue #29). Every button but the header's speaker shares `App.css`'s look: `::before` draws the
  face and, below it, the shadow (`--button-depth`, 5px), both inside the button's box, so a press
  anywhere on what is drawn reaches the button. A press moves the face and the label down onto the
  shadow by moving the box's transparent border (`--button-border`, 2px) from its foot to its top,
  in one step: browsers round each border width down to whole pixels, so widths on their way would
  shrink the box, while the two widths swapped keep it as it is. The box never moves, so a held
  press stays on the button, and buttons are top-aligned, so a press moves no button beside it.
  Variants set `--button-face` and `--button-shadow` (the lobby's grey buttons, the countdown chip,
  whose depth is whole pixels where the browser has `round()`). A bottom margin `--button-depth`
  smaller keeps the shadow out of the layout, as when it was drawn outside the box; END TERM, with
  no margin, gives its shadow the 5px it kept below itself. A 44px minimum is the face's:
  `calc(44px + var(--button-depth))`. END TERM stands above the piles' cards, and its countdown
  flash is drawn round the face. Only the label's colour eases (the face's eases in `::before`); a
  button's size and place follow the layout at once. That goes for the header's speaker too, which
  undoes the look but keeps `App.css`'s `transition`. Firefox styles a page that has just appeared
  with its container units measured against the window, then against their containers, and an
  ease from there slid END TERM, the countdown chip and the speaker into place, out from under a
  press (issue #59).
  Sounds are in `src/sound/`:
  `SoundManager` (Web Audio; the `AudioContext` is created in the first trusted gesture, so `play()`
  before it is a silent no-op; volume and mute in `localStorage` under `sounds`; every `play()`
  dispatches a `sound-play` event, which tests record), `soundEvents` (a pure function from the
  previous and next game state to sound names, and `SOUND_CUES`, the queued animation each sound
  waits for; `App` puts each sound into its animation queue just before that animation; and
  `lobbySounds`, `playerJoined` for a name the last lobby packet did not have, but none for a
  rename, a list of the same length with one place changed) and
  `SoundControl` (the speaker button and volume slider over the right end of the lobby's and the
  game's headers, fixed at the window's top after the header in the markup (above), above the
  prompt overlay, with Lucide icons from `lucide-react`; the login page's site header has none).
  The clips are in `src/assets/sounds/`, an Ogg Opus and an MP3 per sound, each credited in `docs/SOUND-CREDITS.md`. Spectators are in
  `src/spectator/`: `spectatorStatus` (the status lines a spectator gets in place of prompts, naming
  the players), `watchers.ts` (#142: `Watchers`, `NO_WATCHERS`, `watchersOf(watchers,
  spectatorCount)`, which reads a packet's `watchers` as far as it is well formed and one without
  them, an older server's, as `spectatorCount` unnamed, `watcherCount`, the names and the unnamed
  together, and `unnamedLine`, "and 1 more, not signed in", or "2 not signed in" with no name;
  `App` keeps each lobby and game packet's as `watchers` and hands them with `discordAccounts`
  through `LobbyScreen` and `GameScreen`) and `SpectatorCount` (Lucide's eye and `watcherCount`,
  at the left of the lobby and game headers, nothing while nobody watches; `SpectatorCount.css`).
  The eye and the number (`.spectator-face`, never pressed itself) are drawn where they always
  were, with `button.spectator-toggle` over them: the header's height, and a 44px target in the
  stacked query that hangs below a shorter header, as the speaker does; named "3 spectators
  watching", with `aria-expanded`, and titled "3 watching" while the list is closed. A never-drawn
  `role="status"` (`.spectator-status`) says the same, so a screen reader hears the count change. A press opens `WatchingList` under it, over the page
  (`.watching-list`, a region "Watching", z-index 50: above the roster's pill, under the prompts'
  overlay, so nothing else moves): WATCHING and the count, a row per name, the viewer's own
  marked "(you)", each with its watcher's `DiscordPill`, a link to their profile, where the
  packet's `discord` has one (so never for a signed-out viewer), then `unnamedLine`. It is inside
  the window at every tested size, no wider than 400px, and scrolls inside itself when it is
  longer than the room under the header. The eye again, a press outside, or Escape closes it
  (Escape gives the focus back to the eye from the list or from nowhere, never out of a prompt), and the next watcher after nobody finds it closed. A
  spectator's name is `""`, and the `spectator` cookie takes a reload straight back to
  watching. Playwright tests live in `frontend/e2e/`, in four projects: `desktop`
  (`no-scroll.spec.ts`: at `DESKTOP_SIZES` and in the `NARROW_WINDOWS` no scroll, every board at
  least its `BOARD_FLOOR`, the tracker exactly its reserved height and the boards unmoved by the
  longest status; wide twelve-character names fit there and at `SQUARE_DESKTOPS`; at all three
  the decks column keeps its order, the counts box above the draw pile on desktops and between
  the piles in the narrow windows, clear of every pile's cards; every media query
  parses and the phone-only query exists, found by what it matches), `firefox` (the same no-scroll
  tests, since Firefox rounds the layout differently, the header-fit tests of `sounds.spec.ts` and
  `spectator.spec.ts`, `prompt-close.spec.ts` and `button-press.spec.ts`), and
  `phone-360`/`phone-412` (Galaxy S8 and Pixel 7 emulation, `phone.spec.ts`: the game fits without
  scrolling, in order, with 44px targets, for players and a spectator; at 320x568 it keeps the
  phone layout and only scrolls down, for both, and `phone-360` also checks the login page and the
  lobby there; the login page fits without scrolling in each of `LOGIN_STATES`, with 44px targets
  (SIGN IN WITH DISCORD, TEST SIGN-IN, CHANGE NAME and Sign out among them, and the header's links,
  `smallLinks` in `e2e/layout.ts`), 16px field text and unwrapped button labels; the lobby tests (the lobby fits without scrolling for each of
  `longestLineViewers`' seven viewers, each with its note, with 44px targets, 16px field text,
  bot rows a person's row's size (`botRowMismatches`), the bots' level it should see
  (`skillShown`), its BOT SKILL row or line on one line (`skillRowLines`) and, for a player, the
  four buttons two rows of two (`playerButtonRows`), held sideways too, where one row would fit,
  the roster first, the busy bubble at 320px, and `checkNamePrompt` for CHOOSE A NAME on the login
  page and over the lobby, after which PLAY INSTEAD takes a seat at once, and for CHANGE NAME on the
  login page and in the lobby: 44px targets, 16px field text, unwrapped labels, both buttons on one
  row and twelve characters at most); a phone held sideways gets the phone layout; and a tap
  opens each roster row's Discord pill, with no link, under or over its row, whole inside the
  window (`rosterPillProblems`), in the lobby and the game, with no line under any name, a tap on
  another row moves it and a tap elsewhere closes it, at 320x568 too in `phone-360`; and a tap on
  the eye opens the watching list (#142), ten twelve-character watchers with
  `LONGEST_DISCORD_NAME`, `e2e/fakeGame.ts`' `watching()`, inside the window
  (`watchingListProblems`), scrolling inside itself, with 44px targets and no sideways scroll, and
  a tap on the header's title closes it, at 320x568 too in `phone-360`).
  `no-scroll.spec.ts` also has a lobby test, for the same seven viewers, each one's buttons checked
  by label (`actionLabels`, an icon-only button by its accessible name), a spectator's note by its
  text, its roster rows and bot rows (`botRowMismatches`), the buttons 44px targets at every
  size, the level it sees (`skillShown`), the BOT SKILL row or line on one line at every size
  (`skillRowLines`) and a player's four buttons one row exactly where they fit and two rows of two
  everywhere else (`playerButtonRows`: today one row in every narrow window and two rows of two at
  every desktop size, and a column a px wider than the four makes one row and a px narrower two
  rows of two), and a login page test per state (the header, the cards and the footer in order, 44px
  targets, the header's links among them, and 16px field text, and Sign out's box clear of CHANGE
  NAME's, `accountTargets`), both at
  `DESKTOP_SIZES`, `SQUARE_DESKTOPS` and the `NARROW_WINDOWS`, and so is its roster Discord
  test (#141): from scripted packets whose `discord` (`e2e/fakeGame.ts`' `discordAccounts`) gives
  every player `LONGEST_DISCORD_NAME` and a `data:` picture, every row the mouse is over, in the
  lobby and the game, shows that username and its title under its name, its picture drawn, the
  line, picture and username inside the name's column and the row, the username whole or cut at
  the column's end, never squeezed, no pill open (`e2e/layout.ts`' `rosterDiscordLineProblems`), no
  row nor the boards moved once the new size has settled, and its own detail line back after
  Escape; and in short windows with a mouse (1280x480 and 900x480, the phones' compact rows), every
  row's pill opens under or over it (`rosterPillProblems`) and is still that row's once the mouse
  has crossed the gap onto it 2px at a time (`crossOntoPill`). Its watching list test (#142) opens
  the header's eye at every one of those sizes in the lobby and the game, with `watching()`'s ten
  watchers: the list inside the window and over the page (`watchingListProblems`), every row,
  pill and username inside it, 44px targets where the stacked query matches, and nothing moved
  (`settledPageBoxes`), then Escape closes it. The viewers are the host (the bot
  stepper, both off at ten people, START GAME and the BOT SKILL row's three, `HOST_BUTTONS`) and a
  guest (the four player buttons), a
  signed-in spectator (PLAY INSTEAD, off in the full lobby) and two signed-out ones, on a server
  with Discord sign-in and one without (`/me` stubbed), all in the full lobby at NORMAL, the
  longest level's word; and, in a lobby of
  nine people and the bot its host's stepper added (ten seats), whose host presses HARD, its host
  and a signed-in spectator who watches after the press and sees HARD (each viewer's `skill`),
  with the longest lines too, whose PLAY INSTEAD's `/check-login` failed: its note, `CONTACT_ERROR`, is the longest a spectator gets (one
  line on desktop, with 220px or more to spare; two on phones, with 170px to spare at 360x740 and
  27px at 320x568, on Linux too). The host's lobby is the tightest: with its BOT SKILL row (63px
  on phones, one line with 50px of its width to spare at 320x568 on Linux, so its label never
  shortens) it has about 28px of height to spare at 360x740, and 39px at 990x793, the same in the
  Linux image. The login tests open the page with `longestLogin(page, state)`
  (`e2e/lobby.ts`): each state at its fullest from stubbed requests, the longest error under every
  card and, signed in, a twelve-character name and `LONGEST_DISCORD_NAME` (32 m's, Discord's
  widest; "signed in, short Discord name" puts Sign out on the line just under CHANGE NAME). The
  thinnest fits are the signed-in login page at 800x700, about 9px to spare, and on phones at
  360x740, where the site header takes about 77px and the widest Discord username three lines,
  about 15px, from the phone page's 8px bottom padding (`LoginScreen.css`; the same in the Linux
  image): an added line fails there first. `lobby-switch.spec.ts` (`desktop`
  and `phone-360`) plays the seat switch in a real lobby: watching instead and playing instead, a
  full lobby, a taken name (a first sign-in from watching gets CHOOSE A NAME over the lobby, which
  refuses the host's name), the host passing on, reloads, the grace window, and a game started
  right after someone watches instead (both grace-window tests fail when their timing missed the
  window). `accounts.spec.ts` (`desktop` and `phone-360`) signs in, names and renames in the
  browser: signed out (JOIN and CREATE LOBBY off, WATCH works, SIGN IN WITH DISCORD's link carries
  the code), the first sign-in's CHOOSE A NAME, renaming on the login page and a taken name, a
  rename in the lobby that another player sees at once with no join sound, no CHANGE NAME in a game
  and the server's 403 there, a signed-out spectator's SIGN IN TO PLAY link, and a signed-in
  spectator's PLAY INSTEAD with no prompt. `tracker.spec.ts` (`desktop`) checks the lit step
  against the status line.
  `term-timer.spec.ts` (`desktop` and both phone projects) plays the END TERM countdown from a
  scripted socket for the president (pause and resume), another player and a spectator, checks it
  stands beside END TERM at every tested size and on a phone held sideways, clear of the rest of
  the table (with 8 discards, the most a game holds at END TERM without vetoes) and moving
  nothing, checks on phones that it stays on top of the 11 discards vetoes can leave, and
  (`desktop`) lets the server end a real game's term after 10 s.
  The scripted sockets record what the page sends (`received`).
  `prompts.spec.ts` runs in `desktop` and both phone projects (`phone-360` also at 320x568); it
  opens every prompt from a scripted game socket (`e2e/fakeGame.ts`), and at every size checks that
  it has its three parts, that the card is inside the window, 16px clear of the header and of the
  window's bottom, that its title and its button are in view without scrolling while the box
  itself never scrolls, and that the line above the buttons shows exactly when the middle scrolls
  (and, on an upright phone, that the card is the window's width less 32px). A prompt taller than
  the window (the vote with both warnings at 1280x600 in `desktop` and on a phone held sideways,
  and the portrait picker, on a phone held sideways too) scrolls its middle to its end without
  moving its title or its buttons, and the role alert, which fits at 1600x900 and on a phone held
  either way, shows no line and no overflow (a scroll bar's width cannot be measured, as headless
  Chromium hides them). The policy alert's middle, sampled every frame while its folder turns
  over, never scrolls (at 1920x1080 and 1600x900 in `desktop`, and at each phone's size), and a
  prompt that opens over a scrolled phone page has its title and CONFIRM in view. CHANGE NAME's
  field label has the lobby's invite label's font, weight and colour, and its focused field the
  orange border.
  `prompt-close.spec.ts` runs in every project: after the role
  alert's OKAY, a vote closed by the server's OK, the policy alert (then END TERM, which must take
  the press) and the portrait picker in the lobby, the overlay stops being drawn within the
  fade-out (a screenshot with it against one without, both in CSS pixels: looked at once the
  fade's 1 s has passed, and gone within 2.5 s of the press or OK that closed it returning), stays
  gone (looked at again a second later, for up to 5 s while the page under the box settles), and
  lets presses through to the page; END TERM also takes a press (a tap on phones) 300 ms after the
  policy alert's OKAY, while the alert fades out. Each look measures again until the box is gone
  or its time is up through `e2e/measureUntil.ts`, which counts a measurement by when it began
  (when its first screenshot was asked for), however long it then took to return, where
  `expect.poll` failed on a call still running at its timeout (#97); `measureUntil.spec.ts`
  (`desktop`, no page) checks that rule on a clock it moves. The first look waits out the fade
  because a measurement's hidden screenshot (`transition: none`) cancels the box's running
  `visibility` transition, which would end the fade early. `button-press.spec.ts` (`desktop` and
  `firefox`; a phone's touch adjustment never missed) holds mouse presses for 150 ms on END TERM
  and on the veto prompt's REJECT, 1px and 3px below the top edge and 2px into the shadow and at
  its foot (the shadow found by its colour in a screenshot), and checks that each click reaches
  the button and that, in no frame of a held press, REJECT's box or ACCEPT's beside it moves. It
  measures a button once the page's images have loaded, and checks that no button eases its size
  or place (a transition on anything but a colour) as the game page appears (END TERM, the
  president's countdown chip and the header's speaker did in Firefox). `sounds.spec.ts` runs in every
  project: no sound and no `AudioContext` before the first trusted gesture, each sound in step with
  its animation, and the header control's fit (inside the header's box and as tall as it, as it is
  fixed over it, beside it in the markup: the specs find it as `.sound-control`, never inside
  `header`), touch targets, keyboard use and saved settings, in the lobby and the game (the login
  page has none), and that the speaker stays usable over a prompt on a scrolled page (at 320x568
  in `phone-360`, held sideways in `phone-412` and at 900x480 in `desktop` and `firefox`, where
  the page scrolls: the header at the top under the prompt's dim, the prompt's card 16px clear of
  it, the speaker's button at its centre, and a press mutes).
  `pinned.spec.ts` (#140, Phase 29A; every project, `firefox`'s `testMatch` too) checks the pins,
  every scroll by `window.scrollBy` 100px at a time with two frames after each, never the mouse
  wheel: `clip` still shows a page too wide (the scroll width and `statsPageProblems`); the site
  header stays at the top with its height on the login page at 320x568 (`phone-360`) and on every
  stats page at every `statsSizesFor` size, scrolled 600px (a page taller than the window must have
  scrolled, and every page but the not-found one is somewhere), the band right under it on desktop
  and in tall windows, and `checkStatsPage` passes scrolled; the lobby's and the game's header
  stays at the top with the speaker where it was, scrolled to the end (at 900x480 in `desktop` and
  `firefox`, at 320x568 in `phone-360` and held sideways in both phone projects); the phones'
  slid-away band's room takes no press (a tap 10px under the header opens the game row's link
  there); a tall bar (GAMES with every player chosen, at 915x412 and 320x568) stays inside the
  window and scrolls inside itself without moving the page; a focused control lands below what is
  pinned (GAMES at 100 a page, Shift+Tab from the last row until the page has scrolled up five
  times: wholly below it in Chromium, at least 8px of it below it in Firefox; and Next from the
  bottom of page 1 brings the summary in under what is pinned); the bar
  slides away on phones (hidden, under the header, no shadow, after 600px down; back after 40px up;
  kept by a keyboard focus on the switch, not by a tap) and never at 1600x900; a tapped text field
  (PLAYERS' search box, at the phone's width and 568px tall) keeps it shown, and once blurred a move
  down hides it; and a roster pill
  opened from a row just under the game's header never covers the header.
  `spectator.spec.ts` plays a scripted game to a spectator (no prompt before the victory screen, the
  status lines, the sounds), plays a real game whose spectator frames it scans for secrets
  (`e2e/driveGame.ts` seats raw-socket players; `e2e/secrets.ts` mirrors the backend's list), and
  checks the count and its button fit every header. Since #142 it also checks, in every project,
  that a press on the eye opens the list of who is watching (the heading and count, the names, the
  last line and the pills' links), moving nothing, and that the eye again, a press outside and
  Escape (focus back on the eye) close it, in the lobby and the game; a spectator's own list, its
  name marked "(you)", and one with no `discord`, which shows no pill; and (`desktop`) a real
  lobby's list naming a signed-in spectator and counting a raw signed-out one. `startGame` (`e2e/lobby.ts`) joins one raw spectator by
  default, and the no-scroll and phone tests also measure a spectator's view. `settle`
  (`e2e/lobby.ts`) fails when the web fonts do not load; the app serves them (`src/fonts.css`),
  so the browser tests need no network access. They serve on port 4545, or on
  `E2E_PORT`, which gives runs in two worktrees at once a port each: a run waits for any server on
  its port to answer `/ping` while it builds, so two on one port can test the wrong code. A page
  with a route (`stubStats` adds one) keeps no HTTP cache, so every load, a reload too, downloads
  the fonts again, and one that swaps in after a scroll moves it, as Chrome's scroll anchoring
  follows the text above: a test that scrolls after a load settles the page first (#98).
  `playwright.linux.config.ts` runs the same projects in Playwright's Linux image against a jar
  already serving on the host with `TEST_SIGN_IN=true` (`DEVELOPMENT.md`, "Browser tests on
  Linux"): Firefox where it will not launch on macOS, and the layouts with CI's Linux fonts,
  which set each letter at a whole pixel's width. Playing needs an account, so
  `playwright.config.ts`'s `webServer.env` sets `TEST_SIGN_IN`
  (nothing else does), and every player signs in through `e2e/accounts.ts`: `signInPage` posts to
  the test sign-in with `page.request`, so the page's context keeps the `session` cookie (`null`
  for an account with no name yet), `signInRaw` signs in with `fetch` and returns the cookie, and
  `playerSocket` opens a raw player socket with that cookie and the server's own `Origin` (Node's
  own WebSocket takes headers), resolving on the server's first packet. `stubMe` (with `signedInMe`
  and `signedOutMe`) stubs `/me` for scripted pages. Names are unique across accounts and the tests
  run in parallel against one server, so every name a real server sees comes from
  `uniqueName(stem)`: exactly twelve characters, two of the stem, a space and nine digits, the run's
  three (`E2E_RUN`, which `playwright.config.ts` sets once per run, so a later run against the same
  jar takes none of an earlier run's names; set it to three digits to make a run's names again), the
  worker's two and a count's four. `createLobby`, `joinLobby`, `joinGuests` (which returns each
  `Guest` with its name), `startGame` and `driveGame.ts`'s `openTable` (whose lobby is made with a
  signed-in `fetch`) sign their players in; the scripted pages of `e2e/fakeGame.ts` stub `/me`
  signed in and carry `you` in their player packets. The server closes a
  `/game` socket after 30 s with no traffic either way, so the client pings every 20 s
  (`PING_INTERVAL`); `connection.spec.ts` (`desktop`) holds a quiet lobby's socket open for 35 s.
  `reconnect.spec.ts` (`desktop`) cuts a player's connection mid-game through Playwright's
  `routeWebSocket`: with the browser noticing and the server's end left open, with no network for
  2.5 s, and with neither end noticing. Each time, the server replaces the dead socket. The scripted
  sockets of `e2e/fakeGame.ts` answer pings (`answerPings`), and `FakeWatch.down` refuses new
  sockets as `LOBBY_GONE`, so the page gives up at once. `recorder.spec.ts` (`desktop`) plays a
  real game to its end through `e2e/driveGame.ts` and finds its record in `GET /api/stats/games`,
  its keys in the spec's order, format 2 with `botSkill` null (seven people), with no account ID
  in the body. `driveGame.ts` plays with `GameDriver`'s moves, its nominee too (`nominee(g,
  roles)`, exported): after three fascist policies Hitler is passed over unless nobody else may
  be chancellor, so a game of five can end with Hitler elected, and with nobody to nominate it
  throws rather than send no `target` (#94); `driveGame.spec.ts` (`desktop`, no page) checks it on
  hand-built states. The state comes from the first seat's packets, but a hand only from its
  holder's own (`latestFor`, waited for in `handFor`), and every seat's packets are checked for
  another seat's hand or peek (`handsLeaked`, `handsHeld`), which `hands.spec.ts` (`desktop`, no
  page) asks of a real game of five. `e2e/fakeGame.ts`'s victory packet
  carries `FAKE_GAME_ID`. The stats specs (`stats-*.spec.ts`, which run in all four projects:
  `firefox`'s `testMatch` takes them) share `e2e/stats.ts`: `statsSizes` (`DESKTOP_SIZES`,
  `SQUARE_DESKTOPS`, the `NARROW_WINDOWS` and `PHONE_SIZES`, 360x740, 412x915 and 320x568) and
  `statsSizesFor(project, viewport)` (all of them in `desktop` and `firefox`, the project's own
  viewport on a phone, and 320x568 too in `phone-360`), the rating history's `CROSSHAIR_GAME`,
  `crosshairTooltip`, `pointAt` (a tap in the phone projects, a hover in the others) and
  `expectTooltipInsideChart`, `busiestPlayer(data)` (the player in the most games, the lowest number
  of a tie), `stubStats(page, data)` (routes
  `/api/stats/games`), `waitForPage(target, state?)` (#153: `target.waitFor`, `visible` or
  `attached`, up to the test's time; the first wait after the browser loads a stats page, a
  `goto`, a `reload`, a plain link or back from another document, in the stats specs and
  `pinned.spec.ts`, never a locator `expect`, as each poll of one that finds no element also
  takes an ARIA snapshot of the whole body in the page for its error message: a poll that just
  missed the stats page's one task that draws every section snapshotted all of them, which with
  eighty players kept Firefox's main thread busy past `expect`'s 5 s; a first `toHaveCount`,
  which takes none, stays, as do the `toPass` loops that reload a page until the server's record
  is in, and the `expect`s after `waitForPage` poll a page already drawn), `bigStatsData()` (the same 400
  games on every call, from a seeded generator:
  players 1 to 10 named `WWWWWWWWWW01` to `WWWWWWWWWW10`, `big-001` to `big-400` four an evening
  every third or fourth evening from 6 Oct 2025, sizes cycling 5 to 10, one or two CPU seats in
  every seventh, Hitler among them at least once, every 25th unfinished and the rest cycling through the four
  endings, `big-200` also incomplete and opening with `restored`, each timeline played by the rules:
  rounds, votes, the tracker, which only a policy puts back, and chaos, cards, vetoes, powers by size, the term's end, by the
  countdown in every fifth, pauses, dropped connections, reshuffles, and the board in the last
  `enact`; and both record formats, as an upgraded database holds them: `big-001` to `big-200`
  format 1 with no `botSkill` key, `big-201` to `big-400` format 2, `botSkill` null without bots
  and otherwise `BOT_SKILLS[floor(number / 42) % 3]`, the levels in turn by sixes of CPU games,
  drawing nothing from the random source; later phases assume nothing else about it),
  `statsPageProblems(page, scope?)` (what is wrong at
  the current size: `sideways`, the page's own `scrollWidth` past the window, and anything past
  either side but inside a box that scrolls sideways
  itself, never `body`, `.stats-screen` or `.stats-main`; `outsideCards` (#109), every shown
  `table.ranked-table` in a `.stats-card` more than 1px past that card's content box (its box less
  its border and padding), which no scroll region excuses, so a ranked table that makes one scroll
  counts too, named by the card's `.stats-card-title` at any level; and in the stacked query,
  controls under 44px, but for a
  link inline in a sentence of a `p` and never one in a table cell, and field text under 16px;
  with `scope` (Phase 29C-A), a CSS selector that must match an element, every check but the
  `scrollWidth` looks only inside `.stats-top`, the pinned header and bar, and the scope, while
  the `scrollWidth` counts wherever it comes from, though App.css's `clip` keeps a real page's
  from passing the window: a part of the page outside the scope is that part's own spec's to
  check),
  `checkStatsPage(page, size, scope?)` (sets the size, waits two frames, and expects none; every
  stats spec
  checks its pages with it and writes no sideways or fit check of its own but the one below and
  the Players panel's, which lies over the page, where no page check looks: `stats-engine.spec.ts`
  holds it inside the window and the column),
  `WholeTable` and `expectWholeTables(page, tables, size, scope?)` (#109: each table's
  `ScrollRegion`, found inside `scope` where one is given, no
  wider inside than its box at `size`, but at the table's `scrollsAt` sizes, `WxH`, those it
  scrolled at before its heads sorted (#99 dropped the phone projects' own sizes, which only the
  phones' other font build had made scroll on Linux); `checkStatsPage` lets a region scroll, so a
  table whose arrows took the room it fitted in would pass it: the tables that did so are held
  by it, after
  `checkStatsPage`, in their tabs' specs, below), `card(page, name, scope = ".stats-main")`
  (Phase 29C-A: the region named `name` exactly inside `scope`, as a card's title can repeat
  across a page or hold another's as a part) and `dataCard(page, slug, scope = ".stats-main")`
  (the `[data-card="slug"]` cell inside it; each tab's spec, `stats-overview`, `-roles`, `-votes`,
  `-activity` and `-records`, declares `const SCOPE = sectionScope("<tab>")`, its section of the
  stats page (Phase 29C-B; `stats-rivals` gives each of RIVALS and ENDINGS its own `scope`, and
  `stats-sort` each test the section it opens), and passes it to every
  `checkStatsPage` and `expectWholeTables` and every look-up of a card, a cell, a chart or a
  heading by its name or slug, while the pinned bar's chips and switch are looked for on the
  whole page), the one stats page's helpers (Phase 29C-B: `sectionScope(tab)`, `#stats-<tab>`
  from `routes.ts`' `sectionId`; `headingGap(page, tab)`, the section heading's top less App.css's
  computed `scroll-padding-top`, 0 where a scroll into view lands it just under the bar; and
  `pressPinned(page, target)`, which presses a control in the pinned top where it is drawn, a tap
  on phones and a mouse click elsewhere, a section button first shown by its row's own sideways
  scroll, never with Playwright's `click`, which first scrolls the control below
  `scroll-padding-top`, where nothing pinned is, and so moves the page), `STATS_ONLY_STRINGS` and
  `downloads(page, path)` (every same-origin response of a load, with scripts' and stylesheets'
  text). `stats-shell.spec.ts` checks `bigStatsData` (its formats and levels too) and the page
  check itself (a ranked table over its card's padding or in a scroll region it makes scroll
  among what it catches, one within 1px of its card's content box, hidden or in no card not, a
  card whose title is an `h4` named; with a scope, a wide element caught inside the scope and in
  the pinned top and not elsewhere, a ranked table over its card caught inside the scope and not
  outside it, a page without `clip` that scrolls sideways caught whatever the scope, and a scope
  that matches nothing refused), every shell page at
  every size (the loading and error lines too), a twelve-character name of wide letters inside its
  line at 320px, that the game's first download holds no stats code and fetches the clips while the
  stats fetch their chunk and no clip, the header moving in place, the login page's header
  matching the stats' at every size (its box, the title's and each link's, PLAY marked, no
  speaker), and back, forward, reload and a deep link (back to `/stats` showing `#stats-overview`
  with OVERVIEW lit). `stats-game.spec.ts` checks the game page at every size against `bigStatsData()` (its
  largest game, ten twelve-character names voting, its first incomplete and first unfinished
  games, its largest format 2 game with bots, whose facts end with their level, and an unknown ID; at every size each line and name inside its card's padding, and on
  phones each round's block at least the window's width less 32px), a round's 6px edge in its
  policy's colour and its lines' 4px spacing, All games moving in place from the not-found page,
  and (`desktop`) a real seven-seat game's page
  opened by its `gameId`: a block per round, the first election failed, a decision's time and the
  accepted veto. `stats-engine.spec.ts` checks the stats page's bar at every size
  (`checkStatsPage(page, size, ".stats-top")`, closed and with the open panel of ten
  twelve-character chips, at 320x568 too), that the open panel stays inside the window, and on
  desktop and in tall windows lies over the page (the section buttons unmoved) `PANEL_GAP` under
  its button, from its left, inside the page's column and `PANEL_MARGIN` above the window's bottom
  (both mirrored from `FilterBar`), every chip inside it, that eighty players scroll inside the
  panel at 1280x720 and 820x1180 (sixty fit at 1280x720 in the bar), a wheel over it leaving the page put (`desktop` and `firefox`), that the closed bar is
  as tall with ten long names as with three and, off phones, the button and the switch on one
  line, that PLAYERS' and a player page's switch-only bars keep what `development` drew before the
  dropdown (`SWITCH_ONLY`, by layout: the height of the bar's content box and the places in it,
  and, while the bar is in the page's column, its place and padding there), that the chips and
  the CPU switch change the address and follow back and a reload with the panel open, that the
  Players dropdown opens and closes at every size (its words by layout, a chip keeping it open,
  Escape, a press outside and a Tab out of the filter, to the search box (Phase 29D), closing it and, on phones, a finger's drag outside scrolling the page
  and closing nothing, sent through Chromium's own touch events), that every
  flex or grid child with text in the pinned top or the page can shrink, that the grey controls,
  the section buttons not lit among them, share one look (a Tab from the switch passing the
  search box on its way to them), and, on
  `charts.css` alone, that a tooltip keeps its width at either edge and a hovered bar is
  outlined. `stats-overview.spec.ts` checks OVERVIEW at every size against `bigStatsData()`
  two days after its last game (twelve-character leaders, CPU games off and on), that its numbers
  follow the chips, the CPU switch, back and a fresh load, and that a hover or a tap on the rating
  history puts a crosshair on a game, its tooltip naming the game and every shown player's rating,
  highest first (all ten players'), with a dot per row, the 1500 line and three days under the
  plot, the tooltip whole inside the chart's image (`expectTooltipInsideChart`) and the page at
  every size and at the right edge of a 320px phone too; that a legend press hides a line (gone
  from the crosshair's rows, the page still fitting) and another brings it back; that the keys
  move it (`desktop` and `firefox`); and that a tap outside clears it (the phones). `stats-games.spec.ts` follows the login page's header to the stats (same tab), checks the
  lobby has no stats link and that GAMES' and PLAYERS' old addresses (`/stats/games…`,
  `/stats/players…`) move to their new ones with their query (`desktop`), finds See this game on the victory screen, a 44px
  target on phones, checks GAMES at a hundred a page and with every filter set at every size,
  that format 2 rows' tags and link names give their bots' level (all three on the first hundred)
  and format 1 rows say only Bots (the third hundred), that no bots tag takes a second line at
  320px, on GAMES or in a player's latest games (`brokenTags`), and
  twelve-character names inside their columns and chips at 320px; on `desktop` it goes through a
  filter, a page, a game and back, forward and reload by the address, then a filter change that
  keeps the scroll position (#98: from the reload on every font comes a second late,
  `LATE_FONT_MS`, the page is settled before the scroll, and the position is read once the fonts
  are in and two frames drawn, `scrollYOnceStill`). Also on `desktop`, it plays a real game of
  seven through `driveGame.ts` whose victory screen opens its page and which GAMES lists under its
  first seat's player. `stats-roles.spec.ts` runs `checkStatsPage` on ROLES & CARDS at every
  `statsSizesFor` size against `bigStatsData()`, with CPU games and without, with all seventeen
  cards shown, and the Role split, Given one of each and Vetoes asked for tables whole in their
  cards at every size and Forced Fascists at every size but 320x568
  (`expectWholeTables`), checks
  that a wide
  table scrolls inside its card at 320px (`phone-360`), that two twelve-character names differing
  only in their last letter are drawn whole inside a split table's name column at 320x568 (by the
  text's own boxes, not its `textContent`), and that its section button (`pressPinned`) brings its
  heading just under the bar (`headingGap`), its groups `h3`, keeping the filter.
  `stats-activity.spec.ts` opens ACTIVITY with the clock
  (`page.clock.setFixedTime`) an hour after the latest game and checks it at every size, with CPU
  games and without (no chart
  outside its card, no wrapped button label, the charts drawn, and Decision times whole in its
  card at every size but 700x900 and the three phones', `expectWholeTables`), a tooltip on a hover or a tap of
  the day-of-week chart and of a heatmap day, and (`desktop`) the arrow keys, PER MONTH, and with
  `timezoneId` that a game across midnight UTC is Saturday's in Auckland and Friday's in Los
  Angeles, and (`desktop` and both phone projects, #99) that twenty loads of it, each in a
  context of its own, draw Decision times alike once `settle` has the fonts (each head's width,
  and each name's cell width and the characters its lines break before) and ask Google Fonts for
  nothing. `stats-rivals.spec.ts` checks RIVALS and ENDINGS at every size against
  `bigStatsData()` (every flex or grid child with text able to shrink, on phones every
  `table.player-matrix` row 44px tall, and ENDINGS' two tables whole in their cards,
  `expectWholeTables`, wherever they fitted before #109: the Liberal win rate by player count at
  every size but 820x1180, 800x700 and the three phones', and Game length at every size but
  820x1180, 800x700, 360x740 and 320x568),
  and on phones that RIVALS' matrices scroll inside their cards with the names held in view and
  leaving room for the columns. `stats-votes.spec.ts` checks VOTES & POWERS at every size, with
  CPU games and without (JA RATE's table whole in its card at every size but 1024x1366, 700x900
  and 320x568, and TIMES INVESTIGATED's, VETOES AS PRESIDENT's and SURVIVAL's at every size,
  `expectWholeTables`), every card's `NO_GAMES` under a filter that counts no game,
  INVESTIGATIONS' longest value wrapping in at least half its table at 320px, and that every flex
  and grid child of the tab with text can shrink. `stats-records.spec.ts` checks RECORDS with
  `checkStatsPage` at every `statsSizesFor` size against `bigStatsData()`, with CPU games and
  without, its game link 44px both ways, and (`desktop`) that See the game opens one of its games,
  and with `timezoneId` that a
  game from 23:30 UTC on 31 October, won by Ann and Bo, makes them November's players of the month
  in Paris and October's in Los Angeles. `stats-names.spec.ts` (Phase 22A) opens the stats page
  once (every section's address draws the same page), GAMES, a game page, PLAYERS and a player's
  page against `bigStatsData()` and checks each with `checkStatsPage` at every `statsSizesFor`
  size, and where the stacked query matches that no two name links in one column of a table in
  `.stats-main` overlap (`overlappingNameLinks`) and that names in seat lists (GAMES' rows, a game's
  header, ENDINGS' games) are 44px targets; that a name in GAMES' last row opens its player's page
  (not the row's game) at its top; and that a counted game's page shows its Elo line and an
  unfinished one's none. `stats-players.spec.ts` (Phase 22B) checks PLAYERS (with CPU games and
  without; with `?players=2,3` it lists every player, shows no player chooser, and its switch
  leaves only `?cpu=1`; with a search typed and a column sorted too), the busiest player's page
  (with at least one trophy) and an unknown
  player's page with `checkStatsPage` at every `statsSizesFor` size against `bigStatsData()`;
  that PLAYERS' search box stands left of the switch on desktop and above it on phones, that
  typing in it narrows the rows, ignoring case, and that a head's press sorts the rows and a
  second turns them round;
  that a name in GAMES opens its player's page at its top; that All N games opens GAMES filtered
  to the player, every row on its first page naming them; and that the page's CPU switch adds
  `cpu=1` to the address and counts the CPU games the header's `+N` left out, and that All N
  games keeps a space before its arrow on phones; and that a hover or a tap on the Elo card's
  chart names a game and the player's rating after it, with no legend, the 1500 line and three
  days under it, inside the chart and the page at every `statsSizesFor` size. Phase 28's cases: with `/api/stats/discord`
  routed to every player with `e2e/accounts.ts`' `LONGEST_DISCORD_NAME` and a `data:` picture
  (Discord's image server aborted), the busiest player's page shows the pill, linking to their
  profile, with the line outside `.player-title`, and at every `statsSizesFor` size passes
  `checkStatsPage` and `pillProblems` (the username inside the drawn pill, which stays clear of
  the name and of the line under them); and,
  from the real server signed out, the route answers 200 `{"players": []}` with `no-store` and
  the page shows no pill. `stats-sort.spec.ts` (Phase 27A) opens the tabs
  against `bigStatsData()` an hour after its last game: OVERVIEW's Win rate card sorts by its heads
  with every row keeping its rank (by Games where the count has its column, by Player where the
  stacked query matches, whose count head and cells are hidden and whose lines under the names
  show), the power ranking sorts by Elo and a best week by Player; Enter and Space on a focused
  head sort it and the focus stays there (`desktop` and `firefox`); and a sorted card passes
  `checkStatsPage` at 320x568 (`phone-360`). Phase 27B's cases: ROLES & CARDS' Role split sorts by
  Liberal both ways, its "—" after every figure (`inOrder`), and Player gives its opening order
  back; its Liberal and Hitler heads keep `--textColorLiberal` and `--textColorFascist` (Hitler's
  its underline) before a press, sorted and, on `desktop` and `firefox`, hovered; a held head's
  focus ring stays inside its region (`desktop` and `firefox`): its outer edge, the button's box
  grown by its offset and width, inside its `ScrollRegion`'s box, and drawn inside the button
  (`outline-offset: -2px`), so without `ScrollRegion.css`'s rule it fails 4px past the left, and
  at 820x1180, where `SplitTable.css`' and `EndingsTab.css`' stacked-query rules draw every head's
  ring inside its button, so do the second and last heads' of Role split (Liberal, Hitler) and of
  the Liberal win rate by player count (Games, and Smoothed with the region scrolled to its end),
  the second's left edge under no held first-column cell (`ringPast`, `overRingLeft`); the
  Role split's, People's and ENDINGS' cases read their cells' figures through `figures(table,
  cells, figure)`, `cells` a selector inside `tbody`; RIVALS'
  People sorts by Nemesis's losses both ways; RECORDS' players of the month by Wins, then back to
  the latest month first by Month and round to the earliest; ENDINGS' Game length by Average
  length both ways, All still the last row, and the Liberal win rate by Win rate; and each of those
  four tables, sorted, passes `checkStatsPage` at 320x568 (`phone-360`). `stats-page.spec.ts`
  (#140, Phase 29C-B; every project) checks the one stats page against `bigStatsData()` an hour
  after its last game: the whole page passes `checkStatsPage` at every `statsSizesFor` size, with
  CPU games and without; each button brings its heading just under the bar (`headingGap`, within
  1px), with reduced motion too; a second press mid-scroll wins; the lit button follows a scroll
  in 100px steps, checked after each within a few frames, by `litSection`'s rule and the last section stays lit at the page's end
  (RECORDS, at 1600x900 too, and under a filter that counts no game); a section's address loads
  and reloads at its section; the fonts coming late (`desktop` and `firefox`: every font held back
  until the test lets it in, the load and the reload not waiting for the load event, which
  Firefox holds back for the fonts) land it again, but not after a wheel turn; back and forward return to the place left after a
  press, a link to a player's page and back from another document (with no clock, which would
  replace `performance`); a chip far down scrolls nothing (no `scrollTo`, `scroll`, `scrollBy` or
  `scrollIntoView` call), VOTES & POWERS stays lit and the same card is first under the bar
  (`scrollY` itself moves, as the sections above change with the filter and the browser's scroll
  anchoring keeps what is on screen in place), and back puts the place back there (each wait for
  the sections to catch up allowed `CATCH_UP_MS`, 20 s, as Firefox under a full run's load took up
  to 3.5 s); the bar stays shown through a press
  on phones; the buttons keep the filter; a section's address lights its button; and on phones
  the buttons scroll sideways in one row. It presses what is pinned with `pressPinned`.
  `stats-search.spec.ts` (#140, Phase 29D; every project) searches the one stats page against
  `bigStatsData()` an hour after its last game, typing into the field where it is drawn (focused
  with no scroll, then `insertText`): `rate` and `streak` show exactly their cards, each title
  matching and its part marked, each section's count on its button (the tabs' titles give
  `streak` 6, OVERVIEW 3 and RECORDS 3, and `rate` 7, OVERVIEW 1, ROLES & CARDS 4, VOTES & POWERS
  1 and ENDINGS 1), a section with none hidden and its button `aria-disabled`, and the status line,
  the page passing `checkStatsPage` searched at every `statsSizesFor` size; `*rivalry` and `t?me*`
  match whole titles, marked whole; `times` hides ACTIVITY's grid cells with no shown card (0×0)
  and the groups left with none (ACTIVITY's Games and Sessions and gaps, VOTES & POWERS'
  ELECTIONS AND VOTES, ROLES & CARDS' As president, As chancellor and Blame); the box stands
  after the Players button, its middle in line with the button's face, at the row's right end, and
  on phones on a line of its own under the Players line; a button at 0 does nothing for Enter, a
  press and (off phones) a modified or middle click; the charts come back at their cards' width
  once a search that hid them is cleared; `zzz` shows the no-match line and passes
  `checkStatsPage` at every size; a filter change, a press and back and forward keep the search,
  back restoring the place left and forward landing the section's heading; clearing, by Clear
  search and by Escape, brings the card first under the bar back under it (within 2px of the
  root's `scroll-padding-top`); on phones the field's text is 16px, the field and Clear search
  are 44px targets, the focused field keeps the bar shown through a scroll, and at 320x568
  (`phone-360`) the field takes its own line and the page passes `checkStatsPage`; and a reload
  forgets the search. That every ranked table stays inside its card's
  content box is `checkStatsPage`'s (`outsideCards`), which each tab's own spec and PLAYERS' run
  at every `statsSizesFor` size in all four projects, those with ranked tables (OVERVIEW, ROLES &
  CARDS, VOTES & POWERS, ACTIVITY, RECORDS and PLAYERS) with CPU games and without; that the
  split tables and ENDINGS' tables which fitted their cards before their heads sorted still do is
  those tabs' specs' `expectWholeTables`.
  No `e2e/` file imports `src/constants` or anything that does (`api.ts`, `App`): it
  reads `window` when it loads, which throws in Playwright's Node process; specs build stats paths
  with `routePath`. Shared helpers are `e2e/lobby.ts`
  (`waitForPlayers`, which counts the roster's people, `PEOPLE_ROWS`, since the heading counts
  bots too, `botRowMismatches`, `joinGuests`, with `pickLooks` false for guests who stay on the
  default portrait, `joinLobby`, `pickPortrait`, `longestLineLobby`, `longestLineViewers`,
  `actionLabels`, `skillShown` (the level the lobby shows: the host's pressed button or the line's
  level), `skillRowLines` (the lines the BOT SKILL row or line takes, by the middles of its
  parts' words, as a button's box holds its shadow below its face), `playerButtonRows` (the player
  buttons on each line, by their tops, and the room their column leaves beside the four at their
  own widths, or with `setRoom` the column first made to leave that room), each `LobbyViewer`'s
  `player` saying whether it has them,
  `longestLogin`, `accountTargets`, `lobbyStatusCard`, `waitForPrompt`, `watchLobby`, and
  `codeField`, the login page's one field), `e2e/accounts.ts`, `e2e/layout.ts` (`wrappedLabels` and
  `smallTargets`, which measure links drawn as buttons, `.button-link`, too, `smallLinks` for plain
  links such as the site header's, `smallFieldText`,
  `MIN_FIELD_TEXT`, `addPngDecoder` for page functions that read screenshots, `twoFrames`, and
  #142's `watchingListProblems` and `settledPageBoxes`, the header's, rows', boards' and lobby's
  main column's boxes once two frames agree),
  `e2e/soundLog.ts` and `e2e/measureUntil.ts` (`measureUntil` and `Timed`, a measurement's value
  and when it began). `App.css` clips
  `overflow-x` on `html` and `body`, so horizontal overflow shows only in the scroll widths, and
  the window scrolls the page (`pageHeight` measures the document and `body`). The client talks
  to its own
  origin (`src/constants/serverUrls.ts`; `wss:` on `https:` pages) unless `VITE_SERVER_ADDRESS` is
  set, and the dev server proxies the backend paths (`/check-login`, `/new-lobby`, `/ping`, `/auth`,
  `/me`, `/api` and the socket, `/game` exactly: its key is `^/game(\?|$)`, as a prefix key would
  take `/games` too, `devProxy.test.ts`) to `BACKEND_URL` (default `http://localhost:4040`). `VITE_*` variables
  live in `.env.development` (dev server only: `VITE_DEBUG`) and `.env.dev` (`--mode dev`), typed in
  `src/vite-env.d.ts`.
- `devops/`: host scripts for the database, each self-contained bash (it works copied alone, on
  macOS's bash 3.2 too) that works on the running container by its name through the `docker` CLI,
  needs only `docker` and `sha256sum` (or `shasum`), prints its steps as `==> …` and exits 1 with
  `Error: …` on stderr. `backup-db.sh` takes one `VACUUM INTO` snapshot beside the database inside
  the container, checks it there (`PRAGMA integrity_check` must print `ok`; its SHA-256), copies it
  out with `docker cp` and checks its SHA-256 again, then moves it into `BACKUP_DIR` as
  `secret-hitler-<%Y%m%dT%H%M%SZ>.db` with `<same>.db.sha256` (`<sha256>  <name>`, for
  `sha256sum -c`), deletes `secret-hitler-*.db` and `.db.sha256` files there older than
  `RETENTION_DAYS`, and runs `AFTER_BACKUP` as `sh -c "$AFTER_BACKUP" sh <new backup>`; a failing
  hook keeps the backup and exits 1. A failure before the move leaves no backup behind, and a trap
  removes the temporary files on both sides on every exit; a signal ends either script with
  `Error: …` (the backup holds one back while it moves its two files into place), and the
  restore's trap starts a container it stopped again, saying on which database. The retention's
  `find -H` follows a `BACKUP_DIR` that is a symlink. `restore-db.sh <file>` refuses a file
  without SQLite's 16-byte header, or with no `<file>.sha256` or one it does not match, before
  anything stops; asks for the container's name; stops the container; swaps the file in from a
  one-off container of the container's image ID (`docker run --rm --network none --user root
  --volumes-from`, the file mounted read-only: the copy is checked again, owned by uid 1000 and
  synced to disk before the `-wal`, `-shm` and `-journal` go and it moves into place, so a failed
  swap leaves the database as it was and the container starts on it); starts it; and waits for this start's
  startup line (`docker logs --since` its new `StartedAt`, since the logs keep earlier starts'),
  failing if the container stops or `STARTUP_TIMEOUT_SECONDS` pass. Settings (`CONTAINER_NAME`,
  `DB_PATH`, `BACKUP_DIR`, `RETENTION_DAYS`, `AFTER_BACKUP`, `STARTUP_TIMEOUT_SECONDS`) come from
  the environment, then from `devops/.env` beside the script (git-ignored; `devops/.env.example`
  documents each) or the file `ENV_FILE` names (which must exist), read and never sourced, then the
  defaults, and are checked before any `docker` call. `devops/tests/backup-restore.test.sh` runs
  its `stub_*` cases against a stub `docker` first on `PATH`, then its `real_*` cases in order
  against a container of the image (built from the checkout under a tag of its own, unless `IMAGE`
  names one) with `TEST_SIGN_IN=true` on a fresh volume, while test sign-ins keep it writing: the
  backup's checks and hook, refusals that leave the server running, and a restore that brings back
  every table's rows (`table_rows`, so tables later phases add are compared too). Every case reads
  an empty `ENV_FILE`, never `devops/.env`, and it runs from any directory. CI's `devops` job runs
  `shellcheck` on the three scripts first. The image installs `sqlite3` for the backup.
- `docs/`: `PLAN.md` (phased plan and progress), `superpowers/specs/` (design),
  `superpowers/plans/` (per-phase step-by-step breakdowns), `images/` (the README's screenshots,
  taken from a scripted seven-player game at 1600x900 and at 412x915 on a phone), `pr/` (each pull
  request's before-and-after screenshots, in a folder named for its branch;
  `pr/phase-25d-ladder-balance/` holds Phase 25D's tuning log instead).

## Commands

The Gradle 7.4.2 wrapper does not run on JDKs newer than 17. Java 17 comes from SDKMAN
(`17.0.21.0+9-tem`). The frontend needs Node 22.12 or newer (Vitest 5, jsdom 30); local is 24.
Change the frontend's dependencies with npm 11 (`npx npm@11 install …`): npm 10 drops the `libc`
fields from `package-lock.json`.

| Task | Command |
|---|---|
| Run backend (debug mode with test sign-in, `localhost:4040`) | `cd backend && ./gradlew runLocal` |
| Run frontend dev server (`localhost:3000`, against the local backend) | `cd frontend && npm install && npm run dev` |
| Backend tests | `cd backend && ./gradlew test` |
| Remake the stats pages' contract fixture after a change to the record's format (a new file every run; commit it with the change) | `cd backend && ./gradlew recordedGamesFixture` |
| Play all-bot games and print who wins at each table size (2,000 games a size, `-Pgames=N` for another count; `-Pliberals=LEVEL` and `-Pfascists=LEVEL` for each side's level, `-Pladder` for the ladder and balance pairings and their verdicts, `-Ppool=<file>,<file>` for two saved `-Pladder` reports' games together; runs differ) | `cd backend && ./gradlew botMatches` |
| Frontend tests (single run) | `cd frontend && npm test -- --run` |
| Browser tests (build the frontend and the jar, serve them on `localhost:4545` with test sign-in, or `E2E_PORT` beside another run; Java 17 active) | `cd frontend && npx playwright install chromium firefox && npm run e2e` (one project: `-- --project=phone-360`) |
| Browser tests on Linux (Firefox, or CI's font widths), against the jar serving on the host with `TEST_SIGN_IN=true` | `docker run … mcr.microsoft.com/playwright:v<version>-noble … npx playwright test --config playwright.linux.config.ts`, written out in `DEVELOPMENT.md` |
| Backend build (tests + fat jar at `backend/build/libs/secret-hitler-online.jar`) | `cd backend && ./gradlew build` |
| Frontend production build (type-checks the app and the browser tests, then writes `frontend/dist/`) | `cd frontend && npm run build` |
| The game's first download, each file `dist/index.html` loads gzipped and the total (after the build; a stats phase leaves it as it was) | `cd frontend && npm run first-download` |
| Whole app on one port (after the frontend build; `TEST_SIGN_IN=true` before `java` to sign in with test accounts) | `cd backend && ./gradlew jar && java -jar build/libs/secret-hitler-online.jar` |
| Image (repo root) | `docker build -t secret-hitler-online .` |
| Backup and restore tests (Docker running and `curl`; builds the image unless `IMAGE` names one) | `bash devops/tests/backup-restore.test.sh` |

`npm run dev:server` points at upstream's hosted dev backend, not anything this fork runs.

## Deploy

CI (`.github/workflows/ci.yml`) runs the backend and frontend tests, the frontend build and the
browser tests on every pull request into `development`, and keeps the Playwright report and traces
of a failed browser run as an artifact. On pull requests only, its `devops` job builds the
branch's image and runs the backup and restore test against it; `image` does not wait for it,
since it is skipped on pushes. It writes a build cache of its own (`scope=devops`) and reads that
and the `image` job's (the default scope, which only pushes to `development` write), so a pull
request's first build can take every step it leaves alone from `development`'s last build: one
that leaves the Gradle files alone downloads no dependency (#154), while `eclipse-temurin:17-jdk`
still names the image that build used and GitHub has not evicted its cache. The image's backend
stage downloads the jar's dependencies in a step of its own, `./gradlew downloadDependencies`
(the compile and runtime classpaths), the build's only request to Maven Central, which sometimes
answers 429 Too Many Requests for minutes at a time: Gradle tries a request again when it fails
to connect, times out or is answered 408, 429 or 5xx, and its internal
`org.gradle.internal.repository.max.tentatives`, 10 there (3 by default), gives it waits doubling
from 1 s to 256 s, about 8.5 minutes. The jar step then builds `--offline`, so a build change that
needs another download (an annotation processor, say) adds its configuration to
`downloadDependencies`. On every push to `development` CI also publishes
`ghcr.io/jussaw/secret-hitler-online:latest` and `:sha-<short>` for `linux/arm64` and
`linux/amd64`, once those checks pass.
A home server runs that image and pulls new `:latest` images once a day. TLS ends at a proxy in
front of it, so the container serves plain HTTP on `8080`. Lobby backups, accounts, sessions and
game records go to `/data/backup.db`, so mount a volume at `/data`, on a local disk (the file is in
WAL mode). Scheduling `devops/backup-db.sh` on the home server, with any `AFTER_BACKUP`, is the
user's job, outside this repo. Discord sign-in needs `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`
and `DISCORD_REDIRECT_URI` set on the host (README, "Hosting your own"), which is the user's job,
outside this repo. A game running when an image with accounts first starts is dropped, so deploy
between games.

## Workflow

- One branch per phase off an up-to-date `development` (`phase-1-housekeeping`, `phase-2-vite`, …),
  merged into `development` by pull request on the fork once every box in the phase is ticked.
- A single issue outside a phase gets its own branch and pull request through the `implement-issue`
  skill (Issue work, below). Once CI is green it merges the pull request itself for an issue
  labelled `bug`, and any other once the user says yes in chat. Several issues at once go through
  `implement-issues`, which runs `implement-issue` for each in a subagent of its own, so each still
  gets its own branch and pull request.
- Every pull request, a phase's or an issue's, is squashed into one commit on `development`: never
  a merge commit or a rebase. `development` asks for an approving review, so every merge is
  `gh pr merge --squash --admin`.
- The one exception is catching up with `upstream`. Port an upstream change in its own squashed
  pull request (#131 ported upstream's 208), then open a second whose merge is `git merge -s ours
  upstream/development`, which changes no file, and merge that one with `gh pr merge --merge
  --admin`, so upstream's commits join `development`'s history and GitHub stops counting the fork
  as behind (#132). Never press GitHub's Sync fork: the two branches conflict, and its Discard
  drops every commit of the fork's own.
- Name every worktree for the work it holds (`pin-picker-confirm`, not a generated name such as
  `game-state-sync-b7a6ea`), and give its branch the same name. Rename a generated or prefixed
  branch (`claude/…`, `worktree-…`) before the first commit.
- Every pull request shows before-and-after screenshots of what it changes on screen, in a table
  near the top of its description: at least one desktop size and one phone size, the same
  scripted state in both, "before" from `development` and "after" from the branch. Commit the
  images under `docs/pr/<branch>/` on the branch and link them by raw URL pinned to that commit,
  so they still show after the branch is deleted. A pull request that changes nothing on screen
  says so in place of the table.
- At the end of every phase, before its PR is merged, bring the docs up to date with what the
  phase changed. That means `README.md` (what the fork adds, hosting, and the screenshots in
  `docs/images/` when the game screen looks different), `DEVELOPMENT.md`, this file, and anything
  else under `docs/` the phase left stale. Commit them on the phase's branch, so the PR merges
  with its docs.
- Every finding a review raises during a phase (per-task reviews, the whole-branch review, PR
  review), Minor ones included, is fixed on the phase's branch before its PR merges. Nothing is
  deferred to a later phase or left as a note. A finding that needs no change gets a stated reason
  in the review record instead.
- The phase's own PR ticks its "PR merged into `development`" box in `docs/PLAN.md`, in its last
  commit before the merge, so no follow-up PR is opened just for that tick. Boxes the user owns,
  such as a real game on the deployed build, stay unticked for the user.
- In a fork `gh` defaults to `upstream`, so pass `--repo jussaw/Secret-Hitler-Online` on every `gh`
  command. Never push to `upstream` or open pull requests against it.

## Issue work

The issue skills (`/implement-issue N`, `/implement-issues 43 51 60`, `/write-issue <what you saw
or want>` and `/sync-upstream`) are user-level skills, kept outside this repo, that work in any
repository. They take this repo's rules from this file (Commands, Deploy, Workflow, Commits and
Constraints) and from this section, which holds what is this repo's own.

- **Setup.** A new worktree runs `cd frontend && npm ci` (each worktree has its own
  `node_modules`). Every Gradle and `npm run e2e` run has `JAVA_HOME` at an installed Java 17
  (`ls ~/.sdkman/candidates/java`), since the Gradle wrapper fails on newer JDKs.
- **Test port.** Browser runs serve on a port of their own: every `npx playwright` and
  `npm run e2e` command, the Linux image's too, takes `E2E_PORT=<port>`, one from 4546 to 4999 that
  `lsof -nP -iTCP:<port> -sTCP:LISTEN` shows free, and a batch gives each subagent a block of ten
  from 4600. A run waits for any server on its port to answer `/ping` while it builds, so two runs
  on one port can test each other's code without an error; one that stops at once with
  `http://localhost:<port>/ping is already used` has found another server there.
- **Verify.** `cd backend && ./gradlew test`, then `cd frontend && npm test -- --run && npm run
  build`, then the browser tests: `npm run e2e -- --project=desktop` for a backend-only change; for
  a frontend change every project whose specs cover what changed (`playwright.config.ts` lists what
  each runs), and all four when CSS or layout changes. Playwright's Linux image (`DEVELOPMENT.md`,
  "Browser tests on Linux") runs the `firefox` project when Firefox will not launch on the machine,
  and the phone projects when text must fit a phone's width: CI's Linux sets each letter at a whole
  pixel's width, so a line with little room to spare can pass on a Mac and wrap on CI. A suspected
  flake runs with `--repeat-each=20`, on the branch and on `development`.
- **Screenshots** (Workflow). A temporary spec, `frontend/e2e/pr-shots.spec.ts`, never committed,
  starts with `test.skip(!process.env.PR_SHOTS)`, reaches the state (`e2e/fakeGame.ts` scripts a
  game socket, `e2e/lobby.ts` drives a real lobby), sets each viewport itself (1600x900 in
  `desktop` and 412x915 in `phone-412`, by `testInfo.project.name`, plus any size the issue is
  about) and saves `docs/pr/<branch>/before-<state>-<W>x<H>.png`, then `after-…`. It runs for both
  projects at once, so the app is built once: `PR_SHOTS=1 E2E_PORT=<port> npx playwright test
  e2e/pr-shots.spec.ts --project=desktop --project=phone-412`. A change to no markup, CSS or text
  the page shows, or a backend fix whose symptom cannot be staged on purpose, has none.
- **Ask first** about stored data, the players' WebSocket protocol, or removing something players
  use.
- **CI and merging.** `mergeStateStatus` reads `BLOCKED` on every PR, since the review the
  ruleset asks for never comes, and merges use `--admin` (Workflow), so the green checks are the
  merger's to confirm. A PR for an issue labelled `bug` is merged once green without asking, any
  other on the user's yes in chat. CI retries a failed browser test once, so a red `e2e` has failed
  twice; `gh run download <run> --repo jussaw/Secret-Hitler-Online -n playwright-report` fetches
  its report and traces.
- **After a merge.** The push run on `development` runs `test` and `e2e`, then `image` and
  `deploy (prod)`; a newer merge's run cancels one still waiting. `gh api
  "/users/jussaw/packages/container/secret-hitler-online/versions?per_page=3"` confirms the image:
  the version tagged `latest` carries `sha-<short>` of the merge, or of a later one.
- **Needs design.** The spec goes in `docs/superpowers/specs/`, the plan in
  `docs/superpowers/plans/` and a new phase in `docs/PLAN.md`, on a `phase-<n>-<topic>` branch.
- **Issues.** Titles' areas are `frontend`, `backend`, `e2e`, `ci`, `docker` and `docs`, joined in
  that order (`frontend, backend`), and the labels are `bug` and `enhancement`. A repro is a
  throwaway JUnit class (`./gradlew test --tests <Class>` from `backend/`), a throwaway Vitest file
  (`npx vitest run <file>`) or a throwaway `e2e/repro.spec.ts`. A bug seen in production was "seen
  on the home server" (Constraints), which may run an older image than `development`.
- **Upstream** (`ShrimpCryptid/Secret-Hitler-Online`). The fork replaced most of what upstream has
  (Vite for Create React App, accounts, stats, the bots' levels, CI and the image, rewritten
  pages), so a sync ports and records (Workflow) and never merges plainly. A ported bug fix gets a
  line in the README's "Fixes for bugs carried over from upstream". The fork's own tests may lean
  on upstream's old behaviour: when upstream stopped sending every hand to every player,
  `SpectatorStateTest` checked that every player got the hand, and `e2e/driveGame.ts` read each
  hand from the first seat's packets.

## Commits

Conventional Commits, always with a scope: `type(scope): summary`, lowercase imperative summary,
no trailing period, at most 72 characters. Scopes in use: `frontend`, `backend`, `docker`, `devops`
(`devops/`), `ci`
(CI, `.github/workflows/`), `github` (the rest of `.github/`, such as the issue templates), `plan`
(`docs/PLAN.md` and its breakdowns), `docs` (other files under `docs/`), and for top-level
documents the file's name (`readme`, `development`, `claude`).

## Pointers

- `docs/PLAN.md` is the source of truth for progress. Tick a box in the same commit as the work it
  describes.
- Design spec: `docs/superpowers/specs/2026-11-11-self-hosted-fork-design.md`; accounts:
  `docs/superpowers/specs/2026-11-15-accounts-design.md`; game records and stats (#31, Phases 13
  to 22): `docs/superpowers/specs/2026-11-15-game-stats-design.md`, with the names and file owners
  the phases share in `docs/superpowers/plans/2026-11-15-game-stats-interfaces.md`; the bots'
  fixes, self-play run and skill levels (#72, Phases 24 to 26B):
  `docs/superpowers/specs/2026-11-17-bot-skill-design.md`, whose "Names the phases share" pins the
  names and file owners those phases share; sortable stats tables (#109, Phases 27A and 27B):
  `docs/superpowers/specs/2026-11-18-sortable-tables-design.md`; Discord accounts on player
  pages (Phase 28): `docs/superpowers/specs/2026-11-28-discord-on-player-page-design.md`; one
  stats page, a stat search and pinned headers (#140, Phases 29A to 29D):
  `docs/superpowers/specs/2026-12-11-one-stats-page-design.md`.

## Constraints

- No new art (the header's speaker icons, the spectator count's eye and the lobby's `Bot`,
  `Minus` and `Plus` come from the Lucide icon pack). Sound clips are CC0 only and listed in `docs/SOUND-CREDITS.md`.
  The web fonts (`frontend/src/assets/fonts/`) are Germania One and Montserrat, which the page
  has always used, each under the SIL Open Font License, its text beside the files.
- The WebSocket protocol stays backward compatible for spectators. Players need a signed-in
  session (accounts), and their packets only add fields (`you`); spectator support only adds
  fields and a query parameter, the END TERM countdown only adds `termTimer` and two commands,
  recording games only adds `gameId` to every game packet, and the host's bot count only adds
  `bots` to every lobby packet and the host's `set-bot-count` command, the host's bot skill
  only adds `botSkill` to every lobby packet and the host's `set-bot-skill` command, and the
  roster's Discord accounts only add `discord` to the packets of players and signed-in spectators,
  and the list of who is watching only adds `watchers` to every lobby and game packet.
- Never set `TEST_SIGN_IN` in the `Dockerfile` or CI's image job (the backup test sets it only on
  its own `docker run`), and never log a session token,
  an OAuth code, an access token or the Discord client secret, or put one in a URL or a file.
- Deploys go through the host's deploy tooling, never `docker compose up` from a checkout.
- This repo is public. Never write details of the personal infrastructure it runs on into files,
  commit messages, PR or issue text, or code comments: machine and host names, the hardware, other
  repositories (compose stacks, dotfiles), deploy and update tools, LAN addresses, ports, host
  paths, domains and subdomains, or the proxy, tunnel and monitoring setup. Write "the home server"
  or "the host" instead, and keep plans and acceptance notes generic (`https://<subdomain>/ping`).
  The one exception is the README's link to the live site, its public address and nothing more.

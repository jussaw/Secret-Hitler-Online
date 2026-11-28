---
name: sync-upstream
description: Use when the user asks to sync, catch up or merge with upstream (ShrimpCryptid/Secret-Hitler-Online), such as "/sync-upstream" or "pull in upstream's changes", or when the fork's GitHub page says development is some commits behind upstream.
---

# Sync with upstream

The fork and upstream (`ShrimpCryptid/Secret-Hitler-Online`) have grown too far apart to merge:
the fork rewrote most of what upstream has. A sync is two kinds of pull request.

1. A **port** for each upstream change the fork should have: the fork's own code and tests,
   squashed like any other pull request.
2. One **record merge**, `git merge -s ours <sha>`, which changes no file and makes upstream's
   commits part of `development`'s history, merged with a merge commit. GitHub's "N commits
   behind" counts upstream commits that are not ancestors of `development`. A squash brings in the
   code but never the commits, so only this merge clears the count.

`CLAUDE.md` holds the rules (Workflow, Commits, Constraints); read it again from each fresh branch.
Every `gh` command takes `--repo jussaw/Secret-Hitler-Online` (`--repo …` below), or `--repo
ShrimpCryptid/Secret-Hitler-Online` to read upstream. Run git as `git -C <absolute worktree path>
<subcommand>`, one command per call.

Never press GitHub's Sync fork button, and never run a plain `git merge upstream/development`: the
branches conflict, and Sync fork's Discard drops every commit of the fork's own. Never push to
upstream or open anything there. Never write an upstream reference in a form GitHub links
(`ShrimpCryptid/Secret-Hitler-Online#208`, or an upstream URL) in a commit, pull request, issue or
comment, since GitHub then posts a link back on upstream's pull request. Write "upstream's pull
request 208 (ShrimpCryptid/Secret-Hitler-Online, commit `117efa4`)".

## 1. See what upstream has

- `git fetch origin`, then `git fetch upstream`.
- `git rev-list --left-right --count upstream/development...origin/development` prints the commits
  behind, then ahead. If none are behind, report that the fork is up to date and stop.
- `git rev-parse upstream/development` is `<sha>`, the commit this sync covers. Every later step
  uses `<sha>`, never `upstream/development`, which can move while the ports wait.
- Look for a sync under way: open pull requests (`gh pr list --repo … --state open`), branches named
  `merge-upstream-*`, and `git worktree list`. An open record merge for this `<sha>` is picked up
  at step 5. For any other overlap, stop and ask.
- List the changes: `git log --first-parent --oneline origin/development..<sha>`. Each `Merge pull
  request #N` there is one change, upstream's pull request N: its commits are `git log --oneline
  M^1..M^2` and its diff `git diff M^1 M`. Each other commit on that list is a change of its own
  (`git show C`). Read pull request N with `gh pr view N --repo ShrimpCryptid/Secret-Hitler-Online
  --json title,body,author`.

## 2. Sort each change

Read each change's diff beside the same code in the fork. The fork has Vite in place of Create
React App, accounts, stats, its own bots' levels, CI and image, and rewritten pages, so a file
upstream touched may be gone, moved or rewritten. Each change gets exactly one kind:

- **Port**: the fork has the same code or the same bug, and the change fixes or improves it.
- **Already in the fork**: the fork made the same change, or an earlier sync ported it. Name the
  commit (`git log -S '<a line it adds>' origin/development`).
- **Skip**: it does not apply to the fork. That covers a file or dependency the fork no longer has
  (check `frontend/package.json` and the paths), upstream's deploy or CI config, translations, a
  feature the fork replaced, or a change that goes against the fork's design or the game's rules.
  Give one line on why.

There is no "later". The record merge marks every change up to its commit as merged, so a change
left out of the ports drops off the count for good. If the user wants one later, ask which of two
ways: the record stops before it (step 4 merges the last first-parent commit before it, so the
count still shows it and what follows), or it becomes an issue of the fork's (`write-issue`) and
the record covers it.

Show the user a table, a row per change: its upstream pull request (number and title) or commit
(SHA and subject), its kind and why. Mark a row whose port players would notice, or which changes
the WebSocket protocol or stored data. Then ask once: port these, skip those. What goes into the
game is the user's call. Build nothing until they answer, and go on with the kinds they settle.
With nothing to port, go to step 4.

## 3. Port each change

Each port is a branch and pull request of its own, built as `implement-issue` builds an issue's
fix, its steps 2 to 9, with the upstream change as the spec and no issue to close. Ports that touch
the same files go one after another.

- Name the branch and worktree for what the port changes (`send-hands-to-holder`).
- `git cherry-pick -x <commit>` only when it applies cleanly and fits the fork. Otherwise write the
  change in the fork's code and style. Never copy upstream's file over the fork's.
- First write a test that fails without the change, as for a bug.
- Search the fork for every name the change touches (fields, methods, packet keys), its tests and
  `frontend/e2e/` included. The fork's own tests and drivers may lean on the old behaviour: when
  upstream stopped sending every hand to every player, the fork's `SpectatorStateTest` checked
  that every player got the hand, and `e2e/driveGame.ts` read each hand from the first seat's
  packets.
- Docs as in `implement-issue` step 6. A fixed bug also gets a line in the README's "Fixes for bugs
  carried over from upstream".
- The fix commit's body says "Ported from upstream's pull request N
  (ShrimpCryptid/Secret-Hitler-Online, commit `<sha>`)." and ends with a `Co-authored-by:` line for
  each author of the change (`git log --format='%an <%ae>' M^1..M^2 | sort -u`). The pull request
  says the same under Changes, with no `Closes`.
- Merge as `implement-issue` step 9 does, squashed: a port that fixes a bug once CI is green, any
  other on the user's yes in chat, then the push run and the image.

## 4. Make the record merge

Only once every port is merged into `development`. The record says every change up to `<sha>` is
in, so if it came first it would hide a port still open.

- `git fetch origin`. Make a worktree and branch `merge-upstream-<short sha>` off
  `origin/development`, as `implement-issue` step 2 makes one (no `npm ci` needed).
- `git merge -s ours <sha> -m "chore(<scope>): record upstream up to <short sha> as merged" -m
  "<a line per change: upstream's pull request N, ported in #M; already in the fork as <commit>;
  or skipped, and why>"`. The scope is the area most of the changes touch (`backend`,
  `frontend`, …).
- Check that `git diff origin/development HEAD` prints nothing and that `git rev-list --count
  HEAD..<sha>` prints 0.
- Any change the sync makes to `CLAUDE.md` or the README goes in a commit of its own on this branch.
- `git push -u origin <branch>`, then `gh pr create --repo … --base development --head <branch>
  --title "<the merge's subject>" --body-file <scratchpad file>`. The body holds "This PR changes
  nothing on screen.", step 2's table with each port's pull request, and, in bold, that it must be
  merged with a merge commit.

## 5. Merge it with a merge commit

- Watch its checks as `implement-issue` step 9 does, flakes included.
- Never rebase this branch: a rebase flattens the merge and drops upstream as a parent. Only its
  own docs commits can make it conflict with `development`. If they do, run `git merge
  origin/development` into it, keep both sides of each docs file as a rebase would, check that
  `git diff origin/development HEAD` shows only those docs, and push.
- Once every check passes, merge it with no question asked: the user agreed to the sync in step
  2, and it changes no code. Use `gh pr merge <PR> --repo … --merge --admin --match-head-commit
  <headRefOid> --subject "<its title> (#<PR>)"`. Never `--squash` or `--rebase`, either of which
  drops upstream as a parent, so the count stays.
- Watch the push run on `development` and confirm the image tags, as `implement-issue` step 9 does.
- `gh api "repos/jussaw/Secret-Hitler-Online/compare/ShrimpCryptid:development...jussaw:development"
  --jq '{ahead_by, behind_by}'` gives the page's counts. `behind_by` is 0, or the number of upstream
  commits newer than `<sha>`, which the next sync takes.

## 6. Report

Each change with its kind and why, each port's pull request and squashed commit, the record
merge's commit on `development`, the image tag, and `behind_by` now.

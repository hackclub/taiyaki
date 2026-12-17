# Taiyaki's Jam to Japan

A week-long game jam: people make mini games, enter them, then rate each other's. The most-voted games get a surprise at closing ceremonies.

## Timeline (Eastern time)

| When | What |
|------|------|
| Sun Dec 13 2026, 12:00 | Launch and kickoff call. Projects created from now count |
| Fri Dec 18 2026, 17:00 | Submissions close. Voting opens |
| Sun Dec 20 2026, 09:00 | Voting ends |
| Sun Dec 20 2026, 12:00 | Closing ceremonies |

The instants live in `backend/src/jam/jam-dates.ts` (`jamPhase()` gives `before`, `submissions`, `voting` or `closed`). The jam window's countdown (`TIMELINE` in `frontend/src/lib/components/jam/JamInfo.svelte`) has its own copy; keep both in step.

## Rules

**Entering.** You can enter one of your own projects when it was:

- created between the jam's start and the submission deadline,
- shipped: submitted for review at least once (any submission, approved or not, since reviews can take days),
- not deleted, not permanently rejected, and not failed by the fraud check.

Entries can be made and withdrawn only while submissions are open. One entry per project (`JamEntry.projectId` is unique), and one game per person: someone who already has a game in the jam (entered, on a team, or asking to join one) can't enter another or ask to join a team until they withdraw, leave or cancel (`requireNoOtherGame`). The "your entry" tab shows "one game per person" on their other projects instead of "enter it". Withdrawing sets `withdrawnAt`, and entering again clears it.

**Teams.** Up to 3 people (`MAX_TEAM_SIZE` in `jam.service.ts`) can make a game together. Each of them ships their own copy of the project (hours are counted per person), all with the same GitHub repo and playable link (usually itch.io):

- The first to enter puts the game in the jam (`JamEntry`). When anyone else tries to enter a project with the same repo **and** playable link, `POST /api/jam/entries` answers 409 with that entry as `teamMatch`, and the "your entry" tab asks "are you on their team?". Links are compared after dropping `http`/`https`, `www.`, case, a trailing `/`, `?…`, `#…` and `.git` (`backend/src/jam/links.ts`).
- Saying yes sends a join request (`JamTeamMember`, `accepted: false`). Anyone already on the team accepts or declines it, from their own "your entry" tab or from the note it puts at the top of their dashboard (`JamTeamNotes.svelte`). Copying someone's links isn't enough to get onto their team. The acceptance that fills a team declines every other request to it in the same step.
- Saying no leaves that copy out: two entries can't share a repo and playable link, so the same game never shows twice in the gallery.
- The gallery shows the game once with every member's name. Everyone on the team counts as a participant and can vote, but nobody can rate their own team's game. Votes and the leaderboard count the game once; the leaderboard and Airtable list every member.
- A member can leave the team, and cancel or decline requests, while submissions are open. If the person who entered it withdraws, the teammate who was accepted first takes the entry over (their copy becomes the entry's project, votes stay with it). The game only leaves the jam when the last person withdraws.
- Someone can be on one team at a time.

**Voting.** Opens when submissions close, so every game is rated finished and early entries don't build a lead.

- Only jam participants vote: you need to be on a live entry, on your own or as an accepted teammate. This is the guard against alt accounts stuffing votes, since an alt would need its own shipped jam game.
- 1–5 stars in each of **fun**, **art** and **theme**. A vote is all three; the frontend holds partial picks until the third is in.
- One vote per person per entry (`@@unique([entryId, voterId])`), changeable or removable until voting ends.
- You can't rate your own entry.
- Voters never see totals or averages, only their own stars. The gallery is shuffled per viewer (a stable order per person) so no game sits at the top for everyone.

**Counting.** Votes from banned or fraud-flagged (`User.isFraud`) accounts are left out of results. Entries whose project gets deleted, permanently rejected, fraud-failed, or whose owner is banned drop out of the gallery and the leaderboard.

## Ranking

The admin leaderboard ranks by a Bayesian average, so two 5-star votes don't beat forty 4.6s:

```
score = (v · R + m · C) / (v + m)
```

- `R`: the entry's mean rating. Overall, each vote's rating is the mean of its three categories.
- `v`: the entry's vote count.
- `C`: the mean across every counted vote.
- `m`: the median vote count across entries (at least 1).

Each category also gets its own score with its own `C`, so the leaderboard can sort by fun, art or theme. Equal scores share a rank. Code: `backend/src/jam/leaderboard.ts` (tests in `leaderboard.spec.ts`).

## Where things are

| Piece | Where |
|-------|-------|
| Models | `JamEntry`, `JamVote` in `backend/prisma/schema.prisma` |
| API | `backend/src/jam/` (see `backend/BACKEND.md`, "Jam") |
| Dashboard window | `frontend/src/lib/components/jam/JamWindow.svelte`, opened by the "jam" tag beside the sidebar (`/app?window=jam`) |
| Leaderboard | `admin/src/routes/(app)/jam/` (`/admin/jam`, admins only) |
| Airtable copy | `backend/src/jam/jam-airtable.service.ts`, table schema in `airtable/SCHEMA.md` |

## Airtable

Taiyaki's database is the source of truth. Airtable can't enforce one vote per person, and its rate limits (5 requests a second per base) rule out a write per vote. So `JamAirtableService` copies every entry (with its votes, averages, score and rank) to the jam entries table every 10 minutes, from the jam's start until a day after voting ends. It's one way: edits in Airtable are overwritten. Withdrawn or hidden entries stay in the table with their `Status`. Admins can force a run from the leaderboard page (`POST /api/admin/jam/airtable-sync`).

It's off unless `YSWS_JAM_ENTRIES_TABLE_ID` is set (alongside `YSWS_AIRTABLE_API_KEY` and `YSWS_BASE_ID`). The table has to exist with the fields in `airtable/SCHEMA.md`; `typecast` lets Airtable create the `Status` options.

## Launch

The gallery, entering and voting are announced at the kickoff call (Dec 13, 12:00 PM ET). Until then the jam window shows only its info tab (the same content as the "psst click me" pop-up), and the backend refuses entries. Make sure `JAM_DEV_PHASE` is never set in production.

## Trying it locally

The phase follows the real dates, so before Dec 13 the jam window only shows a countdown. To click through it on your own machine, set `JAM_DEV_PHASE` in `backend/.env` to `submissions`, `voting`, `closed` or `before` and restart the backend. It pins the phase and lets any of your projects be entered, whatever its creation date (it still has to be shipped). It's ignored when `NODE_ENV` is `production`, so it can't change the live site.

Voting needs a second account: you can't rate your own entry, and only people with an entry can vote.

To see every state without making entries, open `/app?window=jam&jamdemo` in a dev build. A panel on the right (`JamDemoPanel.svelte`) jumps the jam window to any moment: before kickoff, during the jam (no project, not shipped, ready to submit, submitted, on a team with requests, team full, asked to join, joined), voting (none, some or all rated, didn't enter) and after voting. The made-up jam lives in `frontend/src/lib/components/jam/jam-demo.ts`; entering, joining, accepting and voting only change the page, the dashboard's join-request notes follow the picked moment, and nothing is sent to the server. Production builds ignore it.

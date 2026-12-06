# Crews

A crew is 2 or 3 people who each try to ship 75 hours by a date. If everyone makes it, everyone gets hours off their ticket. Crews give people a reason to code every day: teammates can see each other's hours, and a shared crew flame stays lit only on days when the whole crew codes.

Code: `backend/src/crew/` (rules in `crew-rules.ts`), the dashboard's crew tile and window in `frontend/src/lib/components/crew/`, and the admin page at `/admin/crews`.

## The rules

The rules live in code (`crew-rules.ts`), like the ship goal. To change a date or a discount, edit it there and redeploy.

| Rule | Value |
|---|---|
| Target | 75 shipped hours per member, the same 75 that qualifies for the event |
| Crew size | 2 to 3. A crew with 1 person is still forming and doesn't count |
| Joining | A linked Hackatime account and a linked Slack account. Nobody who has already shipped 75 hours. One running crew at a time |
| Leaving | Anytime, no penalty. Crewmates can remove someone who hasn't coded 30 minutes on any of the last 7 days |
| Crew flame | Lit on each day that every member codes 30 minutes or more, each by their own local date |

There are three tiers. All dates end at 23:59 New York time (EST, since every date is in December or January).

| Tier | Ship by | Signup closes | Discount for each member |
|---|---|---|---|
| Sprint | Dec 20, 2026 | Dec 13 | 10 hours |
| Steady | Dec 30, 2026 | Dec 23 | 5 hours |
| Anchor | Jan 10, 2027 | Jan 3 | 3 hours |

Signup closes a week before each date. After that, nobody can start or join a crew on that tier. A crew that hasn't reached 2 people by then never counts (`unformed`). Its lone member gets a DM saying so.

## Making a crew

There are two ways:

- **Start one.** It gets a random name (like "Toasty Guppies"), which anyone in it can change. You get an invite link, `/app?window=crew&code=…`. The link opens the crew window with a preview of the crew (name, tier, who's in it) and a join button. If you aren't signed in, `+layout.svelte` saves the code in `localStorage` (`crew.pendingInvite`), so it survives the sign-in and onboarding redirects.
- **Join with a code.** Paste an invite code.

There used to be a find-me-a-crew queue that matched strangers. It was taken out, and can come back from git history if people can't find partners.

The start and join buttons sit right next to a line saying your crew sees your name, avatar and hours, so pressing one is the agreement. Every one of those requests sends `agreeToShare: true`, and the backend refuses any that doesn't.

## Where a crew stands

| Crew status | Meaning |
|---|---|
| `forming` | Fewer than 2 people, and signup is open |
| `unformed` | Signup closed before it reached 2. It doesn't count |
| `active` | 2 or 3 people, and the date hasn't passed |
| `waiting` | The date passed, and everyone shipped 75 hours, but some of those hours are still in review |
| `made_it` | Everyone's 75 hours are approved, so everyone still in the crew is owed the discount |
| `missed` | Someone didn't ship 75 hours by the date, so nobody gets the discount |

A crew that drops back to 1 person before signup closes goes back to `forming`. After signup closes, the people left keep their tier and carry on.

Each member is `in_progress`, `awaiting_review` (shipped 75 by the date, still in review), `approved` or `missed`.

### How hours count (`crew-hours.ts`)

- **Tracked:** Hackatime hours on the member's linked projects, right now.
- **Shipped:** hours on ships made by the date. For each project, this is its latest ship made by the date that wasn't rejected. An approved ship counts its approved hours. A ship still in review counts the Hackatime hours it was shipped with.
- **Approved:** approved hours on those same ships.

A ship submitted after the date doesn't count, even if it's approved later, because its hours include time coded after the date. A ship submitted by the date counts once it's approved, however long review takes. So a crew can show `waiting`, with every member marked as done, until review catches up. The discount is owed only when the crew reaches `made_it`.

A ship silently rejected for fraud still looks like it's in review to the player and their crewmates, as it does everywhere else. Only the admin page shows it, flagged as a **silent reject**. Since that ship never leaves review, the crew stays `waiting`. An admin decides what happens: removing that member from the admin page works out the crew's result again without them.

## The crew flame

The flame needs per-day coding time. `UserDailyActivity` used to save only days with an hour or more (the streak bar). It now saves every day with 30 minutes or more. Only days with an hour or more are `qualified`, and streaks only read those, so streaks work exactly as before. Days before this change only have rows for an hour or more, so a 30-to-60-minute day from back then doesn't count toward the flame.

The streak is the number of days in a row the flame was lit, ending today. While today isn't lit yet, the streak ends yesterday instead, so there's still time to keep it going. It never counts back past the day the crew formed. Someone who joined later isn't needed for the days before they joined.

## The Fih (Slack)

The Fih is a real Slack user (made with taiyaki@hackclub.com), not a bot. It runs each crew's group DM. It posts with that user's own token, `SLACK_CREW_USER_TOKEN` (an `xoxp-…` user token from a Slack app installed by the Fih, with the **user** scopes `chat:write`, `im:write` and `mpim:write`). If the token isn't set, nothing posts and everything else works the same. The admin page shows a warning when it's missing.

`conversations.open` with the members' Slack IDs gives the same group DM for the same people every time, and a new one when the members change. `Crew.slackChannelId` keeps the latest.

| When | What the Fih says | Where |
|---|---|---|
| A crew forms (2nd member joins) | Welcome: the tier, the date, the discount, the flame | Group DM |
| A 3rd member joins | Welcome to the new group | The new group DM |
| Someone leaves or is removed | Who left, and whether there's room to invite | Group DM, to whoever's left |
| Someone is removed by crewmates | That they were removed, and that they can still qualify alone | Their own DM |
| Mondays 10:00 New York | Check-in: days left, the flame, each member's tracked and shipped hours, days coded this week, and whether they're on pace | Group DM |
| Daily 14:00 New York | A nudge for anyone with no 30-minute day in the last 3 days, at most once every 3 days | Their own DM, never the group |
| Hourly, after a tier's date | The result: `made_it`, `waiting` or `missed` | Group DM |
| Hourly, once a `waiting` crew is approved | "Made it", and an organizer will add the hours | Group DM |
| After signup closes on a crew that never formed | That it won't count, and what to do instead | The lone member's DM |

Each post is claimed with a timestamp on the row before it goes out (`lastCheckinAt`, `resultPostedAt`, `madeItPostedAt` on `Crew`, `lastNudgedAt` on `CrewMember`), so restarts and extra replicas never post twice.

## The discount (by hand)

Nothing pays out on its own, and the shop isn't changed. When a crew reaches `made_it`, everyone still in it shows under **Discounts to give** on `/admin/crews`. An admin adds the hours to the person's balance (an admin adjustment, the usual way), then clicks **Mark given**. That saves `discountGivenAt` and `discountGivenById`, like marking a shop order fulfilled. **Undo** clears the mark. Members who left before the crew made it aren't owed anything.

## The dashboard

- **The crew tile** (`CrewTile.svelte`) sits in the top-right corner under the song CD (the two share a column, `.corner` in `app/+page.svelte`). A speech bubble beside it says "start a crew!", "invite a crewmate!", the flame and its streak, "in review…" or "you made it!".
- **The spotlight.** The first time someone could start a crew (no crew, no past crews, a tier open, under 75 hours shipped), everything else dims and the tile sits big in the middle of the screen with a "new: crews!" callout under it. Opening the tile, clicking the dimmed area, "not now" or Escape dismisses it for good (`localStorage` `crew.spotlightSeen`). Dismissing it glides the tile back to its corner where the browser supports view transitions.
- **The crew window** (`CrewWindow.svelte`, `?window=crew`) holds everything else, in its own colours (vermilion, like a torii gate, with white, and dark brown on the cream) and Judson for all but the big headlines. Your crew is a boarding pass to Osaka: a white pass with the crew's picture, its name and printed fields (to, qualify by, discount, crew size), and a vermilion stub with the days left (or days left to fill a seat while it's forming, or how it ended). Before you're in a crew the window opens on a blank pass, "come to Japan with your crew", the three deadlines as cards to pick from ("10-hour discount, qualify by Dec 20"), and one "start a crew" button. An invite code goes in behind "have an invite code?", and an invite link opens a pass saying "join …" with the discount on the stub. Once you're in a crew, under the pass sit the flame (its streak, the last 7 days, and who it's still waiting on today) and an "on board" list with a row per seat: each member's shipped hours as a number (not a bar) with their approved and tracked hours, whether they coded today, and a label only when they're in review, made it or missed. Open places are empty seats, the first with the copy-invite-link button. Renaming, removing an idle crewmate, leaving, and past crews are there too.

## Privacy

Crewmates see each other's display name, avatar, hours, status, whether they coded today and how many days they coded this week. They never see emails, Slack IDs, fraud or sus flags, or silent rejects. The admin page (admins only) shows emails, Slack IDs, flags and silent rejects so admins can act on them. See `docs/data-scoping.md`.

## API

Player endpoints (signed in):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/crew/me` | Tiers, your hours, why you can't join (if you can't), your running crew and past crews |
| GET | `/api/crew/invite/:code` | Preview of the crew a link invites you to |
| POST | `/api/crew` | Start a crew `{ tier, name?, agreeToShare }` |
| POST | `/api/crew/join` | Join by code `{ code, agreeToShare }` |
| POST | `/api/crew/leave` | Leave your crew |
| PATCH | `/api/crew/name` | Rename your crew `{ name }` |
| POST | `/api/crew/members/:memberId/remove` | Remove a crewmate who hasn't coded 30 minutes on any of the last 7 days |

Admin endpoints (admins only):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/crews` | Every crew with every member (including people who left), and totals per tier |
| POST | `/api/admin/crews/members/:memberId/discount` | Mark a member's discount given |
| DELETE | `/api/admin/crews/members/:memberId/discount` | Undo that |
| POST | `/api/admin/crews/members/:memberId/remove` | Remove someone from a crew. No Slack messages |

## Data

- `Crew`: name, tier key, invite code, `formedAt` (when it first had 2 people, cleared if it drops to 1 before signup closes), `slackChannelId`, and the Fih's post timestamps.
- `CrewMember`: one row per person per crew. Rows stay after someone leaves (`leftAt`, `leftReason`: `left`, `removed` or `admin`). Also holds `lastNudgedAt` and the discount mark.

## Setting it up

1. Create the migration with the Prisma CLI: `pnpm --filter backend exec prisma migrate dev --create-only --name add_crews`. Check it, then apply it.
2. Set `SLACK_CREW_USER_TOKEN` to the Fih's user token (see above).

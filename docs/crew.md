# Crews

A crew is 2 or 3 people who promise to all buy their Taiyaki Ticket by a date. If every one of them does, each of them gets a discount. If not, each of them gets a 2-hour fine. Crews give people a reason to code every day: teammates can see each other's hours, and a shared crew flame stays lit only on days when the whole crew codes.

Code: `backend/src/crew/` (rules in `crew-rules.ts`), the dashboard's crew tile and window in `frontend/src/lib/components/crew/`, and the admin page at `/admin/crews`.

## The rules

The rules live in code (`crew-rules.ts`). To change a date, a discount or the fine, edit it there and redeploy.

There are three tiers. All dates end at 23:59 New York time (EST, since every date is in January).

| Tier | Everyone has their ticket by | Signup closes | Discount for each member |
|---|---|---|---|
| Easy | Jan 14, 2027 | Jan 11 | 2 hours |
| Medium | Jan 10, 2027 | Jan 7 | 3 hours |
| Hard | Jan 5, 2027 | Jan 2 | 5 hours |

| Rule | Value |
|---|---|
| Goal | Every member buys the Taiyaki Ticket from the shop by the date. It's everyone or no one: one person without a ticket means no discount for anybody |
| Fine | 2 hours each, on every tier (`CREW_FINE_HOURS`), if the crew misses its date. See [The fine](#the-fine-by-hand) |
| Crew size | 2 to 3. A crew with 1 person never makes it, even if that person has a ticket |
| Joining | A linked Hackatime account, a linked Slack account, and no ticket yet. One running crew at a time |
| Leaving | Only in your first 24 hours in the crew (`CREW_LEAVE_HOURS`), at no cost. Someone who's the only one in it can leave any time. Once it has made it, the crew can't change. Someone who left can come back with the invite link while there's room, and gets a new 24 hours |
| Removing someone | Crewmates can remove someone who hasn't coded 30 minutes on any of the last 7 days, unless they have their ticket. Someone removed by crewmates or an admin can't rejoin that crew, though they can start or join another |
| Crew flame | Lit on each day that everyone still working toward their ticket codes 30 minutes or more, each by their own local date |

Signup closes 3 days before each date. After that, nobody can start or join a crew on that tier. A crew that hasn't reached 2 people by then never counts (`unformed`). Its lone member gets a DM saying so.

### Why the date is about buying the ticket

Buying the ticket is what qualifies someone for Taiyaki, so that's what a crew promises. It's also one clear moment, a shop purchase with a time on it. The first version counted 75 shipped hours instead, which left crews waiting on review after their date without knowing how it had ended.

The ticket costs 75 approved hours, so hours are still shown as progress toward it. Hours spent on other things in the shop can't buy it, so "buy your ticket" only shows when your shop balance covers it. Otherwise you're told how many more hours you need. Only you see that. Hours can't be spent until they're reviewed and approved, so anyone who ships on the last day is likely to miss it. The Fih tells people to ship a few days early.

### What counts as a ticket (`crew-tickets.ts`)

A ticket is a shop purchase (`Transaction`, kind `ShopItem`) of the ticket item that hasn't been refunded, made at or before the end of the tier's date. The ticket item is 190 in production (`CREW_TICKET_ITEM_ID` in `crew-rules.ts`). Set the `CREW_TICKET_ITEM_ID` environment variable if a database has it under another ID.

A refunded ticket stops counting. If someone buys again after a refund, the new purchase's time is what counts. The exception is someone whose discount an organizer has marked given: they count as having their ticket from then on, whatever happens to the purchase (`ticketCounts`). Giving the discount can mean refunding the ticket so they can buy it again for less, and that mustn't undo the crew's result.

Crews only ever read transactions. Nothing in `backend/src/crew/` changes a price, a balance or a transaction.

## Making a crew

There are two ways:

- **Start one.** It gets a random name (like "Toasty Guppies"), which anyone in it can change. You get an invite link, `/app?window=crew&code=…`. The link opens the crew window with a preview of the crew (name, tier, who's in it) and a join button. If you aren't signed in, `+layout.svelte` saves the code in `localStorage` (`crew.pendingInvite`), so it survives the sign-in and onboarding redirects.
- **Join with a code.** Paste an invite code.

There used to be a find-me-a-crew queue that matched strangers. It was taken out, and can come back from git history if people can't find partners.

The start and join buttons sit right next to a line saying what your crew will see about you, so pressing one is the agreement. Every one of those requests sends `agreeToShare: true`, and the backend refuses any that doesn't.

## Where a crew stands

| Crew status | Meaning |
|---|---|
| `forming` | Fewer than 2 people, and signup is open |
| `unformed` | Signup closed before it reached 2. It doesn't count |
| `active` | The date hasn't passed, and someone still needs their ticket (or only one person is left) |
| `made_it` | At least 2 people, and all of them bought a ticket by the date. Everyone in the crew is owed the discount |
| `missed` | The date passed and someone had no ticket, or only one person was left, so nobody gets the discount. Everyone still in it gets the fine, unless only one person was left |

| Member status | Meaning |
|---|---|
| `in_progress` | Hasn't shipped 75 hours yet |
| `awaiting_review` | Shipped 75 hours, and some of them are still in review |
| `approved` | 75 hours approved, so they can buy the ticket. Someone who has spent hours on other things in the shop may still need more |
| `has_ticket` | Bought the ticket by the date, or their discount has been marked given |
| `missed` | The date passed and they hadn't bought it, however many hours they have |

A crew makes it as soon as its last member buys their ticket, which can be weeks before the date. From then on it's settled: nobody can join, leave or be removed by a crewmate, so nobody can cost anyone else the discount. They stay in it until the date, and then it moves to their past crews. A crew that never got a second member moves there too, once signup closes.

A third person can still join while signup is open and someone in the crew needs a ticket, even if another member already has one. The discount then depends on all three.

A crew that drops back to 1 person before signup closes goes back to `forming`. If that happens after signup closes, the crew can't make it any more. The Fih says so, and the person left can leave and join a crew with a later date.

### Changing who's in a crew

Joining, leaving and removing each run in one transaction that locks the crew's row first, then the `users` rows of everyone in it (and the joiner), all at once and lowest ID first. Then it looks again at who's in the crew and who has a ticket. The shop locks the buyer's `users` row to sell a ticket, so nobody in the crew can buy one in between, and a crew can't make it halfway through a change. Every crew change uses that order, and the shop never locks a crew, so none of them can deadlock. A new crew operation has to keep to it (`lockForChange` in `crew.service.ts`).

If two people click at once (two crewmates removing the same person, or a double click on leave), the second one does nothing and nothing is posted twice.

### Leaving

Each person has 24 hours from when they joined (or started) the crew to back out. After that they're in it until the date, so nobody can drop their crew when it gets hard, or to dodge the fine. The 24 hours are each person's own: someone who started a crew two days ago can't leave once a friend joins, though the friend still can.

Someone on their own can always leave (`canLeave` in `crew-rules.ts`). They have no crewmates to back out on, and since people can only be in one running crew, they'd be stuck in one that can't make it.

After the 24 hours, there are two ways out: crewmates can remove someone who has stopped coding, and an organizer can take anyone out from `/admin/crews`.

The result is worked out from whoever is still in. So if the only person without a ticket goes from a crew of 3, the other two have made it.

### How hours count (`crew-hours.ts`)

Hours show how close each person is to affording the ticket. They never decide whether a crew made it.

- **Tracked:** Hackatime hours on the member's linked projects, right now.
- **Shipped:** for each project, its latest ship that wasn't rejected. An approved ship counts its approved hours. A ship still in review counts the Hackatime hours it was shipped with.
- **Approved:** approved hours on those same ships.

Once the date has passed, only ships made by then count, so a finished crew's numbers don't keep growing.

A ship silently rejected for fraud still looks like it's in review to the player and their crewmates, as it does everywhere else. Only the admin page shows it, flagged as a **silent reject**. Its hours are never approved, so that member may not be able to buy a ticket, and the crew would miss its date. An admin decides what happens: removing that member from the admin page works out the crew's result again without them, even after the date.

## The crew flame

The flame needs per-day coding time. `UserDailyActivity` used to save only days with an hour or more (the streak bar). It now saves every day with 30 minutes or more. Only days with an hour or more are `qualified`, and streaks only read those, so streaks work exactly as before. Days before this change only have rows for an hour or more, so a 30-to-60-minute day from back then doesn't count toward the flame.

The streak is the number of days in a row the flame was lit, ending today. While today isn't lit yet, the streak ends yesterday instead, so there's still time to keep it going. It never counts back past the day the crew formed, by its members' local dates (the earliest, if they differ), so a crew that forms in the evening can light its flame that day. Someone who joined later isn't needed for the days before they joined.

Someone who has their ticket isn't needed from the day they bought it. They've done their part, and it wouldn't be fair for the flame to go out because they stopped. The Fih doesn't nudge them either. Once everyone has a ticket, nobody is left to keep the flame going, so it goes out.

## The Fih (Slack)

The Fih is a real Slack user (made with taiyaki@hackclub.com), not a bot. It runs each crew's group DM. It posts with that user's own token, `SLACK_CREW_USER_TOKEN` (an `xoxp-…` user token from a Slack app installed by the Fih, with the **user** scopes `chat:write`, `im:write` and `mpim:write`). If the token isn't set, nothing posts and everything else works the same. The admin page shows a warning when it's missing.

`conversations.open` with the members' Slack IDs gives the same group DM for the same people every time, and a new one when the members change. `Crew.slackChannelId` keeps the latest.

| When | What the Fih says | Where |
|---|---|---|
| A crew forms (2nd member joins) | Welcome: the tier, the date to have tickets by, the discount, the fine, that you can only leave in your first 24 hours, the flame, and to ship a few days early | Group DM |
| A 3rd member joins | Welcome to the new group | The new group DM |
| Someone leaves or is removed | Who left, and whether there's room to invite | Group DM, to whoever's left |
| Someone is removed by crewmates | That they were removed, whether they still get the fine, and that they can still get their ticket alone | Their own DM |
| Mondays 10:00 New York (tried again at 11:00 and 12:00 for any that failed) | Check-in: days left, the flame, and a line for each member. That's their ticket if they have it, a reminder to buy it if their hours are approved, or else their hours and pace. Skipped for a crew that made it or has one person left | Group DM |
| Daily 14:00 New York | A nudge for anyone without a ticket who has no 30-minute day in the last 3 days, at most once every 3 days | Their own DM, never the group |
| Hourly, as soon as everyone has a ticket | "Made it", and that an organizer gives the discount by hand | Group DM |
| Hourly, after a tier's date | That the crew missed it, why, and that each of them gets the fine (or that there isn't one, if only one person is left) | Group DM |
| After signup closes on a crew that never formed | That it won't count, and what to do instead | The lone member's DM |

People choose crew names and their own display names, so `crew-messages.ts` puts every name through `plain()`. It escapes `&`, `<` and `>` (`escapeMrkdwn` in `backend/src/slack/mrkdwn.ts`), so a name can't ping a channel or hide a link, and swaps `*`, `_`, `~` and `` ` `` for look-alikes, so it can't break the bold. Any new message has to do the same.

Join, leave and removal messages go out in the background, one at a time per crew and in order, so nobody's click waits for Slack. If one fails it's logged and not retried. One that's still going out when the backend restarts is lost.

Each request to Slack gets 5 seconds. If Slack answers 429, the Fih waits as long as `Retry-After` says and tries again, twice at most.

Each scheduled post (check-ins, nudges, results) is claimed with a timestamp on the row before it goes out (`lastCheckinAt`, `resultPostedAt`, `madeItPostedAt` on `Crew`, `lastNudgedAt` on `CrewMember`), so restarts and extra replicas don't post twice. If Slack doesn't take it, the timestamp is put back and the next run tries again. Every claim covers one message, so a retry never repeats one that got through. The one way to get a duplicate is Slack posting a message but taking more than 5 seconds to say so. Without a token nothing is claimed, so results still go out once it's set.

Slack won't open a group DM with a deactivated account in it, so a crew with one gets no posts at all, and its result is retried every hour (a warning in the logs each time) until an admin removes that person.

`madeItPostedAt` is the "made it" post. `resultPostedAt` is the miss, or the DM to a crew that never formed. A crew that was told it made it is never told that it missed. A crew that missed can still be told it made it, if an admin takes out the person who had no ticket.

## The discount (by hand)

An organizer gives every discount by hand. No code changes the ticket's price, adds hours or refunds anything, and players are only told that "an organizer gives each of you the discount by hand", not how or when.

When a crew reaches `made_it`, everyone in it shows under **Discounts to give** on `/admin/crews`. An organizer gives them the discount, then clicks **Mark given**. That saves `discountGivenAt` and `discountGivenById`, like marking a shop order fulfilled. If another admin already marked them, the page says so (409) and reloads, so nobody gets it twice. Members who left before the crew made it aren't owed anything.

If you give a discount by refunding someone's ticket so they can buy it again for less, **mark them given first**. Once they're marked they count as having their ticket for good, so the refund and the later purchase change nothing. Refund someone who isn't marked, and the whole crew stops being `made_it` and drops off the list. You don't have to mark the rest of the crew before you refund the first person. Adding the hours to their balance (an admin adjustment) works in any order.

**Undo** clears the mark, and they go back to counting only if they have a ticket bought by the date. If theirs was refunded, the crew stops being `made_it` and they can't be marked again, so the page warns about that first.

## The fine (by hand)

When a crew misses its date, everyone in it gets a 2-hour fine (`CREW_FINE_HOURS`), whichever tier it was on. Like the discount, an organizer takes it by hand and no code touches anyone's balance.

Who owes it is worked out each time, never stored (`owesFine` in `crew-rules.ts`):

| Someone who… | Fine? |
|---|---|
| Was still in a crew that missed its date | Yes, even if they had their own ticket. It's everyone or no one, like the discount |
| Left | No. They can only do that in their first 24 hours |
| Was removed by crewmates for not coding, while signup was open | No |
| Was removed by crewmates for not coding, after signup closed | Yes, however the crew does. Nobody can take their place by then, and otherwise not coding would get anyone out of it |
| Was the only one left, because their crewmates left or were removed | No. They couldn't have made it alone |
| Was in a crew that never got a second person | No |
| Was taken out by an organizer | No. That's how to let someone off |

They show under **Fines to take** on `/admin/crews`, with why each of them owes it. An organizer takes the hours (a superadmin can adjust someone's hours on the Users page), then clicks **Mark taken**, which saves `fineTakenAt` and `fineTakenById`. **Undo** clears the mark and doesn't give any hours back. As with discounts, a second admin marking the same person gets a 409.

The fine is shown wherever someone agrees to a crew: under the start and join buttons, in "how this works" and in the Fih's welcome. So are the 24 hours to leave. Removing someone after signup closes says they still get the fine before you confirm.

## The dashboard

The crew tile on the dashboard opens the crew window (`/app?window=crew`), where people pick a tier, start or join a crew, and follow it. The first time someone could start a crew, a spotlight points the tile out. See `frontend/FRONTEND.md` for how they're built.

## Privacy

Crewmates see each other's display name, avatar, hours, status (including whether they have their ticket), whether they coded today and how many days they coded this week. They never see when someone bought a ticket, their balance or other purchases, whether their fine has been taken, emails, Slack IDs, fraud or sus flags, or silent rejects. The admin page (admins only) shows emails, Slack IDs, flags, silent rejects and when each ticket was bought, so admins can act on them. See `docs/data-scoping.md`.

## API

Player endpoints (signed in):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/crew/me` | Tiers, the ticket's shop item, your hours, what you can spend in the shop, whether you have a ticket, why you can't join (if you can't), your running crew (with whether you can still leave it, and until when) and past crews (with whether you owe the fine, and whether it's been taken) |
| GET | `/api/crew/invite/:code` | Preview of the crew a link invites you to |
| POST | `/api/crew` | Start a crew `{ tier, name?, agreeToShare }` |
| POST | `/api/crew/join` | Join by code `{ code, agreeToShare }`. Refused (403) for someone who was removed from that crew |
| POST | `/api/crew/leave` | Leave your crew. Refused (400) after your first 24 hours in it, unless you're the only one, and once it has made it |
| PATCH | `/api/crew/name` | Rename your crew `{ name }` |
| POST | `/api/crew/members/:memberId/remove` | Remove a crewmate who has no ticket and hasn't coded 30 minutes on any of the last 7 days |

Admin endpoints (admins only):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/crews` | Every crew with every member (including people who left) and when they bought their ticket, and totals per tier |
| POST | `/api/admin/crews/members/:memberId/discount` | Mark a member's discount given. 409 if it already is |
| DELETE | `/api/admin/crews/members/:memberId/discount` | Undo that |
| POST | `/api/admin/crews/members/:memberId/fine` | Mark a member's fine taken. 400 if they don't owe one, 409 if it already is |
| DELETE | `/api/admin/crews/members/:memberId/fine` | Undo that |
| POST | `/api/admin/crews/members/:memberId/remove` | Remove someone from a crew, which also lets them off the fine. Nobody is told about the removal |

## Data

- `Crew`: name, tier key, invite code, `formedAt` (when it first had 2 people, cleared if it drops to 1 before signup closes), `slackChannelId`, and the Fih's post timestamps.
- `CrewMember`: one row per person per crew. Rows stay after someone leaves (`leftAt`, `leftReason`: `left`, `removed` or `admin`). Also holds `lastNudgedAt`, the discount mark and the fine mark (`fineTakenAt`, `fineTakenById`).

## Setting it up

1. Apply the migrations (`add_crews`, `add_crew_fines`) with the Prisma CLI.
2. Set `SLACK_CREW_USER_TOKEN` to the Fih's user token (see above).
3. Set `CREW_TICKET_ITEM_ID` if the ticket isn't shop item 190 in this database. Production doesn't need it.

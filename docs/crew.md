# Crews

A crew is 2 or 3 people who promise to all ship a number of hours by a date, a few less than the 75 a Taiyaki Ticket costs. If every one of them does, each of them gets the rest as a discount once those hours are approved, so they're enough for the ticket. If not, each of them gets a 2-hour fine. Crews give people a reason to code every day: teammates can see each other's hours, and a shared crew flame stays lit only on days when the whole crew codes.

Code: `backend/src/crew/` (rules in `crew-rules.ts`), the dashboard's crew tile and window in `frontend/src/lib/components/crew/`, and the admin page at `/admin/crews`.

## The rules

The rules live in code (`crew-rules.ts`). To change a date, a tier's hours or the fine, edit it there and redeploy. A tier's discount is worked out: 75 minus its hours.

There are three tiers. All dates end at 23:59 New York time (EST, since every date is in January).

| Tier | Hours each ships | By | Signup closes | Discount for each member |
|---|---|---|---|---|
| Easy | 73 | Jan 14, 2027 | Jan 11 | 2 hours |
| Medium | 72 | Jan 10, 2027 | Jan 7 | 3 hours |
| Hard | 70 | Jan 5, 2027 | Jan 2 | 5 hours |

| Rule | Value |
|---|---|
| Goal | Every member ships their tier's hours by the date, and they're approved, whenever that is. It's everyone or no one: one person short means no discount for anybody |
| Fine | 2 hours each, on every tier (`CREW_FINE_HOURS`), if the crew misses. See [The fine](#the-fine-by-hand) |
| Crew size | 2 to 3. A crew with 1 person never makes it, even if that person has the hours |
| Joining | A linked Hackatime account, a linked Slack account, no ticket yet, and no earlier crew that made it or is still in review. One running crew at a time |
| Leaving | Only in your first 24 hours in the crew (`CREW_LEAVE_HOURS`), at no cost. Someone who's the only one in it can leave any time. Once it has made it, the crew can't change. Someone who left can come back with the invite link while there's room, and gets a new 24 hours |
| Removing someone | Nobody can be removed from a crew, by crewmates or by an organizer |
| Crew flame | Lit on each day that everyone still working toward the tier's hours codes 30 minutes or more, each by their own local date |

Signup closes 3 days before each date. After that, nobody can start or join a crew on that tier. A crew that hasn't reached 2 people by then never counts (`unformed`).

### Shipped by the date, approved whenever

At first a crew had to buy its tickets by the date, at the full 75 hours, and got the discount back afterwards. Now the discount comes first: the tier's hours are enough, and an organizer gives the rest so everyone can buy their ticket.

The date is about **shipping**, since that's the part a crew controls. A ship counts if it was made by the date (`Submission.createdAt`), and its approval can come any time after. Ships made after the date don't count, even if they're for hours coded before it.

Once everyone has shipped enough, the crew is `in_review` until the last approval, before the date or long after it. Its page then says exactly "yay! your hours are in-review, after they're approved - you'll get the discount :)" (`IN_REVIEW` in `crew.ts`), and nothing about having made it.

A review can still leave someone short: it approves fewer hours than they shipped, or rejects a ship. Before the date they can ship more. After it, the crew has missed, like any other. A rejected ship that's fixed and shipped again after the date is a new ship, so it doesn't count.

Everyone can win one discount. A ticket keeps people out of another crew, but someone whose crew made it may not have bought theirs yet, so having been in a crew that made it, or is still in review, keeps them out too (`pastCrewBlock` in `crew.service.ts`).

### The ticket (`crew-tickets.ts`)

A ticket is a shop purchase (`Transaction`, kind `ShopItem`) of the ticket item that hasn't been refunded. The ticket item is 190 in production (`CREW_TICKET_ITEM_ID` in `crew-rules.ts`). Set the `CREW_TICKET_ITEM_ID` environment variable if a database has it under another ID.

Tickets don't decide whether a crew makes it. Someone who has one can't start or join a crew, the crew page stops telling them to buy one, and the admin page shows when each person bought theirs.

Once a crew has made it, "buy your ticket" shows as soon as your shop balance covers the ticket. Your balance is not your approved hours: it has your discount in it once an organizer has added it, and leaves out what you've spent on other things. If you have your discount and still can't afford the ticket, it says how many more hours you need. Only you see that.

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
| `active` | The date hasn't passed, and someone still has hours to ship (or only one person is left) |
| `in_review` | At least 2 people, all of them shipped the tier's hours by the date, and some of those are still in review. Nobody is owed a discount or a fine yet |
| `made_it` | The same, and all of them have the tier's hours approved. Everyone in the crew is owed the discount |
| `missed` | The date passed and someone was short, or only one person was left, so nobody gets the discount. Everyone still in it gets the fine, unless only one person was left |

| Member status | Meaning |
|---|---|
| `in_progress` | Hasn't shipped the tier's hours yet |
| `awaiting_review` | Shipped the tier's hours by the date (or so far), and some of them are still in review |
| `approved` | And they've been approved, or their discount has been marked given |
| `missed` | The date passed and they hadn't shipped enough, or a review since then left them short |

A crew makes it as soon as its last member's hours are approved, which can be weeks before the date or after it. From then on it's settled: nobody can join or leave, so nobody can cost anyone else the discount. People stay in their crew until its date, and then it moves to their past crews, in review or not. A crew that never got a second member moves there too, once signup closes.

A third person can still join while signup is open, until the crew has made it. The discount then depends on all three.

A crew that drops back to 1 person before signup closes goes back to `forming`. If that happens after signup closes, the crew can't make it any more. The person left can leave and join a crew with a later date.

### Changing who's in a crew

Joining and leaving each run in one transaction that locks the crew's row first, then the `users` row of whoever is joining. Then it looks again at who's in the crew and whether it has made it. The shop locks the buyer's `users` row to sell a ticket and never locks a crew, so none of them can deadlock. A new crew operation has to keep to that order (`lockForChange` in `crew.service.ts`).

If someone clicks leave twice, the second click does nothing and nothing is posted twice.

### Leaving

Each person has 24 hours from when they joined (or started) the crew to back out. After that they're in it until the date, so nobody can drop their crew when it gets hard, or to dodge the fine. The 24 hours are each person's own: someone who started a crew two days ago can't leave once a friend joins, though the friend still can.

Someone on their own can always leave (`canLeave` in `crew-rules.ts`). They have no crewmates to back out on, and since people can only be in one running crew, they'd be stuck in one that can't make it.

There's no other way out. Crewmates can't remove someone, even someone who has stopped coding, and organizers can't either.

The result is worked out from whoever is still in. So if the only person who still needs hours leaves a crew of 3 in their first 24 hours, the other two have made it.

### How hours count (`crew-hours.ts`)

Shipped hours decide whether someone is done in time, and approved hours whether the crew has made it.

- **Tracked:** Hackatime hours on the member's linked projects, right now.
- **Shipped:** for each project, its latest ship that wasn't rejected. An approved ship counts its approved hours. A ship still in review counts the Hackatime hours it was shipped with. So it's the most those ships can still come to. Adding them up in order also says when someone had shipped enough, which the flame needs.
- **Approved:** for each project, the approved hours of its latest approved ship.

Once the date has passed, only ships made by then count, so a finished crew's hours can only change by a review. Hours an organizer adds to or takes from someone's balance are never approved hours.

If an approval is undone later, those hours stop counting, even after the date, and the crew's result can change. Marking someone's discount given settles it for them: from then on they count as approved whatever happens to their ships (`isApproved` in `crew.service.ts`).

A ship silently rejected for fraud still looks like it's in review to the player and their crewmates, as it does everywhere else. So to them their crew can stay `in_review` for good. The admin page flags it as a **silent reject** and counts it as rejected, so there the crew is `missed` once its date passes. Marking a fine taken for anyone in it settles it, and from then on the players see that it missed too. Nobody can be taken out of a crew, so that costs their crewmates the discount like any other miss. Fines are taken by hand, so an organizer can choose not to take the crewmates'.

## The crew flame

The flame needs per-day coding time. `UserDailyActivity` used to save only days with an hour or more (the streak bar). It now saves every day with 30 minutes or more. Only days with an hour or more are `qualified`, and streaks only read those, so streaks work exactly as before. Days before this change only have rows for an hour or more, so a 30-to-60-minute day from back then doesn't count toward the flame.

The streak is the number of days in a row the flame was lit, ending today. While today isn't lit yet, the streak ends yesterday instead, so there's still time to keep it going. It never counts back past the day the crew formed, by its members' local dates (the earliest, if they differ), so a crew that forms in the evening can light its flame that day. Someone who joined later isn't needed for the days before they joined.

Someone who has shipped the tier's hours isn't needed from that day on. They've done their part, and it wouldn't be fair for the flame to go out because they stopped. Once everyone has, nobody is left to keep the flame going, so it goes out.

## The Fih (Slack)

The Fih is a real Slack user (made with taiyaki@hackclub.com, named shuon in Slack), not a bot. Its messages are in `crew-messages.ts`, in shuon's voice: lowercase, short lines, excited. It runs each crew's group DM. It posts with that user's own token, `SLACK_CREW_USER_TOKEN` (an `xoxp-…` user token from a Slack app installed by the Fih, with the **user** scopes `chat:write`, `im:write` and `mpim:write`). If the token isn't set, nothing posts and everything else works the same. The admin page shows a warning when it's missing.

`conversations.open` with the members' Slack IDs gives the same group DM for the same people every time, and a new one when the members change. `Crew.slackChannelId` keeps the latest.

| When | What the Fih says | Where |
|---|---|---|
| A crew forms (2nd member joins) | Welcome: the tier's hours, the date to ship them by and what the ticket costs once they're approved | Group DM |
| A 3rd member joins | Welcome to the new group | The new group DM |

That's all it says. It doesn't check in on anyone, or post when someone leaves, when a crew makes it or misses, or when signup closes on a crew nobody joined. People see those on the crew page.

People choose crew names and their own display names, so `crew-messages.ts` puts every name through `plain()`. It escapes `&`, `<` and `>` (`escapeMrkdwn` in `backend/src/slack/mrkdwn.ts`), so a name can't ping a channel or hide a link, and swaps `*`, `_`, `~` and `` ` `` for look-alikes, so it can't break the bold. Any new message has to do the same.

Welcomes go out in the background, one at a time per crew and in order, so nobody's click waits for Slack. If one fails it's logged and not retried. One that's still going out when the backend restarts is lost.

Each request to Slack gets 5 seconds. If Slack answers 429, the Fih waits as long as `Retry-After` says and tries again, twice at most.

Slack won't open a group DM with a deactivated account in it, so a crew with one gets no welcome (a warning in the logs). Its crew page still works.

`lastCheckinAt`, `resultPostedAt` and `madeItPostedAt` on `Crew` and `lastNudgedAt` on `CrewMember` are left over from messages the Fih no longer sends. Nothing reads or writes them.

## The discount (by hand)

An organizer gives every discount by hand. No code changes the ticket's price, adds hours or refunds anything, and players are only told that "an organizer gives each of you the discount by hand", not how or when.

When a crew reaches `made_it`, everyone in it shows under **Discounts to give** on `/admin/crews`. That can be well before the date or after it, and most of them can't buy their ticket until they have the discount, so it's worth doing soon. An organizer adds the hours to their balance (a superadmin can on the Users page), then clicks **Mark given**. The shop still charges 75 for the ticket. That saves `discountGivenAt` and `discountGivenById`, like marking a shop order fulfilled. If another admin already marked them, the page says so (409) and reloads, so nobody gets it twice. Members who left before the crew made it aren't owed anything.

Some people will already have bought their ticket at 75 by then. They get the same hours, which stay in their balance.

**Undo** clears the mark, and they go back to counting by their approved hours. If those have dropped below the tier's since, the crew stops being `made_it` and they can't be marked again, so the page warns about that first.

## The fine (by hand)

When a crew misses, everyone in it gets a 2-hour fine (`CREW_FINE_HOURS`), whichever tier it was on. A crew in review owes nothing unless a review leaves someone short. Like the discount, an organizer takes it by hand and no code touches anyone's balance.

Who owes it is worked out each time, never stored (`owesFine` in `crew-rules.ts`):

| Someone who… | Fine? |
|---|---|
| Was still in a crew that missed | Yes, even if they shipped their own hours. It's everyone or no one, like the discount |
| Left | No. They can only do that in their first 24 hours |
| Was the only one left, because their crewmates left | No. They couldn't have made it alone |
| Was in a crew that never got a second person | No |

They show under **Fines to take** on `/admin/crews`. An organizer takes the hours (a superadmin can adjust someone's hours on the Users page), then clicks **Mark taken**, which saves `fineTakenAt` and `fineTakenById`. **Undo** clears the mark and doesn't give any hours back. As with discounts, a second admin marking the same person gets a 409.

The fine is shown wherever someone agrees to a crew: under the start and join buttons and in "how this works". So are the 24 hours to leave. The Fih's welcome mentions neither.

## The dashboard

The crew tile on the dashboard opens the crew window (`/app?window=crew`), where people pick a tier, start or join a crew, and follow it. The first time someone could start a crew, a spotlight points the tile out. See `frontend/FRONTEND.md` for how they're built.

## Privacy

Crewmates see each other's display name, avatar, hours, status, whether they coded today and how many days they coded this week. They never see whether someone has a ticket, their balance or purchases, whether their discount has been given, whether their fine has been taken, emails, Slack IDs, fraud or sus flags, or silent rejects. The admin page (admins only) shows emails, Slack IDs, flags, silent rejects and when each ticket was bought, so admins can act on them. See `docs/data-scoping.md`.

## API

Player endpoints (signed in):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/crew/me` | Tiers, the ticket's shop item, your hours, what you can spend in the shop, whether you have a ticket, why you can't join (if you can't), your running crew (with whether you can still leave it, and until when, and whether you've been given your discount) and past crews (with whether you owe the fine, and whether it's been taken) |
| GET | `/api/crew/invite/:code` | Preview of the crew a link invites you to |
| POST | `/api/crew` | Start a crew `{ tier, name?, agreeToShare }` |
| POST | `/api/crew/join` | Join by code `{ code, agreeToShare }` |
| POST | `/api/crew/leave` | Leave your crew. Refused (400) after your first 24 hours in it, unless you're the only one, and once it has made it |
| PATCH | `/api/crew/name` | Rename your crew `{ name }` |

Admin endpoints (admins only):

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/admin/crews` | Every crew with every member (including people who left) and when they bought their ticket, and totals per tier |
| POST | `/api/admin/crews/members/:memberId/discount` | Mark a member's discount given. 409 if it already is |
| DELETE | `/api/admin/crews/members/:memberId/discount` | Undo that |
| POST | `/api/admin/crews/members/:memberId/fine` | Mark a member's fine taken. 400 if they don't owe one, 409 if it already is |
| DELETE | `/api/admin/crews/members/:memberId/fine` | Undo that |

## Data

- `Crew`: name, tier key, invite code, `formedAt` (when it first had 2 people, cleared if it drops to 1 before signup closes), `slackChannelId`, and the Fih's post timestamps.
- `CrewMember`: one row per person per crew. Rows stay after someone leaves (`leftAt`). Also holds the discount mark and the fine mark (`fineTakenAt`, `fineTakenById`).

## Setting it up

1. Apply the migrations (`add_crews`, `add_crew_fines`, `drop_crew_left_reason`) with the Prisma CLI.
2. Set `SLACK_CREW_USER_TOKEN` to the Fih's user token (see above).
3. Set `CREW_TICKET_ITEM_ID` if the ticket isn't shop item 190 in this database. Production doesn't need it.

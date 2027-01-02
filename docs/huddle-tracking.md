# Huddle time tracking

Taiyaki counts how long people spend in the huddle of one Slack channel. Players see a leaderboard and their own heatmap with the `/taiyaki` slash command. Admins get the full picture at `/admin/huddles`.

## How it works

When a huddle starts in a channel, Slack posts an "A huddle started" message there (subtype `huddle_thread`). That message carries a `room` with the current `participants` and whether the huddle `has_ended`. `HuddleRoomService` reads it with `conversations.history` and the bot token (`SLACK_BOT_TOKEN`), so tracking runs on the app's own permissions, not a person's Slack session. It finds the newest unended huddle message from the last 24 hours, then re-reads just that message each minute until the huddle ends. The first search after a restart looks back 48 hours and up to 30 pages, so a deploy doesn't lose a long-running huddle in a busy channel.

(The separate `GET /api/huddles/status` endpoint still uses Slack's undocumented edge API on a person's session, via `SLACK_CLIENT_TOKEN` and `SLACK_EDGE_HEADERS`. Tracking doesn't need those.)

### Automatic lock-in (`HuddleLockInService`)

Joining the huddle locks you in; you can lock out, and the 2-hourly check stops AFK time. Each person's choice for a huddle lives in a `HuddleLockIn` row (one per person per call).

| When | What happens |
|---|---|
| Someone joins the huddle | They're locked in straight away. shoku! tells them privately (ephemeral) in the huddle's thread, with an **i'm locking out like a bum** button. People who ran `/taiyaki track off` are not locked in. |
| They drop out and come back within 10 minutes | Their choice stands, with no new message. After a longer break they're asked again. |
| 2 hours after locking in (or their last answer) | One public message in the huddle thread @-mentions everyone due: "still locked in? … i'll check back at 3:45pm ET" with a **still locked in!** button. |
| No answer within 15 minutes | Their time ends at the check-in, not 15 minutes later. shoku! tells them privately, with a **lock in** button to start again. |
| They @-mention shoku! in the huddle channel ("@shoku i'm back!") while in the huddle | Counting starts again, or an outstanding check-in is answered, without rejoining. |
| They ran `/taiyaki track off` | No join prompt and no check-ins, ever (a `HuddleOptOut` row). Any running lock-in stops. Mentioning shoku! still locks them in on purpose. `/taiyaki track on` (or `/taiyaki track` again) turns the messages back on. Their plain time in the huddle still counts toward their own total. |
| Someone locked in (and in the huddle) sends any message in the huddle channel, any thread there (including the check-in's), or a `SLACK_LOCK_IN_ACTIVITY_CHANNELS` channel | Quietly counts as "still locked in": an open check-in is answered, and the next one comes 2 hours after that message. Nothing is posted. It doesn't restart a paused lock-in; that still takes the button or a mention. |

The buttons go to `/api/slack/interactivity`. Messages and mentions arrive with the `message.channels` event that the yap counter already uses, so the bot must be a member of every activity channel. Ephemeral messages don't notify and vanish on reload, which is why the 2-hour check-in is public.

Once a minute, `HuddleTrackerService` asks who is in the huddle in `SLACK_HUDDLE_CHANNEL` and asks the lock-in service who's locked in. Everyone in the huddle gets `HuddleSession` rows, flagged `lockedIn` or not:

| Situation | What happens |
|---|---|
| Someone is in the huddle without an open session | A session opens (`joinedAt` = `lastSeenAt` = now), `lockedIn` if they're locked in |
| Someone with an open session is still there, with the same lock-in state | `lastSeenAt` = now |
| Someone locks in, or stops being locked in | Their session closes (`leftAt` = now) and a new one opens with the new flag |
| Someone with an open session is gone | `leftAt` = now |
| Someone missed their check-in | The locked-in session ends when the check-in was sent, and a plain one carries on from there |
| An open session hasn't been seen for 3 minutes | Closed at its `lastSeenAt`. The tracker was down, so the gap isn't counted. If the person is still there, a new session opens. |

A session counts from `joinedAt` to `leftAt`, or to `lastSeenAt` if it's still open. That means time never runs past the last poll that saw someone, even if polling stops. Times are accurate to about a minute.

**Locked-in vs total time.** Leaderboards, `/taiyaki all`/`week`, the daily shoutout and the admin overview count only `lockedIn` sessions. Total huddle time (every session) shows in `/taiyaki time` and the admin person view. Sessions from before the flag existed are all `lockedIn` (they were counted that way already). Time in the huddle without locking in wasn't recorded before then, so total huddle time only covers what came after.

Bots in the huddle are left out, so they never get sessions and never reach a leaderboard or the daily shoutout. Each participant is checked once with `users.info`. Bots can't join huddles, so huddle music bots like HuddleFM run as regular accounts that Slack doesn't flag with `is_bot`. So a name ending in `[bot]` or a username ending in `-bot` also counts as a bot. If Slack can't answer for someone, they count as a person.

`HUDDLE_IGNORE_USERS` (comma-separated Slack IDs) is for bot accounts the name check misses. It's applied when stats are read, so it also hides time already recorded, without deleting anything. Production sets it to HuddleFM (`U0BPZ4HM78S`), which was tracked before the name check existed.

If the Slack call fails, nothing is written. The error is logged once, and again when polling recovers. If the bot isn't in the channel or lacks `channels:history`, the error says so.

If Slack ever reports a live huddle with no participants, the backend logs `Huddle <id> is live but Slack lists no participants` once per huddle. Seeing that while people are in the call means Slack isn't filling in participants for bot reads.

Days, weekdays and hours are bucketed in **Eastern time** (`America/New_York`), the same as the question of the day.

shoku!'s daily 11:00 ET post in `SLACK_QOTD_CHANNEL` also shouts out the top 3 huddlers of the last 7 days, @mentioning them, ahead of the question of the day (see `question-of-the-day/daily-post.ts`).

## Setup

1. **Backend env**, in Orchard:
   - `SLACK_HUDDLE_CHANNEL`: the channel ID whose huddle is tracked. Leave it unset to turn tracking off.
   - `SLACK_LOCK_IN_ACTIVITY_CHANNELS` (optional): comma-separated channel IDs, besides the huddle channel, where a message from someone locked in counts as still being there (e.g. #taiyaki-help). The bot must be in each one.
   - `SLACK_BOT_TOKEN` and `SLACK_SIGNING_SECRET`: already set for the rest of the Slack integration.
2. **Bot permissions:** the Slack app (shoku!) needs the `channels:history` bot scope (`groups:history` for a private channel), then a reinstall. The bot must also be a member of the channel: `/invite @shoku!` there.
3. **Slash command:** in the Slack app config, under **Slash Commands**, create `/taiyaki`:
   - Request URL: `https://taiyaki.hackclub.com/api/huddles/slack-command`
   - Short description: `Your taiyaki huddle time and the leaderboard`
   - Usage hint: `time [@someone] | leaderboard [week]`
   - Turn on **Escape channels, users, and links sent to your app**, so `@someone` arrives as a user ID.

   Create `/lock` the same way, with the same Request URL, short description `Are you locked in?` and usage hint `in`. Then reinstall the app if Slack asks.

## `/taiyaki`

Replies are all lowercase and ephemeral (only the person who ran the command sees them, and mentions don't notify anyone), except in `SLACK_COMMANDS_CHANNEL` (#taiyaki-cmds). There they're posted for everyone, with other people's mentions turned into plain names (no `@`) so nobody on a leaderboard gets pinged. Whoever ran the command keeps their real `@` mention ("@you here's your taiyaki yap count").

| Command | Reply |
|---|---|
| `/taiyaki time` | "@you here's your taiyaki huddle time :D", then your locked-in hours (all time with rank, and last 7 days), your total time in the huddle locked in or not (all time and last 7 days), and an emoji heatmap of locked-in time over the last 6 weeks |
| `/taiyaki time @someone` | The same for someone else |
| `/taiyaki all` | All-time top 10, plus your rank if you're further down |
| `/taiyaki week` | Top 10 for the last 7 days |
| `/taiyaki track` / `track off` / `track on` | Turns shoku!'s lock-in messages off or on for you (with no argument, flips the setting) |
| `/lock in` (or `/taiyaki lock in`) | Whether you're locked in. If you are, a **lock out** button; if not, a **lock in** button. Outside the huddle it says to hop in first. Always private, even in the commands channel. |
| `/taiyaki yap` | Your message count in the channel (all time, rank, last 7 days) and a 6-week heatmap |
| `/taiyaki yap @someone` | The same for someone else |
| `/taiyaki fish` | How many fish and gold fish you have |
| `/taiyaki gamble <fish>` | Bets that many fish on a die: 4–6 wins the same amount, 1–3 loses it |
| `/taiyaki all yap` / `/taiyaki week yap` | Top 10 message senders, all time / last 7 days |

## Message counts (`yap/`)

`YapService` counts messages in `SLACK_YAP_CHANNEL` (default: `SLACK_HUDDLE_CHANNEL`). Each Slack `message` event adds a `SlackMessage` row keyed by Slack's `(channel, ts)`, so retries never double count. Thread replies count, and deleted messages are removed. Joins, edits and other system messages don't count, and neither do bots: app posts (`bot_id`), plus the same bot check as huddles (`huddles/slack-bots.ts`) and `HUDDLE_IGNORE_USERS`.

On the first start with no rows for the channel, the channel's whole history, thread replies included, is backfilled once in the background (`conversations.history` and `conversations.replies`, waiting out rate limits).

Setup: subscribe the Slack app to the `message.channels` bot event (same Request URL as the other events, `/api/slack/events`). It needs `channels:history`, and the bot must be in the channel.
| `/taiyaki` (or anything else) | The list of commands |

## Admin page

`/admin/huddles` (admins only):

- A 7-day / 30-day / all-time switch.
- Total hours, number of people, number of sessions, and who's in the huddle now.
- A GitHub-style daily heatmap and an hour-of-week heatmap for everyone.
- The top 100 leaderboard.

Everything here counts locked-in time. Click a person to see their own heatmaps and last 50 locked-in sessions, plus their total time in the huddle, locked in or not.

Endpoints: `GET /api/admin/huddles?days=` and `GET /api/admin/huddles/users/:slackUserId?days=`.

## Caveats

- **Presence, not work.** Someone who leaves a huddle open while away still racks up hours. Treat the numbers as time present.
- **Multiple replicas.** Every replica runs every cron (there's no lock), so two replicas could both open a session for the same person in the same minute and double-count them. Run the backend as one replica, or add a lock, before trusting the numbers.
- **One channel.** Sessions store `channelId`, but only `SLACK_HUDDLE_CHANNEL` is polled, and stats sum every stored session.
- **Room format.** Slack documents the `huddle_thread` message and its `room`, but doesn't spell out how quickly `participants` updates. Times are only as fresh as that list.

## Lock-in weekend report (January 2–3 2027)

`LockInWeekendService` posts one report per huddle to #taiyaki-bts, 1 hour 5 minutes after it ends (just past the devlog deadline). Huddles are never added together. For everyone with at least 4 hours in that huddle it shows:

- time in the huddle, locked in or not (5 hours needed, with 2 minutes of slack for the once-a-minute polling);
- Hackatime time inside the huddle's exact window on the projects linked to their Taiyaki projects (4 hours needed);
- whether they sent a thread reply "also to the channel" in the huddle channel between the start and 1 hour after the end. It doesn't read the devlog's contents.

People with all three are listed first, then anyone who did the 5 hours or the 4 hours but is missing something. The one-claim-per-person limit is checked by hand. Time organisers grant by hand goes in `ADDED_SECONDS`, and the report says it was added. A `OneOffPost` row keeps each report to one message; if Slack refuses, it retries every 5 minutes. Code: `backend/src/huddles/lock-in-weekend.service.ts`.

## Fish

A newly counted message in the yap channel rolls for a catch, at most once a minute per person (`FISH_ROLL_COOLDOWN_MS`), so spamming doesn't help. Each roll has a 1 in 50 chance (`FISH_CATCH_ODDS`) of catching its sender a fish, and a 1 in 500 chance (`GOLD_FISH_CATCH_ODDS`) of a gold fish. Gold fish are counted separately: they aren't worth any fish and can't be gambled. Both catches are announced in that channel. Backfilled history never catches. Admins can also give fish from `/admin/shoku`. Fish are just for fun: they are not shop hours. Code: `backend/src/yap/fish.service.ts`.

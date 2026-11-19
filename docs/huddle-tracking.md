# Huddle time tracking

Taiyaki counts how long people spend in the huddle of one Slack channel. Players see a leaderboard and their own heatmap with the `/huddles` slash command. Admins get the full picture at `/admin/huddles`.

## How it works

Slack's public Web API can't tell you who is in a huddle. The `huddles/` module uses Slack's undocumented edge API instead (`edgeapi.slack.com/cache/<team>/huddles/info`), signed in as a real person's Slack session. The live huddle status on `/app` already uses the same call.

Once a minute, `HuddleTrackerService` asks who is in the huddle in `SLACK_HUDDLE_CHANNEL` and updates `HuddleSession` rows:

| Situation | What happens |
|---|---|
| Someone new is in the huddle | A session opens (`joinedAt` = `lastSeenAt` = now) |
| Someone with an open session is still there | `lastSeenAt` = now |
| Someone with an open session is gone | `leftAt` = now |
| An open session hasn't been seen for 3 minutes | Closed at its `lastSeenAt`. The tracker was down, so the gap isn't counted. If the person is still there, a new session opens. |

A session counts from `joinedAt` to `leftAt`, or to `lastSeenAt` if it's still open. That means time never runs past the last poll that saw someone, even if polling stops. Times are accurate to about a minute.

If the edge API call fails, nothing is written. The error is logged once, and again when polling recovers.

Days, weekdays and hours are bucketed in **Eastern time** (`America/New_York`), the same as the question of the day.

## Setup

1. **Backend env**, in Orchard:
   - `SLACK_HUDDLE_CHANNEL`: the channel ID whose huddle is tracked. Leave it unset to turn tracking off.
   - `SLACK_CLIENT_TOKEN` (an `xoxc-` token) and `SLACK_EDGE_HEADERS` (a JSON object of headers, including the `d` cookie), both as secrets. Copy them from a signed-in Slack web session (app.slack.com, the browser dev tools' Network tab). They're tied to that person's session and **expire**. When they do, tracking stops and the backend logs `Huddle poll failed`. Refresh them to resume.
   - `SLACK_TEAM_ID`: the workspace ID, `E09V59WQY1E` in `.env.example`.
   - `SLACK_SIGNING_SECRET`: already set for the events endpoint.
2. **Migration:** create it with `pnpx prisma migrate dev --create-only --name huddle_sessions` in `backend/`, check it, then deploy as usual.
3. **Slash command:** in the Slack app config, under **Slash Commands**, create `/huddles`:
   - Request URL: `https://taiyaki.hackclub.com/api/huddles/slack-command`
   - Short description: `Huddle leaderboard and your hours`
   - Usage hint: `[week | me | @someone]`
   - Turn on **Escape channels, users, and links sent to your app**, so `@someone` arrives as a user ID.

   Then reinstall the app if Slack asks.

## `/huddles`

All replies are ephemeral: only the person who ran the command sees them. Mentions in the replies don't notify anyone.

| Command | Reply |
|---|---|
| `/huddles` | All-time top 10, plus your rank if you're further down |
| `/huddles week` | Top 10 for the last 7 days |
| `/huddles me` | Your all-time hours and rank, last 7 days, and an emoji heatmap of the last 6 weeks |
| `/huddles @someone` | The same for someone else |

## Admin page

`/admin/huddles` (admins only):

- A 7-day / 30-day / all-time switch.
- Total hours, number of people, number of sessions, and who's in the huddle now.
- A GitHub-style daily heatmap and an hour-of-week heatmap for everyone.
- The top 100 leaderboard.

Click a person to see their own heatmaps and last 50 sessions.

Endpoints: `GET /api/admin/huddles?days=` and `GET /api/admin/huddles/users/:slackUserId?days=`.

## Caveats

- **Presence, not work.** Someone who leaves a huddle open while away still racks up hours. Treat the numbers as time present.
- **Multiple replicas.** Every replica runs every cron (there's no lock), so two replicas could both open a session for the same person in the same minute and double-count them. Run the backend as one replica, or add a lock, before trusting the numbers.
- **One channel.** Sessions store `channelId`, but only `SLACK_HUDDLE_CHANNEL` is polled, and stats sum every stored session.
- **Fragile credentials.** The edge API is undocumented and runs on a person's session. Slack can change it or log the session out at any time.

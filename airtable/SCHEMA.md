# Airtable Table Schemas

Canonical field configs for the tables in the **YSWS - Taiyaki** base
(`appXmdERqNaQhH2Wm`). The backend reads it as `YSWS_BASE_ID`. When creating
or recreating a table, match these field names **exactly**: the code sends
literal field names, and Airtable rejects unknown ones. Sync behavior is
documented in [`docs/airtable-sync.md`](../docs/airtable-sync.md).

| Table | Table ID | Written by | Env var |
|---|---|---|---|
| [RSVPs](#rsvps) | `tblv8W531DjQp3zTp` | RSVP site on `main` (`/api/rsvp`) | `AIRTABLE_TABLE` |
| [Slack Members](#slack-members) | `tbltR5svYz474JgsR` | RSVP site on `main` (`/api/rsvp`, `/api/slack/events`) | `SLACK_MEMBERS_TABLE` |
| [Slack Left](#slack-left) | `tblGgmAwg6r5cIqG9` | backend `SlackLeftService` (`/api/slack/events`) | `SLACK_LEFT_TABLE` (name, default `Slack Left`) |
| [Users](#users) | `tbllA6fQqE20YQ2rS` | backend `AirtableService` | `YSWS_USERS_TABLE_ID` |
| [Approved Projects](#approved-projects) | `tblvhjDHvC2h8GpMa` | backend `AirtableService` | `YSWS_APPROVED_PROJECTS_TABLE_ID` |
| [Transactions](#transactions) | `tbluR4S2Cdro2AQbc` | backend `AirtableService` | `YSWS_TRANSACTIONS_TABLE_ID` |
| [Jam Entries](#jam-entries) | not created yet | backend `JamAirtableService` | `YSWS_JAM_ENTRIES_TABLE_ID` |
| [Questions of the Day](#questions-of-the-day) | `tblWYdcjABKznS1tJ` | people only; backend `QuestionOfTheDayService` reads it | `YSWS_QOTD_TABLE_ID` |
| [Songs of the Day](#songs-of-the-day) | not created yet | people only; backend `SongOfTheDayService` reads it | `YSWS_SOTD_TABLE_ID` |
Add extra Airtable-only columns freely. Nothing writes to fields it doesn't
know.

## RSVPs

Pre-launch email capture. The RSVP landing that writes this table was removed
from this branch but is still what production serves from `main`. One row per
email; the route looks up the email first and returns `409` for a repeat.

| Field name | Airtable type | Source |
|---|---|---|
| Email | Email (primary) | form input, lowercased |
| Old Loops list (moved to Users) | Formula | the Loops mailing-list id. Renamed so Loops no longer syncs from RSVPs; the live column is on [Users](#users) |
| Source | Long text | `?ref=`, `?source=` or `utm_source`, else `direct` |
| Medium | Long text | `utm_medium` |
| Campaign | Long text | `utm_campaign` |
| Referrer | Long text | `document.referrer` |
| Landing URL | Long text | page URL the RSVP came from |

## Slack Members

Everyone the RSVP site's Slack bot has ever added to the Taiyaki channels. Once
someone is in here they're never auto-added again, so leaving a channel sticks.

| Field name | Airtable type | Source |
|---|---|---|
| Slack ID | Single line text (primary) | Slack user id |
| Name | Single line text | Slack handle |
| Via | Single select | `rsvp`, `join`, `existing` or `backfill` (written with `typecast`) |
| Added At | Date, include time | when the bot added them |

## Slack Left

One row per person per Taiyaki channel they've left. The backend adds a row
when Slack sends `member_left_channel` for one of `SLACK_CHANNEL_IDS`, and
deletes it when they rejoin that channel. Onboarding invites skip any channel
listed here. Add a row by hand to keep someone out of a channel.

| Field name | Airtable type | Source |
|---|---|---|
| Slack ID | Single line text (primary) | Slack user id |
| Name | Single line text | Slack display name |
| Left At | Date, include time | when they left (updated if they leave again) |
| Channel | Single select | `#channel-name` (new names added with `typecast`) |

## Users

Lifecycle and engagement table: one row per platform user, looked up by email.
This is the table Loops syncs from: `Loops List - Taiyaki` puts every row on the
Taiyaki mailing list, and the `Loops - *` dates feed Loops contact properties.
Each date is set once and never overwritten.

| Field name | Airtable type | Source |
|---|---|---|
| Email | Email (primary) | `user.email` (lookup key) |
| Taiyaki User ID | Number, integer | `user.userId` |
| Referral Code | Single line text | `user.referralCode` |
| Loops List - Taiyaki | Formula | `"cmv8gbiun01fs0jyo2gkteq57"`, the Loops mailing-list id; not written by code |
| Loops - taiyakiSignUpAt | Date | sign-up, or the pre-auth email step |
| Loops - taiyakiAuthedWithHCA | Date | first completed Hack Club Auth login |
| Loops - taiyakiOnboardingCompletedAt | Date | onboarding completed |
| Loops - taiyakiFirstProjectCreatedAt | Date | first project created |
| Loops - taiyakiFirstSubmitAt | Date | first submission |
| Approved Hours | Number, 1 decimal | sum of approved project hours |
| Hours in Review | Number, 1 decimal | hours on projects whose latest submission isn't fully finalized: approval pending, or fraud review (Joe) still pending, except rejected submissions, which are terminal |
| Unsubmitted Hours | Number, 1 decimal | Hackatime hours on never-submitted projects |
| Country | Single line text | `user.country` |
| Slack ID | Single line text | `user.slackUserId` |
| Slack Username | Single line text | `user.slackUsername` (Slack display name, cached from Slack API) |
| Birthday | Date | `user.birthday` (date only, sent as `YYYY-MM-DD`; empty if unset) |
| Last Synced At | Date, include time | stamped on every backend write to the record (lifecycle events, stats syncs, hourly sweep, pre-auth sign-up) |
| Transactions | Link to **Transactions** | inverse of the Transactions `User` link; not written by the sync |

The stats fields (`Approved Hours` through `Birthday`) are rewritten by
`syncUserStats` (live hooks) and by the hourly sweep.

## Approved Projects

One row per approved submission: the YSWS handoff. Field names follow the
Unified YSWS template, so don't rename the template fields.

| Field name | Airtable type | Source |
|---|---|---|
| Code URL | URL (primary) | `submission.repoUrl` |
| Playable URL | URL | `submission.playableUrl` |
| First Name | Single line text | `user.firstName` |
| Last Name | Single line text | `user.lastName` |
| Email | Email | `user.email` |
| Screenshot | Attachment | `submission.screenshotUrl`, pre-resolved past the CDN redirect |
| Description | Long text | `submission.description` |
| GitHub Username | Single line text | parsed from the Code URL path |
| Address (Line 1) | Single line text | `user.addressLine1` |
| Address (Line 2) | Single line text | `user.addressLine2` |
| City | Single line text | `user.city` |
| State / Province | Single line text | `user.state` |
| Country | Single line text | `user.country` |
| ZIP / Postal Code | Single line text | `user.zipCode` |
| Birthday | Date | `user.birthday` |
| Optional - Override Hours Spent | Number, 2 decimals | delta hours: new hours over the project's previous approval |
| Optional - Override Hours Spent Justification | Long text | `project.hoursJustification`; edits made in Airtable are pulled back every 30 minutes |
| How did you hear about this? | Long text | Unified template field; not written yet |
| What are we doing well? | Long text | Unified template field; not written yet |
| How can we improve? | Long text | Unified template field; not written yet |
| Approved At | Date | date of first approval |
| Project Type | Single select | raw `ProjectType` enum value, e.g. `web_playable` (written with `typecast`, so missing options auto-create) |
| Reviewed By | Single line text | reviewer's "First Last" name resolved from `submission.reviewedBy`; `User <id>` if the account no longer exists |
| Admin Project Link | URL | `${FRONTEND_URL}/admin/projects/${projectId}`; written on create and edit |
| In Unified Already? | Single select | `yes` / `no`, written by [`scripts/sync-in-unified.ts`](scripts/sync-in-unified.ts) |
| Check Issues | Long text | written by [`scripts/check-records.ts`](scripts/check-records.ts) `--write` |

Records predating a field can be backfilled with
[`scripts/backfill-review-fields.ts`](scripts/backfill-review-fields.ts)
(`Project Type`, `Reviewed By`).

## Transactions

Mirror of the `transactions` Postgres table: one row per transaction, both
kinds (`ShopItem`, `AdminAdjustment`). Created live on purchase, PATCHed in
place on fulfill/unfulfill/refund; a sweep every 10 minutes backfills any row
that missed its live sync. The Airtable record id is stored back in
`transactions.airtable_rec_id`.

| Field name | Airtable type | Config | Source |
|---|---|---|---|
| Transaction ID | Number (primary) | Integer precision | `transactionId` |
| User | Link to another record | Link to the **Users** table (single record). Empty until the user has an `airtableRecId` (i.e. has synced to the Users table). | `user.airtableRecId` |
| Email | Lookup | Lookup via the **User** link → Users `Email`. Read-only; not written by the sync. | (lookup) |
| Slack ID | Lookup | Lookup via the **User** link → Users `Slack ID`. Read-only; not written by the sync. | (lookup) |
| First Name | Single line text | | `user.firstName` |
| Last Name | Single line text | | `user.lastName` |
| Kind | Single select | Options (pre-create both, exact spelling): `ShopItem`, `AdminAdjustment` | `kind` |
| Item Description | Long text | | `itemDescription` (up to 500 chars) |
| Item Name | Single line text | | `item.name` (empty for non-shop kinds) |
| Variant Name | Single line text | | `variant.name` (empty if no variant) |
| Cost (Hours) | Number | 1 decimal place, **must allow negative** (AdminAdjustment credits are stored as negative cost) | `cost` |
| Fulfilled | Checkbox | | `isFulfilled` |
| Fulfilled At | Date | Include time | `fulfilledAt` (cleared on unfulfill) |
| Refunded At | Date | Include time | `refundedAt` |
| Created At | Date | Include time | `createdAt` |
| Order Notes | Long text | | `orderNotes` (buyer-entered at checkout, up to 1000 chars) |

Notes:
- The sync always sends the full field set with explicit `null`s, so manual
  edits to these columns in Airtable get overwritten on the next PATCH.
- Deleting a record in Airtable is self-healing: the next PATCH attempt gets a
  404, the backend nulls its `airtable_rec_id`, and the sweep recreates the
  record.

## Jam Entries

A one-way copy of Taiyaki's Jam to Japan entries and their results
(`jam_entries` and `jam_votes`, see [`docs/game-jam.md`](../docs/game-jam.md)).
Every row is rewritten every 10 minutes during the jam, so edits here are
overwritten. The record id is stored back in `jam_entries.airtable_rec_id`.

| Field name | Airtable type | Config | Source |
|---|---|---|---|
| Entry ID | Number (primary) | Integer | `entryId` |
| Project ID | Number | Integer | `projectId` |
| Project Title | Single line text | | project title |
| Taiyaki User ID | Number | Integer | owner's `userId` |
| Author | Single line text | | owner's display name (set, else Slack) |
| Slack ID | Single line text | | owner's Slack ID |
| Playable URL | URL | | project |
| Code URL | URL | | project |
| Status | Single select | `entered`, `withdrawn`, `hidden` (typecast creates them) | `hidden` = project deleted, permanently rejected, fraud-failed or owner banned |
| Entered At | Date | Include time | `createdAt` |
| Votes | Number | Integer | counted votes |
| Rank | Number | Integer | by overall Bayesian score; empty unless `entered` |
| Score | Number | 3 decimals | overall Bayesian average |
| Average | Number | 3 decimals | plain mean of overall ratings |
| Fun Average | Number | 3 decimals | |
| Art Average | Number | 3 decimals | |
| Theme Average | Number | 3 decimals | |
| Last Synced At | Date | Include time | |

## Questions of the Day

The "QOTD" tab. shoku!'s daily 11:00 (New York time) post in the Taiyaki
channel asks the question whose `Date` is today. No row dated today means the
post goes out without a question. The backend only reads this table.

| Field name | Airtable type | Source |
|---|---|---|
| Date | Date (no time) | people; the day it's asked. One per day (if two share a date, the newest row wins) |
| Question | Long text | people; Slack mrkdwn works |
| Replies | Number | people; not used by the backend |
| Engagement | Percent | people; not used by the backend |

## Songs of the Day

The songs for the mini CD player in the top-right of the dashboard, and the
song in shoku!'s daily Slack post. Both show the row with `Current` ticked
(the website keeps the rows for 5 minutes, so edits show up within that).

The backend (`SongPickService`) runs the table:

- With `SPOTIFY_SOTD_PLAYLIST` set, every hour each track in the playlist gets
  a row (Title, Artist, Link) and its `Playlist Position`. Rows are never
  deleted.
- Just after midnight New York time, the song that was `Current` gets `Played`
  ticked, and `Current` moves to the first song that isn't `Played`: playlist
  songs by `Playlist Position`, then any other rows in the order they were
  added. When every song is `Played`, all are unticked and it starts over.
- If no row is `Current` (say someone unticks it), the next song is picked
  right away. Restarts never move it.

To pick today's song by hand, tick its `Current` (and untick the old one).
| Field name | Airtable type | Source |
|---|---|---|
| Title | Single line text (primary) | people; shown under the CD |
| Artist | Single line text | people; optional, shown under the title |
| Link | URL | people; a YouTube video (`youtube.com/watch?v=…`, `youtu.be/…`, `music.youtube.com/…`) or a Spotify track (`open.spotify.com/track/…`). Rows with any other link are skipped |
| Played | Checkbox | backend; ticked once a song has been the song of the day this round |
| Current | Checkbox | backend (or people, to hand-pick); ticked on today's song only. If several are ticked, the newest row wins |
| Playlist Position | Number, integer | backend; the track's place in the Spotify playlist (blank for songs not in it) |
| Cover URL | URL | people; optional `https://` image for the CD. Blank uses the YouTube thumbnail or the Spotify album art |

Rows missing a Title or Link are ignored. Add other Airtable-only columns
(notes, who picked it) freely.

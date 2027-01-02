# Backend

NestJS 12 API server for Horizons. Manages authentication, projects, submissions, reviews, the shop, and integrations with Hack Club Auth, Hackatime, Airtable, Slack, and GitHub.

## Toolchain

- **NestJS 12 + TypeScript 6.0.** TypeScript is pinned to `~6.0`: `typescript-eslint` doesn't support 6.1+ yet, and TypeScript 7 removes options this setup relied on (such as `baseUrl`).
- **ESM-only Nest packages.** NestJS 12 ships as ESM only. The backend stays CommonJS and loads them through Node's `require(esm)`, which needs Node 20.19+ or 22.12+ (the Docker image uses Node 26).
- **tsconfig.** TypeScript 6 turned `strict` on and made `types` default to `[]`, so `tsconfig.json` sets `"strict": false` (keeping the old checks) and `"types": ["node", "jest", "multer"]` (so globals like `Express.Multer` still resolve).
- **Build.** `nest build` uses the webpack builder (`"webpack": true` in `nest-cli.json`). Nest CLI 12 no longer bundles webpack, so `webpack`, `webpack-node-externals`, `tsconfig-paths-webpack-plugin` and `fork-ts-checker-webpack-plugin` are devDependencies. The CLI now prints that the webpack builder is deprecated in favor of rspack.
- **Tests.** Run them with `pnpm --filter backend test`. The script starts Jest with `--experimental-vm-modules` so it can `require()` the ESM-only Nest packages; that needs Node 24.9+. Plain `jest` fails with "Must use import to load ES Module".

## Directory Structure

```
backend/src/
├── main.ts                      # Bootstrap (CORS, Helmet, Swagger, validation pipes)
├── app.module.ts                # Root module (registers all feature modules)
├── prisma.service.ts            # Prisma client wrapper
├── redis.service.ts             # Redis operations
├── job-lock.service.ts          # Distributed job locking
├── posthog.service.ts           # PostHog analytics
├── http-exception.filter.ts     # Global exception handler
├── metadata.ts                  # Swagger metadata
├── datadog.config.ts            # Datadog tracing
│
├── auth/                        # Authentication & session management
├── user/                        # User profile service
├── projects/                    # Project CRUD & submission creation
├── devlogs/                     # Per-project progress posts (devlogs)
├── explore/                     # Feeds of everyone's devlogs and shipped projects
├── reviewer/                    # Submission review queue & actions
├── admin/                       # Admin dashboard operations
├── shop/                        # Shop, items, variants, transactions
├── gift-codes/                  # Promotional gift codes
├── hackatime/                   # Hackatime OAuth & hours tracking
├── mail/                        # Email service (currently disabled)
├── slack/                       # Slack bot integration
├── airtable/                    # Airtable record sync
├── github/                      # GitHub repo info & README fetching
├── uploads/                     # Image + video upload to CDN
├── crew/                        # Crews: 2–3 people shipping their hours by a date together
└── health/                      # Health check endpoint
```

## Modules

---

### Auth (`/api/user/auth`)

Handles Hack Club Auth (HCA) OAuth login, session management, and onboarding.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/login` | Public | Returns HCA OAuth URL (accepts optional `referralCode`, `email`) |
| GET | `/callback` | Public | OAuth callback — exchanges code, creates/updates user, sets session cookie |
| GET | `/me` | User | Returns current user with projects and submissions, plus `displayName` (the one they set, or null), `slackDisplayName` and `avatarUrl` (their Slack picture via Cachet, null without a linked Slack) |
| PUT | `/display-name` | User | `{ displayName }`: set the name other players see; empty or null goes back to the Slack name. Returns `{ customDisplayName, displayName }`. See **Display names** below |
| POST | `/verify-session` | User | Validates session is still active |
| POST | `/logout` | User | Clears session and cookies |
| POST | `/complete-onboarding` | User | Marks onboarding as complete, syncs to Airtable |
| GET | `/onboarding-status` | User | Checks if user still needs to complete profile |
| GET | `/raffle-pos` | User | Returns user's raffle position number |
| POST | `/sync` | User | Forces re-login to sync HCA profile data |

**Key implementation details:**
- State tokens are HMAC-signed with 10-minute TTL
- Sessions expire after 21 days
- `findOrCreateUser()` checks for duplicate HCA accounts, links Hackatime, assigns raffle position, and syncs to Airtable
- Cookie flags: `httpOnly`, `secure` (always), `sameSite: strict/lax`

**Display names** (`User.displayName`, `src/user/display-name.ts`):
- The name other players see: on explore, the public project page, referral lists, the streak leaderboard, and the user's own sign and profile window. Set from the dashboard's profile window.
- Shown as: the name they set, else their Slack display name. Explore and their own sign also fall back to their first name when Slack can't say (no linked Slack, or no `SLACK_BOT_TOKEN`); the public project page doesn't. Slack is only asked about users who haven't set one.
- Cosmetic only: `firstName`/`lastName` from HCA (Unified, shipping, Airtable) are never touched. Reviewer and admin views still show Slack names.
- `normalizeDisplayName` collapses whitespace and trims; empty becomes null. 400s past 24 characters (UTF-16 length, same as the input's `maxlength`), on invisible or text-reordering characters (control/format, except the zero width joiner emoji use), or on stacks of 3+ combining marks.

**Guards & Decorators:**
- `AuthGuard` (global) — validates session cookie, injects `req.user`
- `RolesGuard` — checks `user.role` against `@Roles()` decorator
- `@Public()` — bypasses auth
- `@Roles(Role.Admin)` — restricts to specific roles

---

### User (`/api/user`)

User profile service. The RSVP/sticker system is currently disabled (all methods throw "not enabled").

**Methods (service only, no active endpoints):**
- `createInitialRsvp()` — disabled
- `completeRsvp()` — disabled
- `getRsvpCount()` — returns `{ count: 0 }`
- `verifyStickerToken()` — marks StickerToken as used

---

### Projects (`/api/projects`)

User-facing project creation, editing, submission, and Hackatime linking.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/auth` | User | Create new project |
| GET | `/auth` | User | List current user's projects |
| GET | `/auth/:id` | User | Get project with submissions |
| PUT | `/auth/:id` | User | Update project fields |
| DELETE | `/auth/:id` | User | Delete project (only if no submissions) |
| POST | `/auth/submissions` | User | Submit project for review. Optional `noteForReviewer` (up to 1000 chars), shown to reviewers on the project card |
| GET | `/auth/:id/ship-check` | User | Every gate submit would fail right now, as `{ code, message }` issues in submit's order, plus `trackedHours` / `requiredHours`. Same function as submit (`evaluateShipGates`), so they can't disagree. Throttled to 20/min since it calls Hack Club Auth and Hackatime |
| GET | `/auth/:id/submissions` | User | Get project's submissions |
| PUT | `/auth/:id/hackatime-projects` | User | Link Hackatime projects |
| GET | `/auth/:id/hackatime-projects` | User | Get linked projects with hours |

**Submission validation rules:**
- User must be under 19 years old
- User address must be complete
- User must pass the HCA identity-verification eligibility check (`BalanceService.verifyEligibility`, same gate as shop purchases) — skipped when the admin-set `bypassIdv` flag is on the user
- Hackatime account must be linked
- All required project fields must be filled (title, description, repo URL, playable URL, screenshot)
- Global submissions freeze must be off

**Key logic:**
- `createProject()` uses a Redis lock to prevent race conditions
- First project creation auto-completes onboarding and syncs to Airtable
- `createSubmission()` recalculates hours from Hackatime API before submitting
- `updateHackatimeProjects()` validates projects aren't linked to other users
- Hackatime hours are calculated from a configurable cutoff date

---

### Devlogs (`/api/projects/.../devlogs`)

Progress posts the owner writes on a project, shown as a timeline on the project page. Content is markdown (the frontend renders it sanitized), up to 2000 characters, with up to 4 screenshots and one short clip, all on the Hack Club CDN.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/projects/auth/:projectId/devlogs` | Owner | List devlogs, newest first |
| POST | `/api/projects/auth/:projectId/devlogs` | Owner | Post a devlog (`content`, `imageUrls[]` up to 4 and/or `videoUrl`; at least one screenshot or a clip is required) |
| DELETE | `/api/projects/auth/:projectId/devlogs/:devlogId` | Owner | Soft-delete a devlog |
| GET | `/api/projects/:projectId/devlogs` | Public | Timeline for the public project page |

**Key logic:**
- Each devlog snapshots the project's `nowHackatimeHours` into `hackatimeHours` when posted. The frontend shows the difference from the previous devlog as "+Xh"; nothing calls Hackatime at post time.
- Posting is blocked on deleted and permanently rejected projects. Other users get 403, the same as other project routes.
- Deletes are soft (`deletedAt`), matching projects, so reviewers and fraud checks can still see history in the DB.
- Every new devlog needs media: at least one screenshot or a clip, else 400 (`DevlogsService.create`; it spans two fields, so it isn't a DTO decorator). Devlogs posted before the rule may have none and still show as they are.
- Older devlogs kept one screenshot in `mediaUrl`. That column isn't written any more; responses fold it into `imageUrls` when `imageUrls` is empty, so the API only ever returns `imageUrls` + `videoUrl`.
- The public list uses the same visibility rule as `GET /api/projects/:id`: drafts (no submissions), fraud-flagged and deleted projects return 404.
- Responses carry no user fields. The public list also nulls `hackatimeHours`, since tracked hours are never public (see `docs/data-scoping.md`).

**Admin endpoints** (`devlogs-admin.controller.ts`, Admin only — they include author emails and deleted devlogs):

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/admin/devlogs/stats?days=` | Admin | Totals, media mix, typical length, pace and coverage, posts per Eastern day, and the top 10 authors and projects. `days` is a rolling window; 0 or omitted is all time |
| GET | `/api/admin/devlogs` | Admin | Every devlog, newest first, with full author (name, email, Slack ID, banned) and project state (deleted, fraud, perm-reject, submissions, shipped). Query: `page`, `limit` (≤100), `q`, `userId`, `projectId`, `media` (`any`/`images`/`video`/`none`), `status` (`live`/`deleted`/`all`), `sort` (`newest`/`oldest`) |

- **Live** means the devlog and its project are both undeleted. Stats only count live devlogs, except `deletedDevlogs`, which counts the rest. Fraud-failed projects and banned authors still count as live; the list flags them, since explore hides them.
- `q` matches content, project title, and the author's email, first/last/display name or exact Slack ID; a bare number also matches devlog, project and user IDs.
- Each list item carries its place in the project's live devlogs (`position` of `projectDevlogCount`) and `hoursSincePrevious`, the tracked-hours difference from the previous live devlog.
- Pace stats (`medianDaysBetween`, `medianHoursBetween`) compare each devlog with the one before it on the same project. Hour gaps that went negative (a Hackatime recalculation) are left out. Word counts come from one SQL aggregate (`wordStats`); the rest is computed in memory over the live devlogs.

---

### Explore (`/api/explore`)

Feeds for the dashboard's explore window: what everyone else is making. Signed-in users only.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/explore/devlogs?cursor=` | User | Newest devlogs across every live project, shipped or not, 20 per page, with the project (id, title, screenshot, `hasPage`), author, `reactions` (every kind with its count and whether you added it) and `commentCount` |
| GET | `/api/explore/projects?cursor=` | User | Shipped projects, newest first, 20 per page, with devlog count and author |
| PUT | `/api/explore/devlogs/:devlogId/reactions/:kind` | User | Add your reaction (`heart`, `fire`, `eyes`, `sparkles`, `fish`); returns the new counts (60/min) |
| DELETE | `/api/explore/devlogs/:devlogId/reactions/:kind` | User | Take your reaction back; returns the new counts (60/min) |
| GET | `/api/explore/devlogs/:devlogId/comments` | User | The devlog's comments, oldest first (up to 200), each with author and `canDelete` |
| POST | `/api/explore/devlogs/:devlogId/comments` | User | Comment: `{ body }`, 1–500 characters after trimming (8/min) |
| DELETE | `/api/explore/comments/:commentId` | User | Delete a comment: your own, or any for admins and reviewers |

**Reactions and comments** (`DevlogReaction`, `DevlogComment`): people can react to and comment on devlogs in the feed. Reactions are a fixed set (`explore/devlog-social.ts`), at most one of each kind per person, so there's nothing to moderate. Comments are plain text and soft deleted (`deletedAt`, `deletedBy`) so moderation leaves a record; a banned user's comments stop showing and stop counting. Both only work on devlogs the feed shows (not deleted, live project), and comment authors appear like devlog authors (display name and Slack picture only).

**Key logic:**
- Both feeds leave out deleted projects, projects whose fraud check failed (`joeFraudPassed` false; null or true is fine) and banned users' projects.
- **Devlogs:** every devlog on those projects shows, including projects that haven't been submitted yet. `project.hasPage` is true once the project has a submission, which is when its public page opens. The feed only links the project name when it's true, since drafts have no page.
- **Projects:** only shipped projects, with at least one **approved** submission. This is stricter than the public project page, which opens up at the first submission (pending or not).
- Only fields the public project page already shows, and devlogs leave out `hackatimeHours`. Explore is signed-in only, unlike the public page, which never falls back to a first name.
- Each author is shown by their display name (see **Display names** under Auth): the one they set, else Slack, else first name.
- Each author also has `avatarUrl`: their Slack profile picture, `https://cachet.hackclub.com/users/{slackUserId}/r` (`user/avatar.ts`), which redirects to the image, so nothing is fetched server-side. Null when they have no linked Slack; Cachet serves a default silhouette for IDs it doesn't know. The URL carries the Slack ID, so the public project page doesn't get it.
- Cursor pagination: pass the last page's `nextCursor` (a devlog or project id); it's `null` on the last page.

---

### Jam (`/api/jam`, `/api/admin/jam`)

Taiyaki's Jam to Japan (Dec 13–21 2026): entering projects, the gallery, voting and the leaderboard. Full rules and the ranking formula: [`docs/game-jam.md`](../docs/game-jam.md). Dates live in `jam/jam-dates.ts`.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/jam/status` | User | Phase (`before`, `submissions`, `voting`, `closed`), dates, your projects created during the jam (each with `shipped` and its `entryId`), `participant` and `canVote` |
| POST | `/api/jam/entries` | User | Enter `{ projectId }`: your own, created during the jam, shipped (≥ 1 submission), not deleted, permanently rejected or fraud-failed. Only while submissions are open (10/min). 409 with `teamMatch` when another entry has the same repo and playable link (a team game) |
| DELETE | `/api/jam/entries/:entryId` | User | Withdraw your entry, while submissions are open. On a team, the first accepted teammate takes it over |
| POST | `/api/jam/entries/:entryId/team` | User | Ask to join an entry's team with `{ projectId }`, your own copy with the same repo and playable link. Teams are up to 3 (10/min) |
| PUT | `/api/jam/team-members/:memberId/accept` | User | Accept a join request; anyone on the team can |
| DELETE | `/api/jam/team-members/:memberId` | User | Leave a team or cancel your request (your own), or decline a pending request to your team |
| GET | `/api/jam/entries` | User | The gallery: every live entry, shuffled per viewer, with public project fields, every team member's display name and picture (`authors`), `mine`, and your own `myVote`. No totals |
| PUT | `/api/jam/entries/:entryId/vote` | User | Rate `{ fun, art, theme }` 1–5 each, or change your rating. Only while voting is open, only for jam participants, never your own entry (60/min) |
| DELETE | `/api/jam/entries/:entryId/vote` | User | Take your vote back while voting is open |
| GET | `/api/admin/jam/leaderboard` | Admin | Every live entry ranked by Bayesian average (overall, fun, art, theme), with real names, vote counts, `m` and `C` |
| POST | `/api/admin/jam/airtable-sync` | Admin | Copy every entry and its results to Airtable now |

**Key logic:**
- `JamEntry` is one per project (`projectId` unique); withdrawing sets `withdrawnAt` and entering again clears it. `JamVote` is one per voter per entry.
- Live entries: not withdrawn, and the project isn't deleted, permanently rejected or fraud-failed, and its owner isn't banned. Hidden entries drop out of the gallery and leaderboard.
- Votes from banned or fraud-flagged accounts don't count on the leaderboard.
- `JamAirtableService` copies every entry with its vote count, averages, score and rank to `YSWS_JAM_ENTRIES_TABLE_ID` every 10 minutes from the jam's start until a day after voting ends. One way only; the database is the source of truth.

---

### Song of the day (`/api/song-of-the-day`)

The dashboard's mini CD player. Signed-in users only.

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/api/song-of-the-day` | User | `{ song }`: the row with `Current` ticked in the Songs of the Day table; `null` when there's none or the table isn't configured |

**Key logic:**
- Songs come from the Airtable **Songs of the Day** table (`YSWS_SOTD_TABLE_ID`; fields in `airtable/SCHEMA.md`). The rows are cached for 5 minutes with one fetch in flight at a time, and a failed fetch keeps serving the last good list.
- `SongPickService` fills and runs that table from `SPOTIFY_SOTD_PLAYLIST`: hourly it adds every playlist track as a row with its `Playlist Position` (tracks read without API keys from Spotify's public embed page, `spotify-playlist.ts`; unofficial, so an empty read changes nothing and logs an error). Just after midnight New York it moves `Current` on: the old song gets `Played`, and the first unplayed row (by `Playlist Position`, then the order rows were added) becomes `Current`, starting over when all are `Played`. On boot it only picks if nothing is `Current`, so restarts never skip a song. The website and shoku!'s daily post both read the `Current` row; no dates involved.
- `Link` must be a YouTube video or a Spotify track (`song-of-the-day/song-link.ts`); the response carries `provider` and `embedId` so the frontend can build the player. Other links are skipped with a warning in the log.
- `coverUrl` is the row's `Cover URL`, else the YouTube thumbnail (`i.ytimg.com/vi/<id>/mqdefault.jpg`), else Spotify's oEmbed album art (fetched once per track and kept in memory; fixed host, strictly checked track id).
- shoku!'s daily Slack post (see `question-of-the-day/`) names today's song, but only when it is today's, not an older fallback.

---

### Reviewer (`/api/reviewer`)

Submission review queue and actions. Accessible to `reviewer` and `admin` roles.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/queue` | Reviewer | List pending submissions (PII-scoped). Each item carries `myRereview` when it's a reship after the requesting reviewer's own rejection — same condition as the Slack re-review ping |
| GET | `/submissions/:id` | Reviewer | Full submission detail with timeline. Includes `userBalance`, the submitter's live shop balance (approved hours minus non-refunded purchases) |
| PUT | `/submissions/:id/review` | Reviewer | Review submission (approve/reject with hours and feedback). `approvalStatus: 'pending'` is a field-only edit, not a verdict. A second verdict on a pending submission that already has one (waiting on fraud) is a 409 unless the caller is an admin — see [`docs/review-gates.md`](../docs/review-gates.md) |
| POST | `/submissions/:id/quick-approve` | Reviewer | Auto-approve using Hackatime hours |
| POST | `/submissions/:id/claim` | Reviewer | Claim a submission for review (`force` takes over another reviewer's active claim) |
| POST | `/submissions/:id/heartbeat` | Reviewer | Keep a claim alive (every 30s; stale after 90s). When the caller no longer holds it, returns `claimed: false` plus the other reviewer's active `claim` (taken over) or `claim: null` (free — re-claim) |
| DELETE | `/submissions/:id/claim` | Reviewer | Release the caller's claim |
| POST | `/submissions/:id/send-to-admin` | Reviewer | Escalate to second review (the secondary admin-only queue) with a required note (`sentToAdmin*` fields on Submission). Escalated submissions leave the reviewer queue; plain reviewers can no longer submit a verdict on them |
| DELETE | `/submissions/:id/send-to-admin` | Admin | Return a second-review submission to the regular reviewer queue |
| GET | `/tier2-queue` | Tier 2 reviewer, Admin | Ships a reviewer approved and Robert let through, waiting on tier 2 (the last check before payout), longest-waiting first, each with its payout breakdown and warnings |
| GET | `/submissions/:id/tier2` | Tier 2 reviewer, Admin | Tier 2 detail: hours (shipped, reviewer, Robert-credited, `deflateHours`, cap, payable, held back), Robert's verdict, and previews of the justification and Airtable record (email/birthday/address masked for non-admins) |
| POST | `/submissions/:id/tier2/preview` | Tier 2 reviewer, Admin | The justification generated for the given `approvedHours` and `note`, so the tier 2 page's text follows them |
| POST | `/submissions/:id/tier2/approve` | Tier 2 reviewer, Admin | Approve and pay. `approvedHours` defaults to the payable figure; lower is fine, higher only for admins with a `note`. An edited `justification` replaces the generated one, and must keep the `Taiyaki review by` / `Hackatime user ID:` / `Hackatime projects:` lines. The ship's own tier 1 reviewer may do it too |
| POST | `/submissions/:id/tier2/reject` | Tier 2 reviewer, Admin | Reject with `userFeedback` (sent to the user, `sendEmail` default true): a normal rejection, Robert told `rejected` |
| GET | `/projects/:id/notes` | Reviewer | Get shared reviewer note on project |
| PUT | `/projects/:id/notes` | Reviewer | Save reviewer note on project |
| GET | `/users/:id/notes` | Reviewer | Get shared reviewer note on user |
| PUT | `/users/:id/notes` | Reviewer | Save reviewer note on user |
| GET | `/submissions/:id/checklist` | Reviewer | Get 7-item review checklist state |
| PUT | `/submissions/:id/checklist` | Reviewer | Save checklist state |

**PII scoping:** Reviewer endpoints never expose email, address, or birthday. Only `userId`, `firstName`, `lastName`, `slackUserId`, and computed `age` are returned via `scopeUserData()`.

**Review flow:**
1. Reviewer pulls queue → gets pending submissions with project/user overview
2. Selects submission → gets full detail with timeline of all submissions and reviews
3. Reviews: sets `approvalStatus`, `approvedHours`, `userFeedback`, `hoursJustification`
4. Creates audit log entry
5. On first approval: syncs to Airtable with delta hours (subtracts previously approved hours)
6. Sends Slack DM always on status change; email is conditional

**Quick approve:** Auto-fills `approvedHours` from Hackatime hours, sets status to `approved`, sends Slack notification only (no email). Pending submissions only.

**Guards on both review paths** (hours are the shop currency):
- Nobody can review or quick-approve their own project, whatever their role. Own projects are left out of `/queue`. The superadmin `PATCH /api/admin/projects/:id` refuses `approvedHours` on the caller's own project for the same reason.
- `approvedHours` must be ≥ 0. Plain reviewers can't go above the submission's tracked hours (or the project's already-approved hours, if Hackatime has since dropped); admins can.
- Any edit to an already-finalized submission (hours, feedback, verdict) is admin-only; flipping approved ↔ rejected stays superadmin-only.

---

### Admin (`/api/admin`)

Full administrative operations. Accessible to `admin` role only.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| **Submissions** |||
| GET | `/submissions` | Admin | All submissions with full user/project details; optional `?projectId=` scopes to one project. Each row carries `airtableRecordUrl` — a deep link into the Approved Projects table when synced |
| GET | `/submissions/:id/audit-logs` | Admin | Audit log history for a submission |
| PATCH | `/submissions/:id` | Superadmin | Edit a submission's snapshot fields (description, playable/repo/screenshot URLs, hackatime hours at submit). Changed fields are recorded in the submission audit log. Verdict fields are excluded — those go through `PUT /api/reviewer/submissions/:id/review` |
| **Projects** |||
| GET | `/projects` | Admin | Slim project list: latest submission + submission count and a PII-free owner summary (full detail via `/projects/:id`) |
| GET | `/projects/:id` | Admin | Full project detail: all project fields incl. Robert fraud state (`joeProjectId`, `joeFraudPassed`, `joeReviewResult`, `joeTrustScore`, `joeJustification`), submissions, and full owner info (incl. `slackUserId`, raw birthday/address) — powers the admin project detail page |
| GET | `/projects/:id/timeline` | Admin | Full project timeline (creation, submissions, reviews) |
| POST | `/projects/:id/recalculate` | Admin | Recalculate hours from Hackatime |
| POST | `/projects/recalculate-all` | Admin | Bulk recalculate all projects |
| PUT | `/projects/:id/unlock` | Admin | Unlock a locked project |
| DELETE | `/projects/:id` | Admin | Delete a project |
| **Fraud review** |||
| GET | `/fraud-review/queue` | Admin | Silently-rejected projects awaiting a perm-reject decision (+ already perm-rejected) |
| GET | `/fraud-review/gallery` | Admin | All submitted projects in review-gallery shape (type/hours + `joeProjectId`, `joeFraudPassed`, latest submission's `reviewerVerdict`/`reviewed` — the reviewer gate's decision, set even while fraud is still pending — plus finalized `approvalStatus`) — powers `/admin/fraud-review` |
| POST | `/fraud-review/:projectId/perm-reject` | Admin | Permanently reject a silently-rejected project |
| POST | `/projects/:id/joe-reset` | Admin | Reset fraud state and re-send to Robert under a new externalId, for a fresh fraud review (sent now if the latest submission is reviewer-approved, otherwise when a reviewer approves it) |
| **Users** |||
| GET | `/users` | Admin | Paginated users (`page`, `limit` ≤200, `q` search on name/email/Slack ID/Hackatime ID; an `@`-prefixed token matches only the Slack display name, `sort` incl. decay-aware streak sorts); each user's projects carry only the latest submission; each user carries hour balance fields (`totalApprovedHours`, `totalSpent`, `balance`) computed via per-page grouped aggregates matching `BalanceService` |
| PUT | `/users/:id/fraud-flag` | Admin | Toggle `isFraud` flag |
| PUT | `/users/:id/sus-flag` | Admin | Toggle `isSus` flag |
| PUT | `/users/:id/bypass-idv` | Admin | Toggle `bypassIdv` flag (skips the IDV check on submission) |
| PUT | `/users/:id/ban` | Admin | Set/clear `banned` (+ optional `reason`). Banning deletes the user's active sessions; the `AuthGuard` and login callback reject banned users. Ban, fraud/sus flags and IDV bypass can't target your own account, and only a superadmin can apply them to an admin or superadmin (same idea as the role-change guards) |
| PUT | `/users/:id/slack` | Admin | Manually set `slackUserId` |
| **Transactions** |||
| GET | `/transactions` | Admin | Unified ledger of all transactions (`kind`, `userId`, `fulfilled`, `refunded`, `limit` filters) + per-kind summary. Each entry's user carries `balance` (current spendable balance via grouped aggregates matching `BalanceService`) so the UI can flag users who have gone negative |
| GET | `/transactions/export` | Admin | CSV export of the ledger (same filters + `q` search), enriched with address/phone for fulfilment |
| GET | `/transactions/:id` | Admin | Full transaction detail: buyer identity (incl. address/phone and current `balance`), item/variant, plus `adjustments` — the user's full `AdminAdjustment` history (hours, reason, reversed state), newest first |
| POST | `/users/:id/hours-adjustment` | Superadmin | Create an `AdminAdjustment` transaction crediting/deducting hours (requires `reason`) |
| **Reviewer payouts** |||
| GET | `/reviewer-payouts` | Admin | Per-reviewer payout summary: review counts split at the July 13 2026 rate cutoff (00:00 ET), unpaid counts, whole-block owed hours under the reviewer's current rate flags, carryover, total paid, flags |
| GET | `/reviewer-payouts/:userId/history` | Admin | Past payouts for a reviewer (hours, counted reviews, rate applied, `refunded` from the backing transaction) |
| PUT | `/reviewer-payouts/:userId/flags` | Superadmin | Toggle `reviewerPayoutsEnabled` (can be paid at all) and/or `reviewerBoostedRateEnabled` (1h/5 for post-cutoff reviews instead of the 1h/15 base rate) |
| POST | `/reviewer-payouts/:userId/payout` | Superadmin | Atomically pay all whole blocks of unpaid reviews as one `AdminAdjustment` credit; marks paid reviews via `Submission.reviewerPayoutId` so they can never be paid twice. Optional `expectedHours` rejects with 409 when counts changed since the UI loaded |
| **Metrics** |||
| GET | `/metrics` | Admin | Dashboard metrics (total hours, users, projects, submitted projects) |
| GET | `/reviewer-leaderboard` | Admin | Reviewer stats (approved, rejected, total, last reviewed) |
| GET | `/priority-users` | Admin | Users near 50-hour threshold with pending approvals |
| **Slack** |||
| GET | `/slack/lookup-by-email` | Admin | Find Slack user by email |
| GET | `/slack/user-info` | Admin | Get Slack user info by ID |
| **Settings** |||
| GET | `/settings` | Admin | Global settings (submission freeze and shop disable flags, whitelists) |
| PUT | `/settings/submissions-frozen` | Admin | Toggle global submissions freeze |
| PUT | `/settings/total-submissions-frozen` | Admin | Toggle total freeze (ignores the whitelist) |
| GET/POST/DELETE | `/settings/submission-whitelist[/:userId]` | Superadmin | Users who can submit during a freeze |
| PUT | `/settings/shop-disabled` | Admin | Toggle the shop off; shop purchases are blocked except for whitelisted users (`BalanceService.assertShopOpen`) |
| GET/POST/DELETE | `/settings/shop-whitelist[/:userId]` | Superadmin | Users who can purchase while the shop is disabled |

**Key operations:**
- `recalculateProjectHours()` re-fetches hours from Hackatime API for individual or all projects
- `getProjectTimeline()` builds a comprehensive timeline with creation, submissions, reviews, and audit log entries
- `getPriorityUsers()` uses raw SQL to find users who need 50+ hours and would reach it with pending approvals
- `getAllUsers()` pages/searches/sorts in the database (raw SQL for ordering so streak sorts apply the same lazy decay the UI displays), then hydrates one page of users via Prisma
- `getStats()` (dashboard) and `getProjectsManifestSummary()` are served from in-process TTL caches (5 min / 30 min) with in-flight dedup; `?refresh=true` bypasses the cache — the Manifest sweep otherwise makes one external HTTP call per project

---

### Shop (`/api/shop`)

Shop items, variants, purchases, and transaction management.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| **Public** |||
| GET | `/shops` | Public | List public shops |
| GET | `/items` | Public | List items from active public shops. Inactive items are included (the shop shows them as unavailable); drafts are left out. Admin-pinned items come first (newest pin first), then active before inactive, then cheapest first |
| GET | `/items/:id` | Public | Get one item. 404 for drafts and for items in an inactive or private shop |
| **User** |||
| GET | `/auth/balance` | User | User's balance (approved hours - spent) |
| GET | `/auth/access` | User | `{ open }` — false when the shop is disabled via global settings and the user is not on the shop whitelist |
| POST | `/auth/purchase` | User | Purchase item (validates eligibility, shop not disabled for this user, stock, limits, shipping address). Optional `orderNotes` (≤1000 chars) saved on each created transaction. 10 req/min per user |
| GET | `/auth/shipping-address` | User | `{ address }`: the user's current primary HCA address and recipient name (the address name, or the account name until it syncs), or `null` when incomplete. Shown in the checkout confirm step |
| GET | `/auth/transactions` | User | User's transaction history. Admin adjustments show a neutral label instead of the stored description (which has the admin's id and reason) |
| GET | `/auth/pinned-item` | User | Get pinned item. `null` while the pinned item is a draft |
| POST | `/auth/pinned-item` | User | Set pinned item. 404 for drafts |
| DELETE | `/auth/pinned-item` | User | Remove pinned item |
| **Admin** |||
| GET | `/admin/shops` | Admin | List all shops |
| POST | `/admin/shops` | Admin | Create shop |
| PUT | `/admin/shops/:id` | Admin | Update shop |
| DELETE | `/admin/shops/:id` | Admin | Delete shop. Refused if any of its items have purchases — set it inactive instead (transactions cascade off items, so a delete would refund every buyer) |
| POST | `/admin/shops/:shopId/items` | Admin | Create item. Optional `isDraft` |
| PUT | `/admin/items/:id` | Admin | Update item, including `isActive` and `isDraft`. `isPinned: true` sets `pinnedAt` to now (so re-pinning moves the item back to the very start), `false` clears it |
| DELETE | `/admin/items/:id` | Admin | Delete item. Refused if it has purchases — set it inactive instead |
| POST | `/admin/items/:id/variants` | Admin | Create variant |
| PUT | `/admin/variants/:id` | Admin | Update variant |
| DELETE | `/admin/variants/:id` | Admin | Delete variant |
| GET | `/admin/transactions` | Admin | List transactions (filter by shopId) |
| DELETE | `/admin/transactions/:id` | Admin | Refund (delete transaction) |
| PUT | `/admin/transactions/:id/fulfill` | Admin | Mark fulfilled (sends email) |
| DELETE | `/admin/transactions/:id/fulfill` | Admin | Unmark fulfilled |

**Purchase validation:**
- Checks user is `verified_eligible` via external Hack Club API
- Validates item/variant exists and is active. A draft item is treated as not found
- Enforces `maxPerUser` limit
- Requires a complete shipping address on the account (every item, digital included)
- Special handling for item #1 (Midnight ticket) — registers user in attend.hackclub.com

---

### Gift Codes (`/api/gift-codes`)

Promotional gift code distribution via email.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/:code` | Public | Get gift code info (image, description, claimed status) |
| POST | `/:code/claim` | Public | Mark code as claimed |
| POST | `/admin/send` | Admin | Generate and email codes to multiple recipients |
| GET | `/admin` | Admin | List all gift codes |

**Send flow:** Generates unique hex codes, looks up user names, builds Fillout claim URL with parameters, sends email with claim link.

---

### Hackatime (`/api/hackatime`)

Hackatime OAuth integration and hours tracking.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/link` | User | Get Hackatime OAuth URL |
| GET | `/callback` | User | OAuth callback (auto-closes browser window) |
| POST | `/unlink` | User | Unlink Hackatime account |
| GET | `/projects/unlinked` | User | Projects not linked to any Horizon project |
| GET | `/projects/linked/:id` | User | Projects linked to specific project |
| GET | `/projects/all` | User | All user's Hackatime projects |
| GET | `/hours/total` | User | Total `nowHackatimeHours` across all projects |
| GET | `/hours/approved` | User | Total approved hours |
| POST | `/hours/recalculate` | User | Recalculate all project hours from Hackatime |
| GET | `/account` | User | Check if account is linked and token is valid |

**Key logic:**
- OAuth state tokens are HMAC-signed with user ID
- `handleCallback()` checks for duplicate Hackatime accounts across users
- Hours are fetched since a configurable cutoff date (currently 2026-02-21)
- `recalculateNowHackatimeHours()` updates all projects in parallel
- `calculateHackatimeHours()` sums durations and rounds to 0.1 hours

---

### GitHub (`/api/github`)

GitHub repository information and README fetching. Accessible to `reviewer` and `admin` roles.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/repo?url=<github-url>` | Reviewer | Fetch repo stats, commits with diff stats |
| GET | `/readme?url=<github-url>` | Reviewer | Get raw README markdown content |

**Key implementation details:**
- **gh-proxy:** All GitHub API calls go through Hack Club's [gh-proxy](https://gh-proxy.hackclub.com/docs) (`https://gh-proxy.hackclub.com/gh/<github-path>`, `X-API-Key: GH_PROXY_API_KEY`), which serves them from a pool of donated tokens and caches GETs for 5 minutes. The proxy allows 10 req/s per key, so requests are spaced ~110ms apart and a 429 is retried after its `Retry-After`.
- **Commit fetching:** Lists the newest 1,000 commits on the default branch (10 pages of 100; `repoUrl` is student input, so a link to a huge repo must not be paged through to the end); the newest 100 get additions/deletions stats (one request each, in batches of 8). Older commits show without stats.
- **README resolution:** Asks GitHub's `/repos/{owner}/{repo}/readme` endpoint (default branch, any filename), then falls back to `raw.githubusercontent.com` across `main`/`master` and `README.md`/`readme.md`/`Readme.md`.
- Without `GH_PROXY_API_KEY`, calls go straight to api.github.com unauthenticated (60 req/hr) — fine for local dev only.

---

### Announcements (`/api/announcements`)

Admin-authored announcements with a markdown body. Announcements are global: every user sees all active ones, each with a per-user `isRead`. Managed by Admin + Event Viewer (Superadmin inherits Admin).

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/auth` | User | All active announcements, with `isRead`, newest-first |
| POST | `/auth/:id/read` | User | Mark read (idempotent upsert) |
| GET | `/admin` | Admin/EventViewer | List all |
| GET | `/admin/:id` | Admin/EventViewer | Get one |
| POST | `/admin` | Admin/EventViewer | Create |
| PUT | `/admin/:id` | Admin/EventViewer | Update |
| DELETE | `/admin/:id` | Admin/EventViewer | Delete |

---

### Help: FAQ and guides (`/api/help`)

The FAQ (landing page and the dashboard's faq window) and the guides (the dashboard's guides window), written in the admin dashboard. Each list shows in `sortOrder`; hidden (`isActive: false`) rows are kept for admins only. FAQ answers are inline markdown (links, bold, italics, line breaks); guide bodies are full markdown. Managed by Admin + Event Viewer, like announcements; FAQ collaborators can edit both too.

**FAQ collaborators.** Admins can give specific people access to the FAQ and guides, from the Collaborators box on the admin FAQ page. That adds the `faq_editor` role (`FaqEditorsService`), which passes the FAQ and guide routes below (marked "+FaqEditor") and nothing else: not announcements, not the collaborator list. Removing someone takes the role off and leaves their other roles alone; if it was their only role they go back to `user`. Admins and event viewers can already edit, so they can't be added.

**FAQ synced with the Slack canvas.** When `SLACK_FAQ_CANVAS_ID` is set, `FaqCanvasSyncService` keeps the website FAQ and that canvas the same, whichever is edited. What both held when they last matched is stored in `FaqCanvasSync`, so a sync can tell which side changed since and copies it over the other. Website saves are written to the canvas straight away. The canvas is read every 20 seconds, and an edit is taken once it reads the same twice in a row. If both changed (say Slack was down during a save), neither is touched until someone picks one on the admin FAQ page; the same happens if they differ on the very first sync. An emptied canvas or a question with no answer is never copied to the website; the reason shows on the admin page. Anyone who can edit the canvas can change the public FAQ.

The formats are in `faq-canvas.ts`. On the canvas, each question is a bold line starting with a plain `>` (written as `\> **question**` so Slack doesn't turn it into an indented quote), each answer line is a paragraph, and an empty paragraph sits between questions; lines starting with `>` in any of Slack's spellings are read as questions. Headings aren't synced: Slack keeps the canvas's title when it's replaced, but other headings, and text above the first question, go the next time the website writes to it. Questions untouched on the canvas keep the website's exact text, and hidden ones keep their place. The bot needs `canvases:read`, `canvases:write` and edit access to the canvas.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/faq` | Public | Shown FAQ questions and answers, in order |
| GET | `/guides` | Public | Shown guides (id, title, summary), in order |
| GET | `/guides/:id` | Public | One shown guide with its body |
| GET | `/admin/faq` | Admin/EventViewer/+FaqEditor | The whole FAQ as `text`, and its `canvas` status: `canvasId` (null = not synced), `lastSyncedAt`, `lastError`, `conflictText` (the canvas's version when both sides changed) |
| PUT | `/admin/faq` | Admin/EventViewer/+FaqEditor | `{ text, baseText }`: save the whole FAQ. 400 says what's wrong with the text; 409 if the FAQ changed since `baseText` (12 a minute) |
| POST | `/admin/faq/sync` | Admin/EventViewer/+FaqEditor | Sync with the canvas now; `{ keep: 'website' \| 'canvas' }` settles a conflict (6 a minute) |
| GET | `/admin/faq/editors` | Admin | FAQ collaborators (people with `faq_editor`): `userId`, `name`, `email`, `slackUserId` |
| GET | `/admin/faq/editors/search?q=` | Admin | Up to 10 people matching a name, email, Slack username or Slack ID, flagged `isEditor` / `canEditAlready` |
| POST | `/admin/faq/editors` | Admin | `{ userId }`: add the `faq_editor` role. 400 for admins and event viewers, who can already edit |
| DELETE | `/admin/faq/editors/:userId` | Admin | Take the `faq_editor` role off |
| GET | `/admin/guides` | Admin/EventViewer/+FaqEditor | Every guide, hidden ones too |
| POST | `/admin/guides` | Admin/EventViewer/+FaqEditor | Add a guide (goes to the bottom) |
| PUT | `/admin/guides/order` | Admin/EventViewer/+FaqEditor | Save a new order: `{ ids }`, every id once |
| GET | `/admin/guides/:id` | Admin/EventViewer/+FaqEditor | Get one |
| PUT | `/admin/guides/:id` | Admin/EventViewer/+FaqEditor | Edit title, summary, body or shown |
| DELETE | `/admin/guides/:id` | Admin/EventViewer/+FaqEditor | Delete |

---

### Uploads (`/api/uploads`)

Image and video upload to Hack Club CDN.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/` | User | Upload image (20MB max, 10 req/min throttle) |
| POST | `/video` | User | Upload a devlog clip: MP4, MOV or WebM (50MB max, 5 req/min throttle) |

Both routes check the file's magic bytes (images: PNG, JPEG, GIF, WebP, AVIF; clips: MP4/MOV by `ftyp` brand, WebM by its EBML DocType; the client's MIME type isn't trusted), upload to Hack Club CDN via `HC_CDN_API_KEY`, and return `{ url }`. Oversized files get a 413. Video has its own route so the screenshot fields that use `/` stay image-only. Clip length (60s) is only checked in the browser.

---

### Utils (`/api/utils`)

User-URL reachability checks for the project ship/edit flows.

**Endpoints:**

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/check-url?url=...&type=url\|repo` | User | Forwards to the URL-check worker (30 req/min throttle) |

**Why this is a thin forwarder.** The backend does *not* fetch user-submitted URLs directly. Any outbound request whose host comes from user input is sent to the separate [URL-check worker](#url-check-worker) (`url-check/` in this repo), which refuses anything that resolves to a private or internal address. The backend's responsibility shrinks to: parse the URL for basic UX errors, forward to the worker over a bearer-authed POST, relay the JSON response.

**Env vars:** `URL_CHECK_WORKER_URL` (the worker's address), `URL_CHECK_WORKER_SECRET` (the same value as the worker's `URL_CHECK_WORKER_SECRET`). If either is unset, the endpoint skips the check and returns `{ ok: true, status: 0, embeddable: null }` (with a warning in the log), so the ship and edit forms aren't blocked. Reviewers still open each link themselves.

**If you add a feature that fetches a user-supplied URL** (link preview, OG image, webhook verification, "import from URL", favicon probe — anything where the host comes from user input), **route it through the Worker too.** Do not call `fetch()` directly on a user URL from backend code. The pattern is one POST to the Worker; everything else stays the same.

Response shape (mirrors the Worker):
```ts
{ ok: boolean; status: number; error?: string; favicon?: string | null; embeddable?: boolean | null }
```
`status` is bucketed: `200` (reachable), `400` (4xx), `500` (5xx), `0` (no response or blocked). Never the raw upstream status — exposing 401-vs-404 to the caller turns this into an external-service fingerprinting primitive.

`embeddable` reports whether the URL can be shown inside an `<iframe>`: `false` when the target sets `X-Frame-Options` or a CSP `frame-ancestors` directive that blocks framing, `true` when nothing blocks it, and absent/`null` when the Worker couldn't determine it. The admin review dash's `DemoIframe` uses this to swap a blocked demo's preview for an "Open in new tab" prompt instead of a silently blank frame. **The Worker populates this field** (see below) — the backend only relays it.

Test script: `bun scripts/url-check-test.ts` covers both the Worker directly and the backend forwarder. See the script header for required env vars.

---

### Mail (internal service)

Email sending service. **Currently disabled** — logs intent but does not send via SMTP.

**Email types supported:**
- RSVP confirmation
- Early supporter stickers (delayed 5 min)
- OTP codes
- Submission approved/denied
- Gift code claim links
- Order fulfilled notifications

Uses MJML templates for HTML rendering. Has a job queue with distributed locking for scheduled emails.

---

### Slack (internal service)

Slack bot integration. No controller — used internally by other modules.

**Methods:**
- `lookupSlackUserByEmail(email)` — find user by email
- `getSlackUserInfo(slackUserId)` — get display name and email
- `sendDirectMessage(slackUserId, text, blocks?)` — open DM channel and post message
- `notifySubmissionReview(slackUserId, project, status, hours, feedback)` — formatted review notification with emoji
- `postToChannel(channelId, text, blocks?)` — post a message to a channel (bot must be a member)
- `getChannelName(channelId)` — channel name without `#`

Called by the Reviewer service on every submission status change.

### Slack channels (`slack-channels/`)

Taiyaki channel membership for `SLACK_CHANNEL_IDS`. The two Slack endpoints are `@Public()` and check Slack's request signature with `SLACK_SIGNING_SECRET`.

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| POST | `/api/slack/interactivity` | Slack signature | "Leave channels" button on onboarding DMs |
| POST | `/api/slack/events` | Slack signature | Events API: answers `url_verification`. `member_left_channel` adds a row to the Airtable **Slack Left** table. `member_joined_channel` clears that channel's row and adds the person to the other Taiyaki channels they're missing (skipped when the join came from the bot's own invite, so it never loops). Replies at once and does the work afterwards. |
| POST | `/api/admin/slack-channels/backfill?apply=true` | Admin | Catch-up: everyone in at least one channel plus every non-banned platform user with a Slack ID is invited to the channels they're missing, except channels listed for them in Slack Left. Without `apply=true` it's a dry run. Returns per-channel counts (members, to add, skipped for having left, invited, failures by Slack error) and the Slack Left list. |

`SlackChannelsService.syncUser` (onboarding and joins) invites someone to every channel they're missing, never one listed for them in Slack Left (`SlackLeftService`). If Slack Left can't be read, the invite is skipped. Table layout: `airtable/SCHEMA.md#slack-left`. Everything here needs `SLACK_BOT_TOKEN` and `SLACK_CHANNEL_IDS`; the bot needs the `channels:read`, `groups:read`, `channels:manage`/`groups:write` (invites), `users:read` scopes, and the app must be subscribed to `member_joined_channel` and `member_left_channel`.

**Reviewer channel pings** (`SLACK_REVIEW_NOTIFICATIONS_CHANNEL`):
- On every reviewer verdict — `Reviewer.notifyReviewersChannelOfReview()`.
- When a user reships a project after a **reviewer rejection** — `Projects.notifyReviewerOfResubmission()` @-mentions the reviewer who rejected the prior submission so they can pick the re-review back up. Skipped for fraud silent-rejects and when the reshipped submission is itself silently fraud-rejected at creation.

---

### Post as shoku! (`shoku/`)

Lets admins send Slack messages as the bot from `/admin/shoku`, with `SLACK_BOT_TOKEN`. The channel list uses `users.conversations` (`channels:read`, plus `groups:read` for private channels). Each send is logged with the admin's user ID. Slack errors come back as plain sentences (for example, `not_in_channel` says to `/invite @shoku!`).

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/admin/shoku/channels` | Admin | Channels shoku! is a member of (`id`, `name`, `isPrivate`, `isDefault`), sorted by name. `isDefault` marks `SLACK_QOTD_CHANNEL`, the Taiyaki channel |
| GET | `/api/admin/shoku/people?q=` | Admin | Up to 8 Taiyaki users with a Slack ID whose first name, last name or Slack username contains `q` (`slackUserId`, `name`, `slackUsername`), name-starts-with matches first. Feeds the @mention picker |
| POST | `/api/admin/shoku/fish` | Admin | `{ slackUserId, amount, gold? }`: adds `amount` (1 to 1000) fish, or gold fish, to that balance and returns `{ fish, goldFish }`. Posts nothing; logs which admin gave them |
| POST | `/api/admin/shoku/messages` | Admin | `{ text, channel?, threadUrl?, broadcast?, unfurl? }`: posts `text` (mrkdwn) in `channel`, or in the thread of the message `threadUrl` links to (its channel wins). `broadcast` also shows a thread reply in the channel; link previews are off unless `unfurl`. Returns `{ channel, ts, permalink }` |

---

### Huddles (`huddles/`)

Live huddle status and huddle time tracking for one channel (`SLACK_HUDDLE_CHANNEL`). Tracking reads who's in the huddle from the channel's "A huddle started" message (`room.participants`) with the bot token and `channels:history`. The live status endpoint still uses Slack's undocumented edge API on a real person's session (`SLACK_CLIENT_TOKEN` + `SLACK_EDGE_HEADERS`). Full write-up: [`docs/huddle-tracking.md`](../docs/huddle-tracking.md).

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/huddles/status?channel=` | Signed in | Is a huddle live in one of the `SLACK_CHANNEL_IDS` channels, and who's in it |
| POST | `/api/huddles/slack-command` | Slack signature | `/taiyaki` slash command: `time` and `time @someone` (hours, rank and an emoji heatmap of the last 6 weeks), `all` and `week` leaderboards (the old `leaderboard [week]` still works); `yap`, `yap @someone`, `all yap`, `week yap` for message counts (`yap/`). Also serves `/lock in`: whether you're locked in, with a button to change it. Ephemeral, all-lowercase replies. |
| GET | `/api/admin/huddles?days=` | Admin | Totals, who's live, leaderboard (top 100), daily and hour-of-week heatmaps. `days` omitted or 0 is all time |
| GET | `/api/admin/huddles/users/:slackUserId?days=` | Admin | One person's total, rank, heatmaps and last 50 sessions |
| GET | `/api/admin/daily-post/preview` | Admin | `{ text }`: shoku!'s daily post exactly as it would go out right now (live huddle and yap leaderboards, today's song and question). Posts nothing |

`HuddleTrackerService` runs every minute: it opens a `HuddleSession` for each new person in the huddle, bumps `lastSeenAt` for people still there, and closes sessions for people who left. A session not seen for 3 minutes (tracker down, credentials expired) is closed at its `lastSeenAt`, so outages never count as huddle time. Days and hours are bucketed in Eastern time.

---

### Crew (`/api/crew`, `/api/admin/crews`)

Crews of 2 or 3 people who all try to ship a tier's hours by its date (easy 73 by Jan 14, medium 72 by Jan 10, hard 70 by Jan 5). If every one of them does, the crew is `in_review` until all those hours are approved, whenever that is, and then each is owed the rest of the 75-hour Taiyaki Ticket as a discount (2, 3 or 5 hours), which an organizer gives by hand and marks given. If not, each owes a 2-hour fine (`owesFine`), also taken by hand and marked. Nothing here changes a price, a balance or a transaction. The rules are constants in `crew/crew-rules.ts`. Group DMs come from the Fih, a real Slack user posting with `SLACK_CREW_USER_TOKEN` (`crew-slack.service.ts`). Without the token, nothing posts. Full write-up: [`docs/crew.md`](../docs/crew.md).

| Method | Path | Auth | Purpose |
|--------|------|------|---------|
| GET | `/api/crew/me` | Signed in | Tiers, the ticket's shop item, your hours, what you can spend in the shop, whether you have a ticket, why you can't join (if you can't), your running crew (members' hours and status, the flame, the invite code, whether you can still leave it, whether you've been given your discount), past crews and whether you owe the fine for them |
| GET | `/api/crew/invite/:code` | Signed in | Preview of the crew an invite link is for: name, tier, members, whether it's full |
| POST | `/api/crew` | Signed in | Start a crew `{ tier, name?, agreeToShare }` |
| POST | `/api/crew/join` | Signed in | Join by invite code `{ code, agreeToShare }` |
| POST | `/api/crew/leave` | Signed in | Leave your crew. Refused after your first 24 hours in it (`CREW_LEAVE_HOURS`), unless you're the only one, and once it has made it |
| PATCH | `/api/crew/name` | Signed in | Rename your crew `{ name }` |
| GET | `/api/admin/crews` | Admin | Every crew and member (with email, Slack ID, fraud/sus flags, silent rejects and when they bought their ticket), who owes the fine, per-tier totals, and discount and fine hours still to do and done |
| POST | `/api/admin/crews/members/:memberId/discount` | Admin | Mark a member's discount given (only when their crew made it). 409 if it already is |
| DELETE | `/api/admin/crews/members/:memberId/discount` | Admin | Undo that mark |
| POST | `/api/admin/crews/members/:memberId/fine` | Admin | Mark a member's fine taken (only when they owe one). 409 if it already is |
| DELETE | `/api/admin/crews/members/:memberId/fine` | Admin | Undo that mark |

Hours come from `crew-hours.ts`: each project's latest ship made by the tier's date, leaving out rejected ones. The approval can come any time. Someone whose discount is marked given counts as approved from then on, even if a ship is rejected later. Tickets (`crew-tickets.ts`: a purchase of the ticket item, 190 or `CREW_TICKET_ITEM_ID`, that isn't refunded) only decide who can't start or join a crew, along with having been in one that made it or is still in review. The Fih posts a welcome when a crew forms and when a third person joins, in the background, so requests don't wait for Slack. Changes to who's in a crew lock the crew's row, then the joiner's `users` row, so they can't race each other or a ticket purchase.

---

### Airtable (internal service)

Syncs data to Airtable. No controller — used internally by other modules.

**Methods:**
- `syncUserEvent(userId, eventName)` — creates/updates User record with event timestamps (signUp, firstProjectCreated, firstSubmit, onboardingCompleted)
- `createApprovedProject(submission)` — creates Approved Projects record on first approval (with delta hours calculation)
- `updateApprovedProject(submission)` — updates existing record when re-editing an approval
- `syncTransaction(transactionId)` — mirrors one transaction to the Transactions table (creates when `airtableRecId` is null, PATCHes otherwise); fired after every transaction create/refund/fulfill/unfulfill
- `syncAllTransactions()` — catch-up sweep creating records for all transactions with null `airtableRecId` (startup + hourly cron in `AirtableSyncService`)

Table field configs live in [`airtable/SCHEMA.md`](../airtable/SCHEMA.md); flow docs in [`docs/airtable-sync.md`](../docs/airtable-sync.md).

---

### Health (`/api/healthcheck`)

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| GET | `/` | Public | Returns `{ success: true, message: 'Health check passed' }` |

---

## Database Schema

Managed by Prisma. Schema at `prisma/schema.prisma` with 30+ migrations.

### Core Models

| Model | Key Fields | Purpose |
|-------|------------|---------|
| **User** | hcaId, email, firstName, lastName, birthday, address fields, role, onboardComplete, hackatimeAccount, hackatimeAccessToken, rafflePos, airtableRecId, isFraud, isSus, banned, bannedReason, bannedAt, reviewerPayoutsEnabled, reviewerBoostedRateEnabled | Student profiles |
| **Project** | userId, projectTitle, projectType, description, approvedHours, nowHackatimeHours, nowHackatimeProjects[], URLs, isLocked, joeFraudPassed, joeReviewResult (what Robert's fraud review concluded), joeTrustScore (the old 1-10 score, on ships reviewed before December 2026), joeCreditedHours (Robert's own hour count, for comparison) / joeDeflateHours (the fraud reviewer's `deflateHours`, taken off the ship's Hackatime hours to cap tier 2's payout), joeHackatimeRanges (per Hackatime project, the dates Robert credited time, for the Airtable justification) (+ other joe\*) | Student projects |
| **Devlog** | projectId, userId, content (markdown), imageUrls[], videoUrl, mediaUrl (legacy, read-only), hackatimeHours (snapshot at posting), deletedAt | Owner's progress posts on a project |
| **Submission** | projectId, approvalStatus (reconciled final outcome), reviewPassed (reviewer gate), approvedHours, hackatimeHours, hoursJustification, reviewerAnalysis, pendingSendEmail, reviewedBy, reviewedAt, finalizedAt, airtableRecId, reviewerPayoutId (null = review not yet paid), sentToAdminAt/ById/Note (reviewer escalation to the admin queue — never exposed to users), reviewerApprovedHours + tier2ReviewedAt/ById/Note + tier2Justification (tier 2, the last check before payout, and the justification as tier 2 edited it — see `docs/review-gates.md`; never exposed to users) | Per-project submissions |
| **SubmissionAuditLog** | submissionId, adminId, action, newStatus, approvedHours, changes (JSON) | Review audit trail |
| **ReviewerPayout** | reviewerUserId, hours, reviewsCountedBefore/After (split at the July 13 2026 rate cutoff), boostedRateApplied, transactionId (unique, the AdminAdjustment credit), createdByUserId | Audit trail linking a reviewer payout transaction to the exact reviews it paid (via Submission.reviewerPayoutId) |
| **ReviewerNote** | projectId or userId, content | Shared reviewer notes |
| **ReviewerChecklist** | submissionId, checkedItems (JSON) | 7-item per-submission checklist |

### Commerce Models

| Model | Key Fields | Purpose |
|-------|------------|---------|
| **Shop** | slug, description, isActive, isPublic | Shop containers |
| **ShopItem** | shopId, name, cost, maxPerUser, isActive, isDraft, pinnedAt, imageUrl | Purchasable items. Inactive items still show in the shop as unavailable; drafts (`isDraft`) are admin-only and never reach a user endpoint. `pinnedAt` is set when an admin pins the item to the start of the shop (null when unpinned); it's separate from `PinnedItem`, a user's goal item |
| **ShopItemVariant** | itemId, name, cost, isActive | Item variants |
| **Transaction** | userId, kind, itemId, variantId, cost, isFulfilled, refundedAt, orderNotes, airtableRecId | Purchase records (mirrored to Airtable) |
| **PinnedItem** | userId, itemId | User's pinned shop item |

### Other Models

| Model | Key Fields | Purpose |
|-------|------------|---------|
| **Announcement** | title, previewText, body (markdown), showOnOpen, showAsTag, isActive | Admin-authored announcements, all global |
| **FaqItem** | question, answer (inline markdown), sortOrder, isActive | The FAQ, edited in the admin dashboard or on the Slack canvas |
| **FaqCanvasSync** | siteText, canvasText | One row: what the FAQ and its Slack canvas held when they last matched |
| **Guide** | title, summary, body (markdown), sortOrder, isActive | Guides in the dashboard's guides window |
| **AnnouncementRead** | userId, announcementId | Per-user read state |
| **UserSession** | userId, expiresAt | Auth sessions (21-day TTL) |
| **EmailJob** | recipientEmail, status, scheduledFor, lockedBy | Email queue |
| **GiftCode** | code, email, filloutUrl, isClaimed | Promotional codes |
| **GlobalSettings** | submissionsFrozen, totalSubmissionsFrozen, submissionWhitelist, shopDisabled, shopWhitelist | App-wide flags and whitelists |
| **HackatimeLinkOtp** | otpCode, email, userId | OTP for Hackatime linking |
| **HuddleSession** | slackUserId, channelId, callId, joinedAt, lastSeenAt, leftAt (null = still in), lockedIn | One stretch of time someone spent in the tracked huddle, locked in or not. Only `lockedIn` rows count on leaderboards. Keyed by Slack ID (no FK) so people without accounts are counted |
| **HuddleLockIn** | callId + slackUserId (unique), channelId, status (asked / locked / chilling / paused), askedAt, confirmedAt, checkSentAt, lastSeenAt | Someone's opt-in for one huddle: only `locked` time is counted, with a public check-in every 2 hours (`huddles/huddle-lock-in.service.ts`, see `docs/huddle-tracking.md`) |
| **SlackMessage** | channelId + ts (primary key), slackUserId, postedAt | One message in the yap channel, for `/taiyaki yap` counts. Keyed by Slack's own ids so retried events never double count |
| **OneOffPost** | key (primary key), postedAt | A message the bot sends exactly once, such as the lock-in weekend report |
| **FishBalance** | slackUserId (primary key), fish, goldFish | Just-for-fun fish for `/taiyaki fish` and `/taiyaki gamble`; gold fish are a separate collectible count |
| **UserDailyActivity** | userId + localDate (unique), seconds, qualified | Coding time per local day. Saved from 30 minutes (the crew flame); `qualified` (an hour or more) marks the days streaks count |
| **Crew** | name, tier, inviteCode, formedAt (null while under 2 people), slackChannelId, lastCheckinAt / resultPostedAt / madeItPostedAt | A crew (`docs/crew.md`) |
| **CrewMember** | crewId, userId, joinedAt, leftAt, lastNudgedAt, discountGivenAt, discountGivenById, fineTakenAt, fineTakenById | Someone's place in a crew. Rows stay after they leave |
| **JamEntry** | projectId (unique), userId, withdrawnAt, airtableRecId, airtableSyncedAt | A project entered into the game jam (`docs/game-jam.md`) |
| **JamVote** | entryId + voterId (unique), fun, art, theme (1–5 each) | One participant's rating of another entry, changeable until voting ends |
| **JamTeamMember** | entryId, userId, projectId (unique), accepted, acceptedAt | Someone else on a jam team, with their own copy of the game; pending until a teammate accepts |

### Enums

- **Role** (strings on `User.roles`): `user`, `admin`, `reviewer`, `tier2_reviewer` (tier 2 before payout; also counts as a reviewer), `event_viewer`, `faq_editor`, `superadmin`
- **ProjectType**: `windows_playable`, `mac_playable`, `linux_playable`, `web_playable`, `cross_platform_playable`, `hardware`
- **ApprovalStatus**: `pending`, `approved`, `rejected`

## Security

### Authentication
- Session-based with 21-day expiry
- HMAC-signed state tokens with 10-minute TTL
- Cookie flags: `httpOnly`, `secure` (always), `sameSite: strict/lax`
- Global `AuthGuard` on all routes (opt out with `@Public()`)

### Authorization
- Role-based: `@Roles(Role.Admin)`, `@Roles(Role.Reviewer, Role.Admin)`
- PII scoping for reviewers (no email, address, birthday exposed)
- Fraud/sus flags hidden from normal users

### Rate Limiting
- Global: 1M requests/hour
- File uploads: 10 images/minute, 5 clips/minute
- URL check (`/api/utils/check-url`): 30 requests/minute
- Applied via NestJS `ThrottlerModule`

### Server-Side Request Forgery (SSRF)
The backend never makes outbound HTTP requests against user-supplied URLs. The one feature that needs to (`/api/utils/check-url`) forwards to the separate URL-check worker; see the [Utils module](#utils-apiutils) and [URL-check worker](#url-check-worker) for details. Any new feature that needs to fetch a user URL must use the same worker — do not introduce direct `fetch(userUrl)` calls in backend code.

### Audit Trail
- `SubmissionAuditLog` records every review action with admin ID, status change, hours, and diff of changes

## External Integrations

| Service | Purpose | Config |
|---------|---------|--------|
| **Hack Club Auth** | OAuth login (OpenID Connect) | `HACKCLUB_CLIENT_ID`, `HACKCLUB_CLIENT_SECRET`, `HACKCLUB_REDIRECT_URI` |
| **Hackatime** | Time tracking OAuth + hours API | `HACKATIME_CLIENT_ID`, `HACKATIME_CLIENT_SECRET`, `HACKATIME_API_KEY` |
| **Airtable** | Record sync for users, approved projects, and transactions; question-of-the-day schedule (read only); song-of-the-day list (read only) | `YSWS_AIRTABLE_API_KEY`, `YSWS_BASE_ID`, `YSWS_USERS_TABLE_ID`, `YSWS_APPROVED_PROJECTS_TABLE_ID`, `YSWS_TRANSACTIONS_TABLE_ID`, `YSWS_JAM_ENTRIES_TABLE_ID` (jam results copy, optional), `YSWS_QOTD_TABLE_ID`, `YSWS_SOTD_TABLE_ID` |
| **Slack** | DM notifications to students; daily reviewer leaderboard (UTC midnight); shoku!'s daily post (11:00 New York time, all lowercase: the top 3 huddlers and top 3 message senders of the last 7 days, which @mentions them, today's song of the day (sent without link previews), and the question dated today in the Airtable QOTD table, see `airtable/SCHEMA.md`; any part may be missing, and with none nothing posts; needs `chat:write` and the bot in the channel) | `SLACK_BOT_TOKEN`, `SLACK_REVIEWER_LEADERBOARD_CHANNEL` (optional — channel ID; leaderboard cron no-ops if unset), `SLACK_QOTD_CHANNEL` (optional — channel ID; daily post no-ops if unset) |
| **Slack (the Fih)** | The welcome in each crew's group DM, posted as a real Slack user rather than the bot (`docs/crew.md`). Needs the user scopes `chat:write`, `im:write` and `mpim:write`. Unset, nothing posts | `SLACK_CREW_USER_TOKEN` (optional) |
| **Loops** | Transactional emails (submission reviewed) | `LOOPS_API_KEY`, `LOOPS_TID_SUBMISSION_APPROVED`, `LOOPS_TID_SUBMISSION_DENIED` |
| **GitHub** | Repo info and README for reviewers, via gh-proxy | `GH_PROXY_API_KEY` |
| **Lapse** | Timelapse recordings for reviewers | `LAPSE_API_TOKEN` (needs Lapse admin permissions) |
| **Hack Club CDN** | Image and video uploads | `HC_CDN_API_KEY` |
| **PostHog** | Analytics | `POSTHOG_API_KEY` |
| **Datadog** | APM tracing | `DD_TRACE_ENABLED` |
| **attend.hackclub.com** | Midnight ticket registration | Called on item #1 purchase |
| **URL-check worker** | Isolated outbound fetch for user-supplied URLs (SSRF mitigation) | `URL_CHECK_WORKER_URL`, `URL_CHECK_WORKER_SECRET` |

### URL-check worker

Lives in [`url-check/`](../url-check/README.md) and runs as its own deployment (its own Dockerfile, no dependencies), reached by the backend over the cluster's internal address. It accepts `POST /` `{ url, type }` with a bearer secret and returns `{ ok, status, error?, favicon?, embeddable? }`. The worker:

- Runs inside our cluster, so it refuses anything that could reach internal services: non-http(s) schemes, credentials in the URL, non-web ports, IP-literal hostnames (incl. octal/decimal/IPv6 forms after WHATWG normalization), single-label and internal names (`localhost`, `*.svc.cluster.local`, `*.internal`, …) and its own hostname.
- Resolves DNS itself and refuses private, loopback, link-local, CGNAT and reserved addresses (IPv4-mapped and NAT64 forms are judged by their embedded IPv4 address), then connects to exactly the address it checked, so DNS rebinding can't slip past. Redirects are followed by hand (at most 5), re-checking every hop. 8-second timeout.
- Never reads response bodies (status + headers only).
- Buckets status codes so the backend can't be used as a fingerprinting tool for external services.
- `type=url`: reachability, `favicon` (`<origin>/favicon.ico`, not probed) and `embeddable`. `type=repo`: probes `<repo root>/info/refs?service=git-upload-pack` (path after `/tree/`, `/blob/` or `/-/` is dropped), so only public git repos pass.
- `embeddable`: any `X-Frame-Options` (`DENY`/`SAMEORIGIN`/`ALLOW-FROM`) → `false`; a CSP `frame-ancestors` directive → `false` unless it contains a bare `*`; neither → `true`.

Tests: `node --test url-check/check.test.mjs` (unit tests plus a few live checks; `URL_CHECK_OFFLINE=1` skips the live ones), and `bun backend/scripts/url-check-test.ts --worker` end to end against a running worker. See the script for required env vars.

## Key Business Flows

### Project Submission
1. User creates project → Redis lock prevents duplicates → auto-completes onboarding
2. User links Hackatime projects → validates not linked to other users
3. User fills all fields (title, description, repo, playable URL, screenshot)
4. User submits → validates age < 19, address complete, Hackatime linked, submissions not frozen
5. Hours recalculated from Hackatime API at submission time

### Submission Review
1. Reviewer fetches queue → pending submissions with PII-scoped user data
2. Reviewer opens submission → full detail with timeline
3. Reviewer sets status, hours, feedback → audit log created
4. First approval → Airtable record created with delta hours
5. Subsequent edits → Airtable record updated
6. Slack DM sent always; email sent conditionally

### Shop Purchase
1. User checks balance (approved hours - spent)
2. User confirms the order in a confirm step showing their primary HCA address and its recipient name, plus optional order notes
3. User purchases → validates `verified_eligible` via external API, checks stock, per-user limits and that an address exists
4. Transaction created with `orderNotes`, balance deducted. The address is not copied onto the order: fulfilment always ships to the user's current address and address name
5. Item #1 (Midnight ticket) → registers in attend.hackclub.com
6. Admin fulfills → email sent to user

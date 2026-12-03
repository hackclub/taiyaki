# Backend overview

A map of the NestJS backend, for building on the platform and adapting it for Taiyaki. It was written from the controllers, services and `backend/prisma/schema.prisma`, which are the source of truth. `backend/BACKEND.md` is older and wrong in places (see [Docs that are out of date](#docs-that-are-out-of-date)).

## What runs

```
browser ──► gateway :3000 ──┬─ /api/*   ──► backend  :3002  (NestJS + Prisma → PostgreSQL)
                            ├─ /admin/* ──► admin    :5174  (SvelteKit, base path /admin)
                            └─ /*       ──► frontend :5173  (SvelteKit)
```

- **PostgreSQL is the only hard dependency.**
- **No Redis needed:** `RedisService` is a no-op stub and its lock always succeeds.
- **No queues or workers.** Side effects are fire-and-forget promises, plus the cron jobs listed under [Background jobs](#background-jobs).
- **Routes:** every controller hard-codes its `api/...` prefix; there is no global prefix.
- **API docs:** Swagger UI at `/api/docs`, JSON at `/api/docs-json`. They load a hand-committed `backend/src/metadata.ts` that is out of date, so treat them as a guide.
- **Errors** always look like `{ success: false, error: string | string[] }`.
- **Validation:** a global `ValidationPipe` with `whitelist` + `forbidNonWhitelisted`, so unknown body fields return a 400.
- **CORS:** allows `CORS_ORIGIN`, with credentials. It only matters if the browser calls `:3002` directly instead of going through the gateway.

### Running it locally

```bash
pnpm install
pnpm --filter backend prisma:generate     # Prisma client → backend/generated/prisma
pnpm --filter backend prisma:deploy       # applies migrations; needs DATABASE_URL in backend/.env
pnpm run dev                              # gateway + backend + frontend + admin
```

Boot fails without a reachable, migrated database: a metrics snapshot runs a query on startup. Don't point local dev at production API keys. Startup sweeps call Airtable, Hackatime and Slack whenever their keys are present.

### Environment variables

`backend/.env.example` has the full list. The ones that matter:

| Area | Variables | Needed for |
|---|---|---|
| Core | `DATABASE_URL` | **Booting** (the only hard requirement) |
| | `NODE_ENV`, `PORT`, `CORS_ORIGIN`, `COOKIE_DOMAIN` | Cookie flags and CORS |
| | `FRONTEND_URL` | Links in Slack, emails and Airtable. Defaults to `https://taiyaki.hackclub.com`. |
| Login | `HACKCLUB_CLIENT_ID`, `HACKCLUB_CLIENT_SECRET`, `HACKCLUB_REDIRECT_URI`, `STATE_SECRET` | Logging in at all. The redirect URI must be `<gateway origin>/api/user/auth/callback`. |
| | `HACKCLUB_AUTH_URL`, `HACKCLUB_OAUTH_SCOPES` | Optional. The Hack Club Auth server (default `https://auth.hackclub.com`) and the space-separated scopes to request. Previews set both for the staging instance. Setting the scopes replaces the default login list; the ship step's re-auth adds `birthdate address phone basic_info` on top either way (see `docs/auth-flow.md`). |
| Hackatime | `HACKATIME_CLIENT_ID`, `HACKATIME_CLIENT_SECRET`, `HACKATIME_REDIRECT_URI`, `HACKATIME_API_KEY`, `HACKATIME_CUTOFF_DATE` | Linking Hackatime, counting hours, shipping. The cutoff falls back to Taiyaki's start, `2026-10-01T00:00:00Z`, everywhere; the admin review UI hard-codes the same date. |
| Uploads | `HC_CDN_API_KEY` | Screenshot uploads (400 without it) |
| Optional | `SLACK_*`, `LOOPS_*`, `YSWS_*` (Airtable), `JOE_*` (fraud), `MANIFEST_*`, `GH_PROXY_API_KEY`, `LAPSE_API_TOKEN`, `URL_CHECK_WORKER_*` (the `url-check/` service), `HALCEON_*`, `POSTHOG_*`, `DD_*` | Each integration quietly no-ops or warns when unset. Without `JOE_*` the fraud gate counts as passed. |

## Auth

1. The frontend calls `GET /api/user/auth/login`, which returns `{ url }`; send the browser there.
   - Optional query params: `email`, `referralCode`, `utm_source`, and `redirect` (a relative path).
2. Hack Club Auth redirects to `GET /api/user/auth/callback`. It finds or creates the user from the OAuth claims: name, email, birthday, Slack ID, address and verification status.
3. The callback sets the cookies:
   - **`sessionId`**: httpOnly, `secure`, 21 days. `SameSite=Strict` in production; `SameSite=Lax` in dev.
   - **`email`**: only for new users, 10 minutes.
4. It then redirects the browser:
   - to **`/app/onboarding`** if onboarding isn't finished, ignoring any `redirect`;
   - otherwise to the `redirect` path, or **`/app`**.
5. Login failures (banned user, not YSWS-eligible, expired state) come back as JSON on the callback URL. There is no error page.

**Session checks.** The global `AuthGuard` reads the `sessionId` cookie on every route. It returns 401 when there's no valid session and 403 when the user is banned. Routes marked `@Public()` skip it. `GET /api/user/auth/me` returns the current user.

**Roles** live in `User.roles[]`: `user`, `reviewer`, `admin`, `event_viewer`, `faq_editor`, `superadmin`. Superadmin passes every check. `faq_editor` opens the FAQ and guides endpoints; admins grant it from the FAQ page.
- `superadmin` can't be granted through the API, so **the first admin has to be set directly in the database**.
- `@Roles()` only applies on controllers that also use `RolesGuard`.

**Onboarding is not enforced by the backend.** The frontend has to redirect unfinished users. Onboarding completes via `POST /api/user/auth/complete-onboarding`, or automatically when the user creates their first project.

**Production caveat:** the session cookie is `SameSite=Strict` and is set at the end of a redirect chain that starts on `auth.hackclub.com`. The first document request to `/app` right after login may not carry the cookie, so a server-side auth check on that request can wrongly see a logged-out user. Checking auth with a client-side `/me` call after the page loads works.

## Features

| Feature | Module | What it does |
|---|---|---|
| Accounts | `auth/` | Hack Club Auth login, sessions, onboarding, referrals (the referral code is the user ID), re-sync of profile data |
| Projects | `projects/` | Create, edit, delete drafts, link Hackatime projects, ship (submit) |
| Hours | `hackatime/` | Hackatime OAuth link, live hours, recalculation; hours only count after `HACKATIME_CUTOFF_DATE` |
| Review | `reviewer/` | Queue, claim with heartbeat, verdicts, notes, checklist, escalate to admin, AI-hour breakdown |
| Fraud | `fraud-review/`, `admin/` | Sends each ship to Robert (Telescreen) once a reviewer approves it, polls every 5 min for verdicts and records our outcomes there, silent rejects, permanent rejects. See `docs/review-gates.md` |
| Currency | `balance/` | The currency is **hours**: balance = approved hours − spent |
| Shop | `shop/` | Shops, items, variants, purchases, fulfilment, refunds, shop on/off switch and whitelist |
| Announcements | `announcements/` | Markdown announcements shown to every user, with read state |
| Help | `help/` | FAQ and guides, edited in the admin dashboard and readable without signing in |
| Song of the day | `song-of-the-day/` | Today's song for the dashboard's CD player, read from Airtable (`YSWS_SOTD_TABLE_ID`) |
| Community events | `community-events/` | Calendar of calls and workshops |
| Streaks | `streaks/` | Daily coding streaks (1h counts as a day), leaderboard, hourly sync |
| Reviewer payouts | `admin/` | Reviewers earn hours: 1h per 15 reviews (per 5 when boosted) |
| Gift codes | `gift-codes/` | Creates codes. **Sends no email**, and claiming credits nothing. |
| Admin | `admin/` | Stats dashboards, user and project management, flags and bans, freezes, whitelists, CSV import/export, ledger |
| Integrations | `airtable/`, `slack/`, `slack-channels/`, `loops/`, `github/`, `uploads/`, `huddles/`, `integrations/`, `utils/` | See [Integrations](#integrations) |

### Shipping a project

There is one call, `POST /api/projects/auth/submissions { projectId }`. It checks, in order:

1. The user owns the project, and it isn't deleted or permanently rejected.
2. Submissions aren't frozen, unless the user is whitelisted.
3. The profile has names, email, birthday and a full address.
4. A user who has aged out (19+) only ships projects created before their 19th birthday.
5. Identity is `verified_eligible` (unless `bypassIdv` is set; aged-out users skip it).
6. Hackatime is linked.
7. The title, description, playable URL, repo URL, README URL and screenshot are all set, and at least one Hackatime project is linked.
8. No submission is already pending.
9. The project has at least **3 tracked hours**. A reship needs 3 more than the last approved submission; `hardware` projects are exempt.

These gates live in one place, `evaluateShipGates` in `projects.service.ts`. Submit throws the first one that fails. `GET /api/projects/auth/:id/ship-check` runs the same function without stopping and returns every issue (`{ code, message }`, same messages as submit) plus tracked and required hours, so the ship flow can say what's in the way before the student fills anything in. `GET /api/projects/auth/:id/ship-alerts` separately warns about cross-YSWS and reship issues.

### Review → approval

A submission has two gates: the reviewer verdict (`reviewPassed`) and the fraud check (`joeFraudPassed`). Only reviewer-approved **and** fraud-passed becomes `approved`. A fraud failure is a *silent* reject: the user keeps seeing "pending".

On approval, the backend:
- copies `approvedHours` onto the project, which is what gives the user a balance;
- writes an Airtable Approved Projects record;
- DMs the user on Slack, and optionally emails them through Loops.

Reviewers claim a submission and must send a heartbeat every ~30s; a claim goes stale after 90s.

### Shop

**Purchases** (`POST /api/shop/auth/purchase`) need:
- verified identity;
- the shop to be open;
- an active item that isn't a draft, and a variant if the item has variants;
- a full shipping address;
- enough balance, unless the item has `enableDebt`.

Each unit becomes a `Transaction`. Admins mark transactions fulfilled; no email is sent. Refunds only set `refundedAt`.

## Data model

There are 23 Prisma models in `backend/prisma/schema.prisma`. The ones that matter:

| Model | Purpose |
|---|---|
| `User` | Identity from Hack Club Auth, roles, onboarding, Hackatime link, referrals, flags (fraud, sus, banned, bypass ID check), streaks |
| `UserSession` | Session ID, which is the cookie value |
| `Project` | Title (≤30 chars), type, description (≤500), URLs, linked Hackatime projects, live and approved hours, fraud status, `permReject`, soft delete |
| `Submission` | A snapshot of the project at ship time, plus the verdict, claim and escalation fields |
| `SubmissionAuditLog`, `ReviewerChecklist`, `ReviewerPayout` | Review bookkeeping |
| `Shop`, `ShopItem`, `ShopItemVariant`, `Transaction`, `PinnedItem` | Shop. Costs are in hours. `Transaction.kind` is `ShopItem` or `AdminAdjustment`. |
| `Announcement`, `AnnouncementRead`, `CommunityEvent`, `GiftCode` | Content |
| `GlobalSettings` | A single row: submission freezes, shop on/off switch, whitelists |
| `UserDailyActivity`, `HistoricalMetric` | Streaks, the crew flame and daily stats |
| `Crew`, `CrewMember`, `CrewQueueEntry` | Crews of 2–3 shipping 75 hours by a date, and the find-me-a-crew queue (`docs/crew.md`) |

Project types are `windows_playable`, `mac_playable`, `linux_playable`, `web_playable`, `cross_platform_playable`, `hardware` and `mobile_app`.

## Integrations

| Service | Used for |
|---|---|
| Hack Club Auth | Login, profile data, the identity-verification check |
| Hackatime | Hours, AI-time categories, streaks |
| Slack | Review DMs, reviewer channel pings, shared-channel invites on onboarding, huddle status and huddle time tracking (`/taiyaki time`), and crew group DMs from the Fih, a real Slack user (`SLACK_CREW_USER_TOKEN`) |
| Loops | Approved and rejected emails |
| Airtable | Users, approved projects (the YSWS handoff) and transactions mirror |
| Hack Club CDN | Image uploads |
| Robert (Telescreen) | Fraud review, including Lapse timelapses |
| Manifest | Cross-YSWS duplicate check |
| GitHub | Repo info for reviewers |
| PostHog, Datadog | Analytics and tracing |

### Background jobs

Every replica runs every job, since there is no Redis lock.

- **Robert poll:** every 5 min (overlapping runs on one replica share one call).
- **Airtable sync:** user stats hourly, transactions every 10 min, justifications every 30 min.
- **Streak sync:** hourly, one Hackatime call per eligible user.
- **Metrics snapshot:** daily at midnight.
- **Reviewer leaderboard post to Slack:** every 6 hours.
- **Huddle tracker:** every minute, one `conversations.history` call with the bot token (see [huddle-tracking.md](huddle-tracking.md)). Since every replica runs it, run one replica or expect duplicate sessions.

## Things to change for Taiyaki

- **Slack channel IDs:** set `SLACK_CHANNEL_IDS` (comma-separated Taiyaki channels). Players are invited to them when they finish onboarding, the "Leave channels" button removes them, and the huddle credential check probes the first one. Unset means no invites.
- **Leaving channels sticks:** `POST /api/slack/events` (signed with `SLACK_SIGNING_SECRET`) takes Slack's `member_left_channel` and `member_joined_channel` bot events for those channels. A leave adds a row to the Airtable **Slack Left** table; a join clears it and adds the person to the other Taiyaki channels they're missing. Onboarding invites and joins both skip any channel listed for them in Slack Left. Admins can catch everyone up with `POST /api/admin/slack-channels/backfill` (dry run unless `?apply=true`). Subscribe the Slack app to both events with `https://taiyaki.hackclub.com/api/slack/events` as the request URL. See [`airtable/SCHEMA.md`](../airtable/SCHEMA.md#slack-left).
- **`YSWS_NAME`**: this program's name on Manifest (default `taiyaki`). Cross-YSWS checks in `projects.service.ts`, `reviewer.service.ts` and `admin.service.ts` ignore Manifest submissions with this name (`utils/ysws.ts`). Set it if Taiyaki is registered on Manifest under a different name. The admin review UI (`ManifestLookup.svelte`, `review/[projectId]/+page.svelte`) hard-codes `'taiyaki'` and a `2026-10-01` start date, so change those too if this differs.
- **`FRONTEND_URL`**: defaults to `https://taiyaki.hackclub.com`. Set it in other environments.
- **PostHog** is off unless `POSTHOG_API_KEY` is set (`POSTHOG_API_HOST` optional). There is no built-in key any more.
- **Leftover Horizons IDs:** the Slack action ID `horizons_remove_from_channels` is kept on purpose so buttons on old messages keep working.
- **Hour rules:**
  - `HACKATIME_CUTOFF_DATE` → the Taiyaki start date;
  - 3-hour ship minimum (`projects.service.ts:568-580`);
  - AI time credited at 1/3;
  - reviewer pay cutoff of `2026-07-13` (`admin/reviewer-payouts.service.ts:17-21`);
  - hard-coded stat thresholds of 10, 50 and 60 hours in `admin/admin.service.ts` and `admin/metrics-snapshot.service.ts`.
- **Taiyaki is a single event.** The Horizons sub-events (`Event`, pinned events, ticket purchases) are gone, so nothing in the backend gates the 60-hour Japan trip yet. The closest thing is the admin funnel's 60+ approved hours stage.
- **Project types:** for a game jam you may want only the playable types; `hardware` skips the hour gate.
- **Age-out at 19** (`utils/age.ts`) already matches the 13–18 rule.

## Known bugs and risks

- **Hackatime callback page:** uses an inline `window.close()` script, which Helmet's CSP probably blocks, so the tab may not close. Untested.
- **State-changing GET:** `GET /api/hackatime/unlink` unlinks Hackatime.
- **Onboarding status crash:** `GET /api/user/auth/onboarding-status` returns 500 when the user has no birthday.
- **Gift codes:** `POST /api/gift-codes/:code/claim` is public and doesn't check whether the code was already claimed.
- **Dead code:** RSVP (`user/`), the archived mail module, and the `StickerToken`, `EmailJob`, `HackatimeLinkOtp` and `UsersAirtable` models.

## Docs that are out of date

`backend/BACKEND.md` and `docs/auth-flow.md` predate some changes:
- there are five roles, not three, and `RolesGuard` checks `roles[]`;
- shop public routes are `/api/shop/items` and `/api/shop/items/:id`;
- gift-code admin routes are under `/api/admin/gift-codes`;
- reviewer notes live in `Project.adminComment` and `User.adminComment` (there is no `ReviewerNote` model);
- shipping also requires a README URL and 3 hours.

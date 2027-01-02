# Admin

The admin and reviewer dashboard for Taiyaki. Provides tools for managing users, projects, submissions, the shop, and gift codes. Includes a dedicated submission review interface used by reviewers.

## Directory Structure

```
admin/src/
├── routes/
│   ├── +layout.svelte                  # Root layout (imports layout.css)
│   ├── +page.svelte                    # Redirects to /admin/submissions
│   ├── +page.server.ts                 # Root page auth/redirect logic
│   ├── login/+page.svelte              # Self-contained login (OAuth + unauthorized state)
│   └── (app)/                          # Grouped layout for authenticated pages
│       ├── +layout.svelte              # Admin chrome: header, nav, metrics cards
│       ├── submissions/+page.svelte    # View/manage submissions
│       ├── projects/+page.svelte       # Project admin (timeline, flags, recalc)
│       ├── users/+page.svelte          # User admin (search, Slack IDs, fraud flags)
│       ├── shop/+page.svelte           # Shop item management
│       ├── giftcodes/+page.svelte      # Gift code management
│       ├── settings/+page.svelte       # Global settings, reviewer leaderboard
│       └── review/                     # Reviewer interface (separate from admin panel)
│           ├── +page.svelte            # Main review page (gallery + detail view)
│           ├── +page.server.ts         # Auth check (admin or reviewer role)
│           ├── utils.ts                # timeAgo, formatDate, parseGitHubUrl
│           └── components/
│               ├── TopBar.svelte       # Logo, project counter, prev/next
│               ├── UserInfo.svelte     # Name, Slack, links, age
│               ├── NotesSection.svelte # Project/user notes (save to backend)
│               ├── ReviewHistory.svelte# Submission/review timeline
│               ├── DemoIframe.svelte   # Sandboxed demo preview (new-tab fallback when framing is blocked)
│               ├── ReadmeDrawer.svelte # Collapsible README panel
│               ├── ActionBar.svelte    # Approve / Changes Needed forms
│               ├── GitHubPanel.svelte  # Repo stats, language, timestamps
│               ├── ReviewChecklist.svelte # 7-item per-submission checklist
│               ├── HoursBreakdown.svelte # Total + per-project hour editing
│               └── ProjectGallery.svelte # Screenshot gallery
│
├── lib/
│   └── api/
│       ├── client.ts                   # openapi-fetch client setup
│       ├── index.ts                    # Exports api client and types
│       └── schema.d.ts                 # Auto-generated OpenAPI types
│
└── app.d.ts                            # TypeScript global namespace
```

## Structural Patterns

### Two Distinct Interfaces

The admin app contains two separate UIs under one SvelteKit app:

1. **Admin Panel** (`(app)/` group, excluding `review/`) - Management dashboard for admins. Light theme, metrics cards, CRUD tables.
2. **Review Tool** (`(app)/review/`) - Submission review interface for reviewers. Dark theme, gallery/detail layout, specialized review components.

Both share the same API client and auth layer but have different layouts and visual styles.

### Layout Hierarchy

```
+layout.svelte (root)
  └── (app)/+layout.svelte (admin chrome)
        ├── submissions/    ─┐
        ├── projects/        │
        ├── users/           │  Admin management pages
        ├── shop/            │  (shared nav, metrics header)
        ├── giftcodes/       │
        ├── settings/       ─┘
        └── review/         ── Reviewer tool (own layout within)
```

The `(app)` layout provides:
- Dashboard metrics bar (total hours, approved hours, projects, users)
- Navigation sidebar grouped into collapsible categories (Review, People & Projects, Shop, Content, Admin); open/closed state is remembered per browser, the group holding the current page opens automatically, and the link list scrolls on its own so it fits any window height
- Auth context and user role checks
- Recalculate-all action

### State Management

All state is managed with **Svelte 5 runes** — no external store library:

```svelte
let items = $state([]);              // Reactive array
let loading = $state(true);          // Loading flag
let filtered = $derived(             // Computed from state
  items.filter(i => i.name.includes(query))
);
```

**Per-item status tracking** is a common pattern for inline operations:

```svelte
let errors = $state<Record<number, string>>({});
let success = $state<Record<number, string>>({});
```

### Authentication

The admin app is auth-self-contained — see `docs/auth-flow.md` § Admin Panel. `/admin/login` starts the HCA OAuth flow with `redirect=<intended admin path>`; the `(app)` layout gates on a single `ensureUser()` from the shared `#lib/auth.ts` store (pages read `$currentUser` instead of refetching `/me`); a global 401 middleware in `#lib/api/client.ts` bounces expired sessions to the login page with a `next` param; the sidebar has sign-out.

### Data Loading

Shared, slow, or cross-page data goes through the stale-while-revalidate cache (`#lib/swr.ts` + `#lib/reviewCache.ts`) — the review queue, past-reviews, fraud-rejected, and priority-queue are cached so gallery ↔ project navigation doesn't refetch them; verdicts must call `invalidateReviewData()`.

Pages otherwise use client-side loading via `onMount`:

```typescript
import { onMount } from 'svelte';
import { api } from '#lib/api/index.ts';

let data = $state([]);
let loading = $state(true);

onMount(async () => {
  const { data: result, error } = await api.GET('/api/admin/users');
  if (result) data = result;
  loading = false;
});
```

Server-side load functions (`+page.server.ts`) are used only for auth checks and redirects, not data fetching.

### API Usage

The API client is configured identically to the frontend:

```typescript
const { data, error } = await api.GET('/api/endpoint', { params: {...} });
const { data, error } = await api.POST('/api/endpoint', { body: {...} });
const { data, error } = await api.PUT('/api/endpoint/{id}', {
  params: { path: { id } }, body: {...}
});
const { data, error } = await api.DELETE('/api/endpoint/{id}', {
  params: { path: { id } }
});
```

Types are auto-generated from the backend OpenAPI schema:
```bash
pnpm --filter admin generate:api
```

## Pages

### Admin Management Pages

| Page | Route | Purpose |
|------|-------|---------|
| Submissions | `/admin/submissions` | View and manage all project submissions |
| Projects | `/admin/projects` | Project list with timeline, fraud/sus flags, recalculation, unlock. Search is debounced, scopable by field (all/title/user/Slack ID/description/code URL/playable URL/project ID) with match highlighting; every searchable field is visible on the cards. Filters collapse behind a funnel toggle next to the search bar (badge counts non-default filters; none applied by default) and the list renders in 100-card chunks that load on scroll. Default sort is "Date Shipped" descending (latest submission date; never-shipped projects last), so the first chunk is the 100 most recently shipped projects |
| Project Detail | `/admin/projects/{id}` | Viewer + editor for one project, in the review dash's visual language (rv tokens). Split rule: everything project-level lives in the left bar; the main pane is submission-specific only. Left bar: "Showing selected submission #N" banner, title/type + status tags + description + created/updated, screenshot, toolkit card (gridded Demo/Repo/Airlock/README/Journal/Robert/Introspect/Review Dash buttons, colored like the review panel's link grid), Hours card (tracked now, project approved total or pending, recalculate), user card (view-user link, click-to-copy email/Slack ID/Hackatime account, Slack DM + Robert links, collapsible birthday/address, sus toggle), Project Details card (labeled demo/repo/README/journal/screenshot URLs), Linked Hackatime Projects card, user notes (amber) and project notes (purple) cards, Perm-Reject Note card (`project.adminComment` — the internal reason written by the review dash's perm-reject flow; shown only when it has content or the project is perm-rejected), collapsible danger zone (unlock, fraud review reset & requeue, delete). Main pane: horizontal submission-timeline strip (newest → oldest, day-gap separators; clicking scrolls to that submission) above the selected-submission snapshot card (hours grid, screenshot, at-submit description/URLs), the Verdict card (status pill, per-submission approved hours, reviewer feedback, project hours justification, Airtable sync status with an Open-in-Airtable record link — built from `PUBLIC_AIRTABLE_BASE_ID` + `PUBLIC_AIRTABLE_TABLE_ID` + `PUBLIC_AIRTABLE_VIEW_ID` when set, else the backend-provided URL), and the Robert fraud panel (Robert's result/pass state/justification — fraud review runs per submission; a ship the Fraud Squad couldn't review shows "Not cleared", not "Passed"). Right edge: activity-timeline bar that slides out on hover and pins open on click (lazy-loaded; day dividers, colored event dots, relative times, key/value detail rows). Editing is inline via pencils, one section at a time; hovering a pencil tints the region it edits. Superadmin pencils: title/type, lock/perm-reject flags, Project Details (description + all URLs), linked Hackatime projects, perm-reject note, and the snapshot card's submission data (at-submit description/URLs/screenshot/hackatime hours, via `PATCH /api/admin/submissions/{id}` — changes are audit-logged). Admin+ pencils: the Hours card's "Approved" row (shown only when approved) edits the latest submission's approved hours, and the Verdict card edits verdict/approved hours/reviewer feedback/perm-reject through `PUT /api/reviewer/submissions/{id}/review` (optional email; finalized-verdict flips stay superadmin-only server-side) plus, for superadmins, the project-level hours justification via the admin PATCH in the same save |
| Fraud Gallery | `/admin/fraud-review` | Review-gallery-style grid/list of submitted projects (debounced field-scoped search — all/title/author/Slack ID/type/project-or-Robert ID — with match highlighting; a pasted Telescreen or Joe project link resolves to its id; same type/sort/fraud filters, plus a multiselect approved/rejected/unreviewed project filter on the reviewer gate's verdict, which is set even while fraud review is pending). Each card deep-links to Robert at `https://telescreen.hackclub.com/robert/by-slug/taiyaki/projects/{joeProjectId}` (built by `robertProjectUrl` in `src/lib/fraud-links.ts`; the slug is `ROBERT_EVENT_SLUG` there). Filters persist in `sessionStorage`. Admin-only. Distinct from the perm-reject queue at `/admin/review/fraud-review`. |
| Users | `/admin/users` | Server-paginated user list (50/page, debounced server-side search + sort — matches name, email, Slack ID, and Hackatime ID; an `@`-prefixed token matches only the cached Slack display name), hour balance chip per user (spendable balance + earned/spent breakdown, kept in sync after superadmin hours adjustments; turns red with a ⚠ marker when the balance is negative), Slack display name shown next to the Slack ID, Slack ID editing, fraud/sus flag toggles, editable user notes card per user (same `user.adminComment` note as the review dash; carried in the list response, saved via `PUT /api/reviewer/users/{id}/notes`) |
| Reviewer Payouts | `/admin/reviewer-payouts` | Pay reviewers hours for reviews performed, via `AdminAdjustment` transactions. Table of everyone with recorded reviews: counts split at the July 13 2026 rate cutoff (00:00 ET), unpaid counts, whole-block owed hours (base 1h/15; a per-reviewer boosted flag pays 1h/5 for post-cutoff reviews), carryover, total paid, last payout, and expandable payout history (with Refunded badges). Admins view read-only; superadmins toggle the payouts-enabled and boosted-rate flags and trigger payouts (confirm dialog, stale-count 409 guard). Paid reviews are tracked server-side so double payouts are impossible |
| Transactions | `/admin/transactions` | Unified ledger of shop purchases and admin adjustments — flat chronological view and a by-user fulfilment view with per-user bulk fulfill/unfulfill/refund. Users with a negative balance carry a red ⚠ badge (flat rows, by-user headers, and a Balance stat per group); local balances update as refunds are applied. Shop rows show order notes under the description. Flat rows and by-user headers show a "Ships to" line when the address recipient name differs from the account name. CSV export of the current result set (includes `ship_first_name`/`ship_last_name` from the current address name, and `order_notes`) |
| Transaction Detail | `/admin/transactions/{id}` | One transaction with full buyer identity (address/phone), order notes, item details, and fulfill/unfulfill/refund actions. The address block starts with the recipient name from the user's primary HCA address (the account name, marked as such, until it syncs at their next login); orders don't store an address, so this is always the current one. Shows the user's current balance (red warning banner when negative) and their full admin balance-adjustment history (hours, reason, date, reversed state). The user card ends with the editable user notes card (shared `user.adminComment`, loaded from `GET /api/reviewer/users/{id}/notes`) |
| Shop | `/admin/shop` | Shop item CRUD. Items can be deactivated (users still see them, marked unavailable) or made drafts (hidden from users entirely, shown here with a Draft badge). "Make draft"/"Publish" toggles it per item, as does the Draft checkbox in the item form. "Pin to top"/"Unpin" pins an item to the start of the user shop (newest pin first) and shows a Pinned badge; pinned items also list first here |
| Gift Codes | `/admin/giftcodes` | Gift code generation and management |
| FAQ | `/admin/faq` | The FAQ players see on the landing page and in the dashboard's faq window. The whole FAQ is one text box: `> question` lines, each with its answer underneath (`> [hidden] question` keeps one off the site and the canvas). Answers take links, bold, italics and line breaks. When the backend has `SLACK_FAQ_CANVAS_ID` set, the FAQ and that Slack canvas are synced both ways: saves go to the canvas straight away, and canvas edits show up here within about a minute. The strip at the top links to the canvas, says why if they aren't synced, and has "Sync now"; if both sides were edited it asks which to keep. If the FAQ changes while you have unsaved edits, you can load the newer version or save over it. Admins also get a Collaborators box: search anyone who has signed into Taiyaki (name, email or Slack ID) and add them, or remove them (with a confirm). Collaborators get the `faq_editor` role and can sign into the dashboard, where they see only the FAQ and guides pages (no collaborators box). Admin, Superadmin, Event Viewer, and FAQ collaborators. |
| Guides | `/admin/guides` | Write guides for the dashboard's guides window: title, optional summary and a markdown body with live preview; hide, delete and reorder them. A Google Slides, Figma or Canva link on a line of its own shows as an embed (`lib/embeds.ts`, a copy of the frontend's). Admin, Superadmin, Event Viewer, and FAQ collaborators. |
| Announcements | `/admin/announcements` | Create/edit announcements (global: every user sees the active ones) — markdown body with live preview and "show on open" / "show as tag" / active toggles. Admin, Superadmin, and Event Viewer. |
| Devlogs | `/admin/devlogs` | Stats on every devlog, with a 7-day / 30-day / all-time switch: totals and last 24 hours, authors and projects (with averages), deleted count, screenshot/clip/text-only mix, median length in words, median gap between devlogs on a project (days and tracked hours), share of projects (and submitted projects) with at least one devlog, posts per Eastern day (per week past 90 days), and the top 10 authors and projects. Below, every devlog as a card, 25 per page: author (name, email, user ID, Slack avatar; links to `/admin/users`), project (links to the admin project page, plus the public page when it has one), "#N of M" on the project, hours since the previous devlog, badges (Deleted, Project deleted, Fraud failed, Perm rejected, Author banned, Draft/Submitted/Shipped), rendered markdown (clamped, "Show more"), screenshots and clip. Search (text, project, author name/email/Slack ID, any ID), media/status/sort filters, and "This author"/"This project" filters (also from the top-10 tables). Filters sync to the URL (`?q=&userId=&projectId=&media=&status=&sort=&page=`). Admin-only (hidden from reviewers in the sidebar) |
| Jam Leaderboard | `/admin/jam` | Taiyaki's Jam to Japan results: phase, entry/vote/voter counts, and every entry ranked by Bayesian average of its fun, art and theme stars (sortable by category or votes), each score with its plain average under it. "Sync to Airtable" forces the results copy when it's configured. Admin-only (hidden from reviewers). See [`docs/game-jam.md`](../docs/game-jam.md) |
| Huddles | `/admin/huddles` | Time spent in the tracked Slack huddle (`SLACK_HUDDLE_CHANNEL`), with a 7-day / 30-day / all-time switch: totals, who's in the huddle now, a GitHub-style daily heatmap and an hour-of-week heatmap (Eastern time) for everyone, and the top-100 leaderboard. Clicking a person (row or live chip) opens their own heatmaps and recent sessions. Shows a banner when tracking is off. Admin-only (hidden from reviewers in the sidebar). See [`docs/huddle-tracking.md`](../docs/huddle-tracking.md) |
| Crews | `/admin/crews` | Crews of 2–3 people who all try to ship a tier's hours by its date. Cards per tier (hours, date, when signup closes, discount, crews, people), and discount and fine hours, still to do and done. **Discounts to give** is the organizer's to-do list: everyone whose crew made it and who hasn't had their discount yet. Give it by hand, then click **Mark given** (it only records who and when; **Undo** clears it). If another admin already marked them, it says so and reloads. People show up here as soon as the last one in their crew has their hours approved, before the date or after it, and most can't buy their ticket until they have the discount. **Fines to take** works the same way for everyone who owes the 2-hour fine because their crew missed: take the hours by hand (a superadmin can on the Users page), then click **Mark taken**. Below, every crew (filter by tier and status, search by name, email, user ID, Slack ID or invite code), sorted made it → in review → active → forming → missed → broke up, each with its members, their tracked/shipped/approved hours against the tier's, when they bought their ticket (if they have), status, fraud/sus flags and silent rejects (counted as rejected here, though the crew sees them as in review until a fine is marked taken), and people who left (dimmed, with when). People can only leave a crew in their first 24 hours in it, and nobody can be removed from one, not even from here. Shows a banner when the Fih (`SLACK_CREW_USER_TOKEN`) isn't set up. Admin-only (hidden from reviewers in the sidebar). See [`docs/crew.md`](../docs/crew.md) |
| Post as shoku! | `/admin/shoku` | Send a Slack message as shoku! (the bot): pick one of the channels shoku! is in (starts on the last channel you used, else the Taiyaki channel), or paste a message link to reply in its thread (optionally also sent to the channel). The message is Slack mrkdwn, with a rough live preview; link previews are off unless ticked. Typing `@` and a name opens a picker of Taiyaki users with a Slack account (plus `@here`, `@channel`, `@everyone`) and inserts the real mention. Send is one click or Ctrl/⌘+Enter; only a message that pings `@here`/`@channel`/`@everyone` asks for a second click. Each send shows an "Open in Slack" link. The backend logs which admin sent each message. A **Give fish** box below adds fish or gold fish (1 to 1000) to someone's balance (search by name, or paste a Slack ID for someone without a Taiyaki account) without posting anything, also logged. Admin-only (hidden from reviewers in the sidebar) |
| Settings | `/admin/settings` | Global submissions freeze and shop disable toggles, submission/shop whitelists (superadmin, via `WhitelistEditor`), reviewer leaderboard, priority users |

### Review Tool

The review page at `/admin/review` is a specialized interface for processing submissions:

- **Gallery view**: Grid of pending submissions, click to select. Debounced field-scoped search (all/title/author/Slack ID/type/project ID) with match highlighting across the pending queue, past reviews, and fraud-rejected sections. Resubmissions of projects the current reviewer previously rejected carry a "Your re-review" badge and a "My re-reviews" filter chip (same condition as the Slack re-review ping). An empty queue still shows the gallery (past reviews, search, Stats/Settings, Refresh) with a "No pending submissions to review" message
- **Second review queue** (a.k.a. "send to admin"): Reviewers can escalate a submission via the "Second Review" verdict option (required note). Escalated submissions leave the pending queue and appear in an amber admin-only gallery section; only admins can approve/reject them or return them to the reviewer queue (the escalation shows in the review timeline)
- **Tier 2** (the last check before payout): ships a reviewer approved and Robert let through wait here instead of paying out. They're listed on their own page, `/admin/review/tier2` ("Tier 2" in the sidebar's Review group; tier 2 reviewers and admins; `GET /api/reviewer/tier2-queue`): totals (ships waiting, hours to pay, hours not paid, longest wait), a search (project, author, reviewer, `#id`) and a sort (waiting longest, most hours, ships Robert didn't clear first), and a card per ship with the payout breakdown (Hackatime for this ship − `deflateHours`, reviewer-approved, already paid, Robert's count for comparison, payable, not paid), what it would add to the balance, Robert's result, the wait and warnings. The review gallery shows a teal "N ships are waiting on tier 2" link to the page while any are waiting. A card opens the review page with `?from=tier2`, so its back button returns to the tier 2 page. On the review page a "Tier 2" tab (`Tier2Panel.svelte`) opens first: the hours (tracked in total and for this ship, reviewer-approved, Robert's count for comparison, `deflateHours`, already paid, cap, payable, not paid), Robert's verdict, the reviewer's feedback, and the justification and Airtable record exactly as they'd be written (email/birthday/address masked for non-admins). The justification is an editable box: it follows the hours and note until edited, then stays as written ("Reset to generated" brings the generated text back), and Approve is blocked if an edit drops the reviewer, Hackatime user ID or Hackatime projects line. Approve & pay takes the hours (up to the payable figure; admins can go higher with a note), an optional note that's added to the justification, and the edited justification if any; Reject needs feedback for the user. The reviewer who approved a ship at tier 1 can do its tier 2 too. See [`docs/review-gates.md`](../docs/review-gates.md)
- **Detail view**: Multi-panel layout showing:
  - User info and profile data, with external tool links: Airlock (sandboxed repo VM, all reviewers), Introspect (`introspect.sahil.ink` prefilled with repo/demo/Slack ID/hours/submission date/Hackatime projects, all reviewers), and Robert (Telescreen fraud review, admin-only)
  - Project screenshots gallery
  - GitHub repo panel (stats, language, README)
  - Demo iframe (sandboxed). On navigation it probes the demo URL via `/api/utils/check-url`; if the site blocks framing (`X-Frame-Options` / CSP `frame-ancestors`), the preview is replaced with an "Open in new tab" prompt instead of a silently blank frame. Falls back to attempting the iframe when embeddability can't be determined. Only `http(s)` links are ever framed or opened (`toHttpUrl()` in the component): the frame is same-origin with the admin app, so a `javascript:` link in its `src` would run with the reviewer's session. Anything else is shown as text.
  - Hours breakdown with per-project details
  - Review history timeline
  - Notes (project and user-level)
  - 7-item review checklist
  - Action bar (approve / request changes / second review). Approving is blocked while the Approved Hours box is empty or negative; the ship justification is capped at 2000 characters (counter under the box). Once a pending submission has a reviewer verdict (waiting on fraud), only admins can change it — reviewers get the submit buttons grayed out and the backend answers 409. The perm-reject internal note is appended, dated, to the shared project notes (`project.adminComment`) rather than replacing them. API errors are shown with the backend's own message (`errorMessage()` from `#lib/errors.ts` reads the `{ error }` body the exception filter returns)
- **Navigation**: Previous/Skip/Next move through the queue. `review/[projectId]/+layout.svelte` keys the page on the project id, so each move remounts it: the old project's claim is released and its heartbeat stopped, and the new project loads from scratch
- **Claims**: Opening a project claims it (30s heartbeat, stale after 90s); an active claim held by someone else opens the conflict modal (Back to Queue / View Read-Only / Take Over). If someone takes the claim over mid-review, the next heartbeat reports the new holder and the same modal opens ("Someone took over this submission"). If the claim was simply released (e.g. the same reviewer closed a second tab on the project), the page quietly re-claims it without force
- **Access**: Requires `admin`, `reviewer` or `tier2_reviewer` role (tier 2 reviewers are reviewers too, plus the tier 2 queue); assign `tier2_reviewer` on Manage Admins

## Configuration

### Base Path
The admin app is served under `/admin` (`paths.base` in the `sveltekit()` plugin options in `vite.config.ts`). All routes are relative to this base path: build links with `resolve('review')` and static files with `asset('logos/taiyaki.png')` from `$app/paths` (SvelteKit 3 removed `base`).

### Key Files
- `vite.config.ts` - SvelteKit config (adapter-node, `/admin` base path), Tailwind CSS plugin, dev server on port 5174
- `src/env.ts` - declares the `PUBLIC_*` env vars read via `$app/env/public`
- `.env` - `PUBLIC_API_URL`, `PUBLIC_HACKATIME_CUTOFF_DATE`, `PUBLIC_ENABLE_ONBOARDING`

### API Endpoints Used

**Admin endpoints** (`/api/admin/*`):
- `/api/admin/metrics` - Dashboard metrics
- `/api/admin/users` - User CRUD
- `/api/admin/users/{id}/slack` - Update Slack ID
- `/api/admin/users/{id}/fraud-flag` - Toggle fraud flag
- `/api/admin/users/{id}/sus-flag` - Toggle sus flag
- `/api/admin/users/{id}/bypass-idv` - Toggle IDV bypass (user skips the HCA identity-verification check on submission)
- `/api/admin/projects/{id}/timeline` - Project event timeline
- `/api/admin/projects/{id}/recalculate` - Recalculate hours
- `/api/admin/projects/{id}/unlock` - Unlock project
- `/api/admin/projects/recalculate-all` - Bulk recalculation
- `/api/admin/devlogs/stats` - Devlog stats (`?days=`)
- `/api/admin/devlogs` - Every devlog, filtered and paginated
- `/api/admin/jam/leaderboard` - Game jam entries ranked by Bayesian average
- `/api/admin/jam/airtable-sync` - Copy jam entries and results to Airtable now (POST)
- `/api/admin/huddles` - Huddle leaderboard, heatmaps and who's live (`?days=`)
- `/api/admin/huddles/users/{slackUserId}` - One person's huddle stats (`?days=`)
- `/api/admin/crews` - Every crew and member, and totals
- `/api/admin/crews/members/{memberId}/discount` - Mark a crew discount given (POST) or undo it (DELETE)
- `/api/admin/crews/members/{memberId}/fine` - Mark a crew fine taken (POST) or undo it (DELETE)
- `/api/admin/shoku/channels` - Channels shoku! is in
- `/api/admin/shoku/people` - People to @mention, by name
- `/api/admin/shoku/fish` - Give someone fish or gold fish
- `/api/admin/shoku/messages` - Post a message as shoku!

**Reviewer endpoints** (`/api/reviewer/*`):
- `/api/reviewer/queue` - Submission review queue
- `/api/reviewer/submissions/{id}` - Submission detail

## Design

### Admin Theme (Light)
- Gray/white backgrounds
- Purple accent on active navigation
- Metrics cards with colored indicators
- Standard table layouts with search/filter

### Reviewer Theme (Dark)
- Base: `#1c1c1c` / gray-950
- Surface: gray-700/800
- Accent: orange (`--color-rv-accent`)
- Success: green (`--color-rv-green`)
- Error: red (`--color-rv-red`)
- Typography: Bricolage Grotesque
- Custom CSS variables prefixed with `--color-rv-*`

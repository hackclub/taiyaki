# Admin

The admin and reviewer app, built the same way as the Taiyaki site on `main`: Next.js App Router, plain JavaScript (`.js` files with JSX), React 19, no TypeScript. It is served under **`/admin`** (`basePath` in `next.config.mjs`), and the gateway forwards `/admin/*` to it with the path intact.

Every page is a **plain-text placeholder**. It renders a title (`<h1>`), a short description (`<p>`), `<h2>` sections for panels, tabs and modals, and the page's buttons, with no CSS. Navigation inside the admin app uses `<Link>`, links out of it use `<a>`, and actions are `<button type="button">` with no handler. Buttons repeated per row appear once, under a heading like "For each user".

None of the pages call the backend yet. The table below lists the endpoints each old SvelteKit page used. Full details are in [`backend/BACKEND.md`](../backend/BACKEND.md), at `/api/docs` (Swagger UI), and in [`docs/backend-overview.md`](../docs/backend-overview.md).

## Base path rules

- `<Link href="/users">` and `redirect("/home")` get `/admin` added automatically. Never write `/admin` in them.
- Links that leave the admin app (`/api/*`, the user site such as `/app/projects/{id}`) must be plain `<a href>`, or Next.js will prefix them with `/admin`.

## Roles

The admin app is for `admin`, `reviewer`, `event_viewer` and `superadmin`. Superadmin passes every role check.

- **Sidebar:** admins and reviewers see every item. Event-viewer-only users see only Home, Events and Announcements.
- **Superadmin only:** Manage Admins and Import/Export CSV.
- **Mismatch:** some sidebar items are visible to roles the backend rejects. For example, reviewers see Events and Announcements but get a 403.

## Auth to rebuild

The old `(app)` layout did all of this; the placeholder layout (`app/(app)/layout.js`) only lists the nav links and a Sign out button.

- **Layout gate:** call `GET /api/user/auth/me` once. Signed-out visitors go to `/admin/login?next=<path>`; signed-in users without a privileged role go to `/admin/login`.
- **Any 401 mid-session** re-checks `/me`, then sends the user to the login page.
- **Sign out:** `POST /api/user/auth/logout`.
- **Login page:** `GET /api/user/auth/login?redirect=<next>` returns `{ url }`, then do a full redirect to Hack Club Auth.
- **Command palette (Cmd/Ctrl+K, admin only):** searched `GET /api/admin/projects`, `GET /api/admin/transactions` and `GET /api/admin/users?page=1&limit=8&q=`.

## Pages

All files are under `admin/app/`.

| URL | File | Who | Backend endpoints |
|---|---|---|---|
| `/admin` | `page.js` | anyone | none (redirects to `/admin/home`) |
| `/admin/login` | `login/page.js` | public | `GET /api/user/auth/me`, `GET /api/user/auth/login?redirect=`, `POST /api/user/auth/logout` |
| `/admin/home` | `(app)/home/page.js` | admin, event_viewer (Review Stats link for admin/reviewer) | `GET /api/admin/stats` (`?refresh=true` to refresh), `GET /api/reviewer/stats`, `GET /api/reviewer/stats/user-hours-distribution?event=` |
| `/admin/review` | `(app)/review/page.js` | reviewer, admin | `GET /api/reviewer/queue`, `POST /api/reviewer/fraud-review/refresh` (every 5 min), `GET /api/reviewer/fraud-rejected`, `GET /api/events`, `GET /api/admin/priority-queue`, `GET /api/reviewer/past-reviews` |
| `/admin/review/[projectId]` | `(app)/review/[projectId]/page.js` | reviewer, admin | **Detail:** `GET /api/reviewer/submissions/{id}`. **Claim:** `POST /api/reviewer/submissions/{id}/claim` (`{ force? }`), `POST …/{id}/heartbeat` (every 30s), `DELETE …/{id}/claim`. **Repo:** `GET /api/github/repo?url=`, `GET /api/github/readme?url=`. **Notes:** `GET`/`PUT /api/reviewer/projects/{id}/notes`, `GET`/`PUT /api/reviewer/users/{id}/notes`. **Checklist:** `GET`/`PUT /api/reviewer/submissions/{id}/checklist`. **Panels:** `GET /api/reviewer/projects/{id}/manifest-lookup`, `GET /api/reviewer/projects/{id}/hour-breakdown?submissionId=`, `GET /api/lapse/projects/{id}`, `GET /api/utils/check-url?url=`. **Verdict:** `PUT /api/reviewer/submissions/{id}/review`, `POST …/{id}/preview-slack-message`, `POST …/{id}/send-to-admin`, `DELETE …/{id}/send-to-admin` (admin) |
| `/admin/review/fraud-queue` | `(app)/review/fraud-queue/page.js` | admin | `GET /api/admin/fraud-queue` |
| `/admin/review/fraud-review` | `(app)/review/fraud-review/page.js` | admin | `GET /api/admin/fraud-review/queue`, `POST /api/admin/fraud-review/{projectId}/perm-reject { reason, sendEmail, internalNote? }`, `POST /api/admin/projects/{id}/joe-reset` |
| `/admin/review/settings` | `(app)/review/settings/page.js` | any | none (a per-device preference in localStorage) |
| `/admin/review/stats` | `(app)/review/stats/page.js` | reviewer, admin | `GET /api/reviewer/stats` |
| `/admin/fraud-review` (Fraud Gallery) | `(app)/fraud-review/page.js` | admin | `GET /api/admin/fraud-review/gallery`, `GET /api/events`, `GET /api/admin/priority-queue` |
| `/admin/projects` | `(app)/projects/page.js` | admin | `GET /api/admin/projects`, `GET /api/admin/settings`, `PUT /api/admin/settings/submissions-frozen`, `PUT /api/admin/settings/total-submissions-frozen`, `GET /api/admin/projects/manifest-summary`, `GET /api/admin/priority-users`, `GET /api/admin/priority-queue` |
| `/admin/projects/[id]` | `(app)/projects/[id]/page.js` | admin (most edits superadmin) | **Read:** `GET /api/admin/projects/{id}`, `GET /api/admin/submissions?projectId=`, `GET /api/admin/projects/{id}/hackatime-projects`, `GET /api/admin/projects/{id}/timeline`. **Notes:** project and user notes as on the review page. **Actions:** `PUT /api/admin/users/{id}/sus-flag`, `POST /api/admin/projects/{id}/recalculate`, `PUT /api/admin/projects/{id}/unlock`, `POST /api/admin/projects/{id}/joe-reset`, `DELETE /api/admin/projects/{id}`. **Edits:** `PATCH /api/admin/projects/{id}` (superadmin), `PUT /api/reviewer/submissions/{id}/review`, `PATCH /api/admin/submissions/{id}` (superadmin) |
| `/admin/users` | `(app)/users/page.js` | admin | `GET /api/admin/users?page&limit=50&q&sort`. **Flags:** `PUT /api/admin/users/{id}/fraud-flag`, `/sus-flag`, `/bypass-idv`, `/ban { banned, reason }`. **Other:** `PATCH /api/admin/users/{id} { hackatimeStartDate }` (superadmin), `POST /api/admin/users/{id}/hours-adjustment` (superadmin), `PUT /api/reviewer/users/{id}/notes` |
| `/admin/shop` | `(app)/shop/page.js` | admin | **Shops:** `GET`/`POST /api/shop/admin/shops`, `PUT`/`DELETE /api/shop/admin/shops/{shopId}`. **Items:** `GET`/`POST /api/shop/admin/shops/{shopId}/items`, `PUT`/`DELETE /api/shop/admin/items/{id}`. **Variants:** `POST /api/shop/admin/items/{id}/variants`, `PUT`/`DELETE /api/shop/admin/variants/{id}` |
| `/admin/giftcodes` | `(app)/giftcodes/page.js` | admin | `GET /api/admin/gift-codes`, `POST /api/admin/gift-codes/send` |
| `/admin/transactions` | `(app)/transactions/page.js` | admin | `GET /api/admin/transactions?kind&fulfilled&refunded`, `GET /api/admin/transactions/export` (CSV), `PUT`/`DELETE /api/shop/admin/transactions/{id}/fulfill`, `DELETE /api/shop/admin/transactions/{id}` (refund) |
| `/admin/transactions/[id]` | `(app)/transactions/[id]/page.js` | admin | `GET /api/admin/transactions/{id}`, `GET`/`PUT /api/reviewer/users/{id}/notes`, fulfill/unfulfill and refund as above |
| `/admin/reviewer-payouts` | `(app)/reviewer-payouts/page.js` | admin view, superadmin act | `GET /api/admin/reviewer-payouts`, `GET /api/admin/reviewer-payouts/{userId}/history`, `PUT /api/admin/reviewer-payouts/{userId}/flags`, `POST /api/admin/reviewer-payouts/{userId}/payout { expectedHours }` (409 means stale counts) |
| `/admin/events` | `(app)/events/page.js` | admin, event_viewer | `GET /api/events/admin` |
| `/admin/events/new` | `(app)/events/new/page.js` | admin | `POST /api/events/admin` |
| `/admin/events/[slug]` | `(app)/events/[slug]/page.js` | admin, event_viewer | `GET /api/admin/events/{slug}/stats`, `GET /api/events/admin/{slug}/attendees`, `GET /api/admin/events/{slug}/export.csv`, `PUT /api/events/admin/{slug}` |
| `/admin/community-events` | `(app)/community-events/page.js` | admin | `GET /api/community-events/admin` |
| `/admin/community-events/all` | `(app)/community-events/all/page.js` | admin | `GET /api/community-events/admin` |
| `/admin/community-events/new` | `(app)/community-events/new/page.js` | admin | `POST /api/community-events/admin` |
| `/admin/community-events/[id]` | `(app)/community-events/[id]/page.js` | admin | `GET`, `PUT`, `DELETE /api/community-events/admin/{id}` |
| `/admin/announcements` | `(app)/announcements/page.js` | admin, event_viewer | `GET /api/announcements/admin` |
| `/admin/announcements/new` | `(app)/announcements/new/page.js` | admin, event_viewer | `GET /api/events/admin`, `POST /api/announcements/admin` |
| `/admin/announcements/[id]` | `(app)/announcements/[id]/page.js` | admin, event_viewer | `GET`/`PUT`/`DELETE /api/announcements/admin/{id}`, `GET /api/events/admin` |
| `/admin/settings` | `(app)/settings/page.js` | admin (whitelists, Airtable sync and Slack post are superadmin) | **Switches:** `GET /api/admin/settings`, `PUT /api/admin/settings/submissions-frozen`, `/total-submissions-frozen`, `/shop-disabled`. **Leaderboard:** `GET /api/admin/reviewer-leaderboard`, `POST …/trigger`. **Jobs:** `GET /api/admin/priority-users`, `POST /api/admin/stats/backfill`, `POST /api/admin/streaks/backfill`, `POST /api/admin/airtable/sync-hours`, `POST /api/admin/projects/recalculate-all`. **Whitelists:** `GET`/`POST`/`DELETE /api/admin/settings/submission-whitelist` and `/shop-whitelist`, `GET /api/admin/users/search?q=` |
| `/admin/manage-admins` | `(app)/manage-admins/page.js` | superadmin | `GET /api/admin/elevated-users`, `GET /api/admin/users/search?q=`, `PUT /api/admin/users/{id}/role` |
| `/admin/import` | `(app)/import/page.js` | superadmin | `GET /api/admin/export/csv`, `POST /api/admin/import/csv` (multipart `file`) |

## Review page behaviour worth rebuilding

The review page (`/admin/review/[projectId]`) was the most complex page:

- **Claim locking:** claim on open, a heartbeat every 30s, release on leave, and a conflict prompt to take over someone else's claim.
- **Verdicts:** approve, reject, save draft, permanent reject, send to admin. The approved-hours maths credits AI time at 1/3 and never drops below the previous approval.
- **Panels:** the demo, README, GitHub commits, Lapse timelapses, Manifest cross-YSWS lookups and hour breakdown.

The backend enforces the claim and verdict rules. The UI only has to show the state and send the calls.

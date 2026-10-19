# Frontend

The user-facing app, built the same way as the Taiyaki site on `main`: Next.js App Router, plain JavaScript (`.js` files with JSX), React 19, no TypeScript.

Every page is a **plain-text placeholder**. It renders a title (`<h1>`), a short description (`<p>`), `<h2>` sections for big panels or modals, and the page's buttons, with no CSS. Buttons that went to another page are `<Link>`s, links to the backend or other sites are `<a>`, and everything else is a `<button type="button">` with no handler. The URLs match the old SvelteKit app exactly, because the backend redirects to some of them (see "Routes the backend relies on").

None of the pages call the backend yet. The tables below list the endpoints each old SvelteKit page used, so you know what to wire up. Full request/response details are in [`backend/BACKEND.md`](../backend/BACKEND.md), at `/api/docs` (Swagger UI), and in [`docs/backend-overview.md`](../docs/backend-overview.md).

## Calling the backend

- Use relative `/api/...` URLs. The gateway (`:3000`) proxies `/api/*` to the backend on the same origin, so the `sessionId` cookie is sent automatically.
- Errors come back as `{ success: false, error: string | string[] }`.
- Unknown body fields are rejected with a 400 (the backend's validation pipe uses `forbidNonWhitelisted`).

## Routes the backend relies on

- `/app` and `/app/onboarding`: the OAuth callback redirects here after login.
- `/app/projects/[id]`: linked from Slack DMs, emails and reviewer pings.

## Calls made on every `/app/*` page

The old `/app` layout (now `app/app/layout.js`) did this on every page:

- `GET /api/user/auth/me`: login check. No `hcaId` sends the visitor to `/`.
- `GET /api/user/auth/onboarding-status`: only when onboarding was enabled. An unfinished onboarding redirects to `/app/onboarding`.
- `GET /api/projects/auth`: preloads the project list.
- **Nav bar:** `GET /api/user/auth/referral-code`, and `POST /api/user/auth/logout` (then go to `/`).
- **Announcements:** `GET /api/announcements/auth`, `POST /api/announcements/auth/{id}/read`.
- **Settings → Hackatime:** `GET /api/hackatime/account` (re-checked while linking), `GET /api/hackatime/link` (returns a URL to open in a new tab), `POST /api/hackatime/unlink`.

"Hackatime link button" below means those three Hackatime calls.

**Request shapes worth knowing:**
- Login: `GET /api/user/auth/login?email=&referralCode=&utm_source=` returns `{ url }`; set `window.location` to it.
- Upload: `POST /api/uploads` with a multipart `file` returns `{ url }` on `cdn.hackclub.com`. Screenshot URLs must be on that CDN.
- Re-sync Hack Club Auth data: `POST /api/user/auth/sync { redirectPath }` returns `{ url }` to redirect to.
- Purchase: `POST /api/shop/auth/purchase { itemId, variantId?, quantity?, orderNotes? }`.

## Pages

All files are under `frontend/app/`.

### Public pages

| URL | File | Backend endpoints | Behaviour to rebuild |
|---|---|---|---|
| `/` | `page.js` | `GET /api/user/auth/me`, login, `GET /api/user/auth/onboarding-status` | Returning users see "Log back in" instead of the email box. `?ref` and `?utm_source` are passed through to login. Past hackathons, events carousel and FAQ came from local YAML. |
| `/[eventname]` | `[eventname]/page.js` | `GET /api/user/auth/me` (signed in → `/app`), login | Per-event landing pages. `nexus` still redirects to nexus.hackclub.com. Unknown slugs used to 404 and now render. Event content came from a local YAML file. |
| `/old` | `old/page.js` | `GET /api/user/auth/me`, `GET /api/user/auth/onboarding-status`, login | Old landing page. Signed-in visitors were redirected to `/app` or `/app/onboarding`. |
| `/faq`, `/arcana-faq`, `/crux-faq`, `/europa-faq`, `/faq-sol` | `faq/page.js` etc. | `GET /api/user/auth/me` | FAQ content was markdown in `static/content/*.md`. Back went to `/app` if signed in, else `/`. |
| `/projects/[id]` | `projects/[id]/page.js` | `GET /api/projects/{id}`, `GET /api/user/auth/me` | Public view of a shipped project, with share-preview tags. "Show in review" is only for reviewers and admins. |

### Signed-in pages (`/app`)

| URL | File | Backend endpoints | Behaviour to rebuild |
|---|---|---|---|
| `/app` (layout) | `app/layout.js` | The "every page" calls above | Auth and onboarding redirects. Streak badge, username, unread-announcements dot. Settings, announcements and music player modals. |
| `/app` | `app/page.js` | `GET /api/community-events`, `GET /api/hackatime/hours/total`, `GET /api/hackatime/hours/approved`, `POST /api/streaks/refresh`, `GET /api/events/auth/pinned-event`, `GET /api/events`, `GET /api/events/auth/{slug}/ticket-status`, `GET /api/huddles/status?channel=…` (every 60s), `GET /api/streaks/leaderboard?limit=7`, `GET /api/streaks/today`, `GET /api/hackatime/active-coders-today`, `GET /api/projects/auth` | Home dashboard. The community events column is hidden when there are none. The Admin card is only shown to admin, reviewer, event_viewer and superadmin. |
| `/app/community` | `app/community/page.js` | `GET /api/community-events` | `?event=<id>` preselects an event. Ended events are hidden; events are grouped by month. |
| `/app/events` | `app/events/page.js` | `GET /api/events/auth/pinned-event`, `GET /api/hackatime/hours/total`, `GET /api/shop/items`, `GET /api/events/auth/{slug}/ticket-status`, `POST /api/events/auth/{slug}/ticket` | No pinned event sends you to `/app/events/explore`. Ticket is locked until the balance reaches the threshold. Buying needs a typed confirmation phrase. |
| `/app/events/explore` | `app/events/explore/page.js` | `GET /api/events`, `GET /api/events/auth/pinned-event`, `POST /api/events/auth/pinned-event { slug }`, `DELETE /api/events/auth/pinned-event` | Pin or unpin an event. |
| `/app/events/shop` | `app/events/shop/page.js` | `GET /api/shop/items`, `GET /api/events/auth/pinned-event`, `GET /api/shop/auth/access` | Items filtered to the pinned event (or `?event=<slug>`). Shop-closed banner. |
| `/app/events/shop/[itemId]` | `app/events/shop/[itemId]/page.js` | `GET /api/shop/items/{id}`, `GET /api/shop/auth/balance`, `GET /api/shop/auth/access`, purchase, `GET /api/shop/auth/shipping-address`, re-sync | Purchase button states: unavailable, shop closed, pick a variant, not enough balance, purchased. Confirming needs a shipping address. |
| `/app/shop` | `app/shop/page.js` | `GET /api/shop/items`, `GET /api/shop/auth/access`, `GET /api/shop/auth/transactions` | Main shop and Orders tab. Event items and event tickets are left out. |
| `/app/shop/[itemId]` | `app/shop/[itemId]/page.js` | Same as the event shop item | Same, with Back going to `/app/shop`. |
| `/app/onboarding` | `app/onboarding/page.js` | `GET /api/events`, `GET /api/projects/auth`, `POST /api/events/auth/pinned-event { slug }`, `POST /api/user/auth/complete-onboarding`, Hackatime link button, upload, `POST /api/projects/auth` | Step-by-step flow ending at `/app?post-onboarding`. Continue is locked until Hackatime is linked. Creating a first project also completes onboarding on the backend. |
| `/app/onboarding/tutorial` | `app/onboarding/tutorial/page.js` | Hackatime link button, upload, `POST /api/projects/auth` | Steps ending at `/app?post-onboarding`. |
| `/app/projects` | `app/projects/page.js` | `GET /api/projects/auth`, then per project `GET /api/projects/auth/{id}`, `/{id}/submissions`, `/{id}/hackatime-projects` | Project list with status pills. |
| `/app/projects/new` | `app/projects/new/page.js` | `POST /api/projects/auth { projectTitle, projectType, projectDescription, screenshotUrl }`, upload, Hackatime link button, `GET /api/user/auth/me` | Aged-out users (19+) can't create projects. Title ≤30 chars, description ≤500. Goes to `/app/projects/{newId}`. |
| `/app/projects/[id]` | `app/projects/[id]/page.js` | `GET /api/projects/auth/{id}`, `/{id}/submissions`, `/{id}/hackatime-projects`, `GET /api/projects/auth`, `GET /api/hackatime/projects/linked/{id}`, `GET /api/hackatime/projects/unlinked`, `POST /api/hackatime/hours/recalculate`, `DELETE /api/projects/auth/{id}` | Someone else's project (403) → `/projects/{id}`. Edit and Ship are disabled while a submission is pending or the project is permanently rejected. Shipping needs 3 tracked hours (a reship needs 3 more than the last approval; hardware is exempt). Delete is only for never-submitted projects that aren't the user's only one. |
| `/app/projects/[id]/edit` | `app/projects/[id]/edit/page.js` | The four project GETs above, `GET /api/utils/check-url?url=` (`&type=repo` for the code URL), upload, `PUT /api/projects/auth/{id}`, `PUT /api/projects/auth/{id}/hackatime-projects { projectNames }` | URLs checked while typing. The GitHub URL must be the repo root. The journal URL is only for hardware projects. |
| `/app/projects/[id]/hackatime` | `app/projects/[id]/hackatime/page.js` | The four project GETs, `PUT /api/projects/auth/{id}/hackatime-projects` | At least one Hackatime project must be selected. |
| `/app/projects/[id]/ship/presubmit` | `app/projects/[id]/ship/presubmit/page.js` | `GET /api/projects/auth/{id}` | Ship step 1. Next is locked until all five requirement boxes are ticked. |
| `/app/projects/[id]/ship/project` | `app/projects/[id]/ship/project/page.js` | `GET /api/projects/auth/{id}`, `GET /api/hackatime/projects/all`, `/{id}/hackatime-projects`, `GET /api/projects/auth/{id}/ship-alerts?codeUrl=`, check-url, upload, the two PUTs | Ship step 2. Every field is required. |
| `/app/projects/[id]/ship/personal` | `app/projects/[id]/ship/personal/page.js` | `GET /api/projects/auth/{id}`, `GET /api/user/auth/me`, re-sync | Ship step 3. Skipped if the user already has an address. |
| `/app/projects/[id]/ship/integrity` | `app/projects/[id]/ship/integrity/page.js` | `GET /api/projects/auth/{id}` | Ship step 4. |
| `/app/projects/[id]/ship/finish` | `app/projects/[id]/ship/finish/page.js` | `GET /api/projects/auth/{id}`, `POST /api/projects/auth/submissions { projectId }` | Ship step 5. Goes back to `/app/projects/{id}` after submitting. The backend runs all ship gates on this one call. |
| `/app/refer` | `app/refer/page.js` | `GET /api/user/auth/referrals`, `GET /api/user/auth/referral-code` | The share link is `{origin}/?ref={code}`. |

## Content that lived in the old frontend

The old SvelteKit app kept event details (names, dates, locations, blurbs), the landing FAQ, FAQ markdown, fonts, images and music locally rather than in the backend. They are Horizons content and were removed. To recover any of it, use `git show a387d0a:frontend/src/lib/events/events.yaml` (or any other path from that commit).

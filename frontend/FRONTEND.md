# Frontend

The user-facing SvelteKit 5 application. Right now it serves two things:

- **The Taiyaki RSVP landing** at `/`. This is the only public page until the platform launches.
- **The platform** (inherited from Horizons). Students use it to create projects, link Hackatime time tracking, submit projects for review, and browse the reward shop. It is built and deployed but hidden, and its pages are plain, unstyled skeletons for now (see [Design System](#design-system)).

## RSVP landing and the hidden platform

| What | Where |
|---|---|
| RSVP page | `src/routes/+page.svelte`, with the form, parallax and styles in `src/lib/rsvp/` |
| RSVP API | `POST /api/rsvp` (`src/routes/api/rsvp/+server.ts`): saves the email to Airtable (one per email), then invites people already in the Hack Club Slack to the Taiyaki channels |
| Slack events | `POST /api/slack/events` (`src/routes/api/slack/events/+server.ts`): when someone joins one Taiyaki channel, adds them to the rest |
| Slack/Airtable helpers | `src/lib/server/slack.ts` |
| Assets | `static/hero/*.webp` (built from `static/taiyaki-hero.webp` by `scripts/split-hero.cjs`), `static/icon.png`, `static/apple-icon.png` |
| One-off Slack backfill | `scripts/backfill-slack.mjs` (dry run by default) |

All of this was ported from the Next.js site on `main`, with the same markup, CSS, endpoints and env vars. The gateway sends `/api/rsvp` and `/api/slack/events` here rather than to the backend, so the Slack app's request URL doesn't change.

**The platform is hidden behind `PLATFORM_ENABLED`.**
- Every platform page lives in the `src/routes/(platform)/` route group, which keeps the old Horizons URLs.
- `src/hooks.server.ts` returns 404 for anything in that group unless `PLATFORM_ENABLED=true`.
- The admin app and the gateway (for `/admin` and the backend API) use the same flag.
- Turn it on in your local `.env` files to work on the platform. Leave it off in production until launch.
- `app.html` marks the platform's Plausible analytics with `<!-- platform-only -->` comments, so the hook leaves it out of the RSVP page.

**The platform landing page (a plain sign-up form) lives at `/home`**, because `/` belongs to the RSVP page.

### Launch checklist

1. **Make the platform landing the homepage.** Move `src/routes/(platform)/home/+page.svelte` back to `src/routes/(platform)/+page.svelte`, and delete `src/routes/+page.svelte` and `src/lib/rsvp/`.
2. **Decide what happens to the RSVP endpoints.** Keep or delete `src/routes/api/rsvp`, `src/routes/api/slack/events`, `src/lib/server/slack.ts`, and their gateway route in `gateway/src/main.ts`.
3. **Remove the gate.** Set `PLATFORM_ENABLED=true` everywhere, or delete the checks in `src/hooks.server.ts`, `admin/src/hooks.server.ts` and the gateway.

## Directory Structure

```
frontend/src/
├── app.html                        # Page shell; Plausible analytics between platform-only markers
├── hooks.server.ts                 # PLATFORM_ENABLED gate
├── routes/
│   ├── +layout.svelte              # Bare root layout
│   ├── +page.svelte                # Taiyaki RSVP landing (public)
│   ├── api/rsvp/, api/slack/events/ # RSVP + Slack events endpoints (public)
│   └── (platform)/                 # Everything below 404s unless PLATFORM_ENABLED=true
│       ├── +layout.svelte          # Sets the page title and favicons, nothing else
│       ├── home/+page.svelte       # Platform landing (sign-up form), / after launch
│       ├── faq/                    # FAQ list
│       ├── projects/[id]/          # Public project page
│       └── app/                    # Authenticated routes
│           ├── +layout.svelte      # Auth + onboarding redirect, plain nav, announcements
│           ├── +page.svelte        # Home: hours, streak, projects, leaderboard, community events
│           ├── onboarding/         # First-time user flow
│           │   └── tutorial/       # Tutorial walkthrough
│           ├── projects/
│           │   ├── +page.svelte    # Project list
│           │   ├── new/            # Create project form
│           │   └── [id]/
│           │       ├── +page.svelte # Project detail
│           │       ├── edit/       # Edit project form
│           │       ├── hackatime/  # Link Hackatime projects
│           │       └── ship/       # Multi-step submission flow
│           │           ├── presubmit/  # Pre-check before submitting
│           │           ├── project/    # Project details step
│           │           ├── personal/   # Personal info step
│           │           ├── integrity/  # Integrity pledge step
│           │           └── finish/     # Confirmation step
│           ├── shop/
│           │   ├── +page.svelte    # Item list, balance, your orders
│           │   └── [itemId]/       # Item detail; Purchase shows an inline confirm step (address, order notes)
│           ├── refer/              # Referral link
│           └── community/          # Community events list
│
├── lib/
│   ├── api/
│   │   ├── client.ts               # openapi-fetch client (credentials: 'include')
│   │   ├── index.ts                # Exports api client and types
│   │   └── schema.d.ts             # Auto-generated OpenAPI types
│   ├── auth.ts                     # requireAuth() - checks /api/user/auth/me
│   ├── perf.ts                     # pollWhileVisible()
│   ├── roles.ts                    # hasRole(), mirrors the backend helper
│   ├── markdown.ts                 # Inline markdown for FAQ answers and community events
│   ├── components/
│   │   ├── form/
│   │   │   ├── FileUpload.svelte   # Image upload
│   │   │   └── HackatimeSelect.svelte  # Hackatime project picker
│   │   ├── announcements/
│   │   │   ├── Announcements.svelte # Announcements list (<details> per item)
│   │   │   └── Markdown.svelte     # Markdown body (marked + DOMPurify)
│   │   ├── FAQ.svelte              # FAQ list
│   │   └── HackatimeLinkButton.svelte
│   ├── store/
│   │   ├── projectCache.ts         # Project list store (5 min TTL cache)
│   │   ├── projectDetailCache.ts   # Project detail + submission store (3 min TTL)
│   │   ├── userCache.ts            # userStore: name, roles, streaks
│   │   └── announcementsCache.ts   # Announcements + read state
│   ├── data/
│   │   └── faq.yaml                # FAQ entries (empty until Taiyaki's FAQ is written)
│   ├── rsvp/                       # RSVP landing form, parallax and CSS
│   └── server/slack.ts             # RSVP Slack/Airtable helpers
│
└── static/                         # Public static assets
```

## Structural Patterns

### App Layout and Nav

`routes/(platform)/app/+layout.svelte` wraps every `/app` page. On mount it calls `requireAuth()`, sends users who haven't finished onboarding to `/app/onboarding` (when `PUBLIC_ENABLE_ONBOARDING=true`), then loads `userStore` and preloads the project list. Nothing renders until that's done.

It then renders a plain `<nav>`: links (Home, Projects, Shop, Refer a friend, Community, FAQ), the signed-in name, the current streak and a Log out button. The announcements list sits under it. Focused flows (onboarding and the ship steps) hide both.

### Announcements

Admin-authored announcements show at the top of every `/app` page via `lib/components/announcements/Announcements.svelte`, mounted once in the layout. State lives in `lib/store/announcementsCache.ts`, a module singleton loaded once and kept across client-side navigations.

- Each announcement is a `<details>` element. The summary shows the title, the date and "(new)" when unread; opening it shows the preview text and the markdown body, rendered by `announcements/Markdown.svelte` (`marked` + `DOMPurify`).
- Opening an unread announcement marks it read (`POST /api/announcements/auth/:id/read`).
- Unread `showOnOpen` announcements start open. The frontend doesn't use `showAsTag`.
- Announcements are global: every user sees all active ones.

### Data Caching & Preloading

The store layer (`lib/store/`) wraps API calls with time-based caching:

```
┌─────────────┐    ┌───────────────────┐    ┌──────────┐
│ Component   │───>│ Store (cache+TTL) │───>│ API call │
│ subscribes  │<───│ writable store    │<───│ openapi  │
└─────────────┘    └───────────────────┘    └──────────┘
```

- **Project list**: `projectsStore` with 5-minute TTL
- **Project detail**: `projectDetailStore` bundles project + submission + hackatime data with 3-minute TTL
- **Edit data**: `editDataStore` bundles project + linked/unlinked hackatime projects with 3-minute TTL
- **Preloading**: Uses `requestIdleCallback` to prefetch data before user navigates. Project details are staggered with 200ms delays.
- **Cache invalidation**: `invalidateCache()`, `invalidateProjectCaches()`, `invalidateAllCaches()` for post-mutation refreshes.

### Form Architecture

The submission wizard (`/app/projects/[id]/ship/`) is a multi-step flow:

1. **presubmit** - Pre-check validation
2. **project** - Project metadata (URLs, description, screenshots)
3. **personal** - Personal information
4. **integrity** - Integrity pledge
5. **finish** - Confirmation

Each step is plain HTML (native `<form>`, inputs and buttons). The only shared form components left in `lib/components/form/` are `FileUpload` and `HackatimeSelect`.

## Design System

There isn't one right now. Every page under `(platform)/` is plain semantic HTML with no CSS: no `<style>` blocks, classes or global stylesheet, and no custom fonts, animations or background art. Only the RSVP landing is styled (`lib/rsvp/rsvp.css`). The Tailwind Vite plugin is still installed but nothing uses it.

## API Integration

The frontend communicates with the backend via a typed openapi-fetch client:

```typescript
import { api } from '$lib/api';

// GET with params
const { data, error } = await api.GET('/api/projects/{id}', {
  params: { path: { id: projectId } }
});

// POST with body
const { data, error } = await api.POST('/api/projects', {
  body: { name, description, repoUrl }
});
```

The TypeScript types are auto-generated from the backend's OpenAPI schema. Regenerate with:
```bash
pnpm --filter frontend generate:api
```

## Authentication

`requireAuth()` in `lib/auth.ts` checks `/api/user/auth/me`:
- If authenticated, returns `true`
- If not, redirects to the landing page

The app layout (`routes/(platform)/app/+layout.svelte`) calls this on mount. It also redirects to `/app/onboarding` when onboarding is enabled and not completed.

## Performance

- **Idle preloading**: `requestIdleCallback` + `queueMicrotask` for non-blocking data fetches
- **Staggered preloading**: Project details prefetched with 200ms intervals to avoid request storms
- **TTL caching**: Avoids redundant API calls within 3-5 minute windows
- **Smart invalidation**: Caches cleared on mutations (create, edit, submit)
- **Polling**: `pollWhileVisible()` in `lib/perf.ts` stops its timer while the tab is hidden and runs the callback once when the tab comes back, so stale UI corrects straight away. It drives the huddle status on `/app` and the "live" clock on `/app/community`.

New pollers should use `pollWhileVisible()` instead of raw `setInterval`.

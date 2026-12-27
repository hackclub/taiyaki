# CLAUDE.md

## Project Overview

Taiyaki is a Hack Club event platform built from the Horizons codebase — a pnpm monorepo with four services: frontend (SvelteKit 5), admin (SvelteKit 5), backend (NestJS 12 + Prisma), and gateway (Express.js proxy). See `README.md`, `frontend/FRONTEND.md`, `admin/ADMIN.md`, `backend/BACKEND.md` and `docs/backend-overview.md` for detailed architecture docs.

Frontend pages live in `frontend/src/routes/(platform)/`; new pages go there too. See `frontend/FRONTEND.md`.

This is a pnpm workspace monorepo. Type checking: `pnpm --filter frontend check` / `pnpm --filter admin check` (svelte-check) and `pnpm --filter backend lint` (ESLint). Backend also has `pnpm --filter backend format` (Prettier).

## Workspace Layout

- `frontend/` — User-facing SvelteKit app (port 5173 dev)
- `admin/` — Admin/reviewer SvelteKit dashboard (port 5174 dev, base path `/admin`)
- `backend/` — NestJS API server (port 3002)
- `gateway/` — Express proxy that unifies everything at port 3000

Gateway routes: `/` → frontend, `/admin/*` → admin, `/api/*` → backend.

### Backend Modules

The backend is organized into NestJS feature modules under `backend/src/`:

- `auth/` — HCA OAuth login, session management, global AuthGuard, role decorators
- `user/` — User profile service (RSVP system currently disabled)
- `projects/` — Project CRUD, submission creation, Hackatime project linking
- `devlogs/` — Owner-posted progress updates on a project (timeline), plus a public read-only list
- `explore/` — Paginated feeds of everyone's shipped projects and their devlogs for the dashboard's explore window (public fields only), plus reactions and comments on devlogs
- `jam/` — Taiyaki's Jam to Japan: entering shipped jam projects, the gallery, 1–5 star voting in fun/art/theme by participants, the admin leaderboard (Bayesian average) and a one-way Airtable copy of results (see `docs/game-jam.md`)
- `reviewer/` — Review queue, approve/reject flow, notes, checklist (PII-scoped), and tier 2 (`tier2.service.ts`): the last check before payout, where a `tier2_reviewer` or admin approves a ship that Robert passed, paying at most its Hackatime hours minus the fraud reviewer's `deflateHours`
- `fraud-review/` — The fraud gate: sends each ship to Robert (Telescreen's YSWS review desk, Joe's successor; on when `ROBERT_API_KEY` is set) once a reviewer approves it, polls every 5 min for fraud verdicts, the fraud reviewer's `deflateHours` and Robert's own hour count (comparison only), and records our final decisions there as outcomes (see `docs/review-gates.md`)
- `admin/` — Metrics, user/project management, fraud flags, settings, Slack lookup
- `shop/` — Shops, items, variants, purchases, transaction fulfillment
- `gift-codes/` — Gift code generation, email distribution, claiming
- `hackatime/` — Hackatime OAuth, hours tracking, project linking, recalculation
- `github/` — Repo info and README fetching with token pooling (reviewer/admin only)
- `huddles/` — Live huddle status plus per-minute huddle time tracking for `SLACK_HUDDLE_CHANNEL`: the `/taiyaki` slash command (huddle time and message counts) and admin leaderboard/heatmaps (see `docs/huddle-tracking.md`)
- `yap/` — Counts messages in the Taiyaki channel from Slack `message` events (plus a one-time history backfill) for `/taiyaki yap` and the daily post (internal service, no controller)
- `announcements/` — Admin-authored announcements (markdown body); global, so every user sees all active ones; per-user read state
- `help/` — FAQ and guides; public read endpoints (the FAQ shows on the landing page too). The FAQ is edited in the admin dashboard and, when `SLACK_FAQ_CANVAS_ID` is set, copied to that Slack canvas after every change (website → canvas only)
- `uploads/` — Image and video upload to Hack Club CDN
- `loops/` — Loops transactional email client (replaces archived `mail/` module; see `backend/archive/mail/`)
- `slack/` — Slack DM notifications (internal service, no controller)
- `shoku/` — Admin-only posting as shoku! (the bot) from `/admin/shoku`: the channels it's in, and sending a message to a channel or thread
- `question-of-the-day/` — shoku!'s daily 11:00 ET post in the Taiyaki channel: the week's top 3 huddlers and yappers, the song of the day, and the question dated today in Airtable (cron only, no controller)
- `song-of-the-day/` — Today's song for the dashboard's mini CD player, read from the Airtable Songs of the Day table (`GET /api/song-of-the-day`). `SongPickService` copies a Spotify playlist into that table hourly and picks each day's song
- `crew/` — Crews: 2–3 people who all try to ship a tier's hours by its date (easy 73 by Jan 14 / medium 72 by Jan 10 / hard 70 by Jan 5) for the rest of the 75-hour Taiyaki Ticket off each once they're approved, or a 2-hour fine each if they don't. Starting, invite links, the crew flame (everyone codes 30 minutes a day), group DMs from the Fih (a real Slack user, `SLACK_CREW_USER_TOKEN`), and the admin page where discounts and fines, which an organizer handles by hand, are marked done. It never changes prices, balances or transactions. Rules are constants in `crew-rules.ts` (see `docs/crew.md`)
- `airtable/` — Airtable record sync for users, approved projects, and transactions (internal service; table schemas in root `airtable/SCHEMA.md`)
- `health/` — Health check endpoint
- `integrations/` — Public-facing endpoints for external tools (referral lookups)

See `backend/BACKEND.md` for full endpoint tables, database schema, and business flow documentation.

## Code Conventions

### Svelte (frontend + admin)
- **Svelte 5 runes only** — use `$state()`, `$derived()`, `$props()`, `$bindable()`, `$effect()`. No legacy `let` reactivity or `export let` props.
- **Snippet-based slots** — use `{@render children()}`, not `<slot>`.
- **Stores** — `writable`/`derived` from `svelte/store` with `$` auto-subscription for caching layers.
- **API calls** — always use the typed `api` client from `#lib/api/index.ts` (openapi-fetch). Never use raw `fetch` for backend calls.
- **SvelteKit 3** — config lives in the `sveltekit()` plugin in `vite.config.ts` (no `svelte.config.js`). Import from `#lib/…` with file extensions (not `$lib`), use `$app/state` (not `$app/stores`), `$app/env` (not `$app/environment`), `resolve()`/`asset()` from `$app/paths` (no `base`), and declare env vars in `src/env.ts`, read via `$app/env/public`.
- **Styling** — Tailwind CSS 4 via `@tailwindcss/vite` plugin. No separate tailwind config file. The frontend pages are currently unstyled semantic HTML skeletons.
- **Typing** — TypeScript strict mode. Import types from the generated `schema.d.ts` as `components['schemas']['TypeName']`.

### Backend (NestJS)
- **Module pattern** — each feature is a NestJS module with its own controller, service, DTOs, and response types.
- **Auth** — global `AuthGuard` on all routes. Use `@Public()` to opt out. Use `@Roles(Role.Admin)` or `@Roles(Role.Reviewer, Role.Admin)` for restricted endpoints.
- **DTOs** — use `class-validator` decorators for request validation. Create DTOs in a `dto/` subdirectory.
- **Prisma** — inject `PrismaService`. No raw SQL except for complex aggregation queries.
- **TypeScript** — `strictNullChecks` is off, `noImplicitAny` is off. Decorators are enabled.
- **Error handling** — throw NestJS `HttpException` subclasses (`NotFoundException`, `BadRequestException`, etc.).

### Commit Style
- Conventional commits: `feat:`, `fix:`, `chore:` prefix, lowercase, short description.
- PRs are squash-merged with PR number suffix (e.g., `fix: cookie forwarding (#81)`).

## Key Patterns

### API Type Generation
Backend serves OpenAPI docs at `/api/docs-json`. Frontend and admin consume them:
```bash
pnpm --filter frontend generate:api   # writes frontend/src/lib/api/schema.d.ts
pnpm --filter admin generate:api      # writes admin/src/lib/api/schema.d.ts
```
Always regenerate after changing backend DTOs, controllers, or response types.

### Authentication Flow
OAuth via Hack Club Auth, session cookies, three roles (`user`, `admin`, `reviewer`). See `docs/auth-flow.md` for the full flow, guards, decorators, onboarding, and security details.

### Data Scoping by Role (IMPORTANT)
Every endpoint must respect role-based data scoping. Users must never see other users' data, fraud/sus flags, admin comments, or raw address fields. Reviewers must never see email, raw birthday, or address — only computed age via `scopeUserData()`. See `docs/data-scoping.md` for the full breakdown and guidelines for new endpoints.

### Admin Base Path
The admin app is mounted at `/admin` via `paths.base` in the `sveltekit()` options in `admin/vite.config.ts`. All admin routes are relative to this.

## Common Pitfalls

- **Forgot to regenerate API types** — after backend changes, run `generate:api` for frontend/admin or you'll get type errors.
- **Prisma client not generated** — run `pnpx prisma generate` in `backend/` before first run or after schema changes.
- **Backend tests** — run `pnpm --filter backend test`, not `jest` directly: NestJS 12 is ESM-only, so the script adds `--experimental-vm-modules` (needs Node 24.9+).
- **Admin base path** — admin routes must account for the `/admin` base path. Use SvelteKit's `base` import from `$app/paths`.
- **Gateway must be running** — frontend and admin call `/api/*` which routes through the gateway. All 4 services need to be up for full functionality.

## Documentation

When making changes, update the relevant documentation: `README.md`, `frontend/FRONTEND.md`, `admin/ADMIN.md`, `backend/BACKEND.md`, and files in `docs/`. Create new docs in `docs/` when a feature, flow, or integration is complex enough to warrant its own explanation.

## IMPORTANT: DO NOT WRITE YOUR OWN MIGRATIONS
ONLY USE PRISMA CLI. This is to avoid conflicts in production. You are allowed to use Prisma CLI --create-only to create migrations. 
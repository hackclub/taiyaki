# Taiyaki

Hack Club's Taiyaki: gamedev for sixty hours & we'll take ya to Japan, for teens 13-18.

Right now the public site is just the **RSVP landing** at `/`. The rest of the platform is built from the [Horizons](https://horizons.hackclub.com) codebase, which grew out of Midnight. It is in this repo and deploys with it, but stays hidden until launch: every platform page, the admin app and the backend API return 404 unless `PLATFORM_ENABLED=true`. See `frontend/FRONTEND.md` for how that works and the launch checklist.

## Services

| Service | Stack | Dev port | Directory |
|---|---|---|---|
| Gateway | Express proxy: `/` → frontend, `/admin` → admin, `/api` → backend (except the RSVP endpoints, which go to the frontend) | 3000 | `gateway/` |
| Frontend | SvelteKit: RSVP landing + platform pages | 5173 | `frontend/` |
| Admin | SvelteKit, served under `/admin` | 5174 | `admin/` |
| Backend | NestJS + Prisma (PostgreSQL) | 3002 | `backend/` |

## Running Locally

You need Node 20+, pnpm, and a PostgreSQL database.

```bash
# 1. Install dependencies
pnpm install

# 2. Create the env files, then fill them in
cp .env.example .env                    # gateway
cp frontend/.env.example frontend/.env  # RSVP keys go here
cp admin/.env.example admin/.env
cp backend/.env.example backend/.env    # at least DATABASE_URL and STATE_SECRET
# DATABASE_URL must name a user, e.g. postgresql://<your-username>@localhost:5432/taiyaki

# 3. Create the database and apply the migrations
createdb taiyaki
pnpm --filter backend prisma:generate
pnpm --filter backend prisma:deploy

# 4. Start all four services
pnpm run dev
```

Open `http://localhost:3000`. The RSVP page is at `/`, the platform at `/home` and `/app`, and the admin app at `/admin`. Platform pages only show when `PLATFORM_ENABLED=true` is set in `.env`, `frontend/.env` and `admin/.env`.

**For just the RSVP landing**, run `pnpm --filter frontend dev` and open `http://localhost:5173`; it doesn't need the backend or a database. Submitting the form needs the Airtable keys in `frontend/.env`.

## Environment Variables

- **Backend:** `backend/.env.example`. Booting needs only `DATABASE_URL`; logging in needs the Hack Club Auth keys too. See `docs/backend-overview.md`.
- **Frontend:** `frontend/.env.example`, with the RSVP keys (Airtable, Slack) and the platform flag.
- **Admin:** `admin/.env.example`.
- **Gateway:** `.env.example` at the repo root.

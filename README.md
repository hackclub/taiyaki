# Taiyaki

Hack Club's Taiyaki: gamedev for sixty hours & we'll take ya to Japan, for teens 13-18.

The platform is built from the [Horizons](https://horizons.hackclub.com) codebase, which grew out of Midnight. Students sign up, link Hackatime, ship projects for review and spend approved hours in the shop.

## Services

| Service | Stack | Dev port | Directory |
|---|---|---|---|
| Gateway | Express proxy: `/` → frontend, `/admin` → admin, `/api` → backend | 3000 | `gateway/` |
| Frontend | SvelteKit: the platform pages | 5173 | `frontend/` |
| Admin | SvelteKit, served under `/admin` | 5174 | `admin/` |
| Backend | NestJS + Prisma (PostgreSQL) | 3002 | `backend/` |

## Running Locally

You need Node 22.17+, pnpm, and a PostgreSQL database.

```bash
# 1. Install dependencies
pnpm install

# 2. Create the env files, then fill them in
cp .env.example .env                    # gateway
cp frontend/.env.example frontend/.env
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

Open `http://localhost:3000`. The sign-up page is at `/`, the signed-in platform at `/app`, and the admin app at `/admin`.

## Environment Variables

- **Backend:** `backend/.env.example`. Booting needs only `DATABASE_URL`; logging in needs the Hack Club Auth keys too. See `docs/backend-overview.md`.
- **Frontend:** `frontend/.env.example`.
- **Admin:** `admin/.env.example`.
- **Gateway:** `.env.example` at the repo root.

# Taiyaki

![taiyaki](https://github.com/user-attachments/assets/dde6926c-490d-4d7f-ab90-5b58ebfdd8a0)

Taiyaki is a Hack Club program running a reality-show game jam in Osaka, Japan for teens 13-18. Build games for 75 hours & join us in Osaka from 28th Jan to 1st Feb, 2027. 

The platform is built off of the [Horizons](https://github.com/hackclub/horizons) codebase. Huge shout out to them!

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

## License

[MIT](LICENSE), except the Judson font files in `frontend/src/lib/assets/fonts/`, which are under the [SIL Open Font License](https://openfontlicense.org).

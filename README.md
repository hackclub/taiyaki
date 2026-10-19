# Horizons

![horizons ferrets](image.png)

Horizons is a Hack Club program running a series of hackathons across the world during Summer 2026! This codebase is home to the foundational platform for Horizons and is built off of the previous Midnight codebase.

You can check it out [here](https://horizons.hackclub.com).

## Environment Variables

### Backend

See `backend/.env.example` for the required environment config

### Frontend / Admin

Both are Next.js apps (App Router, plain JavaScript) made of plain-text placeholder pages, and they don't read any env vars yet. They call the backend at relative `/api/*` URLs through the gateway. If you add client-side env vars, Next.js only exposes ones prefixed `NEXT_PUBLIC_`. The old SvelteKit apps read `PUBLIC_API_URL` and `PUBLIC_ENABLE_ONBOARDING`, and admin also read `PUBLIC_AIRTABLE_BASE_ID`, `PUBLIC_AIRTABLE_TABLE_ID` and `PUBLIC_AIRTABLE_VIEW_ID`.

See `frontend/FRONTEND.md` and `admin/ADMIN.md` for every page and the backend endpoints it needs, and `docs/backend-overview.md` for how the backend fits together.

### Gateway
```env
PORT=3000
SERVICE_URL=http://localhost:3002       # Backend
UI_SERVICE_URL=http://localhost:5173    # Frontend
ADMIN_UI_SERVICE_URL=http://localhost:5174  # Admin
```

## Running Locally

```bash
# 1. Install dependencies
pnpm install

# 2. Generate Prisma client
pnpm --filter backend prisma:generate

# 3. Run database migrations. Requires DB to set up.
pnpm --filter backend prisma:migrate

# 4. Start all services concurrently
pnpm run dev
```

Open `http://localhost:3000` in your browser.
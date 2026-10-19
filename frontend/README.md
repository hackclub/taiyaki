# frontend

The user-facing Next.js app (App Router, plain JavaScript). Every page is a plain-text placeholder: a title, a short description and the page's buttons, with no CSS.

```bash
pnpm --filter frontend dev     # http://localhost:5173 (or http://localhost:3000 through the gateway)
pnpm --filter frontend build
pnpm --filter frontend start   # serves the build on $PORT
```

See [FRONTEND.md](FRONTEND.md) for every page and the backend endpoints it needs.

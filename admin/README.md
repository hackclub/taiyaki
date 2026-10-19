# admin

The admin and reviewer Next.js app (App Router, plain JavaScript), served under `/admin`. Every page is a plain-text placeholder: a title, a short description and the page's buttons, with no CSS.

```bash
pnpm --filter admin dev     # http://localhost:5174/admin (or http://localhost:3000/admin through the gateway)
pnpm --filter admin build
pnpm --filter admin start   # serves the build on $PORT
```

See [ADMIN.md](ADMIN.md) for every page and the backend endpoints it needs.

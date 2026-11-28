# url-check

The isolated URL checker the Taiyaki backend forwards `GET /api/utils/check-url` to. It tells the ship form and the review dash whether a demo link is reachable, whether it can be shown in an iframe, and whether a repo link is a public git repo. Plain Node, no dependencies. Full behaviour: [`backend/BACKEND.md` → URL-check worker](../backend/BACKEND.md#url-check-worker).

```
POST /         Authorization: Bearer <URL_CHECK_WORKER_SECRET>
               { "url": "https://…", "type": "url" | "repo" }
            →  { "ok": true, "status": 200, "favicon": "…", "embeddable": true }
GET  /healthz  → { "ok": true }
```

It runs inside the cluster, so it refuses IP addresses, internal hostnames and anything that resolves to a private address, re-checking every redirect.

## Env

| Var | |
|---|---|
| `URL_CHECK_WORKER_SECRET` | Required. Shared with the backend. |
| `PORT` | Default `8080`. |
| `URL_CHECK_SELF_HOSTS` | Optional, comma-separated: the worker's own hostnames, so a check can't point back at it (the request's `Host` is always added). |

## Run and test

```bash
URL_CHECK_WORKER_SECRET=dev node url-check/server.mjs
node --test url-check/check.test.mjs            # URL_CHECK_OFFLINE=1 skips live checks
URL_CHECK_WORKER_URL=http://localhost:8080/ URL_CHECK_WORKER_SECRET=dev \
  bun backend/scripts/url-check-test.ts --worker
```

## Deploy (Orchard)

A deployment in the taiyaki project built from this repo with Dockerfile `url-check/Dockerfile` (build from the repo root), port 8080, internal only (no public ingress), health check `GET /healthz`. Then set on the backend:

- `URL_CHECK_WORKER_URL=http://url-check.ysws-taiyaki.svc.cluster.local:8080/`
- `URL_CHECK_WORKER_SECRET=<same secret>`

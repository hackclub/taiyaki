// The URL-check worker the Taiyaki backend calls (URL_CHECK_WORKER_URL).
//   POST /         Authorization: Bearer <URL_CHECK_WORKER_SECRET>
//                  { "url": "...", "type": "url" | "repo" }  →  UrlCheckResponse
//   GET  /healthz  liveness probe
// Anything else is 404. See README.md.

import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { checkUrl } from './check.mjs';

const PORT = Number(process.env.PORT || 8080);
const SECRET = process.env.URL_CHECK_WORKER_SECRET || '';
const MAX_BODY_BYTES = 8 * 1024;
const MAX_IN_FLIGHT = 32;
// Our own names, so a check can't be pointed back at the worker.
const SELF_HOSTS = (process.env.URL_CHECK_SELF_HOSTS || '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

if (!SECRET) {
  console.error('URL_CHECK_WORKER_SECRET is required');
  process.exit(1);
}

const secretDigest = createHash('sha256').update(SECRET).digest();
function authorized(header) {
  const token = /^Bearer (.+)$/.exec(header ?? '')?.[1] ?? '';
  return timingSafeEqual(createHash('sha256').update(token).digest(), secretDigest);
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

let inFlight = 0;

const server = http.createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (req.method === 'GET' && path === '/healthz') return send(res, 200, { ok: true });
  if (req.method !== 'POST' || path !== '/') return send(res, 404, { error: 'Not found' });
  if (!authorized(req.headers.authorization)) return send(res, 401, { error: 'Unauthorized' });
  if (inFlight >= MAX_IN_FLIGHT) return send(res, 503, { error: 'Busy' });

  let size = 0;
  const chunks = [];
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      send(res, 413, { error: 'Body too large' });
      req.destroy();
      return;
    }
    chunks.push(chunk);
  });
  req.on('end', async () => {
    if (res.headersSent) return;
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return send(res, 400, { error: 'Invalid JSON' });
    }
    if (typeof body?.url !== 'string' || !body.url) {
      return send(res, 400, { error: 'url is required' });
    }
    const type = body.type === 'repo' ? 'repo' : 'url';
    const hostHeader = String(req.headers.host ?? '').split(':')[0].toLowerCase();
    inFlight++;
    try {
      const result = await checkUrl(body.url, type, [...SELF_HOSTS, hostHeader].filter(Boolean));
      send(res, 200, result);
    } catch (err) {
      console.error('check failed', err);
      send(res, 500, { error: 'Check failed' });
    } finally {
      inFlight--;
    }
  });
});

server.listen(PORT, () => console.log(`url-check listening on :${PORT}`));
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}

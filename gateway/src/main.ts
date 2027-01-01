import express from 'express';
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware';
import { config } from 'dotenv';
import { resolve } from 'path';
import { clientIp, cloudflareHosts } from './client-ip';

if (process.env.NODE_ENV !== 'production') {
  config({ path: resolve(__dirname, '../../.env') });
}

const app = express();
const PORT = process.env.PORT || 3000;
const SERVICE_URL = process.env.SERVICE_URL || 'http://localhost:3002';
const UI_SERVICE_URL = process.env.UI_SERVICE_URL || 'http://localhost:5173';
const ADMIN_UI_SERVICE_URL = process.env.ADMIN_UI_SERVICE_URL || 'http://localhost:5174';
// Read once: hosts where CF-Connecting-IP is Cloudflare's and not the client's.
const CF_HOSTS = cloudflareHosts();

app.disable('x-powered-by');

// The backend owns CORS for /api (credentialed, with an origin allow-list);
// a wildcard here would just mask it. Pages get basic hardening: no framing
// by other sites (the admin verdict UI is a clickjacking target), no MIME
// sniffing. /api responses already get the full helmet set from the backend.
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) {
    res.setHeader(
      'Content-Security-Policy',
      "frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
    );
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  next();
});

// Query strings carry OAuth codes and emails — keep them out of the logs.
const logPath = (req: any) => String(req.originalUrl ?? req.url).split('?')[0];

// Proxy error responses. For websocket upgrades (Vite's hot reload) `res` is the
// raw socket, which has no writeHead: close it rather than crash the gateway.
const sendProxyError = (res: any, contentType: string, body: string) => {
  if (typeof res.writeHead !== 'function') return res.destroy?.();
  if (!res.headersSent) res.writeHead(500, { 'Content-Type': contentType });
  res.end(body);
};

// Slack signs the exact bytes it sends, and re-serializing parsed JSON changes
// them, so /api/slack/* is streamed through to the backend untouched.
const parseJson = express.json();
const jsonUnlessSlack: express.RequestHandler = (req, res, next) =>
  req.originalUrl.startsWith('/api/slack/') ? next() : parseJson(req, res, next);

app.use(jsonUnlessSlack);

const createServiceProxy = (serviceName: string, targetUrl: string) => {
  return createProxyMiddleware({
    target: targetUrl,
    changeOrigin: true,
    logger: console,
    pathRewrite: (path) => {
      // Express strips /api from the path, so we need to add it back
      return '/api' + path;
    },
    on: {
      proxyReq: (proxyReq, req: any, res) => {
        console.log(`[${serviceName.toUpperCase()} →] ${req.method} ${logPath(req)}`);

        // The backend rate-limits anonymous traffic on this. Only the gateway
        // knows which public host the request came in on, so the trust
        // decision lives here; setHeader replaces anything the client sent.
        proxyReq.setHeader('X-Client-IP', clientIp(req, CF_HOSTS));

        // express.json() above already read the request stream, so the parsed
        // body has to be written to the backend again. That includes an empty
        // `{}` (e.g. the review dash's claim request): skipping it forwarded
        // the original Content-Length with no bytes, and the backend waited on
        // the body until the request timed out. fixRequestBody only writes
        // once the stream was consumed, so unparsed bodies (uploads, Slack)
        // still stream through untouched.
        fixRequestBody(proxyReq, req);
      },
      proxyRes: (proxyRes, req: any, res) => {
        const statusCode = proxyRes.statusCode || 0;
        if (statusCode >= 400) {
          console.log(`[${serviceName.toUpperCase()} ←] ${req.method} ${logPath(req)} <- ${statusCode} ❌ Error`);
        } else {
          console.log(`[${serviceName.toUpperCase()} ←] ${req.method} ${logPath(req)} <- ${statusCode} ✓ Success`);
        }
      },
      error: (err, req: any, res: any) => {
        console.error(`[${serviceName.toUpperCase()} ERROR] ❌`, err.message);
        console.error(`[${serviceName.toUpperCase()} ERROR] Is the service running at ${targetUrl}?`);
        sendProxyError(res, 'application/json', JSON.stringify({ error: `${serviceName} service unavailable` }));
      },
    },
  });
};

app.use('/api', jsonUnlessSlack, createServiceProxy('unified', SERVICE_URL));

app.use('/admin', createProxyMiddleware({
  target: ADMIN_UI_SERVICE_URL,
  changeOrigin: true,
  ws: true,
  pathRewrite: (path) => '/admin' + path,
  on: {
    error: (err: any, req: any, res: any) => {
      console.error('[ADMIN UI PROXY ERROR]', err);
      sendProxyError(res, 'text/html', '<h1>Admin UI service unavailable</h1>');
    },
  },
}));

app.use('/', createProxyMiddleware({
  target: UI_SERVICE_URL,
  changeOrigin: true,
  ws: true,
  on: {
    error: (err: any, req: any, res: any) => {
      console.error('[UI PROXY ERROR]', err);
      sendProxyError(res, 'text/html', '<h1>UI service unavailable</h1>');
    },
  },
}));

app.listen(PORT, () => {
  console.log(`🌙 Gateway ready at http://localhost:${PORT}`);
  console.log(`   /           → UI (${UI_SERVICE_URL})`);
  console.log(`   /admin/*    → Admin UI (${ADMIN_UI_SERVICE_URL})`);
  console.log(`   /api/*      → Unified Service (${SERVICE_URL})`);
});


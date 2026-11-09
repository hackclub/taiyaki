import type { IncomingMessage } from 'http';

/**
 * Hostnames that are only reachable through Cloudflare. On those, Cloudflare
 * sets CF-Connecting-IP itself and a client can't forge it. Everywhere else
 * (the preview host, the per-service *.k.hackclub.dev hosts, local dev) the
 * header is whatever the client sent, so it must not be trusted.
 *
 * Comma-separated CLOUDFLARE_HOSTS; defaults to the production apex. Set it
 * to an empty string to never trust the header.
 */
export function cloudflareHosts(
  raw: string | undefined = process.env.CLOUDFLARE_HOSTS,
): Set<string> {
  return new Set(
    (raw ?? 'taiyaki.hackclub.com')
      .split(',')
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' && first.trim() ? first.trim() : undefined;
}

/**
 * The client address the backend should rate-limit on. The backend itself
 * only ever sees the gateway pod, so this is worked out here and forwarded
 * as X-Client-IP (overwriting anything the client sent under that name).
 *
 * - Cloudflare-fronted host: CF-Connecting-IP.
 * - Otherwise the LAST X-Forwarded-For hop. The ingress in front of the
 *   gateway appends the peer it accepted the connection from, so the last
 *   hop is the real client; earlier hops are client-supplied and ignored.
 * - No X-Forwarded-For at all: the TCP peer.
 */
export function clientIp(
  req: IncomingMessage,
  trusted: Set<string> = cloudflareHosts(),
): string {
  const host = (header(req, 'host') ?? '').split(':')[0].toLowerCase();
  if (host && trusted.has(host)) {
    const cf = header(req, 'cf-connecting-ip');
    if (cf) return cf;
  }
  const xff = header(req, 'x-forwarded-for');
  if (xff) {
    const hops = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (hops.length) return hops[hops.length - 1];
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

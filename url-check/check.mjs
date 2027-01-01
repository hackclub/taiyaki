// Fetches a user-submitted URL safely and reports whether it's reachable,
// whether it can be framed, and (for repos) whether it's a public git repo.
//
// Runs inside our cluster, so the main job is refusing anything that could
// reach internal services (SSRF). Every hostname is resolved by our own
// `lookup`, which rejects private/reserved addresses, and the connection uses
// exactly the address that was checked (no DNS-rebinding gap). Redirects are
// followed by hand so each hop is checked the same way.

import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';

export const LIMITS = {
  timeoutMs: 8_000,
  maxRedirects: 5,
  ports: new Set(['', '80', '443', '8080', '8443']),
};

const USER_AGENT =
  'Mozilla/5.0 (compatible; TaiyakiURLCheck/1.0; +https://taiyaki.hackclub.com)';

// Addresses a public website never lives on. Separate lists per family: a
// BlockList holding ::ffff:0:0/96 would match every IPv4 address.
const blocked4 = new net.BlockList();
const blocked6 = new net.BlockList();
for (const [addr, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
]) {
  blocked4.addSubnet(addr, prefix, 'ipv4');
}
for (const [addr, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 23],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
]) {
  blocked6.addSubnet(addr, prefix, 'ipv6');
}

export function isBlockedAddress(address, family) {
  if (family === 6 || family === 'IPv6' || net.isIPv6(address)) {
    // ::ffff:a.b.c.d (IPv4-mapped) and 64:ff9b::a.b.c.d (NAT64, what
    // DNS64 networks hand out for IPv4-only sites) are IPv4 addresses in
    // disguise: judge the embedded IPv4 address.
    const mapped = /^(?:::ffff|64:ff9b:):(.+)$/i.exec(address)?.[1];
    if (mapped) {
      if (net.isIPv4(mapped)) return blocked4.check(mapped, 'ipv4');
      const hex = mapped.split(':');
      if (hex.length !== 2) return true;
      const n = (parseInt(hex[0], 16) << 16) | parseInt(hex[1], 16);
      return blocked4.check(
        [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'),
        'ipv4',
      );
    }
    return blocked6.check(address, 'ipv6');
  }
  return blocked4.check(address, 'ipv4');
}

// Names that only mean something inside a network.
const INTERNAL_SUFFIXES = [
  '.local',
  '.localhost',
  '.internal',
  '.intranet',
  '.lan',
  '.home',
  '.corp',
  '.svc',
  '.cluster.local',
];

export class CheckError extends Error {}

/** Throws CheckError when a URL may not be fetched. Returns the parsed URL. */
export function validateTarget(raw, selfHosts = []) {
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw new CheckError('Invalid URL format');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new CheckError('Only HTTP and HTTPS URLs are allowed');
  }
  if (url.username || url.password) {
    throw new CheckError('URLs with a username or password are not allowed');
  }
  if (!LIMITS.ports.has(url.port)) {
    throw new CheckError('Only standard web ports are allowed');
  }
  // WHATWG URL parsing already turns 0177.0.0.1 and 2130706433 into 127.0.0.1,
  // so this catches every IP spelling.
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase().replace(/\.$/, '');
  if (net.isIP(host)) {
    throw new CheckError('Use a domain name, not an IP address');
  }
  if (
    !host.includes('.') ||
    host === 'localhost' ||
    INTERNAL_SUFFIXES.some((s) => host.endsWith(s))
  ) {
    throw new CheckError('That domain name is not publicly reachable');
  }
  if (selfHosts.includes(host)) {
    throw new CheckError("This URL can't be checked");
  }
  return url;
}

/** dns.lookup replacement that refuses private addresses. */
function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err);
    const list = Array.isArray(addresses) ? addresses : [addresses];
    const bad = list.find((a) => isBlockedAddress(a.address, a.family));
    if (bad || list.length === 0) {
      const e = new CheckError('That domain points to a private address');
      e.code = 'EBLOCKED';
      return callback(e);
    }
    if (options && options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

/** One request; resolves with status + headers and discards the body. */
function requestOnce(url, signal) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(
      url,
      {
        method: 'GET',
        lookup: safeLookup,
        signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html,application/xhtml+xml,*/*;q=0.8',
        },
      },
      (res) => {
        resolve({ status: res.statusCode ?? 0, headers: res.headers });
        res.destroy();
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** Follows redirects by hand, validating every hop. */
export async function fetchHead(raw, selfHosts = []) {
  const signal = AbortSignal.timeout(LIMITS.timeoutMs);
  let url = validateTarget(raw, selfHosts);
  for (let hop = 0; hop <= LIMITS.maxRedirects; hop++) {
    const res = await requestOnce(url, signal);
    const location = res.headers.location;
    if (res.status >= 300 && res.status < 400 && location) {
      url = validateTarget(new URL(location, url).toString(), selfHosts);
      continue;
    }
    return { ...res, url };
  }
  throw new CheckError('Too many redirects');
}

export function bucket(status) {
  if (status >= 200 && status < 400) return 200;
  if (status >= 400 && status < 500) return 400;
  if (status >= 500) return 500;
  return 0;
}

/** false when the page forbids framing, true otherwise. */
export function embeddableFrom(headers) {
  const xfo = String(headers['x-frame-options'] ?? '').toLowerCase();
  if (/deny|sameorigin|allow-from/.test(xfo)) return false;
  const csp = [headers['content-security-policy']].flat().filter(Boolean).join(';');
  const directive = csp
    .split(';')
    .map((d) => d.trim().toLowerCase())
    .find((d) => d.startsWith('frame-ancestors'));
  if (directive) {
    const sources = directive.split(/\s+/).slice(1);
    // A host allowlist won't include the review dash; only a bare * does.
    if (!sources.includes('*')) return false;
  }
  return true;
}

/** Strips /tree/…, /blob/…, /-/… and .git so the repo root is checked. */
export function repoRoot(raw) {
  const url = new URL(raw);
  let path = url.pathname.replace(/\/+$/, '');
  path = path.split(/\/(?:tree|blob|commit|commits|issues|pulls?|-)\//)[0];
  if (['github.com', 'codeberg.org', 'bitbucket.org'].includes(url.hostname)) {
    path = path.split('/').slice(0, 3).join('/');
  }
  path = path.replace(/\.git$/, '');
  return `${url.origin}${path}`;
}

function friendlyError(err) {
  if (err instanceof CheckError) return err.message;
  if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
    return 'The site took too long to respond';
  }
  if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN') {
    return "That domain doesn't exist";
  }
  if (String(err?.code ?? '').includes('CERT') || /certificate/i.test(err?.message ?? '')) {
    return "The site's HTTPS certificate isn't valid";
  }
  return "We couldn't reach your site — please make sure the URL is correct and reachable.";
}

/** The response the Taiyaki backend expects (UrlCheckResponse). */
export async function checkUrl(raw, type = 'url', selfHosts = []) {
  try {
    if (type === 'repo') {
      validateTarget(raw, selfHosts);
      const res = await fetchHead(
        `${repoRoot(raw)}/info/refs?service=git-upload-pack`,
        selfHosts,
      );
      const isGit = String(res.headers['content-type'] ?? '').includes(
        'application/x-git-upload-pack-advertisement',
      );
      if (res.status === 200 && isGit) {
        return { ok: true, status: 200, embeddable: null };
      }
      return {
        ok: false,
        status: bucket(res.status) || 400,
        error:
          "This doesn't look like a public git repository — check the link and that the repo is public.",
        embeddable: null,
      };
    }

    const res = await fetchHead(raw, selfHosts);
    const status = bucket(res.status);
    if (status !== 200) {
      return {
        ok: false,
        status,
        error:
          status === 400
            ? `The page returned an error (HTTP ${res.status}) — check the link is right and public.`
            : `The site returned a server error (HTTP ${res.status}).`,
        embeddable: null,
      };
    }
    return {
      ok: true,
      status: 200,
      favicon: `${res.url.origin}/favicon.ico`,
      embeddable: embeddableFrom(res.headers),
    };
  } catch (err) {
    return { ok: false, status: 0, error: friendlyError(err), embeddable: null };
  }
}

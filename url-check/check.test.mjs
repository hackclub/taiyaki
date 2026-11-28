import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CheckError,
  bucket,
  checkUrl,
  embeddableFrom,
  isBlockedAddress,
  repoRoot,
  validateTarget,
} from './check.mjs';

test('refuses IPs in every spelling, internal names and bad schemes', () => {
  for (const url of [
    'http://1.1.1.1/',
    'http://127.0.0.1/',
    'http://0177.0.0.1/',
    'http://2130706433/',
    'http://0x7f.0.0.1/',
    'http://[::1]/',
    'http://localhost/',
    'http://localhost./',
    'http://backend/',
    'http://backend.ysws-taiyaki.svc.cluster.local:3002/',
    'http://metadata.google.internal/',
    'file:///etc/passwd',
    'ftp://example.com/',
    'http://user:pw@example.com/',
    'http://example.com:22/',
  ]) {
    assert.throws(() => validateTarget(url), CheckError, url);
  }
  assert.throws(() => validateTarget('https://check.example.com/', ['check.example.com']), CheckError);
  assert.equal(validateTarget('https://example.com/a').hostname, 'example.com');
});

test('blocks private and reserved addresses', () => {
  for (const [a, f] of [
    ['10.1.2.3', 4],
    ['172.20.0.1', 4],
    ['192.168.1.1', 4],
    ['169.254.169.254', 4],
    ['100.64.0.1', 4],
    ['127.0.0.1', 4],
    ['::1', 6],
    ['fd00::1', 6],
    ['fe80::1', 6],
    ['::ffff:10.0.0.1', 6],
    ['::ffff:7f00:1', 6],
    ['64:ff9b::a00:1', 6],
    ['64:ff9b::127.0.0.1', 6],
  ]) {
    assert.equal(isBlockedAddress(a, f), true, a);
  }
  assert.equal(isBlockedAddress('93.184.215.14', 4), false);
  assert.equal(isBlockedAddress('2606:4700::6810:84e5', 6), false);
  assert.equal(isBlockedAddress('64:ff9b::14cf:4952', 6), false);
});

test('buckets status codes', () => {
  assert.deepEqual([200, 302, 404, 403, 503, 0].map(bucket), [200, 200, 400, 400, 500, 0]);
});

test('reads framing headers', () => {
  assert.equal(embeddableFrom({}), true);
  assert.equal(embeddableFrom({ 'x-frame-options': 'DENY' }), false);
  assert.equal(embeddableFrom({ 'x-frame-options': 'SAMEORIGIN' }), false);
  assert.equal(embeddableFrom({ 'content-security-policy': 'frame-ancestors https://a.com' }), false);
  assert.equal(embeddableFrom({ 'content-security-policy': "default-src 'self'; frame-ancestors 'none'" }), false);
  assert.equal(embeddableFrom({ 'content-security-policy': 'frame-ancestors *' }), true);
  assert.equal(embeddableFrom({ 'content-security-policy': "script-src 'self'" }), true);
});

test('finds the repo root', () => {
  assert.equal(repoRoot('https://github.com/a/b/tree/main/src'), 'https://github.com/a/b');
  assert.equal(repoRoot('https://github.com/a/b.git'), 'https://github.com/a/b');
  assert.equal(repoRoot('https://gitlab.com/g/sub/p/-/blob/main/x'), 'https://gitlab.com/g/sub/p');
});

test('a refused URL comes back in the backend response shape', async () => {
  const r = await checkUrl('http://10.0.0.1/');
  assert.equal(r.ok, false);
  assert.equal(r.status, 0);
  assert.match(r.error, /IP address/);
});

// Real network; skipped with URL_CHECK_OFFLINE=1.
const online = process.env.URL_CHECK_OFFLINE ? test.skip : test;
online('live: example.com, a 404, a repo and a non-repo', async () => {
  const ok = await checkUrl('https://example.com/');
  assert.equal(ok.ok, true);
  assert.equal(ok.status, 200);
  const missing = await checkUrl('https://example.com/this-path-does-not-exist');
  assert.equal(missing.status, 400);
  const repo = await checkUrl('https://github.com/hackclub/hackclub/tree/main', 'repo');
  assert.equal(repo.ok, true);
  const gitlab = await checkUrl('https://gitlab.com/gitlab-org/gitlab', 'repo');
  assert.equal(gitlab.ok, true);
  const notRepo = await checkUrl('https://example.com/', 'repo');
  assert.equal(notRepo.ok, false);
  assert.match(notRepo.error, /git repository/);
});

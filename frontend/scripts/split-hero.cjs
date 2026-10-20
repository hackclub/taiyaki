// Splits static/taiyaki-hero.webp into sky / ground (grass+people) / logo layers,
// and builds mirror-repeat tiles of the clean sky + ground for wide screens.
// Usage (from frontend/, with sharp installed): node scripts/split-hero.cjs [outDir] [debugDir]
const path = require('path');
const ROOT = path.join(__dirname, '..');
const sharp = require('sharp');
const OUT = process.argv[2] || ROOT + '/static/hero';
const DEBUG = process.argv[3];
const fs = require('fs');
fs.mkdirSync(OUT, { recursive: true });

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

(async () => {
  const { data, info } = await sharp(ROOT + '/static/taiyaki-hero.webp').raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, N = W * H;
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  for (let i = 0; i < N; i++) { R[i] = data[i * 3]; G[i] = data[i * 3 + 1]; B[i] = data[i * 3 + 2]; }
  const img = [R, G, B];

  // ---------- helpers ----------
  function dilate(mask, r) {
    // separable max filter on a 0/1 Uint8 mask
    const tmp = new Uint8Array(N), out = new Uint8Array(N);
    for (let y = 0; y < H; y++) {
      let last = -1e9;
      for (let x = 0; x < W; x++) { if (mask[y * W + x]) last = x; if (x - last <= r) tmp[y * W + x] = 1; }
      last = 1e9;
      for (let x = W - 1; x >= 0; x--) { if (mask[y * W + x]) last = x; if (last - x <= r) tmp[y * W + x] = 1; }
    }
    for (let x = 0; x < W; x++) {
      let last = -1e9;
      for (let y = 0; y < H; y++) { if (tmp[y * W + x]) last = y; if (y - last <= r) out[y * W + x] = 1; }
      last = 1e9;
      for (let y = H - 1; y >= 0; y--) { if (tmp[y * W + x]) last = y; if (last - y <= r) out[y * W + x] = 1; }
    }
    return out;
  }

  // push-pull hole filling: known = 1 where pixel is valid
  function pushPull(chans, known, w, h) {
    const levels = [{ c: chans.map((c) => Float32Array.from(c)), k: Float32Array.from(known, (v) => (v ? 1 : 0)), w, h }];
    while (levels[levels.length - 1].w > 1 || levels[levels.length - 1].h > 1) {
      const p = levels[levels.length - 1];
      const nw = Math.max(1, Math.ceil(p.w / 2)), nh = Math.max(1, Math.ceil(p.h / 2));
      const c = p.c.map(() => new Float32Array(nw * nh)), k = new Float32Array(nw * nh);
      for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
        let ks = 0; const cs = [0, 0, 0, 0].slice(0, p.c.length);
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          const sx = x * 2 + dx, sy = y * 2 + dy;
          if (sx >= p.w || sy >= p.h) continue;
          const j = sy * p.w + sx, kk = p.k[j];
          ks += kk; for (let ch = 0; ch < cs.length; ch++) cs[ch] += p.c[ch][j] * kk;
        }
        const j = y * nw + x;
        for (let ch = 0; ch < cs.length; ch++) c[ch][j] = ks > 0 ? cs[ch] / ks : 0;
        k[j] = Math.min(1, ks);
      }
      levels.push({ c, k, w: nw, h: nh });
    }
    for (let L = levels.length - 2; L >= 0; L--) {
      const p = levels[L], q = levels[L + 1];
      for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
        const j = y * p.w + x, kk = p.k[j];
        if (kk >= 1) continue;
        // bilinear sample of coarser level
        const fx = Math.min(q.w - 1, Math.max(0, (x + 0.5) / 2 - 0.5)), fy = Math.min(q.h - 1, Math.max(0, (y + 0.5) / 2 - 0.5));
        const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(q.w - 1, x0 + 1), y1 = Math.min(q.h - 1, y0 + 1);
        const ax = fx - x0, ay = fy - y0;
        for (let ch = 0; ch < p.c.length; ch++) {
          const qc = q.c[ch];
          const v = (qc[y0 * q.w + x0] * (1 - ax) + qc[y0 * q.w + x1] * ax) * (1 - ay) + (qc[y1 * q.w + x0] * (1 - ax) + qc[y1 * q.w + x1] * ax) * ay;
          p.c[ch][j] = p.c[ch][j] * kk + v * (1 - kk);
        }
        p.k[j] = 1;
      }
    }
    return levels[0].c;
  }

  // ---------- grass alpha ----------
  const Ag = new Float32Array(N);
  for (let y = 1300; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    const gr = G[i] - Math.max(R[i], B[i]);
    Ag[i] = clamp01((gr - 3) / (22 - 3));
  }
  // solid below the horizon (fills flowers, people's legs, etc.)
  for (let x = 0; x < W; x++) {
    let run = 0, h = H;
    for (let y = 1300; y < H; y++) {
      run = Ag[y * W + x] > 0.6 ? run + 1 : 0;
      if (run >= 24) { h = y - 23; break; }
    }
    for (let y = h + 30; y < H; y++) Ag[y * W + x] = 1;
    for (let y = h; y < h + 30 && y < H; y++) Ag[y * W + x] = Math.max(Ag[y * W + x], (y - h) / 30);
  }

  // ---------- people alpha ----------
  const PX0 = 1940, PX1 = 2320, PY0 = 1330, PY1 = 1640;
  const pre = new Uint8Array(N);
  for (let y = PY0; y < PY1; y++) for (let x = PX0; x < PX1; x++) {
    const i = y * W + x;
    const lum = 0.3 * R[i] + 0.59 * G[i] + 0.11 * B[i];
    if (Ag[i] < 0.3 && (lum < 228 || R[i] - B[i] > 8)) pre[i] = 1;
  }
  // also exclude anything that's not plain sky/cloud from the background estimate
  const pdil = dilate(pre, 8);
  let known = new Uint8Array(N);
  for (let i = 0; i < N; i++) known[i] = !pdil[i] && Ag[i] < 0.01 ? 1 : 0;
  // logo pre-mask
  const LX0 = 180, LX1 = 1650, LY0 = 570, LY1 = 1460;
  const LOGO = [225, 183, 120];
  const lpre = new Uint8Array(N);
  for (let y = LY0; y < LY1; y++) for (let x = LX0; x < LX1; x++) {
    const i = y * W + x;
    if (R[i] - B[i] > 12) lpre[i] = 1;
  }
  const ldil = dilate(lpre, 6);
  // birds pre-mask
  const BX0 = 1990, BX1 = 2510, BY0 = 150, BY1 = 440;
  const bpre = new Uint8Array(N);
  for (let y = BY0; y < BY1; y++) for (let x = BX0; x < BX1; x++) {
    const i = y * W + x;
    if (R[i] < 75) bpre[i] = 1;
  }
  const bdil = dilate(bpre, 6);
  for (let i = 0; i < N; i++) if (ldil[i]) known[i] = 0;

  // background (sky) estimate everywhere grass/people/logo sit — birds stay
  const skyFill = pushPull(img, known, W, H);

  const Ap = new Float32Array(N);
  for (let y = PY0; y < PY1; y++) for (let x = PX0; x < PX1; x++) {
    const i = y * W + x;
    if (!pdil[i]) continue;
    const d = Math.max(Math.abs(R[i] - skyFill[0][i]), Math.abs(G[i] - skyFill[1][i]), Math.abs(B[i] - skyFill[2][i]));
    Ap[i] = clamp01((d - 10) / (30 - 10));
  }

  // logo alpha by projecting onto (logo colour - background)
  const Al = new Float32Array(N);
  for (let y = LY0; y < LY1; y++) for (let x = LX0; x < LX1; x++) {
    const i = y * W + x;
    if (!ldil[i]) continue;
    const br = skyFill[0][i], bg = skyFill[1][i], bb = skyFill[2][i];
    const fr = LOGO[0] - br, fg = LOGO[1] - bg, fb = LOGO[2] - bb;
    const a = ((R[i] - br) * fr + (G[i] - bg) * fg + (B[i] - bb) * fb) / (fr * fr + fg * fg + fb * fb);
    Al[i] = clamp01((a - 0.04) / 0.92);
  }

  // ---------- sky layer ----------
  const sky = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i++) {
    const keep = known[i];
    for (let c = 0; c < 3; c++) sky[c][i] = keep ? img[c][i] : skyFill[c][i];
  }
  // paint out the sliver of blue sky at the far-left edge near the horizon (mirrors badly)
  const edge = new Uint8Array(N);
  for (let y = 1380; y < 1720; y++) for (let x = 0; x < 120; x++) {
    const i = y * W + x;
    if (sky[2][i] - sky[0][i] > 10) edge[i] = 1;
  }
  const edil = dilate(edge, 14);
  {
    const k = Uint8Array.from(edil, (v) => (v ? 0 : 1));
    const f = pushPull(sky, k, W, H);
    for (let i = 0; i < N; i++) if (edil[i]) for (let c = 0; c < 3; c++) sky[c][i] = f[c][i];
  }
  // clean sky (no birds) for the side tiles
  const known2 = Uint8Array.from(known, (v, i) => (v && !bdil[i] && !edil[i] ? 1 : 0));
  const skyClean = pushPull(sky, known2, W, H);
  for (let i = 0; i < N; i++) if (known2[i]) for (let c = 0; c < 3; c++) skyClean[c][i] = sky[c][i];

  // ---------- ground layer (grass + people), un-premultiplied against the sky fill ----------
  const Af = new Float32Array(N);
  const ground = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i++) {
    const a = Math.max(Ag[i], Ap[i]);
    Af[i] = a;
    for (let c = 0; c < 3; c++) ground[c][i] = a > 0.004 ? (img[c][i] - (1 - a) * sky[c][i]) / a : sky[c][i];
  }
  // clean ground (people swapped for grass copied from the left)
  const groundClean = ground.map((c) => Float32Array.from(c));
  const AfClean = Float32Array.from(Ag);
  {
    const SHIFT = 400, X0 = PX0 - 20, X1 = PX1 + 20, F = 40;
    for (let y = PY0; y < 1720; y++) for (let x = X0; x < X1; x++) {
      const t = Math.min(1, (x - X0) / F, (X1 - x) / F);
      const i = y * W + x, j = y * W + x - SHIFT;
      AfClean[i] = Ag[i] * (1 - t) + Ag[j] * t;
      for (let c = 0; c < 3; c++) groundClean[c][i] = ground[c][i] * (1 - t) + ground[c][j] * t;
    }
  }

  // ---------- logo layer ----------
  // tight bbox
  let lx0 = W, lx1 = 0, ly0 = H, ly1 = 0;
  for (let y = LY0; y < LY1; y++) for (let x = LX0; x < LX1; x++) if (Al[y * W + x] > 0.02) {
    lx0 = Math.min(lx0, x); lx1 = Math.max(lx1, x); ly0 = Math.min(ly0, y); ly1 = Math.max(ly1, y);
  }
  lx0 -= 4; ly0 -= 4; lx1 += 5; ly1 += 5;
  const lw = lx1 - lx0, lh = ly1 - ly0;

  // ---------- write ----------
  const toRGB = (ch, w, h, x0 = 0, flip = false) => {
    const buf = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = flip ? W - 1 - x : x + x0, i = y * W + sx, o = (y * w + x) * 3;
      for (let c = 0; c < 3; c++) buf[o + c] = Math.round(Math.max(0, Math.min(255, ch[c][i])));
    }
    return buf;
  };
  const toRGBA = (ch, a, w, h, x0 = 0, y0 = 0, flip = false, constColor = null) => {
    const buf = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = flip ? W - 1 - x : x + x0, i = (y + y0) * W + sx, o = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) buf[o + c] = Math.round(Math.max(0, Math.min(255, constColor ? constColor[c] : ch[c][i])));
      buf[o + 3] = Math.round(a[i] * 255);
    }
    return buf;
  };
  const webp = { quality: 82, effort: 6 };
  const raw3 = (w, h) => ({ raw: { width: w, height: h, channels: 3 } });
  const raw4 = (w, h) => ({ raw: { width: w, height: h, channels: 4 } });

  await sharp(toRGB(sky, W, H), raw3(W, H)).webp(webp).toFile(OUT + '/sky.webp');
  await sharp(toRGBA(ground, Af, W, H), raw4(W, H)).webp({ ...webp, alphaQuality: 90 }).toFile(OUT + '/ground.webp');
  await sharp(toRGBA(null, Al, lw, lh, lx0, ly0, false, LOGO), raw4(lw, lh)).webp({ ...webp, alphaQuality: 95, quality: 90 }).toFile(OUT + '/logo.webp');

  // tiles: [mirrored clean, clean] so repeat-x == mirrored repeat of the clean plate
  const mkTile = async (left, right, ch4) => {
    const C = ch4 ? 4 : 3;
    const buf = Buffer.alloc(2 * W * H * C);
    for (let y = 0; y < H; y++) {
      left.copy(buf, (y * 2 * W) * C, y * W * C, (y + 1) * W * C);
      right.copy(buf, (y * 2 * W + W) * C, y * W * C, (y + 1) * W * C);
    }
    return sharp(buf, { raw: { width: 2 * W, height: H, channels: C } });
  };
  await (await mkTile(toRGB(skyClean, W, H, 0, true), toRGB(skyClean, W, H), false)).webp(webp).toFile(OUT + '/sky-tile.webp');
  await (await mkTile(toRGBA(groundClean, AfClean, W, H, 0, 0, true), toRGBA(groundClean, AfClean, W, H), true)).webp({ ...webp, alphaQuality: 90 }).toFile(OUT + '/ground-tile.webp');

  console.log(JSON.stringify({ W, H, logo: { x: lx0, y: ly0, w: lw, h: lh } }));
  if (DEBUG) {
    const comp = Buffer.alloc(N * 3);
    for (let i = 0; i < N; i++) {
      const al = Al[i], af = Af[i];
      for (let c = 0; c < 3; c++) {
        let v = sky[c][i];
        v = v * (1 - al) + LOGO[c] * al;
        v = v * (1 - af) + ground[c][i] * af;
        comp[i * 3 + c] = Math.max(0, Math.min(255, Math.round(v)));
      }
    }
    await sharp(comp, raw3(W, H)).png().toFile(DEBUG + '/recomposite.png');
    let maxd = 0, sumd = 0;
    for (let i = 0; i < N * 3; i++) { const d = Math.abs(comp[i] - data[i]); sumd += d; if (d > maxd) maxd = d; }
    console.log('recomposite max diff', maxd, 'mean', (sumd / N / 3).toFixed(3));
  }
})();

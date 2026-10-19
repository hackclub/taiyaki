// Paints the hand-drawn UI (greeting, question of the day, nav) out of the
// platform mockup so the page can render it as real text on top.
// Usage: node scripts/clean-platform.js [debugDir]
const path = require('path');
const fs = require('fs');
const sharp = require('sharp');
const ROOT = path.join(__dirname, '..');
const SRC = ROOT + '/public/taiyaki-platform.webp';
const OUT = ROOT + '/public/platform/bg.webp';
const DEBUG = process.argv[2];

// boxes in source px: which strokes to remove in each
const BOXES = [
  { x0: 40, y0: 110, x1: 650, y1: 310, dark: 22 },            // "hi NAME! :)"
  { x0: 30, y0: 560, x1: 740, y1: 705, light: 8, dark: 8 }, // "question of the day?" + underline
  { x0: 10, y0: 775, x1: 320, y1: 1045, dark: 8 },           // nav + number box
];

(async () => {
  const img = sharp(SRC).removeAlpha();
  const { data, info } = await img.clone().raw().toBuffer({ resolveWithObject: true });
  const blur = await img.clone().blur(14).raw().toBuffer();
  const W = info.width, H = info.height, N = W * H;
  const lum = (buf, i) => 0.299 * buf[i * 3] + 0.587 * buf[i * 3 + 1] + 0.114 * buf[i * 3 + 2];

  // 1. mask strokes that stand out from the local (blurred) background
  let mask = new Uint8Array(N);
  for (const b of BOXES) {
    for (let y = b.y0; y < b.y1; y++) for (let x = b.x0; x < b.x1; x++) {
      const i = y * W + x, d = lum(data, i) - lum(blur, i);
      if ((b.dark && d < -b.dark) || (b.light && d > b.light)) mask[i] = 1;
    }
  }

  // 2. grow it so anti-aliased stroke edges go too
  for (let pass = 0; pass < 5; pass++) {
    const next = mask.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!mask[i] && (mask[i - 1] || mask[i + 1] || mask[i - W] || mask[i + W])) next[i] = 1;
    }
    mask = next;
  }
  if (DEBUG) {
    fs.mkdirSync(DEBUG, { recursive: true });
    await sharp(Buffer.from(mask.map((m) => m * 255)), { raw: { width: W, height: H, channels: 1 } })
      .png().toFile(DEBUG + '/platform-mask.png');
  }

  // 3. onion-peel fill: each masked pixel takes the average of its known neighbours
  const out = Float32Array.from(data);
  const hole = mask.slice();
  let left = hole.reduce((a, v) => a + v, 0);
  while (left > 0) {
    const filled = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const i = y * W + x;
      if (!hole[i]) continue;
      let r = 0, g = 0, bl = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const j = i + dy * W + dx;
        if (hole[j]) continue;
        r += out[j * 3]; g += out[j * 3 + 1]; bl += out[j * 3 + 2]; n++;
      }
      if (n) filled.push([i, r / n, g / n, bl / n]);
    }
    if (!filled.length) break;
    for (const [i, r, g, bl] of filled) { out[i * 3] = r; out[i * 3 + 1] = g; out[i * 3 + 2] = bl; hole[i] = 0; }
    left -= filled.length;
  }

  // 4. smooth the fill so it doesn't streak, then add a little grain to match the paint
  for (let it = 0; it < 40; it++) {
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (!mask[i]) continue;
      for (let c = 0; c < 3; c++) {
        out[i * 3 + c] = (out[(i - 1) * 3 + c] + out[(i + 1) * 3 + c] + out[(i - W) * 3 + c] + out[(i + W) * 3 + c]) / 4;
      }
    }
  }
  for (let i = 0; i < N; i++) {
    if (!mask[i]) continue;
    const n = (Math.random() - 0.5) * 3;
    for (let c = 0; c < 3; c++) out[i * 3 + c] += n;
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  await sharp(Buffer.from(Uint8Array.from(out, (v) => Math.max(0, Math.min(255, Math.round(v))))), {
    raw: { width: W, height: H, channels: 3 },
  }).webp({ quality: 88 }).toFile(OUT);
  console.log('wrote', path.relative(ROOT, OUT));
})();

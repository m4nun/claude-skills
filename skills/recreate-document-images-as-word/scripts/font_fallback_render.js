// Synthetic ballpoint handwriting renderer: per-glyph jitter + ink texture, output transparent RGBA page layers.
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const path = require('path');
const FD = path.join(__dirname, '..', 'tools', 'hwfonts');
for (const f of ['Kalam-Regular', 'Kalam-Light', 'PatrickHand-Regular', 'GochiHand-Regular', 'ArchitectsDaughter-Regular', 'JustAnotherHand-Regular']) GlobalFonts.registerFromPath(path.join(FD, f + '.ttf'), f);
const PEN = [24, 42, 132];

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function noiseField(w, h, cell, r) { const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, g = new Float32Array(gw * gh).map(() => r() * 2 - 1), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const gy = y / cell, iy = gy | 0, fy = gy - iy, sy = fy * fy * (3 - 2 * fy); for (let x = 0; x < w; x++) { const gx = x / cell, ix = gx | 0, fx = gx - ix, sx = fx * fx * (3 - 2 * fx);
    o[y * w + x] = (g[iy * gw + ix] * (1 - sx) + g[iy * gw + ix + 1] * sx) * (1 - sy) + (g[(iy + 1) * gw + ix] * (1 - sx) + g[(iy + 1) * gw + ix + 1] * sx) * sy; } } return o; }

// items: [{x: mm start, xMax: mm end, y: mm underline, text}], opts: {font, capMm, S(px/mm), W,H mm}
function render(items, opts = {}) {
  const S = opts.S || 15, Wmm = opts.W || 210, Hmm = opts.H || 297, font = opts.font || 'Kalam-Regular', cap = opts.capMm || 3.6;
  const W = Math.round(Wmm * S), H = Math.round(Hmm * S), cv = createCanvas(W, H), ctx = cv.getContext('2d'), r = rng(opts.seed || 1234);
  const emPx = cap / 0.68 * S; // cap height ≈ 0.68 em for these fonts
  ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
  const slantBase = (opts.slant || -0.04);
  for (const it of items) {
    let size = emPx * (0.96 + 0.08 * r()); ctx.font = `${size}px "${font}"`;
    const avail = (it.xMax - it.x) * S - 1.5 * S; let wTot = ctx.measureText(it.text).width * 1.04;
    if (wTot > avail) { size *= Math.max(0.62, avail / wTot); ctx.font = `${size}px "${font}"`; wTot = ctx.measureText(it.text).width * 1.04; }
    let x = it.x * S + (1.0 + 2.5 * r()) * S; const y0 = (it.y - 0.75 - 0.5 * r()) * S, drift = (r() - 0.5) * 1.4 * S, wob = r() * 6.28;
    for (const ch of it.text) {
      const adv = ctx.measureText(ch).width;
      if (ch !== ' ') {
        const t = (x - it.x * S) / Math.max(1, wTot), by = y0 + drift * t + Math.sin(wob + t * 5) * 0.25 * S + (r() - 0.5) * 0.35 * S;
        ctx.save(); ctx.translate(x, by); ctx.rotate((r() - 0.5) * 0.07); ctx.transform(1, 0, slantBase + (r() - 0.5) * 0.06, 1, 0, 0);
        const sc = 0.95 + 0.1 * r(); ctx.scale(sc, 0.94 + 0.12 * r()); ctx.fillText(ch, 0, 0); ctx.restore();
      }
      x += adv * (ch === ' ' ? 1.1 + 0.5 * r() : 1.0 + 0.09 * (r() - 0.3));
    }
  }
  // ink texture
  const img = ctx.getImageData(0, 0, W, H), d = img.data, r2 = rng((opts.seed || 1234) + 7);
  const fine = noiseField(W, H, 2.2, r2), mid = noiseField(W, H, 9, r2), coarse = noiseField(W, H, 70, r2);
  for (let i = 0; i < W * H; i++) { const a0 = d[4 * i + 3] / 255; if (a0 <= 0) continue;
    let a = a0 * (0.8 + 0.22 * fine[i] + 0.12 * mid[i] + 0.1 * coarse[i]); if (a0 < 0.6) a *= 0.75 + 0.5 * r2(); a = Math.min(1, Math.max(0, a));
    const dk = 0.85 + 0.15 * coarse[i]; d[4 * i] = PEN[0] * dk; d[4 * i + 1] = PEN[1] * dk; d[4 * i + 2] = PEN[2] * (0.9 + 0.1 * dk); d[4 * i + 3] = Math.round(255 * a); }
  ctx.putImageData(img, 0, 0);
  return cv;
}
module.exports = { render };

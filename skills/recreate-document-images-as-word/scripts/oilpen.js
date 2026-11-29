// Render model pen trajectories ([penUp, dx, dy] offsets) as an oil-based ballpoint: speed-dependent width/darkness,
// pressure drift, start blobs, end flicks, ink pooling and skips. Draws onto a transparent canvas.
const { createCanvas } = require('@napi-rs/canvas');
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// stroke list in mm (y down) from offsets; scale = mm per model unit
function toStrokes(pts, scale) { const S = []; let cur = [];
  for (const [up, x, y] of pts) { cur.push([x * scale, -y * scale]); if (up > 0.5) { if (cur.length) S.push(cur); cur = []; } }
  if (cur.length) S.push(cur); return S; }
function bounds(S) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const s of S) for (const [x, y] of s) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, x1, y0, y1 }; }
function baseline(S) { // robust baseline: fit line through per-stroke lowest points (ignoring deep descenders)
  const pts = S.filter((s) => s.length > 3).map((s) => s.reduce((a, b) => (b[1] > a[1] ? b : a)));
  const ys = pts.map((p) => p[1]).sort((a, b) => a - b), med = ys[Math.floor(ys.length * 0.5)] ?? 0, mad = ys.length ? ys.map((v) => Math.abs(v - med)).sort((a, b) => a - b)[Math.floor(ys.length / 2)] : 1;
  const P = pts.filter((p) => p[1] < med + 1.5 * mad + 0.3); if (P.length < 3) return { a: med, b: 0 };
  const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let sxx = 0, sxy = 0; for (const [x, y] of P) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); }
  const b = sxx > 0 ? sxy / sxx : 0; return { a: my - b * mx, b }; }

// draw one line of handwriting. ctx in px; S px/mm; place = {x, y(baseline mm), xMax}
function drawLine(ctx, S, off, place, opt, r) {
  let st = toStrokes(off, opt.scale);
  // de-skew 75% of the model's baseline drift, keep some for realism
  const bl = baseline(st); st = st.map((s) => s.map(([x, y]) => [x, y - 0.75 * bl.b * x]));
  let bb = bounds(st), base = bl.a; const width = bb.x1 - bb.x0, avail = place.xMax - place.x - 1.2;
  let k = 1; if (width > avail) k = Math.max(0.66, avail / width);
  const x0 = place.x + 0.8 + 1.8 * r(), y0 = place.y - (opt.lift + 0.4 * r());
  const P = st.map((s) => s.map(([x, y]) => [x0 + (x - bb.x0) * k, y0 + (y - base) * k]));
  const press0 = 0.92 + 0.12 * r();
  for (const s of P) drawStroke(ctx, S, s, opt, r, press0);
}
function drawStroke(ctx, S, pts, opt, r, press0) {
  if (pts.length === 1) pts = [pts[0], [pts[0][0] + 0.05, pts[0][1] + 0.05]];
  // densify with Catmull-Rom
  const D = []; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)], seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), n = Math.max(1, Math.ceil(seg * S / 0.6));
    for (let j = 0; j < n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t; D.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
      0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3), seg / n * (1 / Math.max(1e-3, seg)) * seg]); } }
  D.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
  // speed proxy: model point spacing (sparser = faster). Map original spacing onto dense points.
  const sp = []; for (let i = 0; i < pts.length - 1; i++) sp.push(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])); const msp = sp.slice().sort((a, b) => a - b)[Math.floor(sp.length / 2)] || 0.2;
  const L = D.length; let phase = r() * 100, skip = 0;
  for (let i = 0; i < L; i++) {
    const oi = Math.min(sp.length - 1, Math.floor(i / L * sp.length)), speed = sp.length ? sp[Math.max(0, oi)] / msp : 1;
    const slow = Math.max(0, Math.min(1, 1.3 - 0.55 * speed));
    const pressure = press0 * (0.9 + 0.08 * Math.sin(phase + i * 0.045) + 0.04 * Math.sin(phase * 1.7 + i * 0.13));
    const tEnd = Math.min(i, L - 1 - i) / 6, taper = Math.min(1, 0.55 + 0.45 * Math.min(1, tEnd));
    let w = opt.width * pressure * (0.9 + 0.16 * slow) * taper;
    let a = (0.84 + 0.14 * slow) * pressure;
    if (skip > 0) { skip--; a *= 0.35; w *= 0.7; } else if (speed > 1.6 && r() < 0.004) skip = 6 + (r() * 10 | 0);
    const [x, y] = D[i];
    ctx.globalAlpha = Math.max(0, Math.min(1, a)); ctx.beginPath(); ctx.arc(x * S, y * S, Math.max(0.6, w * S / 2), 0, 6.2832); ctx.fill();
  }
  // oil-ink blob at pen-down (frequent) and small pooling dot at pen-up (sometimes)
  const [sx, sy] = D[0], [ex, ey] = D[L - 1];
  if (r() < 0.12) { ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.ellipse(sx * S, sy * S, opt.width * S * (0.6 + 0.2 * r()), opt.width * S * (0.55 + 0.15 * r()), r() * 3, 0, 6.2832); ctx.fill(); }
  if (r() < 0.05) { ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(ex * S, ey * S, opt.width * S * (0.55 + 0.1 * r()), 0, 6.2832); ctx.fill(); }
  ctx.globalAlpha = 1;
}
// final colour + oil-ink texture on the alpha mask
function inkify(cv, seed, color = [34, 44, 86]) {
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, img = ctx.getImageData(0, 0, W, H), d = img.data, r = rng(seed);
  for (let i = 0; i < W * H; i++) { const a = d[4 * i + 3]; if (!a) continue; const al = a / 255;
    // denser ink -> darker/more saturated (oil pooling), thin -> lighter; slight grain
    const g = 0.94 + 0.12 * r(), dens = Math.min(1, al * 1.1);
    d[4 * i] = color[0] * (1.25 - 0.45 * dens) * g; d[4 * i + 1] = color[1] * (1.3 - 0.5 * dens) * g; d[4 * i + 2] = Math.min(255, color[2] * (1.12 - 0.2 * dens) * g);
    d[4 * i + 3] = Math.round(255 * Math.min(1, al * (0.93 + 0.1 * r()))); }
  ctx.putImageData(img, 0, 0);
}
// keep only words written while attention was on the real text
function selectPoints(rec) { const P = rec.pts, lead = rec.lead, last = rec.last;
  const strokes = []; let cur = []; for (const p of P) { cur.push(p); if (p[0] > 0.5) { strokes.push(cur); cur = []; } } if (cur.length) strokes.push(cur);
  const ys = P.map((p) => -p[2]).sort((a, b) => a - b), h = (ys[Math.floor(ys.length * 0.9)] - ys[Math.floor(ys.length * 0.1)]) || 1;
  const words = []; let w = null;
  for (const s of strokes) { const x0 = Math.min(...s.map((p) => p[1])), x1 = Math.max(...s.map((p) => p[1]));
    if (!w || x0 > w.x1 + 0.38 * h) { w = { s: [], x1 }; words.push(w); } w.s.push(s); w.x1 = Math.max(w.x1, x1); }
  const keep = words.filter((w) => { const a = w.s.flat().map((p) => p[3]); const pre = a.filter((v) => v < lead).length / a.length, post = a.filter((v) => v > last).length / a.length; return pre <= 0.5 && post <= 0.5; });
  const out = []; for (const w of keep) for (const s of w.s) for (let i = 0; i < s.length; i++) out.push([i === s.length - 1 ? 1 : 0, s[i][1], s[i][2]]);
  return out; }
module.exports = { selectPoints,  createCanvas, drawLine, inkify, rng, toStrokes, bounds };

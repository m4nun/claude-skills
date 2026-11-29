// Find paper quad in each upright page photo, refine edges at full res, rectify to A4 at 10 px/mm.
const fs = require('fs'), path = require('path'), { PNG } = require('pngjs');
const NAMES = ['154337','154347','154358','154414','154423','154432','154440','154453','154501','154515','154521','154532','154538','154549'];
const PXMM = 10, PAD = 80, OW = 2100 + 2 * PAD, OH = 2970 + 2 * PAD;
fs.mkdirSync(path.join(__dirname, 'rect'), { recursive: true });
const only = process.argv[2] ? process.argv[2].split(',') : NAMES;
const out = fs.existsSync('rect/quads.json') ? JSON.parse(fs.readFileSync('rect/quads.json', 'utf8')) : {};

function gray(p) { const g = new Float32Array(p.width * p.height); for (let i = 0; i < g.length; i++) g[i] = (p.data[4 * i] + p.data[4 * i + 1] + p.data[4 * i + 2]) / 3; return g; }
function solveH(src, dst) { const A = [], b = []; for (let i = 0; i < 4; i++) { const [u, v] = src[i], [X, Y] = dst[i];
  A.push([u, v, 1, 0, 0, 0, -u * X, -v * X]); b.push(X); A.push([0, 0, 0, u, v, 1, -u * Y, -v * Y]); b.push(Y); }
  for (let i = 0; i < 8; i++) { let p = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < 8; r++) { if (r === i) continue; const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } }
  return b.map((v, i) => v / A[i][i]); }
const ap = (h, u, v) => { const w = h[6] * u + h[7] * v + 1; return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w]; };
function lineFit(pts) { // total least squares, iterative trimming
  let P = pts.slice();
  for (let it = 0; it < 4; it++) { const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n;
    let sxx = 0, syy = 0, sxy = 0; for (const [x, y] of P) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
    const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
    const res = P.map(([x, y]) => Math.abs(-(x - mx) * dy + (y - my) * dx)); const s = res.slice().sort((a, b) => a - b), cut = Math.max(2, s[Math.floor(s.length * 0.7)] * 1.5);
    const L = { mx, my, dx, dy }; if (it === 3) return L; P = P.filter((_, i) => res[i] <= cut); }
}
const inter = (a, b) => { const det = a.dx * b.dy - a.dy * b.dx, t = ((b.mx - a.mx) * b.dy - (b.my - a.my) * b.dx) / det; return [a.mx + t * a.dx, a.my + t * a.dy]; };

for (const n of only) {
  const p = PNG.sync.read(fs.readFileSync(path.join(__dirname, '..', 'pages', `20261128_${n}.png`))), W = p.width, H = p.height, g = gray(p);
  // downscale x8, otsu
  const s = 8, w = Math.floor(W / s), h = Math.floor(H / s), d = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0; for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) t += g[(y * s + j) * W + x * s + i]; d[y * w + x] = t / s / s; }
  const hist = new Array(256).fill(0); d.forEach((v) => hist[Math.min(255, v | 0)]++); let best = 0, thr = 128, tot = d.length, sum = hist.reduce((a, c, i) => a + c * i, 0), wB = 0, sB = 0;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB || wB === tot) continue; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / (tot - wB), v = wB * (tot - wB) * (mB - mF) ** 2; if (v > best) { best = v; thr = t; } }
  // largest bright component
  const lab = new Int32Array(w * h).fill(-1); let bestC = -1, bestN = 0;
  for (let i = 0; i < w * h; i++) { if (lab[i] >= 0 || d[i] < thr) continue; const st = [i]; lab[i] = i; let cnt = 0;
    while (st.length) { const k = st.pop(); cnt++; const x = k % w, y = (k / w) | 0; for (const [xx, yy] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue; const q = yy * w + xx; if (lab[q] < 0 && d[q] >= thr) { lab[q] = i; st.push(q); } } }
    if (cnt > bestN) { bestN = cnt; bestC = i; } }
  // rough edges: per row leftmost/rightmost, per column top/bottom of component (use middle 15-85%)
  const pts = { L: [], R: [], T: [], B: [] };
  let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < w * h; i++) if (lab[i] === bestC) { const x = i % w, y = (i / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  for (let y = Math.round(y0 + 0.12 * (y1 - y0)); y < y0 + 0.92 * (y1 - y0); y++) { const f = (y - y0) / (y1 - y0); let a = -1, b = -1; for (let x = 0; x < w; x++) if (lab[y * w + x] === bestC) { if (a < 0) a = x; b = x; } if (a >= 0) { if (f > 0.2) pts.L.push([a, y]); if (f > 0.4) pts.R.push([b, y]); } }
  for (let x = Math.round(x0 + 0.08 * (x1 - x0)); x < x0 + 0.92 * (x1 - x0); x++) { const f = (x - x0) / (x1 - x0); let a = -1, b = -1; for (let y = 0; y < h; y++) if (lab[y * w + x] === bestC) { if (a < 0) a = y; b = y; } if (a >= 0) { if (f > 0.15 && f < 0.6) pts.T.push([x, a]); if (f > 0.1) pts.B.push([x, b]); } }
  // refine at full res: along normal, strongest dark->bright step (inward) near rough point
  const refine = (arr, side) => arr.filter((_, i) => i % 3 === 0).map(([x, y]) => {
    const X = x * s + s / 2, Y = y * s + s / 2; let bestS = -1e9, bp = null;
    for (let t = -24; t <= 24; t++) { let a, b2; // a = outside sample, b2 = inside sample
      if (side === 'L') { a = [X + t - 3, Y]; b2 = [X + t + 3, Y]; } else if (side === 'R') { a = [X + t + 3, Y]; b2 = [X + t - 3, Y]; }
      else if (side === 'T') { a = [X, Y + t - 3]; b2 = [X, Y + t + 3]; } else { a = [X, Y + t + 3]; b2 = [X, Y + t - 3]; }
      if (a[0] < 0 || a[1] < 0 || a[0] >= W || a[1] >= H || b2[0] < 0 || b2[1] < 0 || b2[0] >= W || b2[1] >= H) continue;
      const v = g[(b2[1] | 0) * W + (b2[0] | 0)] - g[(a[1] | 0) * W + (a[0] | 0)]; if (v > bestS) { bestS = v; bp = side === 'L' || side === 'R' ? [X + t, Y] : [X, Y + t]; } }
    return bp; }).filter(Boolean);
  const Ls = {}; for (const k of ['L', 'R', 'T', 'B']) Ls[k] = lineFit(refine(pts[k], k));
  const q = [inter(Ls.T, Ls.L), inter(Ls.T, Ls.R), inter(Ls.B, Ls.R), inter(Ls.B, Ls.L)];
  out[n] = q.map((c) => c.map((v) => +v.toFixed(1)));
  // rectify
  const Hm = solveH([[PAD, PAD], [OW - PAD, PAD], [OW - PAD, OH - PAD], [PAD, OH - PAD]], q), o = new PNG({ width: OW, height: OH });
  for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) { const [X, Y] = ap(Hm, x + 0.5, y + 0.5), ix = X | 0, iy = Y | 0, j = (y * OW + x) * 4;
    let v = 0; if (ix >= 0 && iy >= 0 && ix < W - 1 && iy < H - 1) { const fx = X - ix, fy = Y - iy, k = iy * W + ix; v = g[k] * (1 - fx) * (1 - fy) + g[k + 1] * fx * (1 - fy) + g[k + W] * (1 - fx) * fy + g[k + W + 1] * fx * fy; }
    o.data[j] = o.data[j + 1] = o.data[j + 2] = v; o.data[j + 3] = 255; }
  fs.writeFileSync(path.join(__dirname, 'rect', n + '.png'), PNG.sync.write(o));
  console.log(n, 'thr', thr, JSON.stringify(out[n]));
}
fs.writeFileSync(path.join(__dirname, 'rect', 'quads.json'), JSON.stringify(out, null, 1));

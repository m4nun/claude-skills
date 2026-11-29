// Extract the six printed pictures from the user's close-up photos, flatten them, and clean them to print greyscale.
const fs = require('fs'), path = require('path');
const jpeg = require('jpeg-js'), { PNG } = require('pngjs');
const SRC = path.join(__dirname, '..', 'pics_in');
const OUT = path.join(__dirname, 'ph');
const DBG = path.join(__dirname, 'dbg'); fs.mkdirSync(DBG, { recursive: true });
const spec = JSON.parse(fs.readFileSync(path.join(__dirname, 'figure-spec.json'), 'utf8'));
const pic = Object.fromEntries(spec.idioms.pictures.map((p) => [p.id, p]));
const PXMM = 16; // output resolution: 16 px/mm ≈ 406 dpi

const cache = {};
function load(n) {
  if (cache[n]) return cache[n];
  const j = jpeg.decode(fs.readFileSync(path.join(SRC, n + '.jpg')), { useTArray: true, maxMemoryUsageInMB: 1024 });
  const g = new Float32Array(j.width * j.height);
  for (let i = 0; i < g.length; i++) g[i] = 0.299 * j.data[4 * i] + 0.587 * j.data[4 * i + 1] + 0.114 * j.data[4 * i + 2];
  return (cache[n] = { w: j.width, h: j.height, g });
}
function boxBlur(im, r) {
  const { w, h, g } = im, t = new Float32Array(w * h), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += g[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) { t[y * w + x] = s / (2 * r + 1); s += g[y * w + Math.min(w - 1, x + r + 1)] - g[y * w + Math.max(0, x - r)]; } }
  for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) { o[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  return { w, h, g: o };
}
function pct(arr, q) { const a = Array.from(arr).filter((_, i) => i % 7 === 0).sort((a, b) => a - b); return a[Math.floor(q * (a.length - 1))]; }
function localPaper(im, x, y, r) { const v = []; for (let yy = Math.max(0, y - r); yy < Math.min(im.h, y + r); yy += 3) for (let xx = Math.max(0, x - r); xx < Math.min(im.w, x + r); xx += 3) v.push(im.g[yy * im.w + xx]); v.sort((a, b) => a - b); return v[Math.floor(0.97 * (v.length - 1))]; }

// flood-fill the grey picture area from a seed; return photo corners [TL,TR,BR,BL] (photo orientation)
function findQuad(n, sx, sy) {
  const im = load(n), b = boxBlur(im, 7), paper = localPaper(b, sx, sy, 700), thr = paper - 28;
  const seen = new Uint8Array(im.w * im.h), st = [sy * im.w + sx];
  let best = { tl: [1e9], tr: [-1e9], br: [-1e9], bl: [1e9] }, cnt = 0;
  while (st.length) { const i = st.pop(); if (seen[i] || b.g[i] >= thr) continue; seen[i] = 1; cnt++;
    const x = i % im.w, y = (i / im.w) | 0;
    if (x + y < best.tl[0]) best.tl = [x + y, x, y]; if (x - y > best.tr[0]) best.tr = [x - y, x, y];
    if (x + y > best.br[0]) best.br = [x + y, x, y]; if (x - y < best.bl[0]) best.bl = [x - y, x, y];
    if (x > 0) st.push(i - 1); if (x < im.w - 1) st.push(i + 1); if (y > 0) st.push(i - im.w); if (y < im.h - 1) st.push(i + im.w); }
  // the 7px blur shrinks/grows edges symmetrically at threshold; corners are close to true edges
  return { pts: [best.tl, best.tr, best.br, best.bl].map((p) => [p[1], p[2]]), paper, cnt };
}
function solveH(src, dst) { // maps src(u,v) -> dst(x,y)
  const A = [], b = [];
  for (let i = 0; i < 4; i++) { const [u, v] = src[i], [X, Y] = dst[i];
    A.push([u, v, 1, 0, 0, 0, -u * X, -v * X]); b.push(X); A.push([0, 0, 0, u, v, 1, -u * Y, -v * Y]); b.push(Y); }
  const n = 8; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
    [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = 0; r < n; r++) { if (r === i) continue; const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } }
  return b.map((v, i) => v / A[i][i]);
}
const apply = (h, u, v) => { const w = h[6] * u + h[7] * v + 1; return [(h[0] * u + h[1] * v + h[2]) / w, (h[3] * u + h[4] * v + h[5]) / w]; };
function warp(n, H, W, Hh) { // H maps output px -> photo px
  const im = load(n), o = new Float32Array(W * Hh);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) { const [X, Y] = apply(H, x + 0.5, y + 0.5);
    const ix = Math.floor(X), iy = Math.floor(Y), fx = X - ix, fy = Y - iy;
    if (ix < 0 || iy < 0 || ix >= im.w - 1 || iy >= im.h - 1) { o[y * W + x] = 255; continue; }
    const g = im.g, k = iy * im.w + ix;
    o[y * W + x] = g[k] * (1 - fx) * (1 - fy) + g[k + 1] * fx * (1 - fy) + g[k + im.w] * (1 - fx) * fy + g[k + im.w + 1] * fx * fy; }
  return o;
}
function save(id, o, W, H, paper, ink, opts = {}) {
  const png = new PNG({ width: W, height: H });
  for (let i = 0; i < W * H; i++) { let v = (o[i] - ink) / (paper - ink); v = Math.min(1, Math.max(0, v));
    v = Math.pow(v, opts.gamma || 1); if (v > (opts.whiteClip || 0.9)) v = 1; const c = Math.round(v * 255);
    png.data[4 * i] = png.data[4 * i + 1] = png.data[4 * i + 2] = c; png.data[4 * i + 3] = (opts.alphaWhite && c === 255) ? 0 : 255; }
  fs.writeFileSync(path.join(OUT, id + '.png'), PNG.sync.write(png));
}
// upright picture corners from photo corners: picture top faces photo right (photos are rotated 90°)
const upright = (q) => [q[1], q[2], q[3], q[0]];

function maxFilter(o,W,H,r){const t=new Float32Array(W*H),u=new Float32Array(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){let m=0;for(let k=-r;k<=r;k+=2){const xx=Math.min(W-1,Math.max(0,x+k));m=Math.max(m,o[y*W+xx]);}t[y*W+x]=m;}
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){let m=0;for(let k=-r;k<=r;k+=2){const yy=Math.min(H-1,Math.max(0,y+k));m=Math.max(m,t[yy*W+x]);}u[y*W+x]=m;}return u;}
function flatten(o,W,H){const bg=boxBlur({w:W,h:H,g:maxFilter(o,W,H,24)},30).g;const r=new Float32Array(W*H);for(let i=0;i<W*H;i++)r[i]=255*Math.min(1.2,o[i]/Math.max(1,bg[i]));return r;}
const results = {};
function rectPic(id, n, sx, sy, o = {}) {
  const f = o.corners ? { pts: o.corners, paper: localPaper(load(n), sx, sy, 600), cnt: 0 } : findQuad(n, sx, sy), p = pic[id], W = Math.round(p.w * PXMM), H = Math.round(p.h * PXMM);
  const Hm = solveH([[0, 0], [W, 0], [W, H], [0, H]], upright(f.pts));
  const img = warp(n, Hm, W, H);
  const ink = Math.min(pct(img, 0.003), o.inkMax || 255);
  save(id, img, W, H, f.paper, ink, o);
  results[id] = { photo: n, corners: f.pts, paper: Math.round(f.paper), ink: Math.round(ink), px: [W, H], area: f.cnt };
  return { f, W, H };
}
rectPic('beans', 'p15038', 1669, 287);
rectPic('sugar', 'p15039', 625, 696, { corners: [[435,412],[876,465],[814,978],[371,922]] });
rectPic('pigs', 'p15040', 1413, 717, { whiteClip: 0.97, inkMax: 25, corners: [[1229,355],[1633,382],[1582,1093],[1187,1043]] });
rectPic('everywhere', 'p15040', 481, 614, { corners: [[227,321],[684,276],[742,929],[281,965]] });

// Line-art pictures (no frame): page-mm -> photo homography from the beans frame in the same photo
{
  const n = 'p15038', b = pic.beans, q = upright(results.beans.corners);
  const Hp = solveH([[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]], q);
  const SRCBOX_UNUSED_NOTE = 0; const SRCBOX = { hotcakes: { x: 151.8, y: 133.5, w: 45.9, h: 60 }, cereal: { x: 140.6, y: 210, w: 54, h: 51.8 } }; // sampling boxes in the photo's page frame
  for (const id of ['hotcakes', 'cereal']) {
    const p = SRCBOX[id], W = Math.round(p.w * PXMM), H = Math.round(p.h * PXMM);
    const corners = [[p.x, p.y], [p.x + p.w, p.y], [p.x + p.w, p.y + p.h], [p.x, p.y + p.h]].map(([u, v]) => apply(Hp, u, v));
    const Hm = solveH([[0, 0], [W, 0], [W, H], [0, H]], corners);
    const img = flatten(warp(n, Hm, W, H), W, H), paper = 255, ink = pct(img, 0.002);
    save(id, img, W, H, paper, ink, { whiteClip: 0.86, alphaWhite: true });
    results[id] = { photo: n, corners: corners.map((c) => c.map(Math.round)), paper: Math.round(paper), ink: Math.round(ink), px: [W, H] };
  }
}
console.log(JSON.stringify(results, null, 1));

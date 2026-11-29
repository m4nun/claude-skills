// Local, scale-normalised measurements per page (photo rect vs my render), with annotated crops for visual checking.
const fs = require('fs'), { PNG } = require('pngjs');
const PAD = 80;
const MAP = [
  ['Idioms', 1, '154423', 'id-01'], ['Idioms', 2, '154432', 'id-02'], ['Idioms', 3, '154440', 'id-03'], ['Idioms', 4, '154453', 'id-04'], ['Idioms', 5, '154501', 'id-05'],
  ['Idioms', 6, '154515', 'id-06'], ['Idioms', 7, '154521', 'id-07'], ['Idioms', 8, '154532', 'id-08'], ['Idioms', 9, '154538', 'id-09'], ['Idioms', 10, '154549', 'id-10'],
  ['Prefix', 1, '154337', 'ps-1'], ['Prefix', 2, '154347', 'ps-2'], ['Prefix', 3, '154358', 'ps-3'], ['Prefix', 4, '154414', 'ps-4']];
const OVR = fs.existsSync('overrides.json') ? JSON.parse(fs.readFileSync('overrides.json', 'utf8')) : {};
const sel = process.argv[2] ? process.argv[2].split(',') : null;
function load(f) { const p = PNG.sync.read(fs.readFileSync(f)), g = new Float32Array(p.width * p.height); for (let i = 0; i < g.length; i++) g[i] = p.data[4 * i]; return { w: p.width, h: p.height, g }; }
const at = (im, x, y) => im.g[Math.min(im.h - 1, Math.max(0, Math.round(y))) * im.w + Math.min(im.w - 1, Math.max(0, Math.round(x)))];
function pct(im, x0, y0, x1, y1, q) { const v = []; for (let y = y0; y < y1; y += 3) for (let x = x0; x < x1; x += 3) v.push(at(im, x, y)); v.sort((a, b) => a - b); return v[Math.floor(q * (v.length - 1))]; }

function comps(im, x0, y0, x1, y1, thr, dil = 1) { x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0); x1 = Math.min(im.w, x1 | 0); y1 = Math.min(im.h, y1 | 0);
  const w = x1 - x0, h = y1 - y0, dk = new Uint8Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(im, x0 + x, y0 + y) < thr) dk[y * w + x] = 1;
  let m = dk; for (let r = 0; r < dil; r++) { const n = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (m[i] || m[i - 1] || m[i + 1] || m[i - w] || m[i + w]) n[i] = 1; } m = n; }
  const lab = new Int32Array(w * h).fill(-1), out = [];
  for (let i = 0; i < w * h; i++) { if (!m[i] || lab[i] >= 0) continue; const st = [i]; lab[i] = i; let X0 = 1e9, X1 = -1, Y0 = 1e9, Y1 = -1, n = 0, ink = 0;
    while (st.length) { const k = st.pop(), x = k % w, y = (k / w) | 0; n++; if (dk[k]) ink++; if (x < X0) X0 = x; if (x > X1) X1 = x; if (y < Y0) Y0 = y; if (y > Y1) Y1 = y;
      if (x > 0 && m[k - 1] && lab[k - 1] < 0) { lab[k - 1] = i; st.push(k - 1); } if (x < w - 1 && m[k + 1] && lab[k + 1] < 0) { lab[k + 1] = i; st.push(k + 1); }
      if (y > 0 && m[k - w] && lab[k - w] < 0) { lab[k - w] = i; st.push(k - w); } if (y < h - 1 && m[k + w] && lab[k + w] < 0) { lab[k + w] = i; st.push(k + w); } }
    out.push({ x0: x0 + X0 + dil, x1: x0 + X1 - dil, y0: y0 + Y0 + dil, y1: y0 + Y1 - dil, n, ink }); }
  return out; }
const union = (a) => a.length ? { x0: Math.min(...a.map((c) => c.x0)), x1: Math.max(...a.map((c) => c.x1)), y0: Math.min(...a.map((c) => c.y0)), y1: Math.max(...a.map((c) => c.y1)) } : null;

function underlines(im, off, wins) { const L = [];
  for (const [a, b] of wins) for (let wx = a; wx < b - 6; wx += 12) { const x0 = Math.round(off + wx * 10), x1 = x0 + 120, paper = pct(im, x0, off + 300, x1, off + 2700, 0.9), thr = paper * 0.72;
    const cov = []; for (let y = off + 300; y < off + 2780; y++) { let c = 0; for (let x = x0; x < x1; x++) if (at(im, x, y) < thr) c++; cov.push(c / 120); }
    for (let i = 3; i < cov.length - 3; i++) if (cov[i] > 0.5 && cov[i] >= cov[i - 1] && cov[i] >= cov[i + 1] && cov[i] >= cov[i - 2] && cov[i] >= cov[i + 2]) { let sw = 0, sy = 0; for (let k = -3; k <= 3; k++) if (cov[i + k] > 0.25) { sw += cov[i + k]; sy += cov[i + k] * (i + k); } L.push({ x: x0 + 60, y: off + 300 + sy / sw, wx }); i += 6; } }
  L.sort((p, q) => p.y - q.y); const lines = [];
  for (const p of L) { const l = lines.find((l) => Math.abs(l.y - p.y) < 14 && !l.w.has(p.wx)); if (l) { l.p.push(p); l.w.add(p.wx); l.y = l.p.reduce((s, q) => s + q.y, 0) / l.p.length; } else lines.push({ y: p.y, p: [p], w: new Set([p.wx]) }); }
  const nw = wins.reduce((s, [a, b]) => s + Math.floor((b - a - 6) / 12) + 1, 0);
  return lines.filter((l) => l.p.length >= Math.ceil(nw * 0.5)).map((l) => { const n = l.p.length, mx = l.p.reduce((s, q) => s + q.x, 0) / n, my = l.y; let sxx = 0, sxy = 0; for (const q of l.p) { sxx += (q.x - mx) ** 2; sxy += (q.x - mx) * (q.y - my); } const b = n > 1 ? sxy / sxx : 0; return { a: my - b * mx, b, n }; }); }

function ringFit(im, c, thr) {
  // ink centroid of the component box, then scan inward along rays to the outer ring; fit axis-aligned ellipse robustly
  let sx = 0, sy = 0, n = 0; for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (at(im, x, y) < thr) { sx += x; sy += y; n++; }
  let cx = sx / n, cy = sy / n, a = (c.x1 - c.x0) / 2, b = (c.y1 - c.y0) / 2; a = b = Math.min(a, b, 100);
  for (let it = 0; it < 3; it++) { const pts = [];
    for (let t = 0; t < 360; t += 2) { const th = t * Math.PI / 180, dx = Math.cos(th), dy = Math.sin(th), r0 = 1.18 * Math.hypot(a * dx, b * dy);
      for (let r = r0; r > 0.6 * r0; r -= 0.5) { const x = cx + dx * r, y = cy + dy * r; if (at(im, x, y) < thr && at(im, x - dx * 3, y - dy * 3) < thr) { pts.push([x, y, t]); break; } } }
    // robust ellipse: estimate cx,a from left/right sectors, cy,b from top/bottom sectors (median)
    const med = (v) => { v.sort((p, q) => p - q); return v[Math.floor(v.length / 2)]; };
    const L = med(pts.filter((p) => Math.abs(p[2] - 180) <= 30).map((p) => p[0])), Rr = med(pts.filter((p) => p[2] <= 30 || p[2] >= 330).map((p) => p[0]));
    const T = med(pts.filter((p) => Math.abs(p[2] - 270) <= 30).map((p) => p[1])), B = med(pts.filter((p) => Math.abs(p[2] - 90) <= 30).map((p) => p[1]));
    // sector extremes are ~ (1-cos30)/2 inside; correct using ellipse geometry: median of cos over ±30 ≈ 0.966
    a = (Rr - L) / 2 / 0.966; b = (B - T) / 2 / 0.966; cx = (L + Rr) / 2; cy = (T + B) / 2; }
  return { x0: Math.round(cx - a), x1: Math.round(cx + a), y0: Math.round(cy - b), y1: Math.round(cy + b), cx, cy, a, b };
}
function measure(im, off, isPhoto, doc, ov = {}) {
  const paper = pct(im, off + 300, off + 60, off + 1500, off + 320, 0.85), thr = isPhoto ? paper * 0.55 : 140, thrF = isPhoto ? paper * 0.8 : 215, R = {};
  // logo: biggest roughly-round component in zone
  const okc = (c) => { const bw = c.x1 - c.x0, bh = c.y1 - c.y0; return bw > 140 && bw < 280 && bh > 120 && bh < 260 && bw / bh > 0.85 && bw / bh < 1.45; };
  let cands = []; for (const [dx, dy, dl] of [[80, isPhoto ? -40 : 0, 2], [80, isPhoto ? -40 : 0, 0], [150, 60, 0], [150, 60, 1]]) { cands = comps(im, off + dx, off + dy, off + 600, off + 420, thr, dl).filter(okc); if (cands.length) break; }
  const _unused = comps(im, off, off, off + 2, off + 2, thr, 0).filter((c) => { const bw = c.x1 - c.x0, bh = c.y1 - c.y0; return bw > 140 && bw < 280 && bh > 120 && bh < 260 && bw / bh > 0.85 && bw / bh < 1.45; });
  cands.sort((a, b) => b.ink - a.ink); R.logo = ov.logo || (cands[0] ? ringFit(im, cands[0], thr) : null); if (!R.logo) return R;
  const lg = R.logo;
  // left texts: components right of logo, grouped in two rows
  const tc = comps(im, lg.x1 + 10, lg.y0 - 40, lg.x1 + 520, lg.y1 + 50, thr, 1).filter((c) => c.y1 - c.y0 > 12 && c.y1 - c.y0 < 60 && c.x1 - c.x0 < 80);
  tc.sort((a, b) => a.y0 - b.y0); const rows = []; for (const c of tc) { const cy = (c.y0 + c.y1) / 2; const r = rows.find((r) => Math.abs(r.cy - cy) < 25); if (r) { r.c.push(c); r.cy = (r.cy * (r.c.length - 1) + cy) / r.c.length; } else rows.push({ cy, c: [c] }); }
  const good = rows.filter((r) => r.c.length >= 4).sort((a, b) => a.cy - b.cy);
  if (good.length >= 2) { const sortx = (r) => r.c.sort((a, b) => a.x0 - b.x0); const en = sortx(good[0]), aj = sortx(good[1]);
    // drop stray comps far right of the run
    const run = (cs) => { const o = [cs[0]]; for (let i = 1; i < cs.length; i++) { if (cs[i].x0 - o[o.length - 1].x1 > 45) break; o.push(cs[i]); } return o; };
    R.EN = union(run(en)); const ajr = run(aj); R.Aj = union(ajr); R.Aj.base = ajr[0].y1; R.EN.base = Math.max(...run(en).map((c) => c.y1)); }
  // right texts
  const rc = comps(im, off + 1400, lg.y0 - 60, off + 1950, lg.y1 + 40, thr, 1).filter((c) => c.y1 - c.y0 > 12 && c.y1 - c.y0 < 60 && c.x1 - c.x0 < 80);
  const rrows = []; rc.sort((a, b) => a.y0 - b.y0); for (const c of rc) { const cy = (c.y0 + c.y1) / 2; const r = rrows.find((r) => Math.abs(r.cy - cy) < 25); if (r) { r.c.push(c); r.cy = (r.cy * (r.c.length - 1) + cy) / r.c.length; } else rrows.push({ cy, c: [c] }); }
  const rg = rrows.filter((r) => r.c.length >= 4).sort((a, b) => a.cy - b.cy); if (rg.length >= 2) { R.Sem = union(rg[0].c); R.Cls = union(rg[1].c); }
  // top edge above logo centre: first strong dark step scanning up from logo top
  if (isPhoto) { const xs = [lg.x0 + 40, (lg.x0 + lg.x1) / 2, lg.x1 - 40, off + 700, off + 1000]; R.topEdge = xs.map((x) => { for (let y = lg.y0 - 5; y > 0; y--) if (at(im, x, y - 4) < paper * 0.45 && at(im, x, y + 4) > paper * 0.8) return { x, y }; return null; }); }
  // underlines
  const wins = doc === 'Idioms' ? [[118, 182]] : [[70, 106], [124, 182]]; R.lines = underlines(im, off, wins);
  // footer and bottom edge
  if (doc === 'Idioms') { const fc = comps(im, off + 200, off + 2600, off + 1400, off + 2900, thrF, 1).filter((c) => c.y1 - c.y0 > 8 && c.y1 - c.y0 < 60 && c.x1 - c.x0 < 80);
    const fr = []; fc.sort((a, b) => a.y0 - b.y0); for (const c of fc) { const cy = (c.y0 + c.y1) / 2; const r = fr.find((r) => Math.abs(r.cy - cy) < 22); if (r) { r.c.push(c); r.cy = (r.cy * (r.c.length - 1) + cy) / r.c.length; } else fr.push({ cy, c: [c] }); }
    const fg = fr.filter((r) => r.c.length >= 15).sort((a, b) => b.cy - a.cy); if (fg.length) { const fcs = fg[0].c.sort((p, q) => p.x0 - q.x0).slice(0, 25); R.foot = union(fcs); fg[0].c = fcs; const tall = fg[0].c.filter((c) => c.y1 - c.y0 > 20); R.foot.base = tall.length ? tall.map((c) => c.y1).sort((a, b) => a - b)[Math.floor(tall.length / 2)] : R.foot.y1; } }
  if (isPhoto) { const xs = [off + 400, off + 800, off + 1200, off + 1600]; R.botEdge = xs.map((x) => { for (let y = off + 2800; y < im.h - 1; y++) if (at(im, x, y - 4) > paper * 0.75 && at(im, x, y + 4) < paper * 0.45) return { x, y }; return null; }); }
  return R;
}

const res = {}; const ann = [];
for (const [doc, n, photo, mine] of MAP) { if (sel && !sel.includes(photo)) continue;
  const P = load(`rect/${photo}.png`), M = load(`mine/${mine}.png`);
  const a = measure(P, PAD, true, doc, OVR[photo] || {}), b = measure(M, 0, false, doc); a.lines = a.lines || []; b.lines = b.lines || [];
  res[photo] = { doc, n, photo: a, mine: b };
  // annotated header + footer crops of the photo
  const draw = (o, x, y, c) => { if (x < 0 || y < 0 || x >= o.width || y >= o.height) return; const i = (y * o.width + x) * 4; o.data[i] = c[0]; o.data[i + 1] = c[1]; o.data[i + 2] = c[2]; };
  const crop = (x0, y0, w, h, items) => { const o = new PNG({ width: w, height: h }); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = at(P, x0 + x, y0 + y), i = (y * w + x) * 4; o.data[i] = o.data[i + 1] = o.data[i + 2] = v; o.data[i + 3] = 255; }
    for (const [bx, c] of items) if (bx) { for (let x = bx.x0; x <= bx.x1; x++) { draw(o, x - x0, bx.y0 - y0, c); draw(o, x - x0, bx.y1 - y0, c); } for (let y = bx.y0; y <= bx.y1; y++) { draw(o, bx.x0 - x0, y - y0, c); draw(o, bx.x1 - x0, y - y0, c); } } return o; };
  const lineBox = (l, x0, x1) => l && { x0, x1, y0: Math.round(l.a + l.b * (x0 + x1) / 2), y1: Math.round(l.a + l.b * (x0 + x1) / 2) };
  const te = (a.topEdge || []).filter(Boolean).map((p) => [{ x0: p.x - 15, x1: p.x + 15, y0: p.y, y1: p.y }, [0, 200, 255]]);
  const be = (a.botEdge || []).filter(Boolean).map((p) => [{ x0: p.x - 15, x1: p.x + 15, y0: p.y, y1: p.y }, [0, 200, 255]]);
  ann.push({ photo, top: crop(PAD + 50, 0, 1900, 520, [[a.logo, [255, 0, 0]], [a.EN, [0, 170, 0]], [a.Aj, [0, 0, 255]], [a.Aj && { ...a.Aj, y0: a.Aj.base, y1: a.Aj.base }, [255, 0, 255]], [a.Sem, [0, 170, 0]], [a.Cls, [0, 0, 255]], [lineBox(a.lines[0], PAD + 1180, PAD + 1820), [255, 120, 0]], ...te]),
    bot: crop(PAD + 50, P.h - 520, 1900, 520, [[a.foot, [255, 0, 0]], [a.foot && { ...a.foot, y0: a.foot.base, y1: a.foot.base }, [255, 0, 255]], [lineBox(a.lines[a.lines.length - 1], PAD + 1180, PAD + 1820), [255, 120, 0]], ...be]) });
}
fs.writeFileSync('measure2.json', JSON.stringify(res, (k, v) => (k === 'p' || k === 'w') ? undefined : v));
// montage of annotations (half scale)
const W = 950, H = 260, cols = 2, o = new PNG({ width: W * cols, height: H * ann.length }); o.data.fill(255);
ann.forEach((a, k) => [a.top, a.bot].forEach((img, c) => { for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = ((y * 2) * img.width + x * 2) * 4, d = ((k * H + y) * o.width + c * W + x) * 4; for (let ch = 0; ch < 4; ch++) o.data[d + ch] = img.data[s + ch]; } }));
fs.writeFileSync('dbg/ann.png', PNG.sync.write(o));
for (const [k, v] of Object.entries(res)) console.log(k, v.doc, v.n, 'logo', !!v.photo.logo, 'EN', !!v.photo.EN, 'Aj', !!v.photo.Aj, 'Sem', !!v.photo.Sem, 'lines', v.photo.lines && v.photo.lines.length, '/', v.mine.lines && v.mine.lines.length, 'foot', !!v.photo.foot, '| mine logo', !!v.mine.logo, 'EN', !!v.mine.EN, 'foot', !!v.mine.foot);

// Assemble neural-handwriting lines (hwall.json) onto my answer lines, oil-pen rendering -> hw/<doc>-<n>.png (15 px/mm)
const fs = require('fs'), { PNG } = require('pngjs');
const { createCanvas, drawLine, inkify, rng, toStrokes, selectPoints } = require('./oilpen.js');
const SPEC = JSON.parse(fs.readFileSync('figure-spec.json', 'utf8')), HW = JSON.parse(fs.readFileSync(process.argv[2] || 'hwall.json', 'utf8'));
const only = process.argv[3] ? process.argv[3].split(',') : null;
const XH = 2.75, PENW = 0.3, S = 15;
function segments(file) { const p = PNG.sync.read(fs.readFileSync(file)), W = p.width, H = p.height, rows = [];
  for (let y = 300; y < H - 150; y++) { const segs = []; let s = -1; for (let x = 0; x <= W; x++) { const dk = x < W && p.data[(y * W + x) * 4] < 120; if (dk && s < 0) s = x; if (!dk && s >= 0) { if (x - s > 120) segs.push([s, x - 1]); s = -1; } } if (segs.length) rows.push({ y, segs }); }
  const out = []; for (const r of rows) { const last = out[out.length - 1]; if (last && r.y - last.y1 <= 2) last.y1 = r.y; else out.push({ y0: r.y, y1: r.y, segs: r.segs }); }
  return out.map((r) => ({ y: (r.y0 + r.y1) / 2 / 10, segs: r.segs.map(([a, b]) => [a / 10, b / 10]) })); }
// one global scale for the whole writer: median letter-body height across all lines
const HS = Object.values(HW).map((rec) => { const p = selectPoints(rec.points); if (!p.length) return null; const ys = toStrokes(p, 1).flat().map((q) => q[1]).sort((a, b) => a - b); return ys[Math.floor(ys.length * 0.88)] - ys[Math.floor(ys.length * 0.12)]; }).filter((v) => v > 0).sort((a, b) => a - b);
const HMED = HS[Math.floor(HS.length / 2)];
const jobs = []; for (let n = 2; n <= 9; n++) jobs.push(['idioms', n]); jobs.push(['ps', 2], ['ps', 3], ['ps', 4]);
for (const [doc, n] of jobs) { if (only && !only.includes(doc + n)) continue;
  const L = segments(doc === 'idioms' ? `mine1/id-${String(n).padStart(2, '0')}.png` : `mine1/ps-${n}.png`), items = [];
  if (doc === 'idioms') { const [a, b] = SPEC.idioms.pages[n - 1]; for (let k = a; k <= b; k++) { const i = k - a; items.push({ id: `i${k}m`, x: L[2 * i].segs[0][0], xMax: L[2 * i].segs[0][1] + 3, y: L[2 * i].y }, { id: `i${k}e`, x: L[2 * i + 1].segs[0][0], xMax: L[2 * i + 1].segs[0][1] + 3, y: L[2 * i + 1].y }); } }
  else L.forEach((l, i) => items.push({ id: `p${n}_${i}m`, x: l.segs[0][0] - 0.5, xMax: l.segs[0][1] - 0.5, y: l.y }, { id: `p${n}_${i}e`, x: l.segs[1][0] - 0.5, xMax: l.segs[1][1] - 0.5, y: l.y }));
  const cv = createCanvas(210 * S, 297 * S), ctx = cv.getContext('2d'); ctx.fillStyle = '#000'; const r = rng(4000 + n * 17 + (doc === 'ps' ? 300 : 0)); let missing = 0;
  for (const it of items) { const rec = HW[it.id]; if (!rec) { missing++; continue; }
    const pts = selectPoints(rec.points); if (!pts.length) { missing++; continue; }
    const xs = pts.map((q) => q[1]), wU = Math.max(...xs) - Math.min(...xs), nC = Math.max(4, rec.text.replace(/s+$/, '').length), CW = doc === 'idioms' ? 2.05 : 1.62;
    drawLine(ctx, S, pts, it, { scale: CW * nC / wU * (0.96 + 0.08 * r()), width: PENW, lift: 0.45 }, r); }
  inkify(cv, 77 + n);
  fs.writeFileSync(`hw/${doc}-${n}.png`, cv.toBuffer('image/png'));
  console.log(doc, n, 'lines', items.length, 'missing', missing);
}

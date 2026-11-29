// Make a "printed" copy of a PDF: rasterize, soften text slightly, add toner grain / uneven density, rebuild PDF.
// usage: node degrade.js in.pdf out.pdf [strength=1]
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { PNG } = require('pngjs'), jpeg = require('jpeg-js'), { PDFDocument } = require('pdf-lib');
const [, , IN, OUT, S = '1', HWP = ''] = process.argv; const k = +S; // HWP: handwriting layer prefix, e.g. hw/idioms- (added clean, after the print effect)
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const DPI = 400, PP = path.join(__dirname, '..', 'tools', 'poppler', 'poppler-26.09.0', 'Library', 'bin', 'pdftoppm.exe');
const tmp = path.join(__dirname, 'tmp_degrade'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp);
execFileSync(PP, ['-r', String(DPI), '-png', IN, path.join(tmp, 'p')]);

let seed = 12345; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
function blur(a, w, h, r) { // separable box blur, run twice ≈ gaussian
  const t = new Float32Array(w * h);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -r; x <= r; x++) s += a[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) { t[o + x] = s / (2 * r + 1); s += a[o + Math.min(w - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += t[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) { a[y * w + x] = s / (2 * r + 1); s += t[Math.min(h - 1, y + r + 1) * w + x] - t[Math.max(0, y - r) * w + x]; } }
  }
}
function valueNoise(w, h, cell) { // smooth random field in [-1,1]
  const gw = Math.ceil(w / cell) + 2, gh = Math.ceil(h / cell) + 2, g = new Float32Array(gw * gh).map(() => rnd() * 2 - 1), o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { const gy = y / cell, iy = gy | 0, fy = gy - iy, sy = fy * fy * (3 - 2 * fy);
    for (let x = 0; x < w; x++) { const gx = x / cell, ix = gx | 0, fx = gx - ix, sx = fx * fx * (3 - 2 * fx);
      const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      o[y * w + x] = (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy; } }
  return o;
}

(async () => {
  const pdf = await PDFDocument.create();
  const files = fs.readdirSync(tmp).filter((f) => f.endsWith('.png')).sort();
  let pageNo = 0;
  for (const f of files) { pageNo++;
    const p = PNG.sync.read(fs.readFileSync(path.join(tmp, f))), w = p.width, h = p.height;
    const ink = new Float32Array(w * h); for (let i = 0; i < w * h; i++) ink[i] = 1 - (0.299 * p.data[4 * i] + 0.587 * p.data[4 * i + 1] + 0.114 * p.data[4 * i + 2]) / 255;
    const ink0 = ink.slice();
    const blurC = (c) => { const a = new Float32Array(w * h); for (let i = 0; i < w * h; i++) a[i] = 255 - p.data[4 * i + c]; blur(a, w, h, Math.max(1, Math.round(1 * k))); return a; };
    const dC = [blurC(0), blurC(1), blurC(2)];
    blur(ink, w, h, Math.max(1, Math.round(1 * k)));           // slight softening (~0.1 mm)
    const fine = valueNoise(w, h, 3), coarse = valueNoise(w, h, 40);
    const out = Buffer.alloc(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      let v = ink[i];
      if (v > 0.02) {
        v *= 0.86 + 0.07 * coarse[i] * k;                      // black prints as dark grey, uneven toner density
        v *= 1 + 0.16 * k * fine[i];                           // toner grain
        v += 0.05 * k * gauss() * Math.sqrt(v * (1 - Math.min(1, v)) + 0.01); // ragged edges
      }
      if (rnd() < 2e-6 * k) v = Math.max(v, 0.25 + 0.2 * rnd()); // rare tiny specks
      v = Math.min(1, Math.max(0, v)); const base = Math.max(1e-3, ink[i]);
      for (let c = 0; c < 3; c++) { const dev = dC[c][i] / 255; const chroma = Math.abs(dC[0][i] - dC[2][i]) > 25 * Math.max(0.05, base); const val = chroma ? dev * (v / base) : v; out[4 * i + c] = Math.round(255 * (1 - Math.min(1, Math.max(0, val)))); } out[4 * i + 3] = 255;
    }
    const hwf = HWP ? path.join(__dirname, HWP + pageNo + '.png') : null;
    if (hwf && fs.existsSync(hwf)) { const cv = createCanvas(w, h), cx = cv.getContext('2d'); const id = cx.createImageData(w, h); id.data.set(out); cx.putImageData(id, 0, 0);
      cx.drawImage(await loadImage(fs.readFileSync(hwf)), 0, 0, w, h); const d2 = cx.getImageData(0, 0, w, h).data; for (let i = 0; i < out.length; i++) out[i] = d2[i]; }
    const jpg = jpeg.encode({ data: out, width: w, height: h }, 90).data;
    const img = await pdf.embedJpg(jpg);
    const page = pdf.addPage([595.28, 841.89]);
    page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
    if (f === files[0]) fs.writeFileSync(path.join(__dirname, 'dbg', 'degrade_sample.png'), PNG.sync.write(Object.assign(new PNG({ width: w, height: h }), { data: out })));
  }
  fs.writeFileSync(OUT, await pdf.save());
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('pages', files.length, '->', OUT, (fs.statSync(OUT).size / 1e6).toFixed(1) + ' MB');
})();

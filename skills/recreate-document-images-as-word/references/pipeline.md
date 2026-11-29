# Pipeline reference

Exact order, commands and file shapes from the EN33102 job (two A4 worksheets, 14 pages total).

## Folder layout

```
project/
  pages/             original photos, read-only (20261128_154423.png ...)
  pics_in/           close-ups of printed figures, if any
  work/
    rect/            rectified pages + quads.json
    mine1/           rendered reference pages at 200 dpi (id-01.png, ps-1.png)
    hw/              transparent handwriting layers (idioms-4.png, ps-3.png)
    out/             clean docx + pdf
    out1/            print-effect pdf
    dbg/             crops and comparison images
    figure-spec.json shared geometry
    pages.json       per-page vertical offsets
    answers.json     answer text per page/line
    hwjobs.json      synthesis jobs (id, text, style, seed)
    hwall.json       model output (points, coverage, EOS)
  tools/
    lo/program/soffice.exe
    poppler/poppler-26.09.0/Library/bin/pdftoppm.exe
    fonts/           Open Sans (print)
    hwfonts/         fallback handwriting fonts
    hws/             handwriting repo + checkpoint + venv
  deliverables/
```

## 1. Rectify

```
node rectify_pages.js            # all photos
node rectify_pages.js 154423     # one photo
```

Writes `rect/<id>.png` at 10 px/mm with an 8 mm pad and `rect/quads.json`.

## 2. Measure

```
node measure_pages.js            # all pages
node measure_pages.js id-04,ps-2
```

Compares the rectified photo with `mine1/<page>.png`, writes `measure2.json` and annotated crops in `dbg/`. Convert the accepted numbers into `figure-spec.json` and `pages.json`.

Shape of `pages.json`:

```json
{
  "idioms": { "pages": [
    { "headDy": 0, "bodyDy": 0, "footDist": 18.3, "logoY": 9.9 },
    { "headDy": 2.4, "bodyDy": 2.4, "footDist": 20.9, "logoY": 12.3 }
  ]},
  "ps": { "pages": [ ... ] }
}
```

`headDy`/`bodyDy` shift the header and body; `footDist` is measured from the page bottom; `logoY` is page-relative mm.

## 3. Build and export

```
node build_docx.js out
tools/lo/program/soffice.exe --headless \
  --convert-to 'pdf:writer_pdf_Export:{"UseLosslessCompression":{"type":"boolean","value":"true"},"ReduceImageResolution":{"type":"boolean","value":"false"}}' \
  --outdir out out/Worksheet_Idioms.docx out/Worksheet_Prefix_Suffix_Root.docx
tools/poppler/poppler-26.09.0/Library/bin/pdftoppm -r 200 -png out/Worksheet_Idioms.pdf render/id
```

`NO_HW=1 node build_docx.js out0` builds the clean page set before handwriting exists.

## 4. Answers

`answers.json` maps a line id to text:

```json
{
  "i10m": "to be very happy and excited about something",
  "i10e": "She was on cloud nine after passing the exam.",
  "p2_0m": "above, beyond, or over",
  "p2_0e": "supernatural, supervise, superior"
}
```

Idioms ids: `i<item>m` meaning, `i<item>e` example.
Prefix ids: `p<page>_<row>m` meaning, `p<page>_<row>e` examples.

## 5. Synthesize

Inside the handwriting repo, with its venv:

```
python -I hwgen.py hwjobs.json hwall.json
python -I hwfix.py hwall.json hwjobs.json hwall_fixed.json
```

`hwjobs.json` entries: `{ "id": "i10m", "text": "...", "style": 7, "seed": 1100, "tries": 3 }`.

- `style` indexes `data/strokes.npy`; use one index for the whole document.
- The lead word rotates through `["and ", "so ", "the ", "we "]` across tries.
- `hwgen.py` scores tries by `coverage - 0.2*backtracks + 0.3*EOS`.
- `hwfix.py` batches 8 lines through TrOCR, regenerates any line with CER > 0.03 up to 8 times.

CPU time on this machine: about 25 minutes for 286 lines, plus about 30-45 minutes for the OCR retry pass.

## 6. Place

```
node place_handwriting.js hwall_fixed.json
node place_handwriting.js hwall_fixed.json idioms-4,ps-3
```

- Renders `mine1/<page>.png`, scans dark segments longer than 120 px between y=300 and H-150.
- One global scale from median body height across all lines.
- Character widths: `CW = 2.05` (Idioms), `1.62` (Prefix); x-height `XH = 2.75` mm.
- Output: `hw/<doc>-<page>.png`, 15 px/mm transparent RGBA.

`build_docx.js` picks these up automatically and places them full-page.

## 7. Print effect, ink last

```
node print_effect.js out/Worksheet_Idioms.pdf out1/Worksheet_Idioms_print.pdf 1 hw/idioms-
node print_effect.js out/Worksheet_Prefix_Suffix_Root.pdf out1/Worksheet_Prefix_Suffix_Root_print.pdf 1 hw/ps-
```

Arguments: input PDF, output PDF, strength, handwriting prefix. The prefix plus page number (`hw/idioms-4.png`) is drawn after the degradation.

## 8. Verify

```
tools/poppler/.../pdftoppm -r 200 -png out/Worksheet_Idioms.pdf render/id
node verify_overlay.js rect/154549.png render/id-10.png dbg/ov549.png
```

Open `dbg/ov*.png`: photo ink appears dark blue, the render appears as grey/black. Check the logo, both header lines, first and last body rules, and the footer.

## Worked numbers (EN33102)

- Page: A4, margins 25.4 mm left/right, top 28.95 mm, bottom 20 mm.
- Body: Open Sans 10 pt, exact line spacing 20.8 pt, rule 0.75 pt.
- Idioms logo: 16.9 x 14.8 mm at x=25.6, y about 10-15 mm depending on page.
- Prefix logo: 19.3 x 16.9 mm, sitting higher.
- Header text indent 21 mm, first line drop 2.5 mm.
- Footer 7 pt italic grey `#7F7F7F`, 14 pt exact.
- Duplex: even pages about 2.4 mm lower, footer about 2.6 mm higher.
- Handwriting: 286 lines, 281 read back correctly at CER <= 0.03.

## Accuracy limits

Photos are only good to about 0.3-0.5 mm because paper curls near the top edge. The render can match the measured numbers to about 0.2 mm, but that is not proof of 100% match to the paper. Name pages with a bulging edge or a fold and ask for a ruler check instead of claiming exactness.

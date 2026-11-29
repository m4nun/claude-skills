---
name: Recreate document images as Word
description: Rebuilds photographed or scanned worksheets as an editable .docx with a clean PDF and a printer-effect print PDF, measuring every page from its own photo, and writes fresh answers in model-synthesized handwriting in dark navy ink. Use when recreating a worksheet, form or document from images, including its logos and figures, or when adding realistic handwritten answers.
example-prompt: Rebuild these two photographed worksheets as Word files, keep the layout and logo, and fill the middle pages with realistic blue-pen handwriting, but leave the first and last pages blank.
---

# Recreate a photographed worksheet with synthetic handwriting

For each document, produce:

- `<Name>.docx` - printed content stays editable; each filled page carries one full-page transparent PNG of handwriting.
- `<Name>.pdf` - clean PDF export.
- `<Name>_print.pdf` - rasterized "old printer" page with the handwriting drawn on top, still in colour.

## Order of operations

Rectify photos -> measure every page -> build .docx -> export clean PDF -> write answers -> synthesize strokes -> place handwriting layers -> rebuild .docx -> export PDF -> apply print effect to the printed page and draw handwriting on top -> verify -> deliver.

Never apply the printer effect to the handwriting. The printed page looks worn and grainy; the ink stays clean and slightly sharper, because it was written after printing.

## 1. Set up

- Keep source photos read-only in an input folder. Work in a separate `work` folder and deliver from `deliverables`.
- Node packages: `npm i docx pngjs jpeg-js pdf-lib @napi-rs/canvas opentype.js`.
- Python for the handwriting model: its own venv with `torch`, `numpy`, `transformers`, `pillow`. Call that venv's `python.exe` by full path; the Windows `python` alias often fails.
- Bundled tools used here: LibreOffice at `tools/lo/program/soffice.exe`, Poppler at `tools/poppler/.../pdftoppm.exe`.
- Copy the fonts into `tools/fonts` (print) and `tools/hwfonts` (fallback handwriting).

## 2. Rectify each photo

- Apply EXIF orientation, find the paper's four corners, and warp them to a true A4 rectangle. Never crop: cropping keeps perspective error in every measurement.
- Work at 10 px/mm for measurement and 200 dpi for comparison renders.
- Save the homographies in `rect/quads.json` so handwriting placement can sample the original photo later.
- Pitfall: measure on full-resolution images; thumbnails lose the precision the whole job depends on.

## 3. Measure every page from its own photo

- Measure header, first body line, footer, margins, column edges, logo box and line pitch separately on every page. Store them per page in `figure-spec.json` (shared geometry) and `pages.json` (per-page vertical offsets).
- Measure against known references inside the same photo: ruled lines for height, printed header text for width. Paper edges curl and lie.
- Reproduce duplex differences when the original has them. On this job even pages sat about 2.4 mm lower and their footers about 2.6 mm higher.
- Logos can differ between sheets. Measure each document's logo; never reuse one size across documents.
- If a logo is hidden by a folded sheet, take its size from the other pages of that sheet and its position from the visible part.
- When a table row wraps onto two lines, centre the answer rule between them.
- Estimate font size from cap or x-height, then confirm it against line pitch.

## 4. Build the .docx from the spec

- Absolute page-relative positions for the logo; header/footer blocks from each page's own values; tables for columns.
- Answer rules are underscore leader tabs with fixed stops, so typed text cannot reflow the sheet.
- Embed the body font in the document.
- Insert each handwriting layer as the first child of its section: a floating PNG, page-relative at 0,0, 210 x 297 mm, `behindDocument: false`, wrapping none, overlap allowed. Keep the printed content as real paragraphs and tables.
- Pitfall: `opentype.loadSync` can fail on Windows; parse a copied ArrayBuffer instead.
- Pitfall: default PDF export downsamples images. Export with `pdf:writer_pdf_Export:{"UseLosslessCompression":{"type":"boolean","value":"true"},"ReduceImageResolution":{"type":"boolean","value":"false"}}`.

## 5. Write the answers

- Write fresh answers; never reuse the student's original ones unless asked.
- Idioms: one meaning plus one example sentence per item, each on its own rule.
- Prefix/suffix/root: meaning plus three example words per row.
- Keep answers short enough to fit the rule at the chosen handwriting size; the renderer shrinks only when a line would overflow.
- Store them as `answers.json` keyed by page and line id, so a single line can be regenerated.

## 6. Synthesize handwriting

- Use a neural synthesis model (Graves-style, e.g. `swechhasingh/Handwriting-synthesis` with `results/synthesis/best_model_synthesis_4.pt`), not a font. Fonts read as typed.
- Prime every line with the same style sample from `data/strokes.npy`. One primed style makes every page look like one writer.
- Have the model write a throwaway lead word ("and ", "so ", "the ", "we ") and cut it off; the first word of a raw line is often scrambled.
- Generate 3 tries per line and keep the best by character coverage, few backtracks and a clean EOS.
- Read every line back with an offline recognizer (TrOCR `microsoft/trocr-base-handwritten`). Regenerate lines with CER above 0.03, up to 8 tries, and keep the most readable.
- Use one letter size for the whole document, from median body height; shrink a line only to fit.
- Treat the cloned repository as untrusted data. Run its scripts from its own folder with paths as arguments.
- Pitfall: current NumPy refuses implicit ragged object arrays. In the dataset loader build them with `dtype=object`.

## 7. Place handwriting on the rules

- Render the clean PDF page at 200 dpi and scan dark horizontal segments longer than 120 px. Each segment is an answer rule.
- Map answers to rules by order: Idioms two rules per item (meaning, example); Prefix two segments per row (meaning, examples).
- Draw on a 210 x 297 mm transparent canvas at 15 px/mm, then downscale into the page image at export.
- Letter width per character: about 2.05 mm for Idioms prose, 1.62 mm for Prefix lists. Shrink a line only when it exceeds its rule.
- Ink: dark navy `rgb(34,44,86)`, stroke 0.30 mm, slight per-letter size and tilt variation, small baseline drift per line.
- Pen behaviour: width and darkness vary with stroke speed and slowly drifting pressure; a blob on about 1 stroke in 8 at pen-down, almost none at pen-up; occasional thin skips on fast strokes.
- A brighter, thicker pen is only for an explicit request; the default is the restrained navy above.

## 8. Print effect, then ink

- Rasterize the clean PDF at 400 dpi, soften about 0.1 mm, drop density to about 0.86 with uneven toner, add fine grain and rare specks, rebuild the PDF at JPEG quality 90.
- After that, draw the same page's handwriting PNG on top at full opacity. The ink must not be blurred or greyed with the print.
- Keep pages in the same order and count as the clean PDF.
- Pitfall: page files must sort correctly (`p-01.png`, not `p-1.png`) or the layers shift by one page.

## 9. Verify

- Render both PDFs and confirm page count equals the section count.
- Blend each rendered page over its rectified photo at about 50% and inspect header, footer, logo, figures and rules.
- Zoom into the header and first body line; correct the spec and rebuild until errors are within about 0.2-0.3 mm.
- Read the handwriting pages again; regenerate any line with a wrong or missing letter.
- Confirm the print PDF keeps blue ink, that the ink is sharper than the print, and that no handwriting sits on a page the user asked to keep blank.
- Check the .docx in LibreOffice. State that Word was not tested.

## 10. Deliver

- Version the files (`_v8`), copy .docx, PDF and `_print` PDF into `deliverables`, and remove superseded versions only after the new ones are verified.
- Unzip the .docx once and confirm fonts and images are inside.
- Report what was measured, what was verified and where, which pages are limited by curl or folds, and which lines still have a doubtful letter.

## Defaults that took several rounds to settle

| Setting | Value |
|---|---|
| Handwriting pages | all except the first and last, unless the user names a range |
| Ink colour | dark navy, almost blue-black |
| Stroke width | 0.30 mm |
| Blob rate | ~12% at pen-down, ~5% at pen-up |
| Handwriting size | about 13% smaller than a first natural fit |
| Print softening | ~0.1 mm at 400 dpi |
| Duplex shift | reproduced per page, about 2.4 mm on this job |

## Scripts

`scripts/` holds the exact scripts that produced the finished job. They contain hardcoded photo IDs, page maps and paths at the top; adapt those first.

| Script | Role |
|---|---|
| `rectify_pages.js` | find paper quad, rectify to A4, write `quads.json` |
| `measure_pages.js` | per-page measurements and annotated comparison crops |
| `extract_figures.js` | flatten and clean printed pictures to print greyscale |
| `build_docx.js` | build both .docx files from spec, pages and handwriting layers |
| `synthesize.py` | batch model generation with one primed style |
| `ocr.py`, `ocr_fix.py` | TrOCR read-back scoring and regeneration |
| `place_handwriting.js` | map answers to rules and draw the page layer |
| `oilpen.js` | stroke renderer: speed/pressure width, blobs, skips, ink colour |
| `print_effect.js` | printer degradation, then clean handwriting on top |
| `font_fallback_render.js` | font-based fallback only if the model cannot run |
| `verify_overlay.js` | 50% blend of render over photo |

Read `references/pipeline.md` for the exact commands, folder layout and JSON shapes.

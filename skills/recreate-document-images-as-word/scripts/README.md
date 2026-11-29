# Scripts

These are the scripts that produced the finished EN33102 worksheets. They are working reference implementations, not a library: each has a hardcoded page map, photo IDs or output prefix near the top.

Adapt before reuse:

- `rectify_pages.js`: `NAMES` list of photo ids.
- `measure_pages.js`: `MAP` of `[document, page, photo id, render name]`.
- `extract_figures.js`: `pics_in` source names and the `figure-spec.json` picture entries.
- `build_docx.js`: `figure-spec.json`, `pages.json`, `ph/` placeholders, section count, `hw/` naming.
- `synthesize.py`, `ocr_fix.py`, `ocr.py`: run from inside the cloned handwriting repo; paths to `data/`, `results/` and the checkpoint are relative.
- `place_handwriting.js`: job list (`idioms` pages 2-9, `ps` pages 2-4), `CW` per document, `XH`, `PENW`.
- `print_effect.js`: Poppler path and DPI.
- `verify_overlay.js`: photo/render paths are arguments.

Node dependencies: `docx pngjs jpeg-js pdf-lib @napi-rs/canvas opentype.js`.

The scripts write only inside their own work folder. `print_effect.js` creates and deletes `tmp_degrade/`; `build_docx.js` overwrites its output folder.

// Builds the two worksheet .docx files from measured spec values (mm, from rectified photos).
const fs = require('fs');
const path = require('path');
const d = require('docx');
const {
  Document, Packer, Paragraph, TextRun, Header, Footer, Table, TableRow, TableCell, WidthType,
  BorderStyle, AlignmentType, TabStopType, LeaderType, ImageRun, LineRuleType, TableLayoutType,
  HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom, TextWrappingType, PageBreak, VerticalAlign, FrameAnchorType,
} = d;

const SPEC = JSON.parse(fs.readFileSync(path.join(__dirname, 'figure-spec.json'), 'utf8'));
const mm = (v) => Math.round(v * 56.6929);           // twips
const emu = (v) => Math.round(v * 36000);            // EMU
const px = (v) => Math.round(v * 96 / 25.4);         // image size units (96 dpi px)
const S = SPEC.page;
const TEXT_W = S.width - S.marginLeft - S.marginRight;
const LINE = { line: Math.round(SPEC.type.lineExactPt * 20), lineRule: LineRuleType.EXACT, before: 0, after: 0 };
const FONT = SPEC.type.font;
const SZ = SPEC.type.sizePt * 2;
const NONE = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NOB = { top: NONE, bottom: NONE, left: NONE, right: NONE, insideHorizontal: NONE, insideVertical: NONE };
const RULE = { style: BorderStyle.SINGLE, size: SPEC.type.ruleEighthPt, color: '000000', space: 0 };
const ph = (n) => fs.readFileSync(path.join(__dirname, 'ph', n + '.png'));

const run = (text, o = {}) => new TextRun({ text, font: FONT, size: SZ, ...o });
const blank = () => para([]);
let breakNext = false, breakBefore = 0;
const pageBreak = (extraMm = 0) => { breakNext = true; breakBefore = extraMm; return null; };
const para = (children, o = {}) => { const p = new Paragraph({ spacing: { ...LINE, ...(breakNext && breakBefore ? { before: mm(breakBefore) } : {}) }, children: [].concat(children || []), ...(breakNext ? { pageBreakBefore: true } : {}), ...o }); breakNext = false; breakBefore = 0; return p; };
const EVEN = 0;
const PG = JSON.parse(fs.readFileSync(path.join(__dirname, 'pages.json'), 'utf8')); // per-page geometry measured from the photos

function header(G, pg) {
  const H = SPEC.header;
  const HLINE = { line: Math.round(G.linePt * 20), lineRule: LineRuleType.EXACT, before: 0, after: 0 };
  const logo = new ImageRun({
    type: 'png', data: ph('logo'),
    transformation: { width: px(G.logo.w), height: px(G.logo.h) },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: emu(G.logo.x) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: emu(pg.logoY) },
      wrap: { type: TextWrappingType.NONE }, allowOverlap: true,
    },
    altText: { name: 'School logo', description: 'School logo', title: 'Logo' },
  });
  const left = new TableCell({
    width: { size: mm(TEXT_W / 2), type: WidthType.DXA }, borders: NOB,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    children: [
      new Paragraph({ spacing: { ...HLINE, before: mm(H.leftDropMm) }, indent: { left: mm(H.textIndent) }, children: [run(H.left[0])] }),
      new Paragraph({ spacing: HLINE, indent: { left: mm(H.textIndent) }, children: [run(H.left[1])] }),
    ],
  });
  const right = new TableCell({
    width: { size: mm(TEXT_W / 2), type: WidthType.DXA }, borders: NOB,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
    children: H.right.map((t) => para(run(t), { alignment: AlignmentType.RIGHT })),
  });
  return new Header({
    children: [
      new Paragraph({ spacing: { line: 20, lineRule: LineRuleType.EXACT, before: 0, after: 0 }, children: [logo] }),
      new Table({
        width: { size: mm(TEXT_W), type: WidthType.DXA }, columnWidths: [mm(TEXT_W / 2), mm(TEXT_W / 2)],
        layout: TableLayoutType.FIXED, borders: NOB, rows: [new TableRow({ children: [left, right] })],
      }),
      new Paragraph({ spacing: { line: 20, lineRule: LineRuleType.EXACT }, children: [] }),
    ],
  });
}

function footer() {
  const F = SPEC.footer;
  const lineMm = F.lineExactPt * 25.4 / 72, topMm = S.height - S.footerDist - lineMm;
  const frame = {}; const lift = 0;
  return new Footer({
    children: [new Paragraph({ ...frame,
      spacing: { line: Math.round(F.lineExactPt * 20), lineRule: LineRuleType.EXACT, before: 0, after: mm(lift) },
      indent: { left: mm(F.indent) },
      children: [run(F.text, { italics: true, color: F.color })],
    })],
  });
}

const leaderTab = (pos, type = TabStopType.RIGHT) => ({ type, position: mm(pos), leader: LeaderType.UNDERSCORE });

// ---------- Idioms document ----------
function idiomsBody() {
  const I = SPEC.idioms;
  const pages = []; let out = [];
  // first page title block (no blank line above Name on this sheet)
  out.push(para([run('Name:'), run(' \t')], { indent: { left: mm(I.nameBlock.labelX) }, tabStops: [leaderTab(TEXT_W)] }));
  out.push(para([run('Class M.6/\t'), run(' No.\t')], {
    indent: { left: mm(I.nameBlock.labelX) },
    tabStops: [leaderTab(I.nameBlock.classLineEnd, TabStopType.LEFT), leaderTab(TEXT_W)],
  }));
  out.push(blank());
  out.push(para(run(I.title), { alignment: AlignmentType.CENTER }));
  out.push(para(run(I.direction)));
  I.pages.forEach((range, p) => {
    if (p > 0) { pages.push(out); out = []; }
    for (let n = range[0]; n <= range[1]; n++) {
      if (n !== range[0]) out.push(blank());
      out.push(para([run(`${n}. ${I.items[n - 1]} means `), run('\t')], { tabStops: [leaderTab(TEXT_W)] }));
      out.push(para([run('Ex: '), run('\t')], { tabStops: [leaderTab(TEXT_W)] }));
    }
  });
  // picture placeholders on the last page (floating, page-relative)
  const imgs = I.pictures.map((g) => new ImageRun({
    type: 'png', data: ph(g.id),
    transformation: { width: px(g.w), height: px(g.h), rotation: g.rot || 0 },
    floating: {
      horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: emu(g.x) },
      verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: emu(g.y + PG.idioms.pages[I.pages.length - 1].bodyDy) },
      wrap: { type: TextWrappingType.NONE }, allowOverlap: true,
    },
    altText: { name: 'IMG_' + g.id, description: g.label, title: g.label },
  }));
  out.push(para(imgs));
  pages.push(out);
  return pages;
}

// ---------- Prefix / Suffix / Root document ----------
function wordTable(rows, headerLabel) {
  const C = SPEC.ps.columns;
  const w = [C.labelEnd, C.meaningEnd - C.labelEnd, C.examplesStart - C.meaningEnd, C.examplesEnd - C.examplesStart, TEXT_W - C.examplesEnd];
  const cell = (i, children) => new TableCell({
    width: { size: mm(w[i]), type: WidthType.DXA }, borders: NOB, verticalAlign: VerticalAlign.TOP,
    margins: { top: 0, bottom: 0, left: 0, right: 0 }, children,
  });
  const cellC = (i, children) => new TableCell({ width: { size: mm(w[i]), type: WidthType.DXA }, borders: NOB, verticalAlign: VerticalAlign.CENTER, margins: { top: 0, bottom: 0, left: 0, right: 0 }, children });
  const ruled = (wmm) => [para(run('	'), { tabStops: [{ type: TabStopType.RIGHT, position: mm(wmm), leader: LeaderType.UNDERSCORE }] })];
  const trs = [];
  if (headerLabel) {
    trs.push(new TableRow({ cantSplit: true, children: [
      cell(0, [para(run(headerLabel), { indent: { left: mm(C.labelIndent) } })]),
      cell(1, [para(run('MEANING'), { indent: { left: mm(C.headIndent) } })]),
      cell(2, [blank()]),
      cell(3, [para(run('EXAMPLES (at least 3 words)'), { indent: { left: mm(C.headIndent) } })]),
      cell(4, [blank()]),
    ] }));
    trs.push(new TableRow({ children: [0, 1, 2, 3, 4].map((i) => cell(i, [blank()])) }));
  }
  rows.forEach((label) => trs.push(new TableRow({ cantSplit: true, children: [
    cell(0, [para(run(label), { indent: { left: mm(C.labelIndent), right: mm(C.labelEnd - C.labelIndent - C.labelTextWidth) } })]),
    cellC(1, ruled(w[1])), cell(2, [blank()]), cellC(3, ruled(w[3])), cell(4, [blank()]),
  ] })));
  return new Table({ width: { size: mm(TEXT_W), type: WidthType.DXA }, columnWidths: w.map(mm), layout: TableLayoutType.FIXED, borders: NOB, rows: trs });
}

function psBody() {
  const P = SPEC.ps;
  const pages = []; let out = [];
  out.push(blank());
  out.push(para([run('Name : '), run('\t')], { indent: { left: mm(P.nameBlock.nameX) }, tabStops: [leaderTab(TEXT_W)] }));
  out.push(para([run('Class: '), run('\t'), run(' No: '), run('\t')], {
    indent: { left: mm(P.nameBlock.classX) },
    tabStops: [leaderTab(P.nameBlock.classLineEnd, TabStopType.LEFT), leaderTab(TEXT_W)],
  }));
  out.push(blank());
  out.push(para(run(P.title), { alignment: AlignmentType.CENTER }));
  out.push(blank());
  P.pages.forEach((blocks, p) => {
    if (p > 0) { pages.push(out); out = []; }
    blocks.forEach((b, i) => {
      if (i > 0) for (let k = 0; k < b.gapBefore; k++) out.push(blank());
      out.push(wordTable(b.rows, b.head));
    });
  });
  pages.push(out);
  return pages;
}

function doc(pages, withFooter) {
  const G = PG[withFooter ? 'idioms' : 'ps'];
  const fontData = fs.readFileSync(path.join(__dirname, '..', 'tools', 'fonts', 'open-sans-v44-latin-regular.ttf'));
  return new Document({
    creator: 'EN33102', title: withFooter ? 'Worksheet: Idioms (15%)' : 'Worksheet: Prefix, Suffix, Root (5%)',
    fonts: [{ name: FONT, data: fontData }],
    styles: { default: { document: { run: { font: FONT, size: SZ }, paragraph: { spacing: LINE } } } },
    sections: pages.map((children, i) => { const pg = G.pages[i];
      const hwf = path.join(__dirname, 'hw', (withFooter ? 'idioms' : 'ps') + '-' + (i + 1) + '.png');
      if (fs.existsSync(hwf) && !process.env.NO_HW) children = [new Paragraph({ spacing: { line: 1, lineRule: LineRuleType.EXACT, before: 0, after: 0 }, children: [new ImageRun({ type: 'png', data: fs.readFileSync(hwf),
        transformation: { width: px(210), height: px(297) },
        floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: 0 }, verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: 0 }, wrap: { type: TextWrappingType.NONE }, allowOverlap: true, behindDocument: false },
        altText: { name: 'Handwriting', description: 'Handwritten answers (image layer)', title: 'Handwriting' } })] }), ...children];
      return {
      properties: { page: {
        size: { width: mm(S.width), height: mm(S.height) },
        margin: { top: mm(S.marginTop + pg.bodyDy), bottom: mm(S.marginBottom), left: mm(S.marginLeft), right: mm(S.marginRight), header: mm(S.headerDist + pg.headDy), footer: mm(pg.footDist) },
      } },
      headers: { default: header(G, pg) },
      ...(withFooter ? { footers: { default: footer() } } : {}),
      children,
    }; }),
  });
}

(async () => {
  const outDir = process.argv[2] || path.join(__dirname, 'out');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'Worksheet_Prefix_Suffix_Root.docx'), await Packer.toBuffer(doc(psBody(), false)));
  fs.writeFileSync(path.join(outDir, 'Worksheet_Idioms.docx'), await Packer.toBuffer(doc(idiomsBody(), true)));
  console.log('written', outDir);
})();

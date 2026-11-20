/* Allfold — Excel (.xlsx) import tests.

   An .xlsx is a ZIP of XML, so these build real archives — both stored and
   deflated — and check the reader against the traps that make a spreadsheet
   different from a CSV: a string cell that holds an *index*, a date that is a
   serial number, the 1900-vs-1904 epoch, a styled date against a styled number,
   and several sheets in one file. The end-to-end case runs the result through the
   same `buildImport` the CSV path uses.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { looksLikeZip, readWorkbook, serialToIso, unzip } from '../src/logic/xlsx.ts';
import { buildImport, guessMapping } from '../src/logic/import.ts';

/* ---------------- building a ZIP, by hand ---------------- */

const enc = new TextEncoder();

/** Raw-deflate some bytes, the way a workbook compresses its parts. */
async function deflate(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  w.write(bytes);
  w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

/** Build a ZIP archive from named entries. `store` writes an entry uncompressed,
    which is the other method a real archive may use. The reader does not check
    CRCs, so they are left zero. */
async function zipEntries(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = typeof e.data === 'string' ? enc.encode(e.data) : e.data;
    const method = e.store ? 0 : 8;
    const body = method === 0 ? data : await deflate(data);

    const local = new Uint8Array(30 + nameBytes.length + body.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, body.length, true); // compressed size
    lv.setUint32(22, data.length, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(body, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, body.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);
    centrals.push(central);

    offset += local.length;
  }

  const cdSize = centrals.reduce((n, c) => n + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);

  const total = offset + cdSize + eocd.length;
  const out = new Uint8Array(total);
  let p = 0;
  for (const l of locals) { out.set(l, p); p += l.length; }
  for (const c of centrals) { out.set(c, p); p += c.length; }
  out.set(eocd, p);
  return out;
}

/* ---------------- building a workbook ---------------- */

/** A sheet as rows of cells. Each cell is `{ v, t, s }`: value, type and style. */
function cellXml(ref, cell) {
  const t = cell.t ? ` t="${cell.t}"` : '';
  const s = cell.s !== undefined ? ` s="${cell.s}"` : '';
  return `<c r="${ref}"${t}${s}><v>${cell.v}</v></c>`;
}

function rowXml(r, cells) {
  const inner = cells.map(([ref, cell]) => cellXml(ref, cell)).join('');
  return `<row r="${r}">${inner}</row>`;
}

/** Assemble a workbook archive. `sheets` is `[{ name, rows: [ [ref, cell]… ] }]`,
    `shared` the shared-strings table, `cellXfs` the style definitions. */
async function buildXlsx({ sheets, shared = [], cellXfs = [], date1904 = false, store = false }) {
  const sheetTags = sheets
    .map((sh, i) => `<sheet name="${sh.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');
  const workbook = `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<workbookPr${date1904 ? ' date1904="1"' : ''}/><sheets>${sheetTags}</sheets></workbook>`;

  const relTags = sheets
    .map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`)
    .join('');
  const rels = `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relTags}</Relationships>`;

  const sst = `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${shared
    .map((s) => `<si><t>${s}</t></si>`)
    .join('')}</sst>`;

  const xfTags = cellXfs.map((numFmtId) => `<xf numFmtId="${numFmtId}"/>`).join('');
  const styles = `<styleSheet><cellXfs count="${cellXfs.length}">${xfTags}</cellXfs></styleSheet>`;

  const entries = [
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: rels },
    { name: 'xl/sharedStrings.xml', data: sst },
    { name: 'xl/styles.xml', data: styles },
    ...sheets.map((sh, i) => ({
      name: `xl/worksheets/sheet${i + 1}.xml`,
      data: `<worksheet><sheetData>${sh.rows.map(([r, cells]) => rowXml(r, cells)).join('')}</sheetData></worksheet>`,
    })),
  ];
  return zipEntries(store ? entries.map((e) => ({ ...e, store: true })) : entries);
}

/* ---------------- the ZIP reader ---------------- */

test('looksLikeZip spots an archive by its first bytes, not its name', () => {
  assert.equal(looksLikeZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04])), true);
  assert.equal(looksLikeZip(enc.encode('Date,Amount\n')), false);
  assert.equal(looksLikeZip(new Uint8Array(0)), false);
});

test('unzip reads stored and deflated entries', async () => {
  const bytes = await zipEntries([
    { name: 'stored.txt', data: 'plain', store: true },
    { name: 'packed.txt', data: 'compressed text' },
  ]);
  const files = await unzip(bytes);
  const dec = new TextDecoder('utf-8');
  assert.equal(dec.decode(files.get('stored.txt')), 'plain');
  assert.equal(dec.decode(files.get('packed.txt')), 'compressed text');
});

test('unzip throws on bytes that are not an archive', async () => {
  await assert.rejects(() => unzip(enc.encode('not a zip at all, no end record here')), /not an Excel workbook/);
});

/* ---------------- serial dates ---------------- */

test('serialToIso reads the 1900 epoch, absorbing the phantom leap day', () => {
  assert.equal(serialToIso(45292, false), '2024-01-01');
  assert.equal(serialToIso(46085, false), '2026-03-04');
  assert.equal(serialToIso(46085.5, false), '2026-03-04'); // time of day dropped
});

test('serialToIso reads the 1904 epoch', () => {
  assert.equal(serialToIso(43830, true), '2024-01-01');
  assert.equal(serialToIso(45292, true), '2028-01-02'); // the 1904 system is 1462 days behind
});

/* ---------------- reading a sheet ---------------- */

test('readWorkbook reads a shared-string cell through its index', async () => {
  const bytes = await buildXlsx({
    shared: ['Date', 'Payee', 'Coffee', '2026-03-04'],
    sheets: [{
      name: 'Ledger',
      rows: [
        [1, [['A1', { v: 0, t: 's' }], ['B1', { v: 1, t: 's' }]]],
        [2, [['A2', { v: 3, t: 's' }], ['B2', { v: 2, t: 's' }]]],
      ],
    }],
  });
  const { sheets } = await readWorkbook(bytes);
  assert.equal(sheets.length, 1);
  assert.deepEqual(sheets[0].headers, ['Date', 'Payee']);
  assert.deepEqual(sheets[0].rows, [['2026-03-04', 'Coffee']]);
  assert.deepEqual(sheets[0].rowLines, [2]);
});

test('readWorkbook reads a date cell as a date when its style says so', async () => {
  const bytes = await buildXlsx({
    shared: ['Date', 'Amount', 'Coffee'],
    // Style 1 is builtin 14 (a date); style 2 is a plain number.
    cellXfs: [0, 14, 0],
    sheets: [{
      name: 'Ledger',
      rows: [
        [1, [['A1', { v: 0, t: 's' }], ['B1', { v: 1, t: 's' }]]],
        [2, [['A2', { v: 46085, s: 1 }], ['B2', { v: -12.5, s: 2 }]]],
      ],
    }],
  });
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].rows, [['2026-03-04', '-12.5']]);
});

test('readWorkbook honours the 1904 date system', async () => {
  const bytes = await buildXlsx({
    date1904: true,
    shared: ['Date'],
    cellXfs: [0, 14],
    sheets: [{
      name: 'Ledger',
      rows: [
        [1, [['A1', { v: 0, t: 's' }]]],
        [2, [['A2', { v: 43830, s: 1 }]]],
      ],
    }],
  });
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].rows, [['2024-01-01']]);
});

test('readWorkbook treats a time-only style as a time, not a date', async () => {
  const bytes = await buildXlsx({
    shared: ['When'],
    // 18 is a builtin time format: it must not turn a serial into 1899-12-30.
    cellXfs: [0, 18],
    sheets: [{
      name: 'Ledger',
      rows: [
        [1, [['A1', { v: 0, t: 's' }]]],
        [2, [['A2', { v: 0.5, s: 1 }]]],
      ],
    }],
  });
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].rows, [['0.5']]);
});

test('readWorkbook reads a custom date format code', async () => {
  const xml = '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>' +
    '<cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="164"/></cellXfs></styleSheet>';
  const bytes = await zipEntries([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/styles.xml', data: xml },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c></row><row r="2"><c r="A2" s="1"><v>46085</v></c></row></sheetData></worksheet>' },
  ]);
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].rows, [['2026-03-04']]);
});

test('readWorkbook reads an inline string and a boolean', async () => {
  const bytes = await zipEntries([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c><c r="B1" t="inlineStr"><is><t>Paid</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>B&amp;B</t></is></c><c r="B2" t="b"><v>1</v></c></row></sheetData></worksheet>' },
  ]);
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].headers, ['Name', 'Paid']);
  assert.deepEqual(sheets[0].rows, [['B&B', 'TRUE']]);
});

test('readWorkbook skips a blank title row above the header', async () => {
  const bytes = await zipEntries([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="inlineStr"><is><t>My accounts 2026</t></is></c></row>' +
      '<row r="2"/>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><t>Date</t></is></c><c r="B3" t="inlineStr"><is><t>Amount</t></is></c></row>' +
      '<row r="4"><c r="A4" t="inlineStr"><is><t>2026-03-04</t></is></c><c r="B4"><v>-12.5</v></c></row>' +
      '</sheetData></worksheet>' },
  ]);
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].headers, ['Date', 'Amount']);
  assert.deepEqual(sheets[0].rows, [['2026-03-04', '-12.5']]);
  assert.deepEqual(sheets[0].rowLines, [4]);
});

test('readWorkbook reads several sheets, named', async () => {
  const bytes = await buildXlsx({
    sheets: [
      { name: 'Current', rows: [[1, [['A1', { v: 0, t: 's' }]]], [2, [['A2', { v: 1, t: 's' }]]]] },
      { name: 'Savings', rows: [[1, [['A1', { v: 0, t: 's' }]]], [2, [['A2', { v: 2, t: 's' }]]]] },
    ],
    shared: ['Date', '2026-03-04', '2026-03-05'],
  });
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets.map((s) => s.name), ['Current', 'Savings']);
  assert.deepEqual(sheets[0].rows, [['2026-03-04']]);
  assert.deepEqual(sheets[1].rows, [['2026-03-05']]);
});

test('readWorkbook pads a short row to the header width', async () => {
  const bytes = await zipEntries([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="inlineStr"><is><t>Date</t></is></c><c r="B1" t="inlineStr"><is><t>Amount</t></is></c><c r="C1" t="inlineStr"><is><t>Payee</t></is></c></row>' +
      '<row r="2"><c r="A2" t="inlineStr"><is><t>2026-03-04</t></is></c><c r="B2"><v>-1</v></c></row>' +
      '</sheetData></worksheet>' },
  ]);
  const { sheets } = await readWorkbook(bytes);
  assert.deepEqual(sheets[0].rows, [['2026-03-04', '-1', '']]);
});

/* ---------------- end to end, through the CSV path ---------------- */

test('an Excel sheet imports end to end through the same buildImport', async () => {
  const bytes = await buildXlsx({
    shared: ['Date', 'Amount', 'Payee', 'Category', 'Groceries', '2026-03-04'],
    cellXfs: [0, 14, 0],
    sheets: [{
      name: 'Current',
      rows: [
        [1, [['A1', { v: 0, t: 's' }], ['B1', { v: 1, t: 's' }], ['C1', { v: 2, t: 's' }], ['D1', { v: 3, t: 's' }]]],
        [2, [['A2', { v: 5, t: 's' }], ['B2', { v: -42.1, s: 2 }], ['C2', { v: 2, t: 's' }], ['D2', { v: 4, t: 's' }]]],
      ],
    }],
  });
  const { sheets } = await readWorkbook(bytes);
  const sheet = sheets[0];
  const categories = [{ id: 'c_gr', name: 'Groceries', emoji: '🛒', color: '#12a150' }];
  const built = buildImport(sheet, guessMapping(sheet.headers), 'GBP', categories);
  assert.equal(built.rows.length, 1);
  assert.equal(built.rows[0].date, '2026-03-04');
  assert.equal(built.rows[0].amount, -42.1);
  assert.equal(built.rows[0].cat, 'c_gr');
});

/* ---------------- hostile archives ---------------- */

/* The central directory declares each part's uncompressed size, so a bomb can
   be refused before a byte is inflated. Here a deflated part carries a tiny
   payload but a header claiming gigabytes: the cheap check refuses it outright. */
test('unzip refuses a part whose declared size is past the cap', async () => {
  const bytes = await zipEntries([{ name: 'xl/worksheets/sheet1.xml', data: '<a/>' }]);
  // Rewrite the central-directory uncompressed size to a huge value.
  const dv = new DataView(bytes.buffer);
  const eocd = bytes.length - 22;
  const cdOffset = dv.getUint32(eocd + 16, true);
  dv.setUint32(cdOffset + 24, 0x7fffffff, true);
  await assert.rejects(() => unzip(bytes), /too large to open/);
});

test('unzip refuses a deflated part that inflates past the cap', async () => {
  // 80 MB of a single repeated byte deflates to a few KB, well past the 64 MB
  // cap. The ceiling is hit while reading, so the whole thing is never built.
  const bomb = new Uint8Array(80 * 1024 * 1024).fill(65);
  const bytes = await zipEntries([{ name: 'xl/worksheets/sheet1.xml', data: bomb }]);
  await assert.rejects(() => unzip(bytes), /too large to open/);
});

test('unzip refuses an archive whose parts sum past the archive cap', async () => {
  // Each part is under the 64 MB per-entry cap, but three of them together
  // exceed the 128 MB archive cap. Without a shared budget the total would be
  // reached one part at a time — the whole point of the archive ceiling. The
  // same 48 MB source is reused so the test allocates it once.
  const part = new Uint8Array(48 * 1024 * 1024).fill(66);
  const entries = [0, 1, 2].map((i) => ({ name: `xl/part${i}.xml`, data: part }));
  const bytes = await zipEntries(entries);
  await assert.rejects(() => unzip(bytes), /too large to open/);
});

test('readWorkbook refuses an archive with too many parts', async () => {
  const entries = [];
  for (let i = 0; i < 5000; i++) entries.push({ name: `part${i}.xml`, data: '<a/>', store: true });
  const bytes = await zipEntries(entries);
  await assert.rejects(() => unzip(bytes), /too many parts/);
});

/* A cell reference of a few letters folds to an enormous column index. Without a
   bound, `cells[col]` would set the row array's length into the hundreds of
   millions and the blank-fill loop would walk every hole, exhausting memory. A
   reference past the spreadsheet's last column is dropped, not trusted. */
test('a cell reference past the last column does not blow up the row', async () => {
  const bytes = await zipEntries([
    { name: 'xl/workbook.xml', data: '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>' },
    { name: 'xl/_rels/workbook.xml.rels', data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: 'xl/worksheets/sheet1.xml', data: '<worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="inlineStr"><is><t>Payee</t></is></c><c r="B1" t="inlineStr"><is><t>Note</t></is></c></row>' +
      '<row r="2"><c r="ZZZZZZ1" t="inlineStr"><is><t>evil</t></is></c><c r="B2" t="inlineStr"><is><t>ok</t></is></c></row>' +
      '</sheetData></worksheet>' },
  ]);
  const { sheets } = await readWorkbook(bytes);
  // The out-of-range cell is gone; the good cell beside it survives, so the row
  // is one short, blank column — not hundreds of millions of them.
  assert.deepEqual(sheets[0].rows[0], ['', 'ok']);
});

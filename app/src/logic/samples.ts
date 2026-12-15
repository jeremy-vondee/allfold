/* Allfold — sample files, one per format the app can import.

   A person arriving at Import has a file from another app and no way to know what
   the app expects. These are that answer: one small, valid file in each of the
   five formats, built here rather than shipped as blobs, so they cannot drift
   from the readers that have to accept them. Every sample is produced by the same
   generators the tests use, so "the sample imports" is checked, not asserted.

   The five are the five the reader knows — CSV, QIF, OFX, Excel and JSON — and
   each is written the way the *real* thing from that app looks, not the way that
   is easiest to emit. The CSV is a bank export with a separate money-out column;
   the QIF is a ledger with a category path; the OFX is a bank statement in the
   SGML shape most banks still write; the workbook has a real date cell and a
   second sheet; the JSON is a dump whose keys disagree between records. A sample
   that only exercises the happy path would teach the wrong shape.

   Nothing here is in the user's ledger. A sample is a file to look at — the user
   downloads it and imports it if they want, exactly like a file from their bank.
   The backup sample is the one exception in type: it is this app's *own* file, so
   restoring it replaces the ledger, and the screen says so.

   Pure and DOM-free. The screen turns a sample into a download; the tests turn
   each one back through the matching reader and assert it imports. */

import { buildBackup } from './backup.ts';
import { demoData } from '../data/demo.ts';

/** A sample file: its name, and its bytes. Text formats carry UTF-8 bytes so the
    one download path in the screen handles every format the same way — an Excel
    workbook is bytes already, and a text file re-encoded to bytes is the same. */
export interface SampleFile {
  /** The format, for grouping and for the tests to pick the matching reader. */
  format: 'csv' | 'qif' | 'ofx' | 'xlsx' | 'json' | 'backup';
  /** The filename the download is given, extension and all. */
  name: string;
  /** One line saying what the file is, shown beside the download. */
  description: string;
  bytes: Uint8Array;
}

const enc = new TextEncoder();

/** Escape text for an XML part.

    The workbook sample writes `<si><t>` text and a `name="…"` attribute by hand,
    and the data it is pointed at is not XML-safe — the demo ledger alone holds
    `Stocks & Shares` and `Vanguard S&P 500 (Dist)`. An unescaped `&` makes the
    part not well-formed and Excel refuses the file; a payee holding `</t></si>`
    would inject structure into it. */
export function xmlEscape(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** The MIME a sample is served as, so a downloaded workbook is not mistaken for
    a text file by the browser. Only the workbook differs; the rest are text. */
export function sampleMime(format: SampleFile['format']): string {
  switch (format) {
    case 'csv': return 'text/csv';
    case 'qif': return 'text/plain';
    case 'ofx': return 'application/x-ofx';
    case 'xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case 'json':
    case 'backup': return 'application/json';
  }
}

/* ---------------- CSV: a bank export ---------------- */

/** A bank's CSV, with its own column names and a separate money-out column, so
    the mapping wizard has real work to do: "Paid out" is not "Amount", and the
    guess has to read the header rather than the position. */
export function sampleCsv(): string {
  return [
    'Date,Description,Paid out,Paid in,Balance',
    '2026-10-02,Tesco Express,12.40,,2829.22',
    '2026-10-03,Salary,,3120.00,5949.22',
    '2026-10-04,TfL Travel Charge,2.80,,5946.42',
    '2026-10-05,Pret A Manger,8.95,,5937.47',
    '2026-10-06,Amazon UK,34.99,,5902.48',
    '2026-10-08,Octopus Energy,88.10,,5814.38',
    '2026-10-09,Rent — Deansgate,1250.00,,4564.38',
    '2026-10-11,Sainsbury’s,47.20,,4517.18',
    '2026-10-12,Netflix,12.99,,4504.19',
  ].join('\n') + '\n';
}

/* ---------------- QIF: a ledger with a category path ---------------- */

/** A QIF ledger as an old finance app writes it: an account header, then records
    ending in `^`, each with a date, a signed amount, a payee and a category. The
    category is written as a path (`Food:Dining`) so the importer's leaf-name rule
    is exercised, and one transfer to another account is included so a `[Savings]`
    line is left as Uncategorised rather than invented. */
export function sampleQif(): string {
  return [
    '!Type:Bank',
    'D10/1/2026',
    'T-12.40',
    'PTesco Express',
    'LFood:Groceries',
    '^',
    'D10/3/2026',
    'T3120.00',
    'PSalary',
    'LSalary',
    '^',
    'D10/5/2026',
    'T-8.95',
    'PPret A Manger',
    'LEating Out',
    '^',
    'D10/9/2026',
    'T-1250.00',
    'PRent — Deansgate',
    'LBills & Utilities',
    '^',
    'D10/10/2026',
    'T-500.00',
    'PTo savings',
    'L[Savings]',
    '^',
  ].join('\n') + '\n';
}

/* ---------------- OFX: a bank statement, SGML shape ---------------- */

/** An OFX 1.x (SGML) statement, which is what most banks still emit: a header
    block, then tags that open and are never closed. Two transactions, one out and
    one in, so the sign is exercised. OFX carries no category, so both land
    Uncategorised — which is the point of showing it. */
export function sampleOfx(): string {
  return [
    'OFXHEADER:100',
    'DATA:OFXSGML',
    'VERSION:102',
    'SECURITY:NONE',
    'ENCODING:USASCII',
    'CHARSET:1252',
    '',
    '<OFX>',
    '<BANKMSGSRSV1>',
    '<STMTTRNRS>',
    '<STMTRS>',
    '<CURDEF>GBP',
    '<BANKACCTFROM>',
    '<ACCTID>00012345',
    '</BANKACCTFROM>',
    '<BANKTRANLIST>',
    '<STMTTRN>',
    '<TRNTYPE>DEBIT',
    '<DTPOSTED>20261004120000',
    '<TRNAMT>-34.99',
    '<FITID>202610040001',
    '<NAME>AMAZON UK',
    '<MEMO>Card payment',
    '</STMTTRN>',
    '<STMTTRN>',
    '<TRNTYPE>CREDIT',
    '<DTPOSTED>20261005120000',
    '<TRNAMT>250.00',
    '<FITID>202610050001',
    '<NAME>REFUND — JOHN LEWIS',
    '</STMTTRN>',
    '</BANKTRANLIST>',
    '<LEDGERBAL>',
    '<BALAMT>5799.63',
    '<DTASOF>20261031',
    '</LEDGERBAL>',
    '</STMTRS>',
    '</STMTTRNRS>',
    '</BANKMSGSRSV1>',
    '</OFX>',
  ].join('\n') + '\n';
}

/* ---------------- JSON: a dump whose records disagree ---------------- */

/** A JSON export as a script or another app writes it: an array of objects, but
    not tidy ones. The first record has a `note` the later ones lack, one amount
    is a number and one a string, and one record has no category at all — so the
    reader's union-of-keys and blank-cell rules are exercised, not assumed. */
export function sampleJson(): string {
  const records = [
    { date: '2026-10-02', description: 'Tesco Express', amount: -12.4, category: 'Groceries', note: 'weekly shop' },
    { date: '2026-10-03', description: 'Salary', amount: 3120, category: 'Salary' },
    { date: '2026-10-05', description: 'Pret A Manger', amount: '-8.95', category: 'Eating Out' },
    { date: '2026-10-06', description: 'Amazon UK', amount: -34.99, category: 'Shopping' },
  ];
  return JSON.stringify({ transactions: records }, null, 2) + '\n';
}

/* ---------------- XLSX: a workbook with a real date cell ---------------- */

/** Build an .xlsx as bytes, by hand.

    An .xlsx is a ZIP of XML parts, and this assembles the smallest archive a
    reader will accept: the workbook, its relationships, a shared-strings table, a
    styles part, and the sheets. The date is written as a *serial number* with a
    date style — the trap that makes a spreadsheet different from a CSV, and the
    one the sample exists to show works — rather than as a string that would read
    as a date by luck.

    Kept here, beside the samples, rather than importing the test's copy: the tests
    may not be shipped, and the samples must be buildable from the app. */

/** The Excel serial for a day, in the 1900 system. */
function excelSerial(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  const epoch = Date.UTC(1899, 11, 30);
  return Math.round((Date.UTC(y, m - 1, d) - epoch) / 86400000);
}

async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  // Copy into a plain ArrayBuffer: a subarray may sit on a shared buffer, which
  // the writer will not take.
  const buf = new ArrayBuffer(bytes.length);
  new Uint8Array(buf).set(bytes);
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  w.write(buf);
  w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

/** Assemble a ZIP archive from named entries. CRCs are left zero: the reader does
    not check them, and a real writer's checksum is not what this proves. */
async function zip(entries: { name: string; data: string }[]): Promise<Uint8Array> {
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;

  for (const e of entries) {
    const nameBytes = enc.encode(e.name);
    const data = enc.encode(e.data);
    const body = await deflateRaw(data);

    const local = new Uint8Array(30 + nameBytes.length + body.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 8, true); // deflate
    lv.setUint32(18, body.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(body, 30 + nameBytes.length);
    locals.push(local);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, 8, true);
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

  const out = new Uint8Array(offset + cdSize + eocd.length);
  let p = 0;
  for (const l of locals) { out.set(l, p); p += l.length; }
  for (const c of centrals) { out.set(c, p); p += c.length; }
  out.set(eocd, p);
  return out;
}

/** A spreadsheet export: a title row above the header (which the reader must
    step over), dates as styled serial numbers, and a second sheet, so the sheet
    picker has something to pick. */
export async function sampleXlsx(): Promise<Uint8Array> {
  const shared = [
    'Allfold sample export', // 0
    'Date', 'Payee', 'Amount', 'Category', // 1-4
    'Tesco Express', 'Pret A Manger', 'Amazon UK', // 5-7
    'Groceries', 'Eating Out', 'Shopping', // 8-10
    'Savings', 'Interest', // 11-12
  ];

  const strCell = (ref: string, i: number) => `<c r="${ref}" t="s"><v>${i}</v></c>`;
  const numCell = (ref: string, v: string, style = 0) => `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
  const row = (r: number, cells: string) => `<row r="${r}">${cells}</row>`;

  const ledger =
    row(1, strCell('A1', 0)) +
    row(2, strCell('A2', 1) + strCell('B2', 2) + strCell('C2', 3) + strCell('D2', 4)) +
    row(3, numCell('A3', String(excelSerial('2026-10-02')), 1) + strCell('B3', 5) + numCell('C3', '-12.4') + strCell('D3', 8)) +
    row(4, numCell('A4', String(excelSerial('2026-10-05')), 1) + strCell('B4', 6) + numCell('C4', '-8.95') + strCell('D4', 9)) +
    row(5, numCell('A5', String(excelSerial('2026-10-06')), 1) + strCell('B5', 7) + numCell('C5', '-34.99') + strCell('D5', 10));

  const savings =
    row(1, strCell('A1', 1) + strCell('B1', 2) + strCell('C1', 3)) +
    row(2, numCell('A2', String(excelSerial('2026-10-31')), 1) + strCell('B2', 11) + numCell('C2', '500')) +
    row(3, numCell('A3', String(excelSerial('2026-10-31')), 1) + strCell('B3', 12) + numCell('C3', '6.25'));

  const sheetTags = '<sheet name="Account" sheetId="1" r:id="rId1"/><sheet name="Savings" sheetId="2" r:id="rId2"/>';
  const workbook = `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetTags}</sheets></workbook>`;
  const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' +
    '</Relationships>';
  const sst = `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${shared.map((t) => `<si><t>${xmlEscape(t)}</t></si>`).join('')}</sst>`;
  // Style 1 is builtin id 14, a date, so a serial in that style reads as a date.
  const styles = '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>';

  return zip([
    { name: 'xl/workbook.xml', data: workbook },
    { name: 'xl/_rels/workbook.xml.rels', data: rels },
    { name: 'xl/sharedStrings.xml', data: sst },
    { name: 'xl/styles.xml', data: styles },
    { name: 'xl/worksheets/sheet1.xml', data: `<worksheet><sheetData>${ledger}</sheetData></worksheet>` },
    { name: 'xl/worksheets/sheet2.xml', data: `<worksheet><sheetData>${savings}</sheetData></worksheet>` },
  ]);
}

/* ---------------- backup: this app's own file ---------------- */

/** A backup of the demo ledger — the app's own file, in the app's own shape. The
    one sample that is *not* foreign: restoring it replaces the ledger, which is
    what makes it useful for trying restore without risking the user's own data
    (they can save a real backup first). */
export function sampleBackup(): string {
  return buildBackup(demoData(), new Date('2026-11-08T12:00:00Z'));
}

/* ---------------- the set ---------------- */

/** Every import sample, in the order the reader lists its formats. Built as a
    function rather than a constant because the workbook is asynchronous (it
    deflates its parts). */
export async function importSamples(): Promise<SampleFile[]> {
  return [
    { format: 'csv', name: 'allfold-sample-bank.csv', description: 'A bank’s CSV export — separate money-out and money-in columns', bytes: enc.encode(sampleCsv()) },
    { format: 'qif', name: 'allfold-sample-account.qif', description: 'A QIF account — dates, signed amounts and category paths', bytes: enc.encode(sampleQif()) },
    { format: 'ofx', name: 'allfold-sample-statement.ofx', description: 'An OFX bank statement — the SGML shape most banks write', bytes: enc.encode(sampleOfx()) },
    { format: 'xlsx', name: 'allfold-sample-workbook.xlsx', description: 'An Excel workbook — real date cells and a second sheet', bytes: await sampleXlsx() },
    { format: 'json', name: 'allfold-sample-export.json', description: 'A JSON export from another app — records whose keys differ', bytes: enc.encode(sampleJson()) },
  ];
}

/** The backup sample, as a downloadable file. Separate from `importSamples`
    because it belongs on the backup screen, not the import screen: it is the
    app's own file, not a foreign one. */
export function backupSample(): SampleFile {
  return {
    format: 'backup',
    name: 'allfold-sample-backup.json',
    description: 'A backup of the sample data — try Restore without touching your own data',
    bytes: enc.encode(sampleBackup()),
  };
}

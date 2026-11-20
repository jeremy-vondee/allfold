/* Allfold — invoice CSV tests.

   The CSV is the data-file sibling of the PDF: a table to open in a spreadsheet,
   not a document to send on. Two things matter, and both are checked here rather
   than asserted:

   - The writer is the exact inverse of the reader. `import.ts` already knows how to
     read RFC 4180 (a quoted field may hold a comma, a newline or a doubled quote);
     `csv.ts` writes the same rules. So the strongest test is a round trip — write a
     table, read it back with `parseCsv`, and require the values to survive. A
     quoting bug is invisible until a payee contains a comma, which is exactly the
     case that must not slip through.
   - The invoice's own facts become the right columns. The amount is a bare number
     and the currency its own column, so a spreadsheet can sum it; a formatted
     "£1,250.50" would be text, and its comma a second delimiter.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { csvBytes, csvCell, csvRow, csvText } from '../src/logic/csv.ts';
import { parseCsv } from '../src/logic/import.ts';
import { INVOICE_DETAIL_FIELDS } from '../src/types.ts';
import {
  INVOICE_CSV_HEADERS, invoiceCsvBytes, invoiceCsvFilename,
} from '../src/logic/invoiceCsv.ts';

/** The bytes decoded as UTF-8 text, so a test can read what a spreadsheet would
    read. */
function asText(bytes) {
  return new TextDecoder('utf-8').decode(bytes);
}

const invoice = {
  id: 'inv_1',
  payee: 'Acme Design Co',
  amount: 1250.5,
  currency: 'GBP',
  due: '2026-12-01',
  note: 'November retainer',
};

/* ---------------- the writer ---------------- */

test('a plain cell is left alone, so the file reads well', () => {
  assert.equal(csvCell('Acme Design Co'), 'Acme Design Co');
  assert.equal(csvCell(1250.5), '1250.5');
  assert.equal(csvCell(0), '0');
});

test('a cell is quoted only when it has to be', () => {
  assert.equal(csvCell('a,b'), '"a,b"', 'a comma forces quotes');
  assert.equal(csvCell('a"b'), '"a""b"', 'a quote is doubled inside quotes');
  assert.equal(csvCell('a\nb'), '"a\nb"', 'a newline forces quotes');
  assert.equal(csvCell('a\r\nb'), '"a\r\nb"', 'CRLF forces quotes');
});

test('an absent cell is empty, not the word undefined', () => {
  assert.equal(csvCell(undefined), '');
  assert.equal(csvCell(null), '');
});

test('a row joins its cells, and a table is a header then the rows', () => {
  assert.equal(csvRow(['a', 'b', 'c']), 'a,b,c');
  assert.equal(csvText(['x', 'y'], [[1, 2], [3, 4]]), 'x,y\n1,2\n3,4\n');
});

test('the text carries no BOM and LF endings, so it round-trips through the reader', () => {
  const text = csvText(['x', 'y'], [[1, 2]]);
  assert.equal(text.charCodeAt(0), 'x'.charCodeAt(0), 'no byte-order mark');
  assert.ok(!text.includes('\r'), 'LF only — CRLF is the download form, not the text');
});

test('the download bytes carry CRLF rows and no byte-order mark', () => {
  const bytes = csvBytes(['x', 'y'], [[1, 2]]);
  assert.notDeepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf], 'no BOM to show as a stray symbol');
  assert.equal(asText(bytes).charCodeAt(0), 'x'.charCodeAt(0), 'the first heading is the first byte');
  assert.ok(asText(bytes).includes('x,y\r\n'), 'rows are CRLF');
});

/* ---------------- CSV injection ---------------- */

/* A spreadsheet reads a cell starting `=`, `+`, `-` or `@` as a formula, and the
   download is the only path a spreadsheet opens — so that is the path that has to
   make one inert. `csvText` must NOT, because it is the inverse of `parseCsv` and
   the round trip above depends on it being exact. */

test('a cell a spreadsheet would run as a formula is made inert in the download', () => {
  const hostile = [
    '=HYPERLINK("http://evil.example","Click to pay")',
    '+1+1',
    '-2+3',
    '@SUM(1+9)',
    '\t=cmd',
  ];
  for (const value of hostile) {
    const cell = asText(csvBytes(['payee'], [[value]])).split('\r\n')[1];
    // Strip RFC 4180 quoting first: the guard must be the cell's first character,
    // not merely somewhere in the text.
    assert.equal(cell.replace(/^"/, '')[0], "'", `no leading apostrophe for: ${value}`);
  }
});

test('the value is still readable — only its evaluation is stopped', () => {
  const value = '=HYPERLINK("http://evil.example","Click to pay")';
  const cell = asText(csvBytes(['payee'], [[value]])).split('\r\n')[1];
  const back = parseCsv(`payee\n${cell}\n`).rows[0][0];
  assert.equal(back, `'${value}`, 'the text is intact behind the apostrophe, so nothing is silently lost');
});

/* A formula can hide behind a control character as well as behind nothing: a
   cell whose *first* character is a line break reaches the spreadsheet as a
   formula on the next line, and the guard that only looks at the first character
   must see it. This is the gap the security review found — tab was covered, CR
   and LF were not — and it must stay closed. The assertion reads the raw bytes,
   because splitting on CRLF would itself hide a leading CR. */
test('a cell that hides a formula behind a leading line break is made inert', () => {
  for (const value of ['\r=cmd', '\n=cmd', '\t=cmd']) {
    const raw = asText(csvBytes(['payee'], [[value]]));
    // Drop the header record, then any RFC 4180 opening quote, and read the
    // first character of the cell itself.
    const body = raw.split('\r\n').slice(1).join('\r\n');
    const cell = body.startsWith('"') ? body.slice(1) : body;
    assert.equal(cell[0], "'", `no leading apostrophe for: ${JSON.stringify(value)}`);
  }
});

test('a value that merely contains a newline is not treated as a formula', () => {
  // The guard is about the *first* character. A multi-line note is ordinary text
  // and must not gain an apostrophe.
  const raw = asText(csvBytes(['note'], [['line one\nline two']]));
  assert.ok(!raw.includes("'"), 'an interior newline must not trigger the guard');
});

test('an ordinary cell is untouched, so the file still reads well', () => {
  assert.equal(asText(csvBytes(['payee'], [['Acme Design Co']])).split('\r\n')[1], 'Acme Design Co');
  assert.equal(asText(csvBytes(['payee'], [['Smith, Jones & Co']])).split('\r\n')[1], '"Smith, Jones & Co"');
});

test('a negative amount is a number, not a formula, so it is left alone', () => {
  // `amount` is typed `number`. Prefixing it would corrupt a real value, and a
  // number cannot carry a formula.
  assert.equal(asText(csvBytes(['amount'], [[-5]])).split('\r\n')[1], '-5');
  assert.equal(asText(csvBytes(['amount'], [[-1250.5]])).split('\r\n')[1], '-1250.5');
  // The same text arriving as a string is attacker-influenced, so it is guarded.
  assert.equal(asText(csvBytes(['payee'], [['-5']])).split('\r\n')[1], "'-5");
});

test('a hostile header is made inert too, not only the body', () => {
  // The guard used to cover `rows` alone, leaving the header row as the one live
  // formula in the file. Both lists are static today; this keeps the next
  // data-driven heading safe.
  const raw = asText(csvBytes(['=cmd|calc'], [['ok']]));
  const header = raw.split('\r\n')[0];
  assert.equal(header.replace(/^"/, '')[0], "'", 'the heading must be guarded');
});

test('a non-string that stringifies to a formula is guarded, not passed through', () => {
  // `spreadsheetSafe` used to return anything that was not a primitive string
  // untouched, and `csvCell` then stringified it — so an array or a boxed String
  // reached the sheet live. The check now runs on the text the sheet will read.
  const hostile = [['=1+1'], { toString: () => '=1+1' }, new String('=1+1')];
  for (const value of hostile) {
    const cell = asText(csvBytes(['payee'], [[value]])).split('\r\n')[1];
    assert.equal(cell.replace(/^"/, '')[0], "'", `no leading apostrophe for: ${String(value)}`);
  }
});

test('the text form is not neutralised, because it round-trips through the reader', () => {
  assert.equal(csvText(['payee'], [['=SUM(A1)']]), 'payee\n=SUM(A1)\n');
});

test('an invoice whose payee is a formula exports it inert', () => {
  const bytes = invoiceCsvBytes({ ...invoice, payee: '=HYPERLINK("http://evil.example","x")' });
  const cell = asText(bytes).split('\r\n')[1].split(',')[0];
  // The payee holds a comma, so RFC 4180 quotes it; the guard is inside the quotes.
  assert.equal(cell.replace(/^"/, '')[0], "'", 'the payee is inert in the file a spreadsheet opens');
  assert.ok(cell.includes('HYPERLINK'), 'and still names the payee it was given');
});

/* ---------------- the round trip ---------------- */

test('what is written is what the reader reads back, commas and all', () => {
  const rows = [
    ['Acme, Inc', 'note with "quotes"', 'multi\nline'],
    ['Ó Súilleabháin & Co.', '£1,250.50', 'plain'],
  ];
  const back = parseCsv(csvText(['payee', 'note', 'extra'], rows));
  assert.deepEqual(back.headers, ['payee', 'note', 'extra']);
  assert.deepEqual(back.rows, rows.map((r) => r.map(String)));
});

/* ---------------- the invoice table ---------------- */

test('an invoice becomes one row under a fixed header', () => {
  const table = parseCsv(asText(invoiceCsvBytes(invoice)));
  assert.deepEqual(table.headers, [...INVOICE_CSV_HEADERS]);
  const expected = ['Acme Design Co', '1250.5', 'GBP', 'in', '2026-12-01', '', 'Outstanding', 'November retainer'];
  // The base facts come first; every optional detail is a trailing column, empty
  // when the invoice does not carry it.
  assert.equal(table.rows[0].length, expected.length + INVOICE_DETAIL_FIELDS.length);
  assert.deepEqual(table.rows[0].slice(0, expected.length), expected);
  assert.ok(table.rows[0].slice(expected.length).every((c) => c === ''), 'a simple invoice leaves every detail column empty');
});

test('the optional details become their own columns, in the spec order', () => {
  const table = parseCsv(asText(invoiceCsvBytes({
    ...invoice,
    details: { number: 'INV-0042', email: 'accounts@acme.co', terms: 'Due within 30 days' },
  })));
  const at = (name) => table.headers.indexOf(name);
  assert.equal(table.rows[0][at('number')], 'INV-0042');
  assert.equal(table.rows[0][at('email')], 'accounts@acme.co');
  assert.equal(table.rows[0][at('terms')], 'Due within 30 days');
  assert.equal(table.rows[0][at('po')], '', 'a detail that was not given is empty, not missing');
});

test('the amount is a bare number and the currency its own column', () => {
  const table = parseCsv(asText(invoiceCsvBytes({ ...invoice, amount: 1234.5, currency: 'NGN' })));
  const [, amount, currency] = table.rows[0];
  assert.equal(amount, '1234.5', 'a number a spreadsheet can sum, not a formatted string');
  assert.equal(currency, 'NGN');
  assert.ok(!amount.includes(','), 'no thousands separator — it would be a second delimiter');
  assert.ok(!amount.includes('£'), 'no symbol — the currency is the column beside it');
});

test('the direction is its own column, and an absent one reads as in', () => {
  const table = (inv) => parseCsv(asText(invoiceCsvBytes(inv)));
  const at = (name) => table(invoice).headers.indexOf(name);
  // The fixture carries no direction, which is what every invoice did before
  // direction existed — it is money owed to you, so it reads "in".
  const incoming = table(invoice).rows[0][at('direction')];
  assert.equal(incoming, 'in');
  const outgoing = table({ ...invoice, direction: 'out' }).rows[0][at('direction')];
  assert.equal(outgoing, 'out');
  // The amount is positive either way: the direction says which way it runs, and
  // a spreadsheet filters on the word rather than on a sign.
  const [, amount] = table({ ...invoice, direction: 'out' }).rows[0];
  assert.equal(amount, '1250.5');
});

test('a settled invoice carries the day it came in and reads Paid', () => {
  const table = parseCsv(asText(invoiceCsvBytes({ ...invoice, paid: '2026-11-20' })));
  const at = (name) => table.headers.indexOf(name);
  assert.equal(table.rows[0][at('paid')], '2026-11-20');
  assert.equal(table.rows[0][at('status')], 'Paid');
});

test('a payee with a comma survives the round trip as one cell', () => {
  const table = parseCsv(asText(invoiceCsvBytes({ ...invoice, payee: 'Smith, Jones & Co' })));
  assert.equal(table.rows[0][0], 'Smith, Jones & Co');
  assert.equal(table.rows[0].length, INVOICE_CSV_HEADERS.length, 'the comma did not split the row');
});

test('the bytes for download are the text with CRLF and no BOM', () => {
  const bytes = invoiceCsvBytes(invoice);
  assert.equal(asText(bytes).charCodeAt(0), 'p'.charCodeAt(0), 'starts at the first heading, not a BOM');
  assert.ok(asText(bytes).startsWith([...INVOICE_CSV_HEADERS].join(',')));
});

/* ---------------- filenames ---------------- */

test('a filename names the payee and the due date, so a folder sorts', () => {
  assert.equal(invoiceCsvFilename(invoice), 'invoice-acme-design-co-2026-12-01.csv');
  assert.equal(invoiceCsvFilename({ ...invoice, payee: '!!!' }), 'invoice-invoice-2026-12-01.csv');
});

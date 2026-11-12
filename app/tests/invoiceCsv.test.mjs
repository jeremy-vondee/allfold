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
import {
  INVOICE_CSV_HEADERS, invoiceCsvBytes, invoiceCsvFilename, invoiceCsvText, invoicesCsvBytes, invoicesCsvFilename, invoicesCsvText,
} from '../src/logic/invoiceCsv.ts';

/** The bytes decoded as UTF-8 text, with a leading byte-order mark removed, so a
    test can read what a spreadsheet would read. */
function asText(bytes) {
  const s = new TextDecoder('utf-8').decode(bytes);
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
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

test('the download bytes carry a UTF-8 BOM and CRLF rows, so Excel opens them right', () => {
  const bytes = csvBytes(['x', 'y'], [[1, 2]]);
  assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf], 'starts with a BOM');
  assert.ok(asText(bytes).includes('x,y\r\n'), 'rows are CRLF');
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
  const table = parseCsv(invoiceCsvText(invoice));
  assert.deepEqual(table.headers, [...INVOICE_CSV_HEADERS]);
  assert.deepEqual(table.rows, [['Acme Design Co', '1250.5', 'GBP', '2026-12-01', '', 'Outstanding', 'November retainer']]);
});

test('the amount is a bare number and the currency its own column', () => {
  const table = parseCsv(invoiceCsvText({ ...invoice, amount: 1234.5, currency: 'NGN' }));
  const [, amount, currency] = table.rows[0];
  assert.equal(amount, '1234.5', 'a number a spreadsheet can sum, not a formatted string');
  assert.equal(currency, 'NGN');
  assert.ok(!amount.includes(','), 'no thousands separator — it would be a second delimiter');
  assert.ok(!amount.includes('£'), 'no symbol — the currency is the column beside it');
});

test('a settled invoice carries the day it came in and reads Paid', () => {
  const table = parseCsv(invoiceCsvText({ ...invoice, paid: '2026-11-20' }));
  const [, , , , paid, status] = table.rows[0];
  assert.equal(paid, '2026-11-20');
  assert.equal(status, 'Paid');
});

test('a payee with a comma survives the round trip as one cell', () => {
  const table = parseCsv(invoiceCsvText({ ...invoice, payee: 'Smith, Jones & Co' }));
  assert.equal(table.rows[0][0], 'Smith, Jones & Co');
  assert.equal(table.rows[0].length, INVOICE_CSV_HEADERS.length, 'the comma did not split the row');
});

test('the whole list is one table: every invoice, header once', () => {
  const all = [invoice, { ...invoice, id: 'inv_2', payee: 'Studio Lambert', amount: 850, paid: '2026-11-05' }];
  const table = parseCsv(invoicesCsvText(all));
  assert.deepEqual(table.headers, [...INVOICE_CSV_HEADERS]);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[0][0], 'Acme Design Co');
  assert.equal(table.rows[1][0], 'Studio Lambert');
  assert.equal(table.rows[1][5], 'Paid');
});

test('a list with no invoices is still a valid file — the header alone', () => {
  const table = parseCsv(invoicesCsvText([]));
  assert.deepEqual(table.headers, [...INVOICE_CSV_HEADERS]);
  assert.equal(table.rows.length, 0);
});

test('the bytes for download are the text with a BOM, both for one and for all', () => {
  for (const bytes of [invoiceCsvBytes(invoice), invoicesCsvBytes([invoice])]) {
    assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
    assert.ok(asText(bytes).startsWith([...INVOICE_CSV_HEADERS].join(',')));
  }
});

/* ---------------- filenames ---------------- */

test('a filename names the payee and the due date, so a folder sorts', () => {
  assert.equal(invoiceCsvFilename(invoice), 'invoice-acme-design-co-2026-12-01.csv');
  assert.equal(invoiceCsvFilename({ ...invoice, payee: '!!!' }), 'invoice-invoice-2026-12-01.csv');
});

test('the list filename carries the day it was made', () => {
  assert.equal(invoicesCsvFilename('2026-11-12'), 'invoices-2026-11-12.csv');
});

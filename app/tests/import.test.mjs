/* Allfold — CSV import tests.

   The importer's whole job is to be honest about a file it did not write, so
   these pin the parts that are easy to get quietly wrong: a quoted field with a
   comma or a newline inside it, a European number, a trailing minus, a date in
   each of the shapes an export uses, and — the point of the feature — that a row
   it cannot read is reported rather than dropped.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildImport, detectDelimiter, guessMapping, isMappingUsable, parseAmount, parseCsv, parseDate,
} from '../src/logic/import.ts';

/* ---------------- parsing ---------------- */

test('parseCsv reads a plain file into headers and rows', () => {
  const t = parseCsv('Date,Amount,Payee\n2026-03-04,-12.50,Coffee\n2026-03-05,3000,Salary\n');
  assert.deepEqual(t.headers, ['Date', 'Amount', 'Payee']);
  assert.deepEqual(t.rows, [
    ['2026-03-04', '-12.50', 'Coffee'],
    ['2026-03-05', '3000', 'Salary'],
  ]);
  assert.equal(t.delimiter, ',');
});

test('parseCsv keeps a delimiter inside a quoted field', () => {
  const t = parseCsv('Date,Payee\n2026-03-04,"Tesco, London"\n');
  assert.deepEqual(t.rows, [['2026-03-04', 'Tesco, London']]);
});

test('parseCsv keeps a newline inside a quoted field', () => {
  const t = parseCsv('Date,Payee\n2026-03-04,"Two\nlines"\n');
  assert.equal(t.rows.length, 1);
  assert.equal(t.rows[0][1], 'Two\nlines');
});

test('parseCsv unescapes a doubled quote', () => {
  const t = parseCsv('Date,Payee\n2026-03-04,"The ""best"" coffee"\n');
  assert.equal(t.rows[0][1], 'The "best" coffee');
});

test('parseCsv accepts CRLF and a trailing blank line', () => {
  const t = parseCsv('Date,Amount\r\n2026-03-04,-1\r\n\r\n');
  assert.deepEqual(t.rows, [['2026-03-04', '-1']]);
});

test('parseCsv pads a short row to the header width', () => {
  const t = parseCsv('Date,Amount,Payee\n2026-03-04,-1\n');
  assert.deepEqual(t.rows, [['2026-03-04', '-1', '']]);
});

test('detectDelimiter picks a semicolon for a European header', () => {
  assert.equal(detectDelimiter('Datum;Betrag;Empfänger\n'), ';');
  assert.equal(detectDelimiter('Date\tAmount\n'), '\t');
  assert.equal(detectDelimiter('Date,Amount\n'), ',');
});

/* ---------------- mapping ---------------- */

test('guessMapping reads the usual headers', () => {
  const m = guessMapping(['Date', 'Amount', 'Payee', 'Category']);
  assert.equal(m.date, 0);
  assert.equal(m.amount, 1);
  assert.equal(m.payee, 2);
  assert.equal(m.category, 3);
  assert.ok(isMappingUsable(m));
});

test('guessMapping never assigns one column to two fields', () => {
  const m = guessMapping(['Date', 'Amount', 'Name']);
  // "Amount" is the amount column; it must not also be taken as debit/credit.
  assert.equal(m.amount, 1);
  assert.notEqual(m.debit, 1);
  assert.notEqual(m.credit, 1);
});

test('guessMapping recognises a debit/credit pair', () => {
  const m = guessMapping(['Date', 'Paid out', 'Paid in']);
  assert.equal(m.debit, 1);
  assert.equal(m.credit, 2);
  assert.equal(m.amount, null);
  assert.ok(isMappingUsable(m));
});

test('a mapping with no amount column is not usable', () => {
  assert.equal(isMappingUsable({ date: 0, amount: null, debit: null, credit: null, payee: 1, category: null }), false);
});

/* ---------------- amount parsing ---------------- */

test('parseAmount reads the common shapes', () => {
  assert.equal(parseAmount('12.50', 'GBP'), 12.5);
  assert.equal(parseAmount('-12.50', 'GBP'), -12.5);
  assert.equal(parseAmount('12.50-', 'GBP'), -12.5);
  assert.equal(parseAmount('(12.50)', 'GBP'), -12.5);
  assert.equal(parseAmount('£12.50', 'GBP'), 12.5);
  assert.equal(parseAmount('GBP 12.50', 'GBP'), 12.5);
  assert.equal(parseAmount('1,234.56', 'GBP'), 1234.56);
});

test('parseAmount reads a European number using the currency decimal count', () => {
  // 2 decimals: the comma is the decimal point, the dot is grouping.
  assert.equal(parseAmount('1.234,56', 'EUR'), 1234.56);
  assert.equal(parseAmount('1.234', 'EUR'), 1234);
});

test('parseAmount treats every separator as grouping for a 0-decimal currency', () => {
  assert.equal(parseAmount('1,234', 'JPY'), 1234);
  assert.equal(parseAmount('1.234', 'JPY'), 1234);
  assert.equal(parseAmount('¥1,234', 'JPY'), 1234);
});

test('parseAmount returns NaN for junk', () => {
  assert.ok(Number.isNaN(parseAmount('', 'GBP')));
  assert.ok(Number.isNaN(parseAmount('—', 'GBP')));
});

/* ---------------- date parsing ---------------- */

test('parseDate reads ISO, slashed, dotted and named dates', () => {
  assert.equal(parseDate('2026-03-04'), '2026-03-04');
  assert.equal(parseDate('2026-03-04T09:15:00Z'), '2026-03-04');
  assert.equal(parseDate('04/03/2026'), '2026-03-04');
  assert.equal(parseDate('04.03.2026'), '2026-03-04');
  assert.equal(parseDate('4 Mar 2026'), '2026-03-04');
  assert.equal(parseDate('Mar 4, 2026'), '2026-03-04');
});

test('parseDate reads day-first, but flips when the first number cannot be a day', () => {
  // 25 cannot be a month, so it must be the day regardless of the order.
  assert.equal(parseDate('25/03/2026'), '2026-03-25');
  assert.equal(parseDate('03/25/2026'), '2026-03-25');
});

test('parseDate rejects an impossible date rather than rolling it over', () => {
  assert.equal(parseDate('2026-02-31'), null);
  assert.equal(parseDate('not a date'), null);
  assert.equal(parseDate(''), null);
});

/* ---------------- building the import ---------------- */

const TABLE = parseCsv(
  'Date,Amount,Payee,Category\n' +
    '2026-03-04,-12.50,Coffee,Food\n' +
    '2026-03-05,3000,Salary,Income\n' +
    '2026-03-06,-8,Bus,Mystery\n' +
    'nonsense,-1,Bad,Food\n' +
    '2026-03-07,0,Zero,Food\n',
);

const CATS = [
  { id: 'c_food', name: 'Food' },
  { id: 'c_income', name: 'Income' },
  { id: 'c_deleted', name: 'Old', deleted: true },
];

test('buildImport turns readable rows into transactions', () => {
  const r = buildImport(TABLE, guessMapping(TABLE.headers), 'GBP', CATS);
  assert.equal(r.rows.length, 3);
  const first = r.rows[0];
  assert.equal(first.line, 2);
  assert.equal(first.date, '2026-03-04');
  assert.equal(first.amount, -12.5);
  assert.equal(first.payee, 'Coffee');
  assert.equal(first.cat, 'c_food');
  assert.equal(r.rows[1].amount, 3000);
  assert.equal(r.rows[1].cat, 'c_income');
});

test('buildImport reports the rows it cannot use, with a reason', () => {
  const r = buildImport(TABLE, guessMapping(TABLE.headers), 'GBP', CATS);
  assert.equal(r.skipped.length, 2);
  assert.equal(r.skipped[0].line, 5); // the unreadable date
  assert.match(r.skipped[0].reason, /date/i);
  assert.equal(r.skipped[1].line, 6); // the zero amount
});

test('buildImport names a category the file uses but the app does not have', () => {
  const r = buildImport(TABLE, guessMapping(TABLE.headers), 'GBP', CATS);
  assert.deepEqual(r.unmatchedCategories, [{ name: 'Mystery', count: 1 }]);
  const mystery = r.rows.find((x) => x.payee === 'Bus');
  assert.equal(mystery.cat, '');
  assert.equal(mystery.unmatchedCategory, 'Mystery');
});

test('buildImport never files a row under a deleted category', () => {
  const table = parseCsv('Date,Amount,Category\n2026-03-04,-1,Old\n');
  const r = buildImport(table, guessMapping(table.headers), 'GBP', CATS);
  assert.equal(r.rows[0].cat, '');
  assert.deepEqual(r.unmatchedCategories, [{ name: 'Old', count: 1 }]);
});

test('buildImport negates a debit column and keeps a credit column positive', () => {
  const table = parseCsv('Date,Paid out,Paid in\n2026-03-04,12.50,\n2026-03-05,,3000\n');
  const r = buildImport(table, guessMapping(table.headers), 'GBP', CATS);
  assert.equal(r.rows[0].amount, -12.5);
  assert.equal(r.rows[1].amount, 3000);
});

/* ---------------- the whole path the screen runs ---------------- */

// The screen's path is parse -> guess the mapping -> build rows -> one mutation.
// These run that path end to end over raw file text, so a change to any link
// that breaks the next one is caught here rather than only in the browser.
test('a bank CSV imports end to end and moves the balance by its total', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const text = [
    'Date,Payee,Amount,Category',
    '2026-03-01,Tesco,-42.10,Groceries',
    '2026-03-02,Work,3000.00,Salary',
  ].join('\n');
  const table = parseCsv(text);
  const mapping = guessMapping(table.headers);
  assert.equal(isMappingUsable(mapping), true);

  const categories = [
    { id: 'c_gr', name: 'Groceries', emoji: '🛒', color: '#12a150' },
    { id: 'c_sa', name: 'Salary', emoji: '💼', color: '#12a150' },
  ];
  const built = buildImport(table, mapping, 'GBP', categories);
  assert.equal(built.rows.length, 2);
  assert.equal(built.rows[0].cat, 'c_gr');
  assert.equal(built.rows[0].amount, -42.1);

  const d = {
    wallets: [], categories,
    accounts: [{ id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 100 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const r = importFiles(d, [{ accountId: 'a1', rows: built.rows }], true);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.transactions.length, 2);
  assert.equal(r.data.accounts[0].balance, 100 - 42.1 + 3000);
});

test('a file whose category the app lacks creates it on the way in', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const table = parseCsv('Date,Payee,Amount,Category\n2026-03-01,Bus,-2.50,Transport\n');
  const built = buildImport(table, guessMapping(table.headers), 'GBP', []);
  assert.equal(built.rows[0].unmatchedCategory, 'Transport');

  const d = {
    wallets: [], categories: [],
    accounts: [{ id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 0 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const r = importFiles(
    d,
    [{ accountId: 'a1', rows: built.rows.map((x) => ({ date: x.date, amount: x.amount, payee: x.payee, cat: x.cat, catName: x.unmatchedCategory })) }],
    true,
  );
  assert.equal(r.ok, true, JSON.stringify(r));
  const transport = r.data.categories.find((c) => c.name === 'Transport');
  assert.ok(transport);
  assert.equal(r.data.transactions[0].cat, transport.id);
});

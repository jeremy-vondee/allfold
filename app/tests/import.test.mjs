/* Allfold — import tests (CSV, QIF and OFX).

   The importer's whole job is to be honest about a file it did not write, so
   these pin the parts that are easy to get quietly wrong: a quoted field with a
   comma or a newline inside it, a European number, a trailing minus, a date in
   each of the shapes an export uses, a QIF record with a repeated field, an OFX
   file in either of its two shapes — and, the point of the feature, that a row it
   cannot read is reported rather than dropped. Excel and JSON each have their own
   file (`xlsx.test.mjs`, `json.test.mjs`); both share this mapping path, so their
   number and date parsing is covered here.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildImport, buildImportFromOfx, buildImportFromQif, detectAccountType, detectCurrency, detectDelimiter, detectFormat,
  groupImport, guessMapping, isMappingUsable, parseAmount, parseDirectionSign, parseCsv, parseDate, parseOfx, parseOfxDate, parseQif, parseQifDate,
  statesCurrency, accountNameFor, accountsForCurrency, rescopeAccount,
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
  assert.equal(isMappingUsable({ date: 0, amount: null, debit: null, credit: null, type: null, payee: 1, note: null, category: null, currency: null, account: null }), false);
});

test('guessMapping reads a Note column apart from the payee', () => {
  const m = guessMapping(['Date', 'Amount', 'Payee', 'Note']);
  assert.equal(m.payee, 2);
  assert.equal(m.note, 3);
  assert.notEqual(m.payee, m.note);
});

test('guessMapping reads the Account and Currency columns', () => {
  const m = guessMapping(['Date', 'Account', 'Amount', 'Currency']);
  assert.equal(m.account, 1);
  assert.equal(m.currency, 3);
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

test('parseAmount reads a decimal with fewer digits than the currency', () => {
  // A spreadsheet stores a true number, so "42.1" is 42.1 — not 421. A full group
  // of three after the separator is still grouping, so "1.234" stays 1234.
  assert.equal(parseAmount('42.1', 'GBP'), 42.1);
  assert.equal(parseAmount('42.12', 'GBP'), 42.12);
  assert.equal(parseAmount('7.5', 'EUR'), 7.5);
  assert.equal(parseAmount('1.234', 'GBP'), 1234);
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

test('buildImport reads a row’s own currency, so two currencies are not lumped', () => {
  const table = parseCsv('Date,Amount,Currency\n2026-03-04,10,GHS\n2026-03-05,20,USD\n');
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  assert.equal(r.rows[0].currency, 'GHS');
  assert.equal(r.rows[1].currency, 'USD');
});

test('buildImport drops a currency the app does not recognise, leaving the file’s own', () => {
  const table = parseCsv('Date,Amount,Currency\n2026-03-04,10,ZZZ\n');
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  assert.equal(r.rows[0].currency, undefined);
});

test('buildImport reads a row’s own account name', () => {
  const table = parseCsv('Date,Amount,Account\n2026-03-04,10,Cash\n2026-03-05,20,Bank\n');
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  assert.equal(r.rows[0].account, 'Cash');
  assert.equal(r.rows[1].account, 'Bank');
});

test('buildImport falls back to the note column for the payee when it is blank', () => {
  const table = parseCsv('Date,Amount,Payee,Note\n2026-03-04,10,,Bought coffee\n2026-03-05,20,Tesco,Weekly shop\n');
  const r = buildImport(table, guessMapping(table.headers), 'GBP', CATS);
  assert.equal(r.rows[0].payee, 'Bought coffee');
  assert.equal(r.rows[1].payee, 'Tesco');
});

/* ---------------- grouping one file into several accounts ---------------- */

test('groupImport splits a two-currency file into one group per account, in file order', () => {
  const table = parseCsv(
    'Date,Amount,Currency,Account\n' +
      '2026-03-04,10,GHS,Cash\n' +
      '2026-03-05,20,USD,Bank\n' +
      '2026-03-06,30,GHS,Cash\n',
  );
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  const groups = groupImport(r.rows, 'GHS', '', [{ id: 'a1', name: 'Cash', currency: 'GHS' }]);
  assert.equal(groups.length, 2);
  // File order: Cash (GHS) first, then Bank (USD).
  assert.equal(groups[0].accountId, 'a1');
  assert.equal(groups[0].currency, 'GHS');
  assert.equal(groups[0].rows.length, 2);
  assert.equal(groups[1].accountId, '');
  assert.equal(groups[1].currency, 'USD');
  assert.equal(groups[1].accountName, 'Bank');
  assert.equal(groups[1].rows.length, 1);
});

test('groupImport reuses an existing account by name and currency, and makes a new one otherwise', () => {
  const table = parseCsv('Date,Amount,Currency,Account\n2026-03-04,10,GHS,Cash\n2026-03-05,20,GHS,Cash\n');
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  const groups = groupImport(r.rows, 'GHS', '', [{ id: 'a9', name: 'cash', currency: 'GHS' }]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].accountId, 'a9'); // matched case-insensitively
});

test('groupImport keeps a single-currency file in the chosen account', () => {
  const table = parseCsv('Date,Amount\n2026-03-04,10\n2026-03-05,20\n');
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  const groups = groupImport(r.rows, 'GHS', 'a1', [{ id: 'a1', name: 'Current', currency: 'GHS' }]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].accountId, 'a1');
  assert.equal(groups[0].rows.length, 2);
});

// The import screen lets the user drop an individual account a file names, so
// each group needs an identity that is stable across a re-render and unique
// within the file — keying a removed group on its index would shift the moment
// another group is removed.
test('groupImport gives each group a key that is unique and independent of position', () => {
  const table = parseCsv(
    'Date,Amount,Currency,Account\n' +
      '2026-03-04,10,GHS,Cash\n' +
      '2026-03-05,20,USD,Bank\n' +
      '2026-03-06,30,GHS,Cash\n',
  );
  const r = buildImport(table, guessMapping(table.headers), 'GHS', CATS);
  const groups = groupImport(r.rows, 'GHS', '', [{ id: 'a1', name: 'Cash', currency: 'GHS' }]);
  assert.equal(groups.length, 2);
  assert.equal(typeof groups[0].key, 'string');
  assert.ok(groups[0].key.length > 0);
  assert.notEqual(groups[0].key, groups[1].key, 'keys are unique within a file');

  // The same rows group to the same key regardless of order, so a key is an
  // identity and not a position.
  const reversed = groupImport([...r.rows].reverse(), 'GHS', '', [{ id: 'a1', name: 'Cash', currency: 'GHS' }]);
  assert.deepEqual(
    [...groups.map((g) => g.key)].sort(),
    [...reversed.map((g) => g.key)].sort(),
  );
});


/* ---------------- the all-income import bug ---------------- */

// A file whose only amount column is named "Debit Amount" used to be read as a
// single *signed* amount: the broad `/amount/i` hint claimed the debit column
// before the debit/credit pair was considered, so a "Debit Amount"/"Credit
// Amount" export imported the credit rows and silently dropped every debit. The
// pair now wins, so both directions land with the right sign.
test('a "Debit Amount"/"Credit Amount" export reads both directions, not just the credit', () => {
  const table = parseCsv(
    'Date,Description,Debit Amount,Credit Amount,Balance\n' +
      '2026-03-04,Coffee,3.20,,996.80\n' +
      '2026-03-05,Salary,,2500.00,3496.80\n',
  );
  const m = guessMapping(table.headers);
  assert.equal(m.debit, 2);
  assert.equal(m.credit, 3);
  assert.equal(m.amount, null);
  const r = buildImport(table, m, 'GBP', CATS);
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[0].amount, -3.2);
  assert.equal(r.rows[1].amount, 2500);
});

// A file that writes every amount positive and puts the direction in a "Type"
// column used to import as all income, because the column was ignored entirely.
// The type now signs the amount — this is the exact "reads everything as income
// even when there are deductions" report.
test('a positive amount column is signed by a Debit/Credit type column', () => {
  const table = parseCsv(
    'Date,Type,Amount,Description\n' +
      '2026-03-04,DEBIT,3.20,Coffee\n' +
      '2026-03-05,CREDIT,2500.00,Salary\n',
  );
  const m = guessMapping(table.headers);
  assert.equal(m.amount, 2);
  assert.equal(m.type, 1);
  const r = buildImport(table, m, 'GBP', CATS);
  assert.equal(r.rows[0].amount, -3.2);
  assert.equal(r.rows[1].amount, 2500);
});

test('a Type column that is not a direction leaves the amount’s own sign alone', () => {
  const table = parseCsv('Date,Type,Amount\n2026-03-04,Visa,-3.20\n');
  const m = guessMapping(table.headers);
  assert.equal(m.type, 1);
  const r = buildImport(table, m, 'GBP', CATS);
  assert.equal(r.rows[0].amount, -3.2);
});

// A bank export that spells the direction column "Income/Expense" — as the
// user's file does — used to be ignored, so every positive amount read as
// income. It is a direction column like "Type" and must be claimed.
test('an "Income/Expense" column is read as the direction column', () => {
  const table = parseCsv(
    'Date,Category,Income/Expense,Description,Amount\n' +
      '2026-03-04,Food,Expense,Coffee,3.20\n' +
      '2026-03-05,Salary,Income,Salary,2500.00\n',
  );
  const m = guessMapping(table.headers);
  assert.equal(m.type, 2);
  assert.equal(m.amount, 4);
  const r = buildImport(table, m, 'GBP', CATS);
  assert.equal(r.rows[0].amount, -3.2);
  assert.equal(r.rows[1].amount, 2500);
});

test('guessMapping reads the paired direction headers in either order and spacing', () => {
  for (const header of ['Income/Expense', 'Income / Expense', 'Expense/Income', 'Money Out/In', 'Dr/Cr', 'Debit/Credit']) {
    const m = guessMapping(['Date', header, 'Amount']);
    assert.equal(m.type, 1, `${header} should be the direction column`);
    assert.equal(m.amount, 2, `${header} must not steal the amount column`);
  }
});

// A single "Debit/Credit" column names a direction per row. `/^debit/i` also
// matches it, so it used to be claimed as the debit column and the file read as
// having no amount at all — every row skipped.
test('a single "Debit/Credit" column imports both directions', () => {
  const table = parseCsv('Date,Debit/Credit,Amount,Description\n2026-03-04,Debit,3.20,Coffee\n2026-03-05,Credit,2500.00,Salary\n');
  const m = guessMapping(table.headers);
  assert.equal(m.type, 1);
  assert.equal(m.amount, 2);
  assert.equal(m.debit, null);
  const r = buildImport(table, m, 'GBP', CATS);
  assert.equal(r.rows[0].amount, -3.2);
  assert.equal(r.rows[1].amount, 2500);
});

// A "Paid out"/"Paid in" pair must still win when a direction column is absent,
// and the broad debit pattern must fall through to it rather than stop at nothing.
test('the debit/credit pair is still read when there is no direction column', () => {
  const m = guessMapping(['Date', 'Paid out', 'Paid in', 'Description']);
  assert.equal(m.debit, 1);
  assert.equal(m.credit, 2);
  assert.equal(m.type, null);
});

test('parseDirectionSign reads the words and codes, and neither for anything else', () => {
  assert.equal(parseDirectionSign('Debit'), -1);
  assert.equal(parseDirectionSign('WITHDRAWAL'), -1);
  assert.equal(parseDirectionSign('DR'), -1);
  assert.equal(parseDirectionSign('Credit'), 1);
  assert.equal(parseDirectionSign('Deposit'), 1);
  assert.equal(parseDirectionSign('CR'), 1);
  assert.equal(parseDirectionSign('Visa'), 0);
  assert.equal(parseDirectionSign(''), 0);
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

test('a two-currency file creates an account per currency and moves each balance', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const table = parseCsv(
    'Date,Amount,Currency,Account\n' +
      '2026-03-01,10,GHS,Cash\n' +
      '2026-03-02,20,USD,Bank\n' +
      '2026-03-03,30,GHS,Cash\n',
  );
  const built = buildImport(table, guessMapping(table.headers), 'GHS', []);
  const accounts = [{ id: 'a1', name: 'Cash', currency: 'GHS' }];
  const groups = groupImport(built.rows, 'GHS', '', accounts);

  const d = {
    wallets: [], categories: [],
    accounts: [{ id: 'a1', walletId: 'w1', name: 'Cash', emoji: '💵', type: 'Bank', currency: 'GHS', balance: 0 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const r = importFiles(
    d,
    groups.map((g) => ({
      accountId: g.accountId,
      currency: g.currency,
      accountName: g.accountName,
      rows: g.rows.map((x) => ({ date: x.date, amount: x.amount, payee: x.payee, cat: x.cat })),
    })),
    false,
  );
  assert.equal(r.ok, true, JSON.stringify(r));
  // Two accounts: the existing GHS "Cash" and a new USD "Bank".
  assert.equal(r.data.accounts.length, 2);
  const cash = r.data.accounts.find((a) => a.id === 'a1');
  const bank = r.data.accounts.find((a) => a.currency === 'USD');
  assert.ok(bank);
  assert.equal(bank.name, 'Bank');
  assert.equal(cash.balance, 40); // 10 + 30
  assert.equal(bank.balance, 20);
  assert.equal(r.data.transactions.length, 3);
  // Every row's currency matches its account's.
  for (const t of r.data.transactions) {
    const acc = r.data.accounts.find((a) => a.id === t.accountId);
    assert.equal(acc.currency, built.rows.find((x) => x.amount === t.amount).currency);
  }
});

/* ---------------- QIF ---------------- */

// A QIF ledger: !Type:Bank, then records ending in ^. The dates are month-first
// (the QIF spec), the amount is signed, and L names the category.
const QIF = [
  '!Type:Bank',
  'D3/4/2026',
  'T-12.50',
  'PCoffee',
  'LFood',
  '^',
  'D3/5/2026',
  'T3000.00',
  'PSalary',
  'LIncome',
  '^',
  'D13/3/2026',
  'T-8.00',
  'PBus',
  'LMystery',
  '^',
  'Dnot-a-date',
  'T-1.00',
  'PBad',
  '^',
  'D3/7/2026',
  'T0.00',
  'PZero',
  '^',
  '^',
].join('\n');

test('detectFormat tells QIF from CSV by the file itself, not its name', () => {
  assert.equal(detectFormat(QIF), 'qif');
  assert.equal(detectFormat('!Type:Bank\nD1/1/2026\nT-1\n^\n'), 'qif');
  assert.equal(detectFormat('Date,Amount\n2026-03-04,-1\n'), 'csv');
  assert.equal(detectFormat('one lone line'), null);
});

test('parseQif reads records and their fields', () => {
  const records = parseQif(QIF);
  assert.equal(records.length, 5);
  assert.equal(records[0].fields.D[0], '3/4/2026');
  assert.equal(records[0].fields.T[0], '-12.50');
  assert.equal(records[0].fields.P[0], 'Coffee');
  assert.equal(records[0].fields.L[0], 'Food');
  assert.equal(records[0].line, 2);
});

test('parseQif keeps a repeated field, in order', () => {
  const records = parseQif('!Type:Bank\nD1/1/2026\nT-1\nAline one\nAline two\n^\n');
  assert.deepEqual(records[0].fields.A, ['line one', 'line two']);
});

test('parseQif drops the non-ledger sections of a file', () => {
  // A category list and a memorized list are in the same file as the ledger;
  // only the ledger records should come out.
  const text = [
    '!Type:Cat', 'NFood', '^',
    '!Type:Memorized', 'PCoffee', 'T-2', '^',
    '!Type:Bank', 'D3/4/2026', 'T-12.50', 'PCoffee', '^',
  ].join('\n');
  const records = parseQif(text);
  assert.equal(records.length, 1);
  assert.equal(records[0].fields.P[0], 'Coffee');
});

test('parseQif drops an account definition list', () => {
  const text = ['!Account', 'NAssets:Current', 'TBank', '^', '!Type:Bank', 'D3/4/2026', 'T-1', '^'].join('\n');
  const records = parseQif(text);
  assert.equal(records.length, 1);
});

test('parseQifDate reads month-first, two-digit years and ISO', () => {
  assert.equal(parseQifDate('3/4/2026'), '2026-03-04');
  assert.equal(parseQifDate('3/4/26'), '2026-03-04');
  assert.equal(parseQifDate('3/4/99'), '1999-03-04');
  assert.equal(parseQifDate('2026-03-04'), '2026-03-04');
  // The first number cannot be a month, so it must be the day.
  assert.equal(parseQifDate('25/3/2026'), '2026-03-25');
  assert.equal(parseQifDate('nope'), null);
});

test('buildImportFromQif turns records into transactions', () => {
  const records = parseQif(QIF);
  const r = buildImportFromQif(records, 'GBP', CATS);
  assert.equal(r.rows.length, 3);
  assert.equal(r.rows[0].date, '2026-03-04');
  assert.equal(r.rows[0].amount, -12.5);
  assert.equal(r.rows[0].payee, 'Coffee');
  assert.equal(r.rows[0].cat, 'c_food');
  assert.equal(r.rows[1].amount, 3000);
  assert.equal(r.rows[1].cat, 'c_income');
});

test('buildImportFromQif reports the records it cannot use, with a reason', () => {
  const r = buildImportFromQif(parseQif(QIF), 'GBP', CATS);
  assert.equal(r.skipped.length, 2);
  assert.match(r.skipped[0].reason, /date/i);
  assert.match(r.skipped[1].reason, /amount/i);
});

test('buildImportFromQif names a category the app does not have', () => {
  const r = buildImportFromQif(parseQif(QIF), 'GBP', CATS);
  assert.deepEqual(r.unmatchedCategories, [{ name: 'Mystery', count: 1 }]);
  const bus = r.rows.find((x) => x.payee === 'Bus');
  assert.equal(bus.cat, '');
  assert.equal(bus.unmatchedCategory, 'Mystery');
});

test('buildImportFromQif takes the leaf of a nested category path', () => {
  const records = parseQif('!Type:Bank\nD3/4/2026\nT-1\nPLunch\nLFood:Dining out\n^\n');
  const r = buildImportFromQif(records, 'GBP', CATS);
  // "Dining out" is not a category here, but the leaf is what is matched, not
  // the whole path — so it is reported by its own name.
  assert.deepEqual(r.unmatchedCategories, [{ name: 'Dining out', count: 1 }]);
});

test('buildImportFromQif leaves a transfer out of the category, it is not one', () => {
  const records = parseQif('!Type:Bank\nD3/4/2026\nT-500\nPTo savings\nL[Savings]\n^\n');
  const r = buildImportFromQif(records, 'GBP', CATS);
  assert.equal(r.rows[0].cat, '');
  assert.equal(r.rows[0].unmatchedCategory, undefined);
  assert.deepEqual(r.unmatchedCategories, []);
});

test('a QIF file imports end to end and moves the balance by its total', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const text = ['!Type:Bank', 'D3/1/2026', 'T-42.10', 'PTesco', 'LGroceries', '^', 'D3/2/2026', 'T3000.00', 'PWork', 'LSalary', '^'].join('\n');
  assert.equal(detectFormat(text), 'qif');
  const categories = [
    { id: 'c_gr', name: 'Groceries', emoji: '🛒', color: '#12a150' },
    { id: 'c_sa', name: 'Salary', emoji: '💼', color: '#12a150' },
  ];
  const built = buildImportFromQif(parseQif(text), 'GBP', categories);
  assert.equal(built.rows.length, 2);
  assert.equal(built.rows[0].cat, 'c_gr');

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

/* ---------------- OFX ---------------- */

// An OFX 1.x (SGML) statement: header block, then tags that open and are never
// closed. Only the STMTTRN blocks are transactions; the account and the ledger
// balance around them are not.
const OFX_SGML = [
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
  '<DTPOSTED>20260304120000',
  '<TRNAMT>-12.50',
  '<FITID>202603040001',
  '<NAME>COFFEE SHOP',
  '<MEMO>Card payment',
  '</STMTTRN>',
  '<STMTTRN>',
  '<TRNTYPE>CREDIT',
  '<DTPOSTED>20260305000000',
  '<TRNAMT>3000.00',
  '<FITID>202603050001',
  '<NAME>SALARY',
  '</STMTTRN>',
  '</BANKTRANLIST>',
  '<LEDGERBAL>',
  '<BALAMT>2987.50',
  '<DTASOF>20260331',
  '</LEDGERBAL>',
  '</STMTRS>',
  '</STMTTRNRS>',
  '</BANKMSGSRSV1>',
  '</OFX>',
].join('\n');

// The same statement in the OFX 2.x (XML) shape, where every tag is closed.
const OFX_XML = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE"?>',
  '<OFX>',
  '  <BANKMSGSRSV1>',
  '    <STMTTRNRS>',
  '      <STMTRS>',
  '        <CURDEF>GBP</CURDEF>',
  '        <BANKTRANLIST>',
  '          <STMTTRN>',
  '            <TRNTYPE>DEBIT</TRNTYPE>',
  '            <DTPOSTED>20260304120000</DTPOSTED>',
  '            <TRNAMT>-12.50</TRNAMT>',
  '            <FITID>202603040001</FITID>',
  '            <NAME>COFFEE SHOP</NAME>',
  '          </STMTTRN>',
  '        </BANKTRANLIST>',
  '      </STMTRS>',
  '    </STMTTRNRS>',
  '  </BANKMSGSRSV1>',
  '</OFX>',
].join('\n');

test('detectFormat tells OFX from the file itself, in both its shapes', () => {
  assert.equal(detectFormat(OFX_SGML), 'ofx');
  assert.equal(detectFormat(OFX_XML), 'ofx');
  assert.equal(detectFormat(QIF), 'qif');
  assert.equal(detectFormat('Date,Amount\n2026-03-04,-1\n'), 'csv');
});

test('parseOfx reads STMTTRN blocks and their leaf fields, in SGML', () => {
  const records = parseOfx(OFX_SGML);
  assert.equal(records.length, 2);
  assert.equal(records[0].fields.DTPOSTED, '20260304120000');
  assert.equal(records[0].fields.TRNAMT, '-12.50');
  assert.equal(records[0].fields.NAME, 'COFFEE SHOP');
  assert.equal(records[1].fields.NAME, 'SALARY');
  assert.ok(records[0].line > 0);
});

test('parseOfx reads the same fields from the closed XML shape', () => {
  const records = parseOfx(OFX_XML);
  assert.equal(records.length, 1);
  assert.equal(records[0].fields.NAME, 'COFFEE SHOP');
  assert.equal(records[0].fields.TRNAMT, '-12.50');
});

test('parseOfx keeps only the transactions, not the account or the balance', () => {
  const records = parseOfx(OFX_SGML);
  assert.equal(records.length, 2);
  assert.equal(records[0].fields.ACCTID, undefined);
  assert.equal(records[0].fields.BALAMT, undefined);
});

test('parseOfx reports the line each record starts on, across the file', () => {
  // The line is found by scanning forward once, not by counting newlines from
  // the top of the file per record. Both must agree on every record's line.
  const lines = ['OFXHEADER:100', '<OFX>', '<STMTTRN>', '<NAME>A', '</STMTTRN>',
    '<STMTTRN>', '<NAME>B', '</STMTTRN>', '<STMTTRN>', '<NAME>C', '</STMTTRN>'];
  const records = parseOfx(lines.join('\n'));
  assert.deepEqual(records.map((r) => r.line), [3, 6, 9]);
  assert.deepEqual(records.map((r) => r.fields.NAME), ['A', 'B', 'C']);
});

test('parseOfx reads a large statement without rescanning the file per record', () => {
  // The line for each record used to be counted from offset 0, so parsing was
  // O(records × size): a few thousand records blocked the thread for seconds.
  // One forward pass makes this finish promptly; 8,000 records would take
  // seconds under the old quadratic scan and is milliseconds now.
  const parts = ['OFXHEADER:100', '<OFX>', '<BANKTRANLIST>'];
  for (let i = 0; i < 8000; i++) {
    parts.push('<STMTTRN>', `<FITID>${i}`, '<TRNAMT>-1.00', '<NAME>X', '</STMTTRN>');
  }
  parts.push('</BANKTRANLIST>');
  const start = Date.now();
  const records = parseOfx(parts.join('\n'));
  assert.equal(records.length, 8000);
  assert.equal(records[7999].fields.FITID, '7999');
  assert.ok(records[0].line < records[7999].line, 'lines increase through the file');
  assert.ok(Date.now() - start < 2000, 'large statement parsed well under the quadratic blow-up');
});

test('parseOfx decodes the entities a payee name may carry', () => {
  const text = '<STMTTRN>\n<DTPOSTED>20260304\n<TRNAMT>-1.00\n<NAME>B&amp;B &lt;Stores&gt;\n</STMTTRN>';
  const records = parseOfx(text);
  assert.equal(records[0].fields.NAME, 'B&B <Stores>');
});

test('parseOfxDate reads the OFX date, with time and zone ignored', () => {
  assert.equal(parseOfxDate('20260304'), '2026-03-04');
  assert.equal(parseOfxDate('20260304120000'), '2026-03-04');
  assert.equal(parseOfxDate('20260304120000[0:GMT]'), '2026-03-04');
});

test('parseOfxDate rejects an impossible or unreadable date', () => {
  assert.equal(parseOfxDate('20261304'), null);
  assert.equal(parseOfxDate('not-a-date'), null);
  assert.equal(parseOfxDate('2026-03-04'), null);
});

test('buildImportFromOfx turns transactions into rows, signed and uncategorised', () => {
  const r = buildImportFromOfx(parseOfx(OFX_SGML));
  assert.equal(r.rows.length, 2);
  assert.deepEqual(
    r.rows.map((row) => [row.date, row.amount, row.payee, row.cat]),
    [
      ['2026-03-04', -12.5, 'COFFEE SHOP', ''],
      ['2026-03-05', 3000, 'SALARY', ''],
    ],
  );
  assert.equal(r.skipped.length, 0);
  assert.equal(r.unmatchedCategories.length, 0);
});

test('buildImportFromOfx falls back to the memo when there is no name', () => {
  const text = '<STMTTRN>\n<DTPOSTED>20260304\n<TRNAMT>-1.00\n<MEMO>Contactless\n</STMTTRN>';
  const r = buildImportFromOfx(parseOfx(text));
  assert.equal(r.rows[0].payee, 'Contactless');
});

test('buildImportFromOfx reports the transactions it cannot use, with a reason', () => {
  const text = [
    '<STMTTRN>', '<DTPOSTED>20260304', '<TRNAMT>-1.00', '<NAME>Good', '</STMTTRN>',
    '<STMTTRN>', '<DTPOSTED>garbage', '<TRNAMT>-2.00', '<NAME>BadDate', '</STMTTRN>',
    '<STMTTRN>', '<DTPOSTED>20260305', '<TRNAMT>0.00', '<NAME>Zero', '</STMTTRN>',
  ].join('\n');
  const r = buildImportFromOfx(parseOfx(text));
  assert.equal(r.rows.length, 1);
  assert.equal(r.rows[0].payee, 'Good');
  assert.equal(r.skipped.length, 2);
  assert.match(r.skipped[0].reason, /date/i);
  assert.match(r.skipped[1].reason, /amount/i);
});

test('an OFX file imports end to end and moves the balance by its total', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  assert.equal(detectFormat(OFX_SGML), 'ofx');
  const built = buildImportFromOfx(parseOfx(OFX_SGML));
  assert.equal(built.rows.length, 2);

  const d = {
    wallets: [], categories: [],
    accounts: [{ id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 100 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const r = importFiles(d, [{ accountId: 'a1', rows: built.rows }], true);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.transactions.length, 2);
  assert.equal(r.data.accounts[0].balance, 100 - 12.5 + 3000);
});

/* ---------------- the account must match the file's currency ----------------

   The bug these cover: changing a file's currency left the account picker
   pointing at an account in the *old* currency, so the rows were booked into a
   foreign account — silently converted, or rejected. The picker is scoped to the
   chosen currency, and a stale choice is re-scoped when the currency changes. */

test('accountsForCurrency offers only accounts in that currency', () => {
  const accounts = [
    { id: 'gbp1', currency: 'GBP' },
    { id: 'usd1', currency: 'USD' },
    { id: 'gbp2', currency: 'GBP' },
  ];
  assert.deepEqual(accountsForCurrency(accounts, 'GBP').map((a) => a.id), ['gbp1', 'gbp2']);
  assert.deepEqual(accountsForCurrency(accounts, 'USD').map((a) => a.id), ['usd1']);
  assert.deepEqual(accountsForCurrency(accounts, 'EUR'), []);
});

test('rescopeAccount keeps the account when it matches the currency', () => {
  const accounts = [{ id: 'gbp1', currency: 'GBP' }, { id: 'usd1', currency: 'USD' }];
  assert.equal(rescopeAccount(accounts, 'GBP', 'gbp1'), 'gbp1');
});

test('rescopeAccount moves to a matching account when the currency changes', () => {
  const accounts = [{ id: 'gbp1', currency: 'GBP' }, { id: 'usd1', currency: 'USD' }];
  // The file was GBP in gbp1; the user changes it to USD, so gbp1 no longer fits.
  assert.equal(rescopeAccount(accounts, 'USD', 'gbp1'), 'usd1');
});

test('rescopeAccount clears the account when no account matches the currency', () => {
  const accounts = [{ id: 'gbp1', currency: 'GBP' }];
  assert.equal(rescopeAccount(accounts, 'JPY', 'gbp1'), '', 'no JPY account means no stale choice');
  assert.equal(rescopeAccount(accounts, 'GBP', ''), 'gbp1', 'an empty choice adopts the first match');
});

test('importing a GBP file into a USD account is refused, not silently converted', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const d = {
    wallets: [], categories: [],
    accounts: [{ id: 'usd1', walletId: 'w1', name: 'Dollar', emoji: '🏦', type: 'Bank', currency: 'USD', balance: 100 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const rows = [{ date: '2026-03-01', amount: 10, payee: 'X', cat: 'c_gr' }];
  const r = importFiles(d, [{ accountId: 'usd1', currency: 'GBP', rows }], false);
  assert.equal(r.ok, false, 'a currency mismatch must not be written');
  // A clear message names the account and both currencies in words a person
  // reads, not bare codes — "This file is in GBP" tells a non-developer nothing.
  assert.match(r.error, /Dollar/, 'names the account the user picked');
  assert.match(r.error, /British Pound/, 'names the file currency in words');
  assert.match(r.error, /US Dollar/, 'names the account currency in words');
  assert.doesNotMatch(r.error, /This file is in GBP/, 'no bare-code phrasing');
});

/* ---------------- working out the file's currency, and its account ----------------

   Jeremy's ask: stop asking which currency a file is in, work it out, and when
   the user has no account in it, make one — so a foreign-currency file is never a
   dead end and its amounts are never booked into the primary currency. The worked
   example is GBP primary and a cedi file. */

test('detectCurrency reads an OFX CURDEF, whatever the fallback', () => {
  const ofx = ['<OFX>', '<STMTRS>', '<CURDEF>GHS', '<BANKTRANLIST>', '</STMTRS>', '</OFX>'].join('\n');
  assert.equal(detectCurrency({ text: ofx }, 'GBP'), 'GHS');
});

test('detectCurrency reads a currency column, cell by cell', () => {
  const headers = ['Date', 'Amount', 'Currency'];
  const rows = [['2026-03-04', '-12.40', 'GHS'], ['2026-03-05', '3000', 'GHS']];
  assert.equal(detectCurrency({ headers, rows }, 'GBP'), 'GHS');
});

test('detectCurrency reads a code written into a header', () => {
  assert.equal(detectCurrency({ headers: ['Date', 'Amount (GHS)', 'Payee'] }, 'GBP'), 'GHS');
  assert.equal(detectCurrency({ headers: ['Date', 'Amount', 'Balance GBP'] }, 'USD'), 'GBP');
});

test('detectCurrency reads an unambiguous currency symbol on the amounts', () => {
  assert.equal(detectCurrency({ cells: ['GH₵12.40', 'GH₵3,000.00'] }, 'GBP'), 'GHS');
  assert.equal(detectCurrency({ cells: ['€12,40', '€3.000,00'] }, 'GBP'), 'EUR');
});

test('detectCurrency leaves an ambiguous symbol to the fallback', () => {
  // "$" and "£" each stand for several currencies, so a lone one is not a decision.
  assert.equal(detectCurrency({ cells: ['$12.40', '$3,000.00'] }, 'GBP'), 'GBP');
  // …unless the user's own currency is one the symbol stands for.
  assert.equal(detectCurrency({ cells: ['$12.40'] }, 'USD'), 'USD');
  assert.equal(detectCurrency({ cells: ['£12.40'] }, 'GBP'), 'GBP');
});

test('detectCurrency falls back when the file says nothing', () => {
  assert.equal(detectCurrency({ headers: ['Date', 'Amount', 'Payee'], cells: ['-12.40'] }, 'GBP'), 'GBP');
});

test('detectCurrency prefers the stated currency over a weaker hint', () => {
  // A CURDEF outweighs a stray symbol, so the strongest evidence wins.
  const ofx = '<CURDEF>GHS</CURDEF>';
  assert.equal(detectCurrency({ text: ofx, cells: ['£12.40'] }, 'GBP'), 'GHS');
});

test('statesCurrency separates "the file said so" from "we assumed"', () => {
  assert.equal(statesCurrency({ text: '<CURDEF>GHS' }), true);
  assert.equal(statesCurrency({ headers: ['Amount (GHS)'] }), true);
  assert.equal(statesCurrency({ cells: ['GH₵12.40'] }), true);
  assert.equal(statesCurrency({ headers: ['Date', 'Amount'], cells: ['-12.40'] }), false);
  // An ambiguous symbol is not the file stating anything.
  assert.equal(statesCurrency({ cells: ['$12.40'] }), false);
});

test('detectAccountType reads the QIF section and the OFX card wrapper', () => {
  assert.equal(detectAccountType('!Type:Bank\nD1/1/2026'), 'Bank');
  assert.equal(detectAccountType('!Type:CCard\nD1/1/2026'), 'Credit card');
  assert.equal(detectAccountType('!Type:Cash\nD1/1/2026'), 'Cash');
  assert.equal(detectAccountType('<OFX>\n<CCACCTFROM><ACCTID>1</CCACCTFROM>'), 'Credit card');
  assert.equal(detectAccountType('Date,Amount\n2026-03-04,-1'), 'Bank', 'a plain CSV is a bank account');
  assert.equal(detectAccountType(undefined), 'Bank');
});

test('accountNameFor names a created account after its currency', () => {
  assert.equal(accountNameFor('GHS'), 'Ghanaian Cedi account');
});

/* The worked example: GBP is the main currency, the import is in cedis, and the
   user has no cedi account. The import detects GHS, creates the cedi wallet and
   account, and lands the amounts in cedis — not in the primary currency. */
test('a cedi file under a GBP primary creates a GHS account and keeps cedi amounts', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  // A cedi export states its currency — here in the header, "Amount (GHS)".
  const csv = ['Date,Amount (GHS),Payee', '2026-03-04,-12.40,Chop bar', '2026-03-05,3000,Salary'].join('\n');
  const table = parseCsv(csv);
  const currency = detectCurrency({ headers: table.headers, rows: table.rows, cells: table.rows.flat() }, 'GBP');
  assert.equal(currency, 'GHS', 'the file is read as cedis, not the GBP primary');
  assert.equal(statesCurrency({ headers: table.headers }), true, 'the file said so');

  const built = buildImport(table, guessMapping(table.headers), currency, []);
  assert.equal(built.rows.length, 2);

  // The ledger has a GBP account and nothing in cedis.
  const d = {
    wallets: [{ id: 'w_gbp', name: 'Everyday', emoji: '💳', tint: '#2f6bff', note: '', currency: 'GBP' }],
    categories: [],
    accounts: [{ id: 'a_gbp', walletId: 'w_gbp', name: 'Monzo', emoji: '🟠', type: 'Bank', currency: 'GBP', balance: 100 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  // The screen leaves the account empty when there is none in the file's currency.
  assert.equal(rescopeAccount(d.accounts, currency, ''), '', 'no cedi account yet');

  const r = importFiles(
    d,
    [{ accountId: '', currency, accountType: detectAccountType(csv), accountName: accountNameFor(currency), rows: built.rows }],
    true,
  );
  assert.equal(r.ok, true, JSON.stringify(r));

  // A GHS wallet and account were created, and the GBP account was left alone.
  const ghsWallet = r.data.wallets.find((w) => w.currency === 'GHS');
  assert.ok(ghsWallet, 'a cedi wallet was created');
  const ghsAccount = r.data.accounts.find((a) => a.currency === 'GHS');
  assert.ok(ghsAccount, 'a cedi account was created');
  assert.equal(ghsAccount.walletId, ghsWallet.id, 'the account sits in the cedi wallet');
  assert.equal(ghsAccount.name, 'Ghanaian Cedi account');
  assert.equal(ghsAccount.type, 'Bank');
  assert.equal(r.data.accounts.find((a) => a.id === 'a_gbp').balance, 100, 'the GBP balance is untouched');

  // The amounts are cedis: -12.40 + 3000 = 2987.60, in the cedi account.
  assert.equal(ghsAccount.balance, 2987.6);
  assert.equal(r.data.transactions.length, 2);
  assert.ok(r.data.transactions.every((t) => t.accountId === ghsAccount.id), 'rows land in the cedi account');
});

test('two cedi files share the one cedi account the import creates', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const d = { wallets: [], categories: [], accounts: [], transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [] };
  const row = (amount) => ({ date: '2026-03-04', amount, payee: 'X', cat: '' });
  const r = importFiles(d, [
    { accountId: '', currency: 'GHS', rows: [row(-10)] },
    { accountId: '', currency: 'GHS', rows: [row(-5)] },
  ], false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.accounts.length, 1, 'one cedi account, not two');
  assert.equal(r.data.wallets.length, 1, 'one cedi wallet, not two');
  assert.equal(r.data.accounts[0].balance, -15);
});

test('an existing account in the file currency is used, not a new one', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const d = {
    wallets: [{ id: 'w', name: 'Cedi', emoji: '🇬🇭', tint: '#2f6bff', note: '', currency: 'GHS' }],
    categories: [],
    accounts: [{ id: 'a_ghs', walletId: 'w', name: 'GTBank', emoji: '🇬🇭', type: 'Bank', currency: 'GHS', balance: 0 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const r = importFiles(d, [{ accountId: 'a_ghs', currency: 'GHS', rows: [{ date: '2026-03-04', amount: -10, payee: 'X', cat: '' }] }], false);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.accounts.length, 1, 'no second account was made');
  assert.equal(r.data.accounts[0].balance, -10);
});

/* ---------------- a hostile numeric entity ---------------- */

/* An out-of-range numeric entity made `String.fromCodePoint` throw a
   `RangeError`, which took the whole import down instead of reading the file —
   the screen's OFX branch has no try/catch, so "Add files" silently did nothing.
   The value is left as literal text rather than crashing. */
test('parseOfx survives a numeric entity past the last code point', () => {
  const ofx = '<STMTTRN><TRNAMT>-1<NAME>x&#1114112;y</NAME></STMTTRN>';
  const [rec] = parseOfx(ofx);
  assert.equal(rec.fields.NAME, 'x&#1114112;y');
});

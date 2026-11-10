/* Allfold — JSON import tests.

   A JSON export has no agreed shape, so the reader does not assume one: it finds
   the list of records, turns each into a row, and hands it to the same mapping
   wizard a CSV uses. These pin the shapes it accepts (an array of objects, an
   object wrapping one, an array of arrays), how a value becomes a cell (a number
   keeps its digits, a nested object is blank rather than `[object Object]`), the
   keys it turns into columns when records disagree, and that the rows then read
   through `buildImport` exactly as a CSV's would.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  buildImport, detectFormat, guessMapping, isMappingUsable, parseJson,
} from '../src/logic/import.ts';

const CATS = [
  { id: 'c_food', name: 'Food' },
  { id: 'c_income', name: 'Income' },
];

/* ---------------- detection ---------------- */

test('detectFormat reads JSON from a leading brace or bracket, not the name', () => {
  assert.equal(detectFormat('[{"date":"2026-03-04"}]'), 'json');
  assert.equal(detectFormat('{\n  "transactions": []\n}'), 'json');
  assert.equal(detectFormat('  [1,2,3]'), 'json');
  // And it does not steal a file from the other readers.
  assert.equal(detectFormat('Date,Amount\n2026-03-04,-1\n'), 'csv');
  assert.equal(detectFormat('!Type:Bank\nD1/1/2026\nT-1\n^\n'), 'qif');
  assert.equal(detectFormat('OFXHEADER:100\n<OFX></OFX>\n'), 'ofx');
});

/* ---------------- shapes ---------------- */

test('parseJson reads an array of objects into a header row and data rows', () => {
  const t = parseJson(
    JSON.stringify([
      { date: '2026-03-04', amount: -12.5, payee: 'Coffee' },
      { date: '2026-03-05', amount: 3000, payee: 'Salary' },
    ]),
  );
  assert.deepEqual(t.headers, ['date', 'amount', 'payee']);
  assert.deepEqual(t.rows, [
    ['2026-03-04', '-12.5', 'Coffee'],
    ['2026-03-05', '3000', 'Salary'],
  ]);
});

test('parseJson reads an object that wraps the list, whatever the key is called', () => {
  for (const key of ['transactions', 'data', 'items']) {
    const t = parseJson(JSON.stringify({ [key]: [{ date: '2026-03-04', amount: 1 }] }));
    assert.deepEqual(t.headers, ['date', 'amount'], key);
    assert.deepEqual(t.rows, [['2026-03-04', '1']], key);
  }
});

test('parseJson reads an array of arrays, first row naming the columns', () => {
  const t = parseJson(
    JSON.stringify([
      ['Date', 'Amount', 'Payee'],
      ['2026-03-04', -12.5, 'Coffee'],
      ['2026-03-05', 3000, 'Salary'],
    ]),
  );
  assert.deepEqual(t.headers, ['Date', 'Amount', 'Payee']);
  assert.deepEqual(t.rows, [
    ['2026-03-04', '-12.5', 'Coffee'],
    ['2026-03-05', '3000', 'Salary'],
  ]);
});

test('parseJson takes the union of keys, in first-seen order, when records differ', () => {
  const t = parseJson(
    JSON.stringify([
      { date: '2026-03-04', amount: 1 },
      { date: '2026-03-05', amount: 2, payee: 'Late' },
    ]),
  );
  assert.deepEqual(t.headers, ['date', 'amount', 'payee']);
  // A record missing a key gets a blank cell, not a short row.
  assert.deepEqual(t.rows, [
    ['2026-03-04', '1', ''],
    ['2026-03-05', '2', 'Late'],
  ]);
});

/* ---------------- how a value becomes a cell ---------------- */

test('parseJson keeps a number as the digits a CSV would carry', () => {
  const t = parseJson(JSON.stringify([{ amount: -42.1 }, { amount: 7.5 }, { amount: 3000 }]));
  assert.deepEqual(t.rows, [['-42.1'], ['7.5'], ['3000']]);
});

test('parseJson writes a boolean as text and a null as blank', () => {
  const t = parseJson(JSON.stringify([{ paid: true, note: null }, { paid: false }]));
  assert.deepEqual(t.headers, ['paid', 'note']);
  assert.deepEqual(t.rows, [['true', ''], ['false', '']]);
});

test('parseJson leaves a nested object or array blank rather than stringifying it', () => {
  const t = parseJson(JSON.stringify([{ date: '2026-03-04', meta: { a: 1 }, tags: ['x', 'y'] }]));
  assert.deepEqual(t.headers, ['date', 'meta', 'tags']);
  assert.deepEqual(t.rows, [['2026-03-04', '', '']]);
});

/* ---------------- what it refuses ---------------- */

test('parseJson returns null for text that is not JSON', () => {
  assert.equal(parseJson('Date,Amount\n2026-03-04,-1\n'), null);
  assert.equal(parseJson('{ not valid json'), null);
  assert.equal(parseJson(''), null);
});

test('parseJson returns null when there is no list of records', () => {
  assert.equal(parseJson('{"version":1,"wallets":[]}'), null);
  assert.equal(parseJson('42'), null);
  assert.equal(parseJson('"a string"'), null);
  assert.equal(parseJson('[]'), null);
});

test('parseJson skips a scalar element but keeps the objects around it', () => {
  const t = parseJson(JSON.stringify([{ date: '2026-03-04', amount: 1 }, 'junk', { date: '2026-03-05', amount: 2 }]));
  assert.deepEqual(t.rows, [['2026-03-04', '1'], ['2026-03-05', '2']]);
});

/* ---------------- the whole path the screen runs ---------------- */

test('a JSON export imports end to end through the same mapping path as a CSV', async () => {
  const { importFiles } = await import('../src/logic/mutate.ts');
  const text = JSON.stringify([
    { Date: '2026-03-04', Payee: 'Coffee', Amount: -12.5, Category: 'Food' },
    { Date: '2026-03-05', Payee: 'Salary', Amount: 3000, Category: 'Income' },
  ]);
  const table = parseJson(text);
  const mapping = guessMapping(table.headers);
  assert.equal(isMappingUsable(mapping), true);

  const categories = [
    { id: 'c_food', name: 'Food', emoji: '🍔', color: '#12a150' },
    { id: 'c_income', name: 'Income', emoji: '💼', color: '#12a150' },
  ];
  const built = buildImport(table, mapping, 'GBP', categories);
  assert.equal(built.rows.length, 2);
  assert.equal(built.rows[0].date, '2026-03-04');
  assert.equal(built.rows[0].amount, -12.5);
  assert.equal(built.rows[0].cat, 'c_food');

  const d = {
    wallets: [], categories,
    accounts: [{ id: 'a1', walletId: 'w1', name: 'Current', emoji: '🏦', type: 'Bank', currency: 'GBP', balance: 100 }],
    transactions: [], holdings: [], transfers: [], trades: [], budgets: [], planned: [],
  };
  const r = importFiles(d, [{ accountId: 'a1', rows: built.rows }], true);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.data.transactions.length, 2);
  assert.equal(r.data.accounts[0].balance, 100 - 12.5 + 3000);
});

test('a JSON row with an unreadable date is reported, not dropped', () => {
  const table = parseJson(JSON.stringify([
    { Date: '2026-03-04', Amount: -1 },
    { Date: 'nonsense', Amount: -1 },
  ]));
  const r = buildImport(table, guessMapping(table.headers), 'GBP', CATS);
  assert.equal(r.rows.length, 1);
  assert.equal(r.skipped.length, 1);
  assert.match(r.skipped[0].reason, /date/i);
});

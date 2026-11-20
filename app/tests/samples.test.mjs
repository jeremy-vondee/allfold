/* Allfold — sample file tests.

   A sample is a promise: "this is what a file in this format looks like, and the
   app can read it." These hold the app to that promise — each sample is turned
   back through the *matching* reader and must import, not merely parse. A sample
   the reader rejects would teach the wrong shape and waste the user's time, which
   is worse than having no sample at all.

   The workbook is the one that matters most: it is the only sample built as bytes
   (an .xlsx is a ZIP of XML), so a mistake there would not show up as a type error.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  backupSample, importSamples, sampleCsv, sampleJson, sampleOfx, sampleQif, sampleXlsx, xmlEscape,
} from '../src/logic/samples.ts';
import {
  buildImport, buildImportFromOfx, buildImportFromQif, detectFormat, guessMapping,
  isMappingUsable, parseCsv, parseJson, parseOfx, parseQif,
} from '../src/logic/import.ts';
import { looksLikeZip, readWorkbook } from '../src/logic/xlsx.ts';
import { readBackup } from '../src/logic/backup.ts';
import { catalogueCategories } from '../src/data/categories.ts';

const CATS = catalogueCategories();

/* ---------------- the format is read from the file itself ---------------- */

test('each text sample is detected as its own format, by its contents', () => {
  assert.equal(detectFormat(sampleCsv()), 'csv');
  assert.equal(detectFormat(sampleQif()), 'qif');
  assert.equal(detectFormat(sampleOfx()), 'ofx');
  assert.equal(detectFormat(sampleJson()), 'json');
});

/* ---------------- each sample imports end to end ---------------- */

test('the CSV sample maps itself and imports its rows', () => {
  const table = parseCsv(sampleCsv());
  const mapping = guessMapping(table.headers);
  assert.ok(isMappingUsable(mapping), 'the sample carries an amount the wizard can find');
  // The sample has a separate money-out column, so the mapping must read it as a
  // debit/credit pair rather than a single signed amount.
  assert.equal(mapping.debit !== null || mapping.credit !== null, true);

  const result = buildImport(table, mapping, 'GBP', CATS);
  assert.equal(result.rows.length, 9);
  assert.equal(result.skipped.length, 0, 'no sample row should be unreadable');
  // An expense comes out negative and an income positive, from a money-out and a
  // money-in column respectively.
  assert.ok(result.rows.some((r) => r.amount < 0), 'a money-out row reads as an expense');
  assert.ok(result.rows.some((r) => r.amount > 0), 'a money-in row reads as income');
});

test('the QIF sample imports, and its category paths match the catalogue', () => {
  const result = buildImportFromQif(parseQif(sampleQif()), 'GBP', CATS);
  assert.equal(result.rows.length, 5);
  assert.equal(result.skipped.length, 0);
  // Four records name a real category; one names a transfer (`[Savings]`), which
  // is left Uncategorised rather than invented.
  const filed = result.rows.filter((r) => r.cat);
  assert.equal(filed.length, 4, 'the named categories are matched to the catalogue');
  assert.equal(result.rows.filter((r) => !r.cat && !r.unmatchedCategory).length, 1);
});

test('the OFX sample imports both transactions, uncategorised', () => {
  const result = buildImportFromOfx(parseOfx(sampleOfx()));
  assert.equal(result.rows.length, 2);
  assert.equal(result.skipped.length, 0);
  assert.ok(result.rows.every((r) => r.cat === ''), 'OFX carries no category');
  assert.equal(result.rows[0].amount < 0, true);
  assert.equal(result.rows[1].amount > 0, true);
});

test('the JSON sample imports records whose keys disagree', () => {
  const table = parseJson(sampleJson());
  assert.ok(table, 'the sample is a JSON export the reader can find records in');
  const mapping = guessMapping(table.headers);
  assert.ok(isMappingUsable(mapping));
  const result = buildImport(table, mapping, 'GBP', CATS);
  assert.equal(result.rows.length, 4);
  assert.equal(result.skipped.length, 0);
});

test('the workbook sample is a real archive, and its sheet imports', async () => {
  const bytes = await sampleXlsx();
  assert.equal(looksLikeZip(bytes), true, 'the workbook begins with the ZIP signature');

  const { sheets } = await readWorkbook(bytes);
  assert.ok(sheets.length >= 2, 'the sample has a second sheet to pick');
  assert.deepEqual(sheets[0].headers, ['Date', 'Payee', 'Amount', 'Category']);

  const mapping = guessMapping(sheets[0].headers);
  const result = buildImport(sheets[0], mapping, 'GBP', CATS);
  assert.equal(result.rows.length, 3);
  assert.equal(result.skipped.length, 0, 'the styled serial dates are read as dates');
  // The dates are stored as serial numbers, so a row reading a real date proves
  // the style was honoured rather than the number taken as text.
  assert.equal(result.rows[0].date, '2026-10-02');
});

/* ---------------- the set, and the backup ---------------- */

test('the sample set is one file per import format, each with a name and bytes', async () => {
  const samples = await importSamples();
  assert.deepEqual(samples.map((s) => s.format), ['csv', 'qif', 'ofx', 'xlsx', 'json']);
  for (const s of samples) {
    assert.ok(s.name.length > 0 && s.name.includes('.'), `${s.format} has a filename`);
    assert.ok(s.bytes.length > 0, `${s.format} has bytes`);
    assert.ok(s.description.length > 0, `${s.format} says what it is`);
  }
});

test('the backup sample restores as a backup', () => {
  const sample = backupSample();
  assert.equal(sample.format, 'backup');
  const result = readBackup(new TextDecoder().decode(sample.bytes));
  assert.equal(result.ok, true, result.ok ? '' : result.error);
  assert.ok(result.ok && result.data.wallets.length > 0, 'the sample backup holds a real ledger');
});

test('the workbook writer escapes XML in shared-string text', async () => {
  // The sample's strings are literals today, but the data this template is
  // pointed at is not XML-safe — the demo ledger holds `Stocks & Shares` and
  // `Vanguard S&P 500 (Dist)`. An unescaped `&` makes the part not well-formed
  // and Excel refuses the file; `</t></si>` would inject structure into it.
  assert.equal(xmlEscape('Stocks & Shares'), 'Stocks &amp; Shares');
  assert.equal(xmlEscape('a <b> c'), 'a &lt;b&gt; c');
  assert.equal(xmlEscape('"q" \'a\''), '&quot;q&quot; &apos;a&apos;');
  // Escaped once, not twice: the ampersand of an entity is itself escaped first.
  assert.equal(xmlEscape('&amp;'), '&amp;amp;');
  assert.equal(xmlEscape('plain text'), 'plain text');
});

/* Allfold — import transactions from another app.

   The page behind Settings' "Import from another app" row. Import is the one
   place the app reads a file it did not write, so the shape on screen is built
   around not trusting it: pick the files, say what currency each one is in, check
   the mapping the app guessed against the file's own header, look at the rows it
   will create, and only then import. Nothing is written until the last tap, and
   if a row cannot be read it is shown rather than dropped.

   Multiple files at once is the decided shape. Each file is independent — its own
   currency, its own account, and its own columns where it has them — because a
   file from one bank and a file from another have nothing in common but the
   extension, and forcing them through one set of choices would misread at least
   one of them. The files are committed together, so either all of them land or
   none does.

   A CSV, Excel or JSON file carries its column mapping and shows the mapping panel;
   a QIF or OFX names its own fields and needs no mapping, so it shows a short note
   instead. The format is read from the file's contents, not its name — and an
   Excel workbook, being a ZIP of XML rather than text, is told apart by its first
   bytes before the file is decoded.

   The only web-only piece is reading the chosen files; everything below that is
   the pure logic in `logic/import.ts` and `logic/xlsx.ts`, which is tested without
   a browser. */

import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, SectionHead } from '../ui/components';
import { Button, Field, ListPicker, Notice, currencyOptions } from '../ui/forms';
import { SampleDownloadRow, useImportSamples } from '../ui/SampleFiles';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { logDiagnostic, technicalDetail } from '../logic/diagnostics';
import { figure } from '../logic/money';
import { nameFor } from '../data/currencies';
import {
  buildImport, buildImportFromOfx, buildImportFromQif, detectAccountType, detectCurrency, detectFormat, groupImport, guessMapping,
  isMappingUsable, parseCsv, parseJson, parseOfx, parseQif, statesCurrency, accountNameFor, accountsForCurrency, rescopeAccount,
  type ColumnMapping, type CurrencyEvidence, type DataTable, type ImportGroup, type ImportResult, type OfxRecord, type QifRecord,
} from '../logic/import';
import type { AccountType } from '../types';
import { looksLikeZip, readWorkbook, type Sheet } from '../logic/xlsx';

/** A file the user chose, with the choices made about it.

    A CSV, Excel or JSON file carries a parsed table and a column mapping; a QIF or
    OFX file carries its parsed records and needs no mapping, because both name
    their own fields. They are kept apart so the screen shows a column panel for the
    ones that need it and not for the others, rather than pretending a QIF or OFX
    file has columns to map.

    An Excel workbook holds several sheets, so it carries them all and remembers
    which one is chosen — the mapping belongs to that sheet. */
type PickedFile = (
  | { format: 'csv'; name: string; table: DataTable; currency: string; accountId: string; mapping: ColumnMapping; accountType: AccountType; currencySource: 'detected' | 'fallback' | 'manual' }
  | { format: 'json'; name: string; table: DataTable; currency: string; accountId: string; mapping: ColumnMapping; accountType: AccountType; currencySource: 'detected' | 'fallback' | 'manual' }
  | { format: 'xlsx'; name: string; sheets: Sheet[]; sheetIndex: number; currency: string; accountId: string; mapping: ColumnMapping; accountType: AccountType; currencySource: 'detected' | 'fallback' | 'manual' }
  | { format: 'qif'; name: string; records: QifRecord[]; currency: string; accountId: string; accountType: AccountType; currencySource: 'detected' | 'fallback' | 'manual' }
  | { format: 'ofx'; name: string; records: OfxRecord[]; currency: string; accountId: string; accountType: AccountType; currencySource: 'detected' | 'fallback' | 'manual' }
) & {
  /** Group keys (from `groupImport`) the user has removed from this file's
      import. Held on the file, so the choice survives a re-render and a removal
      of another file does not shift it. */
  removedGroups?: string[];
};

/** The table a file offers the mapping panel: a CSV's or JSON's own, or the chosen
    sheet of a workbook. */
function tableOf(f: PickedFile): DataTable {
  return f.format === 'xlsx' ? f.sheets[f.sheetIndex] : f.format === 'csv' || f.format === 'json' ? f.table : { headers: [], rows: [] };
}

/** The file fields, in the order the mapping panel lists them. */
const FIELDS: { key: keyof ColumnMapping; label: string; optional?: boolean }[] = [
  { key: 'date', label: 'Date' },
  { key: 'amount', label: 'Amount' },
  { key: 'type', label: 'Debit/Credit', optional: true },
  { key: 'debit', label: 'Money out', optional: true },
  { key: 'credit', label: 'Money in', optional: true },
  { key: 'payee', label: 'Payee or description' },
  { key: 'note', label: 'Note — used as the payee when that is blank', optional: true },
  { key: 'category', label: 'Category', optional: true },
  { key: 'account', label: 'Account — one file, many accounts', optional: true },
  { key: 'currency', label: 'Currency of each row', optional: true },
];

export function ImportScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();

  const [files, setFiles] = useState<PickedFile[]>([]);
  const [createMissing, setCreateMissing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  // Which account group is mid-confirm, keyed `${fileIndex}:${groupKey}`. One at
  // a time, so removing an account asks once rather than deleting on a stray tap.
  const [confirmGroup, setConfirmGroup] = useState<string | null>(null);
  // The samples are built once by the shared hook — the workbook deflates its
  // parts, so it is async — and held, so the list does not rebuild on every
  // keystroke.
  const samples = useImportSamples();

  const accounts = app.data.accounts;
  /** The account choices for one file: only accounts in that file's currency,
      so a pound file can never be pointed at a dollar account. */
  const accountOptionsFor = (currency: string) =>
    accountsForCurrency(accounts, currency).map((a) => ({
      value: a.id,
      label: `${a.name} (${a.currency})`,
      hint: a.emoji,
    }));

  /** Add the chosen files, reading each into rows and guessing a table's mapping.

      The format is decided from the file's own contents, not its name, so a QIF
      file that was renamed `.csv` still reads as QIF. An Excel workbook is bytes,
      not text — it opens with the ZIP signature — so it is told apart before a file
      is ever decoded, and read through the workbook reader. A table with no header
      row the app can use — no amount column at all — is still added, so the user can
      map it by hand rather than being told "no" with no way to say otherwise; the
      unusable state is shown instead, on the file. QIF and OFX need no mapping:
      their fields name themselves. */
  const addFiles = async (picked: { name: string; bytes: Uint8Array }[]) => {
    setError(null);
    setDone(null);

    /** The currency evidence a table offers: its headers, its rows (for a
        dedicated currency column) and a sample of its cells (for a symbol on the
        amounts). */
    const tableEvidence = (t: DataTable): CurrencyEvidence => ({
      headers: t.headers,
      rows: t.rows,
      cells: t.rows.slice(0, 50).flat(),
    });

    /** Decide a file's currency and the account it goes into. The currency comes
        from the file when it says (see `detectCurrency`); when the user has no
        account in it, the account is left empty so the import creates one. */
    const decide = (evidence: CurrencyEvidence, accountType: AccountType) => {
      const currency = detectCurrency(evidence, app.primaryCurrency);
      return {
        currency,
        currencySource: (statesCurrency(evidence) ? 'detected' : 'fallback') as 'detected' | 'fallback',
        accountId: rescopeAccount(accounts, currency, ''),
        accountType,
      };
    };

    const added: PickedFile[] = [];
    for (const f of picked) {
      if (looksLikeZip(f.bytes)) {
        try {
          const workbook = await readWorkbook(f.bytes);
          const sheets = workbook.sheets.filter((sh) => sh.headers.length > 0);
          if (sheets.length === 0) {
            setError(`“${f.name}” is a workbook with no sheet the app can read.`);
            continue;
          }
          const first = sheets[0];
          const decision = decide(tableEvidence(first), 'Bank');
          added.push({
            format: 'xlsx', name: f.name, sheets, sheetIndex: 0,
            mapping: guessMapping(first.headers), ...decision,
          });
        } catch (e) {
          logDiagnostic('import', `${f.name}: ${technicalDetail(e)}`);
          setError(`Could not open “${f.name}”. ${e instanceof Error ? e.message : 'The file could not be read.'}`);
        }
        continue;
      }

      const text = new TextDecoder('utf-8').decode(f.bytes);
      const format = detectFormat(text);
      const accountType = detectAccountType(text);
      if (format === 'qif') added.push({ format: 'qif', name: f.name, records: parseQif(text), ...decide({ text }, accountType) });
      else if (format === 'ofx') added.push({ format: 'ofx', name: f.name, records: parseOfx(text), ...decide({ text }, accountType) });
      else if (format === 'json') {
        const table = parseJson(text);
        if (table === null) {
          setError(`“${f.name}” could not be read as JSON — no list of records was found in it.`);
          continue;
        }
        added.push({ format: 'json', name: f.name, table, mapping: guessMapping(table.headers), ...decide(tableEvidence(table), accountType) });
      } else {
        const table = parseCsv(text);
        added.push({ format: 'csv', name: f.name, table, mapping: guessMapping(table.headers), ...decide(tableEvidence(table), accountType) });
      }
    }
    setFiles((prev) => [...prev, ...added]);
  };

  const patchFile = (i: number, patch: Partial<{ currency: string; accountId: string; mapping: ColumnMapping; currencySource: 'detected' | 'fallback' | 'manual' }>) => {
    setFiles((prev) => prev.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  };

  /** Choose a different sheet of a workbook: the mapping follows the new sheet. */
  const pickSheet = (i: number, index: number) => {
    setFiles((prev) =>
      prev.map((f, j) => (j === i && f.format === 'xlsx' ? { ...f, sheetIndex: index, mapping: guessMapping(f.sheets[index].headers) } : f)),
    );
  };

  const removeFile = (i: number) => {
    setFiles((prev) => prev.filter((_, j) => j !== i));
  };

  // The preview is recomputed from the current choices rather than stored, so a
  // change to a mapping, a sheet or a currency is reflected the moment it is made.
  // It is memoised on those choices alone: without this it ran `buildImport` over
  // the whole file on *every* render, so any tap that re-rendered the screen — a
  // toggle, a mapping dropdown — re-read every row and the buttons felt sticky on
  // a large import. The dependency is the `files` array itself, because every
  // patch (currency, account, mapping, sheet) replaces the object it touches.
  const previews: ImportResult[] = useMemo(
    () =>
      files.map((f) => {
        if (f.format === 'qif') return buildImportFromQif(f.records, f.currency, app.data.categories);
        if (f.format === 'ofx') return buildImportFromOfx(f.records);
        return buildImport(tableOf(f), f.mapping, f.currency, app.data.categories);
      }),
    // `app.data.categories` is read only by the CSV/JSON/XLSX branches; a category
    // edit is rare and cheap to redo, so it is a dependency rather than a stale read.
    [files, app.data.categories],
  );

  /** A file is usable when it has a mapping that can yield an amount — a QIF or OFX
      file always can, because it names its own fields. */
  const fileUsable = (f: PickedFile): boolean => (f.format === 'qif' || f.format === 'ofx' ? true : isMappingUsable(f.mapping));

  /** One file's rows split into the accounts they belong to, in file order. A
      single-account file gives one group, which is the common case; a file that
      names an account or a currency per row gives one per account. */
  const groupsFor = (f: PickedFile, i: number): ImportGroup[] =>
    groupImport(previews[i].rows, f.currency, f.accountId, accounts);

  /** A group the user has not removed. Removing one drops its rows from the
      import and stops the account it would have created from being made, which
      is what "delete any one I want" means: the file is still read, but the
      accounts it would touch are the user's choice, not the file's. */
  const keptGroupsFor = (f: PickedFile, i: number): ImportGroup[] => {
    const removed = f.removedGroups ?? [];
    return removed.length === 0 ? groupsFor(f, i) : groupsFor(f, i).filter((g) => !removed.includes(g.key));
  };

  /** The preview with any removed groups taken out, so the count under the file
      and the "will import" summary always describe what will actually be
      written rather than what the file contains. */
  const keptPreview = (f: PickedFile, i: number): ImportResult => {
    if ((f.removedGroups ?? []).length === 0) return previews[i];
    const kept = new Set(keptGroupsFor(f, i).flatMap((g) => g.rows));
    return { ...previews[i], rows: previews[i].rows.filter((r) => kept.has(r)) };
  };

  /** Remove or restore a group of a file. Held on the file, so removing a group
      of one file never disturbs another file's choices. */
  const toggleGroup = (i: number, key: string) => {
    setFiles((prev) =>
      prev.map((f, j) => {
        if (j !== i) return f;
        const removed = f.removedGroups ?? [];
        return {
          ...f,
          removedGroups: removed.includes(key) ? removed.filter((k) => k !== key) : [...removed, key],
        };
      }),
    );
  };

  const importable = files.reduce((n, f, i) => n + (fileUsable(f) ? keptPreview(f, i).rows.length : 0), 0);
  const skippedCount = previews.reduce((n, r) => n + r.skipped.length, 0);
  // A file with no account yet is still ready: the import creates one in the
  // file's currency, so a foreign-currency file is never a dead end.
  const ready = files.length > 0 && files.every((f, i) => fileUsable(f) && keptPreview(f, i).rows.length > 0);

  const run = () => {
    setError(null);
    // Every file's rows are flattened into one batch per account, in the order the
    // accounts appear in the file. A batch with no account is created by the
    // import, named after the file's own account name when it carries one.
    const batches = files.flatMap((f, i) =>
      keptGroupsFor(f, i).map((g) => ({
        accountId: g.accountId,
        currency: g.currency,
        accountType: g.accountType ?? f.accountType,
        accountName: g.accountName ?? accountNameFor(g.currency),
        rows: g.rows.map((r) => ({
          date: r.date,
          amount: r.amount,
          payee: r.payee,
          cat: r.cat,
          catName: r.unmatchedCategory,
        })),
      })),
    );
    const result = app.importFiles(batches, createMissing);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDone(importable);
  };

  if (done !== null) {
    return (
      <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={[s.title, { color: p.text }]}>
            Imported {done} transaction{done === 1 ? '' : 's'}
          </Text>
          <Text style={[s.sub, { color: p.text2 }]}>
            They are filed under the accounts you chose and the balances have moved to match.
          </Text>
        </Card>
        <Button label="Back to Settings" onPress={nav.back} />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
      <Text style={[s.lede, { color: p.text2 }]}>
        Import takes CSV, QIF, OFX, Excel and JSON files from another app — a bank export, a Wallet by
        BudgetBakers export, a spreadsheet, a JSON dump. Add one or more files and the app works out
        each file's currency on its own, creating the account it needs, so you can just check what it
        read and import.
      </Text>

      <SectionHead title="NOT SURE WHAT TO EXPECT?" />
      <Card>
        <Text style={[s.title, { color: p.text }]}>Download a sample file</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          One small file in each format the app can read, so you can see the shape before you try your
          own. Download one, then add it above exactly as you would a file from your bank.
        </Text>
        <View style={{ marginTop: 8 }}>
          {samples.map((sample) => (
            <SampleDownloadRow key={sample.format} sample={sample} />
          ))}
        </View>
      </Card>

      <SectionHead title="FILES" />
      <FilePicker onFiles={addFiles} />

      {files.length === 0 ? (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No files yet. Add a CSV, QIF, OFX, Excel or JSON file to see its rows before anything is written.
          </Text>
        </Card>
      ) : null}

      {files.map((f, i) => {
        // What this file will actually write, once any removed accounts are taken
        // out — so the count and the summary agree with the Import button.
        const willImport = keptPreview(f, i);
        const usable = fileUsable(f);
        const table = tableOf(f);
        const rowCount = f.format === 'csv' || f.format === 'json' || f.format === 'xlsx' ? table.rows.length : f.records.length;
        // A file that names an account or a currency on every row is split by
        // them, so the single-currency and single-account pickers below are
        // replaced by a read-out of what the file itself says.
        const namesAccounts = f.format === 'csv' || f.format === 'json' || f.format === 'xlsx' ? f.mapping.account !== null : false;
        const namesCurrency = f.format === 'csv' || f.format === 'json' || f.format === 'xlsx' ? f.mapping.currency !== null : false;
        const groups = fileUsable(f) ? groupsFor(f, i) : [];
        const removedKeys = f.removedGroups ?? [];
        const kept = groups.filter((g) => !removedKeys.includes(g.key));
        const dropped = groups.filter((g) => removedKeys.includes(g.key));
        const groupCurrencies = [...new Set(kept.map((g) => g.currency))];
        return (
          <Card key={`${f.name}-${i}`}>
            <View style={s.fileHead}>
              <Text style={[s.fileName, { color: p.text }]} numberOfLines={1}>
                {f.name}
              </Text>
              <Pressable onPress={() => removeFile(i)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove ${f.name}`}>
                <Text style={{ color: p.neg, fontSize: type.label }}>Remove</Text>
              </Pressable>
            </View>
            <Text style={[s.fileMeta, { color: p.text2 }]}>
              {f.format === 'csv' || f.format === 'json'
                ? `${rowCount} data row${rowCount === 1 ? '' : 's'} · ${table.headers.length} column${table.headers.length === 1 ? '' : 's'}`
                : f.format === 'xlsx'
                  ? `${rowCount} data row${rowCount === 1 ? '' : 's'} · ${table.headers.length} column${table.headers.length === 1 ? '' : 's'}${f.sheets.length > 1 ? ` · ${f.sheets.length} sheets` : ''}`
                  : `${f.format.toUpperCase()} · ${rowCount} record${rowCount === 1 ? '' : 's'}`}
            </Text>

            {f.format === 'xlsx' && f.sheets.length > 1 ? (
              <Field label="Sheet">
                <ListPicker
                  options={f.sheets.map((sh, index) => ({ value: String(index), label: sh.name || `Sheet ${index + 1}` }))}
                  value={String(f.sheetIndex)}
                  onChange={(v) => pickSheet(i, Number(v))}
                  placeholder="Pick a sheet"
                  searchPlaceholder="Search sheets"
                  accessibilityLabel={`Sheet of ${f.name}`}
                />
              </Field>
            ) : null}

            {namesAccounts || namesCurrency ? (
              <>
                <Text style={[s.fieldGroupLabel, { color: p.text2 }]}>WHAT THE FILE SAYS</Text>
                <Text style={[s.hint, { color: p.text3 }]}>
                  This file names {namesAccounts ? 'an account' : ''}{namesAccounts && namesCurrency ? ' and ' : ''}
                  {namesCurrency ? 'a currency' : ''} on every row, so it is split by them rather than sent to one
                  account — {kept.length} account{kept.length === 1 ? '' : 's'} in {groupCurrencies.length}{' '}
                  currenc{groupCurrencies.length === 1 ? 'y' : 'ies'}. Each account the app does not have is created.
                  {kept.length > 1 ? ' Remove any you do not want to import.' : ''}
                </Text>
                <View style={s.groupList}>
                  {kept.map((g) => {
                    const existing = g.accountId ? accounts.find((a) => a.id === g.accountId) : undefined;
                    const cid = `${i}:${g.key}`;
                    const confirming = confirmGroup === cid;
                    return (
                      <View key={g.key} style={[s.groupRow, { borderBottomColor: p.border }]}>
                        <View style={s.groupMetaCol}>
                          <Text style={[s.groupName, { color: p.text }]} numberOfLines={1}>
                            {existing ? existing.name : g.accountName || accountNameFor(g.currency)}
                          </Text>
                          <Text style={[s.groupMeta, { color: p.text3 }]}>
                            {g.currency} · {g.rows.length} row{g.rows.length === 1 ? '' : 's'}
                            {existing ? '' : ' · new account'}
                          </Text>
                        </View>
                        {confirming ? (
                          <View style={s.groupConfirm}>
                            <Pressable onPress={() => setConfirmGroup(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Keep this account">
                              <Text style={[s.groupAction, { color: p.text2 }]}>Keep</Text>
                            </Pressable>
                            <Pressable
                              onPress={() => { toggleGroup(i, g.key); setConfirmGroup(null); }}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`Remove ${existing ? existing.name : g.accountName || accountNameFor(g.currency)} from this import`}
                            >
                              <Text style={[s.groupAction, { color: p.neg }]}>Remove</Text>
                            </Pressable>
                          </View>
                        ) : (
                          <Pressable
                            onPress={() => setConfirmGroup(cid)}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Remove ${existing ? existing.name : g.accountName || accountNameFor(g.currency)} from this import`}
                          >
                            <Text style={[s.groupAction, { color: p.neg }]}>Remove</Text>
                          </Pressable>
                        )}
                      </View>
                    );
                  })}
                </View>
                {dropped.length > 0 ? (
                  <View style={s.groupDropped}>
                    <Text style={[s.hint, { color: p.text3 }]}>
                      {dropped.length} account{dropped.length === 1 ? '' : 's'} left out
                      {' '}({dropped.reduce((n, g) => n + g.rows.length, 0)} row
                      {dropped.reduce((n, g) => n + g.rows.length, 0) === 1 ? '' : 's'}). They are not imported.
                    </Text>
                    {dropped.map((g) => {
                      const existing = g.accountId ? accounts.find((a) => a.id === g.accountId) : undefined;
                      return (
                        <View key={g.key} style={s.groupRow}>
                          <View style={s.groupMetaCol}>
                            <Text style={[s.groupName, { color: p.text3, textDecorationLine: 'line-through' }]} numberOfLines={1}>
                              {existing ? existing.name : g.accountName || accountNameFor(g.currency)}
                            </Text>
                            <Text style={[s.groupMeta, { color: p.text3 }]}>
                              {g.currency} · {g.rows.length} row{g.rows.length === 1 ? '' : 's'} · left out
                            </Text>
                          </View>
                          <Pressable
                            onPress={() => toggleGroup(i, g.key)}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel={`Restore ${existing ? existing.name : g.accountName || accountNameFor(g.currency)} to this import`}
                          >
                            <Text style={[s.groupAction, { color: p.accent }]}>Undo</Text>
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                ) : null}
              </>
            ) : (
              <>
                <Field label="Currency of this file">
                  <ListPicker
                    options={currencyOptions()}
                    value={f.currency}
                    onChange={(v) => patchFile(i, { currency: v, accountId: rescopeAccount(accounts, v, f.accountId), currencySource: 'manual' })}
                    placeholder="Pick a currency"
                    searchPlaceholder="Search currencies"
                    accessibilityLabel={`Currency of ${f.name}`}
                  />
                </Field>
                <Text style={[s.hint, { color: p.text3 }]}>
                  {f.currencySource === 'manual'
                    ? 'Set by you.'
                    : f.currencySource === 'detected'
                      ? `Read from the file — ${nameFor(f.currency)}. Change it if that is wrong.`
                      : `The file does not say, so this is your main currency (${f.currency}). Change it if the file is in another.`}
                </Text>

                <Field label="Import into">
                  <ListPicker
                    options={accountOptionsFor(f.currency)}
                    value={f.accountId}
                    onChange={(v) => patchFile(i, { accountId: v })}
                    placeholder={accountOptionsFor(f.currency).length === 0 ? `New ${f.currency} account will be created` : 'Pick an account'}
                    searchPlaceholder="Search accounts"
                    accessibilityLabel={`Account for ${f.name}`}
                  />
                </Field>
                {accountOptionsFor(f.currency).length === 0 ? (
                  <Text style={[s.hint, { color: p.text3 }]}>
                    You have no {nameFor(f.currency)} account, so one is created for you — a
                    {' '}{f.accountType.toLowerCase()} account named “{accountNameFor(f.currency)}”. Its
                    {' '}amounts stay in {f.currency}, in their own ledger.
                  </Text>
                ) : null}
              </>
            )}

            {f.format === 'qif' ? (
              <Text style={[s.hint, { color: p.text3 }]}>
                QIF names its own fields, so there is nothing to map — the date, amount, payee
                and category are read from the file directly.
              </Text>
            ) : f.format === 'ofx' ? (
              <Text style={[s.hint, { color: p.text3 }]}>
                OFX names its own fields, so there is nothing to map — the date, amount and payee
                are read from the file directly. OFX carries no category, so every row lands
                Uncategorised.
              </Text>
            ) : (
              <>
                <Text style={[s.fieldGroupLabel, { color: p.text2 }]}>COLUMNS</Text>
                <Text style={[s.hint, { color: p.text3 }]}>
                  {f.format === 'xlsx'
                    ? 'Matched from the sheet’s own header row. Change any that are wrong. The amount can be one signed column, or a money-out and a money-in pair.'
                    : f.format === 'json'
                      ? 'Matched from the keys the records share. Change any that are wrong. The amount can be one signed column, or a money-out and a money-in pair.'
                      : 'Matched from the file’s own header row. Change any that are wrong. The amount can be one signed column, or a money-out and a money-in pair.'}
                </Text>
                {FIELDS.map((field) => (
                  <Field key={field.key} label={field.label + (field.optional ? ' (optional)' : '')}>
                    <ListPicker
                      options={[
                        { value: '', label: 'Not in this file' },
                        ...table.headers.map((h, col) => ({
                          value: String(col),
                          label: h || `Column ${col + 1}`,
                          hint: table.rows[0]?.[col] ?? '',
                        })),
                      ]}
                      value={f.mapping[field.key] === null ? '' : String(f.mapping[field.key])}
                      onChange={(v) => patchFile(i, { mapping: { ...f.mapping, [field.key]: v === '' ? null : Number(v) } })}
                      placeholder="Not in this file"
                      searchPlaceholder="Search columns"
                      accessibilityLabel={field.label}
                    />
                  </Field>
                ))}
              </>
            )}

            {!usable ? (
              <Notice message="This file needs an amount column — a single amount, or a money-out/money-in pair — before it can be imported." />
            ) : willImport.rows.length === 0 ? (
              <Notice
                message={
                  f.format === 'csv' || f.format === 'json' || f.format === 'xlsx'
                    ? 'No rows in this file could be read with these columns.'
                    : 'No rows in this file could be read.'
                }
              />
            ) : (
              <PreviewSummary preview={willImport} currency={f.currency} />
            )}
          </Card>
        );
      })}

      {files.length > 0 ? (
        <>
          <Card>
            <View style={s.toggleRow}>
              <View style={s.toggleMeta}>
                <Text style={[s.title, { color: p.text }]}>Create missing categories</Text>
                <Text style={[s.sub, { color: p.text2 }]}>
                  Categories named in the file that the app does not have are created for you.
                  Turn this off to file those rows under Uncategorised instead.
                </Text>
              </View>
              <Switch value={createMissing} onValueChange={setCreateMissing} />
            </View>
          </Card>

          {error ? <Notice message={error} /> : null}

          <Button
            label={ready ? `Import ${importable} transaction${importable === 1 ? '' : 's'}` : 'Import'}
            onPress={run}
            disabled={!ready}
          />
          {skippedCount > 0 ? (
            <Text style={[s.note, { color: p.text3 }]}>
              {skippedCount} row{skippedCount === 1 ? '' : 's'} cannot be read and will be left
              out. Each is listed under its file above.
            </Text>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

/** The rows a file will create, and the ones it cannot, so nothing is a surprise
    at the moment of import. */
function PreviewSummary({ preview, currency }: { preview: ImportResult; currency: string }) {
  const { palette: p } = useTheme();
  const shown = preview.rows.slice(0, 8);
  return (
    <View style={[s.preview, { borderColor: p.border }]}>
      <Text style={[s.previewHead, { color: p.text2 }]}>
        WILL IMPORT {preview.rows.length} ROW{preview.rows.length === 1 ? '' : 'S'}
      </Text>
      {shown.map((r) => (
        <View key={r.line} style={[s.previewRow, { borderBottomColor: p.border }]}>
          <Text style={[s.previewDate, { color: p.text3 }]}>{r.date}</Text>
          <Text style={[s.previewPayee, { color: p.text }]} numberOfLines={1}>
            {r.payee}
            {r.unmatchedCategory ? (
              <Text style={{ color: p.text3 }}>{` · ${r.unmatchedCategory}`}</Text>
            ) : null}
          </Text>
          <Text style={[s.previewAmount, { color: r.amount < 0 ? p.neg : p.pos }]}>
            {figure(r.amount, r.currency ?? currency, 12)}
          </Text>
        </View>
      ))}
      {preview.rows.length > shown.length ? (
        <Text style={[s.previewMore, { color: p.text3 }]}>
          …and {preview.rows.length - shown.length} more.
        </Text>
      ) : null}

      {preview.unmatchedCategories.length > 0 ? (
        <Text style={[s.previewMore, { color: p.text3 }]}>
          New categories: {preview.unmatchedCategories.map((c) => c.name).join(', ')}.
        </Text>
      ) : null}

      {preview.skipped.length > 0 ? (
        <View style={s.skipped}>
          <Text style={[s.previewHead, { color: p.neg }]}>
            {preview.skipped.length} ROW{preview.skipped.length === 1 ? '' : 'S'} LEFT OUT
          </Text>
          {preview.skipped.slice(0, 6).map((s2) => (
            <Text key={s2.line} style={[s.skipLine, { color: p.text2 }]}>
              Row {s2.line}: {s2.reason}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** The file picker.

    A real `<input type="file">` on the web, because that is the only way a browser
    hands over a file's contents, and it is opened by a styled button rather than
    shown raw so it looks like the rest of the app. On native there is no file
    system access in this build, so the button says so instead of doing nothing. */
function FilePicker({ onFiles }: { onFiles: (files: { name: string; bytes: Uint8Array }[]) => void }) {
  const { palette: p } = useTheme();
  const [busy, setBusy] = useState(false);

  const open = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.qif,.ofx,.xlsx,.json,text/csv,text/plain,application/qif,application/x-ofx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    input.multiple = true;
    input.onchange = () => {
      const chosen = Array.from(input.files ?? []);
      if (chosen.length === 0) return;
      setBusy(true);
      Promise.all(
        chosen.map(
          (file) =>
            // Read bytes, not text: an Excel file is a ZIP archive, and decoding it
            // as text would corrupt it. A text file decodes back exactly.
            new Promise<{ name: string; bytes: Uint8Array }>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve({ name: file.name, bytes: new Uint8Array(reader.result as ArrayBuffer ?? new ArrayBuffer(0)) });
              reader.onerror = () => resolve({ name: file.name, bytes: new Uint8Array(0) });
              reader.readAsArrayBuffer(file);
            }),
        ),
      ).then((files) => {
        setBusy(false);
        onFiles(files);
      });
    };
    input.click();
  };

  return (
    <Card onPress={Platform.OS === 'web' ? open : undefined}>
      <View style={s.pickRow}>
        <View style={s.pickMeta}>
          <Text style={[s.title, { color: p.text }]}>
            {busy ? 'Reading…' : 'Add CSV, QIF, OFX, Excel or JSON files'}
          </Text>
          <Text style={[s.sub, { color: p.text2 }]}>
            {Platform.OS === 'web'
              ? 'Choose one or more files. Nothing is imported until you say so.'
              : 'Reading files needs the web build — file access arrives with the native build.'}
          </Text>
        </View>
        {Platform.OS === 'web' ? (
          <Text style={[s.pickAction, { color: p.accent }]}>Choose…</Text>
        ) : null}
      </View>
    </Card>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 96 },
  lede: { fontSize: type.label, lineHeight: 18, marginBottom: 12 },
  title: { fontSize: type.body },
  sub: { fontSize: type.label, lineHeight: 18, marginTop: 4 },
  note: { fontSize: type.tiny, marginTop: 12, lineHeight: 16 },
  hint: { fontSize: type.tiny, lineHeight: 16, marginBottom: 8 },
  fieldGroupLabel: { fontSize: type.tiny, letterSpacing: 0.6, marginTop: 8, marginBottom: 4 },

  fileHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  fileName: { flex: 1, fontSize: type.body },
  fileMeta: { fontSize: type.tiny, marginTop: 2, marginBottom: 8 },

  pickRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  pickMeta: { flex: 1 },
  pickAction: { fontSize: type.label },

  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleMeta: { flex: 1 },

  preview: { borderTopWidth: 1, marginTop: 12, paddingTop: 10 },
  previewHead: { fontSize: type.tiny, letterSpacing: 0.6, marginBottom: 6 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, borderBottomWidth: 1 },
  previewDate: { fontSize: type.tiny, width: 78 },
  previewPayee: { flex: 1, fontSize: type.label },
  previewAmount: { fontSize: type.label },
  previewMore: { fontSize: type.tiny, marginTop: 6 },
  skipped: { marginTop: 12 },
  skipLine: { fontSize: type.tiny, lineHeight: 16 },

  groupList: { marginTop: 4, marginBottom: 8 },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderBottomWidth: 1 },
  groupMetaCol: { flex: 1, minWidth: 0 },
  groupName: { fontSize: type.label },
  groupMeta: { fontSize: type.tiny, marginTop: 2 },
  groupAction: { fontSize: type.label, fontFamily: font.bold },
  groupConfirm: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  groupDropped: { marginTop: 4 },
});

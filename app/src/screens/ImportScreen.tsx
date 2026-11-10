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

   A CSV carries its column mapping and shows the mapping panel; a QIF or OFX names
   its own fields and needs no mapping, so it shows a short note instead. The format
   is read from the file's contents, not its name.

   The only web-only piece is reading the chosen files into text; everything
   below that is the pure logic in `logic/import.ts`, which is tested without a
   browser. */

import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, SectionHead } from '../ui/components';
import { Button, Field, ListPicker, Notice, currencyOptions } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { figure } from '../logic/money';
import {
  buildImport, buildImportFromOfx, buildImportFromQif, detectFormat, guessMapping, isMappingUsable,
  parseCsv, parseOfx, parseQif,
  type ColumnMapping, type CsvTable, type ImportResult, type OfxRecord, type QifRecord,
} from '../logic/import';

/** A file the user chose, with the choices made about it.

    A CSV file carries its parsed table and a column mapping; a QIF or OFX file
    carries its parsed records and needs no mapping, because both name their own
    fields. They are kept apart so the screen shows a column panel for the one
    that needs it and not for the others, rather than pretending a QIF or OFX file
    has columns to map. */
type PickedFile =
  | { format: 'csv'; name: string; table: CsvTable; currency: string; accountId: string; mapping: ColumnMapping }
  | { format: 'qif'; name: string; records: QifRecord[]; currency: string; accountId: string }
  | { format: 'ofx'; name: string; records: OfxRecord[]; currency: string; accountId: string };

/** The file fields, in the order the mapping panel lists them. */
const FIELDS: { key: keyof ColumnMapping; label: string; optional?: boolean }[] = [
  { key: 'date', label: 'Date' },
  { key: 'amount', label: 'Amount' },
  { key: 'debit', label: 'Money out', optional: true },
  { key: 'credit', label: 'Money in', optional: true },
  { key: 'payee', label: 'Payee or description' },
  { key: 'category', label: 'Category', optional: true },
];

export function ImportScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();

  const [files, setFiles] = useState<PickedFile[]>([]);
  const [createMissing, setCreateMissing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  const accounts = app.data.accounts;
  const accountOptions = accounts.map((a) => ({
    value: a.id,
    label: `${a.name} (${a.currency})`,
    hint: a.emoji,
  }));

  /** Add the chosen files, reading each into rows and guessing a CSV's mapping.

      The format is decided from the file's own contents, not its name, so a QIF
      file that was renamed `.csv` still reads as QIF. A CSV with no header row the
      app can use — no amount column at all — is still added, so the user can map it
      by hand rather than being told "no" with no way to say otherwise; the unusable
      state is shown instead, on the file. QIF and OFX need no mapping: their fields
      name themselves. */
  const addFiles = (picked: { name: string; text: string }[]) => {
    setError(null);
    setDone(null);
    setFiles((prev) => [
      ...prev,
      ...picked.map((f): PickedFile => {
        const shared = { name: f.name, currency: app.primaryCurrency, accountId: accounts[0]?.id ?? '' };
        const format = detectFormat(f.text);
        if (format === 'qif') return { format: 'qif', ...shared, records: parseQif(f.text) };
        if (format === 'ofx') return { format: 'ofx', ...shared, records: parseOfx(f.text) };
        const table = parseCsv(f.text);
        return { format: 'csv', ...shared, table, mapping: guessMapping(table.headers) };
      }),
    ]);
  };

  const patchFile = (i: number, patch: Partial<{ currency: string; accountId: string; mapping: ColumnMapping }>) => {
    setFiles((prev) => prev.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  };

  const removeFile = (i: number) => {
    setFiles((prev) => prev.filter((_, j) => j !== i));
  };

  // The preview is recomputed from the current choices rather than stored, so a
  // change to a mapping or a currency is reflected the moment it is made.
  const previews: ImportResult[] = files.map((f) => {
    if (f.format === 'qif') return buildImportFromQif(f.records, f.currency, app.data.categories);
    if (f.format === 'ofx') return buildImportFromOfx(f.records);
    return buildImport(f.table, f.mapping, f.currency, app.data.categories);
  });

  /** A file is usable when it has a mapping that can yield an amount — a QIF or OFX
      file always can, because it names its own fields. */
  const fileUsable = (f: PickedFile): boolean => (f.format === 'csv' ? isMappingUsable(f.mapping) : true);

  const importable = files.reduce((n, f, i) => n + (fileUsable(f) ? previews[i].rows.length : 0), 0);
  const skippedCount = previews.reduce((n, r) => n + r.skipped.length, 0);
  const ready = files.length > 0 && files.every((f, i) => fileUsable(f) && f.accountId && previews[i].rows.length > 0);

  const run = () => {
    setError(null);
    const batches = files.map((f, i) => ({
      accountId: f.accountId,
      rows: previews[i].rows.map((r) => ({
        date: r.date,
        amount: r.amount,
        payee: r.payee,
        cat: r.cat,
        catName: r.unmatchedCategory,
      })),
    }));
    const result = app.importFiles(batches, createMissing);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDone(importable);
  };

  if (done !== null) {
    return (
      <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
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
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Text style={[s.lede, { color: p.text2 }]}>
        Import takes CSV, QIF and OFX files from another app — a bank export, a Wallet by
        BudgetBakers export, a spreadsheet. Add one or more files, say what currency each is
        in and which account it goes into, check what the app read, then import.
      </Text>

      <SectionHead title="FILES" />
      <FilePicker onFiles={addFiles} />

      {files.length === 0 ? (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No files yet. Add a CSV, QIF or OFX file to see its rows before anything is written.
          </Text>
        </Card>
      ) : null}

      {files.map((f, i) => {
        const preview = previews[i];
        const usable = fileUsable(f);
        const rowCount = f.format === 'csv' ? f.table.rows.length : f.records.length;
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
              {f.format === 'csv'
                ? `${rowCount} data row${rowCount === 1 ? '' : 's'} · ${f.table.headers.length} column${f.table.headers.length === 1 ? '' : 's'}`
                : `${f.format.toUpperCase()} · ${rowCount} record${rowCount === 1 ? '' : 's'}`}
            </Text>

            <Field label="Currency of this file">
              <ListPicker
                options={currencyOptions()}
                value={f.currency}
                onChange={(v) => patchFile(i, { currency: v })}
                placeholder="Pick a currency"
                searchPlaceholder="Search currencies"
                accessibilityLabel={`Currency of ${f.name}`}
              />
            </Field>

            <Field label="Import into">
              <ListPicker
                options={accountOptions}
                value={f.accountId}
                onChange={(v) => patchFile(i, { accountId: v })}
                placeholder="Pick an account"
                searchPlaceholder="Search accounts"
                accessibilityLabel={`Account for ${f.name}`}
              />
            </Field>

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
                  Matched from the file's own header row. Change any that are wrong. The amount can
                  be one signed column, or a money-out and a money-in pair.
                </Text>
                {FIELDS.map((field) => (
                  <Field key={field.key} label={field.label + (field.optional ? ' (optional)' : '')}>
                    <ListPicker
                      options={[
                        { value: '', label: 'Not in this file' },
                        ...f.table.headers.map((h, col) => ({
                          value: String(col),
                          label: h || `Column ${col + 1}`,
                          hint: f.table.rows[0]?.[col] ?? '',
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
            ) : preview.rows.length === 0 ? (
              <Notice
                message={
                  f.format === 'csv'
                    ? 'No rows in this file could be read with these columns.'
                    : 'No rows in this file could be read.'
                }
              />
            ) : (
              <PreviewSummary preview={preview} currency={f.currency} />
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
            {figure(r.amount, currency, 12)}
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
function FilePicker({ onFiles }: { onFiles: (files: { name: string; text: string }[]) => void }) {
  const { palette: p } = useTheme();
  const [busy, setBusy] = useState(false);

  const open = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,.qif,.ofx,text/csv,text/plain,application/qif,application/x-ofx';
    input.multiple = true;
    input.onchange = () => {
      const chosen = Array.from(input.files ?? []);
      if (chosen.length === 0) return;
      setBusy(true);
      Promise.all(
        chosen.map(
          (file) =>
            new Promise<{ name: string; text: string }>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve({ name: file.name, text: String(reader.result ?? '') });
              reader.onerror = () => resolve({ name: file.name, text: '' });
              reader.readAsText(file);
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
            {busy ? 'Reading…' : 'Add CSV, QIF or OFX files'}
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
});

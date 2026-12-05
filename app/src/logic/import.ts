/* Allfold — importing transactions from another app.

   Five formats so far. CSV came first, because it is the one every other app can
   produce and the one whose shape cannot be assumed: a bank export, a Wallet by
   BudgetBakers export and a hand-kept spreadsheet are all "CSV" and none of them
   agrees on the column order, the date format or how a minus sign is written. So
   the CSV importer does not guess once and hope — it reads the file's own header
   row, proposes a mapping, and lets the user correct it before anything is
   written. QIF came next, and needs none of that: its fields name themselves, so
   it is read straight into the same preview. OFX is the format banks emit; it also
   names its own fields, and carries no category. Excel is the odd one out: an
   .xlsx is a ZIP of XML rather than text, so it is read into the same table a CSV
   gives (see `xlsx.ts`) and then reuses the CSV mapping path. JSON is the same
   idea — a JSON export from another app is turned into that table too, because the
   shape of a record is the user's to map. `detectFormat` decides which text reader
   a file needs from its contents, not its name; the screen spots a workbook by its
   opening bytes before decoding anything. Nothing here touches the store; it turns
   a file into a preview, and the screen decides whether to commit it.

   Everything is pure and takes its inputs explicitly, so the whole thing is
   testable in plain Node with no DOM: a file's bytes in, rows out. The DOM only
   appears at the very edge, where a file is read. */

import type { AccountType, CurrencyCode } from '../types.ts';
import { ALL_CURRENCIES, currencyInfo, decimalsFor, isKnownCurrency, nameFor } from '../data/currencies.ts';

/** The text file formats the importer can read.

    Excel is not here: an .xlsx is a ZIP of XML, i.e. bytes rather than text, so it
    is told apart by its opening bytes (`looksLikeZip`, in `xlsx.ts`) before a file
    is ever decoded as text. */
export type ImportFormat = 'csv' | 'qif' | 'ofx' | 'json';

/** Decide a file's format from its contents, not its name.

    Each format announces itself: OFX with an `<OFX>` tag (and, in the older
    SGML shape, a leading `OFXHEADER:` block), QIF with a `!Type:` header or a
    line that is just `^`, CSV with a delimiter on the first line, and JSON with a
    leading `{` or `[`. Reading the contents rather than the extension means a file
    the user renamed still reads correctly. A file that looks like none of them is
    left null, and the screen falls back to CSV so the user can still map it by
    hand. */
export function detectFormat(text: string): ImportFormat | null {
  const lines = text.split(/\r?\n/);
  const first = lines.find((l) => l.trim().length > 0)?.trim() ?? '';
  // JSON first: a JSON document has no line-oriented shape, so the QIF `^` scan
  // below could otherwise match a string value that happens to be a lone caret.
  if (first.startsWith('{') || first.startsWith('[')) return 'json';
  if (/^OFXHEADER\s*:/i.test(first) || /<OFX\b/i.test(text)) return 'ofx';
  if (/^!\s*type:/i.test(first)) return 'qif';
  if (lines.some((l) => l.trim() === '^')) return 'qif';
  if (/[,;\t|]/.test(first)) return 'csv';
  return null;
}

/* ---------------- CSV parsing ---------------- */

/** A file read into a header row and the data rows under it.

    The shape every tabular importer produces — a CSV and an Excel sheet both
    arrive as this — so the mapping wizard and `buildImport` work on either. */
export interface DataTable {
  headers: string[];
  /** Data rows, each the same length as `headers` (short rows padded with ''). */
  rows: string[][];
  /** The 1-based line each data row came from, when the source has real line
      numbers (a spreadsheet row). Absent for a CSV, whose lines are implied by
      position. */
  rowLines?: number[];
}

/** One parsed CSV file: its header row, its data rows, and the delimiter used. */
export interface CsvTable extends DataTable {
  /** The field delimiter that was detected: ',' ';' '\t' or '|'. */
  delimiter: string;
}

/** Pick the delimiter by counting candidates in the header line.

    A comma is the default, but a European export writes "1.234,56" and so cannot
    also use the comma as its separator — it uses a semicolon. Tab and pipe show
    up from spreadsheet copies. Counting the header line is enough: a header names
    several columns, so the real delimiter is the one that appears most often
    there, and a delimiter inside a quoted header is ignored because the count
    runs over the line with quoting stripped. */
export function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? '';
  const stripped = firstLine.replace(/"[^"]*"/g, '');
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = 0;
  for (const c of candidates) {
    const n = stripped.split(c).length - 1;
    if (n > bestCount) {
      best = c;
      bestCount = n;
    }
  }
  return best;
}

/** Parse CSV text into a header row and data rows (RFC 4180).

    Handles the three things a naive `split(',')` gets wrong: a quoted field may
    contain the delimiter, a newline, or an escaped quote (`""`). CRLF and a
    trailing newline are accepted, and a blank trailing line is dropped rather
    than imported as an empty transaction. Rows are padded or truncated to the
    header length so every row has a value for every column. */
export function parseCsv(text: string, delimiter?: string): CsvTable {
  const delim = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let field = '';
  let row: string[] = [];
  let inQuotes = false;

  // A single forward scan, because a quoted field can contain a newline: the
  // input cannot be split into lines first without corrupting those fields.
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      // Treat CRLF as one break: skip the \n when the \r was already seen.
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      field = '';
      row = [];
    } else {
      field += ch;
    }
  }
  // The final field/row, unless the file ended on a newline (nothing pending).
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim().length > 0));
  const headers = (nonEmpty.shift() ?? []).map((h) => h.trim());
  const data = nonEmpty.map((r) => {
    const out = r.slice(0, headers.length);
    while (out.length < headers.length) out.push('');
    return out;
  });
  return { headers, rows: data, delimiter: delim };
}

/* ---------------- JSON parsing ---------------- */

/** Read a JSON export into a header row and data rows.

    A JSON export has no fixed shape — that is the whole point of the format — so
    this does not try to know one. It finds the list of records and turns each into
    a row, exactly as a CSV or an Excel sheet does, and lets the mapping wizard
    decide what the columns mean. Three shapes are accepted, because they are what
    a "transactions" export actually looks like in the wild:

    - an array of objects — `[{ "date": …, "amount": … }, …]`;
    - an object wrapping one — `{ "transactions": [ … ] }`, where the first
      array-of-objects value is taken;
    - an array of arrays, the first row naming the columns — `[["Date","Amount"], …]`.

    An object's keys, in the order the first record lists them, become the headers,
    and each value is written as the text a cell would hold. A number keeps its
    digits (`-42.1` stays `-42.1`) and a boolean becomes `true`/`false`, so the
    amount and date readers downstream see what a CSV would have given them. A
    nested object or array is left blank rather than dumped in as JSON: it is not a
    value the mapping wizard can use, and showing `[object Object]` would be worse
    than showing nothing. */
export function parseJson(text: string): DataTable | null {
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return null;
  }

  const records = recordArray(root);
  if (records === null) return null;

  // An array of arrays: the first row is the header, the rest are data.
  if (records.every((r) => Array.isArray(r))) {
    const all = records as unknown[][];
    if (all.length === 0) return null;
    const headers = (all[0] ?? []).map((h) => cellText(h).trim());
    const rows = all.slice(1).map((r) => padTo(r.map(cellText), headers.length));
    return { headers, rows, rowLines: rows.map((_, i) => i + 1) };
  }

  const objects = records.filter((r): r is Record<string, unknown> => isObject(r));
  if (objects.length === 0) return null;

  const headers: string[] = [];
  for (const rec of objects) {
    for (const key of Object.keys(rec)) if (!headers.includes(key)) headers.push(key);
  }
  const rows = objects.map((rec) => headers.map((h) => cellText(rec[h])));
  return { headers, rows, rowLines: rows.map((_, i) => i + 1) };
}

/** The list of records inside a parsed JSON document, or null.

    An array is taken as-is; an object is searched for the first value that is an
    array of objects, so a wrapper key (`transactions`, `data`, `items`, …) is found
    without the app having to know its name. */
function recordArray(root: unknown): unknown[] | null {
  if (Array.isArray(root)) return root;
  if (isObject(root)) {
    for (const value of Object.values(root)) {
      if (Array.isArray(value) && value.some((v) => isObject(v))) return value;
    }
  }
  return null;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** A cell value as the text a CSV cell would hold. */
function cellText(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return '';
}

function padTo(row: string[], width: number): string[] {
  const out = row.slice(0, width);
  while (out.length < width) out.push('');
  return out;
}

/* ---------------- column mapping ---------------- */

/** What each column of the file means. A field is a header index, or null when
    the file has no such column (a category column is optional). */
export interface ColumnMapping {
  date: number | null;
  /** A single signed amount column. Used when `debit`/`credit` are not set. */
  amount: number | null;
  /** Separate outgoing and incoming columns, as many bank exports use. When both
      are null the signed `amount` column is used instead. */
  debit: number | null;
  credit: number | null;
  /** A direction column — "Debit"/"Credit", "DR"/"CR", "Withdrawal"/"Deposit".
      Many exports write every amount positive and put the direction here, so
      without it a whole file reads as income. Signs the `amount` column; ignored
      when a `debit`/`credit` pair is present, which already carries the sign. */
  type: number | null;
  payee: number | null;
  /** A free-text note column — "Notes", "Memo", "Remarks" — used as the payee
      when the payee column is blank. Many exports carry the useful description
      here and leave the payee empty, so a file that has one would otherwise read
      every row as a bare "Imported". */
  note: number | null;
  category: number | null;
  /** A column naming each row's own currency. A file with one can hold rows in
      more than one currency, so this is read per row rather than assumed once. */
  currency: number | null;
  /** A column naming each row's own account — a "Wallet by BudgetBakers" export
      has one. A file with it feeds several accounts, and each is created if the
      user does not have it yet, instead of every row being lumped into one. */
  account: number | null;
}

const HEADER_HINTS: Record<keyof ColumnMapping, RegExp[]> = {
  date: [/^date$/i, /date/i, /^when$/i, /^booked/i, /^posted/i, /^value/i],
  amount: [/^amount$/i, /amount/i, /^value$/i, /^sum$/i],
  debit: [/^debit/i, /^paid out$/i, /^money out$/i, /^out$/i, /^withdrawal/i],
  credit: [/^credit/i, /^paid in$/i, /^money in$/i, /^in$/i, /^deposit/i],
  // Deliberately narrow: a "Type" that is not a direction (a card type, a
  // payment scheme) must not be claimed here, so only headers that name a
  // direction are offered. `buildImport` applies it only to a value it
  // recognises, so an unclaimed column is harmless. The paired names are listed
  // in both orders, and with or without a slash, because an export writes the
  // same column as "Income/Expense" or "Income / Expense" interchangeably.
  type: [
    /^type$/i,
    /^debit\s*\/?\s*credit$/i,
    /^credit\s*\/?\s*debit$/i,
    /^dr\s*\/?\s*cr$/i,
    /^cr\s*\/?\s*dr$/i,
    /^direction$/i,
    /^transaction\s*type$/i,
    /^income\s*\/?\s*expense$/i,
    /^expense\s*\/?\s*income$/i,
    /^money\s*in\s*\/?\s*out$/i,
    /^money\s*out\s*\/?\s*in$/i,
    /^in\s*\/?\s*out$/i,
    /^out\s*\/?\s*in$/i,
    /^deposit\s*\/?\s*withdrawal$/i,
    /^withdrawal\s*\/?\s*deposit$/i,
  ],
  payee: [/^payee$/i, /^name$/i, /^description$/i, /^details$/i, /^merchant$/i, /^narrative$/i],
  note: [/^notes?$/i, /^memo$/i, /^remarks?$/i, /^comment/i],
  category: [/^category$/i, /^categories$/i, /^cat$/i, /^tag/i],
  currency: [/^currency$/i, /^ccy$/i, /^cur$/i, /^currency\s*code$/i],
  account: [/^account$/i, /^account\s*name$/i, /^wallet$/i, /^account\s*id$/i],
};

/** Propose a mapping from the file's own headers.

    The proposal is a starting point, not a decision: the screen shows it and the
    user can change any column. Two rules keep it honest — the same column is
    never assigned to two fields (so a lone "Amount" does not become both debit
    and credit), and a mapping with neither an amount column nor a debit/credit
    pair is not usable, which `isMappingUsable` reports rather than the guess
    silently importing nothing. */
export function guessMapping(headers: string[]): ColumnMapping {
  const used = new Set<number>();
  const take = (patterns: RegExp[]): number | null => {
    // Try each pattern in turn, and within a pattern the first header not already
    // claimed. Skipping used columns *inside* the loop matters: a broad pattern
    // like `/^debit/i` matches "Debit/Credit" too, so if that column is already the
    // direction column the debit search must fall through to a later pattern
    // (e.g. "Paid out") rather than give up and claim nothing.
    for (const p of patterns) {
      const i = headers.findIndex((h, idx) => !used.has(idx) && p.test(h.trim()));
      if (i !== -1) {
        used.add(i);
        return i;
      }
    }
    return null;
  };

  const date = take(HEADER_HINTS.date);
  // The direction column is read before the money-out / money-in pair. A single
  // column named "Debit/Credit" (or "Income/Expense", "Dr/Cr") names a direction
  // per row, not a debit amount — but `/^debit/i` in the debit hints matches it, so
  // claiming it as the debit column left the pair half-set and every row unreadable.
  // Taking it as the direction column first is what makes such a file import.
  const type = take(HEADER_HINTS.type);
  // The money-out / money-in pair is read before the single "amount" hint, so a
  // column named "Debit Amount" is claimed as the debit column rather than
  // swallowed by the broad `/amount/i` pattern as a signed amount. Without this
  // order a "Debit Amount"/"Credit Amount" export took the debit column as the
  // amount and dropped every debit row.
  const debit = take(HEADER_HINTS.debit);
  const credit = take(HEADER_HINTS.credit);
  // Only fall back to a single signed amount column when the file has no
  // money-out / money-in pair, so the two are never both set for one column.
  const amount = debit === null && credit === null ? take(HEADER_HINTS.amount) : null;
  const category = take(HEADER_HINTS.category);
  const payee = take(HEADER_HINTS.payee);
  // The note column is taken only when the payee column is not the same one, and
  // after the payee, so a "Note" that is the file's only description still becomes
  // the payee (the payee hints list "narrative"/"description" before it) while a
  // file that has both keeps them apart.
  const note = take(HEADER_HINTS.note);
  const currency = take(HEADER_HINTS.currency);
  const account = take(HEADER_HINTS.account);

  return { date, amount, debit, credit, type, payee, note, category, currency, account };
}

/** True when the mapping can turn a row into an amount: one signed column, or
    one of the debit/credit pair. */
export function isMappingUsable(m: ColumnMapping): boolean {
  return m.amount !== null || m.debit !== null || m.credit !== null;
}

/* ---------------- value parsing ---------------- */

/** Read a money string as a number, honouring the currency's own decimal count.

    Exports disagree on almost everything about a number: a leading currency
    symbol, a trailing minus ("12.50-"), an accounting negative ("(12.50)"), and
    either "1,234.56" or "1.234,56" for the same amount. The last separator is the
    decimal point when the digits after it are the currency's own decimal count, or
    fewer — provided they are not a whole group of three, which is what a thousands
    separator writes. So "42.1" is 42.1 (one digit, not a group) while "1.234" in a
    2-decimal currency stays 1234 (a full group). Every other separator is grouping
    and is dropped. */
export function parseAmount(raw: string, currency: CurrencyCode): number {
  let s = raw.trim();
  if (s.length === 0) return NaN;

  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.trim().endsWith('-')) {
    negative = true;
    s = s.trim().slice(0, -1);
  }
  if (s.trim().startsWith('-')) {
    negative = true;
    s = s.trim().slice(1);
  }

  // Drop everything that is not a digit or a separator: symbols, spaces, and the
  // letters some exports put in front (e.g. "GBP 12.50").
  s = s.replace(/[^\d.,]/g, '');
  if (s.length === 0) return NaN;

  const decimals = decimalsFor(currency);
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let decimalPos = -1;
  const candidate = Math.max(lastDot, lastComma);
  // A 0-decimal currency (yen, won) writes no decimals, so every separator is
  // grouping and this is skipped: "1,234" and "1.234" are both 1234.
  if (candidate !== -1 && decimals > 0) {
    const after = s.length - candidate - 1;
    if (after === decimals || (after < decimals && after !== 3)) decimalPos = candidate;
  }

  let intPart = s;
  let fracPart = '';
  if (decimalPos !== -1) {
    intPart = s.slice(0, decimalPos);
    fracPart = s.slice(decimalPos + 1);
  }
  intPart = intPart.replace(/[.,]/g, '');
  const normalised = fracPart ? `${intPart}.${fracPart}` : intPart;
  const value = Number.parseFloat(normalised);
  if (!Number.isFinite(value)) return NaN;
  return negative ? -value : value;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** The direction a `type` cell names, as a sign for the amount column.

    Returns -1 for an outgoing movement, +1 for an incoming one, and 0 when the
    cell names neither — so an unrecognised value (a card type, a blank) leaves
    the amount's own sign alone rather than guessing. Both the full words banks
    write and the two-letter codes are accepted, and a negative word ("Debit",
    "Withdrawal", "Out", "DR") is matched before a positive one, so "Debit"
    cannot be read as a credit. */
export function parseDirectionSign(raw: string): -1 | 0 | 1 {
  const s = raw.trim().toLowerCase();
  if (s.length === 0) return 0;
  if (/^(debit|dr|withdrawal|w\/?d|out|outgoing|payment|paid out|money out|expense|expenditure)$/.test(s)) return -1;
  if (/^(credit|cr|deposit|in|incoming|receipt|paid in|money in|income|refund)$/.test(s)) return 1;
  return 0;
}

/** Read a date as ISO `YYYY-MM-DD`, or null.

    Four shapes cover the exports seen in the wild: ISO (`2026-03-04`), a slashed
    or dotted day/month/year (`04/03/2026`), the same with the month named
    (`4 Mar 2026`), and an ISO timestamp with a time on the end, which is
    truncated to its date. A slashed date is read **day-first** unless the first
    number cannot be a day (>12), because day-first is what the UK and most of the
    world write — the one case that is genuinely ambiguous, `01/02/2026`, is
    resolved the way the app's own locale writes it, and the screen says so. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (s.length === 0) return null;

  // ISO date, optionally with a time after a space or 'T'.
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (iso) {
    const [, y, mo, d] = iso;
    if (validYmd(+y, +mo, +d)) return `${y}-${mo}-${d}`;
  }

  // A day/month/year with any of / . - as the separator.
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) {
    const a = +dmy[1];
    const b = +dmy[2];
    const year = +dmy[3];
    // Day-first by default. The one unambiguous signal is a number that cannot
    // be a month: if the second is >12 it must be the day, so the order is
    // month-first (the US shape). Otherwise the date is read day-first.
    const [day, month] = b > 12 && a <= 12 ? [b, a] : [a, b];
    if (validYmd(year, month, day)) {
      return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
    }
    return null;
  }

  // 4 Mar 2026, 4 March 2026, or Mar 4 2026.
  const named = s.match(/^(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})$/);
  if (named) {
    const m = MONTHS.indexOf(named[2].slice(0, 3).toLowerCase());
    if (m !== -1 && validYmd(+named[3], m + 1, +named[1])) {
      return `${named[3]}-${pad2(m + 1)}-${pad2(+named[1])}`;
    }
  }
  const named2 = s.match(/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})$/);
  if (named2) {
    const m = MONTHS.indexOf(named2[1].slice(0, 3).toLowerCase());
    if (m !== -1 && validYmd(+named2[3], m + 1, +named2[2])) {
      return `${named2[3]}-${pad2(m + 1)}-${pad2(+named2[2])}`;
    }
  }

  return null;
}

const pad2 = (n: number) => String(n).padStart(2, '0');
const pad4 = (n: number) => String(n).padStart(4, '0');

function validYmd(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/* ---------------- turning rows into transactions ---------------- */

/** One transaction the import would create, before it is committed. */
export interface PreviewRow {
  /** 1-based position in the file, so the preview and the error agree. */
  line: number;
  date: string;
  amount: number;
  payee: string;
  /** The category id this row will be filed under, or '' for Uncategorised. */
  cat: string;
  /** The category name the file gave, when it could not be matched. Kept so the
      screen can say "Coffee" rather than a bare Uncategorised. */
  unmatchedCategory?: string;
  /** The row's own currency, when the file names one per row. Absent when the
      file is single-currency and the whole file's currency applies. */
  currency?: string;
  /** The row's own account name, when the file names one per row. Absent when
      the file goes into a single chosen account. */
  account?: string;
}

/** A row the import could not use, with the reason, so nothing is dropped in
    silence: a row that cannot be read is shown, not skipped. */
export interface SkippedRow {
  line: number;
  reason: string;
}

export interface ImportResult {
  rows: PreviewRow[];
  skipped: SkippedRow[];
  /** Category names in the file that matched no existing category, and how many
      rows each affects. The screen offers to create them or leave them as
      Uncategorised. */
  unmatchedCategories: { name: string; count: number }[];
}

/** A name→id lookup over the live categories, case- and space-insensitive.

    Shared by the CSV, QIF, Excel and JSON builders so a file's category name is
    matched the same way whichever format it arrived in. A deleted category is never
    matched — an import must not file a row under a label the user has removed. */
function liveCategoryLookup(
  categories: readonly { id: string; name: string; deleted?: boolean }[],
): (name: string) => string {
  const live = categories.filter((c) => !c.deleted);
  return (name: string): string => {
    const key = name.trim().toLowerCase();
    if (!key) return '';
    return live.find((c) => c.name.trim().toLowerCase() === key)?.id ?? '';
  };
}

/** The accounts a file can be imported into: those in the file's own currency.

    A file's rows are amounts in one currency, and an account holds one currency.
    Importing a pound file into a dollar account would either convert the figures
    silently — a fiction the app cannot justify — or land pounds in a dollar
    balance. Neither is honest, so the picker only offers accounts whose currency
    is the file's, and the write refuses a mismatch as a second line of defence. */
export function accountsForCurrency<T extends { currency: string }>(
  accounts: readonly T[],
  currency: string,
): T[] {
  return accounts.filter((a) => a.currency === currency);
}

/** The account to keep when a file's currency is chosen or changed.

    The chosen account is kept when it is still in the file's currency. When it is
    not — because the user changed the currency — the choice is re-scoped to the
    first account in the new currency, or cleared when there is none, so a stale
    account in the old currency can never be carried into the import. An empty
    choice adopts the first match, so a single-currency file is ready at once. */
export function rescopeAccount(
  accounts: readonly { id: string; currency: string }[],
  currency: string,
  currentId: string,
): string {
  const matching = accountsForCurrency(accounts, currency);
  if (matching.some((a) => a.id === currentId)) return currentId;
  return matching[0]?.id ?? '';
}

/* ---------------- working out a file's currency ---------------- */

/** The evidence a file offers about its own currency.

    A file's rows are amounts in one currency, and the file usually says which,
    in one of four ways — so the importer reads them rather than asking. `text`
    is the raw file, for the one format that names its currency outright (an OFX
    `<CURDEF>` tag); `headers` and `rows`/`cells` are the table a CSV, JSON or
    Excel file gives, scanned for a currency code or a currency symbol. */
export interface CurrencyEvidence {
  /** The file's raw text, for an OFX `<CURDEF>` tag. */
  text?: string;
  /** Column headers, scanned for a currency code (e.g. "Amount (GHS)"). */
  headers?: readonly string[];
  /** The rows, so a dedicated currency column can be read cell by cell. */
  rows?: readonly (readonly string[])[];
  /** A flat sample of the cells, scanned for a currency symbol on the amounts. */
  cells?: readonly string[];
}

/** A currency symbol that is a glyph (not plain letters) to the codes it stands
    for. A letter-only "symbol" ("Rs", "kr", "FCFA") is left out: it is too easy
    to read by accident, and the codes it stands for are ambiguous anyway. The
    bare cedi sign is added by hand because the generated table writes "GH₵". */
const SYMBOL_TO_CODES: ReadonlyMap<string, readonly CurrencyCode[]> = (() => {
  const m = new Map<string, CurrencyCode[]>();
  const add = (symbol: string, code: CurrencyCode) => {
    const list = m.get(symbol) ?? [];
    if (!list.includes(code)) list.push(code);
    m.set(symbol, list);
  };
  for (const code of ALL_CURRENCIES) {
    const symbol = currencyInfo(code)?.symbol ?? '';
    if (symbol && /[^\p{L}\p{N}\s]/u.test(symbol)) add(symbol, code);
  }
  add('₵', 'GHS');
  return m;
})();

const KNOWN_CODES: ReadonlySet<string> = new Set(ALL_CURRENCIES);

/** Every currency code a string names, as whole upper-case words. A code has to
    be written the way ISO writes it, so a header "All" or "Top" is not read as
    the Lek or the Paʻanga; "(GBP)" and "GHS amount" are. */
function codesIn(text: string): string[] {
  const found: string[] = [];
  for (const token of text.split(/[^A-Za-z]+/)) {
    if (token.length === 3 && token === token.toUpperCase() && KNOWN_CODES.has(token)) found.push(token);
  }
  return found;
}

/** The header index of a column that names a currency, or -1. */
function currencyColumn(headers: readonly string[]): number {
  return headers.findIndex((h) => /^\s*(currency|ccy|cur)\s*$/i.test(h));
}

/** Work out a file's currency, or `fallback` when the file does not say.

    The evidence is weighed, not read in order, so the strongest wins: an OFX
    `<CURDEF>` is the file stating its currency outright; a currency column or a
    code in a header is the file naming it; a currency symbol on the amounts is
    the file showing it. An **ambiguous** symbol — "$" and "£" each stand for
    several currencies — only settles the question when the fallback is one of
    them, so a sterling file read with a sterling primary stays sterling rather
    than being guessed into the dollar. When nothing settles it, the fallback
    (the user's primary currency) is returned, which is the same starting point
    the screen used before, but now the file gets to overrule it. */
export function detectCurrency(ev: CurrencyEvidence, fallback: CurrencyCode): CurrencyCode {
  const scores = new Map<CurrencyCode, number>();
  const add = (code: CurrencyCode, weight: number) => scores.set(code, (scores.get(code) ?? 0) + weight);

  // 1. OFX states its currency outright.
  const curdef = ev.text?.match(/<CURDEF>\s*([A-Za-z]{3})/i)?.[1];
  if (curdef && isKnownCurrency(curdef.toUpperCase())) add(curdef.toUpperCase(), 100);

  // 2. A dedicated currency column names it, cell by cell.
  if (ev.headers && ev.rows) {
    const col = currencyColumn(ev.headers);
    if (col !== -1) {
      for (const row of ev.rows) {
        const code = (row[col] ?? '').trim().toUpperCase();
        if (KNOWN_CODES.has(code)) add(code, 90);
      }
    }
  }

  // 3. A code written into a header — "Amount (GHS)", "Balance GBP".
  for (const h of ev.headers ?? []) for (const code of codesIn(h)) add(code, 70);

  // 4. A currency symbol on the amounts.
  const symbols = new Set<string>();
  for (const cell of ev.cells ?? []) {
    for (const symbol of SYMBOL_TO_CODES.keys()) if (cell.includes(symbol)) symbols.add(symbol);
  }
  for (const symbol of symbols) {
    const codes = SYMBOL_TO_CODES.get(symbol) ?? [];
    if (codes.length === 0) continue;
    if (codes.length === 1) add(codes[0], 60);
    else if (codes.includes(fallback)) add(fallback, 60); // an ambiguous symbol, settled by the user's own currency
    else for (const code of codes) add(code, 30); // ambiguous and not the user's — leave it to the fallback
  }

  let best: CurrencyCode | null = null;
  let bestScore = 0;
  let tie = false;
  for (const [code, score] of scores) {
    if (score > bestScore) { best = code; bestScore = score; tie = false; }
    else if (score === bestScore && code !== best) tie = true;
  }
  // A tie is not a decision: fall back to the user's own currency rather than
  // pick one of two equally-supported codes arbitrarily.
  if (best === null || bestScore === 0 || tie) return fallback;
  return best;
}

/** True when the file itself says which currency it is in — an OFX `<CURDEF>`,
    a currency column, a code in a header, or an unambiguous symbol — as opposed
    to the detector merely falling back to the user's primary currency. The screen
    uses this to say "read from the file" versus "assumed; change it if wrong". */
export function statesCurrency(ev: CurrencyEvidence): boolean {
  if (ev.text && /<CURDEF>\s*[A-Za-z]{3}/i.test(ev.text)) return true;
  if (ev.headers && ev.rows) {
    const col = currencyColumn(ev.headers);
    if (col !== -1 && ev.rows.some((row) => KNOWN_CODES.has((row[col] ?? '').trim().toUpperCase()))) return true;
  }
  for (const h of ev.headers ?? []) if (codesIn(h).length > 0) return true;
  for (const cell of ev.cells ?? []) {
    for (const [symbol, codes] of SYMBOL_TO_CODES) {
      if (cell.includes(symbol) && codes.length === 1) return true;
    }
  }
  return false;
}

/** The account type a file's own account section names, or 'Bank'.

    QIF opens each section with `!Type:Bank` / `!Type:CCard` / `!Type:Cash`, and
    OFX wraps a card statement in `<CCACCTFROM>` — that is the file's own account
    category, so an account created for it is typed to match rather than assumed
    to be a bank. A file that names no type (a plain CSV) is a bank account. */
export function detectAccountType(text: string | undefined): AccountType {
  if (!text) return 'Bank';
  const qif = text.match(/^\s*!\s*type:\s*(\w+)/im)?.[1]?.toLowerCase();
  if (qif === 'ccard' || qif === 'creditcard' || qif === 'credit') return 'Credit card';
  if (qif === 'cash') return 'Cash';
  if (qif === 'bank' || qif === 'invst' || qif === 'oth') return 'Bank';
  if (/<CCACCTFROM\b/i.test(text)) return 'Credit card';
  return 'Bank';
}

/** The name to give an account created for a file in this currency, so a new
    "Ghanaian Cedi account" reads as one of the user's own rather than as
    "Imported". */
export function accountNameFor(currency: CurrencyCode): string {
  return `${nameFor(currency)} account`;
}

/** Turn mapped table rows into transactions for one account's currency.

    A row is used only when it has a readable date and a non-zero amount; every
    other row is returned in `skipped` with the reason, so the count the screen
    shows ("18 of 20 rows") is the truth rather than a silent subset. The sign of
    the amount is the transaction's sign: an expense is negative, so a debit
    column's value is negated and a credit column's is taken as-is. A category
    column is matched to an existing category by name (case- and space-insensitive)
    and left unmatched — visible, not invented — when there is none. */
export function buildImport(
  table: DataTable,
  mapping: ColumnMapping,
  currency: CurrencyCode,
  categories: readonly { id: string; name: string; deleted?: boolean }[],
): ImportResult {
  const rows: PreviewRow[] = [];
  const skipped: SkippedRow[] = [];
  const unmatched = new Map<string, number>();

  const matchCategory = liveCategoryLookup(categories);

  table.rows.forEach((cells, i) => {
    // A spreadsheet knows its own row numbers; a CSV's are implied by position.
    const line = table.rowLines?.[i] ?? i + 2; // +2: header is line 1, data starts at line 2.

    const dateRaw = mapping.date !== null ? cells[mapping.date] ?? '' : '';
    const date = parseDate(dateRaw);
    if (!date) {
      skipped.push({ line, reason: `No readable date (“${dateRaw.trim()}”)` });
      return;
    }

    let amount = NaN;
    if (mapping.debit !== null || mapping.credit !== null) {
      const debit = mapping.debit !== null ? parseAmount(cells[mapping.debit] ?? '', currency) : NaN;
      const credit = mapping.credit !== null ? parseAmount(cells[mapping.credit] ?? '', currency) : NaN;
      const out = Number.isFinite(debit) && debit !== 0 ? -Math.abs(debit) : NaN;
      const inn = Number.isFinite(credit) && credit !== 0 ? Math.abs(credit) : NaN;
      amount = Number.isFinite(out) ? out : Number.isFinite(inn) ? inn : NaN;
    } else if (mapping.amount !== null) {
      amount = parseAmount(cells[mapping.amount] ?? '', currency);
      // A direction column ("Debit"/"Credit") overrides the amount's own sign,
      // because a file that carries one writes every amount positive. Only a
      // value the app recognises is applied, so a "Type" that is really a card
      // type is left alone; and a magnitude is signed, never zeroed, so a
      // "Credit" of 0 stays 0 and is skipped below as it should be.
      if (mapping.type !== null && Number.isFinite(amount)) {
        const sign = parseDirectionSign(cells[mapping.type] ?? '');
        if (sign !== 0) amount = Math.abs(amount) * sign;
      }
    }

    if (!Number.isFinite(amount) || amount === 0) {
      skipped.push({ line, reason: 'No amount' });
      return;
    }

    const payeeCell = (mapping.payee !== null ? (cells[mapping.payee] ?? '').trim() : '');
    // A blank payee falls back to the note column, which is where a Wallet-style
    // export puts the useful description. Only then the literal "Imported", so a
    // row that has neither still reads as something.
    const noteCell = mapping.note !== null ? (cells[mapping.note] ?? '').trim() : '';
    const payee = payeeCell || noteCell || 'Imported';

    // The row's own currency and account, when the file names them per row. The
    // currency is only kept when the app recognises it; an unrecognised value is
    // dropped so the file's single currency (or the fallback) still applies
    // rather than an amount being labelled with a code the app cannot read.
    const curCell = mapping.currency !== null ? (cells[mapping.currency] ?? '').trim().toUpperCase() : '';
    const rowCurrency = isKnownCurrency(curCell) ? curCell : undefined;
    const account = mapping.account !== null ? (cells[mapping.account] ?? '').trim() || undefined : undefined;

    let cat = '';
    let unmatchedCategory: string | undefined;
    const catName = mapping.category !== null ? (cells[mapping.category] ?? '').trim() : '';
    if (catName) {
      const id = matchCategory(catName);
      if (id) cat = id;
      else {
        unmatchedCategory = catName;
        unmatched.set(catName, (unmatched.get(catName) ?? 0) + 1);
      }
    }

    rows.push({ line, date, amount, payee, cat, unmatchedCategory, currency: rowCurrency, account });
  });

  return {
    rows,
    skipped,
    unmatchedCategories: [...unmatched.entries()].map(([name, count]) => ({ name, count })),
  };
}

/* ---------------- grouping a file's rows into accounts ---------------- */

/** One account's share of a file, ready to become an import batch. */
export interface ImportGroup {
  /** A stable identity for the group — its currency and its account, or the
      name of the account to create. The import screen keys a group's deleted
      state on it, so removing one group leaves the others untouched. */
  key: string;
  /** The account the rows go into, or '' when one must be created. */
  accountId: string;
  /** The currency the rows are in — the account's currency too. */
  currency: string;
  /** The name for an account to create, when the file names one. Absent means
      the import names it after the currency, as it always has. */
  accountName?: string;
  /** The account type to create, when the file's own account section names one. */
  accountType?: AccountType;
  rows: PreviewRow[];
}

/** Split a file's rows into the accounts they belong to, in file order.

    A file is no longer assumed to be one account in one currency. A "Wallet by
    BudgetBakers" export carries an Account column and a Currency column, so one
    file can hold pounds in a bank account, cedis in a cash account and dollars in
    a card — and lumping them into a single account would both mislabel the money
    and merge three balances into one. So each row's own currency and account are
    read where the file names them, an account the user already has is reused, and
    one they do not is created by the import.

    The groups come out in the order the accounts first appear in the file, which
    is the order the user sees in the file itself — so the preview, and the
    accounts created, follow the file rather than an arbitrary sort. */
export function groupImport(
  rows: readonly PreviewRow[],
  fallbackCurrency: string,
  fallbackAccountId: string,
  accounts: readonly { id: string; name: string; currency: string }[],
): ImportGroup[] {
  const groups = new Map<string, ImportGroup>();
  const byName = (name: string, currency: string) =>
    accounts.find((a) => a.currency === currency && a.name.trim().toLowerCase() === name.trim().toLowerCase());

  for (const row of rows) {
    const currency = row.currency ?? fallbackCurrency;
    let accountId = fallbackAccountId;
    let accountName: string | undefined;
    if (row.account) {
      const existing = byName(row.account, currency);
      if (existing) accountId = existing.id;
      else {
        accountId = '';
        accountName = row.account;
      }
    } else if (accountId) {
      // A chosen account only applies when it is in the row's currency; a row the
      // file puts in another currency must not land in it.
      const chosen = accounts.find((a) => a.id === accountId);
      if (!chosen || chosen.currency !== currency) accountId = '';
    }
    const key = `${currency}\u0000${accountId || `new:${(accountName ?? '').toLowerCase()}`}`;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else groups.set(key, { key, accountId, currency, accountName, rows: [row] });
  }
  return [...groups.values()];
}

/* ---------------- QIF parsing ---------------- */

/** One QIF record: its fields keyed by the code letter that introduced them.

    A field that may repeat — the address lines (`A`) and the splits (`S`/`E`/`$`)
    — keeps every value in order, because a later value of the same code is not a
    correction of an earlier one but another line of the same field. */
export interface QifRecord {
  /** 1-based line where the record begins, so the preview and the error agree. */
  line: number;
  fields: Record<string, string[]>;
}

/** Read QIF text into its transaction records.

    QIF is line-oriented: a one-letter code begins each field, and a line that is
    only `^` ends the record. Two types of header line are honoured rather than
    parsed as data — `!Account` introduces a list of account definitions (name and
    type, no transaction) and `!Type:X` names the section that follows. Only the
    account sections that hold ledger transactions (Bank, Cash, CCard) are kept;
    the others (Cat, Memorized, Prices, Invst) are dropped, so a category list
    embedded in the file is not misread as rows to import. */
export function parseQif(text: string): QifRecord[] {
  const records: QifRecord[] = [];
  let current: QifRecord | null = null;
  let inTransactions = true;

  const flush = () => {
    if (current && Object.keys(current.fields).length > 0 && inTransactions) records.push(current);
    current = null;
  };

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\r$/, '');
    if (line.startsWith('!')) {
      flush();
      if (/^!\s*account\b/i.test(line)) {
        inTransactions = false;
      } else {
        const type = line.match(/^!\s*type:\s*([A-Za-z]+)/i)?.[1]?.toLowerCase() ?? '';
        inTransactions = type === '' || type === 'bank' || type === 'cash' || type === 'ccard';
      }
      continue;
    }
    if (line.trim() === '^') {
      flush();
      continue;
    }
    if (line.length === 0) continue;
    const code = line[0];
    const value = line.slice(1);
    if (!current) current = { line: i + 1, fields: {} };
    (current.fields[code] ??= []).push(value);
  }
  flush();
  return records;
}

/** The first value of a field, or '' when the record has none. */
function qifField(rec: QifRecord, code: string): string {
  return rec.fields[code]?.[0] ?? '';
}

/** Read a QIF date as ISO `YYYY-MM-DD`, or null.

    The QIF spec writes dates **month-first** (`3/4/2026` is 4 March), the opposite
    of the CSV importer's day-first default, so this reads them that way — with the
    one unambiguous escape hatch the CSV path also uses: when the first number is
    greater than 12 it cannot be a month, so the order is reversed. A two-digit year
    is read as 2000–2069, then 1970–1999. An ISO date is accepted unchanged. */
export function parseQifDate(raw: string): string | null {
  const s = raw.trim();
  if (s.length === 0) return null;

  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso && validYmd(+iso[1], +iso[2], +iso[3])) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return null;
  let year = +m[3];
  if (m[3].length === 2) year = year < 70 ? 2000 + year : 1900 + year;
  const a = +m[1];
  const b = +m[2];
  // Month-first by spec; flip only when the first number cannot be a month.
  const [month, day] = a > 12 && b <= 12 ? [b, a] : [a, b];
  if (!validYmd(year, month, day)) return null;
  return `${pad4(year)}-${pad2(month)}-${pad2(day)}`;
}

/** The category a QIF `L` field names, or '' for none.

    The field may be a plain name ("Food"), a nested path ("Food:Groceries"), a
    transfer to another account ("[Savings]") or a name with a class ("Food/Work").
    The app matches on the leaf name, so the last path segment is taken; a transfer
    is not a category and is left empty rather than invented. */
function qifCategoryName(field: string): string {
  const value = field.trim();
  if (!value || value.startsWith('[')) return '';
  const leaf = value.split(':').pop() ?? '';
  return leaf.split('/')[0].trim();
}

/** Turn QIF records into transactions for one account's currency.

    The same contract as `buildImport`: a record is used only when it has a
    readable date and a non-zero amount, and every record left out is returned in
    `skipped` with its reason. The amount is the record's `T` field (or `U`, the
    share-amount some investment exports use), already signed — QIF writes an
    expense as a negative number, the same sign the ledger uses, so it is taken
    as written. */
export function buildImportFromQif(
  records: readonly QifRecord[],
  currency: CurrencyCode,
  categories: readonly { id: string; name: string; deleted?: boolean }[],
): ImportResult {
  const rows: PreviewRow[] = [];
  const skipped: SkippedRow[] = [];
  const unmatched = new Map<string, number>();

  const matchCategory = liveCategoryLookup(categories);

  for (const rec of records) {
    const line = rec.line;

    const dateRaw = qifField(rec, 'D');
    const date = parseQifDate(dateRaw);
    if (!date) {
      skipped.push({ line, reason: `No readable date (“${dateRaw.trim()}”)` });
      continue;
    }

    const amountRaw = qifField(rec, 'T') || qifField(rec, 'U');
    const amount = parseAmount(amountRaw, currency);
    if (!Number.isFinite(amount) || amount === 0) {
      skipped.push({ line, reason: 'No amount' });
      continue;
    }

    const payee = qifField(rec, 'P').trim() || 'Imported';

    let cat = '';
    let unmatchedCategory: string | undefined;
    const catName = qifCategoryName(qifField(rec, 'L'));
    if (catName) {
      const id = matchCategory(catName);
      if (id) cat = id;
      else {
        unmatchedCategory = catName;
        unmatched.set(catName, (unmatched.get(catName) ?? 0) + 1);
      }
    }

    rows.push({ line, date, amount, payee, cat, unmatchedCategory });
  }

  return {
    rows,
    skipped,
    unmatchedCategories: [...unmatched.entries()].map(([name, count]) => ({ name, count })),
  };
}

/* ---------------- OFX parsing ---------------- */

/** One OFX transaction: its leaf fields, keyed by tag name.

    OFX has two shapes in the wild — the old SGML form (OFX 1.x), which opens
    `<TAG>` and never closes it, and the XML form (OFX 2.x), which closes every
    tag. A transaction's fields are all leaves, so one pattern reads both: a tag
    and the text up to the next `<`, whether that next `<` opens the following
    field or closes this one. */
export interface OfxRecord {
  /** 1-based line where `<STMTTRN>` begins, so the preview and the error agree. */
  line: number;
  fields: Record<string, string>;
}

/** Read OFX text into its bank transactions.

    Only `<STMTTRN>` blocks are taken — the statement's transactions. Everything
    else the file carries (the account, the balance, the ledger summary) is left
    behind, because the app already knows which account the rows go into. */
export function parseOfx(text: string): OfxRecord[] {
  const opens: { index: number; length: number }[] = [];
  const re = /<STMTTRN>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) opens.push({ index: m.index, length: m[0].length });

  const records: OfxRecord[] = [];
  // `opens` is in increasing index order, so each record's line is found by
  // scanning forward from the last one rather than from the top of the file.
  // Counting newlines from offset 0 once per record is O(records × size) — a
  // large statement (a few MB) blocked the thread for seconds; one forward pass
  // over the whole file answers every line in O(size).
  let scanned = 0;
  let line = 1;
  for (let i = 0; i < opens.length; i++) {
    const start = opens[i].index;
    for (; scanned < start; scanned++) if (text[scanned] === '\n') line++;
    const from = start + opens[i].length;
    const to = i + 1 < opens.length ? opens[i + 1].index : text.length;
    const block = text.slice(from, to);

    const fields: Record<string, string> = {};
    const leaf = /<([A-Z0-9]+)>([^<]*)/gi;
    let f: RegExpExecArray | null;
    while ((f = leaf.exec(block)) !== null) {
      fields[f[1].toUpperCase()] = decodeEntities(f[2]).trim();
    }
    records.push({ line, fields });
  }
  return records;
}

/** Decode the handful of XML entities a payee name may carry.

    Shared by the OFX and Excel readers, whose text arrives XML-escaped. */
export function decodeEntities(s: string): string {
  return s
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    // An out-of-range code point (`&#1114112;`) makes `String.fromCodePoint`
    // throw `RangeError`, which would take the whole import down rather than
    // reading the field. The value comes from the file, so it is only decoded
    // when it names a real character; anything else is left as the literal text.
    .replace(/&#(\d+);/g, (whole, n: string) => {
      const cp = Number(n);
      return Number.isInteger(cp) && cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : whole;
    })
    .replace(/&amp;/gi, '&');
}

/** Read an OFX date (`YYYYMMDD`, time and zone optional) as ISO `YYYY-MM-DD`.

    The date is always year-first and the time, when present, is appended
    directly (`20260304120000` or `20260304120000[0:GMT]`), so only the leading
    eight digits matter. */
export function parseOfxDate(raw: string): string | null {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return null;
  if (!validYmd(+m[1], +m[2], +m[3])) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Read an OFX amount.

    OFX fixes the decimal point as `.` regardless of the currency, so this reads
    the number as written rather than guessing from a currency's decimal count —
    a JPY amount (`-1234`) and a GBP one (`-12.34`) are read the same way. */
function parseOfxAmount(raw: string): number {
  const s = raw.trim().replace(/[,\s]/g, '');
  if (!s) return NaN;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Turn OFX transactions into rows for one account.

    The same contract as the CSV and QIF builders: a transaction is used only
    when it has a readable date and a non-zero amount, and every one left out is
    returned in `skipped` with its reason. The amount is signed as OFX writes it
    — an expense negative, the same sign the ledger uses. OFX has no category, so
    every row is left Uncategorised rather than guessed at. */
export function buildImportFromOfx(records: readonly OfxRecord[]): ImportResult {
  const rows: PreviewRow[] = [];
  const skipped: SkippedRow[] = [];

  for (const rec of records) {
    const line = rec.line;

    const dateRaw = rec.fields.DTPOSTED ?? '';
    const date = parseOfxDate(dateRaw);
    if (!date) {
      skipped.push({ line, reason: `No readable date (“${dateRaw.trim()}”)` });
      continue;
    }

    const amount = parseOfxAmount(rec.fields.TRNAMT ?? '');
    if (!Number.isFinite(amount) || amount === 0) {
      skipped.push({ line, reason: 'No amount' });
      continue;
    }

    const payee = (rec.fields.NAME || rec.fields.MEMO || '').trim() || 'Imported';
    rows.push({ line, date, amount, payee, cat: '' });
  }

  return { rows, skipped, unmatchedCategories: [] };
}

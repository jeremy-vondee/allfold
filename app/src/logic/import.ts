/* Allfold — importing transactions from another app.

   The first format is CSV, because it is the one every other app can produce and
   the one whose shape cannot be assumed: a bank export, a Wallet by BudgetBakers
   export and a hand-kept spreadsheet are all "CSV" and none of them agrees on the
   column order, the date format or how a minus sign is written. So the importer
   does not guess once and hope — it reads the file's own header row, proposes a
   mapping, and lets the user correct it before anything is written. Nothing here
   touches the store; it turns text into a preview, and the screen decides whether
   to commit it.

   Everything is pure and takes its inputs explicitly, so the whole thing is
   testable in plain Node with no DOM: a CSV string in, rows out. The DOM only
   appears at the very edge, where a file is read into text. */

import type { CurrencyCode } from '../types.ts';
import { decimalsFor } from '../data/currencies.ts';

/* ---------------- CSV parsing ---------------- */

/** One parsed CSV file: its header row and the data rows under it. */
export interface CsvTable {
  headers: string[];
  /** Data rows, each the same length as `headers` (short rows padded with ''). */
  rows: string[][];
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
  payee: number | null;
  category: number | null;
}

const HEADER_HINTS: Record<keyof ColumnMapping, RegExp[]> = {
  date: [/^date$/i, /date/i, /^when$/i, /^booked/i, /^posted/i, /^value/i],
  amount: [/^amount$/i, /amount/i, /^value$/i, /^sum$/i],
  debit: [/^debit/i, /^paid out$/i, /^money out$/i, /^out$/i, /^withdrawal/i],
  credit: [/^credit/i, /^paid in$/i, /^money in$/i, /^in$/i, /^deposit/i],
  payee: [/^payee$/i, /^name$/i, /^description$/i, /^details$/i, /^merchant$/i, /^narrative$/i, /^note/i, /^memo$/i],
  category: [/^category$/i, /^categories$/i, /^cat$/i, /^tag/i],
};

/** The first header index matching any of `patterns`, or null. */
function firstMatch(headers: string[], patterns: RegExp[]): number | null {
  for (const p of patterns) {
    const i = headers.findIndex((h) => p.test(h.trim()));
    if (i !== -1) return i;
  }
  return null;
}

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
    const i = firstMatch(headers, patterns);
    if (i === null || used.has(i)) return null;
    used.add(i);
    return i;
  };

  const date = take(HEADER_HINTS.date);
  const amount = take(HEADER_HINTS.amount);
  const debit = take(HEADER_HINTS.debit);
  const credit = take(HEADER_HINTS.credit);
  const category = take(HEADER_HINTS.category);
  const payee = take(HEADER_HINTS.payee);

  return { date, amount, debit, credit, payee, category };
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
    either "1,234.56" or "1.234,56" for the same amount. The last separator that
    has exactly the currency's decimal count of digits after it is the decimal
    point; every other separator is grouping and is dropped. When no separator
    qualifies, the number has no decimals and every separator is grouping — which
    is why 1.234 in a 2-decimal currency is 1234, not 1.234. */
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
  if (candidate !== -1 && s.length - candidate - 1 === decimals) {
    decimalPos = candidate;
  } else if (decimals === 0 && (lastDot !== -1 || lastComma !== -1)) {
    // A 0-decimal currency (yen, won) writes no decimals, so every separator is
    // grouping: "1,234" is 1234 and "1.234" is 1234.
    decimalPos = -1;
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

/** Turn mapped CSV rows into transactions for one account's currency.

    A row is used only when it has a readable date and a non-zero amount; every
    other row is returned in `skipped` with the reason, so the count the screen
    shows ("18 of 20 rows") is the truth rather than a silent subset. The sign of
    the amount is the transaction's sign: an expense is negative, so a debit
    column's value is negated and a credit column's is taken as-is. A category
    column is matched to an existing category by name (case- and space-insensitive)
    and left unmatched — visible, not invented — when there is none. */
export function buildImport(
  table: CsvTable,
  mapping: ColumnMapping,
  currency: CurrencyCode,
  categories: readonly { id: string; name: string; deleted?: boolean }[],
): ImportResult {
  const rows: PreviewRow[] = [];
  const skipped: SkippedRow[] = [];
  const unmatched = new Map<string, number>();

  const live = categories.filter((c) => !c.deleted);
  const matchCategory = (name: string): string => {
    const key = name.trim().toLowerCase();
    if (!key) return '';
    return live.find((c) => c.name.trim().toLowerCase() === key)?.id ?? '';
  };

  table.rows.forEach((cells, i) => {
    const line = i + 2; // +2: header is line 1, data starts at line 2.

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
    }

    if (!Number.isFinite(amount) || amount === 0) {
      skipped.push({ line, reason: 'No amount' });
      return;
    }

    const payee = (mapping.payee !== null ? (cells[mapping.payee] ?? '').trim() : '') || 'Imported';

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

    rows.push({ line, date, amount, payee, cat, unmatchedCategory });
  });

  return {
    rows,
    skipped,
    unmatchedCategories: [...unmatched.entries()].map(([name, count]) => ({ name, count })),
  };
}

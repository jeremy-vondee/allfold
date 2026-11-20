/* Allfold — writing a CSV.

    The mirror of `parseCsv` in `import.ts`: that reads a file someone else wrote,
    this writes one the user can open in a spreadsheet. Both follow RFC 4180, so a
    file written here reads back there without a lossy step in between — the round
    trip is what the tests check, because a quoting bug is invisible until a payee
    contains a comma.

    A CSV cell is quoted only when it has to be: when it holds the delimiter, a
    quote, or a line break. Quoting every field would work, but a file full of
    `"Acme"` reads worse in a plain editor and offers no benefit. Inside a quoted
    field a quote is doubled (`""`), which is how RFC 4180 escapes it and what the
    reader expects.

    `csvText` is the bare table — no byte-order mark, LF line endings — so it is
    the exact inverse of `parseCsv` and the tests can round-trip it. `csvBytes` is
    what a screen downloads: the same text with CRLF rows, and with any cell that
    a spreadsheet would read as a formula made inert (see `spreadsheetSafe`).
    Neither writes a byte-order mark: the mark shows as a stray "ï»¿" before the
    first heading in any viewer that does not strip it, and the columns that hold
    numbers and codes are ASCII, so a spreadsheet reads the file right without
    one. The two are separate so neither has to compromise — the text
    round-trips, the download is inert and has CRLF. */

/** One field, quoted only when RFC 4180 requires it. A value is turned into text
    the way a cell would hold it: `undefined` and `null` become the empty string,
    and anything else is its string form.

    This is the *format* and nothing more — it is the exact inverse of `parseCsv`,
    so it does not alter a value's leading character. Neutralising a formula is
    the download's job, in `spreadsheetSafe`. */
export function csvCell(value: string | number | undefined | null): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/* A spreadsheet reads a cell beginning `=`, `+`, `-` or `@` as a formula, and a
   leading tab or line break is a documented way to slip one past a check that
   only looks at the first character. OWASP lists tab, carriage return and line
   feed together as the control characters a formula can hide behind, and the
   download's own `\n` -> `\r\n` rewrite turns a leading `\n` into a leading
   `\r`, so both belong here. Only the *first* character matters: a note that
   merely contains newlines is untouched. */
const FORMULA_START = /^[=+\-@\t\r\n]/;

/** A cell made inert for a spreadsheet — CSV injection defence.

    A payee named `=HYPERLINK("http://evil","Click to pay")` is exported as a live
    formula otherwise, and it is reachable: the value arrives from imported data,
    which is attacker-influenced by definition. A leading apostrophe is the
    spreadsheet's own "this is text" marker, so the cell displays the value and
    evaluates nothing. */
function guardText(text: string): string {
  return FORMULA_START.test(text) ? `'${text}` : text;
}

/** One cell, guarded unless it is a number.

    Only strings are touched. A negative amount is a *number* and a value, not a
    formula, so `amount: -5` stays `-5` while the string `"-5"` is made inert.
    The check runs on the text a spreadsheet will read, so a value that is not a
    primitive string but stringifies to a formula — an array, a boxed String — is
    caught too. */
function spreadsheetSafe(
  value: string | number | undefined | null,
): string | number | undefined | null {
  if (value === undefined || value === null) return value;
  if (typeof value === 'number') return value;
  return guardText(String(value));
}

/** One row, cells joined with the delimiter. */
export function csvRow(cells: readonly (string | number | undefined | null)[], delimiter = ','): string {
  return cells.map(csvCell).join(delimiter);
}

/** A whole table as text: a header row, then one line per row. LF line endings and
    no byte-order mark, so `parseCsv` reads it back exactly. A trailing newline is
    written, because a text file that does not end in one trips up `cat`, `diff` and
    more than a few tools. */
export function csvText(
  headers: readonly string[],
  rows: readonly (readonly (string | number | undefined | null)[])[],
  delimiter = ',',
): string {
  const lines = [csvRow(headers, delimiter), ...rows.map((r) => csvRow(r, delimiter))];
  return lines.join('\n') + '\n';
}

/** The bytes to download: `csvText` with CRLF row endings, and every cell a
    spreadsheet would read as a formula made inert. UTF-8, and deliberately
    no byte-order mark: the mark shows as a stray "ï»¿" before the first heading in
    any viewer that does not strip it, which reads as a glitch on the first column,
    and the columns that carry numbers and codes are ASCII, so a spreadsheet reads
    the file right without one. CRLF is what Excel writes and expects.

    This is the only path that neutralises, because it is the only path a
    spreadsheet opens. `csvText` stays the exact inverse of `parseCsv`. */
export function csvBytes(
  headers: readonly string[],
  rows: readonly (readonly (string | number | undefined | null)[])[],
  delimiter = ',',
): Uint8Array {
  // The header row is guarded too: a heading is text a spreadsheet reads, and
  // sanitising only the body left exactly one live formula at the top of the
  // file. Both lists are static today, so this is a guard against a future
  // data-driven heading, not a current hole. Headers are typed `string`, so they
  // take the text guard directly.
  const body = csvText(
    headers.map(guardText),
    rows.map((r) => r.map(spreadsheetSafe)),
    delimiter,
  ).replace(/\n/g, '\r\n');
  return new TextEncoder().encode(body);
}

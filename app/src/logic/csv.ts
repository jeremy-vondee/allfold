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
    what a screen downloads: the same text with a UTF-8 BOM and CRLF rows, the
    shape Excel opens correctly. The two are separate so neither has to compromise:
    the mark helps a spreadsheet and would only confuse the reader. */

/** One field, quoted only when RFC 4180 requires it. A value is turned into text
    the way a cell would hold it: `undefined` and `null` become the empty string,
    and anything else is its string form. */
export function csvCell(value: string | number | undefined | null): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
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

/** The bytes to download: `csvText` with a UTF-8 byte-order mark and CRLF row
    endings. Excel reads a `.csv` in the machine's local encoding unless a mark
    says otherwise, so without the BOM a `£` arrives as `Â£`; the mark is what makes
    the file open right. CRLF is what Excel writes and expects. */
export function csvBytes(
  headers: readonly string[],
  rows: readonly (readonly (string | number | undefined | null)[])[],
  delimiter = ',',
): Uint8Array {
  const body = csvText(headers, rows, delimiter).replace(/\n/g, '\r\n');
  const encoder = new TextEncoder();
  const bom = Uint8Array.from([0xef, 0xbb, 0xbf]);
  const text = encoder.encode(body);
  const out = new Uint8Array(bom.length + text.length);
  out.set(bom, 0);
  out.set(text, bom.length);
  return out;
}

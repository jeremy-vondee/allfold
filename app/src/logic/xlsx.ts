/* Allfold — reading an Excel workbook (.xlsx) for import.

   An .xlsx is not text: it is a ZIP archive of XML parts. So this is the one
   importer that reads bytes rather than a string. The archive is unpacked with the
   platform's own inflater (`DecompressionStream`), so no library is added — the
   project keeps its dependencies few on purpose.

   Once the parts are read a sheet is just a table: a header row and the rows under
   it, the same shape a CSV gives. So the CSV mapping wizard and `buildImport` are
   reused rather than a second import path being written — this file's only job is
   to turn the archive into that table.

   Three things are Excel-specific and easy to get quietly wrong, so each is
   handled here: a string cell stores an *index* into a shared-strings table rather
   than the text; a date is stored as a serial number whose meaning depends on the
   cell's number format; and the serial's zero point is the 1900 epoch in most
   workbooks but the 1904 epoch in some. */

import type { DataTable } from './import.ts';
import { decodeEntities } from './import.ts';

/** One worksheet, read as a table. */
export interface Sheet extends DataTable {
  name: string;
}

export interface Workbook {
  sheets: Sheet[];
}

/** True when these bytes open a ZIP archive, which is what an .xlsx is.

    A ZIP begins with `PK` (0x50 0x4b). The screen checks this before decoding a
    file as text, because decoding a ZIP as UTF-8 would mangle it. */
export function looksLikeZip(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

/* ---------------- the ZIP container ---------------- */

const SIG_EOCD = 0x06054b50; // end of central directory
const SIG_CEN = 0x02014b50; // a central-directory entry

const u16 = (dv: DataView, o: number) => dv.getUint16(o, true);
const u32 = (dv: DataView, o: number) => dv.getUint32(o, true);

/** Find the end-of-central-directory record.

    It sits at the very end of the archive, but a trailing comment (up to 64 KiB)
    may follow it, so it is found by scanning back rather than read from a fixed
    offset. */
function findEocd(dv: DataView): number {
  const floor = Math.max(0, dv.byteLength - 22 - 0xffff);
  for (let i = dv.byteLength - 22; i >= floor; i--) {
    if (u32(dv, i) === SIG_EOCD) return i;
  }
  return -1;
}

/** The most a single ZIP entry may inflate to, the most entries an archive may
    hold, and the most the archive may hold across every entry combined.

    An .xlsx is a ZIP, and a ZIP is attacker-shaped input: a tiny deflate stream
    can declare (and produce) gigabytes. Without a ceiling, a small file whose
    sheet part is hundreds of megabytes of spaces inflates in full and drives RSS
    into the gigabytes, freezing the tab before the import can report anything.

    The per-entry ceiling stops one huge part; the archive ceiling stops the same
    total reached through many parts, each just under the per-entry limit — a
    ~250 KiB file of 4,000 × 63 MiB entries would otherwise inflate to ~250 GiB
    with no ceiling ever firing. A real workbook is far smaller than either cap,
    so both cost nothing legitimate. */
const MAX_INFLATED_BYTES = 64 * 1024 * 1024;
const MAX_ENTRIES = 4096;
const MAX_ARCHIVE_BYTES = 128 * 1024 * 1024;

/** Inflate a raw-deflate stream with the platform's own decompressor, refusing
    to produce more than `limit` bytes.

    The limit is enforced while the stream is read, not after: a bomb is stopped
    at the ceiling instead of being materialised first. `DecompressionStream`
    gives no declared size up front, so the output is pulled chunk by chunk and
    the running total checked. */
async function inflateRaw(raw: Uint8Array, limit: number): Promise<Uint8Array> {
  if (raw.length === 0) return new Uint8Array(0);
  // Copy into a plain ArrayBuffer: a subarray may sit on a shared buffer, which a
  // Blob will not take.
  const buf = new ArrayBuffer(raw.length);
  new Uint8Array(buf).set(raw);
  const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > limit) {
        await reader.cancel();
        throw new Error('This workbook has a part that is too large.', {
          cause: `xlsx: part inflated past ${limit} bytes (at least ${total})`,
        });
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

/** Unpack a ZIP archive into its entries, keyed by path.

    Reads the central directory (the authoritative index) and takes each entry's
    bytes from its local header. Only the two methods a workbook uses are
    handled — stored (0) and deflate (8); anything else throws rather than
    returning silently-wrong bytes. */
export async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const eocd = findEocd(dv);
  if (eocd < 0) throw new Error('This file is not an Excel workbook.', {
    cause: 'xlsx: no end-of-central-directory record, so not a ZIP',
  });

  const count = u16(dv, eocd + 10);
  if (count > MAX_ENTRIES) throw new Error('This workbook has too many parts.', {
    cause: `xlsx: ${count} entries, cap ${MAX_ENTRIES}`,
  });
  let p = u32(dv, eocd + 16); // offset of the first central-directory entry
  const dec = new TextDecoder('utf-8');
  const out = new Map<string, Uint8Array>();
  // A shared budget across every entry: the per-entry cap alone lets the total
  // be reached many times over, one part at a time. Each entry is refused when
  // it would push the archive past its ceiling, so the peak is bounded no matter
  // how the bytes are divided up.
  let archiveTotal = 0;

  for (let n = 0; n < count; n++) {
    if (p + 46 > bytes.byteLength || u32(dv, p) !== SIG_CEN) break;
    const method = u16(dv, p + 10);
    const compSize = u32(dv, p + 20);
    const uncompSize = u32(dv, p + 24);
    const nameLen = u16(dv, p + 28);
    const extraLen = u16(dv, p + 30);
    const commentLen = u16(dv, p + 32);
    const localOff = u32(dv, p + 42);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));

    // The local header repeats the name and extra fields, and its lengths can
    // differ from the central copy, so they are read again here.
    const lNameLen = u16(dv, localOff + 26);
    const lExtraLen = u16(dv, localOff + 28);
    const dataStart = localOff + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(dataStart, dataStart + compSize);

    // The central directory declares the uncompressed size, so a bomb can often
    // be refused before a byte is inflated — the cheap check first. The running
    // total inside `inflateRaw` is the honest one, against a header that lies.
    // A stored part inflates to its own length, so it is charged directly.
    if (method === 0 && archiveTotal + raw.length > MAX_ARCHIVE_BYTES) {
      throw new Error('This workbook is too large.', {
        cause: `xlsx: stored part ${name} pushed the archive to ${archiveTotal + raw.length} bytes, cap ${MAX_ARCHIVE_BYTES}`,
      });
    }
    if (method === 8 && (uncompSize > MAX_INFLATED_BYTES || archiveTotal + uncompSize > MAX_ARCHIVE_BYTES)) {
      throw new Error('This workbook has a part that is too large.', {
        cause: `xlsx: part ${name} declares ${uncompSize} bytes, archive total would be ${archiveTotal + uncompSize} (caps ${MAX_INFLATED_BYTES}/${MAX_ARCHIVE_BYTES})`,
      });
    }

    if (method === 0) out.set(name, raw);
    else if (method === 8) {
      // Cap this part by what is left of the archive budget as well as the
      // per-entry ceiling, so a part that is fine on its own still cannot carry
      // the total past the archive limit.
      const budget = Math.min(MAX_INFLATED_BYTES, MAX_ARCHIVE_BYTES - archiveTotal);
      out.set(name, await inflateRaw(raw, budget));
    } else throw new Error('This workbook uses a compression method Allfold cannot open.', {
      cause: `xlsx: part ${name} uses ZIP method ${method}`,
    });

    archiveTotal += out.get(name)!.length;

    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/* ---------------- small XML helpers ---------------- */

/** The value of a `name="..."` attribute inside a tag's text, or null. */
function attr(tag: string, name: string): string | null {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
}

/** The text of the first `<tag ...>...</tag>`, or null. */
function element(xml: string, tag: string): string | null {
  return new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? null;
}

/** Every `<tag ...>...</tag>` block in order. */
function elements(xml: string, tag: string): string[] {
  return [...xml.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]);
}

/* ---------------- shared strings ---------------- */

/** Read the shared-strings table: the text each string cell indexes into.

    A string cell stores an index, not the text, so the text is looked up here. A
    string may be split across `<r>` runs when part of it is formatted, so all of
    a `<si>` entry's `<t>` texts are joined. */
function parseSharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  return elements(xml, 'si').map((si) => elements(si, 't').map((t) => decodeEntities(t)).join(''));
}

/* ---------------- number formats ---------------- */

// Built-in number-format ids that are a date (or a date and time). The id is all
// a cell carries; the code is implied. Time-only ids (18–21, 32–35, 45–47, 55–56)
// are deliberately absent: a bare time is not a date, and treating one as a date
// would file the transaction on 1899-12-30.
const BUILTIN_DATE_IDS = new Set([
  14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 57, 58,
]);

/** True when a custom format code draws a date.

    The quoted literals, escapes and bracket blocks (colour, locale, elapsed
    `[h]`) are stripped first, then the code is a date when it writes a year or a
    day — the two tokens a time-only format never has. That is what separates
    `yyyy-mm-dd` from `h:mm`. */
function looksLikeDateFormat(code: string): boolean {
  const s = code
    .replace(/"[^"]*"/g, '')
    .replace(/\\./g, '')
    .replace(/\[[^\]]*\]/g, '');
  return /[yd]/i.test(s);
}

/** The styles part, reduced to the one question this importer asks of it: is the
    cell at style index `s` formatted as a date? */
function parseStyles(xml: string | null): (s: number) => boolean {
  if (!xml) return () => false;

  const custom = new Map<number, string>();
  for (const tag of xml.matchAll(/<numFmt\b[^>]*\/?>/g)) {
    const id = Number(attr(tag[0], 'numFmtId'));
    if (Number.isFinite(id)) custom.set(id, attr(tag[0], 'formatCode') ?? '');
  }

  const xfs = element(xml, 'cellXfs') ?? '';
  const numFmtIds: number[] = [...xfs.matchAll(/<xf\b([^>]*?)(?:\/>|>)/g)].map((m) =>
    Number(attr(m[1], 'numFmtId') ?? '0'),
  );

  return (s: number): boolean => {
    const id = numFmtIds[s];
    if (id === undefined) return false;
    if (BUILTIN_DATE_IDS.has(id)) return true;
    const code = custom.get(id);
    return code !== undefined && looksLikeDateFormat(code);
  };
}

/* ---------------- the workbook ---------------- */

const pad2 = (n: number) => String(n).padStart(2, '0');
const pad4 = (n: number) => String(n).padStart(4, '0');

/** A spreadsheet serial number as ISO `YYYY-MM-DD`, or null if it is not a day.

    The serial counts days from an epoch. Most workbooks use 1899-12-30 (the 1900
    system, whose off-by-one already absorbs Excel's phantom 1900 leap day); some
    use 1904-01-01. Only the whole days matter, so the time-of-day fraction is
    dropped. */
export function serialToIso(serial: number, date1904: boolean): string | null {
  if (!Number.isFinite(serial)) return null;
  const days = Math.floor(serial);
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  const d = new Date(epoch + days * 86400000);
  if (!Number.isFinite(d.getTime())) return null;
  return `${pad4(d.getUTCFullYear())}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/** The largest zero-based column a spreadsheet can have: XFD is the 16,384th
    column, so index 16,383. A reference past it does not name a real cell. */
const MAX_COLUMN_INDEX = 16383;

/** The zero-based column a cell reference names: `A` → 0, `B` → 1, `AA` → 26.

    Returns -1 for a reference beyond the spreadsheet's last column. The letters
    come from the file, and without a bound `r="ZZZZZZ1"` folds to an index over
    300 million — assigning `cells[col]` would then set the array's length and the
    blank-fill loop would walk every hole, exhausting memory. A cell that cannot
    be placed is dropped rather than trusted. */
function columnIndex(ref: string): number {
  const letters = /^([A-Z]+)/.exec(ref)?.[1] ?? '';
  let n = 0;
  for (const ch of letters) {
    n = n * 26 + (ch.charCodeAt(0) - 64);
    if (n - 1 > MAX_COLUMN_INDEX) return -1;
  }
  return n - 1;
}

/** The text a single `<c>` cell holds, given the shared strings and the styles. */
function cellText(
  inner: string,
  type: string | null,
  styleIndex: number | null,
  shared: string[],
  isDateStyle: (s: number) => boolean,
  date1904: boolean,
): string {
  if (type === 'inlineStr') {
    return elements(element(inner, 'is') ?? '', 't').map((t) => decodeEntities(t)).join('');
  }

  const v = element(inner, 'v');
  if (v === null) return '';
  const text = v;

  if (type === 's') {
    const i = Number(text.trim());
    return Number.isInteger(i) ? (shared[i] ?? '') : '';
  }
  if (type === 'str' || type === 'd') return decodeEntities(text);
  if (type === 'b') return text.trim() === '1' ? 'TRUE' : 'FALSE';
  if (type === 'e') return '';

  // A number: a date if its style says so, otherwise the number as written. The
  // number keeps Excel's own digits (e.g. "12.5"), which `parseAmount` reads.
  const n = Number(text.trim());
  if (styleIndex !== null && isDateStyle(styleIndex) && Number.isFinite(n)) {
    return serialToIso(n, date1904) ?? text;
  }
  return decodeEntities(text);
}

/** Read one worksheet into rows, keeping each row's own sheet row number so a
    message can point at the row the user sees in Excel. */
function parseSheet(xml: string, shared: string[], isDateStyle: (s: number) => boolean, date1904: boolean): {
  grid: { line: number; cells: string[] }[];
} {
  const grid: { line: number; cells: string[] }[] = [];
  let autoRow = 0;

  for (const m of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const line = Number(attr(m[1], 'r')) || ++autoRow;
    autoRow = line;
    const cells: string[] = [];
    let autoCol = 0;
    for (const c of (m[2] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], 'r');
      const col = ref ? columnIndex(ref) : autoCol;
      // A reference past the last column cannot be placed, so the cell is
      // dropped rather than used to set the row's width to hundreds of millions.
      if (col < 0) continue;
      autoCol = col + 1;
      const styleIndex = attr(c[1], 's');
      cells[col] = cellText(c[2] ?? '', attr(c[1], 't'), styleIndex === null ? null : Number(styleIndex), shared, isDateStyle, date1904);
    }
    for (let i = 0; i < cells.length; i++) if (cells[i] === undefined) cells[i] = '';
    grid.push({ line, cells });
  }
  return { grid };
}

/** Read an .xlsx into its sheets.

    The first non-empty row of a sheet is its header; the rows under it are the
    data, padded to the header's width. Fully blank rows are dropped, but each
    kept row remembers the spreadsheet row it came from, so a row the import
    cannot read is reported against the line the user can see. */
export async function readWorkbook(bytes: Uint8Array): Promise<Workbook> {
  const files = await unzip(bytes);
  const dec = new TextDecoder('utf-8');
  const part = (name: string): string | null => {
    const data = files.get(name);
    return data ? dec.decode(data) : null;
  };

  const shared = parseSharedStrings(part('xl/sharedStrings.xml'));
  const isDateStyle = parseStyles(part('xl/styles.xml'));

  const workbook = part('xl/workbook.xml') ?? '';
  const date1904 = /\bdate1904="(1|true)"/i.test(workbook);

  // Sheet name → its part path, via the workbook's relationships. The relationship
  // targets are relative to `xl/`, and may be written with or without a leading
  // slash.
  const rels = new Map<string, string>();
  for (const tag of (part('xl/_rels/workbook.xml.rels') ?? '').matchAll(/<Relationship\b[^>]*\/?>/g)) {
    const id = attr(tag[0], 'Id');
    const target = attr(tag[0], 'Target');
    if (id && target) rels.set(id, target.replace(/^\/?xl\//, '').replace(/^\//, ''));
  }

  const sheets: Sheet[] = [];
  for (const tag of workbook.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const name = decodeEntities(attr(tag[0], 'name') ?? '');
    const rid = attr(tag[0], 'r:id') ?? attr(tag[0], 'id');
    const target = rid ? rels.get(rid) : null;
    const xml = target ? part(`xl/${target}`) : null;
    if (!xml) continue;

    const { grid } = parseSheet(xml, shared, isDateStyle, date1904);

    // The header is the first row that names more than one column. A title row
    // above the header ("My accounts 2026") is usually a single cell, so this
    // steps over it rather than taking it as the header. A sheet with only a
    // single column falls back to its first non-empty row.
    const nonEmpty = (r: { cells: string[] }) => r.cells.filter((c) => c !== '').length;
    let headerAt = grid.findIndex((r) => nonEmpty(r) >= 2);
    if (headerAt === -1) headerAt = grid.findIndex((r) => nonEmpty(r) >= 1);
    if (headerAt === -1) {
      sheets.push({ name, headers: [], rows: [], rowLines: [] });
      continue;
    }

    const width = grid[headerAt].cells.length;
    const headers = grid[headerAt].cells.slice();
    const rows: string[][] = [];
    const rowLines: number[] = [];
    for (let i = headerAt + 1; i < grid.length; i++) {
      const { line, cells } = grid[i];
      if (cells.every((c) => c === '')) continue;
      const row = cells.slice(0, width);
      while (row.length < width) row.push('');
      rows.push(row);
      rowLines.push(line);
    }
    sheets.push({ name, headers, rows, rowLines });
  }

  return { sheets };
}

/* Allfold — an invoice, as a PDF to send on.

   An invoice is a record of money owed, and a record is only useful if it can
   leave the app. This turns one into a one-page A4 PDF the user can download and
   send to whoever owes them.

   Written by hand, like `xlsx.ts` and the import samples, and for the same
   reason: the app has no server and ships no PDF library, so the only way to make
   a document is to write its bytes. A minimal PDF is small — a header, a handful
   of objects, an xref table and a trailer — and every one of those bytes is
   something the app can account for, which is what lets it work offline.

   Pure and DOM-free: it returns `Uint8Array` bytes and touches nothing else. The
   screen hands those bytes to `saveFile`; a test reads them back. That split is
   the same one `samples.ts` uses, so the document is checked, not asserted.

   Text is drawn in a base-14 Helvetica — no font is embedded, because the PDF
   reader supplies these — with WinAnsi encoding. WinAnsi covers the pound, the
   euro, the yen and most Latin punctuation, but not every currency symbol the app
   knows: the naira, the rupee and the lari are not in it. A symbol that cannot be
   encoded is not dropped or mangled; the amount falls back to the ISO code, so a
   naira invoice reads "1,850,000.00 NGN" rather than losing its meaning. */

import { fmt } from './money.ts';
import { decimalsFor } from '../data/currencies.ts';
import { INVOICE_DETAIL_GROUPS } from './invoiceDetails.ts';
import type { CurrencyCode, Invoice } from '../types.ts';

/* ---------------- WinAnsi ---------------- */

/** The characters WinAnsi places above Latin-1: the 0x80–0x9F range, which
    Latin-1 leaves to control codes and WinAnsi fills with typography. Only the
    ones a name or a note can plausibly contain are listed; the rest of that
    range stays unmapped and therefore unencodable, which is the honest answer. */
const WIN_ANSI_HIGH: Record<string, number> = {
  '\u20AC': 0x80, // €
  '\u201A': 0x82,
  '\u0192': 0x83,
  '\u201E': 0x84,
  '\u2026': 0x85, // …
  '\u2020': 0x86,
  '\u2021': 0x87,
  '\u02C6': 0x88,
  '\u2030': 0x89,
  '\u0160': 0x8A,
  '\u2039': 0x8B,
  '\u0152': 0x8C,
  '\u017D': 0x8E,
  '\u2018': 0x91, // ‘
  '\u2019': 0x92, // ’
  '\u201C': 0x93, // “
  '\u201D': 0x94, // ”
  '\u2022': 0x95, // •
  '\u2013': 0x96, // –
  '\u2014': 0x97, // —
  '\u02DC': 0x98,
  '\u2122': 0x99, // ™
  '\u0161': 0x9A,
  '\u203A': 0x9B,
  '\u0153': 0x9C,
  '\u017E': 0x9E,
  '\u0178': 0x9F,
};

/** The WinAnsi byte for one character, or null when it is not representable.
    ASCII maps to itself, Latin-1 (0xA0–0xFF) maps to itself, and the typographic
    range above is looked up. Everything else — the naira, the rupee, CJK, an
    emoji — has no byte and returns null. */
function winAnsiByte(ch: string): number | null {
  const code = ch.codePointAt(0);
  if (code === undefined) return null;
  if (code >= 0x20 && code <= 0x7e) return code;
  if (code >= 0xa0 && code <= 0xff) return code;
  return WIN_ANSI_HIGH[ch] ?? null;
}

/** Encode a string to WinAnsi bytes, or null if any character is not
    representable. All-or-nothing on purpose: a caller that gets null knows the
    string needs a different form, rather than a string that is silently missing
    characters. */
export function encodeWinAnsi(text: string): Uint8Array | null {
  const out: number[] = [];
  for (const ch of text) {
    const b = winAnsiByte(ch);
    if (b === null) return null;
    out.push(b);
  }
  return Uint8Array.from(out);
}

/* ---------------- the amount, as it will be printed ---------------- */

/** An amount written with its ISO code rather than its symbol: "1,850,000.00
    NGN". Used when the symbol cannot be encoded in WinAnsi. */
function codeAmount(value: number, currency: CurrencyCode): string {
  const digits = decimalsFor(currency);
  const n = Math.abs(value).toLocaleString('en-GB', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${value < 0 ? '-' : ''}${n} ${currency}`;
}

/** How the amount is written on the page: with its symbol when that symbol is in
    WinAnsi (the common case — £, $, €, ¥), and with its ISO code when it is not
    (₦, ₹, ₾ …). This is the one place the symbol-vs-code choice is made. */
export function amountText(amount: number, currency: CurrencyCode): string {
  const withSymbol = fmt(amount, currency);
  return encodeWinAnsi(withSymbol) ? withSymbol : codeAmount(amount, currency);
}

/* ---------------- small helpers ---------------- */

/** The ISO day of a date, without pulling in the finance module. */
function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Break `text` into lines of at most `max` characters, splitting on spaces where
    it can and mid-word only when a single word is longer than the line. Returns at
    most `maxLines` lines, with an ellipsis on the last if the text was cut. */
export function wrap(text: string, max: number, maxLines = Infinity): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      if (line === '') {
        line = word;
      } else if (line.length + 1 + word.length <= max) {
        line += ' ' + word;
      } else {
        lines.push(line);
        line = word;
      }
      // A single word longer than a line is hard-split so nothing runs off the page.
      while (line.length > max) {
        lines.push(line.slice(0, max));
        line = line.slice(max);
      }
    }
    lines.push(line);
  }
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines && kept.length > 0) {
    const last = kept[kept.length - 1];
    kept[kept.length - 1] = last.length >= max ? last.slice(0, max - 1) + '\u2026' : last + '\u2026';
  }
  return kept;
}

/* ---------------- the PDF itself ---------------- */

const PAGE_W = 595.28; // A4, in points
const PAGE_H = 841.89;
const MARGIN = 56;
const LEFT = MARGIN;
const RIGHT = PAGE_W - MARGIN;

/** The brand blue, matching the logo's own accent (`#1f4fd8`). Written as PDF
    colour components so the document reads as Allfold's. */
const BRAND = '0.122 0.310 0.847';
const INK = '0.063 0.094 0.157';
const GREY = '0.404 0.447 0.502';
const RULE = '0.855 0.878 0.906';

/* ---------------- the Allfold mark ---------------- */

/** The mark's own colours, from `design/logo` (the folded-note ribbon), written
    as PDF colour components: a lit face, the brand accent, a shaded face and the
    deepest crease. */
const MARK_LIT = '0.416 0.592 1.000';
const MARK_MID = '0.184 0.420 1.000';
const MARK_SHADOW = '0.118 0.310 0.839';
const MARK_DEEP = '0.086 0.227 0.620';

/** The mark's facets as filled polygons, in the logo's own 512-unit space with y
    running *down* (SVG order), so they can be copied from `make_logo.py` without
    a second set of numbers to keep in step. Redrawn as vectors rather than
    embedded as a bitmap: the PDF carries no image and no font, a handful of
    filled paths weighs far less than a PNG, and it stays crisp at any size. */
const MARK_FACETS: readonly { readonly pts: readonly (readonly [number, number])[]; readonly rgb: string }[] = [
  { pts: [[215.6, 70.5], [71.6, 402.5], [152.4, 420.0], [296.4, 105.5]], rgb: MARK_MID },
  { pts: [[215.6, 105.5], [359.6, 420.0], [440.4, 402.5], [296.4, 70.5]], rgb: MARK_SHADOW },
  { pts: [[215.5, 70.4], [296.5, 70.4], [296.5, 105.6], [215.5, 105.6]], rgb: MARK_LIT },
  { pts: [[103.0, 292.0], [409.0, 292.0], [409.0, 348.0], [103.0, 348.0]], rgb: MARK_DEEP },
];

export interface InvoicePdfOptions {
  /** The issuer's own name, shown at the top when they have given one. */
  issuer?: string;
  /** The day the PDF was produced; defaults to now. */
  generated?: Date;
}

/** A tiny content-stream builder. Text is emitted as WinAnsi bytes, so the stream
    is a byte array rather than a string — the only way to keep a £ or a € from
    turning into mojibake. */
class Content {
  private bytes: number[] = [];

  private raw(s: string): void {
    for (let i = 0; i < s.length; i++) this.bytes.push(s.charCodeAt(i) & 0xff);
  }

  /** A text string, WinAnsi-encoded and escaped for a PDF literal string. */
  private text(s: string): void {
    const enc = encodeWinAnsi(s);
    const src = enc ?? new TextEncoder().encode(s.replace(/[^\x00-\x7f]/g, '?'));
    this.bytes.push(0x28); // (
    for (const b of src) {
      if (b === 0x28 || b === 0x29 || b === 0x5c) this.bytes.push(0x5c); // \ ( )
      this.bytes.push(b);
    }
    this.bytes.push(0x29); // )
  }

  /** One line of text at (x, y), in `font` ('F1' regular, 'F2' bold) at `size`. */
  show(x: number, y: number, str: string, size: number, font: 'F1' | 'F2', rgb: string): void {
    this.raw(`BT ${rgb} rg /${font} ${size} Tf 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm `);
    this.text(str);
    this.raw(' Tj ET\n');
  }

  /** A horizontal rule from x1 to x2 at y. */
  rule(x1: number, y: number, x2: number, rgb: string, width = 0.8): void {
    this.raw(`${rgb} RG ${width} w ${x1.toFixed(2)} ${y.toFixed(2)} m ${x2.toFixed(2)} ${y.toFixed(2)} l S\n`);
  }

  /** A filled polygon through `pts` (PDF coordinates, y up), in `rgb`. Used for
      the logo, which is drawn as flat facets rather than an embedded image. */
  polygon(pts: readonly (readonly [number, number])[], rgb: string): void {
    if (pts.length < 3) return;
    const [first, ...rest] = pts;
    let path = `${first[0].toFixed(2)} ${first[1].toFixed(2)} m`;
    for (const [x, y] of rest) path += ` ${x.toFixed(2)} ${y.toFixed(2)} l`;
    this.raw(`${rgb} rg ${path} h f\n`);
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.bytes);
  }
}

/** Assemble objects into a PDF file: header, the objects at their byte offsets,
    an xref table that points at each, and a trailer. The offsets are computed as
    the bytes are laid down, so the xref is correct by construction. */
function assemble(objects: Uint8Array[]): Uint8Array {
  const parts: Uint8Array[] = [];
  let len = 0;
  const push = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? new TextEncoder().encode(b) : b;
    parts.push(bytes);
    len += bytes.length;
  };

  // The second line is a comment of high bytes that marks the file as binary, so
  // a tool never treats it as text and rewrites the line endings.
  push('%PDF-1.4\n');
  push(Uint8Array.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(len);
    push(`${i + 1} 0 obj\n`);
    push(body);
    push('\nendobj\n');
  });

  const xrefStart = len;
  push(`xref\n0 ${objects.length + 1}\n`);
  push('0000000000 65535 f \n');
  for (const off of offsets) push(`${String(off).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`);

  const out = new Uint8Array(len);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** One page object, pointing at its content stream (object `contentsIndex + 1`). */
function page(objects: Uint8Array[], contentsIndex: number): void {
  const n = contentsIndex + 1;
  objects.push(new TextEncoder().encode(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] ` +
    `/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents ${n} 0 R >>`,
  ));
}

/** The optional details, printed in two columns.

    The groups flow down the left column and then the right, and a group with no
    value is skipped entirely — so the page shows what the invoice actually
    carries, never a wall of empty labels. `startY` is where the block begins
    (the note has already been drawn above it). A block longer than two columns
    stops rather than spilling off the page: the same honest truncation the note
    uses, and one page is what an invoice is. */
function renderDetails(c: Content, invoice: Invoice, startY: number): void {
  const details = invoice.details ?? {};
  const gutter = 28;
  const colW = (RIGHT - LEFT - gutter) / 2;
  const top = startY - 18;
  const bottom = 130;
  let col = 0;
  let y = top;

  const colX = () => LEFT + col * (colW + gutter);
  const room = (need: number) => y - need >= bottom;
  const newColumn = () => { col += 1; y = top; };

  for (const group of INVOICE_DETAIL_GROUPS) {
    const fields = group.fields.filter((f) => (details[f.key] ?? '').trim().length > 0);
    if (fields.length === 0) continue;
    if (!room(40)) newColumn();
    if (col >= 2) return;

    c.show(colX(), y, group.title.toUpperCase(), 8, 'F2', BRAND);
    y -= 14;
    for (const f of fields) {
      if (!room(26)) { newColumn(); if (col >= 2) return; }
      c.show(colX(), y, f.label, 8, 'F1', GREY);
      y -= 12;
      for (const line of wrap((details[f.key] ?? '').trim(), 44, 4)) {
        if (!room(13)) { newColumn(); if (col >= 2) return; }
        c.show(colX(), y, line, 10, 'F1', INK);
        y -= 13;
      }
      y -= 6;
    }
    y -= 6;
  }
}

/** Draw the Allfold mark with its left edge at `x` and its vertical centre at
    `y`, `size` points tall. The facets live in the logo's 512-unit space with y
    running down; this flips y and scales them into place, so the drawing here
    stays the logo's own geometry rather than a re-derived approximation. */
function drawMark(c: Content, x: number, y: number, size: number): void {
  const s = size / 512;
  for (const facet of MARK_FACETS) {
    const pts = facet.pts.map(([px, py]) => [x + px * s, y + (256 - py) * s] as const);
    c.polygon(pts, facet.rgb);
  }
}

/** Build the PDF for one invoice. Returns the file's bytes. */
export function invoicePdf(invoice: Invoice, opts: InvoicePdfOptions = {}): Uint8Array {
  const generated = opts.generated ?? new Date();
  const issuer = (opts.issuer ?? '').trim();
  const c = new Content();

  // Which way the debt runs decides the words on the document. An incoming
  // invoice is one you raised — "amount due", "owed by" the person below. An
  // outgoing one is a bill you were given — "amount you owe", "owed to" the
  // person you are paying. The amount is positive either way; only the wording
  // moves. An absent direction is incoming, which is what every invoice was
  // before direction existed.
  const outgoing = invoice.direction === 'out';

  // Header: the word INVOICE, and the issuer beneath it when they gave a name.
  c.show(LEFT, 786, 'INVOICE', 22, 'F2', BRAND);
  if (issuer) c.show(LEFT, 768, issuer, 11, 'F1', GREY);
  c.show(RIGHT - 150, 786, `Issued ${isoDay(generated)}`, 10, 'F1', GREY);
  c.rule(LEFT, 748, RIGHT, RULE, 1);

  // The amount, the thing the document is about.
  c.show(LEFT, 714, outgoing ? 'AMOUNT YOU OWE' : 'AMOUNT DUE', 9, 'F1', GREY);
  c.show(LEFT, 682, amountText(invoice.amount, invoice.currency), 28, 'F2', BRAND);
  c.rule(LEFT, 660, RIGHT, RULE, 0.8);

  // Who owes it — the person below owes you (in), or you owe them (out).
  c.show(LEFT, 634, outgoing ? 'OWED TO' : 'OWED BY', 9, 'F1', GREY);
  c.show(LEFT, 612, invoice.payee, 16, 'F2', INK);

  // Due date and status, in two columns.
  const mid = LEFT + 250;
  const status = invoice.paid
    ? `Paid ${invoice.paid}`
    : outgoing
      ? 'To pay'
      : 'Outstanding';
  c.show(LEFT, 576, 'DUE DATE', 9, 'F1', GREY);
  c.show(LEFT, 558, invoice.due, 12, 'F1', INK);
  c.show(mid, 576, 'STATUS', 9, 'F1', GREY);
  c.show(mid, 558, status, 12, 'F1', invoice.paid ? GREY : INK);

  // The note, wrapped, when there is one.
  let y = 532;
  if (invoice.note.trim()) {
    c.rule(LEFT, y, RIGHT, RULE, 0.8);
    c.show(LEFT, y - 24, 'NOTE', 9, 'F1', GREY);
    y -= 44;
    for (const line of wrap(invoice.note.trim(), 92, 8)) {
      c.show(LEFT, y, line, 11, 'F1', INK);
      y -= 16;
    }
    y -= 8;
  }

  // The optional details, when there are any. Laid out in two columns, the groups
  // alternating left and right, so the common case (a few fields) reads as one
  // block rather than a long single-file list running into the footer.
  if (invoice.details && Object.keys(invoice.details).length > 0) {
    renderDetails(c, invoice, y);
  }

  // Footer: the mark, then the line that says where the document came from.
  c.rule(LEFT, 96, RIGHT, RULE, 0.8);
  drawMark(c, LEFT, 79, 16);
  c.show(LEFT + 22, 76, 'A record of money owed. Created with Allfold.', 9, 'F1', GREY);

  const stream = c.toBytes();
  const contentObj = new TextEncoder().encode(
    `<< /Length ${stream.length} >>\nstream\n`,
  );
  const contentEnd = new TextEncoder().encode('\nendstream');
  const contents = new Uint8Array(contentObj.length + stream.length + contentEnd.length);
  contents.set(contentObj, 0);
  contents.set(stream, contentObj.length);
  contents.set(contentEnd, contentObj.length + stream.length);

  const objects: Uint8Array[] = [];
  objects.push(new TextEncoder().encode('<< /Type /Catalog /Pages 2 0 R >>')); // 1
  objects.push(new TextEncoder().encode('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')); // 2
  page(objects, 3); // 3, referencing the content stream as object 4
  objects.push(contents); // 4
  objects.push(new TextEncoder().encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')); // 5
  objects.push(new TextEncoder().encode('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')); // 6

  return assemble(objects);
}

/** The filename an invoice's PDF is downloaded as: the payee, slugged, and the
    due date, so a folder of them sorts and reads sensibly. */
export function invoicePdfFilename(invoice: Invoice): string {
  const slug = invoice.payee
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'invoice';
  return `invoice-${slug}-${invoice.due}.pdf`;
}

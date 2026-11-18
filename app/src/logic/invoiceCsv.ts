/* Allfold — an invoice as a CSV to open in a spreadsheet.

    The PDF in `invoicePdf.ts` is a *document* — one invoice, laid out to send to
    the person who owes you. This is a *data* file: the same facts as columns, so
    they can be sorted, filtered, summed or handed to an accountant. Two exports,
    two jobs; neither is a fallback for the other.

    Two choices are worth stating, because they are what makes the file *useful*
    rather than merely present:

    - The amount is a bare number and the currency is its own column. A formatted
      "£1,250.50" is text to a spreadsheet: it cannot be summed, and a comma in it
      would be a second delimiter. The number and the code are the machine-readable
      pair; a human reading the file still sees both.
    - `status` ("Outstanding"/"Paid") sits beside the raw `paid` date, not instead
      of it. The word is what a person reads; the date is what a formula sorts.
    - `direction` ("in"/"out") is its own column, beside the amount. The amount is
      always positive and the direction says which way the debt runs, so a
      spreadsheet can split "owed to me" from "I owe" without reading a sign — the
      same one-convention rule the rest of the app follows. An incoming invoice
      writes "in", which is what an absent direction means.

    The optional "more details" (an invoice number, the customer's email, the
    payment terms) are the last columns, in the same order the editor shows them
    and the PDF prints them. A simple invoice leaves them all empty, so the file
    is still one row of the facts the user gave — nothing is invented to fill a
    column. */
import { csvBytes, csvText } from './csv.ts';
import { INVOICE_DETAIL_FIELDS } from '../types.ts';
import type { Invoice } from '../types.ts';

/** The columns, in order. One list, so the header and every row cannot drift.
    The base facts come first, then every optional detail field, in the spec's
    order — so the two halves cannot fall out of step with the editor. */
export const INVOICE_CSV_HEADERS = [
  'payee', 'amount', 'currency', 'direction', 'due', 'paid', 'status', 'note', ...INVOICE_DETAIL_FIELDS,
] as const;

/** One invoice as a row of cells, in header order. */
function row(i: Invoice): (string | number)[] {
  return [
    i.payee,
    i.amount,
    i.currency,
    // Written as the word, not left blank, so every row says which way it runs
    // and a spreadsheet can filter on it without knowing the default.
    i.direction === 'out' ? 'out' : 'in',
    i.due,
    i.paid ?? '',
    i.paid ? 'Paid' : 'Outstanding',
    i.note,
    ...INVOICE_DETAIL_FIELDS.map((key) => i.details?.[key] ?? ''),
  ];
}

/** One invoice as a CSV table, header and all — the bare text, no BOM, so it
    round-trips through `parseCsv` (the tests rely on that). */
export function invoiceCsvText(invoice: Invoice): string {
  return csvText(INVOICE_CSV_HEADERS, [row(invoice)]);
}

/** The bytes to download: the table with CRLF rows. UTF-8, no byte-order mark —
    the mark shows as a stray symbol before the `payee` heading in viewers that do
    not strip it, and the machine-readable columns (a bare amount, a currency code,
    ISO dates) are ASCII, so a spreadsheet reads the file right without one. This
    is what the screen hands to `saveFile`. */
export function invoiceCsvBytes(invoice: Invoice): Uint8Array {
  return csvBytes(INVOICE_CSV_HEADERS, [row(invoice)]);
}

/** Slug a name the way `invoicePdfFilename` does, so the two files for one invoice
    sort together in a folder. Kept here rather than shared, because the PDF's is
    part of its own module's public surface and a two-line helper is not worth a
    third module. */
function slug(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'invoice';
}

/** The filename one invoice's CSV is downloaded as — the payee and the due date,
    matching the PDF's, so a folder of them sorts and reads sensibly. */
export function invoiceCsvFilename(invoice: Invoice): string {
  return `invoice-${slug(invoice.payee)}-${invoice.due}.csv`;
}

/* Allfold — invoices as a CSV to open in a spreadsheet.

    The PDF in `invoicePdf.ts` is a *document* — one invoice, laid out to send to
    the person who owes you. This is a *data* file: the same facts as columns, so
    they can be sorted, filtered, summed or handed to an accountant. Two exports,
    two jobs; neither is a fallback for the other.

    One schema serves both cases. The editor writes a single invoice, the list
    writes them all, and they are the same columns, so a folder of one-invoice files
    and a file of every invoice concatenate without a header mismatch. That is the
    point of building both from one `row` function rather than two string builders.

    Two choices are worth stating, because they are what makes the file *useful*
    rather than merely present:

    - The amount is a bare number and the currency is its own column. A formatted
      "£1,250.50" is text to a spreadsheet: it cannot be summed, and a comma in it
      would be a second delimiter. The number and the code are the machine-readable
      pair; a human reading the file still sees both.
    - `status` ("Outstanding"/"Paid") sits beside the raw `paid` date, not instead
      of it. The word is what a person reads; the date is what a formula sorts. */
import { csvBytes, csvText } from './csv.ts';
import type { Invoice } from '../types.ts';

/** The columns, in order. One list, so the header and every row cannot drift. */
export const INVOICE_CSV_HEADERS = ['payee', 'amount', 'currency', 'due', 'paid', 'status', 'note'] as const;

/** One invoice as a row of cells, in header order. */
function row(i: Invoice): (string | number)[] {
  return [
    i.payee,
    i.amount,
    i.currency,
    i.due,
    i.paid ?? '',
    i.paid ? 'Paid' : 'Outstanding',
    i.note,
  ];
}

/** One invoice as a CSV table, header and all — the bare text, no BOM, so it
    round-trips through `parseCsv` (the tests rely on that). */
export function invoiceCsvText(invoice: Invoice): string {
  return csvText(INVOICE_CSV_HEADERS, [row(invoice)]);
}

/** Many invoices as one CSV table. The rows are taken in the order given, so the
    caller decides (the list passes them owed-first, as shown on screen). */
export function invoicesCsvText(invoices: readonly Invoice[]): string {
  return csvText(INVOICE_CSV_HEADERS, invoices.map(row));
}

/** The bytes to download: the table with a UTF-8 BOM and CRLF, so Excel opens a
    `£` or a `€` correctly. This is what the screens hand to `saveFile`. */
export function invoiceCsvBytes(invoice: Invoice): Uint8Array {
  return csvBytes(INVOICE_CSV_HEADERS, [row(invoice)]);
}

/** The bytes to download for many invoices. */
export function invoicesCsvBytes(invoices: readonly Invoice[]): Uint8Array {
  return csvBytes(INVOICE_CSV_HEADERS, invoices.map(row));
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

/** The filename the whole list is downloaded as, stamped with the day it was made
    so several exports in a folder stay distinct. */
export function invoicesCsvFilename(asOf: string): string {
  return `invoices-${asOf}.csv`;
}

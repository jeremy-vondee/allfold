/* Allfold — the invoice's optional "more details".

    A simple invoice is a name, an amount and a due date, and that is all most
    users need. Everything in this file is what a user *may* add when they ask
    for more: the fields a fuller invoice carries, in the groups an invoice form
    is usually laid out in — your business, the customer, the invoice itself, and
    how to pay.

    One spec serves both readers. The editor renders these groups as fields, and
    the PDF prints the same labels in the same order, so the two can never drift
    about what an invoice says or what a field is called. That is the reason the
    labels live here rather than in the screen: the screen owns layout, this owns
    meaning.

    Every field is optional and every one is stored as a trimmed string (see
    `INVOICE_DETAIL_FIELDS` in `types.ts` for the flat key list and the order). A
    blank field is dropped rather than stored empty, so "not given" and "given as
    nothing" are the same, and an invoice with no details stores no `details` at
    all. */

import type { InvoiceDetailKey, InvoiceDetails } from '../types.ts';
import { INVOICE_DETAIL_FIELDS } from '../types.ts';

/** How a field is entered. `date` fields use the day picker; `multiline` ones
    grow, for an address or a set of payment terms. */
export type InvoiceDetailType = 'text' | 'date' | 'multiline';

export interface InvoiceDetailSpec {
  key: InvoiceDetailKey;
  /** The label shown in the editor and printed on the PDF. */
  label: string;
  type: InvoiceDetailType;
  /** A hint for the field's placeholder. */
  placeholder?: string;
  /** Set when the value is a whole multi-line block (an address, terms), so the
      PDF prints it as wrapped lines rather than one run. */
  block?: boolean;
}

export interface InvoiceDetailGroup {
  title: string;
  fields: readonly InvoiceDetailSpec[];
}

/** The groups, in the order they are shown and printed. */
export const INVOICE_DETAIL_GROUPS: readonly InvoiceDetailGroup[] = [
  {
    title: 'Your business',
    fields: [
      { key: 'business', label: 'Business or trading name', type: 'text', placeholder: 'e.g. Allfold Studio' },
      { key: 'soleTrader', label: 'Your full name, if a sole trader', type: 'text', placeholder: 'e.g. Jeremy Vondee' },
      { key: 'businessAddress', label: 'Business address', type: 'multiline', block: true, placeholder: 'Street, city, postcode' },
      { key: 'businessContact', label: 'Email and/or phone', type: 'text', placeholder: 'e.g. hello@allfold.app' },
      { key: 'companyNo', label: 'Company registration number', type: 'text', placeholder: 'If a limited company' },
      { key: 'vatNo', label: 'VAT registration number', type: 'text', placeholder: 'If VAT-registered' },
      { key: 'bank', label: 'Bank account name, number, sort code', type: 'multiline', block: true, placeholder: 'e.g. Allfold Studio · 12345678 · 00-00-00' },
      { key: 'payMethod', label: 'Preferred payment method or link', type: 'text', placeholder: 'e.g. Bank transfer or a payment link' },
    ],
  },
  {
    title: 'Customer',
    fields: [
      { key: 'contact', label: 'Contact person', type: 'text', placeholder: 'If different from the name above' },
      { key: 'email', label: 'Customer email', type: 'text', placeholder: 'e.g. accounts@acme.co' },
      { key: 'phone', label: 'Customer phone', type: 'text', placeholder: 'Optional' },
      { key: 'address', label: 'Customer billing address', type: 'multiline', block: true, placeholder: 'Street, city, postcode' },
      { key: 'customerVat', label: 'Customer VAT number', type: 'text', placeholder: 'If applicable' },
      { key: 'po', label: 'Purchase order (PO) number', type: 'text', placeholder: 'If the customer uses one' },
      { key: 'reference', label: 'Customer or job reference', type: 'text', placeholder: 'Optional' },
    ],
  },
  {
    title: 'Invoice details',
    fields: [
      { key: 'number', label: 'Invoice number', type: 'text', placeholder: 'e.g. INV-0042' },
      { key: 'issued', label: 'Issue date', type: 'date' },
      { key: 'supply', label: 'Supply date', type: 'date' },
      { key: 'terms', label: 'Payment terms', type: 'text', placeholder: 'e.g. Payment due within 30 days' },
      { key: 'lateTerms', label: 'Late-payment terms', type: 'multiline', placeholder: 'Optional' },
    ],
  },
  {
    title: 'Payment',
    fields: [
      { key: 'payment', label: 'Payment reference', type: 'text', placeholder: 'The reference to quote when paying' },
    ],
  },
];

/** Trim the optional details, drop the blanks, and keep only the known keys.

    Every detail field is optional, so a blank one is the same as an absent one
    and is dropped rather than stored as an empty string — that way "no details"
    is one shape (`undefined`), not two, and an invoice that never opened the
    details section stores exactly what it always did. An unknown key, which only
    a hand-edited blob could produce, is ignored rather than carried.

    One implementation, used by the store on save, by the editor before it builds
    a draft for the PDF, and by the mutation that records the invoice, so all
    three agree on what a detail is. */
export function cleanInvoiceDetails(input: unknown): InvoiceDetails | undefined {
  if (typeof input !== 'object' || input === null) return undefined;
  const src = input as Record<string, unknown>;
  const out: InvoiceDetails = {};
  for (const key of INVOICE_DETAIL_FIELDS) {
    const v = src[key];
    if (typeof v === 'string' && v.trim().length > 0) out[key] = v.trim();
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/* Allfold — invoice PDF tests.

   The PDF is built byte by byte, so the tests read it back the same way: as a
   string of its bytes. What matters is not that some particular blob was
   produced but that the file is *structurally* a PDF — the header, an xref whose
   offsets actually point at the objects they claim, and a trailer — and that the
   invoice's own facts survive into the page.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { amountText, encodeWinAnsi, invoicePdf, invoicePdfFilename, wrap } from '../src/logic/invoicePdf.ts';

/** The bytes as a Latin-1 string: one character per byte, so an offset in the
    string is an offset in the file and a byte we wrote can be found by `indexOf`.
    Latin-1 (not UTF-8) is the point — a £ is one byte 0xA3 here, exactly as it is
    in the file, so nothing shifts. */
function asLatin1(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return s;
}

const invoice = {
  id: 'inv_1',
  payee: 'Acme Design Co',
  amount: 1250.5,
  currency: 'GBP',
  due: '2026-12-01',
  note: 'November retainer',
};

test('the file opens as a PDF and closes with an EOF marker', () => {
  const s = asLatin1(invoicePdf(invoice, { generated: new Date(2026, 10, 12) }));
  assert.ok(s.startsWith('%PDF-1.4\n'), 'starts with the PDF header');
  assert.ok(s.trimEnd().endsWith('%%EOF'), 'ends with the EOF marker');
  assert.ok(s.includes('/Type /Catalog'), 'has a catalog');
  assert.ok(s.includes('/Type /Pages'), 'has a page tree');
  assert.ok(s.includes('/Type /Page '), 'has a page');
});

test('every xref offset points at the object it claims', () => {
  // This is the check that a hand-built PDF most needs: the xref is the part a
  // reader trusts to find anything, and an off-by-one in the byte count is
  // invisible until a reader refuses the file. Each entry is a 10-digit offset
  // into the file; the bytes there must be "N 0 obj" for that entry's number.
  const s = asLatin1(invoicePdf(invoice, { generated: new Date(2026, 10, 12) }));
  const xrefAt = s.indexOf('\nxref\n');
  assert.ok(xrefAt > 0, 'has an xref section');
  const lines = s.slice(xrefAt).split('\n');
  // lines[0] is '' (the leading newline), lines[1] is "xref", lines[2] the range,
  // lines[3] the free head entry, then one entry per object.
  const [, count] = lines[2].split(' ');
  assert.equal(Number(count), 7, 'one entry per object plus the free head');
  for (let n = 1; n < Number(count); n++) {
    const entry = lines[3 + n];
    const offset = Number(entry.slice(0, 10));
    assert.equal(s.slice(offset, offset + `${n} 0 obj`.length), `${n} 0 obj`,
      `object ${n}'s xref offset points at its own header`);
  }
  // The trailer points back at the xref, and the startxref number is that offset.
  const startxref = Number(s.slice(s.lastIndexOf('startxref') + 'startxref\n'.length).split('\n')[0]);
  assert.equal(startxref, xrefAt + 1, 'startxref points at the xref table');
});

test("the invoice's own facts are on the page", () => {
  const s = asLatin1(invoicePdf(invoice, { issuer: 'Jeremy Vondee', generated: new Date(2026, 10, 12) }));
  for (const needle of ['INVOICE', 'Acme Design Co', '1,250.50', '2026-12-01', 'November retainer', 'Jeremy Vondee']) {
    assert.ok(s.includes(needle), `the page carries "${needle}"`);
  }
});

test('the amount keeps its symbol when WinAnsi can hold it', () => {
  // £ is 0xA3 in WinAnsi, so the pounds sign survives as itself.
  assert.equal(amountText(1250.5, 'GBP'), '£1,250.50');
  assert.ok(asLatin1(invoicePdf(invoice)).includes('£1,250.50'));
});

test('an amount whose symbol is not in WinAnsi falls back to its ISO code', () => {
  // ₦ (the naira) has no WinAnsi byte. It must not be dropped or turned into a
  // question mark; the figure falls back to the code, so it still means something.
  assert.equal(amountText(1850000, 'NGN'), '1,850,000.00 NGN');
  assert.ok(!amountText(1850000, 'NGN').includes('₦'));
  const s = asLatin1(invoicePdf({ ...invoice, amount: 1850000, currency: 'NGN' }));
  assert.ok(s.includes('1,850,000.00 NGN'), 'the code stands in for the symbol');
  assert.ok(!s.includes('?'), 'nothing is replaced with a question mark');
});

test('a settled invoice says so, an owed one says outstanding', () => {
  const paid = asLatin1(invoicePdf({ ...invoice, paid: '2026-11-20' }));
  assert.ok(paid.includes('Paid 2026-11-20'), 'a settled invoice shows the day it came in');
  const owed = asLatin1(invoicePdf(invoice));
  assert.ok(owed.includes('Outstanding'), 'an unpaid invoice reads outstanding');
});

test('an outgoing invoice flips the wording to what you owe', () => {
  // An invoice you are paying is the mirror of one you raised: the person is owed
  // to, not owed by, and an unsettled one reads "to pay". The amount is the same
  // positive figure in both.
  const s = asLatin1(invoicePdf({ ...invoice, direction: 'out' }));
  assert.ok(s.includes('AMOUNT YOU OWE'), 'the amount reads as a bill, not a receivable');
  assert.ok(s.includes('OWED TO'), 'the person is who you pay, not who pays you');
  assert.ok(s.includes('To pay'), 'an unsettled outgoing invoice is still to pay');
  assert.ok(!s.includes('OWED BY'), 'the incoming wording is gone');
  assert.ok(!s.includes('Outstanding'), 'and so is the incoming status word');
  assert.ok(s.includes('1,250.50'), 'the amount is unchanged and still positive');
  // An absent direction is incoming, which is what every invoice was before.
  const incoming = asLatin1(invoicePdf(invoice));
  assert.ok(incoming.includes('AMOUNT DUE') && incoming.includes('OWED BY'));
});

test('an issuer is optional', () => {
  const withName = asLatin1(invoicePdf(invoice, { issuer: 'Jeremy Vondee' }));
  assert.ok(withName.includes('Jeremy Vondee'));
  const without = asLatin1(invoicePdf(invoice));
  assert.ok(!without.includes('Jeremy Vondee'));
});

test('a simple invoice prints no detail labels, only its own facts', () => {
  const s = asLatin1(invoicePdf(invoice));
  assert.ok(!s.includes('INVOICE NUMBER'), 'a simple invoice carries no detail section');
  assert.ok(!s.includes('CUSTOMER'));
});

test('the footer carries the Allfold mark, drawn as vectors, not an image', () => {
  const s = asLatin1(invoicePdf(invoice));
  assert.ok(s.includes('A record of money owed. Created with Allfold.'), 'the footer line is present');
  assert.ok(s.includes('0.184 0.420 1.000 rg'), 'the mark’s accent facet is filled');
  assert.ok(s.includes(' h f'), 'a closed, filled path is drawn for the mark');
  assert.ok(!s.includes('/XObject') && !s.includes('/Subtype /Image'), 'the mark adds no image object to the file');
});

test('the optional details are printed with their labels, when given', () => {
  const s = asLatin1(invoicePdf({
    ...invoice,
    details: { number: 'INV-0042', email: 'accounts@acme.co', terms: 'Due within 30 days', vatNo: 'GB123456789' },
  }));
  for (const needle of ['INVOICE DETAILS', 'Invoice number', 'INV-0042', 'Customer email', 'accounts@acme.co', 'Payment terms', 'Due within 30 days']) {
    assert.ok(s.includes(needle), `the page carries "${needle}"`);
  }
  assert.ok(!s.includes('Purchase order (PO) number'), 'a detail with no value is not printed as a bare label');
});

test('a long note wraps and is cut with an ellipsis rather than running on', () => {
  const long = 'word '.repeat(400).trim();
  const s = asLatin1(invoicePdf({ ...invoice, note: long }));
  // The ellipsis is written as its WinAnsi byte (0x85), which is what a reader
  // renders as "…". Check the byte, since that is what is in the file.
  assert.ok(s.includes(String.fromCharCode(0x85)), 'a note too long for the page is cut with an ellipsis');
});

test('encodeWinAnsi is all-or-nothing', () => {
  assert.ok(encodeWinAnsi('Plain ASCII') instanceof Uint8Array);
  assert.ok(encodeWinAnsi('café — £5 “quoted”') instanceof Uint8Array, 'Latin-1 and the typographic range encode');
  assert.equal(encodeWinAnsi('naira ₦'), null, 'a character with no WinAnsi byte returns null');
});

test('wrap breaks on spaces and never overflows a line', () => {
  assert.deepEqual(wrap('one two three', 7), ['one two', 'three']);
  for (const line of wrap('supercalifragilistic '.repeat(20), 12)) {
    assert.ok(line.length <= 12, 'no line is wider than the limit');
  }
  const cut = wrap('one two three four five', 7, 2);
  assert.equal(cut.length, 2, 'the line count is capped');
  assert.ok(cut[1].endsWith('\u2026'), 'the last kept line shows it was cut');
});

test('the filename is the payee and the due date, safe to save', () => {
  assert.equal(invoicePdfFilename(invoice), 'invoice-acme-design-co-2026-12-01.pdf');
  assert.equal(
    invoicePdfFilename({ ...invoice, payee: 'Ó Súilleabháin & Co.' }),
    'invoice-o-suilleabhain-co-2026-12-01.pdf',
  );
  assert.equal(invoicePdfFilename({ ...invoice, payee: '!!!' }), 'invoice-invoice-2026-12-01.pdf');
});

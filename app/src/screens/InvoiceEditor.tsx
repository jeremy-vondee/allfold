/* Allfold — the invoice editor.

   An invoice is money someone owes you: a person, an amount and a due date. It
   is the mirror of a planned payment, which is why it lives in the same sheet
   family and reads the same way — but it is one debt, not a repeating schedule,
   so it has a due date rather than a frequency.

   The amount is entered as a positive number and stored positive: an invoice is
   what you are owed. There is no Type field, because a negative invoice would be
   a bill you owe, and that belongs in planned payments.

   The currency matters here as much as anywhere: a pound invoice and a naira
   invoice are two debts, and the "who owes me" total is shown per currency. */

import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { Button, Choice, DateField, DeleteButton, Field, FieldGroup, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { Text } from '../ui/Text';
import { type } from '../ui/theme';
import { saveFile } from '../ui/download';
import { invoicesOf, ymd } from '../logic/finance';
import { invoicePdf, invoicePdfFilename } from '../logic/invoicePdf';
import { invoiceCsvBytes, invoiceCsvFilename } from '../logic/invoiceCsv';
import { INVOICE_DETAIL_GROUPS, cleanInvoiceDetails } from '../logic/invoiceDetails';
import type { CurrencyCode, Invoice, InvoiceDetailKey } from '../types';

export function InvoiceEditor({ id }: { id?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? invoicesOf(app.data).find((x) => x.id === id) : undefined;

  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? app.primaryCurrency);
  const [due, setDue] = useState(existing?.due ?? ymd(app.data.today));
  const [note, setNote] = useState(existing?.note ?? '');
  // The optional details, keyed by field. Held as a plain map of strings so a
  // field can be added to the spec and appear here with no change to this state.
  const [details, setDetails] = useState<Partial<Record<InvoiceDetailKey, string>>>(existing?.details ?? {});
  // The details section is hidden until asked for — a simple invoice stays a
  // name, an amount and a date. It opens itself when the invoice already has
  // details, so editing one shows what it carries rather than hiding it.
  const [showDetails, setShowDetails] = useState(!!existing?.details);
  // Whether the money has come in. Kept as a choice rather than a button so a
  // new invoice can be recorded already settled (a payment that arrived before
  // it was written down), and so unmarking a mis-tap is the same control.
  const [settled, setSettled] = useState(existing?.paid !== undefined);
  const [paidDate, setPaidDate] = useState(existing?.paid ?? ymd(app.data.today));
  const [error, setError] = useState<string | null>(null);
  const [savedPdf, setSavedPdf] = useState(false);
  const [savedCsv, setSavedCsv] = useState(false);

  const setDetail = (key: InvoiceDetailKey, v: string) => setDetails((d) => ({ ...d, [key]: v }));

  const parsed = Number.parseFloat(amount.replace(/[^0-9.]/g, ''));
  const valid = Number.isFinite(parsed) && parsed > 0 && payee.trim().length > 0 && due.trim().length > 0;

  // The invoice as it stands on screen, ready to export or save. Both the PDF and
  // the CSV are built from this, not from what is stored, so a user can adjust a
  // figure and export it in one go without saving the change first — and the two
  // files can never disagree about what the invoice says.
  const draft = (): Invoice => {
    const clean = cleanInvoiceDetails(details);
    return {
      id: existing?.id ?? 'new',
      payee,
      amount: parsed,
      currency,
      due,
      note,
      ...(clean ? { details: clean } : {}),
      ...(settled ? { paid: paidDate } : {}),
    };
  };

  // Both exports need the same guard, so it lives once.
  const readyToExport = (): boolean => {
    if (valid) return true;
    setError('Enter a name, an amount greater than zero, and a due date.');
    return false;
  };

  const savePdf = () => {
    if (!readyToExport()) return;
    const invoice = draft();
    const bytes = invoicePdf(invoice, { issuer: app.settings.issuerName });
    setError(null);
    setSavedPdf(saveFile(invoicePdfFilename(invoice), bytes, 'application/pdf'));
  };

  // The same invoice as a one-row CSV: a data file to open in a spreadsheet,
  // beside the PDF which is a document to send on.
  const saveCsv = () => {
    if (!readyToExport()) return;
    const invoice = draft();
    setError(null);
    setSavedCsv(saveFile(invoiceCsvFilename(invoice), invoiceCsvBytes(invoice), 'text/csv'));
  };

  const save = () => {
    if (!valid) {
      setError('Enter a name, an amount greater than zero, and a due date.');
      return;
    }
    const fields = { payee, amount: parsed, currency, due, note, details: cleanInvoiceDetails(details) };
    const written = existing ? app.editInvoice(existing.id, fields) : app.addInvoice(fields);
    if (!written.ok) {
      setError(written.error);
      return;
    }
    // Settlement is applied after the write, so a brand-new invoice can be
    // created already paid. `settleInvoice` needs an id, which only exists once
    // the invoice has been added — so a new one is added first (it lands at the
    // front of the list), then settled. A new invoice left unpaid needs no second
    // write, since "unpaid" is already what the add produced.
    const targetId = existing ? existing.id : written.data.invoices[0]?.id;
    if (targetId && (settled || existing?.paid !== undefined)) {
      const settledResult = settled
        ? app.settleInvoice(targetId, paidDate)
        : app.settleInvoice(targetId);
      if (!settledResult.ok) {
        setError(settledResult.error);
        return;
      }
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteInvoice(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit invoice' : 'Add invoice'}
      subtitle="Money someone owes you. Shown beside your planned payments."
    >
      <Field label="Who owes you">
        <TextField
          value={payee}
          onChangeText={setPayee}
          placeholder="e.g. Acme Design Co"
          autoFocus={!existing}
        />
      </Field>

      <Field label="Amount owed">
        <TextField value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" />
      </Field>

      <Field label="Currency">
        <ListPicker
          options={currencyOptions()}
          value={currency}
          onChange={(v) => setCurrency(v as CurrencyCode)}
          placeholder="Pick a currency"
          searchPlaceholder="Search currencies"
          accessibilityLabel="Currency"
        />
      </Field>

      <Field label="Due">
        <DateField
          value={due}
          onChange={setDue}
          placeholder="Pick a due date"
          accessibilityLabel="Due date"
        />
      </Field>

      <Field label="Paid?">
        <Choice
          options={[
            { value: 'Owed', label: 'Still owed' },
            { value: 'Paid', label: 'Paid' },
          ]}
          value={settled ? 'Paid' : 'Owed'}
          onChange={(v) => setSettled(v === 'Paid')}
        />
      </Field>

      {settled ? (
        <Field label="Paid on">
          <DateField
            value={paidDate}
            onChange={setPaidDate}
            placeholder="Pick the day it came in"
            accessibilityLabel="Paid on"
          />
        </Field>
      ) : null}

      <Field label="Note (optional)">
        <TextField value={note} onChangeText={setNote} placeholder="e.g. November retainer" />
      </Field>

      {/* More details — hidden until asked for. A simple invoice stays a name, an
          amount and a date; everything a fuller invoice carries is behind this
          one control, grouped the way an invoice form usually is. */}
      {showDetails ? (
        <>
          {INVOICE_DETAIL_GROUPS.map((group) => (
            <FieldGroup key={group.title} label={group.title}>
              {group.fields.map((f) => (
                <Field key={f.key} label={f.label}>
                  {f.kind === 'date' ? (
                    <DateField
                      value={details[f.key] ?? ''}
                      onChange={(v) => setDetail(f.key, v)}
                      placeholder="Pick a date"
                      accessibilityLabel={f.label}
                    />
                  ) : (
                    <TextField
                      value={details[f.key] ?? ''}
                      onChangeText={(v) => setDetail(f.key, v)}
                      placeholder={f.placeholder}
                      multiline={f.kind === 'multiline'}
                    />
                  )}
                </Field>
              ))}
            </FieldGroup>
          ))}
          <Button label="Hide details" variant="ghost" onPress={() => setShowDetails(false)} />
        </>
      ) : (
        <Button label="Add more details" variant="ghost" onPress={() => setShowDetails(true)} />
      )}

      <Text style={[s.hint, { color: p.text2 }]}>
        {settled
          ? 'Recorded as settled, so it is kept for the record and no longer chased.'
          : 'Left outstanding, so it counts towards what you are owed until you mark it paid.'}
      </Text>

      {error ? <Notice message={error} /> : null}
      {savedPdf ? <Notice tone="good" message="Saved. The PDF is in your downloads." /> : null}
      {savedCsv ? <Notice tone="good" message="Saved. The CSV is in your downloads." /> : null}

      <Button label={existing ? 'Save changes' : 'Add invoice'} onPress={save} disabled={!valid} />
      <Button label="Save as PDF" variant="ghost" onPress={savePdf} disabled={!valid} />
      <Button label="Save as CSV" variant="ghost" onPress={saveCsv} disabled={!valid} />
      {existing ? <DeleteButton label="Delete invoice" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
});

/* Allfold — the invoice editor.

   An invoice is a debt between you and someone else: a person, an amount and a
   due date. It is the mirror of a planned payment, which is why it lives in the
   same sheet family and reads the same way — but it is one debt, not a repeating
   schedule, so it has a due date rather than a frequency.

   It runs either way. "Money in" is an invoice you raise — someone owes you and
   will pay. "Money out" is a one-off bill you owe someone else. The direction is
   a dropdown rather than a sign on the amount: the amount is always the size of
   the debt, and the direction says which way it runs, so there is one sign
   convention and one field that can never disagree with it.

   The currency matters here as much as anywhere: a pound invoice and a naira
   invoice are two debts, and the total is shown per currency and per direction. */

import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Button, Choice, DateField, DeleteButton, Field, FieldGroup, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { Text } from '../ui/Text';
import { type } from '../ui/theme';
import { saveFile } from '../ui/download';
import { invoiceDirection, invoicesOf, ymd } from '../logic/finance';
import { invoicePdf, invoicePdfFilename } from '../logic/invoicePdf';
import { invoiceCsvBytes, invoiceCsvFilename } from '../logic/invoiceCsv';
import { INVOICE_DETAIL_GROUPS, cleanInvoiceDetails } from '../logic/invoiceDetails';
import type { CurrencyCode, Invoice, InvoiceDetailKey, InvoiceDirection } from '../types';

/** The two directions, as a dropdown. `'in'` is first and is the default, so an
    ordinary invoice — money owed to you — is what the form opens on. */
const DIRECTION_OPTIONS = [
  { value: 'in', label: 'Money in', hint: 'Someone owes you' },
  { value: 'out', label: 'Money out', hint: 'You owe someone' },
] as const;

/** The words the whole form reads from, so no label is retyped and two of them
    cannot drift. `in` is money coming to you; `out` is money leaving. */
function wordsFor(direction: InvoiceDirection) {
  const incoming = direction === 'in';
  return {
    who: incoming ? 'Who owes you' : 'Who you owe',
    whoPlaceholder: incoming ? 'e.g. Acme Design Co' : 'e.g. City Plumbing',
    amount: incoming ? 'Amount owed' : 'Amount you owe',
    settledLabel: incoming ? 'Received?' : 'Paid?',
    outstanding: incoming ? 'Still owed' : 'Still to pay',
    settledWord: incoming ? 'Received' : 'Paid',
    settledOn: incoming ? 'Received on' : 'Paid on',
    settledOnPlaceholder: incoming ? 'Pick the day it came in' : 'Pick the day you paid',
  };
}

/** The invoice form itself, with no sheet around it, so two callers can wrap it
    their own way: `InvoiceEditor` in its own sheet (the Budgets screen's "Add"),
    and the add sheet's Invoice chip, which keeps the three chips on screen while
    an invoice is written. `onDone` is what "finished" means for the caller —
    close the sheet, pop the stack. */
export function InvoiceForm({
  id,
  onDone,
  onDirection,
}: {
  id?: string;
  onDone: () => void;
  /** The direction as it changes, so a caller that shows a subtitle can word it.
      Optional: the add sheet has no subtitle of its own. */
  onDirection?: (d: InvoiceDirection) => void;
}) {
  const t = useT();
  const app = useApp();
  const { palette: p } = useTheme();
  const existing = id ? invoicesOf(app.data).find((x) => x.id === id) : undefined;

  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? app.primaryCurrency);
  // Absent on an old invoice means incoming, which is what it always was.
  const [direction, setDirection] = useState<InvoiceDirection>(existing ? invoiceDirection(existing) : 'in');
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
      // Carried only when outgoing, so the exported file matches what saving
      // would store — an incoming invoice has no direction key.
      ...(direction === 'out' ? { direction: 'out' as const } : {}),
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
      setError(t('v.needFields'));
      return;
    }
    const fields = { payee, amount: parsed, currency, direction, due, note, details: cleanInvoiceDetails(details) };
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
    onDone();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteInvoice(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
  };

  const words = wordsFor(direction);

  return (
    <>
      {/* Which way the debt runs. A dropdown, and the first field, because it
          decides what every label below says and which list the invoice lands
          in. The amount stays positive either way; this is the only thing that
          says which way the money moves. */}
      <Field label={t('v.direction')}>
        <ListPicker
          options={DIRECTION_OPTIONS}
          value={direction}
          onChange={(v) => {
            const d = v as InvoiceDirection;
            setDirection(d);
            onDirection?.(d);
          }}
          placeholder={t('v.moneyInOut')}
          searchPlaceholder="Search"
          accessibilityLabel={t('a.invoiceDirection')}
          searchable={false}
        />
      </Field>

      <Field label={words.who} error={errorFor(error, 'name')}>
        <TextField
          value={payee}
          onChangeText={setPayee}
          placeholder={words.whoPlaceholder}
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'name'))}
        />
      </Field>

      <Field label={words.amount} error={errorFor(error, 'amount')}>
        <TextField
          value={amount}
          onChangeText={setAmount}
          money={currency}
          placeholder="0.00"
          invalid={Boolean(errorFor(error, 'amount'))}
        />
      </Field>

      <Field label={t('v.currency')}>
        <ListPicker
          options={currencyOptions()}
          value={currency}
          onChange={(v) => setCurrency(v as CurrencyCode)}
          placeholder={t('v.pickCurrency')}
          searchPlaceholder={t('q.searchCurrencies')}
          accessibilityLabel={t('e.currency')}
        />
      </Field>

      <Field label={t('v.due')} error={errorFor(error, 'date')}>
        <DateField
          value={due}
          onChange={setDue}
          placeholder={t('v.pickDue')}
          accessibilityLabel={t('a.dueDate')}
          invalid={Boolean(errorFor(error, 'date'))}
        />
      </Field>

      <Field label={words.settledLabel}>
        <Choice
          options={[
            { value: 'Owed', label: words.outstanding },
            { value: 'Paid', label: words.settledWord },
          ]}
          value={settled ? 'Paid' : 'Owed'}
          onChange={(v) => setSettled(v === 'Paid')}
        />
      </Field>

      {settled ? (
        <Field label={words.settledOn}>
          <DateField
            value={paidDate}
            onChange={setPaidDate}
            placeholder={words.settledOnPlaceholder}
            accessibilityLabel={words.settledOn}
          />
        </Field>
      ) : null}

      <Field label={t('v.noteOptional')}>
        <TextField value={note} onChangeText={setNote} placeholder={t('v.notePh')} />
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
                  {f.type === 'date' ? (
                    <DateField
                      value={details[f.key] ?? ''}
                      onChange={(v) => setDetail(f.key, v)}
                      placeholder={t('v.pickDate')}
                      accessibilityLabel={f.label}
                    />
                  ) : (
                    <TextField
                      value={details[f.key] ?? ''}
                      onChangeText={(v) => setDetail(f.key, v)}
                      placeholder={f.placeholder}
                      multiline={f.type === 'multiline'}
                    />
                  )}
                </Field>
              ))}
            </FieldGroup>
          ))}
          <Button label={t('v.hideDetails')} variant="ghost" onPress={() => setShowDetails(false)} />
        </>
      ) : (
        <Button label={t('v.addDetails')} variant="ghost" onPress={() => setShowDetails(true)} />
      )}

      <Text style={[s.hint, { color: p.text2 }]}>
        {settled
          ? 'Recorded as settled, so it is kept for the record and no longer chased.'
          : direction === 'in'
            ? 'Left outstanding, so it counts towards what you are owed until you mark it received.'
            : 'Left outstanding, so it counts towards what you owe until you mark it paid.'}
      </Text>

      {error ? <Notice message={error} /> : null}
      {savedPdf ? <Notice tone="good" message="Saved. The PDF is in your downloads." /> : null}
      {savedCsv ? <Notice tone="good" message="Saved. The CSV is in your downloads." /> : null}

      <Button
        label={existing ? 'Save changes' : 'Add invoice'}
        onPress={save}
        disabled={!valid}
        hint={
          valid
            ? undefined
            : !payee.trim()
              ? `Name ${words.who.toLowerCase()}.`
              : !(Number.isFinite(parsed) && parsed > 0)
                ? 'Enter an amount greater than zero.'
                : 'Pick a due date.'
        }
      />
      <Button label={t('v.savePdf')} variant="ghost" onPress={savePdf} disabled={!valid} />
      <Button label={t('v.saveCsv')} variant="ghost" onPress={saveCsv} disabled={!valid} />
      {existing ? <DeleteButton label={t('v.delete')} onConfirm={remove} /> : null}
      <Button label={t('e.cancel')} variant="ghost" onPress={onDone} />
    </>
  );
}

/** The invoice editor as its own sheet — the Budgets screen's "Add" and the rows
    that open an invoice. It is `InvoiceForm` wrapped in the standard sheet. The
    add sheet renders the same form bare, so the two doors share one form. */
export function InvoiceEditor({ id }: { id?: string }) {
  const nav = useNav();
  const app = useApp();
  const existing = id ? invoicesOf(app.data).find((x) => x.id === id) : undefined;
  const [direction, setDirection] = useState<InvoiceDirection>(existing ? invoiceDirection(existing) : 'in');
  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit invoice' : 'Add invoice'}
      subtitle={
        direction === 'in'
          ? 'Money coming to you. Shown beside your planned payments.'
          : 'Money you are paying someone. Shown beside your planned payments.'
      }
    >
      <InvoiceForm id={id} onDone={() => nav.back()} onDirection={setDirection} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
});

/* Allfold — the planned-payment editor.

   A planned payment is money expected to move on a date: rent going out, a
   salary coming in. It is what the cash-flow forecast reads, so it carries the
   currency it is denominated in — a naira rent and a pound rent are two
   payments, never one converted total.

   The amount is entered as a positive number and the Type field decides the
   sign, the same way the transaction editor works: "Expense" means money leaves
   (stored negative), "Income" means it arrives (stored positive). Typing a minus
   sign into the amount field would be a second, easier-to-get-wrong way to say
   the same thing. */

import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Button, CategoryField, Choice, DateField, DeleteButton, Field, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { Text } from '../ui/Text';
import { type } from '../ui/theme';
import { ymd } from '../logic/finance';
import type { CurrencyCode } from '../types';

const FREQUENCIES = ['Weekly', 'Fortnightly', 'Monthly', 'Quarterly', 'Yearly'] as const;

export function PlannedEditor({ id }: { id?: string }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.planned.find((x) => x.id === id) : undefined;

  // The currency a new payment defaults to: the user's primary, so the common
  // case needs no change.
  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [amount, setAmount] = useState(existing ? String(Math.abs(existing.amount)) : '');
  const [kind, setKind] = useState<'Expense' | 'Income'>(
    existing && existing.amount > 0 ? 'Income' : 'Expense',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? app.primaryCurrency);
  const [cat, setCat] = useState(existing?.cat ?? app.data.categories.find((c) => !c.deleted)?.id ?? '');
  const [next, setNext] = useState(existing?.next ?? ymd(app.data.today));
  const [freq, setFreq] = useState<string>(existing?.freq ?? 'Monthly');
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0 && payee.trim().length > 0;
  const signed = kind === 'Expense' ? -parsed : parsed;

  const save = () => {
    if (!valid) {
      setError('Enter a payee and an amount greater than zero.');
      return;
    }
    const fields = { payee, amount: signed, currency, cat, next, freq };
    const result = existing
      ? app.editPlanned(existing.id, fields)
      : app.addPlanned(fields);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deletePlanned(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit planned payment' : 'Add planned payment'}
      subtitle="Money you expect to move. It feeds the cash-flow forecast."
    >
      <Field label="Type">
        <Choice
          options={[
            { value: 'Expense', label: 'Expense' },
            { value: 'Income', label: 'Income' },
          ]}
          value={kind}
          onChange={setKind}
        />
      </Field>

      <Field label="Payee" error={errorFor(error, 'name')}>
        <TextField
          value={payee}
          onChangeText={setPayee}
          placeholder={kind === 'Expense' ? 'e.g. Rent' : 'e.g. Salary'}
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'name'))}
        />
      </Field>

      <Field label="Amount" error={errorFor(error, 'amount')}>
        <TextField
          value={amount}
          onChangeText={setAmount}
          money={currency}
          placeholder="0.00"
          invalid={Boolean(errorFor(error, 'amount'))}
        />
      </Field>

      <Field label="Currency">
        <ListPicker
          options={currencyOptions()}
          value={currency}
          onChange={(v) => setCurrency(v as CurrencyCode)}
          placeholder="Pick a currency"
          searchPlaceholder="Search currencies"
          accessibilityLabel={t('e.currency')}
        />
      </Field>

      <CategoryField categories={app.data.categories} value={cat} onChange={setCat} />

      <Field label="Next due" error={errorFor(error, 'date')}>
        <DateField
          value={next}
          onChange={setNext}
          accessibilityLabel={t('a.nextDue')}
          maxYear={app.data.today.getFullYear() + 30}
          invalid={Boolean(errorFor(error, 'date'))}
        />
      </Field>

      <Field label="Repeats">
        <ListPicker
          options={FREQUENCIES.map((f) => ({ value: f, label: f }))}
          value={freq}
          onChange={(v) => setFreq(v as typeof freq)}
          placeholder="Pick how often"
          searchPlaceholder="Search"
          accessibilityLabel={t('a.repeats')}
        />
      </Field>

      <Text style={[s.hint, { color: p.text2 }]}>
        {kind === 'Expense'
          ? 'Recorded as money leaving, so the forecast subtracts it.'
          : 'Recorded as money arriving, so the forecast adds it.'}
      </Text>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? 'Save changes' : 'Add payment'}
        onPress={save}
        disabled={!valid}
        hint={
          valid
            ? undefined
            : !payee.trim()
              ? 'Name who is paid.'
              : 'Enter an amount greater than zero.'
        }
      />
      {existing ? <DeleteButton label="Delete payment" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
});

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

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useT } from '../ui/useT';
import { Button, CategoryField, Choice, DateField, DeleteButton, Field, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { ymd } from '../logic/finance';
import { PLANNED_FREQS } from '../logic/planned';
import type { CurrencyCode } from '../types';



export function PlannedEditor({ id }: { id?: string }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const existing = id ? app.data.planned.find((x) => x.id === id) : undefined;

  // The currency a new payment defaults to: the user's primary, so the common
  // case needs no change.
  const [payee, setPayee] = useState(existing?.payee ?? '');
  const [amount, setAmount] = useState(existing ? String(Math.abs(existing.amount)) : '');
  const [kind, setKind] = useState<'out' | 'in' | 'transfer'>(
    existing?.kind ?? (existing && existing.amount > 0 ? 'in' : 'out'),
  );
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? app.primaryCurrency);
  const [cat, setCat] = useState(existing?.cat ?? app.data.categories.find((c) => !c.deleted)?.id ?? '');
  const [accountId, setAccountId] = useState(existing?.accountId ?? '');
  const [toAccountId, setToAccountId] = useState(existing?.toAccountId ?? '');
  // A transfer plan may cross currencies: the plan is denominated in the money
  // that leaves, and the arriving side is its own currency, the same shape the
  // transaction transfer editor uses.
  const [toCurrency, setToCurrency] = useState<CurrencyCode>(
    existing?.toAccountId
      ? (app.data.accounts.find((a) => a.id === existing.toAccountId)?.currency ?? existing.currency)
      : (existing?.currency ?? app.primaryCurrency),
  );
  const [next, setNext] = useState(existing?.next ?? ymd(app.data.today));
  const [freq, setFreq] = useState<string>(existing?.freq ?? 'Monthly');
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(amount.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0 && payee.trim().length > 0;
  const signed = kind === 'out' ? -parsed : parsed;
  // An account list filtered to the plan's currency, so a GBP rent cannot be
  // booked against a naira account. A transfer may cross currencies, so it
  // lists every account and the plan takes the source's currency.
  const accountOptions = app.data.accounts
    .filter((a) => a.currency === currency)
    .map((a) => ({ value: a.id, label: a.name }));
  const toOptions = app.data.accounts
    .filter((a) => a.currency === toCurrency && a.id !== accountId)
    .map((a) => ({ value: a.id, label: a.name }));
  const pickFrom = (id: string) => {
    setAccountId(id);
    const picked = app.data.accounts.find((a) => a.id === id);
    if (kind === 'transfer' && picked) setCurrency(picked.currency);
  };

  const save = () => {
    if (!valid) {
      setError('Enter a payee and an amount greater than zero.');
      return;
    }
    const fields = {
      payee,
      amount: signed,
      currency,
      cat: kind === 'transfer' ? '' : cat,
      next,
      freq,
      kind,
      ...(accountId ? { accountId } : {}),
      ...(kind === 'transfer' && toAccountId ? { toAccountId } : {}),
    };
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
    >
      <Field label="Payee" error={errorFor(error, 'name')}>
        <TextField
          value={payee}
          onChangeText={setPayee}
          placeholder={kind === 'out' ? 'e.g. Rent' : kind === 'in' ? 'e.g. Salary' : 'e.g. Savings top-up'}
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

      <Field label="Type">
        <Choice
          options={[
            { value: 'out', label: 'Money out' },
            { value: 'in', label: 'Money in' },
            { value: 'transfer', label: 'Transfer' },
          ]}
          value={kind}
          onChange={(v) => setKind(v as typeof kind)}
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

      {kind === 'transfer' ? (
        <>
          <Field label="From">
            <ListPicker
              options={accountOptions}
              value={accountId}
              onChange={pickFrom}
              placeholder="Pick an account"
              accessibilityLabel="From account"
              searchable={false}
            />
          </Field>
          <Field label="To currency">
            <ListPicker
              options={currencyOptions()}
              value={toCurrency}
              onChange={(v) => {
                setToCurrency(v as CurrencyCode);
                const kept = app.data.accounts.find((a) => a.id === toAccountId);
                if (kept && kept.currency !== v) setToAccountId('');
              }}
              placeholder="Pick a currency"
              searchPlaceholder="Search currencies"
              accessibilityLabel="To currency"
            />
          </Field>
          <Field label="To account">
            <ListPicker
              options={toOptions}
              value={toAccountId}
              onChange={setToAccountId}
              placeholder="Pick an account"
              accessibilityLabel="To account"
              searchable={false}
            />
          </Field>
        </>
      ) : (
        <>
          <Field label={kind === 'out' ? 'Paid from' : 'Paid into'}>
            <ListPicker
              options={accountOptions}
              value={accountId}
              onChange={setAccountId}
              placeholder="Pick an account"
              accessibilityLabel={kind === 'out' ? 'Paid from account' : 'Paid into account'}
              searchable={false}
            />
          </Field>
          <CategoryField categories={app.data.categories} value={cat} onChange={setCat} />
        </>
      )}

      <Field label="Repeats">
        <ListPicker
          options={PLANNED_FREQS.map((f) => ({ value: f, label: f }))}
          value={freq}
          onChange={(v) => setFreq(v)}
          placeholder="Pick how often"
          searchPlaceholder="Search"
          accessibilityLabel={t('a.repeats')}
          searchable={false}
        />
      </Field>

      <Field label="Next due" error={errorFor(error, 'date')}>
        <DateField
          value={next}
          onChange={setNext}
          accessibilityLabel={t('a.nextDue')}
          maxYear={app.data.today.getFullYear() + 30}
          invalid={Boolean(errorFor(error, 'date'))}
        />
      </Field>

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

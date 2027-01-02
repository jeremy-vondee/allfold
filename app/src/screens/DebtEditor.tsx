/* Allfold — the debt editor.

   A debt asks for what it owes, what it costs, and how the user means to get rid
   of it: the amount, the rate and its type, whether interest is added at all and
   how often, what they plan to pay and how often, and the date they want it
   clear by. That is the whole form, in that order, because that is the order the
   questions arise in.

   "Does it gain interest?" is a pair of chips rather than a rate box that may be
   left empty: a zero rate and "no interest" are the same fact, and the form says
   it once. Turning it off hides the rate and the period, so a debt with no
   interest cannot be half-entered.

   A debt is a goal with terms on it (see `logic/debt.ts`), so this sheet saves
   through the same `addGoal`/`editGoal` the savings editor uses — there is no
   second record and no second set of rules. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Button, Choice, DateField, DeleteButton, Field, IconPicker, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { ymd } from '../logic/finance';
import { addYears } from '../logic/mature';
import { DEBT_FREQUENCIES, RATE_TYPES } from '../types';
import type { CurrencyCode, DebtFrequency, RateType } from '../types';

const DEBT_ICONS = ['💳', '🏦', '💸', '🧾', '🚗', '🏠', '🎓', '📉'];
const PERIODS = ['7', '14', '30', '90'];

export function DebtEditor({ id }: { id?: string }) {
  const app = useApp();
  const nav = useNav();
  const existing = id ? (app.data.goals ?? []).find((g) => g.id === id && g.debt) : undefined;
  const terms = existing?.debt;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '💳');
  const [amount, setAmount] = useState(existing ? String(existing.target) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? app.primaryCurrency);
  const [gains, setGains] = useState<'yes' | 'no'>(terms && terms.rate > 0 ? 'yes' : terms ? 'no' : 'yes');
  const [rate, setRate] = useState(terms && terms.rate > 0 ? String(terms.rate) : '');
  const [rateType, setRateType] = useState<RateType>(terms?.rateType ?? 'APR');
  const [everyDays, setEveryDays] = useState(terms?.everyDays ? String(terms.everyDays) : '30');
  // A period that is not one of the chips is a custom one, so the field shows
  // and the chip row says which chip is not it. One control, two shapes.
  const [custom, setCustom] = useState(Boolean(terms?.everyDays) && !PERIODS.includes(String(terms?.everyDays)));
  const [payment, setPayment] = useState(terms?.payment ? String(terms.payment) : '');
  const [frequency, setFrequency] = useState<DebtFrequency>(terms?.frequency ?? 'Monthly');
  // A debt is cleared on some future day, so the field opens a year from today
  // rather than empty: the picker only commits when a wheel turns, and an empty
  // date is the one thing that stops the form saving at all.
  const [due, setDue] = useState(existing?.due ?? addYears(ymd(app.data.today), 1));
  const [error, setError] = useState<string | null>(null);

  const money = (text: string) => {
    const n = Math.abs(Number.parseFloat(text.replace(/[^0-9.]/g, '')));
    return Number.isFinite(n) ? n : 0;
  };
  const parsed = money(amount);
  const rateNum = money(rate);
  const daysNum = Math.round(money(everyDays));
  const valid =
    parsed > 0 &&
    name.trim().length > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(due) &&
    (gains === 'no' || (rateNum > 0 && daysNum > 0));

  const save = () => {
    if (!valid) {
      setError('Give the debt a name, an amount, a date and — if it gains interest — a rate and a period.');
      return;
    }
    const fields = {
      name,
      emoji,
      target: parsed,
      currency,
      due,
      debt: {
        rate: gains === 'yes' ? rateNum : 0,
        rateType,
        everyDays: gains === 'yes' ? daysNum : 0,
        payment: money(payment),
        frequency,
      },
    };
    const result = existing
      ? app.editGoal(existing.id, fields)
      : app.addGoal({ ...fields, created: ymd(app.data.today) });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // A new debt opens on its own page: the curve, the dates and the actions are
    // what the user came for, and landing back on a list would hide them.
    const created = result.data.goals.find((g) => g.debt && g.name === fields.name.trim());
    if (!existing && created) nav.replace({ name: 'debt', id: created.id });
    else nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteGoal(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet onClose={() => nav.back()} title={existing ? 'Edit the debt' : 'Add a debt'}>
      <Field label="Name">
        <TextField value={name} onChangeText={setName} placeholder="e.g. Credit card" autoFocus={!existing} />
      </Field>

      <Field label="Icon">
        <IconPicker value={emoji} onChange={setEmoji} suggested={DEBT_ICONS} />
      </Field>

      <Field label="Amount owed" error={errorFor(error, 'amount')}>
        <TextField value={amount} onChangeText={setAmount} money={currency} placeholder="0.00" />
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

      <Field label="Does it gain interest?">
        <Choice
          options={[
            { value: 'yes', label: 'Yes' },
            { value: 'no', label: 'No' },
          ]}
          value={gains}
          onChange={setGains}
        />
      </Field>

      {gains === 'yes' ? (
        <>
          <Field label="Rate">
            <TextField
              value={rate}
              onChangeText={setRate}
              placeholder="0.0"
              keyboardType="decimal-pad"
              accessibilityLabel="Rate"
            />
          </Field>
          <Field label="Rate type">
            <Choice
              options={RATE_TYPES.map((r) => ({ value: r, label: r }))}
              value={rateType}
              onChange={setRateType}
            />
          </Field>
          <Field label="Interest is added every">
            <View style={s.chips}>
              <Choice
                compact
                options={[
                  ...PERIODS.map((d) => ({ value: d, label: `${d} days` })),
                  { value: 'other', label: 'Other' },
                ]}
                value={custom ? 'other' : everyDays}
                onChange={(v) => {
                  if (v === 'other') setCustom(true);
                  else {
                    setCustom(false);
                    setEveryDays(v);
                  }
                }}
              />
            </View>
            {custom ? (
              <TextField
                value={everyDays}
                onChangeText={setEveryDays}
                placeholder="30"
                keyboardType="number-pad"
                accessibilityLabel="Days between interest additions"
              />
            ) : null}
          </Field>
        </>
      ) : null}

      <Field label="You plan to pay">
        <TextField value={payment} onChangeText={setPayment} money={currency} placeholder="0.00" />
      </Field>
      <Field label="How often">
        <Choice
          options={DEBT_FREQUENCIES.map((f) => ({ value: f, label: f }))}
          value={frequency}
          onChange={setFrequency}
        />
      </Field>

      <Field label="Clear it by">
        <DateField
          value={due}
          onChange={setDue}
          accessibilityLabel="Clear it by"
          minDate={existing?.created ?? ymd(app.data.today)}
          maxYear={app.data.today.getFullYear() + 30}
        />
      </Field>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? 'Save changes' : 'Add debt'}
        onPress={save}
        disabled={!valid}
        hint={valid ? undefined : !name.trim() ? 'Give the debt a name' : parsed <= 0 ? 'Enter an amount' : 'Pick a date'}
      />
      {existing ? <DeleteButton label="Delete the debt" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  chips: { marginBottom: 8 },
});

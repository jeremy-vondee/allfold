/* Allfold — recording a payment against a debt.

   Three fields and two facts. The fields are the money, the day and the account
   it left; the facts are what the interest has come to since the last payment
   and what the balance will be afterwards, both worked out from the same
   arithmetic the debt's page uses, so the sheet cannot promise a different
   figure from the one the page will show a moment later.

   The payment is a transaction in the account, carrying the debt's id (see
   `recordDebtPayment`), so the money leaving and the balance coming down are one
   record rather than two that can drift. */

import { useState } from 'react';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { Button, DateField, Field, ListPicker, Notice, Sheet, TextField } from '../ui/forms';
import { Text } from '../ui/Text';
import { font, type } from '../ui/theme';
import { StyleSheet, View } from 'react-native';
import { ymd } from '../logic/finance';
import { debtOf } from '../logic/debt';
import { fmt } from '../logic/money';
import type { CurrencyCode } from '../types';

export function DebtPaymentSheet({ debtId }: { debtId: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const debt = (app.data.goals ?? []).find((g) => g.id === debtId && g.debt);

  const today = ymd(app.data.today);
  const figures = debt ? debtOf(debt, app.data.transactions, today) : undefined;

  // Only accounts in the debt's currency can pay it: a payment is a real
  // movement, and a cross-currency one would need a rate nobody entered.
  const accounts = debt
    ? app.data.accounts.filter((a) => a.currency === debt.currency)
    : [];
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const [error, setError] = useState<string | null>(null);

  if (!debt || !figures) {
    return (
      <Sheet onClose={() => nav.back()} title="Record a payment">
        <Notice message="This debt is no longer here." />
      </Sheet>
    );
  }

  const money = (text: string) => {
    const n = Math.abs(Number.parseFloat(text.replace(/[^0-9.]/g, '')));
    return Number.isFinite(n) ? n : 0;
  };
  const paid = money(amount);
  const after = Math.max(0, figures.owed - paid);
  const valid = paid > 0 && accountId.length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date);

  const save = () => {
    if (!valid) {
      setError('Enter an amount and pick the account it came from.');
      return;
    }
    const result = app.recordDebtPayment({ debtId: debt.id, accountId, date, amount: paid });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet onClose={() => nav.back()} title="Record a payment" subtitle={debt.name}>
      <Field label="Amount" error={errorFor(error, 'amount')}>
        <TextField value={amount} onChangeText={setAmount} money={debt.currency} placeholder="0.00" autoFocus />
      </Field>

      <Field label="Date">
        <DateField value={date} onChange={setDate} accessibilityLabel="Payment date" maxYear={app.data.today.getFullYear() + 1} />
      </Field>

      <Field label="From">
        <ListPicker
          options={accounts.map((a) => ({ value: a.id, label: a.name }))}
          value={accountId}
          onChange={setAccountId}
          placeholder={accounts.length ? 'Pick an account' : `No ${debt.currency} account yet`}
          searchPlaceholder="Search accounts"
          accessibilityLabel="Paid from"
        />
      </Field>

      <View style={[s.facts, { borderTopColor: p.separator }]}>
        <View style={s.fact}>
          <Text style={[s.factLabel, { color: p.text2 }]}>Interest since you started</Text>
          <Text style={[s.factValue, { color: p.neg }]}>{fmt(figures.interest, debt.currency)}</Text>
        </View>
        <View style={s.fact}>
          <Text style={[s.factLabel, { color: p.text2 }]}>Balance after</Text>
          <Text style={[s.factValue, { color: p.text }]}>{fmt(after, debt.currency as CurrencyCode)}</Text>
        </View>
      </View>

      {error ? <Notice message={error} /> : null}

      <Button label="Save the payment" onPress={save} disabled={!valid} hint={valid ? undefined : 'Enter an amount'} />
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  facts: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 8 },
  fact: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  factLabel: { fontFamily: font.regular, fontSize: type.body },
  factValue: { fontFamily: font.medium, fontSize: type.body },
});

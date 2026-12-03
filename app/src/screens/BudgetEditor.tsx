/* Allfold — the budget editor.

   A budget is one monthly limit against one category. There is no per-budget
   currency: budgets are set and read in the primary currency, which is the money
   the user thinks in, and `setBudget` stores the limit there. Offering a currency
   field would invite a limit in one currency compared against spend in another.

   The category is chosen with the same field every other editor uses, so a budget
   can be set against a subcategory too — "Coffee" as well as "Food & Dining". */

import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { Button, CategoryField, DeleteButton, Field, Notice, Sheet, TextField } from '../ui/forms';
import { Text } from '../ui/Text';
import { type } from '../ui/theme';

export function BudgetEditor({ id }: { id?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  // `id` is the category the budget is set against — a budget has no id of its
  // own beyond that, so the category is what names it.
  const existing = id ? app.data.budgets.find((b) => b.cat === id) : undefined;

  const [cat, setCat] = useState(existing?.cat ?? app.data.categories.find((c) => !c.deleted)?.id ?? '');
  const [limit, setLimit] = useState(existing ? String(existing.limit) : '');
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(limit.replace(/[^0-9.]/g, '')));
  const valid = Number.isFinite(parsed) && parsed > 0;

  const save = () => {
    if (!valid) {
      setError('Enter a limit greater than zero.');
      return;
    }
    const result = app.setBudget(cat, parsed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteBudget(existing.cat);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit budget' : 'Add budget'}
      subtitle={`A monthly limit, in ${app.primaryCurrency}.`}
    >
      <CategoryField categories={app.data.categories} value={cat} onChange={setCat} />

      <Field label={`Monthly limit · ${app.primaryCurrency}`} error={errorFor(error, 'amount') || errorFor(error, 'limit')}>
        <TextField
          value={limit}
          onChangeText={setLimit}
          money={app.primaryCurrency}
          placeholder="0.00"
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'amount') || errorFor(error, 'limit'))}
        />
      </Field>

      <Text style={[s.hint, { color: p.text2 }]}>
        Spending in this category is measured against the limit each month. The bar turns amber
        near it and red past it.
      </Text>

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? 'Save changes' : 'Add budget'}
        onPress={save}
        disabled={!valid}
        hint={valid ? undefined : 'Enter a monthly limit greater than zero.'}
      />
      {existing ? <DeleteButton label="Delete budget" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
});

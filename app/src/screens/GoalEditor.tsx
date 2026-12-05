/* Allfold — the savings-goal editor.

   A goal is an amount to reach by a date. The editor asks for the four things
   that define one — a name, a target, a currency and a date — plus an icon, the
   same shape the wallet and category editors use.

   The date is the point of the feature, so it sits above the note and the sheet
   says plainly what it implies: the monthly figure the app will ask for is
   derived from the target, what is already saved and the time left, and the
   screen shows it. The editor does not ask for a monthly amount — that is a
   figure the app works out, not one the user sets, so asking would be a second
   number that could disagree with the first.

   `created` is stamped here from the data's own "today" and never edited, so the
   missed-month reminder can tell a month that went by unfunded from one the goal
   did not yet exist for. */

import { useState } from 'react';
import { StyleSheet } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Button, DateField, DeleteButton, Field, IconPicker, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { Text } from '../ui/Text';
import { type } from '../ui/theme';
import { goalContributionsOf, goalsOf, parseYmd, ymd } from '../logic/finance';
import { minPerMonth, monthsBetween, savedFor } from '../logic/goals';
import { fmt } from '../logic/money';
import type { CurrencyCode } from '../types';

/** Icons offered first for a goal, before the full catalogue — a savings pot is
    usually a target, a home, a trip or a gift. */
const GOAL_ICONS = ['🎯', '🛟', '🏠', '✈️', '🚗', '💍', '🎓', '💻', '🎁', '🏝️'];

export function GoalEditor({ id }: { id?: string }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? goalsOf(app.data).find((g) => g.id === id) : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '🎯');
  const [target, setTarget] = useState(existing ? String(existing.target) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? app.primaryCurrency);
  const [due, setDue] = useState(existing?.due ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [error, setError] = useState<string | null>(null);

  const parsed = Math.abs(Number.parseFloat(target.replace(/[^0-9.]/g, '')));
  const validTarget = Number.isFinite(parsed) && parsed > 0;
  const valid = validTarget && name.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(due);

  // The monthly figure the app will ask for, previewed as the user types. It is
  // read from the same arithmetic the screen and the reminder use, so the number
  // here and the number there cannot disagree.
  const saved = existing ? savedFor(goalContributionsOf(app.data), existing.id) : 0;
  const preview =
    validTarget && /^\d{4}-\d{2}-\d{2}$/.test(due)
      ? minPerMonth(parsed, saved, monthsBetween(app.data.today, parseYmd(due)))
      : null;

  const save = () => {
    if (!valid) {
      setError('Give the goal a name, a target greater than zero, and a target date.');
      return;
    }
    const fields = {
      name,
      emoji,
      target: parsed,
      currency,
      due,
      note,
    };
    const result = existing
      ? app.editGoal(existing.id, fields)
      : app.addGoal({ ...fields, created: ymd(app.data.today) });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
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
    <Sheet
      onClose={() => nav.back()}
      title={existing ? 'Edit goal' : 'Add goal'}
      subtitle="An amount to save by a date. The app works out what to put in each month."
    >
      <Field label="Name" error={errorFor(error, 'name')}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="e.g. Emergency fund"
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'name'))}
        />
      </Field>

      <Field label="Icon">
        <IconPicker value={emoji} onChange={setEmoji} suggested={GOAL_ICONS} />
      </Field>

      <Field label="Target amount" error={errorFor(error, 'amount')}>
        <TextField
          value={target}
          onChangeText={setTarget}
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

      <Field label="Target date" error={errorFor(error, 'date')}>
        <DateField
          value={due}
          onChange={setDue}
          accessibilityLabel={t('a.targetDate')}
          maxYear={app.data.today.getFullYear() + 30}
          invalid={Boolean(errorFor(error, 'date'))}
        />
      </Field>

      <Field label="Note (optional)">
        <TextField value={note} onChangeText={setNote} placeholder="What is this for?" />
      </Field>

      {preview !== null ? (
        <Text style={[s.hint, { color: p.text2 }]}>
          {preview > 0
            ? `To reach ${fmt(parsed, currency)} by then, add about ${fmt(preview, currency)} a month.`
            : `That target is already met — nothing more to add.`}
        </Text>
      ) : null}

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? 'Save changes' : 'Add goal'}
        onPress={save}
        disabled={!valid}
        hint={
          valid
            ? undefined
            : !name.trim()
              ? 'Give the goal a name.'
              : !validTarget
                ? 'Enter a target amount greater than zero.'
                : 'Pick a target date.'
        }
      />
      {existing ? <DeleteButton label="Delete goal" onConfirm={remove} /> : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  hint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
});

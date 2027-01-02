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
   did not yet exist for.

   **Saving with someone else** is the same goal, so it is asked for here rather
   than in a separate feature: add a person, and the goal becomes shared. Each
   person carries their own monthly amount, and their own pause — a shared goal's
   pause is per person, never the goal's, so this sheet can start or stop one
   person's side and cannot close the goal for anybody.

   There is no invite and no server yet, so the app records what the user tells
   it: adding Ada here is the owner writing down who is saving with them, and
   her paused switch is the owner recording that she has stopped — the same
   manual-entry rule every other record in the app follows. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Button, DateField, DeleteButton, Field, IconPicker, ListPicker, Notice, Sheet, TextField, currencyOptions } from '../ui/forms';
import { Chip } from '../ui/components';
import { Icon } from '../ui/Icon';
import { Text } from '../ui/Text';
import { font, type } from '../ui/theme';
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
  const [meMonthly, setMeMonthly] = useState(
    existing?.shared?.meMonthly ? String(existing.shared.meMonthly) : '',
  );
  const [people, setPeople] = useState<PersonRow[]>(() =>
    (existing?.shared?.people ?? []).map((person) => ({
      id: person.id,
      name: person.name,
      monthly: person.monthly ? String(person.monthly) : '',
      pausedAt: person.pausedAt,
      leftAt: person.leftAt,
    })),
  );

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

  const money = (text: string) => {
    const n = Math.abs(Number.parseFloat(text.replace(/[^0-9.]/g, '')));
    return Number.isFinite(n) ? n : 0;
  };
  const today = ymd(app.data.today);

  const save = () => {
    if (!valid) {
      setError(t('ge.errFull'));
      return;
    }
    // Nobody named means a personal goal, so the key is left out entirely and
    // the record stays the shape it has always been.
    const named = people.filter((row) => row.name.trim().length > 0);
    const fields = {
      name,
      emoji,
      target: parsed,
      currency,
      due,
      note,
      ...(named.length > 0
        ? {
            shared: {
              meMonthly: money(meMonthly) || undefined,
              // An edit carries your pause through: correcting the target must
              // not resume your side. The goal screen owns starting and stopping it.
              mePausedAt: existing?.shared?.mePausedAt,
              people: named.map((row) => ({
                id: row.id,
                name: row.name,
                // Carried through unchanged: this sheet never sets it.
                monthly: money(row.monthly) || undefined,
                pausedAt: row.pausedAt,
                leftAt: row.leftAt,
              })),
            },
          }
        : {}),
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
      title={existing ? t('ge.editGoal') : t('ge.addGoal')}
      subtitle={t('ge.subtitle')}
    >
      <Field label={t('ge.name')} error={errorFor(error, 'name')}>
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

      <Field label={t('ge.targetAmount')} error={errorFor(error, 'amount')}>
        <TextField
          value={target}
          onChangeText={setTarget}
          money={currency}
          placeholder="0.00"
          invalid={Boolean(errorFor(error, 'amount'))}
        />
      </Field>

      <Field label={t('ge.currency')}>
        <ListPicker
          options={currencyOptions()}
          value={currency}
          onChange={(v) => setCurrency(v as CurrencyCode)}
          placeholder={t('ge.pickCurrency')}
          searchPlaceholder={t('ge.searchCurrencies')}
          accessibilityLabel={t('e.currency')}
        />
      </Field>

      <Field label={t('ge.targetDate')} error={errorFor(error, 'date')}>
        <DateField
          value={due}
          onChange={setDue}
          accessibilityLabel={t('a.targetDate')}
          minDate={existing?.created ?? today}
          maxYear={app.data.today.getFullYear() + 30}
          invalid={Boolean(errorFor(error, 'date'))}
        />
      </Field>

      <Field label={t('ge.note')}>
        <TextField value={note} onChangeText={setNote} placeholder={t('ge.notePlaceholder')} />
      </Field>

      <Field label="Saved together with">
        <View style={s.shareBox}>
          <Text style={[s.shareIntro, { color: p.text2 }]}>
            {people.length > 0
              ? 'One goal, two plans. Pausing your side leaves theirs alone.'
              : 'Saving toward this with someone else? Add them and the goal is split between you.'}
          </Text>

          {people.map((row, i) => (
            <View key={row.id ?? `new-${i}`} style={[s.person, { borderTopColor: p.border }]}>
              <View style={s.personHead}>
                {/* A stable label, not the name: the name is in the field right
                    below, and printing it twice read as a duplicate field. */}
                <Text style={[s.personName, { color: p.text2 }]} numberOfLines={1}>
                  Person {i + 1}
                </Text>
                <View style={s.personHeadEnd}>
                  {/* One chip, three states, in the order a person moves
                      through them: saving, then paused, then out. A cycle rather
                      than three controls because the row is one line wide, and
                      the caption underneath always says what the state means —
                      the chip alone would be a riddle. */}
                  <Chip
                    compact
                    label={row.leftAt ? 'Left' : row.pausedAt ? 'Paused' : 'Saving'}
                    on={Boolean(row.pausedAt) || Boolean(row.leftAt)}
                    onPress={() =>
                      setPeople((rows) =>
                        rows.map((r, j) => {
                          if (j !== i) return r;
                          if (r.leftAt) return { ...r, leftAt: undefined, pausedAt: undefined };
                          if (r.pausedAt) return { ...r, pausedAt: undefined, leftAt: today };
                          return { ...r, pausedAt: today };
                        }),
                      )
                    }
                  />
                  <Pressable
                    onPress={() => setPeople((rows) => rows.filter((_, j) => j !== i))}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${row.name || 'this person'}`}
                  >
                    <Icon name="close" size={15} color={p.text3} />
                  </Pressable>
                </View>
              </View>
              <TextField
                value={row.name}
                onChangeText={(v) =>
                  setPeople((rows) => rows.map((r, j) => (j === i ? { ...r, name: v } : r)))
                }
                placeholder="Name"
                accessibilityLabel={`Name of person ${i + 1}`}
              />
              {/* Their monthly amount is theirs: it is not asked for here, and
                  nothing in this app can set it. It shows on the goal's card
                  once they have said what it is. */}
              <Text style={[s.caption, { color: p.text3 }]}>
                {row.leftAt
                  ? 'Left the goal — their money stays counted'
                  : row.monthly
                    ? `${fmt(Number.parseFloat(row.monthly) || 0, currency)} a month — set by them`
                    : 'They set their own monthly amount'}
              </Text>
            </View>
          ))}

          <Button
            label={people.length > 0 ? 'Add another person' : 'Add a person'}
            variant="ghost"
            onPress={() => setPeople((rows) => [...rows, { name: '', monthly: '' }])}
          />

          {people.length > 0 ? (
            <Text style={[s.shareIntro, { color: p.text2 }]}>
              Both of you can add money. Only you can change the target.
            </Text>
          ) : null}

          {people.length > 0 ? (
            <>
              <Text style={[s.caption, { color: p.text3 }]}>Your monthly amount</Text>
              <TextField
                value={meMonthly}
                onChangeText={setMeMonthly}
                money={currency}
                placeholder="0.00"
                accessibilityLabel="Your monthly amount"
              />
            </>
          ) : null}
        </View>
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
        label={existing ? t('ge.saveChanges') : t('ge.addGoal')}
        onPress={save}
        disabled={!valid}
        hint={
          valid
            ? undefined
            : !name.trim()
              ? t('ge.errName')
              : !validTarget
                ? t('ge.errAmount2')
                : t('ge.errDate')
        }
      />
      {existing ? <DeleteButton label={t('ge.deleteGoal')} onConfirm={remove} /> : null}
      <Button label={t('gl.cancel')} variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

/** One person as this sheet holds them: the id is kept so their top-ups keep
    pointing at them, and `pausedAt` is the day they stopped (absent while they
    are saving). */
interface PersonRow {
  id?: string;
  name: string;
  monthly: string;
  pausedAt?: string;
  leftAt?: string;
}

const s = StyleSheet.create({
  hint: { fontSize: type.tiny, marginTop: 8, lineHeight: 16 },
  shareBox: { gap: 16 },
  shareIntro: { fontSize: type.tiny, lineHeight: 16 },
  person: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 16, gap: 8 },
  personHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  personHeadEnd: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  personName: { fontSize: type.label, fontFamily: font.bold, flex: 1 },
  caption: { fontSize: type.tiny, marginBottom: -4 },
});

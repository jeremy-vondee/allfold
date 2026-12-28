/* Allfold — Invoices.

   What you are owed and what you owe, each in its own currency, each kept apart.
   They were the fourth and fifth sections of the Budgets tab; they are one page
   of their own now, reached from More.

   Two rules travel with the sections they came from:

   - The two are never netted into one figure. A debt you owe does not cancel a
     debt owed to you, and hiding one behind the other is how a bill gets
     forgotten.
   - A currency card is a filter as well as a figure: tapping "OWED TO YOU · GBP"
     shows only the pound debts, and the choice is held per section, so
     filtering what you are owed never hides a bill you owe. */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Avatar, CappedList, Card, Figure, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { daysUntil, invoicesOwed, invoicesPayable, invoicesSettled, invoicesSettledIn, isOverdue, owedCurrencies, owedTotal } from '../logic/finance';
import { figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

/* Both lists are capped: an invoice history grows without bound, and a bare
   `.map` would mount every row in one commit. Settled groups start lower — they
   are history the user scrolls to, not the answer they opened the screen for. */
const LIST_ROWS = 20;
const SETTLED_ROWS = 10;

/** The way back to every currency while a card is filtering. It is the action
    and nothing else — no sentence explaining the shorter list, because the
    highlighted card above it already says which one is on. */
function ShowAll({ code, what, onClear }: { code: string | null; what: string; onClear: () => void }) {
  const { palette: p } = useTheme();
  if (!code) return null;
  return (
    <View style={s.filterRow}>
      <Pressable
        onPress={onClear}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={`Show every currency ${what}`}
      >
        <Text style={[s.filterClear, { color: p.accent }]}>Show all</Text>
      </Pressable>
    </View>
  );
}

export function InvoicesScreen() {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const owed = invoicesOwed(data);
  const settled = invoicesSettled(data);
  const owedIn = owedCurrencies(data, owed);
  const payable = invoicesPayable(data);
  const payableSettled = invoicesSettledIn(data, 'out');
  const payableIn = owedCurrencies(data, payable);

  const [owedOnly, setOwedOnly] = useState<string | null>(null);
  const [payableOnly, setPayableOnly] = useState<string | null>(null);
  // Derived, so there is no stale state to clear: a code whose last invoice
  // settled or was deleted stops filtering instead of emptying a list for a
  // currency that is no longer there.
  const owedFilter = owedOnly && owedIn.includes(owedOnly) ? owedOnly : null;
  const payableFilter = payableOnly && payableIn.includes(payableOnly) ? payableOnly : null;
  const owedShown = owedFilter ? owed.filter((i) => i.currency === owedFilter) : owed;
  const owedSettledShown = owedFilter ? settled.filter((i) => i.currency === owedFilter) : settled;
  const payableShown = payableFilter ? payable.filter((i) => i.currency === payableFilter) : payable;
  const payableSettledShown = payableFilter ? payableSettled.filter((i) => i.currency === payableFilter) : payableSettled;

  return (
    <PullToRefresh
      onRefresh={app.refreshAll}
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
    >
      <SectionHead
        title={t('b.owed')}
        action={t('b.add')}
        onAction={() => nav.push({ name: 'editInvoice', id: 'new' })}
      />
      {/* One total per currency, never one converted figure: what is owed in
          pounds and what is owed in naira are two answers. */}
      {owedIn.length > 0 ? (
        <View style={s.owedStrip}>
          {owedIn.map((code) => {
            const forCode = owed.filter((i) => i.currency === code);
            const overdue = forCode.filter((i) => isOverdue(i, data.today)).length;
            const on = owedFilter === code;
            return (
              <Pressable
                key={code}
                onPress={() => setOwedOnly(on ? null : code)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                /* The name stays put and `selected` carries the state: a toggle
                   whose accessible name changes on every tap is read twice and
                   collides with the "Show all" link above the list. */
                accessibilityLabel={`Show only what is owed to you in ${code}`}
                style={[s.owedPill, { backgroundColor: p.surface2, borderColor: on ? p.accent : 'transparent' }]}
              >
                <Text style={[s.owedLabel, { color: on ? p.accent : p.text2 }]}>Owed to you · {code}</Text>
                <Figure text={figure(owedTotal(forCode), code, ROW_ROOM)} style={[s.owedValue, { color: p.pos }]} numberOfLines={1} />
                {overdue > 0 ? (
                  <Text style={[s.owedLabel, { color: p.neg }]}>
                    {overdue} overdue
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Card>
        {owedShown.length === 0 && owedSettledShown.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            {owedFilter
              ? `Nothing owed to you in ${owedFilter} right now.`
              : 'Nothing owed to you right now. Add an invoice to keep track of who owes you and when it is due.'}
          </Text>
        ) : (
          <>
            <ShowAll code={owedFilter} onClear={() => setOwedOnly(null)} what="owed to you" />
            <CappedList
              items={owedShown}
              initial={LIST_ROWS}
              moreLabel="invoice"
              render={(inv, i) => {
                const late = isOverdue(inv, data.today);
                const days = daysUntil(inv.due, data.today);
                return (
                  <Row
                    key={inv.id}
                    last={i === owedShown.length - 1 && owedSettledShown.length === 0}
                    onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                    avatar={<Avatar label={late ? '⚠️' : '🧾'} />}
                    title={inv.payee}
                    subtitle={
                      late
                        ? `Overdue · due ${inv.due}`
                        : days === 0
                          ? `Due today · ${inv.due}`
                          : `Due in ${days} ${days === 1 ? 'day' : 'days'} · ${inv.due}`
                    }
                    amount={
                      <Figure
                        text={figure(inv.amount, inv.currency, ROW_ROOM)}
                        style={{ fontFamily: font.bold, fontSize: type.body, color: late ? p.neg : p.pos }}
                      />
                    }
                  />
                );
              }}
            />
            {owedSettledShown.length > 0 ? (
              <Text style={[s.settledHead, { color: p.text2 }]}>
                {t('b.settled')}
              </Text>
            ) : null}
            <CappedList
              items={owedSettledShown}
              initial={SETTLED_ROWS}
              moreLabel="invoice"
              render={(inv, i) => (
                <Row
                  key={inv.id}
                  last={i === owedSettledShown.length - 1}
                  onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                  avatar={<Avatar label="✅" />}
                  title={inv.payee}
                  subtitle={`Paid ${inv.paid} · due ${inv.due}`}
                  amount={
                    <Figure
                      text={figure(inv.amount, inv.currency, ROW_ROOM)}
                      style={{ fontFamily: font.bold, fontSize: type.body, color: p.pos }}
                    />
                  }
                />
              )}
            />
          </>
        )}
        <Button
          label={t('b.addInvoice')}
          variant="ghost"
          onPress={() => nav.push({ name: 'editInvoice', id: 'new' })}
        />
      </Card>

      <SectionHead title={t('b.youOwe')} />
      {/* The mirror of "owed to you": a one-off bill, in its own currencies and
          never netted against what you are owed. Kept as its own section so a
          bill you must pay is not buried under the debts coming to you. */}
      {payableIn.length > 0 ? (
        <View style={s.owedStrip}>
          {payableIn.map((code) => {
            const forCode = payable.filter((i) => i.currency === code);
            const overdue = forCode.filter((i) => isOverdue(i, data.today)).length;
            const on = payableFilter === code;
            return (
              <Pressable
                key={code}
                onPress={() => setPayableOnly(on ? null : code)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Show only what you owe in ${code}`}
                style={[s.owedPill, { backgroundColor: p.surface2, borderColor: on ? p.accent : 'transparent' }]}
              >
                <Text style={[s.owedLabel, { color: on ? p.accent : p.text2 }]}>You owe · {code}</Text>
                <Figure text={figure(owedTotal(forCode), code, ROW_ROOM)} style={[s.owedValue, { color: p.neg }]} numberOfLines={1} />
                {overdue > 0 ? (
                  <Text style={[s.owedLabel, { color: p.neg }]}>
                    {overdue} overdue
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Card>
        {payableShown.length === 0 && payableSettledShown.length === 0 ? (
          <Text style={{ color: p.text2, fontSize: type.label }}>
            {payableFilter
              ? `Nothing to pay in ${payableFilter} right now.`
              : 'Nothing to pay right now. Add an invoice and set it to money out to keep track of a bill you owe someone.'}
          </Text>
        ) : (
          <>
            <ShowAll code={payableFilter} onClear={() => setPayableOnly(null)} what="you owe" />
            <CappedList
              items={payableShown}
              initial={LIST_ROWS}
              moreLabel="bill"
              render={(inv, i) => {
                const late = isOverdue(inv, data.today);
                const days = daysUntil(inv.due, data.today);
                return (
                  <Row
                    key={inv.id}
                    last={i === payableShown.length - 1 && payableSettledShown.length === 0}
                    onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                    avatar={<Avatar label={late ? '⚠️' : '🧾'} />}
                    title={inv.payee}
                    subtitle={
                      late
                        ? `Overdue · due ${inv.due}`
                        : days === 0
                          ? `Due today · ${inv.due}`
                          : `Due in ${days} ${days === 1 ? 'day' : 'days'} · ${inv.due}`
                    }
                    amount={
                      <Figure
                        text={figure(inv.amount, inv.currency, ROW_ROOM)}
                        style={{ fontFamily: font.bold, fontSize: type.body, color: late ? p.neg : p.text }}
                      />
                    }
                  />
                );
              }}
            />
            {payableSettledShown.length > 0 ? (
              <Text style={[s.settledHead, { color: p.text2 }]}>
                {t('b.settled')}
              </Text>
            ) : null}
            <CappedList
              items={payableSettledShown}
              initial={SETTLED_ROWS}
              moreLabel="settled bill"
              render={(inv, i) => (
                <Row
                  key={inv.id}
                  last={i === payableSettledShown.length - 1}
                  onPress={() => nav.push({ name: 'editInvoice', id: inv.id })}
                  avatar={<Avatar label="✅" />}
                  title={inv.payee}
                  subtitle={`Paid ${inv.paid} · due ${inv.due}`}
                  amount={
                    <Figure
                      text={figure(inv.amount, inv.currency, ROW_ROOM)}
                      style={{ fontFamily: font.bold, fontSize: type.body, color: p.text2 }}
                    />
                  }
                />
              )}
            />
          </>
        )}
        <Button
          label={t('b.addBill')}
          variant="ghost"
          onPress={() => nav.push({ name: 'editInvoice', id: 'new' })}
        />
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 160 },
  owedStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginBottom: 16 },
  /* The border is always there, transparent until selected, so tapping a card
     does not resize the row. */
  owedPill: { flexGrow: 1, flexBasis: 120, borderRadius: metric.radius, paddingHorizontal: 16, paddingVertical: 16, gap: 2, borderWidth: 1.5 },
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginBottom: 8 },
  filterClear: { fontSize: type.tiny, fontFamily: font.bold },
  owedLabel: { fontSize: type.small, fontFamily: font.bold },
  owedValue: { fontSize: type.body, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  settledHead: { fontSize: type.small, fontFamily: font.bold, marginTop: 16, marginBottom: 16 },
});

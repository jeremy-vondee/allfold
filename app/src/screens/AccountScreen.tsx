/* Allfold — one account, opened.

   Balance, the converted equivalent when the account is not in the display
   currency, any holdings it contains, and its transactions. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, moneyInk, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Empty, Figure, MaybeHidden, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { AmountText } from './WalletsScreen';
import { Rail } from '../ui/Rail';
import { RailGroup } from '../ui/SpendBars';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { categoryById, categoryName, countedHoldings, groupByDay, holdingCost, holdingPrice, holdingValue, holdingsOf, pctChange, splitClosedHoldings, transferCounterpart, transferLeg, transfersOf } from '../logic/finance';
import { prettyDay } from '../logic/budgetPause';
import { qtyText } from '../logic/orderSize';
import { sentenceCase } from '../logic/text';
import { typeLabel, holdingLabel } from '../logic/instrumentFields';
import { TYPE_ICONS } from './Editors';
import { conv, figure, ROW_ROOM, HERO_ROOM, signFmt } from '../logic/money';
import { Text } from '../ui/Text';

export function AccountScreen({ id }: { id: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const account = data.accounts.find((a) => a.id === id);
  if (!account) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That account no longer exists.</Text>
      </View>
    );
  }

  const tx = data.transactions.filter((t) => t.accountId === id);
  const transfers = transfersOf(data, id);
  const holdings = holdingsOf(data, id);
  // A redeemed or rolled-over term has paid out, so it is shown apart and without
  // a value: counting it with the live positions would show the money twice.
  const { live: liveHoldings, closed: closedHoldings } = splitClosedHoldings(holdings);
  // The hero counts only the holdings that are in the totals: a position the
  // user excluded is still listed below, but it does not move the account's
  // worth, so this screen cannot disagree with the wallet and Invest tabs.
  const counted = countedHoldings(data).filter((h) => h.accountId === id);
  // Live quotes when the feed is on, the stored price otherwise. A holding may
  // be priced in a currency other than the account's — a USD stock held from a
  // GBP account — so each is converted into the account's currency before it is
  // added. Without that a dollar figure would be summed into a sterling total at
  // par, and the hero would be a number of no currency at all.
  const priceOfHolding = (h: (typeof holdings)[number]) => holdingPrice(data, h).price;
  const portfolio = counted.reduce(
    (sum, h) => sum + conv(holdingValue(h, priceOfHolding(h)), h.currency, account.currency, data.rates.gbpPerUnit),
    0,
  );
  const cost = counted.reduce(
    (sum, h) => sum + conv(holdingCost(h), h.currency, account.currency, data.rates.gbpPerUnit),
    0,
  );
  const showConv = account.currency !== app.displayCurrency;

  // An account's stored balance is its **uninvested cash**, not what it is worth.
  // On an account that holds positions the two are different numbers, and calling
  // the cash figure "balance" made a funded account look nearly empty — the
  // sterling account held £411.40 of cash and £12,659 of stock, and the screen
  // showed the £411.40 as if that were the account. So the hero leads with the
  // total when there are holdings, and names the cash and the portfolio beneath
  // it. With no holdings the total *is* the cash, and the plain balance reads
  // better than a breakdown of one.
  const hasPositions = holdings.length > 0;
  const total = account.balance + portfolio;

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Card>
        <View style={s.headRow}>
          <Text style={[s.label, { color: p.text2 }]}>{sentenceCase(hasPositions ? 'TOTAL VALUE' : 'BALANCE')}</Text>
          <Pressable onPress={() => nav.push({ name: 'editAccount', id: account.id })} hitSlop={8}>
            <Text style={{ color: p.accent, fontSize: type.label, fontFamily: font.bold }}>Edit</Text>
          </Pressable>
        </View>
        <Figure
          text={figure(hasPositions ? total : account.balance, account.currency, HERO_ROOM)}
          style={[s.big, { color: p.text }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        />
        {showConv ? (
          <MaybeHidden><Text style={[s.conv, { color: p.text2 }]}>
            ≈ {figure(conv(hasPositions ? total : account.balance, account.currency, app.displayCurrency, data.rates.gbpPerUnit), app.displayCurrency, ROW_ROOM)} in {app.displayCurrency}
          </Text></MaybeHidden>
        ) : null}
        {hasPositions ? (
          <MaybeHidden>
            <Text style={[s.portfolio, { color: p.text2 }]}>
              {figure(account.balance, account.currency, ROW_ROOM)} cash ·{' '}
              {figure(portfolio, account.currency, ROW_ROOM)} invested{' '}
              <Text style={{ color: p.pos }}>
                ({pctChange(portfolio, cost) >= 0 ? '+' : ''}{pctChange(portfolio, cost).toFixed(1)}%)
              </Text>
            </Text>
          </MaybeHidden>
        ) : null}
      </Card>

      {/* Holdings live only in an investment account, and the section shows even
          when empty so the first one can be added. */}
      {account.type === 'Investment' ? (
        <>
          <SectionHead
            title="HOLDINGS"
            action="+ Add"
            onAction={() => nav.push({ name: 'editHolding', id: `new:${account.id}` })}
          />
          <Card>
            {liveHoldings.length === 0 ? (
              <Text style={[s.hint, { color: p.text2 }]}>No holdings yet.</Text>
            ) : (
              <CappedList
                items={liveHoldings}
                moreLabel="holding"
                render={(h) => {
                  const value = holdingValue(h, holdingPrice(data, h).price);
                  const c = holdingCost(h);
                  const gain = value - c;
                  return (
                    <Row
                      key={h.id}
                      last={false}
                      onPress={() => nav.push({ name: 'holding', id: h.id })}
                      avatar={<Avatar label={TYPE_ICONS[h.type]} />}
                      title={holdingLabel(h) === h.name ? h.name : `${holdingLabel(h)} · ${h.name}`}
                      subtitle={`${qtyText(h.qty)} @ ${figure(h.avg, h.currency, ROW_ROOM)} · ${typeLabel(h.type)}`}
                      amount={<AmountText text={figure(value, h.currency, ROW_ROOM)} />}
                      amountSub={
                        <MaybeHidden><Text style={{ fontSize: type.tiny, color: gain >= 0 ? p.pos : p.neg, marginTop: 2 }}>
                          {gain >= 0 ? '+' : ''}
                          {figure(gain, h.currency, ROW_ROOM)} ({pctChange(value, c).toFixed(1)}%)
                        </Text></MaybeHidden>
                      }
                      right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
                    />
                  );
                }}
              />
            )}
            {/* A buy or a sell, from the account it is booked in. It moves the
                cash above as well as the position, which is why it belongs next
                to the holdings rather than on a separate screen. */}
            <Row
              last
              onPress={() => nav.push({ name: 'editTrade', id: `new:${account.id}` })}
              avatar={<Avatar label="↔️" />}
              title="Record a trade"
              subtitle="Buy or sell — cash and position move together"
              right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
            />
          </Card>
          {closedHoldings.length > 0 ? (
            <>
              <SectionHead title="MATURED" />
              <Card>
                {closedHoldings.map((h) => (
                  <Row
                    key={h.id}
                    last={h.id === closedHoldings[closedHoldings.length - 1].id}
                    onPress={() => nav.push({ name: 'holding', id: h.id })}
                    avatar={<Avatar label="✅" />}
                    title={h.name}
                    subtitle={
                      h.term?.redeemed
                        ? `${h.term.redeemed < h.term.maturity ? 'Withdrawn' : 'Redeemed'} ${h.term.redeemed}`
                        : 'Rolled into a new term'
                    }
                    // No amount: the money is already counted, as cash in this
                    // account or as the successor term. A figure here would be a
                    // second copy of it.
                    amount={<Text style={{ fontSize: type.tiny, color: p.text3 }}>Closed</Text>}
                    right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
                  />
                ))}
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      <SectionHead
        title="TRANSFERS"
        action="+ Move"
        onAction={() => nav.push({ name: 'editTransfer', id: `new:${account.id}` })}
      />
      <Card>
        {transfers.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>No transfers in or out yet.</Text>
        ) : (
          <Rail>
          <CappedList
            items={transfers}
            moreLabel="transfer"
            render={(t, i) => {
              const leg = transferLeg(data, t, account.id);
              const other = transferCounterpart(data, t, account.id);
              return (
                <Row
                  key={t.id}
                  rail={{
                    color: leg.outgoing ? p.neg : p.pos,
                    line: p.border,
                    last: i === transfers.length - 1,
                  }}
                  last={i === transfers.length - 1}
                  onPress={() => nav.push({ name: 'editTransfer', id: t.id })}
                  avatar={<Avatar label={leg.outgoing ? '↗️' : '↙️'} />}
                  title={leg.outgoing ? `To ${other.name}` : `From ${other.name}`}
                  subtitle={`Transfer · ${t.date}`}
                  amount={
                    <Figure text={figure(leg.amount, leg.currency, ROW_ROOM)}
                      numberOfLines={1}
                      style={{
                        fontSize: type.body,
                        fontFamily: font.bold,
                        color: leg.outgoing ? p.neg : p.pos,
                        fontVariant: ['tabular-nums'],
                      }}
                     />
                  }
                  right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
                />
              );
            }}
          />
          </Rail>
        )}
      </Card>

      <SectionHead
        title="TRANSACTIONS"
        action="+ Add"
        onAction={() => nav.push({ name: 'editTransaction', id: `new:${account.id}` })}
      />
      <Card>
        {tx.length === 0 ? (
          <Empty
            title="No transactions yet"
            hint="Nothing has moved in this account. Add the first one and the balance follows it."
            action="Add a transaction"
            onAction={() => nav.push({ name: 'editTransaction', id: `new:${account.id}` })}
          />
        ) : (
          <CappedList
            items={groupByDay(tx, (t) => t.amount)}
            initial={10}
            step={10}
            moreLabel="day"
            render={(g) => (
              <RailGroup
                key={g.day}
                day
                square={false}
                name={prettyDay(g.day).toUpperCase()}
                color={p.text3}
                total={signFmt(g.net, account.currency)}
                totalInk={moneyInk(g.net, p)}
                payments={g.items.map((t) => ({
                  id: t.id,
                  title: t.payee,
                  sub: categoryName(data, t.cat),
                  amount: signFmt(t.amount, account.currency),
                  ink: moneyInk(t.amount, p),
                  icon: categoryById(data, t.cat).emoji,
                }))}
                onPressPayment={(id) => nav.push({ name: 'editTransaction', id })}
              />
            )}
          />
        )}
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 160 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  label: { fontSize: type.label, fontFamily: font.bold, letterSpacing: 0.2 },
  big: { fontSize: type.big, fontFamily: font.bold, letterSpacing: -0.8, marginTop: 16 },
  conv: { fontSize: type.label, marginTop: 16 },
  portfolio: { fontSize: type.label, marginTop: 8 },
  hint: { fontSize: type.label },
  chev: { fontSize: 18 },
});

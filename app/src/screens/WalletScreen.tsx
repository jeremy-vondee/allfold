/* Allfold — a wallet, opened.

   Ported from the prototype's screenWallet. A wallet reports in one currency:
   for a plain wallet that is the only currency it holds, so everything in it
   adds up exactly — the hero, the accounts and the donut, nothing converted. An
   investment wallet is the carve-out: it may hold accounts in several currencies,
   so each account is shown in its own currency and the hero and donut convert
   them into the wallet's reporting one. */

import { StyleSheet, View } from 'react-native';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import {
  Avatar, CappedList, Card, Hero, HeroAmount, HeroLabel, MaybeHidden, Row, SectionHead, Toggle,
} from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { AmountText } from './WalletsScreen';
import { Donut, Legend, CHART_COLORS, type Part } from '../ui/charts';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { accountValues, walletAllocationByType, walletHasPie, walletValue, walletValueByCurrency } from '../logic/finance';
import { conv, figure, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

/** Instrument-type colours for a wallet's investment pie, matching the Invest
    screen so a type is the same colour wherever it appears. */
const INVEST_TYPE_COLORS: Record<string, string> = {
  Stock: '#2f6bff', ETF: '#00c805', 'Mutual fund': '#7b5cff',
  'Money market': '#00b8d9', Crypto: '#f5a524', Bond: '#e5484d',
};

export function WalletScreen({ id }: { id: string }) {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const wallet = data.wallets.find((w) => w.id === id);

  if (!wallet) {
    return (
      <View style={[s.wrap, { backgroundColor: p.bg }]}>
        <Text style={{ color: p.text2 }}>That wallet no longer exists.</Text>
      </View>
    );
  }

  const cur = wallet.currency;
  const list = data.accounts.filter((a) => a.walletId === id);
  // Whether this investment wallet is run as a pie. A wallet with holdings but
  // no target weights has no pie, and nothing pie-related is shown for it.
  const hasPie = walletHasPie(data, id);
  // The currencies the wallet's accounts are actually in. A plain wallet holds
  // exactly one (its own); an investment wallet may hold several, and then the
  // heading names them rather than claiming a currency some accounts are not in.
  const heldCurrencies = [...new Set(list.map((a) => a.currency))];
  // Every account's worth, grouped once. Reading `accountValue` per row rebuilt
  // the counted-holdings set on each call (O(accounts x holdings)), which froze
  // this screen for seconds on a large ledger even though it paints few nodes.
  const worth = accountValues(data);

  // The donut, and the figure above it, must describe the same money — and that
  // money is `walletValue`, the same figure the Wallets tab shows for this
  // wallet. An investment wallet's slices are its holdings by instrument type
  // (with a slice for any uninvested cash). A plain wallet's slices are its
  // accounts, but each is what the account is *worth* — cash plus holdings — not
  // its balance: a plain wallet may still hold an Investment account, and a
  // balance-only slice would leave the arcs short of the hero by the whole
  // portfolio inside it. Everything is valued in the wallet's own currency, so a
  // USD stock in a GBP wallet contributes its sterling value.
  //
  // The old code drew every holding in the app, converted to the *display*
  // currency — a different number of a different currency than the hero, in a
  // wallet that declares exactly one.
  const parts: Part[] = wallet.investment
    ? walletAllocationByType(data, id).map((a) => ({
        ...a,
        color: INVEST_TYPE_COLORS[a.name] ?? (a.name === 'Cash' ? '#12a150' : '#98a2b3'),
      }))
    : list.filter((a) => !a.excluded).map((a, i) => ({
        name: a.name,
        value: Math.abs(worth.get(a.id) ?? 0),
        color: CHART_COLORS[i % CHART_COLORS.length],
      }));
  const total = walletValue(data, wallet);
  // What the wallet holds, per currency. When there is more than one, the hero
  // leads with these lines rather than a single converted sum: each is a real
  // figure in the currency it is actually held in.
  const byCurrency = walletValueByCurrency(data, id);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>
          {heldCurrencies.length > 1
            ? `${wallet.name.toUpperCase()} · HELD IN ${heldCurrencies.join(' AND ')}`
            : `${wallet.name.toUpperCase()} · ${cur}`}
        </HeroLabel>
        {/* The wallet's value leads, in the currency it reports in — the same
            figure the Wallets tab shows for this wallet, so the row and the
            screen cannot disagree. On a multi-currency wallet that figure is a
            conversion, so it carries a "≈"; the per-currency lines below are the
            exact balances it was built from. The old hero led with the first
            per-currency line, so the big number read as "the value" while the
            wallet's real total sat in a small line beneath it. */}
        <HeroAmount
          text={byCurrency.length > 1 ? `≈ ${figure(total, cur, HERO_ROOM)}` : figure(total, cur, HERO_ROOM)}
        />
        {byCurrency.length > 1 ? (
          <View style={s.heroLines}>
            {byCurrency.map((l) => (
              <View key={l.currency} style={s.heroLine}>
                <Text style={s.heroLineCur}>{l.currency}</Text>
                <Text style={s.heroLineAmt}>{figure(l.total, l.currency, HERO_ROOM)}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={s.note}>{wallet.note}</Text>
      </Hero>

      <SectionHead
        title="THIS WALLET"
        action="Edit"
        onAction={() => nav.push({ name: 'editWallet', id: wallet.id })}
      />

      <Card>
        <View style={s.donutWrap}>
          <Donut
            parts={parts}
            centerValue={figure(total, cur, HERO_ROOM)}
            centerLabel={byCurrency.length > 1 ? `≈ ${cur} total` : 'total'}
          />
          <Legend parts={parts} />
        </View>
      </Card>

      <SectionHead title={heldCurrencies.length > 1 ? `ACCOUNTS IN ${heldCurrencies.join(', ')}` : `ACCOUNTS IN ${cur}`} />
      <Card>
        {list.length === 0 ? (
          <Text style={[s.hint, { color: p.text2 }]}>No {cur} accounts in this wallet.</Text>
        ) : (
          <CappedList
            items={list}
            moreLabel="account"
            render={(a, i) => {
            // Each account is shown in its OWN currency, and at what it is
            // *worth* — cash plus holdings — not at its stored balance, which is
            // only the uninvested cash. The two differ on any account holding a
            // position: the demo's Stocks & Shares account has £411.40 of cash
            // and £29,700-odd of stock, and showing the balance alone made it
            // look almost empty while its own screen showed the full figure.
            // `accountValue` is the one definition both read, so the row and the
            // account screen cannot disagree.
            const acctWorth = worth.get(a.id) ?? 0;
            return (
            <Row
              key={a.id}
              last={i === list.length - 1 && !hasPie}
              onPress={() => nav.push({ name: 'account', id: a.id })}
              avatar={<Avatar label={a.emoji} />}
              title={a.name}
              subtitle={`${a.type} · ${a.currency}`}
              amount={<AmountText text={figure(acctWorth, a.currency, ROW_ROOM)} dim={a.excluded} />}
              amountSub={
                a.currency !== cur ? (
                  <MaybeHidden><Text style={[s.conv, { color: p.text2 }]}>
                    ≈ {figure(conv(acctWorth, a.currency, cur, data.rates.gbpPerUnit), cur, ROW_ROOM)}
                  </Text></MaybeHidden>
                ) : undefined
              }
              right={
                <View style={s.rowRight}>
                  <Toggle
                    on={!a.excluded}
                    onPress={() => app.updateAccount(a.id, { excluded: !a.excluded })}
                    accessibilityLabel={`Include ${a.name} in totals`}
                  />
                  <Text style={[s.chev, { color: p.text3 }]}>›</Text>
                </View>
              }
            />
            );
            }}
          />
        )}
        {/* A wallet run as a pie gets the door to its target mix. A wallet with
            no pie — holdings added directly, or none yet — shows nothing here:
            the pie feature simply does not apply, and a row that opened an empty
            pie screen would be a dead end. The Invest tab is where a pie is
            started, so this stays a way in, not a way to create one. */}
        {hasPie ? (
          <Row
            onPress={() => nav.push({ name: 'pie', id: wallet.id })}
            avatar={<Avatar label="⚖️" />}
            title="Open as a pie"
            subtitle="Target mix, drift and the moves to get back on target"
            accessibilityLabel={t('a.openAsPie')}
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
          />
        ) : null}
        <Row
          last
          onPress={() => nav.push({ name: 'editAccount', id: `new:${wallet.id}` })}
          avatar={<Avatar label="＋" />}
          title="Add an account"
          subtitle={`A place money sits, in one currency`}
          right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
        />
      </Card>
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 96 },
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  note: { color: 'rgba(255,255,255,.75)', fontSize: type.label, marginTop: 4 },
  /** The per-currency lines on a multi-currency hero. Left-aligned and stacked,
      so each currency reads as its own balance rather than a running total. */
  heroLines: { marginTop: 6, gap: 2 },
  heroLine: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  heroLineCur: {
    color: 'rgba(255,255,255,.8)',
    fontSize: type.label,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  heroLineAmt: { color: '#fff', fontSize: type.body, fontWeight: '600' },
  hint: { fontSize: type.label, marginTop: 6 },
  donutWrap: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  conv: { fontSize: 12, marginTop: 2 },
  chev: { fontSize: 18 },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});

/* Allfold — Wallets screen.

   Ported from the prototype's screenWallets. The organising idea is the
   prototype's, and it is the opposite of the obvious one: **each currency is its
   own ledger**. A pound account and a naira account are separate books that are
   never mixed. One figure combines them, and it is labelled an estimate, because
   that is all a converted total can be.

   That is why the screen leads with the primary currency's balance and shows the
   per-currency ledgers underneath, rather than one blended number. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, CappedList, Empty, Figure, Hero, HeroAmount, HeroLabel, HeroRow, MaybeHidden, Pill, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { RateNote } from '../ui/RateNote';
import { TrySampleCard } from '../ui/SampleFiles';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import {
  activeCurrencies, currencyTotals, netWorth, portfolioValue, walletValues,
} from '../logic/finance';
import { conv, figure, heroStr, ROW_ROOM, HERO_ROOM } from '../logic/money';
import { currencyInfo, isKnownCurrency } from '../data/currencies';
import type { CurrencyCode } from '../types';
import { Text } from '../ui/Text';

export function WalletsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const primary = app.primaryCurrency;

  // The combined view lists every currency that holds something — the user's
  // chosen ledgers plus any currency an account sits in — so nothing is missing
  // and the rows reconcile with the Estimated total. YOUR CURRENCIES stays the
  // user's own choices, because that section is where a ledger is added or
  // removed.
  const chosen = activeCurrencies(app.activeCurrencies);
  const ledgerCurrencies = [
    ...new Set([...chosen, ...data.accounts.map((a) => a.currency)]),
  ].filter(isKnownCurrency);
  // `data.today`, not the function's default: the default is the demo's own day,
  // so "this month" would be November 2026 for every user for ever — the hero's
  // In/Out read zero while the balance moved, which looks like a broken app.
  const totalsFor = (c: CurrencyCode) => ({ cur: c, ...currencyTotals(data, c, data.today) });
  const ledgers = ledgerCurrencies
    .map(totalsFor)
    .sort((a, b) => (a.cur === primary ? -1 : b.cur === primary ? 1 : 0));
  const myLedgers = chosen.map(totalsFor);

  const primaryLedger = ledgers.find((l) => l.cur === primary);
  const invested = portfolioValue(data);

  // Every wallet is listed, including the investment ones. An investment wallet
  // used to be hidden here and shown only as a "pie" on the Invest tab, which
  // made it look like a different kind of thing rather than what it is: a wallet
  // that holds investments. It appears in its own currency's ledger either way,
  // because a wallet's currency is what decides its ledger.
  const wallets = data.wallets;

  // Grouped once for the whole screen: filtering `data.accounts` per row is
  // O(wallets × accounts) and froze the tab on a large ledger, and `walletValues`
  // builds its groupings once rather than rebuilding them per row.
  const accountsByWallet = new Map<string, typeof data.accounts>();
  for (const a of data.accounts) {
    const list = accountsByWallet.get(a.walletId);
    if (list) list.push(a);
    else accountsByWallet.set(a.walletId, [a]);
  }
  const worth = walletValues(data);

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Hero>
        <HeroLabel>{primary} · PRIMARY CURRENCY</HeroLabel>
        <HeroAmount text={heroStr(primaryLedger?.balance ?? 0, primary)} />
        <HeroRow
          cells={[
            ['In', figure(primaryLedger?.income ?? 0, primary, HERO_ROOM), 'pos'],
            ['Out', `-${figure(primaryLedger?.expense ?? 0, primary, HERO_ROOM)}`, 'neg'],
            ['Invested', heroStr(invested, primary), undefined],
          ]}
        />
      </Hero>

      {/* The sample data is labelled, not hidden. A first-time user must never
          wonder whether £31k of invented balances is their money. Dismissible,
          because once read it is noise — but it says the truth until then. */}
      {app.lostData ? (
        <View style={[s.demoBanner, { backgroundColor: p.surface2, borderColor: p.neg }]}>
          <View style={s.demoMeta}>
            <Text style={[s.demoTitle, { color: p.neg }]}>Your saved data could not be read</Text>
            <Text style={[s.demoSub, { color: p.text2 }]}>
              The ledger stored on this device was damaged, so the sample is showing
              instead. Restore a backup to get your data back.
            </Text>
          </View>
        </View>
      ) : app.seeded && !app.demoDismissed ? (
        <View style={[s.demoBanner, { backgroundColor: p.accentSoft, borderColor: p.accent }]}>
          <View style={s.demoMeta}>
            <Text style={[s.demoTitle, { color: p.text }]}>Sample data</Text>
            <Text style={[s.demoSub, { color: p.text2 }]}>
              These wallets, balances and transactions are examples, not your
              money. Start fresh to clear them.
            </Text>
          </View>
          <View style={s.demoActions}>
            <Pressable
              onPress={app.startEmpty}
              accessibilityRole="button"
              accessibilityLabel="Start fresh with an empty app"
              style={[s.demoBtn, { backgroundColor: p.accent, borderColor: p.accent }]}
            >
              <Text style={[s.demoBtnText, { color: p.accentInk }]}>Start fresh</Text>
            </Pressable>
            <Pressable
              onPress={app.dismissDemo}
              accessibilityRole="button"
              accessibilityLabel="Dismiss sample data notice"
              style={[s.demoBtn, { backgroundColor: 'transparent', borderColor: p.border }]}
            >
              <Text style={[s.demoBtnText, { color: p.text }]}>Keep it</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <RateNote age={app.ratesAge} stale={app.ratesAreStale} onRetry={app.refreshRates} />

      {/* The first entry is the tour. A new ledger with an account and nothing
          in it is the one moment where showing beats telling: the card opens the
          ordinary transaction form with an example in it, so the loop is learned
          by completing it. It needs an account (there is nowhere to post
          otherwise) and disappears the moment a transaction exists — and it can
          be dismissed, which falls back to the empty state below. */}
      {data.accounts.length >= 1 &&
      data.transactions.length === 0 &&
      !app.firstEntryDismissed ? (
        <Card>
          <Text style={[s.firstTitle, { color: p.text }]}>Log your first transaction</Text>
          <Text style={[s.firstSub, { color: p.text2 }]}>
            One entry and the app is yours — it shows on this screen straight away.
            The form opens with an example you can change.
          </Text>
          <View style={s.firstActions}>
            <Pressable
              onPress={() => nav.push({ name: 'add', id: 'first' })}
              accessibilityRole="button"
              accessibilityLabel="Log your first transaction"
              style={[s.firstBtn, { backgroundColor: p.accent, borderColor: p.accent }]}
            >
              <Text style={[s.firstBtnText, { color: p.accentInk }]}>Log it</Text>
            </Pressable>
            <Pressable
              onPress={app.dismissFirstEntry}
              accessibilityRole="button"
              accessibilityLabel="Not now"
              style={[s.firstBtn, { backgroundColor: 'transparent', borderColor: p.border }]}
            >
              <Text style={[s.firstBtnText, { color: p.text }]}>Not now</Text>
            </Pressable>
          </View>
        </Card>
      ) : null}

      {/* The sign-in offer, once there is something to lose. A backup means
          nothing to someone with an empty ledger, so it waits until there is at
          least one entry — and it can be dismissed, because a permanent upsell on
          the home screen is the thing people learn to ignore. */}
      {data.transactions.length > 0 && !app.seeded && !app.signedIn && !app.signInNudgeDismissed ? (
        <Card>
          <Text style={[s.firstTitle, { color: p.text }]}>Keep a copy off this phone</Text>
          <Text style={[s.firstSub, { color: p.text2 }]}>
            Sign in with Google and Allfold keeps a sealed backup in a hidden folder
            in your own Drive. Nothing else is shared, and your ledger stays on this
            device.
          </Text>
          <View style={s.firstActions}>
            <Pressable
              onPress={() => nav.setTab('settings')}
              accessibilityRole="button"
              accessibilityLabel="Set up the Google Drive backup"
              style={[s.firstBtn, { backgroundColor: p.accent, borderColor: p.accent }]}
            >
              <Text style={[s.firstBtnText, { color: p.accentInk }]}>Set it up</Text>
            </Pressable>
            <Pressable
              onPress={app.dismissSignInNudge}
              accessibilityRole="button"
              accessibilityLabel="Not now"
              style={[s.firstBtn, { backgroundColor: 'transparent', borderColor: p.border }]}
            >
              <Text style={[s.firstBtnText, { color: p.text }]}>Not now</Text>
            </Pressable>
          </View>
        </Card>
      ) : null}

      {/* An empty ledger is the one place a first-time user needs a way in. A
          sample file to download and import gives them something to try without
          hunting through Settings, and it teaches the feature they will actually
          use. Hidden once there is data, because then it is noise. */}
      {data.transactions.length === 0 && data.accounts.length === 0 ? (
        <TrySampleCard onOpenImport={() => nav.push({ name: 'import', id: '' })} />
      ) : null}

      <Card>
        <View style={s.combinedHead}>
          <Text style={[s.combinedTitle, { color: p.text }]}>COMBINED VIEW</Text>
        </View>
        <Text style={[s.combinedNote, { color: p.text2 }]}>
          Each currency keeps its own books. The per-currency figures are cash plus
          the investments held in them; the single figure is only a converted estimate,
          for a quick glance.
        </Text>

        <Row
          title="Estimated total"
          subtitle={`converted · ${app.ratesAge}`}
          amount={<AmountText text={figure(netWorth(data), app.displayCurrency, ROW_ROOM)} />}
        />

        {/* A combined-view row opens its currency's ledger, exactly as the
            "YOUR CURRENCIES" row for the same currency does below — the two are
            the same destination, so they must not behave differently. The row
            used to be inert (no onPress, no chevron), which made it the one
            tappable-looking row on the tab that did nothing. The "Estimated
            total" above stays inert on purpose: it is every currency summed, so
            there is no single ledger for it to open. */}
        {ledgers.map((l) => (
          <Row
            key={l.cur}
            onPress={() => nav.push({ name: 'currency', id: l.cur })}
            accessibilityLabel={`${l.cur}, ${l.accounts} ${l.accounts === 1 ? 'account' : 'accounts'}`}
            avatar={<Avatar label={currencyInfo(l.cur)?.flag ?? '🏳️'} />}
            title={l.cur}
            subtitle={
              l.invested > 0
                ? `${l.accounts} ${l.accounts === 1 ? 'account' : 'accounts'} · ${figure(l.invested, l.cur, ROW_ROOM)} invested`
                : `${l.accounts} ${l.accounts === 1 ? 'account' : 'accounts'}`
            }
            amount={<AmountText text={figure(l.value, l.cur, ROW_ROOM)} />}
            amountSub={
              // The primary ledger is already in the display currency, so a
              // converted figure under it would restate the same number with an
              // `≈` in front — noise that also invites the reader to doubt the
              // one figure that is exact.
              l.cur === app.displayCurrency ? undefined : (
                <MaybeHidden><Text style={[s.conv, { color: p.text2 }]}>
                  ≈ {figure(conv(l.value, l.cur, app.displayCurrency, data.rates.gbpPerUnit), app.displayCurrency, ROW_ROOM)}
                </Text></MaybeHidden>
              )
            }
            right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
          />
        ))}
      </Card>

      <SectionHead
        title="YOUR CURRENCIES"
        action="+ Add currency"
        onAction={() => nav.push({ name: 'currency', id: '__add__' })}
      />

      {myLedgers.length === 0 ? (
        <Card>
          <Empty
            title="No currencies yet"
            hint={`Add ${primary} to start, or add another currency to keep a second ledger.`}
            action="Add a currency"
            onAction={() => nav.push({ name: 'currency', id: '__add__' })}
          />
        </Card>
      ) : (
        myLedgers.map((l) => {
          const info = currencyInfo(l.cur);
          const isPrimary = l.cur === primary;
          return (
            <Card key={l.cur} onPress={() => nav.push({ name: 'currency', id: l.cur })}>
              <Row
                last
                avatar={<Avatar label={info?.flag ?? '🏳️'} />}
                title={l.cur}
                titlePill={isPrimary ? <Pill label="Primary" /> : undefined}
                subtitle={`${info?.name ?? l.cur} · ${l.accounts} ${l.accounts === 1 ? 'account' : 'accounts'}`}
                // The ledger's worth, not its cash: this row opens the currency
                // screen, which leads with the same `value`. Showing the cash
                // here made a tap change £21,479 into £52,708 for no visible
                // reason — the investments inside the ledger were the gap.
                amount={<AmountText text={figure(l.value, l.cur, ROW_ROOM)} />}
                amountSub={
                  <MaybeHidden><Text style={[s.conv, { color: l.net >= 0 ? p.pos : p.neg }]}>
                    {l.net >= 0 ? '+' : '-'}
                    {figure(Math.abs(l.net), l.cur, ROW_ROOM)} this month
                  </Text></MaybeHidden>
                }
                right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
              />
            </Card>
          );
        })
      )}

      <SectionHead
        title="WALLETS"
        action="+ New"
        onAction={() => nav.push({ name: 'editWallet', id: 'new' })}
      />

      {wallets.length === 0 ? (
        <Card>
          <Empty
            title="No wallets yet"
            hint="A wallet groups the accounts that belong together — day to day, savings, a trip. Each wallet holds one currency."
            action="Create a wallet"
            onAction={() => nav.push({ name: 'editWallet', id: 'new' })}
          />
        </Card>
      ) : (
        <CappedList
          items={wallets}
          moreLabel="wallet"
          render={(w) => {
            // A plain wallet reports in one currency, so its total is that
            // currency's sum. An investment wallet reports in one currency too, but
            // its accounts may be in several, so its holdings and cash are
            // converted into the reporting currency before they are added — see
            // `walletValues`. Either way the row shows a single figure of a single
            // currency.
            const list = data.accounts.filter((a) => a.walletId === w.id);
            const total = worth.get(w.id) ?? 0;
            const held = [...new Set(list.map((a) => a.currency))];
            // Every wallet is shown, including a new one with nothing in it yet —
            // otherwise a wallet would vanish the moment it was created, with no way
            // back to it to add the first account.
            const currencies = held.length > 1 ? held.join(' · ') : w.currency;
            const subtitle =
              list.length === 0
                ? `${w.currency} · no accounts yet`
                : w.investment
                  ? `${list.length} ${list.length === 1 ? 'account' : 'accounts'} · ${currencies} · investments`
                  : `${list.length} ${list.length === 1 ? 'account' : 'accounts'} · ${w.currency}`;
            return (
              <Card key={w.id} onPress={() => nav.push({ name: 'wallet', id: w.id })}>
                <Row
                  last
                  avatar={<Avatar label={w.emoji} />}
                  title={w.name}
                  subtitle={subtitle}
                  amount={list.length > 0 ? <AmountText text={figure(total, w.currency, ROW_ROOM)} /> : undefined}
                  right={<Text style={[s.chev, { color: p.text3 }]}>›</Text>}
                />
              </Card>
            );
          }}
        />
      )}
    </PullToRefresh>
  );
}

/** An amount, with the prototype's shrink-on-long-figure rule: naira in the
    millions is a long string, and it shrinks rather than spilling out of the row.

    Rendered as a Figure so it hides itself when figures are hidden; callers put
    it straight into a Row's amount slot, which no longer blurs on their behalf.

    `dim` de-emphasises the figure without hiding it: a row left out of the totals
    still shows what it is worth, just not at the strength of the rows that count,
    so the switch that excludes it has a visible effect where it sits. */
export function AmountText({
  text,
  size = type.body,
  dim = false,
}: {
  text: string;
  size?: number;
  dim?: boolean;
}) {
  const { palette: p } = useTheme();
  const chars = text.length;
  const shrink = chars > 16 ? 0.72 : chars > 13 ? 0.85 : 1;
  return (
    <Figure
      text={text}
      numberOfLines={1}
      style={{
        fontSize: size * shrink,
        fontFamily: font.bold,
        color: dim ? p.text3 : p.text,
        fontVariant: ['tabular-nums'],
      }}
    />
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingBottom: 96 },
  combinedHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  combinedTitle: { fontSize: 14, fontFamily: font.bold, letterSpacing: 0.2 },
  combinedNote: { fontSize: type.label, marginTop: 4, marginBottom: 4 },
  demoBanner: {
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    padding: 14,
    marginTop: 14,
  },
  demoMeta: { gap: 2 },
  demoTitle: { fontSize: 14, fontFamily: font.bold },
  demoSub: { fontSize: type.label, lineHeight: 17 },
  demoActions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  demoBtn: {
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 14,
    minHeight: metric.tap,
    justifyContent: 'center',
  },
  demoBtnText: { fontSize: type.small, fontFamily: font.bold },
  conv: { fontSize: 12, marginTop: 2 },
  chev: { fontSize: 18 },
  firstTitle: { fontSize: 16, fontFamily: font.bold, marginBottom: 4 },
  firstSub: { fontSize: type.label, lineHeight: 19, marginBottom: 12 },
  firstActions: { flexDirection: 'row', gap: 8 },
  firstBtn: { borderRadius: metric.radiusSm, borderWidth: 1, paddingVertical: 11, paddingHorizontal: 18 },
  firstBtnText: { fontSize: 14, fontFamily: font.bold },
});

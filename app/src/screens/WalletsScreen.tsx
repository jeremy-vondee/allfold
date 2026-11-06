/* Allfold — Wallets screen.

   The signature feature: each wallet shows one total, converted from whatever
   currencies its accounts hold. Tapping a wallet opens it to show the accounts
   underneath, which is the whole point — a single figure on top, the detail one
   tap away.

   The rate line under the total is deliberate. A converted total is only as
   honest as the rate behind it, so the age of that rate is shown rather than
   hidden. */

import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { theme } from '../ui/theme';
import { Amount, Badge, Card, Empty, Pill, SectionTitle, TapRow } from '../ui/components';
import { useApp } from '../state/AppState';
import { walletTotal } from '../logic/finance';
import { conv, fmt, heroFigure } from '../logic/money';
import type { Wallet } from '../types';

export function WalletsScreen() {
  const { data, ratesAge, ratesAreStale, refreshRates } = useApp();
  const [openId, setOpenId] = useState<string | null>(null);

  // Investment wallets live in the Invest tab, so they are not listed here.
  const wallets = data.wallets.filter((w) => !w.investment);

  // Every wallet total, converted to the one display currency.
  const grandTotal = wallets.reduce((s, w) => s + walletTotal(data, w), 0);

  const hero = heroFigure(grandTotal, data.displayCurrency, false);

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      stickyHeaderIndices={[0]}
    >
      <View style={s.header}>
        <Text style={s.headerTitle}>Wallets</Text>
        <Pressable onPress={refreshRates} hitSlop={12}>
          <Text style={s.headerAction}>Refresh</Text>
        </Pressable>
      </View>

      <Card style={s.hero}>
        <Text style={s.heroLabel}>Total across wallets</Text>
        <Amount text={hero.shown} size={theme.font.hero} bold />
        {hero.abbreviated ? <Text style={s.heroExact}>{hero.full}</Text> : null}
        <RateNote age={ratesAge} stale={ratesAreStale} onRetry={refreshRates} />
      </Card>

      <SectionTitle>Wallets</SectionTitle>

      {wallets.map((w) => (
        <WalletRow
          key={w.id}
          wallet={w}
          open={openId === w.id}
          onToggle={() => setOpenId(openId === w.id ? null : w.id)}
        />
      ))}

      {wallets.length === 0 ? (
        <Empty title="No wallets yet" hint="Add a wallet to start grouping your accounts." />
      ) : null}
    </ScrollView>
  );
}

/** One wallet. Collapsed it is a single converted total; open, it lists the
    accounts that make that total up. */
function WalletRow({ wallet, open, onToggle }: { wallet: Wallet; open: boolean; onToggle: () => void }) {
  const { data } = useApp();
  const total = walletTotal(data, wallet);
  const accounts = data.accounts.filter((a) => a.walletId === wallet.id);

  // How many currencies this wallet spans — the reason a conversion is needed
  // at all, and worth saying so.
  const currencies = [...new Set(accounts.map((a) => a.currency))];

  return (
    <Card style={s.walletCard}>
      <TapRow onPress={onToggle} style={s.walletRow}>
        <Badge label={wallet.emoji} tint={wallet.tint} size={44} />
        <View style={s.walletMain}>
          <Text style={s.walletName}>{wallet.name}</Text>
          <Text style={s.walletNote}>
            {accounts.length} {accounts.length === 1 ? 'account' : 'accounts'}
            {currencies.length > 1 ? ` · ${currencies.length} currencies` : ` · ${currencies[0] ?? '—'}`}
          </Text>
        </View>
        <View style={s.walletRight}>
          <Amount text={fmt(total, data.displayCurrency)} bold />
          <Text style={s.chev}>{open ? '▲' : '▼'}</Text>
        </View>
      </TapRow>

      {open ? (
        <View style={s.accountList}>
          {accounts.map((a) => (
            <TapRow key={a.id} style={s.accountRow}>
              <Badge label={a.emoji} size={34} />
              <View style={s.accountMain}>
                <Text style={s.accountName}>{a.name}</Text>
                <View style={s.accountMeta}>
                  <Pill label={a.type} />
                  <Text style={s.accountCurrency}>{a.currency}</Text>
                </View>
              </View>
              <View style={s.accountRight}>
                {/* The account's own balance, in its own currency — never converted
                    here, because this is the account's real balance. */}
                <Amount text={fmt(a.balance, a.currency)} bold={false} />
                {a.currency !== data.displayCurrency ? (
                  <Text style={s.accountConverted}>
                    ≈ {fmt(conv(a.balance, a.currency, data.displayCurrency, data.rates.gbpPerUnit), data.displayCurrency)}
                  </Text>
                ) : null}
              </View>
            </TapRow>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

/** Says how fresh the rates are. Stale or estimated rates are labelled rather
    than passed off as live, because every converted figure depends on them. */
export function RateNote({ age, stale, onRetry }: { age: string; stale: boolean; onRetry?: () => void }) {
  const estimated = age === 'offline estimate';
  const color = estimated || stale ? theme.color.warning : theme.color.textFaint;
  return (
    <View style={s.rateNote}>
      <Text style={[s.rateNoteText, { color }]}>
        {estimated ? 'Rates: offline estimate — not live' : `Rates: live · updated ${age}`}
      </Text>
      {estimated && onRetry ? (
        <Pressable onPress={onRetry} hitSlop={8}>
          <Text style={s.rateRetry}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  content: { padding: theme.space(4), paddingBottom: theme.space(12) },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: theme.space(3),
    backgroundColor: theme.color.bg,
  },
  headerTitle: { color: theme.color.text, fontSize: theme.font.title, fontWeight: '700' },
  headerAction: { color: theme.color.accent, fontSize: theme.font.body, fontWeight: '600' },
  hero: { gap: theme.space(1) },
  heroLabel: { color: theme.color.textMuted, fontSize: theme.font.small, fontWeight: '600' },
  heroExact: { color: theme.color.textFaint, fontSize: theme.font.small },
  rateNote: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3), marginTop: theme.space(1) },
  rateNoteText: { fontSize: theme.font.tiny, flexShrink: 1 },
  rateRetry: { color: theme.color.accent, fontSize: theme.font.tiny, fontWeight: '700' },
  walletCard: { marginBottom: theme.space(3), padding: theme.space(2) },
  walletRow: { paddingHorizontal: theme.space(2) },
  walletMain: { flex: 1, gap: 2 },
  walletName: { color: theme.color.text, fontSize: theme.font.heading, fontWeight: '600' },
  walletNote: { color: theme.color.textFaint, fontSize: theme.font.tiny },
  walletRight: { alignItems: 'flex-end', gap: 2 },
  chev: { color: theme.color.textFaint, fontSize: theme.font.tiny },
  accountList: {
    borderTopWidth: 1,
    borderTopColor: theme.color.border,
    marginTop: theme.space(1),
    paddingTop: theme.space(1),
  },
  accountRow: { paddingHorizontal: theme.space(2) },
  accountMain: { flex: 1, gap: theme.space(1) },
  accountName: { color: theme.color.text, fontSize: theme.font.body, fontWeight: '500' },
  accountMeta: { flexDirection: 'row', alignItems: 'center', gap: theme.space(2) },
  accountCurrency: { color: theme.color.textFaint, fontSize: theme.font.tiny, fontWeight: '600' },
  accountRight: { alignItems: 'flex-end' },
  accountConverted: { color: theme.color.textFaint, fontSize: theme.font.tiny },
});

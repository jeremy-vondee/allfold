/* Allfold — More.

   The fifth tab is the index of everything that has no tab of its own. Its shape
   is the owner's, taken from a guide app he liked: a card for who you are at the
   top, then named sections, each row an icon tile, a title, one line saying what
   is behind it and a figure or a chevron on the right.

   Rows open pages, never tabs. Anything already in the tab bar — Wallets, Invest,
   Budgets, Insight — is deliberately absent: a row that lands on a tab is a
   second door to a room you are already standing next to, and the owner removed
   exactly those from this page. The guide's other rows (business mode, circles
   and groups, accountability, selling, money leaks, financial health,
   personality, plans, wrapped, report card) are not stubbed either: a row that
   opens nothing is the dead end this app keeps deleting. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Card, SectionHead } from '../ui/components';
import { ReadOnlyRow, SettingsPage } from '../ui/settingsRows';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { goalsOf, netWorth, ymd } from '../logic/finance';
import { debtOf } from '../logic/debt';
import { figure, ROW_ROOM } from '../logic/money';
import { nameFromEmail } from '../logic/text';
import { Text } from '../ui/Text';

export function MoreScreen() {
  const t = useT();
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const goals = goalsOf(data).filter((g) => !g.debt);
  const debts = (data.goals ?? []).filter((g) => g.debt);
  const owed = debts.reduce((sum, g) => sum + Math.max(0, debtOf(g, data.transactions, ymd(data.today)).owed), 0);

  /* The identity card: who the backup belongs to, and whether it is current. A
     device with no account is a real state, not a missing one, so it says so
     rather than hiding the card. */
  /* The name, never the email: this card says whose ledger this is, and an
     address is the account page's detail, not a name to greet someone by. A
     token minted before sign-in asked for the `profile` scope has no name
     claim, so the address's own local part stands in — "Jeremy Vondee", not
     "Your account". */
  const who = app.signedIn
    ? app.accountName || nameFromEmail(app.accountEmail) || t('more.account')
    : t('more.account');
  const state = app.signedIn
    ? app.backedUpAt
      ? t('account.lastBackedUp', {
          when: new Date(app.backedUpAt).toLocaleDateString(undefined, { dateStyle: 'medium' }),
        })
      : t('account.notBackedUp')
    : t('account.noAccount');

  return (
    <SettingsPage>
      <Pressable
        onPress={() => nav.push({ name: 'accountBackup', id: '' })}
        accessibilityRole="button"
        accessibilityLabel={`${who}. ${state}`}
      >
        <Card>
          <View style={s.identity}>
            <View style={[s.avatar, { backgroundColor: p.accentSoft }]}>
              <Text style={[s.initial, { color: p.accent }]}>{(who[0] ?? 'A').toUpperCase()}</Text>
            </View>
            <View style={s.who}>
              <Text style={[s.name, { color: p.text }]} numberOfLines={1}>
                {who}
              </Text>
              <Text style={[s.state, { color: p.text2 }]} numberOfLines={2}>
                {state}
              </Text>
            </View>
            <Text style={[s.chevron, { color: p.text3 }]}>›</Text>
          </View>
        </Card>
      </Pressable>

      <SectionHead title={t('more.money')} />
      <Card>
        <ReadOnlyRow
          icon="wallet"
          title={t('more.accounts')}
          sub={`${data.accounts.length} accounts · ${new Set(data.accounts.map((a) => a.currency)).size} currencies`}
          value={figure(netWorth(data), data.displayCurrency, ROW_ROOM)}
          onPress={() => nav.push({ name: 'accounts', id: '' })}
        />
        <ReadOnlyRow
          icon="invoice"
          title={t('more.invoices')}
          sub={t('more.invoicesSub')}
          value={String(data.invoices?.length ?? 0)}
          last
          onPress={() => nav.push({ name: 'invoices', id: '' })}
        />
      </Card>

      <SectionHead title={t('more.planAhead')} />
      <Card>
        <ReadOnlyRow
          icon="target"
          title={t('more.goals')}
          sub={t('more.goalsSub')}
          value={String(goals.length)}
          onPress={() => nav.push({ name: 'goals', id: '' })}
        />
        <ReadOnlyRow
          icon="trendDown"
          title={t('more.debt')}
          sub={t('more.debtSub')}
          value={debts.length === 0 ? t('debt.none') : figure(owed, data.displayCurrency, ROW_ROOM)}
          last
          onPress={() => nav.push({ name: 'debts', id: '' })}
        />
      </Card>

      <SectionHead title={t('more.celebrate')} />
      <Card>
        <ReadOnlyRow
          icon="flame"
          title={t('more.badges')}
          sub={t('more.badgesSub')}
          last
          onPress={() => nav.push({ name: 'badges', id: '' })}
        />

      </Card>

      <SectionHead title={t('more.app')} />
      <Card>
        <ReadOnlyRow
          icon="settings"
          title={t('more.settings')}
          onPress={() => nav.push({ name: 'settings', id: '' })}
        />
        <ReadOnlyRow
          icon="chat"
          title={t('more.feedback')}
          sub={t('more.feedbackSub')}
          onPress={() => nav.push({ name: 'feedback', id: '' })}
        />
        <ReadOnlyRow
          icon="shield"
          title={t('more.privacy')}
          sub={t('more.privacySub')}
          last
          onPress={() => nav.push({ name: 'privacy', id: '' })}
        />
      </Card>
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  avatar: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  initial: { fontSize: type.title, fontFamily: font.bold },
  who: { flex: 1, minWidth: 0 },
  name: { fontSize: type.title, fontFamily: font.bold },
  state: { fontSize: type.label, marginTop: 3 },
  chevron: { fontSize: 22, marginLeft: 16 },
});

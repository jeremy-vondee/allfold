/* Allfold — every account, in one list.

   The Wallets tab lists *wallets*; an account is only ever seen inside one. More
   › Accounts is the flat view: every account, grouped by currency, with what it
   is worth (cash plus its holdings), because "where is my money" is a different
   question from "which wallet holds it".

   Rows read `accountValues` — one grouping pass, not `accountValue` per row,
   which rebuilds the counted-holdings set on every call. */

import { StyleSheet, View } from 'react-native';

import { font, metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, CappedList, Figure, Row, SectionHead } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { accountValues } from '../logic/finance';
import { figure, ROW_ROOM } from '../logic/money';
import { Text } from '../ui/Text';

export function AccountsScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  const values = accountValues(data);
  const codes = [...new Set(data.accounts.map((a) => a.currency))];

  return (
    <PullToRefresh
      onRefresh={app.refreshAll}
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
    >
      {codes.map((cur) => {
        const accounts = data.accounts.filter((a) => a.currency === cur);
        return (
          <View key={cur}>
            <SectionHead title={cur} />
            <Card>
              <CappedList
                items={accounts}
                initial={20}
                moreLabel="account"
                render={(a, i) => (
                  <Row
                    avatar={<Avatar label={a.emoji} />}
                    title={a.name}
                    subtitle={a.type}
                    last={i === accounts.length - 1}
                    amount={
                      <Figure
                        text={figure(values.get(a.id) ?? a.balance, cur, ROW_ROOM)}
                        style={[s.amount, { color: p.text }]}
                      />
                    }
                    onPress={() => nav.push({ name: 'account', id: a.id })}
                    accessibilityLabel={`Open ${a.name}`}
                  />
                )}
              />
            </Card>
          </View>
        );
      })}
      {codes.length === 0 ? (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No accounts yet. Add one from Wallets.
          </Text>
        </Card>
      ) : null}
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: metric.pad, paddingBottom: 160 },
  amount: { fontSize: type.body, fontFamily: font.bold },
});

/* Allfold — app root.

   Two tabs for now: Wallets and Invest. The shell is deliberately thin — a
   header and a tab bar — because the screens own their own layout.

   No navigation library yet. A two-tab switch does not need one, and adding
   react-navigation before there is a third screen would be scaffolding for its
   own sake. It goes in when a screen needs to push another onto a stack. */

import React, { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { theme } from './src/ui/theme';
import { AppProvider } from './src/state/AppState';
import { WalletsScreen } from './src/screens/WalletsScreen';
import { InvestScreen } from './src/screens/InvestScreen';

type Tab = 'wallets' | 'invest';

export default function App() {
  const [tab, setTab] = useState<Tab>('wallets');

  return (
    <AppProvider>
      <SafeAreaView style={s.root}>
        <StatusBar style="light" />
        <View style={s.body}>
          {tab === 'wallets' ? <WalletsScreen /> : <InvestScreen />}
        </View>
        <View style={s.tabs}>
          <TabButton label="Wallets" icon="💳" active={tab === 'wallets'} onPress={() => setTab('wallets')} />
          <TabButton label="Invest" icon="📈" active={tab === 'invest'} onPress={() => setTab('invest')} />
        </View>
      </SafeAreaView>
    </AppProvider>
  );
}

function TabButton({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={s.tab} accessibilityRole="button">
      <Text style={[s.tabIcon, active ? s.tabActive : s.tabInactive]}>{icon}</Text>
      <Text style={[s.tabLabel, active ? s.tabActive : s.tabInactive]}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.color.bg },
  body: { flex: 1 },
  tabs: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: theme.color.border,
    backgroundColor: theme.color.surface,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: theme.space(3), gap: 2 },
  tabIcon: { fontSize: 18 },
  tabLabel: { fontSize: theme.font.tiny, fontWeight: '600' },
  tabActive: { color: theme.color.accent },
  tabInactive: { color: theme.color.textFaint },
});

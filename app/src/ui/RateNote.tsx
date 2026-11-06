/* Allfold — the rate line.

   Under every converted total, because a converted figure is only as honest as
   the rate behind it. A rate that failed to refresh keeps its old timestamp and
   is labelled, never presented as current.

   The wording matters more than it looks. The feed behind this is a daily
   reference feed: it publishes once a day and then does not move. Calling that
   "live" would set an expectation the app cannot meet — the first user to watch
   a converted total and see it not budge would rightly call it a bug. So the
   line says what the rate is and how old it is, and the age is the number that
   changes, not the rate.

   Genuinely intraday rates need a server-side proxy (see AGENTS.md), because
   the intraday feeds do not send CORS headers. Until then, this says so. */

import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { font, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text } from './Text';

export function RateNote({
  age,
  stale,
  onRetry,
}: {
  age: string;
  stale: boolean;
  onRetry?: () => void;
}) {
  const { palette: p } = useTheme();
  const estimated = age === 'offline estimate';
  const color = estimated || stale ? p.warn : p.text3;

  return (
    <View style={s.wrap}>
      <Text style={[s.text, { color }]} numberOfLines={3}>
        {estimated
          ? 'Rates: offline estimate — not current. Tap retry.'
          : `Reference rates, updated once a day (${age}). Not an intraday rate.`}
      </Text>
      {estimated && onRetry ? (
        <Pressable onPress={onRetry} hitSlop={8}>
          <Text style={[s.retry, { color: p.accent }]}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8, paddingHorizontal: 2 },
  text: { fontSize: 11, flexShrink: 1 },
  retry: { fontSize: 11, fontFamily: font.bold },
});

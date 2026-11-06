/* Allfold — instrument search.

   Pick a stock, ETF, fund or coin by searching, rather than typing a symbol and
   hoping. Filtering is over the local catalogue, which stands in for a provider
   query: when live search is wired up, only `searchInstruments` changes and this
   screen stays as it is.

   The search itself is deliberately simple — match the symbol or the name,
   case-insensitively, symbol matches first. Fancy ranking on 25 rows would be
   effort spent where it does not show. */

import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { theme } from '../ui/theme';
import { Badge, Empty, Pill, TapRow } from '../ui/components';
import { useApp } from '../state/AppState';
import { INSTRUMENTS, LOGO_SYMBOLS } from '../data/demo';
import type { Instrument } from '../types';

/** The kinds a user can filter to. "All" is the default and covers everything. */
const KINDS = ['All', 'Stock', 'ETF', 'Fund', 'Money market', 'Crypto'] as const;
type Kind = (typeof KINDS)[number];

/** Instruments matching a query and kind filter.

    Exported so it can be tested without rendering. A symbol match ranks above a
    name match, so typing "BP" finds BP plc before anything merely containing
    those letters. */
export function searchInstruments(
  query: string,
  kind: Kind,
  catalogue: Instrument[] = INSTRUMENTS,
): Instrument[] {
  const q = query.trim().toLowerCase();
  const byKind = kind === 'All' ? catalogue : catalogue.filter((i) => i.kind === kind);
  if (!q) return byKind;

  const symbolHits = byKind.filter((i) => i.symbol.toLowerCase().startsWith(q));
  const nameHits = byKind.filter(
    (i) => !i.symbol.toLowerCase().startsWith(q) && i.name.toLowerCase().includes(q),
  );
  return [...symbolHits, ...nameHits];
}

export function InstrumentSearch({ onClose }: { onClose: () => void }) {
  const { data } = useApp();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<Kind>('All');
  const [added, setAdded] = useState<string[]>([]);

  const results = useMemo(() => searchInstruments(query, kind), [query, kind]);

  /** Symbols already held, so the list can say so instead of offering a
      duplicate. A symbol can be held in more than one account. */
  const held = useMemo(() => new Set(data.holdings.map((h) => h.symbol)), [data.holdings]);

  return (
    <View style={s.screen}>
      <View style={s.header}>
        <Pressable onPress={onClose} hitSlop={12}>
          <Text style={s.cancel}>Cancel</Text>
        </Pressable>
        <Text style={s.title}>Add investment</Text>
        <View style={s.spacer} />
      </View>

      <View style={s.searchWrap}>
        <Text style={s.searchIcon}>🔍</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search a stock, ETF or fund"
          placeholderTextColor={theme.color.textFaint}
          style={s.searchInput}
          autoCorrect={false}
          autoCapitalize="characters"
          // Autofocus is the point of a search screen: it saves a tap every time.
          autoFocus
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10}>
            <Text style={s.clear}>✕</Text>
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
        {KINDS.map((k) => (
          <Pressable
            key={k}
            onPress={() => setKind(k)}
            style={[s.filter, kind === k && s.filterActive]}
          >
            <Text style={[s.filterText, kind === k && s.filterTextActive]}>{k}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={s.list}>
        {results.length === 0 ? (
          <Empty title="Nothing found" hint={`No instrument matches "${query}".`} />
        ) : (
          results.map((i) => {
            const isHeld = held.has(i.symbol) || added.includes(i.symbol);
            return (
              <TapRow
                key={`${i.symbol}-${i.exchange}`}
                style={s.resultRow}
                onPress={() => setAdded((prev) => [...prev, i.symbol])}
              >
                <Badge label={LOGO_SYMBOLS.has(i.symbol) ? i.symbol.slice(0, 2) : i.symbol.slice(0, 2)} />
                <View style={s.resultMain}>
                  <Text style={s.resultSymbol}>
                    {i.symbol} <Text style={s.resultExchange}>{i.exchange}</Text>
                  </Text>
                  <Text style={s.resultName} numberOfLines={1}>
                    {i.name}
                  </Text>
                </View>
                <View style={s.resultRight}>
                  <Pill label={i.kind} />
                  <Text style={s.resultCurrency}>{i.currency}</Text>
                </View>
                {isHeld ? <Text style={s.held}>held</Text> : null}
              </TapRow>
            );
          })
        )}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: theme.space(4),
    paddingBottom: theme.space(2),
  },
  cancel: { color: theme.color.accent, fontSize: theme.font.body },
  title: { color: theme.color.text, fontSize: theme.font.heading, fontWeight: '700' },
  spacer: { width: 48 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space(2),
    marginHorizontal: theme.space(4),
    paddingHorizontal: theme.space(3),
    backgroundColor: theme.color.surface,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  searchIcon: { fontSize: 15 },
  searchInput: { flex: 1, color: theme.color.text, fontSize: theme.font.body, paddingVertical: theme.space(3) },
  clear: { color: theme.color.textFaint, fontSize: 15 },
  filters: { gap: theme.space(2), paddingHorizontal: theme.space(4), paddingVertical: theme.space(3) },
  filter: {
    paddingHorizontal: theme.space(3),
    paddingVertical: theme.space(2),
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface,
    borderWidth: 1,
    borderColor: theme.color.border,
  },
  filterActive: { backgroundColor: `${theme.color.accent}22`, borderColor: theme.color.accent },
  filterText: { color: theme.color.textMuted, fontSize: theme.font.small, fontWeight: '600' },
  filterTextActive: { color: theme.color.accent },
  list: { paddingHorizontal: theme.space(4), paddingBottom: theme.space(12) },
  resultRow: { borderBottomWidth: 1, borderBottomColor: theme.color.border },
  resultMain: { flex: 1, gap: 1 },
  resultSymbol: { color: theme.color.text, fontSize: theme.font.body, fontWeight: '700' },
  resultExchange: { color: theme.color.textFaint, fontSize: theme.font.tiny, fontWeight: '400' },
  resultName: { color: theme.color.textMuted, fontSize: theme.font.tiny },
  resultRight: { alignItems: 'flex-end', gap: 2 },
  resultCurrency: { color: theme.color.textFaint, fontSize: theme.font.tiny },
  held: { color: theme.color.positive, fontSize: theme.font.tiny, fontWeight: '700' },
});

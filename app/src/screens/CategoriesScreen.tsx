/* Allfold — categories and subcategories.

   The management page behind Settings' single "Categories" row. Categories are
   not a settings toggle; they are the labels every transaction, budget and
   report is grouped by, so they get a page of their own rather than a card of
   rows buried among switches.

   The shape on screen is the shape in the data: a top-level category, then its
   subcategories indented beneath it. Nesting is one level deep — a subcategory
   is a finer label, not a branch — so the tree is always two deep and never
   needs a disclosure triangle.

   Every change goes through the same mutation layer as the rest of the app, so a
   refusal (a category still in use, a subcategory that would go two levels
   deep) is shown in place rather than the tap appearing to do nothing. */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Row, SectionHead } from '../ui/components';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';

export function CategoriesScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  // One level, so a category and its children are two plain lists rather than a
  // recursive walk. A child whose parent has gone (a hand-edited blob) is
  // treated as top-level rather than dropped, so nothing becomes unreachable.
  const top = data.categories.filter((c) => !c.parentId);
  const childrenOf = (id: string) => data.categories.filter((c) => c.parentId === id);
  const orphans = data.categories.filter(
    (c) => c.parentId && !data.categories.some((x) => x.id === c.parentId),
  );

  const countFor = (id: string) => data.transactions.filter((t) => t.cat === id).length;

  return (
    <ScrollView style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
      <Text style={[s.lede, { color: p.text2 }]}>
        Categories group transactions, and budgets are set against them. Tap one to rename it,
        change its icon, add a subcategory or delete it.
      </Text>

      <SectionHead
        title="CATEGORIES"
        action="+ Add category"
        onAction={() => nav.push({ name: 'editCategory', id: 'new' })}
      />

      {top.length === 0 && orphans.length === 0 ? (
        <Card>
          <Text style={{ color: p.text2, fontSize: type.label }}>
            No categories yet. Add one to start labelling transactions.
          </Text>
        </Card>
      ) : (
        <Card>
          {[...top, ...orphans].map((c, i, arr) => {
            const kids = childrenOf(c.id);
            return (
              <View key={c.id}>
                <Row
                  last={i === arr.length - 1 && kids.length === 0}
                  onPress={() => nav.push({ name: 'editCategory', id: c.id })}
                  avatar={<Avatar label={c.emoji} />}
                  title={c.name}
                  subtitle={`${countFor(c.id)} transactions${kids.length ? ` · ${kids.length} subcategor${kids.length === 1 ? 'y' : 'ies'}` : ''}`}
                  right={<Text style={[s.chevron, { color: p.text3 }]}>›</Text>}
                />
                {kids.map((k, j) => (
                  <Row
                    key={k.id}
                    last={i === arr.length - 1 && j === kids.length - 1}
                    onPress={() => nav.push({ name: 'editCategory', id: k.id })}
                    avatar={<Avatar label={k.emoji} size={32} />}
                    title={`↳ ${k.name}`}
                    subtitle={`${countFor(k.id)} transactions`}
                    right={<Text style={[s.chevron, { color: p.text3 }]}>›</Text>}
                  />
                ))}
              </View>
            );
          })}
        </Card>
      )}

      <Text style={[s.note, { color: p.text3 }]}>
        A category that is still used by a transaction or a budget cannot be deleted, and
        neither can one that still has subcategories. Move or clear those first — the reason
        appears above.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
  lede: { fontSize: type.label, lineHeight: 18, marginBottom: 12 },
  chevron: { fontSize: 20 },
  note: { fontSize: type.tiny, marginTop: 12, lineHeight: 16 },
});

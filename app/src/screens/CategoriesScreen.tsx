/* Allfold — categories and subcategories.

   The management page behind Settings' single "Categories" row. Categories are
   not a settings toggle; they are the labels every transaction, budget and
   report is grouped by, so they get a page of their own rather than a card of
   rows buried among switches.

   The shape on screen is the shape in the data: a flat list of top-level
   categories, each a tap-through to its own editor. Subcategories are *not*
   listed here — a child is only shown once you tap its parent, which is where
   you create and edit it. That keeps the list to the handful of things you
   actually label against, instead of every leaf, and it matches where the child
   is made: inside the parent.

   Nesting is one level deep — a subcategory is a finer label, not a branch — so
   there is never a disclosure triangle or a tree to walk.

   Every change goes through the same mutation layer as the rest of the app, so a
   refusal (a subcategory that would go two levels deep, a budget still pointing
   at the category) is shown in place rather than the tap appearing to do
   nothing. Deleting a category is *not* refused when transactions use it: the
   label goes and those transactions are re-pointed at a surviving category, so
   the user keeps their history. */

import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Chip, Row, SectionHead } from '../ui/components';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { remainingSuggestions } from '../data/categorySuggestions';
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

  // Only top-level names count as "already have": a Coffee subcategory does not
  // mean the top-level Coffee suggestion is redundant.
  const suggestions = remainingSuggestions(top.map((c) => c.name));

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
              <Row
                key={c.id}
                last={i === arr.length - 1}
                onPress={() => nav.push({ name: 'editCategory', id: c.id })}
                avatar={<Avatar label={c.emoji} />}
                title={c.name}
                subtitle={`${countFor(c.id)} transactions${kids.length ? ` · ${kids.length} subcategor${kids.length === 1 ? 'y' : 'ies'}` : ''}`}
                right={<Text style={[s.chevron, { color: p.text3 }]}>›</Text>}
              />
            );
          })}
        </Card>
      )}

      {/* Suggestions, not a wall. Only the ones the user does not already have
          are offered, and each is one tap to add — thinking up names and hunting
          for an icon is the slow part of setting a category up. */}
      {suggestions.length > 0 ? (
        <>
          <SectionHead title="SUGGESTED" />
          <Text style={[s.suggestLede, { color: p.text2 }]}>
            Common categories you do not have yet. Tap one to add it.
          </Text>
          <View style={s.suggestWrap}>
            {suggestions.map((c) => (
              <Chip
                key={c.name}
                label={`${c.emoji} ${c.name}`}
                on={false}
                onPress={() => app.addCategory({ name: c.name, emoji: c.emoji, color: c.color })}
              />
            ))}
          </View>
        </>
      ) : null}

      <Text style={[s.note, { color: p.text3 }]}>
        A category that still has subcategories cannot be deleted — remove those first. Deleting
        a category that transactions use keeps the transactions: they move to another category,
        and the reason appears above if a delete is refused.
      </Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 96 },
  lede: { fontSize: type.label, lineHeight: 18, marginBottom: 12 },
  chevron: { fontSize: 20 },
  suggestLede: { fontSize: type.tiny, lineHeight: 16, marginBottom: 8 },
  suggestWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { fontSize: type.tiny, marginTop: 12, lineHeight: 16 },
});

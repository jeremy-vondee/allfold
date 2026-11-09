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

   Deleted categories live in their own section at the foot of the page. Deleting
   a label does not delete the money or the history: a category transactions
   still name is kept as a *tombstone*, hidden from every picker and listed here
   so it can be brought back or removed for good. It is set apart from the live
   list on purpose — it is no longer something to file money under, so it should
   not sit among the things that are.

   Every change goes through the same mutation layer as the rest of the app, so a
   refusal (a subcategory that would go two levels deep, a budget still pointing
   at the category) is shown in place rather than the tap appearing to do
   nothing. */

import { StyleSheet } from 'react-native';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, Card, Row, SectionHead, Tag } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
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
  const live = data.categories.filter((c) => !c.deleted);
  const top = live.filter((c) => !c.parentId);
  const childrenOf = (id: string) => live.filter((c) => c.parentId === id);
  const orphans = live.filter(
    (c) => c.parentId && !data.categories.some((x) => x.id === c.parentId && !x.deleted),
  );
  const deleted = data.categories.filter((c) => c.deleted);

  const countFor = (id: string) => data.transactions.filter((t) => t.cat === id).length;

  return (
    <PullToRefresh onRefresh={app.refreshAll} style={[s.screen, { backgroundColor: p.bg }]} contentContainerStyle={s.content}>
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

      <Text style={[s.note, { color: p.text3 }]}>
        A category that still has subcategories cannot be deleted — remove those first. Deleting
        a category that transactions use keeps the transactions and keeps the label: they stay
        filed under it, and it is marked deleted here so it can be brought back.
      </Text>

      {deleted.length > 0 ? (
        <>
          <SectionHead title="DELETED" />
          <Text style={[s.lede, { color: p.text2 }]}>
            These labels are gone from every picker, but the transactions filed under them still
            name them. Tap one to bring it back or remove it for good.
          </Text>
          <Card>
            {deleted.map((c, i) => (
              <Row
                key={c.id}
                last={i === deleted.length - 1}
                onPress={() => nav.push({ name: 'editCategory', id: c.id })}
                avatar={<Avatar label={c.emoji} />}
                title={c.name}
                titlePill={<Tag label="Deleted" />}
                subtitle={`${countFor(c.id)} transactions`}
                right={<Text style={[s.chevron, { color: p.text3 }]}>›</Text>}
              />
            ))}
          </Card>
        </>
      ) : null}
    </PullToRefresh>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: metric.pad, paddingTop: 16, paddingBottom: 96 },
  lede: { fontSize: type.label, lineHeight: 18, marginBottom: 12 },
  chevron: { fontSize: 20 },
  note: { fontSize: type.tiny, marginTop: 12, lineHeight: 16 },
});

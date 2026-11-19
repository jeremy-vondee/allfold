/* Allfold — categories and subcategories.

   The management page behind Settings' single "Categories" row. Categories are
   not a settings toggle; they are the labels every transaction, budget and
   insight is grouped by, so they get a page of their own rather than a card of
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
   refusal (a category that would end up under its own subtree, a budget still
   pointing at the category) is shown in place rather than the tap appearing to
   do nothing. */

import { StyleSheet } from 'react-native';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Avatar, CappedList, Card, Row, SectionHead, Tag } from '../ui/components';
import { PullToRefresh } from '../ui/PullToRefresh';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import { Text } from '../ui/Text';
import { plural } from '../logic/text';
import type { Category } from '../types';

export function CategoriesScreen() {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const { data } = app;

  // The list shows only the roots — a category with no parent, plus a category
  // whose parent has gone (a hand-edited blob) so nothing becomes unreachable.
  // Children are reached by tapping into a category, which is also where they
  // are created; that keeps the list to the handful of things you label against.
  const live = data.categories.filter((c) => !c.deleted);
  const byId = new Map(live.map((c) => [c.id, c]));
  const top = live.filter((c) => !c.parentId);
  const orphans = live.filter((c) => c.parentId && !byId.has(c.parentId));
  const deleted = data.categories.filter((c) => c.deleted);

  // Both figures a row needs are computed in one pass over the ledger, not per
  // row. Counting transactions with `transactions.filter(...)` inside the row
  // made the screen O(categories × transactions), and rebuilding the child map
  // per row made it O(categories²); on a ledger an import has filled with
  // thousands of labels that froze the thread for seconds and swallowed taps.
  // One pass over the transactions, and one over the categories, is O(C + T).
  const countByCat = new Map<string, number>();
  for (const t of data.transactions) countByCat.set(t.cat, (countByCat.get(t.cat) ?? 0) + 1);

  const childrenOf = new Map<string, string[]>();
  for (const c of data.categories) {
    if (!c.parentId) continue;
    const list = childrenOf.get(c.parentId) ?? [];
    list.push(c.id);
    childrenOf.set(c.parentId, list);
  }
  // The whole subtree, at any depth — a top-level category's row should say how
  // much sits under it, not just the first level. Computed once per category, so
  // each id is visited at most once.
  const subtreeSize = new Map<string, number>();
  const subtreeOf = (id: string): number => {
    const cached = subtreeSize.get(id);
    if (cached !== undefined) return cached;
    let n = 0;
    for (const child of childrenOf.get(id) ?? []) n += 1 + subtreeOf(child);
    subtreeSize.set(id, n);
    return n;
  };
  const countFor = (id: string) => countByCat.get(id) ?? 0;
  const roots = [...top, ...orphans];

  const renderRow = (c: Category, i: number) => {
    const kids = subtreeOf(c.id);
    return (
      <Row
        key={c.id}
        last={i === roots.length - 1}
        onPress={() => nav.push({ name: 'editCategory', id: c.id })}
        avatar={<Avatar label={c.emoji} />}
        title={c.name}
        subtitle={`${countFor(c.id)} transactions${kids ? ` · ${kids} ${plural('subcategory', kids)}` : ''}`}
        right={<Text style={[s.chevron, { color: p.text3 }]}>›</Text>}
      />
    );
  };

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
          <CappedList items={roots} render={renderRow} moreLabel="category" />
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
            <CappedList
              items={deleted}
              moreLabel="category"
              render={(c, i) => (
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
              )}
            />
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

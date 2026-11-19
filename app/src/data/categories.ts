/* Allfold — the category catalogue.

   These are the app's categories, not suggestions to add later. A first run
   seeds the whole list, so the picker is never empty, nothing has to be invented
   by hand, and every label a transaction might want already exists.

   An earlier design seeded eight "core" labels and offered the rest as one-tap
   suggestions in Settings. That made the user curate a list before they could
   label anything, and it split one idea — "what a transaction can be tagged as"
   — across two places. The whole list is the list.

   The colours are the app's own palette values, so a category looks like the
   rest of the app rather than a random hue. */

import type { Category } from '../types.ts';

export interface CatalogueCategory {
  name: string;
  emoji: string;
  color: string;
  /** The catalogue entry this one nests under, named rather than id-referenced
      so the catalogue reads top-to-bottom without a lookup. Absent means a
      top-level category. Nesting may be any depth — see `types.ts`; the shipped
      list happens to stop at one level. */
  parent?: string;
}

export const CATEGORY_CATALOGUE: readonly CatalogueCategory[] = [
  { name: 'Food & Dining', emoji: '🍽️', color: '#f5a524' },
  { name: 'Groceries', emoji: '🛒', color: '#12a150' },
  { name: 'Transport', emoji: '🚇', color: '#2f6bff' },
  { name: 'Bills & Utilities', emoji: '💡', color: '#7b5cff' },
  { name: 'Shopping', emoji: '🛍️', color: '#ff6b9d' },
  { name: 'Health', emoji: '💊', color: '#00b8d9' },
  { name: 'Subscriptions', emoji: '🔁', color: '#e5484d' },
  { name: 'Income', emoji: '💰', color: '#12a150' },
  { name: 'Rent & Mortgage', emoji: '🏠', color: '#7b5cff' },
  { name: 'Coffee', emoji: '☕', color: '#f5a524' },
  { name: 'Eating Out', emoji: '🍔', color: '#ff6b9d' },
  { name: 'Travel', emoji: '✈️', color: '#00b8d9' },
  { name: 'Holidays', emoji: '🏖️', color: '#00c805' },
  { name: 'Fuel', emoji: '⛽', color: '#e5484d' },
  { name: 'Parking', emoji: '🅿️', color: '#667085' },
  { name: 'Public Transport', emoji: '🚌', color: '#2f6bff' },
  { name: 'Taxi & Rideshare', emoji: '🚕', color: '#f5a524' },
  { name: 'Clothing', emoji: '👕', color: '#ff6b9d' },
  { name: 'Electronics', emoji: '💻', color: '#667085' },
  { name: 'Home & Garden', emoji: '🪴', color: '#12a150' },
  { name: 'Furniture', emoji: '🛋️', color: '#7b5cff' },
  { name: 'Pets', emoji: '🐾', color: '#f5a524' },
  { name: 'Childcare', emoji: '🧒', color: '#00b8d9' },
  { name: 'Education', emoji: '🎓', color: '#2f6bff' },
  { name: 'Gifts & Donations', emoji: '🎁', color: '#e5484d' },
  { name: 'Charity', emoji: '❤️', color: '#e5484d' },
  { name: 'Insurance', emoji: '🛡️', color: '#667085' },
  { name: 'Taxes', emoji: '🧾', color: '#7b5cff' },
  { name: 'Bank Fees', emoji: '🏦', color: '#667085' },
  { name: 'Interest', emoji: '📈', color: '#12a150' },
  { name: 'Salary', emoji: '💼', color: '#12a150' },
  { name: 'Refunds', emoji: '↩️', color: '#00b8d9' },
  { name: 'Entertainment', emoji: '🎬', color: '#7b5cff' },
  { name: 'Hobbies', emoji: '🎨', color: '#ff6b9d' },
  { name: 'Sports & Fitness', emoji: '🏋️', color: '#00c805' },
  { name: 'Beauty', emoji: '💅', color: '#ff6b9d' },
  { name: 'Savings', emoji: '🏦', color: '#12a150' },
  { name: 'Investments', emoji: '📊', color: '#00c805' },
  // Investment money that is not the trade itself, nested under Investments so
  // the picker reads as one idea rather than four loose labels. Buying a stock
  // is a transfer of wealth, not spending, so it is not a category — but the
  // income a holding pays out and the charges a broker takes are real income and
  // real expense, and a user tracking investments wants them labelled as such
  // rather than filed under "Other". Dividends and capital gains are kept apart
  // because they are taxed differently in most places; platform and per-trade
  // fees are kept apart because they are charged for different things. Interest
  // already has a home in the catalogue, so it is not repeated here.
  { name: 'Dividends', emoji: '💸', color: '#00c805', parent: 'Investments' },
  { name: 'Capital Gains', emoji: '📈', color: '#12a150', parent: 'Investments' },
  { name: 'Investment Fees', emoji: '📊', color: '#e5484d', parent: 'Investments' },
  { name: 'Brokerage Fees', emoji: '🏛️', color: '#667085', parent: 'Investments' },
  { name: 'Transfers', emoji: '🔁', color: '#667085' },
  { name: 'Other', emoji: '🏷️', color: '#667085' },
];

/** A stable id for a catalogue name, so the same name always seeds the same id.
    Derived from the name rather than an index, so reordering the catalogue never
    re-points a stored transaction at a different category.

    A subcategory folds its parent into the id. Names are only unique among
    siblings — "Coffee" under Food & Dining and under Work are different labels —
    so a name-only id would collide the moment the catalogue nests. The parent is
    part of the identity, not decoration. */
export function categoryId(name: string, parent?: string): string {
  const slug = (s: string) =>
    s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const own = slug(name);
  return parent ? `c_${slug(parent)}_${own}` : `c_${own}`;
}

/** True when a category has been deleted but kept as a tombstone because
    transactions still name it. Every picker and list treats it as gone; only the
    Categories screen shows it, under its own heading, so it can be restored or
    purged. */
export function isDeleted(c: Category): boolean {
  return c.deleted === true;
}

/** The chain from a top-level category down to this one, root first.

    This is how a single field names a deeply nested choice: "Food & Dining ›
    Coffee › Flat White" is the path, and the category itself is the last element.
    A missing id gives an empty chain, and a cycle in hand-edited data is cut
    short rather than looping forever. */
export function categoryPath(categories: readonly Category[], id: string): Category[] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const path: Category[] = [];
  const seen = new Set<string>();
  let cur = byId.get(id);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    path.unshift(cur);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return path;
}

/** Every category beneath this one, at any depth. Used to stop a category being
    moved under one of its own descendants, which would tear the tree into a
    cycle. */
export function descendantIds(categories: readonly Category[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const c of categories) {
    if (!c.parentId) continue;
    const list = children.get(c.parentId) ?? [];
    list.push(c.id);
    children.set(c.parentId, list);
  }
  const out = new Set<string>();
  const stack = [...(children.get(id) ?? [])];
  while (stack.length > 0) {
    const next = stack.pop()!;
    if (out.has(next)) continue;
    out.add(next);
    stack.push(...(children.get(next) ?? []));
  }
  return out;
}

/** The size of every category's subtree, in one pass.

    The same question `descendantIds` answers, asked once for every category —
    which is what a list printing "N subcategories" on each row needs. Asking
    `descendantIds` per row would rebuild its child map each time (O(C²)), and
    the recursive version that used to do this in the screen overflowed the call
    stack on a deeply nested blob and took the screen down.

    Walks with an explicit stack, so depth is bounded by memory rather than by
    the call stack, and a cycle terminates instead of looping. A category's own
    id is not counted, so a leaf is 0. */
export function subtreeSizes(categories: readonly Category[]): Map<string, number> {
  const byId = new Set(categories.map((c) => c.id));
  const children = new Map<string, string[]>();
  for (const c of categories) {
    // A self-parent or a missing parent is a root, not a child of itself.
    if (!c.parentId || c.parentId === c.id || !byId.has(c.parentId)) continue;
    const list = children.get(c.parentId) ?? [];
    list.push(c.id);
    children.set(c.parentId, list);
  }

  const sizes = new Map<string, number>();
  const onPath = new Set<string>();

  for (const root of categories) {
    if (sizes.has(root.id)) continue;
    // Iterative post-order: each frame tracks how many of its children have
    // been handled, so a resumed frame continues rather than restarting.
    const stack: { id: string; next: number; sum: number }[] = [
      { id: root.id, next: 0, sum: 0 },
    ];
    onPath.add(root.id);
    while (stack.length > 0) {
      const frame = stack[stack.length - 1];
      const kids = children.get(frame.id) ?? [];
      if (frame.next < kids.length) {
        const kid = kids[frame.next++];
        if (sizes.has(kid)) {
          frame.sum += 1 + sizes.get(kid)!;
        } else if (onPath.has(kid)) {
          // The child is an ancestor of this frame: a cycle. Count it once and
          // do not descend, or the walk would never return.
          frame.sum += 1;
        } else {
          onPath.add(kid);
          stack.push({ id: kid, next: 0, sum: 0 });
        }
        continue;
      }
      stack.pop();
      onPath.delete(frame.id);
      sizes.set(frame.id, frame.sum);
      const parent = stack[stack.length - 1];
      if (parent) parent.sum += 1 + frame.sum;
    }
  }
  return sizes;
}

/** One row of the flattened tree: the category, how deep it sits, and its full
    path, so a single dropdown can offer a whole hierarchy and a search result
    still says where it lives. */
export interface FlatCategory {
  category: Category;
  depth: number;
  path: string;
}

/** The live categories as a depth-first list, ready for one indented dropdown.

    A tree several levels deep cannot be two fields any more, so the form offers
    the whole thing at once. Order is catalogue order among siblings, parents
    before their children. A category whose parent is missing or deleted is shown
    at the top rather than dropped, and one caught in a cycle (only possible in
    hand-edited data) is still shown rather than vanishing — nothing becomes
    unreachable. `exclude` drops a whole subtree, which a "move" flow uses to
    keep a category out of its own descendants. */
export function flattenCategories(
  categories: readonly Category[],
  exclude?: ReadonlySet<string>,
): FlatCategory[] {
  const live = categories.filter((c) => !isDeleted(c) && !exclude?.has(c.id));
  const byId = new Map(live.map((c) => [c.id, c]));
  const children = new Map<string, Category[]>();
  for (const c of live) {
    if (c.parentId && c.parentId !== c.id && byId.has(c.parentId)) {
      const list = children.get(c.parentId) ?? [];
      list.push(c);
      children.set(c.parentId, list);
    }
  }
  const isRoot = (c: Category) => !c.parentId || c.parentId === c.id || !byId.has(c.parentId);
  const out: FlatCategory[] = [];
  const visited = new Set<string>();
  const walk = (c: Category, depth: number, prefix: string) => {
    if (visited.has(c.id)) return;
    visited.add(c.id);
    const path = prefix ? `${prefix} › ${c.name}` : c.name;
    out.push({ category: c, depth, path });
    for (const k of children.get(c.id) ?? []) walk(k, depth + 1, path);
  };
  for (const c of live) if (isRoot(c)) walk(c, 0, '');
  // Anything the roots could not reach (a cycle) is still listed, at the top.
  for (const c of live) if (!visited.has(c.id)) walk(c, 0, '');
  return out;
}

/** The whole catalogue as categories ready to store, each with its derived id and
    its parent resolved from the parent's *name* to the parent's id.

    An entry naming a parent that is not in the catalogue is a mistake in the
    catalogue itself, so it is treated as top-level rather than silently dropped:
    losing the label entirely would be worse than misplacing it, and a test pins
    that every parent resolves. */
export function catalogueCategories(): Category[] {
  const idByName = new Map(CATEGORY_CATALOGUE.map((c) => [c.name, categoryId(c.name)]));
  return CATEGORY_CATALOGUE.map((c) => {
    const parentId = c.parent ? idByName.get(c.parent) : undefined;
    return {
      id: categoryId(c.name, c.parent),
      name: c.name,
      emoji: c.emoji,
      color: c.color,
      ...(parentId ? { parentId } : {}),
    };
  });
}

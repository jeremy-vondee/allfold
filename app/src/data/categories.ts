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

export interface CatalogueCategory {
  name: string;
  emoji: string;
  color: string;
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
  { name: 'Transfers', emoji: '🔁', color: '#667085' },
  { name: 'Other', emoji: '🏷️', color: '#667085' },
];

/** A stable id for a catalogue name, so the same name always seeds the same id.
    Derived from the name rather than an index, so reordering the catalogue never
    re-points a stored transaction at a different category. */
export function categoryId(name: string): string {
  return `c_${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`;
}

/** The whole catalogue as categories ready to store, each with its derived id. */
export function catalogueCategories(): { id: string; name: string; emoji: string; color: string }[] {
  return CATEGORY_CATALOGUE.map((c) => ({ id: categoryId(c.name), ...c }));
}

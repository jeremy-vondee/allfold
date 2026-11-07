/* Allfold — the category catalogue.

   One list, two jobs:

   - a first run is seeded with the core set, so the category picker is never
     empty and a transaction can always be labelled;
   - Settings → Categories offers the rest as one-tap suggestions, so a new user
     does not have to think up names and hunt for an icon.

   `core: true` marks the handful that go in on a first run. They are the labels
   almost everyone uses, and seeding them means the very first transaction has
   somewhere to go. Everything else is opt-in: seeding all of them would hand a
   new user thirty categories they did not ask for, which is the same mistake as
   seeding demo balances.

   The colours are the app's own palette values, so a seeded category looks like
   one the user made by hand. */

export interface SuggestedCategory {
  name: string;
  emoji: string;
  color: string;
  /** Seeded on a first run rather than offered as a suggestion. */
  core?: boolean;
}

export const SUGGESTED_CATEGORIES: readonly SuggestedCategory[] = [
  // Core — the everyday set. Seeded.
  { name: 'Food & Dining', emoji: '🍽️', color: '#f5a524', core: true },
  { name: 'Groceries', emoji: '🛒', color: '#12a150', core: true },
  { name: 'Transport', emoji: '🚇', color: '#2f6bff', core: true },
  { name: 'Bills & Utilities', emoji: '💡', color: '#7b5cff', core: true },
  { name: 'Shopping', emoji: '🛍️', color: '#ff6b9d', core: true },
  { name: 'Health', emoji: '💊', color: '#00b8d9', core: true },
  { name: 'Subscriptions', emoji: '🔁', color: '#e5484d', core: true },
  { name: 'Income', emoji: '💰', color: '#12a150', core: true },

  // Suggested — offered in Settings, added on tap.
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

/** The categories a first run starts with. */
export function coreCategories(): SuggestedCategory[] {
  return SUGGESTED_CATEGORIES.filter((c) => c.core);
}

/** Which suggestions are still worth offering, given what the user already has.

    Match is on name, case-insensitively, against top-level categories only: a
    subcategory called Coffee under Food & Dining does not mean the top-level
    Coffee suggestion should be hidden, and offering to add something already
    present would just fail the duplicate check when tapped.

    Passing the catalogue in keeps this pure and testable without importing the
    list into the test. */
export function remainingSuggestions(
  existingNames: readonly string[],
  catalogue: readonly SuggestedCategory[] = SUGGESTED_CATEGORIES,
): SuggestedCategory[] {
  const have = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return catalogue.filter((c) => !have.has(c.name.trim().toLowerCase()));
}

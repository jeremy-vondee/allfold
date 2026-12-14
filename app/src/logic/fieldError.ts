/** Which field a refusal belongs to.

    A mutation refuses with a sentence — "Give the wallet a name.", "Enter an
    amount." — and the editor shows it as one `Notice` at the foot of the sheet.
    The user then has to work out which of a dozen boxes it means, and on a
    scrolled form the box may not even be on screen.

    The sentence already names its field, so this reads it back out rather than
    asking every mutation to carry a second, structural field key through the
    `Result` type. One table, one place, and the wording and the field it points
    at cannot drift apart unnoticed — a test pins every message the mutation
    layer can produce to a field or to `null`.

    `null` means "not a field": a refusal about a missing record, a deleted
    wallet, an action that is not allowed. Those stay in the `Notice` alone,
    because marking an input red for "that account no longer exists" would point
    at a box the user cannot fix. */
export type FieldKey =
  | 'name'
  | 'amount'
  | 'date'
  | 'price'
  | 'quantity'
  | 'rate'
  | 'currency'
  | 'account'
  | 'category'
  | 'parent'
  | 'wallet'
  | 'instrument'
  | 'fee'
  | 'limit'
  | 'balance'
  | 'arrives'
  | 'days'
  | 'principal'
  | 'face'
  | 'weight'
  | 'penalty';

/** A refusal about a record that is gone, or an action that is not allowed, is
    not about a box. These are tested **before** the field patterns: "That
    account no longer exists." names an account, and the account pattern would
    otherwise file it as a field error and paint a box the user cannot fix. */
const NOT_A_FIELD =
  /no longer exists|does not exist|does not belong|has not matured|there is nothing|only hold |has no date|has no amount|^That is not a currency|is (already in|not in) the bin|last live category|budget still uses|^Delete the category|^A category cannot|parent category is deleted|^Only Stock holdings|^A pie is a stock mix|^A pie needs|^Every slice needs|belong in an investment account|^One of |^The account the money|^There is no budget|^That trade’s position|^Choose what to roll over|^Add at least one holding|^A trade is a buy or a sell/i;

/** The patterns, tried in order. The first that matches wins, so a specific
    message must come before the general one it would otherwise fall into —
    "Enter a valid conversion fee." is a fee, not an amount. */
const RULES: readonly [FieldKey, RegExp][] = [
  ['balance', /^Enter the balance/i],
  ['arrives', /^Enter what arrives/i],
  ['quantity', /\bquantity\b/i],
  ['price', /average price|valid price|valid limit/i],
  ['fee', /\bfee\b/i],
  ['days', /how long the new term/i],
  ['weight', /\bweight\b/i],
  ['principal', /\bprincipal\b/i],
  ['face', /\bface value\b/i],
  ['rate', /\brate\b/i],
  ['penalty', /^Enter the penalty/i],
  ['name', /^Give (the|a) .* a name|^Enter a name/i],
  ['name', /already exists/i],
  ['date', /^Pick (a|the) date|^That day is in the future/i],
  ['currency', /currency/i],
  ['category', /category/i],
  ['parent', /parent category/i],
  ['wallet', /wallet/i],
  ['instrument', /instrument/i],
  ['account', /account/i],
  ['amount', /^Enter an? (amount|payment)|amount greater than zero|payment greater than zero/i],
];

/** The field a refusal sentence is about, or `null` when it is not about one
    field at all. */
export function fieldFor(message: string): FieldKey | null {
  const m = message.trim();
  if (NOT_A_FIELD.test(m)) return null;
  for (const [key, re] of RULES) if (re.test(m)) return key;
  return null;
}

/** The refusal for one field, or `undefined` when the error belongs elsewhere.

    Editors read this per `Field` so the red border and the reason under it can
    never disagree: both are the same `error` string, filtered by the same key. */
export function errorFor(error: string | null | undefined, key: FieldKey): string | undefined {
  if (!error) return undefined;
  return fieldFor(error) === key ? error : undefined;
}

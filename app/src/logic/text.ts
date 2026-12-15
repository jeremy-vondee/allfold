/* Allfold — text rules.

   Pure string helpers, kept out of the UI so they can be tested. `forms.tsx`
   imports them; nothing here touches React. */

/** Raise the first letter of a string, leaving the rest exactly as typed.

    The keyboard's own `autoCapitalize` does nothing in the web build, so a name
    typed in lower case is raised here instead. Two details matter:

    - Leading non-letters are skipped, so a name that starts with an emoji or a
      number still gets a capital ("  hello" → "  Hello", "123abc" → "123Abc").
    - It is **idempotent**. A text field runs this on every keystroke over the
      whole accumulated value, so a version that uppercased the first *lowercase*
      letter would raise a fresh letter each key and "Investments" would arrive
      as "INVESTMENTS". Uppercasing the first *letter* — a no-op once it is
      already capital — makes repeated application safe. */
export function capitalise(v: string): string {
  const i = v.search(/[a-zA-Z]/);
  if (i === -1) return v;
  return v.slice(0, i) + v[i].toUpperCase() + v.slice(i + 1);
}

/** The plural of a lower-case count noun, for labels built from a count.

    `CappedList`'s reveal button and a row's subtitle both append a plural to a
    noun ("3 categories hidden"), and a bare `+ 's'` reads "categorys". The rules
    are the ordinary English ones: a consonant before `y` takes `-ies`, a sibilant
    ending takes `-es`, everything else takes `-s`. It only ever sees the app's
    own short labels, so it stays this small on purpose. */
export function plural(noun: string, count: number): string {
  if (count === 1) return noun;
  if (/[^aeiou]y$/.test(noun)) return `${noun.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/.test(noun)) return `${noun}es`;
  return `${noun}s`;
}

/* Words that are already correct in capitals, so a sentence-cased label keeps
   them: a currency code, an acronym, a tax name. Everything else in an
   all-capitals label is shouted by accident. */
const KEEP_CAPS = new Set([
  'PIN', 'ETF', 'ISIN', 'ID', 'AI', 'API', 'OTP', 'FX', 'AER', 'APR', 'VAT',
  'ISA', 'YTD', 'UK', 'US', 'EU', 'CSV', 'PDF', 'QIF', 'OFX', 'XLSX', 'JSON',
  'GBP', 'USD', 'EUR', 'NGN', 'JPY', 'CAD', 'AUD', 'CHF', 'CNY', 'INR', 'ZAR',
  'AED', 'SEK', 'NOK', 'DKK', 'PLN', 'BRL', 'MXN', 'KRW', 'SGD', 'HKD', 'NZD',
  'TRY',
]);

/** Sentence case a label that was written in capitals.

    A section head reading "BUDGETED THIS MONTH" is a house style, not a fact;
    sentence case is what iOS uses for a label and it is the single strongest
    "generated template" tell in a UI. This converts the *display*, so the copy
    stays as written and a mixed-case label is returned untouched — the app's
    own sentences must never be re-cased by accident. Acronyms and currency
    codes survive (`PIN`, `GBP`), because lower-casing "Pin" or "gbp" is worse
    than leaving the label shouted. */
export function sentenceCase(text: string): string {
  if (/[a-z]/.test(text)) return text;
  const kept: string[] = [];
  const masked = text.replace(/\b[A-Z]{2,}\b/g, (word) => {
    if (!KEEP_CAPS.has(word)) return word;
    kept.push(word);
    return `\u0000${kept.length - 1}\u0000`;
  });
  const lowered = masked.toLowerCase().replace(/^([^a-z]*)([a-z])/, (_, lead, first) => lead + first.toUpperCase());
  return lowered.replace(/\u0000(\d+)\u0000/g, (_, i) => kept[Number(i)]);
}

/** A name to greet someone by, from the address Google gave us.

    The id token's `name` claim is the real answer, but a token minted before
    sign-in asked for the `profile` scope carries none — and a signed-in card
    reading "Your account" is a card that does not know who it belongs to. The
    local part is the best evidence there is: `jeremy.vondee@…` is
    "Jeremy Vondee". Separators (`.`, `_`, `-`, `+`) become spaces and each word
    is capitalised; digits and a stray `+tag` are kept, because guessing which
    parts are noise is worse than showing them. No `@` means no address, and the
    caller falls back to its own words. */
export function nameFromEmail(email: string): string {
  const local = email.split('@')[0]?.trim() ?? '';
  if (!local || !email.includes('@')) return '';
  return local
    .split(/[._\-+\s]+/)
    .filter(Boolean)
    .map((word) => capitalise(word))
    .join(' ');
}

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

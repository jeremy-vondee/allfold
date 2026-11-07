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

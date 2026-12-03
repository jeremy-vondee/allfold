/* Allfold — typing an amount into a field.

   A money field should show the figure the way the rest of the app writes money:
   thousands grouped, and the currency's own decimal places — `2,000.00`, `50.00`,
   `¥52,000`. An input that took `2000` and showed `2000` made the user read the
   same figure twice, in two shapes, and the second reading is where a slipped
   zero goes unnoticed.

   Two rules, and they are why this is not `toLocaleString` on every keystroke:

   1. **The value stays canonical.** The editor's state is `2000` or `2000.5`,
      never `2,000.00` — `Number('2,000.00')` is `NaN`, and every editor parses
      what the field hands it. Only the *display* is grouped and padded.
   2. **The caret is placed, not left to the platform.** A field that always shows
      `.00` puts the next typed digit *after* the decimals unless the caret is put
      back at the end of the digits the user has actually typed. That is the whole
      job of `amountEdit`, and it is why the edit is computed from the difference
      between what was on screen and what the platform produced.

   The currency decides the decimals — two for pounds, none for yen and won, three
   for the Gulf dinars — through `decimalsFor`, the one source used everywhere
   else. */

import { decimalsFor } from '../data/currencies.ts';
import type { CurrencyCode } from '../types.ts';

/** One edit of an amount field: the canonical value to store, the text to show,
    where the caret goes afterwards, and whether the user is in the decimals. */
export interface AmountEdit {
  value: string;
  text: string;
  caret: number;
  /** True while the caret is in the fraction: the field then shows the digits as
      typed instead of padding them, or deleting one would look like nothing
      happened — `2,000.50` minus a digit is `2,000.5`, which pads straight back
      to `2,000.50`. */
  frac: boolean;
}

const isDigit = (c: string) => c >= '0' && c <= '9';

function digitsOf(s: string): string {
  return s.replace(/\D/g, '');
}

/** `2000` -> `2,000`. */
function group(int: string): string {
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function split(value: string): { int: string; frac: string } {
  const [i = '', f = ''] = value.split('.');
  return { int: digitsOf(i), frac: digitsOf(f) };
}

/** The figure as the field shows it: grouped, and padded to the currency's
    decimals. An empty field stays empty — a placeholder is not a figure. */
export function amountDisplay(value: string, currency: CurrencyCode): string {
  if (value === '') return '';
  const dec = decimalsFor(currency);
  const { int, frac } = split(value);
  const whole = int === '' ? '0' : group(int);
  if (dec === 0) return whole;
  return `${whole}.${frac.slice(0, dec).padEnd(dec, '0')}`;
}

/** The figure while its decimals are being edited: grouped, but with only the
    digits typed — no padding, so a deletion is visible. */
export function amountEditing(value: string, currency: CurrencyCode): string {
  if (value === '') return '';
  const { int, frac } = split(value);
  const whole = int === '' ? '0' : group(int);
  if (decimalsFor(currency) === 0) return whole;
  return frac === '' ? `${whole}.` : `${whole}.${frac}`;
}

/** The index just after the `n`th digit of the text, separators included. */
function indexAfterDigits(text: string, n: number): number {
  if (n <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (isDigit(text[i])) {
      seen += 1;
      if (seen === n) return i + 1;
    }
  }
  return text.length;
}

/** A whole-text read: what a paste, an autofill or an edit the diff cannot explain
    comes down to. Commas and spaces are dropped, a second decimal point is
    ignored, and the fraction is capped at the currency's decimals. */
function fromText(text: string, dec: number): { int: string; frac: string; part: 'int' | 'frac'; at: number } {
  const clean = text.replace(/[^\d.]/g, '');
  const dot = clean.indexOf('.');
  const int = digitsOf(dot === -1 ? clean : clean.slice(0, dot));
  const frac = dot === -1 ? '' : digitsOf(clean.slice(dot + 1)).slice(0, dec);
  const part: 'int' | 'frac' = dot === -1 || dec === 0 ? 'int' : 'frac';
  return { int, frac, part, at: part === 'frac' ? frac.length : int.length };
}

/** Apply one edit to an amount field.

    `value` is what the field held (canonical), `nextText` is what the platform
    produced, `caret` is where the caret was *before* the keystroke, and the result
    is what to store, what to show, and where to put the caret.

    The caret is passed rather than guessed from the difference between the two
    texts, because the padding makes the difference ambiguous: in `0.50` with the
    caret after the 5, typing `0` produces `0.500`, which differs from the old text
    only at the very end — indistinguishable from typing at the end of the string.
    The caret says which it was.

    An edit that is not a single insertion or deletion — a paste, an IME replacing
    a word — is read whole instead, so the field always ends in a valid canonical
    string whatever the platform did. */
export function amountEdit(
  value: string,
  nextText: string,
  caret: number,
  currency: CurrencyCode,
  editingFrac = false,
): AmountEdit {
  const dec = decimalsFor(currency);
  // Diffed against what the field is actually showing: while the decimals are
  // being edited that is the unpadded form, and comparing with the padded one
  // would read a keystroke as no change at all.
  const prevText = editingFrac ? amountEditing(value, currency) : amountDisplay(value, currency);
  const render = (int: string, frac: string, part: 'int' | 'frac', at: number): AmountEdit => {
    const whole = int === '' && (part === 'frac' || frac !== '') ? '0' : int;
    const canonical =
      whole === '' ? '' : whole + (dec > 0 && (part === 'frac' || frac !== '') ? `.${frac}` : '');
    const text = amountDisplay(canonical, currency);
    const dotAt = text.indexOf('.');
    const intLen = digitsOf(dotAt === -1 ? text : text.slice(0, dotAt)).length;
    const place = part === 'frac' ? Math.min(at, dec) : Math.min(at, intLen);
    const where =
      part === 'frac' && dec > 0 && dotAt >= 0 ? dotAt + 1 + place : indexAfterDigits(text, place);
    return { value: canonical, text, caret: where, frac: part === 'frac' };
  };

  const at = Math.max(0, Math.min(caret, prevText.length));
  if (nextText === prevText)
    return {
      value,
      text: prevText,
      caret: at,
      frac: prevText.includes('.') && at > prevText.indexOf('.'),
    };
  if (nextText === '') return { value: '', text: '', caret: 0, frac: false };

  // Exactly one character inserted at the caret, or one removed beside it.
  let inserted = '';
  let removed = '';
  /** Where in the text the deleted character was: the one before the caret for a
      backspace, the one under it for a forward delete. */
  let rmAt = -1;
  if (
    nextText.length === prevText.length + 1 &&
    nextText.slice(0, at) + nextText.slice(at + 1) === prevText
  ) {
    inserted = nextText[at];
  } else if (
    nextText.length === prevText.length - 1 &&
    at > 0 &&
    nextText.slice(0, at - 1) + prevText[at - 1] + nextText.slice(at - 1) === prevText
  ) {
    removed = prevText[at - 1];
    rmAt = at - 1;
  } else if (
    nextText.length === prevText.length - 1 &&
    nextText.slice(0, at) + prevText[at] + nextText.slice(at) === prevText
  ) {
    removed = prevText[at];
    rmAt = at;
  } else {
    // Not a single keystroke: a paste, an autofill, an IME replacing the text.
    const whole = fromText(nextText, dec);
    return render(whole.int, whole.frac, whole.part, whole.at);
  }

  const { int, frac } = split(value);
  const dot = dec > 0 ? prevText.indexOf('.') : -1;
  let part: 'int' | 'frac' = dot >= 0 && at > dot ? 'frac' : 'int';
  let index = part === 'frac' ? digitsOf(prevText.slice(dot + 1, at)).length : digitsOf(prevText.slice(0, at)).length;
  let intD = int;
  let fracD = frac.slice(0, dec);

  // Removing the point drops the fraction: the user asked for whole units again,
  // and keeping digits they can no longer see would leave the figure half-deleted.
  if (removed === '.') return render(intD, '', 'int', intD.length);

  if (removed !== '') {
    // The caret is placed where the deleted character was, which is not where it
    // is for an insertion: a backspace leaves it one digit earlier.
    const rPart: 'int' | 'frac' = dot >= 0 && rmAt > dot ? 'frac' : 'int';
    const rIdx =
      rPart === 'frac'
        ? digitsOf(prevText.slice(dot + 1, rmAt)).length
        : digitsOf(prevText.slice(0, rmAt)).length;
    if (rPart === 'frac') {
      if (rIdx < fracD.length) fracD = fracD.slice(0, rIdx) + fracD.slice(rIdx + 1);
      part = 'frac';
      index = rIdx;
    } else if (rIdx < intD.length) {
      intD = intD.slice(0, rIdx) + intD.slice(rIdx + 1);
      part = 'int';
      index = rIdx;
    } else {
      if (intD.length > 0) intD = intD.slice(1);
      part = 'int';
      index = 0;
    }
  }

  if (inserted === '.') {
    if (dec > 0) {
      part = 'frac';
      index = fracD.length;
    }
  } else if (isDigit(inserted)) {
    if (part === 'frac') {
      if (index > fracD.length) {
        // The caret was past the digits the user typed, in the padding: they are
        // still typing whole units, which is the till behaviour the field is for.
        intD += inserted;
        index = intD.length;
        part = 'int';
      } else if (index < dec) {
        fracD = fracD.slice(0, index) + inserted + fracD.slice(index);
        index += 1;
      }
    } else {
      intD = intD.slice(0, index) + inserted + intD.slice(index);
      index += 1;
    }
  }

  // A leading zero is not a figure: `007` is `7`, but `0` is still `0`, and an
  // empty integer with a fraction is `0.50` rather than `.50`.
  intD = intD.replace(/^0+(?=\d)/, '');
  return render(intD, fracD, part, index);
}

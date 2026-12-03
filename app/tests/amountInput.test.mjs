/* Typing an amount: grouped, and with the currency's decimals.

   The field shows `2,000.00` while the editor's state stays `2000`, and the caret
   sits at the end of the digits the user has typed — not after the padding, or the
   next digit would land in the decimals. Every case below is a keystroke the user
   can actually make, fed as the platform would feed it: the text it would produce
   from the text on screen, not a tidy value. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { amountDisplay, amountEdit, amountEditing } from '../src/logic/amountInput.ts';

/** Type a string one key at a time, the way a phone does, and return the field. */
function type(keys, currency = 'GBP', from = '') {
  let value = from;
  let frac = false;
  let caret = amountDisplay(from, currency).length;
  for (const key of keys) {
    const text = frac ? amountEditing(value, currency) : amountDisplay(value, currency);
    // The platform applies the keystroke at the caret, in the text on screen.
    const at = Math.min(caret, text.length);
    const next = text.slice(0, at) + key + text.slice(at);
    const r = amountEdit(value, next, at, currency, frac);
    value = r.value;
    caret = r.caret;
    frac = r.frac;
  }
  return { value, text: frac ? amountEditing(value, currency) : amountDisplay(value, currency), caret };
}

/** Press backspace at the caret. */
function backspace(value, caret, currency = 'GBP') {
  const text = amountDisplay(value, currency);
  const at = Math.min(caret, text.length);
  const next = text.slice(0, Math.max(0, at - 1)) + text.slice(at);
  return amountEdit(value, next, at, currency);
}

test('the display groups thousands and pads the currency’s decimals', () => {
  assert.equal(amountDisplay('2000', 'GBP'), '2,000.00');
  assert.equal(amountDisplay('50', 'GBP'), '50.00');
  assert.equal(amountDisplay('0', 'GBP'), '0.00');
  assert.equal(amountDisplay('', 'GBP'), '', 'an empty field is not 0.00');
  assert.equal(amountDisplay('12.5', 'GBP'), '12.50');
  assert.equal(amountDisplay('1234567.891', 'GBP'), '1,234,567.89');
  assert.equal(amountDisplay('52000', 'JPY'), '52,000', 'yen has no decimals');
  assert.equal(amountDisplay('1.234', 'KWD'), '1.234', 'the dinar has three');
  assert.equal(amountDisplay('1234567', 'NGN'), '1,234,567.00');
});

test('typing 2000 gives 2,000.00, with the caret before the decimals', () => {
  const r = type(['2', '0', '0', '0']);
  assert.equal(r.value, '2000');
  assert.equal(r.text, '2,000.00');
  assert.equal(r.caret, 5, 'after the last typed digit, not after the padding');
});

test('typing 50 gives 50.00', () => {
  const r = type(['5', '0']);
  assert.equal(r.value, '50');
  assert.equal(r.text, '50.00');
  assert.equal(r.caret, 2);
});

test('the decimals can be typed, and stop at the currency’s count', () => {
  const r = type(['5', '0', '.', '2', '5', '9']);
  assert.equal(r.value, '50.25', 'a third decimal is refused, not rounded');
  assert.equal(r.text, '50.25');
  assert.equal(r.caret, 5);
});

test('a currency with no decimals ignores the point', () => {
  const r = type(['5', '2', '0', '0', '0', '.'], 'JPY');
  assert.equal(r.value, '52000');
  assert.equal(r.text, '52,000');
});

test('a three-decimal currency keeps three', () => {
  const r = type(['1', '.', '2', '3', '4'], 'KWD');
  assert.equal(r.value, '1.234');
  assert.equal(r.text, '1.234');
});

test('backspace removes the digit before the caret, then the point', () => {
  const typed = type(['5', '0']);
  const one = backspace(typed.value, typed.caret);
  assert.equal(one.value, '5');
  assert.equal(one.text, '5.00');
  assert.equal(one.caret, 1);

  const withFrac = type(['5', '0', '.', '2', '5']);
  const two = backspace(withFrac.value, withFrac.caret);
  assert.equal(two.value, '50.2', 'the fraction loses its last digit');

  const whole = backspace('50', 2);
  assert.equal(whole.value, '5', 'a figure typed in full still deletes one digit');
});

test('clearing the field leaves it empty, not 0.00', () => {
  const r = amountEdit('50', '', 2, 'GBP');
  assert.equal(r.value, '');
  assert.equal(r.text, '');
  assert.equal(r.caret, 0);
});

test('a paste is read whole', () => {
  const r = amountEdit('', '1,234.56', 0, 'GBP');
  assert.equal(r.value, '1234.56');
  assert.equal(r.text, '1,234.56');
  assert.equal(r.caret, 8);

  const messy = amountEdit('', '£ 2 000,75', 0, 'GBP');
  assert.equal(messy.value, '200075', 'the comma is not a decimal point here');
});

test('a digit typed in the middle lands where the caret was', () => {
  // 2,000.00 with the caret after "2," — typing 5 must give 2,500.00.
  const r = amountEdit('2000', '2,5000.00', 2, 'GBP');
  assert.equal(r.value, '25000');
  assert.equal(r.text, '25,000.00');
  assert.equal(r.caret, 2, 'the caret stays after the digit just typed');
});

test('leading zeros do not accumulate', () => {
  const r = type(['0', '0', '5']);
  assert.equal(r.value, '5');
  assert.equal(r.text, '5.00');
});

test('a fraction typed with no whole part is nought-point-something', () => {
  const r = type(['.', '5', '0']);
  assert.equal(r.value, '0.50');
  assert.equal(r.text, '0.50');
});

test('an existing figure can be extended', () => {
  // The field opens on 12.50; typing 5 at the caret (end of the whole part)
  // must not become 12.505.
  const r = amountEdit('12.5', '12.500', 5, 'GBP');
  assert.equal(r.value, '120.5', 'a digit typed past the padding is another whole digit, and the fraction stays');
});

test('every amount field in the app is a money field', () => {
  // A field whose placeholder is `0.00` is asking for money, so it must carry the
  // currency: without it the user types `2000` and sees `2000`, which is the
  // shape this whole module exists to end. A new amount field that forgets the
  // prop is the regression, and this names the file.
  const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'screens');
  const missing = [];
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.tsx')) continue;
    const src = readFileSync(join(dir, file), 'utf8');
    for (const block of src.match(/<TextField\b[\s\S]*?\/>/g) ?? []) {
      if (block.includes('placeholder="0.00"') && !block.includes('money=')) {
        missing.push(`${file}: ${block.replace(/\s+/g, ' ').slice(0, 80)}`);
      }
    }
  }
  assert.deepEqual(missing, [], 'an amount field must pass its currency as `money`');
});

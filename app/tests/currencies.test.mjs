import test from 'node:test';
import assert from 'node:assert/strict';

import { articleFor, suggestedCurrency } from '../src/data/currencies.ts';

/* ---------------- article ---------------- */

test('a currency code takes the article its first letter sounds', () => {
  // Vowel sounds.
  assert.equal(articleFor('AED'), 'an');
  assert.equal(articleFor('INR'), 'an');
  assert.equal(articleFor('NGN'), 'an');
  assert.equal(articleFor('XOF'), 'an');
  // Consonant sounds.
  assert.equal(articleFor('GBP'), 'a');
  assert.equal(articleFor('JPY'), 'a');
  // Read as a word, not spelled out, so a consonant sound despite the vowel
  // letter — this is the pair that made "a AED wallet" ship.
  assert.equal(articleFor('EUR'), 'a');
  assert.equal(articleFor('USD'), 'a');
  assert.equal(articleFor('AUD'), 'an', 'AUD is read "ay-you-dee"');
});

/* ---------------- region suggestion ---------------- */

test('the suggested currency comes from the device locale, not the network', () => {
  // The suggestion is a device read only; there is no location lookup anywhere
  // in the app, which is why a VPN cannot change it. Pin a few locales.
  const original = globalThis.navigator;
  const withLang = (lang) => {
    Object.defineProperty(globalThis, 'navigator', { value: { language: lang }, configurable: true });
    return suggestedCurrency();
  };
  try {
    assert.equal(withLang('en-GB'), 'GBP');
    assert.equal(withLang('en-US'), 'USD');
    assert.equal(withLang('de-DE'), 'EUR');
    assert.equal(withLang('ja-JP'), 'JPY');
  } finally {
    if (original === undefined) delete globalThis.navigator;
    else Object.defineProperty(globalThis, 'navigator', { value: original, configurable: true });
  }
});

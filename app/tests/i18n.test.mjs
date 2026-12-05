import assert from 'node:assert/strict';
import test from 'node:test';
import { CATALOGUE_KEYS, LANGUAGES, translate } from '../src/logic/i18n.ts';

test('every language defines every key', () => {
  // A missing key falls back to English at runtime, which means a gap would ship
  // as a half-English screen and nobody would see it. The parity check is what
  // stops the fallback becoming the normal path.
  for (const lang of LANGUAGES) {
    for (const key of CATALOGUE_KEYS) {
      const text = translate(lang.code, key);
      assert.ok(text && text.trim().length > 0, `${lang.code} is missing ${key}`);
      assert.notEqual(text, key, `${lang.code} falls back to the key for ${key}`);
    }
  }
});

test('each translation is really a translation, not a copy of English', () => {
  // A handful of words are spelled the same in English and the target language —
  // "Budgets", "Notifications", "Transaction" — so the check is a share, not a
  // per-key allowlist that would grow a line every time one of those appears.
  // Measured today: 9 of ~180 keys are genuinely identical (Budgets,
  // Notifications, Transaction, Diagnostics, the minute labels, a product name),
  // so the line sits a little above that at 8%.
  for (const lang of LANGUAGES.filter((l) => l.code !== 'en')) {
    const same = CATALOGUE_KEYS.filter(
      (key) => translate(lang.code, key) === translate('en', key),
    );
    const share = same.length / CATALOGUE_KEYS.length;
    assert.ok(
      share < 0.08,
      `${lang.code} copies English for ${same.length} keys (${Math.round(share * 100)}%): ${same.join(', ')}`,
    );
  }
});

test('placeholders are filled and unknown ones are left alone', () => {
  assert.match(translate('en', 'security.wipe', { n: 10 }), /10/);
  assert.match(translate('fr', 'security.wipe', { n: 10 }), /10/);
  assert.match(translate('es', 'account.lastBackedUp', { when: '1 Nov' }), /1 Nov/);
  assert.equal(translate('en', 'security.wipe', {}).includes('{n}'), true);
});

test('an unknown language falls back to English rather than a blank screen', () => {
  assert.equal(translate('de', 'tab.settings'), 'Settings');
});

test('only English, French and Spanish are offered, and all three are ready', () => {
  assert.deepEqual(
    LANGUAGES.map((l) => l.code),
    ['en', 'fr', 'es'],
  );
  for (const lang of LANGUAGES) assert.equal(lang.ready, true);
});

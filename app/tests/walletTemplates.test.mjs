/* Allfold — wallet template tests.

   The rule worth pinning is that a template never collides with a wallet the
   user already has, and that the investments template is the one that sets the
   investments flag. Getting either wrong means a one-tap button that fails.

   Run with: npm test */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { WALLET_TEMPLATES, remainingTemplates } from '../src/data/walletTemplates.ts';

test('every template fills in all four fields', () => {
  for (const t of WALLET_TEMPLATES) {
    assert.ok(t.name.trim().length > 0, 'a template has no name');
    assert.ok(t.emoji.trim().length > 0, `${t.name} has no emoji`);
    assert.match(t.tint, /^#[0-9a-f]{6}$/i, `${t.name} has a bad colour`);
    assert.ok(t.note.trim().length > 0, `${t.name} has no note`);
  }
});

test('template names are unique', () => {
  const seen = new Set();
  for (const t of WALLET_TEMPLATES) {
    const key = t.name.trim().toLowerCase();
    assert.ok(!seen.has(key), `duplicate template: ${t.name}`);
    seen.add(key);
  }
});

test('exactly one template is the investments one', () => {
  const inv = WALLET_TEMPLATES.filter((t) => t.investment);
  assert.equal(inv.length, 1);
  assert.equal(inv[0].name, 'Investments');
});

test('remainingTemplates hides a wallet the user already has', () => {
  const rest = remainingTemplates(['Savings']).map((t) => t.name);
  assert.ok(!rest.includes('Savings'), 'an owned wallet was still offered');
  assert.ok(rest.includes('Travel'), 'an unowned template went missing');
});

test('the template match ignores case and space', () => {
  const rest = remainingTemplates(['  savings  ', 'TRAVEL']).map((t) => t.name);
  assert.ok(!rest.includes('Savings'));
  assert.ok(!rest.includes('Travel'));
});

test('an empty app is offered every template', () => {
  assert.equal(remainingTemplates([]).length, WALLET_TEMPLATES.length);
});

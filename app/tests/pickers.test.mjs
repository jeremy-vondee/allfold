import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/* A dropdown over the user's own accounts does not search. Accounts are a short
   list of names the user chose, so a search box is a field to fill in before
   reading six rows — the owner removed it from the From/To pickers and it came
   back on the planned-payment editor. Currency pickers keep theirs: 166 codes
   is a list nobody scrolls. */

const files = readdirSync(new URL('../src/screens', import.meta.url))
  .filter((f) => f.endsWith('.tsx'))
  .map((f) => `src/screens/${f}`)
  .concat(['src/ui/forms.tsx']);

const ACCOUNT_OPTIONS = /accounts\.map|accountOptions|toAccountChoices|accountOptionsFor/;

test('an account picker does not offer a search box', () => {
  const offenders = [];
  for (const file of files) {
    const lines = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (!line.includes('<ListPicker')) return;
      const block = lines.slice(i, i + 14).join('\n');
      if (ACCOUNT_OPTIONS.test(block) && !block.includes('searchable={false}')) {
        offenders.push(`${file}:${i + 1}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
});

test('a currency picker keeps its search box', () => {
  for (const file of files) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    for (const block of src.split('<ListPicker').slice(1)) {
      const head = block.split('</Field>')[0];
      if (head.includes('currencyOptions(') || head.includes('currencyChoiceOptions(')) {
        assert.ok(!head.includes('searchable={false}'), `${file}: a currency list needs its search`);
      }
    }
  }
});

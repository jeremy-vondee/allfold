/* The working agreement must survive a new session, a new clone and a new tool.

   Instructions only persist if they are tracked and reachable from the file each
   tool reads first. `AGENTS.md` is read by Codex and OpenHands, `CLAUDE.md` by
   Claude Code, and both point at `.agents/WORKING-AGREEMENT.md`. The memory folder
   (`.openhands/`) is gitignored, so it cannot be the only copy: a fresh clone
   would lose it. This test fails if the agreement is deleted, emptied, or stops
   being reachable from an entry point, which is the way this kind of file rots. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url).pathname;
const read = (path) => readFileSync(`${ROOT}${path}`, 'utf8');

const RULES = [
  'Think before coding',
  'Minimum code',
  'Surgical changes',
  'Verifiable goal',
];

test('the working agreement is tracked, complete and reachable', () => {
  const agreement = read('.agents/WORKING-AGREEMENT.md');

  assert.match(agreement, /^# Working agreement/m);
  for (const rule of RULES) {
    assert.ok(agreement.includes(rule), `agreement is missing the rule: ${rule}`);
  }
  assert.match(agreement, /Definition of done/);

  for (const entry of ['AGENTS.md', 'CLAUDE.md']) {
    assert.ok(
      read(entry).includes('.agents/WORKING-AGREEMENT.md'),
      `${entry} must point at .agents/WORKING-AGREEMENT.md`,
    );
  }
});

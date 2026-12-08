import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  decodeInvite,
  encodeInvite,
  inviteBase,
  inviteLink,
  inviteShortLink,
  isInviteCode,
  newInviteCode,
  readInviteLink,
} from '../src/logic/invite.ts';

const goal = {
  name: 'Japan 2027',
  target: 6000,
  currency: 'GBP',
  due: '2027-06-01',
  from: 'Jeremy',
};

test('a code is two groups of four, from the readable alphabet', () => {
  const code = newInviteCode();
  assert.match(code, /^[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.ok(!/[01OIL5S]/.test(code), 'no confusable characters');
  assert.ok(isInviteCode(code));
});

test('a code is read case-insensitively, and a bare code is not an invite', () => {
  const code = newInviteCode();
  assert.ok(isInviteCode(`  ${code.toLowerCase()} `));
  assert.equal(readInviteLink(code), undefined, 'no payload, no invite');
});

test('a code generated from a pinned random is reproducible', () => {
  assert.equal(newInviteCode(() => 0), '2222-2222');
  assert.equal(newInviteCode(() => 0.999999), 'ZZZZ-ZZZZ');
});

test('the payload round-trips the goal', () => {
  assert.deepEqual(decodeInvite(encodeInvite(goal)), goal);
});

test('a link carries the code and the goal', () => {
  const link = inviteLink('7K3Q-2M9X', goal, 'https://allfold.app');
  assert.equal(
    link,
    `https://allfold.app/#/join/7K3Q-2M9X?d=${encodeInvite(goal)}`,
  );
  const read = readInviteLink(link);
  assert.equal(read?.code, '7K3Q-2M9X');
  assert.deepEqual(read?.goal, goal);
});

test('the short link names the code and carries no payload', () => {
  const short = inviteShortLink('7k3q-2m9x', 'https://allfold.app/');
  assert.equal(short, 'https://allfold.app/#/join/7K3Q-2M9X');
  assert.equal(readInviteLink(short), undefined, 'a label is not an invite');
});

test('a base URL with a trailing slash does not double it', () => {
  assert.ok(inviteLink('7K3Q-2M9X', goal, 'https://allfold.app/').includes('app/#/join/'));
});

test('a link with no payload is refused, because there is nothing to show', () => {
  assert.equal(readInviteLink('https://allfold.app/#/join/7K3Q-2M9X'), undefined);
});

test('anything that is not an invite reads as undefined', () => {
  for (const bad of [
    '',
    'hello',
    'https://allfold.app/',
    'https://allfold.app/#/join/NOPE',
    'https://allfold.app/#/join/7K3Q-2M9X?d=%7B',
  ]) {
    assert.equal(readInviteLink(bad), undefined, bad);
  }
});

test('a tampered payload is refused rather than half-trusted', () => {
  const encode = (body) => encodeURIComponent(JSON.stringify(body));
  const base = { v: 1, n: 'Trip', t: 100, c: 'GBP', d: '2027-06-01', f: 'Ada' };
  assert.ok(decodeInvite(encode(base)));

  assert.equal(decodeInvite(encode({ ...base, v: 2 })), undefined, 'unknown version');
  assert.equal(decodeInvite(encode({ ...base, n: '' })), undefined, 'no name');
  assert.equal(decodeInvite(encode({ ...base, n: 'x'.repeat(200) })), undefined, 'huge name');
  assert.equal(decodeInvite(encode({ ...base, c: 'XXX' })), undefined, 'unknown currency');
  assert.equal(decodeInvite(encode({ ...base, d: '2027-6-1' })), undefined, 'not a date');
  assert.equal(decodeInvite(encode({ ...base, t: 0 })), undefined, 'no target');
  assert.equal(decodeInvite(encode({ ...base, t: -5 })), undefined, 'negative target');
  assert.equal(decodeInvite(encode({ ...base, t: 1e13 })), undefined, 'absurd target');
  assert.equal(decodeInvite(encode({ ...base, t: '100' })), undefined, 'target as text');
});

test('the base URL comes from the build, and has a fallback', () => {
  const before = process.env.EXPO_PUBLIC_APP_URL;
  try {
    delete process.env.EXPO_PUBLIC_APP_URL;
    assert.equal(inviteBase(), 'https://allfold.app');
    process.env.EXPO_PUBLIC_APP_URL = 'https://preview.example/';
    assert.equal(inviteBase(), 'https://preview.example/');
    assert.ok(inviteLink('7K3Q-2M9X').startsWith('https://preview.example/#/join/'));
  } finally {
    if (before === undefined) delete process.env.EXPO_PUBLIC_APP_URL;
    else process.env.EXPO_PUBLIC_APP_URL = before;
  }
});

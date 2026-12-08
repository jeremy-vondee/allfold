import assert from 'node:assert/strict';
import test from 'node:test';
import { pageFor } from '../src/pages.js';

test('the public pages answer, and only those paths', () => {
  for (const path of ['/', '/home', '/privacy', '/terms']) {
    const html = pageFor(path);
    assert.ok(html && html.startsWith('<!doctype html>'), `${path} is not a page`);
  }
  for (const path of ['/latest', '/health', '/nope']) {
    assert.equal(pageFor(path), null, `${path} should not be a page`);
  }
});

test('a page carries no script tag, so there is nothing to execute', () => {
  // The policy text mentions "third-party scripts" in prose, so this checks the
  // tag rather than the word.
  for (const path of ['/', '/privacy', '/terms']) {
    assert.ok(!/<script/i.test(pageFor(path)), `${path} carries a script tag`);
  }
});

test('the privacy page names a contact and the Google Drive scope', () => {
  const html = pageFor('/privacy');
  assert.match(html, /mailto:/);
  assert.match(html, /Drive/);
});

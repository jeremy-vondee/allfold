#!/usr/bin/env node
/* Bring local `main` up to date with `origin/main`, so a merged PR shows up
   without anyone remembering to run `git fetch && git merge`.

   This exists because the preview serves whatever `main` holds, and merging on
   GitHub never touches the local clone — so a merge looked like it "did not
   land" until the local branch was updated. `scripts/watch-build.mjs` handles
   the rebuild; this handles the fetch.

   Deliberately timid. It will only ever **fast-forward** `main`, and only when
   all of these hold:

     - the current branch is exactly `main`;
     - `origin/main` is strictly ahead of local `main` (a fast-forward), never
       diverged and never behind.

   Anything else is left untouched and the reason is printed. It never merges,
   never rebases, never stashes, never checks out, never pushes, and never
   resolves a conflict — a `git` call that could rewrite history has no place in
   a background process the user is not watching.

   A dirty tree is **not** a blanket skip. `git merge --ff-only` already refuses
   to overwrite a locally modified file and changes nothing when it does, so
   unrelated uncommitted work does not block the sync and a genuine clash is
   refused by git itself. Skipping on *any* modified file would stop the sync for
   the whole time a developer has any work in progress, which is most of it.

   Usage: node scripts/sync-main.mjs          one attempt, then exit
          node scripts/sync-main.mjs --loop   keep trying every INTERVAL_MS */
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = join(APP, '..');
const INTERVAL_MS = 20_000;

/** Run git non-interactively. `GIT_TERMINAL_PROMPT=0` makes a credential prompt
    fail fast instead of hanging the background process forever. */
function git(args, { allowFail = false } = {}) {
  try {
    return execFileSync('git', args, {
      cwd: REPO,
      encoding: 'utf8',
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (err) {
    if (allowFail) return null;
    throw err;
  }
}

function syncOnce() {
  const branch = git(['rev-parse', '--abbrev-ref', 'HEAD'], { allowFail: true });
  if (branch !== 'main') {
    console.log(`[sync-main] on '${branch}', not main — skipping`);
    return;
  }

  if (git(['fetch', 'origin', 'main'], { allowFail: true }) === null) {
    console.log('[sync-main] fetch failed (offline, or no credentials) — skipping');
    return;
  }

  const behind = Number(git(['rev-list', '--count', 'main..origin/main']) || '0');
  const ahead = Number(git(['rev-list', '--count', 'origin/main..main']) || '0');
  if (behind === 0) return; // already current — the common case, stay quiet
  if (ahead > 0) {
    // Diverged: local main has commits origin does not. A fast-forward is
    // impossible and resolving it is the user's call, never a background one.
    console.log(`[sync-main] local main and origin/main have diverged (${ahead} ahead, ${behind} behind) — skipping`);
    return;
  }

  // Strictly behind: a plain fast-forward. A locally modified file that the
  // incoming commits also touch makes git refuse — it changes nothing and exits
  // non-zero, which is exactly the behaviour wanted, so no separate dirty-tree
  // check is needed (and one would block the sync during any work in progress).
  const before = git(['rev-parse', '--short', 'HEAD']);
  if (git(['merge', '--ff-only', 'origin/main'], { allowFail: true }) === null) {
    console.log('[sync-main] fast-forward refused (uncommitted changes would be overwritten) — skipping');
    return;
  }
  const after = git(['rev-parse', '--short', 'HEAD']);
  console.log(`[sync-main] main ${before} → ${after} (${behind} commit${behind === 1 ? '' : 's'})`);
}

function main() {
  if (process.argv.includes('--loop')) {
    syncOnce();
    setInterval(syncOnce, INTERVAL_MS);
    return;
  }
  syncOnce();
}

main();

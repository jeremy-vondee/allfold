#!/usr/bin/env node
/* Rebuild the web export whenever a source file changes.

   The preview serves `dist/`, a build artifact — so a source edit is invisible
   until `expo export` runs again. This makes that automatic: change a file, and
   the bundle under `dist/` is rebuilt a second or two later, so the preview is
   never a stale build waiting on someone to remember to run the command.

   It watches the inputs the export actually reads — `src/`, `public/`,
   `assets/`, and the three files at the app root (`App.tsx`, `index.js`,
   `app.json`) — not `dist/` itself, which the build writes and would otherwise
   feed back into an endless loop.

   Usage: node scripts/watch-build.mjs [--once]
   `--once` builds and exits, for a plain (non-watching) rebuild. */
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');

// The directories the export reads. `dist/` is deliberately absent — the build
// writes it, so watching it would trigger itself forever.
const WATCH_DIRS = ['src', 'public', 'assets'].map((d) => join(APP, d));
const WATCH_FILES = ['App.tsx', 'index.js', 'app.json'].map((f) => join(APP, f));

const DEBOUNCE_MS = 250;

function build() {
  return new Promise((resolve) => {
    // `npx expo export` is the same command `npm run build:web` runs; invoking
    // it directly keeps this script's output clean of npm's own noise.
    const child = spawn('npx', ['expo', 'export', '--platform', 'web'], {
      cwd: APP,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (b) => (out += b));
    child.stderr.on('data', (b) => (out += b));
    child.on('close', (code) => {
      const stamp = new Date().toLocaleTimeString();
      if (code === 0) {
        console.log(`[watch-build] ${stamp}  rebuilt dist/`);
      } else {
        console.error(`[watch-build] ${stamp}  build failed (exit ${code})`);
        console.error(out.trim().split('\n').slice(-15).join('\n'));
      }
      resolve();
    });
  });
}

async function main() {
  if (process.argv.includes('--once')) {
    await build();
    return;
  }

  console.log('[watch-build] building once, then watching for changes…');
  await build();

  // One build at a time. A change during a build sets `pending`, and the run
  // loops once more when it finishes, so a burst of saves collapses into at
  // most one extra build rather than a queue of them.
  let building = false;
  let pending = false;
  const trigger = () => {
    if (building) {
      pending = true;
      return;
    }
    building = true;
    build().then(() => {
      building = false;
      if (pending) {
        pending = false;
        trigger();
      }
    });
  };

  let timer = null;
  const onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(trigger, DEBOUNCE_MS);
  };

  for (const dir of WATCH_DIRS) {
    watch(dir, { recursive: true }, onChange);
  }
  for (const file of WATCH_FILES) {
    watch(file, onChange);
  }

  console.log('[watch-build] watching src/, public/, assets/, App.tsx, index.js, app.json');
}

main().catch((err) => {
  console.error('[watch-build]', err);
  process.exit(1);
});

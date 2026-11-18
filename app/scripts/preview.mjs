#!/usr/bin/env node
/* Run the preview: keep `main` current, rebuild on change, and serve `dist/`.

   Three children, one command. `scripts/sync-main.mjs` fast-forwards `main` to
   `origin/main` when it is safe; `scripts/watch-build.mjs` keeps `dist/` current
   as you edit; `watch.py` serves it on the preview port and restarts the server
   if it dies. Together they remove both manual steps after a merge — the fetch
   and the rebuild — so a merged change reaches the preview on its own.

   Usage: node scripts/preview.mjs [port]   (default 12000) */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] ?? '12000';

// Each child is its own process group (`detached`), so stopping this runner can
// kill a whole tree at once — including `serve.py`, which `watch.py` spawns as a
// grandchild. Killing only the direct child would orphan that server, leaving it
// holding the port after this command is stopped.
function spawnGroup(cmd, args) {
  return spawn(cmd, args, { cwd: APP, stdio: 'inherit', detached: true });
}

const children = [
  spawnGroup('node', [join(APP, 'scripts', 'sync-main.mjs'), '--loop']),
  spawnGroup('node', [join(APP, 'scripts', 'watch-build.mjs')]),
  spawnGroup('python3', [join(APP, 'watch.py'), port]),
];

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const c of children) {
    // Negative pid targets the child's process group, not just the child.
    try { process.kill(-c.pid, 'SIGTERM'); } catch { /* already gone */ }
  }
  process.exit(code);
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
// If either half dies, the preview is broken — stop both rather than leave a
// server with no rebuilds, or a watcher writing to a dist nothing serves.
for (const c of children) c.on('exit', (code) => stop(code ?? 0));

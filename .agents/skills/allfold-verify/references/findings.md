# Allfold verification findings

Dated record of verification runs, newest first. Append; do not rewrite history.
Each entry: what was measured, the value, and the verdict. Re-runs diff against
this instead of starting from nothing.

---

## 2026-11-06 — first full run

Run after the transfer / starter-category / wallet-template / contrast work.

- **Light theme contrast** — `node scripts/contrast.mjs --theme light` reported
  3 failures on the onboarding screen, all `text2` (#667085) on a tinted surface:
  `Suggested for your region` and `£24,479,442.31` on accentSoft (#eaf0ff) at
  4.36:1, and `Pick a primary currency to start` on surface3 (#eef2f8) at 4.43:1.
  Fixed by darkening `text2` to #475467 (worst case 6.73:1 on any surface the app
  draws). This also restored the intended order — text2 was *lighter* than text3,
  so "secondary" read as fainter than "tertiary". Re-run: **0 failures**.
- **Dark theme contrast** — first reported 166 failures, every one an emoji or
  flag glyph drawn as black tofu (#000000 on a dark surface). That was the
  headless container having no emoji font, not an app defect: the same glyphs
  measure 1.19:1 here and render as colour emoji on a real device. The script now
  skips pictographic glyphs (`--include-emoji` to walk them anyway). Re-run:
  **0 failures**, 350 nodes checked (down from 518, the 168 skipped glyphs).

Confirmed on the first run — both are fine, no change needed:

- **Reporting screen currency fallbacks** — the two `?? 'GBP'` defaults are
  unreachable defence, not live bugs. `present` always contains the primary
  currency, so `trendCur` never reaches its last fallback; and `deleteAccount`
  cascades its transactions away, so a row whose `accountId` no longer resolves
  cannot be rendered. Leaving them costs nothing and covers a hand-edited blob.
- **"Reset to demo data"** in Settings is intentional: it is the escape hatch
  that reloads the sample dataset, and its caption says so plainly ("Replaces
  everything on this device with the sample dataset… no undo"). It is the only
  way back to the sample once you have started fresh.

---

## 2026-11-06 — skill created

Skill authored from the pre-skill post-fix checklist. The checklist was largely
stale against the tree (it referenced a build artefact that no longer exists, a
deleted lab screen, bundle module numbers, and several already-fixed items), so
it was rewritten as rules rather than snapshots.

Not yet run end to end. First run pending.

Known-still-open candidates to confirm on the first run:

- **Reporting screen currency fallbacks** — two `?? 'GBP'` defaults remain. Both
  may be unreachable, but confirm before closing.
- **"Reset to demo data"** is rendered unconditionally in Settings, so it appears
  on a profile that was never seeded. Check whether that is intended.

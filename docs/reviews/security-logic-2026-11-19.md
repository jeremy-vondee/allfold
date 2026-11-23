# Security review — `app/src/logic/` (2026-11-19, completed 2026-11-22)

Scope: `app/src/logic/`. Reviewer role: security gate for the Allfold ship loop
(step 4b).

**Verdict: NO FINDINGS.** Every check below was probed against the real code,
not read off a comment. The exact commands are recorded so the next run can
re-do them rather than re-derive them.

> Reviewed by the engineering-lead session as a stand-in: the `security-reviewer`
> sub-agent could not be invoked (no `task_tool_set` registered in that session).
> The criteria applied are that agent's own, from
> `.agents/agents/security-reviewer.md`.

---

## 1. CSV formula injection — GUARDED, no bypass

`logic/csv.ts` keeps both halves of the split it documents:

- `csvBytes` — the only path a spreadsheet opens — prefixes a cell beginning
  `=`, `+`, `-`, `@`, tab, CR or LF with an apostrophe (`spreadsheetSafe`,
  `FORMULA_START = /^[=+\-@\t\r\n]/`).
- `csvText` — the inverse of `parseCsv` — stays exact, so a round trip is
  lossless.

Probed with the real function (`node --experimental-strip-types`):

| Input | `csvBytes` emits | `csvText` emits |
|---|---|---|
| `=SUM(1)` | `'=SUM(1)` | `=SUM(1)` |
| `+1+1` | `'+1+1` | `+1+1` |
| `-1+1` | `'-1+1` | `-1+1` |
| `@SUM(1)` | `'@SUM(1)` | `@SUM(1)` |
| `\tcmd` | `'\tcmd` | `\tcmd` |
| `=HYPERLINK("http://evil","c")` | quoted, apostrophe-prefixed, inner quotes doubled | exact |
| `Coffee` (benign) | `Coffee` | `Coffee` |

No bypass: the only caller outside `csv.ts` is `invoiceCsv.ts:62`, and it calls
`csvBytes`. No second spreadsheet writer exists (`new TextEncoder` appears once,
inside `csv.ts` itself).

## 2. Plaintext backup — the gap is real, documented, and honestly labelled

`logic/backup.ts` still writes plain JSON as `format 1`, and the UI says so in
the user's own words (`BackupScreen.tsx:345`): *"A plain backup (format 1) is not
encrypted — anyone who opens it reads your…"*, with the passphrase placeholder
*"Leave blank for an unencrypted file"*.

The envelope leaks nothing beyond the user's own dataset. Encryption is no longer
absent, though: `vault.ts` implements `format 2` with **AES-GCM under a fresh
random 96-bit nonce per encryption**, keyed via **Argon2id** (`argon2.ts`), with
a KEK-wrapped data key. No `TODO`, stub or placeholder in `vault.ts`,
`argon2.ts` or `secureStore.ts`.

Status: **accepted and documented** for the plain path; the encrypted path
exists and is real. Not a finding.

## 3. Secrets — none in the tree

`git ls-files | xargs grep -lniE "<key|secret|password> = '…'"` → no hits. No
file named `*.env`, `*secret*`, `*credential*`, `*.pem` or `id_rsa` has ever been
added (`git log --all --diff-filter=A --name-only`). `.gitignore` covers
`.env*`, `*.pem`, `*.key`, `*.p12`, `secrets.json`, `credentials.json`.

## 4. No third-party scripts, no dynamic code

- `<script`, `dangerouslySetInnerHTML`, `innerHTML` in `src/` → **none**.
- `eval(`, `new Function(` in `src/` → **none**.
- The service worker is the project's own `public/sw.js`, registered from
  `public/index.html`; no CDN import anywhere.

## 5. Import as untrusted input — bounded and linear

`xlsx.ts` carries explicit zip-bomb defences (`MAX_INFLATED_BYTES` 64 MiB,
`MAX_ENTRIES` 4096, `MAX_ARCHIVE_BYTES` 128 MiB), each with a test
("unzip refuses a deflated part that inflates past the cap", "…an archive whose
parts sum past the archive cap", "…an archive with too many parts").

`import.ts` has no explicit row cap, so it was probed for a pathological blowup
rather than assumed safe:

| Input | Result |
|---|---|
| 200,000 rows | parsed in **154 ms** |
| 200,000 columns in one row | 16 ms |
| 2 MB single quoted field | 176 ms |

Linear in input size, no quadratic path. A 5 MB file costs ~150 ms — a
responsiveness question for `perf-reviewer`, not a security exposure. Not a
finding.

---

## What would re-open this

- A new export that calls `csvText` for something a spreadsheet opens.
- A widened `csvCell`/`spreadsheetSafe` that lets a leading `=` through.
- A second spreadsheet writer (`new TextEncoder` outside `csv.ts`).
- A `<script>`, CDN import, `eval` or `new Function` anywhere in `src/`.
- An import path that trusts a declared length instead of measuring it.

## Gate verdict for the ship loop

The security surface **was** touched by the diff under review (`csv.ts`,
`backup.ts`, `import.ts` are named gate triggers, and `vault.ts` is crypto), so
this is a reviewed verdict rather than a silence: **no findings, gate passes.**

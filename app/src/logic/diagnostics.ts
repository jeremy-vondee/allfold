/* Allfold — the technical detail behind a failure, kept out of the user's way.

   A message on screen has to be short enough to read on a phone, which means it
   cannot also carry the detail a developer needs: the HTTP status, the symbol
   that had no price, the archive part that was too large, the KDF parameters a
   vault asked for. Those used to live in the message and were removed to keep
   it readable — this is where they go instead, so the screen stays plain and
   nothing is lost.

   Two rules, both deliberate:

   - **Nothing here is ever shown to the user as an error.** The screen renders
     `Error.message`, which is the plain sentence. This log is only read when
     someone asks for it from Settings.
   - **It holds no money and no personal detail.** A log line is an event and its
     technical facts ("rates: HTTP 429"), never a balance, a payee, an amount or a
     passphrase. A finance app's diagnostic log is the last place a figure should
     end up, and the last place a secret should.

   The log lives in memory and is bounded, so a long session cannot grow it
   without limit. It is not persisted: a reload starts clean, which also means a
   crash's log is gone — the price of not writing app state on every error. */

/** One recorded failure. `scope` is the module or job it came from, so a log can
    be read in order and still say where each line belongs. */
export interface DiagnosticEntry {
  /** When it happened, in ISO-8601. */
  at: string;
  /** Where it happened — a short module or job name, never a sentence. */
  scope: string;
  /** What happened, in technical terms. Not user copy. */
  detail: string;
}

/** The most lines kept. Old lines are dropped, so a screen stuck in a retry loop
    cannot exhaust memory. 200 is enough to cover a session's worth of failures
    and small enough to paste into a message. */
export const MAX_DIAGNOSTICS = 200;

let entries: DiagnosticEntry[] = [];

/** Record a failure's technical detail.

    `detail` is free text for a developer, so it is not held to the message rules
    — but it must still be free of money and personal data (see the note above).
    A caller that has nothing technical to add should not call this at all; an
    empty log is more useful than one full of "failed". */
export function logDiagnostic(
  scope: string,
  detail: string,
  now: Date = new Date(),
): void {
  entries.push({ at: now.toISOString(), scope, detail });
  if (entries.length > MAX_DIAGNOSTICS) {
    entries = entries.slice(entries.length - MAX_DIAGNOSTICS);
  }
}

/** The log, oldest first. A copy, so a caller cannot edit the buffer. */
export function diagnosticEntries(): DiagnosticEntry[] {
  return entries.map((e) => ({ ...e }));
}

/** Empty the log. Offered beside the export, so a user can clear what they have
    shared rather than having to reload the app. */
export function clearDiagnostics(): void {
  entries = [];
}

/** The log as plain text, one line per entry, ready to paste or save.

    The shape is `ISO-8601  scope  detail` — a timestamp first so lines sort, and
    a fixed separator so a multi-word detail stays readable. */
export function diagnosticText(list: DiagnosticEntry[] = diagnosticEntries()): string {
  if (list.length === 0) return 'No problems recorded.';
  return list.map((e) => `${e.at}  ${e.scope}  ${e.detail}`).join('\n');
}

/** The technical half of an `Error`, for a log line: its `cause` when one was
    attached, else its own message. `cause` is where a thrower puts the detail
    that the user-facing message had to leave out. */
export function technicalDetail(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const cause = (error as { cause?: unknown }).cause;
  if (cause instanceof Error) return cause.message;
  if (typeof cause === 'string') return cause;
  return error.message;
}

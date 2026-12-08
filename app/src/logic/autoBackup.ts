/* Allfold — when an automatic Drive backup is due, as pure logic.

   The setting is a frequency, not a timer. A PWA has no background process and a
   phone will not run a task at 03:00 for a backup that is not urgent, so the
   question the app can actually answer is "has a backup fallen due since the last
   one?" — asked on open, and again when the app returns to the foreground. The
   answer has to be a calendar day, not 24 hours: a backup at 23:50 must not make
   the next one due at 23:50 the following day, because the app is open in the
   morning and nobody opens it at midnight.

   Pure and clock-free: the caller passes `now`, as everywhere else in `logic/`. */

export type BackupFrequency = 'never' | 'daily' | 'weekly';

export const BACKUP_FREQUENCIES: readonly BackupFrequency[] = ['never', 'daily', 'weekly'];

/** Read a stored frequency defensively. Anything unrecognised is `never`:
    an automatic upload is not something to enable by accident. */
export function parseBackupFrequency(raw: unknown): BackupFrequency {
  return raw === 'daily' || raw === 'weekly' ? raw : 'never';
}

/** Whole calendar days between two instants, in the device's own timezone.

    Built on the local Y/M/D rather than on elapsed milliseconds so that a DST
    change cannot make a day 23 or 25 hours and push a daily backup into the next
    day, and so that "yesterday" means yesterday to the person reading it. */
export function wholeDaysBetween(from: Date, to: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/** Whether a backup should be taken now.

    `never` is never. With no last backup the first one is due immediately, which
    is what makes turning the setting on do something rather than wait a day. An
    unreadable `lastAt` is treated as "never backed up": a corrupt timestamp must
    not silently disable backups for good. */
export function backupDue(
  lastAt: string | undefined,
  frequency: BackupFrequency,
  now: Date,
): boolean {
  if (frequency === 'never') return false;
  if (!lastAt) return true;
  const last = new Date(lastAt);
  if (Number.isNaN(last.getTime())) return true;
  const days = wholeDaysBetween(last, now);
  return days >= (frequency === 'daily' ? 1 : 7);
}

/** The day the next automatic backup falls due, for the Settings row to name.
    Absent when the setting is off, so the row says nothing rather than a date. */
export function nextBackupDay(
  lastAt: string | undefined,
  frequency: BackupFrequency,
  now: Date,
): Date | undefined {
  if (frequency === 'never') return undefined;
  const every = frequency === 'daily' ? 1 : 7;
  if (!lastAt) return now;
  const last = new Date(lastAt);
  if (Number.isNaN(last.getTime())) return now;
  const days = wholeDaysBetween(last, now);
  if (days >= every) return now;
  const next = new Date(now);
  next.setDate(next.getDate() + (every - days));
  return next;
}

/* Allfold — the value the app saw, once a day.

   A quoted holding has a feed behind it, so its past can be drawn from daily
   closes. A hand-entered one has nothing: no feed, no closes, and its trades are
   the only dated facts it owns — so its chart is a straight line between them,
   which reads as a broken chart rather than as an honest one.

   The answer is not to invent a shape. It is to **record** one: once a day the
   app writes down what each holding was worth, and the chart plots what it
   actually saw. A hand-entered fund therefore builds a real curve from the day
   it is added, and a quoted holding keeps one when the feed goes quiet.

   Three rules:

   - **Per holding, in the holding's own currency.** Never one converted total: a
     rate is not stored, so baking today's rate into yesterday's figure would
     rewrite the past every time the market moved. Conversion happens when the
     series is built, with the rates in force then.
   - **One row per day, and the day's last sighting wins.** Opening the app again
     later rewrites that day's row rather than adding a second one, so the record
     holds a value per day and the chart has no doubled points.
   - **Bounded.** The longest window the charts offer is all-time, so the record
     keeps `SNAPSHOTS_MAX` days and drops the oldest. A file that grows without
     limit is a storage failure waiting for a user who keeps the app for years.

   Pure and clock-free: the caller says what today is and what the values are. */

export interface Snapshot {
  /** The day, `YYYY-MM-DD`. One entry per day. */
  date: string;
  /** Value per holding id, in that holding's own currency. */
  values: Record<string, number>;
  /** What those positions cost, the same way — the chart's lower line. */
  costs: Record<string, number>;
}

export const SNAPSHOTS_KEY = 'allfold.snapshots.v1';

/** Two and a half years of days, which covers every window the charts offer. */
export const SNAPSHOTS_MAX = 900;

/** Money is recorded to the penny: the file stays small and a re-open that
    changed nothing compares equal, so it costs no write. */
const money = (v: number) => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);

const moneyMap = (source: Record<string, number>): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(source)) out[id] = money(v);
  return out;
};

function sameMap(a: Record<string, number>, b: Record<string, number>): boolean {
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => a[k] === b[k]);
}

/** The record with `date`'s row written in. Returns the *same* array when the
    row would not change, so a caller can skip the write and the re-render. */
export function withSnapshot(
  record: Snapshot[],
  date: string,
  values: Record<string, number>,
  costs: Record<string, number>,
): Snapshot[] {
  const row: Snapshot = { date, values: moneyMap(values), costs: moneyMap(costs) };
  const at = record.findIndex((s) => s.date === date);
  if (at >= 0) {
    const old = record[at];
    if (sameMap(old.values, row.values) && sameMap(old.costs, row.costs)) return record;
    const next = record.slice();
    next[at] = row;
    return next;
  }
  const next = [...record, row].sort((a, b) => a.date.localeCompare(b.date));
  return next.length > SNAPSHOTS_MAX ? next.slice(next.length - SNAPSHOTS_MAX) : next;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function readMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v)) out[id] = v;
  }
  return out;
}

/** A stored record read back defensively: a row without a real date is dropped
    rather than trusted, and a holding whose figure is not a number is left out
    of its day. Losing a day beats a chart drawn from a broken row. */
export function parseSnapshots(raw: unknown): Snapshot[] {
  if (!Array.isArray(raw)) return [];
  const rows: Snapshot[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const row = item as { date?: unknown; values?: unknown; costs?: unknown };
    if (typeof row.date !== 'string' || !DAY.test(row.date)) continue;
    const values = readMap(row.values);
    if (Object.keys(values).length === 0) continue;
    rows.push({ date: row.date, values, costs: readMap(row.costs) });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));
  return rows.length > SNAPSHOTS_MAX ? rows.slice(rows.length - SNAPSHOTS_MAX) : rows;
}

/* Allfold — streaks and badges.

   Pure and clock-free: the caller passes `today` and the days that have an entry,
   so a test can pin a streak without waiting for one.

   A streak counts days **in a row with an entry**, and it is alive until a day is
   missed — so an entry yesterday and none yet today still reads 1, not 0. A
   streak that broke the day before yesterday reads 0. Nothing here counts money:
   a badge for spending a lot would be a badge for the wrong thing. */

export interface Badge {
  id: string;
  name: string;
  sub: string;
  earned: boolean;
}

/** One key per day that has an entry, newest first, deduplicated. */
export function entryDays(dates: readonly string[]): string[] {
  return [...new Set(dates.map((d) => d.slice(0, 10)))].sort().reverse();
}

/** ISO day arithmetic, so a streak survives a month end and a leap day. */
function previousDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/** Days in a row ending today, or ending yesterday while today is still empty. */
export function currentStreak(days: readonly string[], today: string): number {
  const set = new Set(days);
  let cursor = today;
  if (!set.has(cursor)) {
    cursor = previousDay(cursor);
    if (!set.has(cursor)) return 0;
  }
  let n = 0;
  while (set.has(cursor)) {
    n += 1;
    cursor = previousDay(cursor);
  }
  return n;
}

/** The longest run the ledger has ever had. */
export function longestStreak(days: readonly string[]): number {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of sorted) {
    run = prev !== null && previousDay(day) === prev ? run + 1 : 1;
    prev = day;
    if (run > best) best = run;
  }
  return best;
}

export interface BadgeInput {
  entries: number;
  budgets: number;
  goalsReached: number;
  holdings: number;
  invoicesSettled: number;
  daysLogged: number;
  streak: number;
}

/** The catalogue, in the order it is shown. A milestone names the number it
    takes, so the row behind an unearned badge says what is still needed. */
export function badgesFor(input: BadgeInput): Badge[] {
  const rows: [string, string, string, boolean][] = [
    ['first', 'First entry', 'One transaction recorded', input.entries >= 1],
    ['ten', 'Ten entries', '10 transactions recorded', input.entries >= 10],
    ['hundred', 'A hundred entries', '100 transactions recorded', input.entries >= 100],
    ['week', 'Seven days', 'Seven days in a row', input.streak >= 7],
    ['month', 'Thirty days', 'Thirty days in a row', input.streak >= 30],
    ['days', 'A year of days', '365 different days recorded', input.daysLogged >= 365],
    ['budget', 'First budget', 'A cap to spend against', input.budgets >= 1],
    ['goal', 'Goal reached', 'A savings goal met', input.goalsReached >= 1],
    ['investor', 'First holding', 'Something invested', input.holdings >= 1],
    ['invoice', 'First invoice paid', 'A bill someone settled', input.invoicesSettled >= 1],
  ];
  return rows.map(([id, name, sub, earned]) => ({ id, name, sub, earned }));
}

/** How many of the catalogue are earned — the figure on the More row. */
export function earnedCount(badges: readonly Badge[]): number {
  return badges.filter((b) => b.earned).length;
}

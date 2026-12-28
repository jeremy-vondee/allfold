/* Allfold — what changed in the last few builds.

   A phone cannot see the update it is missing, so the one screen that asks about
   updates also says what has landed since. Kept short on purpose: three lines a
   release, newest first, written for the person holding the phone rather than for
   the commit log. `version` is the app version the entry shipped in. */

export interface ChangelogEntry {
  version: string;
  date: string;
  lines: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: '0.3.0',
    date: '2026-12-28',
    lines: [
      'Every gap in the app is a multiple of 8, so screens line up.',
      'Every wallet sits in one card, under the currencies.',
      'Budgets opens with the same summary card Insight does, spending red and keeping green.',
      'Every Insight row leads with its own mark: a flag, a wallet, a category.',
      'Rails carry their arrow inside the stop: a goal’s top-ups, a transfer, a trade.',
      'Planned payments wear the same stops, so a date says whether it is paid, due or late.',
      'A goal page offers Take money out beside Add a top-up, instead of hiding it in the menu.',
      'List dividers are one visible line, and the privacy switches sit together with no line between them.',
      'Crash reports have their own switch, and Settings › Privacy can send a test report.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-28',
    lines: [
      'Every morning reminder now arrives at 09:00, not midnight.',
      'Goals can pay money back out, and the ledger reads as one timeline.',
      'Debt payments and account transfers are drawn as the same rail.',
      'This screen names the channel and runtime, and the last check it made.',
    ],
  },
  {
    version: '0.3.0',
    date: '2026-12-27',
    lines: [
      'A debt gets the dots menu and a payments history, like a goal.',
      'The evening nudge arrives at 18:00 on every evening the app stays shut.',
    ],
  },
];

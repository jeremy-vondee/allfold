/* Allfold — a goal two or more people save toward, the arithmetic.

   A shared goal is **one goal** with a list of people on it. The owner is not in
   that list: the owner is you, the person holding the device, so `people` holds
   only the others.

   Two rules do all the work here, and both are structural rather than checked:

   - **A pause belongs to a person.** It is `GoalPerson.pausedAt` for them and
     `GoalShared.mePausedAt` for you, never `Goal.pausedAt`. One person stopping
     therefore cannot close the goal, move the target or touch the other's plan,
     because it never touches the goal.
   - **Money already in stays counted.** A paused or departed person keeps their
     slice of the ring; nothing here subtracts.

   Everything is pure and clock-free, like the rest of `logic/`. */

import type { Goal, GoalContribution, GoalPerson } from '../types.ts';

/** The owner's own id in a slice list. A contribution with no `by` is theirs. */
export const YOU = 'me';

/** One person's part of a shared goal, as a screen reads it. */
export interface GoalSlice {
  /** `YOU`, or a `GoalPerson.id`. */
  id: string;
  name: string;
  isYou: boolean;
  /** What they have put in, in the goal's currency. */
  amount: number;
  /** Their part of everything saved, 0…1. Zero when nothing is in yet. */
  share: number;
  /** What they mean to put in each month, in the goal's currency. Zero if unset. */
  monthly: number;
  paused: boolean;
  left: boolean;
}

/** True once a second person is on it. A personal goal has no `shared` at all. */
export function isShared(goal: Goal): boolean {
  return !!goal.shared;
}

/** Whether *your* side is paused. A shared goal is never paused as a whole, so
    its own `pausedAt` is left alone and this reads the per-person flag. */
export function myPaused(goal: Goal): boolean {
  return goal.shared ? !!goal.shared.mePausedAt : !!goal.pausedAt;
}

/** The other people still on the goal, in the order they joined. */
export function peopleOf(goal: Goal): GoalPerson[] {
  return goal.shared?.people ?? [];
}

/** The people who have stopped their own part but are still in the goal. This is
    what the card says out loud, so one person's pause is visible to the other
    rather than silent. */
export function pausedElsewhere(goal: Goal): GoalPerson[] {
  return peopleOf(goal).filter((p) => !!p.pausedAt && !p.leftAt);
}

/** Everyone on the goal, you first. A personal goal is one slice: yours. */
export function goalSlices(
  goal: Goal,
  contributions: readonly GoalContribution[],
): GoalSlice[] {
  const mine = contributions.filter((c) => c.goalId === goal.id);
  const saved = mine.reduce((sum, c) => sum + c.amount, 0);
  const of = (who: string) =>
    mine.filter((c) => (c.by ?? YOU) === who).reduce((sum, c) => sum + c.amount, 0);

  const you: GoalSlice = {
    id: YOU,
    name: 'You',
    isYou: true,
    amount: of(YOU),
    share: saved > 0 ? of(YOU) / saved : 0,
    monthly: goal.shared?.meMonthly ?? 0,
    paused: myPaused(goal),
    left: false,
  };

  const others = peopleOf(goal).map((p) => {
    const amount = of(p.id);
    return {
      id: p.id,
      name: p.name,
      isYou: false,
      amount,
      share: saved > 0 ? amount / saved : 0,
      monthly: p.monthly ?? 0,
      paused: !!p.pausedAt,
      left: !!p.leftAt,
    } satisfies GoalSlice;
  });

  return [you, ...others];
}

/** What the people on the goal have each said they will put in, added up. Only
    people still saving count: a paused or departed person is not committing to
    anything, and counting them would promise money nobody is putting in. */
export function committedMonthly(goal: Goal): { you: number; others: number; total: number } {
  const you = myPaused(goal) ? 0 : (goal.shared?.meMonthly ?? 0);
  const others = peopleOf(goal)
    .filter((p) => !p.pausedAt && !p.leftAt)
    .reduce((sum, p) => sum + (p.monthly ?? 0), 0);
  return { you, others, total: you + others };
}

/** Each slice's share of the whole ring, in order.

    The denominator is `max(target, saved)` rather than the target alone: once the
    goal is over-saved the arcs would otherwise sum past a full turn and the last
    one would be clipped, so the ring would lie about the split. Over the target,
    the ring is full and each person's arc is their share of what is actually in. */
export function arcFractions(
  slices: readonly GoalSlice[],
  target: number,
  saved: number,
): number[] {
  if (saved <= 0 || target <= 0) return slices.map(() => 0);
  const denominator = Math.max(target, saved);
  return slices.map((s) => s.amount / denominator);
}

export interface RingArc {
  slice: GoalSlice;
  /** Length along the ring, in the units `circumference` was given in. */
  length: number;
  /** Where the arc starts, measured the same way as `length`. */
  offset: number;
}

/** The arcs to draw, in order, each with where it starts. One pass so the
    offsets and the lengths cannot disagree. */
export function ringArcs(
  slices: readonly GoalSlice[],
  target: number,
  saved: number,
  circumference: number,
): RingArc[] {
  const fractions = arcFractions(slices, target, saved);
  let run = 0;
  return slices.map((slice, i) => {
    const arc = { slice, length: fractions[i] * circumference, offset: run * circumference };
    run += fractions[i];
    return arc;
  });
}

/** Who is on the goal, in a row's own words: "You and Ada", "You, Ada and Bea".
    `null` for a personal goal, so a caller can put it in a list of parts and drop
    it. A person who left is not named — they are no longer on it, though their
    money still counts. */
export function peopleLine(goal: Goal): string | null {
  if (!goal.shared) return null;
  const names = peopleOf(goal).filter((p) => !p.leftAt).map((p) => p.name);
  if (names.length === 0) return 'Just you';
  if (names.length === 1) return `You and ${names[0]}`;
  const last = names.pop()!;
  return `You, ${names.join(', ')} and ${last}`;
}

/** The sentence a shared goal shows when someone else has stopped, and nothing
    when they have not. Kept here so the card and any notice cannot word it
    differently. */
export function pauseSentence(goal: Goal): string | null {
  const paused = pausedElsewhere(goal);
  if (paused.length === 0) return null;
  if (paused.length === 1) return `${paused[0].name} paused on their side. Your part is unchanged.`;
  const names = paused.map((p) => p.name);
  const last = names.pop()!;
  return `${names.join(', ')} and ${last} paused on their side. Your part is unchanged.`;
}

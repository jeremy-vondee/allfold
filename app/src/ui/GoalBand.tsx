/* Allfold — a shared goal's split band.

   The goal drawn as one bar divided between the people on it: the share of the
   target each has put in, with the rest of the bar left as track. It replaces the
   linear bar for a shared goal only — a personal goal keeps its plain bar,
   because a band of one segment says nothing a bar does not.

   This is the design's decision (`design/shared-goal/README.md`): the band is
   legible at a glance where a ring is not, a pause reads as a dimmed segment
   rather than as a texture you have to know to look for, and it grows to a third
   or fourth person by getting thinner rather than by a redesign.

   The widths are `bandFractions` in `logic/sharedGoal.ts` — including the
   renormalisation that keeps the segments inside the bar once a goal is
   over-saved — so this file only draws what that returns.

   **A paused or departed person keeps their segment.** It is drawn in their own
   colour, faded, rather than removed or greyed: the money is still counted, and a
   bar that shrank when someone paused would read as money leaving. Grey is
   reserved for the track, so a grey segment would read as "nothing here". */

import { StyleSheet, View } from 'react-native';

import { bandFractions, type GoalSlice } from '../logic/sharedGoal';
import { CHART_COLORS } from './charts';
import { MaybeHidden } from './components';
import { useTheme } from './ThemeProvider';

/** You take the accent; each other person takes the next chart colour, so two
    people are always two colours and a third does not collide with either.

    A **paused** person's segment takes the app's pause colour (amber) rather than
    a faded version of their own. A faded identity colour is ambiguous on a bar of
    several segments — a pale green reads as somebody else's active green — while
    amber is the colour every other paused thing in the app uses, and the legend
    and the row beside it still name who it is. A person who **left** keeps their
    own colour, deeply faded: the money is still counted and still theirs, and
    nothing is stopping any more. */
export function sliceColour(slice: GoalSlice, index: number, accent: string, warn: string): string {
  const base = slice.isYou ? accent : CHART_COLORS[((index - 1) % (CHART_COLORS.length - 1)) + 1];
  if (slice.left) return fade(base, 0.3);
  if (slice.paused) return fade(warn, 0.55);
  return base;
}

/** `#rrggbb` to `#rrggbbaa`. The palette is hex, and react-native-svg and RN's
    own colour parser both take the eight-digit form. */
function fade(hex: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

/** A person's initials for the little avatar beside their name: "Ada" is A,
    "Sam Okoro" is SO. An emoji or an empty name has no initial, so it falls back
    to the first character it has. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0].slice(0, 1) + parts[parts.length - 1].slice(0, 1)).toUpperCase();
}

export function GoalBand({
  slices,
  target,
  saved,
  height = 12,
}: {
  slices: GoalSlice[];
  target: number;
  saved: number;
  height?: number;
}) {
  const { palette: p } = useTheme();
  const fractions = bandFractions(slices, target, saved);
  return (
    /* The band's widths are figures, so it blurs with them. */
    <MaybeHidden>
      <View
        style={[s.track, { height, borderRadius: height / 2, backgroundColor: p.surface3 }]}
        testID="goal-band"
      >
        {slices.map((slice, i) =>
          fractions[i] <= 0 ? null : (
            <View
              key={slice.id}
              style={{
                width: `${fractions[i] * 100}%`,
                backgroundColor: sliceColour(slice, i, p.accent, p.warn),
              }}
            />
          ),
        )}
      </View>
    </MaybeHidden>
  );
}

const s = StyleSheet.create({
  track: { flexDirection: 'row', overflow: 'hidden' },
});

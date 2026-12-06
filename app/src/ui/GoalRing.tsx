/* Allfold — a shared goal's ring.

   The goal drawn as a ring, one arc per person: the share of the target each has
   put in, with the rest of the ring left as track. It replaces the linear bar for
   a shared goal only — a personal goal keeps its bar, because a ring of one arc
   says nothing a bar does not.

   The arcs are dash lengths and offsets around one circle, the same technique
   `charts.tsx` uses for the donut, so no chart library is involved. The
   arithmetic is `ringArcs` in `logic/sharedGoal.ts` — including the
   renormalisation that keeps the arcs inside the ring once a goal is
   over-saved — so this file only draws what that returns.

   **A paused or departed person keeps their arc.** It is drawn in the muted ink
   rather than removed: the money is still counted, and a ring that shrank when
   someone paused would read as money leaving. */

import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { ringArcs, type GoalSlice } from '../logic/sharedGoal';
import { CHART_COLORS } from './charts';
import { MaybeHidden } from './components';
import { font, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text } from './Text';

/** You take the accent; each other person takes the next chart colour, so two
    people are always two colours and a third does not collide with either.

    A paused or departed person's colour is faded rather than replaced with grey:
    the arc is still *theirs*, and greying it made it read as the empty track
    rather than as their money sitting still. */
export function sliceColour(slice: GoalSlice, index: number, accent: string): string {
  const base = slice.isYou ? accent : CHART_COLORS[((index - 1) % (CHART_COLORS.length - 1)) + 1];
  if (slice.left) return fade(base, 0.28);
  if (slice.paused) return fade(base, 0.45);
  return base;
}

/** `#rrggbb` to `#rrggbbaa`. The palette is hex, and react-native-svg takes the
    eight-digit form on both platforms. */
function fade(hex: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  return hex + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

export function GoalRing({
  slices,
  target,
  saved,
  size = 168,
  centreValue,
  centreLabel,
}: {
  slices: GoalSlice[];
  target: number;
  saved: number;
  size?: number;
  centreValue: string;
  centreLabel: string;
}) {
  const { palette: p } = useTheme();
  const R = 66;
  const C = 2 * Math.PI * R;
  const arcs = ringArcs(slices, target, saved, C);

  return (
    <View style={{ width: size, height: size, alignSelf: 'center' }}>
      {/* The ring's arc lengths are the figures, so it blurs with the centre. */}
      <MaybeHidden>
        <Svg viewBox="0 0 168 168" width={size} height={size}>
          {/* `surface3`, the same track the linear `Progress` bar uses: on
              `surface2` the empty part of the ring vanished into the card, so a
              quarter-filled goal read as a stray arc rather than a ring with a
              way to go. */}
          <Circle cx={84} cy={84} r={R} fill="none" stroke={p.surface3} strokeWidth={16} />
          {arcs.map((arc, i) => {
            if (arc.length <= 0) return null;
            return (
              <Circle
                key={arc.slice.id}
                cx={84}
                cy={84}
                r={R}
                fill="none"
                stroke={sliceColour(arc.slice, i, p.accent)}
                strokeWidth={16}
                strokeDasharray={`${arc.length} ${C - arc.length}`}
                strokeDashoffset={-arc.offset}
                transform="rotate(-90 84 84)"
                strokeLinecap="butt"
              />
            );
          })}
        </Svg>
      </MaybeHidden>
      <View style={s.centre} pointerEvents="none">
        <MaybeHidden>
          <Text style={[s.value, { color: p.text }]} numberOfLines={1}>
            {centreValue}
          </Text>
        </MaybeHidden>
        <Text style={[s.label, { color: p.text3 }]} numberOfLines={1}>
          {centreLabel}
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  centre: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  value: { fontSize: type.heading, fontFamily: font.bold, letterSpacing: -0.5 },
  label: { fontSize: type.tiny, marginTop: 2 },
});

/* The rail: a list of dated rows drawn as one run.

   Each row carries a dot, and a line joins that dot to the next one, so a plan's
   occurrences or a holding's trades read as a timeline rather than as unrelated
   rows. The geometry lives here because more than one screen draws it, and a
   copied set of offsets drifts the moment one of them changes.

   `Rail` pads the list on the left; `RailDot` is placed inside a row (React
   Native positions an absolute child against its own parent, so the dot travels
   with its row whatever the rows' heights are). */

import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Text } from './Text';

const DOT = 11;
const DISC = 20;
const CENTRE = 22.5;

export function Rail({ children }: { children: ReactNode }) {
  return <View style={s.rail}>{children}</View>;
}

export function RailDot({
  style,
  line,
  last,
  centre = CENTRE,
  icon,
  fill,
  iconColor,
}: {
  /** Fill and border of the dot — the state it marks. */
  style?: StyleProp<ViewStyle>;
  /** The line's colour, usually the theme's border. */
  line: string;
  /** The last stop has nothing to join to, so its line stops at the dot. */
  last: boolean;
  /** How far down the row the dot sits. A `Row` is padded 16 and a holding's
      stop 12, so each list passes its own centre; left alone, the default is
      the one the taller rows were drawn against. */
  centre?: number;
  /** A mark to draw inside the stop — the ledger's arrows, a debt's or a
      trade's own icon. Given one, the stop grows into a disc that breaks the
      line, so the icon reads as the stop itself rather than a badge beside a
      dot that says the same thing twice. */
  icon?: string;
  /** The disc's fill behind the icon, normally the surface the row sits on. */
  fill?: string;
  /** The glyph's own colour, for marks that are text (a tick, an arrow) rather
      than an emoji: a Text with no colour is black, which vanishes in the dark
      theme. */
  iconColor?: string;
}) {
  if (icon) {
    return (
      <>
        {last ? null : (
          <View style={[s.link, { backgroundColor: line, top: centre, bottom: -centre }]} />
        )}
        <View
          style={[
            s.disc,
            style,
            { top: centre - DISC / 2, borderColor: (style as ViewStyle | undefined)?.borderColor },
            fill ? { backgroundColor: fill } : null,
          ]}
        >
          <Text style={[s.discIcon, iconColor ? { color: iconColor } : null]}>{icon}</Text>
        </View>
      </>
    );
  }
  return (
    <>
      {last ? null : (
        <View style={[s.link, { backgroundColor: line, top: centre, bottom: -centre }]} />
      )}
      <View style={[s.dot, style, { top: centre - DOT / 2 }]} />
    </>
  );
}

const s = StyleSheet.create({
  rail: { position: 'relative', paddingLeft: 32 },
  // Derived from the dot below: its centre sits CENTRE down the row, so the line
  // starts and ends on two centres and never overshoots a dot.
  link: { position: 'absolute', left: -(DOT / 2 + 16), top: CENTRE, bottom: -CENTRE, width: 2 },
  dot: {
    position: 'absolute',
    left: -(DOT + 15),
    top: CENTRE - DOT / 2,
    width: DOT,
    height: DOT,
    borderRadius: DOT / 2 + 0.5,
    borderWidth: 2,
  },
  disc: {
    position: 'absolute',
    left: -(DISC + 11),
    width: DISC,
    height: DISC,
    borderRadius: DISC / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 12, the same glyph size the payments rail uses: at 10 the mark sat in the
  // ring like a speck, and the owner's reference fills the disc.
  discIcon: { fontSize: 12, lineHeight: 15 },
});

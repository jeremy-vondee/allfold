/* The window chips — 1D 1W 1M 3M YTD 1Y MAX — as one component.

   The portfolio card and a single holding offer the same seven windows, and the
   two rows were written twice: identical markup, two sets of styles, and they
   drifted into two sizes (the portfolio's chip painted 46px, the holding's 30).
   The owner asked for the holding's. One component means the next change cannot
   leave one screen behind. */

import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { PERF_RANGES, type PerfRange } from '../logic/finance';
import { Text } from './Text';
import { useTheme } from './ThemeProvider';
import { font, type } from './theme';

export function RangeChips({
  value,
  onChange,
  style,
}: {
  value: PerfRange;
  onChange: (range: PerfRange) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const { palette: p } = useTheme();
  return (
    <View style={[s.row, style]}>
      {PERF_RANGES.map((r) => (
        <Pressable
          key={r}
          onPress={() => onChange(r)}
          accessibilityRole="button"
          accessibilityLabel={`Range ${r}`}
          accessibilityState={{ selected: value === r }}
          /* The pill paints 33px; a thumb gets the 44pt target back on a device.
             A browser ignores hitSlop, and the seven chips are spread across the
             card's width, so each is easy to hit there anyway. */
          hitSlop={7}
          style={[s.chip, value === r && { backgroundColor: p.surface3 }]}
        >
          {/* One weight in both states, as every other chip in the app: the
              chosen window is said by its fill and its ink, and a bold label
              made the row read as seven headings. */}
          <Text style={[s.text, { color: value === r ? p.text : p.text2 }]} numberOfLines={1}>
            {r}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  // Seven chips share the width: fixed padding with space-between overflowed
  // the card on a phone and clipped MAX. Equal flex cells keep every label in.
  row: { flexDirection: 'row', alignItems: 'center' },
  // 33px, a shade under the 36 the class's chips paint: these sit inside a card
  // under a hero figure and must not compete with it.
  chip: { flex: 1, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8, borderRadius: 16 },
  text: { fontSize: type.label, fontFamily: font.regular },
});

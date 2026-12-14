/* Allfold — the badge designs.

   Ten layouts of the Badges screen, drawn from `data/badgeDesigns.ts`, so the
   owner can compare them on the phone he actually uses rather than in a browser
   tab. It changes nothing: the app's own screen is the one that ships, and this
   page only shows the alternatives.

   The drawings are inline SVG strings, not images — `SvgXml` renders them at
   whatever width the screen has, so one file serves a phone and a tablet and the
   bundle carries no bitmaps. `mockups/make-badges-svg.py` writes both the .svg
   files and this module, so the gallery and the files cannot drift. */

import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { metric, type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { BADGE_DESIGNS } from '../data/badgeDesigns';
import { Text } from '../ui/Text';

/** The design's own canvas — every drawing is 390 × 844. */
const CANVAS_W = 390;
const CANVAS_H = 844;

export function DesignScreen() {
  const { palette: p } = useTheme();
  const { width } = useWindowDimensions();
  const shot = Math.min(width - metric.pad * 2, 420);

  return (
    <ScrollView
      style={[s.screen, { backgroundColor: p.bg }]}
      contentContainerStyle={s.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      {BADGE_DESIGNS.map((d) => (
        <View key={d.id} style={s.item}>
          <Text style={[s.cap, { color: p.text2 }]}>
            {d.id.replace('v', '')} · {d.name}
          </Text>
          <View style={[s.frame, { borderColor: p.border }]}>
            <SvgXml xml={d.svg} width={shot} height={(shot * CANVAS_H) / CANVAS_W} />
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingTop: 16, paddingHorizontal: metric.pad, paddingBottom: 150, gap: 26 },
  item: { gap: 8 },
  cap: { fontSize: type.label, fontWeight: '600' },
  frame: { borderWidth: 1, borderRadius: 22, overflow: 'hidden', alignSelf: 'center' },
});

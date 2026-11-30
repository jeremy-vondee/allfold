/* Allfold — the sheet that explains a flip.

   Turning the phone face down hides every figure. That is invisible by design,
   which makes it confusing the first time: the money simply disappears. So the
   flip says what happened, in the same bottom sheet an editor uses, and offers
   the one action the moment calls for — show them again.

   Turning the phone back over deliberately does **not** un-hide them: the sheet
   is read after the phone is picked up, so restoring on face-up would dismiss
   the explanation before it could be read. The eye in the app bar does the same
   job, and the sheet names it. */

import { StyleSheet, View } from 'react-native';

import { useTheme } from './ThemeProvider';
import { type } from './theme';
import { Text } from './Text';
import { Button, Sheet } from './forms';
import { useApp } from '../state/AppState';

export function FlipSheet({ onClose }: { onClose: () => void }) {
  const { palette: p } = useTheme();
  const app = useApp();

  return (
    <Sheet title="Figures hidden" subtitle="You turned the phone face down." onClose={onClose}>
      <View style={s.body}>
        <Text style={[s.para, { color: p.text2 }]}>
          <Text style={{ color: p.text }}>Flip to hide</Text> blurs every amount while the phone
          lies face down, so nobody reading over your shoulder sees what you have. Nothing has
          changed — the figures are only covered.
        </Text>
        <Text style={[s.para, { color: p.text2 }]}>
          They stay hidden when you turn the phone back over. Show them again with the eye at the
          top right of any screen, or the button below.
        </Text>
        <Text style={[s.para, { color: p.text3 }]}>
          Settings › PRIVACY turns the flip off.
        </Text>
      </View>
      <Button
        label="Show my figures"
        onPress={() => {
          app.showFigures();
          onClose();
        }}
      />
      <Button label="Keep them hidden" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  body: { gap: 12, paddingBottom: 6 },
  para: { fontSize: type.body, lineHeight: type.body * 1.5 },
});

/* Allfold — the sheet that explains a flip.

   Turning the phone face down hides every figure. That is invisible by design,
   which makes it confusing the first time: the money simply disappears. So the
   flip says what happened, in the same bottom sheet an editor uses, and offers
   the one action the moment calls for — show them again.

   One state, one sheet: it is up while the phone is face down. Turning the
   phone back over shows the figures *and* dismisses the explanation — a sheet
   left up saying "showing again" covers the figures it is announcing, and its
   dimmed backdrop reads as though they were still hidden. A hide the user made
   themselves — the eye, or the button — is left alone by a flip, because that
   was not the flip's doing. */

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
          <Text style={{ color: p.text }}>Flip to hide</Text> blurs every amount when you turn the
          phone face down, so nobody reading over your shoulder sees what you have. Nothing has
          changed — the figures are only covered.
        </Text>
        <Text style={[s.para, { color: p.text2 }]}>
          Flip it face down again and they come back — one flip hides, the next shows. You can
          also show them with the eye at the top right of any screen, or the button below.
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
      <Button
        label="Keep them hidden"
        variant="ghost"
        onPress={() => {
          // A deliberate hide: turning the phone over must not undo it.
          app.keepHidden();
          onClose();
        }}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  body: { gap: 16, paddingBottom: 8 },
  para: { fontSize: type.body, lineHeight: type.body * 1.5 },
});

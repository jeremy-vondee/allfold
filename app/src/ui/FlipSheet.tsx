/* Allfold — the sheet that explains a flip.

   Turning the phone face down hides every figure. That is invisible by design,
   which makes it confusing the first time: the money simply disappears. So the
   flip says what happened, in the same bottom sheet an editor uses, and offers
   the one action the moment calls for — show them again.

   Two states, one sheet. While it is up, turning the phone back over shows the
   figures again and the sheet changes to say so — the explanation is read with
   the phone in your hand, and leaving a sheet that describes a state which no
   longer holds is how a screen ends up contradicting itself.

   Turning the phone back over shows them again, whether or not the sheet is
   still up: the flip that hid them is the flip that shows them. A hide the user
   made themselves — the eye, or the button — is left alone, because that was
   not the flip's doing. */

import { StyleSheet, View } from 'react-native';

import { useTheme } from './ThemeProvider';
import { type } from './theme';
import { Text } from './Text';
import { Button, Sheet } from './forms';
import { useApp } from '../state/AppState';

export function FlipSheet({ mode, onClose }: { mode: 'hidden' | 'shown'; onClose: () => void }) {
  const { palette: p } = useTheme();
  const app = useApp();

  if (mode === 'shown') {
    return (
      <Sheet title="Figures showing again" subtitle="You turned the phone back over." onClose={onClose}>
        <View style={s.body}>
          <Text style={[s.para, { color: p.text2 }]}>
            Every amount is back on screen, and nothing about your money changed while they were
            covered.
          </Text>
          <Text style={[s.para, { color: p.text2 }]}>
            <Text style={{ color: p.text }}>Flip to hide</Text> is still on, so putting the phone
            face down again covers them again.
          </Text>
        </View>
        <Button label="Done" onPress={onClose} />
        <Button
          label="Hide them again"
          variant="ghost"
          onPress={() => {
            app.toggleHidden();
            onClose();
          }}
        />
      </Sheet>
    );
  }

  return (
    <Sheet title="Figures hidden" subtitle="You turned the phone face down." onClose={onClose}>
      <View style={s.body}>
        <Text style={[s.para, { color: p.text2 }]}>
          <Text style={{ color: p.text }}>Flip to hide</Text> blurs every amount while the phone
          lies face down, so nobody reading over your shoulder sees what you have. Nothing has
          changed — the figures are only covered.
        </Text>
        <Text style={[s.para, { color: p.text2 }]}>
          Turn the phone back over and they come back. You can also show them with the eye at the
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
  body: { gap: 12, paddingBottom: 6 },
  para: { fontSize: type.body, lineHeight: type.body * 1.5 },
});

/* Allfold — the digit pad a PIN is entered on.

   Shared by the two places a PIN is typed: the lock screen (where the length is
   already known, so the pad submits itself on the last digit) and the screen that
   creates one (where the length is the user's to choose, so there is a Continue
   button instead).

   The dots are the display: they show how many digits are in, never the digits
   themselves, so a shoulder is not enough to read a PIN. */

import { Pressable, StyleSheet, View } from 'react-native';

import { Icon } from './Icon';
import { Text } from './Text';
import { useTheme } from './ThemeProvider';
import { font, metric, type } from './theme';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const;

export function PinDots({ filled, total }: { filled: number; total: number }) {
  const { palette: p } = useTheme();
  return (
    <View style={s.dots} accessibilityLabel={`${filled} of ${total} digits entered`}>
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={[
            s.dot,
            { borderColor: i < filled ? p.accent : p.border },
            i < filled ? { backgroundColor: p.accent } : null,
          ]}
        />
      ))}
    </View>
  );
}

export function PinPad({
  value,
  onChange,
  max,
  disabled,
  onAlt,
  altLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  /** The most digits this field takes. */
  max: number;
  disabled?: boolean;
  /** A second way in, drawn in the pad's empty corner: the fingerprint on the
      lock screen, which is where a thumb already rests. Absent on the screen
      that creates a PIN, where there is nothing to fall back to. */
  onAlt?: () => void;
  /** Its accessibility name. A glyph alone says nothing to a screen reader. */
  altLabel?: string;
}) {
  const { palette: p } = useTheme();
  const press = (key: string) => {
    if (disabled) return;
    if (key === '⌫') return onChange(value.slice(0, -1));
    if (key === '') return;
    if (value.length >= max) return;
    onChange(value + key);
  };
  return (
    <View style={s.pad}>
      {KEYS.map((key, i) =>
        key === '' && onAlt ? (
          <Pressable
            key="alt"
            onPress={onAlt}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={altLabel}
            style={({ pressed }) => [
              s.key,
              {
                backgroundColor: pressed ? p.surfacePress : 'transparent',
                borderColor: 'transparent',
                opacity: disabled ? 0.4 : 1,
              },
            ]}
          >
            <Icon name="fingerprint" size={26} color={p.accent} />
          </Pressable>
        ) : key === '' ? (
          <View key={`gap-${i}`} style={s.gap} />
        ) : (
          <Pressable
            key={key}
            onPress={() => press(key)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={key === '⌫' ? 'Delete a digit' : key}
            style={({ pressed }) => [
              s.key,
              {
                backgroundColor: pressed ? p.surfacePress : p.surface2,
                borderColor: p.border,
                opacity: disabled ? 0.4 : 1,
              },
            ]}
          >
            <Text style={[s.keyLabel, { color: p.text }]}>{key}</Text>
          </Pressable>
        ),
      )}
    </View>
  );
}

const s = StyleSheet.create({
  dots: { flexDirection: 'row', gap: 12, justifyContent: 'center', marginVertical: 18 },
  dot: { width: 13, height: 13, borderRadius: 7, borderWidth: 1.5 },
  pad: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  gap: { width: 74, height: 58 },
  key: {
    width: 74,
    height: 58,
    borderRadius: metric.radiusSm,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: { fontFamily: font.medium, fontSize: type.title },
});

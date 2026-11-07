/* Allfold — text.

   Every piece of text goes through here, for one reason: the prototype sets
   Satoshi once on `body` and everything inherits it. React Native has no such
   inheritance, so text without an explicit font falls back to the system face —
   which is how half the app ended up in Times New Roman.

   Setting the default via defaultProps does not work, because a default is only
   used when the prop is absent: any component passing a `style` would drop the
   font. So this wrapper merges instead — Satoshi first, the caller's style after,
   so a caller can still ask for a heavier weight and everything else still
   inherits. */

import React from 'react';
import {
  Text as RNText,
  TextInput as RNTextInput,
  type TextInputProps,
  type TextProps,
} from 'react-native';

import { font } from './theme';
import { useTheme } from './ThemeProvider';

export function Text({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={[{ fontFamily: font.regular }, style]} />;
}

/** Every text input, with a visible focus ring on the web build.

    The browser's default ring was removed because it clashed with the design,
    but removing it and putting nothing back leaves keyboard users with no idea
    which field is focused — the classic mistake this used to make. So the
    wrapper tracks focus and draws its own ring, in the accent colour, which is
    both visible and on-brand. On native there is no such outline and this is a
    no-op, so it is safe to keep unconditional.

    The ring is drawn as an outline rather than a border so it does not shift the
    layout when it appears. */
export function TextInput({ style, onFocus, onBlur, ...rest }: TextInputProps) {
  const { palette } = useTheme();
  const [focused, setFocused] = React.useState(false);
  return (
    <RNTextInput
      {...rest}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        { fontFamily: font.regular },
        style,
        s.noOutline,
        focused ? { ...(s.focusRing as Record<string, unknown>), outlineColor: palette.accent } : null,
      ]}
    />
  );
}

const s = {
  noOutline: { outlineStyle: 'none' } as never,
  focusRing: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineOffset: 1,
  } as never,
};

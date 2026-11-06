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

export function Text({ style, ...rest }: TextProps) {
  return <RNText {...rest} style={[{ fontFamily: font.regular }, style]} />;
}

export function TextInput({ style, ...rest }: TextInputProps) {
  return <RNTextInput {...rest} style={[{ fontFamily: font.regular }, style]} />;
}

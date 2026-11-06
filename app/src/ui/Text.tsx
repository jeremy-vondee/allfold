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

/** `outlineStyle: 'none'` removes the browser's focus ring.

    On the web build every focused input drew a blue ring, which the design does
    not have and which looked especially wrong on the search bars, where the box
    already changes on focus. It is a no-op on native, where there is no such
    outline, so it is set here once rather than on each of the four search
    inputs — and it is a web-only property, hence the cast. */
export function TextInput({ style, ...rest }: TextInputProps) {
  return (
    <RNTextInput
      {...rest}
      style={[{ fontFamily: font.regular }, style, s.noOutline]}
    />
  );
}

const s = { noOutline: { outlineStyle: 'none' } as never };

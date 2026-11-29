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

/** Every text input.

    No focus ring, on either platform: the browser's own is removed (it clashes
    with the design) and nothing is drawn in its place. The field's border, the
    caret and the text being typed already say where the input goes, and an
    accent box around the field just tapped read as noise on a phone. The ring
    that used to live here was also the only reason this wrapper tracked focus.

    `outlineStyle` is a web-only property and a no-op on native, hence the cast.
    A search field's own style can still pass it; this is the one place it has to
    be. */
export function TextInput({ style, ...rest }: TextInputProps) {
  return <RNTextInput {...rest} style={[{ fontFamily: font.regular }, style, s.noOutline]} />;
}

const s = {
  noOutline: { outlineStyle: 'none' } as never,
};

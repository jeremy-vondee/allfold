/* Allfold — the faces the app draws with, on the web.

   WOFF2 is what a browser wants: the same glyphs at a quarter of the size, so the
   first paint is not waiting on four uncompressed fonts. A device cannot read it
   at all — `expo-font` on Android and iOS only parses TTF and OTF, and a WOFF2
   handed to it fails to load, leaving the whole app in the system face. So the
   two platforms get their own file, chosen by Metro, and `App.tsx` asks for one
   name. Keep the keys in step with `ui/Text.tsx`, which names them. */
export const FONTS = {
  Satoshi_400Regular: require('../../assets/fonts/satoshi-400.woff2'),
  Satoshi_500Medium: require('../../assets/fonts/satoshi-500.woff2'),
  Satoshi_700Bold: require('../../assets/fonts/satoshi-700.woff2'),
  Satoshi_900Black: require('../../assets/fonts/satoshi-900.woff2'),
};

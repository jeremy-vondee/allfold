/* Allfold — the faces the app draws with, on a device.

   TTF, because that is the only shape `expo-font` parses natively: its Android
   loader hands the file to `Typeface.createFromAsset`, which reads a TrueType or
   OpenType file and nothing else. The WOFF2 the web build ships cannot be parsed
   there, so the app fell back to the system face on a phone — silently, because
   the fallback exists so a bad font never bricks the app. The TTF files are the
   same faces converted, not a different typeface. */
export const FONTS = {
  Satoshi_400Regular: require('../../assets/fonts/satoshi-400.ttf'),
  Satoshi_500Medium: require('../../assets/fonts/satoshi-500.ttf'),
  Satoshi_700Bold: require('../../assets/fonts/satoshi-700.ttf'),
  Satoshi_900Black: require('../../assets/fonts/satoshi-900.ttf'),
};

/* Allfold — app entry.

   Fonts load before the first render, so a figure is never drawn in a fallback
   face and then reflowed. The prototype self-hosts Satoshi; so does the app. */

import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useFonts } from 'expo-font';

import { AppProvider } from './src/state/AppState';
import { NavProvider } from './src/state/nav';
import { ThemeProvider } from './src/ui/ThemeProvider';
import { Root } from './src/ui/Root';

export default function App() {
  const [loaded] = useFonts({
    Satoshi_400Regular: require('./assets/fonts/satoshi-400.woff2'),
    Satoshi_500Medium: require('./assets/fonts/satoshi-500.woff2'),
    Satoshi_700Bold: require('./assets/fonts/satoshi-700.woff2'),
    Satoshi_900Black: require('./assets/fonts/satoshi-900.woff2'),
  });

  if (!loaded) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ThemeProvider>
      <AppProvider>
        <NavProvider>
          <Root />
        </NavProvider>
      </AppProvider>
    </ThemeProvider>
  );
}

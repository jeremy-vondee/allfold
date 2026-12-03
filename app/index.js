/* First import, on purpose: gesture-handler has to install itself before any
   other module builds a native view, or a `GestureDetector` on Android throws
   while mounting. It is the documented first line of an Expo entry file. */
import 'react-native-gesture-handler';

/* Before anything else that may reach the crypto: Hermes has no
   `crypto.getRandomValues`, and the store asks for bytes on the first load. */
import './src/polyfills';

import { registerRootComponent } from 'expo';
import React from 'react';
import { ScrollView, Text, View } from 'react-native';

/* If the app cannot even be imported, say so on screen.

   A release build has no red box. A module that throws while it is being
   evaluated takes the process down, and all the user sees is the system's
   "Allfold keeps stopping" — which names no cause and cannot be reported. That
   cost a round of guessing on a device with no debugger attached. This renders
   the message instead: no providers, no theme, no store, because any of those
   could be the thing that failed. */
function Crash({ error }) {
  const message = String((error && (error.stack || error.message)) || error);
  return (
    <View style={{ flex: 1, backgroundColor: '#0b0e14', paddingTop: 72, paddingHorizontal: 20 }}>
      <Text style={{ color: '#e6e9ef', fontSize: 22, fontWeight: '700', marginBottom: 10 }}>
        Allfold could not start
      </Text>
      <Text style={{ color: '#a9b1c1', fontSize: 15, marginBottom: 18 }}>
        This is the error that stopped it. Send it on and it can be fixed.
      </Text>
      <ScrollView>
        <Text style={{ color: '#ffb4a8', fontSize: 13, lineHeight: 18 }}>{message}</Text>
      </ScrollView>
    </View>
  );
}

let App;
try {
  App = require('./App').default;
} catch (error) {
  App = () => <Crash error={error} />;
}

// registerRootComponent calls AppRegistry.registerComponent('main', () => App)
// and sets up the environment for both native and web.
registerRootComponent(App);

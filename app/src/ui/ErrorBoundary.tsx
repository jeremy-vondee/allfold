/* The last resort when a render throws.

   React unmounts the whole tree when a render throws with no boundary above it,
   which leaves `#root` showing its own background — `#0b0e14`, near-black — and
   no message. A crash then reads as "the screen went black", which is
   indistinguishable from a bundle that never loaded and impossible to report.

   So a boundary sits above everything: the failure still stops that subtree, but
   the user sees what happened and can retry, and the stack survives in the
   console for whoever is debugging.

   This is a class component because `componentDidCatch` has no hook equivalent.
   It reads the scheme from `useColorScheme` rather than `useTheme` on purpose:
   it sits *outside* `ThemeProvider`, so a theme that threw could never be shown
   by a boundary that needed the theme to draw itself. */

import React from 'react';
import { Pressable, StyleSheet, View, useColorScheme } from 'react-native';

import { Text } from './Text';
import { type } from './theme';
import { captureException } from './analytics';

type Props = { children: React.ReactNode };
type State = { error: Error | null };

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Kept in the console as well as on screen: the stack is the useful part when
    // someone reports it, and the on-screen text has to stay short.
    console.error('Allfold render error:', error, info.componentStack);
    // The one failure React swallows: a render throw never reaches the global
    // handler, so the boundary is the only place it can be reported.
    captureException(error, 'render');
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return <Failure error={error} onRetry={() => this.setState({ error: null })} />;
  }
}

/** Split out so it can use a hook: a class cannot, and the palette is the one
    thing worth matching so the failure does not glare in a dark room. */
function Failure({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={[s.wrap, { backgroundColor: dark ? '#0b0e14' : '#f4f6fa' }]}>
      <Text style={[s.title, { color: dark ? '#f4f6fa' : '#0b0e14' }]}>
        Something went wrong
      </Text>
      <Text style={[s.body, { color: dark ? '#98a2b3' : '#475467' }]}>
        This screen could not be drawn. Your data has not been changed.
      </Text>
      <Text style={[s.detail, { color: dark ? '#98a2b3' : '#475467' }]}>{error.message}</Text>
      <Pressable
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Try again"
        style={s.retry}
      >
        <Text style={s.retryText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  title: { fontSize: type.title, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: type.body, textAlign: 'center' },
  detail: { fontSize: type.label, textAlign: 'center', fontFamily: 'monospace' },
  retry: {
    marginTop: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#2f6bff',
  },
  retryText: { fontSize: type.body, fontWeight: '600', color: '#ffffff' },
});

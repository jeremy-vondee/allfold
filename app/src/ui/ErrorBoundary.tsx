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
import { Pressable, ScrollView, StyleSheet, View, useColorScheme } from 'react-native';

import { Text } from './Text';
import { type } from './theme';
import { captureException } from './analytics';

type Props = { children: React.ReactNode };
type State = { error: Error | null; stack: string | null };

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, stack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // The stack is kept on screen as well as in the console: the owner reports
    // the app from a phone, where the console is unavailable, so the log text
    // has to be readable and selectable here.
    this.setState({ stack: info.componentStack ?? null });
    console.error('Allfold render error:', error, info.componentStack);
    // The one failure React swallows: a render throw never reaches the global
    // handler, so the boundary is the only place it can be reported.
    captureException(error, 'render');
  }

  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    return (
      <Failure
        error={error}
        stack={stack}
        onRetry={() => this.setState({ error: null, stack: null })}
      />
    );
  }
}

/** Split out so it can use a hook: a class cannot, and the palette is the one
    thing worth matching so the failure does not glare in a dark room. */
function Failure({ error, stack, onRetry }: { error: Error; stack: string | null; onRetry: () => void }) {
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#f4f6fa' : '#0b0e14';
  const sub = dark ? '#98a2b3' : '#475467';
  const log = `${error.name}: ${error.message}${stack ? `\n\n${stack}` : ''}`;
  return (
    <View style={[s.wrap, { backgroundColor: dark ? '#0b0e14' : '#f4f6fa' }]}>
      <Text style={[s.title, { color: ink }]}>Something went wrong</Text>
      <Text style={[s.body, { color: sub }]}>
        Allfold hit a problem drawing this screen. Your money and records stay saved on this
        device and nothing in them was changed.
      </Text>
      <Text style={[s.body, { color: sub }]}>
        Tap Try again. If this keeps happening, open Settings › Problem log, save the log, and
        send it with a note of what you were doing.
      </Text>
      <ScrollView
        style={s.logScroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.logBox, { borderColor: dark ? '#344054' : '#d0d5dd' }]}
      >
        <Text selectable style={[s.detail, { color: sub }]}>
          {log}
        </Text>
      </ScrollView>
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
    padding: 24,
    gap: 16,
  },
  title: { fontSize: type.title, fontWeight: '700', textAlign: 'center' },
  body: { fontSize: type.body, textAlign: 'center' },
  logScroll: { flexGrow: 0, maxHeight: 240, alignSelf: 'stretch' },
  logBox: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  detail: { fontSize: type.tiny, fontFamily: 'monospace' },
  retry: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#2f6bff',
  },
  retryText: { fontSize: type.body, fontWeight: '600', color: '#ffffff' },
});

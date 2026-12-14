/* Allfold — send feedback.

   There is no server, so there is no "submit" that could lie. The message is
   composed here and handed to the phone's own mail app: the user sees the
   address, the subject and the text before anything leaves the device, and the
   app never learns whether it was sent.

   What travels with it is only what makes a bug report actionable — the app's
   version, the platform and the build channel. No ledger figure, no account name
   and no email address is added: the user's own mail app shows exactly what is in
   the body, and that body is theirs to edit. */

import { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';

import { type } from '../ui/theme';
import { useTheme } from '../ui/ThemeProvider';
import { Card, SectionHead } from '../ui/components';
import { Button, Choice, Notice, TextField } from '../ui/forms';
import { SettingsPage } from '../ui/settingsRows';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';

/* The one place the address is written down. It has to be a mailbox someone
   reads; change it here and nowhere else. */
export const FEEDBACK_EMAIL = 'hello@allfold.app';

type Kind = 'bug' | 'idea' | 'other';

const KINDS: readonly { value: Kind; label: string }[] = [
  { value: 'bug', label: 'Something broke' },
  { value: 'idea', label: 'An idea' },
  { value: 'other', label: 'Something else' },
];

const SUBJECT: Record<Kind, string> = {
  bug: 'Allfold — something broke',
  idea: 'Allfold — an idea',
  other: 'Allfold — feedback',
};

/** The body the mail app opens with: the user's words, then the facts that make
    them reproducible. Exported so a test can pin what leaves the device. */
export function feedbackBody(kind: Kind, message: string, env: { version: string; platform: string }): string {
  return [
    message.trim(),
    '',
    '—',
    `Allfold ${env.version} · ${env.platform}`,
    `Sent from More › Send feedback (${kind})`,
  ].join('\n');
}

export function feedbackUrl(kind: Kind, message: string, env: { version: string; platform: string }): string {
  const query = [
    `subject=${encodeURIComponent(SUBJECT[kind])}`,
    `body=${encodeURIComponent(feedbackBody(kind, message, env))}`,
  ].join('&');
  return `mailto:${FEEDBACK_EMAIL}?${query}`;
}

export function FeedbackScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const [kind, setKind] = useState<Kind>('bug');
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);

  const env = {
    version: Constants.expoConfig?.version ?? 'unknown',
    platform: `${Constants.platform?.ios ? 'iOS' : Constants.platform?.android ? 'Android' : 'Web'} ${
      Constants.expoConfig?.sdkVersion ? `· SDK ${Constants.expoConfig.sdkVersion}` : ''
    }`.trim(),
  };

  const send = async () => {
    setFailed(false);
    const url = feedbackUrl(kind, message, env);
    try {
      await Linking.openURL(url);
      app.showToast('Opening your mail app');
    } catch {
      // No mail app, or the platform refused: say where to write instead of
      // looking like the message went somewhere.
      setFailed(true);
    }
  };

  return (
    <SettingsPage>
      <SectionHead title="Feedback" />
      <Card>
        <Choice options={KINDS} value={kind} onChange={setKind} />
        <TextField
          value={message}
          onChangeText={setMessage}
          placeholder="What happened, or what would you like to see?"
          multiline
          autoCapitalize="none"
          accessibilityLabel="Your feedback"
        />
        {failed ? (
          <Notice message={`No mail app would open. Write to ${FEEDBACK_EMAIL} instead.`} />
        ) : null}
        <View style={s.actions}>
          <Button label="Open in mail" onPress={send} disabled={message.trim().length === 0} />
        </View>
      </Card>
      <Card>
        <Text style={[s.foot, { color: p.text2 }]}>
          {`The message goes to ${FEEDBACK_EMAIL} from your own mail app. Allfold adds its version and platform so a bug can be reproduced — nothing from your ledger.`}
        </Text>
      </Card>
    </SettingsPage>
  );
}

const s = StyleSheet.create({
  actions: { marginTop: 4 },
  foot: { fontSize: type.label, lineHeight: 20 },
});

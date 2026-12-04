/* Allfold — what the app tells you about, and nothing else to decide.

   One switch, because the app knows what is worth a notice: a budget turning
   amber and then red, a payment or a goal coming due, a term maturing, a
   dividend going ex. The page says what will arrive; the lead time is fixed.
   Permission is the one thing the app cannot grant itself, so it is asked for
   here — on the page about notifications, not on the Settings index. */

import { Linking, Platform } from 'react-native';
import { Card, SectionHead } from '../ui/components';
import { Button, Notice } from '../ui/forms';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { SettingsPage, ToggleRow, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';

export function NotificationsScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const on = app.settings.notifyBudget && app.settings.notifyPlanned && app.settings.notifyGoals;

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.sub, { color: p.text2 }]}>
          {!app.canNotify
            ? 'This build cannot show system notifications, so notices appear only inside the app.'
            : Platform.OS === 'web'
              ? 'Notices appear while Allfold is open. There is no server to wake the app in the background, so a notice is raised the next time you open it.'
              : 'A reminder with a date — a payment, a maturity, an ex-dividend day — is scheduled with the phone, so it arrives even when Allfold is closed. A budget turning amber can only be noticed while the app is open.'}
        </Text>

        <ToggleRow
          title="Send me notifications"
          sub="A budget turning amber and again when it goes red, a payment or a goal before it falls due, a term maturing, and the day before a dividend goes ex — all automatic, a day ahead."
          value={on}
          onChange={(v) => {
            app.setSetting('notifyBudget', v);
            app.setSetting('notifyPlanned', v);
            app.setSetting('notifyGoals', v);
            if (v) void app.askNotifyPermission();
          }}
          last
        />
      </Card>

      {/* Permission is the one thing the app cannot grant itself. On the web it
          is the browser's per-site switch; on a phone it is Android's own — and
          once Android has been told "no", the app may not ask again, so the only
          way back is the system screen. Saying "blocked" with no way out is what
          this section exists to avoid. */}
      {app.canNotify && app.notifyPermission !== 'granted' ? (
        <>
          <SectionHead title="PERMISSION" />
          <Card>
            <Notice
              tone={app.notifyPermission === 'denied' ? 'bad' : 'good'}
              message={
                app.notifyPermission === 'denied'
                  ? Platform.OS === 'web'
                    ? 'Notifications are blocked for this site. Allow them in your browser’s settings, then reload.'
                    : 'Notifications are blocked for Allfold. Turn them on in Settings › Apps › Allfold › Notifications.'
                  : 'Allow notifications to have these arrive as system notices.'
              }
            />
            <Button
              variant="ghost"
              label={app.notifyPermission === 'denied' ? 'Open notification settings' : 'Allow notifications'}
              onPress={() => {
                if (app.notifyPermission === 'denied') {
                  if (Platform.OS === 'web') return;
                  // Android's app-info screen, then come back: the store re-reads
                  // the permission on returning to the foreground.
                  void Linking.openSettings();
                  return;
                }
                void app.askNotifyPermission();
              }}
              style={{ marginTop: 10 }}
            />
          </Card>
        </>
      ) : null}
    </SettingsPage>
  );
}

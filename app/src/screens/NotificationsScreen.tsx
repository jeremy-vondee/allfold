/* Allfold — what the app tells you about, and nothing else to decide.

   One switch, because the app knows what is worth a notice: a budget turning
   amber and then red, a payment or a goal coming due, a term maturing, a
   dividend going ex. The page says what will arrive; the lead time is fixed.
   Permission is the one thing the app cannot grant itself, so it is asked for
   here — on the page about notifications, not on the Settings index. */

import { Linking, Platform } from 'react-native';
import { Card } from '../ui/components';
import { Button } from '../ui/forms';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { SettingsPage, ToggleRow, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';

export function NotificationsScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const t = useT();
  const on = app.settings.notifyBudget && app.settings.notifyPlanned && app.settings.notifyGoals;
  const blocked = app.notifyPermission === 'denied';

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.sub, { color: p.text2 }]}>
          {Platform.OS === 'web' ? t('notif.webNote') : t('notif.nativeNote')}
        </Text>

        <ToggleRow
          title={t('notif.switch')}
          sub={t('notif.switchSub')}
          value={on}
          onChange={(v) => {
            app.setSetting('notifyBudget', v);
            app.setSetting('notifyPlanned', v);
            app.setSetting('notifyGoals', v);
            if (v) void app.askNotifyPermission();
          }}
          last={app.notifyPermission === 'granted' || !app.canNotify}
        />

        {/* Permission is the one thing the app cannot grant itself. On a phone,
            once Android has been told "no", the app may not ask again — so the
            row offers the system screen instead of a button that does nothing. */}
        {app.canNotify && app.notifyPermission !== 'granted' ? (
          <Button
            variant="ghost"
            label={blocked ? t('notif.openSettings') : t('notif.allow')}
            onPress={() => {
              if (blocked) {
                if (Platform.OS === 'web') return;
                void Linking.openSettings();
                return;
              }
              void app.askNotifyPermission();
            }}
            style={{ marginTop: 10 }}
          />
        ) : null}

        {/* The only way to see the queue with your own eyes: one reminder, sent
            through the same path a real one takes. A duplicate queue shows up as
            more than one banner. */}
        <Button
          variant="ghost"
          label={t('notif.test')}
          onPress={() => void app.sendTestReminder()}
          style={{ marginTop: 10 }}
        />
      </Card>
    </SettingsPage>
  );
}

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

export function NotificationsScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const on = app.settings.notifyBudget && app.settings.notifyPlanned && app.settings.notifyGoals;
  const blocked = app.notifyPermission === 'denied';

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.sub, { color: p.text2 }]}>
          {Platform.OS === 'web'
            ? 'Notices appear while Allfold is open.'
            : 'A reminder with a date arrives even when Allfold is closed.'}
        </Text>

        <ToggleRow
          title="Send me notifications"
          sub="Everything worth telling you, automatically: budgets, payments, goals, maturities and dividends, a day ahead."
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
            label={blocked ? 'Open notification settings' : 'Allow notifications'}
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
      </Card>
    </SettingsPage>
  );
}

/* Allfold — the language the app speaks.

   English is what ships. The choice is stored so a translation can be added
   without moving a setting, and every other language says plainly that it is not
   written yet rather than pretending to switch. */

import { Pressable, View } from 'react-native';
import { Card } from '../ui/components';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { SettingsPage, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';
import { LANGUAGES } from '../data/languages';

export function LanguagesScreen() {
  const app = useApp();
  const { palette: p } = useTheme();

  return (
    <SettingsPage>
      <Card>
        {LANGUAGES.map((lang, i) => {
          const on = app.settings.language === lang.code;
          const last = i === LANGUAGES.length - 1;
          return (
            <Pressable
              key={lang.code}
              disabled={!lang.ready}
              onPress={() => app.setSetting('language', lang.code)}
              accessibilityRole="button"
              accessibilityLabel={lang.name}
              style={[
                s.statRow,
                !last && { borderBottomColor: p.border, borderBottomWidth: 1 },
              ]}
            >
              <View style={s.statMeta}>
                <Text style={[s.title, { color: lang.ready ? p.text : p.text3 }]}>{lang.name}</Text>
                <Text style={[s.sub, { color: p.text2 }]}>
                  {lang.ready ? 'Written in full' : 'Not written yet'}
                </Text>
              </View>
              <Text style={[s.statValue, { color: on ? p.accent : p.text3 }]}>
                {on ? 'In use' : lang.ready ? '' : '—'}
              </Text>
            </Pressable>
          );
        })}
      </Card>
    </SettingsPage>
  );
}

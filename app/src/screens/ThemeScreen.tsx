/* Allfold — light, dark or the device's own choice.

   The theme follows the device until the user says otherwise, and that choice is
   what is stored. Short numbers is a separate page: it changes how a figure is
   written, not how the app looks. */

import { View } from 'react-native';
import { Card, Chip } from '../ui/components';
import { Text } from '../ui/Text';
import { SettingsPage, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';
import { type ThemeName } from '../ui/theme';
import { themeModeKey } from '../logic/i18n';
import { useT } from '../ui/useT';

const THEMES: ThemeName[] = ['light', 'dark', 'system'];

export function ThemeScreen() {
  const { palette: p, name, setTheme, resolved } = useTheme();
  const t = useT();

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.title, { color: p.text }]}>{t('theme.title')}</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {name === 'system'
            ? t('theme.system', { mode: t(themeModeKey(resolved)) })
            : t('theme.always', { mode: t(themeModeKey(name)) })}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {THEMES.map((id) => (
            <Chip
              key={id}
              label={t(themeModeKey(id))}
              on={name === id}
              onPress={() => setTheme(id)}
            />
          ))}
        </View>
      </Card>
    </SettingsPage>
  );
}

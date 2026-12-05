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

const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

export function ThemeScreen() {
  const { palette: p, name, setTheme, resolved } = useTheme();

  return (
    <SettingsPage>
      <Card>
        <Text style={[s.title, { color: p.text }]}>Theme</Text>
        <Text style={[s.sub, { color: p.text2 }]}>
          {name === 'system' ? `Following your device · ${resolved}` : `Always ${name}`}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          {THEMES.map((t) => (
            <Chip key={t.id} label={t.label} on={name === t.id} onPress={() => setTheme(t.id)} />
          ))}
        </View>
      </Card>
    </SettingsPage>
  );
}

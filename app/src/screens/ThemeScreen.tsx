/* Allfold — the theme, and how figures are written.

   Both are appearance choices and both were in Settings' first card, which made
   the index start with a control rather than a list. The theme follows the
   device until the user says otherwise, and that choice is what is stored. */

import { View } from 'react-native';
import { Card, Chip } from '../ui/components';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { SettingsPage, ToggleRow, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';
import { type ThemeName } from '../ui/theme';

const THEMES: { id: ThemeName; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
];

export function ThemeScreen() {
  const app = useApp();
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

        <ToggleRow
          title="Short numbers"
          sub="Write large amounts as 24.5m rather than 24,479,442.31"
          value={app.settings.shortNumbers}
          onChange={(v) => app.setSetting('shortNumbers', v)}
          last
        />
      </Card>
    </SettingsPage>
  );
}

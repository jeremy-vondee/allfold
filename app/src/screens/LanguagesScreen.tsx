/* Allfold — the language the app speaks.

   The list is written in the language the app is currently using, so a Dutch
   user sees "Engels, Frans, Spaans, Duits" rather than a jumble of endonyms. The
   language in use is marked with a tick, not a sentence: every row is a choice,
   and only one of them is already chosen. */

import { Pressable, View } from 'react-native';
import { Card } from '../ui/components';
import { useApp } from '../state/AppState';
import { Text } from '../ui/Text';
import { Icon } from '../ui/Icon';
import { SettingsPage, settingsRowStyles as s } from '../ui/settingsRows';
import { useTheme } from '../ui/ThemeProvider';
import { LANGUAGES, languageName, type Lang } from '../logic/i18n';
import { useT } from '../ui/useT';

export function LanguagesScreen() {
  const app = useApp();
  const { palette: p } = useTheme();
  const t = useT();
  const current = app.settings.language as Lang;

  return (
    <SettingsPage>
      <Card>
        {LANGUAGES.map((lang, i) => {
          const on = current === lang.code;
          const last = i === LANGUAGES.length - 1;
          return (
            <Pressable
              key={lang.code}
              disabled={!lang.ready}
              onPress={() => app.setSetting('language', lang.code)}
              accessibilityRole="button"
              accessibilityLabel={languageName(current, lang.code)}
              accessibilityState={{ selected: on }}
              style={[
                s.statRow,
                !last && { borderBottomColor: p.border, borderBottomWidth: 1 },
              ]}
            >
              <View style={s.statMeta}>
                <Text style={[s.title, { color: lang.ready ? p.text : p.text3 }]}>
                  {languageName(current, lang.code)}
                </Text>
                {lang.ready ? null : (
                  <Text style={[s.sub, { color: p.text2 }]}>{t('lang.notWritten')}</Text>
                )}
              </View>
              {on ? <Icon name="check" size={20} color={p.accent} /> : null}
            </Pressable>
          );
        })}
      </Card>
    </SettingsPage>
  );
}

/* Allfold — the language the app speaks.

   Each row is titled with the language's own name, which never changes, and
   carries the name in the language you are using underneath it — "English" with
   "Engels" below once Dutch is chosen. Where the two are the same the second
   line is left out, so an English reader sees "English" and nothing under it.
   The language in use is marked with a tick rather than a sentence. */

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
          const translated = languageName(current, lang.code);
          const showTranslated = translated !== lang.name;
          return (
            <Pressable
              key={lang.code}
              disabled={!lang.ready}
              onPress={() => app.setSetting('language', lang.code)}
              accessibilityRole="button"
              accessibilityLabel={showTranslated ? `${lang.name}, ${translated}` : lang.name}
              accessibilityState={{ selected: on }}
              style={[
                s.statRow,
                !last && { borderBottomColor: p.border, borderBottomWidth: 1 },
              ]}
            >
              <View style={s.statMeta}>
                <Text style={[s.title, { color: lang.ready ? p.text : p.text3 }]}>
                  {lang.name}
                </Text>
                {showTranslated ? (
                  <Text style={[s.sub, { color: p.text2 }]}>{translated}</Text>
                ) : null}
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

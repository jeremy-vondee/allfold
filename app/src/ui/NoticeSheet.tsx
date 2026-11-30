/* Allfold — the reminders sheet.

   `logic/notify.ts` decides what is due; this is where a phone shows it. There is
   no system notification on a device, and a PWA has no background process either,
   so a notice is raised while the app is open — which makes this sheet the
   honest place for it, on both platforms. On the web the same notice also goes
   out through the browser's Notification API when the user allowed it; the two
   read one list, so they cannot disagree.

   Acknowledging writes the keys to the same store the system notifications use,
   so a notice dismissed here is not raised again on the next open. */

import { StyleSheet, View } from 'react-native';

import { useTheme } from './ThemeProvider';
import { metric, type } from './theme';
import { Text } from './Text';
import { Button, Sheet } from './forms';
import { useApp } from '../state/AppState';

export function NoticeSheet({ onClose }: { onClose: () => void }) {
  const { palette: p } = useTheme();
  const app = useApp();
  const many = app.notices.length > 1;

  return (
    <Sheet
      title={many ? `${app.notices.length} reminders` : 'A reminder'}
      subtitle="From your own budgets and plans."
      onClose={onClose}
    >
      <View style={s.list}>
        {app.notices.map((n) => (
          <View key={n.key} style={[s.row, { borderColor: p.separator }]}>
            <Text style={[s.title, { color: p.text }]}>{n.title}</Text>
            <Text style={[s.body, { color: p.text2 }]}>{n.body}</Text>
          </View>
        ))}
      </View>
      <Button
        label="Got it"
        onPress={() => {
          app.dismissNotices();
          onClose();
        }}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  list: { gap: 12, paddingBottom: 4 },
  row: { borderWidth: 1, borderRadius: metric.radiusSm, padding: 12, gap: 4 },
  title: { fontSize: type.body, fontFamily: 'Satoshi_700Bold' },
  body: { fontSize: type.small, lineHeight: type.small * 1.45 },
});

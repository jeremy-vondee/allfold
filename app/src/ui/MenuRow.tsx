/* Allfold — one row of a screen's menu.

   A goal's menu and a debt's are the same list with different words — a debt is
   a goal with terms on it — so the row lives here rather than in either screen.
   An icon in a soft disc, the action, and a line saying what it touches. */

import { Pressable, StyleSheet, View } from 'react-native';

import { font, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const { palette: p } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [s.row, { backgroundColor: pressed ? p.surfacePress : 'transparent' }]}
    >
      <View style={[s.icon, { backgroundColor: p.surface2 }]}>
        <Icon name={icon} size={17} color={p.text2} />
      </View>
      <View style={s.text}>
        <Text style={[s.title, { color: p.text }]}>{title}</Text>
        <Text style={[s.sub, { color: p.text3 }]}>{subtitle}</Text>
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 16, paddingHorizontal: 16, borderRadius: 12 },
  icon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: type.body, fontFamily: font.bold },
  sub: { fontSize: type.tiny, marginTop: 1 },
});

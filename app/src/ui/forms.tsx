/* Allfold — form primitives.

   Phase 3 adds several editors (account, wallet, category, holding,
   transaction). Rather than let each one grow its own input, chip row and
   button, they are built once here. The point is not brevity: it is that every
   editor then behaves the same way — the same tap target, the same inline
   refusal, the same two-step delete — so a person learns the pattern once.

   Two deliberate choices:

   - **A refusal is shown, never swallowed.** Every mutation returns a reason
     when it declines (a wallet still holds accounts, a category is still in
     use). `Notice` is where that reason lands, so the user is told why nothing
     happened instead of the button appearing to do nothing.

   - **Delete is two-step, inline.** No second modal on top of the sheet — a
     confirm row replaces the button. A nested modal on a phone is fiddly, and
     an accidental delete of an account takes its transactions with it. */

import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';

import { font, metric, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text, TextInput } from './Text';
import { Chip } from './components';

/** The sheet chrome every editor shares: scrim, grab handle, title, scroll. */
export function Sheet({
  onClose,
  title,
  subtitle,
  children,
}: {
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  const { palette: p } = useTheme();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={s.scrim} onPress={onClose}>
        <Pressable
          style={[s.sheet, { backgroundColor: p.surface }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[s.grab, { backgroundColor: p.surface3 }]} />
          <Text style={[s.h3, { color: p.text }]}>{title}</Text>
          {subtitle ? <Text style={[s.sub, { color: p.text2 }]}>{subtitle}</Text> : null}
          <ScrollView style={s.scroll} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const { palette: p } = useTheme();
  return (
    <View style={s.field}>
      <Text style={[s.fieldLabel, { color: p.text2 }]}>{label}</Text>
      {children}
    </View>
  );
}

/** A single-line text field. */
export function TextField({
  value,
  onChangeText,
  placeholder,
  keyboardType,
  autoCapitalize,
  autoFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  keyboardType?: 'default' | 'decimal-pad' | 'number-pad';
  autoCapitalize?: 'none' | 'characters' | 'words';
  autoFocus?: boolean;
}) {
  const { palette: p } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={p.text3}
      keyboardType={keyboardType}
      autoCapitalize={autoCapitalize}
      autoFocus={autoFocus}
      style={[s.input, { color: p.text, backgroundColor: p.surface2, borderColor: p.border }]}
    />
  );
}

/** A row of single-choice chips. The generic behind every picker in the app. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={s.chips}>
      {options.map((o) => (
        <Chip key={o.value} label={o.label} on={value === o.value} onPress={() => onChange(o.value)} />
      ))}
    </View>
  );
}

/** An emoji chosen from a shortlist, with the option to type any other.

    A shortlist because a phone keyboard has no obvious emoji key, and an
    account called "Monzo" with a bank glyph reads better than one with none.
    Free text stays available for anything not in the list. */
export function EmojiField({
  value,
  onChange,
  choices,
}: {
  value: string;
  onChange: (v: string) => void;
  choices: readonly string[];
}) {
  const { palette: p } = useTheme();
  return (
    <View>
      <View style={s.chips}>
        {choices.map((e) => (
          <Pressable
            key={e}
            onPress={() => onChange(e)}
            accessibilityRole="button"
            accessibilityLabel={`Use ${e}`}
            style={[
              s.emojiBtn,
              {
                backgroundColor: value === e ? p.accent : p.surface2,
                borderColor: value === e ? p.accent : p.border,
              },
            ]}
          >
            <Text style={s.emoji}>{e}</Text>
          </Pressable>
        ))}
      </View>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder="or type one"
        placeholderTextColor={p.text3}
        style={[s.input, s.emojiInput, { color: p.text, backgroundColor: p.surface2, borderColor: p.border }]}
      />
    </View>
  );
}

/** The reason a change was refused, or a confirmation that it was not. */
export function Notice({ message, tone = 'bad' }: { message: string; tone?: 'bad' | 'good' }) {
  const { palette: p } = useTheme();
  const color = tone === 'bad' ? p.neg : p.pos;
  return (
    <View style={[s.notice, { borderColor: color, backgroundColor: p.surface2 }]}>
      <Text style={[s.noticeText, { color }]}>{message}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost' | 'danger';
  disabled?: boolean;
}) {
  const { palette: p } = useTheme();
  const bg = variant === 'primary' ? p.accent : variant === 'danger' ? p.neg : p.surface2;
  const ink = variant === 'ghost' ? p.text : p.accentInk;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      style={[s.btn, { backgroundColor: bg, borderColor: p.border }, disabled && s.btnDisabled]}
    >
      <Text style={{ color: ink, fontSize: type.body, fontFamily: font.bold }}>{label}</Text>
    </Pressable>
  );
}

/** A delete that asks first. Pressing it swaps in a confirm row, so a mistaken
    tap costs one more tap rather than an account and its history. */
export function DeleteButton({
  label = 'Delete',
  onConfirm,
  disabled,
}: {
  label?: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const { palette: p } = useTheme();
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button label={label} variant="danger" onPress={() => setConfirming(true)} disabled={disabled} />
    );
  }
  return (
    <View style={s.confirmRow}>
      <View style={{ flex: 1 }}>
        <Button label="Cancel" variant="ghost" onPress={() => setConfirming(false)} />
      </View>
      <View style={{ flex: 1 }}>
        <Button
          label="Yes, delete"
          variant="danger"
          onPress={() => {
            setConfirming(false);
            onConfirm();
          }}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,.45)', justifyContent: 'flex-end' },
  sheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
    maxHeight: '86%',
  },
  grab: { width: 38, height: 4, borderRadius: 99, alignSelf: 'center', marginTop: 6, marginBottom: 14 },
  // A flex child does not shrink to fit by default in React Native (flexShrink
  // is 0, unlike the web), so without this the sheet overruns its cap and the
  // lower fields cannot be reached.
  scroll: { flexShrink: 1 },
  h3: { fontSize: type.heading, fontFamily: font.bold, marginBottom: 4 },
  sub: { fontSize: type.label, marginBottom: 10 },
  field: { marginBottom: 12 },
  fieldLabel: { fontSize: type.label, fontFamily: font.bold, marginBottom: 6 },
  input: {
    width: '100%',
    minHeight: metric.tap,
    paddingHorizontal: 12,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    fontSize: type.body,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingVertical: 2 },
  emojiBtn: {
    minWidth: metric.tap,
    minHeight: metric.tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: metric.radiusSm,
    borderWidth: 1,
  },
  emoji: { fontSize: 20 },
  emojiInput: { marginTop: 8 },
  notice: { borderRadius: metric.radiusSm, borderWidth: 1, padding: 10, marginBottom: 10 },
  noticeText: { fontSize: type.label, fontFamily: font.bold },
  btn: {
    minHeight: metric.tap,
    borderRadius: metric.radiusSm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  btnDisabled: { opacity: 0.4 },
  confirmRow: { flexDirection: 'row', gap: 8 },
} as Record<string, ViewStyle | object>);

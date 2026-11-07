/* Allfold — the category editor.

   Two shapes, and the difference is the whole point of the flow:

   - **Add category** (no id, no parent) is always a *main* category. There is
     no parent field, because a person who taps "Add category" means "an entry
     in the list", not "a child of something". The way to make a child is to
     tap the parent first.

   - **Edit category** (an id) is where subcategories come from: the sheet
     lists the ones already under this category and offers "Add subcategory",
     so a child is only ever created from inside its parent. Nothing has to be
     understood about parents and levels to get the nesting right — you go
     where the child belongs and add it there.

   A subcategory (a parent was named when it opened) is the same sheet as a
   main one minus the subcategory section: one level deep means a subcategory
   cannot hold children of its own.

   There is no Parent field at all. Parenting is decided by *where* you add a
   thing, never by a dropdown: a main category stays main, and a subcategory is
   born under the parent you tapped. A "Top level (no parent)" picker only ever
   offered a way to contradict that, so it is gone — moving a category is a
   thing you do by deleting it and re-adding it where it belongs, which is also
   the only way that cannot leave children stranded two levels deep. */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';
import type { Category } from '../types';
import { CATEGORY_ICONS } from '../data/icons';
import { useTheme } from '../ui/ThemeProvider';
import { Button, DeleteButton, Field, IconPicker, Notice, Sheet, TextField } from '../ui/forms';
import { Row, Avatar } from '../ui/components';
import { Text } from '../ui/Text';
import { font, type } from '../ui/theme';

const TINTS = ['#2f6bff', '#12a150', '#7b5cff', '#00c805', '#f5a524', '#ff6b9d', '#00b8d9', '#e5484d'];

export function CategoryEditor({ id, parentId }: { id?: string; parentId?: string }) {
  const app = useApp();
  const nav = useNav();
  const { palette: p } = useTheme();
  const existing = id ? app.data.categories.find((c) => c.id === id) : undefined;

  // A category that opened with a parent is a subcategory being created. It is
  // fixed to that parent: the parent is why we are here, not a field to set.
  const fixedParent = parentId
    ? app.data.categories.find((c) => c.id === parentId)
    : undefined;

  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '🏷️');
  const [color, setColor] = useState(existing?.color ?? '#2f6bff');
  const [error, setError] = useState<string | null>(null);

  const children = existing
    ? app.data.categories.filter((c) => c.parentId === existing.id)
    : [];

  const title = existing
    ? 'Edit category'
    : fixedParent
      ? 'Add subcategory'
      : 'Add category';

  const save = () => {
    const result = existing
      ? app.updateCategory(existing.id, { name, emoji, color })
      : app.addCategory({ name, emoji, color, parentId: fixedParent?.id });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const remove = () => {
    if (!existing) return;
    const result = app.deleteCategory(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    // Deleting a subcategory returns to its parent, not past it.
    nav.back();
  };

  return (
    <Sheet
      onClose={() => nav.back()}
      title={title}
      subtitle={
        fixedParent
          ? `A subcategory under ${fixedParent.emoji} ${fixedParent.name}.`
          : 'Categories group transactions, and budgets are set against them.'
      }
    >
      <Field label="Name">
        <TextField value={name} onChangeText={setName} placeholder="e.g. Coffee" autoFocus={!existing} />
      </Field>

      <Field label="Icon">
        <IconPicker value={emoji} onChange={setEmoji} suggested={CATEGORY_ICONS} />
      </Field>

      <Field label="Colour">
        <View style={s.swatches}>
          {TINTS.map((c) => (
            <View
              key={c}
              onTouchEnd={() => setColor(c)}
              style={[s.swatch, { backgroundColor: c, borderColor: color === c ? p.text : 'transparent' }]}
            />
          ))}
        </View>
      </Field>

      {existing && !existing.parentId ? (
        <Field label="Subcategories">
          {children.length === 0 ? (
            <Text style={[s.hint, { color: p.text2 }]}>
              None yet. Add one to label this category more finely — for example Coffee under
              Food & Dining.
            </Text>
          ) : (
            <View style={[s.children, { borderColor: p.border }]}>
              {children.map((k, i) => (
                <Row
                  key={k.id}
                  last={i === children.length - 1}
                  onPress={() => nav.push({ name: 'editCategory', id: k.id })}
                  avatar={<Avatar label={k.emoji} size={32} />}
                  title={k.name}
                  subtitle="Tap to edit or delete"
                  right={<Text style={[s.hint, { color: p.text3 }]}>›</Text>}
                />
              ))}
            </View>
          )}
          <Button
            label="Add subcategory"
            variant="ghost"
            onPress={() => nav.push({ name: 'editCategory', id: `new:${existing.id}` })}
          />
        </Field>
      ) : null}

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? 'Save changes' : fixedParent ? 'Add subcategory' : 'Add category'}
        onPress={save}
      />
      {existing ? (
        <DeleteButton
          label={existing.parentId ? 'Delete subcategory' : 'Delete category'}
          onConfirm={remove}
        />
      ) : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingVertical: 2 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2 },
  children: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', marginBottom: 10 },
  hint: { fontSize: type.tiny, marginTop: 6, lineHeight: 16 },
});

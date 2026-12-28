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
   main one. Because nesting is now to any depth, a subcategory can hold
   children of its own: the Subcategories section is on every existing category,
   not only the top-level ones, so the tree is grown from wherever you are.

   There is no Parent field at all. Parenting is decided by *where* you add a
   thing, never by a dropdown: a main category stays main, and a subcategory is
   born under the parent you tapped. A "Top level (no parent)" picker only ever
   offered a way to contradict that, so it is gone.

   Deleting is two things now, and the sheet shows which one it is: a category
   nothing uses is removed, while one that transactions still name becomes a
   tombstone — this sheet reopens as the tombstone view, offering Restore and
   Remove for good rather than a rename it no longer has anywhere to appear. */

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { errorFor } from '../logic/fieldError';
import { useApp } from '../state/AppState';
import { useNav } from '../state/nav';

import { CATEGORY_ICONS } from '../data/icons';
import { useTheme } from '../ui/ThemeProvider';
import { useT } from '../ui/useT';
import { Button, DeleteButton, Field, IconPicker, Notice, Sheet, TextField } from '../ui/forms';
import { Row, Avatar } from '../ui/components';
import { Text } from '../ui/Text';
import { type } from '../ui/theme';

const TINTS = ['#2f6bff', '#12a150', '#7b5cff', '#00c805', '#f5a524', '#ff6b9d', '#00b8d9', '#e5484d'];

export function CategoryEditor({ id, parentId }: { id?: string; parentId?: string }) {
  const t = useT();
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

  const isDeleted = existing?.deleted === true;

  const children = existing
    ? app.data.categories.filter((c) => c.parentId === existing.id && !c.deleted)
    : [];

  const title = existing
    ? isDeleted
      ? t('ce.deletedTitle')
      : t('ce.editTitle')
    : fixedParent
      ? t('ce.addSub')
      : t('ce.addCat');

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
    // A category that transactions still name stays on as a tombstone, so the
    // editor stays open and re-reads it rather than closing on a label that is
    // still there. A category nothing uses is gone, so the sheet closes.
    const nowDeleted = result.data.categories.find((c) => c.id === existing.id)?.deleted === true;
    if (!nowDeleted) nav.back();
  };

  const restore = () => {
    if (!existing) return;
    const result = app.restoreCategory(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  const purge = () => {
    if (!existing) return;
    const result = app.purgeCategory(existing.id);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    nav.back();
  };

  // A tombstone is a different screen: the label is not in use, so there is
  // nothing to rename or re-file — only to bring back or remove for good.
  if (isDeleted && existing) {
    const count = app.data.transactions.filter((t) => t.cat === existing.id).length;
    return (
      <Sheet
        onClose={() => nav.back()}
        title={title}
        subtitle={`${existing.emoji} ${existing.name} — kept because ${count} transaction${count === 1 ? '' : 's'} still name${count === 1 ? 's' : ''} it.`}
      >
        <Text style={[s.hint, { color: p.text2 }]}>
          This label is gone from every picker, but the transactions filed under it still read
          “{existing.name} (deleted)” rather than being moved to a category you did not choose.
        </Text>
        {error ? <Notice message={error} /> : null}
        <Button label={t('ce.restore')} onPress={restore} />
        <DeleteButton label={t('ce.removeForGood')} onConfirm={purge} />
        <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
      </Sheet>
    );
  }

  return (
    <Sheet
      onClose={() => nav.back()}
      title={title}
      subtitle={
        fixedParent ? `A subcategory under ${fixedParent.emoji} ${fixedParent.name}.` : undefined
      }
    >
      <Field label="Name" error={errorFor(error, 'name')}>
        <TextField
          value={name}
          onChangeText={setName}
          placeholder="e.g. Coffee"
          autoFocus={!existing}
          invalid={Boolean(errorFor(error, 'name'))}
        />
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

      {existing ? (
        <Field label={t('ce.subcategories')}>
          {children.length === 0 ? (
            <Text style={[s.hint, { color: p.text2 }]}>
              None yet. Add one to label this category more finely — for example Coffee under
              Food & Dining, or Flat White under Coffee.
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
                  right={<Text style={[s.hint, { color: p.text3 }]}>›</Text>}
                />
              ))}
            </View>
          )}
          <Button
            label={t('ce.addSub')}
            variant="ghost"
            onPress={() => nav.push({ name: 'editCategory', id: `new:${existing.id}` })}
          />
        </Field>
      ) : null}

      {error ? <Notice message={error} /> : null}

      <Button
        label={existing ? t('ce.saveChanges') : fixedParent ? t('ce.addSub') : t('ce.addCat')}
        onPress={save}
      />
      {existing ? (
        <DeleteButton
          label={existing.parentId ? t('ce.deleteSub') : t('ce.deleteCat')}
          ask={children.length > 0 ? t('ce.deleteAsk', { name: existing.name }) : undefined}
          onConfirm={remove}
        />
      ) : null}
      <Button label="Cancel" variant="ghost" onPress={() => nav.back()} />
    </Sheet>
  );
}

const s = StyleSheet.create({
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, paddingVertical: 2 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 2 },
  // The rows' avatars were touching the box: `Row` has no horizontal padding of
  // its own (the screen's inset is what normally gives it air), so the border
  // needs to hold the inset itself.
  children: { borderWidth: 1, borderRadius: 12, overflow: 'hidden', paddingHorizontal: 16, marginBottom: 16 },
  hint: { fontSize: type.tiny, marginTop: 8, lineHeight: 16 },
});

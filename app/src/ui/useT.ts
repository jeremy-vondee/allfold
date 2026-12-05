/* Allfold — the hook a screen reads its text through.

   `t('settings.flipTitle')` returns the sentence in the language the user chose,
   and re-renders when that choice changes, because the choice is store state.
   Nothing here caches: a lookup is a table read, and a cache keyed by language
   would be one more thing to invalidate. */

import { useCallback } from 'react';
import { translate, type Key } from '../logic/i18n';
import { useApp } from '../state/AppState';

export type Translate = (key: Key, vars?: Record<string, string | number>) => string;

export function useT(): Translate {
  const lang = useApp().settings.language;
  return useCallback<Translate>((key, vars) => translate(lang, key, vars), [lang]);
}

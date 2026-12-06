/* Allfold — the hook a screen reads its text through.

   `t('settings.flipTitle')` returns the sentence in the language the user chose,
   and re-renders when that choice changes, because the choice is store state.
   Nothing here caches: a lookup is a table read, and a cache keyed by language
   would be one more thing to invalidate. */

import { useCallback } from 'react';
import { LANGUAGES, translate, type Key, type Lang } from '../logic/i18n';
import { readChoice } from '../logic/storage';
import { useAppOrNull } from '../state/AppState';
import { useSecureStore } from '../state/Security';

export type Translate = (key: Key, vars?: Record<string, string | number>) => string;

/** Where the chosen language is written. It stays readable before unlock, for
    exactly this: the lock screen is drawn with no `AppProvider` above it, so it
    cannot read the settings, and a screen that speaks English to a Japanese
    user at the one moment it matters is not acceptable. */
const LANGUAGE_KEY = 'allfold.language';

const CODES: readonly Lang[] = LANGUAGES.map((l) => l.code);

export function useT(): Translate {
  const app = useAppOrNull();
  const secure = useSecureStore();
  const lang = app ? app.settings.language : readChoice(secure.store, LANGUAGE_KEY, CODES, 'en');
  return useCallback<Translate>((key, vars) => translate(lang, key, vars), [lang]);
}

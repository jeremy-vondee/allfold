/* Allfold — the languages the app can be read in.

   `ready` means every string on every screen is written in it. Only English is
   ready today, so the page says so instead of offering a switch that changes
   nothing: a language picker that half-translates the app is worse than one that
   admits the work is not done. */

export interface Language {
  code: string;
  name: string;
  ready: boolean;
}

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', ready: true },
  { code: 'fr', name: 'Français', ready: false },
  { code: 'es', name: 'Español', ready: false },
  { code: 'pt', name: 'Português', ready: false },
  { code: 'ar', name: 'العربية', ready: false },
  { code: 'hi', name: 'हिन्दी', ready: false },
  { code: 'zh', name: '中文', ready: false },
];

/* Allfold — handing a string to somebody else.

   Two things a phone can do with an invite link, behind two names because they
   are two different promises: copying is web-only (there is no clipboard without
   a native module, and `expo-clipboard` is not a dependency of this app), while
   the share sheet exists on both platforms. A caller that offers "Copy" on a
   device would be offering a button that does nothing, so it asks first. */

import { Platform, Share } from 'react-native';

/** Copies text on the web. False off the web, and false when the browser
    refuses — a page not served over HTTPS has no `navigator.clipboard`. */
export async function copyText(text: string): Promise<boolean> {
  if (Platform.OS !== 'web') return false;
  const clipboard = (globalThis as { navigator?: { clipboard?: { writeText(t: string): Promise<void> } } })
    .navigator?.clipboard;
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export const canCopy = (): boolean => Platform.OS === 'web';

/** The system share sheet. False when it could not open, or when the person
    dismissed it — both mean "nothing was sent", which is what a caller needs. */
export async function shareText(message: string, title?: string): Promise<boolean> {
  try {
    const out = await Share.share(title ? { message, title } : { message });
    return out.action === Share.sharedAction;
  } catch {
    return false;
  }
}

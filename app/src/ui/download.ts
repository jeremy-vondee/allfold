/* Allfold — handing a file to the user, on the web.

   The app has no server, so the only way it can give the user a file is to build
   the bytes in memory and point an anchor at them. Both the import samples and a
   backup go out this way, so the trick lives here once rather than in each screen.

   Web-only by nature. On native there is no download, so `saveFile` returns false
   and the caller says so rather than appearing to work. Nothing here touches the
   ledger; it only moves bytes the caller already built. */

import { Platform } from 'react-native';

/** Offer `bytes` to the user as a download named `name`.

    Returns false when there is no browser to download in (native, or a test), so
    the caller can tell the user instead of failing silently. The object URL is
    revoked on the next tick rather than at once: Safari has been known to cancel a
    download whose URL is revoked in the same turn as the click. */
export function saveFile(name: string, bytes: Uint8Array, mime = 'application/octet-stream'): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  try {
    // Copy into a plain ArrayBuffer: a subarray may sit on a shared buffer, which
    // a Blob will not take.
    const buf = new ArrayBuffer(bytes.length);
    new Uint8Array(buf).set(bytes);
    const url = URL.createObjectURL(new Blob([buf], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    return true;
  } catch {
    return false;
  }
}

/** Offer a text file (UTF-8) to the user as a download named `name`. */
export function saveTextFile(name: string, text: string, mime = 'application/json'): boolean {
  return saveFile(name, new TextEncoder().encode(text), mime);
}

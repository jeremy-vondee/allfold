/* Allfold — the backup in the user's own Google Drive.

   One file, in the app's hidden Drive folder (`appDataFolder`), replaced in
   place. "In place" is the whole design: a backup that makes a new file each
   time fills a free account with copies and leaves the user guessing which one
   is theirs. `latestBackup` finds the one file, `uploadBackup` updates it, and
   `downloadBackup` reads it back.

   The bytes are the *same* envelope `logic/backup.ts` writes to a file — the
   caller hands them in — so a Drive backup and a downloaded one are one format
   with one validator, and a file made by either restores through either.

   Pure: the token is passed in and every call takes an injected `fetchImpl`, so
   the tests drive it against a fake and never touch the network. */

const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

export const DRIVE_FILENAME = 'allfold-backup.json';

/** The one wording for a grant that has gone. It is compared, not just shown:
    the store signs the user out on it, and the screen raises it as a toast. */
export const EXPIRED_SIGN_IN = 'Your Google sign-in has expired. Sign in again.';

export interface DriveFile {
  id: string;
  savedAt: string;
}

function authHeaders(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}` };
}

async function check(res: Response): Promise<Response> {
  if (res.ok) return res;
  // 401 is the one worth naming: the token expired or the grant was revoked, and
  // "sign in again" is the only fix the user can apply.
  if (res.status === 401) throw new Error(EXPIRED_SIGN_IN);
  throw new Error(`Google Drive refused the backup (HTTP ${res.status}).`);
}

/** The one backup file, or null when the folder is empty. */
export async function latestBackup(input: {
  token: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFile | null> {
  const url = new URL(FILES);
  url.searchParams.set('spaces', 'appDataFolder');
  url.searchParams.set('q', `name = '${DRIVE_FILENAME}' and trashed = false`);
  url.searchParams.set('fields', 'files(id,name,modifiedTime)');
  url.searchParams.set('orderBy', 'modifiedTime desc');
  const res = await check(
    await (input.fetchImpl ?? fetch)(url.toString(), { headers: authHeaders(input.token) }),
  );
  const body = (await res.json()) as { files?: Array<{ id?: string; modifiedTime?: string }> };
  const file = body.files?.[0];
  if (!file?.id) return null;
  return { id: file.id, savedAt: file.modifiedTime ?? '' };
}

/** Write the backup, replacing the existing one when there is one. */
export async function uploadBackup(input: {
  token: string;
  bytes: Uint8Array;
  savedAt: string;
  fetchImpl?: typeof fetch;
}): Promise<DriveFile> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const existing = await latestBackup({ token: input.token, fetchImpl });
  const metadata = existing
    ? { name: DRIVE_FILENAME, modifiedTime: input.savedAt }
    : { name: DRIVE_FILENAME, parents: ['appDataFolder'] };
  // The multipart body is built by hand — the same ethos as xlsx.ts and the
  // invoice PDF: no dependency for a format that is a few lines of text.
  const boundary = `allfold-${Math.random().toString(36).slice(2)}`;
  const head =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n`;
  const body = new Uint8Array([
    ...new TextEncoder().encode(head),
    ...input.bytes,
    ...new TextEncoder().encode(`\r\n--${boundary}--\r\n`),
  ]);
  const url = existing
    ? `${UPLOAD}/${encodeURIComponent(existing.id)}?uploadType=multipart`
    : `${UPLOAD}?uploadType=multipart`;
  const res = await check(
    await fetchImpl(url, {
      method: existing ? 'PATCH' : 'POST',
      headers: {
        ...authHeaders(input.token),
        'content-type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }),
  );
  const made = (await res.json()) as { id?: string };
  if (!made.id) throw new Error('Google Drive returned no file for the backup.');
  return { id: made.id, savedAt: input.savedAt };
}

/** The backup's bytes, ready for `readBackup` (or the encrypted reader). */
export async function downloadBackup(input: {
  token: string;
  id: string;
  fetchImpl?: typeof fetch;
}): Promise<Uint8Array> {
  const res = await check(
    await (input.fetchImpl ?? fetch)(`${FILES}/${encodeURIComponent(input.id)}?alt=media`, {
      headers: authHeaders(input.token),
    }),
  );
  return new Uint8Array(await res.arrayBuffer());
}

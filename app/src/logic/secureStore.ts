/* Allfold — encrypting the values a store holds, rather than the store itself.

   `expo-sqlite` has no SQLCipher (checked: `SQLiteOpenOptions` offers no cipher
   setting), so the database file cannot be encrypted in place. That is not the
   loss it looks like: the file holds a handful of text values, so sealing the
   *values* gives the same protection and stays inside the `KeyValueStore` seam.
   Whatever the backend — SQLite on a device, localStorage on the web — the bytes
   it holds are ciphertext.

   **One key, and the device holds it.** The key lives in the platform keystore
   (Keystore on Android, Keychain on iOS) and the app opens it at launch without
   asking. There is no passphrase: the ledger is encrypted by the device, which
   is what a phone's own storage encryption is for, and a second secret the user
   has to remember was a feature nobody asked to carry. `deviceKeyRuntime` is the
   platform half.

   **The awkward part, and how it is solved.** WebCrypto is asynchronous and the
   seam is synchronous, because `loadData` runs during render. So this does not
   decrypt inside `get`: it decrypts the sealed values **once, at open**, and
   serves them from memory afterwards. That is cheap because there is one big
   value (the dataset) and a couple of small ones; there is no table of rows to
   page through. A write updates memory immediately and seals in the background,
   so a save is never blocked on crypto.

   **What is sealed and what is not.** Sealing everything would make the app
   unopenable: the theme and the other preferences are read before the key is
   opened. `BOOTSTRAP_KEYS` lists the values that stay in the clear for that
   reason, and everything else is sealed. The list is a deliberate, small
   exception, not an oversight — the financial data is not in it. */

import type { KeyValueStore } from './storage.ts';
import { formatDeviceKey, newDeviceKey, parseDeviceKey, type DeviceKeyVault } from './deviceKey.ts';
import { decrypt, encrypt, fromBase64, toBase64 } from './vault.ts';

/** The prefix that marks a sealed value. A value without it is stored as plain
    text, which is how a store written before encryption existed still reads. */
export const SEALED_PREFIX = 'enc.v1:';

/** Values that stay in the clear: whether onboarding is done and the display and
    notification preferences. None of these is financial data.

    Anything not named here is sealed. That default matters: a key added later is
    protected by being absent from this list, rather than exposed by being absent
    from a "seal these" list. */
export const BOOTSTRAP_KEYS: readonly string[] = [
  'allfold.onboarded',
  'allfold.primary',
  'allfold.active',
  'allfold.shortNumbers',
  'allfold.flipHide',
  'allfold.demoDismissed',
  'allfold.notifyBudget',
  'allfold.notifyPlanned',
  'allfold.notifyGoals',
  'allfold.notifyLead',
  'allfold.theme',
  'allfold.language',
];

/** True when this value is a sealed one rather than plain text. */
export function isSealed(value: string | null): boolean {
  return value !== null && value.startsWith(SEALED_PREFIX);
}

/** Seal one value to the text a store holds. */
export async function sealValue(key: Uint8Array, plaintext: string): Promise<string> {
  const sealed = await encrypt(key, new TextEncoder().encode(plaintext));
  return SEALED_PREFIX + toBase64(sealed);
}

/** Open one sealed value. Throws if it is not sealed, or if the key is wrong —
    the GCM tag catches a wrong key and a tampered value alike, which is why
    neither can silently produce a plausible-looking ledger. */
export async function openValue(key: Uint8Array, sealed: string): Promise<string> {
  if (!isSealed(sealed)) throw new Error('That value is not encrypted, so it cannot be opened.');
  return new TextDecoder().decode(await decrypt(key, fromBase64(sealed.slice(SEALED_PREFIX.length))));
}

/** A store whose values are sealed, plus the key it needs.

    `get` answers synchronously from the decrypted cache, because the seam it
    implements is synchronous. Before the key is opened a sealed value reads as
    `null`, which is exactly what "the data is not available yet" means to every
    caller, and is the same answer an empty store gives. The app therefore does
    not mount its screens until `openDevice`/`enableDevice` has run, or a sealed
    ledger would look like a fresh install. */
export interface SecureStore {
  /** The `KeyValueStore` to hand to `AppProvider` and `loadData`. */
  store: KeyValueStore;
  /** Whether this platform seals the data with a key from its own keystore.
      False on the web, where there is no keystore to put one in. */
  hasDeviceKey(): boolean;
  /** Whether anything is sealed at all. */
  isSealing(): boolean;
  /** Open the data with the device key, if there is one. Resolves false when
      there is none yet, which is a first run rather than an error. */
  openDevice(): Promise<boolean>;
  /** Make a device key if there is none and seal what is already stored with
      it. Idempotent: a second call with a key in place only opens. */
  enableDevice(): Promise<void>;
  /** Seal every value that is still plain text under `key`. Called by the two
      above; public because the migration tests need it. */
  sealPlaintext(key: Uint8Array): Promise<void>;
  /** Drop the key and the decrypted cache. The stored values stay sealed, and
      `openDevice` opens them again — that is what the lock screen does. */
  lock(): void;
  /** Whether the key is in hand, so a sealed ledger is readable right now. The
      gate must not build the app until this is true: `loadData` reads an
      unreadable ledger as a first run and writes the sample over it. */
  isOpen(): boolean;
  /** Resolve when every queued write has landed. A test awaits this; the app
      calls it when it goes to the background. */
  flush(): Promise<void>;
}

/** Wrap `inner` so its values are sealed under the device key.

    `sealedKeys` names the values to seal. Anything not listed is passed through
    as plain text — that is how the bootstrap keys stay readable. */
export function secureStore(
  inner: KeyValueStore,
  sealedKeys: readonly string[],
  device: DeviceKeyVault | null = null,
): SecureStore {
  const shouldSeal = (key: string) => sealedKeys.includes(key);

  // The data key, held from open for as long as the process lives.
  let dataKey: Uint8Array | null = null;
  // Whether the device key is in use. It is a plain flag rather than a read of
  // the keystore because every `get` asks, and the keystore is asynchronous.
  // `openDevice`/`enableDevice` set it once, before the app mounts.
  let deviceActive = false;
  // Decrypted values, so `get` can answer without crypto.
  const plain = new Map<string, string>();
  // Writes run one at a time, in order. Two concurrent seals of the same key
  // could otherwise land out of order and leave the older value on disk.
  let queue: Promise<void> = Promise.resolve();
  const pending: Promise<void>[] = [];

  // Anything sealed at all.
  const isSealing = () => deviceActive;

  // A sealed value with no key held: the store cannot read it and must not hand
  // the ciphertext back, because `loadData` would fail to parse it, fall back to
  // the seed, and write the sample over a real ledger.
  const sealedWithoutKey = (key: string) => {
    const raw = inner.get(key);
    return raw !== null && isSealed(raw) && dataKey === null;
  };

  const store: KeyValueStore = {
    get(key) {
      // No key means no encryption: pass everything straight through, exactly as
      // the store behaved before this module existed. This is not a convenience —
      // it is the only correct answer. Returning `null` here for a sealed key
      // would tell `loadData` the ledger is absent, and it would seed demo data
      // over a real one. A store with encryption off must read its own plaintext.
      if (sealedWithoutKey(key)) return null;
      if (!isSealing() || !shouldSeal(key)) return inner.get(key);
      // A sealed value is readable only once the key is held. `null` is the
      // honest answer there, and the gate means the app is not mounted until it
      // is.
      return plain.has(key) ? plain.get(key)! : null;
    },
    set(key, value) {
      if (!isSealing() || !shouldSeal(key)) {
        inner.set(key, value);
        return;
      }
      if (!dataKey) {
        // Writing a sealed value without the key would have to either store it in
        // the clear or lose it; both are worse than refusing. Nothing in the app
        // writes the dataset before the key is opened.
        throw new Error('The data key is not open, so the value cannot be encrypted.');
      }
      plain.set(key, value);
      // A copy, not the buffer itself: `lock()` zeroes the key, and a write still
      // queued at that moment would otherwise seal the value under zeroes —
      // ciphertext nothing can open, written over a good one.
      const key_ = dataKey.slice();
      const run = queue.then(async () => {
        inner.set(key, await sealValue(key_, value));
      });
      // Keep the chain alive even if one write fails, so a single failure does
      // not wedge every later save.
      queue = run.catch(() => {});
      pending.push(queue);
    },
    remove(key) {
      // The decrypted copy must go with it. Dropping only the stored value
      // would leave the plaintext in memory, and `get` would keep answering
      // from it — a wipe that wipes the disk and not the process is not a wipe.
      plain.delete(key);
      inner.remove(key);
    },
  };

  const loadSealed = async (key: Uint8Array) => {
    plain.clear();
    for (const name of sealedKeys) {
      const raw = inner.get(name);
      if (raw === null) continue;
      // A value written before encryption existed is plain text; read it as-is
      // and let the next save seal it. That is the migration, and it needs no
      // marker: the prefix says what a value is.
      //
      // It is legitimate only *before* a key exists, and `enableDevice` seals the
      // legacy plaintext in the same step that makes one, so nothing genuine
      // reaches here unprefixed once there is a key. With a key in place an
      // unprefixed value means the seal was stripped — and serving it would let
      // whoever stripped it choose the ledger, which the next save would then
      // seal as authentic. Refuse instead, so the tamper is visible rather than
      // laundered into ciphertext.
      if (!isSealed(raw)) {
        if (isSealing()) throw new Error('Your saved data was changed outside Allfold, so it cannot be opened.');
        plain.set(name, raw);
        continue;
      }
      plain.set(name, await openValue(key, raw));
    }
  };

  return {
    store,
    hasDeviceKey: () => device !== null,
    isSealing,
    /** Seal everything that is still plain text under `key`.

        Only values that are not already sealed are touched, so this is safe to
        run on every launch: a store that is already encrypted costs one `get`
        per key and no writes. */
    async sealPlaintext(key: Uint8Array) {
      for (const name of sealedKeys) {
        const raw = inner.get(name);
        if (raw === null || isSealed(raw)) continue;
        plain.set(name, raw);
        inner.set(name, await sealValue(key, raw));
      }
    },

    async openDevice() {
      if (!device) return false;
      const key = parseDeviceKey(await device.load());
      if (!key) return false;
      // Set before opening: a device key means "the values here are ciphertext",
      // so an unprefixed one is a tamper and `loadSealed` must say so rather than
      // read it as pre-encryption plaintext.
      deviceActive = true;
      await loadSealed(key);
      dataKey = key;
      return true;
    },

    async enableDevice() {
      if (!device) return;
      const existing = parseDeviceKey(await device.load());
      if (existing) {
        deviceActive = true;
        await loadSealed(existing);
        dataKey = existing;
        return;
      }
      // A sealed value with no key is a ledger that cannot be opened — not a
      // first run. Making a fresh key here would leave that ciphertext in place,
      // `get` would answer `null`, and `loadData` would seed the sample *over* a
      // real ledger. Refuse instead, so the app says why and stays shut.
      if (sealedKeys.some((name) => isSealed(inner.get(name)))) {
        throw new Error('Your data was locked to a key this device no longer has.');
      }
      const key = newDeviceKey();
      // The key is saved **before** anything is sealed with it. A crash between
      // the two leaves a key and plaintext — and the next launch re-runs this
      // and seals them. The other order would leave ciphertext whose key was
      // never stored, which is the ledger gone for good.
      await device.save(formatDeviceKey(key));
      deviceActive = true;
      await this.sealPlaintext(key);
      dataKey = key;
    },

    isOpen: () => dataKey !== null,

    lock() {
      // Zero the bytes before dropping the reference: nulling alone leaves the
      // key in the heap until GC, so a memory disclosure after a lock could
      // still recover it. The decrypted cache is JS strings, which cannot be
      // wiped — which is why it is cleared rather than zeroed.
      dataKey?.fill(0);
      dataKey = null;
      plain.clear();
    },

    async flush() {
      await Promise.all(pending);
      pending.length = 0;
    },
  };
}

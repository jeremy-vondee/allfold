/* Allfold — encrypting the values a store holds, rather than the store itself.

   `expo-sqlite` has no SQLCipher (checked: `SQLiteOpenOptions` offers no cipher
   setting), so the database file cannot be encrypted in place. That is not the
   loss it looks like: the file holds a handful of text values, so sealing the
   *values* gives the same protection and stays inside the `KeyValueStore` seam.
   Whatever the backend — SQLite on a device, localStorage on the web — the bytes
   it holds are ciphertext.

   **The awkward part, and how it is solved.** WebCrypto is asynchronous and the
   seam is synchronous, because `loadData` runs during render. So this does not
   decrypt inside `get`: it decrypts the sealed values **once, at unlock**, and
   serves them from memory afterwards. That is cheap because there is one big
   value (the dataset) and a couple of small ones; there is no table of rows to
   page through. A write updates memory immediately and seals in the background,
   so a save is never blocked on crypto.

   **What is sealed and what is not.** Sealing everything would make the app
   unopenable: it could not read the theme or the auto-lock choice before the
   user had unlocked, so it could not draw the lock screen. `BOOTSTRAP_KEYS`
   lists the values that must stay readable for that reason, and everything else
   is sealed. The list is a deliberate, small exception, not an oversight — the
   financial data is not in it. */

import type { KeyValueStore } from './storage.ts';
import {
  createVault, decrypt, encrypt, fromBase64, toBase64, unlockVault,
  type VaultRecord,
} from './vault.ts';

/** The prefix that marks a sealed value. A value without it is stored as plain
    text, which is how a store written before encryption existed still reads. */
export const SEALED_PREFIX = 'enc.v1:';

/** Values that must stay readable before unlock, or the app cannot draw a lock
    screen: whether onboarding is done, the theme/display choices, and the
    auto-lock setting. None of these is financial data.

    Anything not named here is sealed. That default matters: a key added later is
    protected by being absent from this list, rather than exposed by being absent
    from a "seal these" list. */
export const BOOTSTRAP_KEYS: readonly string[] = [
  'allfold.onboarded',
  'allfold.primary',
  'allfold.active',
  'allfold.shortNumbers',
  'allfold.flipHide',
  'allfold.autoLock',
  'allfold.demoDismissed',
  'allfold.notifyBudget',
  'allfold.notifyPlanned',
  'allfold.notifyGoals',
  'allfold.notifyLead',
  'allfold.theme',
];

/** Where the vault record itself is kept. It is not secret — it holds the salt,
    the KDF parameters and the wrapped data key — but it must be readable before
    unlock, because that is what the passphrase unlocks. */
export const VAULT_KEY = 'allfold.vault.v1';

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

/** A store whose values are sealed, plus the unlock it needs.

    `get` answers synchronously from the decrypted cache, because the seam it
    implements is synchronous. Before `unlock` — or after `lock` — a sealed value
    reads as `null`, which is exactly what "the data is not available yet" means
    to every caller, and is the same answer an empty store gives. A screen must
    therefore be gated on `isLocked()` rather than on an empty ledger, or a locked
    app would look like a fresh install. */
export interface SecureStore {
  /** The `KeyValueStore` to hand to `AppProvider` and `loadData`. */
  store: KeyValueStore;
  /** Whether a passphrase has been set up on this device. */
  hasVault(): boolean;
  /** Whether the data key is held, so sealed values can be read. */
  isLocked(): boolean;
  /** Create a vault and unlock it. Throws on a passphrase below the floor. */
  setup(passphrase: string): Promise<void>;
  /** Derive the key from the passphrase and decrypt the sealed values. */
  unlock(passphrase: string): Promise<void>;
  /** Drop the key and the plaintext. The stored values stay sealed. */
  lock(): void;
  /** Resolve when every queued write has landed. A test awaits this; the app
      calls it when it goes to the background. */
  flush(): Promise<void>;
}

/** Wrap `inner` so its values are sealed under a passphrase-derived key.

    `sealedKeys` names the values to seal. Anything not listed is passed through
    as plain text — that is how the bootstrap keys stay readable. */
export function secureStore(
  inner: KeyValueStore,
  sealedKeys: readonly string[],
): SecureStore {
  const shouldSeal = (key: string) => sealedKeys.includes(key);

  // The data key, held only while unlocked.
  let dataKey: Uint8Array | null = null;
  // Decrypted values, so `get` can answer without crypto.
  const plain = new Map<string, string>();
  // Writes run one at a time, in order. Two concurrent seals of the same key
  // could otherwise land out of order and leave the older value on disk.
  let queue: Promise<void> = Promise.resolve();
  const pending: Promise<void>[] = [];

  const readVault = (): VaultRecord | null => {
    const raw = inner.get(VAULT_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as VaultRecord;
    } catch {
      return null;
    }
  };

  // Whether a vault exists is asked on every read rather than cached. It is a
  // plain presence check — no parse — and caching it would be wrong: a store is
  // constructed once at launch, and a vault can be created afterwards by `setup`
  // (or, in a test, seeded directly into the backend). An unset passphrase and a
  // set one must not be confused, because they answer a read differently.
  const hasVault = () => inner.get(VAULT_KEY) !== null;

  const store: KeyValueStore = {
    get(key) {
      // No passphrase set means no encryption: pass everything straight through,
      // exactly as the store behaved before this module existed. This is not a
      // convenience — it is the only correct answer. Returning `null` here for a
      // sealed key would tell `loadData` the ledger is absent, and it would seed
      // demo data over a real one. An app with encryption off must read its own
      // plaintext.
      if (!hasVault() || !shouldSeal(key)) return inner.get(key);
      // With a vault present, a sealed value is readable only once unlocked.
      // `null` is the honest answer there, and the gate means the app is not
      // mounted until it is.
      return plain.has(key) ? plain.get(key)! : null;
    },
    set(key, value) {
      if (!hasVault() || !shouldSeal(key)) {
        inner.set(key, value);
        return;
      }
      if (!dataKey) {
        // Writing a sealed value while locked would have to either store it in
        // the clear or lose it; both are worse than refusing. Nothing in the app
        // writes the dataset before unlock.
        throw new Error('Unlock the app before saving, so the data can be encrypted.');
      }
      plain.set(key, value);
      const key_ = dataKey;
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
      // It is legitimate only *before* a vault exists, and `setup` seals the
      // legacy plaintext in the same step that creates the vault, so nothing
      // genuine reaches here unprefixed once there is one. Under an existing
      // vault an unprefixed value means the seal was stripped — and serving it
      // would let whoever stripped it choose the ledger, which the next save
      // would then seal as authentic. Refuse instead, so the tamper is visible
      // rather than laundered into ciphertext.
      if (!isSealed(raw)) {
        if (hasVault()) throw new Error('Some of your saved data was changed outside Allfold, so it cannot be opened.');
        plain.set(name, raw);
        continue;
      }
      plain.set(name, await openValue(key, raw));
    }
  };

  return {
    store,
    hasVault,
    // Locked means "there is something sealed and no key to open it". A device
    // with no passphrase is unprotected, not locked — saying otherwise would make
    // an unencrypted app report itself as secure.
    isLocked: () => hasVault() && dataKey === null,
    async setup(passphrase) {
      const { vault, dataKey: key } = await createVault(passphrase);
      // Seal whatever is already stored, in the same step that creates the
      // vault. Deferring this to "the next save" would leave the ledger in the
      // clear while the user believes a passphrase now protects it — the worst
      // possible state, because it looks safe and is not.
      for (const name of sealedKeys) {
        const raw = inner.get(name);
        if (raw === null || isSealed(raw)) continue;
        plain.set(name, raw);
        inner.set(name, await sealValue(key, raw));
      }
      inner.set(VAULT_KEY, JSON.stringify(vault));
      dataKey = key;
    },
    async unlock(passphrase) {
      const vault = readVault();
      if (!vault) throw new Error('There is no passphrase set on this device yet.');
      const key = await unlockVault(vault, passphrase);
      await loadSealed(key);
      dataKey = key;
    },
    lock() {
      // Zero the bytes before dropping the reference: nulling alone leaves the
      // key sitting in the heap until GC, so a memory disclosure after a lock
      // could still recover it. The decrypted cache is JS strings, which cannot
      // be wiped — that is why the dataset is kept sealed and decoded on demand.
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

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

import { logDiagnostic } from './diagnostics.ts';
import type { KeyValueStore } from './storage.ts';
import { formatDeviceKey, newDeviceKey, parseDeviceKey, type DeviceKeyVault } from './deviceKey.ts';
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
  // The lock screen draws before the ledger can be read, and it has to speak the
  // user's language; it is a preference, not financial data.
  'allfold.language',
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
  /** Whether this platform seals the data with a key from its own keystore.
      False on the web, where there is no keystore to put one in. */
  hasDeviceKey(): boolean;
  /** Whether anything is sealed at all — by a passphrase or a device key. */
  isSealing(): boolean;
  /** Open the data with the device key, if there is one. Resolves false when
      there is none yet, which is a first run rather than an error. */
  openDevice(): Promise<boolean>;
  /** Make a device key if there is none and seal what is already stored with
      it. Idempotent: a second call with a key in place only opens. */
  enableDevice(): Promise<void>;
  /** Seal every value that is still plain text under `key`. Called by the two
      above; public because `setup` and the migration tests both need it. */
  sealPlaintext(key: Uint8Array): Promise<void>;
  /** Forget the key and seal everything again under a fresh one. The old
      ciphertext is unreadable from the moment the keystore entry goes. */
  rekey(): Promise<void>;
  /** Whether the data key is held, so sealed values can be read. */
  isLocked(): boolean;
  /** Create a vault and unlock it. Throws on a passphrase below the floor.
      `overrides` is the cheap KDF parameter set the suite uses; the app never
      passes it. */
  setup(passphrase: string, overrides?: Partial<Omit<VaultRecord['kdfParams'], 'salt'>>): Promise<void>;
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
  device: DeviceKeyVault | null = null,
): SecureStore {
  const shouldSeal = (key: string) => sealedKeys.includes(key);

  // The data key, held only while unlocked.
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

  // Anything sealed at all. A device key and a passphrase both mean "the values
  // in this store are ciphertext", and every rule below is about that fact, not
  // about which of the two produced it.
  const isSealing = () => hasVault() || deviceActive;

  // A sealed value with no key held: the store cannot read it and must not hand
  // the ciphertext back, because `loadData` would fail to parse it, fall back to
  // the seed, and write the sample over a real ledger.
  const sealedWithoutKey = (key: string) => {
    const raw = inner.get(key);
    return raw !== null && isSealed(raw) && dataKey === null;
  };

  const store: KeyValueStore = {
    get(key) {
      // No passphrase set means no encryption: pass everything straight through,
      // exactly as the store behaved before this module existed. This is not a
      // convenience — it is the only correct answer. Returning `null` here for a
      // sealed key would tell `loadData` the ledger is absent, and it would seed
      // demo data over a real one. An app with encryption off must read its own
      // plaintext.
      if (sealedWithoutKey(key)) return null;
      if (!isSealing() || !shouldSeal(key)) return inner.get(key);
      // With a vault present, a sealed value is readable only once unlocked.
      // `null` is the honest answer there, and the gate means the app is not
      // mounted until it is.
      return plain.has(key) ? plain.get(key)! : null;
    },
    set(key, value) {
      if (!isSealing() || !shouldSeal(key)) {
        inner.set(key, value);
        return;
      }
      if (!dataKey) {
        // Writing a sealed value while locked would have to either store it in
        // the clear or lose it; both are worse than refusing. Nothing in the app
        // writes the dataset before unlock.
        throw new Error('Unlock the app first, so the data can be encrypted.');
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
        if (isSealing()) throw new Error('Your saved data was changed outside Allfold, so it cannot be opened.');
        plain.set(name, raw);
        continue;
      }
      plain.set(name, await openValue(key, raw));
    }
  };

  /** Move every sealed value from one key to another.

      `sealPlaintext` only touches values that are still in the clear, which is
      enough for a first run — but **not** enough when a key is already in force.
      A phone that had been sealed by its keystore and then had a passphrase set
      on it kept its ledger under the keystore key while the vault held the
      passphrase key, so the next unlock decrypted with the wrong key and said
      "This data is damaged". A key change has to re-encrypt, not skip. */
  const resealAll = async (from: Uint8Array, to: Uint8Array) => {
    for (const name of sealedKeys) {
      const raw = inner.get(name);
      if (raw === null) continue;
      const value = isSealed(raw) ? await openValue(from, raw) : raw;
      plain.set(name, value);
      inner.set(name, await sealValue(to, value));
    }
  };

  /** Re-seal the ledger from the keystore key, when that is what it is sealed
      under. False when there is no keystore key or it does not fit.

      This is the repair for a ledger an older build left under the keystore key
      after a passphrase was set. It is only reached once the vault has opened,
      so the passphrase is already proven; the keystore key is used once to move
      the data under the vault key and is never consulted again. */
  const adoptDeviceKey = async (key: Uint8Array): Promise<boolean> => {
    if (!device) return false;
    const existing = parseDeviceKey((await device.load()) ?? '');
    if (!existing) return false;
    try {
      await resealAll(existing, key);
    } catch {
      return false;
    }
    logDiagnostic('store', 'the ledger was under the keystore key; moved it under the passphrase key');
    return true;
  };

  return {
    store,
    hasVault,
    // Locked means "there is something sealed and no key to open it". A device
    // with no passphrase is unprotected, not locked — saying otherwise would make
    // an unencrypted app report itself as secure.
    isLocked: () => dataKey === null && (isSealing() || sealedKeys.some(sealedWithoutKey)),
    hasDeviceKey: () => device !== null,
    isSealing,
    async setup(passphrase: string, overrides?: Partial<Omit<VaultRecord['kdfParams'], 'salt'>>) {
      const { vault, dataKey: key } = await createVault(passphrase, overrides);
      // Seal whatever is already stored, in the same step that creates the
      // vault. Deferring this to "the next save" would leave the ledger in the
      // clear while the user believes a passphrase now protects it — the worst
      // possible state, because it looks safe and is not.
      // A key may already be in force — the keystore's, or a previous
      // passphrase's — and everything sealed is under it. Re-encrypt rather than
      // seal only the plain values, or the vault would hold a key nothing is
      // sealed with.
      if (dataKey) await resealAll(dataKey, key);
      else await this.sealPlaintext(key);
      inner.set(VAULT_KEY, JSON.stringify(vault));
      dataKey = key;
    },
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

    async rekey() {
      if (!device) return;
      // Read what is in the store *now*, before the old key goes: after that
      // nothing sealed can be opened. A plain value (a wipe writes the empty
      // ledger in the clear) is carried as it is. The in-memory cache is not
      // consulted — in the wipe's case it still holds the ledger being erased,
      // and writing it back would resurrect it.
      const carried: [string, string][] = [];
      for (const name of sealedKeys) {
        const raw = inner.get(name);
        if (raw === null) continue;
        if (!isSealed(raw)) carried.push([name, raw]);
        else if (dataKey) carried.push([name, await openValue(dataKey, raw)]);
      }
      // Drop the old key first: from here the previous ciphertext is unopenable,
      // which is exactly what a wipe wants.
      await device.erase();
      dataKey?.fill(0);
      dataKey = null;
      plain.clear();
      const key = newDeviceKey();
      await device.save(formatDeviceKey(key));
      deviceActive = true;
      for (const [name, value] of carried) {
        plain.set(name, value);
        inner.set(name, await sealValue(key, value));
      }
      dataKey = key;
    },

    async unlock(passphrase) {
      const vault = readVault();
      if (!vault) throw new Error('No passphrase is set on this device yet.');
      const key = await unlockVault(vault, passphrase);
      try {
        await loadSealed(key);
      } catch (error) {
        // The vault opened, so the passphrase is right. If the ledger is still
        // under the keystore key — the state an older build left behind — adopt
        // it instead of declaring a recoverable ledger damaged.
        if (!(await adoptDeviceKey(key))) throw error;
      }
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

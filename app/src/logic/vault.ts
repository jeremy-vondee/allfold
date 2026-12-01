/* Allfold — the sync vault: key derivation and the encrypted envelope.

   This is phase 9's security core, and it exists as one small module on purpose.
   The promise is zero-knowledge: the server holds ciphertext and nothing that
   opens it. That promise is only as good as the envelope, so the envelope is
   defined once here and everything else (the sync client, the store, a test)
   reads this shape rather than inventing its own.

   The decisions this file implements were open in `docs/BACKEND-SCHEMA.md` §5;
   see `docs/SYNC.md` for the reasoning. In short:

   - **The key is passphrase-derived.** Argon2id over a user passphrase gives a
     key-encryption key (KEK); the KEK unwraps a random data key. The data key is
     what actually encrypts the blob. Storing the wrapped key lets the passphrase
     change without re-encrypting the dataset.
   - **The server sees `kdf` parameters and the wrapped key, never the passphrase
     and never the data key.**
   - **AES-GCM with a fresh random 96-bit nonce per encryption.** The nonce is
     stored beside the ciphertext; reusing one under the same key is the failure
     mode that breaks GCM catastrophically, so nonces are never derived from a
     counter or a timestamp.

   What this file deliberately does NOT do: talk to a network, decide when to
   sync, or read the app's data blob. It converts bytes to bytes. The protocol
   that decides *what* to push lives in `sync.ts`, and the decision whether to
   push at all lives in the store. */

import { argon2Async, DEFAULT_PARAMS, type Argon2Params } from './argon2.ts';
import { randomBytes } from './random.ts';

/** Re-exported: `vault.ts` has always been where the rest of the app found the
    CSPRNG, and callers (and tests) still read it from here. The source of the
    bytes moved to `random.ts` so a device can use the OS one. */
export { randomBytes };

/** The only KDF this build writes. Named in the envelope so a future change is
    a new value rather than a silent reinterpretation of old vaults. */
export const KDF_ALGORITHM = 'argon2id';

/** The only cipher this build writes. */
export const CIPHER_ALGORITHM = 'AES-GCM';

/** Bytes in a data key, a nonce and a GCM tag. */
export const DATA_KEY_BYTES = 32;
export const NONCE_BYTES = 12;
export const TAG_BYTES = 16;

/** A vault as the server stores it: opaque to the server, everything needed to
    derive the same data key from the user's passphrase. */
export interface VaultRecord {
  kdf: typeof KDF_ALGORITHM;
  /** Everything Argon2 needs except the salt's meaning, which is fixed. */
  kdfParams: {
    memoryKiB: number;
    iterations: number;
    parallelism: number;
    hashLength: number;
    /** Base64. Not secret — it only has to be unique per vault. */
    salt: string;
  };
  /** The data key, encrypted under the KEK. Base64 of nonce || ciphertext. */
  wrappedKey: string;
  /** A verifier the app can check a passphrase against without holding the key:
      AES-GCM of a fixed string under the data key. Optional, because a wrong
      passphrase already fails to unwrap; this just gives a clean error. */
  check: string;
  createdAt: string;
}

/** An encrypted blob revision, exactly what goes on the wire. */
export interface EncryptedBlob {
  /** Base64 nonce || ciphertext+tag. */
  ciphertext: string;
  /** The revision this one was built on, for conflict detection. */
  baseSeq: number;
}

/* ------------------------------------------------------------ base64 ------ */

/** Base64 for bytes. `btoa` is web-only and Node's Buffer is not, so this is
    spelled out — it runs on both, and on a device. */
export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  // `btoa` exists in Node 16+ and in every browser.
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** `fromBase64`, or null when the text is not valid base64. Used where the input
    came from outside and a malformed value should be a refusal rather than a
    thrown `InvalidCharacterError`. */
function fromBase64OrNull(text: string): Uint8Array | null {
  try {
    return fromBase64(text);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------- crypto ----- */

/** The platform's AES-GCM, or `null` where the platform has none.

    WebCrypto exists on the web and in Node 16+. **Hermes has no `crypto` global
    at all**, so on a phone this is `null` — which used to make every encrypted
    path throw "This device cannot encrypt data", including the passphrase vault
    it was supposed to protect. `aesGcm` below is the answer: the same cipher,
    in pure JS, chosen only when WebCrypto is absent. */
function subtle(): SubtleCrypto | null {
  const c = (globalThis as { crypto?: Crypto }).crypto;
  return c?.subtle ?? null;
}

/** AES-GCM over one buffer, whichever implementation the platform has.

    Both paths are the same cipher and the same envelope (nonce || ciphertext ||
    tag), so a value sealed on a phone opens in a browser and vice versa — which
    is what makes a backup taken on one restorable on the other. `@noble/ciphers`
    is the pure-JS one: audited, dependency-free, and only reached where WebCrypto
    does not exist, so the web build keeps the native implementation. */
function aesGcm(key: Uint8Array, nonce: Uint8Array, aad?: Uint8Array) {
  // Imported lazily: the web bundle then never pays for the fallback, and a
  // platform with WebCrypto never loads it at all.
  const { gcm } = require('@noble/ciphers/aes.js') as {
    gcm: (k: Uint8Array, n: Uint8Array, aad?: Uint8Array) => { encrypt(m: Uint8Array): Uint8Array; decrypt(c: Uint8Array): Uint8Array };
  };
  return gcm(key, nonce, aad);
}

async function aesKey(raw: Uint8Array): Promise<CryptoKey> {
  const s = subtle();
  // Only ever reached with WebCrypto present: the callers check `subtle()` first.
  if (!s) throw new Error('This device cannot encrypt data yet.');
  return s.importKey('raw', raw as unknown as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** AES-GCM encrypt. Returns nonce || ciphertext||tag as one buffer, so a caller
    cannot accidentally store the ciphertext without its nonce.

    `aad` is additional authenticated data: it is covered by the tag but not
    encrypted, so a value stored *beside* the ciphertext can be bound to it. */
export async function encrypt(
  key: Uint8Array,
  plaintext: Uint8Array,
  aad?: Uint8Array,
): Promise<Uint8Array> {
  const nonce = randomBytes(NONCE_BYTES);
  const s = subtle();
  const ct = s
    ? new Uint8Array(await s.encrypt(
      {
        name: 'AES-GCM',
        iv: nonce as unknown as BufferSource,
        tagLength: TAG_BYTES * 8,
        ...(aad ? { additionalData: aad as unknown as BufferSource } : {}),
      },
      await aesKey(key),
      plaintext as unknown as BufferSource,
    ))
    : aesGcm(key, nonce, aad).encrypt(plaintext);
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce, 0);
  out.set(ct, nonce.length);
  return out;
}

/** AES-GCM decrypt of nonce || ciphertext||tag. Throws if the tag does not
    verify — which is the point: a tampered blob must fail loudly rather than
    decrypt to something. `aad` must be byte-identical to what `encrypt` was
    given, so a changed value fails here rather than going unnoticed. */
export async function decrypt(
  key: Uint8Array,
  sealed: Uint8Array,
  aad?: Uint8Array,
): Promise<Uint8Array> {
  if (sealed.length <= NONCE_BYTES) throw new Error('This data is incomplete, so it cannot be opened.');
  const nonce = sealed.subarray(0, NONCE_BYTES);
  const ct = sealed.subarray(NONCE_BYTES);
  const s = subtle();
  if (s) {
    return new Uint8Array(await s.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce as unknown as BufferSource,
        tagLength: TAG_BYTES * 8,
        ...(aad ? { additionalData: aad as unknown as BufferSource } : {}),
      },
      await aesKey(key),
      ct as unknown as BufferSource,
    ));
  }
  // The pure-JS cipher authenticates before it returns, so a wrong key or a
  // tampered value throws here exactly as WebCrypto's tag check does.
  try {
    return aesGcm(key, nonce, aad).decrypt(ct);
  } catch {
    throw new Error('This data is damaged, so it cannot be opened.');
  }
}

/* -------------------------------------------------------------- vault ----- */

/** The fixed plaintext a correct passphrase must be able to decrypt. Its value
    is irrelevant; that it decrypts is the check. */
const CHECK_PLAINTEXT = new TextEncoder().encode('allfold-vault-check-v1');

/** The most a vault may ask for. Every one of these is a ceiling on work a
    *server* can demand, because `kdfParams` arrive in the `VaultRecord` the
    server returns and are used to size the derivation's memory.

    The floors already live in `argon2.ts` (a salt under 8 bytes, zero passes).
    The ceilings have to live here, at the vault layer, because the threat is
    different: not "the user chose a weak cost" but "an untrusted server chose an
    enormous one". Without them a crafted record hangs the app — 100 MB of
    claimed memory measured 5.1s, and beyond that the allocation kills the tab —
    on the unlock path the user cannot avoid.

    **The per-parameter ceilings are not enough on their own.** Cost is linear in
    `memoryKiB × iterations` at ~50µs per KiB-pass, so `memoryKiB: 50_000` with
    `iterations: 4` would sit inside both individual ceilings and still be twice
    the work this app is willing to do. `maxWork` bounds the product, which is
    what actually decides how long a hostile record can hold the thread.

    The limits are far above both RFC 9106 settings (19 MiB × 2 ≈ 39k KiB-passes,
    46 MiB × 1 ≈ 47k) so no legitimate vault is refused, while the worst case a
    server can force stays around 5 seconds. */
export const KDF_LIMITS = {
  /** 64 MiB — bounds the allocation itself, independent of the work product.
      Above the 46 MiB RFC setting, so a legitimate strong vault still opens. */
  memoryKiB: 65_536,
  iterations: 16,
  parallelism: 16,
  /** A vault key is an AES-256 key, so 32 bytes is the only valid length. */
  hashLength: 32,
  /** `memoryKiB × iterations` — about 5s at the measured ~50µs per KiB-pass. */
  maxWork: 100_000,
} as const;

/** Check a vault's stored KDF parameters before any work is done with them.

    Refuses rather than clamps: silently deriving at a different cost than the
    record states would make the stored parameters a lie, and a server claiming
    4 TB of memory is either broken or hostile — either way the vault cannot be
    opened as described, so the honest answer is to say so. Throws with a message
    the UI can show as-is. */
function assertUsableParams(params: VaultRecord['kdfParams']): void {
  const check = (name: 'memoryKiB' | 'iterations' | 'parallelism' | 'hashLength', floor: number) => {
    const value: unknown = params[name];
    if (typeof value !== 'number' || !Number.isInteger(value) || value < floor) {
      throw new Error('This vault is damaged, so it cannot be opened.');
    }
    if (value > KDF_LIMITS[name]) {
      throw new Error('This vault is damaged, so it cannot be opened.');
    }
  };
  check('memoryKiB', 8);
  check('iterations', 1);
  check('parallelism', 1);
  check('hashLength', 4);
  if (params.hashLength !== KDF_LIMITS.hashLength) {
    throw new Error('This vault is damaged, so it cannot be opened.');
  }
  if (params.memoryKiB * params.iterations > KDF_LIMITS.maxWork) {
    throw new Error('This vault is damaged, so it cannot be opened.');
  }
  if (typeof params.salt !== 'string' || fromBase64OrNull(params.salt)?.length !== 16) {
    throw new Error('This vault is damaged, so it cannot be opened.');
  }
}

/** Derive the KEK from a passphrase and the vault's stored parameters.

    Async on purpose: this is the ~2-second Argon2 derivation, and doing it
    synchronously froze the whole app on every unlock. `argon2Async` runs the same
    arithmetic in chunks and hands the thread back between them, so the UI can
    paint a spinner. The key it produces is byte-identical to the sync path.

    The parameters are validated first, because they came from the server — see
    `KDF_LIMITS`. */
export async function deriveKey(
  passphrase: string,
  params: VaultRecord['kdfParams'],
): Promise<Uint8Array> {
  assertUsableParams(params);
  const argon: Argon2Params = {
    memoryKiB: params.memoryKiB,
    iterations: params.iterations,
    parallelism: params.parallelism,
    hashLength: params.hashLength,
    salt: fromBase64(params.salt),
  };
  return argon2Async('argon2id', new TextEncoder().encode(passphrase), argon);
}

/** The shortest passphrase a vault may be created with.

    Not a strength rule — Argon2 makes a guess expensive whatever the input —
    but a floor against the one passphrase that is not a secret at all. An empty
    vault passphrase is not "weak", it is absent, and the vault would then be
    openable by anyone holding the record. The guard is here, in the logic, so no
    screen can create one by forgetting to check. */
export const MIN_PASSPHRASE_LENGTH = 8;

/** Refuse a passphrase that cannot be a secret. Throws with a message the UI can
    show as-is. */
function assertUsablePassphrase(passphrase: string): void {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new Error(`Use at least ${MIN_PASSPHRASE_LENGTH} characters.`, {
      cause: `vault: passphrase length ${passphrase.length}, minimum ${MIN_PASSPHRASE_LENGTH}`,
    });
  }
}

/** Create a new vault from a passphrase. The data key is random and independent
    of the passphrase, so the passphrase can be changed later by re-wrapping
    this one key rather than re-encrypting the whole dataset. */
export async function createVault(
  passphrase: string,
  overrides: Partial<Omit<VaultRecord['kdfParams'], 'salt'>> = {},
): Promise<{ vault: VaultRecord; dataKey: Uint8Array }> {
  assertUsablePassphrase(passphrase);
  const salt = randomBytes(16);
  const kdfParams = {
    memoryKiB: overrides.memoryKiB ?? DEFAULT_PARAMS.memoryKiB,
    iterations: overrides.iterations ?? DEFAULT_PARAMS.iterations,
    parallelism: overrides.parallelism ?? DEFAULT_PARAMS.parallelism,
    hashLength: overrides.hashLength ?? DEFAULT_PARAMS.hashLength,
    salt: toBase64(salt),
  };
  // The same check the unlock path runs, so a weak vault can never be written by
  // this build: without it `createVault` would happily mint one below the floors
  // `assertUsableParams` enforces, and it would then unlock.
  assertUsableParams(kdfParams);
  const kek = await deriveKey(passphrase, kdfParams);
  try {
    const dataKey = randomBytes(DATA_KEY_BYTES);

    const vault: VaultRecord = {
      kdf: KDF_ALGORITHM,
      kdfParams,
      wrappedKey: toBase64(await encrypt(kek, dataKey)),
      check: toBase64(await encrypt(dataKey, CHECK_PLAINTEXT)),
      createdAt: new Date().toISOString(),
    };
    return { vault, dataKey };
  } finally {
    kek.fill(0);
  }
}

/** Recover the data key from a vault and a passphrase. Throws if the passphrase
    is wrong — the wrapped key will not unwrap, which is the check that matters.
    The stored `check` is then used to confirm, so a corrupted wrap and a wrong
    passphrase give the same clear error rather than different crashes. */
export async function unlockVault(vault: VaultRecord, passphrase: string): Promise<Uint8Array> {
  if (vault.kdf !== KDF_ALGORITHM) {
    throw new Error('This file needs a newer Allfold. Update the app to open it.', {
      cause: `vault: kdf=${String(vault.kdf)}, this build expects ${KDF_ALGORITHM}`,
    });
  }
  const kek = await deriveKey(passphrase, vault.kdfParams);
  let dataKey: Uint8Array;
  try {
    dataKey = await decrypt(kek, fromBase64(vault.wrappedKey));
  } catch {
    throw new Error('That passphrase is not correct. Try again.');
  } finally {
    kek.fill(0);
  }
  try {
    await decrypt(dataKey, fromBase64(vault.check));
  } catch {
    throw new Error('This vault is damaged. Restore a backup.');
  }
  return dataKey;
}

/** Change a vault's passphrase, keeping the data key. Returns the new record;
    the caller pushes it. The dataset is not touched. */
export async function rewrapVault(
  vault: VaultRecord,
  dataKey: Uint8Array,
  newPassphrase: string,
): Promise<VaultRecord> {
  // The same floor as creation: changing a passphrase must not be a way to end
  // up with none.
  assertUsablePassphrase(newPassphrase);
  const salt = randomBytes(16);
  const kdfParams = { ...vault.kdfParams, salt: toBase64(salt) };
  const kek = await deriveKey(newPassphrase, kdfParams);
  try {
    return {
      ...vault,
      kdfParams,
      wrappedKey: toBase64(await encrypt(kek, dataKey)),
    };
  } finally {
    kek.fill(0);
  }
}

/* --------------------------------------------------------------- blob ----- */

/** The bytes `baseSeq` is authenticated as.

    `baseSeq` lives beside the ciphertext rather than inside it, and the server
    is untrusted under zero-knowledge sync — so it has to be bound to the tag or
    it can be rewritten in transit. It drives `planPull`'s conflict detection, and
    a server that could lower it would suppress the "your unsent change was
    superseded" warning and silently overwrite the device's work.

    The encoding is fixed-width big-endian so a value cannot be re-split, and is
    built with `DataView` rather than string interpolation so `7` and `7.0` are
    the same bytes. `baseSeq` is a non-negative integer below 2^53. */
function baseSeqAad(baseSeq: number): Uint8Array {
  if (!Number.isInteger(baseSeq) || baseSeq < 0) {
    throw new Error('This data is incomplete, so it cannot be opened.');
  }
  const aad = new Uint8Array(8);
  new DataView(aad.buffer).setBigUint64(0, BigInt(baseSeq), false);
  return aad;
}

/** Encrypt a dataset for upload. `plaintext` is the stored dataset as UTF-8
    JSON, so the encrypted unit is exactly what the app already persists. */
export async function sealBlob(
  dataKey: Uint8Array,
  plaintext: Uint8Array,
  baseSeq: number,
): Promise<EncryptedBlob> {
  const ciphertext = await encrypt(dataKey, plaintext, baseSeqAad(baseSeq));
  return { ciphertext: toBase64(ciphertext), baseSeq };
}

/** Decrypt a blob revision. Throws if the key is wrong, the bytes were altered,
    or `baseSeq` was changed — never returns partial data. */
export async function openBlob(dataKey: Uint8Array, blob: EncryptedBlob): Promise<Uint8Array> {
  return decrypt(dataKey, fromBase64(blob.ciphertext), baseSeqAad(blob.baseSeq));
}

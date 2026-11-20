/* Allfold — persisted preferences.

   Small, deliberately. The app has to remember a few choices across launches:
   the primary currency, the theme, whether the first-run screen has been seen,
   and the toggles on Settings. Everything here is a preference, never an
   amount — the financial data lives elsewhere.

   The seam exists for one reason: localStorage is available in the web build
   and not on a device. **This file holds only the helpers that are the same on
   both** — reading a bool, a number, a JSON value, and the `KeyValueStore`
   interface. The backend itself is a platform pair, `storageRuntime.ts` (web,
   localStorage) and `storageRuntime.native.ts` (device, SQLite), resolved by
   Metro exactly as `ratesRuntime` is. Callers never touch storage directly, so a
   backend is a change behind that one name, not in every screen.

   Reads are synchronous and defensive. A preference that fails to parse is
   treated as unset rather than thrown, because a corrupt value should not stop
   the app from opening. */

export interface KeyValueStore {
  get(key: string): string | null;
  set(key: string, value: string): void;
  /** Forget a value. Used by the wipe, which must leave no sealed ledger behind
      — overwriting it with an empty string would still be a value. */
  remove(key: string): void;
}

/** An in-memory store, for tests and for a first run before storage is wired. */
export function memoryStore(initial: Record<string, string> = {}): KeyValueStore {
  const held = { ...initial };
  return {
    get: (k) => (k in held ? held[k] : null),
    set: (k, v) => {
      held[k] = v;
    },
    remove: (k) => {
      delete held[k];
    },
  };
}

/** Read a stored boolean, treating anything unreadable as the default. */
export function readBool(store: KeyValueStore, key: string, fallback: boolean): boolean {
  const raw = store.get(key);
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return fallback;
}

/** Read a stored number, treating anything unreadable as the default.

   Used for a preference that is a plain figure rather than a switch (the FX
   fee). A value written by an older build, or a corrupt one, falls back rather
   than putting a NaN into a calculation. */
export function readNumber(store: KeyValueStore, key: string, fallback: number): number {
  const raw = store.get(key);
  if (raw === null) return fallback;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) ? n : fallback;
}

/** Read a stored string that must be one of a known set.

    A value that is not in the set is ignored and the default returned, so a
    preference written by an older build (a theme that has since been removed,
    say) cannot leave the app in a state it cannot render. */
export function readChoice<T extends string>(
  store: KeyValueStore,
  key: string,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = store.get(key);
  return raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/** Read a stored JSON value, returning the fallback if it is missing or corrupt.

    The data blob is written whole, so a half-written or hand-edited value must
    not take the app down on open: a corrupt blob is treated as "no data yet" and
    the seed is used, which loses edits but keeps the app usable. That is the
    same trade-off as readChoice, for the same reason. */
export function readJson<T>(store: KeyValueStore, key: string, fallback: T): T {
  const raw = store.get(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Write a value as JSON. Returns false if the write failed, which is how a
    caller learns that a full or read-only store rejected the data. */
export function writeJson(store: KeyValueStore, key: string, value: unknown): boolean {
  try {
    store.set(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

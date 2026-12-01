/* Allfold — what the first-run answers mean.

   Setup asks one real question — "where is your money now?" — and every answer
   has a consequence: open the importer, create a wallet, seed the sample, or
   simply close onto an empty ledger. The consequence lives here rather than in
   the screen, so the four answers cannot quietly become five, and a test can
   pin what each one writes.

   The first entry is the same idea one step later: a new ledger with an account
   and nothing in it is taught by logging one real transaction, so this module
   also fixes the example that card opens with. */

import type { CurrencyCode } from '../types.ts';
import { decimalsFor } from '../data/currencies.ts';

export type SetupChoice = 'import' | 'wallet' | 'sample' | 'skip';

export interface Landing {
  /** A screen to open once setup closes, if any. */
  push: 'import' | null;
  /** Seed the demo ledger (the "look around first" answer). */
  seedSample: boolean;
  /** Create one wallet and account in the primary currency. */
  createWallet: boolean;
}

export function landingFor(choice: SetupChoice): Landing {
  switch (choice) {
    case 'import':
      // The importer is the destination; nothing is written until the user
      // confirms it there, so setup itself writes nothing.
      return { push: 'import', seedSample: false, createWallet: false };
    case 'wallet':
      return { push: null, seedSample: false, createWallet: true };
    case 'sample':
      return { push: null, seedSample: true, createWallet: false };
    case 'skip':
      return { push: null, seedSample: false, createWallet: false };
    default: {
      // A fifth answer must not be invented without deciding what it writes.
      const never: never = choice;
      throw new Error(`Unknown setup choice: ${String(never)}`);
    }
  }
}

export const FIRST_ENTRY = {
  payee: 'Coffee',
  category: 'Coffee',
} as const;

/** The example the first-entry sheet opens with, in the user's own currency.

    Two decimals get £3.20; a currency with no minor unit (yen, won, dong) gets
    a whole 500 — writing 3.20 yen would be a fraction of a yen, which is not a
    price anyone pays. This is a starting point the user edits, never a write. */
export function firstEntryFor(currency: CurrencyCode): {
  amountMinor: number;
  payee: string;
  category: string;
} {
  const amountMinor = decimalsFor(currency) === 0 ? 500 : 320;
  return { amountMinor, ...FIRST_ENTRY };
}

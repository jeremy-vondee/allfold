/* Allfold — app state.

   The prototype kept its state in module-level globals (S in state.js), which is
   why its logic could not run outside a browser. Here the same state lives in
   React, and the logic still takes its data as arguments — so the two stay
   separable and testable.

   The shape mirrors the prototype's state deliberately: primaryCurrency, the
   list of active currencies, the display currency, hidden figures, and the
   theme. Same names where they exist, so the two are easy to compare. */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as NativeAppState, Platform } from 'react-native';

import type { CurrencyCode } from '../types';
import { isKnownCurrency } from '../data/currencies';
import { setDefaultShortNumbers } from '../logic/money';
import { setAmbientLanguage, tAmbient } from '../logic/i18n';
import { attachDiagnosticsStore, logDiagnostic, technicalDetail } from '../logic/diagnostics';
import {
  ALL_SPAN,
  DAILY_SPAN,
  INTRADAY_SPAN,
  MONTH_SPAN,
  QUARTER_SPAN,
  WEEK_SPAN,
  fetchHistory,
  type HistorySpan,
} from '../logic/historyFetch';
import type { DailyClose } from '../logic/history';
import type { Invite } from '../logic/invite';
import type { Penalty } from '../logic/mature';
import {
  ageLabel, isStale, loadRates, RATES_TTL_MS, RATES_WARN_MS, sameRates, seedRates, type Rates,
} from '../logic/rates';
import { ratesCache } from '../logic/ratesRuntime';
import {
  DEFAULT_MARKET_PROXY, feedConfigured, fetchMarketQuotes, isQuoteStale,
  quoteAgeLabel, sameQuotes, wantsRefresh, QUOTES_POLL_MS, type Quotes,
} from '../logic/quotes';
import { fetchDividendsFor, nextDividend, payoutFor, type Dividends } from '../logic/dividends';
import type { FinanceData } from '../logic/finance';
import type { RolloverBasis } from '../logic/mature';
import {
  chosenCurrencies,
  countedHoldings,
  holdingCost,
  holdingPrice,
  holdingValue,
  ymd,
} from '../logic/finance';
import { SNAPSHOTS_KEY, parseSnapshots, withSnapshot, type Snapshot } from '../logic/snapshots';
import { noticesFor, scheduledFor, splitStale, LEAD_TIMES, type DividendNotifyInput, type LeadTime } from '../logic/notify';
import {
  canNotify, deliver, remember, notificationPermission, refreshPermission, requestNotificationPermission,
  syncScheduled, testReminder, type Permission,
} from '../ui/notify';
import { watchFlip } from '../ui/flip';
import { AUTO_LOCK_KEY, readAutoLockChoice } from '../logic/autoLock';
import { readPinRecord, PIN_KEY } from '../logic/pin';
import { ANALYTICS_KEY, type Props as AnalyticsProps } from '../logic/analytics';
import {
  contextProps, flushAnalytics, initAnalytics, setConsent, setCrashConsent as crashConsent, track as trackEvent,
} from '../ui/analytics';
import { doorsAfter, locksWith, UNLOCK_KEY } from '../logic/unlock';

/** Which stored key each setting writes to — one map, because `setSetting` and
    `setSettings` must not disagree about where a value lives. */
const SETTING_KEYS: Record<keyof Settings, string> = {
  shortNumbers: 'allfold.shortNumbers',
  language: 'allfold.language',
  flipHide: 'allfold.flipHide',
  autoLock: AUTO_LOCK_KEY,
  unlock: UNLOCK_KEY,
  pin: PIN_KEY,
  fxFeeRate: 'allfold.fxFeeRate',
  notifyBudget: 'allfold.notifyBudget',
  notifyPlanned: 'allfold.notifyPlanned',
  notifyGoals: 'allfold.notifyGoals',
  notifyLead: 'allfold.notifyLead',
  issuerName: 'allfold.issuerName',
  analytics: ANALYTICS_KEY,
  crashReports: 'allfold.crashReports',
};
import { readBool, readChoice, readJson, readNumber, writeJson, type KeyValueStore } from '../logic/storage';
import {
  clearData, loadData, saveData, applySave, startEmpty as startEmptyOp, withContext, type LoadedData,
  fromStored, parseStored, toStored,
} from '../logic/store';
import {
  addAccount as addAccountOp, addAccountWithWallet as addAccountWithWalletOp,
  addWalletWithAccount as addWalletWithAccountOp,
  addCategory as addCategoryOp, addHolding as addHoldingOp,
  addTransaction as addTransactionOp, addTransfer as addTransferOp, addWallet as addWalletOp,
  addGoal as addGoalOp, addGoalContribution as addGoalContributionOp,
  ensureGoalInvite as ensureGoalInviteOp,
  joinGoal as joinGoalOp,
  shareGoal as shareGoalOp,
  deleteGoal as deleteGoalOp, deleteGoalContribution as deleteGoalContributionOp, withdrawFromGoal as withdrawFromGoalOp,
  pauseGoal as pauseGoalOp, resumeGoal as resumeGoalOp,
  leaveGoal as leaveGoalOp, pauseMySide as pauseMySideOp, rejoinGoal as rejoinGoalOp,
  resumeMySide as resumeMySideOp, setMyMonthly as setMyMonthlyOp,
  editGoal as editGoalOp,
  recordDebtPayment as recordDebtPaymentOp,
  addInvoice as addInvoiceOp,
  addPlanned as addPlannedOp,
  confirmPlanned as confirmPlannedOp, dismissPlanned as dismissPlannedOp, postponePlanned as postponePlannedOp,
  createPie as createPieOp,
  deleteAccount as deleteAccountOp, deleteBudget as deleteBudgetOp, deleteCategory as deleteCategoryOp,
  deleteCurrency as deleteCurrencyOp,
  pauseBudget as pauseBudgetOp, resumeBudget as resumeBudgetOp,
  deleteHolding as deleteHoldingOp, deleteInvoice as deleteInvoiceOp, deletePlanned as deletePlannedOp, deleteTransaction as deleteTransactionOp, deleteTransfer as deleteTransferOp,
  recordTrade as recordTradeOp,
  editTrade as editTradeOp, deleteTrade as deleteTradeOp,
  deleteWallet as deleteWalletOp,
  editInvoice as editInvoiceOp,
  editPlanned as editPlannedOp,
  editTransaction as editTransactionOp, editTransfer as editTransferOp, setBudget as setBudgetOp,
  importFiles as importFilesOp,
  postDueInterest as postDueInterestOp,
  restoreCategory as restoreCategoryOp, purgeCategory as purgeCategoryOp,
  setPieTargets as setPieTargetsOp,
  settleInvoice as settleInvoiceOp,
  redeemTerm as redeemTermOp,
  withdrawTerm as withdrawTermOp,
  rolloverTermInto as rolloverTermIntoOp,
  setTransferToAmount as setTransferToAmountOp,
  updateAccount as updateAccountOp, updateCategory as updateCategoryOp,
  updateHolding as updateHoldingOp, updateWallet as updateWalletOp,
  type AccountInput, type AccountPatch, type CategoryInput, type CategoryPatch, type HoldingInput, type HoldingPatch,
  type DebtPaymentInput, type GoalContributionInput, type GoalInput, type GoalPatch, type GoalWithdrawalInput,
  type InvoiceInput, type InvoicePatch,
  type PieInput,
  type PlannedInput, type PlannedPatch,
  type TradeInput,
  type TradePatch,
  type Result, type TransactionInput, type TransactionPatch, type TransferInput, type TransferPatch,
  type ImportBatch,
  type WalletInput, type WalletWithAccountInput,
} from '../logic/mutate';
import { landingFor, type SetupChoice } from '../logic/firstRun';
import { buildBackup, buildEncryptedBackup, inspectBackup, readBackup, readEncryptedBackup } from '../logic/backup';
import { BACKUP_PARAMS } from '../logic/argon2';
import { EXPIRED_SIGN_IN, downloadBackup, latestBackup, uploadBackup } from '../logic/driveBackup';
import { backupDue, parseBackupFrequency, type BackupFrequency } from '../logic/autoBackup';
import { appendBlob, readBlobs, readVault, syncConfigured, writeVault } from '../logic/syncClient';
import { runSync } from '../logic/syncRun';
import { markDirty, parseSyncState, type SyncState } from '../logic/sync';
import {
  createVault as makeSyncVault,
  openBlob,
  sealBlob,
  unlockVault as openSyncVault,
} from '../logic/vault';
import { freshAccessToken, readTokens, refreshProfileName, signIn as signInWithGoogle, signOut as forgetTokens } from '../ui/auth';
import type { WalletTemplate } from '../data/walletTemplates';

/** The answer a sign-in or a Drive call gives. `Result` carries the dataset, which
    none of these touch, so they get their own smaller shape. */
type OpResult = { ok: true } | { ok: false; error: string };

/** The currencies the demo data actually uses, so the app opens on real figures. */
const DEFAULT_ACTIVE: CurrencyCode[] = ['GBP', 'USD', 'EUR', 'NGN', 'JPY'];

/** How long a confirmation stays up. Long enough to read a short sentence,
    short enough that it is gone before it becomes furniture. */
const TOAST_MS = 2600;

/** The retired auto-lock key. Its value was the old default rather than a
    choice, so it is read only to delete it — `.v2` is `AUTO_LOCK_KEY`. */
const OLD_AUTO_LOCK_KEY = 'allfold.autoLock';

/** The keys persisted between launches. Prefixed so they do not collide with
    anything else on the origin. */
const K = {
  primary: 'allfold.primary',
  active: 'allfold.active',
  onboarded: 'allfold.onboarded',
  shortNumbers: 'allfold.shortNumbers',
  language: 'allfold.language',
  flipHide: 'allfold.flipHide',
  autoLock: AUTO_LOCK_KEY,
  unlock: UNLOCK_KEY,
  pin: PIN_KEY,
  fxFeeRate: 'allfold.fxFeeRate',
  demoDismissed: 'allfold.demoDismissed',
  firstEntryDismissed: 'allfold.firstEntryDismissed',
  signInNudgeDismissed: 'allfold.signInNudgeDismissed',
  backedUpAt: 'allfold.backedUpAt',
  backupFrequency: 'allfold.backupFrequency',
  backupPassphrase: 'allfold.backupPassphrase',
  syncState: 'allfold.syncState',
  syncPassphrase: 'allfold.syncPassphrase',
  notifyBudget: 'allfold.notifyBudget',
  notifyPlanned: 'allfold.notifyPlanned',
  notifyGoals: 'allfold.notifyGoals',
  notifyLead: 'allfold.notifyLead',
  issuerName: 'allfold.issuerName',
  analytics: ANALYTICS_KEY,
  crashReports: 'allfold.crashReports',
} as const;

/** The user's switches, as opposed to their data. */
export interface Settings {
  /** Write large amounts as 24.5m rather than 24,479,442.31. */
  shortNumbers: boolean;
  /** The language the app is read in. Only English is written today; the choice
      is stored so a translation can land without moving a setting. */
  language: string;
  /** Blur the figures when the phone is face down. Motion sensors, so it is a
      no-op on web until the native build. */
  flipHide: boolean;
  /** How long the app may sit before it locks. Values are `logic/autoLock`. */
  autoLock: string;
  /** Whether biometrics are one of the doors. `'pin'` means the user turned
      them off and only the app's PIN opens the lock; anything else is on. See
      `logic/unlock`. */
  unlock: string;
  /** The verifier for the app's own PIN, as JSON, or '' when there is none.
      A verifier, never the digits — see `logic/pin.ts`. */
  pin: string;
  /** The user's default FX fee, as a fraction (0.0015 = 0.15%). Applied to the
      converted amount on a cross-currency trade, pre-filled in the trade form
      and editable there. Starts **unset** (0): the app asks the user for their
      rate and remembers it, and never assumes one on their behalf. */
  fxFeeRate: number;
  /** How long the app may sit idle before it locks, as one of AUTO_LOCK's
      labels. Persisted so the choice is not asked again — but see the note in
      SettingsScreen: nothing enforces it on this build. */
  /** Notify when a budget turns amber or red. */
  notifyBudget: boolean;
  /** Notify about upcoming planned payments. */
  notifyPlanned: boolean;
  /** Notify about savings goals: a month gone by without a top-up, and a goal's
      due date arriving. */
  notifyGoals: boolean;
  /** How far ahead of a planned payment its reminder arrives, as one of
      LEAD_TIMES' labels. */
  notifyLead: LeadTime;
  /** The user's own name, written at the top of an invoice PDF they send on.
      Optional — an invoice with no name on it is still a valid record, so an
      empty value simply leaves the line off rather than blocking the export. */
  issuerName: string;
  /** Whether anonymous usage and crash reports may be sent. **On by default**;
      the switch is an opt-out. See `logic/analytics.ts` for the closed list of
      what is sent — never an amount, a name or a note. */
  analytics: boolean;
  /** Send what broke — the error, the screen and the build — to the crash
      service. Its own switch, so a user can report crashes while keeping usage
      off, or the other way round. On by default: a crash nobody can see is a
      crash nobody fixes. */
  crashReports: boolean;
}

interface AppState {
  data: FinanceData;
  rates: Rates;
  loadingRates: boolean;
  ratesError: string | null;
  refreshRates: () => void;

  /** What the app saw each holding worth, one row per day it was open — the
      only past a hand-entered instrument has, and a real curve for everything
      else when the feed goes quiet. See logic/snapshots.ts. */
  snapshots: Snapshot[];
  /** The latest instrument quotes, or null when the feed is off or has not
      answered. Screens read this through the finance helpers rather than
      directly, so a stored price is never mistaken for a live one. */
  quotes: Quotes | null;
  /** Daily closes per ticker, for the chart that moves like the market. Null
      until the first fetch lands, and null for good on the web build, where the
      feed has no CORS header and the chart keeps its reconstructed curve. */
  history: Record<string, DailyClose[]> | null;
  /** All-time weekly closes, for the MAX window. Null until it is asked for. */
  historyAll: Record<string, DailyClose[]> | null;
  /** The same, for today at five-minute granularity — the only way the 1D window
      has a shape, since a daily series holds two prints for a day. */
  intraday: Record<string, DailyClose[]> | null;
  /** The last five sessions at half-hour granularity, for the 1W window. */
  week: Record<string, DailyClose[]> | null;
  /** A month at hourly granularity, for the 1M window. */
  month: Record<string, DailyClose[]> | null;
  /** Three months at hourly granularity, for the 3M window. */
  quarter: Record<string, DailyClose[]> | null;
  /** Ask for the granularity a window needs, once. The fine spans are fetched on
      demand rather than all at launch: six spans over thirteen holdings is
      seventy-eight requests, and the feed answers that with a rate limit. */
  loadHistorySpan: (range: string) => void;
  loadingQuotes: boolean;
  quotesError: string | null;
  refreshQuotes: () => void;
  /** How old the quotes are, in words, and whether they want refreshing. */
  quotesAge: string;
  quotesAreStale: boolean;
  /** True when the feed is on and a key is present, i.e. quotes are expected. */
  quotesEnabled: boolean;
  /** The provider's name, for the Settings line, so a price can be traced. */
  quotesSource: string;

  /** The next dividend per held symbol, or null when the feed is off or has not
      answered. Keyed by symbol; a symbol with no dividend is simply absent,
      which is a valid answer, not an error. */
  dividends: Dividends | null;
  /** Re-pull the FX rates and — when the feed is on — the instrument quotes, and
      resolve once both have settled. This is what a pull-to-refresh waits on, so
      the spinner stays up until the figures on screen are actually current. */
  refreshAll: () => Promise<void>;

  /** True when the sample data is on screen and has not been replaced — a fresh
      install that has not yet chosen to start empty. Drives the Wallets banner
      that says the figures are not the user's. */
  seeded: boolean;

  /** A stored ledger existed but could not be read, so the sample is standing in
      for it. The Wallets banner says so, and nothing is written over the bad blob
      until the user acts. */
  lostData: boolean;
  /** True once the user has dismissed the sample-data banner, so it does not
      nag on every launch. Persisted. */
  demoDismissed: boolean;
  dismissDemo: () => void;
  /** Replace the sample data with an empty ledger, keeping the currency
      preferences. The "start fresh" path from the banner and from Settings. */
  /** Start a fresh, empty ledger. Returns false when the write was refused, so
      the caller can say the ledger was not replaced. */
  startEmpty: () => boolean;

  /** A short confirmation to show over the tab bar, or null. Raised by an
      action whose only result is the absence of something (a cleared ledger),
      cleared by its own timer. See `Toast` in ui/components.tsx. */
  toast: string | null;
  showToast: (message: string) => void;

  /** The reason a change could not be written to the device, or null. Set only
      when the write itself failed (a full quota, a read-only store), never for an
      ordinary validation refusal — those are shown beside the field they came
      from. A storage failure means the edit is lost whatever the user does, so it
      is raised here and shown centrally, on the screen and inside the add sheet,
      rather than being left to each screen to notice. Cleared on the next change
      that saves. */
  saveError: string | null;

  /** Add a transaction to an account. `amount` is signed and in the account's
      currency; the account balance moves with it. Returns a refusal when the
      account is unknown or the amount is zero. */
  addTransaction: (input: TransactionInput) => Result;

  /** Change a transaction. The balance is adjusted by the difference, so an
      edit of the amount does not double-count. */
  editTransaction: (id: string, patch: TransactionPatch) => Result;

  /** Remove a transaction and reverse it from the balance. */
  deleteTransaction: (id: string) => Result;

  /** Import files at once, each into its own account, in one write. Either
      every file lands or none does. When `createMissing` is set, category names
      the files use that the app does not have are created in the same write, so
      the labels and the rows that use them land together. */
  importFiles: (batches: readonly ImportBatch[], createMissing?: boolean) => Result;

  /** Move money between two accounts, possibly across currencies. Both legs move
      together; each is stored in its own account's currency. */
  addTransfer: (input: TransferInput) => Result;
  /** Change a transfer's amounts, date or note. The accounts cannot be changed. */
  editTransfer: (id: string, patch: TransferPatch) => Result;
  /** Change only the arriving amount of a transfer, keeping the rate consistent.
      Used by the transfer form when the user types into the destination field. */
  setTransferToAmount: (id: string, toAmount: number) => Result;
  /** Remove a transfer and reverse both legs. */
  deleteTransfer: (id: string) => Result;

  /** Add an account to a wallet. Starts at zero unless a balance is given. */
  addAccount: (input: AccountInput) => Result;
  /** Add an account in a currency, creating the wallet it needs first. Leave
      `walletId` out to let the wallet be found or created for the currency. */
  addAccountWithWallet: (input: Omit<AccountInput, 'walletId'> & { walletId?: string }) => Result;
  updateAccount: (id: string, patch: AccountPatch) => Result;
  /** Remove an account, taking its transactions and holdings with it. */
  deleteAccount: (id: string) => Result;

  addWallet: (input: WalletInput) => Result;
  /** A wallet and its first account, made together — setup's "tell it myself". */
  addWalletWithAccount: (input: WalletWithAccountInput) => Result;
  updateWallet: (id: string, patch: Partial<WalletInput>) => Result;
  /** Remove a wallet. Refused while it still holds accounts. */
  deleteWallet: (id: string) => Result;

  addHolding: (input: HoldingInput) => Result;
  updateHolding: (id: string, patch: HoldingPatch) => Result;
  deleteHolding: (id: string) => Result;
  /** Record a buy or a sell: moves the account's cash and the position together,
      and keeps the trade as history. */
  recordTrade: (input: TradeInput) => Result;
  /** Change a recorded trade: the cash moves by the difference and the position
      is rebuilt from the trades. */
  editTrade: (id: string, patch: TradePatch) => Result;
  /** Remove a recorded trade, giving the cash back and rebuilding the position. */
  deleteTrade: (id: string) => Result;

  /** Create a pie: its investment wallet, the account the slices sit in, and the
      slices themselves, all in one step. The slices start unfunded. */
  createPie: (input: PieInput) => Result;
  /** Set the target weights of a pie's slices, by holding id. The whole set at
      once, because the weights are a mix that must sum to 100. */
  setPieTargets: (weights: Record<string, number>) => Result;

  addCategory: (input: CategoryInput) => Result;
  updateCategory: (id: string, patch: CategoryPatch) => Result;
  /** Delete a category. One that transactions still name is kept as a tombstone
      (hidden from pickers, shown greyed) rather than dropped. */
  deleteCategory: (id: string) => Result;
  /** Bring a deleted category back into use. */
  restoreCategory: (id: string) => Result;
  /** Remove a deleted category for good, re-pointing everything that named it. */
  purgeCategory: (id: string) => Result;

  setBudget: (cat: string, limit: number) => Result;
  deleteBudget: (cat: string) => Result;
  pauseBudget: (id: string) => Result;
  resumeBudget: (id: string) => Result;

  /** Planned payments: money expected to move, out or in, on a date. */
  addPlanned: (input: PlannedInput) => Result;
  editPlanned: (id: string, patch: PlannedPatch) => Result;
  deletePlanned: (id: string) => Result;
  /** Record the oldest open occurrence. `arrive` is what landed, for a
      cross-currency transfer — the plan's own figure is what left. */
  confirmPlanned: (id: string, arrive?: number) => Result;
  /** Close the oldest overdue occurrence, or every one of them. */
  dismissPlanned: (id: string, all?: boolean) => Result;
  /** Move the oldest occurrence to the plan's next date. */
  postponePlanned: (id: string) => Result;

  /** Invoices: money someone owes you, with a due date. */
  addInvoice: (input: InvoiceInput) => Result;
  editInvoice: (id: string, patch: InvoicePatch) => Result;
  /** Mark an invoice paid (`date` given) or owed again (`date` omitted). */
  settleInvoice: (id: string, date?: string) => Result;
  deleteInvoice: (id: string) => Result;

  /** Fixed-term maturity: cash a matured term back into its account, or roll it
      into a new one. */
  redeemTerm: (id: string, date: string) => Result;
  /** Take a term's money back before it matures, less a penalty on the interest
      accrued so far. `penaltyPct` is a percentage of that interest. */
  withdrawTerm: (id: string, date: string, penalty: number | Penalty) => Result;
  /** `rate` is a rate the user renewed at; omitted, the old rate carries over. */
  /** Roll a matured term into a new one. `days` is the length the user chose for
      the new term; omitted repeats the old term's own length. */
  rolloverTermInto: (id: string, date: string, basis: RolloverBasis, rate?: number, days?: number) => Result;

  /** Savings goals: an amount to reach by a date, topped up over time. */
  addGoal: (input: GoalInput) => Result;
  editGoal: (id: string, patch: GoalPatch) => Result;
  /** Remove a goal, taking its top-ups with it. */
  deleteGoal: (id: string) => Result;
  /** Add a top-up to a goal — the only thing that moves a goal's saved total. */
  addGoalContribution: (input: GoalContributionInput) => Result;
  withdrawFromGoal: (input: GoalWithdrawalInput) => Result;
  /** Record a payment against a debt. It books an expense in the account the
      money left, carrying the debt's id, so the balance and the ledger agree. */
  recordDebtPayment: (input: DebtPaymentInput) => Result;
  /** Turn a personal goal into a shared one: the same goal, with people on it. */
  shareGoal: (id: string) => Result;
  /** Join a goal from the link someone sent. */
  joinGoal: (invite: Invite) => Result;
  /** Give a shared goal an invite code if it has none. */
  ensureGoalInvite: (id: string) => Result;

  deleteGoalContribution: (id: string) => Result;
  /** Step away from a goal, or start chasing it again. A paused goal keeps its
      target, its date and its top-ups; it simply stops asking for a monthly
      amount and stops raising reminders. */
  pauseGoal: (id: string) => Result;
  resumeGoal: (id: string) => Result;
  /** A shared goal's pause is per person: these act on *your* side only. */
  pauseMySide: (id: string) => Result;
  resumeMySide: (id: string) => Result;
  leaveGoal: (id: string) => Result;
  rejoinGoal: (id: string) => Result;
  /** What you mean to put in each month. `null` clears it. Yours alone. */
  setGoalMonthly: (id: string, amount: number | null) => Result;

  /** Erase all stored data and reload the seed. Returns false when the erase was
      refused, so the caller does not claim data is gone when it is not. */
  resetData: () => boolean;

  /** Replace everything on this device with a dataset read from a backup file.
      Unlike the mutation setters this is not a merge — a restore *is* the new
      ledger — so it writes through directly rather than going through `apply`,
      and marks the data as the user's own so the sample banner does not show.
      Returns false when the write was refused, so the screen can say the restore
      did not happen rather than claiming it did. */
  restoreData: (data: LoadedData) => boolean;

  /** The currency the user thinks in. Exactly one, always. Wallets and the hero
      total use it. */
  primaryCurrency: CurrencyCode;
  setPrimaryCurrency: (c: CurrencyCode) => void;

  /** The currency converted estimates are shown in.

      There is no longer a separate setting for this: it follows the primary
      currency, because two currencies to reason about ("what I think in" and
      "what estimates are shown in") was one decision too many, and in practice
      they were always set to the same value. It stays a distinct field rather
      than replacing every `data.displayCurrency` call site, so the finance
      layer keeps one explicit pivot and this can diverge again if it ever needs
      to. */
  displayCurrency: CurrencyCode;

  /** Currencies the user has added, each with its own ledger. */
  activeCurrencies: CurrencyCode[];
  addCurrency: (c: CurrencyCode) => void;
  removeCurrency: (c: CurrencyCode) => void;
  /** Remove a currency *and* every record filed in it. The screen asks first;
      this is the write. */
  deleteCurrency: (c: CurrencyCode) => Result;

  /** False until the first-run screen is done. The app is not usable before
      then, because every figure needs a primary currency to be shown in. */
  onboarded: boolean;
  /** Finish first run. `others` are the extra ledgers chosen on the currency
      grid; they replace the demo defaults rather than adding to them, so the
      app opens on exactly what the user asked for. `choice` is the second
      question's answer, and `logic/firstRun.ts` decides what it writes. */
  completeOnboarding: (
    c: CurrencyCode,
    others: CurrencyCode[],
    choice: SetupChoice,
    wallet?: { template: WalletTemplate; accountName: string },
  ) => void;
  /** A screen setup asked the app to open once it closes. Cleared by whoever
      acts on it, so a reload does not re-open the importer. */
  pendingPush: 'import' | null;
  clearPendingPush: () => void;
  /** The first-entry card: dismissed once, and it does not come back. */
  firstEntryDismissed: boolean;
  dismissFirstEntry: () => void;
  /** The sign-in nudge: same idea, its own flag. */
  signInNudgeDismissed: boolean;
  dismissSignInNudge: () => void;

  /** Google sign-in, and the one job it has so far: a sealed backup to the
      user's own Drive app folder. `signedIn` is true once tokens are stored;
      `accountEmail` is who Google said it is, for the Settings row, and
      `accountName` is the name to show in front of it. */
  signedIn: boolean;
  accountEmail: string;
  accountName: string;
  /** When the Drive backup last succeeded, as an ISO string. '' until it has. */
  backedUpAt: string;
  signIn: () => Promise<OpResult>;
  signOut: () => void;
  backUpNow: (passphrase: string) => Promise<OpResult>;
  /** How often the Drive copy refreshes itself: never, daily or weekly. Asked
      when the app opens and when it returns to the foreground, because neither
      a browser nor a phone will wake the app for a backup. */
  backupFrequency: BackupFrequency;
  setBackupFrequency: (frequency: BackupFrequency) => void;
  /** The passphrase the last backup was sealed with, '' when it was plain. Read
      by the backup screen to say whether automatic copies are encrypted. */
  backupPassphrase: string;
  /** Remember or forget the backup passphrase without backing up — the switch
      that turns encryption off has to clear it, or the next automatic backup
      would still be sealed. */
  setBackupPassphrase: (passphrase: string) => void;
  restoreFromDrive: (passphrase: string) => Promise<OpResult>;
  /** End-to-end encrypted sync between the user's devices, through the sync
      server. `enabled` is the user's choice; a corrupt state falls back to off,
      because enabling sync by accident is the one failure that leaks data. */
  syncState: SyncState;
  setSyncEnabled: (on: boolean) => void;
  /** Whether this build has a sync server to talk to at all. */
  syncAvailable: boolean;
  /** One sync: pull what is newer, then push what is unsent. */
  syncNow: (passphrase: string) => Promise<OpResult>;
  syncing: boolean;
  syncError: string;

  /** Blurs every figure on screen, for when someone is looking over your shoulder. */
  hidden: boolean;
  toggleHidden: () => void;
  /** Keep the figures hidden as a deliberate choice, so turning the phone over
      no longer undoes it. The "Keep them hidden" button on the flip sheet. */
  keepHidden: () => void;
  /** Un-blur, for the sheet that explains a flip. Separate from `toggleHidden`
      because that one is a switch: the sheet says "show them again", and a
      switch that flipped them back on would be a different sentence. */
  showFigures: () => void;
  /** Set when a flip hid the figures, so the explanation sheet opens. */
  /** Why the flip sheet is up: the phone was just turned face down and the
      figures are hidden, or it was turned back over and they are showing again.
      `false` when no sheet is due. */
  /** Whether the sheet explaining a flip is up. Face-down raises it; turning
      the phone back over shows the figures and takes the sheet away with them. */
  flipNotice: boolean;
  /** True when flip-to-hide is on but the device reports no motion sensor, so
      Settings can say why a flip does nothing. */
  flipSensorMissing: boolean;
  dismissFlipNotice: () => void;
  settings: Settings;
  /** Record one thing the user did, if they have agreed to anonymous usage.
      Silent otherwise; see `logic/analytics.ts` for the allow-list. */
  track: (name: string, props?: AnalyticsProps) => void;
  /** Turn anonymous usage and crash reports on or off. The switch is an
      opt-out; the SDK stops capturing when it is off. */
  setAnalyticsConsent: (on: boolean) => void;
  /** The crash switch, which is not the usage switch. */
  setCrashConsent: (on: boolean) => void;
  setSetting: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  /** Several settings at once, in one render. */
  setSettings: (patch: Partial<Settings>) => void;
  /** Whether an app PIN has been created. Derived, so a screen never has to
      parse the verifier to know whether to offer "change" or "create". */
  pinSet: boolean;

  /** Whether this build can raise a system notification at all. */
  canNotify: boolean;
  /** The current permission, without asking. */
  notifyPermission: Permission;
  /** Ask the user to allow notifications, from the switch they just flipped.
      Returns the permission afterwards. */
  askNotifyPermission: () => Promise<Permission>;
  /** Re-read the permission — after returning from the OS settings, where the
      user may have changed it without the app being asked. */
  refreshNotifyPermission: () => Promise<Permission>;
  /** Fire one reminder five seconds out, through the same scheduled queue a real
      reminder uses. False when the platform has no scheduler or the user said
      no. Settings offers it so the queue can be counted by hand. */
  sendTestReminder: () => Promise<boolean>;

  ratesAge: string;
  ratesAreStale: boolean;
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ children, store }: { children: React.ReactNode; store: KeyValueStore }) {
  // Required, not optional: the store is the secure one, handed down from
  // `SecurityProvider` so every write goes through the seam that holds the data
  // key. A `?? defaultStore()` fallback here would open a second, unsealed
  // backend, so there is deliberately no fallback to reach for.
  const kv = store;

  // Before anything can fail, so a failure during load is recorded too. A second
  // render is a no-op (see the function's note).
  attachDiagnosticsStore(kv);

  // The user's primary currency, read before the data so a legacy blob with a
  // wallet missing its currency is migrated onto the currency they actually use.
  const initialPrimary = readChoice(kv, K.primary, DEFAULT_ACTIVE, 'GBP');

  // Load the dataset once, seeding the store on a first run. `seeded` says the
  // store was empty, so a screen can tell "the demo you have not touched" from
  // "data you have entered".
  const initial = useMemo(() => loadData(kv, initialPrimary), [kv, initialPrimary]);
  const [loaded, setLoaded] = useState<LoadedData>(initial.data);
  const [seeded, setSeeded] = useState(initial.seeded);
  // True when a stored ledger existed but could not be read, so the seed is
  // standing in for data the user had. The banner says so rather than pretending
  // the sample is what they left behind.
  const [lostData, setLostData] = useState(initial.lost);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [rates, setRates] = useState<Rates>(() => seedRates());
  const [loadingRates, setLoadingRates] = useState(true);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [nonce, setNonce] = useState(0);

  // The latest rates, readable from the refresh timer below without making the
  // interval depend on `rates` (which would tear it down and rebuild it on every
  // fetch).
  const ratesRef = useRef<Rates>(rates);
  ratesRef.current = rates;

  const [primaryCurrency, setPrimary] = useState<CurrencyCode>(initialPrimary);
  // Estimates follow the primary currency. The old `allfold.display` key is
  // simply no longer read, so an existing install keeps its primary and its
  // estimate follows it from now on.
  const displayCurrency = primaryCurrency;
  const [activeCurrencies, setActive] = useState<CurrencyCode[]>(() => {
    const raw = kv.get(K.active);
    if (!raw) return DEFAULT_ACTIVE;
    const parsed = raw.split(',').filter(isKnownCurrency);
    // Never leave the app with no ledger at all: an empty list is not a state
    // the screens can render, so fall back rather than show a blank app.
    return parsed.length ? parsed : DEFAULT_ACTIVE;
  });
  const [hidden, setHidden] = useState(false);
  const [flipNotice, setFlipNotice] = useState(false);
  // Read inside the sensor callback, which is created once per setting change.
  /* Whether the flip is what hid the figures. Turning the phone back over
     restores only a hide the flip made, so a deliberate hide (the eye, or
     "Keep them hidden") is not undone by picking the phone up — and flipping
     again later still works. Without it the flip worked exactly once: after a
     manual hide, every later flip found the figures already hidden and did
     nothing. */
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  const hiddenByFlipRef = useRef(false);
  /* The sensor module or the hardware itself can be missing — a build without
     expo-sensors, a tablet with no accelerometer. Saying so is the difference
     between "this phone has no motion sensor" and "the setting does nothing",
     and the second is what a silent failure reads as. */
  const [flipSensorMissing, setFlipSensorMissing] = useState(false);

  const [onboarded, setOnboarded] = useState(() => readBool(kv, K.onboarded, false));
  const [demoDismissed, setDemoDismissed] = useState(() => readBool(kv, K.demoDismissed, false));
  const [firstEntryDismissed, setFirstEntryDismissed] = useState(() =>
    readBool(kv, K.firstEntryDismissed, false),
  );
  const [signInNudgeDismissed, setSignInNudgeDismissed] = useState(() =>
    readBool(kv, K.signInNudgeDismissed, false),
  );
  const [pendingPush, setPendingPush] = useState<'import' | null>(null);
  const [accountEmail, setAccountEmail] = useState('');
  const [accountName, setAccountName] = useState('');
  const [backedUpAt, setBackedUpAt] = useState(() => kv.get(K.backedUpAt) ?? '');
  const [backupFrequency, setBackupFrequencyState] = useState<BackupFrequency>(() =>
    parseBackupFrequency(kv.get(K.backupFrequency)),
  );
  /* The passphrase the last backup was sealed with, so an automatic one can be
     sealed the same way. It lives in the same store as the ledger — which is
     sealed by the device key — rather than in the clear: a passphrase that
     protects the cloud copy must not be the one thing stored unprotected. */
  const [backupPassphrase, setBackupPassphrase] = useState(() => kv.get(K.backupPassphrase) ?? '');
  const [syncState, setSyncState] = useState<SyncState>(() =>
    parseSyncState(readJson<unknown>(kv, K.syncState, null)),
  );
  /* The sync passphrase, kept the same way and for the same reason as the backup
     one: an automatic sync on open cannot ask, and the store it sits in is sealed
     by the device key. */
  const [syncPassphrase, setSyncPassphrase] = useState(() => kv.get(K.syncPassphrase) ?? '');
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState('');

  const [settings, setSettings] = useState<Settings>(() => {
    // The old key held the old default (1 minute), which was never a choice the
    // user made — so it is dropped rather than migrated, and the app starts
    // unlocked until they pick a period themselves.
    if (kv.get(OLD_AUTO_LOCK_KEY) !== null) kv.remove(OLD_AUTO_LOCK_KEY);
    return {
    shortNumbers: readBool(kv, K.shortNumbers, false),
    language: kv.get(K.language) ?? 'en',
    flipHide: readBool(kv, K.flipHide, true),
    autoLock: readAutoLockChoice(kv.get(K.autoLock)),
    unlock: kv.get(K.unlock) ?? 'biometric',
    pin: kv.get(K.pin) ?? '',
    // Unset until the user gives a rate: nothing is assumed on their behalf.
    fxFeeRate: readNumber(kv, K.fxFeeRate, 0),
    notifyBudget: readBool(kv, K.notifyBudget, true),
    notifyPlanned: readBool(kv, K.notifyPlanned, true),
    notifyGoals: readBool(kv, K.notifyGoals, true),
    notifyLead: readChoice(kv, K.notifyLead, LEAD_TIMES, '1 day before'),
    issuerName: kv.get(K.issuerName) ?? '',
    analytics: readBool(kv, K.analytics, true),
    crashReports: readBool(kv, K.crashReports, true),
    };
  });

  // money.ts formats in fifty places that have no access to this context, so
  // the display preference is pushed to it rather than pulled from it.
  //
  // Done during render, not in an effect. An effect runs after the first paint,
  // so the screen that finished onboarding painted once with the *previous*
  // value: choosing "Short" on the last onboarding page left the Wallets hero
  // reading "£31,435.95" until an unrelated re-render picked the setting up.
  // Setting it here is idempotent, so a re-render costs nothing.
  setDefaultShortNumbers(settings.shortNumbers);
  // Text built in logic (a type name, a notice, the wipe warning) reads the
  // chosen language through this, the way figures read "Short numbers".
  setAmbientLanguage(settings.language);

  // The platform's rate cache: Cache Storage on web (shared with the service
  // worker), SQLite on a device. Either way a rate fetched in a previous session
  // is waiting on the next open.
  const cache = useMemo(() => ratesCache(), []);

  // Pull-to-refresh waits for the effects below to settle, so it needs a way to
  // hear "that fetch finished". A ref holds the pending resolver; the effect's
  // `.finally` (and each early return) calls it and clears it.
  const ratesSettled = useRef<(() => void) | null>(null);

  // Who is signed in, read once. The tokens live in the keystore (or the web's
  // localStorage), not in the dataset, so a wipe of the ledger does not sign the
  // user out and a sign-out does not touch their money.
  useEffect(() => {
    let cancelled = false;
    void readTokens().then((t) => {
      if (cancelled || !t) return;
      setAccountEmail(t.email ?? 'signed in');
      setAccountName(t.name ?? '');
      /* A token minted before sign-in asked for `profile` carries no name, so
         ask Google for it once rather than leaving the card with the address. */
      if (!t.name) {
        void refreshProfileName().then((name) => {
          if (!cancelled && name) setAccountName(name);
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadingRates(true);
    loadRates(cache, undefined, undefined, (e: unknown) => logDiagnostic('rates', technicalDetail(e)))
      .then((r) => {
        if (cancelled) return;
        // Keep the old object when the table is unchanged, so a poll that moved
        // no figure re-renders nothing (the same rule the quotes poll follows).
        setRates((prev) => (prev && sameRates(prev, r) ? prev : r));
        setRatesError(r.source === 'seed' ? 'Could not reach the rate service.' : null);
      })
      .catch((e: unknown) => {
        logDiagnostic('rates', technicalDetail(e));
        if (!cancelled) setRatesError(e instanceof Error ? e.message : 'Rates could not be updated.');
      })
      .finally(() => {
        if (cancelled) return;
        setLoadingRates(false);
        ratesSettled.current?.();
        ratesSettled.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [cache, nonce]);

  /* Refresh the rates on a schedule, rather than only on launch or a pull.

     The feed is intraday, so the timer ticks at the TTL — re-poll no more often
     than a rate is allowed to be considered current — and skips a tick whose
     cached rate is still fresh, because asking again for a figure that cannot
     have moved spends the proxy's free requests for nothing.

     A timer alone is not enough. A phone that was asleep for hours comes back
     with an interval that either fired in the background or was suspended, so
     the rate is refreshed on returning to the foreground too — that is the
     moment the user is looking at it. The timer only ticks while the app is
     foregrounded, so a backgrounded app does not poll for figures nobody sees. */
  useEffect(() => {
    const id = setInterval(() => {
      if (!isStale(ratesRef.current)) return;
      setNonce((n) => n + 1);
    }, RATES_TTL_MS);

    const onVisible = () => setNonce((n) => n + 1);
    const sub = NativeAppState.addEventListener('change', (next) => {
      if (next === 'active') onVisible();
    });
    const onWebVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') onVisible();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onWebVisible);

    return () => {
      clearInterval(id);
      sub.remove();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onWebVisible);
    };
  }, []);

  /* Live instrument quotes. Opt-in, because the feed is keyed and it sends the
     symbols held to a third party — neither is something to do behind the
     user's back. With the feed off, or no key, `quotes` stays null and every
     figure falls back to the price stored on the holding. */
  const [quotes, setQuotes] = useState<Quotes | null>(null);

  /* What the app saw each holding worth, one row per day. Written from `data`
     below, so it carries today's quotes when the feed is on and the stored
     price when it is not — either way it is what the position was worth when
     the user last looked, which is the whole point of recording it. */
  const [snapshots, setSnapshots] = useState<Snapshot[]>(() =>
    parseSnapshots(readJson(kv, SNAPSHOTS_KEY, [])),
  );
  const [history, setHistory] = useState<Record<string, DailyClose[]> | null>(null);
  const [historyAll, setHistoryAll] = useState<Record<string, DailyClose[]> | null>(null);
  const [intraday, setIntraday] = useState<Record<string, DailyClose[]> | null>(null);
  const [week, setWeek] = useState<Record<string, DailyClose[]> | null>(null);
  const [month, setMonth] = useState<Record<string, DailyClose[]> | null>(null);
  const [quarter, setQuarter] = useState<Record<string, DailyClose[]> | null>(null);
  /** Daily closes live in their own key: they are a cache of the feed, not part
      of the ledger, and a stale copy costs one refetch rather than a restore. */
  const HISTORY_KEY = 'allfold.quotes.history';
  const HISTORY_TTL_MS = 6 * 60 * 60 * 1000;
  const INTRADAY_KEY = 'allfold.quotes.intraday';
  const INTRADAY_TTL_MS = 5 * 60 * 1000;
  const WEEK_KEY = 'allfold.quotes.week';
  const WEEK_TTL_MS = 30 * 60 * 1000;
  const MONTH_KEY = 'allfold.quotes.month';
  const MONTH_TTL_MS = 60 * 60 * 1000;
  const QUARTER_KEY = 'allfold.quotes.quarter';
  const QUARTER_TTL_MS = 2 * 60 * 60 * 1000;
  /* All-time weekly closes. A week's close changes once a week, so the copy is
     kept for half a day; it is only asked for when the MAX window is opened. */
  const ALL_KEY = 'allfold.quotes.historyAll';
  const ALL_TTL_MS = 12 * 60 * 60 * 1000;
  const [loadingQuotes, setLoadingQuotes] = useState(false);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [quoteNonce, setQuoteNonce] = useState(0);

  // Upcoming dividends, fetched alongside the quotes from the same keyed feed.
  // Null when the feed is off or has not answered; a symbol with no dividend is
  // simply absent from the bag, which is a valid answer rather than an error.
  const [dividends, setDividends] = useState<Dividends | null>(null);

  // The quotes half of pull-to-refresh; see `ratesSettled`.
  const quotesSettled = useRef<(() => void) | null>(null);

  // The dividends half of pull-to-refresh; see `ratesSettled`.
  const dividendsSettled = useRef<(() => void) | null>(null);

  // The latest batch, readable from the timer below without making it depend on
  // `quotes` (which would tear down and rebuild the interval on every fetch).
  const quotesRef = useRef<Quotes | null>(null);
  quotesRef.current = quotes;

  /* The poller's own state. A second's cadence is only honest if a slow request
     cannot stack up behind it and a refusing feed cannot be hammered, so the
     timer reads these instead of firing blind: `quotesBusy` is one request in
     flight, `quotesFailed` counts consecutive failures (a 429 costs a minute,
     not the day's quota) and `quotesAskedAt` is when the last one started. */
  const quotesBusy = useRef(false);
  const quotesFailed = useRef(0);
  const quotesAskedAt = useRef(0);

  // Price tracking is always on; the only thing that can hold it back is having
  // no feed at all. The proxy is the app's own, not a setting, so the feed is
  // usable without the user being asked for anything.
  const quotesEnabled = feedConfigured({ proxy: DEFAULT_MARKET_PROXY });

  // The symbols to price. Read from the dataset at fetch time rather than
  // captured, so adding a holding refreshes with the new symbol.
  const heldTargets = loaded.holdings.map((h) => ({
    symbol: h.symbol,
    exchange: h.exchange,
    currency: h.currency,
  }));
  // The exchange is part of the key: the same ticker on another venue is another
  // instrument (VOD on the LSE, Vodacom on the JSE), so it must re-fetch.
  const symbolKey = [...new Set(loaded.holdings.map((h) => `${h.symbol}:${h.exchange ?? ''}`))]
    .sort()
    .join(',');
  // Dividends come from the keyed feed alone — Yahoo's chart body carries no
  // dividend calendar — so they keep the plain ticker list and the key.
  const heldSymbols = [...new Set(loaded.holdings.map((h) => h.symbol))].sort();
  const dividendsEnabled = feedConfigured({ proxy: DEFAULT_MARKET_PROXY });

  // Each symbol's instrument currency, so a dividend is tagged in the currency
  // it is actually quoted in rather than a guess. A separate key from
  // `symbolKey` so a currency change (rare, but possible) still re-fetches.
  const heldCurrencies: Record<string, CurrencyCode> = {};
  for (const h of loaded.holdings) heldCurrencies[h.symbol] = h.currency;
  const currencyKey = loaded.holdings.map((h) => `${h.symbol}:${h.currency}`).sort().join(',');

  useEffect(() => {
    if (!quotesEnabled) {
      // Turning the feed off clears the quotes rather than leaving the last
      // batch on screen looking live.
      setQuotes(null);
      setQuotesError(null);
      setLoadingQuotes(false);
      quotesSettled.current?.();
      quotesSettled.current = null;
      return;
    }
    if (heldTargets.length === 0) {
      setQuotes(null);
      quotesSettled.current?.();
      quotesSettled.current = null;
      return;
    }
    let cancelled = false;
    // A background poll must not light the loading state: with a second's
    // cadence that alone re-rendered every screen once a second while nothing
    // was loading at all. It is a first-load flag, not a poll flag.
    const first = quotesRef.current === null;
    if (first) setLoadingQuotes(true);
    quotesBusy.current = true;
    quotesAskedAt.current = Date.now();
    fetchMarketQuotes(
      heldTargets,
      { proxy: DEFAULT_MARKET_PROXY },
      undefined,
      undefined,
      (s: string, e: unknown) => logDiagnostic('quotes', `${s}: ${technicalDetail(e)}`),
    )
      .then((q) => {
        quotesFailed.current = 0;
        if (cancelled) return;
        // Same figures as the batch on screen: keep the object we have, so the
        // dataset does not change identity and nothing re-renders.
        if (!sameQuotes(quotesRef.current, q)) {
          quotesRef.current = q;
          setQuotes(q);
        }
        setQuotesError(null);
      })
      .catch((e: unknown) => {
        quotesFailed.current += 1;
        logDiagnostic('quotes', technicalDetail(e));
        if (cancelled) return;
        // Keep the previous batch: an old price beats no price, and its age is
        // carried with it so the UI can say so.
        setQuotesError(e instanceof Error ? e.message : 'Prices could not be updated.');
      })
      .finally(() => {
        quotesBusy.current = false;
        if (!cancelled && first) setLoadingQuotes(false);
        quotesSettled.current?.();
        quotesSettled.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [quotesEnabled, symbolKey, quoteNonce]);

  /* The chart's own data: a year of daily closes, and the finer spans fetched
     only when a window asks for one — today at five-minute bars, the week at
     half-hour, the month and quarter at hourly. Each is cached under its own key
     with its own TTL, because a close is final once the exchange has printed it
     and a five-minute bar is stale in five. Device only: Yahoo sends no CORS
     header, so a browser cannot read any of it and would only log failures. */
  const spanAsked = useRef(new Set<string>());
  const loadSpan = useCallback(
    (
      range: string,
      key: string,
      ttl: number,
      span: HistorySpan,
      apply: (bySymbol: Record<string, DailyClose[]>) => void,
    ) => {
      const cached = readJson<{ at: number; bySymbol: Record<string, DailyClose[]> }>(kv, key, {
        at: 0,
        bySymbol: {},
      });
      /* A stale copy is applied *and* refreshed rather than ignored. A close is
         final once the exchange has printed it, so the stale bars are still
         true; the refresh only fills the days since. Ignoring it meant a chip
         tap that needed no new data still waited on a dozen requests before the
         chart moved — the "it lags for a while" the long windows were reported
         with. */
      const haveCached = Object.keys(cached.bySymbol).length > 0;
      if (haveCached) apply(cached.bySymbol);
      if (haveCached && Date.now() - cached.at < ttl) return;
      fetchHistory(heldTargets, span, undefined, (sym: string, e: unknown) =>
        logDiagnostic('history', `${sym}: ${technicalDetail(e)}`),
      )
        .then((bySymbol) => {
          if (Object.keys(bySymbol).length === 0) {
            // Nothing came back: let the next visit to this window try again
            // rather than pinning it to the fallback for the rest of the session.
            spanAsked.current.delete(range);
            return;
          }
          apply(bySymbol);
          writeJson(kv, key, { at: Date.now(), bySymbol });
        })
        .catch((e: unknown) => {
          spanAsked.current.delete(range);
          logDiagnostic('history', technicalDetail(e));
        });
    },
    // `heldTargets` is rebuilt every render; the symbol set is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [kv, symbolKey],
  );

  const loadHistorySpan = useCallback(
    (range: string) => {
      if (!quotesEnabled || heldTargets.length === 0 || Platform.OS === 'web') return;
      if (spanAsked.current.has(range)) return;
      spanAsked.current.add(range);
      if (range === '1D') loadSpan(range, INTRADAY_KEY, INTRADAY_TTL_MS, INTRADAY_SPAN, setIntraday);
      else if (range === '1W') loadSpan(range, WEEK_KEY, WEEK_TTL_MS, WEEK_SPAN, setWeek);
      else if (range === '1M') loadSpan(range, MONTH_KEY, MONTH_TTL_MS, MONTH_SPAN, setMonth);
      else if (range === '3M') loadSpan(range, QUARTER_KEY, QUARTER_TTL_MS, QUARTER_SPAN, setQuarter);
      /* All time is its own series, not the daily one: a year of closes draws
         the same line for MAX as for 1Y, which is what made the two chips look
         like they did nothing. */
      else if (range === 'MAX') loadSpan(range, ALL_KEY, ALL_TTL_MS, ALL_SPAN, setHistoryAll);
      else loadSpan(range, HISTORY_KEY, HISTORY_TTL_MS, DAILY_SPAN, setHistory);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadSpan, quotesEnabled, symbolKey],
  );

  useEffect(() => {
    if (!quotesEnabled || heldTargets.length === 0 || Platform.OS === 'web') {
      setHistory(null);
      setHistoryAll(null);
      setIntraday(null);
      setWeek(null);
      setMonth(null);
      setQuarter(null);
      spanAsked.current.clear();
      return;
    }
    // The symbol set has changed (a holding was added or removed), so every
    // window is asked for again: the cached bars apply at once and the fetch
    // only fills in the symbols the last sweep did not know about.
    spanAsked.current.clear();
    // The daily series is the one every window falls back to, so it is the one
    // fetched at launch. All time is fetched when its chip is first tapped.
    loadSpan('daily', HISTORY_KEY, HISTORY_TTL_MS, DAILY_SPAN, setHistory);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quotesEnabled, symbolKey]);

  /* Upcoming dividends, from the same feed and proxy as the quotes. One request
     for the portfolio, and a symbol with no dividend is a valid answer — an
     empty bag, not an error. A failed fetch keeps the previous bag rather than
     blanking the card. */
  useEffect(() => {
    if (!dividendsEnabled) {
      setDividends(null);
      dividendsSettled.current?.();
      dividendsSettled.current = null;
      return;
    }
    const symbols = heldSymbols;
    if (symbols.length === 0) {
      setDividends(null);
      dividendsSettled.current?.();
      dividendsSettled.current = null;
      return;
    }
    let cancelled = false;
    fetchDividendsFor(
      symbols,
      heldCurrencies,
      DEFAULT_MARKET_PROXY,
      undefined,
      undefined,
      (s: string, e: unknown) => logDiagnostic('dividends', `${s}: ${technicalDetail(e)}`),
    )
      .then((d) => {
        if (!cancelled) setDividends(d);
      })
      .catch((e: unknown) => {
        // Keep the previous bag: an older ex-date beats a card that blinks out,
        // and there is no error surface for dividends to report into. The log is
        // the only place this is recorded, which is why it is recorded at all.
        logDiagnostic('dividends', technicalDetail(e));
      })
      .finally(() => {
        if (!cancelled) dividendsSettled.current?.();
        dividendsSettled.current = null;
      });
    return () => {
      cancelled = true;
    };
  }, [quotesEnabled, symbolKey, currencyKey, quoteNonce]);

  /* Track the market while the app is open, rather than only when the user
     presses Refresh.

     Two triggers, because either alone leaves a stale figure on screen:

     - A timer at the quote TTL. True streaming is not free, so this is the
       cheapest honest thing: re-poll no more often than a quote is allowed to
       be considered current, which is what "tracks the movement" means for a
       personal portfolio rather than a trading desk.
     - A refresh on returning to the foreground. A phone that was locked for an
       hour has a timer that either fired in the background (wasted requests) or
       was suspended; either way the screen it comes back to must not show an
       hour-old price as current. Coming back is the moment the user is looking.

     The timer only ticks while the app is foregrounded, so a backgrounded app
     does not spend a rate-limited free tier's quota on figures nobody sees. */
  useEffect(() => {
    if (!quotesEnabled) return;

    const id = setInterval(() => {
      // One request at a time: at a second's cadence a slow answer would
      // otherwise stack a queue of them behind it.
      if (quotesBusy.current) return;
      // A feed that is refusing is not a feed to hammer. Each consecutive
      // failure buys a longer pause, so a rate limit costs a minute rather than
      // a day's request budget.
      const pause = [0, 5_000, 15_000, 60_000][Math.min(quotesFailed.current, 3)];
      if (pause && Date.now() - quotesAskedAt.current < pause) return;
      // Skip a poll that would return the same batch: the feed is rate-limited
      // and a figure younger than the TTL is still current. The TTL is the
      // batch's own — a second for Yahoo, five minutes for the delayed feed.
      if (!wantsRefresh(quotesRef.current)) return;
      setQuoteNonce((n) => n + 1);
    }, QUOTES_POLL_MS);

    // On web, `visibilitychange` is the foreground signal; on native,
    // React Native's own AppState. Both call the same thing.
    const onVisible = () => setQuoteNonce((n) => n + 1);
    const sub = NativeAppState.addEventListener('change', (next) => {
      if (next === 'active') onVisible();
    });
    const onWebVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') onVisible();
    };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onWebVisible);

    return () => {
      clearInterval(id);
      sub.remove();
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onWebVisible);
    };
  }, [quotesEnabled]);

  const data = useMemo(
    // The current day, read here and nowhere else, so every screen agrees on what
    // "today" is. Without it the app would fall back to the demo's fixed date and
    // never advance, so a fund added today would accrue on paper and post nothing.
    () => withContext(loaded, displayCurrency, rates, new Date(), quotes),
    [loaded, displayCurrency, rates, quotes],
  );

  /* Record today's row. A write only when a figure actually moved —
     `withSnapshot` hands back the same array otherwise, so a re-render, a rate
     refresh or an unchanged quote poll cost nothing. With the feed on that is
     one small write per poll, which is the price of the day holding the *last*
     sighting rather than the first: the value at 9am is not the day's close. */
  const snapshotsRef = useRef(snapshots);
  snapshotsRef.current = snapshots;
  useEffect(() => {
    const held = countedHoldings(data);
    if (held.length === 0) return;
    const values: Record<string, number> = {};
    const costs: Record<string, number> = {};
    for (const h of held) {
      values[h.id] = holdingValue(h, holdingPrice(data, h).price);
      costs[h.id] = holdingCost(h);
    }
    const next = withSnapshot(snapshotsRef.current, ymd(data.today), values, costs);
    if (next === snapshotsRef.current) return;
    snapshotsRef.current = next;
    writeJson(kv, SNAPSHOTS_KEY, next);
    setSnapshots(next);
  }, [data, kv]);


  // Notifications. The rules are pure (logic/notify.ts); this is the browser
  // side that shows them and remembers what has gone out.
  const [notifyPermission, setNotifyPermission] = useState<Permission>(() => notificationPermission());

  /* Keep the permission honest.

     The first read happens before anyone has been asked, so it says `default` —
     and on a phone that is exactly what Android shows in its own app screen
     ("notifications blocked") until the app requests them. Two things follow:

     - **Read it again** on mount and on every return to the foreground. The user
       can grant or revoke from Android's settings while the app is in the
       background, and nothing else would notice.
     - **Ask once, on the first run that has a ledger**, rather than only when a
       switch is flipped. The switches default to on, so before this there was no
       moment at which the OS was ever asked: the app shipped with notifications
       permanently blocked and no way to unblock them from inside it. */
  /* Reports are queued while offline and sent when the app is next in front of
     the user. Best-effort by design: a failed send costs the report. */
  /* During render, not in an effect: a child's effect runs before its parent's,
     so the first screen's view would be reported before the client existed and
     be dropped. `initAnalytics` is idempotent. */
  initAnalytics(settings.analytics, settings.crashReports);

  useEffect(() => {
    trackEvent('app_opened', contextProps());
    flushAnalytics();
    const sub = NativeAppState.addEventListener('change', (next) => {
      if (next === 'active') flushAnalytics();
    });
    return () => sub.remove();
  }, [kv, settings.analytics, settings.crashReports]);

  useEffect(() => {
    void refreshPermission().then(setNotifyPermission);
    const sub = NativeAppState.addEventListener('change', (next) => {
      if (next === 'active') void refreshPermission().then(setNotifyPermission);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!canNotify() || seeded) return;
    if (readBool(kv, 'allfold.notifyAsked', false)) return;
    if (!settings.notifyBudget && !settings.notifyPlanned && !settings.notifyGoals) return;
    kv.set('allfold.notifyAsked', '1');
    void requestNotificationPermission().then(setNotifyPermission);
  }, [seeded, kv, settings.notifyBudget, settings.notifyPlanned, settings.notifyGoals]);

  // Raise any notice that is due, once per state change. Runs on every dataset
  // change rather than on a timer: the app has no background process, so a
  // notice is only ever raised while it is open — the honest limit of a PWA
  // with no server. `deliver` records each notice's key, so reopening the app
  // does not repeat what has already been shown.
  useEffect(() => {
    const dividendInputs: DividendNotifyInput[] = data.holdings.map((h) => {
      const dividend = nextDividend(dividends?.bySymbol[h.symbol] ?? [], ymd(data.today));
      return {
        holdingId: h.id,
        name: h.name,
        dividend,
        reminder: h.dividendReminder,
        // The same share-count payout the holding card shows, so the notice
        // states what the user actually receives rather than only per share.
        payout: dividend
          ? { amount: payoutFor(dividend, h.qty, h.currency, data.rates), currency: h.currency }
          : undefined,
      };
    });
    const anyDividend = dividendInputs.some((i) => i.reminder);
    if (!settings.notifyBudget && !settings.notifyPlanned && !settings.notifyGoals && !anyDividend) {
      return;
    }
    const notices = noticesFor(
      data,
      {
        budgetAlerts: settings.notifyBudget,
        plannedAlerts: settings.notifyPlanned,
        goalAlerts: settings.notifyGoals,
        leadTime: settings.notifyLead,
      },
      new Date(),
      dividendInputs,
    );
    // A reminder for a day already past stays silent on a later launch: after
    // days closed, the app must not post the whole backlog at once. Its key is
    // remembered without showing, so the rule holds on every later open. Today's
    // and still-current notices go through `deliver` as before.
    const { live, stale } = splitStale(notices, ymd(new Date()));
    if (stale.length) remember(stale.map((n) => n.key), kv);
    // The system notification is the one channel: a notice that has already been
    // raised is remembered by `deliver`, so it is announced once per state
    // change and not again on every open. There is no in-app sheet — the OS
    // notification is where the user acts on it, and a second copy inside the
    // app was a reminder of a reminder.
    if (canNotify()) {
      deliver(live, kv);
      // And the ones that are not due yet, handed to the OS so they arrive with
      // the app closed. On the web this is a no-op — a browser has no scheduler.
      void syncScheduled(
        scheduledFor(
          data,
          {
            budgetAlerts: settings.notifyBudget,
            plannedAlerts: settings.notifyPlanned,
            goalAlerts: settings.notifyGoals,
            leadTime: settings.notifyLead,
          },
          new Date(),
          dividendInputs,
        ),
        kv,
      );
    }
  }, [data, dividends, settings.notifyBudget, settings.notifyPlanned, settings.notifyGoals, settings.notifyLead, kv]);

  /* Flip to hide. The sensor is the platform's (a browser's motion event, a
     device's accelerometer); this decides what to do with it. Only a flip that
     actually hid something raises the explanation — turning the phone over while
     the figures are already hidden has nothing to explain. */
  useEffect(() => {
    if (!settings.flipHide) return;
    return watchFlip({
      onUnavailable: () => setFlipSensorMissing(true),
      /* Both directions act unconditionally. They used to check what they
         thought the state was (`hiddenRef`, `hiddenByFlipRef`), and every one of
         those checks was a way to end up stuck: already hidden, so the flip did
         nothing; or the flip's ownership cleared by a sheet button, so turning
         the phone back over never showed the figures again. A flip is a direct
         instruction from the user's hands — face down hides, face up shows —
         and the cost of obeying it when it was not needed is nothing. */
      /* One gesture, one toggle. Each time the phone arrives face down the
         figures flip: hidden, shown, hidden. Turning the phone over does
         nothing by itself — it is what lets the next flip be seen — so the
         gesture the user repeats is the same one every time, and a flip can
         never leave the state and the gesture disagreeing. */
      onFaceDown: () => {
        const next = !hiddenRef.current;
        hiddenRef.current = next;
        hiddenByFlipRef.current = next;
        setHidden(next);
        setFlipNotice(next);
      },
    });
  }, [settings.flipHide]);

  /* Every dataset change goes through here: run the pure mutation against the
     current data, persist it, and adopt it only if it was written. A refusal —
     from the mutation or from storage — leaves the dataset exactly as it was, so
     a screen can show the reason without the state having half-moved. The
     persist-and-report rule itself lives in `applySave` (logic/store.ts) so it is
     unit-tested; this wrapper adds only the React state updates. */
  /* A restored ledger replaces the dataset outright — unlike a mutation it is
     not a merge. Extracted from the store object because the Drive restore needs
     it too, and an object literal cannot call its own later key. Returns false
     when the write was refused, so a screen can say the restore did not land. */
  const restoreLedger = (data: LoadedData): boolean => {
    // Persist first, then adopt: a store that rejects the write must not leave
    // the screen showing a ledger that is not saved anywhere. `saveData`
    // returns false rather than throwing, so a failed restore leaves the
    // dataset exactly as it was.
    if (!saveData(kv, data)) return false;
    setLoaded(data);
    setLostData(false);
    // A restored ledger is the user's own data, whatever the sample banner said
    // before; the sample is no longer on screen.
    setSeeded(false);
    setDemoDismissed(true);
    kv.set(K.demoDismissed, '1');
    return true;
  };

  const apply = (op: (d: LoadedData) => Result): Result => {
    const result = applySave(kv, loaded, op);
    if (result.ok) {
      setLoaded(result.data);
      // A local change is unsent work the moment it lands. Recorded here rather
      // than in each mutation, so no screen can save without marking it.
      if (syncState.enabled && !syncState.dirty) {
        const next = markDirty(syncState);
        setSyncState(next);
        writeJson(kv, K.syncState, next);
      }
      // The seed is no longer what is on screen the moment the user changes
      // anything, so stop calling it untouched data.
      setSeeded(false);
      // A change that saved clears a previous save failure — the store is
      // evidently writable again.
      setSaveError(null);
    } else if (result.storage) {
      // The change was valid but could not be written. Raise it centrally: the
      // screens that ignore the return value (the add sheet among them) would
      // otherwise swallow it, and a lost change must never look like a saved one.
      setSaveError(result.error);
    }
    return result;
  };

  // Post any interest that has fallen due on a fixed-term holding. Runs whenever
  // the dataset changes, which includes opening the app, so a deposit left alone
  // for months catches up the moment it is looked at. The posting is keyed per
  // date, so it is idempotent and this cannot double-pay; the ref stops it
  // reprocessing a dataset it has already been over, so it settles in one pass.
  const interestSeen = useRef<LoadedData | null>(null);
  useEffect(() => {
    // The sample does not accrue. Posting into it would be a write on launch, and
    // a write drops the demo stamp (`saveData` rewrites the blob from `toStored`,
    // which carries none) — so the sample would stop being refreshable and the
    // "Sample data" banner would clear itself without the user touching anything.
    // Opening the app is not a write; the first real edit is.
    if (seeded) return;
    if (interestSeen.current === loaded) return;
    interestSeen.current = loaded;
    // The same "today" the screens read, so a posting lands on the day the
    // holding screen's accrual has already reached rather than a day ahead of it.
    const asOf = ymd(data.today);
    // A fund entered without a start date begins accruing at the start of the
    // current year, which is a sane, visible date rather than none.
    const fallbackStart = `${data.today.getFullYear()}-01-01`;
    let next = loaded;
    for (const h of loaded.holdings) {
      const r = postDueInterestOp(next, h.id, asOf, fallbackStart);
      if (r.ok && r.data !== next) next = r.data;
    }
    if (next !== loaded) {
      saveData(kv, next);
      setLoaded(next);
      setSeeded(false);
    }
  }, [loaded, kv, data.today, seeded]);

  // Every setter writes through to the store. Kept as small named functions
  // rather than a generic persist(), so the key each value uses is visible at
  // the point the value changes.
  const setPrimaryCurrency = (c: CurrencyCode) => {
    if (!isKnownCurrency(c)) return;
    setPrimary(c);
    kv.set(K.primary, c);
    // A primary currency that has no ledger would make the Wallets hero empty,
    // so choosing one also makes sure it is active.
    setActive((prev) => {
      if (prev.includes(c)) return prev;
      const next = [...prev, c];
      kv.set(K.active, next.join(','));
      return next;
    });
  };

  /** Make sure a currency is one of the user's ledgers. Rejects a code the app
      cannot label, rather than storing an amount it can never convert or name. */
  const ensureCurrency = (c: CurrencyCode) => {
    if (!isKnownCurrency(c)) return;
    setActive((prev) => {
      if (prev.includes(c)) return prev;
      const next = [...prev, c];
      kv.set(K.active, next.join(','));
      return next;
    });
  };

  /** One toast at a time, replaced by the next, gone after it has been read. */
  const showToast = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), TOAST_MS);
  };

  /* One state update and one write per setting. A caller that changes two at
     once — saving a PIN also turns the lock to it — pays for one render instead
     of two, and every consumer of the store re-renders on a settings change. */
  const writeSettings = useCallback(
    (patch: Partial<Settings>) => {
      // Removing the last way in turns auto-lock off: with no PIN and no
      // biometrics the app cannot lock at all, and a period the app cannot honour
      // is a promise it silently breaks. The setting is the place to say so.
      const doors = doorsAfter(patch, {
        unlock: kv.get(SETTING_KEYS.unlock),
        pin: kv.get(SETTING_KEYS.pin),
      });
      const next = locksWith(doors) ? patch : { ...patch, autoLock: 'Off' as const };
      setSettings((prev) => ({ ...prev, ...next }));
      // `next`, not `patch`: the forced `autoLock: 'Off'` has to be stored too.
      for (const key of Object.keys(next) as (keyof Settings)[]) {
        const v = next[key];
        if (v === undefined) continue;
        kv.set(SETTING_KEYS[key], typeof v === 'boolean' ? (v ? '1' : '0') : String(v));
      }
    },
    [kv],
  );

  const value: AppState = {
    data,
    rates,
    loadingRates,
    ratesError,
    refreshRates: () => setNonce((n) => n + 1),
    refreshAll: () => {
      const rates = new Promise<void>((resolve) => {
        ratesSettled.current = resolve;
      });
      // Only wait on quotes when the feed is on: with no key the quotes effect
      // settles at once anyway, but this keeps the intent plain.
      const quotes = quotesEnabled
        ? new Promise<void>((resolve) => {
            quotesSettled.current = resolve;
          })
        : Promise.resolve();
      // Dividends ride the same keyed feed and re-fetch on the same nonce, so
      // the spinner waits on them too when the feed is on.
      const dividends = quotesEnabled
        ? new Promise<void>((resolve) => {
            dividendsSettled.current = resolve;
          })
        : Promise.resolve();
      setNonce((n) => n + 1);
      if (quotesEnabled) setQuoteNonce((n) => n + 1);
      return Promise.all([rates, quotes, dividends]).then(() => undefined);
    },

    seeded,

    lostData,

    demoDismissed,
    firstEntryDismissed,
    dismissFirstEntry: () => {
      setFirstEntryDismissed(true);
      kv.set(K.firstEntryDismissed, '1');
    },
    signInNudgeDismissed,
    dismissSignInNudge: () => {
      setSignInNudgeDismissed(true);
      kv.set(K.signInNudgeDismissed, '1');
    },

    accountEmail,
    accountName,
    signedIn: accountEmail !== '',
    backedUpAt,
    signIn: async () => {
      const out = await signInWithGoogle();
      if (!out.ok) return out;
      trackEvent('sign_in', contextProps());
      setAccountEmail(out.email ?? 'signed in');
      setAccountName(out.name ?? '');
      return { ok: true };
    },
    signOut: () => {
      void forgetTokens();
      setAccountEmail('');
      setAccountName('');
    },
    /* The backup is the reason sign-in exists. It is the same envelope the file
       backup writes — `buildBackup` / `buildEncryptedBackup` — so a Drive copy and
       a downloaded file are one format with one validator, and either restores
       through either path. The passphrase is optional exactly as it is for a file:
       blank writes format 1, set writes format 2. */
    backupFrequency,
    backupPassphrase,
    setBackupPassphrase: (passphrase) => {
      kv.set(K.backupPassphrase, passphrase);
      setBackupPassphrase(passphrase);
    },
    setBackupFrequency: (frequency) => {
      setBackupFrequencyState(frequency);
      kv.set(K.backupFrequency, frequency);
    },
    syncState,
    syncAvailable: syncConfigured(),
    syncing,
    syncError,
    setSyncEnabled: (on) => {
      const next: SyncState = { ...syncState, enabled: on };
      setSyncState(next);
      writeJson(kv, K.syncState, next);
    },
    syncNow: async (passphrase) => {
      if (!syncConfigured()) {
        setSyncError('Sync is not set up in this build.');
        return { ok: false, error: 'Sync is not set up in this build.' };
      }
      const token = await freshAccessToken();
      if (!token) {
        setSyncError('Sign in with Google first.');
        return { ok: false, error: 'Sign in with Google first.' };
      }
      const phrase = passphrase || syncPassphrase;
      setSyncing(true);
      setSyncError('');
      try {
        const call = { token };
        const plaintext = new TextEncoder().encode(JSON.stringify(toStored(loaded)));
        const out = await runSync(
          {
            readVault: () => readVault(call),
            writeVault: (v) => writeVault(call, v),
            readBlobs: (since) => readBlobs(call, since),
            appendBlob: (b) => appendBlob(call, b),
            createVault: (p) => makeSyncVault(p, BACKUP_PARAMS),
            unlockVault: openSyncVault,
            sealBlob,
            openBlob,
          },
          { state: syncState, plaintext, dirty: syncState.dirty },
          { passphrase: phrase || undefined },
        );
        if (out.type === 'needs-passphrase') {
          setSyncError('Enter your sync passphrase to open this account.');
          return { ok: false, error: 'Enter your sync passphrase to open this account.' };
        }
        if (out.type === 'error') {
          setSyncError(out.error);
          return { ok: false, error: out.error };
        }
        if (phrase) {
          kv.set(K.syncPassphrase, phrase);
          setSyncPassphrase(phrase);
        }
        setSyncState(out.state);
        writeJson(kv, K.syncState, out.state);
        if (out.type === 'pulled') {
          const parsed = parseStored(JSON.parse(new TextDecoder().decode(out.data)));
          if (!parsed) {
            setSyncError('The synced copy could not be read.');
            return { ok: false, error: 'The synced copy could not be read.' };
          }
          const data = fromStored(parsed);
          saveData(kv, data);
          setLoaded(data);
          setSeeded(false);
          if (out.superseded) showToast('This device had unsent changes. The newer copy from your other device replaced them.');
        }
        return { ok: true };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sync did not complete.';
        setSyncError(message);
        return { ok: false, error: message };
      } finally {
        setSyncing(false);
      }
    },
    backUpNow: async (passphrase) => {
      const token = await freshAccessToken();
      if (!token) return { ok: false, error: 'Sign in with Google first.' };
      const at = new Date();
      try {
        const text = passphrase
          ? await buildEncryptedBackup(loaded, passphrase, at)
          : buildBackup(loaded, at);
        await uploadBackup({
          token,
          bytes: new TextEncoder().encode(text),
          savedAt: at.toISOString(),
        });
        setBackedUpAt(at.toISOString());
        kv.set(K.backedUpAt, at.toISOString());
        // Remember how it was sealed, so the automatic one matches it. An empty
        // passphrase is stored as empty, which clears a remembered one.
        kv.set(K.backupPassphrase, passphrase);
        setBackupPassphrase(passphrase);
        return { ok: true };
      } catch (err) {
        if (err instanceof Error && err.message === EXPIRED_SIGN_IN) {
          // The toast tells the user to sign in again, so the card has to offer
          // it: keeping the tokens would leave "signed in" on screen and no way
          // to act on the message.
          void forgetTokens();
          setAccountEmail('');
        }
        return { ok: false, error: err instanceof Error ? err.message : 'The backup did not upload.' };
      }
    },
    restoreFromDrive: async (passphrase) => {
      const token = await freshAccessToken();
      if (!token) return { ok: false, error: 'Sign in with Google first.' };
      try {
        const file = await latestBackup({ token });
        if (!file) return { ok: false, error: 'There is no Allfold backup in your Google Drive yet.' };
        const text = new TextDecoder().decode(await downloadBackup({ token, id: file.id }));
        // Inspect before any passphrase work, exactly as the file path does: a
        // file that is not a backup is refused without a 2-second derivation.
        const type = inspectBackup(text);
        if (type.type === 'invalid') return { ok: false, error: type.error };
        const read = type.type === 'encrypted'
          ? await readEncryptedBackup(text, passphrase)
          : readBackup(text);
        if (!read.ok) return { ok: false, error: read.error };
        if (!restoreLedger(read.data)) {
          return { ok: false, error: 'Could not restore. Storage is full or locked.' };
        }
        return { ok: true };
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'The restore did not run.' };
      }
    },
    pendingPush,
    clearPendingPush: () => setPendingPush(null),
    dismissDemo: () => {
      setDemoDismissed(true);
      kv.set(K.demoDismissed, '1');
    },
    toast,
    showToast,
    pinSet: readPinRecord(settings.pin) !== null,

    startEmpty: () => {
      // The sample is replaced by a valid empty ledger and written straight
      // back, so it cannot reappear on the next load (see store.parseStored).
      const { data, saved } = startEmptyOp(kv);
      if (!saved) return false;
      // Clear means clear. The ledgers the user keeps are a preference, not part
      // of the dataset, so a wipe that left them behind still showed the four
      // currencies the sample had opened with — which read as data that had not
      // been cleared. The primary has to survive, because something has to price
      // and lead everything; the rest go with the records.
      const only = [primaryCurrency];
      setActive(only);
      kv.set(K.active, only.join(','));
      /* The recorded values go with the records they describe. They are keyed by
         holding id, so they would contribute nothing to a fresh ledger — but a
         cleared app should not keep a trace of what it held, and the file would
         otherwise sit in storage for ever. */
      kv.remove(SNAPSHOTS_KEY);
      snapshotsRef.current = [];
      setSnapshots([]);
      setLoaded(data);
      setSeeded(false);
      setLostData(false);
      trackEvent('data_cleared', contextProps());
      return true;
    },

    saveError,

    addTransaction: (input) => apply((d) => addTransactionOp(d, input)),
    editTransaction: (id, patch) => apply((d) => editTransactionOp(d, id, patch)),
    deleteTransaction: (id) => apply((d) => deleteTransactionOp(d, id)),
    importFiles: (batches, createMissing) => {
      const result = apply((d) => importFilesOp(d, batches, createMissing));
      // A file in a currency the user keeps no ledger for still creates an
      // account in it (see `importFiles`), and that currency should then appear
      // as one of their ledgers rather than only as an account's home. Adding it
      // here keeps the two in step: the account exists, so the ledger it sits in
      // is one of the user's own.
      if (result.ok) {
        for (const b of batches) if (b.currency) ensureCurrency(b.currency as CurrencyCode);
      }
      return result;
    },

    addTransfer: (input) => apply((d) => addTransferOp(d, input)),
    editTransfer: (id, patch) => apply((d) => editTransferOp(d, id, patch)),
    setTransferToAmount: (id, toAmount) => apply((d) => setTransferToAmountOp(d, id, toAmount)),
    deleteTransfer: (id) => apply((d) => deleteTransferOp(d, id)),

    addAccount: (input) => apply((d) => addAccountOp(d, input)),
    addAccountWithWallet: (input) => apply((d) => addAccountWithWalletOp(d, input)),
    updateAccount: (id, patch) => apply((d) => updateAccountOp(d, id, patch)),
    deleteAccount: (id) => apply((d) => deleteAccountOp(d, id)),

    addWallet: (input) => apply((d) => addWalletOp(d, input)),
    addWalletWithAccount: (input) => apply((d) => addWalletWithAccountOp(d, input)),
    updateWallet: (id, patch) => apply((d) => updateWalletOp(d, id, patch)),
    deleteWallet: (id) => apply((d) => deleteWalletOp(d, id)),

    addHolding: (input) => apply((d) => addHoldingOp(d, input)),
    // The rate change is dated to today, so it applies from today on and leaves
    // the interest already posted for earlier periods exactly as it was.
    updateHolding: (id, patch) =>
      apply((d) => updateHoldingOp(d, id, patch, { asOf: ymd(data.today), fallbackStart: `${data.today.getFullYear()}-01-01` })),
    deleteHolding: (id) => apply((d) => deleteHoldingOp(d, id)),
    recordTrade: (input) => apply((d) => recordTradeOp(d, input)),
    editTrade: (id, patch) => apply((d) => editTradeOp(d, id, patch)),
    deleteTrade: (id) => apply((d) => deleteTradeOp(d, id)),

    createPie: (input) => apply((d) => createPieOp(d, input)),
    setPieTargets: (weights) => apply((d) => setPieTargetsOp(d, weights)),

    addCategory: (input) => apply((d) => addCategoryOp(d, input)),
    updateCategory: (id, patch) => apply((d) => updateCategoryOp(d, id, patch)),
    deleteCategory: (id) => apply((d) => deleteCategoryOp(d, id)),
    restoreCategory: (id) => apply((d) => restoreCategoryOp(d, id)),
    purgeCategory: (id) => apply((d) => purgeCategoryOp(d, id)),

    setBudget: (cat, limit) => apply((d) => setBudgetOp(d, cat, limit)),
    deleteBudget: (cat) => apply((d) => deleteBudgetOp(d, cat)),
    // The day comes from the dataset's own clock, like every other dated
    // mutation, so the app never reads a second time source. `today` lives on
    // `data`, not on the loaded ledger the mutation receives.
    pauseBudget: (id) => apply((d) => pauseBudgetOp(d, id, ymd(data.today))),
    resumeBudget: (id) => apply((d) => resumeBudgetOp(d, id, ymd(data.today))),

    addPlanned: (input) => apply((d) => addPlannedOp(d, input)),
    // The day is the store's, not the caller's: a changed amount starts from
    // today, so a screen cannot date history by passing its own.
    editPlanned: (id, patch) => apply((d) => editPlannedOp(d, id, patch, ymd(data.today))),
    deletePlanned: (id) => apply((d) => deletePlannedOp(d, id)),
    confirmPlanned: (id, arrive) => apply((d) => confirmPlannedOp(d, id, ymd(data.today), arrive)),
    dismissPlanned: (id, all) => apply((d) => dismissPlannedOp(d, id, ymd(data.today), all)),
    postponePlanned: (id) => apply((d) => postponePlannedOp(d, id, ymd(data.today))),

    addInvoice: (input) => apply((d) => addInvoiceOp(d, input)),
    editInvoice: (id, patch) => apply((d) => editInvoiceOp(d, id, patch)),
    settleInvoice: (id, date) => apply((d) => settleInvoiceOp(d, id, date)),
    redeemTerm: (id, date) => apply((d) => redeemTermOp(d, id, date)),
    withdrawTerm: (id, date, penalty) => apply((d) => withdrawTermOp(d, id, date, penalty)),
    rolloverTermInto: (id, date, basis, rate, days) =>
      apply((d) => rolloverTermIntoOp(d, id, date, basis, { asOf: ymd(data.today), rate, days })),
    deleteInvoice: (id) => apply((d) => deleteInvoiceOp(d, id)),

    addGoal: (input) => apply((d) => addGoalOp(d, input)),
    editGoal: (id, patch) => apply((d) => editGoalOp(d, id, patch)),
    deleteGoal: (id) => apply((d) => deleteGoalOp(d, id)),
    addGoalContribution: (input) => apply((d) => addGoalContributionOp(d, input)),
    withdrawFromGoal: (input) => apply((d) => withdrawFromGoalOp(d, input)),
    recordDebtPayment: (input) => apply((d) => recordDebtPaymentOp(d, input)),
    shareGoal: (id) => apply((d) => shareGoalOp(d, id)),
    joinGoal: (invite) => apply((d) => joinGoalOp(d, invite, ymd(data.today))),
    ensureGoalInvite: (id) => apply((d) => ensureGoalInviteOp(d, id)),
    deleteGoalContribution: (id) => apply((d) => deleteGoalContributionOp(d, id)),
    pauseGoal: (id) => apply((d) => pauseGoalOp(d, id, ymd(data.today))),
    resumeGoal: (id) => apply((d) => resumeGoalOp(d, id, ymd(data.today))),
    pauseMySide: (id) => apply((d) => pauseMySideOp(d, id, ymd(data.today))),
    resumeMySide: (id) => apply((d) => resumeMySideOp(d, id, ymd(data.today))),
    leaveGoal: (id) => apply((d) => leaveGoalOp(d, id, ymd(data.today))),
    rejoinGoal: (id) => apply((d) => rejoinGoalOp(d, id)),
    setGoalMonthly: (id, amount) => apply((d) => setMyMonthlyOp(d, id, amount)),

    resetData: () => {
      if (!clearData(kv)) return false;
      const fresh = loadData(kv, primaryCurrency);
      setLoaded(fresh.data);
      setSeeded(true);
      setLostData(false);
      // The sample is back on screen, so the banner that labels it should show
      // again even if it was dismissed before.
      setDemoDismissed(false);
      kv.set(K.demoDismissed, '0');
      return true;
    },

    restoreData: (data) => restoreLedger(data),

    primaryCurrency,
    setPrimaryCurrency,

    displayCurrency,

    activeCurrencies,
    addCurrency: ensureCurrency,
    deleteCurrency: (c) => {
      const result = apply((d) => deleteCurrencyOp(d, c));
      if (result.ok) {
        setActive((prev) => {
          const next = prev.filter((x) => x !== c);
          kv.set(K.active, next.join(','));
          return next;
        });
      }
      return result;
    },

    removeCurrency: (c) => {
      // A currency that still holds accounts is not removable: the ledger tab is
      // the only way to reach them, so dropping it would hide real records
      // rather than tidy the list. The money is not deleted — the tab stays and
      // the row says why.
      if (data.accounts.some((a) => a.currency === c)) {
        showToast(tAmbient('settings.currencyInUse', { cur: c }));
        return;
      }
      setActive((prev) => {
        // Removing the last ledger is not allowed, and neither is removing the
        // primary: the app always needs one currency it can lead with.
        if (prev.length <= 1 || c === primaryCurrency) return prev;
        const next = prev.filter((x) => x !== c);
        kv.set(K.active, next.join(','));
        return next;
      });
    },

    onboarded,
    completeOnboarding: (c, others, choice, wallet) => {
      trackEvent('onboarding_completed', { ...contextProps(), step: choice });
      if (isKnownCurrency(c)) setPrimaryCurrency(c);
      // The user has just told us which currencies they keep, so open on exactly
      // those — always, not only when they picked more than one. Leaving the demo
      // defaults in place when a single currency was chosen meant the app opened
      // on four empty ledgers the user never asked for. The primary is always
      // included: a ledger with no currency to lead with is not a state the
      // Wallets screen can render.
      const next = chosenCurrencies(c, others);
      setActive(next);
      kv.set(K.active, next.join(','));
      // What the second answer writes is `landingFor`'s decision, not the
      // screen's: an empty ledger is the default, the sample is one answer, and
      // the importer is a screen to open rather than a write.
      const landing = landingFor(choice);
      // The wallet is built on the ledger setup has just decided on, not on the
      // one this render closed over. `apply` reads the render-time data, so
      // using it here would add the wallet to the *previous* dataset — on a
      // fresh install that is the seed, which would then be written back with
      // the wallet on top and the sample data would reappear.
      let base = loaded;
      if (!landing.seedSample) {
        const { data: empty } = startEmptyOp(kv);
        base = empty;
        setLoaded(empty);
        setSeeded(false);
      }
      if (landing.createWallet && wallet) {
        const made = applySave(kv, base, (d) =>
          addWalletWithAccountOp(d, {
            wallet: {
              name: wallet.template.name,
              emoji: wallet.template.emoji,
              tint: wallet.template.tint,
              note: wallet.template.note,
              investment: wallet.template.investment,
              currency: c,
            },
            accountName: wallet.accountName,
          }),
        );
        if (made.ok) {
          setLoaded(made.data);
          setSeeded(false);
        } else {
          setSaveError(made.error);
        }
      }
      setOnboarded(true);
      kv.set(K.onboarded, '1');
      if (landing.push) setPendingPush(landing.push);
    },

    hidden,
    toggleHidden: () => {
      // The user hid or showed them by hand, so the flip no longer owns the
      // state and turning the phone over must leave it alone.
      hiddenByFlipRef.current = false;
      setHidden((h) => !h);
    },
    keepHidden: () => {
      hiddenByFlipRef.current = false;
      setHidden(true);
    },
    showFigures: () => {
      hiddenByFlipRef.current = false;
      setHidden(false);
    },
    flipNotice,
    flipSensorMissing,
    /* Dismissing the explanation makes its hide a deliberate one: after
       "Figures hidden" the figures stay hidden when the phone is picked up,
       which is what that button promised. */
    dismissFlipNotice: () => setFlipNotice(false),

    settings,
    setSetting: (key, val) => writeSettings({ [key]: val }),
    setSettings: writeSettings,
    track: (name, props?: AnalyticsProps) => {
      trackEvent(name, { ...contextProps(), ...props });
    },
    setAnalyticsConsent: (on: boolean) => {
      writeSettings({ analytics: on });
      setConsent(on);
    },

    setCrashConsent: (on: boolean) => {
      writeSettings({ crashReports: on });
      crashConsent(on);
    },

    canNotify: canNotify(),
    notifyPermission,
    askNotifyPermission: async () => {
      const p = await requestNotificationPermission();
      setNotifyPermission(p);
      return p;
    },
    refreshNotifyPermission: async () => {
      const p = await refreshPermission();
      setNotifyPermission(p);
      return p;
    },
    sendTestReminder: async () => {
      const sent = await testReminder();
      const p = await refreshPermission();
      setNotifyPermission(p);
      showToast(sent ? 'One reminder sent.' : 'Nothing was sent — notifications may be blocked.');
      return sent;
    },

    ratesAge: ageLabel(rates),
    // The warning threshold, not the poll interval: a closed market's newest
    // print is legitimately an hour old, and flagging that reads as a fault.
    ratesAreStale: isStale(rates, Date.now(), RATES_WARN_MS),

    quotes,
    snapshots,
    history,
    historyAll,
    intraday,
    week,
    month,
    quarter,
    loadHistorySpan,
    loadingQuotes,
    quotesError,
    refreshQuotes: () => setQuoteNonce((n) => n + 1),
    quotesAge: quoteAgeLabel(quotes),
    quotesAreStale: isQuoteStale(quotes),
    quotesEnabled,
    quotesSource: quotes ? 'Yahoo' : '—',

    dividends,
  };

  /* An automatic backup runs when one has fallen due, not on a timer: the app
     can only act while it is open, so the question is asked on open and again
     whenever the app comes back. `autoBusy` stops a second run while the first
     is still uploading; a failure leaves `backedUpAt` alone and is not retried
     until the next open, rather than looping against a dead token. */
  const backUpRef = useRef(value.backUpNow);
  backUpRef.current = value.backUpNow;
  const autoBusy = useRef(false);
  useEffect(() => {
    if (!value.signedIn) return;
    if (!backupDue(backedUpAt, backupFrequency, new Date())) return;
    if (autoBusy.current) return;
    autoBusy.current = true;
    void backUpRef.current(backupPassphrase).finally(() => {
      autoBusy.current = false;
    });
  }, [value.signedIn, backedUpAt, backupFrequency, backupPassphrase]);

  /* Sync on open, once: "pull on open" is half of the auto-sync promise, and
     opening the app is the only moment a PWA can be sure it is being looked at.
     A single run per mount keeps a failing server from retrying in a loop; the
     user can ask again from Settings. */
  const syncRef = useRef(value.syncNow);
  syncRef.current = value.syncNow;
  const syncedOnOpen = useRef(false);
  useEffect(() => {
    if (!value.syncState.enabled || !value.syncAvailable || syncedOnOpen.current) return;
    syncedOnOpen.current = true;
    void syncRef.current('');
  }, [value.syncState.enabled, value.syncAvailable]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The store, or null above the gate.

    Only for something that must draw while the app is locked — the lock screen
    has no `AppProvider` above it, by design, because mounting the store against
    an unreadable ledger would seed the sample over it. A screen wants `useApp`. */
export function useAppOrNull(): AppState | null {
  return useContext(Ctx);
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

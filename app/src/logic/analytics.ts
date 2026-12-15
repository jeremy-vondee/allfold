/* Allfold — what may leave the device, and nothing else.

   PostHog is the analytics and crash-reporting service (`ui/analytics.ts` on the
   web, `ui/analytics.native.ts` on a device). It is configured with autocapture,
   pageviews and session recording off, so the only events that exist are the
   ones named here.

   The seam is therefore a *closed* one: an event name that is not in `EVENTS` is
   dropped, a property whose key is not in `PROP_KEYS` is dropped, and a number
   leaves only as a bucket. A typo cannot invent a stream, and a screen that
   passes an amount by mistake cannot send it — the allow-list is the guard, not
   the caller's care.

   Never send: a figure, a balance, a name, a payee, a category, a note, an id, a
   currency code or a date. Those are the things the app exists to keep. What is
   left is which screen was seen and which feature was used. */

/** Every event the app may report. Adding one is a deliberate act; the list is
    the whole vocabulary, so the reporting cannot sprawl one string at a time. */
export const EVENTS = [
  'app_opened',
  'screen_viewed',
  'onboarding_completed',
  'transaction_saved',
  'transfer_saved',
  'import_completed',
  'export_completed',
  'backup_restored',
  'wallet_created',
  'holding_added',
  'pie_created',
  'budget_created',
  'goal_created',
  'invoice_saved',
  'notice_opened',
  'data_cleared',
  'sign_in',
] as const;

export type EventName = (typeof EVENTS)[number];

/** The only properties an event may carry. `count` is a number of things the
    user has (rows, files, accounts), and it is bucketed on the way out. */
export type PropKey = 'screen' | 'platform' | 'version' | 'area' | 'step' | 'count' | 'ok' | 'where';

const PROP_KEYS: readonly PropKey[] = ['screen', 'platform', 'version', 'area', 'step', 'count', 'ok', 'where'];

/** A string property is an identifier (a route name, a platform, a version), so
    it is short and plain. Anything else — a sentence, a name, a payee — fails
    this and is dropped rather than trimmed into something that looks fine. */
const IDENTIFIER = /^[A-Za-z0-9_.:-]{1,32}$/;

export type Props = Partial<Record<PropKey, string | number | boolean>>;
export type SafeProperties = Record<string, string | boolean>;

/** A count, coarse enough to say "a handful" and not enough to describe a
    person's money. */
export function bucket(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return '0';
  if (n < 10) return '1-9';
  if (n < 100) return '10-99';
  if (n < 1000) return '100-999';
  return '1000+';
}

export function isEvent(name: string): name is EventName {
  return (EVENTS as readonly string[]).includes(name);
}

/** The one gate every event passes. `null` means "nothing leaves". */
export function sanitise(
  name: string,
  props: Props = {},
): { event: EventName; properties: SafeProperties } | null {
  if (!isEvent(name)) return null;
  const properties: SafeProperties = {};
  for (const key of PROP_KEYS) {
    const v = props[key];
    if (v === undefined || v === null) continue;
    if (key === 'count') {
      if (typeof v === 'number') properties.count = bucket(v);
      continue;
    }
    if (key === 'ok') {
      if (typeof v === 'boolean') properties.ok = v;
      continue;
    }
    if (typeof v === 'string' && IDENTIFIER.test(v)) properties[key] = v;
  }
  return { event: name, properties };
}

/** Consent and a project key are both required. A build with no key has nothing
    to send to, so the switch is not drawn at all. */
export function analyticsOn(consent: boolean, key: string): boolean {
  return consent && key.trim().length > 0;
}

export const ANALYTICS_KEY = 'allfold.analytics';

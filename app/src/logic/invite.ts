/* Allfold — the link that invites someone to a shared goal.

   The link carries the goal itself, so it opens with no server: a short code
   names it and a compact payload after it says what it is — the name, the
   target, the currency, the date and who sent it. Nothing in it is secret; the
   person holding the link is meant to read exactly that.

   The shape is `https://host/#/join/CODE?d=<payload>`. A fragment is deliberate:
   a static host serves it with no rewrite rule, and the payload never reaches a
   server's logs the way a path or a query string would.

   Money is the goal's own currency, in major units like `Goal.target`, so the
   invitee sees the same figure the sender set — no conversion happens here. */

import { isKnownCurrency } from '../data/currencies.ts';
import { DEBT_FREQUENCIES, RATE_TYPES } from '../types.ts';
import type { CurrencyCode, DebtFrequency, DebtTerms, RateType } from '../types.ts';

/** Codes get read out loud and typed by hand, so the alphabet drops the pairs
    people confuse: no 0/O, no 1/I/L, no S/5. */
const ALPHABET = '2346789ABCDEFGHJKMNPQRTUVWXYZ';
const CODE_LENGTH = 8;
const CODE_PATTERN = /^[2346789A-HJKMNPQRTUVWXYZ]{4}-[2346789A-HJKMNPQRTUVWXYZ]{4}$/;
const MAX_NAME = 120;
const MAX_TARGET = 1e12;
/** A rate is a percent a year; 1000 is already beyond any card or loan. */
const MAX_RATE = 1000;
/** Days between interest additions; ten years is the longest the app offers. */
const MAX_PERIOD = 3650;

/** A code, in the `7K3Q-2M9X` shape the design draws. `random` is injectable so
    a test can pin the result. */
export function newInviteCode(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    const at = Math.floor(random() * ALPHABET.length);
    out += ALPHABET[Math.min(Math.max(at, 0), ALPHABET.length - 1)];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export const isInviteCode = (text: string): boolean => CODE_PATTERN.test(text.trim().toUpperCase());

const normaliseCode = (text: string): string => text.trim().toUpperCase();

/** What an invite says about the goal, before the goal exists on this device. */
export interface InviteGoal {
  name: string;
  target: number;
  currency: CurrencyCode;
  due: string;
  /** Who is asking, in their own words. Empty when the sender has no name set. */
  from: string;
  /** The sender's emoji, so the joiner sees the same tile. Absent on links
      written before it travelled. */
  emoji?: string;
  /** Present when the thing being shared is a *debt*: a debt is a goal with
      terms, and the terms are the only thing that makes it one. They travel, or
      the joiner's phone would file the debt as a savings goal with the same name
      and no idea what is owed it. Absent on a savings goal's link. */
  debt?: DebtTerms;
}

/** The payload is JSON, percent-encoded. `btoa` is missing on Hermes and a
    base64 of our own would be a second codec to test for no gain. */
export function encodeInvite(goal: InviteGoal): string {
  return encodeURIComponent(
    JSON.stringify({
      v: 1,
      n: goal.name,
      t: goal.target,
      c: goal.currency,
      d: goal.due,
      f: goal.from,
      ...(goal.emoji ? { e: goal.emoji } : {}),
      ...(goal.debt ? { b: goal.debt } : {}),
    }),
  );
}

/** A payload's terms, if they are terms a debt could have. Anything else is
    refused rather than trusted: a rate of 400% a day is a link that would move
    money the joiner never agreed to. */
function termsOf(raw: unknown): DebtTerms | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const t = raw as Record<string, unknown>;
  const { rate, rateType, everyDays, payment, frequency } = t;
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate < 0 || rate > MAX_RATE) return undefined;
  if (typeof rateType !== 'string' || !RATE_TYPES.includes(rateType as RateType)) return undefined;
  if (typeof everyDays !== 'number' || !Number.isInteger(everyDays) || everyDays < 0 || everyDays > MAX_PERIOD) {
    return undefined;
  }
  if (typeof payment !== 'number' || !Number.isFinite(payment) || payment <= 0 || payment > MAX_TARGET) {
    return undefined;
  }
  if (typeof frequency !== 'string' || !DEBT_FREQUENCIES.includes(frequency as DebtFrequency)) return undefined;
  return { rate, rateType: rateType as RateType, everyDays, payment, frequency: frequency as DebtFrequency };
}

/** The goal an invite describes, or undefined when the payload is not one.

    Everything is checked, because the payload comes from a link a stranger
    wrote: a name that is blank or enormous, a currency the app cannot format, a
    date that is not a date and a target that is not a positive figure are all
    refused rather than half-trusted. */
export function decodeInvite(text: string): InviteGoal | undefined {
  let body: unknown;
  try {
    body = JSON.parse(decodeURIComponent(text));
  } catch {
    return undefined;
  }
  if (!body || typeof body !== 'object') return undefined;
  const b = body as Record<string, unknown>;
  if (b.v !== 1) return undefined;

  const name = typeof b.n === 'string' ? b.n.trim() : '';
  const from = typeof b.f === 'string' ? b.f.trim() : '';
  const due = typeof b.d === 'string' ? b.d : '';
  const currency = typeof b.c === 'string' ? b.c : '';
  const target = typeof b.t === 'number' ? b.t : NaN;

  if (!name || name.length > MAX_NAME) return undefined;
  if (from.length > MAX_NAME) return undefined;
  if (!isKnownCurrency(currency)) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return undefined;
  if (!Number.isFinite(target) || target <= 0 || target > MAX_TARGET) return undefined;

  const emoji = typeof b.e === 'string' && b.e.trim() && b.e.length <= 8 ? b.e.trim() : undefined;
  // A payload carrying terms that will not validate is refused whole: half a
  // debt is worse than no invite.
  const debt = b.b === undefined ? undefined : termsOf(b.b);
  if (b.b !== undefined && !debt) return undefined;

  return {
    name,
    target,
    currency: currency as CurrencyCode,
    due,
    from,
    ...(emoji ? { emoji } : {}),
    ...(debt ? { debt } : {}),
  };
}

/** Where a link points when the build does not name its own address, and when
    there is no page to ask (a device has no `location`). */
export const DEFAULT_APP_URL = 'https://allfold.app';

/** The address a link should point at.

    On the web it is the address the app is actually served from: a link that
    names a domain the app is not deployed on opens nothing at all, which is the
    difference between an invite that works and one that looks like it does. A
    build that names its own address wins over both, and a device — which has no
    `location` — falls back to `DEFAULT_APP_URL` until the domain is live. */
export function inviteBase(): string {
  const set = typeof process !== 'undefined' ? process.env?.EXPO_PUBLIC_APP_URL : undefined;
  if (set && set.trim()) return set.trim();
  const origin = (globalThis as { location?: { origin?: string } }).location?.origin ?? '';
  if (/^https?:\/\//.test(origin)) return origin;
  return DEFAULT_APP_URL;
}

export function inviteLink(code: string, goal?: InviteGoal, base: string = inviteBase()): string {
  const root = base.replace(/\/+$/, '');
  const payload = goal ? `?d=${encodeInvite(goal)}` : '';
  return `${root}/#/join/${normaliseCode(code)}${payload}`;
}

/** The link as it is *shown*: the address and the code, without the payload.

    A percent-encoded JSON blob is unreadable in a card, and the design draws a
    short link for exactly that reason. What is copied and sent is the full
    `inviteLink` — the short form is a label, not a working link, because the goal
    travels in the part it leaves out. */
export function inviteShortLink(code: string, base: string = inviteBase()): string {
  return `${base.replace(/\/+$/, '')}/#/join/${normaliseCode(code)}`;
}

export interface Invite {
  code: string;
  goal: InviteGoal;
}

/** Reads a link or a whole pasted URL.

    A code on its own is not an invite: the link is what carries the goal, and
    there is no server to look a bare code up on. So a code with no payload, or
    with a payload that will not decode, is refused rather than half-accepted —
    a screen that shows an invitation it cannot describe is worse than one that
    says the link is broken. */
export function readInviteLink(input: string): Invite | undefined {
  const text = (input ?? '').trim();
  if (!text) return undefined;

  const at = text.indexOf('#/join/');
  if (at < 0) return undefined;
  const rest = text.slice(at + '#/join/'.length);
  const [codePart, query] = rest.split('?');
  const code = (codePart ?? '').split(/[/?#]/)[0] ?? '';
  if (!isInviteCode(code)) return undefined;

  const data = query && query.startsWith('d=') ? query.slice(2) : '';
  const goal = data ? decodeInvite(data) : undefined;
  return goal ? { code: normaliseCode(code), goal } : undefined;
}

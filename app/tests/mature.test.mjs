/* Fixed-term maturity: redemption, rollover, and the income rule.

   The rule that matters: redeeming a term moves cash into the account and books
   only the *interest* as income. The principal was the user's own money moved
   into a term and back out again — counting it as income would make a £10,000
   deposit report £10,450 of earnings. */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  redeemSplit, rolloverTerm, termIsDue, termIsActive, hasMatured, addYears,
  addDaysIso, termDaysName, termLengthDays, ROLLOVER_CHOICES, rolloverChoiceLabel,
  rolloverChoices,
  termChains, termListRows, withdrawSplit,
} from '../src/logic/mature.ts';

const deposit = {
  principal: 10000,
  faceValue: 10450,
  start: '2026-03-01',
  maturity: '2027-03-01',
  rate: 4.5,
};

const bill = {
  principal: 9800,
  faceValue: 10000,
  start: '2026-01-15',
  maturity: '2026-07-15',
};

test('redeeming splits the face value into principal and income', () => {
  const s = redeemSplit(deposit);
  assert.equal(s.principal, 10000, 'the money that went in comes back as itself');
  assert.equal(s.interest, 450, 'only the gain is income');
  assert.equal(s.total, 10450, 'what lands in the account is the face value');
  assert.equal(s.principal + s.interest, s.total, 'the split always sums to the total');
});

test('redeeming a bill reports its discount as income', () => {
  const s = redeemSplit(bill);
  assert.equal(s.principal, 9800);
  assert.equal(s.interest, 200);
  assert.equal(s.total, 10000);
});

test('a term that lost money reports a negative gain, not a hidden one', () => {
  const loss = { principal: 1000, faceValue: 950, start: '2026-01-01', maturity: '2027-01-01' };
  const s = redeemSplit(loss);
  assert.equal(s.interest, -50, 'a loss is a real loss and is shown as one');
  assert.equal(s.principal + s.interest, s.total, 'the split still sums to the face value');
});

test('a term is due on its maturity date, not before', () => {
  assert.equal(termIsDue(deposit, '2027-02-28'), false, 'the day before is not due');
  assert.equal(termIsDue(deposit, '2027-03-01'), true, 'the maturity date is due');
  assert.equal(termIsDue(deposit, '2027-06-01'), true, 'still due while unredeemed');
});

test('a redeemed term is never due again', () => {
  const done = { ...deposit, redeemed: '2027-03-01' };
  assert.equal(termIsDue(done, '2027-03-01'), false, 'a redeemed term cannot be redeemed twice');
  assert.equal(termIsDue(done, '2028-03-01'), false);
  assert.equal(hasMatured(done), true);
});

test('a rolled-over term is closed and not due', () => {
  const rolled = { ...deposit, rolledInto: 'h_new' };
  assert.equal(termIsDue(rolled, '2027-03-01'), false);
  assert.equal(hasMatured(rolled), true);
  assert.equal(termIsActive(rolled, '2026-06-01'), false, 'a closed term is not active either');
});

test('active and due partition a running term', () => {
  assert.equal(termIsActive(deposit, '2026-06-01'), true);
  assert.equal(termIsDue(deposit, '2026-06-01'), false);
  assert.equal(termIsActive(deposit, '2027-03-01'), false);
  assert.equal(termIsDue(deposit, '2027-03-01'), true);
});

test('a rollover compounds when the user asks it to', () => {
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01');
  assert.equal(r.principal, 10450, 'the whole face value rolls');
  assert.equal(r.payout, 0, 'nothing is paid out');
  assert.equal(r.interest, 450);
});

test('a principal-only rollover pays the interest out', () => {
  const r = rolloverTerm(deposit, 'principal', '2027-03-01');
  assert.equal(r.principal, 10000, 'only what was put in rolls');
  assert.equal(r.payout, 450, 'the interest goes to the account');
});

test('an interest-only rollover pays the principal out and keeps the gain working', () => {
  const r = rolloverTerm(deposit, 'interest', '2027-03-01');
  assert.equal(r.principal, 450, 'only the gain rolls on');
  assert.equal(r.payout, 10000, 'the user\'s own money comes back to the account');
  assert.equal(r.interest, 450, 'the gain is what rolls');
});

test('every basis puts the same money somewhere, and none of it vanishes', () => {
  for (const basis of ['principal', 'principal+interest', 'interest']) {
    const r = rolloverTerm(deposit, basis, '2027-03-01');
    assert.equal(r.principal + r.payout, 10450, `${basis}: principal + payout is the face value`);
    assert.ok(r.principal >= 0 && r.payout >= 0, `${basis}: no negative side`);
  }
});

test('interest only rolls nothing from a term that earned nothing', () => {
  // A term that broke even has no gain to roll, and rolling a negative one is
  // not a thing. The principal is still there, so it is paid out rather than
  // the rollover inventing a figure.
  const flat = { ...deposit, faceValue: 10000 };
  const r = rolloverTerm(flat, 'interest', '2027-03-01');
  assert.equal(r.principal, 0, 'nothing rolls');
  assert.equal(r.payout, 10000, 'the principal comes back');
  assert.equal(r.interest, 0);
});

test('a rollover recorded at maturity starts on that day', () => {
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01');
  assert.equal(r.start, '2027-03-01');
  assert.equal(r.maturity, '2028-03-01', 'a one-year term rolls into another one-year term');
});

test('a rollover uses the calendar anniversary, not +365 days', () => {
  // 2027-03-01 -> 2028-03-01 is 366 days: 2028 is a leap year. Adding 365 would
  // land on 29 February and drift the anniversary.
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01');
  assert.equal(r.maturity, '2028-03-01');
});

test('a rollover recorded late starts on the day it is recorded, not the maturity', () => {
  // The app cannot know whether the bank auto-renewed or the cash sat idle, so
  // it does not credit interest for a span it has no evidence of.
  const r = rolloverTerm(deposit, 'principal+interest', '2027-04-15');
  assert.equal(r.start, '2027-04-15', 'the term starts the day the user records it');
  assert.equal(r.maturity, '2028-04-15', 'and runs a full year from there');
});

test('addYears keeps the anniversary across a leap year', () => {
  assert.equal(addYears('2027-03-01', 1), '2028-03-01');
  assert.equal(addYears('2026-07-15', 1), '2027-07-15');
});

test('addYears clamps 29 February to the target month', () => {
  assert.equal(addYears('2028-02-29', 1), '2029-02-28', 'a common year has no 29 February');
  assert.equal(addYears('2028-02-29', 4), '2032-02-29', 'a leap year keeps it');
});

test('a losing term pays nothing out on a principal-only rollover', () => {
  const loss = { principal: 1000, faceValue: 950, start: '2026-01-01', maturity: '2027-01-01' };
  const r = rolloverTerm(loss, 'principal', '2027-01-01');
  assert.equal(r.payout, 0, 'a negative payout is floored — a rollover cannot conjure the loss back');
  assert.equal(r.principal, 950, 'what is left rolls');
});

/* ------------------------------------------------------- rollover length ----- */

// A three-month deposit. The bug this pins: `rolloverTerm` used to round the old
// span to whole years and floor it at one, so this renewed for 365 days — a
// quarter turning into a year, with a year's interest accruing on it.
const quarterly = {
  principal: 1000,
  faceValue: 1010,
  start: '2026-01-01',
  maturity: '2026-04-02',
  rate: 4,
};

test('a sub-year term rolls into its own length, not a year', () => {
  const r = rolloverTerm(quarterly, 'principal+interest', '2026-04-02');
  assert.equal(r.maturity, '2026-07-02', '91 days from 2 April is 2 July, not a year out');
  assert.equal(termLengthDays({ ...quarterly, start: r.start, maturity: r.maturity }), 91);
});

test('a six-month term rolls into six months', () => {
  const half = { ...quarterly, start: '2026-01-01', maturity: '2026-07-01' };
  const r = rolloverTerm(half, 'principal+interest', '2026-07-01');
  assert.equal(r.maturity, '2026-12-29', '181 days from 1 July — the old term own span');
});

test('a chosen length wins over the old term’s span', () => {
  // The user rolls a one-year deposit into a quarter. The chip is literal days.
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01', 0, 91);
  assert.equal(r.maturity, '2027-05-31', '91 days from 1 March');
});

test('the 91/182/365 chips are literal days from the rollover date', () => {
  const cases = [
    [91, '2027-05-31'],
    [182, '2027-08-30'],
    [365, '2028-02-29'],
  ];
  for (const [days, expected] of cases) {
    const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01', 0, days);
    assert.equal(r.maturity, expected, `${days} days from 1 March 2027`);
  }
});

test('a custom length is honoured', () => {
  const r = rolloverTerm(deposit, 'principal+interest', '2027-03-01', 0, 45);
  assert.equal(r.maturity, '2027-04-15', '45 days from 1 March');
});

test('a zero or negative length is ignored rather than producing a term that cannot mature', () => {
  for (const bad of [0, -5, Number.NaN]) {
    const r = rolloverTerm(quarterly, 'principal+interest', '2026-04-02', 0, bad);
    assert.equal(r.maturity, '2026-07-02', `${bad}: falls back to the old term's own length`);
  }
});

test('addDaysIso crosses months, years and a leap day', () => {
  assert.equal(addDaysIso('2026-01-01', 91), '2026-04-02');
  assert.equal(addDaysIso('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysIso('2028-02-28', 1), '2028-02-29', 'a leap year has 29 February');
  assert.equal(addDaysIso('2027-02-28', 1), '2027-03-01', 'a common year does not');
  assert.equal(addDaysIso('2026-01-01', 0), '2026-01-01');
});

/* ---------------------------------------------------------- term naming ----- */

test('a term is named by its own length', () => {
  assert.equal(termDaysName('Fixed deposit', 91), '91 day fixed deposit');
  assert.equal(termDaysName('Fixed deposit', 182), '182 day fixed deposit');
  assert.equal(termDaysName('Treasury bill', 365), '365 day treasury bill');
  assert.equal(termDaysName('Fixed deposit', 45), '45 day fixed deposit');
});

test('the day count stays singular as a compound modifier', () => {
  // "a 91 day fixed deposit", not "91 days fixed deposit" — the same shape as
  // "a five year plan".
  assert.equal(termDaysName('Fixed deposit', 1), '1 day fixed deposit');
  assert.equal(termDaysName('Fixed deposit', 365), '365 day fixed deposit');
});

test('a term name never says zero days', () => {
  // A name is read by a person, so a rounding mishap must not print "0 days".
  assert.equal(termDaysName('Fixed deposit', 0), '1 day fixed deposit');
});

/* --------------------------------------------------------- rollover chips --- */

test('the rollover chips are day counts, because the interest is worked out in days', () => {
  assert.deepEqual([...ROLLOVER_CHOICES], [91, 182, 365]);
  // Never "3 months" or "1 year": the chip must name the number the money is
  // actually calculated on, and "1 year" beside a 365-day term reads as a
  // second product when it is the same one.
  assert.equal(rolloverChoiceLabel(91), '91 days');
  assert.equal(rolloverChoiceLabel(182), '182 days');
  assert.equal(rolloverChoiceLabel(365), '365 days');
  for (const d of ROLLOVER_CHOICES) {
    assert.match(rolloverChoiceLabel(d), /^\d+ days?$/);
    assert.doesNotMatch(rolloverChoiceLabel(d), /month|year/);
  }
});

test('a length that is not one of the chips reads as a day count', () => {
  assert.equal(rolloverChoiceLabel(45), '45 days');
  assert.equal(rolloverChoiceLabel(1), '1 day');
  assert.equal(rolloverChoiceLabel(0), '1 day', 'a length is never zero days');
});

test('a rollover offers the three fixed lengths plus the term\'s own, in order', () => {
  // A term's own length is a chip, because renewing for the same span is the
  // ordinary case — but it sits in its sorted place, not stuck on the front.
  // A 273-day deposit used to read "273 · 91 · 182 · 365", which looked like a
  // mistake; it reads "91 · 182 · 273 · 365" now.
  assert.deepEqual(rolloverChoices(273), [91, 182, 273, 365]);
  assert.deepEqual(rolloverChoices(45), [45, 91, 182, 365]);
  // A length that is already a chip does not get a second one.
  assert.deepEqual(rolloverChoices(365), [91, 182, 365]);
  assert.deepEqual(rolloverChoices(91), [91, 182, 365]);
  assert.equal(new Set(rolloverChoices(273)).size, 4, 'no duplicates');
});

/* ----------------------------------------------------------- term chains ---- */

const t = (id, extra = {}) => ({
  id,
  term: { principal: 1000, faceValue: 1010, start: '2026-01-01', maturity: '2026-04-01', ...extra },
});

test('a term that was never rolled is a chain of one', () => {
  const chains = termChains([t('a')]);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].active.id, 'a');
  assert.deepEqual(chains[0].matured, []);
});

test('a rolled chain is grouped under the term bought outright', () => {
  const chains = termChains([
    t('a', { rolledInto: 'b' }),
    t('b', { rolledFrom: 'a', rolledInto: 'c', start: '2026-04-01', maturity: '2026-07-01' }),
    t('c', { rolledFrom: 'b', start: '2026-07-01', maturity: '2026-10-01' }),
  ]);
  assert.equal(chains.length, 1, 'one card, not three rows');
  assert.deepEqual(chains[0].terms.map((h) => h.id), ['a', 'b', 'c'], 'oldest first');
  assert.equal(chains[0].active.id, 'c', 'the money is in the newest term');
  assert.deepEqual(chains[0].matured.map((h) => h.id), ['b', 'a'], 'records newest first');
});

test('a closed chain has no active term', () => {
  const chains = termChains([t('a', { redeemed: '2026-04-01' })]);
  assert.equal(chains[0].active, undefined, 'nothing is running');
  assert.deepEqual(chains[0].matured.map((h) => h.id), ['a'], 'the record is still shown');
});

test('two chains do not merge', () => {
  const chains = termChains([
    t('a', { rolledInto: 'b' }),
    t('b', { rolledFrom: 'a' }),
    t('x', { rolledInto: 'y' }),
    t('y', { rolledFrom: 'x' }),
  ]);
  assert.equal(chains.length, 2);
});

test('a chain whose successor was deleted keeps the survivor', () => {
  // `a` points at a holding that is gone. It is still a chain, not a lost row.
  const chains = termChains([t('a', { rolledInto: 'gone' })]);
  assert.equal(chains.length, 1);
  assert.equal(chains[0].terms[0].id, 'a');
});

test('a cycle does not hang the list', () => {
  // Hand-edited data can point two terms at each other. The walk stops.
  const chains = termChains([
    t('a', { rolledInto: 'b' }),
    t('b', { rolledFrom: 'a', rolledInto: 'a' }),
  ]);
  assert.ok(chains.length >= 1);
  assert.ok(chains[0].terms.length <= 2, 'the loop is cut');
});

test('a holding with no term is not a chain', () => {
  assert.deepEqual(termChains([{ id: 'stock' }]), []);
});

test('a term list shows one row per chain, not one per term', () => {
  const rows = termListRows([
    t('a', { rolledInto: 'b' }),
    t('b', { rolledFrom: 'a', rolledInto: 'c', start: '2026-04-01', maturity: '2026-07-01' }),
    t('c', { rolledFrom: 'b', start: '2026-07-01', maturity: '2026-10-01' }),
  ]);
  assert.deepEqual(rows.map((h) => h.id), ['c'], 'the row is the term the money is in now');
});

test('a closed chain still gets a row', () => {
  // The chain has ended, but the user must still be able to open it and see
  // what happened to the money.
  const rows = termListRows([
    t('a', { rolledInto: 'b' }),
    t('b', { rolledFrom: 'a', redeemed: '2026-07-01', start: '2026-04-01', maturity: '2026-07-01' }),
  ]);
  assert.deepEqual(rows.map((h) => h.id), ['b'], 'the most recent record stands in');
});

test('a list keeps its order and passes non-terms through', () => {
  const rows = termListRows([
    { id: 'stock1' },
    t('a', { rolledInto: 'b' }),
    t('b', { rolledFrom: 'a' }),
    { id: 'stock2' },
  ]);
  assert.deepEqual(rows.map((h) => h.id), ['stock1', 'b', 'stock2'],
    'the chain takes the position of its first term');
});

test('two separate chains each get a row', () => {
  const rows = termListRows([
    t('a'), t('x'),
  ]);
  assert.deepEqual(rows.map((h) => h.id), ['a', 'x']);
});

/* ---------------------- early withdrawal ---------------------- */

test('an early withdrawal pays the interest accrued to that day, not the face value', () => {
  const s = withdrawSplit(deposit, '2026-09-01');
  // 184 of the term's 365 days, so £450 x 184/365 = £226.85.
  assert.equal(s.principal, 10000, 'the principal always comes back whole');
  assert.equal(s.held, 226.85);
  assert.equal(s.penalty, 0);
  assert.equal(s.total, 10226.85, 'not the £10,450 the term would have paid at maturity');
});

test('the penalty is a share of the deposit and is settled to the penny', () => {
  // Ghanaian term deposits pay their interest upfront (discounted) or at
  // maturity, so there is no pot of earned interest for a charge to come out of:
  // the fee is levied on the money the bank was holding. Bank of Ghana's IRRB
  // guidance says the charge should at least cover the interest lost between the
  // withdrawal and maturity, which is routinely more than the term has earned.
  const s = withdrawSplit(deposit, '2026-09-01', 20);
  assert.equal(s.penalty, 2000, '20% of the £10,000 deposit');
  assert.equal(s.interest, 226.85, 'the interest earned is paid in full');
  assert.equal(s.total, 8226.85);
  assert.equal(s.total, s.principal + s.interest - s.penalty, 'the split always sums');
});

test('a charge larger than the interest comes off the capital', () => {
  const s = withdrawSplit(deposit, '2026-09-01', 3);
  assert.ok(s.penalty > s.held, '3% of £10,000 is £300, more than £226.85 earned');
  assert.equal(s.total, 9926.85, 'so less comes back than went in');
  assert.ok(s.total < s.principal, 'the deposit itself was touched');
});

test('a 100% charge returns the interest and nothing else', () => {
  const s = withdrawSplit(deposit, '2026-09-01', 100);
  assert.equal(s.penalty, 10000, 'the whole deposit');
  assert.equal(s.total, 226.85, 'and the interest earned is still paid');
});

test('the penalty is clamped to 0–100 however it is passed in', () => {
  assert.equal(withdrawSplit(deposit, '2026-09-01', -5).penalty, 0);
  assert.equal(withdrawSplit(deposit, '2026-09-01', 500).penalty, withdrawSplit(deposit, '2026-09-01', 100).penalty);
});

test('the charge can be a share of the interest, which never touches capital', () => {
  // The US certificate of deposit: days of interest, capped at the interest
  // earned. 100% is that cap, so the deposit comes back whole.
  const s = withdrawSplit(deposit, '2026-09-01', { base: 'interest', value: 100 }, 0);
  assert.equal(s.penalty, 226.85, 'the whole interest earned');
  assert.equal(s.total, 10000, 'and the deposit is untouched');
  const half = withdrawSplit(deposit, '2026-09-01', { base: 'interest', value: 50 }, 0);
  assert.equal(half.penalty, 113.43, 'half of it is half the interest');
});

test('the charge can be a plain amount, and cannot exceed the money there is', () => {
  const s = withdrawSplit(deposit, '2026-09-01', { base: 'amount', value: 35 }, 0);
  assert.equal(s.penalty, 35, 'the fee as it is written on the statement');
  assert.equal(s.total, 10191.85, 'the deposit, the interest, less the fee');
  const absurd = withdrawSplit(deposit, '2026-09-01', { base: 'amount', value: 999999 }, 0);
  assert.equal(absurd.penalty, 10226.85, 'capped at the money being given back');
  assert.equal(absurd.total, 0);
});

test('interest paid in advance is taken back to the day the money leaves', () => {
  // A discounted deposit has had its whole interest paid up front. Closed before
  // the term earned it, the unearned part goes back with the deposit — otherwise
  // a week-long holding would keep a year's interest as income.
  const s = withdrawSplit(deposit, '2026-09-01', 0, 450);
  assert.equal(s.held, 0, 'nothing is still held: it was all paid on day one');
  assert.equal(s.clawback, 223.15, '£450 paid less the £226.85 earned');
  assert.equal(s.total, 9776.85, 'the deposit less what goes back');
  assert.equal(s.total, s.principal - s.clawback, 'and the split still sums');
});

test('interest already credited to cash is neither paid twice nor penalised', () => {
  // £100 of the £226.85 accrued has already been posted to the account.
  const s = withdrawSplit(deposit, '2026-09-01', 0, 100);
  assert.equal(s.held, 126.85, 'only what the term still holds is owed');
  assert.equal(s.total, 10126.85);
});

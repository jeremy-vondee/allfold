/* Allfold — order sizing.

   Two jobs, both about the arithmetic a trade form has to do and neither about
   the screen: work out the third of {amount, quantity, price} when the user
   gives the other two, and add the FX conversion fee on top of a converted
   trade.

   The rule for the first is one sentence: the user fixes one side of the trade
   — the amount they want to spend, or the number of units they want — and the
   rest follows. Type an amount and the quantity follows from the price; type a
   quantity and the amount follows. Correcting the price moves the other side of
   whatever is fixed, never the fixed figure itself. A field that cannot be
   derived is left exactly as typed — never blanked, because blanking a figure
   the user entered to "help" them is the type of thing that loses data.

   The fee is here rather than in a screen because it is money. The rate is the
   user's own — set in Settings, pre-filled in the trade form from that setting —
   and nothing is assumed before they set it. It is applied to the *converted*
   amount, not the trade's own currency value, which is why a cross-currency buy
   costs slightly more than the headline. */

/** Which of amount/quantity the user is fixing. The price is never an anchor: it
    is the figure the market sets, not one the user chooses, so typing it always
    moves the other side of whatever is anchored. */
export type SizeAnchor = 'amount' | 'qty';

export interface SizeFields {
  amount: string;
  qty: string;
  price: string;
}

function parse(s: string): number | undefined {
  if (!s.trim()) return undefined;
  const v = Number.parseFloat(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(v) ? v : undefined;
}

function round(n: number, dp: number): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/** Trim a computed number to a plain string. Trailing zeros are dropped so a
    derived quantity reads "10", not "10.000000". */
function fmt(n: number): string {
  return String(Number(n.toFixed(8)));
}

/** Resolve the three fields so that, in the account's own money,

        amount = quantity × price × rate

    `amount` is the total in the *account's* currency — what the user is actually
    spending or receiving — while `price` is per unit in the *instrument's*
    currency, which is what the market quotes. `rate` converts one to the other,
    and is 1 for the ordinary same-currency trade. Skipping it would make a £200
    order of a $100 share come out as 2 units, which is £50 too much.

    `anchor` is which of the two the user is fixing — set when they type an
    amount, or when they type a quantity — and it is what makes the behaviour
    predictable once all three fields hold values. Editing the *price* keeps the
    anchor and recomputes the other side of it: if the user fixed an amount, the
    quantity moves; if they fixed a quantity, the amount moves. Without that,
    there is no way to tell a price correction from a change of size.

    Prices carry 4dp and quantities 8dp, finer than the feeds quote, so a derived
    figure never loses a real digit. Eight is the precision the brokers use for a
    fractional share (Trading 212) and the one crypto needs (a satoshi), and a
    quantity is the only figure here that can legitimately be that small. */
export function resolveSize(fields: SizeFields, anchor: SizeAnchor, rate = 1): SizeFields {
  const amount = parse(fields.amount);
  const qty = parse(fields.qty);
  const price = parse(fields.price);
  // The price expressed in the account's currency, so the arithmetic is all in
  // one currency. A non-positive rate is not usable and is treated as 1: the
  // caller has already shown the live rate, and a zero here would divide by zero.
  const r = Number.isFinite(rate) && rate > 0 ? rate : 1;
  const unit = price !== undefined ? price * r : undefined;

  if (anchor === 'amount') {
    // The amount is fixed. A price divides it into units; failing that, a known
    // quantity divides it into a price.
    if (amount !== undefined && unit !== undefined && unit > 0) {
      return { ...fields, qty: fmt(round(amount / unit, QTY_DP)) };
    }
    if (amount !== undefined && qty !== undefined && qty > 0) {
      return { ...fields, price: fmt(round(amount / (qty * r), 4)) };
    }
    return fields;
  }

  // The quantity is fixed. A price multiplies it into an amount; failing that, a
  // known amount divides it into a price.
  if (qty !== undefined && unit !== undefined) {
    return { ...fields, amount: fmt(round(qty * unit, 2)) };
  }
  if (qty !== undefined && qty > 0 && amount !== undefined) {
    return { ...fields, price: fmt(round(amount / (qty * r), 4)) };
  }
  return fields;
}

/** The price a buy implies, in the instrument's currency.

    A buy entered by hand has two facts the user knows — what they spent and how
    many shares they got — and the price is what those two imply:

        amount = qty × price × rate   ⟹   price = amount / (qty × rate)

    This is the one place that derivation lives, so the amount and the shares stay
    the facts and the price is always read back from them. Returns '' when it
    cannot be derived (no amount, no quantity, or a non-positive quantity), so the
    caller shows a blank price rather than inventing one. */
export function derivePrice(amount: string, qty: string, rate = 1): string {
  const a = parse(amount);
  const q = parse(qty);
  const r = Number.isFinite(rate) && rate > 0 ? rate : 1;
  if (a === undefined || q === undefined || q <= 0) return '';
  return fmt(round(a / (q * r), 4));
}

/* ---- Position sizing (the holding form) ----------------------------------

   The holding form's four boxes are not the trade form's three. A holding has a
   cost basis and a market value at once:

       amount invested = quantity × average price paid   (what it cost)
       current value   = quantity × current price        (what it is worth)

   So the pair that has to agree is amount/quantity/**average paid**, and the
   current price is independent — it says what the position is worth now and has
   no bearing on what it cost. That is the whole difference from `resolveSize`
   above, where the one price is the trade's own price and does double duty. The
   earlier form reused `resolveSize` here, which derived the quantity from the
   *current* price and never filled in the average at all, so an amount on its
   own could not complete a cost basis and the save was refused. */

export interface PositionFields {
  amount: string;
  qty: string;
  avg: string;
  price: string;
}

/** Which cost figure the user is fixing: the amount, the quantity, or the
    average paid. The current price is never an anchor — it is a market figure,
    not a size the user chooses. */
export type PositionAnchor = 'amount' | 'qty' | 'avg';

/** A quantity's precision, in decimal places. Eight, not six: a broker sells a
    fractional share to eight (Trading 212) and a coin is divisible to a satoshi,
    so six turned a real position into a rounded one. Money stays at two and a
    price at four — neither is divisible that far. */
export const QTY_DP = 8;

/** A quantity as text, for anything the user reads: a stat, a row, a form's
    initial value. `String(0.00000001)` is `"1e-8"` — the browser check for the
    eight-decimal change found exactly that in the holding's Units stat — so a
    small position is written out in full instead. `toFixed` never uses exponent
    notation, and the trailing zeros are trimmed so ten shares read "10". */
export function qtyText(n: number): string {
  if (!Number.isFinite(n)) return '';
  return n.toFixed(QTY_DP).replace(/\.?0+$/, '');
}

const money = (n: number): string => fmt(round(n, 2));
const units = (n: number): string => fmt(round(n, QTY_DP));
const per = (n: number): string => fmt(round(n, 4));

/** Keep the cost basis consistent as the user types: the figure they are fixing
    is the anchor and the one other figure that follows it is derived. A figure
    with no partner to derive from is left exactly as typed — never blanked.

    The current price is passed straight through. It is not part of the cost
    basis, so typing or correcting it never moves the amount, quantity or
    average; that only happens in `reconcilePosition`, at save, where a blank
    price falls back to the average (worth what you paid until you say
    otherwise). */
export function resolvePosition(f: PositionFields, anchor: PositionAnchor): PositionFields {
  const a = parse(f.amount);
  const q = parse(f.qty);
  const g = parse(f.avg);
  const p = parse(f.price);
  const out = { ...f };

  if (anchor === 'amount' && a !== undefined && a > 0) {
    if (q !== undefined && q > 0) out.avg = per(a / q);
    else if (g !== undefined && g > 0) out.qty = units(a / g);
    else if (p !== undefined && p > 0) {
      // An amount and a current price, no quantity: assume it was bought at
      // today's price, which is the only cost the two figures can agree on.
      out.avg = per(p);
      out.qty = units(a / p);
    }
  } else if (anchor === 'qty' && q !== undefined && q > 0) {
    if (g !== undefined && g >= 0) out.amount = money(q * g);
    else if (p !== undefined && p > 0) {
      out.avg = per(p);
      out.amount = money(q * p);
    } else if (a !== undefined && a > 0) out.avg = per(a / q);
  } else if (anchor === 'avg' && g !== undefined && g >= 0) {
    if (q !== undefined && q > 0) out.amount = money(q * g);
    else if (a !== undefined && a > 0) out.qty = units(a / g);
  }
  return out;
}

export type ReconciledPosition =
  | { ok: true; qty: number; avg: number; price: number }
  | { ok: false; error: string };

/** Turn the four boxes into the three numbers a holding stores, filling what the
    user left blank. This runs at save, so the common case — "I put £500 in" and
    nothing else — records a position instead of being refused.

    `quotePrice` is the instrument's live price, when the caller has one: a blank
    price box then divides the amount into shares instead of recording a single
    unit (see rule 4 and rule 5 below).

    The rules, in order, so the outcome is never ambiguous:

      1. quantity and average both given  — the cost basis is already complete.
      2. amount and quantity given        — average = amount / quantity.
      3. amount and average given         — quantity = amount / average.
      4. amount and current price given   — bought at today's price: average =
         the price, quantity = amount / price.
      5. amount alone                     — **one unit whose price is the
         amount**. There is no way to split an amount into units without a
         price, and inventing a share count would be a fiction; one unit that
         cost the amount is the honest placeholder, the same shape a fixed-term
         investment is stored in. The amount, and so the cost basis, is exact.
      6. quantity and current price given — bought at today's price: average =
         the price.

    A blank current price falls back to the average, so a fresh position shows no
    invented gain or loss: it is worth what it cost until a price says otherwise.
    Anything less than an amount, or a quantity and a price, is refused with a
    message that names what is missing. */
export function reconcilePosition(f: PositionFields, quotePrice?: number): ReconciledPosition {
  const a = parse(f.amount);
  const q = parse(f.qty);
  const g = parse(f.avg);
  /* A blank price box falls back to the market's own price when the caller has
     one, so "I put £500 in" of a £50 share records ten shares rather than one
     unit at £500. The fallback is a real quote, never an invention: with none,
     rule 5 below still stands. */
  const p = parse(f.price) ?? (quotePrice !== undefined && quotePrice > 0 ? quotePrice : undefined);

  let qty = q;
  let avg = g;

  if (q !== undefined && q > 0 && g !== undefined && g >= 0) {
    // 1 — nothing to derive.
  } else if (a !== undefined && a > 0 && q !== undefined && q > 0) {
    avg = a / q;
  } else if (a !== undefined && a > 0 && g !== undefined && g > 0) {
    qty = a / g;
  } else if (a !== undefined && a > 0 && p !== undefined && p > 0) {
    avg = p;
    qty = a / p;
  } else if (a !== undefined && a > 0) {
    qty = 1;
    avg = a;
  } else if (q !== undefined && q > 0 && p !== undefined && p > 0) {
    avg = p;
  } else {
    return { ok: false, error: 'Enter the amount invested, or a quantity and a price.' };
  }

  if (qty === undefined || !(qty > 0)) return { ok: false, error: 'Enter a quantity greater than zero.' };
  if (avg === undefined || !(avg >= 0)) return { ok: false, error: 'Enter a valid average price.' };
  const price = p !== undefined && p >= 0 ? p : avg;

  /* What is stored is a rounded figure, not a float's tail: 100 / 3 would
     otherwise persist as 33.333333333333336 and read back with fifteen digits
     in the quantity stat. Quantities to eight places, prices to four. */
  return { ok: true, qty: round(qty, QTY_DP), avg: round(avg, 4), price: round(price, 4) };
}

/** The FX fee on a converted amount, to 2dp. Always positive: it is a cost of
    converting, whether the trade is a buy or a sell.

    The rate is the user's own and is **required**: the app asks for it and
    remembers the answer, and until they give one the fee is zero. There is no
    assumed rate — inventing one would put a broker's charge on a trade the user
    never agreed to. */
export function fxFee(convertedAmount: number, rate: number): number {
  if (!Number.isFinite(convertedAmount) || !Number.isFinite(rate)) return 0;
  return round(Math.abs(convertedAmount) * rate, 2);
}

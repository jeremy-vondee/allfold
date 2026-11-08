/* Allfold — order sizing.

   Two jobs, both about the arithmetic a trade form has to do and neither about
   the screen: work out the third of {amount, quantity, price} when the user
   gives the other two, and add Trading 212's FX conversion fee on top of a
   converted trade.

   The rule for the first is one sentence: the user fixes one side of the trade
   — the amount they want to spend, or the number of units they want — and the
   rest follows. Type an amount and the quantity follows from the price; type a
   quantity and the amount follows. Correcting the price moves the other side of
   whatever is fixed, never the fixed figure itself. A field that cannot be
   derived is left exactly as typed — never blanked, because blanking a figure
   the user entered to "help" them is the kind of thing that loses data.

   The fee is here rather than in a screen because it is money: 0.15% on the
   converted amount, which is what Trading 212 charges on Invest and Stocks ISA.
   It is applied to the *converted* amount, not the trade's own currency value,
   which is why a cross-currency buy costs slightly more than the headline. */

/** Which of amount/quantity the user is fixing. The price is never an anchor: it
    is the figure the market sets, not one the user chooses, so typing it always
    moves the other side of whatever is anchored. */
export type SizeAnchor = 'amount' | 'qty';

export interface SizeFields {
  amount: string;
  qty: string;
  price: string;
}

/** Trading 212's FX conversion fee: 0.15% on the converted amount, charged on
    Invest and Stocks ISA. Stated here once so the figure has a name and a
    source, rather than being a literal buried in a form. */
export const T212_FX_FEE_RATE = 0.0015;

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

    Prices carry 4dp and quantities 6dp (fractional shares), finer than the feeds
    quote, so a derived figure never loses a real digit. */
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
      return { ...fields, qty: fmt(round(amount / unit, 6)) };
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

/** The FX fee on a converted amount, to 2dp. Always positive: it is a cost of
    converting, whether the trade is a buy or a sell. */
export function fxFee(convertedAmount: number, rate: number = T212_FX_FEE_RATE): number {
  if (!Number.isFinite(convertedAmount)) return 0;
  return round(Math.abs(convertedAmount) * rate, 2);
}

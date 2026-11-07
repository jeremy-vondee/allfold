/* Allfold — wallet templates.

   A blank "Add wallet" form asks a new user to invent a name, pick an icon from
   a grid and choose a colour before they can save anything. Templates remove
   that: one tap fills in the four fields with a sensible wallet for the job, and
   the user can still change every one of them afterwards.

   These are starting points, not categories. Nothing here is created until it is
   tapped, so an empty app stays empty. */

export interface WalletTemplate {
  name: string;
  emoji: string;
  tint: string;
  note: string;
  /** An investments wallet is separated from spending in the Invest tab. */
  investment?: boolean;
}

export const WALLET_TEMPLATES: readonly WalletTemplate[] = [
  {
    name: 'Everyday',
    emoji: '💳',
    tint: '#2f6bff',
    note: 'Day-to-day spending',
  },
  {
    name: 'Savings',
    emoji: '🏦',
    tint: '#12a150',
    note: 'Money set aside',
  },
  {
    name: 'Travel',
    emoji: '✈️',
    tint: '#00b8d9',
    note: 'Trips and holidays',
  },
  {
    name: 'Investments',
    emoji: '📈',
    tint: '#7b5cff',
    note: 'Stocks, funds and crypto',
    investment: true,
  },
];

/** The templates not already used, matched on name.

    Offering "Savings" to someone who already has a Savings wallet just leads to
    a name clash. Case-insensitive, because "savings" is the same wallet. */
export function remainingTemplates(
  existingNames: readonly string[],
  catalogue: readonly WalletTemplate[] = WALLET_TEMPLATES,
): WalletTemplate[] {
  const have = new Set(existingNames.map((n) => n.trim().toLowerCase()));
  return catalogue.filter((t) => !have.has(t.name.trim().toLowerCase()));
}

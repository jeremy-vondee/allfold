/* Allfold — an instrument's logo.

   One function, because a logo URL is built in one place or it drifts. Two
   things decide it:

   1. THE TICKER, WITH ITS VENUE. The same suffix that prices a holding names its
      logo (`BP` → `BP.L` on the LSE, `SAP` → `SAP.DE` on XETRA), so the two
      cannot disagree about which company a row is showing. That mapping is
      `yahooSymbol`, and it is reused rather than copied.

   2. THE PROXY, WHEN THERE IS ONE. Financial Modeling Prep serves the image and
      sends `access-control-allow-origin: *`, so the app could hotlink it — but a
      phone then tells a third party which stocks it holds. When the user has
      deployed the worker, the image is fetched through it instead, so the only
      host the app talks to is their own. Without a worker, the direct URL is
      still better than no logo: a monogram in place of every company is the
      common case, not an error state.

   A logo is decoration. Nothing here may throw, and a missing image falls back to
   the monogram the badge already draws. */

import { isCryptoVenue, yahooSymbol } from './yahooQuotes.ts';

/** The direct source, used when there is no proxy. */
export const LOGO_HOST = 'https://financialmodelingprep.com/image-stock';

/** The logo for one instrument, or undefined when there is nothing to look up.

    `proxy` is the user's Yahoo worker URL: with it, the image comes from there;
    without it, straight from the logo host. */
export function logoUrl(symbol: string, exchange?: string, proxy?: string): string | undefined {
  // A coin has no company mark; asking the logo host for one is a 404 and a
  // console error for a picture that does not exist.
  if (isCryptoVenue(exchange)) return undefined;
  const ticker = yahooSymbol(symbol, exchange);
  if (!ticker) return undefined;
  const base = (proxy ?? '').trim().replace(/\/+$/, '');
  const enc = encodeURIComponent(ticker);
  if (base) return `${base}/logo?symbol=${enc}`;
  return `${LOGO_HOST}/${enc}.png`;
}

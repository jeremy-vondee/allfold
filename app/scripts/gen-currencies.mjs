/* Allfold — generate currency metadata.

   Writes src/data/currencyMeta.ts from the platform's own ICU data, so the app
   carries every currency the rate feed can price, with correct names, symbols
   and decimal rules, without anyone maintaining a table by hand.

   Run with: node scripts/gen-currencies.mjs

   Why generate rather than read Intl at runtime: Hermes (React Native's engine)
   does not reliably provide Intl.DisplayNames on every platform and version, so
   depending on it would work in the browser and fail on a device. Node has full
   ICU, so everything is resolved here, once, and the result is committed. The
   output is plain data with no dependencies, which also means the web build and
   the app render identical figures.

   The currency list is the rate feed's own list. That is deliberate: offering a
   currency we cannot price would put an unconvertible entry in the picker. */

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '../src/data/currencyMeta.ts');

/** Every currency the feed prices (checked 2026-11-06). Sorted so regenerating
    does not churn the file. */
const CODES = [
  'AED','AFN','ALL','AMD','ANG','AOA','ARS','AUD','AWG','AZN','BAM','BBD','BDT','BGN','BHD','BIF','BMD','BND','BOB','BRL',
  'BSD','BTN','BWP','BYN','BZD','CAD','CDF','CHF','CLF','CLP','CNH','CNY','COP','CRC','CUP','CVE','CZK','DJF','DKK','DOP',
  'DZD','EGP','ERN','ETB','EUR','FJD','FKP','FOK','GBP','GEL','GGP','GHS','GIP','GMD','GNF','GTQ','GYD','HKD','HNL','HRK',
  'HTG','HUF','IDR','ILS','IMP','INR','IQD','IRR','ISK','JEP','JMD','JOD','JPY','KES','KGS','KHR','KID','KMF','KRW','KWD',
  'KYD','KZT','LAK','LBP','LKR','LRD','LSL','LYD','MAD','MDL','MGA','MKD','MMK','MNT','MOP','MRU','MUR','MVR','MWK','MXN',
  'MYR','MZN','NAD','NGN','NIO','NOK','NPR','NZD','OMR','PAB','PEN','PGK','PHP','PKR','PLN','PYG','QAR','RON','RSD','RUB',
  'RWF','SAR','SBD','SCR','SDG','SEK','SGD','SHP','SLE','SLL','SOS','SRD','SSP','STN','SYP','SZL','THB','TJS','TMT','TND',
  'TOP','TRY','TTD','TVD','TWD','TZS','UAH','UGX','USD','UYU','UZS','VES','VND','VUV','WST','XAF','XCD','XCG','XDR','XOF',
  'XPF','YER','ZAR','ZMW','ZWG','ZWL',
];

/** ICU has no display name for a handful of small-territory currencies and
    returns the code itself. Supplied here so the picker never shows a bare
    three-letter code where a name belongs. */
const NAME_OVERRIDES = {
  FOK: 'Faroese Króna',
  GGP: 'Guernsey Pound',
  IMP: 'Manx Pound',
  JEP: 'Jersey Pound',
  KID: 'Kiribati Dollar',
  TVD: 'Tuvaluan Dollar',
};

/** Whether a currency's symbol is written after the amount.

    Derived from ICU rather than assumed. An earlier version hard-coded naira and
    yen as symbol-after, carried over from the prototype's "1,850,000.00 ₦" —
    which is wrong. ICU places the symbol first for all 166 currencies in en-GB,
    and en-GB is the locale this app formats in. Hard-coding two exceptions made
    the two most visible currencies in the demo the two that were wrong.

    Kept as a derivation rather than deleted, so a locale that does put the
    symbol last is still handled by regenerating. */
function symbolGoesAfter(code) {
  const parts = new Intl.NumberFormat('en-GB', { style: 'currency', currency: code })
    .formatToParts(1234.5);
  const symbolAt = parts.findIndex((p) => p.type === 'currency');
  const numberAt = parts.findIndex((p) => p.type === 'integer');
  return symbolAt > numberAt;
}

/** Flag shown beside a currency. Several currencies share a territory and the
    euro is not a country, so this cannot be derived from the code. */
/* A flag for every currency, including the ones no single country owns. The
   five shared currencies borrow the flag of the union's seat or its largest
   member — the CFA francs Cameroon (XAF) and Côte d'Ivoire (XOF), the CFP franc
   French Polynesia (XPF), the East Caribbean dollar Antigua (XCD) — because a
   globe or a bank glyph read as "no flag" rather than "no single country". The
   IMF's Special Drawing Right takes the UN flag for the same reason. */
const FLAGS = {
  AED: '🇦🇪', AFN: '🇦🇫', ALL: '🇦🇱', AMD: '🇦🇲', ANG: '🇨🇼', AOA: '🇦🇴', ARS: '🇦🇷', AUD: '🇦🇺',
  AWG: '🇦🇼', AZN: '🇦🇿', BAM: '🇧🇦', BBD: '🇧🇧', BDT: '🇧🇩', BGN: '🇧🇬', BHD: '🇧🇭', BIF: '🇧🇮',
  BMD: '🇧🇲', BND: '🇧🇳', BOB: '🇧🇴', BRL: '🇧🇷', BSD: '🇧🇸', BTN: '🇧🇹', BWP: '🇧🇼', BYN: '🇧🇾',
  BZD: '🇧🇿', CAD: '🇨🇦', CDF: '🇨🇩', CHF: '🇨🇭', CLF: '🇨🇱', CLP: '🇨🇱', CNH: '🇨🇳', CNY: '🇨🇳',
  COP: '🇨🇴', CRC: '🇨🇷', CUP: '🇨🇺', CVE: '🇨🇻', CZK: '🇨🇿', DJF: '🇩🇯', DKK: '🇩🇰', DOP: '🇩🇴',
  DZD: '🇩🇿', EGP: '🇪🇬', ERN: '🇪🇷', ETB: '🇪🇹', EUR: '🇪🇺', FJD: '🇫🇯', FKP: '🇫🇰', FOK: '🇫🇴',
  GBP: '🇬🇧', GEL: '🇬🇪', GGP: '🇬🇬', GHS: '🇬🇭', GIP: '🇬🇮', GMD: '🇬🇲', GNF: '🇬🇳', GTQ: '🇬🇹',
  GYD: '🇬🇾', HKD: '🇭🇰', HNL: '🇭🇳', HRK: '🇭🇷', HTG: '🇭🇹', HUF: '🇭🇺', IDR: '🇮🇩', ILS: '🇮🇱',
  IMP: '🇮🇲', INR: '🇮🇳', IQD: '🇮🇶', IRR: '🇮🇷', ISK: '🇮🇸', JEP: '🇯🇪', JMD: '🇯🇲', JOD: '🇯🇴',
  JPY: '🇯🇵', KES: '🇰🇪', KGS: '🇰🇬', KHR: '🇰🇭', KID: '🇰🇮', KMF: '🇰🇲', KRW: '🇰🇷', KWD: '🇰🇼',
  KYD: '🇰🇾', KZT: '🇰🇿', LAK: '🇱🇦', LBP: '🇱🇧', LKR: '🇱🇰', LRD: '🇱🇷', LSL: '🇱🇸', LYD: '🇱🇾',
  MAD: '🇲🇦', MDL: '🇲🇩', MGA: '🇲🇬', MKD: '🇲🇰', MMK: '🇲🇲', MNT: '🇲🇳', MOP: '🇲🇴', MRU: '🇲🇷',
  MUR: '🇲🇺', MVR: '🇲🇻', MWK: '🇲🇼', MXN: '🇲🇽', MYR: '🇲🇾', MZN: '🇲🇿', NAD: '🇳🇦', NGN: '🇳🇬',
  NIO: '🇳🇮', NOK: '🇳🇴', NPR: '🇳🇵', NZD: '🇳🇿', OMR: '🇴🇲', PAB: '🇵🇦', PEN: '🇵🇪', PGK: '🇵🇬',
  PHP: '🇵🇭', PKR: '🇵🇰', PLN: '🇵🇱', PYG: '🇵🇾', QAR: '🇶🇦', RON: '🇷🇴', RSD: '🇷🇸', RUB: '🇷🇺',
  RWF: '🇷🇼', SAR: '🇸🇦', SBD: '🇸🇧', SCR: '🇸🇨', SDG: '🇸🇩', SEK: '🇸🇪', SGD: '🇸🇬', SHP: '🇸🇭',
  SLE: '🇸🇱', SLL: '🇸🇱', SOS: '🇸🇴', SRD: '🇸🇷', SSP: '🇸🇸', STN: '🇸🇹', SYP: '🇸🇾', SZL: '🇸🇿',
  THB: '🇹🇭', TJS: '🇹🇯', TMT: '🇹🇲', TND: '🇹🇳', TOP: '🇹🇴', TRY: '🇹🇷', TTD: '🇹🇹', TVD: '🇹🇻',
  TWD: '🇹🇼', TZS: '🇹🇿', UAH: '🇺🇦', UGX: '🇺🇬', USD: '🇺🇸', UYU: '🇺🇾', UZS: '🇺🇿', VES: '🇻🇪',
  VND: '🇻🇳', VUV: '🇻🇺', WST: '🇼🇸', XAF: '🇨🇲', XCD: '🇦🇬', XCG: '🇨🇼', XDR: '🇺🇳', XOF: '🇨🇮',
  XPF: '🇵🇫', YER: '🇾🇪', ZAR: '🇿🇦', ZMW: '🇿🇲', ZWG: '🇿🇼', ZWL: '🇿🇼',
};

const displayNames = new Intl.DisplayNames(['en'], { type: 'currency' });

/** Resolve one currency to the metadata the app needs. */
function resolveCurrency(code) {
  const nf = new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: code,
    currencyDisplay: 'narrowSymbol',
  });

  // The symbol is whatever ICU puts in the currency slot. A currency with no
  // distinct glyph falls back to its code, which is still a correct label.
  const symbol = nf.formatToParts(0).find((p) => p.type === 'currency')?.value ?? code;

  let name = NAME_OVERRIDES[code];
  if (!name) {
    const resolved = displayNames.of(code);
    name = resolved && resolved !== code ? resolved : code;
  }

  return {
    code,
    name,
    symbol,
    flag: FLAGS[code] ?? '🏳️',
    // How many decimals this currency actually uses. 32 of them use none, so
    // "¥52,000.00" would be wrong; this is the number that prevents it.
    decimals: nf.resolvedOptions().maximumFractionDigits,
    symbolAfter: symbolGoesAfter(code),
  };
}

const entries = CODES.map(resolveCurrency);
const symbolIsCode = entries.filter((e) => e.symbol === e.code).map((e) => e.code);

const out = [];
out.push('/* Allfold — currency metadata. GENERATED — do not edit by hand.');
out.push(' *');
out.push(' * Produced by scripts/gen-currencies.mjs from the platform ICU data, so names,');
out.push(' * symbols and decimal rules are authoritative rather than hand-typed. Regenerate');
out.push(' * after the rate feed adds a currency:');
out.push(' *');
out.push(' *     node scripts/gen-currencies.mjs');
out.push(' *');
out.push(` * ${entries.length} currencies.`);
out.push(' *');
out.push(' * Committed rather than resolved at runtime because Hermes does not reliably');
out.push(' * provide Intl.DisplayNames on every device, and because a fixed table makes the');
out.push(' * web build and the app render identical figures.');
out.push(' */');
out.push('');
out.push("import type { CurrencyCode, CurrencyInfo } from '../types.ts';");
out.push('');
out.push('/** Every currency the rate feed can price, so the picker never offers one we');
out.push('    cannot convert. Keyed by ISO 4217 code. */');
out.push('export const CURRENCY_META: Record<CurrencyCode, CurrencyInfo> = {');
for (const e of entries) {
  const after = e.symbolAfter ? ', symbolAfter: true' : '';
  out.push(
    `  ${e.code}: { name: ${JSON.stringify(e.name)}, symbol: ${JSON.stringify(e.symbol)}, ` +
    `flag: ${JSON.stringify(e.flag)}, decimals: ${e.decimals}${after} },`,
  );
}
out.push('};');
out.push('');
out.push('/** Every code, in the order the picker shows them. */');
out.push('export const CURRENCY_CODES: CurrencyCode[] = [');
for (let i = 0; i < entries.length; i += 8) {
  out.push('  ' + entries.slice(i, i + 8).map((e) => `'${e.code}'`).join(', ') + ',');
}
out.push('];');
out.push('');

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, out.join('\n'), 'utf8');

const byDecimals = {};
for (const e of entries) byDecimals[e.decimals] = (byDecimals[e.decimals] ?? 0) + 1;

console.log(`Wrote ${OUT}`);
console.log(`  currencies:         ${entries.length}`);
console.log(`  decimals spread:    ${JSON.stringify(byDecimals)}`);
console.log(`  symbol-after:       ${entries.filter((e) => e.symbolAfter).map((e) => e.code).join(', ') || '(none)'}`);
console.log(`  name overrides:     ${Object.keys(NAME_OVERRIDES).join(', ')}`);
console.log(`  no flag (fallback): ${entries.filter((e) => e.flag === '🏳️').map((e) => e.code).join(', ') || 'none'}`);
console.log(`  symbol is the code: ${symbolIsCode.join(', ') || 'none'}`);

/* Allfold — a quoted holding's chart carries a grey dashed purchase-cost line
   labelled with the first purchase date.

   The owner named stocks, ETFs, commodities and crypto. The line is a reference
   rule on the shared sparkline, fed by the holding page; the portfolio chart
   passes no reference and stays as it was. */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const charts = readFileSync('src/ui/charts.tsx', 'utf8');
const holding = readFileSync('src/screens/HoldingScreen.tsx', 'utf8');

test('the shared chart can draw a dashed horizontal reference rule with no label', () => {
  assert.match(charts, /reference\?: number/, 'the reference value is an optional prop');
  assert.match(charts, /strokeDasharray="5 4"/, 'the rule is dashed');
  assert.doesNotMatch(charts, /referenceLabel/, 'the owner removed the date label; the line stays');
});

test('the holding page passes the converted cost for the named types', () => {
  assert.match(holding, /\['Stock', 'ETF', 'Commodity', 'Crypto'\]\.includes\(h\.type\)/, 'the four named instrument types');
  assert.match(holding, /conv\(cost, h\.currency, app\.displayCurrency/, 'cost converts into the chart currency');
  assert.match(holding, /<PortfolioCurve[\s\S]*reference=\{costReference\}\s*\/>/, 'the curve receives the line without a label');
});

test('the portfolio curve does not invent a reference of its own', () => {
  // The Invest screen calls PortfolioCurve with points only; the reference is
  // optional, so the portfolio chart is unchanged.
  const invest = readFileSync('src/screens/InvestScreen.tsx', 'utf8');
  assert.doesNotMatch(invest, /reference=/, 'no cost line on the whole-portfolio chart');
});

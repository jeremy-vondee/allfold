/* Allfold — charts.

   Ported from the prototype's charts.js: the donut, the sparkline, the trend
   chart, and the legend. The prototype builds these as SVG strings; here they
   are SVG components, which is the same drawing expressed the React Native way.

   The donut is arcs with a dash offset — the standard technique, and the reason
   no chart library is needed. */

import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect, Text as SvgText } from 'react-native-svg';

import { donutFigureSize } from '../logic/money';
import { font, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text } from './Text';
import { MaybeHidden } from './components';

export interface Part {
  name: string;
  value: number;
  color: string;
}

/** The allocation colours, shared so a category keeps the same colour wherever
    it appears — the donut, the legend, and the insight bars. */
export const CHART_COLORS = [
  '#2f6bff', '#12a150', '#7b5cff', '#f5a524', '#e5484d', '#00b8d9',
];

/** Colours by instrument kind, matching the prototype's allocationByKind. */
export const KIND_COLORS: Record<string, string> = {
  Stock: '#2f6bff',
  ETF: '#00c805',
  Fund: '#7b5cff',
  'Money market': '#00b8d9',
  Crypto: '#f5a524',
  Bond: '#e5484d',
  'Fixed deposit': '#12a150',
  'Treasury bill': '#8b5cf6',
};

/** Colours by sector, for the sector view of the allocation pie. Kept distinct
    from the kind colours so a slice means the same thing whichever grouping is
    on screen, and the same sector keeps its colour across reruns. Anything the
    map does not name (a sector the catalogue adds later, or Unclassified) falls
    back to the neutral grey in `allocationBySector`. */
export const SECTOR_COLORS: Record<string, string> = {
  Technology: '#2f6bff',
  Financials: '#00b8d9',
  'Health care': '#12a150',
  Energy: '#f5a524',
  'Consumer discretionary': '#7b5cff',
  'Communication services': '#e5484d',
  Industrials: '#8b5cf6',
  'Consumer staples': '#0ea5e9',
  Utilities: '#84cc16',
  'Real estate': '#ec4899',
  Materials: '#14b8a6',
  Diversified: '#667085',
  'Money market': '#00c805',
  Crypto: '#f59e0b',
};

export function Donut({
  parts,
  centerValue,
  centerLabel,
  size = 150,
}: {
  parts: Part[];
  centerValue: string;
  centerLabel: string;
  size?: number;
}) {
  const { palette: p } = useTheme();
  const total = parts.reduce((s, x) => s + x.value, 0) || 1;
  const R = 60;
  const C = 2 * Math.PI * R;
  let offset = 0;

  return (
    <View style={{ width: size, height: size }}>
      {/* The ring itself is a figure — its arc lengths are the proportions — so
          it blurs with the centre and the legend. */}
      <MaybeHidden>
        <Svg viewBox="0 0 150 150" width={size} height={size}>
          {parts.map((part, i) => {
            const len = (part.value / total) * C;
            const el = (
              <Circle
                key={i}
                cx={75}
                cy={75}
                r={R}
                fill="none"
                stroke={part.color}
                strokeWidth={20}
                strokeDasharray={`${len} ${C - len}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 75 75)"
                strokeLinecap="butt"
              />
            );
            offset += len;
            return el;
          })}
        </Svg>
      </MaybeHidden>
      <View style={s.donutCenter} pointerEvents="none">
        <MaybeHidden>
          {/* Sized from the text, not left to adjustsFontSizeToFit: that prop
              does nothing on the web build, so a long figure (₦1,850,000.00)
              was clipped by the maxWidth and read as off-centre rather than
              small. A measured size is the same on both platforms. */}
          <Text
            style={[s.donutValue, { color: p.text, fontSize: donutFigureSize(centerValue, size) }]}
            numberOfLines={1}
          >
            {centerValue}
          </Text>
        </MaybeHidden>
        <Text style={[s.donutLabel, { color: p.text2 }]}>{centerLabel}</Text>
      </View>
    </View>
  );
}

export function Legend({ parts, stacked = false }: { parts: Part[]; stacked?: boolean }) {
  const { palette: p } = useTheme();
  const total = parts.reduce((s, x) => s + x.value, 0) || 1;
  return (
    <View style={[s.legend, stacked && s.legendStacked]}>
      {parts.map((part, i) => (
        <View key={i} style={s.legendRow}>
          <View style={[s.legendDot, { backgroundColor: part.color }]} />
          <Text style={[s.legendName, { color: p.text }]} numberOfLines={1}>
            {part.name}
          </Text>
          <MaybeHidden>
            {/* Stacked is the Trading 212 layout: the ring on top, the weights
                listed underneath, with the percentage carrying the weight the
                muted side-by-side legend does not. */}
            <Text style={[s.legendPct, stacked && s.legendPctStrong, { color: stacked ? p.text : p.text2 }]}>
              {((part.value / total) * 100).toFixed(0)}%
            </Text>
          </MaybeHidden>
        </View>
      ))}
    </View>
  );
}

/** A filled line, for the portfolio trend. With a `compare` series the area
    between the two lines is filled — that band is the gain, and it collapses to
    nothing wherever the two lines meet — and both series are drawn on the *same*
    scale, scaled to both together rather than each to itself, or the cost line
    would not line up with the value line above it. */
export function Sparkline({
  points,
  compare,
  up = true,
  width = 320,
  height = 90,
}: {
  points: number[];
  compare?: number[];
  up?: boolean;
  width?: number;
  height?: number;
}) {
  const { palette: p } = useTheme();
  const all = compare ? [...points, ...compare] : points;
  const min = Math.min(...all);
  const max = Math.max(...all);
  const range = max - min || 1;
  const color = up ? p.pos : p.neg;

  const at = (arr: number[]) =>
    arr.map((v, i) => ({ x: (i / (arr.length - 1)) * width, y: height - ((v - min) / range) * (height - 14) - 7 }));
  const line = (pts: { x: number; y: number }[]) => pts.map((pt, i) => `${i ? 'L' : 'M'}${pt.x},${pt.y}`).join(' ');

  const vp = at(points);
  const cp = compare ? at(compare) : [];
  const d = line(vp);
  // Along the value line, then back along the cost line reversed, closed: the
  // band between them. It has no area where the two lines meet, so it vanishes
  // rather than drawing a rule the eye would read as a stray mark.
  const band = cp.length ? `${d} ${[...cp].reverse().map((pt) => `L${pt.x},${pt.y}`).join(' ')} Z` : '';

  return (
    <MaybeHidden>
      <Svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none">
        {band ? (
          <Path d={band} fill={color} opacity={0.18} />
        ) : (
          <Path d={`${d} L${width},${height} L0,${height} Z`} fill={color} opacity={0.12} />
        )}
        {cp.length ? (
          <Path d={line(cp)} fill="none" stroke={p.text3} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
        ) : null}
        <Path d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      </Svg>
    </MaybeHidden>
  );
}

export type TrendStyle = 'Bars' | 'Grouped bars' | 'Lines' | 'Area' | 'Stacked';
export const TREND_STYLES: TrendStyle[] = ['Bars', 'Grouped bars', 'Lines', 'Area', 'Stacked'];

export interface TrendPoint {
  key: string;
  income: number;
  expense: number;
}

/** Income against expense per month, in five styles. */
export function TrendChart({
  data,
  style,
  height = 130,
}: {
  data: TrendPoint[];
  style: TrendStyle;
  height?: number;
}) {
  const { palette: p } = useTheme();
  const width = 320;
  const max = Math.max(...data.map((d) => Math.max(d.income, d.expense)), 1);
  const pad = 6;
  const slot = (width - pad * 2) / Math.max(data.length, 1);

  if (style === 'Bars' || style === 'Stacked') {
    const stack = style === 'Stacked';
    return (
      <MaybeHidden>
        <Svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height}>
          {data.map((d, i) => {
            const x = pad + i * slot;
            const bw = slot * (stack ? 0.62 : 0.3);
            const ih = (d.income / max) * (height - 24);
            const eh = (d.expense / max) * (height - 24);
            const base = height - 18;
            return (
              <React.Fragment key={i}>
                {stack ? (
                  <>
                    <Rect x={x + slot / 2 - bw / 2} y={base - ih} width={bw} height={ih} rx={4} fill={p.pos} opacity={0.85} />
                    <Rect x={x + slot / 2 - bw / 2} y={base - ih - eh} width={bw} height={eh} rx={4} fill={p.neg} opacity={0.85} />
                  </>
                ) : (
                  <>
                    <Rect x={x + slot / 2 - bw - 1} y={base - ih} width={bw} height={ih} rx={4} fill={p.pos} opacity={0.85} />
                    <Rect x={x + slot / 2 + 1} y={base - eh} width={bw} height={eh} rx={4} fill={p.neg} opacity={0.85} />
                  </>
                )}
                <SvgText x={x + slot / 2} y={height - 4} fontSize={12} fill={p.text2} textAnchor="middle">
                  {d.key}
                </SvgText>
              </React.Fragment>
            );
          })}
        </Svg>
      </MaybeHidden>
    );
  }

  // Lines and Area share the path; Area fills underneath.
  const line = (get: (d: TrendPoint) => number) =>
    data
      .map((d, i) => {
        const x = pad + i * slot + slot / 2;
        const y = height - 18 - (get(d) / max) * (height - 24);
        return `${i ? 'L' : 'M'}${x},${y}`;
      })
      .join(' ');

  const incomePath = line((d) => d.income);
  const expensePath = line((d) => d.expense);

  return (
    <MaybeHidden>
    <Svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height}>
      {style === 'Area' ? (
        <>
          <Path d={`${incomePath} L${width - pad},${height - 18} L${pad},${height - 18} Z`} fill={p.pos} opacity={0.15} />
          <Path d={`${expensePath} L${width - pad},${height - 18} L${pad},${height - 18} Z`} fill={p.neg} opacity={0.15} />
        </>
      ) : null}
      <Path d={incomePath} fill="none" stroke={p.pos} strokeWidth={2.5} strokeLinejoin="round" />
      <Path d={expensePath} fill="none" stroke={p.neg} strokeWidth={2.5} strokeLinejoin="round" />
      {data.map((d, i) => (
        <SvgText
          key={i}
          x={pad + i * slot + slot / 2}
          y={height - 4}
          fontSize={12}
          fill={p.text2}
          textAnchor="middle"
        >
          {d.key}
        </SvgText>
      ))}
    </Svg>
    </MaybeHidden>
  );
}

const s = StyleSheet.create({
  donutCenter: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  donutValue: { fontSize: 18, fontFamily: font.bold, textAlign: 'center' },
  donutLabel: { fontSize: type.tiny, marginTop: 1 },
  legend: { flex: 1, minWidth: 0 },
  legendStacked: { flex: 0, width: '100%', marginTop: 16 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  legendName: { flex: 1, fontSize: type.small },
  legendPct: { fontSize: type.small, fontVariant: ['tabular-nums'] },
  legendPctStrong: { fontFamily: font.bold },
});

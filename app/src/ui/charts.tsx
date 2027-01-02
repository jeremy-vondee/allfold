/* Allfold — charts.

   Ported from the prototype's charts.js: the donut, the sparkline, the trend
   chart, and the legend. The prototype builds these as SVG strings; here they
   are SVG components, which is the same drawing expressed the React Native way.

   The donut is arcs with a dash offset — the standard technique, and the reason
   no chart library is needed. */

import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Polyline, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { directionRuns, pathLength, placeSeries, smoothPath } from '../logic/chartPath';
import { axisScale } from '../logic/chartAxis';
import { donutFigureSize, figure } from '../logic/money';
import type { CurrencyCode } from '../types';
import { font, type } from './theme';
import { useTheme } from './ThemeProvider';
import { Text } from './Text';
import { MaybeHidden } from './components';
import { useReducedMotion } from './a11y';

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

/** Colours by instrument type, matching the prototype's allocationByType. */
export const TYPE_COLORS: Record<string, string> = {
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
    from the type colours so a slice means the same thing whichever grouping is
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

export function Legend({ parts, stacked = false, onPress, formatValue, chevron }: {
  parts: Part[];
  stacked?: boolean;
  /** A legend row that opens something. The name stays the accessible label, so
      a screen reader reads the category rather than the shape. */
  onPress?: (index: number) => void;
  /** The figure beside the weight. A ring that only says "77%" leaves the user
      to work the money out; the row carries both, as a statement does. */
  formatValue?: (part: Part) => string;
  chevron?: boolean;
}) {
  const { palette: p } = useTheme();
  const total = parts.reduce((s, x) => s + x.value, 0) || 1;
  const Row = onPress ? Pressable : View;
  return (
    <View style={[s.legend, stacked && s.legendStacked]}>
      {parts.map((part, i) => (
        <Row
          key={i}
          style={s.legendRow}
          {...(onPress ? { onPress: () => onPress(i), accessibilityRole: 'button' as const } : {})}
        >
          <View style={[s.legendDot, { backgroundColor: part.color }]} />
          <Text style={[s.legendName, { color: p.text }]} numberOfLines={1}>
            {part.name}
          </Text>
          <MaybeHidden>
            {formatValue ? (
              <Text style={[s.legendValue, { color: p.text }]} numberOfLines={1}>
                {formatValue(part)}
              </Text>
            ) : null}
            {/* Stacked is the Trading 212 layout: the ring on top, the weights
                listed underneath, with the percentage carrying the weight the
                muted side-by-side legend does not. */}
            <Text style={[s.legendPct, stacked && !formatValue && s.legendPctStrong, { color: stacked && !formatValue ? p.text : p.text2 }]}>
              {((part.value / total) * 100).toFixed(0)}%
            </Text>
            {chevron ? <Text style={[s.legendChev, { color: p.text3 }]}>›</Text> : null}
          </MaybeHidden>
        </Row>
      ))}
    </View>
  );
}

/* ---------- the reveal ---------- */

/** The draw-on reveal every chart uses.

    Two motions, one idea: the card settles as the line arrives. On a device the
    line is dashed at its own length and the dash offset runs to zero, so it
    looks drawn left to right; in the browser the SVG dash offset is not driven
    by `Animated` reliably, and a line whose dash never lifts is an invisible
    line — so there the whole chart fades and rises instead. Both are dropped
    under reduced motion, and in that case the chart is simply there. */
function useReveal(trigger: string, length: number, enabled = true) {
  const reduce = useReducedMotion();
  const fade = useRef(new Animated.Value(1)).current;
  const rise = useRef(new Animated.Value(0)).current;
  const dash = useRef(new Animated.Value(0)).current;
  const draw = Platform.OS !== 'web';

  useEffect(() => {
    // A chart that is already on screen when its data changes — a window switch,
    // a refresh — swaps its line in place. Replaying the draw-in there reads as
    // the screen re-rendering, not as the figure arriving.
    if (!enabled) {
      fade.setValue(1);
      rise.setValue(0);
      dash.setValue(0);
      return;
    }
    if (reduce) {
      fade.setValue(1);
      rise.setValue(0);
      dash.setValue(0);
      return;
    }
    fade.setValue(0);
    rise.setValue(1);
    if (draw) dash.setValue(length);
    const anim = Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.timing(rise, { toValue: 0, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      ...(draw
        ? [Animated.timing(dash, { toValue: 0, duration: 620, easing: Easing.out(Easing.cubic), useNativeDriver: false })]
        : []),
    ]);
    anim.start();
    return () => anim.stop();
  }, [trigger, length, reduce, draw, fade, rise, dash, enabled]);

  return {
    fade,
    rise,
    draw,
    /** What a line's dash props should be, or nothing when the browser is
        fading instead. */
    dashProps: draw ? { strokeDasharray: [length, length], strokeDashoffset: dash } : {},
  };
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/* ---------- the portfolio value line ---------- */

/** The portfolio value over time: a soft curve with the band under it, the money
    put in drawn as a faint rule beneath, and the line itself coloured by which
    way it is going — green where the value rises, red where it falls.

    Direction is the whole point of this chart. A single colour would say "this
    is the value" and nothing about the movement, and a portfolio that is up
    overall but has just dropped 8% is a fact the line should show. The runs come
    from `directionRuns`, so the colour changes exactly where the value turns,
    and both colours are the theme's own gain/loss pair. */
function SparklineView({
  points,
  compare,
  width = 320,
  height = 90,
  color,
  animate = true,
  reference,
  referenceLabel,
}: {
  points: number[];
  compare?: number[];
  width?: number;
  height?: number;
  /** Off for a chart that is already on screen and only changing its window. */
  animate?: boolean;
  /** One colour for the whole line. Without it the line is green where it rose
      and red where it fell, which is right for a cash-flow chart and wrong for a
      price chart, where one series has one colour and the direction is the
      shape. */
  color?: string;
  /** A horizontal reference rule in the same units as the points — a holding's
      purchase cost. It joins the scale so the rule never draws outside. */
  reference?: number;
  /** The label drawn at the right end of the reference rule (the purchase date). */
  referenceLabel?: string;
}) {
  const { palette: p } = useTheme();
  // Gradient ids are document-global in SVG, so two charts on one screen would
  // otherwise share the first one's fill — green where the second is falling.
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const fillId = `spark-${uid}`;
  const all = compare ? [...points, ...compare] : [...points];
  if (Number.isFinite(reference)) all.push(reference as number);
  const min = Math.min(...all);
  const max = Math.max(...all);
  // The same y mapping placeSeries uses (top 8, bottom 6), for the reference rule.
  const refY = Number.isFinite(reference)
    ? height - 6 - (((reference as number) - min) / (max - min || 1)) * (height - 14)
    : null;

  // A small side pad so the end marker is drawn inside the box rather than
  // clipped in half by the viewBox edge.
  const at = (arr: number[]) =>
    placeSeries(arr, { width, height, min, max, top: 8, bottom: 6, pad: 8 });
  const vp = at(points);
  const cp = compare ? at(compare) : [];
  const runs = directionRuns(points);
  const overall = color ?? (points.length > 1 && points[points.length - 1] < points[0] ? p.neg : p.pos);
  const { fade, rise, dashProps } = useReveal(
    `${points.length}:${points[points.length - 1]}:${min}:${max}`,
    pathLength(vp),
    animate,
  );

  // Nothing to draw: a series of fewer than two points has no shape. Returning
  // early after the hooks (never before) keeps the hook order stable and stops
  // the path arithmetic below reading `vp[-1]` and taking the screen with it.
  if (points.length < 2) return null;

  return (
    <MaybeHidden>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }] }}>
        <Svg viewBox={`0 0 ${width} ${height}`} width="100%" height={height} preserveAspectRatio="none">
          <Defs>
            <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={overall} stopOpacity={0.3} />
              <Stop offset="1" stopColor={overall} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={`${smoothPath(vp)} L${vp[vp.length - 1][0]},${height} L${vp[0][0]},${height} Z`} fill={`url(#${fillId})`} />
          {refY !== null ? (
            <Line
              x1={8}
              x2={width - 8}
              y1={refY}
              y2={refY}
              stroke={p.text3}
              strokeWidth={1.5}
              strokeDasharray="5 4"
              opacity={0.9}
            />
          ) : null}
          {cp.length ? (
            <Path
              d={smoothPath(cp)}
              fill="none"
              stroke={p.text3}
              strokeWidth={1.6}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={0.9}
            />
          ) : null}
          {runs.map((r) => (
            <AnimatedPath
              key={`${r.from}-${r.to}`}
              d={smoothPath(vp.slice(r.from, r.to + 1))}
              fill="none"
              stroke={color ?? (r.up ? p.pos : p.neg)}
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              {...dashProps}
            />
          ))}
          {vp.length ? (
            <>
              <Circle cx={vp[vp.length - 1][0]} cy={vp[vp.length - 1][1]} r={6} fill={overall} opacity={0.18} />
              <Circle cx={vp[vp.length - 1][0]} cy={vp[vp.length - 1][1]} r={3} fill={overall} />
            </>
          ) : null}
        </Svg>
        {refY !== null && referenceLabel ? (
          <Text
            numberOfLines={1}
            style={{
              position: 'absolute',
              right: 8,
              top: Math.max(0, refY - 17),
              fontSize: type.tiny,
              fontFamily: font.medium,
              color: p.text3,
              backgroundColor: p.surface2,
              paddingHorizontal: 8,
            }}
          >
            {referenceLabel}
          </Text>
        ) : null}
      </Animated.View>
    </MaybeHidden>
  );
}

/* ---------- the portfolio curve ---------- */

/** The value of an investment over time, exactly as the Invest hero draws it: one
    accent line, no green/red verdict colouring, no cost rule underneath (the two
    series sit on top of each other on most windows and the rule read as a stray
    mark). A holding's own card draws the same curve from the same
    `performanceSeries` points, through this one function, so the hero and a
    holding cannot drift into two different charts of the same thing. */
export function PortfolioCurve({
  points,
  height = 160,
  animate = false,
  reference,
  referenceLabel,
}: {
  points: number[];
  height?: number;
  /** Off by default: both callers are bars already on screen, and a re-reveal on
      every window change would redraw rather than re-shape. */
  animate?: boolean;
  /** Purchase-cost reference rule, forwarded to the sparkline. */
  reference?: number;
  referenceLabel?: string;
}) {
  const { palette: p } = useTheme();
  return (
    <Sparkline
      points={points}
      height={height}
      color={p.accent}
      animate={animate}
      reference={reference}
      referenceLabel={referenceLabel}
    />
  );
}

/* ---------- the cash-flow trend ---------- */

export type TrendStyle = 'Curve' | 'Areas' | 'Bars' | 'Lines' | 'Stacked';

export const TREND_STYLES: TrendStyle[] = ['Curve', 'Areas', 'Bars', 'Lines', 'Stacked'];

export interface TrendPoint {
  key: string;
  income: number;
  expense: number;
}

const TREND_W = 320;
const TREND_LABEL_H = 18;
/** The width a three-letter month needs, so labels are thinned to what fits. */
const LABEL_W = 34;

/** What the geometry of one trend needs, computed once by the parent so each
    style component is a plain function of it. */
interface TrendGeom {
  width: number;
  height: number;
  labelH: number;
  /** Side inset. Wider when the chart prints its axis, so a figure has room. */
  pad: number;
  slot: number;
  max: number;
  xAt: (i: number) => number;
}

/** Income against expense per month, in the styles the user picks between.

    `Curve` draws one line — what was kept (income less expense) — with the
    period before it as a thin grey line behind, so the card answers "is this
    month better than the run before it" and not only "what happened". No line
    in this app is dashed: a dashed rule reads as a mark that belongs to nothing. `Areas` keeps
    both sides visible as two soft bands, `Bars` compares them side by side,
    `Lines` keeps the same two as thin rules, and `Stacked` adds them into one
    column per month.

    Each style is its own component because each one calls the reveal hook a
    different number of times; a single component switching between them would
    change its hook count between renders, which React refuses. */
/** Memoised: a chart's path is rebuilt from its points, so a parent that renders
    for an unrelated reason must not rebuild it. */
export const Sparkline = memo(SparklineView);

export function TrendChart({
  data,
  compare,
  lastYear,
  style,
  height = 130,
  currency,
}: {
  data: TrendPoint[];
  compare?: TrendPoint[];
  /** The same months one year earlier — the third line the mockup draws. */
  lastYear?: TrendPoint[];
  style: TrendStyle;
  height?: number;
  /** With a currency the curve prints its axis; without one it stays bare. */
  currency?: CurrencyCode;
}) {
  // An axis needs a gutter for its figures; the plot then starts where they end.
  const pad = currency ? 38 : 6;
  const slot = data.length > 1 ? (TREND_W - pad * 2) / (data.length - 1) : 0;
  const g: TrendGeom = {
    width: TREND_W,
    height,
    labelH: TREND_LABEL_H,
    pad,
    slot,
    max: Math.max(...data.map((d) => Math.max(d.income, d.expense)), 1),
    xAt: (i) => (data.length > 1 ? pad + i * slot : TREND_W / 2),
  };
  if (style === 'Areas') return <AreasTrend data={data} g={g} />;
  if (style === 'Lines') return <LinesTrend data={data} g={g} />;
  if (style === 'Bars') return <BarTrend data={data} g={g} stacked={false} />;
  if (style === 'Stacked') return <BarTrend data={data} g={g} stacked />;
  return <CurveTrend data={data} compare={compare} lastYear={lastYear} g={g} currency={currency} />;
}

/* Month names, thinned to what fits. A year is twelve slots of ~22px and a
   three-letter month is ~26px wide, so every label at once ran together as
   "DecJanFebMar…". The step is the first spacing that clears a label, and the
   last month is kept — a chart should always name where it ends — dropping the
   neighbour it would have collided with. */
function TrendLabels({ data, g }: { data: TrendPoint[]; g: TrendGeom }) {
  const { palette: p } = useTheme();
  const step = Math.max(1, Math.ceil(LABEL_W / Math.max(1, g.slot)));
  const shown = data.map((_, i) => i).filter((i) => i % step === 0);
  const last = data.length - 1;
  if (shown[shown.length - 1] !== last) {
    if (last - shown[shown.length - 1] < step) shown.pop();
    shown.push(last);
  }
  return (
    <>
      {shown.map((i) => (
        <SvgText key={i} x={g.xAt(i)} y={g.height - 4} fontSize={12} fill={p.text2} textAnchor="middle">
          {data[i].key}
        </SvgText>
      ))}
    </>
  );
}

function CurveTrend({
  data,
  compare,
  lastYear,
  g,
  currency,
}: {
  data: TrendPoint[];
  compare?: TrendPoint[];
  lastYear?: TrendPoint[];
  g: TrendGeom;
  currency?: CurrencyCode;
}) {
  const { palette: p } = useTheme();
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const net = data.map((d) => d.income - d.expense);
  const prev = compare ? compare.map((d) => d.income - d.expense) : [];
  const last = lastYear ? lastYear.map((d) => d.income - d.expense) : [];
  const lo = Math.min(0, ...net, ...prev, ...last);
  const hi = Math.max(0, ...net, ...prev, ...last);
  const at = (arr: number[]) =>
    placeSeries(arr, { width: g.width, height: g.height, min: lo, max: hi || 1, top: 12, bottom: g.labelH + 4, pad: g.pad });
  const vp = at(net);
  const cp = prev.length ? at(prev) : [];
  const lp = last.length ? at(last) : [];
  const tone = net.length > 1 && net[net.length - 1] >= net[0] ? p.pos : p.neg;
  const { fade, rise, dashProps } = useReveal(`curve:${net.join(',')}`, pathLength(vp));
  const floor = g.height - g.labelH;
  const zeroY = floor - ((0 - lo) / ((hi || 1) - lo || 1)) * (floor - 12);
  return (
    <MaybeHidden>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }] }}>
        <Svg viewBox={`0 0 ${g.width} ${g.height}`} width="100%" height={g.height}>
          <Defs>
            <LinearGradient id={`curve-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={tone} stopOpacity={0.34} />
              <Stop offset="1" stopColor={tone} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          {[0.2, 0.5, 0.8].map((f, i) => (
            <Rect key={i} x={0} y={12 + f * (floor - 16)} width={g.width} height={1} fill={p.separator} opacity={0.5} />
          ))}
          <Rect x={0} y={zeroY} width={g.width} height={1} fill={p.separator} />
          <Path d={`${smoothPath(vp)} L${vp[vp.length - 1][0]},${floor} L${vp[0][0]},${floor} Z`} fill={`url(#curve-${uid})`} />
          {lp.length ? (
            <Path
              d={smoothPath(lp)}
              fill="none"
              stroke={p.accent}
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.45}
            />
          ) : null}
          {cp.length ? (
            <Path
              d={smoothPath(cp)}
              fill="none"
              stroke={p.text3}
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.55}
            />
          ) : null}
          <AnimatedPath d={smoothPath(vp)} fill="none" stroke={tone} strokeWidth={2.6} strokeLinecap="round" {...dashProps} />
          <Circle cx={vp[vp.length - 1][0]} cy={vp[vp.length - 1][1]} r={8} fill={tone} opacity={0.18} />
          <Circle cx={vp[vp.length - 1][0]} cy={vp[vp.length - 1][1]} r={3.6} fill={tone} />
          {currency ? (
            <>
              <SvgText x={2} y={14} fontSize={9.5} fill={p.text3}>{figure(hi, currency, 6)}</SvgText>
              {/* The floor label sits above the month row, not on it. A zero
                  label is only worth drawing when the line crosses zero —
                  otherwise it lands on the floor and reads as two labels for one
                  gridline. */}
              <SvgText x={2} y={floor - 14} fontSize={9.5} fill={p.text3}>{figure(lo, currency, 6)}</SvgText>
              {lo < 0 && hi > 0 ? (
                <SvgText x={2} y={zeroY - 3} fontSize={9.5} fill={p.text3}>{figure(0, currency, 6)}</SvgText>
              ) : null}
            </>
          ) : null}
          <TrendLabels data={data} g={g} />
        </Svg>
      </Animated.View>
    </MaybeHidden>
  );
}

function AreasTrend({ data, g }: { data: TrendPoint[]; g: TrendGeom }) {
  const { palette: p } = useTheme();
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const floor = g.height - g.labelH;
  const at = (get: (d: TrendPoint) => number) =>
    data.map((d, i) => [g.xAt(i), floor - (get(d) / g.max) * (floor - 10)] as const);
  const pi = at((d) => d.income);
  const pe = at((d) => d.expense);
  const { fade, rise, dashProps } = useReveal(`areas:${data.length}:${g.max}`, pathLength(pi));
  return (
    <MaybeHidden>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }] }}>
        <Svg viewBox={`0 0 ${g.width} ${g.height}`} width="100%" height={g.height}>
          <Defs>
            <LinearGradient id={`areaIn-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={p.accent} stopOpacity={0.34} />
              <Stop offset="1" stopColor={p.accent} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id={`areaOut-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={p.neg} stopOpacity={0.22} />
              <Stop offset="1" stopColor={p.neg} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path d={`${smoothPath(pi)} L${g.xAt(data.length - 1)},${floor} L${g.xAt(0)},${floor} Z`} fill={`url(#areaIn-${uid})`} />
          <Path d={`${smoothPath(pe)} L${g.xAt(data.length - 1)},${floor} L${g.xAt(0)},${floor} Z`} fill={`url(#areaOut-${uid})`} />
          <AnimatedPath d={smoothPath(pi)} fill="none" stroke={p.accent} strokeWidth={2.4} strokeLinecap="round" {...dashProps} />
          <Path d={smoothPath(pe)} fill="none" stroke={p.neg} strokeWidth={2.4} strokeLinecap="round" opacity={0.9} />
          <Circle cx={pi[pi.length - 1][0]} cy={pi[pi.length - 1][1]} r={3.5} fill={p.accent} />
          <Circle cx={pe[pe.length - 1][0]} cy={pe[pe.length - 1][1]} r={3.5} fill={p.neg} />
          <TrendLabels data={data} g={g} />
        </Svg>
      </Animated.View>
    </MaybeHidden>
  );
}

function LinesTrend({ data, g }: { data: TrendPoint[]; g: TrendGeom }) {
  const { palette: p } = useTheme();
  const floor = g.height - g.labelH;
  const at = (get: (d: TrendPoint) => number) =>
    data.map((d, i) => [g.xAt(i), floor - (get(d) / g.max) * (floor - 10)] as const);
  const pi = at((d) => d.income);
  const pe = at((d) => d.expense);
  const { fade, rise, dashProps } = useReveal(`lines:${data.length}:${g.max}`, pathLength(pi));
  return (
    <MaybeHidden>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }] }}>
        <Svg viewBox={`0 0 ${g.width} ${g.height}`} width="100%" height={g.height}>
          {[0, 1, 2].map((i) => (
            <Rect key={i} x={0} y={10 + i * ((floor - 10) / 2)} width={g.width - 4} height={1} fill={p.separator} opacity={0.5} />
          ))}
          <AnimatedPath d={smoothPath(pi)} fill="none" stroke={p.accent} strokeWidth={2.2} strokeLinecap="round" {...dashProps} />
          <Path d={smoothPath(pe)} fill="none" stroke={p.text3} strokeWidth={2} strokeLinecap="round" />
          <Circle cx={pi[pi.length - 1][0]} cy={pi[pi.length - 1][1]} r={3.2} fill={p.accent} />
          <Circle cx={pe[pe.length - 1][0]} cy={pe[pe.length - 1][1]} r={3.2} fill={p.text3} />
          <TrendLabels data={data} g={g} />
        </Svg>
      </Animated.View>
    </MaybeHidden>
  );
}

function BarTrend({ data, g, stacked }: { data: TrendPoint[]; g: TrendGeom; stacked: boolean }) {
  const { palette: p } = useTheme();
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const floor = g.height - g.labelH;
  const bw = g.slot * (stacked ? 0.5 : 0.3);
  const { fade, rise } = useReveal(`bars:${data.length}:${g.max}:${stacked}`, 0);
  return (
    <MaybeHidden>
      <Animated.View style={{ opacity: fade, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [0, 6] }) }] }}>
        <Svg viewBox={`0 0 ${g.width} ${g.height}`} width="100%" height={g.height}>
          <Defs>
            <LinearGradient id={`bar-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={p.accent} stopOpacity={1} />
              <Stop offset="1" stopColor={p.accent} stopOpacity={0.45} />
            </LinearGradient>
          </Defs>
          {data.map((d, i) => {
            const ih = (d.income / g.max) * (floor - 8);
            const eh = (d.expense / g.max) * (floor - 8);
            return (
              <React.Fragment key={i}>
                {stacked ? (
                  <>
                    <Rect x={g.xAt(i) - bw / 2} y={floor - ih} width={bw} height={ih} rx={bw / 2} fill={`url(#bar-${uid})`} />
                    <Rect x={g.xAt(i) - bw / 2} y={floor - ih - eh} width={bw} height={eh} rx={bw / 2} fill={p.text3} opacity={0.3} />
                  </>
                ) : (
                  <>
                    <Rect x={g.xAt(i) - bw - 1.5} y={floor - ih} width={bw} height={ih} rx={bw / 2} fill={`url(#bar-${uid})`} />
                    <Rect x={g.xAt(i) + 1.5} y={floor - eh} width={bw} height={eh} rx={bw / 2} fill={p.text3} opacity={0.3} />
                  </>
                )}
              </React.Fragment>
            );
          })}
          <TrendLabels data={data} g={g} />
        </Svg>
      </Animated.View>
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
  donutValue: { fontSize: type.heading, fontFamily: font.bold, textAlign: 'center' },
  donutLabel: { fontSize: type.tiny, marginTop: 1 },
  legend: { flex: 1, minWidth: 0 },
  legendStacked: { flex: 0, width: '100%', marginTop: 16 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 16 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  legendName: { flex: 1, fontSize: type.small },
  legendPct: { fontSize: type.small, fontVariant: ['tabular-nums'] },
  legendPctStrong: { fontFamily: font.bold },
  legendValue: { fontSize: type.small, fontFamily: font.bold, fontVariant: ['tabular-nums'] },
  legendChev: { fontSize: 16, marginLeft: 2 },
});


/* ---------- the two Insight charts ---------- */

/** A figure for a chart axis: no currency symbol, abbreviated, and a true minus
    sign — "1.2k", "0", "−0.6k". The card names the currency, so repeating it on
    every tick would cost the plot a third of its width. */
function tickNum(v: number): string {
  const a = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (a >= 1e6) return `${sign}${(a / 1e6).toFixed(1)}m`;
  if (a >= 1e3) return `${sign}${(a / 1e3).toFixed(1)}k`;
  return `${sign}${Math.round(a)}`;
}

const AXIS_W = 40;

/** The axis is drawn in real text, not SVG text: an SVG scaled to the card's
    width distorts its letters and clips the last label at the edge. */
function AxisLabel({ text, style }: { text: string; style: object }) {
  return <Text style={[axisStyles.label, style]}>{text}</Text>;
}

/** The net-worth line with a labelled axis: the value as a filled curve, three
    gridlines with their figures, and the window's own dates under it. `Sparkline`
    is the same drawing without the axis, for a chart that has no room for one. */
export function AreaChart({
  points,
  labels,
  height = 130,
  color,
}: {
  points: number[];
  labels: string[];
  height?: number;
  color: string;
}) {
  const { palette: p } = useTheme();
  const uid = React.useId().replace(/[^a-zA-Z0-9]/g, '');
  const fillId = `area-${uid}`;
  if (points.length < 2) return null;
  const ax = axisScale(Math.min(...points), Math.max(...points), height);
  const step = points.length > 1 ? (320 - 6) / (points.length - 1) : 0;
  const vp = points.map((v, i) => [3 + i * step, ax.yOf(v)] as const);
  const floor = ax.yOf(ax.lo);
  // A month name repeats when a window starts mid-month; printing "Jul Jul"
  // is noise, so a label identical to the one before it is skipped.
  const every = Math.max(1, Math.ceil((labels.length - 1) / 6));
  const shown = labels.filter(
    (l, i) => (i % every === 0 && l !== labels[i - 1]) || i === labels.length - 1,
  );
  return (
    <MaybeHidden>
      <View style={axisStyles.row}>
        <View style={{ width: AXIS_W, height }}>
          {ax.ticks.map((t) => (
            <View key={t} style={[axisStyles.yTick, { top: ax.labelTop(t) }]}>
              <AxisLabel text={tickNum(t)} style={{ color: p.text3 }} />
            </View>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <Svg viewBox={`0 0 320 ${height}`} width="100%" height={height} preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={fillId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={color} stopOpacity={0.34} />
                <Stop offset="1" stopColor={color} stopOpacity={0.02} />
              </LinearGradient>
            </Defs>
            {ax.ticks.map((t) => (
              <Line
                key={t}
                x1={0}
                y1={ax.yOf(t)}
                x2={320}
                y2={ax.yOf(t)}
                stroke={p.separator}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ))}
            <Path
              d={`${smoothPath(vp)} L${vp[vp.length - 1][0]},${floor} L${vp[0][0]},${floor} Z`}
              fill={`url(#${fillId})`}
            />
            <Path d={smoothPath(vp)} fill="none" stroke={color} strokeWidth={2.4} strokeLinejoin="round" strokeLinecap="round" />
            <Circle cx={vp[vp.length - 1][0]} cy={vp[vp.length - 1][1]} r={3} fill={color} />
          </Svg>
          <View style={axisStyles.xRow}>
            {shown.map((l, i) => (
              <AxisLabel key={`${l}-${i}`} text={l} style={{ color: p.text3 }} />
            ))}
          </View>
        </View>
      </View>
    </MaybeHidden>
  );
}

export type CompareSeries = { label: string; color: string; values: number[]; dash?: boolean };

/** Several lines on one set of axes, which is what the Cashflow page is for: the
    period against the one before it and against the same period last year. All
    the series share one scale, so the comparison is a comparison and not three
    shapes drawn to their own ranges. */
export function CompareChart({
  series,
  labels,
  height = 150,
}: {
  series: CompareSeries[];
  labels: string[];
  height?: number;
}) {
  const { palette: p } = useTheme();
  const all = series.flatMap((s) => s.values);
  if (!all.length || labels.length < 2) return null;
  const ax = axisScale(Math.min(0, ...all), Math.max(0, ...all), height);
  const n = labels.length;
  const xAt = (i: number) => 2 + (i * (320 - 4)) / (n - 1);
  return (
    <MaybeHidden>
      <View style={axisStyles.row}>
        <View style={{ width: AXIS_W, height }}>
          {ax.ticks.map((t) => (
            <View key={t} style={[axisStyles.yTick, { top: ax.labelTop(t) }]}>
              <AxisLabel text={tickNum(t)} style={{ color: p.text3 }} />
            </View>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <Svg viewBox={`0 0 320 ${height}`} width="100%" height={height} preserveAspectRatio="none">
            {ax.ticks.map((t) => (
              <Line
                key={t}
                x1={0}
                y1={ax.yOf(t)}
                x2={320}
                y2={ax.yOf(t)}
                stroke={t === 0 ? p.border : p.separator}
                strokeWidth={1}
                strokeDasharray="3 3"
              />
            ))}
            {series.map((sr) => (
              <Polyline
                key={sr.label}
                points={sr.values.map((v, i) => `${xAt(i)},${ax.yOf(v)}`).join(' ')}
                fill="none"
                stroke={sr.color}
                strokeWidth={2}
                strokeDasharray={sr.dash ? '4 4' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
          </Svg>
          <View style={axisStyles.xRow}>
            {labels.map((l, i) => (
              <AxisLabel
                key={`${l}-${i}`}
                /* A 32-bucket window (all time) printed 32 labels across one
                   phone width, which is a wall rather than an axis. Every
                   seventh label, and always the last one, so the window's own
                   end is still named. */
                text={thinLabel(labels, i)}
                style={{ color: p.text3 }}
              />
            ))}
          </View>
        </View>
      </View>
    </MaybeHidden>
  );
}

/** The label to draw at `i`, or a blank when it is too crowded to read.

    Four across a phone, not seven. Seven dates on one line collided into a
    smear — a month name is wider than a day number, so the axis needs room per
    label rather than a fixed count. `every` is derived from the gap between
    stops, so the last one is always drawn and the window still ends on its own
    day. */
const MAX_LABELS = 4;

function thinLabel(labels: string[], i: number) {
  if (labels.length <= MAX_LABELS) return labels[i];
  const every = Math.ceil((labels.length - 1) / (MAX_LABELS - 1));
  return i === labels.length - 1 || i % every === 0 ? labels[i] : '';
}

const axisStyles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  yTick: { position: 'absolute', left: 0 },
  label: { fontSize: type.tiny, fontFamily: font.regular },
  xRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
});


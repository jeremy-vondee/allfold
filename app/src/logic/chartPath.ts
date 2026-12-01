/* Allfold — chart geometry.

   The maths a chart needs, kept out of the drawing so it can be tested: the
   curve, the length a draw-on animation hides behind, and the stretches a line
   is coloured by. Pure and DOM-free. */

export type Pt = readonly [number, number];

/** A curve through the points, as cubic béziers (Catmull-Rom, converted).

    Charts in this app are drawn with a soft curve rather than straight segments
    between the readings, because a straight segment implies the value travelled
    in a line between two observations, which it did not. `tension` 0 gives
    straight segments; 0.42 is the gentle curve the cards use. */
export function smoothPath(pts: readonly Pt[], tension = 0.42): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M${pts[0][0]},${pts[0][1]}`;
  const k = (tension * 2) / 6;
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1x = p1[0] + (p2[0] - p0[0]) * k;
    const c1y = p1[1] + (p2[1] - p0[1]) * k;
    const c2x = p2[0] - (p3[0] - p1[0]) * k;
    const c2y = p2[1] - (p3[1] - p1[1]) * k;
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`;
  }
  return d;
}

/** The length of the line through the points.

    Only the draw-on animation uses it: it is the dash that hides the whole path
    at the start. Chords rather than the true curve length, so it is a little
    short of the drawn path — which is why it is rounded up by a few percent, or
    the tail of a long curve would be drawn before the animation reaches it. */
export function pathLength(pts: readonly Pt[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return Math.ceil(len * 1.04);
}

export interface Run {
  from: number;
  to: number;
  up: boolean;
}

/** The stretches of a series that move the same way, inclusive of both ends.

    This is what colours a value line green where it rises and red where it
    falls. A step that did not move at all joins the run before it, so a flat
    stretch never flickers between colours, and a series that never moves is one
    run — which the caller draws in its "no change" colour. */
export function directionRuns(values: readonly number[]): Run[] {
  if (values.length < 2) return [];
  const runs: Run[] = [];
  let start = 0;
  let dir = Math.sign(values[1] - values[0]);
  for (let i = 1; i < values.length; i++) {
    const step = Math.sign(values[i] - values[i - 1]);
    if (step === 0) continue;
    if (dir === 0) {
      dir = step;
      continue;
    }
    if (step !== dir) {
      // The turning point belongs to both runs, so the two paths meet there.
      runs.push({ from: start, to: i - 1, up: dir > 0 });
      start = i - 1;
      dir = step;
    }
  }
  runs.push({ from: start, to: values.length - 1, up: dir >= 0 });
  return runs;
}

/** A series mapped onto the drawing area, leaving `top` and `bottom` as room for
    a marker and the month labels. The domain always includes zero for a series
    that can cross it, so a line that dips below its own start reads as a dip
    rather than being flattened onto the floor. */
export function placeSeries(
  values: readonly number[],
  opts: { width: number; height: number; min: number; max: number; top?: number; bottom?: number; pad?: number },
): Pt[] {
  const { width, height, min, max } = opts;
  const top = opts.top ?? 10;
  const bottom = opts.bottom ?? 20;
  const pad = opts.pad ?? 8;
  const span = max - min || 1;
  const step = values.length > 1 ? (width - pad * 2) / (values.length - 1) : 0;
  return values.map((v, i) => [pad + i * step, height - bottom - ((v - min) / span) * (height - top - bottom)]);
}

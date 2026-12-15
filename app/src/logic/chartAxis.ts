/* Allfold — where a chart's axis figures sit.

   A chart that crosses zero is drawn against a *symmetric* range: the ticks are
   ±the larger side, so the zero line is a real reference and the two halves are
   comparable. Mapping those ticks over the data's own range instead put the
   outer two outside the plot — the lowest figure landed below the drawing and
   was clipped by the card. The scale and its ticks therefore come from one
   place, computed from the same bounds.

   Pure: the component only places the result. */

export interface AxisScale {
  /** The bounds the plot is drawn against. Symmetric when the data crosses 0. */
  lo: number;
  hi: number;
  ticks: number[];
  /** Where a value sits, in points from the top of the drawing. */
  yOf: (v: number) => number;
  /** Where a tick's label starts, kept inside the drawing so it cannot clip. */
  labelTop: (v: number) => number;
}

export interface AxisOptions {
  /** Room above the plot. */
  top?: number;
  /** Room below it, for the lowest label's own height. */
  bottom?: number;
  /** The label's line box, used to centre it on its tick and to clamp it. */
  labelH?: number;
}

/** Five ticks through a range that crosses zero — the zero line has to be one
    of them or a negative month has no reference — and three when it does not. */
export function axisScale(min: number, max: number, height: number, opts: AxisOptions = {}): AxisScale {
  const top = opts.top ?? 8;
  const bottom = opts.bottom ?? 12;
  const labelH = opts.labelH ?? 13;
  const crossing = min < 0 && max > 0;
  const lim = Math.max(Math.abs(min), Math.abs(max), 1);
  const lo = crossing ? -lim : min;
  const hi = crossing ? lim : max;
  const span = hi - lo || 1;
  const plot = Math.max(1, height - top - bottom);
  const yOf = (v: number) => top + (1 - (v - lo) / span) * plot;
  const labelTop = (v: number) => Math.min(Math.max(0, yOf(v) - labelH / 2), Math.max(0, height - labelH));
  const ticks = crossing ? [hi, hi / 2, 0, lo / 2, lo] : [hi, (hi + lo) / 2, lo];
  return { lo, hi, ticks, yOf, labelTop };
}

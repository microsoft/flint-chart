// The plot's shape and the surface it is drawn on, as decided in design-layout-plan §4.10: a
// prototype of the model, to tune its ranges, discounts and floors before the engine takes them.

/** A preferred width ÷ height: free within [min, max], `ideal` where nothing else decides. */
export interface AspectRange { min: number; ideal: number; max: number }

/**
 * The plot's shape class, by what its axes are — never by chart type (design-layout-plan §4.10).
 * `band` and `cells` state the shape of one band (its length ÷ its thickness) or one cell; the plot's
 * own ratio then follows from how many there are.
 */
export type ShapeClass = 'measures' | 'index' | 'band' | 'cells';

/** A class's range, how far a base widens it (γ), how fast the plot follows a room past it (β), and its floor. */
export interface ShapeRule {
  label: string;
  axes: string;
  lo: number;
  hi: number;
  ideal: number;
  /** The least ratio, whatever the base: tall plots break first. */
  floor: number;
  gammaHi: number;
  gammaLo: number;
  betaHi: number;
  betaLo: number;
}

export const SHAPE_RULES: Record<ShapeClass, ShapeRule> = {
  measures: { label: 'Two measures', axes: 'scatter, bubble, regression', lo: 0.8, hi: 1.5, ideal: 1.1, floor: 0.65, gammaHi: 0.4, gammaLo: 0.25, betaHi: 0.3, betaLo: 0.2 },
  index: { label: 'Measure over index', axes: 'line, area over time', lo: 0.8, hi: 2, ideal: 1.5, floor: 0.7, gammaHi: 0.4, gammaLo: 0.15, betaHi: 0.4, betaLo: 0.15 },
  band: { label: 'Band (per band)', axes: 'bars: length ÷ thickness', lo: 2, hi: 9, ideal: 4, floor: 1, gammaHi: 0.4, gammaLo: 0.25, betaHi: 0.3, betaLo: 0.2 },
  cells: { label: 'Cells (per cell)', axes: 'heatmap cell', lo: 0.67, hi: 1.5, ideal: 1, floor: 0.4, gammaHi: 0.4, gammaLo: 0.25, betaHi: 0.3, betaLo: 0.2 },
};
export const SHAPE_CLASSES = Object.keys(SHAPE_RULES) as ShapeClass[];

/** A small multiple's whole grid reads best from as wide as tall to twice as wide. */
export const GRID_RANGE: AspectRange = { min: 1, ideal: 1.33, max: 2 };

/** How much a plot may be held against its room (room ratio ÷ plot ratio, either way) before the plan warns. */
export const WARN_COMPRESSION = 1.5;

/**
 * The window: the class's range, its edge on the base's side widened toward the base's ratio at a
 * discount (γ), never past the floor. A base within the range leaves the range as it is.
 */
export function shapeWindow(rule: ShapeRule, baseRatio: number): AspectRange {
  const ln = Math.log;
  const b = ln(baseRatio);
  const hi = b > ln(rule.hi) ? Math.exp(ln(rule.hi) + rule.gammaHi * (b - ln(rule.hi))) : rule.hi;
  const lo = b < ln(rule.lo) ? Math.max(rule.floor, Math.exp(ln(rule.lo) - rule.gammaLo * (ln(rule.lo) - b))) : rule.lo;
  return { min: lo, ideal: clamp(rule.ideal, lo, hi), max: hi };
}

/** The half-width, in log ratio, of the smooth knee at a window's edge: a drag across it shows no corner. */
export const KNEE = 0.08;

/**
 * The plot's ratio in a room of `roomRatio`: within the window it follows the room fully; past an
 * edge it follows at β, through a smooth knee; never below the floor.
 */
export function followRoom(roomRatio: number, window: AspectRange, rule: ShapeRule, knee = KNEE): number {
  const ln = Math.log;
  const r = ln(roomRatio);
  const soft = (d: number, beta: number) => (d <= -knee ? d : d >= knee ? beta * d : d - ((1 - beta) * (d + knee) ** 2) / (4 * knee));
  let out = r;
  const above = r - ln(window.max);
  const below = ln(window.min) - r;
  if (above > -knee) out = ln(window.max) + soft(above, rule.betaHi);
  else if (below > -knee) out = ln(window.min) - soft(below, rule.betaLo);
  return Math.max(rule.floor, Math.exp(out));
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The ratio that banks a line's segments toward 45°: the median of their absolute slopes, each axis
 * read over its own span (Cleveland's median absolute slope).
 */
export function bankingRatio(series: Array<Array<{ x: number; y: number }>>): number | undefined {
  const xs = series.flat().map((point) => point.x);
  const ys = series.flat().map((point) => point.y);
  const xSpan = Math.max(...xs) - Math.min(...xs);
  const ySpan = Math.max(...ys) - Math.min(...ys);
  if (!(xSpan > 0) || !(ySpan > 0)) return undefined;
  const slopes: number[] = [];
  for (const points of series) {
    for (let index = 1; index < points.length; index++) {
      const dx = (points[index].x - points[index - 1].x) / xSpan;
      const dy = (points[index].y - points[index - 1].y) / ySpan;
      if (dx > 0 && dy !== 0) slopes.push(Math.abs(dy / dx));
    }
  }
  if (!slopes.length) return undefined;
  slopes.sort((a, b) => a - b);
  return slopes[Math.floor(slopes.length / 2)];
}

/** A band rule read as the plot's own ratio, for `bands` along x (columns) or y (rows). */
export function bandPlotRange(band: AspectRange, bands: number, along: 'x' | 'y'): AspectRange {
  const n = Math.max(1, bands);
  return along === 'x'
    ? { min: n / band.max, ideal: n / band.ideal, max: n / band.min }
    : { min: band.min / n, ideal: band.ideal / n, max: band.max / n };
}

export type Size = { width: number; height: number };

/**
 * The plot a room holds: the largest rectangle of the ratio `ratio` inside the room. What it leaves
 * of the room is offered to the furniture, then trimmed.
 */
export function plotInRoom(room: Size, ratio: number): Size & { ratio: number } {
  if (room.width <= 0 || room.height <= 0) return { width: 0, height: 0, ratio };
  const width = Math.min(room.width, room.height * ratio);
  return { width: Math.round(width), height: Math.round(width / ratio), ratio };
}

/** A band or cell class read in the plot's own ratio, and back: `bands` along x (columns) or y (rows). */
export function bandToPlot(bandRatio: number, bands: number, along: 'x' | 'y'): number {
  return along === 'x' ? Math.max(1, bands) / bandRatio : bandRatio / Math.max(1, bands);
}
export function plotToBand(plotRatio: number, bands: number, along: 'x' | 'y'): number {
  return along === 'x' ? Math.max(1, bands) / plotRatio : plotRatio * Math.max(1, bands);
}

/** How far a ratio stands past the range, in log units: none within it. */
export function outside(ratio: number, range: AspectRange): number {
  return ratio < range.min ? Math.log(range.min / ratio) : ratio > range.max ? Math.log(ratio / range.max) : 0;
}

/** The facet wrap whose whole grid stands nearest the grid rule, panels at their own ideal ratio. */
export function chooseWrap(panels: number, panelRatio: number, grid: AspectRange): Array<{ columns: number; rows: number; ratio: number; off: number }> {
  const options: Array<{ columns: number; rows: number; ratio: number; off: number }> = [];
  for (let columns = 1; columns <= panels; columns++) {
    const rows = Math.ceil(panels / columns);
    if ((columns - 1) * rows >= panels) continue;
    const ratio = (columns * panelRatio) / rows;
    options.push({ columns, rows, ratio, off: Math.abs(Math.log(ratio / grid.ideal)) + 4 * outside(ratio, grid) });
  }
  return options.sort((a, b) => a.off - b.off);
}

import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/movies.json';

/**
 * Explorer with filters · movies (DF sample_movies_explore, movies.{d3,flint}.app.jsx): 3,146 films,
 * production budget against worldwide gross on log scales, with the break-even diagonal, a key in two
 * corners and the biggest hits and flops named. Default state: no filters, nothing hovered or picked.
 * The film list beside it is HTML in both versions (the same component), so it is not ported.
 */

const inks = data.inks as Inks;
// The scatter's box in the 7-of-12 tile (620 px tall, its heading above): measured from the DF render.
const WIDTH = 531;
const HEIGHT = 546;

interface Film { film: string; budget: number; gross: number; profit: number }
const all: Film[] = (data.films as { film: string | null; budget: number; gross: number }[])
  .map((row) => ({ film: row.film ?? '', budget: row.budget, gross: row.gross, profit: row.gross - row.budget }));
const hits = [...all].sort((a, b) => b.profit - a.profit);
// The three biggest hits and the three biggest flops, as the app picks them.
const notable = [...hits.slice(0, 3), ...hits.slice(-3).reverse().filter((row) => row.profit < 0)]
  .filter((row, index, list) => list.indexOf(row) === index);

// $2.8B, $237M, $15K: one decimal under 10, none above (the app's own `money`).
function money(value: number) {
  const size = Math.abs(value);
  const [unit, suffix] = size >= 1e9 ? [1e9, 'B'] : size >= 1e6 ? [1e6, 'M'] : size >= 1e3 ? [1e3, 'K'] : [1, ''];
  const scaled = size / unit;
  const digits = scaled < 10 && unit > 1 ? Math.round(scaled * 10) / 10 : Math.round(scaled);
  return `${value < 0 ? '−' : ''}$${digits}${suffix}`;
}
const signedMoney = (value: number) => `${value >= 0 ? '+' : ''}${money(value)}`;
const count = (value: number) => value.toLocaleString('en-US');
const shortName = (name: string, limit = 26) => {
  if (name.length <= limit) return name;
  const cut = name.indexOf(':');
  if (cut > 4 && cut <= limit) return name.slice(0, cut);
  const space = name.lastIndexOf(' ', limit - 1);
  return `${name.slice(0, space > limit / 2 ? space : limit - 1).trimEnd()}…`;
};

let measureContext: CanvasRenderingContext2D | null = null;
function textWidth(text: string, font: string) {
  if (!measureContext) measureContext = document.createElement('canvas').getContext('2d');
  if (!measureContext) return text.length * 7;
  measureContext.font = font;
  return measureContext.measureText(text).width;
}

const made = all.filter((film) => film.profit >= 0).length;
const keyTop = `${count(made)} made back their budget`;
const keyBottom = `${count(all.length - made)} did not`;

type Box = { x: number; y: number; w: number; h: number };
type Item = Box & { film: Film };
type Placed = Item & { box: Box & { score: number; distance: number } };

// Labels for chosen points, each put where it fits: tried beside, above and below its point at growing
// distances, never over another label or a chosen point, and over as few other films as possible.
function placeLabels(items: Item[], points: { x: number; y: number }[], obstacles: Box[],
  bounds: { left: number; right: number; top: number; bottom: number }): Placed[] {
  const placed: Box[] = [...obstacles];
  const out: Placed[] = [];
  const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  items.forEach((item) => {
    const candidates: { x: number; y: number }[] = [];
    [3, 10, 20, 32, 46, 62, 80, 100, 120].forEach((gap) => {
      [item.x + 6, item.x - 6 - item.w, item.x - item.w / 2, item.x + 14 - item.w, item.x - 14, bounds.right - item.w].forEach((left) => {
        candidates.push({ x: left, y: item.y - gap - item.h }, { x: left, y: item.y + gap });
      });
      candidates.push({ x: item.x + 4 + gap, y: item.y - item.h / 2 }, { x: item.x - 4 - gap - item.w, y: item.y - item.h / 2 });
    });
    let best: Placed['box'] | null = null;
    candidates.forEach((candidate) => {
      const box = { ...candidate, w: item.w, h: item.h };
      if (box.x < bounds.left || box.x + box.w > bounds.right || box.y < bounds.top || box.y + box.h > bounds.bottom) return;
      if (placed.some((other) => overlaps(box, other))) return;
      if (items.some((other) => other.x > box.x - 5 && other.x < box.x + box.w + 5
        && other.y > box.y - 5 && other.y < box.y + box.h + 5)) return;
      const covered = points.filter((point) => point.x > box.x && point.x < box.x + box.w
        && point.y > box.y && point.y < box.y + box.h).length;
      const dx = Math.max(box.x - item.x, 0, item.x - box.x - box.w);
      const dy = Math.max(box.y - item.y, 0, item.y - box.y - box.h);
      const distance = Math.hypot(dx, dy);
      const score = covered + distance * 1.2;
      if (!best || score < best.score) best = { ...box, score, distance };
    });
    if (best) {
      placed.push(best);
      out.push({ ...item, box: best });
    }
  });
  return out;
}

// Budget against worldwide gross, both on log scales, with the break-even line between the films that
// made back their budget (accent) and those that did not (negative), the key in two corners and the
// biggest hits and flops named where they fit, with a leader when a label had to move away.
function BudgetScatter({ width, height }: { width: number; height: number }) {
  const margin = { top: 12, right: 14, bottom: 30, left: 50 };
  const boldFont = `700 12px ${inks.font}`;
  const x = d3.scaleLog()
    .domain([d3.min(all, (film) => film.budget)! / 1.5, d3.max(all, (film) => film.budget)! * 1.6])
    .range([margin.left, Math.max(margin.left + 1, width - margin.right)]);
  const y = d3.scaleLog()
    .domain([d3.min(all, (film) => film.gross)! / 1.5, d3.max(all, (film) => film.gross)! * 1.6])
    .range([Math.max(margin.top + 1, height - margin.bottom), margin.top]);
  const points = all.map((film) => ({ film, x: x(film.budget), y: y(film.gross) }));
  const decades = d3.range(0, 11).map((power) => 10 ** power);
  const xTicks = decades.filter((tick) => tick >= x.domain()[0] && tick <= x.domain()[1]);
  const yTicks = decades.filter((tick) => tick >= y.domain()[0] && tick <= y.domain()[1]);
  const plot = { left: margin.left, right: width - margin.right, top: margin.top, bottom: height - margin.bottom };
  const low = Math.max(x.domain()[0], y.domain()[0]);
  const high = Math.min(x.domain()[1], y.domain()[1]);
  const angle = (Math.atan2(y(high) - y(low), x(high) - x(low)) * 180) / Math.PI;
  const evenAt = 10 ** (Math.log10(low) + 0.3 * (Math.log10(high) - Math.log10(low)));
  const items = notable.map((film) => ({
    film, x: x(film.budget), y: y(film.gross), w: textWidth(`${shortName(film.film)}  ${signedMoney(film.profit)}`, boldFont) + 4, h: 15,
  }));
  const evenBox = { x: x(evenAt) - 4, y: y(evenAt) - 130, w: 140, h: 130 };
  const keys = [
    { x: plot.left, y: plot.top, w: textWidth(keyTop, boldFont) + 16, h: 22 },
    { x: plot.right - textWidth(keyBottom, boldFont) - 16, y: plot.bottom - 22, w: textWidth(keyBottom, boldFont) + 16, h: 22 },
  ];
  const labels = placeLabels(items, points, [evenBox, ...keys], plot);
  const color = (film: Film) => (film.profit >= 0 ? inks.accent : inks.negative);
  return (
    <svg width={width} height={height} fontSize={12} fontFamily={inks.font} role="img" aria-label="Production budget against worldwide gross"
      style={{ display: 'block' }}>
      {xTicks.map((tick) => (
        <g key={`x${tick}`}>
          <line x1={x(tick)} x2={x(tick)} y1={plot.top} y2={plot.bottom} stroke={inks.grid} />
          <text x={x(tick)} y={height - 10} textAnchor="middle" fill={inks.muted}>{money(tick)}</text>
        </g>
      ))}
      {yTicks.map((tick) => (
        <g key={`y${tick}`}>
          <line x1={plot.left} x2={plot.right} y1={y(tick)} y2={y(tick)} stroke={inks.grid} />
          <text x={plot.left - 8} y={y(tick)} dy="0.35em" textAnchor="end" fill={inks.muted}>{money(tick)}</text>
        </g>
      ))}
      <text x={plot.right} y={plot.bottom - 6} textAnchor="end" fill={inks.muted}>Budget →</text>
      <text x={plot.left + 6} y={plot.top + 36} fill={inks.muted}>↑ Worldwide gross</text>
      <line x1={x(low)} y1={y(low)} x2={x(high)} y2={y(high)} stroke={inks.text} strokeWidth={1.25} strokeDasharray="5 4" />
      <text transform={`translate(${x(evenAt)},${y(evenAt)}) rotate(${angle})`} dy={-7} fill={inks.text} fontWeight={600}>
        Break-even: gross = budget
      </text>
      {points.map((point, index) => (
        <circle key={index} cx={point.x} cy={point.y} r={2.6} fill={color(point.film)} opacity={0.55}>
          <title>{`${point.film.film}: ${money(point.film.budget)} budget → ${money(point.film.gross)} gross`}</title>
        </circle>
      ))}
      <text x={plot.left + 6} y={plot.top + 16} fill={inks.accent} fontWeight={700} fontSize={13}>{keyTop}</text>
      <text x={plot.right - 6} y={plot.bottom - 24} textAnchor="end" fill={inks.negative} fontWeight={700} fontSize={13}>{keyBottom}</text>
      {labels.map((label) => {
        const { box } = label;
        const edgeX = Math.max(box.x, Math.min(label.x, box.x + box.w));
        const edgeY = Math.max(box.y, Math.min(label.y, box.y + box.h));
        return box.distance > 8 && (
          <line key={label.film.film} x1={label.x} y1={label.y} x2={edgeX} y2={edgeY} stroke={inks.muted} strokeWidth={0.75} />
        );
      })}
      {labels.map((label) => (
        <g key={label.film.film} pointerEvents="none">
          <circle cx={label.x} cy={label.y} r={4} fill={color(label.film)} stroke={inks.page} strokeWidth={1.5} />
          <text x={label.box.x + 2} y={label.box.y + label.box.h / 2} dy="0.35em" stroke={inks.page} strokeWidth={4}
            strokeLinejoin="round" paintOrder="stroke">
            <tspan fill={inks.text} fontWeight={700}>{shortName(label.film.film)}</tspan>
            <tspan fill={color(label.film)} fontWeight={600}>{`  ${signedMoney(label.film.profit)}`}</tspan>
          </text>
        </g>
      ))}
    </svg>
  );
}

type Op = Record<string, unknown>;
const overlay = (name: string, value: Op): Op => ({ op: 'set-overlay', name, value: { role: 'annotation', ...value } });
const textOverlay = (name: string, at: { x: number; y: number }, label: string, style: Op) => overlay(name, {
  mark: 'text',
  data: { values: [{ ...at, text: label }] },
  encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } },
  style: { fontSize: 13, fontWeight: 'bold', ...style },
});

// The break-even line and the key, as the Flint app draws them: overlays in data space.
function breakEven(): Op {
  const low = Math.max(d3.min(all, (film) => film.budget)!, d3.min(all, (film) => film.gross)!);
  const high = Math.min(d3.max(all, (film) => film.budget)!, d3.max(all, (film) => film.gross)!);
  const evenAt = 10 ** (Math.log10(low) + 0.3 * (Math.log10(high) - Math.log10(low)));
  const corner = { x: d3.min(all, (film) => film.budget)!, y: d3.max(all, (film) => film.gross)! };
  const far = { x: d3.max(all, (film) => film.budget)!, y: d3.min(all, (film) => film.gross)! };
  return {
    id: 'break-even',
    ops: [
      overlay('even-line', {
        mark: 'line',
        data: { values: [{ x: low, y: low, order: 0 }, { x: high, y: high, order: 1 }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' }, order: { field: 'order' } },
        style: { stroke: inks.text, strokeWidth: 1.25, strokeDash: [5, 4] },
      }),
      textOverlay('even-text', { x: evenAt, y: evenAt }, 'Break-even: gross = budget', { fill: inks.text, fontSize: 12, textAlign: 'start', dx: 6, dy: -6 }),
      textOverlay('key-top', corner, keyTop, { fill: inks.accent, textAlign: 'start', dy: 4 }),
      textOverlay('key-bottom', far, keyBottom, { fill: inks.negative, textAlign: 'end', dy: -10 }),
    ],
  };
}

// The Flint app's own labelling: "Flint's notes (annotations `at` a film) overlap and drop here, so each
// label is a Flint text overlay beside its film. Flint does not say where it drew the plot, so its size is
// estimated from the box, and a label meeting another is moved up or down, with a line back to its film."
function notableLabels(width: number, height: number): Op {
  const xmin = d3.min(all, (film) => film.budget)!;
  const ymin = d3.min(all, (film) => film.gross)!;
  const perX = Math.max(width - 140, 100) / Math.log10(d3.max(all, (film) => film.budget)! / xmin);
  const perY = Math.max(height - 120, 100) / Math.log10(d3.max(all, (film) => film.gross)! / ymin);
  const plotWidth = Math.max(width - 140, 100);
  const pixel = (film: Film) => ({ x: Math.log10(film.budget / xmin) * perX, y: -Math.log10(film.gross / ymin) * perY });
  const labelled: { film: Film; label: string; align: string; y: number }[] = [];
  const boxes: Box[] = [];
  const points = notable.map(pixel);
  notable.forEach((film, index) => {
    const point = points[index];
    const label = `${shortName(film.film)}  ${signedMoney(film.profit)}`;
    const w = textWidth(label, `700 12px ${inks.font}`);
    const free = (box: Box) => box.x >= 0 && box.x + box.w <= plotWidth
      && !boxes.some((other) => box.x < other.x + other.w && other.x < box.x + box.w && box.y < other.y + other.h && other.y < box.y + box.h)
      && !points.some((other, at) => at !== index && other.x > box.x - 5 && other.x < box.x + box.w + 5
        && other.y > box.y - 5 && other.y < box.y + box.h + 5);
    for (const shift of [0, 16, -16, 32, -32, 48, -48, 64, -64, 80, 96]) {
      const sides = [{ align: 'end', x: point.x - 9 - w }, { align: 'start', x: point.x + 9 }];
      const side = sides.find((option) => free({ x: option.x, y: point.y + shift - 8, w, h: 16 }));
      if (side) {
        boxes.push({ x: side.x, y: point.y + shift - 8, w, h: 16 });
        labelled.push({ film, label, align: side.align, y: film.gross * 10 ** (-shift / perY) });
        break;
      }
    }
  });
  return {
    id: 'notable',
    ops: labelled.flatMap((label, index) => [
      overlay(`mark-${index}`, {
        mark: 'point',
        data: { values: [{ x: label.film.budget, y: label.film.gross }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' } },
        style: { fill: label.film.profit >= 0 ? inks.accent : inks.negative, pointRadius: 4, stroke: inks.page, strokeWidth: 1.5 },
      }),
      ...(label.y !== label.film.gross ? [overlay(`leader-${index}`, {
        mark: 'line',
        data: { values: [{ x: label.film.budget, y: label.film.gross, order: 0 }, { x: label.film.budget, y: label.y, order: 1 }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' }, order: { field: 'order' } },
        style: { stroke: inks.muted, strokeWidth: 0.75 },
      })] : []),
      textOverlay(`label-${index}`, { x: label.film.budget, y: label.y }, label.label,
        { fill: inks.text, fontSize: 12, textAlign: label.align, dx: label.align === 'end' ? -9 : 9, dy: 4 }),
    ]),
  };
}

const flintProps = data.flint as unknown as Omit<DfFlintProps, 'width' | 'data' | 'height'>;
const rows = all.map((film) => ({ film: film.film, budget: film.budget, gross: film.gross, outcome: film.profit >= 0 ? keyTop : keyBottom }));

const df = (extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...flintProps} data={rows} width={WIDTH} height={HEIGHT} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} updates={[breakEven(), notableLabels(WIDTH, HEIGHT)]} {...extra} />
);

// Options Flint already has that move it toward the d3 version: the y axis on the left (the apple preset
// puts a measure axis on the trailing edge), and Flint's own notes on the six films in place of the
// hand-placed text overlays. (`marks.point.size: 21`, the d3 dot, is overruled by the crowding shrink,
// so it is not used.)
const baseTheme = flintProps.theme as Record<string, unknown>;
const bestTheme = { ...baseTheme, structure: { axis: { measure: { placement: 'leading' } } } };
const notes = (): Op => ({
  id: 'notes',
  ops: notable.map((film) => ({
    op: 'annotate-text',
    target: { select: { key: { film: film.film } } },
    value: { text: `${shortName(film.film)}  ${signedMoney(film.profit)}`, style: { fontSize: 12, fontWeight: 'bold', color: inks.text } },
  })),
});

export const app: AppDef = {
  id: 'movies',
  title: 'Explorer with filters · movies',
  summary: 'Every film\'s production budget against its worldwide gross on log scales (3,146 films, no filters): the break-even diagonal splits the 2,092 that made back their budget (accent) from the 1,054 that did not (red), a key sits in each corner, and the three biggest hits and flops are named with their profit. Both hand-tuned versions place those six names so they clear each other; d3 by a scored search with leaders, Flint by text overlays placed from a guessed plot size.',
  inks,
  cases: [
    {
      id: 'scatter',
      title: 'Avatar made the most; Town & Country lost the most',
      width: WIDTH,
      d3: <BudgetScatter width={WIDTH} height={HEIGHT} />,
      flint: df(),
      flintBest: df({ theme: bestTheme, updates: [breakEven(), notes()] }),
      flintBestNote: '`structure.axis.measure.placement: "leading"` moves the y axis left, and the six films are named by Flint\'s notes (`annotate-text` on each film) instead of hand-placed text overlays: all six are now placed, Avatar included, but two wrap and collide (see the annotations note).',
      gaps: [
        { kind: 'workaround', area: 'direct-labels', text: 'The six names are Flint text overlays placed in data space from a guessed plot (box − 140 × box − 120 = 391 × 426 px; Flint draws about 452 × 442), checked against the left and right edges only. Avatar\'s label, lifted 16 px, lands above the plot top (the y domain ends at Avatar\'s own gross), and Flint silently drops a text overlay whose anchor is outside the plot, so the film the heading names is unlabelled. `layout.plot` now gives the plot size, but without the domain or a data→pixel scale a host still cannot place a label in px.' },
        { kind: 'bug', area: 'annotations', text: 'Flint\'s own notes (`annotate-text` on each film, flintBest) place all six, but Town & Country is wrapped into a 48 px column at the right edge ("Town & / Country / −$95M") and "Cutthroat Island −$82M" is written over its "−$95M"; Pluto wraps to two lines; Titanic\'s leader cuts through the end of "Avatar +$2.5B" and Pluto\'s 54 px leader runs down through the Town & Country text. d3 keeps each name on one line, clear of the other names, the key and the break-even label.' },
        { kind: 'missing', area: 'emphasis', text: 'd3 writes the film in black and its profit in the outcome\'s ink (+$2.5B blue, −$95M red) inside one label. A note or a text overlay takes one fill, so Flint\'s profits are black; notes would need styled runs (or a value part with its own ink).' },
        { kind: 'missing', area: 'annotations', text: 'The break-even caption runs along the dashed diagonal in d3 (rotated to its slope); Flint\'s overlay text has no angle (`OverlayStyleSpec`), so it lies flat across the red dots. A y = x reference line with a caption that follows it would say this directly instead of a two-point line overlay plus text.' },
        { kind: 'knob', area: 'axes', text: '`annotation.numberFormat.compact: { style: "upper" }` prints both log axes as d3 does, every decade from $1K: six on x ($1K … $100M), seven on y ($1K … $1B), a gridline at each. Without it the apple preset compacts them sparingly, in lower case ($1k … $1B); `show: "never"` writes them in full ($1,000,000,000).' },
        { kind: 'default', area: 'layout', text: 'The compact y ticks (at most "$100K", 43 px) leave Flint\'s plot about 452 × 442 in the 531 × 546 card, with ~45 px blank above the 11 px "Worldwide gross" title. d3\'s plot is 467 × 504 in the same box, with "Budget →" and "↑ Worldwide gross" written inside its corners.' },
        { kind: 'default', area: 'text-size', text: 'The theme asks `type.axisLabel.size: 12`; Flint draws the ticks at 13 px (and the axis titles at 11 px), where d3 sets ticks and axis names at 12 px.' },
        { kind: 'knob', area: 'axes', text: 'The apple preset puts the value axis on the trailing edge, so the y axis sits on the right; `structure.axis.measure.placement: "leading"` moves it to the left as in d3 (flintBest).' },
      ],
    },
  ],
};

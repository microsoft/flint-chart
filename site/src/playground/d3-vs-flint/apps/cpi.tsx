import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/cpi.json';

/**
 * Illustrated report (中文) · cpi (DF sample_cpi_report, household_prices.{d3,flint}.app.jsx): eleven
 * household prices, August 2005 to August 2025, eggs picked. Two half-width charts (the ranked rises,
 * the picked item's price) and a full-width set of small multiples.
 */

const inks = data.inks as Inks;
const HALF = 456;
const FULL = 952;

// The app's own formatters (DF `format.number(value, digits)` is a fixed-digit en-US number).
const number = (value: number, digits: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const money = (value: number, like = value) => (value === 0 ? '$0' : `$${number(value, like < 0.5 ? 3 : 2)}`);
const rise = (value: number) => `${value >= 0 ? '+' : '−'}${number(Math.abs(value) * 100, 0)}%`;
const month = (text: string) => `${Number(text.slice(0, 4))}年${Number(text.slice(5, 7))}月`;

interface Point { month: string; date: Date; price: number; change: number }
interface Item { key: string; name: string; unit: string; points: Point[]; first: number; last: number; change: number }

// The app's items, rebuilt from the captured monthly prices (largest rise first, as captured).
const items: Item[] = (data.items as { key: string; name: string; unit: string; points: [string, number][] }[]).map((entry) => {
  const first = entry.points[0][1];
  const last = entry.points[entry.points.length - 1][1];
  const points = entry.points.map(([m, price]) => ({ month: m, date: new Date(m), price, change: price / first - 1 }));
  return { key: entry.key, name: entry.name, unit: entry.unit, points, first, last, change: last / first - 1 };
});
const median = data.median;
const picked = data.picked;
const pickedItem = items.find((item) => item.key === picked)!;
const SELECTED = 'rgba(0, 0, 0, 0.08)'; // MUI's action.selected

// Each item's rise as a bar, largest first, labelled at its end; a dashed line marks the median item. Items above it
// are in the accent, the rest grey; the picked row sits on a band with its name in bold.
function RankedRises({ width }: { width: number }) {
  const label = 132;
  const end = 64;
  const row = 38;
  const top = 26;
  const x = d3.scaleLinear().domain([0, d3.max(items, (item) => item.change) || 1]).range([0, Math.max(10, width - label - end)]);
  return (
    <div style={{ position: 'relative', height: top + items.length * row }}>
      <div style={{ position: 'absolute', left: label + x(median), top: 0, bottom: 0, borderLeft: `1.5px dashed ${inks.muted}` }} />
      <div style={{ position: 'absolute', left: label + x(median) + 6, top: 0, fontSize: 12, color: inks.muted }}>{`中位商品 ${rise(median)}`}</div>
      {items.map((item, index) => {
        const on = item.key === picked;
        const above = item.change > median;
        return (
          <div key={item.key} style={{ position: 'absolute', top: top + index * row, left: 0, right: 0, height: row - 4, borderRadius: 4,
            display: 'flex', alignItems: 'center', background: on ? SELECTED : 'transparent' }}>
            <div style={{ width: label, paddingLeft: 8, boxSizing: 'border-box' }}>
              <div style={{ fontSize: 14, fontWeight: on ? 700 : 500, lineHeight: 1.2 }}>{item.name}</div>
              <div style={{ fontSize: 11.5, color: inks.muted, lineHeight: 1.3 }}>{`${money(item.first)} → ${money(item.last, item.first)}`}</div>
            </div>
            <div style={{ height: 18, width: x(item.change), background: above ? inks.accent : inks.faint, borderRadius: '0 3px 3px 0', opacity: on ? 1 : 0.8 }} />
            <div style={{ marginLeft: 8, fontSize: 14, fontWeight: 700, color: above ? inks.accent : inks.text }}>{rise(item.change)}</div>
          </div>
        );
      })}
    </div>
  );
}

// One item's price over time, its first and last prices labelled and its peak marked when it stood well above the end.
function PriceLine({ item, width }: { item: Item; width: number }) {
  const height = 300;
  const margin = { top: 30, right: 90, bottom: 28, left: 52 };
  const points = item.points;
  const x = d3.scaleUtc().domain(d3.extent(points, (point) => point.date) as [Date, Date]).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, d3.max(points, (point) => point.price)! * 1.08]).nice().range([height - margin.bottom, margin.top]);
  const first = points[0];
  const last = points[points.length - 1];
  const peak = d3.greatest(points, (point) => point.price);
  const showPeak = peak && peak.price > last.price * 1.1;
  const halo = { stroke: inks.page, strokeWidth: 4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' };
  const line = d3.line<Point>().x((point) => x(point.date)).y((point) => y(point.price));
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label={`${item.name}价格走势`}>
      <text x={0} y={12} fill={inks.muted}>{`美元 / ${item.unit}`}</text>
      {y.ticks(4).map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width - margin.right} stroke={tick === 0 ? inks.muted : inks.grid} />
          <text x={margin.left - 8} dy="0.35em" textAnchor="end" fill={inks.muted}>{money(tick)}</text>
        </g>
      ))}
      {x.ticks(5).map((tick) => (
        <text key={+tick} x={x(tick)} y={height - 8} textAnchor="middle" fill={inks.muted}>{tick.getUTCFullYear()}</text>
      ))}
      <path fill="none" stroke={inks.accent} strokeWidth={2.5} strokeLinejoin="round" d={line(points) ?? ''} />
      <circle cx={x(first.date)} cy={y(first.price)} r={4} fill={inks.accent} />
      <text x={x(first.date) + 6} y={y(first.price) - 10} fontWeight={700} fill={inks.text} {...halo}>{money(first.price, first.price)}</text>
      <circle cx={x(last.date)} cy={y(last.price)} r={4} fill={inks.accent} />
      <text x={x(last.date) + 8} y={y(last.price)} dy="0.35em" fontWeight={700} fill={inks.text}>{money(last.price, first.price)}</text>
      <text x={x(last.date) + 8} y={y(last.price)} dy="1.6em" fill={inks.muted}>{month(last.month)}</text>
      {showPeak && (
        <g>
          <circle cx={x(peak.date)} cy={y(peak.price)} r={4} fill="none" stroke={inks.text} strokeWidth={1.5} />
          <text x={x(peak.date) - 8} y={y(peak.price) - 4} textAnchor="end" fill={inks.text} {...halo}>
            <tspan fontWeight={700}>{`峰值 ${money(peak.price, first.price)}`}</tspan>
            <tspan dx={6}>{month(peak.month)}</tspan>
          </text>
        </g>
      )}
    </svg>
  );
}

// Every item's change since the start on one shared scale, the item in colour and the others faint behind it;
// each panel names its item at the left and its rise at the right, the picked one outlined.
function SmallMultiples({ width }: { width: number }) {
  const columns = width > 760 ? 4 : width > 480 ? 3 : 2;
  const gap = 18;
  const cell = (width - gap * (columns - 1)) / columns;
  const height = 120;
  const extent = [d3.min(items, (item) => d3.min(item.points, (point) => point.change))!, d3.max(items, (item) => d3.max(item.points, (point) => point.change))!];
  const dates = d3.extent(items.flatMap((item) => [item.points[0].date, item.points[item.points.length - 1].date])) as [Date, Date];
  const x = d3.scaleUtc().domain(dates).range([2, cell - 20]);
  const y = d3.scaleLinear().domain([Math.min(0, extent[0]), extent[1]]).nice().range([height - 4, 6]);
  const line = d3.line<Point>().x((point) => x(point.date)).y((point) => y(point.change));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, 1fr)`, gap }}>
      {items.map((item) => {
        const on = item.key === picked;
        const ink = item.change > median ? inks.accent : inks.text;
        const last = item.points[item.points.length - 1];
        return (
          <div key={item.key} style={{ padding: 6, borderRadius: 4, outline: on ? `2px solid ${inks.accent}` : 'none' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>{item.name}</span>
              <span style={{ fontSize: 14, fontWeight: 700, color: ink }}>{rise(item.change)}</span>
            </div>
            <svg width={cell - 12} height={height} fontSize={11} style={{ display: 'block' }}>
              <line x1={0} x2={cell - 20} y1={y(0)} y2={y(0)} stroke={inks.muted} />
              {items.filter((other) => other.key !== item.key).map((other) => (
                <path key={other.key} d={line(other.points) ?? ''} fill="none" stroke={inks.faint} strokeWidth={1} opacity={0.22} />
              ))}
              <path d={line(item.points) ?? ''} fill="none" stroke={ink} strokeWidth={2} />
              <circle cx={x(last.date)} cy={y(last.change)} r={3} fill={ink} />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

type Props = Record<string, unknown>;
const flint = data.flint as Record<string, Props>;

// The captured FlintChart props; the two line charts' rows are rebuilt from the prices exactly as the app builds them.
const title = (item: Item) => `${item.name} ${rise(item.change)}`;
const side = (item: Item) => (item.change > median ? '高于中位' : '不高于中位');
const priceProps: Props = { ...flint.price, data: pickedItem.points.map((point) => ({ month: point.month, price: point.price })) };
const multiplesProps: Props = {
  ...flint.multiples,
  data: items.flatMap((item) => item.points.map((point) => ({ item: title(item), month: point.month, change: 100 * point.change, side: side(item) }))),
};

const df = (props: Props, width: number, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={width} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

const LOOK = flint.rises.theme as Record<string, unknown>;
const look = (over: Record<string, unknown>) => {
  const merged: Record<string, unknown> = { ...LOOK };
  for (const [key, value] of Object.entries(over)) merged[key] = { ...(LOOK[key] as object), ...(value as object) };
  return merged;
};

const pickedName = pickedItem.name;
const medianPct = 100 * median;
const risesBest: Props = {
  ...flint.rises,
  focus: undefined,
  annotations: [],
  theme: look({ annotation: { unit: 'never', numberFormat: { signed: true } }, dataLabels: { placement: 'outsideMark' } }),
  updates: [
    { id: 'picked', ops: [
      { op: 'set-style', targets: [{ select: { where: { item: { in: [pickedName] } } } }], value: { state: 'emphasized', mutedOpacity: 0.8 } },
      { op: 'annotate-region', name: 'picked-row', value: { y: [pickedName], color: '#000000', opacity: 0.08 } },
    ] },
    { id: 'median', ops: [
      { op: 'set-overlay', name: 'median-rule', value: { mark: 'rule', role: 'annotation', data: { values: [{ x: medianPct }] },
        encodings: { x: { field: 'x' } }, style: { stroke: inks.muted, strokeWidth: 1.5, strokeDash: [4, 3] } } },
      { op: 'annotate-region', name: 'median-text', value: { x: [medianPct - 0.5, medianPct + 0.5], text: `中位商品 ${rise(median)}`, placement: 'above', color: inks.muted, opacity: 0 } },
    ] },
  ],
};

const first = pickedItem.points[0];
const last = pickedItem.points[pickedItem.points.length - 1];
const peak = d3.greatest(pickedItem.points, (point) => point.price)!;
const priceBest: Props = {
  ...priceProps,
  annotations: [{ at: { month: first.month }, text: money(first.price, first.price) }],
  theme: look({ ink: { series: { single: inks.accent } } }),
  updates: [
    { id: 'end', ops: [
      { op: 'annotate-text', target: { select: { key: { month: last.month } } }, value: { text: `${money(last.price, first.price)}\n${month(last.month)}`, anchor: 'point' } },
    ] },
    { id: 'peak', ops: [
      { op: 'set-overlay', name: 'peak-ring', value: { mark: 'point', role: 'annotation', data: { values: [{ x: peak.month, y: peak.price }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' } }, style: { fill: 'none', stroke: inks.text, strokeWidth: 1.5, pointRadius: 4 } } },
      { op: 'set-overlay', name: 'peak-text', value: { mark: 'text', role: 'annotation', data: { values: [{ x: peak.month, y: peak.price, text: `峰值 ${money(peak.price, first.price)}  ${month(peak.month)}` }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } }, style: { fill: inks.text, fontSize: 12, fontWeight: 'bold', textAlign: 'end', dx: -8, dy: -4 } } },
    ] },
  ],
};

// Each panel carries every item: its own line in its side's ink, the others as faint context lines (`detail` per item).
const order = items.map(title);
const multiplesBest: Props = {
  ...flint.multiples,
  data: items.flatMap((panel) => [...items.filter((other) => other !== panel), panel].flatMap((other) => other.points.map((point) => ({
    item: title(panel), month: point.month, change: 100 * point.change, side: other === panel ? side(panel) : '其他', series: other.name,
  })))),
  encodings: { ...(flint.multiples.encodings as object), column: { field: 'item', sortBy: JSON.stringify(order) }, detail: 'series' },
  semanticTypes: { ...(flint.multiples.semanticTypes as object), side: { semanticType: 'Category', colors: { 高于中位: inks.accent, 不高于中位: inks.text, 其他: '#e6e6e6' } } },
  focus: undefined,
  theme: look({ ink: { series: { minContrast: { stroke: 1 } } }, facets: { header: { style: 'flushLabel', presence: 'emphasised' } }, annotation: { unit: 'never' } }),
  updates: [
    { id: 'picked', ops: [
      { op: 'annotate-enclosure', name: 'picked-panel', value: { targets: [{ select: { where: { series: { in: [pickedItem.name] }, side: { in: [side(pickedItem)] } } } }], shape: 'rect', color: inks.accent, width: 2 } },
    ] },
  ],
};

export const app: AppDef = {
  id: 'cpi',
  title: 'Illustrated report (中文) · cpi',
  summary: 'Eleven household prices, August 2005 to August 2025, eggs picked: the ranked rises with the median item marked, the picked item\'s price with its start, peak and end, and every item on one scale as small multiples with the others as grey context. The hand-tuned Flint page draws the same with value labels, DF notes and a faceted line chart.',
  inks,
  cases: [
    {
      id: 'rises',
      title: '哪些涨得最多',
      width: HALF,
      d3: <RankedRises width={HALF} />,
      flint: df(flint.rises, HALF),
      flintBest: df(risesBest, HALF),
      flintBestNote: 'No DF `focus` (its note doubles the label): `set-style` emphasized with `mutedOpacity: 0.8`, an `annotate-region` band on the picked row, `dataLabels.placement: "outsideMark"`, `numberFormat.signed`, and the median as a dashed rule overlay with its caption on an invisible `annotate-region` placed `above`. That caption now lands inside the plot, wrapped onto two lines over the eggs bar.',
      gaps: [
        { kind: 'bug', area: 'direct-labels', text: 'The picked bar prints its value twice: "208%" in white inside and "— 208" past the end. DF turns `focus` into an `annotate-text` note on the bar, and Flint draws it beside the value label already there, in another format. A note on a mark whose value is printed should take the label\'s place (or its format), not add a second number.' },
        { kind: 'missing', area: 'composition', text: 'd3 writes each row as two lines, the name in 14 px over a muted "$1.17 → $3.59". Flint\'s category names are one string in one style, so both Flint versions show the name alone, 12.5 px in the muted axis ink.' },
        { kind: 'missing', area: 'emphasis', text: 'd3 marks the picked row with a band under its name and bar and sets the name in bold. Flint outlines the bar and fades the rest; `annotate-region` on `y: ["鸡蛋"]` gives the band, but only across the plot, and nothing makes one category name bold.' },
        { kind: 'missing', area: 'annotations', text: 'The median\'s caption: d3 sets "中位商品 +37%" above the plot at the top of the dashed line. Flint\'s reference rule has no caption of its own, and DF\'s annotation sets it at the last category, beside "31%".' },
        { kind: 'bug', area: 'annotations', text: 'The best version\'s workaround, an invisible zero-width `annotate-region` with `placement: "above"`, draws its text inside the plot rather than above it: "中位商品" / "+37%" wrapped onto two lines at 13 px, over the eggs bar.' },
        { kind: 'knob', area: 'direct-labels', text: 'Labels inside the bars and unsigned ("37%" in a 37% grey bar): `dataLabels.placement: "outsideMark"` and `numberFormat.signed: true` give d3\'s "+37%" at the bar ends. The above-median values in the accent (d3) have no option: `inkMode: "matchSeries"` would paint the rest in the bars\' light grey.' },
      ],
    },
    {
      id: 'price',
      title: `${pickedItem.name}：每${pickedItem.unit} ${money(pickedItem.first)} → ${money(pickedItem.last, pickedItem.first)}`,
      width: HALF,
      d3: <PriceLine item={pickedItem} width={HALF} />,
      flint: df(priceProps, HALF),
      flintBest: df(priceBest, HALF),
      flintBestNote: '`ink.series.single` in the accent; the peak as overlays (a hollow point, `fill: "none"`, and its text `textAlign: "end"`, `dx: -8`); the end as an `annotate-text` with a line break.',
      gaps: [
        { kind: 'default', area: 'annotations', text: 'The peak note is clipped at the right edge ("峰值 $6.23，202", the text runs to 490 px in a 456 px drawing): DF writes it as a text overlay centred over the point, and Flint lets overlay text run off the plot. d3 sets it to the left of the point; with `textAlign: "end"`, `dx: -8` it fits, but only because the peak is near the right. Overlay text should flip or shift to stay inside.' },
        { kind: 'missing', area: 'direct-labels', text: 'd3 writes the end value in a 90 px gutter right of the line, the price bold and the month muted beneath. Flint places the note where it fits inside the plot, with a leader across the line, in one regular style: above-left on the hand-tuned version ("$3.59，2025年8月"), below-left on the best. A one-series line has no end label with reserved room (`legend.placement: ["seriesEnd"]` with `endValue` drew nothing for a single-value colour).' },
        { kind: 'knob', area: 'marks', text: 'The line is the house\'s blue, not the page\'s accent: `ink.series.single` sets it. The hollow peak ring needs a point overlay with `fill: "none"` and a stroke; DF\'s notes always draw a filled dot.' },
        { kind: 'bug', area: 'axes', text: 'The date axis labels every second year (2006 … 2024, ten labels about 39 px apart, 13 px), though the nyt theme asks `tickDensity: "sparse"` (about 3 intervals, 72–240 px apart) and date axes are meant to follow it. d3 labels 2010, 2015, 2020, 2025.' },
        { kind: 'default', area: 'axes', text: 'Flint\'s y ruler runs 0 · $2.00 · $4.00 · $6.00 · $8.00: the zero tick drops the "$" the others carry, and the ruler ends on a guide at $8.00, leaving the top fifth of the plot empty above the $6.23 peak. d3 prints "$0" and stops at $6.00.' },
        { kind: 'bug', area: 'annotations', text: 'The "$1.17" start note overlaps the "$2.00" tick label at the plot\'s left edge in both Flint versions: notes are placed clear of the line but not of the axis labels. d3 sets it inside the plot, right of the first point.' },
      ],
    },
    {
      id: 'multiples',
      title: '每种商品的走势',
      width: FULL,
      d3: <SmallMultiples width={FULL} />,
      flint: df(multiplesProps, FULL),
      flintBest: df(multiplesBest, FULL),
      flintBestNote: 'Every panel carries every item (11× the rows, `detail` per item, the others in a light grey with `ink.series.minContrast.stroke: 1`); panel order by `column.sortBy` with the explicit list; `facets.header` `emphasised` (headers in the page ink; `flushLabel` changes nothing, they stay centred); the picked panel by `annotate-enclosure` on its own line (it boxes the line, not the panel).',
      gaps: [
        { kind: 'bug', area: 'composition', text: 'The panels are not in the order given: `semanticTypes.item.sortOrder` (honoured on x, y and colour) is dropped on the column channel (the facet compiles with `sort: null`), so eggs, the story, comes last. An explicit list in `encodings.column.sortBy` does order them.' },
        { kind: 'missing', area: 'composition', text: 'Panel headers with the name bold at the left and the rise, coloured, at the right: a facet header is one string, so the page folds the rise into the item ("鸡蛋 +208%"). They are also centred, 9 px and regular (muted in the hand-tuned version) where d3 sets 14 px bold; `facets.header.style: "flushLabel"` is declared but no backend reads it.' },
        { kind: 'workaround', area: 'composition', text: 'The other items as faint grey lines behind each panel (left out of the app\'s Flint version): only by copying every item into every panel (29k rows) on a `detail` channel. Flint would darken the grey (`ink.series.minContrast.stroke: 1` keeps it at #e6e6e6), and the context lines keep the subject\'s 2 px stroke and its start and end dots: no per-series weight or opacity. d3 draws them at 1 px, 0.22 opacity, with no dots.' },
        { kind: 'bug', area: 'emphasis', text: 'The picked panel is not marked: DF\'s `focus: { item }` is dropped because the facet field "is not a field the marks carry", so no update can target a panel. `annotate-enclosure` on the picked line boxes the line\'s extent, not the panel.' },
        { kind: 'default', area: 'text-size', text: 'The y ticks read "600%, 400, 200, 0, −200" (best: "600%, 400%, …") and the years 2005 … 2025, all at 8 px (the theme asks 12), and the ruler repeats on every row. The panels\' plots are about 190 × 110 px, small enough that Flint shrinks their type. d3 draws no ruler here, only the zero line, as the caption says one scale holds.' },
        { kind: 'default', area: 'marks', text: 'Flint puts a dot at both ends of each line; d3 marks only the end, the value the rise is read from.' },
      ],
    },
  ],
};

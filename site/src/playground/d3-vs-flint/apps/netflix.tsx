import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import type { ChartAssemblyInput, ChartUpdate } from 'flint-chart';
import { DfFlint, FlintDirect, dfFlintInput, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/netflix.json';

/**
 * Linked dashboard · netflix (DF sample_netflix_linked, netflix_watch_patterns.{d3,flint}.app.jsx), Jan–Jun 2025,
 * hours viewed. A third-width Shows-vs-Movies pair, a two-thirds-width month column chart, then the top 15
 * titles and a views × hours scatter of the top 100 side by side. A click on a type or a month highlights it
 * everywhere; the last two cases show March picked.
 */

const inks = data.inks as Inks;
// The DF frame is 1000 px; the container pads 24 px each side and the grid gaps are 40 px.
const THIRD = 291;
const TWO_THIRDS = 621;
const HALF = 456;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAME = Object.fromEntries(MONTHS.map((month, index) => [month, d3.timeFormat('%B')(new Date(2000, index, 1))]));
const TYPES = [{ key: 'Shows', plural: 'Shows', one: 'a show' }, { key: 'Movies', plural: 'Movies', one: 'a movie' }];
const typeOf = (key: string) => TYPES.find((type) => type.key === key)!;
const GREY = '#d9d9d9';
const MID = '#a6a6a6';

// 5.5B, 71B, 840M: two significant digits from a billion up, three below (the app's own `big`).
const big = (value: number | null | undefined) => (value == null ? '—' : d3.format(value >= 1e9 ? '.2~s' : '.3~s')(value).replace('G', 'B'));
const halo = (page: string) => ({ stroke: page, strokeWidth: 4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' });
const short = (title: string) => title.replace(/: Limited Series$/, '');
const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

type Metric = 'hours' | 'views';
interface Cell { title_type: string; month: string; hours: number; views: number; titles: number }
interface Title { title_type: string; title: string; month: string; hours: number; views: number }
interface Selection { type: string | null; month: string | null }

const cells = data.cells as Cell[];
const leaders = data.leaders as Title[];
const top = leaders.slice(0, 15);
const NONE: Selection = { type: null, month: null };
const MARCH: Selection = { type: null, month: 'Mar' };
const sum = <T,>(rows: T[], field: keyof T) => d3.sum(rows, (row) => Number(row[field]) || 0);
const matches = (row: { title_type: string; month: string }, selection: Selection) =>
  (!selection.type || row.title_type === selection.type) && (!selection.month || row.month === selection.month);

// Movies and shows as two bars of the measure. A picked type is in the accent, the other grey; a picked
// month shows as its part of each bar, in the accent, with the rest grey.
function TypeBars({ selection, metric = 'hours', height, width }: { selection: Selection; metric?: Metric; height: number; width: number }) {
  const active = Boolean(selection.type || selection.month);
  const bars = TYPES.map((type) => {
    const rows = cells.filter((row) => row.title_type === type.key);
    const total = sum(rows, metric);
    const part = selection.month ? sum(rows.filter((row) => row.month === selection.month), metric) : total;
    return { ...type, total, part, on: !selection.type || selection.type === type.key };
  });
  const x = d3.scaleLinear().domain([0, d3.max(bars, (bar) => bar.total) || 1]).range([0, Math.max(width - 96, 10)]);
  const band = 34;
  const step = (height - 8) / bars.length;
  return (
    <svg width={width} height={height} fontSize={13} role="img">
      {bars.map((bar, index) => {
        const top = index * step + (step - band - 22) / 2;
        const color = !active || (bar.on && !selection.month) ? inks.accent : GREY;
        const label = selection.month ? `${big(bar.part)} of ${big(bar.total)}` : big(bar.total);
        return (
          <g key={bar.key}>
            <text x={0} y={top + 14} fontSize={14} fontWeight={700} fill={bar.on || !active ? inks.text : inks.muted}>{bar.plural}</text>
            <rect x={0} y={top + 22} width={x(bar.total)} height={band} fill={color} rx={1} />
            {selection.month && <rect x={0} y={top + 22} width={x(bar.part)} height={band} fill={bar.on ? inks.accent : MID} rx={1} />}
            <text x={x(bar.total) + 8} y={top + 22 + band / 2} dy="0.35em" fill={bar.on || !active ? inks.text : inks.muted}
              fontWeight={bar.on && active ? 700 : 400} style={{ fontVariantNumeric: 'tabular-nums' }}>{label}</text>
          </g>
        );
      })}
    </svg>
  );
}

// The measure by calendar month of release, one column each, labelled at its top. A picked month is in the
// accent and the rest grey; a picked type shows as its part of each column.
function MonthColumns({ selection, metric = 'hours', height, width }: { selection: Selection; metric?: Metric; height: number; width: number }) {
  const active = Boolean(selection.type || selection.month);
  const columns = MONTHS.map((month) => {
    const rows = cells.filter((row) => row.month === month);
    const total = sum(rows, metric);
    const part = selection.type ? sum(rows.filter((row) => row.title_type === selection.type), metric) : total;
    return { month, total, part, on: !selection.month || selection.month === month };
  });
  const margin = { top: 20, bottom: 26 };
  const x = d3.scaleBand().domain(MONTHS).range([0, width]).paddingInner(0.2).paddingOuter(0.05);
  const y = d3.scaleLinear().domain([0, d3.max(columns, (column) => column.total) || 1]).range([height - margin.bottom, margin.top]);
  return (
    <svg width={width} height={height} fontSize={12} role="img">
      <line x1={0} x2={width} y1={y(0)} y2={y(0)} stroke={inks.text} />
      {columns.map((column) => {
        const left = x(column.month)!;
        const lit = column.on ? inks.accent : MID;
        return (
          <g key={column.month}>
            <rect x={left} y={y(column.total)} width={x.bandwidth()} height={y(0) - y(column.total)}
              fill={active && !(column.on && !selection.type) ? GREY : inks.accent} />
            {selection.type && <rect x={left} y={y(column.part)} width={x.bandwidth()} height={y(0) - y(column.part)} fill={lit} />}
            <text x={left + x.bandwidth() / 2} y={y(column.part) - 5} textAnchor="middle" fill={column.on ? inks.text : inks.muted}
              fontWeight={selection.month === column.month ? 700 : 400} style={{ fontVariantNumeric: 'tabular-nums' }}
              {...halo(selection.type ? GREY : inks.page)}>
              {big(column.part)}
            </text>
            <text x={left + x.bandwidth() / 2} y={height - 7} textAnchor="middle" fontSize={13}
              fontWeight={selection.month === column.month ? 700 : 400} fill={column.on ? inks.text : inks.muted}>{column.month}</text>
          </g>
        );
      })}
    </svg>
  );
}

// The 15 most-watched titles, ranked, the value at each bar's end; titles in the selection in the accent.
function TopTitles({ rows, selection, metric = 'hours', width }: { rows: Title[]; selection: Selection; metric?: Metric; width: number }) {
  const active = Boolean(selection.type || selection.month);
  const labelWidth = 228;
  const step = 24;
  const height = rows.length * step;
  const x = d3.scaleLinear().domain([0, d3.max(rows, (row) => row[metric]) || 1]).range([0, Math.max(width - labelWidth - 52, 10)]);
  return (
    <svg width={width} height={height} fontSize={13} role="img">
      {rows.map((row, index) => {
        const on = !active || matches(row, selection);
        return (
          <g key={`${row.title_type}-${row.title}`} transform={`translate(0,${index * step})`}>
            <title>{`${row.title} (${typeOf(row.title_type).one.slice(2)}, ${row.month === 'Unknown' ? 'release date unknown' : `released in ${MONTH_NAME[row.month]}`})`}</title>
            <text x={labelWidth - 8} y={step / 2} dy="0.35em" textAnchor="end" fill={on ? inks.text : inks.muted} fontWeight={active && on ? 600 : 400}>{clip(row.title, 32)}</text>
            <rect x={labelWidth} y={4} width={x(row[metric])} height={step - 8} fill={on ? inks.accent : GREY} />
            <text x={labelWidth + x(row[metric]) + 6} y={step / 2} dy="0.35em" fill={on ? inks.text : inks.muted}
              style={{ fontVariantNumeric: 'tabular-nums' }}>{big(row[metric])}</text>
          </g>
        );
      })}
    </svg>
  );
}

// The top 100 titles by views and hours: titles in the selection in the accent, the rest grey behind them,
// the three biggest in the selection named.
function ViewsHours({ rows, selection, metric = 'hours', height, width }: { rows: Title[]; selection: Selection; metric?: Metric; height: number; width: number }) {
  const active = Boolean(selection.type || selection.month);
  const margin = { top: 12, right: 16, bottom: 30, left: 44 };
  const x = d3.scaleLinear().domain([0, d3.max(rows, (row) => row.views) || 1]).nice(4).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (row) => row.hours) || 1]).nice(4).range([height - margin.bottom, margin.top]);
  const lit = rows.filter((row) => !active || matches(row, selection));
  // Name the three biggest lit titles, each on the first side of its point where its words clear the others'.
  const placed: number[][] = [];
  const named = [...lit].sort((a, b) => b[metric] - a[metric]).slice(0, 3).map((row) => {
    const [px, py, text] = [x(row.views), y(row.hours), clip(short(row.title), 30)] as const;
    const w = text.length * 7;
    const options = [
      { x: px + 9, y: py, anchor: 'start', box: [px + 9, py - 8, px + 9 + w, py + 8] },
      { x: px - 9, y: py, anchor: 'end', box: [px - 9 - w, py - 8, px - 9, py + 8] },
      { x: px, y: py - 14, anchor: 'middle', box: [px - w / 2, py - 22, px + w / 2, py - 6] },
      { x: px, y: py + 16, anchor: 'middle', box: [px - w / 2, py + 8, px + w / 2, py + 24] },
    ];
    const fits = (option: (typeof options)[number]) => option.box[0] >= margin.left && option.box[2] <= width
      && placed.every((box) => option.box[2] < box[0] || option.box[0] > box[2] || option.box[3] < box[1] || option.box[1] > box[3]);
    const choice = options.find(fits) || options[0];
    placed.push(choice.box);
    return { row, text, ...choice };
  });
  const order = [...rows].sort((a, b) => Number(!active || matches(a, selection)) - Number(!active || matches(b, selection)));
  return (
    <svg width={width} height={height} fontSize={12} role="img">
      {y.ticks(4).map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width - margin.right} stroke={tick === 0 ? inks.text : inks.grid} />
          <text x={margin.left - 6} dy="0.35em" textAnchor="end" fill={inks.muted}>{big(tick)}</text>
        </g>
      ))}
      {x.ticks(4).map((tick) => (
        <text key={tick} x={x(tick)} y={height - 10} textAnchor="middle" fill={inks.muted}>{big(tick)}</text>
      ))}
      {order.map((row) => {
        const on = !active || matches(row, selection);
        return (
          <circle key={`${row.title_type}-${row.title}`} cx={x(row.views)} cy={y(row.hours)} r={on ? 4.5 : 3.5}
            fill={on ? inks.accent : GREY} fillOpacity={on ? 0.85 : 1} stroke={inks.page} strokeWidth={1}>
            <title>{`${row.title}: ${big(row.hours)} hours, ${big(row.views)} views`}</title>
          </circle>
        );
      })}
      {named.map((label) => (
        <text key={label.row.title} x={label.x} y={label.y} dy="0.35em" textAnchor={label.anchor as 'start' | 'end' | 'middle'}
          fontSize={12.5} fontWeight={600} fill={inks.text} {...halo(inks.page)}>{label.text}</text>
      ))}
    </svg>
  );
}

// The Flint version's rows for a picked month, built as the app builds them (splitRows and monthRows).
function splitRows(field: 'title_type' | 'month', values: string[], other: 'title_type' | 'month', picked: string | null,
  rest: string, whole: string, metric: Metric) {
  return values.flatMap((value) => {
    const rows = cells.filter((row) => row[field] === value);
    const total = sum(rows, metric);
    if (!picked) return [{ [field]: value, [other]: whole, [metric]: total }];
    const part = sum(rows.filter((row) => row[other] === picked), metric);
    return [{ [field]: value, [other]: picked, [metric]: part }, { [field]: value, [other]: rest, [metric]: total - part }];
  });
}
const pickedTypeRows = (selection: Selection, metric: Metric = 'hours') =>
  splitRows('title_type', TYPES.map((type) => type.key), 'month', selection.month, 'Other months', 'All months', metric);
const pickedMonthRows = (selection: Selection, metric: Metric = 'hours') => (selection.month && !selection.type
  ? MONTHS.flatMap((month) => TYPES.map((type) => ({ month, title_type: type.key,
    [metric]: sum(cells.filter((row) => row.month === month && row.title_type === type.key), metric) })))
  : splitRows('month', MONTHS, 'title_type', selection.type, 'Other', 'All', metric));
const focusOf = (selection: Selection) => (selection.type || selection.month
  ? { ...(selection.type ? { title_type: selection.type } : {}), ...(selection.month ? { month: selection.month } : {}) } : null);

const df = (props: Record<string, unknown>, width: number, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={width} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

type Json = Record<string, unknown>;
const isJson = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);
const merge = (base: Json, over: Json): Json => Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(over)])]
  .map((key) => [key, isJson(base[key]) && isJson(over[key]) ? merge(base[key] as Json, over[key] as Json) : key in over ? over[key] : base[key]]));

// The DF chart as DF builds it, plus what only Flint's own input reaches: theme knobs, assembly options
// (DfFlint has no way to pass them) and extra update ops.
function best(props: Json, width: number, more: { theme?: Json; options?: Json; updates?: Json[]; dropFocus?: boolean; props?: Json }): ReactNode {
  const all = { ...props, ...(more.props ?? {}), ...(more.dropFocus ? { focus: null } : {}) } as unknown as DfFlintProps;
  const { spec, updates } = dfFlintInput({ ...all, width, surface: inks.surface, noteInks: { strong: inks.text, quiet: inks.muted } });
  const raw = spec as unknown as Json;
  const tuned = {
    ...raw,
    theme_spec: merge(raw.theme_spec as Json, more.theme ?? {}),
    options: { ...(raw.options as Json), ...(more.options ?? {}) },
  } as unknown as ChartAssemblyInput;
  return <FlintDirect spec={tuned} updates={[...updates, ...((more.updates ?? []) as unknown as ChartUpdate[])]}
    width={width} height={all.height ?? 260} surface={inks.surface} />;
}

// A text overlay in data space: precomputed words pinned to marks, the only way to print what Flint will not.
const textOverlay = (name: string, values: Json[], x: string, y: string, style: Json) => ({
  id: name,
  ops: [{ op: 'set-overlay', name, value: { mark: 'text', role: 'annotation', data: { values },
    encodings: { x: { field: x }, y: { field: y }, text: { field: 'text' } }, style } }],
});
// The picked marks lit, the rest grey (the d3 version's GREY) rather than a paler accent.
const pickOps = (picked: Json, rest: Json) => ({
  id: 'best-pick',
  ops: [
    { op: 'set-style', targets: [{ select: { where: rest } }], value: { fill: GREY } },
    { op: 'set-style', targets: [{ select: { where: picked } }], value: { state: 'emphasized', mutedOpacity: 1 } },
  ],
});

const flint = data.flint as Record<string, Record<string, unknown>>;
const flintTop = { ...flint.top, data: top };
const flintScatter = { ...flint.scatter, data: leaders };
const flintTypesMarch = { ...flint.types, data: pickedTypeRows(MARCH), focus: focusOf(MARCH) };
const flintMonthsMarch = { ...flint.months, data: pickedMonthRows(MARCH), focus: focusOf(MARCH) };

const typeTotals = TYPES.map((type) => {
  const rows = cells.filter((row) => row.title_type === type.key);
  return { title_type: type.key, hours: sum(rows, 'hours'), part: sum(rows.filter((row) => row.month === 'Mar'), 'hours') };
});
const monthTotals = MONTHS.map((month) => ({ month, hours: sum(cells.filter((row) => row.month === month), 'hours') }));
const named = [...leaders].sort((a, b) => b.hours - a.hours).slice(0, 3)
  .map((row) => ({ at: { views: row.views, hours: row.hours }, text: clip(short(row.title), 30) }));
// Names over the bars, in the page's ink and at its size.
const namesAbove = { labels: { rowNames: 'above' }, type: { axisLabel: { size: 14, weight: 'bold', color: inks.text } } };
const OTHER_MONTHS = MONTHS.filter((month) => month !== 'Mar');

export const app: AppDef = {
  id: 'netflix',
  title: 'Linked dashboard · netflix',
  summary: 'Jan–Jun 2025 Netflix engagement, hours viewed: shows against movies, the twelve release months, the top 15 titles and a views × hours scatter of the top 100, every mark in the accent and every value printed; a click on a type or a month greys the rest everywhere.',
  inks,
  cases: [
    {
      id: 'types',
      title: 'Shows took 75% of all hours',
      width: THIRD,
      d3: <TypeBars selection={NONE} height={210} width={THIRD} />,
      flint: df(flint.types, THIRD),
      flintBest: best(flint.types, THIRD, { theme: namesAbove }),
      flintBestNote: '`labels.rowNames: "above"` and `type.axisLabel` (14 px asked, drawn at 12.5 px because the 255 px drawing scales type by (255 / 360)^0.3; bold, page ink).',
      gaps: [
        { kind: 'knob', area: 'layout', text: 'd3 sets each name in bold over its bar, so the bar starts at the chart\'s left edge. `labels.rowNames: "above"` with a bold `type.axisLabel` does the same; Flint still keeps a 12 px margin before the names and bars, and draws a dark category-axis rule down the bars\' base in the hand-tuned version, where d3 has none.' },
      ],
    },
    {
      id: 'months',
      title: 'Titles released in March drew the most hours: 5.8B',
      width: TWO_THIRDS,
      d3: <MonthColumns selection={NONE} height={230} width={TWO_THIRDS} />,
      flint: df(flint.months, TWO_THIRDS),
      flintBest: best(flint.months, TWO_THIRDS, { theme: { annotation: { numberFormat: { precision: 'one' } }, layout: { targetWidth: TWO_THIRDS } } }),
      flintBestNote: '`numberFormat.precision: "one"` (5.5B, but 5.0B), and `layout.targetWidth` set to the card so the stated sizes are not grown with the width (values drawn at 12 px, month names at 12.5 px: the drawing is 578 px, not the 621 px card).',
      gaps: [
        { kind: 'knob', area: 'direct-labels', text: 'Flint prints up to three significant digits (5.5B, 5.46B, 5.78B, 4.99B, 3.03B); d3\'s `big` prints two from a billion up (5.5B, 5B, 3B). Flint will not round so far that two different bars print the same number, and Jan (5.495B) and Feb (5.465B) would both read 5.5B. `numberFormat.precision: "one"` turns that off but prints 5.0B and 3.0B: Flint has no significant-digits setting that trims trailing zeros (d3 `~`).' },
        { kind: 'default', area: 'text-size', text: 'Type grows with the card: sizes scale by (width / `layout.targetWidth` 360)^0.3, so on this 621 px card the month names are 15 px (13 asked) and the values 13.5 px (12 asked). On the 291 px Shows/Movies card the same theme prints values at 12 px. DF type is a fixed px size on every card. Setting `layout.targetWidth` to each card\'s width undoes the scaling one chart at a time; there is no switch for fixed sizes.' },
        { kind: 'default', area: 'layout', text: 'Flint draws the chart 578 px wide in the 621 px card, and inside it the 12 columns are 30 px wide on a 46 px step, spanning 536 px with about 20 px empty at each end. The d3 columns are 42 px wide on a 52 px step and run edge to edge.' },
        { kind: 'knob', area: 'text-size', text: 'd3 sets the month names in the page ink; Flint uses the muted axis ink (#747474), so the values above read stronger than the months. `type.axisLabel.color` sets it.' },
      ],
    },
    {
      id: 'top',
      title: 'Squid Game: Season 2 led with 840M hours',
      width: HALF,
      d3: <TopTitles rows={top} selection={NONE} width={HALF} />,
      flint: df(flintTop, HALF),
      flintBest: best(flintTop, HALF, { theme: { type: { axisLabel: { color: inks.text } }, layout: { targetWidth: HALF } } }),
      flintBestNote: '`type.axisLabel.color` in the page ink. `layout.targetWidth` at the card width changes nothing visible: names and values are 12 px either way.',
      gaps: [
        { kind: 'knob', area: 'text-size', text: 'Titles print in the muted axis ink (#747474) at 12 px; d3 prints them in the page ink at 13 px, so the ranking reads as content. `type.axisLabel.color` fixes the ink.' },
        { kind: 'default', area: 'layout', text: 'Long titles are cut at about 172 px ("When Life Gives You Tangerin…", "The Trauma Code: Heroes on …") because the name column is capped. d3 gives names 228 px and cuts at 32 characters ("When Life Gives You Tangerines:…").' },
      ],
    },
    {
      id: 'scatter',
      title: 'Shows draw 6.9 hours per view, movies 1.8',
      width: HALF,
      d3: <ViewsHours rows={leaders} selection={NONE} height={360} width={HALF} />,
      flint: df(flintScatter, HALF),
      flintBest: best(flintScatter, HALF, { props: { annotations: named }, options: { canvasFit: 'off' },
        theme: { geometry: { point: { halo: { presence: 'full', width: 1 } } } } }),
      flintBestNote: 'Three DF `annotations` (`at` a point) for the three biggest titles, `options.canvasFit: "off"` so the plot keeps its full width (a 386 px plot; the 468 px drawing is then scaled down 2.6% into the card), and `geometry.point.halo` for the d3 version\'s white ring.',
      gaps: [
        { kind: 'bug', area: 'layout', text: 'Flint draws the scatter 401 px wide in the 456 px card, with a 332 px plot where d3 has 396 px. The y labels it prints ("1B", "500M") are 33 px wide, but the label column is sized from full numbers (`widestTick` formats with `,.12~g`: "1,000,000,000"), so canvas-contain shrinks the plot far more than the 12 px the drawing was over. `options.canvasFit: "off"` gives a 386 px plot.' },
        { kind: 'knob', area: 'direct-labels', text: 'd3 names the three biggest titles, each on the first side of its dot that clears the others. The hand-tuned Flint version names one, because the page passed `annotations` with one entry. Given three, Flint places each above its dot without collisions, wrapping "When Life Gives You Tangerines" onto two lines. The page still chooses the three and passes their coordinates; Flint has no "name the N largest" option.' },
        { kind: 'default', area: 'marks', text: 'd3 draws 9 px dots at 0.85 opacity, each ringed in the page colour, so the pile-up near the origin stays countable. Flint draws plain 7 px dots; `geometry.point.halo` adds the ring.' },
        { kind: 'knob', area: 'axes', text: 'The y ruler has two intervals (0 · 500M · 1B) where d3 has five (every 200M): datawrapper\'s `structure.axis.measure.tickDensity: "sparse"`; `"normal"` would graduate it more finely. The x axis stops at the data (about 167M, the biggest dot on the plot edge) with no closing tick, as Flint keeps an ungridded dot axis unrounded; d3 rounds it to 200M.' },
      ],
    },
    {
      id: 'types-march',
      title: "March picked · Of March releases' hours, 82% went to shows",
      width: THIRD,
      d3: <TypeBars selection={MARCH} height={210} width={THIRD} />,
      flint: df(flintTypesMarch, THIRD),
      flintBest: best(flintTypesMarch, THIRD, {
        theme: { type: { axisLabel: { size: 14, weight: 'bold', color: inks.text } } },
        dropFocus: true, props: { chartProperties: { showValueLabels: false } },
        updates: [pickOps({ month: { in: ['Mar'] } }, { month: { in: ['Other months'] } }),
          textOverlay('best-part', typeTotals.map((row) => ({ ...row, text: `${big(row.part)} of ${big(row.hours)}` })), 'hours', 'title_type',
            { fill: inks.text, fontSize: 13, fontWeight: 'bold', textAlign: 'end', dy: -26 })],
      }),
      flintBestNote: 'The other months greyed (`set-style` fill) with the pick at full strength (`mutedOpacity: 1`), and the value labels replaced by text overlays that say "4.7B of 71B", set over the bar ends (`dy: -26`, a pixel guess) because past them the overlay is cut off at the plot edge. The names come out 12 px, regular weight: `type.axisLabel` asks 14 px bold, but beside the bars they are matched to the 12 px value-axis ticks and lose the weight. Names stay beside the bars: above them they would collide with these overlays.',
      gaps: [
        { kind: 'missing', area: 'direct-labels', text: 'd3 labels each bar "4.7B of 71B": the picked part, then the whole. Flint labels each stack segment at its middle, so it prints 66B and 23B on the "Other months" remainders (numbers nobody reads) and nothing on the thin March parts. Flint needs a stack label that gives the total, or a part of the total.' },
        { kind: 'default', area: 'emphasis', text: 'The rest of each bar fades to a paler accent (`emphasized` lowers opacity); d3 greys it, so the March slice is the only blue. A `set-style` fill on the other segments plus `mutedOpacity: 1` reproduces it, but the page has to know which rows to grey.' },
        { kind: 'missing', area: 'axes', text: 'Flint draws a value axis (0 · 20B · 40B · 60B · 80B, with gridlines) in both versions; d3 has none. In the hand-tuned one the March labels are withheld, so not every mark prints its value and `suppressWhenValuesPrinted` keeps the axis, its ticks and the names at 12 px; with Flint\'s labels off (best) it stays too, since overlays do not count and no theme option removes a measure axis.' },
        { kind: 'workaround', area: 'annotations', text: 'A text overlay placed past the bar end is clipped at the plot edge ("4.7B" shows, "of 71B" is cut). Overlays do not widen the scale or claim room, so the best version moves the text above the bar ends with a guessed `dy`, where "1.1B of 24B" sits tight against the Movies bar.' },
        { kind: 'bug', area: 'text-size', text: 'In the best version `type.axisLabel` asks the names for 14 px bold; they are drawn at 12 px, weight 400, the size and weight of the value-axis ticks. With `labels.rowNames: "above"` (Shows/Movies case) the same theme draws them bold, so it is the beside-the-bar names being unified with the value axis that drops the stated weight.' },
      ],
    },
    {
      id: 'months-march',
      title: 'March picked · March releases drew 5.8B hours, the most of any month',
      width: TWO_THIRDS,
      d3: <MonthColumns selection={MARCH} height={230} width={TWO_THIRDS} />,
      flint: df(flintMonthsMarch, TWO_THIRDS),
      flintBest: best(flintMonthsMarch, TWO_THIRDS, {
        theme: { layout: { targetWidth: TWO_THIRDS } },
        dropFocus: true,
        updates: [pickOps({ month: { in: ['Mar'] } }, { month: { in: OTHER_MONTHS } }),
          textOverlay('best-totals', monthTotals.filter((row) => row.month !== 'Mar').map((row) => ({ ...row, text: big(row.hours) })), 'month', 'hours',
            { fill: inks.muted, fontSize: 12, dy: -8 }),
          textOverlay('best-total-picked', monthTotals.filter((row) => row.month === 'Mar').map((row) => ({ ...row, text: big(row.hours) })), 'month', 'hours',
            { fill: inks.text, fontSize: 12, fontWeight: 'bold', dy: -8 })],
      }),
      flintBestNote: 'The other months greyed (`set-style` fill), and the column totals written back as text overlays at each column top (Flint withholds its segment labels). `layout.targetWidth` keeps the month names and ticks at 12.5 px against 14.5 px in the hand-tuned version. The value axis stays.',
      gaps: [
        { kind: 'missing', area: 'direct-labels', text: 'To light March\'s pair of marks, the app splits every column by type. Flint then withholds all twelve value labels (segment labels go mid-segment, and there is no stack-total label). d3 prints each column\'s total above it, in bold for March. The best version writes the 12 totals back as overlays.' },
        { kind: 'missing', area: 'axes', text: 'With the labels gone Flint draws a value axis (0 · 2B · 4B · 6B, 14.5 px, with gridlines) that d3 does not need; in the best version the overlaid totals do not count as printed values, so `suppressWhenValuesPrinted` keeps the axis there too.' },
        { kind: 'missing', area: 'emphasis', text: 'd3 sets the picked month name ("Mar") in bold and the other labels in the muted ink. Flint has no per-category tick style, and the hand-tuned version gets no callout for the pick either: DF only adds a note when the focus matches one mark, and here it matches two.' },
      ],
    },
  ],
};

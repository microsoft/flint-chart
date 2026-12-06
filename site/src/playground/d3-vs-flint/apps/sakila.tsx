import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/sakila.json';

/**
 * Dark executive KPIs · sakila (DF sample_sakila_exec, rental_executive.{d3,flint}.app.jsx): the
 * Sakila DVD-rental database, whose rentals were recorded in five week-long bursts (May–Aug 2005)
 * and one stray day (Feb 14, 2006). Power BI's dark tiles; Trend = Revenue (the default).
 * Widths at the DF frame: a KPI tile's spark 208 px, the full-width tile 928 px, a third 277 px.
 */

const inks = data.inks as Inks;
const SPARK = 208;
const FULL = 928;
const THIRD = 277;

interface Period {
  run: string; start: string; finish: string; days: number; rentals: number; revenue: number;
  customers: number; store_1: number; store_2: number; per_rental: number;
}
interface Day { day: string; run: string; revenue: number }
interface FilmCell { rating: string; rate: number; films: number }
type Field = 'revenue' | 'rentals' | 'customers' | 'per_rental';

const periods = data.periods as Period[];
const days = data.days as Day[];
const films = data.films as FilmCell[];
const rates = data.rates as number[];
const storeColors = data.storeColors as [string, string];
const first = periods.find((period) => period.run === data.first)!;
const peak = periods.find((period) => period.run === data.peak)!;
const latest = periods.find((period) => period.run === data.latest)!;
const RATINGS = ['G', 'PG', 'PG-13', 'R', 'NC-17'];

// DF's `format.number` / `format.compact`, and the app's own `dollars` and date spans.
const number = (value: number, digits = 0) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const compact = (value: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(value);
const dollars = (value: number) => `$${Math.abs(value) < 1000 ? number(value, 0) : compact(value)}`;
const parse = (text: string) => new Date(`${text}T00:00:00Z`);
const nextDay = (text: string) => d3.utcDay.offset(parse(text), 1);
const monthDay = d3.utcFormat('%b %-d');
const longDay = d3.utcFormat('%b %-d, %Y');
const iso = d3.utcFormat('%Y-%m-%d');
function spanOf(period: Period) {
  if (period.start === period.finish) return longDay(parse(period.start));
  const [a, b] = [parse(period.start), parse(period.finish)];
  const tail = a.getUTCMonth() === b.getUTCMonth() ? d3.utcFormat('%-d')(b) : monthDay(b);
  return `${monthDay(a)}–${tail}`;
}
// MUI's `alpha`, for a hex ink.
const alpha = (hex: string, opacity: number) => {
  const color = d3.rgb(hex);
  return `rgba(${color.r}, ${color.g}, ${color.b}, ${opacity})`;
};
const grey = d3.interpolateRgb(inks.surface, inks.text)(0.38);

const KPIS: { label: string; field: Field; fmt: (value: number) => string }[] = [
  { label: 'Revenue', field: 'revenue', fmt: dollars },
  { label: 'Rentals', field: 'rentals', fmt: (value) => number(value) },
  { label: 'Renting customers', field: 'customers', fmt: (value) => number(value) },
  { label: 'Revenue per rental', field: 'per_rental', fmt: (value) => `$${number(value, 2)}` },
];

// Totals per recorded period, each bar at its real place in time and as wide as its run of days,
// so the months without records stay empty. The latest full period is in the accent.
function PeriodSpark({ field, fmt, width }: { field: Field; fmt: (value: number) => string; width: number }) {
  const height = 38;
  const x = d3.scaleUtc().domain([parse(periods[0].start), nextDay(periods[periods.length - 1].finish)]).range([0, width]);
  const y = d3.scaleLinear().domain([0, d3.max(periods, (period) => period[field]) || 1]).range([height - 1, 2]);
  return (
    <svg width={width} height={height} role="img" aria-label={`${field} per recorded period`}>
      <line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke={inks.rule} />
      {periods.map((period) => {
        const left = x(parse(period.start));
        const barWidth = Math.max(3, x(nextDay(period.finish)) - left);
        const top = Math.min(y(period[field]), height - 3);
        return (
          <rect key={period.run} x={left} y={top} width={barWidth} height={height - 1 - top} rx={1}
            fill={period.run === latest.run ? inks.accent : grey}>
            <title>{`${spanOf(period)}: ${fmt(period[field])}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}

// The four KPI tiles' sparks, two by two, each under its KPI's name at the tile's width.
function SparkGrid({ draw }: { draw: (kpi: (typeof KPIS)[number], index: number) => ReactNode }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(2, ${SPARK}px)`, columnGap: 32, rowGap: 14 }}>
      {KPIS.map((kpi, index) => (
        <div key={kpi.field}>
          <div style={{ fontSize: 13, color: inks.muted, marginBottom: 6 }}>{kpi.label}</div>
          {draw(kpi, index)}
        </div>
      ))}
    </div>
  );
}
const SPARKS_WIDTH = SPARK * 2 + 32;

// Every recorded day as a bar on the real calendar. Above each run of days, its total; the first
// and the busiest periods in the accent; the long empty stretch says what it is.
function DailyBars({ width, height = 300 }: { width: number; height?: number }) {
  const margin = { top: 40, right: 8, bottom: 26, left: 44 };
  const domain = [d3.utcMonth.floor(parse(days[0].day)), nextDay(days[days.length - 1].day)];
  const x = d3.scaleUtc().domain(domain).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain([0, d3.max(days, (day) => day.revenue) || 1]).nice().range([height - margin.bottom, margin.top]);
  const lit = new Set([first.run, peak.run]);
  const busiest = d3.rollup(days, (rows) => d3.max(rows, (row) => row.revenue), (row) => row.run);
  const full = periods.filter((period) => period.days > 1);
  const stub = periods.find((period) => period.days === 1 && period !== periods[0]);
  const lastFull = full[full.length - 1];
  const gapFrom = nextDay(lastFull.finish);
  const gapTo = stub && parse(stub.start);
  const months = d3.utcMonth.range(domain[0], domain[1]);
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Daily revenue">
      {y.ticks(4).map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width - margin.right} stroke={tick === 0 ? inks.rule : inks.grid} />
          <text x={margin.left - 8} dy="0.35em" textAnchor="end" fill={inks.muted}>{dollars(tick)}</text>
        </g>
      ))}
      {months.map((month, index) => (
        <g key={+month} transform={`translate(${x(month)},${height - margin.bottom})`}>
          <line y2={5} stroke={inks.rule} />
          <text y={19} textAnchor="middle" fill={inks.muted}>
            {d3.utcFormat(index === 0 || month.getUTCMonth() === 0 ? '%b %Y' : '%b')(month)}
          </text>
        </g>
      ))}
      {gapTo && (
        <g transform={`translate(${(x(gapFrom) + x(gapTo)) / 2},${(margin.top + height - margin.bottom) / 2})`} textAnchor="middle">
          <text fontSize={13} fill={inks.muted}>No rentals recorded</text>
          <text dy="1.4em" fontSize={13} fill={inks.muted}>{`${longDay(gapFrom)} – ${longDay(d3.utcDay.offset(gapTo, -1))}`}</text>
        </g>
      )}
      {days.map((day) => {
        const left = x(parse(day.day));
        const barWidth = Math.max(1.5, x(nextDay(day.day)) - left - 1);
        return (
          <rect key={day.day} x={left} y={y(day.revenue)} width={barWidth} height={y(0) - y(day.revenue)}
            fill={lit.has(day.run) ? inks.accent : grey}>
            <title>{`${longDay(parse(day.day))}: $${number(day.revenue, 0)}`}</title>
          </rect>
        );
      })}
      {periods.map((period) => {
        const left = x(parse(period.start));
        const right = x(nextDay(period.finish));
        const top = y(busiest.get(period.run) || 0);
        const single = period === stub;
        return (
          <g key={period.run} transform={`translate(${single ? right : (left + right) / 2},${top - 8})`} textAnchor={single ? 'end' : 'middle'}>
            {single && <text dy="-1.25em" fill={inks.muted}>{`${longDay(parse(period.start))}, one day`}</text>}
            <text fontSize={13} fontWeight={700} fill={lit.has(period.run) ? inks.text : inks.muted}>{dollars(period.revenue)}</text>
          </g>
        );
      })}
    </svg>
  );
}

// Revenue per period for the two stores, side by side: store 1 in the accent, store 2 grey.
function StorePairs({ width, height = 288 }: { width: number; height?: number }) {
  const label = 88;
  const row = Math.floor((height - 4) / Math.max(1, periods.length));
  const bar = Math.min(11, (row - 10) / 2);
  const x = d3.scaleLinear().domain([0, d3.max(periods, (p) => Math.max(p.store_1 || 0, p.store_2 || 0)) || 1])
    .range([0, Math.max(10, width - label - 50)]);
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Revenue by store and period">
      <line x1={label} x2={label} y1={0} y2={row * periods.length} stroke={inks.rule} />
      {periods.map((period, index) => {
        const top = index * row + (row - 2 * bar - 2) / 2;
        return (
          <g key={period.run} transform={`translate(0,${top})`}>
            <text x={label - 8} y={bar + 1} dy="0.35em" textAnchor="end" fill={inks.text}>{spanOf(period)}</text>
            {(['store_1', 'store_2'] as const).map((store, which) => {
              const value = period[store] || 0;
              const top2 = which * (bar + 2);
              return (
                <g key={store}>
                  <title>{`Store ${which + 1}, ${spanOf(period)}: $${number(value, 0)}`}</title>
                  <rect x={label} y={top2} width={Math.max(1, x(value))} height={bar} fill={storeColors[which]} />
                  <text x={label + Math.max(1, x(value)) + 5} y={top2 + bar / 2} dy="0.35em"
                    fill={which === 0 ? inks.text : inks.muted}>{dollars(value)}</text>
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

// The catalogue as a grid: films by rating (rows) and rental rate (columns), the count in each
// cell, shaded by it; the totals per rating at the right, the largest rating in bold.
function FilmGrid({ width, height = 270 }: { width: number; height?: number }) {
  const left = 56;
  const total = 52;
  const head = 24;
  const cellWidth = Math.max(20, (width - left - total) / Math.max(1, rates.length));
  const cellHeight = (height - head) / RATINGS.length;
  const count = (rating: string, rate: number) => films.find((cell) => cell.rating === rating && cell.rate === rate)?.films || 0;
  const max = d3.max(films, (cell) => cell.films) || 1;
  const min = d3.min(films, (cell) => cell.films) || 0;
  const shade = d3.scaleLinear().domain([min, max]).range([0.22, 0.85]);
  const totals = RATINGS.map((rating) => d3.sum(rates, (rate) => count(rating, rate)));
  const top = d3.max(totals);
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Films by rating and rental rate">
      {rates.map((rate, column) => (
        <text key={rate} x={left + (column + 0.5) * cellWidth} y={14} textAnchor="middle" fill={inks.muted}>{`$${number(rate, 2)}`}</text>
      ))}
      <text x={width - 4} y={14} textAnchor="end" fill={inks.muted}>All</text>
      {RATINGS.map((rating, line) => {
        const y = head + line * cellHeight;
        const bold = totals[line] === top ? 700 : 400;
        return (
          <g key={rating}>
            <text x={left - 10} y={y + cellHeight / 2} dy="0.35em" textAnchor="end" fill={inks.text} fontWeight={bold}>{rating}</text>
            {rates.map((rate, column) => {
              const n = count(rating, rate);
              return (
                <g key={rate}>
                  <rect x={left + column * cellWidth + 1} y={y + 1} width={cellWidth - 2} height={cellHeight - 2} rx={2}
                    fill={alpha(inks.accent, shade(n))} />
                  <text x={left + (column + 0.5) * cellWidth} y={y + cellHeight / 2} dy="0.35em" textAnchor="middle" fill={inks.text}>{n}</text>
                </g>
              );
            })}
            <text x={width - 4} y={y + cellHeight / 2} dy="0.35em" textAnchor="end" fill={inks.text} fontWeight={bold}>{number(totals[line])}</text>
          </g>
        );
      })}
    </svg>
  );
}

const df = (props: Record<string, unknown>, width: number, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={width} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

type Props = Record<string, unknown>;
const flint = data.flint as unknown as { sparks: Props[]; daily: Props; stores: Props; films: Props };
const themeOf = (props: Props) => props.theme as Record<string, unknown>;
// The app's chart theme (`THEME`): Power BI, chart type at 12 px.
const THEME = { extends: 'powerbi', type: { axisLabel: { size: 12 }, keyLabel: { size: 12 }, valueLabel: { size: 12 } } };

// --- Best Flint ------------------------------------------------------------------------------

// The daily chart: every period's total on its busiest day (bold, the lit ones in the page's ink), the
// gap as a native region with its dates, sparse month ticks.
const lit = new Set([first.run, peak.run]);
const stub = periods.find((period) => period.days === 1 && period !== periods[0])!;
const fullPeriods = periods.filter((period) => period.days > 1);
const gapFrom = nextDay(fullPeriods[fullPeriods.length - 1].finish);
const gapTo = d3.utcDay.offset(parse(stub.start), -1);
const dailyBestUpdates = [
  {
    id: 'gap',
    ops: [{ op: 'annotate-region', name: 'gap', value: {
      x: [iso(gapFrom), iso(gapTo)], text: `No rentals recorded\n${longDay(gapFrom)} – ${longDay(gapTo)}`,
      color: inks.surface, opacity: 0, placement: 'center',
    } }],
  },
  {
    id: 'totals',
    ops: periods.map((period) => {
      const top = days.filter((day) => day.run === period.run).reduce((best, day) => (day.revenue > best.revenue ? day : best));
      return {
        op: 'annotate-text', target: { select: { key: { day: top.day } } },
        value: {
          text: period === stub ? `${longDay(parse(period.start))}, one day: ${dollars(period.revenue)}` : dollars(period.revenue),
          highlight: 'none',
          style: { fontSize: 13, fontWeight: 'bold', color: lit.has(period.run) ? inks.text : inks.muted },
        },
      };
    }),
  },
];
const dailyBestTheme = {
  ...themeOf(flint.daily),
  annotation: { ...(themeOf(flint.daily).annotation as object), axisTitles: 'omit' },
  structure: { axis: { categorical: { tickLabels: 'sparse', tickDensity: 'sparse' }, x: { tickDensity: 'sparse' } } },
};

// Stores: the store on `group` (Flint's channel for a side-by-side pair), every value past its bar's end,
// on the unrounded values, and no value axis where every bar prints its value.
const storesBest = {
  ...flint.stores,
  data: periods.flatMap((period) => [1, 2].map((store) => ({
    period: spanOf(period), store: `Store ${store}`, revenue: Math.round(period[store === 1 ? 'store_1' : 'store_2'] || 0),
  }))),
  encodings: { ...(flint.stores.encodings as object), group: 'store' },
  theme: {
    ...themeOf(flint.stores),
    annotation: { unit: 'never', numberFormat: { compact: { show: 'auto', style: 'upper', threshold: 1000 } } },
    dataLabels: { fallback: 'allOutside', inkMode: 'matchSeries' },
    structure: { axis: { measure: { suppressWhenValuesPrinted: true } } },
  },
};

// Films: Flint's Heatmap (rating × rate, the count printed in each cell, shaded on one accent ramp); the
// row totals can only ride in the rating's name.
const totals = new Map(RATINGS.map((rating) => [rating, d3.sum(films.filter((cell) => cell.rating === rating), (cell) => cell.films)]));
const rowName = (rating: string) => `${rating}\u00a0·\u00a0${totals.get(rating)}`;
const filmRows = films.map((cell) => ({ rating: rowName(cell.rating), price: `$${number(cell.rate, 2)}`, films: cell.films }));
const filmsBest: Props = {
  chartType: 'Heatmap',
  data: filmRows,
  encodings: {
    y: { field: 'rating', sortBy: JSON.stringify(RATINGS.map(rowName)) },
    x: { field: 'price', sortBy: JSON.stringify(rates.map((rate) => `$${number(rate, 2)}`)) },
    color: 'films',
  },
  semanticTypes: { films: 'Count', rating: 'Category', price: 'Category' },
  labels: { rating: '', films: '', price: '' },
  chartProperties: { showValueLabels: true },
  theme: {
    ...THEME,
    legend: { show: 'never', suppressWhenValuesPrinted: true },
    annotation: { unit: 'never', axisTitles: 'omit', numberFormat: { precision: 'integer' } },
    dataLabels: { inkMode: 'fixed' },
    ink: { series: { sequential: { stops: [alpha(inks.accent, 0.22), alpha(inks.accent, 0.85)] } } },
    structure: { axis: { categorical: { placement: 'top' } } },
  },
};

export const app: AppDef = {
  id: 'sakila',
  title: 'Dark executive KPIs · sakila',
  summary: 'Power BI\'s dark tiles over the Sakila rental database, whose rentals came in five week-long bursts and one stray day: four KPI sparks, daily revenue on the real calendar with each burst totalled and the empty months named, revenue per period by store, and the film catalogue as a rating × rate grid with row totals. The hand-tuned versions keep the calendar honest (empty months stay empty) and let a few numbers carry each chart.',
  inks,
  cases: [
    {
      id: 'sparks',
      title: 'KPI sparks: each recorded period in its place in time, the latest full one in the accent',
      width: SPARKS_WIDTH,
      d3: <SparkGrid draw={(kpi) => <PeriodSpark field={kpi.field} fmt={kpi.fmt} width={SPARK} />} />,
      flint: <SparkGrid draw={(_kpi, index) => df(flint.sparks[index], SPARK)} />,
      gaps: [
        { kind: 'missing', area: 'axes', text: 'The d3 spark is bare: bars on a baseline, nothing else. Flint keeps a value axis (0 and 20K, 5K, 1K, 5) and date labels (July, October, 2006) under `tickLabels: "endpoints"`; `tickLabels` has no "none" and `suppressWhenValuesPrinted` needs printed values, so a theme cannot drop an axis outright. A spark needs `structure.axis.<role>: "omit"` (or a spark preset that drops both).' },
        { kind: 'bug', area: 'axes', text: 'The app asks `structure.grid: { measure: "omit", category: "omit" }`, yet a value gridline is drawn across each spark at 0 and at the top value (role-axis-grid, 2 rules).' },
        { kind: 'missing', area: 'layout', text: 'd3 draws the bars across the full 208 × 38 px; Flint, given 208 × 84, draws 216 × 67 (scaled to 208 × 65) and spends most of it on axis labels and padding, leaving a plot of about 140 × 18 px. Asked for the d3 height (38 px), it draws 223 × 64 with five value labels (0 … 20K) at 10 px. Flint has no small-tile mode where the marks get the room.' },
        { kind: 'missing', area: 'marks', text: 'Flint\'s own `Sparkline` type draws lines only (with an "Average 11.2k" readout column); there is no bar spark, so the app had to shrink a full Bar Chart.' },
        { kind: 'default', area: 'text-size', text: 'The theme asks `type.axisLabel.size: 12`; the spark labels print at 8 px, the type floor, smaller than anything else on the page. Shrinking is Flint\'s rule for a plot this small; the gap is that the labels are there at all (above).' },
      ],
    },
    {
      id: 'daily',
      title: 'Revenue peaked at $19.4K in Jul 26–Aug 2, 4× the first',
      width: FULL,
      d3: <DailyBars width={FULL} />,
      flint: df(flint.daily, FULL),
      flintBest: df({ ...flint.daily, annotations: [], theme: dailyBestTheme, updates: dailyBestUpdates }, FULL),
      flintBestNote: 'Every period\'s total as an `annotate-text` on its busiest day (bold 13 px, the lit ones in the page ink), the gap as an `annotate-region` with its dates, `axisTitles: "omit"`; `tickLabels`/`tickDensity: "sparse"` are set but change nothing, since Power BI\'s density is already sparse (`structure.axis.x.tickDensity: "dense"` would give month labels).',
      gaps: [
        { kind: 'knob', area: 'direct-labels', text: 'The app labelled only the first, the busiest and the one-day period (DF `annotations` with `at`, 13 px regular). `annotate-text` on each period\'s busiest day with `style: { fontSize: 13, fontWeight: "bold", color }` and `highlight: "none"` labels all six, bold, the lit ones in the page ink, as d3 does.' },
        { kind: 'missing', area: 'direct-labels', text: 'Each label is the total of a run of bars ($19.4K over 8 days), placed over the run. Flint\'s value labels print each bar\'s own value; the page must sum the run and pin the text to one bar. Flint needs a label per group (a `detail`/run field) that states the group\'s sum.' },
        { kind: 'knob', area: 'annotations', text: 'The app shaded the empty months grey with "No rentals recorded" in the corner (an overlay band). `annotate-region` with `opacity: 0`, `placement: "center"` and a two-line text leaves the months empty and names them with their dates, as d3 does.' },
        { kind: 'knob', area: 'axes', text: 'd3 labels each month ("May 2005, Jun, Jul … Jan 2006, Feb"). Under Power BI\'s sparse density Flint labels May · July · October · 2006, quarter starts plus the first month, so the steps run two then three months. `structure.axis.x.tickDensity: "dense"` gives a label per month (June … December, 2006, February: full names, the year standing in for January, no "May 2005"); checked.' },
        { kind: 'default', area: 'text-size', text: 'Tick labels print at 14.5 px though `type.axisLabel.size: 12` is set: Flint scales a theme\'s stated size by the plot\'s width (×1.2 at about 800 px). d3 uses 12 px, as the rest of the page does.' },
      ],
    },
    {
      id: 'stores',
      title: 'Store 1 took 55% of revenue',
      width: THIRD,
      d3: <StorePairs width={THIRD} />,
      flint: df(flint.stores, THIRD, { height: 280 }),
      flintBest: df(storesBest, THIRD, { height: 280 }),
      flintBestNote: 'The store on `group`, every value past its bar (`dataLabels.fallback: "allOutside"`) in its series ink (`inkMode: "matchSeries"`), on the unrounded values, and no value axis (`suppressWhenValuesPrinted`).',
      gaps: [
        { kind: 'knob', area: 'direct-labels', text: 'With `showValueLabels` Flint puts each value inside its bar where it fits and past the end where not ($11K in white on blue, $2.7K beside its bar), so the column of numbers jumps. `dataLabels.fallback: "allOutside"` puts every value past its bar end, as d3 does.' },
        { kind: 'knob', area: 'axes', text: 'A value axis with gridlines (0 · $5K · $10K · $15K) is drawn though every bar prints its value; `structure.axis.measure.suppressWhenValuesPrinted: true` drops it.' },
        { kind: 'workaround', area: 'direct-labels', text: 'The app rounds revenue to $100, so the one-day period prints $300 and $200 where d3 prints $283 and $231. On the raw values (best version) Flint prints them as they are, and the rest one decimal below 10 and none above ($8.9K, $11K); d3 keeps a decimal through the tens ($10.6K).' },
        { kind: 'knob', area: 'emphasis', text: 'd3 writes Store 1\'s values in the page ink and Store 2\'s muted. `dataLabels.inkMode: "matchSeries"` comes close (blue and grey labels); Flint cannot give one series\' labels a quieter ink of its own choosing.' },
        { kind: 'default', area: 'text-size', text: 'Period names print at 9 px and values at 10.5 px though `type.axisLabel.size` and `valueLabel.size` are 12: Flint shrinks a small canvas\'s text (277 × 280 here). d3 writes them at 12 px in the page ink, as content, and they fit the same 277 px.' },
      ],
    },
    {
      id: 'films',
      title: '1,000 films; PG-13 is the largest rating',
      width: THIRD,
      d3: <FilmGrid width={THIRD} />,
      flint: df(flint.films, THIRD, { height: 266 }),
      flintBest: df(filmsBest, THIRD, { height: 266 }),
      flintBestNote: 'Flint\'s `Heatmap` (price × rating, `showValueLabels`), one accent ramp (`ink.series.sequential`), the rate axis on top (`structure.axis.categorical.placement: "top"`); each row\'s total written into its rating name. `legend.show: "never"`, `numberFormat.precision: "integer"` and `dataLabels.inkMode: "fixed"` are set but ignored.',
      gaps: [
        { kind: 'knob', area: 'composition', text: 'The app turned the rating × rate grid into a stacked bar (with a price legend and a 0–250 axis). Flint has a `Heatmap` (x, y, colour = the measure, `showValueLabels`) that draws the grid itself, shaded on one accent ramp via `ink.series.sequential`.' },
        { kind: 'missing', area: 'composition', text: 'The "All" column of row totals: Flint has no marginal totals for a heatmap (or a total at a stacked bar\'s end). The best version writes each total into the rating name, where it wraps to a second line even with no-break spaces.' },
        { kind: 'missing', area: 'emphasis', text: 'd3 sets the largest rating (PG-13) and its total in bold. Flint has no per-category weight for an axis label or a value label.' },
        { kind: 'bug', area: 'direct-labels', text: 'Heatmap value labels print counts as "64.0": the template hard-codes a `.1f` text format (seen in compile_chart), and `annotation.numberFormat.precision: "integer"` is ignored; they are also 9 px and black or white by a fixed threshold whatever `dataLabels.inkMode` says, and the threshold reads the translucent accent as light: 55.0, 59.0, 60.0, 62.0 and 66.0 print black on near-navy cells, all but unreadable on the dark page.' },
        { kind: 'bug', area: 'layout', text: 'With the rates on top (`placement: "top"`) the names $0.99 · $2.99 · $4.99 sit on the grid\'s top edge, touching the first row\'s cells; d3 leaves a gap above the grid.' },
        { kind: 'bug', area: 'layout', text: '`legend: { show: "never", suppressWhenValuesPrinted: true }` still draws a 55–75 colour ramp beside the grid though every cell prints its count, taking width the cells need; d3 has no key.' },
      ],
    },
  ],
};

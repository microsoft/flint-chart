import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/lifeexp.json';

/**
 * One-page panel (Economist) · lifeexp (DF sample_lifeexp_panel, life_expectancy_one_page.{d3,flint}.app.jsx).
 * Four figures in a 2×2 Economist spread, each under the red tab with the finding in bold.
 */

const inks = data.inks as Inks;
const W = 467;

const GROUPS: Record<string, string> = {
  World: 'World',
  'High-income countries': 'High income',
  'Upper-middle-income countries': 'Upper-middle income',
  'Lower-middle-income countries': 'Lower-middle income',
  'Low-income countries': 'Low income',
  Africa: 'Africa',
  Asia: 'Asia',
  Europe: 'Europe',
  'Latin America and the Caribbean': 'Latin America & Caribbean',
  'Northern America': 'North America',
  Oceania: 'Oceania',
};

// DF's format.number(value, digits).
const fixed = (digits: number) => (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const years = fixed(0);
const one = fixed(1);
const halo = (page: string) => ({ stroke: page, strokeWidth: 4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' });

interface Level { entity: string; latest: number; start: number; finish: number }
interface Income { year: number; high: number; low: number }
interface Point { year: number; value: number }
interface Dip { from: Point; to: Point; drop: number; since?: number }
interface Sex { year: number; gap: number }

const groups = data.groups as Level[];
const income = data.income as Income[];
const world = data.world as Point[];
const dip = data.dip as Dip;
const advantage = data.advantage as Sex[];
const flint = data.flint as unknown as Record<string, Record<string, unknown>>;

// An Economist figure: the red tab, the finding in bold, the measure under it, then the chart.
function Figure({ title, subtitle, children }: { title: string; subtitle: ReactNode; children: ReactNode }) {
  return (
    <figure style={{ margin: 0, width: W, fontFamily: inks.font, color: inks.text }}>
      <div style={{ width: 40, height: 10, background: inks.accent, marginBottom: 8 }} />
      <h2 style={{ fontSize: 17, fontWeight: 700, lineHeight: 1.3, margin: 0 }}>{title}</h2>
      <div style={{ fontSize: 14, color: inks.muted, marginTop: 4, marginBottom: 12 }}>{subtitle}</div>
      {children}
    </figure>
  );
}

// Gridlines across the plot with their values at the right, sitting on the line, as The Economist sets them.
function MeasureGrid({ y, ticks, width, zero }: { y: d3.ScaleLinear<number, number>; ticks: number[]; width: number; zero?: number }) {
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={0} x2={width} stroke={tick === zero ? inks.text : inks.grid} />
          <text x={width} dy="-0.35em" textAnchor="end" fill={inks.muted}>{tick}</text>
        </g>
      ))}
    </>
  );
}

function YearAxis({ x, ticks, height }: { x: d3.ScaleLinear<number, number>; ticks: number[]; height: number }) {
  return (
    <>
      {ticks.map((tick) => (
        <g key={tick} transform={`translate(${x(tick)},${height})`}>
          <line y2={5} stroke={inks.text} />
          <text y={19} textAnchor="middle" fill={inks.muted}>{tick}</text>
        </g>
      ))}
    </>
  );
}

// Each group's life expectancy in 1950 and now, joined by a bar; the World row picked out.
function Dumbbell({ rows, width }: { rows: Level[]; width: number }) {
  const [early, late] = [inks.palette[1], inks.palette[0]];
  const row = 25;
  const top = 26;
  const left = 172;
  const right = 40;
  const height = top + rows.length * row + 4;
  const x = d3.scaleLinear().domain([30, 85]).range([left, width - right]);
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Life expectancy by group, 1950 and latest">
      {x.ticks(5).map((tick) => (
        <g key={tick} transform={`translate(${x(tick)},0)`}>
          <line y1={top - 6} y2={height} stroke={inks.grid} />
          <text y={12} textAnchor="middle" fill={inks.muted}>{tick}</text>
        </g>
      ))}
      <text x={width} y={12} textAnchor="end" fill={inks.muted}>Gain</text>
      {rows.map((d, index) => {
        const y = top + index * row + row / 2;
        const isWorld = d.entity === 'World';
        return (
          <g key={d.entity}>
            <title>{`${GROUPS[d.entity]}: ${one(d.start)} in 1950, ${one(d.finish)} in ${d.latest}`}</title>
            {isWorld && <rect x={0} y={y - row / 2} width={width} height={row} fill={inks.grid} opacity={0.45} />}
            <text x={left - 12} y={y} dy="0.35em" textAnchor="end" fill={inks.text} fontWeight={isWorld ? 700 : 400}>{GROUPS[d.entity]}</text>
            <line x1={x(d.start)} x2={x(d.finish)} y1={y} y2={y} stroke={isWorld ? inks.text : inks.faint} strokeWidth={isWorld ? 2.5 : 2} />
            <circle cx={x(d.start)} cy={y} r={5} fill={early} />
            <circle cx={x(d.finish)} cy={y} r={5} fill={late} />
            <text x={width} y={y} dy="0.35em" textAnchor="end" fill={inks.text} fontWeight={isWorld ? 700 : 400}
              style={{ fontVariantNumeric: 'tabular-nums' }}>
              {`+${years(d.finish - d.start)}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// High- and low-income countries' life expectancy, the gap between them shaded and measured at both ends.
function IncomeGap({ rows, width }: { rows: Income[]; width: number }) {
  const [highInk, lowInk] = [inks.palette[0], inks.palette[1]];
  const height = 280;
  const plot = { top: 20, bottom: height - 26, left: 18, right: width - 30 };
  const x = d3.scaleLinear().domain(d3.extent(rows, (d) => d.year) as [number, number]).range([plot.left, plot.right]);
  const y = d3.scaleLinear().domain([20, 85]).range([plot.bottom, plot.top]);
  const first = rows[0];
  const last = rows[rows.length - 1];
  const mid = rows.find((d) => d.year === 1965) || first;
  const label = rows.find((d) => d.year === 1995) || last;
  const bracket = (d: Income, side: 'start' | 'end') => {
    const at = x(d.year) + (side === 'start' ? 6 : -6);
    const tip = side === 'start' ? 5 : -5;
    const tx = at + (side === 'start' ? 10 : -10);
    return (
      <g>
        <path d={`M${at + tip},${y(d.high)}H${at}V${y(d.low)}H${at + tip}`} fill="none" stroke={inks.text} />
        <text x={tx} y={(y(d.high) + y(d.low)) / 2} textAnchor={side === 'start' ? 'start' : 'end'} fill={inks.text}>
          <tspan x={tx} dy="-0.2em" fontSize={15} fontWeight={700}>{years(d.high - d.low)}</tspan>
          <tspan x={tx} dy="1.2em">years</tspan>
        </text>
      </g>
    );
  };
  const area = d3.area<Income>().x((d) => x(d.year)).y0((d) => y(d.low)).y1((d) => y(d.high));
  const line = (key: 'high' | 'low') => d3.line<Income>().x((d) => x(d.year)).y((d) => y(d[key]))(rows) ?? '';
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Life expectancy in high- and low-income countries">
      <MeasureGrid y={y} ticks={[20, 40, 60, 80]} width={width} />
      <path fill={highInk} opacity={0.1} d={area(rows) ?? ''} />
      <path fill="none" stroke={highInk} strokeWidth={2.5} d={line('high')} />
      <path fill="none" stroke={lowInk} strokeWidth={2.5} d={line('low')} />
      <text x={x(label.year)} y={y(label.high) - 10} textAnchor="end" fill={highInk} fontSize={13} fontWeight={700} {...halo(inks.page)}>High-income countries</text>
      <text x={x(mid.year)} y={y(mid.low) + 20} fill={lowInk} fontSize={13} fontWeight={700} {...halo(inks.page)}>Low-income countries</text>
      {bracket(first, 'start')}
      {bracket(last, 'end')}
      <YearAxis x={x} ticks={[1950, 1970, 1990, 2010]} height={plot.bottom} />
    </svg>
  );
}

// World life expectancy, the Covid-19 fall in red with a callout, and the famine of 1959–61 noted.
function WorldLine({ rows, dip, width }: { rows: Point[]; dip: Dip; width: number }) {
  const height = 280;
  const plot = { top: 20, bottom: height - 26, left: 18, right: width - 30 };
  const x = d3.scaleLinear().domain(d3.extent(rows, (d) => d.year) as [number, number]).range([plot.left, plot.right]);
  const y = d3.scaleLinear().domain([40, 80]).range([plot.bottom, plot.top]);
  const line = d3.line<Point>().x((d) => x(d.year)).y((d) => y(d.value));
  const trough = rows.find((d) => d.year === dip.since);
  const covid = rows.filter((d) => d.year >= dip.from.year);
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="World life expectancy">
      <MeasureGrid y={y} ticks={[40, 50, 60, 70, 80]} width={width} />
      <path fill="none" stroke={inks.palette[0]} strokeWidth={2.5} strokeLinejoin="round" d={line(rows.filter((d) => d.year <= dip.from.year)) ?? ''} />
      {trough && (
        <g>
          <line x1={x(trough.year)} x2={x(trough.year)} y1={y(trough.value) + 6} y2={y(trough.value) + 16} stroke={inks.muted} />
          <text x={x(trough.year) - 4} y={y(trough.value) + 29} fill={inks.muted}>{`Famine in China, ${trough.year}`}</text>
        </g>
      )}
      <path fill="none" stroke={inks.accent} strokeWidth={3} d={line(covid) ?? ''} />
      <circle cx={x(dip.from.year)} cy={y(dip.from.value)} r={3.5} fill={inks.palette[0]} />
      <circle cx={x(dip.to.year)} cy={y(dip.to.value)} r={3.5} fill={inks.accent} />
      <line x1={x(dip.to.year)} x2={x(dip.to.year)} y1={y(dip.to.value) + 6} y2={y(dip.to.value) + 22} stroke={inks.text} />
      <text x={x(dip.to.year)} y={y(dip.to.value) + 36} textAnchor="end" fill={inks.text} {...halo(inks.page)}>
        <tspan fontWeight={700} fill={inks.accent}>{`Covid-19: −${one(dip.drop)} years`}</tspan>
        <tspan x={x(dip.to.year)} dy="1.25em">{`${one(dip.from.value)} in ${dip.from.year}, ${one(dip.to.value)} in ${dip.to.year}`}</tspan>
      </text>
      <YearAxis x={x} ticks={[1950, 1970, 1990, 2010]} height={plot.bottom} />
    </svg>
  );
}

// How many more years women live than men, worldwide; the first and latest values labelled.
function Advantage({ rows, width }: { rows: Sex[]; width: number }) {
  const height = 280;
  const plot = { top: 20, bottom: height - 26, left: 18, right: width - 30 };
  const x = d3.scaleLinear().domain(d3.extent(rows, (d) => d.year) as [number, number]).range([plot.left, plot.right]);
  const y = d3.scaleLinear().domain([0, 6]).range([plot.bottom, plot.top]);
  const first = rows[0];
  const last = rows[rows.length - 1];
  const area = d3.area<Sex>().x((d) => x(d.year)).y0(y(0)).y1((d) => y(d.gap));
  const line = d3.line<Sex>().x((d) => x(d.year)).y((d) => y(d.gap));
  return (
    <svg width={width} height={height} fontSize={12} role="img" aria-label="Female advantage in life expectancy">
      <MeasureGrid y={y} ticks={[0, 2, 4, 6]} width={width} zero={0} />
      <path fill={inks.palette[0]} opacity={0.12} d={area(rows) ?? ''} />
      <path fill="none" stroke={inks.palette[0]} strokeWidth={2.5} strokeLinejoin="round" d={line(rows) ?? ''} />
      {[first, last].map((d, index) => (
        <g key={d.year}>
          <circle cx={x(d.year)} cy={y(d.gap)} r={4} fill={inks.palette[0]} />
          <text x={x(d.year) + (index ? -4 : 4)} y={y(d.gap) - 12} textAnchor={index ? 'end' : 'start'} fill={inks.text} {...halo(inks.page)}>
            <tspan fontSize={15} fontWeight={700}>{one(d.gap)}</tspan>
            <tspan>{` years in ${d.year}`}</tspan>
          </text>
        </g>
      ))}
      <YearAxis x={x} ticks={[1950, 1970, 1990, 2010]} height={plot.bottom} />
    </svg>
  );
}

const df = (props: Record<string, unknown>, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={W} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

// ---- Flint with every option that helps ----

const latest = groups[0].latest;
const [gapStart, gapEnd] = [income[0], income[income.length - 1]];

// Dumbbell: the World row washed as a band (its label weight cannot change); the gain column as text
// overlays at the end of a domain widened to 100 to make room for it: overlays are cut at the view's
// edge, so a column past the plot is not drawn.
const dumbbellUpdates = [
  { id: 'world-band', ops: [{ op: 'annotate-region', name: 'world-band', value: { y: ['World'], color: inks.grid, opacity: 0.45 } }] },
  { id: 'gain', ops: [
    { op: 'set-overlay', name: 'gain-values', value: { mark: 'text', role: 'annotation',
      data: { values: groups.map((d) => ({ x: 100, y: GROUPS[d.entity], text: `+${years(d.finish - d.start)}` })) },
      encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } },
      style: { fill: inks.text, fontSize: 12, textAlign: 'end', dy: 4, stroke: 'none' } } },
  ] },
];

// Income gap: the band between the lines as one rect per year (overlays have no area mark), and each
// end's bracket as rules with the gap's number and "years" as two text overlays.
const bracketOps = (d: Income, side: 'start' | 'end') => {
  const name = `bracket-${side}`;
  const step = side === 'start' ? 1 : -1;
  const at = d.year + 1.2 * step;
  const tip = d.year + 2.2 * step;
  const mid = (d.high + d.low) / 2;
  const align = side === 'start' ? 'start' : 'end';
  const dx = side === 'start' ? 10 : -10;
  return [
    { op: 'set-overlay', name: `${name}-spine`, value: { mark: 'rule', role: 'annotation', data: { values: [{ x: at, y: d.low, y2: d.high }] },
      encodings: { x: { field: 'x' }, x2: { field: 'x' }, y: { field: 'y' }, y2: { field: 'y2' } }, style: { stroke: inks.text, strokeWidth: 1 } } },
    { op: 'set-overlay', name: `${name}-tips`, value: { mark: 'rule', role: 'annotation',
      data: { values: [{ x: at, x2: tip, y: d.high }, { x: at, x2: tip, y: d.low }] },
      encodings: { x: { field: 'x' }, x2: { field: 'x2' }, y: { field: 'y' }, y2: { field: 'y' } }, style: { stroke: inks.text, strokeWidth: 1 } } },
    { op: 'set-overlay', name: `${name}-number`, value: { mark: 'text', role: 'annotation', data: { values: [{ x: at, y: mid, text: years(d.high - d.low) }] },
      encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } },
      style: { fill: inks.text, fontSize: 15, fontWeight: 'bold', textAlign: align, dx, dy: -4 } } },
    { op: 'set-overlay', name: `${name}-unit`, value: { mark: 'text', role: 'annotation', data: { values: [{ x: at, y: mid, text: 'years' }] },
      encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } },
      style: { fill: inks.text, fontSize: 12, textAlign: align, dx, dy: 12 } } },
  ];
};
const incomeUpdates = [
  { id: 'gap-band', ops: [{ op: 'set-overlay', name: 'gap-band', value: { mark: 'rect', role: 'annotation', layer: 'under',
    data: { values: income.slice(0, -1).map((d, i) => ({ x: d.year, x2: income[i + 1].year, y: Math.min(d.low, income[i + 1].low), y2: Math.max(d.high, income[i + 1].high) })) },
    encodings: { x: { field: 'x' }, x2: { field: 'x2' }, y: { field: 'y' }, y2: { field: 'y2' } },
    style: { fill: inks.palette[0], fillOpacity: 0.1 } } }] },
  { id: 'brackets', ops: [...bracketOps(gapStart, 'start'), ...bracketOps(gapEnd, 'end')] },
];

// World: the Covid years drawn again as a red line over the blue one, the callout and the famine as notes.
const worldUpdates = [
  { id: 'covid-line', ops: [
    { op: 'set-overlay', name: 'covid-line', value: { mark: 'line', role: 'annotation',
      data: { values: world.filter((d) => d.year >= dip.from.year).map((d) => ({ x: d.year, y: d.value })) },
      encodings: { x: { field: 'x' }, y: { field: 'y' } }, style: { stroke: inks.accent, strokeWidth: 3 } } },
    { op: 'set-overlay', name: 'covid-ends', value: { mark: 'point', role: 'annotation',
      data: { values: [{ x: dip.to.year, y: dip.to.value }] },
      encodings: { x: { field: 'x' }, y: { field: 'y' } }, style: { fill: inks.accent, pointRadius: 3.5 } } },
  ] },
  { id: 'covid-note', ops: [{ op: 'annotate-text', target: { select: { key: { year: dip.to.year } } }, value: {
    text: `Covid-19: −${one(dip.drop)} years\n${one(dip.from.value)} in ${dip.from.year}, ${one(dip.to.value)} in ${dip.to.year}`,
    anchor: 'point', highlight: 'none', style: { color: inks.accent, fontWeight: 'bold', fontSize: 12 } } }] },
  { id: 'famine-note', ops: [{ op: 'annotate-text', target: { select: { key: { year: dip.since } } }, value: {
    text: `Famine in China, ${dip.since}`, anchor: 'point', highlight: 'none', style: { color: inks.muted, fontSize: 12, fontWeight: 'normal' } } }] },
];

// Advantage: an Area Chart in place of the line, the two ends as notes (one weight per note).
const sexStart = advantage[0];
const sexEnd = advantage[advantage.length - 1];
const advantageUpdates = [
  { id: 'edge', ops: [{ op: 'set-overlay', name: 'edge', value: { mark: 'line', role: 'annotation',
    data: { values: advantage.map((d) => ({ x: d.year, y: d.gap })) }, encodings: { x: { field: 'x' }, y: { field: 'y' } },
    style: { stroke: inks.palette[0], strokeWidth: 2.5 } } }] },
  ...[sexStart, sexEnd].map((d, i) => ({ id: `end-${i}`, ops: [{ op: 'annotate-text',
    target: { select: { key: { year: d.year } } }, value: { text: `${one(d.gap)} years in ${d.year}`, anchor: 'point',
      style: { color: inks.text, fontSize: 12 } } }] })),
];

const dumbbellBest = {
  ...flint.dumbbell,
  semanticTypes: { ...(flint.dumbbell.semanticTypes as object), value: { semanticType: 'Score', intrinsicDomain: [30, 100] } },
};

export const app: AppDef = {
  id: 'lifeexp',
  title: 'One-page panel (Economist) · lifeexp',
  summary: 'Life expectancy since 1950 as a four-figure Economist spread: a dumbbell of every group with World singled out and a gain column, the rich–poor gap shaded and measured at both ends, the world line with the Covid fall in red and a famine note, and the female advantage as a filled area labelled at both ends.',
  inks,
  cases: [
    {
      id: 'dumbbell',
      title: 'Low-income countries gained 31 years, the most of any group',
      width: W,
      d3: (
        <Figure title="Low-income countries gained 31 years, the most of any group"
          subtitle={<>Life expectancy at birth, years, <b style={{ color: inks.palette[1] }}>1950</b> and <b style={{ color: inks.palette[0] }}>{latest}</b></>}>
          <Dumbbell rows={groups} width={W} />
        </Figure>
      ),
      flint: df(flint.dumbbell),
      flintBest: df(dumbbellBest, { updates: dumbbellUpdates }),
      flintBestNote: '`annotate-region` with `y: ["World"]` washes the World row; the gain column is a text overlay at x = 100, the value domain widened from [30, 85] to [30, 100] to hold it.',
      gaps: [
        { kind: 'missing', area: 'composition', text: 'The d3 version prints each group\'s gain (+31 … +10) in a column right of the plot, headed "Gain". Flint has no extra text column beside a dot plot, and a text overlay past the last tick is not drawn: the overlay layer is cut at the view\'s edge, which is the plot\'s. flintBest widens the domain to 100 to make room inside the plot, so the axis gains a 100 over the column (40 · 60 · 80 · 100). A per-row value column (a `text` channel, or a chartProperties column) laid out in the margin would say it.' },
        { kind: 'knob', area: 'emphasis', text: 'The World row\'s grey band: `annotate-region` with `y: ["World"]` on the banded axis draws it (flintBest). The app only used `focus`, which fades the other rows instead.' },
        { kind: 'missing', area: 'emphasis', text: 'World\'s name and gain in bold and its joining bar heavier and darker: Flint cannot set one category\'s tick label weight, and `set-style` `{ stroke, strokeWidth }` on `where: { group: { in: ["World"] } }` rings its two dots, not the bar between them.' },
        { kind: 'knob', area: 'axes', text: 'The app\'s `tickDensity: "sparse"` labels the value axis 40 · 60 · 80 only, leaving 30 and 85 unlabelled; d3 labels 30 … 80 by ten. `tickDensity: "normal"` gives d3\'s 30 · 40 · 50 · 60 · 70 · 80 (checked).' },
        { kind: 'default', area: 'text-size', text: 'Row names are set at 9 px though `type.axisLabel.size` is 12 (the x ticks get 12), and wrap onto two lines ("Upper-middle / income", "North / America") with room to spare; `labels.fit.rowLimit: 172` changes nothing. In the DF screenshot (an earlier Flint build) they stood on one line.' },
        { kind: 'missing', area: 'layout', text: 'The d3 version keys the colours in the subtitle ("1950" and "2021" in their own colours, bold); `subtitle` is a plain string, so Flint names the two dots in 9 px type over the first row.' },
        { kind: 'default', area: 'layout', text: 'Asked for 467 × 400, Flint draws the dumbbell 401 × 410 px (the host scales it to 391 × 400), so about 75 px of the card\'s width stay empty at the right; d3 uses all 467 px, its gain column included.' },
        { kind: 'default', area: 'text-size', text: 'Flint\'s headline is 13 px bold here (on one line), 14.5 px on the income figure (two lines) and 15 px on the other two, under one theme at one width, and the deck 12–13 px; d3 sets all four headlines at 17 px and the decks at 14 px, so the spread reads as one page.' },
      ],
    },
    {
      id: 'income',
      title: 'The gap between rich and poor countries shrank from 30 years to 18',
      width: W,
      d3: (
        <Figure title="The gap between rich and poor countries shrank from 30 years to 18" subtitle="Life expectancy at birth by country income group, years">
          <IncomeGap rows={income} width={W} />
        </Figure>
      ),
      flint: df(flint.income),
      flintBest: df({ ...flint.income, annotations: [] }, { updates: incomeUpdates }),
      flintBestNote: 'The band as 71 rect overlays (one per year, under the lines); each bracket as rule overlays with the number and "years" as two text overlays.',
      gaps: [
        { kind: 'workaround', area: 'marks', text: 'The gap between the two lines shaded: d3 fills `d3.area()` from low to high. Overlays have no area mark (line, point, rule, rect, text), so flintBest stacks 71 rects, one per year from the lower to the higher of each pair, whose top and bottom edges step. `Range Area Chart` draws such a band but then the two lines must be overlays and lose their series names. An `area` overlay with `y`/`y2`, or a fill-between option on the Line Chart, would say it.' },
        { kind: 'workaround', area: 'annotations', text: 'The brackets measuring the gap at 1950 and 2021 are rule overlays offset 1.2 and 2.2 years from the ends, standing in for d3\'s 6 px and 5 px, so they move with the chart\'s width. A vertical segment must repeat `x` as `x2`: a rule given `x`, `y`, `y2` is dropped with only a console warning ("unsupported: set-overlay").' },
        { kind: 'missing', area: 'direct-labels', text: '"30" in bold 15 px over "years" in regular 12 px is one label in d3 (two tspans). A Flint note or overlay text has one size and weight, so flintBest stacks two text overlays with guessed `dy`. Notes need styled runs.' },
        { kind: 'default', area: 'direct-labels', text: 'Series names sit at the line ends in 9 px regular, taking about a fifth of the width beside the plot (x 369–467); d3 sets them 13 px bold along the lines, inside the plot, where the gap leaves room.' },
        { kind: 'default', area: 'axes', text: 'With the names at the line ends, Flint moves the Economist value axis to the left (20 · 40 · 60 · 80 at the plot\'s left edge), while the world and advantage figures keep it at the right; d3 keeps it at the right, each number sitting on its gridline, on all four. The values now match d3\'s.' },
      ],
    },
    {
      id: 'world',
      title: 'Covid-19 cut 1.7 years, the steepest fall since 1960',
      width: W,
      d3: (
        <Figure title="Covid-19 cut 1.7 years, the steepest fall since 1960" subtitle="World life expectancy at birth, years">
          <WorldLine rows={world} dip={dip} width={W} />
        </Figure>
      ),
      flint: df(flint.world),
      flintBest: df({ ...flint.world, annotations: [] }, { updates: worldUpdates }),
      flintBestNote: 'The 2019–21 stretch redrawn as a red `line` overlay; the callout and the famine as `annotate-text` notes on their rows, in place of the app\'s pink band and full-height rule.',
      gaps: [
        { kind: 'workaround', area: 'marks', text: 'The Covid years in red at the end of a blue line: d3 draws the last stretch as its own path. Flint cannot colour part of a line: `set-style` `{ stroke }` on `where: { year: { range: [2019, 2021] } }` changes nothing visible, and an `annotate-text` on the 2019 row with `anchor: "segment"` and `highlight: "strong"` rings the 2019 point. flintBest redraws 2019–21 as a red line overlay over the blue one.' },
        { kind: 'knob', area: 'annotations', text: 'The app marks the famine with an x annotation (a full-height rule with its text at the top) and Covid with a pink band. `annotate-text` on the 1960 and 2021 rows puts "Famine in China, 1960" under the trough and the Covid callout by the last point, as d3 does (flintBest); the famine note wraps onto two lines. (The app\'s own Covid note prints black at 13 px, wrapped "Covid-19: / −1.7 years": DF\'s note on the last row carries no colour.)' },
        { kind: 'missing', area: 'annotations', text: 'The callout is two styles in one: "Covid-19: −1.7 years" bold in red, "72.8 in 2019, 71.0 in 2021" regular in the text ink. A note has one `style`, so flintBest\'s is all red bold.' },
        { kind: 'default', area: 'axes', text: 'd3 labels 1950 · 1970 · 1990 · 2010; Flint labels 1960 · 1980 · 2000 · 2020, twenty-year steps under the sparse density (the same on the income and advantage figures). The value axis under the app\'s `tickDensity: "sparse"` reads 40 · 60 · 80; d3 labels 40 … 80 by ten.' },
        { kind: 'default', area: 'text-size', text: 'Tick labels print at 13 px though `type.axisLabel.size: 12` is set (also on the advantage figure; 12 px on the other two): Flint scales a theme\'s stated size by the plot\'s width (×(width / 300)^0.3, held to 0.85–1.2). d3 sets 12 px throughout.' },
      ],
    },
    {
      id: 'advantage',
      title: 'Women outlive men by 5.4 years, up from 3.8 in 1950',
      width: W,
      d3: (
        <Figure title="Women outlive men by 5.4 years, up from 3.8 in 1950" subtitle="Female minus male life expectancy at birth, world, years">
          <Advantage rows={advantage} width={W} />
        </Figure>
      ),
      flint: df(flint.advantage),
      flintBest: df({ ...flint.advantage, chartType: 'Area Chart', chartProperties: { opacity: 0.12 }, annotations: [] }, { updates: advantageUpdates }),
      flintBestNote: '`Area Chart` with `opacity: 0.12` in place of the line, its edge redrawn as a line overlay; the two ends as `annotate-text` notes on their rows.',
      gaps: [
        { kind: 'knob', area: 'marks', text: 'The filled area: `Area Chart` with `chartProperties.opacity: 0.12` draws d3\'s pale fill; the app kept a Line Chart.' },
        { kind: 'default', area: 'marks', text: 'An Area Chart draws no line on its top edge, so a pale fill has no edge to read; flintBest redraws the series as a line overlay. A translucent area should stroke its edge in the series ink.' },
        { kind: 'missing', area: 'direct-labels', text: '"3.8 years in 1950" with the number bold and larger: one note has one weight and size, so the number cannot stand out from its words.' },
        { kind: 'knob', area: 'annotations', text: 'The app labels the ends with two dashed y rules across the whole plot, their text at the right; `annotate-text` on the first and last rows labels the points themselves (flintBest). The note\'s dot is drawn in the text ink, not the series blue, and the 1950 note runs over the line.' },
        { kind: 'default', area: 'axes', text: 'Under the same Economist theme the Area Chart (flintBest) puts its value axis on the left while the Line Chart puts it on the right; both now label 0 · 2 · 4 · 6 as d3 does, which keeps them on the right.' },
      ],
    },
  ],
};

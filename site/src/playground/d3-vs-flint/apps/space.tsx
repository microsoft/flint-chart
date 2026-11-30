import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/space.json';

/**
 * Slide deck · space (DF sample_space_slides, space_launch_history.{d3,flint}.app.jsx): five 16:9 slides,
 * one finding each, from launch attempts a year 1957–2017. Only slide 1 was on screen when the props were
 * captured; slides 2–5 are rebuilt here from the captured yearly rows with each app's own slide code.
 */

const inks = data.inks as Inks;
// The slide's chart box: the 16:9 slide in a ~1000 px frame, less its 28 px padding; the height SlideFill measured.
const WIDTH = 894;
const HEIGHT = data.height;

interface Year { year: number; total: number; soviet: number; us: number; china: number; companies: number }
const rows = data.rows as Year[];

const COUNTRIES = [
  { key: 'soviet', label: 'Soviet Union / Russia' },
  { key: 'us', label: 'United States' },
  { key: 'china', label: 'China' },
] as const;
type CountryKey = (typeof COUNTRIES)[number]['key'];

const average = (list: Year[], key: keyof Year, from: number, to: number) =>
  d3.mean(list.filter((r) => r.year >= from && r.year <= to), (r) => r[key]) ?? 0;
const number0 = (value: number) => Math.round(value).toLocaleString('en-US');
const percent0 = (value: number) => `${Math.round(value * 100)}%`;

// The longest run of years in which `test` held.
function longestRun(list: Year[], test: (row: Year) => boolean): [number, number] {
  let best: [number, number] | null = null;
  let start: number | null = null;
  list.forEach((row) => {
    if (test(row)) {
      start = start ?? row.year;
      if (!best || row.year - start > best[1] - best[0]) best = [start, row.year];
    } else {
      start = null;
    }
  });
  return best!;
}

// The findings both apps compute from the yearly rows.
const first = rows[0];
const last = rows[rows.length - 1];
const peak = d3.greatest(rows, (r) => r.total)!;
const unmatched = rows.every((r) => r.year <= peak.year || r.total < peak.total);
const run = longestRun(rows, (r) => r.soviet > r.us);
const sovietPeak = d3.greatest(rows, (r) => r.soviet)!;
const eighties = average(rows, 'total', 1980, 1989);
const trough = d3.least(rows.filter((r) => r.year > peak.year), (r) => r.total)!;
const fewerBefore = d3.max(rows.filter((r) => r.year < trough.year && r.total < trough.total), (r) => r.year);
const caught = rows.find((r) => r.year >= 1990 && r.china > 0 && r.china >= r.us)!;
const recent = rows.filter((r) => r.year >= 1990);
const firstCompany = rows.find((r) => r.companies > 0)!;
const share = last.companies / last.total;
const troughText = fewerBefore ? `${trough.total}, fewest since ${fewerBefore}` : `${trough.total}, the fewest`;

// ---------------------------------------------------------------- d3, as in the app

const TICK = 14;
const LABEL = 15;
const halo = (page: string) => ({ stroke: page, strokeWidth: 5, strokeLinejoin: 'round' as const, paintOrder: 'stroke' });
// A value scale whose top is a round tick above the highest value, so the top bar sits under a labelled line.
function valueScale(max: number, range: [number, number]) {
  const step = d3.tickStep(0, max || 1, 3);
  return d3.scaleLinear([0, Math.ceil((max || 1) / step) * step], range);
}

// Where a note's text runs, in pixels: anchored so it stays inside the plot.
function noteSpan(x: number, text: string, width: number) {
  const size = text.length * LABEL * 0.56;
  const anchor = x > width * 0.72 ? 'end' : x < width * 0.2 ? 'start' : 'middle';
  const from = anchor === 'end' ? x + 6 - size : anchor === 'start' ? x - 6 : x - size / 2;
  return { anchor, from, to: from + size } as const;
}

// `clear` is a height above the marks under the text, where it goes, joined to the mark by a line;
// `side` puts it beside the mark ('right') or below it to the right ('below').
function Note({ x, y, text, width, dy = -14, clear = y, side }: {
  x: number; y: number; text: string; width: number; dy?: number; clear?: number; side?: 'right' | 'below';
}) {
  const { anchor } = noteSpan(x, text, width);
  const shift = anchor === 'end' ? 6 : anchor === 'start' ? -6 : 0;
  const top = Math.min(y, clear);
  if (side) {
    return (
      <text x={x + 12} y={side === 'below' ? y + 26 : y} dy="0.35em" fontSize={LABEL} fontWeight={600}
        fill={inks.text} {...halo(inks.page)}>
        {text}
      </text>
    );
  }
  return (
    <g>
      <line x1={x} x2={x} y1={y - 3} y2={top + dy + 4} stroke={inks.text} />
      <text x={x + shift} y={top + dy - 4} textAnchor={anchor} fontSize={LABEL} fontWeight={600}
        fill={inks.text} {...halo(inks.page)}>
        {text}
      </text>
    </g>
  );
}

interface ColumnNote { year: number; value: number; text: string }

// Launches a year as columns. `on(row)` picks the columns in the accent (the rest grey); `stack` splits
// each column into an accent part at the bottom and a grey rest; `line` is a dashed reference value.
function YearColumns({ rows: list, width, height, on, stack, line, notes = [] }: {
  rows: Year[]; width: number; height: number; on?: (row: Year) => boolean; stack?: 'companies';
  line?: { value: number; text: string }; notes?: ColumnNote[];
}) {
  const grey = d3.interpolateRgb(inks.page, inks.text)(0.2);
  const margin = { top: 34, right: 40, bottom: 28, left: 4 };
  const x = d3.scaleBand(list.map((r) => r.year), [margin.left, width - margin.right]).padding(0.22);
  const y = valueScale(d3.max(list, (r) => r.total)!, [height - margin.bottom, margin.top]);
  const mid = (year: number) => x(year)! + x.bandwidth() / 2;
  return (
    <svg width={width} height={height} style={{ display: 'block' }} role="img" aria-label="Launches a year">
      {y.ticks(3).map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width} stroke={tick === 0 ? inks.text : inks.grid} />
          <text x={width} dy="-0.4em" textAnchor="end" fontSize={TICK} fill={inks.muted}>{tick}</text>
        </g>
      ))}
      {list.map((r) => {
        const part = stack ? r[stack] : 0;
        return (
          <g key={r.year}>
            <title>{`${r.year}: ${r.total}`}</title>
            <rect x={x(r.year)} width={x.bandwidth()} y={y(r.total)} height={y(part) - y(r.total)}
              fill={!stack && on?.(r) ? inks.accent : grey} />
            {stack && part > 0 && (
              <rect x={x(r.year)} width={x.bandwidth()} y={y(part)} height={y(0) - y(part)} fill={inks.accent} />
            )}
          </g>
        );
      })}
      {list.filter((r) => r.year % 10 === 0).map((r) => (
        <text key={r.year} x={mid(r.year)} y={height - 6} textAnchor="middle" fontSize={TICK} fill={inks.muted}>
          {r.year}
        </text>
      ))}
      {line && (
        <g>
          <line x1={margin.left} x2={width - margin.right} y1={y(line.value)} y2={y(line.value)}
            stroke={inks.text} strokeDasharray="5 4" />
          <text x={width - margin.right} y={y(line.value) - 8} textAnchor="end" fontSize={LABEL} fill={inks.text}
            {...halo(inks.page)}>
            {line.text}
          </text>
        </g>
      )}
      {notes.map((note) => {
        const span = noteSpan(mid(note.year), note.text, width);
        const under = list.filter((r) => mid(r.year) >= span.from - 4 && mid(r.year) <= span.to + 4);
        return (
          <Note key={note.text} x={mid(note.year)} y={y(note.value)} text={note.text} width={width}
            clear={y(d3.max(under, (r) => r.total)!)} />
        );
      })}
    </svg>
  );
}

// Labels down the right edge, each at its value but pushed apart so none overlap.
function spread<T extends { y: number }>(items: T[], gap: number, top: number, bottom: number) {
  const sorted = [...items].sort((a, b) => a.y - b.y).map((item) => ({ ...item, at: 0 }));
  sorted.forEach((item, index) => { item.at = Math.max(item.y, index ? sorted[index - 1].at + gap : top); });
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    sorted[index].at = Math.min(sorted[index].at, index === sorted.length - 1 ? bottom : sorted[index + 1].at - gap);
  }
  return sorted;
}

interface LineNote { year: number; value: number; text: string; side?: 'right' | 'below'; dy?: number }

// Launches a year by country, one line each, named at its end. `focus` is the country in the accent
// (the others grey); `band` shades a run of years; `notes` label points on the focused line.
function CountryLines({ rows: list, width, height, focus, band, notes = [] }: {
  rows: Year[]; width: number; height: number; focus: CountryKey;
  band?: { from: number; to: number; text: string }; notes?: LineNote[];
}) {
  const grey = d3.interpolateRgb(inks.page, inks.text)(0.32);
  const margin = { top: 44, right: 212, bottom: 28, left: 40 };
  const x = d3.scaleLinear(d3.extent(list, (r) => r.year) as [number, number], [margin.left, width - margin.right]);
  const top = d3.max(list, (r) => Math.max(...COUNTRIES.map((c) => r[c.key]))) || 1;
  const y = valueScale(top, [height - margin.bottom, margin.top]);
  const end = list[list.length - 1];
  const ends = spread(COUNTRIES.map((c) => ({ ...c, y: y(end[c.key]) })), 22, margin.top, height - margin.bottom);
  const order = [...COUNTRIES].sort((a, b) => Number(a.key === focus) - Number(b.key === focus));
  const span = x.domain()[1] - x.domain()[0];
  return (
    <svg width={width} height={height} style={{ display: 'block' }} role="img" aria-label="Launches a year by country">
      {band && (
        <g>
          <rect x={x(band.from - 0.5)} width={x(band.to + 0.5) - x(band.from - 0.5)} y={margin.top - 8}
            height={height - margin.bottom - margin.top + 8} fill={inks.accent} opacity={0.08} />
          <text x={x(band.from - 0.5) + 8} y={margin.top - 16} fontSize={LABEL} fontWeight={600} fill={inks.accent}>
            {band.text}
          </text>
        </g>
      )}
      {y.ticks(3).map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width - margin.right + 6} stroke={tick === 0 ? inks.text : inks.grid} />
          <text x={margin.left - 8} dy="0.35em" textAnchor="end" fontSize={TICK} fill={inks.muted}>{tick}</text>
        </g>
      ))}
      {x.ticks(span > 40 ? 6 : 5).filter(Number.isInteger).map((tick) => (
        <text key={tick} x={x(tick)} y={height - 6} textAnchor="middle" fontSize={TICK} fill={inks.muted}>{tick}</text>
      ))}
      {order.map((c) => (
        <path key={c.key} fill="none" strokeLinejoin="round" stroke={c.key === focus ? inks.accent : grey}
          strokeWidth={c.key === focus ? 3.5 : 2}
          d={d3.line<Year>().x((r) => x(r.year)).y((r) => y(r[c.key]))(list) ?? undefined} />
      ))}
      {ends.map((c) => (
        <g key={c.key}>
          <circle cx={x(end.year)} cy={y(end[c.key])} r={3.5} fill={c.key === focus ? inks.accent : grey} />
          <text x={x(end.year) + 10} y={c.at} dy="0.35em" fontSize={LABEL}
            fontWeight={c.key === focus ? 700 : 400} fill={c.key === focus ? inks.accent : inks.muted}>
            {`${c.label} ${end[c.key]}`}
          </text>
        </g>
      ))}
      {notes.map((note) => (
        <g key={note.text}>
          <circle cx={x(note.year)} cy={y(note.value)} r={4.5} fill={inks.page} stroke={inks.accent} strokeWidth={2} />
          <Note x={x(note.year)} y={y(note.value) - 4} text={note.text} width={width - margin.right}
            dy={note.dy ?? -14} side={note.side} />
        </g>
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- Flint, as in the app

// The house look at slide size: chart text at 14-15 px, the focus in the accent.
const themeFor = (accent: string, legend?: boolean) => ({
  extends: 'economist',
  ink: { series: { single: accent } },
  type: {
    axisLabel: { size: 14 },
    keyLabel: { size: 15, weight: 'bold' },
    valueLabel: { size: 15 },
    annotation: { size: 15 },
  },
  legend: legend ? { show: 'always', placement: ['seriesEnd'] } : { show: 'never' },
  furniture: [],
});

const TYPES = { year: 'Year', total: 'Count', launches: 'Count' };
const LABELS = { year: '', total: '', launches: '', country: '', who: '' };

type Props = Record<string, unknown>;

// Each slide's chart as FlintChart props, from the yearly rows (the app's chartsOf).
const flintGrey = d3.interpolateRgb(inks.page, inks.text)(0.2);
const flintLineGrey = d3.interpolateRgb(inks.page, inks.text)(0.32);
const byCountry = rows.flatMap((r) => COUNTRIES.map((c) => ({ year: r.year, country: c.label, launches: r[c.key] })));
const byWho = rows.flatMap((r) => [
  { year: r.year, who: 'Companies', launches: r.companies },
  { year: r.year, who: 'Governments', launches: r.total - r.companies },
]);
const columns = (on: (row: Year) => boolean): Props => ({
  chartType: 'Bar Chart',
  data: rows.map((r) => ({ year: r.year, total: r.total, part: on(r) ? 'on' : 'rest' })),
  encodings: { x: 'year', y: 'total', color: 'part' },
  semanticTypes: { ...TYPES, part: { semanticType: 'Category', colors: { on: inks.accent, rest: flintGrey } } },
  theme: themeFor(inks.accent),
});
const lines = (focus: string, from: number): Props => ({
  chartType: 'Line Chart',
  data: byCountry.filter((r) => r.year >= from),
  encodings: { x: 'year', y: 'launches', color: 'country' },
  semanticTypes: {
    ...TYPES,
    country: {
      semanticType: 'Category',
      colors: Object.fromEntries(COUNTRIES.map((c) => [c.label, c.label === focus ? inks.accent : flintLineGrey])),
    },
  },
  chartProperties: { showPoints: false },
  theme: themeFor(inks.accent, true),
});
const stacked: Props = {
  chartType: 'Stacked Bar Chart',
  data: byWho,
  encodings: { x: 'year', y: 'launches', color: { field: 'who', sortOrder: 'descending' } },
  semanticTypes: { ...TYPES, who: { semanticType: 'Category', colors: { Companies: inks.accent, Governments: flintGrey } } },
  theme: themeFor(inks.accent),
};

const flint = {
  race: { ...columns((r) => r.year <= peak.year), annotations: [{ at: { year: peak.year }, text: `${peak.total} in ${peak.year}` }] },
  coldWar: {
    ...lines(COUNTRIES[0].label, first.year),
    annotations: [{ x: run, text: `Ahead every year, ${run[0]}–${run[1]}`, color: inks.accent }],
  },
  slump: {
    ...columns((r) => r.year >= 1990 && r.year <= trough.year),
    annotations: [
      { y: Math.round(eighties), text: `1980s average: ${number0(eighties)}`, dashed: true },
      { at: { year: trough.year }, text: troughText },
    ],
  },
  china: {
    ...lines(COUNTRIES[2].label, recent[0].year),
    annotations: [{ at: { year: caught.year, country: COUNTRIES[2].label }, text: `${caught.china} in ${caught.year}` }],
  },
  commercial: {
    ...stacked,
    annotations: [
      { at: { year: firstCompany.year, who: 'Companies' }, text: `First company launch, ${firstCompany.year}` },
      { at: { year: last.year, who: 'Companies' }, text: `${last.companies} of ${last.total}` },
    ],
  },
};

// The app's SlideChart: its labels, height="fill" (the measured box).
const df = (props: Props, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} labels={LABELS} width={WIDTH} height={HEIGHT} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

// ---------------------------------------------------------------- Flint, with every option that helps

type Theme = Record<string, unknown>;
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const merge = (base: Theme, over: Theme): Theme => Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(over)])].map((key) => [key,
  isObject(base[key]) && isObject(over[key]) ? merge(base[key] as Theme, over[key] as Theme) : key in over ? over[key] : base[key]]));

// `baseLabelFontSize` once lifted the tick ladder's ceiling so the 61 bands stopped counting as crowded (the
// ticks now hold the theme's size without it); `targetBandAR` lets the columns stand as tall as the box. Notes are bold, as d3 writes them.
const bestTheme = (props: Props, extra: Theme = {}) => ({
  ...props,
  theme: merge(props.theme as Theme, merge({ compileDefaults: { baseLabelFontSize: 12 } }, extra)),
});
const columnsBest = (props: Props) => bestTheme(props, { compileDefaults: { targetBandAR: 30 } });
const note = (key: Record<string, unknown>, text: string, extra: Record<string, unknown> = {}) => ({
  op: 'annotate-text', target: { select: { key } }, value: { text, highlight: 'none', style: { fontWeight: 'bold' }, ...extra },
});
const hollow = (name: string, x: number, y: number) => ({
  op: 'set-overlay', name, value: { mark: 'point', role: 'annotation', data: { values: [{ x, y }] }, encodings: { x: { field: 'x' }, y: { field: 'y' } },
    style: { fill: inks.page, stroke: inks.accent, strokeWidth: 2, pointRadius: 4.5 } },
});
const thick = (country: string) => ({
  op: 'set-style', targets: [{ select: { where: { country: { in: [country] } } } }], value: { strokeWidth: 3.5 },
});
const update = (id: string, ops: unknown[]) => ({ id, ops });

const best = {
  race: {
    props: { ...columnsBest(flint.race), annotations: undefined },
    updates: [update('peak', [note({ year: peak.year }, `${peak.total} in ${peak.year}`)])],
  },
  coldWar: {
    props: { ...bestTheme(flint.coldWar), annotations: undefined },
    updates: [update('cold-war', [
      thick(COUNTRIES[0].label),
      { op: 'annotate-region', name: 'ahead', value: { x: run, text: `Ahead every year, ${run[0]}–${run[1]}`, color: inks.accent, opacity: 0.08, placement: 'top' } },
      hollow('peak-ring', sovietPeak.year, sovietPeak.soviet),
      note({ year: sovietPeak.year, country: COUNTRIES[0].label }, `${sovietPeak.soviet} in ${sovietPeak.year}`, { anchor: 'point' }),
    ])],
  },
  slump: {
    props: { ...columnsBest(flint.slump), annotations: undefined },
    updates: [update('slump', [
      { op: 'set-overlay', name: 'eighties', value: { mark: 'rule', role: 'annotation', data: { values: [{ y: eighties }] }, encodings: { y: { field: 'y' } },
        style: { stroke: inks.text, strokeWidth: 1, strokeDash: [5, 4] } } },
      { op: 'set-overlay', name: 'eighties-text', value: { mark: 'text', role: 'annotation', data: { values: [{ x: last.year, y: eighties, text: `1980s average: ${number0(eighties)}` }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } }, style: { fill: inks.text, fontSize: 15, textAlign: 'end', dy: -8 } } },
      note({ year: trough.year }, troughText),
    ])],
  },
  china: {
    props: { ...bestTheme(flint.china), annotations: undefined },
    updates: [update('china', [
      thick(COUNTRIES[2].label),
      hollow('caught-ring', caught.year, caught.china),
      note({ year: caught.year, country: COUNTRIES[2].label }, `${caught.china} in ${caught.year}`, { anchor: 'point' }),
    ])],
  },
  commercial: {
    props: { ...columnsBest(flint.commercial), annotations: undefined },
    updates: [update('commercial', [
      note({ year: firstCompany.year, who: 'Companies' }, `First company launch, ${firstCompany.year}`),
      note({ year: last.year, who: 'Companies' }, `${last.companies} of ${last.total}`),
    ])],
  },
};
const dfBest = ({ props, updates }: { props: Props; updates: unknown[] }) => df(props, { updates });

export const app: AppDef = {
  id: 'space',
  title: 'Slide deck · space',
  summary: 'Five 16:9 slides, one finding each, from launch attempts a year, 1957–2017: the years a slide is about in red against grey columns, country lines with the focus in red, companies against governments stacked. Both hand-tuned versions aim for slide-size type (14–15 px ticks and notes), a note on the mark each finding names, and names at the line ends.',
  inks,
  cases: [
    {
      id: 'race',
      title: `Launches rose from ${first.total} in ${first.year} to ${peak.total} in ${peak.year}${unmatched ? ', a peak never matched since' : ''}`,
      width: WIDTH,
      d3: <YearColumns rows={rows} width={WIDTH} height={HEIGHT} on={(r) => r.year <= peak.year}
        notes={[{ year: peak.year, value: peak.total, text: `${peak.total} in ${peak.year}` }]} />,
      flint: df(flint.race),
      flintBest: dfBest(best.race),
      flintBestNote: 'Theme `compileDefaults: { baseLabelFontSize: 12, targetBandAR: 30 }`: `targetBandAR` lets the columns fill more of the box; `baseLabelFontSize` is now pointless (the hand-tuned ticks hold 17 px without it). The note is a native `annotate-text`, bold, with `highlight: "none"`.',
      gaps: [
        { kind: 'knob', area: 'layout', text: 'The columns stand 176 px tall (0–150) in a 287 px slot the app set to fill (`height="fill"`): the "band shape" rule pulls bars toward a 10:1 height-to-step ratio, the drawing is 224 px tall and 63 px of the slot stay empty; d3\'s 0–150 spans 225 px. `compileDefaults.targetBandAR: 30` gives 208 px (flintBest); a stated height should win over the band shape.' },
        { kind: 'default', area: 'text-size', text: 'Stated sizes are not drawn as stated: `axisLabel.size: 14` comes out at 17 px and `annotation.size: 15` at 18 px. `resolveThemeFontSize` scales them by plot width over `layout.targetWidth` (300), clamped to 0.85–1.2. d3 draws 14 and 15. `layout.targetWidth: 806` (the plot\'s width) holds them at 14 and 15 (tried); on the line slides, whose plot is narrower, the same setting drops the ticks to 12.' },
        { kind: 'missing', area: 'annotations', text: 'd3 sets "139 in 1967" above the tallest column under its text, with a short vertical tick. Flint puts it left of the column (18 px, regular weight) with an elbow leader over the bar\'s top and outlines the bar; `highlight: "none"` drops the outline and `style.fontWeight` bolds it, but `AnnotationSpec` has no placement (above, left) to ask for.' },
      ],
    },
    {
      id: 'cold-war',
      title: `The Soviet Union and then Russia out-launched the United States for ${run[1] - run[0] + 1} years in a row`,
      width: WIDTH,
      d3: <CountryLines rows={rows} width={WIDTH} height={HEIGHT} focus="soviet"
        band={{ from: run[0], to: run[1], text: `Ahead every year, ${run[0]}–${run[1]}` }}
        notes={[{ year: sovietPeak.year, value: sovietPeak.soviet, text: `${sovietPeak.soviet} in ${sovietPeak.year}`, side: 'right' }]} />,
      flint: df(flint.coldWar),
      flintBest: dfBest(best.coldWar),
      flintBestNote: 'Native `annotate-region` (`placement: "top"`) and `annotate-text` (`anchor: "point"`) stand together, so the peak note comes back; a point overlay draws the hollow ring and `set-style` `strokeWidth: 3.5` thickens the focus line. Its `baseLabelFontSize` is pointless, as in slide 1.',
      gaps: [
        { kind: 'default', area: 'direct-labels', text: 'd3 writes each line\'s name and last value at its end ("Soviet Union / Russia 18") and pushes them 22 px apart. Flint demotes `placement: ["seriesEnd"]` to a key on the right ("series-end labels need 17px of dodge, more than one line of text"): Soviet and China both end at 18, and `series-end.ts` allows at most one line of dodge. `legend.endValue` exists but does nothing once the labels are demoted.' },
        { kind: 'missing', area: 'direct-labels', text: 'Writing the end names by hand fails as well: text overlays past the last x are clipped at the drawing\'s edge (tried), because the SVG is only as wide as the plot plus its axis. Flint has no gutter for overlays to use.' },
        { kind: 'default', area: 'layout', text: 'The plot is banked to 483 of 894 px ("the shape is banked toward readable slopes"): the drawing is 747 px wide, centred, the key taking about 180 px of it; d3 uses a 648 px plot with a 212 px gutter for the names. `targetAspect` and `maintainContinuousAxisRatio: false` did not change it.' },
        { kind: 'knob', area: 'annotations', text: 'The app dropped the peak note because DF\'s band caption (a text overlay at the band\'s start and the y maximum, 11 px) landed on it. The native `annotate-region` plus `annotate-text` (`anchor: "point"`) place both clear of each other, and a point overlay with `fill` page and `stroke` accent draws d3\'s hollow ring.' },
        { kind: 'missing', area: 'annotations', text: 'd3 writes the band\'s caption above the band, start-aligned, bold accent, on one line. In Flint, `placement: "above"` still put it inside the band, and `"top"` (flintBest) sets it at the band\'s middle on three centred lines, 17.5 px regular; `RegionAnnotationSpec` has no caption weight or alignment.' },
        { kind: 'knob', area: 'emphasis', text: 'The focus line is the same 2 px as the grey ones; d3 draws it at 3.5. `set-style` with `strokeWidth: 3.5` on the focus series closes it.' },
        { kind: 'bug', area: 'text-size', text: 'The key writes all three names 16 px regular in the muted ink though the theme\'s `keyLabel` asks 15 px bold; d3 writes the focus name bold in the accent and the others regular. The key drops the stated weight (as in stocks).' },
        { kind: 'default', area: 'axes', text: 'The value axis is ruled every 20 (0–120, seven labels); d3 every 50 (0–150, four). Neither `structure.axis.y.tickDensity: "sparse"` nor `structure.axis.measure.tickDensity: "sparse"` thinned it (tried; the measure setting thinned the year axis to 1980 and 2000 instead).' },
      ],
    },
    {
      id: 'slump',
      title: `After the Cold War, launches fell from ${number0(eighties)} a year in the 1980s to ${trough.total} in ${trough.year}`,
      width: WIDTH,
      d3: <YearColumns rows={rows} width={WIDTH} height={HEIGHT} on={(r) => r.year >= 1990 && r.year <= trough.year}
        line={{ value: eighties, text: `1980s average: ${number0(eighties)}` }}
        notes={[{ year: trough.year, value: trough.total, text: troughText }]} />,
      flint: df(flint.slump),
      flintBest: dfBest(best.slump),
      flintBestNote: 'Columns as in slide 1; the average rule and its caption still two overlays (text ink, 15 px, 5-4 dash), though `annotate-reference` now draws a reference line natively (see below); the trough note native and bold.',
      gaps: [
        { kind: 'default', area: 'annotations', text: 'The 1980s average is a dashed rule with its caption. DF builds it from two overlays, the caption hand-placed at (last year, value) with a pixel `dy`, 11 px in the muted ink; d3 writes it 15 px in the text ink, inside the plot over the line\'s right end. `annotate-reference` now draws it natively, but writes the caption in a gutter right of the plot, which here takes about 115 px from the columns (tried); its `color` sets the ink.' },
        { kind: 'default', area: 'annotations', text: '"53, fewest since 1961" wraps onto two centred lines above the 2004 column (18 px, a short leader down) and the column is outlined, though the slide has room for one line; d3 sets it on one line above the 1990s columns, leader down to the bar.' },
      ],
    },
    {
      id: 'china',
      title: `China caught up: ${caught.china} launches in ${caught.year}, ${caught.china > caught.us ? 'more than' : 'as many as'} the United States`,
      width: WIDTH,
      d3: <CountryLines rows={recent} width={WIDTH} height={HEIGHT} focus="china"
        notes={[{ year: caught.year, value: caught.china, text: `${caught.china} in ${caught.year}`, side: 'below' }]} />,
      flint: df(flint.china),
      flintBest: dfBest(best.china),
      flintBestNote: 'A native point note with a hollow ring overlay, in place of DF\'s filled dot and 11 px caption; the focus line thickened. `baseLabelFontSize` is pointless, as in slide 1.',
      gaps: [
        { kind: 'default', area: 'direct-labels', text: 'A key again in place of end names: China and Russia both end at 18, so the series-end labels would need more than one line of dodge (see slide 2).' },
        { kind: 'knob', area: 'annotations', text: 'DF\'s point note draws a filled black dot with an 11 px caption above (its two overlays), on the grey lines. A native `annotate-text` (`anchor: "point"`) and a hollow ring overlay give d3\'s open red circle with the caption below and right of it (17.5 px bold; d3 15).' },
        { kind: 'knob', area: 'emphasis', text: 'The red China line is as thin as the grey ones; `set-style` `strokeWidth: 3.5` makes it stand out as in d3.' },
        { kind: 'bug', area: 'text-size', text: 'The key names are 16 px regular in the muted ink, the theme\'s bold 15 px `keyLabel` dropped, as in slide 2.' },
      ],
    },
    {
      id: 'commercial',
      title: `Companies flew ${percent0(share)} of launches in ${last.year}; before ${firstCompany.year} they flew none`,
      width: WIDTH,
      d3: <YearColumns rows={rows} width={WIDTH} height={HEIGHT} stack="companies"
        notes={[
          { year: firstCompany.year, value: firstCompany.total, text: `First company launch, ${firstCompany.year}` },
          { year: last.year, value: last.total, text: `${last.companies} of ${last.total}` },
        ]} />,
      flint: df(flint.commercial),
      flintBest: dfBest(best.commercial),
      flintBestNote: 'Columns as in slide 1; both notes native, bold, with no outline round the segment.',
      gaps: [
        { kind: 'missing', area: 'annotations', text: 'Both notes name the Companies segment, so "First company launch, 1984" hangs off a one-launch sliver at the baseline: the caption sits on two lines over the early-1990s columns, a long diagonal leader running down through the grey columns. d3 ties each note to the top of the whole column, on one line. Flint has no way to anchor a segment\'s note at its stack\'s top. Aiming the note at the Governments (top) segment instead drew both captions down at the baseline.' },
        { kind: 'knob', area: 'emphasis', text: 'The default `highlight: "light"` draws an outline round the 1984 sliver and the 2017 bar, which d3 does not; `highlight: "none"` on the note removes it.' },
      ],
    },
  ],
};

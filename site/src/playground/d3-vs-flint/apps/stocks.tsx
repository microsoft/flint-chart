import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/stocks.json';

/**
 * Side-by-side comparison · stocks (DF sample_stocks_compare, stock_compare.{d3,flint}.app.jsx), Alphabet
 * against Microsoft over the whole period (Jul 31 to Jan 26). Two line charts in the page's two-thirds
 * column: $100 indexed, the pair in colour over four grey stocks, and the pair's drawdowns.
 */

const inks = data.inks as Inks;
// The md=8 column of the 1000 px frame: (1000 − 2·24) · 8/12 − 40 · 4/12.
const WIDTH = 621;

const NAMES: Record<string, string> = { AAPL: 'Apple', AMZN: 'Amazon', GOOGL: 'Alphabet', META: 'Meta', MSFT: 'Microsoft', NVDA: 'Nvidia' };
const nameOf = (symbol: string) => NAMES[symbol] || symbol;
const number0 = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 0 });
const signed = (value: number) => `${value >= 0 ? '+' : '−'}${number0(Math.abs(value) * 100)}%`;
const day = (date: Date) => d3.utcFormat('%b %-d')(date);
const halo = (page: string) => ({ stroke: page, strokeWidth: 4, strokeLinejoin: 'round' as const, paintOrder: 'stroke' });

interface Point { date: Date; close: number; index: number; drawdown: number }
interface Series { symbol: string; name: string; points: Point[]; change: number; deepest: Point; color?: string }
type Measure = 'index' | 'drawdown';

// One stock over the period (the app's seriesOf): closes indexed to 100 at the start, and the drawdown below its running peak.
function seriesOf(symbol: string): Series {
  const stock = data.stocks.find((entry) => entry.symbol === symbol)!;
  const points = stock.close.map((close, i) => ({ date: new Date(data.dates[i]), close, index: 0, drawdown: 0 }));
  let peak = -Infinity;
  points.forEach((point) => {
    point.index = (100 * point.close) / points[0].close;
    peak = Math.max(peak, point.close);
    point.drawdown = point.close / peak - 1;
  });
  return {
    symbol, name: nameOf(symbol), points,
    change: points[points.length - 1].close / points[0].close - 1,
    deepest: d3.least(points, (point) => point.drawdown)!,
  };
}

// The app's pairColors on the datawrapper palette: blue, then the first non-red (orange).
const COLORS = [inks.palette[0], inks.palette[2]];
const pair: Series[] = data.pair.map((symbol, i) => ({ ...seriesOf(symbol), color: COLORS[i] }));
const context: Series[] = data.stocks.map((entry) => entry.symbol).filter((symbol) => !data.pair.includes(symbol)).map(seriesOf);

// Labels down the right edge, each at its value but pushed apart so none overlap.
function spread<T extends { y: number }>(items: T[], gap: number, top: number, bottom: number): (T & { at: number })[] {
  const sorted = [...items].sort((a, b) => a.y - b.y).map((item) => ({ ...item, at: 0 }));
  sorted.forEach((item, index) => { item.at = Math.max(item.y, index ? sorted[index - 1].at + gap : top); });
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    sorted[index].at = Math.min(sorted[index].at, index === sorted.length - 1 ? bottom : sorted[index + 1].at - gap);
  }
  return sorted;
}

interface Mark { key: string; point: Point; color: string; text: string }

// The pair in its colours over the other stocks in faint grey; names and end values at the right, chosen points ringed and labelled.
function PairChart({ pair, context, value, height, baseline, tickFormat, endLabel, marks = [], width }: {
  pair: Series[]; context: Series[]; value: Measure; height: number; baseline: number; width: number;
  tickFormat: (tick: number) => string; endLabel: (series: Series, last: Point) => string; marks?: Mark[];
}) {
  const margin = { top: 14, right: 132, bottom: 26, left: 46 };
  const all = [...pair, ...context].flatMap((series) => series.points);
  const x = d3.scaleUtc().domain(d3.extent(all, (point) => point.date) as [Date, Date]).range([margin.left, width - margin.right]);
  const y = d3.scaleLinear().domain(d3.extent([...all.map((point) => point[value]), baseline]) as [number, number]).nice()
    .range([height - margin.bottom, margin.top]);
  const line = d3.line<Point>().x((point) => x(point.date)).y((point) => y(point[value]));
  const ends = spread(pair.map((series) => ({ ...series, y: y(series.points[series.points.length - 1][value]) })), 36, margin.top + 8, height - margin.bottom);
  return (
    <svg width={width} height={height} fontSize={12} role="img" style={{ display: 'block' }}>
      {y.ticks(5).map((tick) => (
        <g key={tick} transform={`translate(0,${y(tick)})`}>
          <line x1={margin.left} x2={width - margin.right} stroke={tick === baseline ? inks.muted : inks.grid} strokeWidth={tick === baseline ? 1.25 : 1} />
          <text x={margin.left - 8} dy="0.35em" textAnchor="end" fill={inks.muted}>{tickFormat(tick)}</text>
        </g>
      ))}
      {x.ticks(width > 600 ? 6 : 4).map((tick) => (
        <text key={+tick} x={x(tick)} y={height - 6} textAnchor="middle" fill={inks.muted}>{d3.utcFormat('%b %-d')(tick)}</text>
      ))}
      {context.map((series) => (
        <path key={series.symbol} d={line(series.points)!} fill="none" stroke={inks.faint} strokeWidth={1.25} opacity={0.45} />
      ))}
      {pair.map((series) => (
        <path key={series.symbol} d={line(series.points)!} fill="none" stroke={series.color} strokeWidth={2.5} strokeLinejoin="round" />
      ))}
      {ends.map((series) => {
        const last = series.points[series.points.length - 1];
        return (
          <g key={series.symbol}>
            <circle cx={x(last.date)} cy={y(last[value])} r={4} fill={series.color} />
            <text x={x(last.date) + 10} y={series.at} dy="-0.15em" fontSize={13} fontWeight={700} fill={series.color}>{series.name}</text>
            <text x={x(last.date) + 10} y={series.at} dy="1.1em" fill={inks.text}>{endLabel(series, last)}</text>
          </g>
        );
      })}
      {marks.map((mark) => (
        <g key={mark.key}>
          <circle cx={x(mark.point.date)} cy={y(mark.point[value])} r={4} fill={inks.page} stroke={mark.color} strokeWidth={2} />
          <text x={x(mark.point.date)} y={y(mark.point[value]) + 18} textAnchor="middle" fontWeight={600} fill={inks.text} {...halo(inks.page)}>
            {mark.text}
          </text>
        </g>
      ))}
    </svg>
  );
}

// The Flint version's rows (the app's PairChart): one per stock and day, the value rounded to a tenth (of a percent).
const flintRows = (series: Series[], value: Measure, unit?: '%') => series.flatMap((entry) => entry.points.map((point) => ({
  stock: entry.name, date: point.date.toISOString().slice(0, 10), value: Math.round(point[value] * (unit === '%' ? 1000 : 10)) / 10,
})));

const flint = data.flint as unknown as Record<Measure, Record<string, unknown>>;
const indexProps: Record<string, unknown> = { ...flint.index, data: flintRows([...pair, ...context], 'index') };
const drawdownProps: Record<string, unknown> = { ...flint.drawdown, data: flintRows(pair, 'drawdown', '%') };

const df = (props: Record<string, unknown>, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={WIDTH} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

// The options Flint has that move it toward the d3 version: the end names carry the last value as a whole
// number; the unit on every tick; a backend base of 12 for tick labels (once needed to stop a short plot
// shrinking them, now without effect); the pair emphasized so the rest recede further.
const bestTheme = (theme: Record<string, unknown>) => ({
  ...theme,
  legend: { ...(theme.legend as object), endValue: true },
  annotation: { unit: 'everyTick', axisTitles: 'whenAmbiguous', numberFormat: { precision: 'integer' } },
  compileDefaults: { baseLabelFontSize: 12 },
});
const exclusive = {
  id: 'pair-exclusive',
  ops: [{ op: 'set-style', targets: [{ select: { where: { stock: { in: pair.map((series) => series.name) } } } }],
    value: { state: 'emphasized', emphasis: 'exclusive' } }],
};
const indexBest = {
  ...indexProps,
  theme: bestTheme(indexProps.theme as Record<string, unknown>),
  chartProperties: { ...(indexProps.chartProperties as object), includeZero_y: false },
  updates: [exclusive],
};
// The worst points as Flint's own notes: a ring in the series' colour and a caption placed beside it.
const drawdownBest = {
  ...drawdownProps,
  theme: bestTheme(drawdownProps.theme as Record<string, unknown>),
  annotations: [(drawdownProps.annotations as unknown[])[0]],
  updates: pair.map((series) => ({
    id: `deepest-${series.symbol}`,
    ops: [{ op: 'annotate-text', target: { select: { key: { stock: series.name, date: series.deepest.date.toISOString().slice(0, 10) } } },
      value: { text: `${signed(series.deepest.drawdown)}, ${day(series.deepest.date)}`, anchor: 'point', highlight: 'strong', highlightStyle: { color: series.color }, style: { fontWeight: 600 } } }],
  })),
};

const first = pair[0].points[0];
const lastOf = (series: Series) => series.points[series.points.length - 1];

export const app: AppDef = {
  id: 'stocks',
  title: 'Side-by-side comparison · stocks',
  summary: 'Alphabet against Microsoft from Jul 31 to Jan 26: $100 indexed, the pair in two colours over the other four stocks in grey with a rule at 100, and the pair\'s drawdowns with each one\'s worst day ringed and dated. Both hand-tuned versions name the pair at its line ends with where it ended, and keep the grey context quiet.',
  inks,
  cases: [
    {
      id: 'indexed',
      title: `$100 in each on ${day(first.date)} would now be worth $${number0(lastOf(pair[0]).index)} and $${number0(lastOf(pair[1]).index)}`,
      width: WIDTH,
      d3: <PairChart pair={pair} context={context} value="index" height={300} baseline={100} width={WIDTH}
        tickFormat={(tick) => number0(tick)} endLabel={(series, last) => `${number0(last.index)} (${signed(series.change)})`} />,
      flint: df(indexProps),
      flintBest: df(indexBest),
      flintBestNote: '`includeZero_y: false` (now the default here); `legend.endValue: true` and `numberFormat.precision: "integer"`; the pair `emphasized` with `emphasis: "exclusive"`. `compileDefaults.baseLabelFontSize: 12` is now pointless: the ticks no longer shrink, and flintBest draws them at 13 px with or without it (tried).',
      gaps: [
        { kind: 'bug', area: 'text-size', text: 'The ticks now hold the theme (12.5 px: the stated 12 scaled by plot width; d3 12), but the series names do not: the theme\'s `keyLabel` asks 13 px bold, the key draws them at 12.5 px regular in black, and the series-end names (flintBest) at 12 px bold. d3 writes them 13 px bold in the series colour.' },
        { kind: 'default', area: 'layout', text: 'The drawing stops short of its card: 593 × 256 in 621 × 300, the plot 440 × 204 against d3\'s 443 × 260, with the key in a column of its own on the right. With end names in place of the key (flintBest) it fills the card (621 × 297, plot 473 × 245).' },
        { kind: 'default', area: 'axes', text: 'Fixed (30 Nov): the value axis ran 0–200 and flattened the lines into the lower half, as `Quantity` claims a meaningful zero. Six series that all start at exactly 100 now read as an index (as the new `IndexNumber` type does), whose zero is arbitrary: the axis fits, 50–200 (d3 80–180), without `includeZero_y: false`.' },
        { kind: 'missing', area: 'direct-labels', text: 'Only the pair is named in d3; the four grey stocks are context. Flint names every series at its end; the focus (`emphasized`, even `exclusive`) only fades the other four names, which still print and sit among the grey lines. A series-end option that names only the emphasized (or coloured) series is needed.' },
        { kind: 'missing', area: 'direct-labels', text: 'd3 prints the name in bold in the series colour and under it "174 (+74%)": the end value and the change since the start. `legend.endValue` gives one line, "Alphabet 173.9": no second line, and no way to add a derived figure such as the change from the first value.' },
        { kind: 'default', area: 'direct-labels', text: 'The end values print with a decimal (173.9, 88.5) though `numberFormat.precision` is "integer": the value-label rule raises precision until all 738 plotted values stay distinct, which is a rule for a set of value labels, not for six end values that only need to differ from each other.' },
        { kind: 'default', area: 'axes', text: 'Fixed (30 Nov): with zero left out, datawrapper\'s dark baseline (#181818) was drawn along the floor at 50, so it read as a zero line. A floor that is not zero now takes only its gridline; the dark rule stands at zero alone (or along a frame the house keeps, `floating: "keep"`).' },
      ],
    },
    {
      id: 'drawdown',
      title: `At worst, ${pair[0].name} was ${signed(pair[0].deepest.drawdown).slice(1)} below its peak, ${pair[1].name} ${signed(pair[1].deepest.drawdown).slice(1)}`,
      width: WIDTH,
      d3: <PairChart pair={pair} context={[]} value="drawdown" height={220} baseline={0} width={WIDTH}
        tickFormat={(tick) => (tick === 0 ? '0' : signed(tick))}
        endLabel={(_series, last) => (last.drawdown === 0 ? 'at its peak' : `${signed(last.drawdown)} now`)}
        marks={pair.map((series) => ({ key: series.symbol, point: series.deepest, color: series.color!, text: `${signed(series.deepest.drawdown)}, ${day(series.deepest.date)}` }))} />,
      flint: df(drawdownProps),
      flintBest: df(drawdownBest),
      flintBestNote: 'The same theme options (`annotation.unit: "everyTick"` among them; `baseLabelFontSize` is pointless here too); the worst days as `annotate-text` notes (`anchor: "point"`, `highlight: "strong"`, `highlightStyle.color` the series colour) instead of DF\'s overlays.',
      gaps: [
        { kind: 'default', area: 'layout', text: 'The hand-tuned drawing is 569 × 183 in its 621 × 220 card, the plot 438 × 131 against d3\'s 443 × 180. flintBest is laid out at 670 × 217 (its end labels, "Microsoft −13.1%", run wide) and scaled to 93% to fit, so its 13 px ticks print at about 12 px.' },
        { kind: 'bug', area: 'text-size', text: 'The end names are 11.5 px bold (12 px in flintBest) against the theme\'s 13 px `keyLabel`; d3 writes them at 13. As in the indexed chart, the ticks hold (12.5 px).' },
        { kind: 'knob', area: 'axes', text: 'Ticks read "0%, −10, −20": datawrapper puts the unit on the last tick (`unit: "lastTick"`), which on an all-negative scale is the 0 at the top, so the numbers that need it go bare. `annotation.unit: "everyTick"` gives "0, −10%, −20%" (flintBest), the unit where d3 has it.' },
        { kind: 'knob', area: 'axes', text: 'Three ticks at 10-point steps (datawrapper\'s measure `tickDensity: "sparse"`) against d3\'s four at 5. `structure.axis.measure.tickDensity: "normal"` gives 0, −5%, … −20% (tried).' },
        { kind: 'knob', area: 'annotations', text: 'The worst days are DF overlays placed in data space: a black dot and an 11 px bold caption above it ("−18%, Jan 21" lands on the Microsoft line). d3 rings the point in the series colour with a 12 px caption below. Flint\'s own note does nearly that: `annotate-text` with `highlight: "strong"` and `highlightStyle.color` rings the point in the series colour and sets a 13 px caption beside it, clear of the lines.' },
        { kind: 'missing', area: 'direct-labels', text: 'd3 ends each line with "−1% now" / "−13% now" (whole percent and a word). Flint\'s end value is "Alphabet −0.8%" / "Microsoft −13.1%", precision raised past "integer" as above, with no template for the end value\'s text.' },
      ],
    },
  ],
};

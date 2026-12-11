import type { ReactNode } from 'react';
import * as d3 from 'd3';
import type { AppDef, Inks } from '../types';
import { DfFlint, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/storms.json';

/**
 * Monitoring dashboard · storms (DF sample_storms_dash, storm_monitor.{d3,flint}.app.jsx), December
 * 2007, ranked by damage. Two half-width ranked bars and a full-width month column chart.
 */

const inks = data.inks as Inks;
const HALF = 440;
const FULL = 920;

// $826M, $1.3B, $4.2M: one decimal below 10, none above (the app's own `dollars`).
const dollars = (value: number) => {
  const [scale, suffix] = value >= 1e9 ? [1e9, 'B'] : value >= 1e6 ? [1e6, 'M'] : value >= 1e3 ? [1e3, 'K'] : [1, ''];
  const amount = value / scale;
  const digits = amount < 10 && scale > 1 ? 1 : 0;
  return `$${amount.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace(/\.0$/, '')}${suffix}`;
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (month: string) => MONTHS[Number(month.slice(5, 7)) - 1];

interface RankRow { name: string; value: number; lead: string }

// Ranked bars: names at the left, the leader in the accent, the rest grey, values at the bar ends.
function RankBars({ rows, width }: { rows: RankRow[]; width: number }) {
  const row = 26;
  const longest = d3.max(rows, (d) => d.name.length) || 0;
  const left = Math.min(200, Math.max(80, Math.ceil(longest * 7) + 14));
  const height = rows.length * row;
  const x = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.value) || 1]).range([0, Math.max(1, width - left - 64)]);
  return (
    <svg width={width} height={height} fontSize={12.5} role="img">
      {rows.map((d, i) => {
        const y = i * row + row / 2;
        const lead = d.lead === 'lead';
        return (
          <g key={d.name}>
            <text x={left - 10} y={y} dy="0.35em" textAnchor="end" fill={inks.text}>{d.name}</text>
            <rect x={left} y={y - 8} width={Math.max(1, x(d.value))} height={16} rx={2} fill={lead ? inks.accent : inks.faint} />
            <text x={left + x(d.value) + 6} y={y} dy="0.35em" fill={inks.text} fontWeight={lead ? 700 : 400}
              style={{ fontVariantNumeric: 'tabular-nums' }}>
              {dollars(d.value)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// Twelve monthly columns: the chosen month in the accent, a dashed line at the average, each value over its column.
function MonthBars({ rows, marked, average, width }: { rows: { month: string; value: number }[]; marked: string; average: number; width: number }) {
  const height = 210;
  const margin = { top: 22, right: 96, bottom: 24, left: 4 };
  const x = d3.scaleBand().domain(rows.map((d) => d.month)).range([margin.left, width - margin.right]).padding(0.28);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (d) => d.value) || 1]).range([height - margin.bottom, margin.top]);
  return (
    <svg width={width} height={height} fontSize={12} role="img">
      <line x1={margin.left} x2={width - margin.right} y1={y(0)} y2={y(0)} stroke={inks.rule} />
      <line x1={margin.left} x2={width - margin.right + 6} y1={y(average)} y2={y(average)} stroke={inks.muted} strokeDasharray="4 3" />
      {rows.map((d) => {
        const on = d.month === marked;
        const cx = x(d.month)! + x.bandwidth() / 2;
        return (
          <g key={d.month}>
            <title>{`${monthName(d.month)}: ${dollars(d.value)}`}</title>
            <rect x={x(d.month)} y={y(d.value)} width={x.bandwidth()} height={Math.max(0, y(0) - y(d.value))} rx={2}
              fill={on ? inks.accent : inks.faint} />
            <text x={cx} y={y(d.value) - 6} textAnchor="middle" fill={on ? inks.text : inks.muted} fontWeight={on ? 700 : 400}
              stroke={inks.surface} strokeWidth={4} paintOrder="stroke">
              {dollars(d.value)}
            </text>
            <text x={cx} y={height - 6} textAnchor="middle" fill={on ? inks.text : inks.muted} fontWeight={on ? 700 : 400}>
              {monthName(d.month).slice(0, 3)}
            </text>
          </g>
        );
      })}
      <text x={width - margin.right + 10} y={y(average)} dy="0.35em" fill={inks.muted}>{`Average ${dollars(average)}`}</text>
    </svg>
  );
}

const df = (props: Record<string, unknown>, width: number, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={width} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

// Options Flint has that move it toward the d3 version: the value axis turned off on its encoding
// (`axis: false`; the bars print their values, which carry the $), and the names in the page's ink.
const bestTheme = (theme: Record<string, unknown>) => ({
  ...theme,
  type: { ...(theme.type as object), axisLabel: { ...((theme.type as { axisLabel?: object } | undefined)?.axisLabel ?? {}), color: inks.text } },
});
const noAxis = (props: Record<string, unknown>, channel: 'x' | 'y') => {
  const encodings = props.encodings as Record<string, unknown>;
  const given = encodings[channel];
  return {
    ...props,
    theme: bestTheme(props.theme as Record<string, unknown>),
    encodings: { ...encodings, [channel]: { ...(typeof given === 'string' ? { field: given } : given as object), axis: false } },
  };
};

const flint = data.flint as Record<string, Record<string, unknown>>;
const months = data.months as { rows: { month: string; value: number }[]; marked: string; average: number };

export const app: AppDef = {
  id: 'storms',
  title: 'Monitoring dashboard · storms',
  summary: 'December 2007, ranked by damage: the top 10 states and event types with the leader in the accent and values at the bar ends, and the twelve months with the picked month marked and the average drawn.',
  inks,
  cases: [
    {
      id: 'states',
      title: "Oklahoma had 64% of December's damage",
      width: HALF,
      d3: <RankBars rows={data.states as RankRow[]} width={HALF} />,
      flint: df(flint.states, HALF),
      flintBest: df(noAxis(flint.states, 'x'), HALF),
      flintBestNote: 'The d3 page draws no ruler: `axis: false` on the x encoding turns it off for this chart. `type.axisLabel.color` sets the names in the page ink.',
      gaps: [
        { kind: 'knob', area: 'text-size', text: 'Row names are drawn in the muted axis ink; the d3 names are the page text colour, so the ranking reads as content. `type.axisLabel.color` sets them.' },
        { kind: 'missing', area: 'emphasis', text: "The leader's value in bold: Flint colours the leader's bar but has no per-mark weight (or ink) for its value label." },
        { kind: 'knob', area: 'axes', text: 'Flint draws a value ruler (0 · $500M · $1B, 12.5 px) under bars that each print their value; d3 draws none. `axis: false` on the x encoding drops it (flintBest).' },
        { kind: 'default', area: 'layout', text: 'The leading bar is 211 px long against d3\'s 292: Flint draws this ranking 395 px wide, centred in its 440 px card (the event ranking fills 440), and its scale runs on to $1B, so about 50 px stays empty past "$826M" even with the axis off. d3 ends its scale at the leader and keeps 64 px for the label.' },
      ],
    },
    {
      id: 'events',
      title: "Ice storm caused 78% of December's damage",
      width: HALF,
      d3: <RankBars rows={data.events as RankRow[]} width={HALF} />,
      flint: df(flint.events, HALF),
      flintBest: df(noAxis(flint.events, 'x'), HALF),
      flintBestNote: 'As the state ranking.',
      gaps: [
        { kind: 'knob', area: 'text-size', text: 'The names in the muted axis ink, as in the state ranking.' },
        { kind: 'missing', area: 'emphasis', text: "The leader's value in bold, as in the state ranking." },
        { kind: 'knob', area: 'axes', text: 'The value ruler (0 · $500M · $1B) that d3 does not draw, as in the state ranking; `axis: false` drops it.' },
      ],
    },
    {
      id: 'months',
      title: "December was 2007's 4th-costliest month: $1.3B",
      width: FULL,
      d3: <MonthBars rows={months.rows} marked={months.marked} average={months.average} width={FULL} />,
      flint: df(flint.months, FULL),
      flintBest: df(noAxis(flint.months, 'y'), FULL, {
        updates: [{ id: 'average', ops: [{ op: 'annotate-reference', name: 'average', value: { y: months.average, text: `Average ${dollars(months.average)}` } }] }],
      }),
      flintBestNote: 'Adds the average with `annotate-reference` (a dashed line, its label in a gutter past the plot), and turns the value axis off (`axis: false`) as the rankings do. The rankings\' `type.axisLabel.color` comes along and darkens all twelve month names, which d3 keeps muted (only December in the text ink): here it moves away from d3.',
      gaps: [
        { kind: 'knob', area: 'axes', text: 'Flint draws a value ruler (0 · $1B · $2B, 15 px) though every column prints its value; d3 draws none. `axis: false` on the y encoding drops it (flintBest).' },
        { kind: 'knob', area: 'annotations', text: 'The hand-tuned Flint has no average; d3 draws a dashed line with "Average $1B" past the plot\'s end. `annotate-reference` draws the same (flintBest), its caption 13 px in grey.' },
        { kind: 'missing', area: 'emphasis', text: "The picked month's value label and its month name in bold, every other label in the muted ink: Flint colours the picked column but cannot restyle that mark's value label or its category tick." },
        { kind: 'knob', area: 'text-size', text: 'Value labels and month names are 15 px, all twelve values in full ink; d3 draws 12 px and mutes all but the picked month. The theme states 12.5 px, but Flint scales stated sizes by plot width over `layout.targetWidth` (300 by default, at most ×1.2), so at 920 px they grow to 15. `layout.targetWidth: 800` brings them to 13 px (tried); the muting has no option (see above).' },
      ],
    },
  ],
};

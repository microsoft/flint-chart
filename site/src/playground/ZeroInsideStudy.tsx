/**
 * Zero inside the plot. Two questions that are easy to mix up:
 *
 * - Domain: must the axis stretch to include zero? That is the type's `zeroBaseline` (meaningful: a
 *   missing zero distorts lengths; arbitrary: no need to stretch for it). Not studied here.
 * - Display: once zero *is* on screen, how is it drawn? Where zero matters, it is the base: highlighted.
 *   Where it is arbitrary and merely happens to be in range, there are three strategies — an L frame at
 *   the floor, a highlight at zero, or no highlight — and this study draws them side by side. (When zero
 *   is the floor, the L and the highlight are the same line.)
 *
 * Each drawing is read from Vega's scenegraph: which lines sit at zero and at the floor, and how strongly
 * they are inked against the grid.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { expressionInterpreter } from 'vega-interpreter';
import { color as d3color } from 'd3';
import { getRegistryEntry, type ZeroBaseline } from '../../../packages/flint-js/src/core/type-registry';
import { canvasOrigin, linesIn, THEMES, type Floor, type Line } from './FloorLinesStudy';
import { STYLE_GUIDE_THEMES } from './new-theme-test/themes';

interface ZeroChart {
  id: string;
  label: string;
  floor: Floor;
  /** The value field, whose semantic type says what its zero is. */
  value: string;
  /** Marks that stand on zero (bars, areas): their lengths are measured from it, whatever the type says. */
  stands: boolean;
  input: Omit<ChartAssemblyInput, 'theme_spec'>;
}

const QUARTERS = ["Q1 '23", "Q2 '23", "Q3 '23", "Q4 '23", "Q1 '24", "Q2 '24", "Q3 '24", "Q4 '24"];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Charts whose zero matters: the check is that zero is highlighted and the floor stays quiet. */
const MATTERS: ZeroChart[] = [
  {
    id: 'profit', label: 'Profit by quarter (columns)', floor: 'bottom', value: 'Profit ($m)', stands: true,
    input: {
      data: { values: QUARTERS.map((Quarter, i) => ({ Quarter, 'Profit ($m)': [12, 8, -5, -14, -3, 6, 15, 21][i] })) },
      semantic_types: { Quarter: 'Category', 'Profit ($m)': 'Profit' },
      chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Quarter', y: 'Profit ($m)' }, title: 'Quarterly profit, $m' },
    },
  },
  {
    id: 'sentiment', label: 'Net sentiment by topic (bars)', floor: 'left', value: 'Net sentiment', stands: true,
    input: {
      data: { values: ['Price', 'Delivery', 'Support', 'Quality', 'App', 'Returns'].map((Topic, i) => ({ Topic, 'Net sentiment': [-32, -18, -6, 14, 27, 41][i] })) },
      semantic_types: { Topic: 'Category', 'Net sentiment': 'Sentiment' },
      chart_spec: { chartType: 'Bar Chart', encodings: { y: 'Topic', x: 'Net sentiment' }, title: 'Net sentiment by topic' },
    },
  },
  {
    id: 'growth', label: 'GDP growth (line)', floor: 'bottom', value: 'Growth', stands: false,
    input: {
      data: { values: [3.5, 2.8, 2.0, 0.1, -2.6, 2.7, 1.6, 2.3, 2.1, 2.5, 2.9, 1.8, 2.5, 3.0, 2.5, -2.2, 6.1, 2.5, 2.9].map((g, i) => ({ Year: 2005 + i, Growth: g / 100 })) },
      semantic_types: { Year: 'Year', Growth: 'PercentageChange' },
      chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'Growth' }, title: 'US real GDP growth, year on year' },
    },
  },
  {
    id: 'returns', label: 'Return vs earnings growth (scatter)', floor: 'bottom', value: 'Earnings growth', stands: false,
    input: {
      data: { values: Array.from({ length: 28 }, (_, i) => ({ id: `s${i}`, Return: ((i * 37) % 80 - 30) / 100, 'Earnings growth': ((i * 53) % 60 - 20) / 100 })) },
      semantic_types: { id: 'Category', Return: 'PercentageChange', 'Earnings growth': 'PercentageChange' },
      chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'Return', y: 'Earnings growth', detail: 'id' }, title: 'One-year return vs earnings growth' },
    },
  },
];

/** Charts whose zero is arbitrary but in range: which way to draw it is the open question. */
const ARBITRARY: ZeroChart[] = [
  {
    id: 'temperature', label: 'Monthly temperature, zero low in the plot (line)', floor: 'bottom', value: 'Mean (°C)', stands: false,
    input: {
      data: { values: MONTHS.map((Month, i) => ({ Month, 'Mean (°C)': [-6.2, -5.9, -0.7, 6.7, 13.0, 16.9, 19.2, 17.0, 11.3, 5.6, -0.5, -4.4][i] })) },
      semantic_types: { Month: 'Month', 'Mean (°C)': 'Temperature' },
      chart_spec: { chartType: 'Line Chart', encodings: { x: 'Month', y: 'Mean (°C)' }, title: 'Moscow, mean temperature by month, °C' },
    },
  },
  {
    id: 'temperature-floor', label: 'Monthly night low, zero just above the floor (line)', floor: 'bottom', value: 'Low (°C)', stands: false,
    input: {
      data: { values: MONTHS.map((Month, i) => ({ Month, 'Low (°C)': [-1.5, -1.2, 1.3, 4.2, 8.7, 12.0, 14.2, 13.9, 10.4, 6.6, 2.6, -0.4][i] })) },
      semantic_types: { Month: 'Month', 'Low (°C)': 'Temperature' },
      chart_spec: { chartType: 'Line Chart', encodings: { x: 'Month', y: 'Low (°C)' }, title: 'Berlin, mean night low by month, °C' },
    },
  },
  {
    id: 'temperature-mid', label: 'Winter temperature, zero mid-plot (line)', floor: 'bottom', value: 'Mean (°C)', stands: false,
    input: {
      data: { values: ['Oct', 'Nov', 'Dec', 'Jan', 'Feb', 'Mar', 'Apr'].map((Month, i) => ({ Month, 'Mean (°C)': [8.1, 2.4, -3.2, -7.5, -6.8, -1.0, 6.9][i] })) },
      semantic_types: { Month: 'Month', 'Mean (°C)': 'Temperature' },
      chart_spec: { chartType: 'Line Chart', encodings: { x: 'Month', y: 'Mean (°C)' }, title: 'Minneapolis, winter mean by month, °C' },
    },
  },
  {
    id: 'heating', label: 'Heating demand vs low °C (scatter)', floor: 'left', value: 'Daily low (°C)', stands: false,
    input: {
      data: { values: Array.from({ length: 28 }, (_, i) => { const t = -12 + ((i * 29) % 27); return { id: `d${i}`, 'Daily low (°C)': t, 'Demand (GWh)': Math.round(62 - 2.4 * t + ((i * 13) % 9)) }; }) },
      semantic_types: { id: 'Category', 'Daily low (°C)': 'Temperature', 'Demand (GWh)': 'Quantity' },
      chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'Daily low (°C)', y: 'Demand (GWh)', detail: 'id' }, title: 'Gas demand by daily low' },
    },
  },
];

const ROWS = [...THEMES, { id: 'apple', label: 'Apple', note: 'zero a quiet step past a hairline grid', theme: 'apple' }];

const styleGuide = (id: string) => STYLE_GUIDE_THEMES.find((t) => t.id === id)?.theme;

/** Part 2 adds houses whose guides pick each strategy, so every strategy has a house that asks for it. */
const ARBITRARY_ROWS = [
  ...ROWS,
  { id: 'ons', label: 'ONS', note: 'emphasised zero gridline, no axis lines', theme: styleGuide('ons') },
  { id: 'urban-institute', label: 'Urban Institute', note: 'black x-axis line, no y-axis line', theme: styleGuide('urban-institute') },
  { id: 'visa', label: 'Visa', note: 'bars: baseline at zero; lines: thin grey L', theme: styleGuide('visa') },
  { id: 'shopify-polaris', label: 'Shopify Polaris', note: 'no axis lines; zero just a gridline', theme: styleGuide('shopify-polaris') },
];

type Evidence = 'documented' | 'observed' | 'theme code' | 'inferred';

/**
 * What a house's ThemeSpec states, and the strategy Flint reads off it for an arbitrary in-range zero:
 * a stated zero line (`grid.zero`) highlights it; failing that, `floating` (stated, or inferred: a ruled
 * value axis keeps its lines, a gridded one omits them) gives the L frame or nothing.
 */
const WORDS: Record<string, { states: string; derived: Strategy }> = {
  who: { states: '`grid.zero: emphasised`', derived: 'highlight' },
  elastic: { states: 'no zero line; value axis ruled (hairline), so `floating` keep', derived: 'frame' },
  'sprout-social': { states: '`grid.zero: emphasised`', derived: 'highlight' },
  datawrapper: { states: '`grid.zero: #181818` (was only `baseline`)', derived: 'highlight' },
  economist: { states: '`grid.zero: full`', derived: 'highlight' },
  bbc: { states: '`grid.zero: emphasised`', derived: 'highlight' },
  powerbi: { states: 'no zero line; value axis gridded, so `floating` omit', derived: 'plain' },
  morningstar: { states: 'no zero line; value axis gridded, so `floating` omit', derived: 'plain' },
  apple: { states: '`grid.zero: quiet`', derived: 'highlight' },
  ons: { states: '`grid.zero` 1.5px', derived: 'highlight' },
  'urban-institute': { states: 'no zero line; `floating: keep` (x-axis line stays at the floor)', derived: 'frame' },
  visa: { states: 'no zero line; value axis gridded, so `floating` omit', derived: 'plain' },
  'shopify-polaris': { states: 'no zero line; value axis gridded, so `floating` omit', derived: 'plain' },
};

/** What each house's guide or published charts do with a zero that is in range but not the floor. */
const GUIDE: Record<string, { strategy?: Strategy; evidence: Evidence | 'not found'; says: string; source?: string }> = {
  who: { strategy: 'highlight', evidence: 'documented', says: '“Default gridlines are dotted, the zero baseline has a heavy, solid line style.”' },
  elastic: { strategy: 'frame', evidence: 'theme code', says: 'Elastic charts draw both axis lines as hairlines and no special zero line: zero stays a gridline, the L stays at the floor.' },
  'sprout-social': { strategy: 'highlight', evidence: 'theme code', says: 'Seeds: gridlines and axis line #DEE1E1, a darker #6E797A zero line (`.y-axis-zero-line`).' },
  datawrapper: {
    strategy: 'highlight', evidence: 'observed',
    says: 'Its own examples: the Berlin weekly °C range (an arbitrary zero, mid-plot) draws 0 in #181818 and the floor (−15) as an #e7e7e7 gridline; a line from 20 draws no dark line at all. The dark line lives at zero, never at a non-zero floor.',
    source: 'https://www.datawrapper.de/docs/examples-of-datawrapper-column-charts',
  },
  economist: { strategy: 'highlight', evidence: 'documented', says: '“Use black for zero baseline only”; its +/− bars and scatters mark zero with a red line.' },
  bbc: { strategy: 'highlight', evidence: 'documented', says: 'bbplot: axis lines blank, then “add a vertical or horizontal baseline … `geom_hline(yintercept = 0, size = 1, colour = "#333333")`”, on line charts too.', source: 'https://bbc.github.io/rcookbook/' },
  powerbi: { evidence: 'not found', says: 'No documented zero-line default found.' },
  morningstar: { evidence: 'not found', says: 'The guide speaks to the domain only: lines “don’t always need to include a zero baseline”.' },
  apple: { evidence: 'not found', says: 'Swift Charts default not verified.' },
  ons: {
    strategy: 'highlight', evidence: 'documented',
    says: '“The line at the zero point on your axis should have more emphasis than standard gridlines.” “If your axis does not start at zero, it should not have any emphasis on the gridline at the start of the axis.” Indexed data emphasise the 100 line.',
    source: 'https://service-manual.ons.gov.uk/data-visualisation/guidance/axes-and-gridlines',
  },
  'urban-institute': { strategy: 'frame', evidence: 'theme code', says: '`theme_urbn_print` draws the x-axis line and ticks, no y-axis line, light y gridlines; no zero-line rule in the guide.', source: 'https://github.com/UrbanInstitute/urbnthemes' },
  visa: { strategy: 'frame', evidence: 'theme code', says: 'Bar charts hide the axis paths and draw a solid baseline at zero; line charts show thin grey left and bottom axis lines.' },
  'shopify-polaris': { strategy: 'plain', evidence: 'theme code', says: 'Polaris Viz: no separate axis lines; the zero line is just a gridline.' },
};

/** Whether zero is a place the reader measures from: marks standing on it, or a measure whose zero is real. */
function zeroMatters(chart: ZeroChart): { matters: boolean; type: string; zeroBaseline: ZeroBaseline; why: string } {
  const type = String(chart.input.semantic_types?.[chart.value] ?? '');
  const zeroBaseline = getRegistryEntry(type).zeroBaseline;
  if (chart.stands) return { matters: true, type, zeroBaseline, why: 'the bars stand on it' };
  if (zeroBaseline === 'meaningful') return { matters: true, type, zeroBaseline, why: `${type}'s zero is real` };
  if (zeroBaseline === 'contextual') return { matters: true, type, zeroBaseline, why: `${type} changes sign at zero` };
  return { matters: false, type, zeroBaseline, why: `${type}'s zero is an arbitrary point on the scale` };
}

// ── Reading the drawing ────────────────────────────────────────────────────

function luminance(c: string): number | undefined {
  const rgb = d3color(c)?.rgb();
  if (!rgb) return undefined;
  const lin = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

function mix(stroke: string, ground: string, opacity: number): string {
  const a = d3color(stroke)?.rgb();
  const b = d3color(ground)?.rgb();
  if (!a || !b) return stroke;
  const k = Math.max(0, Math.min(1, opacity * (a.opacity ?? 1)));
  return `rgb(${a.r * k + b.r * (1 - k)},${a.g * k + b.g * (1 - k)},${a.b * k + b.b * (1 - k)})`;
}

/** How strongly a line reads against the ground: its contrast past none, times its width, halved where dashed. */
function weightOf(line: Line, ground: string): number {
  const l1 = luminance(mix(line.stroke, ground, line.opacity));
  const l2 = luminance(ground);
  if (l1 === undefined || l2 === undefined) return 0;
  const contrast = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  return (contrast - 1) * line.width * (line.dash ? 0.5 : 1);
}

type Reads = 'strong' | 'grid' | 'none';
interface Place { at?: number; lines: Line[]; top?: Line; weight: number; reads: Reads }
interface Reading { svg: string; zero: Place; floor: Place; corner?: Line; cornerReads: boolean; grid: number }

interface Box { x: number; y: number; w: number; h: number }

/** The value axis's zero and the plot box it sits in, from its gridline, tick or label at 0, or from two labels. */
function findZero(view: View, floor: Floor): { at?: number; box?: Box; corner?: Line } {
  const [ox, oy] = canvasOrigin(view);
  let box: Box | undefined;
  let grid: number | undefined;
  let tick: number | undefined;
  const labels: { value: number; at: number }[] = [];
  const edges = new Map<string, number>();
  let corner: Line | undefined;
  const visit = (item: any, px: number, py: number, parent?: Box) => {
    const x = px + (item.x ?? 0);
    const y = py + (item.y ?? 0);
    const role: string = item.mark?.role ?? '';
    const group = item.mark?.marktype === 'group';
    const own = group && item.width > 0 && item.height > 0 && !/legend|title/.test(role) ? { x, y, w: item.width, h: item.height } : undefined;
    const here = own ?? parent;
    if (role.startsWith('axis-') && here) {
      const alongX = item.x2 != null && (item.y2 == null || Math.abs(item.y2 - (item.y ?? 0)) < 0.01);
      const alongY = item.y2 != null && (item.x2 == null || Math.abs(item.x2 - (item.x ?? 0)) < 0.01);
      const across = floor === 'bottom' ? alongX : alongY;
      const value = item.datum?.value;
      if ((role === 'axis-grid' || role === 'axis-tick') && across && typeof value === 'number') {
        box ??= here;
        if (value === 0) { if (role === 'axis-grid') grid ??= floor === 'bottom' ? y : x; else tick ??= floor === 'bottom' ? y : x; }
      }
      if (role === 'axis-label' && typeof value === 'number') {
        // The value axis's labels sit beside the plot: left or right of it for a vertical axis, below or above for a horizontal one.
        // (and not the other axis's labels, which sit beside the plot the other way)
        const beside = floor === 'bottom'
          ? (x < here.x - 0.01 || x > here.x + here.w + 0.01) && y >= here.y - 0.01 && y < here.y + here.h
          : (y > here.y + here.h - 0.01 || y < here.y + 0.01) && x >= here.x - 0.01 && x <= here.x + here.w + 0.01;
        if (beside) { box ??= here; labels.push({ value, at: floor === 'bottom' ? y : x }); }
      }
      // The value axis's own line, running along it: with a line along the floor, an L.
      if (role === 'axis-domain' && (floor === 'bottom' ? alongY : alongX)) {
        const len = floor === 'bottom' ? Math.abs((item.y2 ?? 0) - (item.y ?? 0)) : Math.abs((item.x2 ?? 0) - (item.x ?? 0));
        const shown = (item.opacity ?? 1) > 0 && (item.strokeOpacity ?? 1) > 0 && item.stroke && item.stroke !== 'transparent';
        if (len > 30 && shown) {
          corner = { at: floor === 'bottom' ? x : y, from: 0, to: len, role: 'axis domain', stroke: item.stroke, width: item.strokeWidth ?? 1, opacity: (item.opacity ?? 1) * (item.strokeOpacity ?? 1), dash: Boolean(item.strokeDash?.length), zero: false };
        }
      }
    }
    // Bars stand on zero: the edge most of them share (for a chart that labels its bars and draws no value axis).
    if (item.mark?.marktype === 'rect' && role === 'mark' && item.width > 0 && item.height > 0) {
      for (const edge of floor === 'bottom' ? [y, y + item.height] : [x, x + item.width]) {
        const key = (Math.round(edge * 2) / 2).toFixed(1);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    for (const child of item.items ?? []) visit(child, group ? x : px, group ? y : py, here);
  };
  visit((view.scenegraph() as any).root, ox, oy);
  const shared = [...edges.entries()].sort((a, b) => b[1] - a[1])[0];
  let at = grid ?? tick ?? labels.find((l) => l.value === 0)?.at ?? (shared && shared[1] >= 3 ? Number(shared[0]) : undefined);
  if (at === undefined && labels.length >= 2) {
    const [a, b] = [labels[0], labels[labels.length - 1]];
    if (a.value !== b.value) at = a.at + ((0 - a.value) * (b.at - a.at)) / (b.value - a.value);
  }
  return { at, box, corner };
}

/** How an arbitrary zero that happens to be in range is drawn. */
type Strategy = 'frame' | 'highlight' | 'plain';

const STRATEGIES: { id: Strategy; label: string; note: string }[] = [
  { id: 'frame', label: 'L frame', note: 'zero an ordinary gridline; the floor and the value axis drawn as the frame' },
  { id: 'highlight', label: 'Zero highlighted', note: 'zero a step stronger than the grid; the floor an ordinary gridline' },
  { id: 'plain', label: 'No highlight', note: 'zero and the floor both ordinary gridlines' },
];

/**
 * Which strategy a drawing reads as: zero stronger than the grid is a highlight; otherwise an axis line
 * along the floor (or the value axis's own line) that reads is a frame; otherwise nothing.
 */
function classify(r: Reading): Strategy {
  if (r.zero.reads === 'strong') return 'highlight';
  if ((r.floor.top?.role === 'axis domain' && r.floor.reads !== 'none') || (r.cornerReads && r.floor.reads !== 'none')) return 'frame';
  return 'plain';
}

/** What Flint draws today, read off its own drawing, once per house and chart. */
const today = new Map<string, Promise<Strategy>>();
function flintToday(key: string, input: ChartAssemblyInput, floor: Floor): Promise<Strategy> {
  if (!today.has(key)) today.set(key, read(input, floor).then(classify));
  return today.get(key)!;
}

/**
 * Redraw Flint's spec under a strategy. Flint's own drawing is the highlight; the others take its rule at
 * zero away (and give the gridline it covered back), and the frame draws both axis lines in that rule's ink.
 */
function restyle(spec: any, channel: 'x' | 'y', strategy: Strategy): any {
  if (strategy === 'highlight') return spec;
  let ink: { color: string; width: number } | undefined;
  const strip = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node.layer)) {
      node.layer = node.layer.filter((l: any) => {
        const type = typeof l.mark === 'string' ? l.mark : l.mark?.type;
        const zero = type === 'rule' && l.encoding?.[channel]?.datum === 0;
        if (zero) ink ??= { color: l.mark?.color, width: l.mark?.strokeWidth ?? 1 };
        return !zero;
      });
    }
    if (strategy === 'frame') {
      for (const ch of ['x', 'y']) if (node.encoding?.[ch]?.axis && node.encoding[ch].axis.domain === false) delete node.encoding[ch].axis.domain;
    }
    for (const key of ['layer', 'vconcat', 'hconcat', 'concat']) (node[key] ?? []).forEach(strip);
    if (node.spec) strip(node.spec);
  };
  strip(spec);
  // The gridline and tick at zero gave way to the rule: give them back.
  const cfg = spec.config?.[channel === 'x' ? 'axisX' : 'axisY'];
  for (const key of ['gridOpacity', 'tickOpacity', 'tickColor', 'tickWidth', 'tickDash']) {
    const v = cfg?.[key];
    if (v && typeof v === 'object' && !Array.isArray(v) && 'condition' in v) {
      if (v.value === undefined) delete cfg[key]; else cfg[key] = v.value;
    }
  }
  if (strategy === 'frame') {
    const color = ink?.color ?? spec.config?.axis?.domainColor ?? '#333333';
    const width = Math.min(ink?.width ?? 1, 1);
    spec.config ??= {};
    for (const key of ['axisX', 'axisY']) spec.config[key] = { ...(spec.config[key] ?? {}), domain: true, domainColor: color, domainWidth: width, domainOpacity: 1, domainDash: [] };
  }
  return spec;
}

/**
 * Draw a chart as Flint does (no strategy), or under one strategy. The strategies start from the drawing
 * Flint gives a zero that matters — the field read as a plain Quantity, whose zero is a base — and the
 * frame and no-highlight take its rule at zero away.
 */
async function read(input: ChartAssemblyInput, floor: Floor, strategy?: Strategy, value?: string): Promise<Reading> {
  const source = strategy && value ? { ...input, semantic_types: { ...input.semantic_types, [value]: 'Quantity' } } : input;
  const assembled = JSON.parse(JSON.stringify(assembleVegaLite(source), (key, v) => (key.startsWith('_') ? undefined : v)));
  const spec = strategy ? restyle(assembled, floor === 'bottom' ? 'y' : 'x', strategy) : assembled;
  const view = new View(parse(compile(spec).spec, undefined, { ast: true }), { renderer: 'none', expr: expressionInterpreter });
  await view.runAsync();
  const svg = await view.toSVG();
  const ground = (view.background() as string | undefined) ?? '#ffffff';
  const lines = linesIn(view, floor);
  const { at: zeroAt, box, corner } = findZero(view, floor);
  view.finalize();
  const floorAt = box ? (floor === 'bottom' ? box.y + box.h : box.x) : undefined;
  const near = (at: number | undefined) => (at === undefined ? [] : lines.filter((l) => Math.abs(l.at - at) <= 1.5));
  const atZero = near(zeroAt);
  const atFloor = near(floorAt);
  // The grid the two are judged against: its gridlines away from both places.
  const grid = Math.max(0, ...lines.filter((l) => l.role === 'axis grid' && !atZero.includes(l) && !atFloor.includes(l)).map((l) => weightOf(l, ground)));
  const place = (at: number | undefined, here: Line[]): Place => {
    const ranked = here.map((l) => ({ l, w: weightOf(l, ground) })).sort((a, b) => b.w - a.w);
    const top = ranked[0];
    const weight = top?.w ?? 0;
    const reads: Reads = weight < 0.05 ? 'none' : weight > grid * 1.25 + 0.05 ? 'strong' : 'grid';
    return { at, lines: here, top: top?.l, weight, reads };
  };
  return { svg, zero: place(zeroAt, atZero), floor: place(floorAt, atFloor), corner, cornerReads: !!corner && weightOf(corner, ground) >= 0.05, grid };
}

/** For a zero that matters: highlighted, with nothing at the floor competing for the role of base. */
function verdict(r: Reading): { tone: 'ok' | 'warn'; text: string } {
  if (r.zero.reads !== 'strong') return { tone: 'warn', text: 'zero matters but reads as an ordinary line' };
  if (r.floor.reads === 'strong' && r.floor.weight >= r.zero.weight * 0.8) return { tone: 'warn', text: 'two bases: the floor is drawn as strongly as zero' };
  if (r.cornerReads && r.floor.reads !== 'none') return { tone: 'warn', text: 'zero is the base, yet the plot keeps an L frame at the floor' };
  return { tone: 'ok', text: 'zero is the base; the floor stays quiet' };
}

// ── Page ───────────────────────────────────────────────────────────────────

function PlaceRow({ name, place, axis }: { name: string; place: Place; axis: string }) {
  const l = place.top;
  return (
    <li>
      <span className="zero-place">{name}</span>
      {l ? (
        <>
          <span className="floor-swatch" style={{ background: l.stroke, opacity: l.opacity }} />
          {l.role} · {l.width}px{l.dash ? ' dashed' : ''} · {l.stroke}
          {place.lines.length > 1 ? ` (+${place.lines.length - 1})` : ''}
        </>
      ) : 'nothing drawn'}
      <span className={`zero-reads zero-reads-${place.reads}`}>{place.reads === 'strong' ? 'stronger than grid' : place.reads === 'grid' ? 'as the grid' : 'none'}</span>
      {place.at !== undefined && <span className="floor-muted"> · {axis} {place.at.toFixed(1)}</span>}
    </li>
  );
}

/** One drawing: a chart whose zero matters (judged), or an arbitrary-zero chart under one strategy (read only). */
function Cell({ chart, theme, strategy }: { chart: ZeroChart; theme: (typeof ARBITRARY_ROWS)[number]; strategy?: Strategy }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [result, setResult] = useState<Reading | { error: string }>();
  const [drawsToday, setDrawsToday] = useState<Strategy>();
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); observer.disconnect(); } }, { rootMargin: '300px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const input = useMemo(() => ({
    ...chart.input,
    chart_spec: { ...chart.input.chart_spec, baseSize: { width: 300, height: 200 } },
    theme_spec: theme.theme as any,
    options: { addTooltips: false },
  }) as ChartAssemblyInput, [chart, theme]);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    read(input, chart.floor, strategy, chart.value).then((r) => { if (live) setResult(r); }, (e) => { if (live) setResult({ error: String(e?.message ?? e) }); });
    if (strategy) flintToday(`${theme.id}/${chart.id}`, input, chart.floor).then((t) => { if (live) setDrawsToday(t); }, () => {});
    return () => { live = false; };
  }, [visible, input, chart.floor, chart.value, chart.id, theme.id, strategy]);
  const reading = result && 'svg' in result ? result : undefined;
  const v = reading && !strategy ? verdict(reading) : undefined;
  const axis = chart.floor === 'bottom' ? 'y' : 'x';
  return (
    <div
      ref={host}
      className={`floor-cell${strategy && drawsToday === strategy ? ' zero-current' : ''}${strategy && GUIDE[theme.id]?.strategy === strategy ? ' zero-guided' : ''}`}
      data-zero-cell={`${theme.id}/${chart.id}${strategy ? `/${strategy}` : ''}`}
    >
      {strategy && (GUIDE[theme.id]?.strategy === strategy || drawsToday === strategy) && (
        <p className="zero-guided-tag">
          {[GUIDE[theme.id]?.strategy === strategy ? 'the house\u2019s guide' : '', drawsToday === strategy ? 'Flint today' : ''].filter(Boolean).join(' · ')}
        </p>
      )}
      {!result && <p className="floor-muted">…</p>}
      {result && 'error' in result && <p className="floor-muted">Failed: {result.error}</p>}
      {reading && (
        <>
          <div className="floor-chart" dangerouslySetInnerHTML={{ __html: reading.svg }} />
          {v && <p className={`floor-verdict floor-${v.tone}`}>{v.text}</p>}
          <ul className="floor-lines">
            <PlaceRow name="at 0" place={reading.zero} axis={axis} />
            <PlaceRow name="floor" place={reading.floor} axis={axis} />
            <li>
              <span className="zero-place">side</span>
              {reading.corner ? (
                <>
                  <span className="floor-swatch" style={{ background: reading.corner.stroke, opacity: reading.corner.opacity }} />
                  value-axis line · {reading.corner.width}px · {reading.corner.stroke}
                  <span className={`zero-reads zero-reads-${reading.cornerReads ? 'grid' : 'none'}`}>{reading.cornerReads ? (reading.floor.reads !== 'none' ? 'an L with the floor' : 'visible') : 'barely visible'}</span>
                </>
              ) : 'no value-axis line'}
            </li>
          </ul>
        </>
      )}
    </div>
  );
}

function ChartHead({ chart }: { chart: ZeroChart }) {
  const z = zeroMatters(chart);
  return (
    <span className={`zero-intent ${z.matters ? 'zero-intent-base' : 'zero-intent-grid'}`}>
      {z.matters ? 'zero matters' : 'zero arbitrary, in range'}: {z.why}
      <code>{z.type} · {z.zeroBaseline}</code>
    </span>
  );
}

/** Tools and guides beyond the rows: how they draw a zero that is in range. */
const TOOLS: { name: string; strategy: string; note: string; evidence: Evidence; source?: string }[] = [
  { name: 'Our World in Data', strategy: 'Zero highlighted', note: '“mark value=0 ticks as solid for non-time columns”: zero solid #999, other gridlines dashed; any chart type.', evidence: 'theme code', source: 'https://github.com/owid/owid-grapher' },
  { name: 'Observable Plot', strategy: 'No highlight (default); highlight as the idiom', note: '“Rules are often used … to mark the y = 0 baseline … in a line chart”: every barY and line example adds `ruleY([0])`.', evidence: 'documented', source: 'https://observablehq.com/plot/marks/rule' },
  { name: 'Vega-Lite', strategy: 'L frame (default); highlight for negative bars', note: 'Default draws the domain line at the plot edge; the negative-bar example hides it and uses a conditional gridColor at 0.', evidence: 'documented', source: 'https://vega.github.io/vega-lite/examples/bar_negative.html' },
  { name: 'Tableau', strategy: 'Zero highlighted', note: 'A dedicated “Zero Lines” format option, on by default (secondary sources).', evidence: 'inferred' },
  { name: 'Chart.js', strategy: 'No highlight (v3+)', note: 'v2 had zeroLine* options; v3 removed them.', evidence: 'documented', source: 'https://www.chartjs.org/docs/latest/migration/v3-migration.html' },
  { name: 'ECharts · Excel', strategy: 'Axis crosses at zero', note: 'The category axis line and ticks sit at zero (`axisLine.onZero: true`); Excel can push labels to the bottom (“Low”).', evidence: 'theme code' },
  { name: 'UK Analysis Function', strategy: '—', note: 'No zero-line rule; gridlines light, “thick or dark gridlines” to avoid.', evidence: 'documented' },
];

function EvidenceTable() {
  return (
    <details className="zero-evidence" open>
      <summary>How houses and tools draw an in-range zero</summary>
      <p className="floor-muted">
        The rows below each say what their guide does (green outline). Beyond them: a documented zero emphasis (ONS, BBC, OWID,
        Economist, WHO) is the common rule, applied by the value 0, not by what zero means — only ONS conditions it, and on where
        the axis starts (and on 100 for indexed data). The L frame comes from tool and theme defaults (Vega-Lite, Urban, Visa&apos;s
        line charts), not from a written rule. Chart type changes where axes must start (bars at zero, lines and scatters may
        crop), not how zero is drawn once it shows — Visa is the exception.
      </p>
      <table>
        <thead><tr><th>Tool or guide</th><th>In-range zero</th><th>What it says or does</th><th>Evidence</th></tr></thead>
        <tbody>
          {TOOLS.map((t) => (
            <tr key={t.name}>
              <td>{t.source ? <a href={t.source} target="_blank" rel="noreferrer">{t.name}</a> : t.name}</td>
              <td>{t.strategy}</td>
              <td>{t.note}</td>
              <td>{t.evidence}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <table>
        <thead><tr><th>House (rows)</th><th>Guide</th><th>What it says or does</th><th>Evidence</th><th>Its words</th><th>Flint reads</th></tr></thead>
        <tbody>
          {ARBITRARY_ROWS.map((row) => {
            const g = GUIDE[row.id];
            return (
              <tr key={row.id}>
                <td>{g?.source ? <a href={g.source} target="_blank" rel="noreferrer">{row.label}</a> : row.label}</td>
                <td>{g?.strategy ? STRATEGIES.find((st) => st.id === g.strategy)!.label : '—'}</td>
                <td>{g?.says ?? '—'}</td>
                <td>{g?.evidence ?? '—'}</td>
                <td>{WORDS[row.id]?.states ?? '—'}</td>
                <td className={g?.strategy ? (g.strategy === WORDS[row.id]?.derived ? 'zero-agree' : 'zero-disagree') : ''}>
                  {WORDS[row.id] ? STRATEGIES.find((st) => st.id === WORDS[row.id].derived)!.label : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>
        <strong>Reading it off the words.</strong> Flint draws an arbitrary zero in range from what a house states: a zero line
        (<code>grid.zero</code>) highlights it; failing that, <code>floating</code> keeps the house&apos;s axis lines at the floor
        (an L frame) or leaves the grid (nothing). That gives 9 of the 10 houses with a known practice, after two word fixes:
        Datawrapper now states its dark line as <code>grid.zero</code> — it is drawn at zero wherever zero is in range, never at
        a non-zero floor, so it was a zero line stated as a <code>baseline</code> — and Urban states <code>floating: keep</code>
        (its x-axis line stays at the panel&apos;s bottom). <strong>Visa</strong> is the miss: its choice depends on the chart type
        (bars: zero; lines: an L), which no word says.
      </p>
    </details>
  );
}

export function ZeroInsideStudy() {
  return (
    <section className="floor-study" id="zero-inside">
      <h2>Zero inside the plot: how is it drawn?</h2>
      <div className="floor-intro">
        <p>Two questions that are easy to mix up:</p>
        <ul>
          <li>
            <strong>Domain</strong> — must the axis stretch to include zero? That is the type&apos;s <code>zeroBaseline</code>:
            <em> meaningful</em> (leaving zero out distorts lengths, above all for bars) or <em>arbitrary</em> (no need to stretch
            for it). Not studied here.
          </li>
          <li>
            <strong>Display</strong> — once zero <em>is</em> on screen, how is it drawn? That is this study.
          </li>
        </ul>
        <ol>
          <li><strong>Zero matters</strong> (the marks stand on it, or the measure changes sign there): it is the base, highlighted.</li>
          <li>
            <strong>Zero is arbitrary but happens to be in range</strong> (°C, an index): three ways to draw it —
            <strong> L frame</strong> (zero an ordinary gridline; the floor and the value axis drawn as the frame),
            <strong> zero highlighted</strong>, or <strong>no highlight</strong>. Where zero is the floor, the L and the highlight are
            the same line, so the question only arises when zero is inside.
          </li>
        </ol>
        <p>
          <strong>The theme decides case 2</strong>, from words it already states. A house that rules zero
          (<code>grid.zero</code>) highlights it (<code>applyZeroRule</code>). Otherwise an arbitrary zero the chart merely crosses
          takes no baseline (<code>applyBaseline</code> reads the field&apos;s zero class); the floor is then the house&apos;s
          <code> floating</code> word — <code>keep</code> leaves its axis lines there (the L frame), <code>omit</code> leaves the
          grid (nothing). Bars and areas stand on zero whatever its class, and keep their base.
        </p>
        <p className="floor-muted">
          Each cell reads the drawing&apos;s scenegraph: the strongest line at zero and at the floor (contrast against the ground ×
          width, halved where dashed, compared with the gridlines elsewhere) and the value axis&apos;s own line. In part 2 the
          three drawings start from the one Flint gives a zero that matters (the field read as a plain Quantity); the L frame
          and no-highlight take its rule at zero away, and the frame draws both axis lines in that rule&apos;s ink, at most 1px.
          “Flint today” marks the one Flint&apos;s own drawing reads as.
        </p>
      </div>

      <h3 className="zero-part">1 · Zero matters: highlighted, the floor quiet</h3>
      <div className="floor-grid" style={{ gridTemplateColumns: `160px repeat(${MATTERS.length}, minmax(220px, 1fr))` }}>
        <div />
        {MATTERS.map((chart) => <div key={chart.id} className="floor-col-head">{chart.label}<ChartHead chart={chart} /></div>)}
        {ROWS.map((theme) => (
          <div key={theme.id} style={{ display: 'contents' }}>
            <div className="floor-row-head"><strong>{theme.label}</strong><span>{theme.note}</span></div>
            {MATTERS.map((chart) => <Cell key={chart.id} chart={chart} theme={theme} />)}
          </div>
        ))}
      </div>

      <h3 className="zero-part" id="zero-arbitrary">2 · Zero arbitrary but in range: L frame, highlight, or nothing?</h3>
      <p className="floor-muted zero-part-note">
        The three strategies side by side, per house. Blue outline: what Flint draws today. Green: what the house&apos;s guide
        or published charts do. Both on one cell: Flint follows the house. What may decide it: whether
        the house draws a frame or axis lines at all; how far zero sits from the floor (just above it, a highlight and a frame read
        as a double line); the marks (a line reads against a base, dots do not); and whether the reader cares about the crossing
        (frost) even though the zero is arbitrary.
      </p>
      <EvidenceTable />
      {ARBITRARY.map((chart) => (
        <div key={chart.id} className="zero-block">
          <div className="zero-block-head"><strong>{chart.label}</strong><ChartHead chart={chart} /></div>
          <div className="floor-grid" style={{ gridTemplateColumns: `160px repeat(${STRATEGIES.length}, minmax(240px, 1fr))` }}>
            <div />
            {STRATEGIES.map((st) => (
              <div key={st.id} className="floor-col-head">
                {st.label}
                <span className="zero-strategy-note">{st.note}</span>
              </div>
            ))}
            {ARBITRARY_ROWS.map((theme) => (
              <div key={theme.id} style={{ display: 'contents' }}>
                <div className="floor-row-head">
                  <strong>{theme.label}</strong><span>{theme.note}</span>
                  <span className="zero-guide-row">guide: {GUIDE[theme.id]?.strategy ? STRATEGIES.find((st) => st.id === GUIDE[theme.id].strategy)!.label : 'not found'}</span>
                </div>
                {STRATEGIES.map((st) => <Cell key={st.id} chart={chart} theme={theme} strategy={st.id} />)}
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

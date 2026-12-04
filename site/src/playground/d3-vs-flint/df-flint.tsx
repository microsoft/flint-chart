import { useMemo } from 'react';
import type { ChartAssemblyInput, ChartUpdate } from 'flint-chart';
import { FlintChart } from 'flint-chart/react';

/**
 * Data Formulator's `FlintChart` app component, as far as these cases use it: the same props, turned
 * into the same Flint input and updates DF builds (data-formulator src/app/reactApp/runtime/chart.tsx,
 * flintChartInput, focusLayers, annotationLayers, hideLayers, selectPreset), so a chart hand-tuned in a
 * DF app draws here as it drew there. Session colours, `filter`, `view` and `link` are left out.
 */

type Row = Record<string, unknown>;
type Encoding = string | ({ field: string; sortBy?: string; aggregate?: string } & Record<string, unknown>);
type FocusPart = { in: unknown[] } | { range: [unknown, unknown] };
type FocusWhere = Record<string, unknown>;
type NoteInks = { strong: string; quiet: string };

export interface DfAnnotation {
  x?: unknown;
  y?: unknown;
  at?: Record<string, unknown>;
  text?: string;
  color?: string;
  dashed?: boolean;
}

export interface DfFlintProps {
  chartType: string;
  data: Row[];
  encodings: Record<string, Encoding | null>;
  semanticTypes?: Record<string, string | Record<string, unknown>>;
  labels?: Record<string, string>;
  title?: string;
  subtitle?: string;
  kicker?: string;
  source?: string;
  height?: number;
  chartProperties?: Record<string, unknown>;
  /** A Flint theme preset id or object, or DF's own `'board'`. */
  theme?: string | Record<string, unknown>;
  select?: boolean | 'range';
  focus?: FocusWhere | null;
  note?: string;
  annotations?: DfAnnotation[];
  hide?: FocusWhere | null;
  interactions?: (string | Record<string, unknown>)[];
  updates?: unknown[];
  /** The card's width in px: DF lays the chart out for its card. */
  width: number;
  /** The card's colour behind the chart. */
  surface?: string;
  /** The inks DF writes notes in: `strong` (inks.text) on marks, `quiet` (inks.muted) for lines and bands. */
  noteInks?: NoteInks;
  /** DF's accent, for the `'board'` theme. */
  accent?: string;
}

const DEFAULT_HEIGHT = 260;
const BOARD_PALETTE = ['#4269d0', '#efb118', '#ff725c', '#6cc5b0', '#3ca951', '#ff8ab7', '#a463f2', '#97bbf5', '#9c6b4e', '#9498a0'];
const BOARD_FONT = "Inter, 'Segoe UI', system-ui, -apple-system, sans-serif";

/** DF's board look (board.tsx, boardChartTheme), light only. */
function boardChartTheme(accent: string): Record<string, unknown> {
  const label = '#59636e';
  const rule = '#d1d9e0';
  return {
    id: 'df-board',
    label: 'Board',
    ink: {
      surface: { source: 'house', canvas: '#ffffff', plot: '#ffffff', panel: '#f6f7f9' },
      text: { primary: '#1f2328', secondary: label, muted: '#8b949e' },
      structure: { grid: '#eaedf0', axis: rule, rule },
      series: { single: accent, categorical: BOARD_PALETTE, accent },
      accent,
    },
    type: {
      headline: { family: BOARD_FONT },
      deck: { family: BOARD_FONT },
      axisLabel: { family: BOARD_FONT, color: label },
      axisTitle: { family: BOARD_FONT, color: label },
      keyLabel: { family: BOARD_FONT, color: label },
      keyTitle: { family: BOARD_FONT, color: label },
      valueLabel: { family: BOARD_FONT },
      annotation: { family: BOARD_FONT },
    },
    structure: {
      axis: { categorical: { line: 'omit', ticks: 'omit', tickLabels: 'sparse' }, measure: { line: 'omit', ticks: 'omit', tickDensity: 'sparse' } },
      grid: { measure: 'quiet', category: 'omit', style: 'solid' },
      frame: 'omit',
      baseline: 'quiet',
    },
    marks: { strokeWeight: 2 },
    legend: { placement: ['top', 'right'], title: 'whenAmbiguous' },
  };
}

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

function mergeSpec(base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(over)) {
    out[key] = isObject(value) && isObject(out[key]) ? mergeSpec(out[key] as Record<string, unknown>, value) : value;
  }
  return out;
}

type ThemeSpec = ChartAssemblyInput['theme_spec'];

function resolveTheme(theme: DfFlintProps['theme'], accent: string): ThemeSpec | undefined {
  if (!theme) return undefined;
  if (theme === 'board') return boardChartTheme(accent) as ThemeSpec;
  if (isObject(theme) && theme.extends === 'board') {
    const { extends: _extends, ...over } = theme;
    return mergeSpec(boardChartTheme(accent), over) as ThemeSpec;
  }
  return theme as ThemeSpec;
}

const fieldOf = (encoding: Encoding | null | undefined) => (typeof encoding === 'string' ? encoding : encoding?.field);
const isNumber = (value: unknown) => typeof value === 'number' && Number.isFinite(value);
const comparable = (value: unknown) => (typeof value === 'number' ? value : value instanceof Date ? value.getTime()
  : typeof value === 'string' && /\d{4}/.test(value) && !Number.isNaN(Date.parse(value)) ? Date.parse(value) : Number(value));
const showNumber = (value: unknown) => (isNumber(value)
  ? (value as number).toLocaleString(undefined, { maximumFractionDigits: Math.abs(value as number) >= 100 ? 0 : 1 }) : String(value));

const isEmptyWhereValue = (value: unknown) => value === '' || value === null || value === undefined
  || (Array.isArray(value) && !value.length)
  || (isObject(value) && Array.isArray(value.in) && !value.in.length)
  || (isObject(value) && Array.isArray(value.range) && value.range[0] == null && value.range[1] == null);

const activeWhere = (where: FocusWhere | null | undefined): FocusWhere =>
  Object.fromEntries(Object.entries(where ?? {}).filter(([, value]) => !isEmptyWhereValue(value)));

const focusPart = (value: unknown): FocusPart => (Array.isArray(value) ? { in: value }
  : isObject(value) && Array.isArray(value.range) ? { range: value.range as [unknown, unknown] }
    : isObject(value) && Array.isArray(value.in) ? { in: value.in as unknown[] }
      : { in: [value] });

const meetsPart = (value: unknown, part: FocusPart) => ('in' in part
  ? part.in.some((item) => String(item) === String(value))
  : (part.range[0] == null || comparable(value) >= comparable(part.range[0]))
    && (part.range[1] == null || comparable(value) <= comparable(part.range[1])));

function selectPreset(chartType: string, encodings: Record<string, Encoding>, select: DfFlintProps['select']): string | undefined {
  if (!select) return undefined;
  const type = chartType.toLowerCase();
  const series = !!(encodings.color || encodings.detail);
  const linear = /line|area|bump|slope|sparkline/.test(type);
  const scatter = /scatter|bubble/.test(type);
  if (select === 'range') return scatter ? 'select' : linear ? 'brush-x' : 'click-highlight';
  if (linear) return series ? 'click-group-focus' : 'click-highlight';
  return 'click-highlight';
}

/** A sort by another channel, as the explicit category order it means (DF's explicitChannelSorts). */
function explicitChannelSorts(encodings: Record<string, Encoding>, rows: Row[]): Record<string, Encoding> {
  const resolved = { ...encodings };
  for (const [channel, encoding] of Object.entries(encodings)) {
    if (typeof encoding !== 'object' || !encoding?.field || !encoding.sortBy || !/^(x|y|color)$/.test(encoding.sortBy)) continue;
    const by = encodings[encoding.sortBy];
    const byField = fieldOf(by);
    if (!byField || byField === encoding.field) continue;
    const op = (typeof by === 'object' && by?.aggregate) || 'sum';
    const groups = new Map<unknown, number[]>();
    for (const row of rows) {
      const key = row[encoding.field];
      const value = Number(row[byField]);
      if (!groups.has(key)) groups.set(key, []);
      if (row[byField] !== null && row[byField] !== undefined && Number.isFinite(value)) groups.get(key)!.push(value);
    }
    const measure = (values: number[]) => {
      if (op === 'count') return values.length;
      if (!values.length) return -Infinity;
      if (op === 'mean' || op === 'average') return values.reduce((a, b) => a + b, 0) / values.length;
      if (op === 'min') return Math.min(...values);
      if (op === 'max') return Math.max(...values);
      return values.reduce((a, b) => a + b, 0);
    };
    const order = [...groups.entries()].map(([key, values]) => [key, measure(values)] as const)
      .sort((a, b) => a[1] - b[1]).map(([key]) => key);
    resolved[channel] = { ...encoding, sortBy: JSON.stringify(order) };
  }
  return resolved;
}

type Op = Record<string, unknown>;

function pointNote(rows: Row[], encodings: Record<string, Encoding>, chartType: string, key: Record<string, unknown>,
  text: string, name: string, color: string | undefined, inks: NoteInks): Op[] {
  const linear = /line|area/i.test(chartType);
  const x = fieldOf(encodings.x);
  const y = fieldOf(encodings.y);
  const series = fieldOf(encodings.color) ?? fieldOf(encodings.detail);
  const row = linear && x && y ? rows.find((item) => Object.entries(key).every(([field, value]) => String(item?.[field]) === String(value))) : undefined;
  const last = row && rows.filter((item) => !series || item[series] === row[series]).every((item) => comparable(item[x!]) <= comparable(row[x!]));
  if (!row || last) {
    return [{ op: 'set-annotation', target: { select: { key } }, value: { text, ...(linear ? { anchor: 'point' } : {}) } }];
  }
  const ink = color ?? inks.strong;
  const at = { x: row[x!], y: row[y!] };
  return [
    { op: 'set-overlay', name: `${name}-point`, value: { mark: 'point', role: 'annotation', data: { values: [at] },
      encodings: { x: { field: 'x' }, y: { field: 'y' } }, style: { fill: ink, pointRadius: 3.5 } } },
    ...(text ? [{ op: 'set-overlay', name: `${name}-text`, value: { mark: 'text', role: 'annotation', data: { values: [{ ...at, text }] },
      encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } }, style: { fill: ink, fontSize: 11, fontWeight: 'bold', dy: -10 } } }] : []),
  ];
}

function focusLayers(where: FocusWhere | null | undefined, rows: Row[], chartType: string, encodings: Record<string, Encoding>,
  note: string | undefined, inks: NoteInks): ChartUpdate[] {
  const carried = Object.entries(activeWhere(where)).filter(([field]) => rows.some((row) => row && field in row));
  if (!carried.length) return [];
  const parts = Object.fromEntries(carried.map(([field, value]) => [field, focusPart(value)]));
  const layers: ChartUpdate[] = [{
    id: 'df-focus',
    ops: [{ op: 'set-style', targets: [{ select: { where: parts } }], value: { state: 'emphasized' } }],
  } as unknown as ChartUpdate];
  const matching = rows.filter((row) => Object.entries(parts).every(([field, part]) => meetsPart(row[field], part)));
  const x = fieldOf(encodings.x);
  const y = fieldOf(encodings.y);
  const color = fieldOf(encodings.color);
  const detail = fieldOf(encodings.detail);
  if (!x || !y || !matching.length) return layers;
  const numericX = rows.every((row) => isNumber(row[x]));
  const numericY = rows.every((row) => isNumber(row[y]));
  const linear = /line|area/i.test(chartType);
  let target: Row | undefined;
  let text: string | undefined;
  if (numericX && numericY && !linear) {
    if (matching.length === 1) {
      target = matching[0];
      text = String(target[detail ?? ''] ?? target[color ?? ''] ?? `${showNumber(target[x])}, ${showNumber(target[y])}`);
    }
  } else if (linear && color) {
    const series = new Set(matching.map((row) => String(row[color])));
    if (series.size === 1) {
      target = matching.reduce((last, row) => (comparable(row[x]) >= comparable(last[x]) ? row : last));
      text = showNumber(target[y]);
    }
  } else if (matching.length === 1) {
    target = matching[0];
    text = showNumber(numericY ? target[y] : target[x]);
  }
  if (!target || text === undefined) return layers;
  if (note) text = note;
  const keyFields = numericX && numericY && !linear
    ? (detail ? [detail] : [x, y])
    : [x, y, color, detail].filter((field): field is string => !!field && !(field === (numericY ? y : x) && !linear) && !(linear && field === y));
  const key = Object.fromEntries(keyFields.map((field) => [field, target![field]]));
  layers.push({ id: 'df-focus-label', ops: pointNote(rows, encodings, chartType, key, text, 'df-focus-label', undefined, inks) } as unknown as ChartUpdate);
  return layers;
}

function axisEnds(rows: Row[], field: string | undefined): [unknown, unknown] | null {
  if (!field) return null;
  const values = rows.map((row) => row?.[field]).filter((value) => value !== undefined && value !== null);
  if (!values.length) return null;
  if (values.every((value) => Number.isFinite(comparable(value)))) {
    return [values.reduce((a, b) => (comparable(b) < comparable(a) ? b : a)), values.reduce((a, b) => (comparable(b) > comparable(a) ? b : a))];
  }
  return [values[0], values[values.length - 1]];
}

const numericAxis = (rows: Row[], field: string | undefined) => !!field
  && rows.some((row) => row?.[field] !== undefined && row?.[field] !== null)
  && rows.every((row) => row?.[field] === undefined || row?.[field] === null || Number.isFinite(comparable(row[field])));

function annotationLayers(annotations: DfAnnotation[] | undefined, rows: Row[], encodings: Record<string, Encoding>,
  chartType: string, inks: NoteInks): ChartUpdate[] {
  if (!annotations?.length) return [];
  const xEnds = axisEnds(rows, fieldOf(encodings.x));
  const yEnds = axisEnds(rows, fieldOf(encodings.y));
  const layers: ChartUpdate[] = [];
  annotations.forEach((annotation, index) => {
    const name = `df-annotation-${index}`;
    const ops: Op[] = [];
    const done = () => { if (ops.length) layers.push({ id: name, ops } as unknown as ChartUpdate); };
    const ink = annotation.color ?? inks.quiet;
    const text = (row: Record<string, unknown>, style: Record<string, unknown>) => (annotation.text ? [{
      op: 'set-overlay', name: `${name}-text`, value: {
        mark: 'text', role: 'annotation', data: { values: [{ ...row, text: annotation.text }] },
        encodings: { x: { field: 'x' }, y: { field: 'y' }, text: { field: 'text' } },
        style: { fill: ink, fontSize: 11, ...style },
      },
    }] : []);
    if (annotation.at) {
      ops.push(...pointNote(rows, encodings, chartType, annotation.at, annotation.text ?? '', name, annotation.color, inks));
      done();
      return;
    }
    const axis = annotation.x !== undefined ? 'x' : annotation.y !== undefined ? 'y' : null;
    if (!axis) return;
    const value = axis === 'x' ? annotation.x : annotation.y;
    const band = Array.isArray(value) && value.length === 2;
    const [from, to] = band ? value as [unknown, unknown] : [value, value];
    const other = axis === 'x' ? yEnds : xEnds;
    ops.push({
      op: 'set-overlay', name, value: band
        ? { mark: 'rect', role: 'annotation', data: { values: [{ [axis]: from, [`${axis}2`]: to }] },
          encodings: { [axis]: { field: axis }, [`${axis}2`]: { field: `${axis}2` } }, style: { fill: ink, fillOpacity: 0.12 } }
        : { mark: 'rule', role: 'annotation', data: { values: [{ [axis]: from }] }, encodings: { [axis]: { field: axis } },
          style: { stroke: ink, strokeWidth: 1, ...(annotation.dashed ? { strokeDash: [4, 3] } : {}) } },
    });
    if (!other) { done(); return; }
    const overBars = axis === 'y' && !numericAxis(rows, fieldOf(encodings.x));
    ops.push(...(axis === 'x'
      ? text({ x: from, y: other[1] }, { textAlign: 'start', dx: 4, dy: 4 })
      : text({ x: other[1], y: band ? to : from }, { textAlign: 'end', dy: band || overBars ? 12 : -4 })));
    done();
  });
  return layers;
}

function hideLayers(hide: FocusWhere | null | undefined, rows: Row[]): ChartUpdate[] {
  const carried = Object.entries(activeWhere(hide)).filter(([field]) => rows.some((row) => row && field in row));
  if (!carried.length) return [];
  const where = Object.fromEntries(carried.map(([field, value]) => [field, focusPart(value)]));
  return [{ id: 'df-hide', ops: [{ op: 'set-style', targets: [{ select: { where } }], value: { visible: false } }] } as unknown as ChartUpdate];
}

/** The Flint input and updates DF builds for these props. */
export function dfFlintInput(props: DfFlintProps): { spec: ChartAssemblyInput; updates: ChartUpdate[] } {
  const { chartType, data: rows, width, labels, semanticTypes, chartProperties } = props;
  const height = props.height ?? DEFAULT_HEIGHT;
  const inks = props.noteInks ?? { strong: '#333333', quiet: '#6b6f76' };
  // An empty label hides the title: Flint names an untitled axis after its field, and a space draws nothing.
  const field_display_names = Object.fromEntries(Object.entries(labels ?? {}).map(([field, label]) => [field, label === '' ? ' ' : label]));
  const given = Object.fromEntries(Object.entries(props.encodings)
    .filter((entry): entry is [string, Encoding] => entry[1] !== null)
    .map(([channel, encoding]) => [channel, typeof encoding === 'string' ? { field: encoding } : encoding]));
  const encodings = explicitChannelSorts(given, rows);
  const preset = selectPreset(chartType, encodings, props.select);
  const interactions = [...(preset ? [preset] : []), ...(props.interactions ?? [])]
    .map((entry) => (typeof entry === 'string' ? { type: entry } : entry));
  const theme = resolveTheme(props.theme, props.accent ?? '#4269d0');
  const spec = {
    data: { values: rows },
    semantic_types: { ...(semanticTypes ?? {}) },
    chart_spec: {
      chartType,
      encodings,
      baseSize: { width: Math.max(160, width), height },
      canvasSize: { width: Math.max(160, width), height },
      ...(props.title ? { title: props.title } : {}),
      ...(props.subtitle ? { subtitle: props.subtitle } : {}),
      ...(props.kicker ? { label: props.kicker } : {}),
      ...(props.source ? { source: props.source } : {}),
      ...(chartProperties ? { chartProperties } : {}),
    },
    options: { addTooltips: true, bandStepFit: 1, ...(props.surface ? { background: props.surface } : {}) },
    ...(theme ? { theme_spec: theme } : {}),
    ...(Object.keys(field_display_names).length ? { field_display_names } : {}),
    ...(interactions.length ? { interaction_spec: { interactions } } : {}),
  } as unknown as ChartAssemblyInput;
  const updates = [
    ...hideLayers(props.hide, rows),
    ...focusLayers(props.focus, rows, chartType, encodings, props.note, inks),
    ...annotationLayers(props.annotations, rows, encodings, chartType, inks),
    ...((props.updates ?? []) as ChartUpdate[]),
  ];
  return { spec, updates };
}

/** A DF `FlintChart`, drawn as DF draws it: laid out for the card's width, scaled down if it overflows. */
export function DfFlint(props: DfFlintProps) {
  const { spec, updates } = useMemo(() => dfFlintInput(props), [props]);
  return (
    <FlintChart spec={spec} updates={updates} width={props.width} height={props.height ?? DEFAULT_HEIGHT}
      fit="scale-down" renderer="svg" background={props.surface} />
  );
}

/** A chart written straight in Flint's own input, for the best Flint does with every option it has. */
export function FlintDirect({ spec, updates, width, height, surface }: {
  spec: ChartAssemblyInput; updates?: readonly ChartUpdate[]; width: number; height: number; surface?: string;
}) {
  return <FlintChart spec={spec} updates={updates} width={width} height={height} fit="scale-down" renderer="svg" background={surface} />;
}

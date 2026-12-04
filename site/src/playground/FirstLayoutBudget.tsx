import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { expressionInterpreter } from 'vega-interpreter';
import { siteTheme } from '../shared/theme';

/**
 * Layout, v1.1 against the latest engine. v1.1 laid a chart out with a fixed allowance for what stands
 * around its plot (`facetFixedPadding`, 50 × 40 px), never measured, and let the canvas fit repair what
 * that got wrong; the latest measures that furniture first (`layoutSearch`, see `planLayout`). Each chart
 * is compiled both ways — v1.1 as the engine does with `layoutSearch: 'off'` — drawn with Vega in this
 * browser, and scored by how well it reads as shown.
 */

export const CHARTS = ['scatter', 'line', 'stacked'] as const;
export const HEADERS = ['none', 'title', 'title + deck'] as const;
export const CANVASES = [{ width: 400, height: 300 }, { width: 640, height: 360 }, { width: 640, height: 480 }] as const;
export const KEYS = ['none', '3 short', '5 long'] as const;
type Chart = typeof CHARTS[number];
export type Header = typeof HEADERS[number];
export type Keys = typeof KEYS[number];
type Edge = 'top' | 'right' | 'bottom';
export type Size = { width: number; height: number };

/** Houses of very different styles: flat or rotated y titles, keys on top or beside, large or small type, heavy or bare frames. */
const THEMES = ['datawrapper', 'economist', 'nyt', 'bbc', 'pop', 'swiss', 'de-stijl', 'cartoon', 'nature', 'mckinsey', 'unthemed'] as const;

const LONG = ['Management, professional & related', 'Natural resources, construction & maintenance',
  'Production, transportation & material moving', 'Sales & office occupations', 'Service occupations'];
const SHORT = ['North', 'South', 'West'];

export function caseInput(chart: Chart, header: Header, canvas: Size, theme: string, keys: Keys, pin?: Edge, base?: Size): ChartAssemblyInput {
  const names = keys === '5 long' ? LONG : keys === '3 short' ? SHORT : ['All'];
  const values = chart === 'scatter'
    ? names.flatMap((series, s) => Array.from({ length: 12 }, (_, i) => ({ series, x: 2 + ((i * 37 + s * 11) % 30), y: 1 + ((i * 53 + s * 29) % 60) / 10 })))
    : chart === 'line'
      ? names.flatMap((series, s) => Array.from({ length: 24 }, (_, m) => ({ series, month: `${2024 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, value: 20 + s * 5 + 8 * Math.sin((m + s * 2) / 3) })))
      : names.flatMap((series, s) => ['North', 'South', 'East', 'West', 'Central', 'Overseas'].map((region, r) => ({ series, region, value: 10 + ((s * 17 + r * 11) % 23) })));
  const color = keys === 'none' ? {} : { color: pin ? { field: 'series', legend: { orient: pin } } : 'series' };
  const encodings = chart === 'scatter' ? { x: 'x', y: 'y', ...color }
    : chart === 'line' ? { x: 'month', y: 'value', ...color } : { x: 'region', y: 'value', ...color };
  return {
    data: { values },
    semantic_types: { series: 'Category', x: 'Quantity', y: 'Quantity', month: 'YearMonth', value: 'Quantity', region: 'Category' },
    ...(theme === 'unthemed' ? {} : { theme_spec: theme }),
    options: { addTooltips: false },
    chart_spec: {
      chartType: chart === 'scatter' ? 'Scatter Plot' : chart === 'line' ? 'Line Chart' : 'Stacked Bar Chart',
      encodings,
      ...(header !== 'none' ? { title: 'Seasonal climate phase portrait across five cities' } : {}),
      ...(header === 'title + deck' ? { subtitle: 'Monthly means, 1991–2020; one loop per city' } : {}),
      baseSize: base ?? canvas, canvasSize: canvas,
    },
  } as ChartAssemblyInput;
}

/** Small multiples, each chart above split into panels by city (`column`, wrapped). */
const FACETS = {
  'line × 4': { base: 'line', cities: ['Lisbon', 'Oslo', 'Cairo', 'Lima'] },
  'scatter × 6': { base: 'scatter', cities: ['Lisbon', 'Oslo', 'Cairo', 'Lima', 'Perth', 'Quito'] },
} as const;
const PAGE_CHARTS = [...CHARTS, ...Object.keys(FACETS) as Array<keyof typeof FACETS>] as const;
type PageChart = typeof PAGE_CHARTS[number];
const facetOf = (chart: PageChart) => (chart in FACETS ? FACETS[chart as keyof typeof FACETS] : undefined);
const baseChart = (chart: PageChart): Chart => (facetOf(chart)?.base ?? chart) as Chart;
const panelsOf = (chart: PageChart) => facetOf(chart)?.cities.length ?? 1;

function pageInput(chart: PageChart, header: Header, sizing: Sizing, theme: string, keys: Keys): ChartAssemblyInput {
  const single = caseInput(baseChart(chart), header, sizing.canvas, theme, keys, undefined, sizing.base) as any;
  const facet = facetOf(chart);
  if (!facet) return single;
  const values = facet.cities.flatMap((city, c) => single.data.values.map((row: any) => ({
    ...row, city, ...(row.value !== undefined ? { value: row.value + c * 3 } : { y: row.y + (c % 3) * 0.4 }),
  })));
  return {
    ...single, data: { values },
    semantic_types: { ...single.semantic_types, city: 'Category' },
    chart_spec: { ...single.chart_spec, encodings: { ...single.chart_spec.encodings, column: 'city' } },
  } as ChartAssemblyInput;
}

/** The sizes compared: the house base itself, and a canvas 1.5× larger that the chart may grow into, within Flint's stretch limits. */
interface Sizing { id: 'base' | 'canvas'; label: string; base: Size; canvas: Size }
const BASE: Size = { width: 400, height: 300 };
const SIZINGS: Sizing[] = [
  { id: 'base', label: 'Base = canvas = 400×300', base: BASE, canvas: BASE },
  { id: 'canvas', label: 'Base 400×300 · canvas 600×450', base: BASE, canvas: { width: 600, height: 450 } },
];

const withOptions = (input: ChartAssemblyInput, options: Record<string, unknown>): ChartAssemblyInput =>
  ({ ...input, options: { ...input.options, ...options } } as ChartAssemblyInput);

/** One layout the latest engine tried, as it reports it (`_layoutSearch`). */
interface EngineTry { name: string; score: { score: number }; plot: Size; drawing: Size; planned: number }

interface Laid {
  plot: Size;
  drawn: Size;
  svg: string;
  /** Text Vega cut short with an ellipsis: key names, as drawn. */
  cut: number;
  /** The canvas fit's edits, and the room it laid the chart out for, where it did. */
  edits: string[];
  contain?: string;
  key?: string;
  grid?: { columns: number; gapX: number; gapY: number };
  /** What the first-layout search tried and kept: the latest engine only. */
  search?: { chosen: string; tries: EngineTry[] };
  /** Every layout planning it took, the fit's and the containment's rounds included. */
  planned: number;
}

/**
 * Let the browser handle input and paint before the next layout: each is a compile and a Vega render
 * on the main thread, and back to back they would freeze the page. A message is a task of its own,
 * queued behind input and paint; `scheduler.yield()` resumes ahead of them.
 */
function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
    channel.port2.postMessage(undefined);
  });
}

/** The chart compiled and drawn by Vega at its own size. */
async function layOut(input: ChartAssemblyInput, signal?: AbortSignal): Promise<Laid> {
  await yieldToBrowser();
  // A run the page has moved on from (another theme or key set) stops at its next layout.
  if (signal?.aborted) throw new DOMException('the run was replaced', 'AbortError');
  const spec: any = assembleVegaLite(input);
  const clean = JSON.parse(JSON.stringify(spec, (key, value) => (key.startsWith('_') ? undefined : value)));
  const view = new View(parse(compile(clean).spec, undefined, { ast: true }), { renderer: 'none', expr: expressionInterpreter });
  await view.runAsync();
  const svg = await view.toSVG();
  view.finalize();
  const size = svg.match(/<svg[^>]*?width="([\d.]+)"[^>]*?height="([\d.]+)"/);
  const treatment = spec._canvasFit?.treatment ?? {};
  return {
    plot: { width: Math.round(spec._width), height: Math.round(spec._height) },
    drawn: size ? { width: Math.round(Number(size[1])), height: Math.round(Number(size[2])) } : { width: 0, height: 0 },
    svg, cut: (svg.match(/…/g) ?? []).length,
    edits: Object.keys(treatment).filter((key) => key !== 'contain'),
    ...(treatment.contain ? { contain: `${Math.round(treatment.contain.width)}×${Math.round(treatment.contain.height)}` } : {}),
    ...(spec._legendLayout?.legends?.[0]?.orient ? { key: spec._legendLayout.legends[0].orient } : {}),
    ...(spec.facet ? { grid: {
      columns: spec.columns ?? 1,
      gapX: typeof spec.spacing === 'number' ? spec.spacing : spec.spacing?.column ?? 0,
      gapY: typeof spec.spacing === 'number' ? spec.spacing : spec.spacing?.row ?? 0,
    } } : {}),
    planned: spec._layoutsPlanned ?? 1,
    ...(spec._layoutSearch ? { search: { chosen: spec._layoutSearch.chosen, tries: spec._layoutSearch.tries } } : {}),
  };
}

const fits = (drawn: Size, canvas: Size) => drawn.width <= canvas.width + 2 && drawn.height <= canvas.height + 2;
/** What the host keeps of a drawing it scales into the canvas. */
const shrinkOf = (drawn: Size, canvas: Size) => Math.min(1, canvas.width / (drawn.width || 1), canvas.height / (drawn.height || 1));
const aspect = (size: Size) => size.width / (size.height || 1);
const fmt = (size: Size) => `${size.width}×${size.height}`;
const signed = (value: number) => (value > 0 ? `+${value}` : `${value}`);
const mean = (values: number[]) => (values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);

// ── The score ────────────────────────────────────────────────────────────────
// The engine's own (`LAYOUT_COSTS.search`), read off what Vega draws rather than the engine's estimate.

const COSTS = {
  plotFloor: 100, panelFloor: 60, small: 0.6, shrink: 0.3, legible: 0.7, belowLegible: 1.5,
  cutName: 0.02, allCut: 0.06, shape: 0.25, keyMoved: 0.04, hold: 1.15, panelHold: 1.3,
  edits: { names: 0.03, rowNames: 0.03, titleScale: 0.02, labelScale: 0.02 } as Record<string, number>,
};
/**
 * The shapes a plot is held to (`core/plot-shape.ts`): its first layout's or its base's, whichever is
 * nearer, within the guard's margin. A small multiple's panel is held near its base's shape, as the
 * engine holds it: the first layout's wrap may have squeezed it.
 */
interface Hold { min: number; max: number }
const holdOf = (first: Size, base: Size, panels: number): Hold => (panels > 1
  ? { min: aspect(base) / COSTS.panelHold, max: aspect(base) * COSTS.panelHold }
  : { min: Math.min(aspect(first), aspect(base)) / COSTS.hold, max: Math.max(aspect(first), aspect(base)) * COSTS.hold });
const offHold = (plot: Size, hold: Hold) => { const value = aspect(plot); return Math.abs(Math.log(value / Math.min(hold.max, Math.max(hold.min, value)))); };

interface Score { fill: number; shape: number; small: number; shrink: number; cut: number; edits: number; score: number }

function scoreOf(laid: Laid, chart: PageChart, canvas: Size, hold: Hold, names: number, houseEdge?: string): Score {
  const shown = shrinkOf(laid.drawn, canvas);
  const panels = panelsOf(chart);
  const fill = (panels * laid.plot.width * laid.plot.height * shown ** 2) / (canvas.width * canvas.height);
  const shape = COSTS.shape * offHold(laid.plot, hold);
  const floor = panels > 1 ? COSTS.panelFloor : COSTS.plotFloor;
  const side = Math.min(laid.plot.width, laid.plot.height) * shown;
  // A panel's cost rises at once below its floor; a single plot's gently.
  const small = side >= floor ? 0 : COSTS.small * ((floor - side) / floor) ** (panels > 1 ? 1 : 1.5);
  const shrink = COSTS.shrink * (1 - shown) + (shown >= COSTS.legible - 0.005 ? 0 : COSTS.belowLegible * ((COSTS.legible - shown) / COSTS.legible));
  const cut = laid.cut ? COSTS.cutName * laid.cut + (names > 1 && laid.cut >= names ? COSTS.allCut : 0) : 0;
  const edits = laid.edits.reduce((sum, edit) => sum + (COSTS.edits[edit] ?? 0), 0)
    + (houseEdge && laid.key && laid.key !== houseEdge ? COSTS.keyMoved : 0);
  return { fill, shape, small, shrink, cut, edits, score: fill - shape - small - shrink - cut - edits };
}

interface Row {
  id: string; sizing: Sizing; chart: PageChart; header: Header;
  before: Laid; latest: Laid; hold: Hold; scores: { before: Score; latest: Score };
}

async function runCase(chart: PageChart, header: Header, sizing: Sizing, theme: string, keys: Keys, signal: AbortSignal): Promise<Omit<Row, 'id'>> {
  const input = pageInput(chart, header, sizing, theme, keys);
  const names = keys === '5 long' ? 5 : keys === '3 short' ? 3 : 0;
  // The first layout, before any fit: the edge the house sets the key at, and the shape the plot is held to.
  const first = await layOut(withOptions(input, { canvasFit: 'off', layoutSearch: 'off' }), signal);
  const houseEdge = keys === 'none' ? undefined : first.key;
  const hold = holdOf(first.plot, sizing.base, panelsOf(chart));
  const before = await layOut(withOptions(input, { layoutSearch: 'off' }), signal);
  const latest = await layOut(input, signal);
  return {
    sizing, chart, header, before, latest, hold,
    scores: { before: scoreOf(before, chart, sizing.canvas, hold, names, houseEdge), latest: scoreOf(latest, chart, sizing.canvas, hold, names, houseEdge) },
  };
}

// ── Presentation ─────────────────────────────────────────────────────────────

const GROUP: CSSProperties = { borderLeft: '2px solid #8c959f' };
const PAIR_GAP = 28;
const H2: CSSProperties = { fontSize: 18, margin: '0 0 8px' };
const H3: CSSProperties = { fontSize: 16, margin: '0 0 6px' };
const P: CSSProperties = { margin: 0, color: '#3a3f45' };
const LIST: CSSProperties = { margin: '4px 0 0', paddingLeft: 22, color: '#3a3f45', display: 'grid', gap: 4 };
const CARD: CSSProperties = { border: `1px solid ${siteTheme.border}`, borderRadius: siteTheme.radius, background: siteTheme.surface, padding: '14px 18px' };
const GOOD: CSSProperties = { color: '#1a7f37', fontWeight: 600 };
const BAD: CSSProperties = { color: siteTheme.error, fontWeight: 600 };
/** A plot area change within this share reads as the same. */
const CHANGED = 0.03;
const DRAWN_COLORS = { fits: '#1a7f37', less: '#b08800', worse: siteTheme.error } as const;

/** A plot's shape, red where it falls outside the shapes it is held to. */
function Shape({ plot, hold }: { plot: Size; hold: Hold }) {
  const value = aspect(plot);
  const outside = value < hold.min - 0.005 || value > hold.max + 0.005;
  return (
    <span title={`plot width ÷ height; held to ${hold.min.toFixed(2)}–${hold.max.toFixed(2)}`} style={outside ? BAD : undefined}>
      {value.toFixed(2)}
    </span>
  );
}

/**
 * A drawing's size, coloured by the shrink the host gives it: green, inside its canvas; yellow, shrunk,
 * no more than the drawing it is compared with; red, shrunk more than that.
 */
function Drawn({ drawn, canvas, previous }: { drawn: Size; canvas: Size; previous?: Size }) {
  const shrink = shrinkOf(drawn, canvas);
  const tone = fits(drawn, canvas) ? 'fits' : previous && shrink < shrinkOf(previous, canvas) - 0.005 ? 'worse' : 'less';
  const title = tone === 'fits' ? 'inside its canvas'
    : `the host shrinks it ×${shrink.toFixed(2)}${previous ? `; v1.1 ×${shrinkOf(previous, canvas).toFixed(2)}` : ''}`;
  return <span title={title} style={{ color: DRAWN_COLORS[tone], fontWeight: 600 }}>{fmt(drawn)}{tone === 'fits' ? '' : ` ×${shrink.toFixed(2)}`}</span>;
}

/** A canvas with its drawing in it; `view` sets it smaller on the page, to sit two side by side. */
function Canvas({ canvas, svg, label, view = 1, base }: { canvas: Size; svg: string; label: string; view?: number; base?: Size }) {
  // A drawing larger than its canvas is scaled in, as a host would.
  const size = svg.match(/<svg[^>]*?width="([\d.]+)"[^>]*?height="([\d.]+)"/);
  const shrink = size ? shrinkOf({ width: Number(size[1]), height: Number(size[2]) }, canvas) : 1;
  const scale = shrink * view;
  return (
    <figure style={{ margin: 0 }}>
      <figcaption style={{ fontSize: 13, marginBottom: 6, color: siteTheme.textMuted }}>{label}{shrink < 0.995 ? ` · scaled ×${shrink.toFixed(2)} into the canvas` : ''}</figcaption>
      <div style={{ position: 'relative', width: canvas.width * view, height: canvas.height * view, outline: `1px dashed ${siteTheme.error}`, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, top: 0, transform: scale < 0.995 ? `scale(${scale})` : undefined, transformOrigin: '0 0' }} dangerouslySetInnerHTML={{ __html: svg }} />
        {/* The base inside a larger canvas: what the chart grew from. */}
        {base && (base.width < canvas.width || base.height < canvas.height) && (
          <div title={`base ${base.width}×${base.height}`} style={{ position: 'absolute', left: 0, top: 0, width: base.width * view, height: base.height * view, outline: '1px dotted #8c959f', pointerEvents: 'none' }} />
        )}
      </div>
    </figure>
  );
}

/** The width an element has on the page, kept as the window resizes. */
function useWidth(): [(element: HTMLDivElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const observer = useRef<ResizeObserver>();
  const ref = useCallback((element: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!element) return;
    observer.current = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.current.observe(element);
  }, []);
  return [ref, width];
}

function Stat({ label, value, note }: { label: string; value: ReactNode; note?: ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 13, color: siteTheme.textMuted }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {note && <div style={{ fontSize: 13, color: siteTheme.textMuted }}>{note}</div>}
    </div>
  );
}

const CELL: CSSProperties = { padding: '5px 8px', borderBottom: `1px solid ${siteTheme.border}`, whiteSpace: 'nowrap' };
/** Columns after the chart's own two, for a row still being worked out. */
const ROW_SPAN = 13;

/** A case not worked out yet: a turning ring where it is the one being worked out now, else dimmed while it waits. */
function PendingRow({ chart, header, working, picked, onPick }: { chart: string; header: string; working: boolean; picked: boolean; onPick: () => void }) {
  return (
    <tr onClick={onPick} data-pending={working ? 'working' : 'waiting'} style={{ cursor: 'pointer', color: working ? siteTheme.text : siteTheme.textMuted, opacity: working ? 1 : 0.6, background: picked ? '#eef4ff' : undefined }}>
      <td style={CELL}>{working && <span className="dev-spinner" aria-label="working" style={{ marginRight: 6 }} />}{chart}</td>
      <td style={CELL}>{header}</td>
      <td style={{ ...CELL, ...GROUP }} colSpan={ROW_SPAN}>{working ? 'working it out…' : 'waiting'}</td>
    </tr>
  );
}

/** What a layout shows of its plot: a single plot's size, or a small multiple's wrap and panel. */
const plotText = (laid: Laid, chart: PageChart) => {
  const panels = panelsOf(chart);
  if (panels === 1 || !laid.grid) return fmt(laid.plot);
  return `${laid.grid.columns} × ${Math.ceil(panels / laid.grid.columns)} · ${fmt(laid.plot)}`;
};

/** One size's charts: v1.1 against the latest, with the chart picked drawn both ways below. */
function SizeSection({ sizing, cases, rows, working, picked, onPick }: {
  sizing: Sizing; cases: Array<{ id: string; chart: PageChart; header: Header }>; rows: Row[]; working?: string; picked?: string; onPick: (id: string) => void;
}) {
  const [pairRef, pairWidth] = useWidth();
  const done = rows.filter((row) => row.sizing.id === sizing.id);
  const summary = done.length === cases.length ? {
    before: mean(done.map((row) => row.scores.before.score)),
    latest: mean(done.map((row) => row.scores.latest.score)),
    better: done.filter((row) => row.scores.latest.score > row.scores.before.score + 0.005).length,
    worse: done.filter((row) => row.scores.latest.score < row.scores.before.score - 0.005).length,
    plannedBefore: mean(done.map((row) => row.before.planned)),
    plannedLatest: mean(done.map((row) => row.latest.planned)),
  } : undefined;
  const pickedRow = done.find((row) => row.id === picked);
  const view = pickedRow && pairWidth ? Math.min(1, (pairWidth - PAIR_GAP) / 2 / sizing.canvas.width) : 1;
  const fitNote = (laid: Laid) => [laid.contain && `the fit shrank the room to ${laid.contain}`, laid.edits.length && `fit edits: ${laid.edits.join(', ')}`].filter(Boolean).join(' · ');

  return (
    <section style={{ ...CARD, minWidth: 0 }} data-size={sizing.id}>
      <h2 style={H2}>{sizing.label}</h2>
      <div style={{ color: siteTheme.textMuted, marginBottom: 12 }}>{done.length} / {cases.length} charts drawn{done.length < cases.length ? '…' : ''}</div>
      {summary && (
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', margin: '0 0 16px' }}>
          <Stat label="Mean score" value={<>{summary.before.toFixed(2)} → <span style={summary.latest > summary.before ? GOOD : undefined}>{summary.latest.toFixed(2)}</span></>} note="v1.1 → latest" />
          <Stat label="Latest better" value={<span style={GOOD}>{summary.better} / {cases.length}</span>} note={<>worse in <span style={summary.worse ? BAD : undefined}>{summary.worse}</span></>} />
          <Stat label="Layouts planned" value={<>{summary.plannedBefore.toFixed(1)} → <span style={summary.plannedLatest < summary.plannedBefore - 0.05 ? GOOD : summary.plannedLatest > summary.plannedBefore + 0.05 ? BAD : undefined}>{summary.plannedLatest.toFixed(1)}</span></>} note="mean per chart, v1.1 → latest" />
        </div>
      )}
      <div style={{ overflowX: 'auto' }}>
        <table style={{ borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }} data-layout-rows={sizing.id}>
          <thead>
            <tr style={{ textAlign: 'left', color: siteTheme.textMuted }}>
              <th style={CELL} colSpan={2} />
              <th style={{ ...CELL, ...GROUP }} colSpan={3}>v1.1</th>
              <th style={{ ...CELL, ...GROUP }} colSpan={3}>Latest</th>
              <th style={{ ...CELL, ...GROUP }} colSpan={3}>Change, v1.1 → latest</th>
              <th style={{ ...CELL, ...GROUP }} colSpan={4}>Latest&apos;s search, and the score</th>
            </tr>
            <tr style={{ textAlign: 'left', color: siteTheme.textMuted }}>
              {['Chart', 'Header'].map((head) => <th key={head} style={CELL}>{head}</th>)}
              {['v1.1', 'latest'].flatMap((group) => ['plot', 'shape', 'drawn'].map((part, i) => <th key={`${group}-${part}`} style={{ ...CELL, ...(i === 0 ? GROUP : {}) }}>{part}</th>))}
              {['plot area', 'shape', 'key', 'kept', 'layouts', 'score'].map((head, i) => <th key={`${head}-${i}`} style={{ ...CELL, ...(i === 0 || i === 3 ? GROUP : {}) }}>{head}</th>)}
            </tr>
          </thead>
          <tbody>
            {cases.map((item) => {
              const row = done.find((entry) => entry.id === item.id);
              if (!row) return <PendingRow key={item.id} chart={item.chart} header={item.header} working={working === item.id} picked={picked === item.id} onPick={() => onPick(item.id)} />;
              const area = (laid: Laid) => laid.plot.width * laid.plot.height;
              const gain = area(row.latest) / Math.max(1, area(row.before)) - 1;
              const was = offHold(row.before.plot, row.hold);
              const now = offHold(row.latest.plot, row.hold);
              const shapeMove = Math.abs(now - was) < 0.02 ? { label: 'same', style: undefined }
                : now < was ? { label: now ? 'nearer its shape' : 'into its shape', style: GOOD } : { label: was ? 'further out' : 'left its shape', style: BAD };
              const keyMove = (row.before.key ?? '—') === (row.latest.key ?? '—') ? 'same' : `${row.before.key ?? '—'} → ${row.latest.key ?? '—'}`;
              const delta = row.scores.latest.score - row.scores.before.score;
              const stage = (laid: Laid, previous?: Size) => [
                <td key="plot" style={{ ...CELL, ...GROUP }}>{plotText(laid, row.chart)}</td>,
                <td key="shape" style={CELL}><Shape plot={laid.plot} hold={row.hold} /></td>,
                <td key="drawn" style={CELL}><Drawn drawn={laid.drawn} canvas={sizing.canvas} previous={previous} /></td>,
              ];
              return (
                <tr key={row.id} onClick={() => onPick(row.id)} style={{ cursor: 'pointer', background: row.id === picked ? '#eef4ff' : undefined }}
                  data-row={JSON.stringify({ id: row.id, before: row.scores.before.score, latest: row.scores.latest.score, kept: row.latest.search?.chosen ?? null })}>
                  <td style={CELL}>{row.chart}</td>
                  <td style={CELL}>{row.header}</td>
                  {stage(row.before)}
                  {stage(row.latest, row.before.drawn)}
                  <td style={{ ...CELL, ...GROUP, ...(gain > CHANGED ? GOOD : gain < -CHANGED ? BAD : {}) }}>{Math.abs(gain) <= CHANGED ? 'same' : `${signed(Math.round(gain * 100))}%`}</td>
                  <td style={{ ...CELL, ...shapeMove.style }}>{shapeMove.label}</td>
                  <td style={{ ...CELL, fontWeight: keyMove !== 'same' ? 600 : undefined }}>{keyMove}</td>
                  <td style={{ ...CELL, ...GROUP }} title="P1: laid out with its furniture measured · F1: the fit on the best · T: v1.1's layout · P2/F2: a second round · W: small multiples at another wrap · K: small multiples with the keys above">{row.latest.search?.chosen ?? 'not searched'}</td>
                  <td style={{ ...CELL, whiteSpace: 'nowrap', ...(row.latest.planned < row.before.planned ? GOOD : row.latest.planned > row.before.planned ? BAD : {}) }}>{row.before.planned} → {row.latest.planned}</td>
                  <td style={{ ...CELL, whiteSpace: 'nowrap', ...(delta > 0.005 ? GOOD : delta < -0.005 ? BAD : {}) }}>{row.scores.before.score.toFixed(2)} → {row.scores.latest.score.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {pickedRow && (
        <div style={{ marginTop: 22 }}>
          <h3 style={H3}>{pickedRow.chart}, {pickedRow.header === 'none' ? 'no header' : pickedRow.header}{view < 0.995 ? <span style={{ fontWeight: 400, fontSize: 13, color: siteTheme.textMuted }}> · shown at {Math.round(view * 100)}%</span> : null}</h3>
          <div ref={pairRef} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: `10px ${PAIR_GAP}px`, alignItems: 'start' }}>
            <h4 style={{ margin: 0, fontSize: 15 }}>v1.1 <span style={{ fontWeight: 400, color: siteTheme.textMuted }}>· score {pickedRow.scores.before.score.toFixed(2)}</span></h4>
            <h4 style={{ margin: 0, fontSize: 15 }}>Latest <span style={{ fontWeight: 400, color: siteTheme.textMuted }}>· score {pickedRow.scores.latest.score.toFixed(2)}</span></h4>
            <Canvas view={view} base={sizing.base} canvas={sizing.canvas} svg={pickedRow.before.svg} label={[`Plot ${plotText(pickedRow.before, pickedRow.chart)}`, fitNote(pickedRow.before)].filter(Boolean).join(' · ')} />
            <Canvas view={view} base={sizing.base} canvas={sizing.canvas} svg={pickedRow.latest.svg}
              label={[`Plot ${plotText(pickedRow.latest, pickedRow.chart)}`, pickedRow.latest.search ? `kept ${pickedRow.latest.search.chosen}, ${pickedRow.latest.planned} layouts` : 'not searched', fitNote(pickedRow.latest)].filter(Boolean).join(' · ')} />
          </div>
          {pickedRow.latest.search && (
            <>
              <h4 style={{ margin: '22px 0 6px', fontSize: 15 }}>What the latest engine tried <span style={{ fontWeight: 400, color: siteTheme.textMuted }}>· its own scores, from its estimate of the drawing</span></h4>
              <table style={{ borderCollapse: 'collapse', fontSize: 13, fontVariantNumeric: 'tabular-nums' }}>
                <thead><tr style={{ textAlign: 'left', color: siteTheme.textMuted }}>{['Try', 'Plot', 'Drawing (estimated)', 'Layouts', 'Score'].map((head) => <th key={head} style={CELL}>{head}</th>)}</tr></thead>
                <tbody>
                  {pickedRow.latest.search.tries.map((entry) => (
                    <tr key={entry.name} style={{ background: entry.name === pickedRow.latest.search!.chosen ? '#eef4ff' : undefined }}>
                      <td style={CELL}><strong>{entry.name}</strong></td>
                      <td style={CELL}>{fmt(entry.plot)}</td>
                      <td style={CELL}>{fmt(entry.drawing)}</td>
                      <td style={CELL}>{entry.planned}</td>
                      <td style={CELL}>{entry.score.score.toFixed(3)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function FirstLayoutBudgetPage() {
  const [theme, setTheme] = useState<string>('datawrapper');
  const [keys, setKeys] = useState<Keys>('5 long');
  const [rows, setRows] = useState<Row[]>([]);
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [working, setWorking] = useState<string>();
  const pickedNow = useRef<Record<string, string>>({});
  pickedNow.current = picked;
  const run = useRef(0);

  const cases = useMemo(() => SIZINGS.map((sizing) => ({
    sizing,
    items: PAGE_CHARTS.flatMap((chart) => HEADERS.map((header) => ({ id: `${sizing.id}|${chart}|${header}`, chart, header }))),
  })), []);

  useEffect(() => {
    const token = ++run.current;
    const controller = new AbortController();
    setRows([]);
    void (async () => {
      try {
        // The charts open below go first, so their drawings come back first.
        const open = new Set(Object.values(pickedNow.current));
        const queue = cases.flatMap(({ sizing, items }) => items.map((item) => ({ ...item, sizing })))
          .sort((a, b) => Number(open.has(b.id)) - Number(open.has(a.id)));
        for (const item of queue) {
          setWorking(item.id);
          const result = await runCase(item.chart, item.header, item.sizing, theme, keys, controller.signal);
          if (run.current !== token) return;
          setRows((previous) => [...previous, { id: item.id, ...result }]);
        }
        setWorking(undefined);
      } catch (error) {
        if ((error as Error).name !== 'AbortError') throw error;
      }
    })();
    return () => controller.abort();
  }, [cases, theme, keys]);

  const perSize = cases[0].items.length;
  return (
    <div className="dev-page">
      <div style={{ width: 'min(100%, 1280px)', display: 'flex', flexDirection: 'column', gap: 22, fontSize: 14, lineHeight: 1.6 }}>
        <header className="dev-page-heading" style={{ maxWidth: 900 }}>
          <h1>Layout: v1.1 vs latest</h1>
          <p style={{ margin: '6px 0 0', color: '#3a3f45' }}>
            The same {perSize} charts — single plots and small multiples — laid out by v1.1 and by the latest engine, at the
            house&apos;s base size and in a canvas 1.5× larger, drawn with Vega in this browser and scored by how well they read.
          </p>
        </header>

        <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: 16, maxWidth: 1100 }}>
          <div style={CARD}>
            <h3 style={H3}>v1.1</h3>
            <p style={P}>
              The plot is laid out with a fixed 50 × 40 px for the headline, keys and axes around it, never measured. Where the
              drawing then runs past its canvas, the canvas fit repairs it: wraps key names, moves the key, or lays the chart out
              again in a smaller room. (Compiled here with <code>layoutSearch: &apos;off&apos;</code>.)
            </p>
          </div>
          <div style={CARD}>
            <h3 style={H3}>Latest</h3>
            <ol style={LIST}>
              <li><strong>P1</strong> · measure the furniture of that first layout, and lay the chart out again with it; where its furniture then changes (labels wrap, keys reflow) and it runs past the canvas, measure once more. Where the first layout already stands within the canvas and no side would gain room, it is P1 itself. Where P1 reads well, keep it.</li>
              <li>Otherwise also try the fit on P1 (<strong>F1</strong>), v1.1&apos;s layout (<strong>T</strong>), and, where the fit changed the layout outright, a second round (<strong>P2</strong>, <strong>F2</strong>); keep the best.</li>
              <li>Plots no allowance sizes (pies, calendars, bands at their least step), or whose furniture leaves them under 50 px, lay out as v1.1 did.</li>
              <li>Small multiples: P1 as above, the panels wrapping as the room leaves them (at most four rows); where it does not read well, the wrap whose grid best fills the room (<strong>W</strong>) and, where keys beside the panels take a quarter of the width, the keys above them (<strong>K</strong>); then the fit on the best and T. Every panel&apos;s area counts, a panel&apos;s floor is {COSTS.panelFloor} px, and the grid&apos;s shape outside 1–2 (width ÷ height) and its empty cells cost a little.</li>
            </ol>
          </div>
        </section>

        <section style={{ maxWidth: 900 }}>
          <h2 style={H2}>How a layout is scored</h2>
          <p style={P}>
            A chart has to stay readable as it is shown, all of it: the plot, its text, and its key. Each has a floor: above it a
            concession costs a little, below it steeply. Start from the share of the canvas the plot fills, as shown, then subtract:
          </p>
          <ul style={LIST}>
            <li><strong>Plot too small to read</strong>: its shorter side, as shown, under {COSTS.plotFloor} px ({COSTS.panelFloor} px for a small multiple&apos;s panel): up to {COSTS.small}.</li>
            <li><strong>Text too small to read</strong>: the host shrinking the drawing, {COSTS.shrink} per unit down to ×{COSTS.legible}, then {COSTS.belowLegible} per unit below.</li>
            <li><strong>Key</strong>: names wrapped {COSTS.edits.names}; {COSTS.cutName} for each name cut short and {COSTS.allCut} more when every name is cut; the key moved off its usual edge {COSTS.keyMoved}.</li>
            <li><strong>Shape</strong> off the shapes the plot is held to: from its first layout&apos;s (before any fit) or its base&apos;s, whichever is nearer, ÷{COSTS.hold}, to the other ×{COSTS.hold} (width ÷ height); a small multiple&apos;s panel, within {COSTS.panelHold}× of its base&apos;s: {COSTS.shape} per unit of log-distance. An author or house may state its own range (<code>plotAspect</code>).</li>
            <li><strong>Headline</strong> a size down {COSTS.edits.titleScale}.</li>
          </ul>
          <p style={{ ...P, marginTop: 8 }}>
            The engine scores the same way from its estimate of the drawing; this page scores what Vega draws. Drawn sizes:{' '}
            <span style={{ color: DRAWN_COLORS.fits, fontWeight: 600 }}>green</span> within the canvas,{' '}
            <span style={{ color: DRAWN_COLORS.less, fontWeight: 600 }}>yellow</span> shrunk by the host (×share) no more than v1.1,{' '}
            <span style={{ color: DRAWN_COLORS.worse, fontWeight: 600 }}>red</span> shrunk more. Shapes in <span style={BAD}>red</span> fall outside the shapes the plot is held to.
          </p>
        </section>

        <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap' }}>
          <label>Theme <select value={theme} onChange={(event) => setTheme(event.target.value)}>{THEMES.map((id) => <option key={id}>{id}</option>)}</select></label>
          <label>Key <select value={keys} onChange={(event) => setKeys(event.target.value as Keys)}>{KEYS.map((id) => <option key={id}>{id}</option>)}</select></label>
          <span style={{ color: siteTheme.textMuted }}>Click a row to draw it both ways.</span>
        </div>

        {cases.map(({ sizing, items }) => (
          <SizeSection key={sizing.id} sizing={sizing} cases={items} rows={rows} working={working} picked={picked[sizing.id]}
            onPick={(id) => setPicked((previous) => ({ ...previous, [sizing.id]: id }))} />
        ))}
      </div>
    </div>
  );
}

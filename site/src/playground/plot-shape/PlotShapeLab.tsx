import { useDeferredValue, useMemo, useState, type CSSProperties } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { openVegaLiteSession } from '../../../../packages/flint-js/src/vegalite/assemble';
import { FlintView } from '../../components/FlintView';
import { siteTheme } from '../../shared/theme';
import {
  GRID_RANGE, SHAPE_RULES, bandPlotRange, bandToPlot, bankingRatio, chooseWrap, clamp, followRoom, outside, plotInRoom, plotToBand, shapeWindow,
  type AspectRange, type ShapeClass, type Size,
} from './model';
import { ShapeWindowSection } from './ShapeWindowSection';

// The plot's own shape and the surface it is drawn on, kept apart (design-layout-plan §4.10). The top
// section is the rule itself: the base sets a window, the plot follows its room through it. Below, the
// rule at work on a real chart: for each arrangement of the key, the furniture is measured with the
// engine, the plot takes the ratio the rule gives its room, and the leftover is trimmed.

const CHARTS = [
  { id: 'scatter', label: 'Scatter', shape: 'measures' as ShapeClass },
  { id: 'line', label: 'Line', shape: 'index' as ShapeClass },
  { id: 'bar', label: 'Columns', shape: 'band' as ShapeClass },
  { id: 'hbar', label: 'Horizontal bars', shape: 'band' as ShapeClass },
] as const;
type ChartId = typeof CHARTS[number]['id'];
const THEMES = ['datawrapper', 'nyt', 'economist', 'unthemed'];
const KEYS = { none: [] as string[], '3 short': ['North', 'South', 'West'], '5 long': ['Management, professional & related', 'Natural resources, construction & maintenance', 'Production, transportation & material moving', 'Sales & office occupations', 'Service occupations'] };
type Keys = keyof typeof KEYS;
const CATEGORIES = ['North', 'East', 'South', 'West', 'Central', 'Overseas', 'Islands', 'Highlands', 'Coast', 'Valley', 'Plains', 'Delta'];
const EDGES = ['top', 'right', 'bottom'] as const;
type Edge = typeof EDGES[number];
/** Vega-Lite's panel gap, which the plot's budget gives up too. */
const GAP = 10;
/** What leaving the house's key edge, and shortening names, cost against the share of the surface the plot fills. */
const DEPARTURE = 0.04;
const SHORTENED = 0.03;
/** And for setting the headline a size down. */
const TITLE_DOWN = 0.02;
const TITLE_SCALE = 0.85;
/** Drawing widths tried, as shares of the surface's, before refining between the last two; and the refining steps. */
const SCAN = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
const REFINE = 3;
/** The empty width beside the plot, under the spanning parts, that still counts as the plot filling the drawing. */
const SLACK_PX = 8;
const SLACK_SHARE = 0.03;
/** What an arrangement whose spanning parts stick out past the plot at every width costs. */
const STICKS_OUT = 0.1;

function chartType(chart: ChartId, keyed: boolean): string {
  if (chart === 'scatter') return 'Scatter Plot';
  if (chart === 'line') return 'Line Chart';
  return keyed ? 'Stacked Bar Chart' : 'Bar Chart';
}

function seriesOf(chart: ChartId, names: string[], bands: number) {
  const series = names.length ? names : ['All'];
  if (chart === 'scatter') return series.flatMap((s, i) => Array.from({ length: 14 }, (_, k) => ({ series: s, x: 2 + ((k * 37 + i * 11) % 30), y: 1 + ((k * 53 + i * 29) % 60) / 10 })));
  if (chart === 'line') return series.flatMap((s, i) => Array.from({ length: 24 }, (_, m) => ({ series: s, month: `${2024 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, t: m, value: 20 + i * 5 + 8 * Math.sin((m + i * 2) / 3) })));
  return series.flatMap((s, i) => CATEGORIES.slice(0, bands).map((region, r) => ({ series: s, region, value: 10 + ((i * 17 + r * 11) % 23) })));
}

function inputFor(chart: ChartId, theme: string, keys: Keys, bands: number, title: boolean, surface: Size, pin?: Edge): ChartAssemblyInput {
  const names = KEYS[keys];
  const keyed = names.length > 0;
  const color = keyed ? { color: pin ? { field: 'series', legend: { orient: pin } } : 'series' } : {};
  const encodings = chart === 'scatter' ? { x: 'x', y: 'y', ...color }
    : chart === 'line' ? { x: 'month', y: 'value', ...color }
      : chart === 'bar' ? { x: 'region', y: 'value', ...color } : { y: 'region', x: 'value', ...color };
  return {
    data: { values: seriesOf(chart, names, bands) },
    semantic_types: { series: 'Category', x: 'Quantity', y: 'Quantity', month: 'YearMonth', value: 'Quantity', region: 'Category' },
    ...(theme === 'unthemed' ? {} : { theme_spec: theme }),
    options: { addTooltips: false },
    chart_spec: {
      chartType: chartType(chart, keyed), encodings,
      ...(title ? { title: 'Seasonal climate phase portrait across five cities' } : {}),
      baseSize: surface, canvasSize: surface,
    },
  } as ChartAssemblyInput;
}

const withOptions = (input: ChartAssemblyInput, options: Record<string, unknown>): ChartAssemblyInput =>
  ({ ...input, options: { ...input.options, ...options } } as ChartAssemblyInput);

/** The room the furniture takes around the plot, as the canvas fit measures it; keys apart. */
interface Furniture { left: number; top: number; width: number; height: number; key: { side: number; stacked: number } }

function furnitureOf(parts: Record<string, number>, padding: number, chrome: number, key: { side: number; stacked: number; edge?: Edge }): Furniture {
  const p = (name: string) => parts[name] ?? 0;
  const pad = padding / 2;
  const above = p('title') + p('flatYTitle') + p('rulerTop') + chrome + (key.edge === 'top' ? key.stacked : 0);
  const below = p('xLabels') + p('xTitle') + (key.edge === 'bottom' ? key.stacked : 0);
  const beside = p('yLabels') + p('yTitle');
  return {
    left: pad + beside, top: pad + above,
    width: padding + beside + key.side + p('seriesEnd'),
    height: padding + above + below,
    key: { side: key.side, stacked: key.stacked },
  };
}

interface Arrangement {
  edge?: Edge; short: boolean; titleScale: number; furniture: Furniture; room: Size; plot: Size & { ratio: number };
  drawing: Size; fill: number; score: number; house: boolean;
  /** Layouts it took to find the drawing width the spanning parts and the plot agree on, and whether one held. */
  rounds: number;
  holds: boolean;
}

/** The key's own room at an edge, its offset from the plot included, from the plan's key layout. */
function keyRoom(plan: any, edge: Edge): { side: number; stacked: number } {
  const footprint = (plan.legend.layout?.footprint ?? []).filter((entry: any) => entry.orient === edge);
  if (!footprint.length) return { side: 0, stacked: 0 };
  const offset = plan.legend.layout?.offsets?.[edge] ?? 18;
  return edge === 'right'
    ? { side: Math.max(...footprint.map((entry: any) => entry.width)) + offset, stacked: 0 }
    : { side: 0, stacked: Math.max(...footprint.map((entry: any) => entry.height)) + offset };
}

function measure(input: ChartAssemblyInput, edge: Edge | undefined, short: boolean, titleScale: number): Furniture | undefined {
  // An arrangement's edits, laid out as a canvas fit would lay them out; the fit still measures the parts.
  const treatment = { ...(short ? { names: { keyWidth: 120 } } : {}), ...(titleScale < 1 ? { titleScale } : {}) };
  const edited = Object.keys(treatment).length ? withOptions(input, { canvasTreatment: treatment }) : input;
  const fit = openVegaLiteSession(edited).plan.canvasFit;
  const before = (fit?.before as any)?.parts;
  if (!before) return undefined;
  const parts = { ...before.reserve, sideKeys: 0, stackedKeys: 0 } as Record<string, number>;
  const key = edge
    ? keyRoom(openVegaLiteSession(withOptions(edited, { canvasFit: 'off' })).plan, edge)
    : { side: 0, stacked: 0 };
  return furnitureOf(parts, 2 * (before.padding ?? 0), (before.chrome?.top ?? 0) + (before.chrome?.bottom ?? 0), { ...key, edge });
}

function Schematic({ surface, arrangement, scale }: { surface: Size; arrangement: Arrangement; scale: number }) {
  const { furniture: f, plot, drawing, edge } = arrangement;
  const s = (value: number) => value * scale;
  return (
    <svg width={s(surface.width) + 2} height={s(surface.height) + 2} style={{ display: 'block' }}>
      <rect x={1} y={1} width={s(surface.width)} height={s(surface.height)} fill="none" stroke={siteTheme.error} strokeDasharray="4 3" />
      <rect x={1} y={1} width={s(drawing.width)} height={s(drawing.height)} fill="#f3f5f8" stroke="#c7ccd3" />
      <rect x={1 + s(f.left)} y={1 + s(f.top)} width={s(plot.width)} height={s(plot.height)} fill="#cfe0fb" stroke="#2f6fdb" />
      {edge === 'right' && <rect x={1 + s(f.left + plot.width + 18)} y={1 + s(f.top)} width={s(Math.max(2, f.key.side - 18))} height={s(Math.min(plot.height, 80))} fill="#f6c58f" />}
      {edge === 'top' && <rect x={1 + s(f.left)} y={1 + s(f.top - f.key.stacked)} width={s(plot.width)} height={s(Math.max(2, f.key.stacked - 18))} fill="#f6c58f" />}
      {edge === 'bottom' && <rect x={1 + s(f.left)} y={1 + s(drawing.height - f.key.stacked)} width={s(plot.width)} height={s(Math.max(2, f.key.stacked - 18))} fill="#f6c58f" />}
    </svg>
  );
}

export function PlotShapeLab() {
  const [chart, setChart] = useState<ChartId>('scatter');
  const [theme, setTheme] = useState('datawrapper');
  const [keys, setKeys] = useState<Keys>('3 short');
  const [bands, setBands] = useState(6);
  const [title, setTitle] = useState(true);
  const [surface, setSurface] = useState<Size>({ width: 400, height: 300 });
  const [base, setBase] = useState<Size>({ width: 400, height: 300 });
  const [panels, setPanels] = useState(6);

  const settings = useDeferredValue({ chart, theme, keys, bands, title, surface, base });
  const shapeClass = CHARTS.find((c) => c.id === settings.chart)!.shape;

  const result = useMemo(() => {
    const { chart: c, theme: t, keys: k, bands: b, title: tt, surface: sf, base: bs } = settings;
    // The window the base sets; banking picks the ideal inside it.
    const shapeRule = SHAPE_RULES[shapeClass];
    // A band's window is per band: the base is read per band through the band count too.
    const along = c === 'bar' ? 'x' : 'y';
    const banded = shapeClass === 'band';
    let window: AspectRange = shapeWindow(shapeRule, banded ? plotToBand(bs.width / bs.height, b, along) : bs.width / bs.height);
    let banked: number | undefined;
    if (c === 'line') {
      const rows = seriesOf(c, KEYS[k], b) as Array<{ series: string; t: number; value: number }>;
      const bySeries = [...new Set(rows.map((row) => row.series))].map((s) => rows.filter((row) => row.series === s).map((row) => ({ x: row.t, y: row.value })));
      banked = bankingRatio(bySeries);
      if (banked) window = { ...window, ideal: clamp(banked, window.min, window.max) };
    }
    // Read in the plot's own ratio through the band count, and back.
    const range: AspectRange = banded ? bandPlotRange(window, b, along) : window;
    const ratioIn = (room: Size) => {
      const r = room.width / room.height;
      return banded ? bandToPlot(followRoom(plotToBand(r, b, along), window, shapeRule), b, along) : followRoom(r, window, shapeRule);
    };

    const base = inputFor(c, t, k, b, tt, sf);
    const currentSpec: any = assembleVegaLite(base);
    const houseEdge = currentSpec._legendLayout?.legends?.[0]?.orient as Edge | undefined;
    const scales = tt ? [1, TITLE_SCALE] : [1];
    const variants: Array<{ edge?: Edge; short: boolean; titleScale: number }> = (KEYS[k].length
      ? EDGES.flatMap((edge) => [{ edge, short: false }, { edge, short: true }])
      : [{ short: false }]).flatMap((variant) => scales.map((titleScale) => ({ ...variant, titleScale })));
    const arrangements: Arrangement[] = [];
    for (const variant of variants) {
      // The parts that span the chart (headline, rows of keys above or below) wrap to the drawing's width,
      // which the plot sets. At a drawing width D they are measured wrapped to D; D holds when the plot
      // fills it, nothing left empty beside the plot under them. Narrowing D wraps them to more lines and
      // takes height from the plot, so following the plot's width down can spiral to nothing: instead take
      // the widest D that holds, scanning down from the surface's width and refining between the last two.
      const at = (width: number) => {
        const furniture = measure(inputFor(c, t, k, b, tt, { width, height: sf.height }, variant.edge), variant.edge, variant.short, variant.titleScale);
        if (!furniture || !Number.isFinite(furniture.width + furniture.height)) return undefined;
        const room = { width: width - furniture.width, height: sf.height - furniture.height };
        if (room.width <= 0 || room.height <= 0) return undefined;
        const plot = plotInRoom(room, ratioIn(room));
        const slack = width - plot.width - furniture.width;
        return { width, furniture, room, plot, slack, holds: slack <= Math.max(SLACK_PX, SLACK_SHARE * width) };
      };
      let layouts = 0;
      const tried: Array<NonNullable<ReturnType<typeof at>>> = [];
      let above = sf.width;
      let held: NonNullable<ReturnType<typeof at>> | undefined;
      for (const share of SCAN) {
        const width = Math.round(sf.width * share);
        const laid = at(width); layouts++;
        if (!laid) break;
        tried.push(laid);
        if (laid.holds) { held = laid; break; }
        above = width;
      }
      for (let step = 0; held && held.width < above && step < REFINE; step++) {
        const width = Math.round((held.width + above) / 2);
        if (width === held.width || width === above) break;
        const laid = at(width); layouts++;
        if (laid?.holds) held = laid; else above = width;
      }
      // Nothing holds: the width that leaves the least empty beside the plot.
      const settled = held ?? tried.sort((x, y) => x.slack - y.slack)[0];
      if (!settled) continue;
      const { furniture, room, plot } = settled;
      const drawing = { width: Math.round(Math.max(plot.width + furniture.width, settled.width)), height: Math.round(plot.height + furniture.height) };
      const fill = (plot.width * plot.height) / (sf.width * sf.height);
      const house = !variant.edge || variant.edge === houseEdge;
      const score = fill - (house ? 0 : DEPARTURE) - (variant.short ? SHORTENED : 0) - (variant.titleScale < 1 ? TITLE_DOWN : 0) - (held ? 0 : STICKS_OUT);
      arrangements.push({ ...variant, furniture, room, plot, drawing, fill, score, house, rounds: layouts, holds: Boolean(held) });
    }
    arrangements.sort((x, y) => y.score - x.score);
    const best = arrangements[0];
    const chosenInput = best ? withOptions({
      ...inputFor(c, t, k, b, tt, best.drawing, best.edge),
    }, {
      canvasFit: 'off',
      facetFixedPadding: { width: Math.max(0, Math.round(best.furniture.width - GAP)), height: Math.max(0, Math.round(best.furniture.height - GAP)) },
      ...(best.short || best.titleScale < 1 ? { canvasTreatment: { ...(best.short ? { names: { keyWidth: 120 } } : {}), ...(best.titleScale < 1 ? { titleScale: best.titleScale } : {}) } } : {}),
    }) : undefined;
    const chosenSpec: any = chosenInput ? assembleVegaLite(chosenInput) : undefined;
    return {
      window, range, banked, arrangements, best, houseEdge,
      current: { input: base, plot: { width: Math.round(currentSpec._width), height: Math.round(currentSpec._height) } },
      chosen: chosenInput && { input: chosenInput, plot: { width: Math.round(chosenSpec._width), height: Math.round(chosenSpec._height) } },
    };
  }, [settings, shapeClass]);

  const wraps = useMemo(() => ({ grid: GRID_RANGE, options: chooseWrap(panels, result.range.ideal, GRID_RANGE).slice(0, 4) }), [panels, result.range.ideal]);

  const cell: CSSProperties = { padding: '3px 8px', borderBottom: `1px solid ${siteTheme.border}`, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
  const label: CSSProperties = { display: 'grid', gap: 4, fontSize: 12 };
  const fmt = (s: Size) => `${s.width}×${s.height}`;
  const ratio = (value: number) => value.toFixed(2);

  return (
    <section style={{ padding: '4px 0 40px', fontSize: 13 }}>
      <h1 style={{ margin: '0 0 6px' }}>Plot shape and surface</h1>
      <p style={{ maxWidth: 920, margin: '0 0 18px', lineHeight: 1.6, fontSize: 14, color: '#3a3f45' }}>
        The plot&apos;s shape is the layout&apos;s first criterion: every later decision (steps, stretch, where the keys go, how much a
        headline may take) works inside it. Section 1 is the rule; section 2 runs it on a real chart.
      </p>
      <ShapeWindowSection />
      <h2 style={{ fontSize: 18, margin: '0 0 6px' }}>2 · The rule at work on a real chart</h2>
      <p style={{ maxWidth: 920, margin: '0 0 14px', lineHeight: 1.6, fontSize: 14, color: '#3a3f45' }}>
        For each arrangement of the key, the furniture is measured with the engine; the plot takes the ratio the rule gives the room
        that is left (its class&apos;s window, set by the base), and what is left over is trimmed. The parts spanning the chart (headline,
        keys above or below) wrap to the trimmed width, never stick out past it.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 20px', alignItems: 'end', marginBottom: 14 }}>
        <label style={label}>Chart<select value={chart} onChange={(e) => setChart(e.target.value as ChartId)}>{CHARTS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label style={label}>Theme<select value={theme} onChange={(e) => setTheme(e.target.value)}>{THEMES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label style={label}>Key<select value={keys} onChange={(e) => setKeys(e.target.value as Keys)}>{Object.keys(KEYS).map((k) => <option key={k}>{k}</option>)}</select></label>
        {(chart === 'bar' || chart === 'hbar') && <label style={label}>Bands: {bands}<input type="range" min={2} max={12} value={bands} onChange={(e) => setBands(Number(e.target.value))} /></label>}
        <label style={{ ...label, display: 'flex', alignItems: 'center', gap: 6 }}><input type="checkbox" checked={title} onChange={(e) => setTitle(e.target.checked)} /> Headline</label>
        <label style={label}>Base width: {base.width}<input type="range" min={160} max={1000} value={base.width} onChange={(e) => setBase({ ...base, width: Number(e.target.value) })} /></label>
        <label style={label}>Base height: {base.height}<input type="range" min={80} max={800} value={base.height} onChange={(e) => setBase({ ...base, height: Number(e.target.value) })} /></label>
        <label style={label}>Canvas width: {surface.width}<input type="range" min={240} max={1000} value={surface.width} onChange={(e) => setSurface({ ...surface, width: Number(e.target.value) })} /></label>
        <label style={label}>Canvas height: {surface.height}<input type="range" min={120} max={800} value={surface.height} onChange={(e) => setSurface({ ...surface, height: Number(e.target.value) })} /></label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, alignItems: 'flex-start' }}>
        <div style={{ fontSize: 13, lineHeight: 1.7, minWidth: 240 }}>
          <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>This chart&apos;s window</h3>
          <div>{SHAPE_RULES[shapeClass].label} · range {SHAPE_RULES[shapeClass].lo} – {SHAPE_RULES[shapeClass].hi}{shapeClass === 'band' ? ' per band' : ''}</div>
          <div>Base {base.width} × {base.height} → window <strong>{ratio(result.window.min)} – {ratio(result.window.max)}</strong>{shapeClass === 'band' ? ' per band' : ''}</div>
          {shapeClass === 'band' && <div>In the plot&apos;s own ratio, {bands} bands: {ratio(result.range.min)} – {ratio(result.range.max)}</div>}
          {result.banked !== undefined && <div>Banking asks {ratio(result.banked)} → ideal {ratio(result.window.ideal)}</div>}
          <div>Canvas {ratio(surface.width / surface.height)} · house key edge: {result.houseEdge ?? 'none'}</div>
        </div>

        <div>
          <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Arrangements</h3>
          <table style={{ borderCollapse: 'collapse', fontSize: 12 }} data-arrangements>
            <thead><tr>{['', 'key', 'names', 'headline', 'furniture w × h', 'room', 'plot', 'ratio', 'drawn (trimmed)', 'layouts', 'fills', 'score'].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
            <tbody>
              {result.arrangements.map((a, i) => (
                <tr key={`${a.edge}-${a.short}-${a.titleScale}`} style={{ background: i === 0 ? '#eef4ff' : undefined }}>
                  <td style={cell}><Schematic surface={surface} arrangement={a} scale={0.16} /></td>
                  <td style={cell}>{a.edge ?? '—'}{a.house ? '' : ' ·dep'}</td>
                  <td style={cell}>{a.edge ? (a.short ? 'short' : 'full') : '—'}</td>
                  <td style={cell}>{settings.title ? (a.titleScale < 1 ? `× ${a.titleScale}` : 'full') : '—'}</td>
                  <td style={cell}>{Math.round(a.furniture.width)} × {Math.round(a.furniture.height)}</td>
                  <td style={cell}>{fmt({ width: Math.round(a.room.width), height: Math.round(a.room.height) })}</td>
                  <td style={cell}>{fmt(a.plot)}</td>
                  <td style={{ ...cell, color: outside(a.room.width / a.room.height, result.range) ? '#9a6700' : undefined }}>{ratio(a.plot.ratio)}</td>
                  <td style={cell}>{fmt(a.drawing)}</td>
                  <td style={{ ...cell, color: a.holds ? undefined : siteTheme.error }}>{a.rounds}{a.holds ? '' : ' · sticks out'}</td>
                  <td style={cell}>{Math.round(a.fill * 100)}%</td>
                  <td style={cell}><strong>{a.score.toFixed(3)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ fontSize: 11, color: siteTheme.textMuted, margin: '6px 0 0', maxWidth: 640 }}>
            Score = the share of the surface the plot fills, less {DEPARTURE} for leaving the house&apos;s key edge (·dep), {SHORTENED} for
            shortened names and {TITLE_DOWN} for a headline a size down. A ratio in amber means the room&apos;s own ratio lay past the window: the plot followed it slowly (β) and the rest is trimmed.
            The headline and any key above or below span the drawing, so they are wrapped to the trimmed width, not the surface&apos;s, and
            measured again (layouts): a narrower plot wraps them to more lines, which takes height from the plot. The drawing takes the
            widest width at which the plot fills what they span; an arrangement with none sticks out and costs {STICKS_OUT}.
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, marginTop: 20, alignItems: 'flex-start' }}>
        <figure style={{ margin: 0 }}>
          <figcaption style={{ fontSize: 12, marginBottom: 4 }}><strong>Current Flint</strong> · plot {fmt(result.current.plot)} ({ratio(result.current.plot.width / result.current.plot.height)})</figcaption>
          <div style={{ outline: `1px dashed ${siteTheme.error}`, width: surface.width, minHeight: surface.height }}>
            <FlintView spec={result.current.input} renderer="svg" />
          </div>
        </figure>
        {result.chosen && result.best && (
          <figure style={{ margin: 0 }}>
            <figcaption style={{ fontSize: 12, marginBottom: 4 }}>
              <strong>The model&apos;s choice, drawn by Flint</strong> · key {result.best.edge ?? 'none'}{result.best.short ? ', names shortened' : ''}{result.best.titleScale < 1 ? ', headline a size down' : ''} · plot planned {fmt(result.best.plot)}, drawn {fmt(result.chosen.plot)}
            </figcaption>
            <div style={{ outline: `1px dashed ${siteTheme.error}`, width: surface.width, minHeight: surface.height }}>
              <FlintView spec={result.chosen.input} renderer="svg" />
            </div>
          </figure>
        )}
      </div>

      <div style={{ marginTop: 24 }}>
        <h3 style={{ fontSize: 15, margin: '0 0 6px' }}>Facets: the grid rule chooses the wrap</h3>
        <label style={label}>Panels: {panels}<input type="range" min={2} max={12} value={panels} onChange={(e) => setPanels(Number(e.target.value))} style={{ width: 200 }} /></label>
        <p style={{ fontSize: 12, margin: '6px 0' }}>Each panel at this plot&apos;s ideal ({ratio(result.range.ideal)}); the grid rule&apos;s ideal {ratio(wraps.grid.ideal)} ({ratio(wraps.grid.min)} – {ratio(wraps.grid.max)}).</p>
        <div style={{ display: 'flex', gap: 22, flexWrap: 'wrap' }}>
          {wraps.options.map((option, index) => {
            const cellW = 120 / Math.max(option.columns, option.rows * result.range.ideal);
            const w = cellW;
            const h = cellW / result.range.ideal;
            return (
              <figure key={option.columns} style={{ margin: 0, fontSize: 11 }}>
                <svg width={option.columns * (w + 3) + 2} height={option.rows * (h + 3) + 2}>
                  {Array.from({ length: panels }, (_, p) => (
                    <rect key={p} x={1 + (p % option.columns) * (w + 3)} y={1 + Math.floor(p / option.columns) * (h + 3)} width={w} height={h} fill={index === 0 ? '#cfe0fb' : '#eceff3'} stroke={index === 0 ? '#2f6fdb' : '#c7ccd3'} />
                  ))}
                </svg>
                <figcaption>{option.columns} × {option.rows} · grid {ratio(option.ratio)}{index === 0 ? ' · chosen' : ''}</figcaption>
              </figure>
            );
          })}
        </div>
      </div>
    </section>
  );
}

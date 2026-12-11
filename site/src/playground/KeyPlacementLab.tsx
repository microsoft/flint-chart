import { useCallback, useDeferredValue, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import './key-placement-lab.css';

const THEMES = ['datawrapper', 'nyt', 'bbc', 'economist', 'swiss', 'pop', 'apple', 'unthemed'];
const CHARTS = [
  { id: 'line', label: 'Line', type: 'Line Chart' },
  { id: 'stacked', label: 'Stacked bar', type: 'Stacked Bar Chart' },
  { id: 'scatter', label: 'Scatter', type: 'Scatter Plot' },
] as const;
type ChartId = typeof CHARTS[number]['id'];

/** The house's own key edges, or an override of `legend.placement`. */
const PLACEMENTS: Array<{ id: string; label: string; edges?: string[] }> = [
  { id: 'house', label: 'House default' },
  { id: 'top', label: 'top', edges: ['top'] },
  { id: 'right', label: 'right', edges: ['right'] },
  { id: 'bottom', label: 'bottom', edges: ['bottom'] },
  { id: 'top-right', label: 'top, right', edges: ['top', 'right'] },
  { id: 'end-top', label: 'seriesEnd, top', edges: ['seriesEnd', 'top'] },
];

const WORDS = [
  'Northern', 'coastal', 'region', 'services', 'and', 'related', 'industries', 'production', 'transport',
  'material', 'moving', 'office', 'occupations', 'management', 'professional', 'construction', 'maintenance',
  'sales', 'public', 'administration', 'health', 'care', 'education', 'finance', 'insurance', 'retail',
];
const LEADS = ['Alpha', 'Bravo', 'Cedar', 'Delta', 'Ember', 'Fjord', 'Grove', 'Harbor', 'Indigo', 'Juniper',
  'Kestrel', 'Lumen', 'Meadow', 'Nimbus', 'Orchid', 'Pine', 'Quartz', 'Ridge', 'Sable', 'Tundra'];

/**
 * `count` distinct names of about `length` characters, whole words, each led by its own word. Varied
 * names run from half to one and a half times the length, so a key holds short and long names alike.
 */
function seriesNames(count: number, length: number, vary: boolean): string[] {
  return Array.from({ length: count }, (_, index) => {
    const target = vary ? Math.max(3, Math.round(length * (0.5 + ((index * 7) % 11) / 10))) : length;
    let name = LEADS[index % LEADS.length] + (index >= LEADS.length ? ` ${Math.floor(index / LEADS.length) + 1}` : '');
    for (let word = index; name.length < target; word += 3) name += ` ${WORDS[word % WORDS.length]}`;
    return name.length > target + 4 && name.lastIndexOf(' ') > 2 ? name.slice(0, name.lastIndexOf(' ')) : name;
  });
}

function rows(chart: ChartId, names: string[]): Record<string, unknown>[] {
  if (chart === 'line') {
    return names.flatMap((series, s) => Array.from({ length: 24 }, (_, m) => ({
      month: `${2024 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`,
      series, value: 20 + s * 6 + 10 * Math.sin((m + s * 2) / 3) + ((m * 7 + s * 13) % 9),
    })));
  }
  if (chart === 'stacked') {
    return names.flatMap((series, s) => ['North', 'South', 'East', 'West', 'Central', 'Overseas'].map((region, r) => ({
      region, series, value: 10 + ((s * 17 + r * 11) % 23),
    })));
  }
  return names.flatMap((series, s) => Array.from({ length: 15 }, (_, i) => ({
    series, x: 10 + ((i * 37 + s * 11) % 90), y: 5 + ((i * 53 + s * 29) % 80),
  })));
}

interface LabSettings {
  chart: ChartId; theme: string; placement: string; count: number; length: number; vary: boolean;
  headline: boolean; canvas: { width: number; height: number }; baseFollows: boolean;
  base: { width: number; height: number }; maxStretch: number;
}

function chartInput(s: LabSettings): ChartAssemblyInput {
  const names = seriesNames(s.count, s.length, s.vary);
  const edges = PLACEMENTS.find((p) => p.id === s.placement)?.edges;
  const theme = s.theme === 'unthemed' ? undefined : edges ? { extends: s.theme, legend: { placement: edges } } : s.theme;
  const encodings = s.chart === 'line' ? { x: 'month', y: 'value', color: 'series' }
    : s.chart === 'stacked' ? { x: 'region', y: 'value', color: 'series' }
      : { x: 'x', y: 'y', color: 'series' };
  return {
    data: { values: rows(s.chart, names) },
    semantic_types: { month: 'YearMonth', region: 'Category', series: 'Category', value: 'Quantity', x: 'Quantity', y: 'Quantity' },
    ...(theme ? { theme_spec: theme as ChartAssemblyInput['theme_spec'] } : {}),
    options: { addTooltips: false, maxStretch: s.maxStretch },
    chart_spec: {
      chartType: CHARTS.find((c) => c.id === s.chart)!.type,
      encodings,
      ...(s.headline ? { title: 'How the key moves as the canvas changes', subtitle: 'Drag the canvas corner; the key goes where the plot keeps the most room' } : {}),
      baseSize: s.baseFollows ? s.canvas : s.base,
      canvasSize: s.canvas,
    },
  };
}

interface Readout {
  plot?: { width: number; height: number };
  keys: Array<{ field?: string; orient: string; width: number; height: number }>;
  notes: Array<{ code: string; message: string }>;
  error?: string;
}

/** What the plan decided about the keys and the fit, read off the assembled spec. */
function readout(input: ChartAssemblyInput): Readout {
  try {
    const spec: any = assembleVegaLite(input);
    const notes = [...(spec._theme?.report ?? []), ...(spec._warnings ?? [])]
      .filter((entry: any) => /key|legend|canvas|series|end-label|seriesEnd/i.test(`${entry.code} ${entry.path ?? ''}`))
      .map((entry: any) => ({ code: entry.code, message: entry.message }));
    return {
      plot: typeof spec._width === 'number' ? { width: Math.round(spec._width), height: Math.round(spec._height) } : undefined,
      keys: (spec._legendLayout?.legends ?? []).map((key: any) => ({ field: key.field, orient: key.orient, width: Math.round(key.width), height: Math.round(key.height) })),
      notes,
    };
  } catch (error) {
    return { keys: [], notes: [], error: error instanceof Error ? error.message : String(error) };
  }
}

function Slider({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  return (
    <label className="kpl-control">
      <span>{label}: <strong>{value}</strong></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ id: T; label: string }>; onChange: (value: T) => void }) {
  return (
    <label className="kpl-control">
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
      </select>
    </label>
  );
}

const MIN_CANVAS = { width: 160, height: 120 };

/** A canvas box resized by dragging its right edge, bottom edge or corner. */
function useCanvasDrag(canvas: { width: number; height: number }, setCanvas: (size: { width: number; height: number }) => void) {
  const start = useRef<{ x: number; y: number; width: number; height: number; axes: 'x' | 'y' | 'xy' } | null>(null);
  const onPointerDown = (axes: 'x' | 'y' | 'xy') => (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY, ...canvas, axes };
  };
  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const from = start.current;
    if (!from) return;
    setCanvas({
      width: from.axes === 'y' ? from.width : Math.max(MIN_CANVAS.width, Math.round(from.width + event.clientX - from.x)),
      height: from.axes === 'x' ? from.height : Math.max(MIN_CANVAS.height, Math.round(from.height + event.clientY - from.y)),
    });
  };
  const onPointerUp = () => { start.current = null; };
  return { onPointerDown, onPointerMove, onPointerUp };
}

export function KeyPlacementLab() {
  const [chart, setChart] = useState<ChartId>('line');
  const [theme, setTheme] = useState('datawrapper');
  const [placement, setPlacement] = useState('house');
  const [count, setCount] = useState(5);
  const [length, setLength] = useState(30);
  const [vary, setVary] = useState(true);
  const [headline, setHeadline] = useState(true);
  const [canvas, setCanvas] = useState({ width: 600, height: 450 });
  const [baseFollows, setBaseFollows] = useState(false);
  const [base, setBase] = useState({ width: 400, height: 300 });
  const [maxStretch, setMaxStretch] = useState(1.5);
  const drag = useCanvasDrag(canvas, setCanvas);

  const settings = useDeferredValue<LabSettings>({ chart, theme, placement, count, length, vary, headline, canvas, baseFollows, base, maxStretch });
  // One spec per settings, so the chart mounts once per change.
  const input = useMemo(() => chartInput(settings), [settings]);
  const decided = useMemo(() => readout(input), [input]);
  const names = useMemo(() => seriesNames(count, length, vary), [count, length, vary]);

  // The drawing and its keys as rendered, to show where they run past the canvas or the plan's estimate.
  const [drawn, setDrawn] = useState<{ width: number; height: number; keys: Array<{ width: number; height: number }> } | null>(null);
  const mount = useRef<HTMLDivElement>(null);
  const onRender = useCallback(() => {
    const svg = mount.current?.querySelector('svg');
    if (!svg) return;
    const width = Math.round(Number(svg.getAttribute('width')) || svg.getBoundingClientRect().width);
    const height = Math.round(Number(svg.getAttribute('height')) || svg.getBoundingClientRect().height);
    const keys = [...svg.querySelectorAll<SVGGraphicsElement>('g.role-legend')].map((group) => {
      const box = group.getBBox();
      return { width: Math.round(box.width), height: Math.round(box.height) };
    });
    setDrawn((previous) => (previous && previous.width === width && previous.height === height
      && JSON.stringify(previous.keys) === JSON.stringify(keys) ? previous : { width, height, keys }));
  }, []);
  const overflow = drawn && (drawn.width > canvas.width + 1 || drawn.height > canvas.height + 1);

  return (
    <section className="kpl">
      <header>
        <h1>Key placement</h1>
        <p>
          Drag the dashed canvas by its right edge, bottom edge or corner. The chart is laid out for that
          canvas (<code>canvasSize</code>); its base size is fixed below, or follows the canvas. Set how many
          entries the key has and how long their names are, and the house edges it may use, to see where the
          key goes and what the plot keeps.
        </p>
      </header>

      <div className="kpl-controls">
        <Select label="Chart" value={chart} options={CHARTS.map(({ id, label }) => ({ id, label }))} onChange={setChart} />
        <Select label="Theme" value={theme} options={THEMES.map((id) => ({ id, label: id }))} onChange={setTheme} />
        <Select label="legend.placement" value={placement} options={PLACEMENTS.map(({ id, label }) => ({ id, label }))} onChange={setPlacement} />
        <Slider label="Key entries" value={count} min={1} max={20} onChange={setCount} />
        <Slider label="Name length (chars)" value={length} min={3} max={60} onChange={setLength} />
        <label className="kpl-check"><input type="checkbox" checked={vary} onChange={(event) => setVary(event.target.checked)} /> Vary lengths</label>
        <label className="kpl-check"><input type="checkbox" checked={headline} onChange={(event) => setHeadline(event.target.checked)} /> Headline + subtitle</label>
      </div>
      <div className="kpl-controls">
        <Slider label="Canvas width" value={canvas.width} min={MIN_CANVAS.width} max={1200} onChange={(width) => setCanvas({ ...canvas, width })} />
        <Slider label="Canvas height" value={canvas.height} min={MIN_CANVAS.height} max={900} onChange={(height) => setCanvas({ ...canvas, height })} />
        <label className="kpl-check"><input type="checkbox" checked={baseFollows} onChange={(event) => setBaseFollows(event.target.checked)} /> Base size = canvas</label>
        <Slider label="Base width" value={baseFollows ? canvas.width : base.width} min={160} max={1200} onChange={(width) => { setBaseFollows(false); setBase({ ...base, width }); }} />
        <Slider label="Base height" value={baseFollows ? canvas.height : base.height} min={120} max={900} onChange={(height) => { setBaseFollows(false); setBase({ ...base, height }); }} />
        <Slider label="maxStretch" value={maxStretch} min={1} max={2.5} step={0.1} onChange={setMaxStretch} />
      </div>

      <div className="kpl-body">
        <div className="kpl-stage">
          <div className={`kpl-canvas${overflow ? ' kpl-overflow' : ''}`} style={{ width: canvas.width, height: canvas.height }}>
            <span className="kpl-canvas-label">canvas {canvas.width} × {canvas.height}</span>
            <div ref={mount} className="kpl-mount">
              <FlintView spec={input} renderer="svg" onRender={onRender} />
            </div>
            <div className="kpl-handle kpl-handle-x" onPointerDown={drag.onPointerDown('x')} onPointerMove={drag.onPointerMove} onPointerUp={drag.onPointerUp} />
            <div className="kpl-handle kpl-handle-y" onPointerDown={drag.onPointerDown('y')} onPointerMove={drag.onPointerMove} onPointerUp={drag.onPointerUp} />
            <div className="kpl-handle kpl-handle-xy" onPointerDown={drag.onPointerDown('xy')} onPointerMove={drag.onPointerMove} onPointerUp={drag.onPointerUp} />
          </div>
        </div>

        <aside className="kpl-readout">
          <h2>What the plan decided</h2>
          {decided.error ? <p className="kpl-error">{decided.error}</p> : (
            <dl>
              <dt>Key</dt>
              <dd>{decided.keys.length
                ? decided.keys.map((key, index) => {
                  const rendered = drawn?.keys?.[index];
                  const off = rendered && (Math.abs(rendered.width - key.width) > 8 || Math.abs(rendered.height - key.height) > 8);
                  return (
                    <div key={index}>
                      <strong>{key.orient}</strong> · planned {key.width} × {key.height}px
                      {rendered && <span className={off ? 'kpl-warn' : undefined}> · drawn {rendered.width} × {rendered.height}px</span>}
                    </div>
                  );
                })
                : <em>no key drawn (names at the series ends, or none)</em>}</dd>
              <dt>Plot</dt>
              <dd>{decided.plot ? `${decided.plot.width} × ${decided.plot.height}px · ${Math.round(decided.plot.width * decided.plot.height / 1000)}k px²` : '—'}</dd>
              <dt>Drawing</dt>
              <dd>{drawn ? `${drawn.width} × ${drawn.height}px` : '—'}{overflow ? <span className="kpl-warn"> · runs past the canvas</span> : null}</dd>
              <dt>Notes</dt>
              <dd>{decided.notes.length
                ? <ul>{decided.notes.map((note, index) => <li key={index}><code>{note.code}</code> {note.message}</li>)}</ul>
                : <em>none: the key stands at the house&apos;s first edge</em>}</dd>
              <dt>Names</dt>
              <dd><ul className="kpl-names">{names.map((name) => <li key={name}>{name} <span>({name.length})</span></li>)}</ul></dd>
            </dl>
          )}
        </aside>
      </div>
    </section>
  );
}

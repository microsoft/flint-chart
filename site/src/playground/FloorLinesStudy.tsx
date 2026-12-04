/**
 * Lines at the floor: where a value axis closes (zero, a floor), several lines can claim the same place:
 * the theme's baseline, the house's zero rule, the perpendicular axis line, the gridline at zero and the
 * grid's stub into the label gutter. Vega sets axis lines and gridlines half a pixel off the integer for
 * crispness and rule marks on it, so two that "coincide" are drawn side by side: a double line. This
 * study draws each case as Vega draws it, magnifies the zero corner at the screen's pixel density, and
 * lists every line found there.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { expressionInterpreter } from 'vega-interpreter';
import { PREVIEW_CASES } from '../shared/preview-cases';
import { STYLE_GUIDE_THEMES } from './new-theme-test/themes';

export type Floor = 'bottom' | 'left';

/** The charts: each closes its value axis a different way. */
const CHARTS: { id: string; label: string; floor: Floor; input: () => Omit<ChartAssemblyInput, 'theme_spec'> }[] = [
  {
    id: 'line-zero', label: 'Line from zero', floor: 'bottom',
    input: () => fromCase('us-unemployment'),
  },
  {
    id: 'columns', label: 'Columns', floor: 'bottom',
    input: () => fromCase('medals-grouped'),
  },
  {
    id: 'bars', label: 'Horizontal bars', floor: 'left',
    input: () => fromCase('population'),
  },
  {
    id: 'signed', label: 'Signed columns (zero inside)', floor: 'bottom',
    input: () => fromCase('temp-anomaly'),
  },
  {
    id: 'scatter', label: 'Scatter from (0, 0)', floor: 'bottom',
    input: () => ({
      data: { values: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, spend: 2 + ((i * 37) % 95), reach: 4 + ((i * 53) % 88) })) },
      semantic_types: { spend: 'Quantity', reach: 'Quantity', id: 'Category' },
      chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'spend', y: 'reach', detail: 'id' }, title: 'Reach by spend' },
    }),
  },
];

export function fromCase(id: string): Omit<ChartAssemblyInput, 'theme_spec'> {
  const c = PREVIEW_CASES.find((p) => p.id === id)!;
  return {
    data: { values: c.data },
    semantic_types: c.semantic_types,
    chart_spec: { chartType: c.chartType, encodings: c.encodings as any, title: c.title, ...(c.chartProperties ? { chartProperties: c.chartProperties } : {}) },
  };
}

const house = (id: string) => STYLE_GUIDE_THEMES.find((t) => t.id === id)?.theme;

/** The themes: the four this came up in, houses that draw the floor differently, and a dark ground. */
export const THEMES: { id: string; label: string; note: string; theme: unknown }[] = [
  { id: 'who', label: 'WHO', note: 'heavier baseline over a thin axis line', theme: house('who') },
  { id: 'elastic', label: 'Elastic', note: 'hairline baseline, near-white axis line', theme: house('elastic') },
  { id: 'sprout-social', label: 'Sprout Social', note: '1.5px baseline, near-white axis line', theme: house('sprout-social') },
  { id: 'datawrapper', label: 'Datawrapper', note: 'black baseline, no axis line, grid stubs', theme: 'datawrapper' },
  { id: 'economist', label: 'Economist', note: 'the category axis line is the baseline', theme: 'economist' },
  { id: 'bbc', label: 'BBC', note: 'heavy rule at zero, no axis line', theme: 'bbc' },
  { id: 'powerbi', label: 'Power BI (dark)', note: 'quiet axis ink on a dark ground', theme: 'powerbi' },
  { id: 'morningstar', label: 'Morningstar', note: 'axis line on the bottom gridline', theme: house('morningstar') },
];

export interface Line { at: number; from: number; to: number; role: string; stroke: string; width: number; opacity: number; dash: boolean; zero: boolean }

/** What sits at 0 in the label gutter: the gridline carried on (Flint's extension) or the house's own tick. */
interface Gutter { at: number; kind: 'grid extension' | 'house tick'; stroke: string; width: number; dash: boolean }

/** Where the plot's origin lands on the drawn canvas: Vega's origin plus the view's padding around it. */
export function canvasOrigin(view: View): [number, number] {
  const [ox, oy] = view.origin();
  const pad = (view as any).padding() ?? {};
  return [ox + (pad.left ?? 0), oy + (pad.top ?? 0)];
}

/** The value axis's tick at 0, if drawn; `extension` says whether the spec made it the gridline's extension. */
function gutterAt(view: View, floor: Floor, extension: boolean): Gutter | undefined {
  const [ox, oy] = canvasOrigin(view);
  let found: Gutter | undefined;
  const visit = (item: any, px: number, py: number) => {
    if (found) return;
    const x = px + (item.x ?? 0);
    const y = py + (item.y ?? 0);
    if (item.mark?.role === 'axis-tick' && item.datum?.value === 0) {
      const alongX = item.x2 != null && (item.y2 == null || Math.abs(item.y2 - (item.y ?? 0)) < 0.01);
      const alongY = item.y2 != null && (item.x2 == null || Math.abs(item.x2 - (item.x ?? 0)) < 0.01);
      const shown = (item.opacity ?? 1) > 0 && (item.strokeOpacity ?? 1) > 0 && item.stroke && item.stroke !== 'transparent' && (item.strokeWidth ?? 1) > 0;
      if ((floor === 'bottom' ? alongX : alongY) && shown) {
        found = { at: floor === 'bottom' ? y : x, kind: extension ? 'grid extension' : 'house tick', stroke: item.stroke, width: item.strokeWidth ?? 1, dash: Boolean(item.strokeDash?.length) };
        return;
      }
    }
    const group = item.mark?.marktype === 'group';
    for (const child of item.items ?? []) visit(child, group ? x : px, group ? y : py);
  };
  visit((view.scenegraph() as any).root, ox, oy);
  return found;
}

/** Every straight line Vega draws across the plot (horizontal where the floor is the bottom, vertical where it is the left). */
export function linesIn(view: View, floor: Floor): Line[] {
  const [ox, oy] = canvasOrigin(view);
  const out: Line[] = [];
  const visit = (item: any, px: number, py: number) => {
    const x = px + (item.x ?? 0);
    const y = py + (item.y ?? 0);
    const type = item.mark?.marktype;
    const role: string = item.mark?.role ?? '';
    if (type === 'rule' && role !== 'axis-tick') {
      const x2 = item.x2 != null ? px + item.x2 : x;
      const y2 = item.y2 != null ? py + item.y2 : y;
      const shown = (item.opacity ?? 1) > 0 && (item.strokeOpacity ?? 1) > 0 && item.stroke && item.stroke !== 'transparent' && (item.strokeWidth ?? 1) > 0;
      const across = floor === 'bottom' ? Math.abs(y2 - y) < 0.01 && Math.abs(x2 - x) > 30 : Math.abs(x2 - x) < 0.01 && Math.abs(y2 - y) > 30;
      if (shown && across) {
        out.push({
          at: floor === 'bottom' ? y : x,
          from: floor === 'bottom' ? Math.min(x, x2) : Math.min(y, y2),
          to: floor === 'bottom' ? Math.max(x, x2) : Math.max(y, y2),
          role: role === 'mark' ? 'rule mark' : role.replace('axis-', 'axis '),
          stroke: item.stroke, width: item.strokeWidth ?? 1, opacity: (item.opacity ?? 1) * (item.strokeOpacity ?? 1), dash: Boolean(item.strokeDash?.length),
          zero: role === 'axis-grid' && item.datum?.value === 0,
        });
      }
    }
    const group = type === 'group';
    for (const child of item.items ?? []) visit(child, group ? x : px, group ? y : py);
  };
  visit((view.scenegraph() as any).root, ox, oy);
  return out;
}

/** Where zero is drawn: the zero gridline or tick if the axis has one, else the floor (the lowest or leftmost line). */
function zeroAt(view: View, floor: Floor, lines: Line[]): { at: number; from?: number; to?: number } | undefined {
  const [ox, oy] = canvasOrigin(view);
  let found: { at: number; from?: number; to?: number } | undefined;
  const visit = (item: any, px: number, py: number) => {
    if (found !== undefined) return;
    const x = px + (item.x ?? 0);
    const y = py + (item.y ?? 0);
    const role: string = item.mark?.role ?? '';
    if ((role === 'axis-grid' || role === 'axis-tick') && item.datum?.value === 0) {
      // The value axis's own items at 0 run across it: along x where the floor is the bottom, along y where it is the left.
      const alongX = item.x2 != null && (item.y2 == null || Math.abs(item.y2 - (item.y ?? 0)) < 0.01);
      const alongY = item.y2 != null && (item.x2 == null || Math.abs(item.x2 - (item.x ?? 0)) < 0.01);
      if (floor === 'bottom' ? alongX : alongY) {
        // A gridline spans the plot: its ends are the plot's. A tick does not.
        const grid = role === 'axis-grid';
        found = floor === 'bottom'
          ? { at: y, ...(grid ? { from: Math.min(x, px + item.x2), to: Math.max(x, px + item.x2) } : {}) }
          : { at: x, ...(grid ? { from: Math.min(y, py + item.y2), to: Math.max(y, py + item.y2) } : {}) };
        return;
      }
    }
    const group = item.mark?.marktype === 'group';
    for (const child of item.items ?? []) visit(child, group ? x : px, group ? y : py);
  };
  visit((view.scenegraph() as any).root, ox, oy);
  if (found !== undefined) return found;
  if (!lines.length) return undefined;
  return { at: floor === 'bottom' ? Math.max(...lines.map((l) => l.at)) : Math.min(...lines.map((l) => l.at)) };
}

/** `corner` is where zero meets the plot's start: the left end of a bottom floor, the bottom end of a left one. */
interface Drawn { svg: string; canvas: HTMLCanvasElement; lines: Line[]; gutter?: Gutter; at?: number; corner: number; scale: number }

async function draw(input: ChartAssemblyInput, floor: Floor): Promise<Drawn> {
  const spec = JSON.parse(JSON.stringify(assembleVegaLite(input), (key, value) => (key.startsWith('_') ? undefined : value)));
  const extension = Boolean(spec.usermeta?.flintGridExtension?.[floor === 'bottom' ? 'y' : 'x']);
  const view = new View(parse(compile(spec).spec, undefined, { ast: true }), { renderer: 'none', expr: expressionInterpreter });
  await view.runAsync();
  const scale = Math.max(2, Math.round(window.devicePixelRatio || 1));
  const [svg, canvas] = await Promise.all([view.toSVG(), view.toCanvas(scale) as Promise<HTMLCanvasElement>]);
  const all = linesIn(view, floor);
  const zero = zeroAt(view, floor, all);
  const near = zero === undefined ? [] : all.filter((l) => Math.abs(l.at - zero.at) <= 1.5);
  const from = zero?.from ?? (near.length ? Math.min(...near.map((l) => l.from)) : 0);
  const to = zero?.to ?? (near.length ? Math.max(...near.map((l) => l.to)) : 0);
  const gutter = gutterAt(view, floor, extension);
  view.finalize();
  return { svg, canvas, lines: near.sort((a, b) => a.at - b.at), gutter, at: zero?.at, corner: floor === 'bottom' ? from : to, scale };
}

/** Two or more lines visible at zero, not on the same pixel: the eye reads them as a double line. */
function verdict(lines: Line[], gutter?: Gutter): { tone: 'ok' | 'warn'; text: string } {
  // The piece in the gutter must continue the line it meets: same row, same ink.
  const line = lines[lines.length - 1];
  if (gutter && line && Math.abs(gutter.at - line.at) > 0.01) {
    return { tone: 'warn', text: `stitch: ${gutter.kind} ${Math.abs(gutter.at - line.at).toFixed(2)}px off the line` };
  }
  if (gutter && line && gutter.stroke.toLowerCase() !== line.stroke.toLowerCase()) {
    return { tone: 'warn', text: `ink break: ${gutter.kind} in ${gutter.stroke} meets the line in ${line.stroke}` };
  }
  if (!lines.length) return { tone: 'ok', text: 'no line at zero' };
  const offsets = [...new Set(lines.map((l) => l.at.toFixed(2)))];
  if (offsets.length > 1) {
    const gap = Math.abs(lines[lines.length - 1].at - lines[0].at);
    return { tone: 'warn', text: `double: ${lines.length} lines ${gap.toFixed(1)}px apart` };
  }
  return lines.length > 1
    ? { tone: 'ok', text: `${lines.length} lines on one pixel row: the last drawn shows` }
    : { tone: 'ok', text: 'one line' };
}

const ZOOM = 7;
const CROP = { along: 70, across: 12 };

function Magnifier({ drawn, floor }: { drawn: Drawn; floor: Floor }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const target = ref.current;
    if (!target || drawn.at === undefined) return;
    const s = drawn.scale;
    const centre = drawn.at;
    // The bottom-left corner either way: zero's line, the plot's start, and the labels' gutter beside them.
    const [sx, sy, sw, sh] = floor === 'bottom'
      ? [(drawn.corner - 24) * s, (centre - CROP.across) * s, CROP.along * s, CROP.across * 2 * s]
      : [(centre - 24) * s, (drawn.corner - 20) * s, CROP.along * s, 32 * s];
    target.width = sw * ZOOM / s;
    target.height = sh * ZOOM / s;
    const ctx = target.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(drawn.canvas, sx, sy, sw, sh, 0, 0, target.width, target.height);
  }, [drawn, floor]);
  if (drawn.at === undefined) return <p className="floor-muted">No zero found.</p>;
  return <canvas ref={ref} className="floor-zoom" />;
}

function Cell({ chart, theme }: { chart: (typeof CHARTS)[number]; theme: (typeof THEMES)[number] }) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [drawn, setDrawn] = useState<Drawn | { error: string }>();
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setVisible(true); observer.disconnect(); } }, { rootMargin: '300px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const input = useMemo(() => {
    const base = chart.input();
    return { ...base, chart_spec: { ...base.chart_spec, baseSize: { width: 300, height: 200 } }, theme_spec: theme.theme as any, options: { addTooltips: false } } as ChartAssemblyInput;
  }, [chart, theme]);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    draw(input, chart.floor).then((d) => { if (live) setDrawn(d); }, (e) => { if (live) setDrawn({ error: String(e?.message ?? e) }); });
    return () => { live = false; };
  }, [visible, input, chart.floor]);
  const result = drawn && 'svg' in drawn ? drawn : undefined;
  const v = result ? verdict(result.lines, result.gutter) : undefined;
  return (
    <div ref={host} className="floor-cell" data-floor-cell={`${theme.id}/${chart.id}`}>
      {!drawn && <p className="floor-muted">…</p>}
      {drawn && 'error' in drawn && <p className="floor-muted">Failed: {drawn.error}</p>}
      {result && (
        <>
          <div className="floor-chart" dangerouslySetInnerHTML={{ __html: result.svg }} />
          <Magnifier drawn={result} floor={chart.floor} />
          <p className={`floor-verdict floor-${v!.tone}`}>{v!.text}</p>
          <ul className="floor-lines">
            {result.lines.map((l, i) => (
              <li key={i}>
                <span className="floor-swatch" style={{ background: l.stroke }} />
                {l.role}{l.zero ? ' (0)' : ''} · {l.width}px{l.dash ? ' dashed' : ''} · {l.stroke} · {chart.floor === 'bottom' ? 'y' : 'x'} {l.at.toFixed(1)}
              </li>
            ))}
            {result.gutter && (
              <li className="floor-gutter">
                <span className="floor-swatch" style={{ background: result.gutter.stroke }} />
                {result.gutter.kind} at 0 · {result.gutter.width}px{result.gutter.dash ? ' dashed' : ''} · {result.gutter.stroke} · {chart.floor === 'bottom' ? 'y' : 'x'} {result.gutter.at.toFixed(1)}
              </li>
            )}
          </ul>
        </>
      )}
    </div>
  );
}

export function FloorLinesStudy() {
  return (
    <section className="floor-study" id="floor-lines">
      <h2>Lines at the floor</h2>
      <div className="floor-intro">
        <p>
          Where a value axis closes — at zero, or at a floor the chart starts from — several lines can claim the same place: the
          theme&apos;s <strong>baseline</strong>, the house&apos;s <strong>zero rule</strong>, the <strong>axis line</strong> of the
          other axis, the <strong>gridline at zero</strong> and the grid&apos;s <strong>stub</strong> into the label gutter. Vega sets
          axis lines and gridlines half a pixel off the integer, so a 1px line is crisp, and rule marks on the integer. Two that
          “coincide” are therefore drawn side by side: a thick or double line.
        </p>
        <p><strong>The rule Flint follows:</strong> one line marks a closed end.</p>
        <ol>
          <li>Where the house states a baseline and the other axis&apos;s line is at least as dark and as heavy, that axis line <em>is</em> the baseline: no rule is added, and the grid stub at 0 takes its ink.</li>
          <li>Where the baseline is the stronger line, it is drawn as a rule and the axis line yields along the floor; the gridline and stub at 0 give way under it, and the rule runs on into the gutter.</li>
          <li>Where zero is inside the plot (signed data), the zero rule stands at 0 and the floor keeps its own axis line: two places, two lines.</li>
          <li>A floor that is not zero takes no baseline (unless the house keeps its frame, <code>floating: &apos;keep&apos;</code>).</li>
        </ol>
        <p>
          <strong>In the gutter, two different things.</strong> A <em>gridline extension</em> is the gridline carried on past the
          plot to its label (houses that draw no ticks): it is drawn exactly as its gridline — ink, weight, dash — and where a rule
          takes the gridline&apos;s place at 0, the rule carries its own extension and the gridline&apos;s gives way. A <em>house
          tick</em> is the house&apos;s own mark with its own ink and length; how a tick at 0 should meet a baseline is a separate
          question, shown here but not yet decided.
        </p>
        <p>
          <strong>Rows.</strong> Vega rounds an axis&apos;s positions — ticks, gridlines, the axis line — to whole pixels before
          its half-pixel offset; a rule mark is not rounded. Flint sets its rules on the same half-pixel offset, so at a floor
          (a whole-pixel edge) they share the row. Where zero falls between pixels — zero inside the plot — a rule at 0 still
          lands a fraction of a pixel off the axis&apos;s row: flagged below as a stitch.
        </p>
        <p className="floor-muted">
          Each cell: the chart as Vega draws it, the zero corner magnified {ZOOM}× at the screen&apos;s pixel density, and every line
          found within 1.5px of zero. “Double” means two visible lines at different offsets.
        </p>
      </div>
      <div className="floor-grid" style={{ gridTemplateColumns: `160px repeat(${CHARTS.length}, minmax(220px, 1fr))` }}>
        <div />
        {CHARTS.map((chart) => <div key={chart.id} className="floor-col-head">{chart.label}</div>)}
        {THEMES.map((theme) => (
          <div key={theme.id} style={{ display: 'contents' }}>
            <div className="floor-row-head"><strong>{theme.label}</strong><span>{theme.note}</span></div>
            {CHARTS.map((chart) => <Cell key={chart.id} chart={chart} theme={theme} />)}
          </div>
        ))}
      </div>
    </section>
  );
}

/**
 * Left edges above the plot. A chart's header has several things that can start a line: the headline,
 * the deck, a row of keys, and below them the y labels and the plot. Flint sets the title block on the
 * drawing's edge (`layout.titleBlock.frame: 'content'`, the default) or the plot's (`'plot'`), but a row
 * of keys always starts at the plot (`legend.align` is measured along it). So the headline and the keys
 * share an edge only when nothing stands left of the plot: the gap between them is the y labels'
 * gutter, which a long tick label, a long category name or a rotated y title widens.
 *
 * This study draws each house with charts whose gutters differ, reads every left edge from Vega's
 * scenegraph, and marks them on the drawing.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { type ChartAssemblyInput } from 'flint-chart';
import { vegaLiteStages } from '../../../packages/flint-js/src/vegalite/assemble';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { expressionInterpreter } from 'vega-interpreter';
import { PREVIEW_CASES } from '../shared/preview-cases';
import { STYLE_GUIDE_THEMES } from './new-theme-test/themes';
import { canvasOrigin } from './FloorLinesStudy';
import './title-edges-lab.css';

const house = (id: string) => STYLE_GUIDE_THEMES.find((t) => t.id === id)?.theme;

const HOUSES: { id: string; label: string; note: string; theme: unknown }[] = [
  { id: 'kraft-heinz', label: 'Kraft Heinz', note: 'title at the drawing, key row at the plot', theme: house('kraft-heinz') },
  { id: 'mayo-clinic', label: 'Mayo Clinic', note: 'title at the drawing, key row at the plot', theme: house('mayo-clinic') },
  { id: 'nzz', label: 'NZZ', note: 'title at the drawing, key row at the plot', theme: house('nzz') },
  { id: 'semrush', label: 'Semrush', note: 'title at the drawing, key row at the plot', theme: house('semrush') },
  { id: 'usaid-oha', label: 'USAID OHA', note: 'series-end names on lines; key row elsewhere', theme: house('usaid-oha') },
  { id: 'michelin', label: 'Michelin', note: 'title at the drawing, key row at the plot', theme: house('michelin') },
  { id: 'justice-innovation-lab', label: 'Justice Innovation Lab', note: '`titleBlock.frame: plot`', theme: house('justice-innovation-lab') },
  { id: 'datawrapper', label: 'Datawrapper', note: 'preset; key on top', theme: 'datawrapper' },
  { id: 'economist', label: 'The Economist', note: 'preset; value labels at the right', theme: 'economist' },
  { id: 'bbc', label: 'BBC', note: 'preset; series-end, else top', theme: 'bbc' },
];

function fromCase(id: string): Omit<ChartAssemblyInput, 'theme_spec'> {
  const c = PREVIEW_CASES.find((p) => p.id === id)!;
  return {
    data: { values: c.data },
    semantic_types: c.semantic_types,
    chart_spec: { chartType: c.chartType, encodings: c.encodings as any, title: c.title, ...(c.chartProperties ? { chartProperties: c.chartProperties } : {}) },
  };
}

const INSTITUTIONS = ['Small business', 'Scientists', 'The military', 'The police', 'The Supreme Court', 'Congress'];
const RESPONSES = ['A great deal', 'Some', 'Not much', 'None at all'];

/** The charts: each leaves a gutter of a different width left of the plot. */
const CHARTS: { id: string; label: string; gutter: string; input: () => Omit<ChartAssemblyInput, 'theme_spec'> }[] = [
  { id: 'ev-share', label: 'EV share (lines)', gutter: 'short ticks: 0–100', input: () => fromCase('ev-share') },
  { id: 'medals', label: 'Medals (grouped bars)', gutter: 'short ticks: 0–40', input: () => fromCase('medals-grouped') },
  {
    id: 'visitors', label: 'Visitors (grouped bars)', gutter: 'long ticks: 0–40,000',
    input: () => ({
      data: { values: ['2021', '2022', '2023', '2024'].flatMap((Year, i) => ['Museum', 'Gallery', 'Garden'].map((Site, j) => ({ Year, Site, Visitors: 12000 + i * 6500 + j * 4300 + ((i * j * 1700) % 5000) }))) },
      semantic_types: { Year: 'Category', Site: 'Category', Visitors: 'Count' },
      chart_spec: { chartType: 'Grouped Bar Chart', encodings: { x: 'Year', y: 'Visitors', group: 'Site' }, title: 'Visitors by site and year' },
    }),
  },
  {
    id: 'confidence', label: 'Confidence (stacked bars)', gutter: 'long names down y',
    input: () => ({
      data: { values: INSTITUTIONS.flatMap((Institution, i) => RESPONSES.map((Response, j) => ({ Institution, Response, Share: [[42, 45, 10, 3], [39, 45, 12, 4], [32, 43, 18, 7], [26, 44, 21, 9], [18, 40, 27, 15], [8, 30, 38, 24]][i][j] }))) },
      semantic_types: { Institution: 'Category', Response: 'Category', Share: 'Percentage' },
      chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: 'Share', y: 'Institution', color: 'Response' }, title: 'Confidence in US institutions' },
    }),
  },
];

/** Every left edge the header and the plot start at, in the drawing's px; undefined where it is not drawn. */
interface Edges { headline?: number; deck?: number; key?: number; keyTop?: boolean; yLabels?: number; plot?: number; width: number }

function edgesOf(view: View): Edges {
  const [ox, oy] = canvasOrigin(view);
  const edges: Edges = { width: 0 };
  const min = (key: 'headline' | 'deck' | 'key' | 'yLabels', x: number) => { edges[key] = edges[key] === undefined ? x : Math.min(edges[key]!, x); };
  let box: { x: number; y: number; w: number; h: number } | undefined;
  const labels: Array<{ x: number; y: number }> = [];
  const keyItems: Array<{ x: number; y: number }> = [];
  const visit = (item: any, px: number, py: number, inLegend: boolean, parent?: { x: number; y: number; w: number; h: number }) => {
    const role: string = item.mark?.role ?? '';
    const group = item.mark?.marktype === 'group';
    const x = px + (item.x ?? 0);
    const y = py + (item.y ?? 0);
    const own = group && item.width > 0 && item.height > 0 && !/legend|title/.test(role) ? { x, y, w: item.width, h: item.height } : undefined;
    const here = own ?? parent;
    const legend = inLegend || role === 'legend';
    const b = item.bounds;
    if (b && Number.isFinite(b.x1) && !group) {
      // A drawn item's bounds sit in its group's frame.
      const left = px + b.x1;
      if (role === 'title-text') min('headline', left);
      else if (role === 'title-subtitle') min('deck', left);
      else if (legend && /legend-(symbol|label|title)/.test(role)) keyItems.push({ x: left, y: py + b.y1 });
      else if (role === 'axis-label') labels.push({ x: left, y: py + b.y1 });
    }
    if (role.startsWith('axis-') && here) box ??= here;
    for (const child of item.items ?? []) visit(child, group ? x : px, group ? y : py, legend, here);
  };
  visit((view.scenegraph() as any).root, ox, oy, false);
  if (box) {
    edges.plot = box.x;
    const left = labels.filter((l) => l.x < box!.x - 1);
    if (left.length) edges.yLabels = Math.min(...left.map((l) => l.x));
    const above = keyItems.filter((k) => k.y < box!.y);
    edges.keyTop = above.length > 0;
    if (above.length) edges.key = Math.min(...above.map((k) => k.x));
  }
  edges.width = (view as any).width?.() ?? 0;
  return edges;
}

const near = (a?: number, b?: number) => a !== undefined && b !== undefined && Math.abs(a - b) <= 2.5;

function verdict(e: Edges): { tone: 'ok' | 'warn' | 'muted'; text: string } {
  if (e.key === undefined) return { tone: 'muted', text: 'no key above the plot' };
  if (e.headline === undefined) return { tone: 'muted', text: 'no headline' };
  if (near(e.key, e.headline)) return { tone: 'ok', text: 'key row on the headline’s edge' };
  const atPlot = near(e.key, e.plot);
  const gap = Math.round(e.key - e.headline);
  return { tone: 'warn', text: `${atPlot ? 'key row at the plot' : 'key row on neither edge'}, ${gap > 0 ? `${gap}px right of` : `${-gap}px left of`} the headline` };
}

const MARKS: Array<{ key: keyof Edges; label: string; color: string }> = [
  { key: 'headline', label: 'headline', color: '#2f6fdb' },
  { key: 'deck', label: 'deck', color: '#7aa7f0' },
  { key: 'key', label: 'key row', color: '#d9480f' },
  { key: 'yLabels', label: 'y labels', color: '#2b8a3e' },
  { key: 'plot', label: 'plot', color: '#495057' },
];

/** What the plan expected: the gutter left of the plot, and the key row's height above it. */
interface Planned { gutter?: number; keyHeight?: number; drawnKeyHeight?: number }
interface Drawn { svg: string; edges: Edges; width: number; height: number; planned: Planned }

async function draw(input: ChartAssemblyInput): Promise<Drawn> {
  const stages = vegaLiteStages(input);
  const spec = JSON.parse(JSON.stringify(stages.spec, (key, value) => (key.startsWith('_') ? undefined : value)));
  const legendPlan: any = stages.plan.legend;
  const topRow = legendPlan.layout?.footprint?.find((f: any) => f.orient === 'top');
  const planned: Planned = { gutter: legendPlan.preferences?.besidePlot?.start, keyHeight: topRow?.height };
  const view = new View(parse(compile(spec).spec, undefined, { ast: true }), { renderer: 'none', expr: expressionInterpreter });
  await view.runAsync();
  const svg = await view.toSVG();
  const edges = edgesOf(view);
  let drawnKeyHeight: number | undefined;
  const findLegend = (item: any) => {
    if (drawnKeyHeight !== undefined) return;
    if (item.mark?.role === 'legend' && item.mark?.marktype === 'group' && item.height) { drawnKeyHeight = item.height; return; }
    for (const child of item.items ?? []) findLegend(child);
  };
  findLegend((view.scenegraph() as any).root);
  planned.drawnKeyHeight = drawnKeyHeight;
  const size = svg.match(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/);
  view.finalize();
  return { svg, edges, width: Number(size?.[1] ?? 0), height: Number(size?.[2] ?? 0), planned };
}

function Cell({ chart, theme }: { chart: (typeof CHARTS)[number]; theme: (typeof HOUSES)[number] }) {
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
    return { ...base, chart_spec: { ...base.chart_spec, baseSize: { width: 360, height: 240 } }, theme_spec: theme.theme as any, options: { addTooltips: false } } as ChartAssemblyInput;
  }, [chart, theme]);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    draw(input).then((d) => { if (live) setDrawn(d); }, (e) => { if (live) setDrawn({ error: String(e?.message ?? e) }); });
    return () => { live = false; };
  }, [visible, input]);
  const result = drawn && 'svg' in drawn ? drawn : undefined;
  const v = result ? verdict(result.edges) : undefined;
  return (
    <div ref={host} className="edges-cell" data-edges-cell={`${theme.id}/${chart.id}`}>
      {!drawn && <p className="edges-muted">…</p>}
      {drawn && 'error' in drawn && <p className="edges-muted">Failed: {drawn.error}</p>}
      {result && (
        <>
          <div className="edges-drawing" style={{ width: result.width, height: result.height }}>
            <div dangerouslySetInnerHTML={{ __html: result.svg }} />
            {MARKS.map((m) => {
              const x = result.edges[m.key];
              return typeof x === 'number' ? <span key={m.key} className="edges-line" style={{ left: x, borderColor: m.color }} title={`${m.label} x ${x.toFixed(1)}`} /> : null;
            })}
          </div>
          <p className={`edges-verdict edges-${v!.tone}`}>{v!.text}</p>
          <ul className="edges-list">
            {MARKS.map((m) => {
              const x = result.edges[m.key];
              return typeof x === 'number' ? <li key={m.key}><span className="edges-swatch" style={{ background: m.color }} />{m.label} · x {x.toFixed(0)}</li> : null;
            })}
          </ul>
          {result.edges.plot !== undefined && result.edges.headline !== undefined && result.planned.gutter !== undefined && (
            <p className="edges-plan" data-plan-gutter={result.planned.gutter} data-drawn-gutter={result.edges.plot - result.edges.headline}
              data-plan-key={result.planned.keyHeight ?? ''} data-drawn-key={result.planned.drawnKeyHeight ?? ''}>
              plan: gutter {result.planned.gutter.toFixed(1)} vs drawn {(result.edges.plot - result.edges.headline).toFixed(1)}
              {result.planned.keyHeight !== undefined ? ` · key height ${result.planned.keyHeight.toFixed(1)} vs drawn ${result.planned.drawnKeyHeight ?? '–'}` : ''}
            </p>
          )}
        </>
      )}
    </div>
  );
}

export function TitleEdgesLab() {
  return (
    <section className="edges-study">
      <h2>Left edges above the plot</h2>
      <div className="edges-intro">
        <p>
          A header has several things that can start a line — the <strong>headline</strong>, the <strong>deck</strong>, a{' '}
          <strong>row of keys</strong> — and below them the <strong>y labels</strong> and the <strong>plot</strong>. Today the title
          block stands on the drawing&apos;s edge (<code>layout.titleBlock.frame: &apos;content&apos;</code>, the default) or the
          plot&apos;s (<code>&apos;plot&apos;</code>), while a row of keys always starts at the plot (<code>legend.align</code> is measured
          along it). So headline and keys share an edge only where nothing stands left of the plot; otherwise they stand apart by the y
          labels&apos; gutter — narrow under short ticks, wide under long ticks, long category names or a rotated y title.
        </p>
        <p><strong>What it shows</strong> (10 houses × 4 charts):</p>
        <ul>
          <li>
            <strong>Short or long ticks:</strong> the key row starts at the plot, the headline at the drawing&apos;s edge — 24–35px apart
            under two-digit ticks, 50–87px under five-digit ones or a rotated y title. Only the Economist, whose value labels stand at the
            right, puts headline, deck and keys on one edge.
          </li>
          <li>
            <strong>Long names down y</strong> (Confidence): a key row wider than the plot slides left until it stays within the drawing,
            and comes to rest on neither edge — 28–64px right of the headline, 50–100px left of the plot. NZZ and BBC land on the
            headline&apos;s edge by that slide, not by a rule.
          </li>
          <li>
            <strong><code>titleBlock.frame: &apos;plot&apos;</code></strong> (Justice Innovation Lab): the headline moves to the plot, the keys
            follow it only while they fit there; a wide row slides back to the drawing&apos;s edge, left of the headline.
          </li>
        </ul>
        <p>
          The subtlety the labels bring: under a narrow gutter the two edges are a few px apart and either reads as one; under a wide one
          (long names) the plot&apos;s edge is far in, and only the drawing&apos;s edge leaves a key row room. Datawrapper&apos;s and the
          Economist&apos;s published charts set headline, deck and keys on one edge, the drawing&apos;s, the y labels starting there too.
        </p>
        <p className="edges-muted">
          Each cell is drawn as Vega draws it; the coloured lines mark every left edge read from the scenegraph:
          {MARKS.map((m) => <span key={m.key} className="edges-legend"><span className="edges-swatch" style={{ background: m.color }} />{m.label}</span>)}
        </p>
      </div>
      <div className="edges-grid" style={{ gridTemplateColumns: `170px repeat(${CHARTS.length}, minmax(380px, 1fr))` }}>
        <div />
        {CHARTS.map((chart) => <div key={chart.id} className="edges-col-head">{chart.label}<span>{chart.gutter}</span></div>)}
        {HOUSES.map((theme) => (
          <div key={theme.id} style={{ display: 'contents' }}>
            <div className="edges-row-head"><strong>{theme.label}</strong><span>{theme.note}</span></div>
            {CHARTS.map((chart) => <Cell key={chart.id} chart={chart} theme={theme} />)}
          </div>
        ))}
      </div>
    </section>
  );
}

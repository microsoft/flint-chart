import { useRef, useState } from 'react';
import { compile as compileVegaLite } from 'vega-lite';
import { parse as parseVega, View as VegaView } from 'vega';
import { appendCanvasFurniture, readCanvasFurniture, readCanvasPatterns, type ChartAssemblyInput } from 'flint-chart';
import { TEST_GENERATORS } from 'flint-chart/test-data';
import { openVegaLiteSession } from '../../../packages/flint-js/src/vegalite/assemble';
import { measureSvg, type Box } from './layout-inspector/measure';
import { getSupportedBackends } from '../shared/supported-backends';
import { siteTheme } from '../shared/theme';

// How near the canvas fit's estimate of a chart — the drawing's size and the room each part takes —
// comes to what Vega draws, across the gallery, in this browser's fonts. The first layout is only as
// good as this estimate: a fit judged on a wrong size rescues the wrong charts.

const THEMES = ['', 'datawrapper', 'nyt', 'economist', 'swiss', 'apple', 'cartoon', 'bbc'];

/** A generated case as the gallery sweeps compile it: fields by name, its own options, in a house. */
function inputOf(testCase: any, theme: string, canvas?: { width: number; height: number }): ChartAssemblyInput {
  const names = new Map(testCase.fields.map((field: any) => [field.id, field.name]));
  const encodings: Record<string, any> = {};
  for (const [channel, encoding] of Object.entries<any>(testCase.encodingMap)) {
    const field = names.get(encoding?.fieldID);
    if (field) encodings[channel] = { field, ...(encoding.aggregate ? { aggregate: encoding.aggregate } : {}) };
  }
  return {
    data: { values: testCase.data },
    semantic_types: Object.fromEntries(Object.entries<any>(testCase.metadata).map(([field, meta]) => [field, meta.semanticType])),
    ...(theme ? { theme_spec: theme } : {}),
    chart_spec: { chartType: testCase.chartType, encodings, chartProperties: testCase.chartProperties, ...(canvas ? { baseSize: canvas, canvasSize: canvas } : {}) },
    options: testCase.assembleOptions,
  } as ChartAssemblyInput;
}

/** `?canvas=base` states a canvas as large as a 400 × 320 base, so most charts must fit tightly. */
const TIGHT = { width: 400, height: 320 };
const tightCanvas = () => (new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('canvas') === 'base' ? TIGHT : undefined);

export interface AuditRow {
  id: string;
  theme: string;
  chartType: string;
  facet: boolean;
  estimate: {
    drawing: { width: number; height: number };
    panel: { width: number; height: number };
    box: { width: number; height: number };
    reserve: Record<string, number>;
    chrome: { top: number; bottom: number };
    padding: number;
    keys: Array<{ orient: string; width: number; height: number }>;
  };
  drawn: {
    drawing: { width: number; height: number };
    plot: Box;
    padding: { top: number; right: number; bottom: number; left: number };
    parts: Record<string, Box>;
  };
}

function cases(): Array<{ id: string; testCase: any; theme: string }> {
  const out: Array<{ id: string; testCase: any; theme: string }> = [];
  for (const [section, generate] of Object.entries(TEST_GENERATORS as Record<string, () => any[]>)) {
    let all: any[] = [];
    try { all = generate(); } catch { continue; }
    const first = all.find((testCase) => getSupportedBackends(testCase.chartType).includes('vegalite'));
    if (!first) continue;
    for (const theme of THEMES) out.push({ id: `${section} | ${first.title ?? first.chartType} | ${theme || 'none'}`, testCase: first, theme });
  }
  return out;
}

async function audit(host: HTMLElement, item: { id: string; testCase: any; theme: string }): Promise<AuditRow | undefined> {
  const session = openVegaLiteSession(inputOf(item.testCase, item.theme, tightCanvas()));
  const fit = session.plan.canvasFit;
  const estimate = fit?.after ?? fit?.before;
  if (!estimate?.parts) return undefined;
  const vega = compileVegaLite(session.spec as any).spec as any;
  host.replaceChildren();
  const view = new VegaView(parseVega(vega), { renderer: 'svg' } as any).initialize(host);
  await view.runAsync();
  const furniture = readCanvasFurniture(session.spec);
  const svg = host.querySelector('svg');
  if (svg) appendCanvasFurniture(svg, furniture, readCanvasPatterns(session.spec));
  const measured = measureSvg(host, view, session.plan, estimate.parts.box, furniture);
  view.finalize();
  if (!measured) return undefined;
  const parts: Record<string, Box> = {};
  for (const part of measured.parts) parts[part.id] = part.box;
  return {
    id: item.id,
    theme: item.theme || 'none',
    chartType: item.testCase.chartType,
    facet: Boolean(session.plan.layout.facet),
    estimate: {
      drawing: estimate.drawing,
      panel: estimate.panel,
      box: estimate.parts.box,
      reserve: estimate.parts.reserve as Record<string, number>,
      chrome: estimate.parts.chrome,
      padding: estimate.parts.padding,
      keys: (session.plan.legend.layout?.footprint ?? []).map(({ orient, width, height }) => ({ orient, width, height })),
    },
    drawn: { drawing: measured.drawn, plot: parts.plot, padding: measured.padding, parts },
  };
}

const err = (row: AuditRow, axis: 'width' | 'height') => row.estimate.drawing[axis] - row.drawn.drawing[axis];

export function EstimateAudit() {
  const host = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [progress, setProgress] = useState<string>('');

  const run = async () => {
    const list = cases();
    const done: AuditRow[] = [];
    for (const [index, item] of list.entries()) {
      try {
        const row = await audit(host.current!, item);
        if (row) done.push(row);
      } catch { /* a case that does not draw is not an estimate to check */ }
      if (index % 20 === 0) setProgress(`${index + 1} / ${list.length}`);
    }
    (window as any).__estimateAudit = done;
    setRows(done);
    setProgress(`${done.length} charts`);
  };

  const single = rows.filter((row) => !row.facet);
  const stat = (values: number[]) => {
    const n = values.length || 1;
    const sorted = [...values].map(Math.abs).sort((a, b) => a - b);
    return {
      bias: values.reduce((sum, v) => sum + v, 0) / n,
      mae: sorted.reduce((sum, v) => sum + v, 0) / n,
      p90: sorted[Math.floor(sorted.length * 0.9)] ?? 0,
      within5: values.filter((v) => Math.abs(v) <= 5).length / n,
    };
  };
  const byTheme = THEMES.map((theme) => {
    const of = single.filter((row) => row.theme === (theme || 'none'));
    return { theme: theme || 'none', n: of.length, width: stat(of.map((row) => err(row, 'width'))), height: stat(of.map((row) => err(row, 'height'))) };
  });
  const worst = [...single].sort((a, b) => Math.max(Math.abs(err(b, 'width')), Math.abs(err(b, 'height'))) - Math.max(Math.abs(err(a, 'width')), Math.abs(err(a, 'height')))).slice(0, 40);
  const cell = { padding: '2px 8px', borderBottom: `1px solid ${siteTheme.border}`, textAlign: 'right' as const };

  return (
    <div className="dev-page" style={{ gap: 12 }}>
      <header className="dev-page-heading" style={{ width: 'min(100%, 1080px)' }}>
        <h1>Estimate audit</h1>
        <p style={{ margin: '4px 0 0', fontSize: 12, color: siteTheme.textMuted }}>
          The canvas fit judges a chart on its estimate of the drawing, made before anything is drawn. This compares that
          estimate with what Vega draws in this browser, for the first case of every gallery generator in {THEMES.length} houses.
          Error is estimate − drawn, in px: negative means the drawing came out larger than the fit thought.
        </p>
        <p style={{ margin: '6px 0 0' }}><button type="button" onClick={run}>Run</button> <span style={{ fontSize: 12 }} data-audit-progress>{progress}</span></p>
      </header>
      {rows.length > 0 && (
        <section style={{ width: 'min(100%, 1080px)', fontSize: 12 }}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Drawing size error by house (single views, {single.length} charts)</h2>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead><tr>{['house', 'n', 'width bias', 'width MAE', 'width p90', 'width ±5px', 'height bias', 'height MAE', 'height p90', 'height ±5px'].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
            <tbody>
              {byTheme.map(({ theme, n, width, height }) => (
                <tr key={theme}>
                  <td style={{ ...cell, textAlign: 'left' }}>{theme}</td><td style={cell}>{n}</td>
                  <td style={cell}>{width.bias.toFixed(1)}</td><td style={cell}>{width.mae.toFixed(1)}</td><td style={cell}>{width.p90.toFixed(0)}</td><td style={cell}>{Math.round(width.within5 * 100)}%</td>
                  <td style={cell}>{height.bias.toFixed(1)}</td><td style={cell}>{height.mae.toFixed(1)}</td><td style={cell}>{height.p90.toFixed(0)}</td><td style={cell}>{Math.round(height.within5 * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h2 style={{ fontSize: 15, margin: '12px 0 4px' }}>Largest misses</h2>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead><tr>{['chart', 'estimated', 'drawn', 'Δ width', 'Δ height'].map((h) => <th key={h} style={cell}>{h}</th>)}</tr></thead>
            <tbody>
              {worst.map((row) => (
                <tr key={row.id}>
                  <td style={{ ...cell, textAlign: 'left' }}>{row.id}</td>
                  <td style={cell}>{Math.round(row.estimate.drawing.width)} × {Math.round(row.estimate.drawing.height)}</td>
                  <td style={cell}>{Math.round(row.drawn.drawing.width)} × {Math.round(row.drawn.drawing.height)}</td>
                  <td style={cell}>{Math.round(err(row, 'width'))}</td><td style={cell}>{Math.round(err(row, 'height'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {/* Charts are drawn here one at a time, off to the side, to be measured. */}
      <div ref={host} style={{ position: 'absolute', left: -10000, top: 0 }} />
    </div>
  );
}

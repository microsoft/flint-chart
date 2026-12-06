import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { compile as compileVegaLite } from 'vega-lite';
import { parse as parseVega, View as VegaView } from 'vega';
import { appendCanvasFurniture, readCanvasFurniture, readCanvasPatterns } from 'flint-chart';
import { openVegaLiteSession } from '../../../packages/flint-js/src/vegalite/assemble';
import { measureSvg, type Box } from './layout-inspector/measure';
import { siteTheme } from '../shared/theme';
import { GymEntry } from './GymEntry';
import { CANVASES, CHARTS, HEADERS, KEYS, caseInput, type Keys } from './FirstLayoutBudget';

/**
 * Where the canvas fit's estimate of a drawing misses, side by side and part by part. The fit judges a
 * plan on what it estimates stands around the plot; this draws the same plan with Vega in this browser
 * and measures what does. Error is estimate − drawn, in px: negative, the drawing took more room than
 * the fit thought.
 */

const THEMES = ['datawrapper', 'economist', 'nyt', 'unthemed'] as const;
const SIDES = ['top', 'bottom', 'left', 'right'] as const;
type Side = typeof SIDES[number];

interface Calibrated {
  id: string;
  theme: string;
  keys: Keys;
  chart: string;
  /** The room each side of the plot takes, estimated and drawn. */
  sides: Record<Side, { estimate: number; drawn: number }>;
  /** The whole drawing, as the fit estimates it and as drawn: what decides whether contain runs. */
  drawing: { estimate: { width: number; height: number }; drawn: { width: number; height: number } };
  /** Estimated parts and drawn boxes, to tell which part a side's miss comes from. */
  parts: Record<string, number>;
  drawnParts: Record<string, { width: number; height: number }>;
  keyEdge?: string;
  /** The part that reaches furthest out on each side, and how far past the plot it reaches. */
  reach: Record<Side, { part: string; past: number }>;
}

const round = (value: number) => Math.round(value * 10) / 10;

async function calibrate(host: HTMLElement, id: string, theme: string, keys: Keys, input: ReturnType<typeof caseInput>, chart: string): Promise<Calibrated | undefined> {
  const session = openVegaLiteSession(input);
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
  const boxes: Record<string, Box> = {};
  for (const part of measured.parts) boxes[part.id] = part.box;
  const plot = boxes.plot;
  if (!plot) return undefined;
  const p = estimate.parts.reserve as Record<string, number>;
  const pad = estimate.parts.padding;
  const keyEdges = new Set((session.plan.legend.layout?.footprint ?? []).map((edge) => edge.orient));
  const above = keyEdges.has('top') ? p.stackedKeys ?? 0 : 0;
  const below = keyEdges.has('bottom') ? p.stackedKeys ?? 0 : 0;
  const v = (key: string) => p[key] ?? 0;
  // The y labels and title stand on the side the house seats its ruler.
  const yRight = session.plan.design.axes.y?.orient === 'right';
  const yRoom = v('yLabels') + v('yTitle');
  const sides: Calibrated['sides'] = {
    top: { estimate: v('title') + v('flatYTitle') + v('facetHeaders') + v('rulerTop') + above + estimate.parts.chrome.top + pad, drawn: plot.y },
    bottom: { estimate: v('xLabels') + v('xTitle') + below + estimate.parts.chrome.bottom + pad, drawn: measured.drawn.height - (plot.y + plot.height) },
    left: { estimate: (yRight ? 0 : yRoom) + (keyEdges.has('left') ? v('sideKeys') : 0) + pad, drawn: plot.x },
    right: { estimate: (yRight ? yRoom : 0) + (keyEdges.has('right') ? v('sideKeys') : 0) + v('seriesEnd') + pad, drawn: measured.drawn.width - (plot.x + plot.width) },
  };
  for (const side of SIDES) sides[side] = { estimate: round(sides[side].estimate), drawn: round(sides[side].drawn) };
  const outer = Object.entries(boxes).filter(([key, box]) => key !== 'plot' && key !== 'canvas' && key !== 'drawn' && key !== 'pad' && (box.width > 0 || box.height > 0));
  const reachOf = (side: Side) => {
    const past = (box: Box) => (side === 'top' ? plot.y - box.y : side === 'bottom' ? box.y + box.height - (plot.y + plot.height)
      : side === 'left' ? plot.x - box.x : box.x + box.width - (plot.x + plot.width));
    const [part, box] = outer.reduce<[string, Box] | undefined>((best, entry) => (!best || past(entry[1]) > past(best[1]) ? entry : best), undefined) ?? ['none', plot];
    return { part, past: round(Math.max(0, past(box))) };
  };
  const reach = Object.fromEntries(SIDES.map((side) => [side, reachOf(side)])) as Calibrated['reach'];
  return {
    id, theme, keys, chart, sides, reach,
    drawing: {
      estimate: { width: round(estimate.drawing.width), height: round(estimate.drawing.height) },
      drawn: { width: round(measured.drawn.width), height: round(measured.drawn.height) },
    },
    parts: { ...Object.fromEntries(Object.entries(p).map(([key, value]) => [key, round(value)])), chromeTop: estimate.parts.chrome.top, chromeBottom: estimate.parts.chrome.bottom, padding: pad },
    drawnParts: Object.fromEntries(Object.entries(boxes).filter(([key]) => key !== 'plot').map(([key, box]) => [key, { width: round(box.width), height: round(box.height) }])),
    ...(keyEdges.size ? { keyEdge: [...keyEdges].join('+') } : {}),
  };
}

const err = (row: Calibrated, side: Side) => row.sides[side].estimate - row.sides[side].drawn;
const DIMENSIONS = ['width', 'height'] as const;
type Dimension = typeof DIMENSIONS[number];
const drawingErr = (row: Calibrated, dimension: Dimension) => row.drawing.estimate[dimension] - row.drawing.drawn[dimension];

function stats(values: number[]) {
  const n = values.length || 1;
  const sorted = values.map(Math.abs).sort((a, b) => a - b);
  return {
    bias: values.reduce((sum, value) => sum + value, 0) / n,
    mae: sorted.reduce((sum, value) => sum + value, 0) / n,
    p90: sorted[Math.floor(sorted.length * 0.9)] ?? 0,
    within4: values.filter((value) => Math.abs(value) <= 4).length / n,
  };
}

export function FurnitureCalibrationGym() {
  const host = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<Calibrated[]>([]);
  const [progress, setProgress] = useState('');
  const [group, setGroup] = useState<'theme' | 'chart' | 'keys'>('theme');

  const run = async () => {
    const done: Calibrated[] = [];
    const list = THEMES.flatMap((theme) => KEYS.flatMap((keys) => CHARTS.flatMap((chart) => HEADERS.flatMap((header) => CANVASES.map((canvas) => ({ theme, keys, chart, header, canvas }))))));
    for (const [index, item] of list.entries()) {
      try {
        const id = `${item.theme} | ${item.keys} | ${item.chart} | ${item.header} | ${item.canvas.width}×${item.canvas.height}`;
        const row = await calibrate(host.current!, id, item.theme, item.keys, caseInput(item.chart, item.header, item.canvas, item.theme, item.keys), item.chart);
        if (row) done.push(row);
      } catch { /* a case that does not draw has no estimate to check */ }
      if (index % 12 === 0) setProgress(`${index + 1} / ${list.length}`);
    }
    (window as any).__furnitureCalibration = done;
    setRows(done);
    setProgress(`${done.length} charts`);
  };

  const groups = useMemo(() => {
    const keyOf = (row: Calibrated) => (group === 'theme' ? row.theme : group === 'chart' ? row.chart : row.keys);
    const names = [...new Set(rows.map(keyOf))];
    return names.map((name) => {
      const of = rows.filter((row) => keyOf(row) === name);
      return {
        name, n: of.length,
        drawing: Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, stats(of.map((row) => drawingErr(row, dimension)))])) as Record<Dimension, ReturnType<typeof stats>>,
        sides: Object.fromEntries(SIDES.map((side) => [side, stats(of.map((row) => err(row, side)))])) as Record<Side, ReturnType<typeof stats>>,
      };
    });
  }, [rows, group]);
  const worst = useMemo(() => [...rows]
    .map((row) => ({ row, miss: Math.max(...DIMENSIONS.map((dimension) => Math.abs(drawingErr(row, dimension)))) }))
    .sort((a, b) => b.miss - a.miss).slice(0, 30), [rows]);

  const cell: CSSProperties = { padding: '2px 7px', borderBottom: `1px solid ${siteTheme.border}`, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
  const tone = (value: number): CSSProperties => (Math.abs(value) > 4 ? { color: value < 0 ? siteTheme.error : '#9a6700', fontWeight: 600 } : {});

  return (
    <GymEntry
      id="furniture-calibration"
      title="Where the fit's estimate of the furniture misses, side by side"
      status="open"
      date="2026-12-02"
      summary={<>The corrected probe above lands within a few px of its canvas, and what is left over is the fit&apos;s estimate of the
        furniture: the same px it misses decide whether contain fires. This draws each of the study&apos;s cases in all four houses
        and three key sizes and compares, on each side of the plot, the room the estimate gives it (its parts summed) with the room
        Vega draws there. Error is estimate − drawn: <span style={{ color: siteTheme.error }}>negative</span>, the drawing took more than
        the fit thought (an overrun it does not see); <span style={{ color: '#9a6700' }}>positive</span>, less (a contain it need not run).
        <br /><br />
        <strong>Fixed from it (2026-12-02):</strong> an x title laid flat was never counted (Economist −20, NYT −15px down); a flat y
        title was counted twice under a key above the plot (+40px); the top tick label&apos;s half line was counted only for themed
        charts inside contain; a headline wider than the chart was left out of the width; a top key row under a right-seated
        ruler started past a left gutter that is not there (Economist, −19px). Tracing the over-estimates also found lines named
        at their ends drawing no y title at all. Drawing width error went from 8–31px to ~3px mean; height is ~4.5px mean, leaning
        over. <strong>Still open:</strong> Datawrapper heights ~6px over (needless contains), the first x label hanging past the
        plot under a right-seated ruler (~15px), multi-row top keys ~20px over, side keys 3px short.</>}
    >
      <section style={{ border: `1px solid ${siteTheme.border}`, borderRadius: siteTheme.radius, background: siteTheme.surface, padding: 12, fontSize: 12 }}>
        <p style={{ margin: '0 0 10px' }}>
          <button type="button" onClick={run}>Run</button> <span data-calibration-progress>{progress}</span>
          {rows.length > 0 && (
            <label style={{ marginLeft: 16 }}>Group by <select value={group} onChange={(event) => setGroup(event.target.value as typeof group)}>
              <option value="theme">house</option><option value="chart">chart</option><option value="keys">key</option>
            </select></label>
          )}
        </p>
        {rows.length > 0 && (
          <>
            <table style={{ borderCollapse: 'collapse', marginBottom: 14 }}>
              <thead>
                <tr><th style={{ ...cell, textAlign: 'left' }}>{group}</th><th style={cell}>n</th>
                  {DIMENSIONS.map((dimension) => <th key={dimension} style={cell} colSpan={3}>drawing {dimension}: bias · MAE · ±4px</th>)}
                  {SIDES.map((side) => <th key={side} style={cell} colSpan={3}>{side}: bias · MAE · ±4px</th>)}</tr>
              </thead>
              <tbody>
                {groups.map(({ name, n, drawing, sides }) => (
                  <tr key={name}>
                    <td style={{ ...cell, textAlign: 'left' }}>{name}</td><td style={cell}>{n}</td>
                    {DIMENSIONS.map((dimension) => [
                      <td key={`${dimension}b`} style={{ ...cell, ...tone(drawing[dimension].bias), borderLeft: `1px solid ${siteTheme.border}` }}>{drawing[dimension].bias.toFixed(1)}</td>,
                      <td key={`${dimension}m`} style={cell}>{drawing[dimension].mae.toFixed(1)}</td>,
                      <td key={`${dimension}w`} style={cell}>{Math.round(drawing[dimension].within4 * 100)}%</td>,
                    ])}
                    {SIDES.map((side) => [
                      <td key={`${side}b`} style={{ ...cell, ...tone(sides[side].bias) }}>{sides[side].bias.toFixed(1)}</td>,
                      <td key={`${side}m`} style={cell}>{sides[side].mae.toFixed(1)}</td>,
                      <td key={`${side}w`} style={cell}>{Math.round(sides[side].within4 * 100)}%</td>,
                    ])}
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 style={{ fontSize: 13, margin: '0 0 4px' }}>Largest misses</h3>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse' }}>
                <thead><tr>{['chart', 'key at', 'drawing est / drawn', ...SIDES.map((side) => `${side} est / drawn`), 'estimated parts', 'drawn parts (w×h)'].map((h) => <th key={h} style={{ ...cell, textAlign: 'left' }}>{h}</th>)}</tr></thead>
                <tbody>
                  {worst.map(({ row }) => (
                    <tr key={row.id}>
                      <td style={{ ...cell, textAlign: 'left' }}>{row.id}</td>
                      <td style={cell}>{row.keyEdge ?? '—'}</td>
                      <td style={{ ...cell, ...tone(Math.min(drawingErr(row, 'width'), drawingErr(row, 'height'))) }}>{row.drawing.estimate.width}×{row.drawing.estimate.height} / {row.drawing.drawn.width}×{row.drawing.drawn.height}</td>
                      {SIDES.map((side) => <td key={side} style={{ ...cell, ...tone(err(row, side)) }}>{row.sides[side].estimate} / {row.sides[side].drawn}</td>)}
                      <td style={{ ...cell, textAlign: 'left', color: siteTheme.textMuted }}>{Object.entries(row.parts).filter(([, value]) => value).map(([key, value]) => `${key} ${value}`).join(' · ')}</td>
                      <td style={{ ...cell, textAlign: 'left', color: siteTheme.textMuted }}>{Object.entries(row.drawnParts).map(([key, box]) => `${key} ${box.width}×${box.height}`).join(' · ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
      {/* Charts are drawn here one at a time, off to the side, to be measured. */}
      <div ref={host} style={{ position: 'absolute', left: -10000, top: 0 }} />
    </GymEntry>
  );
}

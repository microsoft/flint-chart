import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import * as d3 from 'd3';
import { parse, View } from 'vega';
import { compile } from 'vega-lite';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import './axis-label-lab.css';

/**
 * Value stops: the round values each surface that reads a number off a scale lists — a scatter's
 * axis, a bar's value axis (from zero), a size key, a colour key — for the same data, side by side,
 * so where they disagree (and which pick is unnatural) shows at a glance.
 */

type StopCase = { id: string; label: string; lo: number; hi: number; question: string };

const CASES: StopCase[] = [
  { id: 'quakes', label: 'Quake magnitudes', lo: 4.5, hi: 7.7,
    question: 'A narrow span far from zero. The size key spans it as a ruler does, 4 · 6 · 8 (d3 keys 3 · 5 · 7, a 3 no quake is near). Does the scatter axis tick by 1 over 4–8, or by 2 over 2–8 with empty ends?' },
  { id: 'share-wide', label: 'Shares 0.02–0.36', lo: 0.02, hi: 0.36,
    question: 'The size key keeps the data\'s least (0.02, a quarter of the largest\'s width) rather than 0.05. Do the axes and the colour key agree on 0.1 steps?' },
  { id: 'share-off-zero', label: 'Shares 0.12–0.36', lo: 0.12, hi: 0.36,
    question: 'Decimals off zero: the key lists 0.1 · 0.2 · 0.3. Does the scatter axis start near 0.1 while the bar axis runs from zero, and do both step alike?' },
  { id: 'share-zero', label: 'Shares 0–0.36', lo: 0, hi: 0.36,
    question: 'From zero: the key cannot list 0, so it starts at 0.05. Do the axes end at 0.4 or at 0.36?' },
  { id: 'tiny', label: 'Tiny 0.001–0.04', lo: 0.001, hi: 0.04,
    question: 'Tiny decimals: does every surface print the same number of decimals (0.005 vs 0.01), and the same step?' },
  { id: 'narrow', label: 'Narrow 0.31–0.36', lo: 0.31, hi: 0.36,
    question: 'Very narrow: no two round values look apart, so the size key lists the data\'s own ends (0.31 · 0.36); the scatter axis zooms to 0.31–0.36 by 0.01, while a bar from zero shows the bars alike.' },
  { id: 'mid', label: 'Scores 20–80', lo: 20, hi: 80,
    question: 'A mid-range span: 20 · 50 · 80 on the key, inside the data. Does the axis tick by 10 or by 20?' },
  { id: 'percent', label: 'Scores 60–95', lo: 60, hi: 95,
    question: 'The size key ends on the guides at the data, 60 · 100, not a 50 under the least. Does the axis end at 100 too?' },
  { id: 'population', label: 'Population 1M–917M', lo: 1e6, hi: 917e6,
    question: 'Compaction: the key lists 100M · 500M · 1B. Do the axes compact the same way, and does the scatter axis start at 0?' },
  { id: 'flat', label: 'Flat 4.5–4.9', lo: 4.5, hi: 4.9,
    question: 'Drawn from zero, every dot is about one size: the size key lists the data\'s own ends (4.5 · 4.9) rather than Vega\'s 0 · 1 · 2 · 3 · 4. What does the axis do?' },
];

const THEMES = ['unthemed', 'nyt', 'economist', 'datawrapper'];

type Surface = { id: string; label: string; chart: string; read: { kind: 'axis' | 'legend'; channel: string } };

const SURFACES: Surface[] = [
  { id: 'scatter', label: 'Scatter y', chart: 'scatter', read: { kind: 'axis', channel: 'y' } },
  { id: 'bar', label: 'Bar value axis', chart: 'bar', read: { kind: 'axis', channel: 'y' } },
  { id: 'size', label: 'Size key', chart: 'size', read: { kind: 'legend', channel: 'size' } },
  { id: 'colour', label: 'Colour key', chart: 'colour', read: { kind: 'legend', channel: 'color' } },
];

const CHART_LABELS: Record<string, string> = { scatter: 'Scatter: index × value', bar: 'Bar: category × value', size: 'Bubbles sized by value', colour: 'Dots coloured by value' };

function chartInput(chart: string, stopCase: StopCase, theme: string, width: number, height: number): ChartAssemblyInput {
  const count = chart === 'bar' ? 8 : 40;
  const values = Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    return { index, category: `Item ${index + 1}`, value: +(stopCase.lo + (stopCase.hi - stopCase.lo) * t).toPrecision(6), other: (index * 7) % count };
  });
  const encodings: Record<string, string> = chart === 'bar' ? { x: 'category', y: 'value' }
    : chart === 'scatter' ? { x: 'index', y: 'value' }
      : chart === 'size' ? { x: 'index', y: 'other', size: 'value' }
        : { x: 'index', y: 'other', color: 'value' };
  return {
    data: { values },
    semantic_types: { index: 'Number', other: 'Number', category: 'Category', value: 'Quantity' },
    ...(theme === 'unthemed' ? {} : { theme_spec: theme }),
    options: { addTooltips: false },
    chart_spec: { chartType: chart === 'bar' ? 'Bar Chart' : 'Scatter Plot', encodings, baseSize: { width, height }, canvasSize: { width, height } },
  } as ChartAssemblyInput;
}

type Read = { shown: string[]; hidden: string[]; domain?: [number, number]; by: 'Flint' | 'Vega' };

/** Whether Flint states the values a guide lists (a ruler's `axis.values`, a key's `legend.values`), else Vega picks them. */
function statedBy(spec: any, kind: 'axis' | 'legend', channel: string): 'Flint' | 'Vega' {
  let stated = false;
  const visit = (node: any) => {
    if (!node || typeof node !== 'object' || stated) return;
    const guide = node.encoding?.[channel]?.[kind];
    if (Array.isArray(guide?.values)) stated = true;
    for (const child of [...(node.layer ?? []), ...(node.vconcat ?? []), ...(node.hconcat ?? []), node.spec].filter(Boolean)) visit(child);
  };
  visit(spec);
  return stated ? 'Flint' : 'Vega';
}

const LEGEND_CHANNELS: Record<string, string[]> = { size: ['size'], color: ['fill', 'stroke'] };

/** The labels a rendered guide draws, read off Vega's scenegraph: those shown, and those Vega hid for overlap. */
async function readGuide(input: ChartAssemblyInput, surface: Surface): Promise<Read | undefined> {
  const spec: any = assembleVegaLite(input);
  const view = new View(parse(compile(spec).spec), { renderer: 'none' });
  await view.runAsync();
  const read: Read = { shown: [], hidden: [], by: statedBy(spec, surface.read.kind, surface.read.channel) };
  let found = false;
  const visit = (mark: any, inside: boolean) => {
    for (const item of mark.items ?? []) {
      let here = inside;
      if (mark.role === 'axis') here = surface.read.kind === 'axis' && item.datum?.scale === surface.read.channel;
      if (mark.role === 'legend') here = surface.read.kind === 'legend' && Object.keys(item.datum?.scales ?? {}).some((key) => LEGEND_CHANNELS[surface.read.channel]?.includes(key));
      if (here && (mark.role === 'axis-label' || mark.role === 'legend-label')) {
        found = true;
        (item.opacity === 0 ? read.hidden : read.shown).push(String(item.text));
      }
      for (const child of item.items ?? []) visit(child, here);
    }
  };
  visit((view.scenegraph() as any).root, false);
  if (surface.read.kind === 'axis') {
    try {
      const domain = view.scale(surface.read.channel)?.domain();
      if (domain?.length === 2 && domain.every((value: unknown) => typeof value === 'number')) read.domain = [domain[0], domain[1]];
    } catch { /* no such scale */ }
  }
  view.finalize();
  return found ? read : undefined;
}

const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const fmt = (value: number) => (Math.abs(value) >= 1e5 ? COMPACT.format(value) : String(+value.toPrecision(6)));

/** d3's own reading: a linear scale over the data, niced, at about five ticks; from zero as a bar's. */
function d3Ticks(lo: number, hi: number, fromZero: boolean): string {
  const scale = d3.scaleLinear().domain([fromZero ? Math.min(0, lo) : lo, hi]).nice(5);
  return scale.ticks(5).map(fmt).join(' · ');
}

function StopCell({ read }: { read: Read | undefined | 'pending' }) {
  if (read === 'pending') return <span style={{ color: '#a0a6ab' }}>…</span>;
  if (!read) return <span style={{ color: '#a0a6ab' }}>none drawn</span>;
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <span data-stops>
        {read.shown.join(' · ')}
        {read.hidden.length > 0 && <span style={{ color: '#a0a6ab', textDecoration: 'line-through', marginLeft: 6 }} title="Hidden by Vega for overlap">{read.hidden.join(' · ')}</span>}
      </span>
      <span style={{ fontSize: 10, color: '#61676d' }}>
        {read.by} picks{read.domain ? ` · scale ${fmt(read.domain[0])}–${fmt(read.domain[1])}` : ''} · {read.shown.length} stops
      </span>
    </div>
  );
}

const cell: CSSProperties = { padding: '6px 8px', borderTop: '1px solid #e4e7ea', verticalAlign: 'top', fontSize: 12 };

export function ValueStopsLab() {
  const [theme, setTheme] = useState('unthemed');
  const [width, setWidth] = useState(360);
  const [selected, setSelected] = useState(CASES[0].id);
  const height = Math.round(width * 2 / 3);
  const [reads, setReads] = useState<Record<string, Read | undefined>>({});

  useEffect(() => {
    let live = true;
    setReads({});
    (async () => {
      for (const stopCase of CASES) {
        for (const surface of SURFACES) {
          const key = `${stopCase.id}:${surface.id}`;
          let read: Read | undefined;
          try {
            read = await readGuide(chartInput(surface.chart, stopCase, theme, width, height), surface);
          } catch {
            read = undefined;
          }
          if (!live) return;
          setReads((previous) => ({ ...previous, [key]: read }));
        }
      }
    })();
    return () => { live = false; };
  }, [theme, width, height]);

  const current = CASES.find((stopCase) => stopCase.id === selected) ?? CASES[0];
  const charts = useMemo(() => SURFACES.map((surface) => ({ surface, input: chartInput(surface.chart, current, theme, width, height) })), [current, theme, width, height]);

  return (
    <section className="axis-label-lab" style={{ maxWidth: 1400 }}>
      <header className="axis-label-heading">
        <div>
          <h1>Value stops: axes and keys</h1>
          <p>The values each surface lists for the same data, read off what Vega draws. Struck-through values were drawn but hidden for overlap. d3 is a linear scale over the data, niced, at about five ticks. Click a case to see its charts.</p>
        </div>
        <div style={{ display: 'flex', gap: 16 }}>
          <label>Theme
            <select value={theme} onChange={(event) => setTheme(event.target.value)}>
              {THEMES.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label>Width {width}px
            <input type="range" min={240} max={720} step={20} value={width} onChange={(event) => setWidth(Number(event.target.value))} />
          </label>
        </div>
      </header>

      <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 24 }}>
        <thead>
          <tr style={{ textAlign: 'left', fontSize: 11, color: '#61676d' }}>
            <th style={cell}>Case</th>
            <th style={cell}>d3 (data · from zero)</th>
            {SURFACES.map((surface) => <th key={surface.id} style={cell}>{surface.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {CASES.map((stopCase) => (
            <tr key={stopCase.id} data-case={stopCase.id} onClick={() => setSelected(stopCase.id)}
              style={{ cursor: 'pointer', background: stopCase.id === selected ? '#eef5fa' : undefined }}>
              <td style={{ ...cell, maxWidth: 260 }}>
                <strong>{stopCase.label}</strong>
                <div style={{ fontSize: 10, color: '#61676d' }}>{fmt(stopCase.lo)} – {fmt(stopCase.hi)}</div>
              </td>
              <td style={cell}>
                <div>{d3Ticks(stopCase.lo, stopCase.hi, false)}</div>
                <div style={{ color: '#61676d' }}>{d3Ticks(stopCase.lo, stopCase.hi, true)}</div>
              </td>
              {SURFACES.map((surface) => {
                const key = `${stopCase.id}:${surface.id}`;
                return <td key={surface.id} style={cell} data-surface={surface.id}><StopCell read={key in reads ? reads[key] : 'pending'} /></td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <section className="axis-label-case">
        <h2>{current.label} · {fmt(current.lo)} – {fmt(current.hi)}</h2>
        <p className="axis-label-source" style={{ marginTop: -6 }}>{current.question}</p>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${width}px, 1fr))`, gap: 20 }}>
          {charts.map(({ surface, input }) => (
            <figure key={surface.id} style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 12, color: '#61676d', marginBottom: 8 }}>{CHART_LABELS[surface.chart]} — {surface.label}</figcaption>
              <div className="axis-label-chart"><FlintView spec={input} renderer="svg" compact /></div>
            </figure>
          ))}
        </div>
      </section>
    </section>
  );
}

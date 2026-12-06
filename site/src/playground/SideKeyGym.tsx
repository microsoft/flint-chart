import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import { ScaleToFit } from '../components/ScaleToFit';
import { PREVIEW_CASES } from '../shared/preview-cases';
import { siteTheme } from '../shared/theme';
import { STYLE_GUIDE_THEMES } from './new-theme-test/themes';
import { GymEntry } from './GymEntry';

/**
 * Keys beside a short plot. A key of entries standing from the plot's top may run down past its foot,
 * beside the x axis, before it is held too tall — so four entries beside a two-bar chart stand in one
 * column, in the stack's order, rather than fold into a 2×2 grid. A ramp stays within the plot.
 * Each card reads the key's columns and height off the drawing, against the plot's.
 */

type Row = Record<string, unknown>;
type Status = 'fixed' | 'open';

interface SideKeyCase {
  id: string;
  label: string;
  status: Status;
  note: string;
  input: () => ChartAssemblyInput | undefined;
}

const guide = (id: string) => STYLE_GUIDE_THEMES.find((theme) => theme.id === id);

const fromPreview = (id: string, theme: unknown) => () => {
  const c = PREVIEW_CASES.find((entry) => entry.id === id);
  if (!c) return undefined;
  return {
    data: { values: c.data as Row[] }, semantic_types: c.semantic_types, theme_spec: theme,
    chart_spec: { chartType: c.chartType, title: c.title, encodings: c.encodings, baseSize: { width: 320, height: 210 }, ...(c.chartProperties ? { chartProperties: c.chartProperties } : {}) },
  } as unknown as ChartAssemblyInput;
};

const CASES: SideKeyCase[] = [
  {
    id: 'morningstar', label: 'Two-bar stacked bar · Morningstar', status: 'fixed',
    note: 'Was a 2×2 grid held to the 96 px plot; now one column in the stack\'s order.',
    input: () => guide('morningstar')?.gaps.find((gap) => gap.id === 'semantic-colors')?.flint,
  },
  {
    id: 'aviva', label: 'Gapminder bubbles · Aviva', status: 'fixed',
    note: 'Two keys stacked beside the plot: the Continent key was a 2×2 grid; now one column.',
    input: fromPreview('gapminder-bubble', guide('aviva')?.theme),
  },
  {
    id: 'bbc', label: 'Gapminder bubbles · BBC preset', status: 'fixed',
    note: 'The one-column key narrowed the plot to 289×197; the canvas fit now sets the Continent key in a row above.',
    input: fromPreview('gapminder-bubble', 'bbc'),
  },
  {
    id: 'ramp', label: 'Heatmap ramp beside a short plot', status: 'fixed',
    note: 'A ramp is read against the plot, so it keeps to the plot\'s height.',
    input: () => {
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const products = ['Laptop', 'Phone', 'Tablet', 'Desktop', 'Monitor', 'Keyboard'];
      return {
        data: { values: months.flatMap((Month, m) => products.map((Product, p) => ({ Month, Product, Sales: 100 + ((m * 7 + p * 13) % 9) * 90 }))) },
        semantic_types: { Month: 'Month', Product: 'Category', Sales: 'Quantity' },
        chart_spec: { chartType: 'Heatmap', encodings: { x: 'Month', y: 'Product', color: 'Sales' }, canvasSize: { width: 800, height: 800 } },
      } as unknown as ChartAssemblyInput;
    },
  },
];

/** The same bubbles in five more houses: a key running down beside the x axis stands clear of its last label. */
const MORE_HOUSES: SideKeyCase[] = ['bbc', 'wwf', 'justice-innovation-lab', 'ons', 'cfpb'].map((id) => ({
  id: `gapminder-${id}`, label: guide(id)?.org ?? id, status: 'fixed', note: '',
  input: fromPreview('gapminder-bubble', guide(id)?.theme),
}));

interface Reading { plotBottom: number; keyBottom: number; columns: number | undefined; gap: number; collisions: number }

/** The plot's top and foot (its grid or axis line) and the keys' foot and widest column count, off a drawn Vega SVG. */
function read(svg: SVGSVGElement): Reading | null {
  const rect = (node: Element) => node.getBoundingClientRect();
  const ruled = [...svg.querySelectorAll('.role-axis-grid, .role-axis-domain')];
  const plotNodes = ruled.length ? ruled : [...svg.querySelectorAll('.role-frame')];
  const keys = [...svg.querySelectorAll('.role-legend')];
  if (!plotNodes.length || !keys.length) return null;
  // Drawn scaled to fit its card: read in the chart's own px.
  const shown = svg.getBoundingClientRect();
  const scale = shown.width / (Number(svg.getAttribute('width')) || shown.width);
  const plotBottom = (Math.max(...plotNodes.map((node) => rect(node).bottom)) - shown.top) / scale;
  const keyBottom = (Math.max(...keys.map((node) => rect(node).bottom)) - shown.top) / scale;
  // Columns of entries; a ramp has none.
  const ramp = svg.querySelector('.role-legend-gradient, .role-legend-band');
  const columns = ramp ? undefined : Math.max(1, ...keys.map((key) => new Set([...key.querySelectorAll('.role-legend-label text')]
    .map((text) => Math.round(rect(text).left))).size));
  // The key's air to the plot, and any of its marks or names standing on an axis label.
  const plotRight = Math.max(...plotNodes.map((node) => rect(node).right));
  // With no grid or axis line to read the plot's edge from, the gap is not read.
  const gap = ruled.length ? (Math.min(...keys.map((node) => rect(node).left)) - plotRight) / scale : 0;
  const marks = keys.flatMap((key) => [...key.querySelectorAll('text, .role-legend-symbol path')]).map(rect).filter((box) => box.width > 0);
  const labels = [...svg.querySelectorAll('.role-axis-label text')].map(rect).filter((box) => box.width > 0);
  const collisions = marks.reduce((count, a) => count + labels.filter((b) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5).length, 0);
  return { plotBottom, keyBottom, columns, gap, collisions };
}

function SideKeyCard({ item }: { item: SideKeyCase }) {
  const ref = useRef<HTMLDivElement>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const input = useMemo(() => item.input(), [item]);
  useLayoutEffect(() => {
    const host = ref.current;
    if (!host) return;
    let frame = 0;
    const measure = () => {
      const svg = host.querySelector('svg');
      const next = svg ? read(svg as SVGSVGElement) : null;
      if (next) setReading(next);
      else frame = requestAnimationFrame(measure);
    };
    const observer = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); });
    observer.observe(host, { childList: true, subtree: true });
    measure();
    return () => { observer.disconnect(); cancelAnimationFrame(frame); };
  }, [item]);
  const open = item.status === 'open';
  const past = reading ? Math.round(reading.keyBottom - reading.plotBottom) : 0;
  return (
    <figure style={{ margin: 0, border: `1px solid ${open ? '#e8b4ae' : siteTheme.border}`, borderRadius: 6, padding: 8, background: '#fff', display: 'grid', gap: 6, alignContent: 'start', minWidth: 0 }} data-side-key={item.id}>
      <div style={{ fontSize: 12 }}>
        <strong>{item.label}</strong>{' '}
        {open ? <span style={{ fontSize: 10, padding: '1px 5px', borderRadius: 3, background: '#fdecea', color: '#b42318' }}>open</span> : null}
      </div>
      <div ref={ref}>
        {input
          ? <ScaleToFit height={320} minHeight={100} adaptiveHeight padding={2}><FlintView spec={input} renderer="svg" compact showWarnings={false} /></ScaleToFit>
          : <p style={{ fontSize: 11, color: '#b42318' }}>Case not found.</p>}
      </div>
      <figcaption style={{ fontSize: 11, color: siteTheme.textMuted, lineHeight: 1.45 }}>
        {reading && <div style={{ color: siteTheme.text }}>
          {reading.columns === undefined ? 'ramp' : `key ${reading.columns} column${reading.columns === 1 ? '' : 's'}`} · {past > 0 ? `runs ${past} px past the plot's foot` : 'within the plot'}
          {reading.gap > 0 && <> · {Math.round(reading.gap)} px from the plot</>}
          {' · '}<span style={{ color: reading.collisions ? '#b42318' : undefined, fontWeight: reading.collisions ? 600 : undefined }}>
            {reading.collisions ? `${reading.collisions} on an axis label` : 'clear of the axis labels'}
          </span>
        </div>}
        {item.note}
      </figcaption>
    </figure>
  );
}

export function SideKeyGym() {
  return (
    <GymEntry
      id="side-keys"
      title="Keys beside a short plot run down past its foot"
      status="fixed"
      date="2026-11-28"
      summary={<>A key beside a short plot used to fold into a grid to stay within the plot&apos;s height. It may now run
        down beside the x axis, clear of the axis&apos;s last label; ramps and centred keys still keep to the plot. Each card
        reads its key off the drawing.</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 10 }}>
        {CASES.map((item) => <SideKeyCard key={item.id} item={item} />)}
      </div>
      <h3 style={{ margin: '14px 0 6px', fontSize: 13 }}>The same bubbles in five more houses</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 10 }}>
        {MORE_HOUSES.map((item) => <SideKeyCard key={item.id} item={item} />)}
      </div>
    </GymEntry>
  );
}

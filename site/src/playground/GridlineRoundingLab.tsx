import { useDeferredValue, useMemo, useState } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import { FloorLinesStudy } from './FloorLinesStudy';
import { ZeroInsideStudy } from './ZeroInsideStudy';
import { useScrollToAt } from './useScrollToAt';
import './axis-label-lab.css';
import './gridline-rounding-lab.css';

const THEMES = ['nyt', 'economist', 'datawrapper', 'swiss', 'unthemed'];
const CHARTS = [
  { id: 'line', label: 'Line', type: 'Line Chart' },
  { id: 'bar', label: 'Bar', type: 'Bar Chart' },
  { id: 'scatter', label: 'Scatter', type: 'Scatter Plot' },
  { id: 'horizontal', label: 'Horizontal bar', type: 'Bar Chart' },
];

function chartInput(chart: typeof CHARTS[number], theme: string, lo: number, hi: number, width: number, height: number): ChartAssemblyInput {
  const count = chart.type === 'Bar Chart' ? 12 : 120;
  const values = Array.from({ length: count }, (_, index) => {
    const t = index / (count - 1);
    return {
      date: new Date(Date.UTC(2005, 7 + index)).toISOString().slice(0, 10),
      category: `Item ${index + 1}`,
      position: index,
      value: lo + (hi - lo) * (t + 0.04 * Math.sin(Math.PI * t) * Math.sin(4 * Math.PI * t)),
    };
  });
  const encodings = chart.id === 'horizontal'
    ? { x: 'value', y: 'category' }
    : { x: chart.id === 'bar' ? 'category' : chart.id === 'scatter' ? 'position' : 'date', y: 'value' };
  return {
    data: { values },
    semantic_types: { date: 'Date', category: 'Category', position: 'Number', value: 'Number' },
    theme_spec: theme === 'unthemed' ? undefined : theme,
    options: { addTooltips: false },
    chart_spec: {
      chartType: chart.type, encodings,
      baseSize: { width, height }, canvasSize: { width, height },
      ...(chart.type === 'Line Chart' ? { chartProperties: { showPoints: false } } : {}),
    },
  };
}

/** The value axis a spec draws: its domain and the guides on it. */
function valueAxis(input: ChartAssemblyInput, channel: 'x' | 'y'): { domain: [number, number]; values: number[] } | undefined {
  let found: { domain: [number, number]; values: number[] } | undefined;
  const visit = (node: any) => {
    if (!node || typeof node !== 'object' || found) return;
    const enc = node.encoding?.[channel];
    const scale = enc?.scale;
    const domain = Array.isArray(scale?.domain) ? scale.domain : [scale?.domainMin, scale?.domainMax];
    if (enc?.type === 'quantitative' && typeof domain[0] === 'number' && typeof domain[1] === 'number') {
      found = { domain: [domain[0], domain[1]], values: Array.isArray(enc.axis?.values) ? enc.axis.values : [] };
      return;
    }
    for (const child of [...(node.layer ?? []), node.spec].filter(Boolean)) visit(child);
  };
  try {
    visit(assembleVegaLite(input));
  } catch {
    return undefined;
  }
  return found;
}

const format = (value: number) => +value.toPrecision(6);

function axisSummary(axis: ReturnType<typeof valueAxis>, lo: number, hi: number): string {
  if (!axis) return 'axis: backend';
  const [min, max] = axis.domain;
  const step = axis.values.length > 1 ? format(axis.values[1] - axis.values[0]) : undefined;
  const empty = Math.round((1 - (hi - lo) / (max - min)) * 100);
  // Where a house prints values instead of its value axis, the ends are the labels' headroom, not guides.
  const onGuides = axis.values.includes(min) && axis.values.includes(max);
  return `axis ${format(min)} – ${format(max)}${step !== undefined ? ` by ${step} (${axis.values.length} guides)` : ''} · ${empty}% empty${onGuides ? '' : ' · ends off guides'}`;
}

/** One slider with two thumbs: the data's lowest and highest value. */
function RangeSlider({ label, value: [lo, hi], min, max, onChange }: {
  label: string; value: [number, number]; min: number; max: number; onChange: (value: [number, number]) => void;
}) {
  const at = (value: number) => `${((value - min) / (max - min)) * 100}%`;
  return (
    <div className="gridline-range" style={{ minWidth: 320, flex: 2 }}>
      <span>{label}: {lo} – {hi}</span>
      <div className="gridline-range-track">
        <div className="gridline-range-fill" style={{ left: at(lo), right: `calc(100% - ${at(hi)})` }} />
        <input aria-label={`${label} low`} type="range" min={min} max={max} step={1} value={lo}
          onChange={event => onChange([Math.min(Number(event.target.value), hi - 1), hi])} />
        <input aria-label={`${label} high`} type="range" min={min} max={max} step={1} value={hi}
          onChange={event => onChange([lo, Math.max(Number(event.target.value), lo + 1)])} />
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (value: number) => void }) {
  return (
    <label style={{ display: 'grid', gap: 4, fontSize: 12, minWidth: 200, flex: 1 }}>
      {label}: {value}
      <input aria-label={label} type="range" min={min} max={max} step={1} value={value} onChange={event => onChange(Number(event.target.value))} />
    </label>
  );
}

export function GridlineRoundingLab() {
  useScrollToAt();
  const [[lo, hi], setRange] = useState<[number, number]>([-6, 210]);
  const [width, setWidth] = useState(360);
  const [height, setHeight] = useState(240);
  const deferred = useDeferredValue({ lo, hi, width, height });
  const inputs = useMemo(() => deferred.lo < deferred.hi
    ? CHARTS.flatMap(chart => THEMES.map(theme => {
      const input = chartInput(chart, theme, deferred.lo, deferred.hi, deferred.width, deferred.height);
      return { key: `${chart.id}-${theme}`, caption: `${chart.label} · ${theme}`, input,
        axis: axisSummary(valueAxis(input, chart.id === 'horizontal' ? 'x' : 'y'), deferred.lo, deferred.hi) };
    }))
    : [], [deferred]);
  return (
    <section className="axis-label-lab">
      <header className="axis-label-heading">
        <h1>Gridline rounding</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13 }}><a href="#/playground/gridline-rounding?at=floor-lines">↓ Lines at the floor</a>: baseline, axis line and the gridline at zero. · <a href="#/playground/gridline-rounding?at=zero-inside">↓ Zero inside the plot</a>: base or gridline, by what zero means.</p>
      </header>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 20 }}>
        <RangeSlider label="Value range" value={[lo, hi]} min={-500} max={1000} onChange={setRange} />
        <Slider label="Width" value={width} min={240} max={800} onChange={setWidth} />
        <Slider label="Height" value={height} min={120} max={600} onChange={setHeight} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${Math.min(deferred.width, 800)}px, 1fr))`, gap: 16 }}>
        {inputs.map(({ key, caption, input, axis }) => (
          <figure key={key} data-rounding-chart={key} style={{ margin: 0, minWidth: 0 }}>
            <figcaption style={{ fontSize: 11, color: '#61676d', marginBottom: 4, display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span>{caption}</span><span data-axis-summary>{axis}</span>
            </figcaption>
            <FlintView spec={input} renderer="svg" compact />
          </figure>
        ))}
      </div>
      <FloorLinesStudy />
      <ZeroInsideStudy />
    </section>
  );
}

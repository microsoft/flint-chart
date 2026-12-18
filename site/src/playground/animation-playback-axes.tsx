import { useEffect, useRef } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { filterControls, mountChart, type InteractiveChartSurface } from 'flint-chart/interactive';
import { chart, type Renderer } from './animation-case';

interface Shared {
  duration: number;
  renderer: Renderer;
}

const YEARS = [2000, 2004, 2008, 2012, 2016, 2020, 2024];
const NATIONS = [
  ['India', 12, 0.07, 63], ['Vietnam', 8, 0.085, 73], ['Japan', 40, 0.002, 81], ['Chile', 22, 0.03, 76],
  ['Poland', 18, 0.045, 74], ['Kenya', 6, 0.05, 53], ['Peru', 14, 0.04, 70], ['Ghana', 5, 0.06, 57],
] as const;
const outputOf = (base: number, growth: number, year: number) => Math.round(base * (1 + growth) ** (year - 2000));
const nationRows = YEARS.flatMap((Year, step) => NATIONS.map(([Country, base, growth, life]) => ({
  Year, Country, 'Output ($bn)': outputOf(base, growth, Year), 'Life expectancy': Math.round((life + step * 1.1) * 10) / 10,
})));
const topRows = YEARS.flatMap((Year) => nationRows.filter((row) => row.Year === Year)
  .sort((a, b) => b['Output ($bn)'] - a['Output ($bn)']).slice(0, 5));
const surgeRows = YEARS.flatMap((Year, step) => ['Solar', 'Wind', 'Hydro'].map((Source, at) => ({
  Year, Source, 'Capacity (MW)': Math.round([3, 14, 60][at] * [1, 3, 9, 30, 100, 320, 1000][step] ** (at === 2 ? 0.2 : 1)),
})));
const TYPES = { Year: 'Year', Country: 'Country', 'Output ($bn)': 'Amount', 'Life expectancy': 'Quantity' };

const CASES: { id: string; title: string; input: ChartAssemblyInput; axes?: 'independent' }[] = [
  { id: 'axes-bar', title: 'Bars, shared axis', input: chart('Bar Chart', 'Output by country', nationRows, TYPES, { x: 'Country', y: 'Output ($bn)' }, 340, 210) },
  { id: 'axes-hbar', title: 'Top five, shared axis', input: chart('Bar Chart', 'Five largest outputs', topRows, TYPES, { y: 'Country', x: 'Output ($bn)' }, 340, 210) },
  { id: 'axes-scatter', title: 'Scatter, both axes shared', input: chart('Scatter Plot', 'Output and lifespan', nationRows, TYPES, { x: 'Output ($bn)', y: 'Life expectancy', color: 'Country' }, 340, 210) },
  { id: 'axes-independent', title: 'Bars, independent axis', axes: 'independent', input: chart('Bar Chart', 'Output by country', nationRows, TYPES, { x: 'Country', y: 'Output ($bn)' }, 340, 210) },
  { id: 'axes-released', title: 'Steps 100× apart', input: chart('Bar Chart', 'Capacity by source', surgeRows, { Year: 'Year', Source: 'Category', 'Capacity (MW)': 'Quantity' }, { x: 'Source', y: 'Capacity (MW)' }, 340, 210) },
];

function PlaybackAxesChart({ entry, duration, renderer }: Shared & { entry: (typeof CASES)[number] }) {
  const ref = useRef<HTMLDivElement>(null);
  const field = { field: 'Year', all: false, play: true, ...(entry.axes ? { axes: entry.axes } : {}) };
  useEffect(() => {
    if (!ref.current) return undefined;
    const surface = mountChart(ref.current, entry.input, {
      backend: 'vegalite',
      renderer,
      transition: { duration },
      interactions: [filterControls({ fields: [field] })],
    });
    const registry = window as unknown as { flintAnimation?: Record<string, InteractiveChartSurface | null> };
    registry.flintAnimation = { ...registry.flintAnimation, [entry.id]: surface };
    return () => {
      registry.flintAnimation = { ...registry.flintAnimation, [entry.id]: null };
      surface.destroy();
    };
  }, [duration, renderer]);
  return (
    <article className="cf-probe ua-case" data-case={entry.id}>
      <header className="cf-probe-header">
        <div>
          <h2>{entry.title}</h2>
          <code className="ua-op">{`filterControls({ fields: [${JSON.stringify(field)}] })`}</code>
        </div>
      </header>
      <div className="cf-stage ua-stage"><div ref={ref} className="ua-mount" /></div>
    </article>
  );
}

/** Playing fields whose measure axes hold over every step, follow each step when asked, or are released when the steps differ too far. */
export function PlaybackAxesCases({ duration, renderer }: Shared) {
  return <>{CASES.map((entry) => <PlaybackAxesChart key={entry.id} entry={entry} duration={duration} renderer={renderer} />)}</>;
}

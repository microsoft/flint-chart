import { useEffect, useRef, useState } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { mountChart, type ChartTransition, type InteractiveChartSurface } from 'flint-chart/interactive';
import { chart, type Renderer } from './animation-case';

interface Shared {
  duration: number;
  renderer: Renderer;
}

const REGIONS = ['Asia', 'Europe', 'Africa'];
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const MONTHS = ['2025-01-01', '2025-02-01', '2025-03-01', '2025-04-01', '2025-05-01', '2025-06-01', '2025-07-01', '2025-08-01'];

const salesRows = [
  { Region: 'West', Sales: 186 }, { Region: 'East', Sales: 171 }, { Region: 'Central', Sales: 132 },
  { Region: 'South', Sales: 121 }, { Region: 'North', Sales: 98 },
];
const stackRows = QUARTERS.flatMap((Quarter, index) => REGIONS.map((Region, series) => ({
  Quarter, Region, Sales: 24 + ((index * 7 + series * 11) % 23),
})));
const orderRows = MONTHS.flatMap((Month, index) => [
  { Month, Series: 'Online', Orders: Math.round(120 + index * 11 + Math.sin(index / 1.4) * 22) },
  { Month, Series: 'Stores', Orders: Math.round(150 - index * 4 + Math.cos(index / 1.2) * 18) },
]);
const visitRows = MONTHS.map((Month, index) => ({ Month, Visits: Math.round(40 + index * 6 + Math.sin(index) * 12) }));
const nationRows = [
  ['Aland', 'Asia', 8, 61], ['Borea', 'Europe', 32, 76], ['Corvia', 'Africa', 3, 52], ['Dunmar', 'Asia', 18, 70],
  ['Estiva', 'Europe', 24, 71], ['Folia', 'Europe', 29, 75], ['Garde', 'Africa', 6, 58], ['Hesse', 'Asia', 12, 66],
  ['Iriol', 'Africa', 9, 60],
].map(([Country, Region, gdp, life]) => ({ Country, Region, 'GDP per person ($k)': gdp, 'Life expectancy': life }));
const shareRows = [{ Channel: 'Search', Share: 44 }, { Channel: 'Direct', Share: 27 }, { Channel: 'Social', Share: 18 }, { Channel: 'Email', Share: 11 }];

interface RevealCase {
  id: string;
  title: string;
  note: string;
  input: ChartAssemblyInput;
  reveal: ChartTransition['reveal'];
}

const CASES: RevealCase[] = [
  {
    id: 'reveal-bars',
    title: 'Bars grow from their base',
    note: 'A bar has an extent on a scale, so it starts with none. Categories have no order, so the bars grow together.',
    input: chart('Bar Chart', 'Sales by region', salesRows, { Region: 'Category', Sales: 'Amount' }, { x: 'Region', y: 'Sales' }),
    reveal: true,
  },
  {
    id: 'reveal-stack',
    title: 'A stack grows as one',
    note: 'Every segment grows toward zero, so the stack rises without gaps.',
    input: chart('Stacked Bar Chart', 'Sales by quarter', stackRows, { Quarter: 'Category', Region: 'Category', Sales: 'Amount' }, { x: 'Quarter', y: 'Sales', color: 'Region' }),
    reveal: true,
  },
  {
    id: 'reveal-line',
    title: 'Lines draw along their axis',
    note: 'A line runs along an index, so it is revealed along it.',
    input: chart('Line Chart', 'Orders by month', orderRows, { Month: 'Date', Series: 'Category', Orders: 'Count' }, { x: 'Month', y: 'Orders', color: 'Series' }),
    reveal: true,
  },
  {
    id: 'reveal-dots-ordered',
    title: 'Dated points arrive in date order',
    note: 'A dot grows from no size where it stands. The x field is a date, so the dots follow it.',
    input: chart('Scatter Plot', 'Visits by month', visitRows, { Month: 'Date', Visits: 'Count' }, { x: 'Month', y: 'Visits' }),
    reveal: true,
  },
  {
    id: 'reveal-dots-together',
    title: 'Points with no order arrive together',
    note: 'Two measures give no order, and an invented one would suggest a sequence the data does not have.',
    input: chart('Scatter Plot', 'Wealth and health', nationRows, { Country: 'Country', Region: 'Category', 'GDP per person ($k)': 'Amount', 'Life expectancy': 'Number' }, { x: 'GDP per person ($k)', y: 'Life expectancy', color: 'Region' }),
    reveal: true,
  },
  {
    id: 'reveal-by-region',
    title: 'One region after another',
    note: 'reveal: { by: "Region" } states an order that is the author\'s.',
    input: chart('Scatter Plot', 'Wealth and health', nationRows, { Country: 'Country', Region: 'Category', 'GDP per person ($k)': 'Amount', 'Life expectancy': 'Number' }, { x: 'GDP per person ($k)', y: 'Life expectancy', color: 'Region' }),
    reveal: { by: 'Region' },
  },
  {
    id: 'reveal-pie',
    title: 'A pie sweeps open',
    note: 'A wedge has an extent in angle, so it opens from zero.',
    input: chart('Pie Chart', 'Share by channel', shareRows, { Channel: 'Category', Share: 'Percentage' }, { theta: 'Share', color: 'Channel' }, 260, 200),
    reveal: true,
  },
];

function RevealChart({ entry, duration, renderer }: { entry: RevealCase } & Shared) {
  const ref = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const surface: InteractiveChartSurface = mountChart(ref.current, entry.input, {
      backend: 'vegalite',
      renderer,
      transition: { duration, reveal: entry.reveal },
    });
    const registry = window as unknown as { flintAnimation?: Record<string, InteractiveChartSurface | null> };
    registry.flintAnimation = { ...registry.flintAnimation, [entry.id]: surface };
    return () => {
      registry.flintAnimation = { ...registry.flintAnimation, [entry.id]: null };
      surface.destroy();
    };
  }, [entry, duration, renderer, run]);
  return (
    <article className="cf-probe ua-case" data-case={entry.id}>
      <header className="cf-probe-header">
        <div>
          <h2>{entry.title}</h2>
          <p>{entry.note}</p>
          <code className="ua-op">{`transition: { reveal: ${JSON.stringify(entry.reveal)} }`}</code>
        </div>
      </header>
      <div className="cf-stage ua-stage"><div ref={ref} className="ua-mount" /></div>
      <div className="ua-controls">
        <button type="button" onClick={() => setRun((count) => count + 1)}>Replay</button>
      </div>
    </article>
  );
}

/** A first paint with `reveal`: each mark built from its own zero, in the order the data has. */
export function RevealCases({ duration, renderer }: Shared) {
  return <>{CASES.map((entry) => <RevealChart key={entry.id} entry={entry} duration={duration} renderer={renderer} />)}</>;
}

const NATIONS = [
  ['India', 12, 0.07], ['Vietnam', 8, 0.085], ['Japan', 40, 0.002], ['Chile', 22, 0.03], ['Poland', 18, 0.045], ['Kenya', 6, 0.05],
] as const;
const PLAY_YEARS = [2000, 2004, 2008, 2012, 2016, 2020, 2024];
const outputRows = PLAY_YEARS.flatMap((Year) => NATIONS.map(([Country, base, growth]) => ({
  Year, Country, 'Output ($bn)': Math.round(base * (1 + growth) ** (Year - 2000)),
})));
const PLAYBACK_ENTRY = { type: 'playback', options: { field: 'Year' } };
const playInput = {
  ...chart('Bar Chart', 'Output by country (illustrative)', outputRows,
    { Year: 'Year', Country: 'Country', 'Output ($bn)': 'Amount' }, { x: 'Country', y: 'Output ($bn)' }, 340, 210),
  interaction_spec: { interactions: [PLAYBACK_ENTRY] },
} as ChartAssemblyInput;

/** A playback entry: a timer steps one field's values, each step a change the reader could have made. */
export function PlaybackCase({ duration, renderer }: Shared) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const surface = mountChart(ref.current, playInput, {
      backend: 'vegalite',
      renderer,
      transition: { duration },
    });
    const registry = window as unknown as { flintAnimation?: Record<string, InteractiveChartSurface | null> };
    registry.flintAnimation = { ...registry.flintAnimation, playback: surface };
    return () => {
      registry.flintAnimation = { ...registry.flintAnimation, playback: null };
      surface.destroy();
    };
  }, [duration, renderer]);
  return (
    <article className="cf-probe ua-case" data-case="playback">
      <header className="cf-probe-header">
        <div>
          <h2>A field that plays</h2>
          <p>The play button steps the year, one second each, moving at one speed so the chart never stops between years. Drag the scrubber to step by hand; touching it pauses.</p>
          <code className="ua-op">{`interaction_spec: { interactions: [${JSON.stringify(PLAYBACK_ENTRY)}] }`}</code>
        </div>
      </header>
      <div className="cf-stage ua-stage"><div ref={ref} className="ua-mount" /></div>
    </article>
  );
}

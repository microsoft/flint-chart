import { useCallback, useEffect, useState } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import type { InteractiveChartSurface } from 'flint-chart/interactive';
import { CaseChart, type Renderer } from './animation-case';
import senate from '../data/senate-2026.json';

type ViewId = 'map' | 'dots' | 'columns' | 'bars' | 'margin';

const COLORS = { Democratic: '#2563d1', Republican: '#c2362f', Other: '#8a8f99', 'Not yet called': '#b9bcc3', 'No race this year': '#d3d3d3' };
// The atlases the maps draw from, fetched once up front so the first switch to a map does not wait on them.
const ATLASES = ['https://vega.github.io/vega-lite/data/us-10m.json', 'https://cdn.jsdelivr.net/npm/us-atlas@3/counties-albers-10m.json'];
const NO_RACE = ['Arizona', 'California', 'Connecticut', 'Hawaii', 'Indiana', 'Maryland', 'Missouri', 'Nevada', 'New York',
  'North Dakota', 'Pennsylvania', 'Utah', 'Vermont', 'Washington', 'Wisconsin'];
const WIDTH = 740;
const HEIGHT = 420;
const DURATION = 1400;

const order = [...senate.races].sort((a, b) => b['Democratic share'] - a['Democratic share']);
const rank = new Map(order.map((race, index) => [race.State, index]));
const byShare = <T extends { State: string }>(rows: readonly T[]) => [...rows].sort((a, b) => rank.get(a.State)! - rank.get(b.State)!);
const races = order;
const STACK = ['Other', 'Republican', 'Democratic'];
const votes = byShare([...senate.votes].sort((a, b) => STACK.indexOf(a.Party) - STACK.indexOf(b.Party)));
// Each state's dots stack in the order its bar stacks its parties, so a column fuses into the segment it stands in.
const STACKED = ['Other', 'Democratic', 'Republican'];
const dots = byShare(senate.dots).map((dot, index, all) => {
  const own = all.filter((other) => other.State === dot.State)
    .sort((a, b) => STACKED.indexOf(a.Party) - STACKED.indexOf(b.Party) || a.Dot.localeCompare(b.Dot));
  return { ...dot, 'Votes (millions)': +((own.indexOf(dot) + 0.5) * senate.votesPerDot / 1e6).toFixed(2) };
});

const RACE_TYPES = { State: 'State', 'Winning party': 'Category', Margin: 'Percentage', 'Democratic share': 'Percentage' };
const VOTE_TYPES = { State: 'State', Party: 'Category', Votes: 'Count' };
const DOT_TYPES = { Dot: 'ID', State: 'State', Party: 'Category', 'Votes (millions)': 'Quantity', Longitude: 'Longitude', Latitude: 'Latitude' };

const input = (
  chartType: string,
  title: string,
  values: readonly Record<string, unknown>[],
  semanticTypes: Record<string, string>,
  encodings: Record<string, Record<string, unknown>>,
  chartProperties?: Record<string, unknown>,
): ChartAssemblyInput => ({
  data: { values: values as Record<string, unknown>[] },
  semantic_types: semanticTypes,
  chart_spec: { chartType, title, encodings, baseSize: { width: WIDTH, height: HEIGHT }, canvasSize: { width: WIDTH, height: HEIGHT }, ...(chartProperties ? { chartProperties } : {}) },
  options: { overflowStrategy: (_channel: string, _field: string, values: unknown[]) => values },
} as ChartAssemblyInput);

const VIEWS: readonly { id: ViewId; label: string; input: ChartAssemblyInput }[] = [
  {
    id: 'map',
    label: 'Map',
    input: input('Choropleth', '2026 Senate winners', [...races, ...NO_RACE.map((State) => ({ State, 'Winning party': 'No race this year' }))], RACE_TYPES,
      { id: { field: 'State' }, color: { field: 'Winning party', colors: COLORS } }, { region: 'us' }),
  },
  {
    id: 'dots',
    label: 'Dots',
    input: input('Map', 'Every 100,000 votes', dots, DOT_TYPES,
      { longitude: { field: 'Longitude' }, latitude: { field: 'Latitude' }, color: { field: 'Party', colors: COLORS } }, { region: 'us' }),
  },
  {
    id: 'columns',
    label: 'Columns',
    input: input('Scatter Plot', 'Votes cast, stacked by state', dots, DOT_TYPES,
      { x: { field: 'State' }, y: { field: 'Votes (millions)' }, color: { field: 'Party', colors: COLORS } }),
  },
  {
    id: 'bars',
    label: 'Bars',
    input: input('Stacked Bar Chart', 'Votes by party', votes, VOTE_TYPES,
      { x: { field: 'State' }, y: { field: 'Votes' }, color: { field: 'Party', colors: COLORS } }),
  },
  {
    id: 'margin',
    label: 'Margin',
    input: input('Bar Chart', 'Lead over runner-up (points)', races, RACE_TYPES,
      { x: { field: 'State' }, y: { field: 'Margin' }, color: { field: 'Winning party', colors: COLORS } }),
  },
];

/** The 2026 Senate results as a map, vote dots, columns and bars, switched by setInput so marks dissolve and regroup by state. */
export function SenateMorph({ renderer }: { renderer: Renderer }) {
  const [surface, setSurface] = useState<InteractiveChartSurface | null>(null);
  const [current, setCurrent] = useState<ViewId>('map');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    for (const url of ATLASES) void fetch(url).catch(() => undefined);
  }, []);

  const onSurface = useCallback((next: InteractiveChartSurface | null) => {
    setSurface(next);
    setCurrent('map');
    (window as unknown as { flintSenate?: InteractiveChartSurface | null }).flintSenate = next;
  }, []);

  const show = async (id: ViewId) => {
    if (!surface || busy || id === current) return;
    setBusy(true);
    setCurrent(id);
    try {
      await surface.setInput(VIEWS.find((view) => view.id === id)!.input, { transition: { duration: DURATION } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="cf-probe ua-case cf-probe-wide" data-case="senate">
      <div className="cf-stage ua-stage">
        <CaseChart input={VIEWS[0]!.input} duration={DURATION} renderer={renderer} onSurface={onSurface} onChange={noop} />
      </div>
      <div className="ua-controls" role="group" aria-label="View">
        {surface
          ? VIEWS.map((view) => (
            <button key={view.id} type="button" aria-pressed={view.id === current} disabled={busy} onClick={() => void show(view.id)}>{view.label}</button>
          ))
          : <span className="ua-wait">Mounting…</span>}
      </div>
    </article>
  );
}

const noop = () => undefined;

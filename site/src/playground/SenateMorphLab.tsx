import { useEffect, useRef, useState } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { mountChart, type InteractiveChartSurface } from 'flint-chart/interactive';
import senate from '../data/senate-2026.json';
import './senate-morph-lab.css';

type ViewId = 'map' | 'dots' | 'columns' | 'bars' | 'margin';

interface View {
  id: ViewId;
  label: string;
  mark: string;
  count: string;
  caption: string;
  input: ChartAssemblyInput;
}

const COLORS = { Democratic: '#2563d1', Republican: '#c2362f', Other: '#8a8f99', 'Not yet called': '#b9bcc3', 'No race this year': '#d3d3d3' };
// The atlases the maps draw from, fetched once up front so the first switch to a map does not wait on them.
const ATLASES = ['https://vega.github.io/vega-lite/data/us-10m.json', 'https://cdn.jsdelivr.net/npm/us-atlas@3/counties-albers-10m.json'];
const NO_RACE = ['Arizona', 'California', 'Connecticut', 'Hawaii', 'Indiana', 'Maryland', 'Missouri', 'Nevada', 'New York',
  'North Dakota', 'Pennsylvania', 'Utah', 'Vermont', 'Washington', 'Wisconsin'];
const WIDTH = 740;
const HEIGHT = 420;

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

const VIEWS: readonly View[] = [
  {
    id: 'map',
    label: 'Map',
    mark: 'a state',
    count: '35 races',
    caption: 'One shape per state, coloured by who won the seat.',
    input: input('Choropleth', '2026 Senate winners', [...races, ...NO_RACE.map((State) => ({ State, 'Winning party': 'No race this year' }))], RACE_TYPES,
      { id: { field: 'State' }, color: { field: 'Winning party', colors: COLORS } }, { region: 'us' }),
  },
  {
    id: 'dots',
    label: 'Dots',
    mark: 'a vote dot',
    count: `${dots.length} dots · 1 dot = ${(senate.votesPerDot / 1000).toLocaleString()}k votes`,
    caption: 'Each state dissolves into its vote dots, which settle inside its outline.',
    input: input('Map', 'Every 100,000 votes', dots, DOT_TYPES,
      { longitude: { field: 'Longitude' }, latitude: { field: 'Latitude' }, color: { field: 'Party', colors: COLORS } }, { region: 'us' }),
  },
  {
    id: 'columns',
    label: 'Columns',
    mark: 'a vote dot',
    count: `${dots.length} dots, the same rows as the map`,
    caption: 'The dots leave the map and stack in one column per state, ordered by Democratic share.',
    input: input('Scatter Plot', 'Votes cast, stacked by state', dots, DOT_TYPES,
      { x: { field: 'State' }, y: { field: 'Votes (millions)' }, color: { field: 'Party', colors: COLORS } }),
  },
  {
    id: 'bars',
    label: 'Bars',
    mark: 'a state × party',
    count: `${votes.length} segments, the real totals`,
    caption: 'Each column of dots fuses into its party’s segment of a stacked bar.',
    input: input('Stacked Bar Chart', 'Votes by party', votes, VOTE_TYPES,
      { x: { field: 'State' }, y: { field: 'Votes' }, color: { field: 'Party', colors: COLORS } }),
  },
  {
    id: 'margin',
    label: 'Margin',
    mark: 'a state',
    count: '35 races',
    caption: 'A state’s segments fold into one bar: the leader’s lead over the runner-up, above zero when a Democrat leads.',
    input: input('Bar Chart', 'Lead over runner-up (points)', races, RACE_TYPES,
      { x: { field: 'State' }, y: { field: 'Margin' }, color: { field: 'Winning party', colors: COLORS } }),
  },
];

const GRAIN: Record<ViewId, number> = { map: 0, margin: 0, bars: 1, dots: 2, columns: 2 };

function pairing(from: View, to: View): { rule: string; detail: string } {
  if (from.id === to.id) return { rule: 'Opening view', detail: 'Pick another view: every mark keeps its state, so it can find its place in the next one.' };
  const a = GRAIN[from.id];
  const b = GRAIN[to.id];
  if (a === b) return { rule: 'One to one', detail: `Both views draw ${to.mark === 'a state' ? 'one mark per state' : 'the same dots'}, so each mark travels to its partner.` };
  if (a < b) return { rule: 'Dissolve', detail: `Each ${from.mark.replace(/^an? /, '')} splits into the ${to.mark.replace(/^an? /, '')}s that share its keys.` };
  return { rule: 'Regroup', detail: `Every ${from.mark.replace(/^an? /, '')} merges into the ${to.mark.replace(/^an? /, '')} that shares its keys.` };
}

/** The 2026 Senate results as a map, vote dots and bars, switched by setInput so marks dissolve and regroup by state. */
export function SenateMorphLab({ embedded = false, renderer = 'svg', duration: pageDuration }: { embedded?: boolean; renderer?: 'svg' | 'canvas'; duration?: number } = {}) {
  const mount = useRef<HTMLDivElement>(null);
  const surface = useRef<InteractiveChartSurface | null>(null);
  const [current, setCurrent] = useState<ViewId>('map');
  const [previous, setPrevious] = useState<ViewId>('map');
  const [busy, setBusy] = useState(false);
  const [speed, setSpeed] = useState(1400);
  const duration = pageDuration ?? speed;
  const shown = useRef<ViewId>('map');

  useEffect(() => {
    for (const url of ATLASES) void fetch(url).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!mount.current) return;
    const chart = mountChart(mount.current, VIEWS[0]!.input, { backend: 'vegalite', renderer, transition: { duration } });
    surface.current = chart;
    shown.current = 'map';
    setCurrent('map');
    setPrevious('map');
    (window as unknown as { flintSenate?: InteractiveChartSurface }).flintSenate = chart;
    return () => {
      surface.current = null;
      chart.destroy();
    };
  }, [renderer]);

  const show = async (id: ViewId) => {
    const view = VIEWS.find((candidate) => candidate.id === id)!;
    if (!surface.current || id === shown.current) return;
    setPrevious(shown.current);
    setCurrent(id);
    shown.current = id;
    await surface.current.setInput(view.input, { transition: { duration } });
  };

  const run = async (ids: readonly ViewId[]) => {
    if (busy) return;
    setBusy(true);
    try {
      for (const [index, id] of ids.entries()) {
        if (index > 0) await new Promise((resolve) => setTimeout(resolve, 900));
        await show(id);
      }
    } finally {
      setBusy(false);
    }
  };

  const view = VIEWS.find((candidate) => candidate.id === current)!;
  const from = VIEWS.find((candidate) => candidate.id === previous)!;
  const pair = pairing(from, view);

  return (
    <div className={embedded ? 'sm-page sm-embedded' : 'sm-page'} data-case="senate">
      {!embedded && (
        <header className="sm-header">
          <div>
            <h1>2026 U.S. Senate, one vote at a time</h1>
            <p>Switch views: states dissolve into vote dots, dots travel, and dots regroup into bars, all by the state each mark belongs to.</p>
          </div>
        </header>
      )}
      <div className="sm-toolbar">
        <div className="sm-views" role="group" aria-label="View">
          {VIEWS.map((candidate) => (
            <button key={candidate.id} type="button" aria-pressed={candidate.id === current} disabled={busy} onClick={() => void run([candidate.id])}>
              {candidate.label}
            </button>
          ))}
        </div>
        <button type="button" className="sm-tour" disabled={busy} onClick={() => void run(['dots', 'columns', 'bars', 'margin', 'map'])}>Play the tour</button>
        {pageDuration === undefined && (
          <label className="sm-speed">
            Speed
            <select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
              <option value={700}>Fast</option>
              <option value={1400}>Normal</option>
              <option value={3000}>Slow</option>
            </select>
          </label>
        )}
      </div>
      <div className="sm-body">
        <div className="sm-stage">
          <div ref={mount} className="sm-mount" />
          <p className="sm-caption">{view.caption}</p>
        </div>
        <aside className="sm-side">
          <section>
            <h2>One mark is</h2>
            <p className="sm-big">{view.mark}</p>
            <p className="sm-muted">{view.count}</p>
          </section>
          <section className="sm-card">
            <h2>How marks pair</h2>
            <p className="sm-rule">{pair.rule}</p>
            <p>{pair.detail}</p>
          </section>
          <section>
            <h2>Data</h2>
            <p className="sm-muted">
              Provisional counts from Fox News’ 2026 midterm results, retrieved 7 November 2026. Alaska and Mississippi were not yet
              called. Other parties are grouped as Other; in Idaho, Montana, Nebraska and South Dakota the runner-up was an independent, so
              those states sit at the low end of the Democratic-share order and their lead is measured against the independent. Dots
              round each party’s votes to the nearest 100,000 and are placed at random inside the state.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

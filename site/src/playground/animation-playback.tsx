import { useEffect, useRef, useState } from 'react';
import stringify from 'json-stringify-pretty-compact';
import type { ChartAssemblyInput, ChartWarning } from 'flint-chart';
import { INTERACTION_PRESET_OPTIONS, mountChart, type InteractiveChartSurface } from 'flint-chart/interactive';
import { chart, type Renderer } from './animation-case';

interface Shared {
  duration: number;
  renderer: Renderer;
}

const YEARS = [2000, 2004, 2008, 2012, 2016, 2020, 2024];
const NATIONS = [
  ['India', 'Asia', 12, 0.07, 63], ['Vietnam', 'Asia', 8, 0.085, 73], ['Japan', 'Asia', 40, 0.002, 81],
  ['Chile', 'Americas', 22, 0.03, 76], ['Peru', 'Americas', 14, 0.04, 70],
  ['Poland', 'Europe', 18, 0.045, 74], ['Kenya', 'Africa', 6, 0.05, 53], ['Ghana', 'Africa', 5, 0.06, 57],
] as const;
const outputOf = (base: number, growth: number, year: number) => Math.round(base * (1 + growth) ** (year - 2000));
const nationRows = YEARS.flatMap((Year, step) => NATIONS.map(([Country, Region, base, growth, life]) => ({
  Year, Country, Region, 'Output ($bn)': outputOf(base, growth, Year), 'Life expectancy': Math.round((life + step * 1.1) * 10) / 10,
})));
const topRows = YEARS.flatMap((Year) => nationRows.filter((row) => row.Year === Year)
  .sort((a, b) => b['Output ($bn)'] - a['Output ($bn)']).slice(0, 5));
const surgeRows = YEARS.flatMap((Year, step) => ['Solar', 'Wind', 'Hydro'].map((Source, at) => ({
  Year, Source, 'Capacity (MW)': Math.round([3, 14, 60][at] * [1, 3, 9, 30, 100, 320, 1000][step] ** (at === 2 ? 0.2 : 1)),
})));
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const salesRows = [2021, 2022, 2023, 2024, 2025].flatMap((Year, step) => QUARTERS.flatMap((Quarter, at) => [
  { Year, Quarter, Channel: 'Online', Sales: Math.round(30 + step * 14 + at * 5 + Math.sin(step + at) * 6) },
  { Year, Quarter, Channel: 'In store', Sales: Math.round(58 - step * 5 + at * 3 + Math.cos(step * 2 + at) * 5) },
  { Year, Quarter, Channel: 'Partners', Sales: Math.round(18 + step * 3 + Math.sin(at * 2 + step) * 4) },
]));
const SCENARIOS = [['Low', 0.6], ['Base', 1], ['High', 1.5]] as const;
const scenarioRows = SCENARIOS.flatMap(([Scenario, factor]) => NATIONS.map(([Country, , base, growth]) => ({
  Scenario, Country, 'Output in 2030 ($bn)': Math.round(base * (1 + growth * factor) ** 30),
})));
const trendRows = nationRows.filter((row) => ['India', 'Japan', 'Chile', 'Poland'].includes(row.Country));

const NATION_TYPES = { Year: 'Year', Country: 'Country', Region: 'Category', 'Output ($bn)': 'Amount', 'Life expectancy': 'Quantity' };
const SALES_TYPES = { Year: 'Year', Quarter: 'Category', Channel: 'Category', Sales: 'Amount' };

interface Entry {
  type: 'playback';
  options: Record<string, unknown>;
}

interface Example {
  id: string;
  title: string;
  input: ChartAssemblyInput;
  entry?: Entry;
  version?: string | Record<string, unknown>;
}

const year = (options: Record<string, unknown> = {}): Entry => ({ type: 'playback', options: { field: 'Year', ...options } });
const bars = () => chart('Bar Chart', 'Output by country', nationRows, NATION_TYPES, { x: 'Country', y: 'Output ($bn)' }, 340, 210);

const AXES: Example[] = [
  { id: 'axes-bar', title: 'Bars: y holds', entry: year(), input: bars() },
  { id: 'axes-hbar', title: 'Top five: x holds, the bands follow', entry: year(), input: chart('Bar Chart', 'Five largest outputs', topRows, NATION_TYPES, { y: 'Country', x: 'Output ($bn)' }, 340, 210) },
  { id: 'axes-scatter', title: 'Scatter: both axes hold', entry: year(), input: chart('Scatter Plot', 'Output and lifespan', nationRows, NATION_TYPES, { x: 'Output ($bn)', y: 'Life expectancy', color: 'Country' }, 340, 210) },
  { id: 'axes-stack', title: 'Stacked bars: the tallest stack of any step', entry: year(), input: chart('Stacked Bar Chart', 'Sales by quarter and channel', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Channel' }, 340, 210) },
  { id: 'axes-line', title: 'Lines: a field off the x axis plays', entry: year(), input: chart('Line Chart', 'Sales by quarter and channel', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Channel' }, 340, 210) },
  { id: 'axes-independent', title: 'Independent: y follows each step', entry: year({ axes: 'independent' }), input: bars() },
  { id: 'axes-released', title: 'Steps 100× apart: the axis is released', entry: year(), input: chart('Bar Chart', 'Capacity by source', surgeRows, { Year: 'Year', Source: 'Category', 'Capacity (MW)': 'Quantity' }, { x: 'Source', y: 'Capacity (MW)' }, 340, 210) },
];

const CONTROL: Example[] = [
  { id: 'control-loop', title: 'Faster, and over again', entry: year({ interval: 500, loop: true }), input: bars() },
  { id: 'control-initial', title: 'A starting value and a label', entry: year({ initial: 2012, label: 'Fiscal year' }), input: bars() },
  { id: 'control-top', title: 'Above the chart', entry: year({ placement: 'top' }), input: bars() },
  { id: 'control-unordered', title: 'Values with no order', entry: { type: 'playback', options: { field: 'Scenario' } }, input: chart('Bar Chart', 'Output by country in 2030', scenarioRows, { Scenario: 'Category', Country: 'Country', 'Output in 2030 ($bn)': 'Amount' }, { x: 'Country', y: 'Output in 2030 ($bn)' }, 340, 210) },
];

const LIMITS: Example[] = [
  { id: 'limit-none', title: 'The same chart_spec, no entry', input: bars() },
  { id: 'limit-line-x', title: 'The x field of a line', entry: year(), input: chart('Line Chart', 'Output by country', trendRows, NATION_TYPES, { x: 'Year', y: 'Output ($bn)', color: 'Country' }, 340, 210) },
  { id: 'limit-missing', title: 'A field the data lacks', entry: { type: 'playback', options: { field: 'Month' } }, input: bars() },
  { id: 'limit-own-scales', title: 'Panels with a y of their own', entry: year(), input: chart('Bar Chart', 'Output by country', nationRows, NATION_TYPES, { x: 'Country', y: 'Output ($bn)', column: 'Region' }, 460, 210, { independentYAxis: true }) },
];

const scenarios = () => chart('Bar Chart', 'Output by country in 2030', scenarioRows, { Scenario: 'Category', Country: 'Country', 'Output in 2030 ($bn)': 'Amount' }, { x: 'Country', y: 'Output in 2030 ($bn)' }, 340, 210);

const CHANNEL: Example[] = [
  { id: 'channel-static', title: 'No entry: one version, the axis held', version: 'Year', input: bars() },
  { id: 'channel-initial', title: 'No entry: the version it starts on', version: { field: 'Year', initial: 2024 }, input: bars() },
  { id: 'channel-play', title: 'With the entry: it plays, y holds', version: 'Year', entry: year(), input: bars() },
  { id: 'channel-independent', title: 'Independent axes, asked in chart_spec', version: { field: 'Year', axes: 'independent' }, entry: year(), input: bars() },
  { id: 'channel-released', title: 'Versions 100× apart: the axis is released', version: 'Year', entry: year(), input: chart('Bar Chart', 'Capacity by source', surgeRows, { Year: 'Year', Source: 'Category', 'Capacity (MW)': 'Quantity' }, { x: 'Source', y: 'Capacity (MW)' }, 340, 210) },
  { id: 'channel-facet', title: 'With a facet: one version in every panel', version: 'Year', entry: year(), input: chart('Bar Chart', 'Output by country', nationRows, NATION_TYPES, { x: 'Country', y: 'Output ($bn)', column: 'Region' }, 460, 210) },
  { id: 'channel-stack', title: 'Stacked bars: the tallest stack of any version', version: 'Year', entry: year(), input: chart('Stacked Bar Chart', 'Sales by quarter and channel', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Channel' }, 340, 210) },
  { id: 'channel-unordered', title: 'A field with no order', version: 'Scenario', entry: { type: 'playback', options: { field: 'Scenario' } }, input: scenarios() },
  { id: 'channel-unordered-static', title: 'A field with no order, no entry', version: 'Scenario', input: scenarios() },
];

const withEntry = (example: Example): ChartAssemblyInput => {
  const input = example.version
    ? { ...example.input, chart_spec: { ...example.input.chart_spec, encodings: { ...example.input.chart_spec.encodings, version: example.version } } } as ChartAssemblyInput
    : example.input;
  return example.entry ? { ...input, interaction_spec: { interactions: [example.entry] } } as ChartAssemblyInput : input;
};

function PlaybackExample({ example, duration, renderer }: Shared & { example: Example }) {
  const ref = useRef<HTMLDivElement>(null);
  const [warnings, setWarnings] = useState<readonly ChartWarning[]>([]);
  useEffect(() => {
    if (!ref.current) return undefined;
    let live = true;
    const surface = mountChart(ref.current, withEntry(example), { backend: 'vegalite', renderer, transition: { duration } });
    void surface.warnings.then((found) => { if (live) setWarnings(found); });
    const registry = window as unknown as { flintAnimation?: Record<string, InteractiveChartSurface | null> };
    registry.flintAnimation = { ...registry.flintAnimation, [example.id]: surface };
    return () => {
      live = false;
      registry.flintAnimation = { ...registry.flintAnimation, [example.id]: null };
      surface.destroy();
    };
  }, [example, duration, renderer]);
  return (
    <article className="cf-probe ua-case" data-case={example.id}>
      <header className="cf-probe-header">
        <div>
          <h2>{example.title}</h2>
          {example.version && <div><code className="ua-op">{`encodings.version: ${JSON.stringify(example.version)}`}</code></div>}
          <div><code className="ua-op">{example.entry ? JSON.stringify(example.entry) : 'interaction_spec: none'}</code></div>
        </div>
      </header>
      {warnings.length > 0 && (
        <div className="cf-spec-warning">
          <ul>{warnings.map((warning) => <li key={`${warning.code}:${warning.message}`}><code>{warning.code}</code> {warning.message}</li>)}</ul>
        </div>
      )}
      <div className="cf-stage ua-stage"><div ref={ref} className="ua-mount" /></div>
    </article>
  );
}

const examples = (list: readonly Example[]) => function Examples(shared: Shared) {
  return <>{list.map((example) => <PlaybackExample key={example.id} example={example} {...shared} />)}</>;
};

/** The `version` channel in `chart_spec`: what a chart draws with it alone, and with the entry. */
export const PlaybackChannelExamples = examples(CHANNEL);
/** What the axes do across the steps: held per scale, released by the data, or by the author. */
export const PlaybackAxesExamples = examples(AXES);
/** The entry's options for the timer and its control. */
export const PlaybackControlExamples = examples(CONTROL);
/** What the chart draws with no entry, and the entries it drops or cannot hold axes for. */
export const PlaybackLimitExamples = examples(LIMITS);

const WHOLE = {
  data: { values: nationRows },
  semantic_types: NATION_TYPES,
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Output and lifespan (illustrative)',
    encodings: { x: 'Output ($bn)', y: 'Life expectancy', color: 'Region' },
    baseSize: { width: 340, height: 220 },
  },
  interaction_spec: {
    interactions: [
      { type: 'click-highlight' },
      { type: 'playback', options: { field: 'Year', interval: 800, axes: 'shared' } },
    ],
  },
};
const ROWS_MARK = '"__rows__"';
const wholeShown = stringify({ ...WHOLE, data: { values: '__rows__' } }, { maxLength: 60 })
  .replace(ROWS_MARK, `[ /* ${nationRows.length} rows: Year, Country, Region, … */ ]`);

function WholeSpec() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const surface = mountChart(ref.current, WHOLE as unknown as ChartAssemblyInput, { backend: 'vegalite', renderer: 'svg' });
    return () => surface.destroy();
  }, []);
  return (
    <div className="ua-spec">
      <pre className="ua-code">{wholeShown}</pre>
      <article className="cf-probe ua-case" data-case="playback-spec">
        <div className="cf-stage ua-stage"><div ref={ref} className="ua-mount" /></div>
      </article>
    </div>
  );
}

const REPORTS: readonly [string, string, string][] = [
  ['The data lacks the field, or has one value of it', 'The entry is dropped', 'unsupported_interaction'],
  ['The field is the x of a line or an area: one value leaves each series a single point', 'The entry is dropped', 'unsupported_interaction'],
  ['An earlier filter-controls or playback entry already holds the field', 'The entry is dropped', 'conflicting_interactions'],
  ['The backend runs no interactions', 'Every entry is dropped; the chart draws every value at once', 'interactions_ignored'],
  ['A scale\'s steps differ a hundredfold', 'It plays; that scale follows each step', 'playback_axis_follows_steps'],
  ['Measures read against scales of their own (a panel\'s y, a Bar Table\'s columns)', 'It plays; those axes follow each step', 'playback_axes_not_held'],
];

/** A generated note, with what it writes between backticks set as code. */
const withCode = (note: string) => note.split('`').map((part, at) => (at % 2 === 1 ? <code key={at}>{part}</code> : part));

/** The playback design and its spec: where the entry lives, what a step is, what holds across steps. */
export function PlaybackDesign() {
  return (
    <>
      <section className="ua-overview" aria-labelledby="ua-playback-design">
        <h2 id="ua-playback-design">Design</h2>
        <p className="ua-lede">
          Data played over time is not a kind of motion but a source of changes: a timer, as a click is one. What
          plays is how the chart behaves, not what the chart is, so playback is an entry of its own in{' '}
          <code>interaction_spec</code> and <code>chart_spec</code> does not change for it.
        </p>

        <div className="ua-rules">
          <article>
            <span className="ua-rule-n">Rule 1</span>
            <h3>The chart stays the chart</h3>
            <p>
              <code>chart_spec</code> gains no time channel. The entry names one field and the chart shows one value
              of it at a time. Where no interaction runs, the same spec draws every value at once.
            </p>
          </article>
          <article>
            <span className="ua-rule-n">Rule 2</span>
            <h3>A step is a change the reader could have made</h3>
            <p>
              The timer commits each step as moving the control by hand does, so a step animates by the rules every
              change follows. The field's values are versions of the same marks: the chart never adds two together.
            </p>
          </article>
          <article>
            <span className="ua-rule-n">Rule 3</span>
            <h3>What compares across steps holds</h3>
            <p>
              A measure axis is planned once over every step, so a bar's height in one year reads against its height
              in the next. Category bands and the marks are planned at each step.
            </p>
          </article>
        </div>

        <h3 className="ua-sub">Planned once, and at each step</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Planned over</th><th>What</th></tr></thead>
            <tbody>
              <tr><td>Every step</td><td>The span of each measure axis, x or y; the plot, where no band axis sizes it; colour scales; the title's fit and the room kept for furniture</td></tr>
              <tr><td>Each step</td><td>The bands of a category axis and their order; the marks</td></tr>
            </tbody>
          </table>
        </div>
        <p className="ua-note" style={{ marginTop: 14 }}>
          Each scale is decided on its own: a horizontal bar chart's x holds as a vertical one's y does, and a scatter
          holds both. The span is the union of the spans each step would get alone (a stack's tallest total, not the
          sum over the steps). One axis cannot show steps that differ too far: where one step's largest value is a
          hundred times another's, that scale follows each step and the chart reports it.{' '}
          <code>axes: 'independent'</code> asks for that on every measure axis. The author's choice is one for the
          chart; the data's test is per scale.
        </p>

        <h3 className="ua-sub">What still follows each step</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Part</th><th>Why</th></tr></thead>
            <tbody>
              <tr><td>A time axis; an axis the backend computes (a count, a binned or aggregated measure)</td><td>Its span is read from the step's rows</td></tr>
              <tr><td>The room a category axis's labels take</td><td>A longer name moves the plot's edge</td></tr>
              <tr><td>Measures on scales of their own (a facet's independent y, a Bar Table's columns, a sparkline)</td><td>Not held; the chart reports it</td></tr>
              <tr><td>ECharts, Chart.js, Plotly</td><td>Only the Vega-Lite backend holds axes</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="ua-overview" aria-labelledby="ua-playback-spec">
        <h2 id="ua-playback-spec">The spec</h2>
        <pre className="ua-code">{'{ "type": "playback", "options": { "field": "Year" } }'}</pre>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Option</th><th>Type</th><th>What it does</th></tr></thead>
            <tbody>
              {INTERACTION_PRESET_OPTIONS.playback.map((option) => (
                <tr key={option.name}>
                  <td><code>{option.name}</code>{option.required ? ' (required)' : ''}</td>
                  <td><code>{option.type}</code></td>
                  <td>{withCode(option.note)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="ua-subhead">In a whole spec</h3>
        <p className="ua-lede">
          Whether it is playing is state, so the spec does not hold it: a chart mounts paused, on the field's first
          value or on <code>initial</code>. The chart on the right is mounted from exactly this input.
        </p>
        <WholeSpec />

        <h3 className="ua-subhead">From code</h3>
        <pre className="ua-code">{`import { mountChart, playback } from 'flint-chart/interactive';

const surface = mountChart(element, input, { interactions: [playback({ field: 'Year' })] });
surface.dispatch('playback', { value: 2012 });   // show one value
surface.dispatch('playback', { reset: true });   // back to the value it mounted with`}</pre>

        <h3 className="ua-subhead">What the chart reports</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>When</th><th>What happens</th><th>Warning</th></tr></thead>
            <tbody>
              {REPORTS.map(([when, outcome, code]) => <tr key={when}><td>{when}</td><td>{outcome}</td><td><code>{code}</code></td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

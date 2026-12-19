import { useEffect, useRef, useState } from 'react';
import stringify from 'json-stringify-pretty-compact';
import type { ChartAssemblyInput, ChartWarning } from 'flint-chart';
import { mountChart, type InteractiveChartSurface } from 'flint-chart/interactive';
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

const NATION_TYPES = { Year: 'Year', Country: 'Country', Region: 'Category', 'Output ($bn)': 'Amount', 'Life expectancy': 'Quantity' };
const SALES_TYPES = { Year: 'Year', Quarter: 'Category', Channel: 'Category', Sales: 'Amount' };

type Version = string | Record<string, unknown>;

interface Example {
  id: string;
  title: string;
  input: ChartAssemblyInput;
  version?: Version;
  spec?: Record<string, unknown>;
}

const controls = (...fields: unknown[]) => ({ interactions: [{ type: 'filter-controls', options: { fields } }] });
const bars = () => chart('Bar Chart', 'Output by country', nationRows, NATION_TYPES, { x: 'Country', y: 'Output ($bn)' }, 340, 210);
const scenarios = () => chart('Bar Chart', 'Output by country in 2030', scenarioRows, { Scenario: 'Category', Country: 'Country', 'Output in 2030 ($bn)': 'Amount' }, { x: 'Country', y: 'Output in 2030 ($bn)' }, 340, 210);
const surge = () => chart('Bar Chart', 'Capacity by source', surgeRows, { Year: 'Year', Source: 'Category', 'Capacity (MW)': 'Quantity' }, { x: 'Source', y: 'Capacity (MW)' }, 340, 210);
const panels = (chartProperties?: Record<string, unknown>) => chart('Bar Chart', 'Sales by quarter', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', column: 'Channel' }, 340, 210, chartProperties);

const CHANNEL: Example[] = [
  { id: 'channel-default', title: 'A version field: its first version, and the control', version: 'Year', input: bars() },
  { id: 'channel-initial', title: 'The version it starts on', version: { field: 'Year', initial: 2024 }, input: bars() },
  { id: 'channel-unordered', title: 'A field with no order', version: 'Scenario', input: scenarios() },
  { id: 'channel-facet', title: 'With a facet: one version in every panel', version: 'Year', input: panels() },
  { id: 'channel-off', title: 'The control turned off', version: 'Year', spec: { interactions: [], defaults: { version: false } }, input: bars() },
  { id: 'channel-none', title: 'No version field: every row drawn', input: bars() },
];

const AXES: Example[] = [
  { id: 'axes-bar', title: 'Bars: y holds', version: 'Year', input: bars() },
  { id: 'axes-hbar', title: 'Top five: x holds, the bands follow', version: 'Year', input: chart('Bar Chart', 'Five largest outputs', topRows, NATION_TYPES, { y: 'Country', x: 'Output ($bn)' }, 340, 210) },
  { id: 'axes-scatter', title: 'Scatter: both axes hold', version: 'Year', input: chart('Scatter Plot', 'Output and lifespan', nationRows, NATION_TYPES, { x: 'Output ($bn)', y: 'Life expectancy', color: 'Country' }, 340, 210) },
  { id: 'axes-stack', title: 'Stacked bars: the tallest stack of any version', version: 'Year', input: chart('Stacked Bar Chart', 'Sales by quarter and channel', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Channel' }, 340, 210) },
  { id: 'axes-line', title: 'Lines: one line per channel, a year at a time', version: 'Year', input: chart('Line Chart', 'Sales by quarter and channel', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Channel' }, 340, 210) },
  { id: 'axes-independent', title: 'Independent: y follows each version', version: { field: 'Year', axes: 'independent' }, input: bars() },
  { id: 'axes-panels', title: 'Panels with a y of their own: each holds its own', version: 'Year', input: panels({ independentYAxis: true }) },
  { id: 'axes-table', title: 'Bar Table: the bars hold their length', version: 'Year', input: chart('Bar Table', 'Output by country', nationRows, NATION_TYPES, { y: 'Country', x: 'Output ($bn)' }, 340, 240) },
  { id: 'axes-sparkline', title: 'Sparkline: each strip holds its own y', version: 'Year', input: chart('Sparkline', 'Sales by quarter', salesRows, SALES_TYPES, { x: 'Quarter', y: 'Sales', row: 'Channel' }, 340, 200) },
  { id: 'axes-released', title: 'Versions 100× apart: the axis is released', version: 'Year', input: surge() },
];

const CONTROL: Example[] = [
  { id: 'control-loop', title: 'Faster, and over again', version: 'Year', spec: controls({ field: 'Year', play: { interval: 500, loop: true } }), input: bars() },
  { id: 'control-label', title: 'A label', version: 'Year', spec: controls({ field: 'Year', label: 'Fiscal year' }), input: bars() },
  { id: 'control-top', title: 'Above the chart', version: 'Year', spec: { interactions: [{ type: 'filter-controls', options: { fields: ['Year'], placement: 'top' } }] }, input: bars() },
  { id: 'control-no-play', title: 'No play button', version: 'Year', spec: controls({ field: 'Year', play: false }), input: bars() },
  { id: 'control-unordered', title: 'No order, played in a loop', version: 'Scenario', spec: controls({ field: 'Scenario', play: { loop: true } }), input: scenarios() },
];

const TOGETHER: Example[] = [
  { id: 'with-filter', title: 'A filter entry: the version row joins it', version: 'Year', spec: controls('Region'), input: bars() },
  { id: 'with-filter-off', title: 'The same entry, the control turned off', version: 'Year', spec: { ...controls('Region'), defaults: { version: false } }, input: bars() },
  { id: 'one-value-play', title: 'No version field: a one-value filter that plays', spec: controls({ field: 'Year', all: false, play: true }), input: bars() },
  { id: 'one-value-inferred', title: 'No version field: a filter on a field that splits the bars', spec: controls('Year'), input: bars() },
];

const LIMITS: Example[] = [
  { id: 'limit-highlight', title: 'A highlight filter that lists the version field', version: 'Year', spec: { interactions: [{ type: 'filter-controls', options: { mode: 'highlight', fields: ['Year', 'Region'] } }] }, input: bars() },
];

const assembled = (example: Example): ChartAssemblyInput => ({
  ...example.input,
  chart_spec: example.version
    ? { ...example.input.chart_spec, encodings: { ...example.input.chart_spec.encodings, version: example.version } }
    : example.input.chart_spec,
  ...(example.spec ? { interaction_spec: example.spec } : {}),
}) as ChartAssemblyInput;

function PlaybackExample({ example, duration, renderer }: Shared & { example: Example }) {
  const ref = useRef<HTMLDivElement>(null);
  const [warnings, setWarnings] = useState<readonly ChartWarning[]>([]);
  useEffect(() => {
    if (!ref.current) return undefined;
    let live = true;
    const surface = mountChart(ref.current, assembled(example), { backend: 'vegalite', renderer, transition: { duration } });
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
          <div><code className="ua-op">{`encodings.version: ${example.version ? JSON.stringify(example.version) : 'none'}`}</code></div>
          <div><code className="ua-op">{`interaction_spec: ${example.spec ? JSON.stringify(example.spec) : 'none'}`}</code></div>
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

/** The `version` channel alone: what the chart draws, and the control it has without an entry. */
export const PlaybackChannelExamples = examples(CHANNEL);
/** What the axes do across the versions: held per scale, released by the data, or by the author. */
export const PlaybackAxesExamples = examples(AXES);
/** What listing the version field in a filter-controls entry sets: the timer, the label, the place. */
export const PlaybackControlExamples = examples(CONTROL);
/** The version row beside other filter rows, and a field that holds one value with no version stated. */
export const PlaybackTogetherExamples = examples(TOGETHER);
/** A highlight filter that loses the field. */
export const PlaybackLimitExamples = examples(LIMITS);

const WHOLE = {
  data: { values: nationRows },
  semantic_types: NATION_TYPES,
  chart_spec: {
    chartType: 'Scatter Plot',
    title: 'Output and lifespan (illustrative)',
    encodings: { x: 'Output ($bn)', y: 'Life expectancy', color: 'Region', version: { field: 'Year', initial: 2008 } },
    baseSize: { width: 340, height: 220 },
  },
  interaction_spec: {
    interactions: [
      { type: 'click-highlight' },
      { type: 'filter-controls', options: { fields: ['Region', { field: 'Year', play: { interval: 800 } }] } },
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

const STATED: readonly [string, string, string][] = [
  ['Which field holds the versions', 'chart_spec', 'encodings.version, or its field'],
  ['The version drawn first', 'chart_spec', 'encodings.version.initial'],
  ['Whether the measure axes hold across the versions', 'chart_spec', 'encodings.version.axes'],
  ['How the control plays, its label, where it sits', 'interaction_spec', 'the field\'s entry in filter-controls: play, label; placement'],
  ['Whether the control is there without an entry', 'interaction_spec', 'defaults.version'],
  ['The version on screen now, and whether it is playing', 'Neither: it is state', 'surface.getState(), surface.dispatch()'],
];

const VERSION_KEYS: readonly [string, string, string][] = [
  ['field', 'string', 'The field whose values are versions of the chart. It is on no other channel. `"version": "Year"` is short for `{ "field": "Year" }`.'],
  ['initial', 'string | number | boolean', 'The version drawn first. Defaults to the first: the earliest or smallest where the values have an order, else the first in the data.'],
  ['axes', "'shared' | 'independent'", '`shared` plans each measure axis once over every version; `independent` plans it for the version drawn. Defaults to `shared`.'],
];

const FIELD_KEYS: readonly [string, string, string][] = [
  ['play', 'boolean | { interval?, loop? }', 'A play and pause button steps the field\'s values on a timer. `interval` is the milliseconds each value takes, 1000 by default; `loop` starts over after the last. On for the version field unless `false`; off for any other one-value field unless asked.'],
  ['label', 'string', 'The name beside the control. Defaults to the field\'s name.'],
  ['all', 'boolean', '`false` makes any field hold one value. The version field always does.'],
];

const REPORTS: readonly [string, string, string][] = [
  ['A highlight-mode filter lists the version field', 'The field is left out of it; the version row gets a strip of its own', 'conflicting_interactions'],
  ['A second filter entry lists the version field', 'The field is left out of the second', 'conflicting_interactions'],
  ['The data lacks the version field, or has one value of it', 'No version row', 'none'],
  ['The backend runs no interactions', 'Every entry is dropped; the chart stays on the version it draws first', 'interactions_ignored'],
  ['One scale\'s versions differ a hundredfold', 'That scale follows each version', 'version_axis_follows'],
  ['One panel\'s versions differ a hundredfold, where each panel has a y of its own', 'That panel\'s y follows each version', 'version_axis_follows'],
  ['An axis reads a scale the plan does not hold (a second layer\'s, a template\'s own)', 'That axis follows each version', 'version_axes_not_held'],
  ['The version field is also on another channel; initial is not one of its values', 'The spec is refused', 'an error from validation'],
];

/** A generated note, with what it writes between backticks set as code. */
const withCode = (note: string) => note.split('`').map((part, at) => (at % 2 === 1 ? <code key={at}>{part}</code> : part));

/** The design and its spec: where a version is stated, what the control is, what holds across versions. */
export function PlaybackDesign() {
  return (
    <>
      <section className="ua-overview" aria-labelledby="ua-playback-design">
        <h2 id="ua-playback-design">Design</h2>
        <p className="ua-lede">
          Some fields hold versions of one chart: each year, each scenario, is the same marks drawn again. Which
          field that is belongs to what the chart is, so <code>chart_spec</code> names it on a <code>version</code>{' '}
          channel. Stepping and playing through the versions is how the chart behaves, so it lives in{' '}
          <code>interaction_spec</code>: the control is a row of <code>filter-controls</code> that holds one value
          and plays.
        </p>

        <div className="ua-rules">
          <article>
            <span className="ua-rule-n">Rule 1</span>
            <h3>The chart names its versions</h3>
            <p>
              <code>encodings.version</code> names one field, and the chart draws one of its values at a time: the
              first, or <code>initial</code>. Every backend draws that one version, and so does a static image.
            </p>
          </article>
          <article>
            <span className="ua-rule-n">Rule 2</span>
            <h3>The control is there by default</h3>
            <p>
              A mounted chart with a version field has the control without an entry, as it has a tooltip. Listing
              the field in <code>filter-controls</code> sets its options; <code>defaults: {'{ version: false }'}</code>{' '}
              takes it away.
            </p>
          </article>
          <article>
            <span className="ua-rule-n">Rule 3</span>
            <h3>A step is a change the reader could have made</h3>
            <p>
              The timer commits each step as moving the control by hand does, so a step animates by the rules every
              change follows. Versions are never added together: each is drawn from its own rows.
            </p>
          </article>
          <article>
            <span className="ua-rule-n">Rule 4</span>
            <h3>What compares across versions holds</h3>
            <p>
              A measure axis is planned once over every version, when the chart is compiled, so a bar's height in one
              year reads against its height in the next. Category bands and the marks are planned for each version.
            </p>
          </article>
        </div>

        <h3 className="ua-sub">Where each thing is stated</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>What</th><th>Where</th><th>Key</th></tr></thead>
            <tbody>
              {STATED.map(([what, where, key]) => <tr key={what}><td>{what}</td><td>{where}</td><td><code>{key}</code></td></tr>)}
            </tbody>
          </table>
        </div>

        <h3 className="ua-sub">One preset, three kinds of row</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Row</th><th>What it holds</th><th>How it is asked</th><th>The chart without interactions</th></tr></thead>
            <tbody>
              <tr><td>A filter</td><td>Any subset, All included</td><td>A field listed in <code>filter-controls</code></td><td>Every row</td></tr>
              <tr><td>A one-value filter</td><td>Exactly one value</td><td><code>all: false</code>, or a field where All would draw the marks over each other; <code>play</code> adds the timer</td><td>Every row</td></tr>
              <tr><td>The version row</td><td>Exactly one version; it plays</td><td><code>encodings.version</code> in <code>chart_spec</code></td><td>One version, on axes held across them all</td></tr>
            </tbody>
          </table>
        </div>
        <p className="ua-note" style={{ marginTop: 14 }}>
          The control is the same in the last two rows. What differs is the chart: only a version field makes a
          static image, another backend and the axes right, because no assembler reads <code>interaction_spec</code>.
        </p>

        <h3 className="ua-sub">Planned once, and for each version</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Planned over</th><th>What</th></tr></thead>
            <tbody>
              <tr><td>Every version</td><td>The span of each measure axis, x or y; the plot, where no band axis sizes it; colour scales; the title's fit and the room kept for furniture</td></tr>
              <tr><td>Each version</td><td>The bands of a category axis and their order; the marks</td></tr>
            </tbody>
          </table>
        </div>
        <p className="ua-note" style={{ marginTop: 14 }}>
          Each scale is decided on its own: a horizontal bar chart's x holds as a vertical one's y does, and a scatter
          holds both. The span is the union of the spans each version would get alone (a stack's tallest total, not
          the sum over the versions). One axis cannot show versions that differ too far: where one version's largest
          value is a hundred times another's, that scale follows each version and the chart reports it.{' '}
          <code>axes: 'independent'</code> asks for that on every measure axis. The author's choice is one for the
          chart; the data's test is per scale.
        </p>

        <h3 className="ua-sub">What still follows each version</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Part</th><th>Why</th></tr></thead>
            <tbody>
              <tr><td>A time axis; an axis the backend computes (a count, a binned or aggregated measure)</td><td>Its span is read from the version's rows</td></tr>
              <tr><td>The room a category axis's labels take</td><td>A longer name moves the plot's edge</td></tr>
              <tr><td>A y each facet panel scales for itself</td><td>Each panel holds its own span across the versions</td></tr>
              <tr><td>A Bar Table's bars, a Sparkline's strips</td><td>Held: the bars over every version's rows as drawn, each strip over its own values</td></tr>
              <tr><td>An axis on a scale the plan does not hold (a second layer's, a template's own)</td><td>Not held; the chart reports it</td></tr>
              <tr><td>ECharts, Chart.js, Plotly, Excel</td><td>They draw the one version; only the Vega-Lite backend holds axes and runs the control</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="ua-overview" aria-labelledby="ua-playback-spec">
        <h2 id="ua-playback-spec">The spec</h2>
        <h3 className="ua-subhead">In chart_spec</h3>
        <pre className="ua-code">{`"encodings": { "x": "Country", "y": "Output", "version": "Year" }

"encodings": { "x": "Country", "y": "Output", "version": { "field": "Year", "initial": 2012, "axes": "independent" } }`}</pre>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Key</th><th>Type</th><th>What it does</th></tr></thead>
            <tbody>
              {VERSION_KEYS.map(([name, type, note]) => (
                <tr key={name}><td><code>{name}</code></td><td><code>{type}</code></td><td>{withCode(note)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="ua-subhead">In interaction_spec</h3>
        <pre className="ua-code">{`{ "interactions": [{ "type": "filter-controls", "options": { "fields": [{ "field": "Year", "play": { "interval": 500, "loop": true } }] } }] }

{ "interactions": [], "defaults": { "version": false } }`}</pre>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Key of the field's entry</th><th>Type</th><th>What it does</th></tr></thead>
            <tbody>
              {FIELD_KEYS.map(([name, type, note]) => (
                <tr key={name}><td><code>{name}</code></td><td><code>{type}</code></td><td>{withCode(note)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="ua-subhead">In a whole spec</h3>
        <p className="ua-lede">
          Whether it is playing is state, so no spec holds it: a chart mounts paused, on the version it draws first.
          The chart on the right is mounted from exactly this input.
        </p>
        <WholeSpec />

        <h3 className="ua-subhead">From code</h3>
        <pre className="ua-code">{`import { mountChart, filterControls } from 'flint-chart/interactive';

const surface = mountChart(element, input);                                          // the control is there: input names a version field
surface.dispatch('filter-controls', { field: 'Year', value: { in: [2012] } });       // show one version
surface.dispatch('filter-controls', { reset: true });                                // back to the version it mounted with

mountChart(element, input, { interactions: [filterControls({ fields: [{ field: 'Year', play: { interval: 500, loop: true } }] })] });`}</pre>

        <h3 className="ua-subhead">What the chart reports</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>When</th><th>What happens</th><th>Report</th></tr></thead>
            <tbody>
              {REPORTS.map(([when, outcome, code]) => <tr key={when}><td>{when}</td><td>{outcome}</td><td><code>{code}</code></td></tr>)}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

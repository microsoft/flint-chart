import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { ChartAssemblyInput } from 'flint-chart';
import { vegaLiteStages } from '../../../packages/flint-js/src/vegalite/assemble';
import { clockFormat } from '../../../packages/flint-js/src/core/temporal-parse';
import { FlintView } from '../components/FlintView';
import daylight from '../data/df-layout/daylight.json';
import './categorical-temporal-lab.css';

type Example = {
  title: string;
  note: string;
  values: (number | string | null)[];
  semantic?: string;
  chart?: 'Bar Chart' | 'Line Chart';
  color?: boolean;
};

const hours = Array.from({ length: 24 }, (_, i) => i);
const years = Array.from({ length: 13 }, (_, i) => 2012 + i);
const decimal = [6.23, 6.41, 7.43];
const sparse = [6, 7, 18];
const snapshots = [2000, 2001, 2025];
const groups: { title: string; cases: Example[] }[] = [
  {
    title: 'Hour: selected buckets or elapsed time?',
    cases: [
      { title: 'Two shifts', chart: 'Bar Chart', values: [9, 17], note: 'Two selected shifts need two columns. With only two points, distance alone cannot tell us the intent.' },
      { title: 'Three readings', values: sparse, note: 'Auto gives the last gap eleven times the first. Switch to ordinal to compare three selected readings equally.' },
      { title: 'A missing afternoon', chart: 'Line Chart', values: sparse, note: 'Same hours, connected. Equal spacing changes the apparent rate of change.' },
      { title: 'All 24 buckets', chart: 'Bar Chart', values: hours, note: 'Does the full day keep midnight and 23:00 as distinct buckets?' },
      { title: 'Selected hour buckets', chart: 'Bar Chart', values: sparse, note: 'Compare the same three readings as columns. The missing hours do not take up bands.' },
      { title: 'Even intervals', values: [6, 12, 18], note: 'Both scales space these readings equally. Compare the ticks and endpoints instead.' },
      { title: 'Sunrise observations', values: decimal, note: '6.41 is a decimal hour, not 06:41. Check the unequal distances and the aggregation default.' },
      { title: 'The same numbers as a measure', values: decimal, semantic: 'Quantity', note: 'Control: should the ruler match Hour even if the field identity differs?' },
      { title: 'A single half hour', values: [6, 7, 7.5, 8], note: 'Does one fractional observation justify changing the whole field?' },
      { title: 'A missing observation', values: [6.23, null, 6.41, 7.43], note: 'Three dots, both axis lines. The missing hour should not pull the scale back to midnight.' },
    ],
  },
  {
    title: 'Labels, boundaries and midnight',
    cases: [
      { title: 'Unsorted clock labels', values: ['18:00', '06:00', '12:00'], note: 'Check clock order rather than input order.' },
      { title: 'Minute precision', values: ['06:14', '06:25', '07:26'], note: 'The gaps are 11 and 61 minutes. Switch to ordinal to compare three snapshots.' },
      { title: 'Second precision', chart: 'Line Chart', values: ['06:14:10', '06:14:20', '06:14:55'], note: 'The second interval lasts 35 seconds, versus 10 seconds for the first.' },
      { title: 'Clock buckets', chart: 'Bar Chart', values: ['06:14', '06:25', '07:26'], note: 'Same readings as minute precision, compared as three columns.' },
      { title: 'Decimal strings', values: decimal.map(String), note: 'Same values from a text column. Should Flint parse them without an explicit request?' },
      { title: 'Mixed labels and numbers', values: [6.23, 'noon', 18], note: 'A numeric conversion would lose a named observation.' },
      { title: 'Across midnight', chart: 'Line Chart', values: [22, 23, 0, 1], note: 'A clock sorts from midnight. A night shift starts at 22:00. Which needs a date?' },
      { title: 'Across midnight with dates', chart: 'Line Chart', semantic: 'DateTime', values: ['2026-01-01T22:00Z', '2026-01-01T23:00Z', '2026-01-02T00:00Z', '2026-01-02T01:00Z'], note: 'The same shift in UTC, with enough information to preserve chronology.' },
      { title: 'Beyond the clock', values: [0, 12, 24, 36], note: 'Is 24 an end-of-day boundary, or is this elapsed time?' },
      { title: 'Elapsed hours', values: [0, 12, 24, 36], semantic: 'Duration', note: 'Control: compare the ruler, field identity and default aggregation.' },
    ],
  },
  {
    title: 'Color: separate keys, a cycle or a ramp?',
    cases: [
      { title: 'Selected hours', values: sparse, color: true, note: 'Can a reader identify each selected hour?' },
      { title: 'Full day', values: hours, color: true, note: 'Compare with the 24 bars. Are the colors at 23 and 0 neighbors?' },
      { title: 'Twelve years', values: years.slice(0, 12), semantic: 'Year', color: true, note: 'Inspect the individual keys at the current color threshold.' },
      { title: 'Thirteen years', values: years, semantic: 'Year', color: true, note: 'One more year: does the change in legend help readers compare observations?' },
    ],
  },
  {
    title: 'Other calendar granules',
    cases: [
      { title: 'Selected years', values: snapshots, semantic: 'Year', chart: 'Bar Chart', note: 'Should the comparison give each year one band?' },
      { title: 'A long interruption', values: snapshots, semantic: 'Year', chart: 'Line Chart', note: 'The same years on a line. Check how much space 24 years take.' },
      { title: 'Decimal years', values: [2024, 2024.25, 2025], semantic: 'Year', note: 'Does the first quarter survive without rounding or summing years?' },
      { title: 'Compound month codes', values: [202401, 202402, 202411], semantic: 'YearMonth', chart: 'Line Chart', note: 'These integers encode dates, not quantities.' },
      { title: 'Month numbers past December', values: [1, 6, 12, 13, 24], semantic: 'Month', note: 'Month of year or months since enrollment? The field alone is ambiguous.' },
      { title: 'Partial months', values: [1, 6, 12, 13.5, 24], semantic: 'Month', note: 'Compare the change triggered by one fractional month.' },
      { title: 'Week 53', values: [1, 26, 52, 53], semantic: 'Week', note: 'Some calendars have 53 weeks. Should the last two be adjacent?' },
      { title: 'Weekday names', values: ['Fri', 'Mon', 'Wed'], semantic: 'Day', note: 'Check the order of an incomplete week.' },
      { title: 'Quarter labels', values: ['Q4', 'Q1', 'Q2'], semantic: 'Quarter', note: 'A missing quarter need not leave an empty band.' },
      { title: 'Fractional quarters', values: [1, 1.25, 2, 4], semantic: 'Quarter', note: 'Does a fraction imply elapsed quarters rather than a calendar label?' },
    ],
  },
];

function Resolution({ input, channel, semantic }: { input: ChartAssemblyInput; channel: 'x' | 'y' | 'color'; semantic: string }) {
  const resolved = vegaLiteStages(input).analysis.channelSemantics[channel];
  const effective = resolved.semanticAnnotation.semanticType;
  return (
    <div className="ts-resolution">
      <span>{semantic}{effective !== semantic && <b> → {effective}</b>}</span>
      <span>{channel}: <strong>{resolved.type}</strong></span>
      <span>Default: {resolved.aggregationDefault ?? 'none'}</span>
      {resolved.cyclic && <span>Cyclic</span>}
      {resolved.tickConstraint?.integersOnly && <span>Integer ticks</span>}
      {resolved.snapshots && <span>Snapshots</span>}
    </div>
  );
}

function ExampleChart({ example }: { example: Example }) {
  const { title, values, note, semantic = 'Hour', chart = 'Scatter Plot', color } = example;
  const [override, setOverride] = useState<'auto' | 'ordinal' | 'quantitative' | 'temporal'>('auto');
  const channel = color ? 'color' : 'x';
  const field = { field: 'when', ...(override === 'auto' ? {} : { type: override }) };
  const input: ChartAssemblyInput = {
    data: { values: values.map((when, i) => ({ when, observation: i + 1, visits: 10 + (i * 7) % 11 })) },
    semantic_types: { when: semantic, observation: 'Quantity', visits: 'Count' },
    field_display_names: { when: semantic, observation: 'Observation', visits: 'Visits' },
    chart_spec: {
      chartType: chart,
      encodings: color ? { x: 'observation', y: 'visits', color: field } : { x: field, y: 'visits' },
      baseSize: { width: 340, height: 180 }, canvasSize: { width: 440, height: 300 },
    },
    theme_spec: 'datawrapper',
  };
  const numeric = values.every(v => v == null || typeof v === 'number');
  return (
    <figure>
      <div className="ts-controls">
        <strong>{title}</strong>
        <select aria-label={`${title}: ${channel} encoding`} value={override} onChange={event => {
          const value = event.target.value;
          if (value === 'auto' || value === 'ordinal' || value === 'quantitative' || value === 'temporal') setOverride(value);
        }}>
          <option value="auto">Auto</option>
          <option value="ordinal">Ordinal</option>
          {numeric && <option value="quantitative">Quantitative</option>}
          {semantic === 'Hour' && clockFormat(values) && <option value="temporal">Temporal</option>}
        </select>
      </div>
      <code>{JSON.stringify(values)}</code>
      <div className="ts-chart">
        <FlintView spec={input} renderer="svg" ariaLabel={title} width="100%" height={300} fit="scale-down" showWarnings />
      </div>
      <Resolution input={input} channel={channel} semantic={semantic} />
      <figcaption>{note}</figcaption>
    </figure>
  );
}

export function TimeSemanticsLab() {
  const [section, setSection] = useState('All');
  return (
    <section className="ct-lab ts-lab">
      <header className="ct-heading">
        <h1>When is an hour a bucket?</h1>
        <p>Compare selected periods with elapsed time. Change a chart’s encoding without changing its data or annotation.</p>
        <p>Each strip shows the supplied and resolved field type, channel encoding and default aggregation, not an operation applied to the points.</p>
        <label>Review <select value={section} onChange={event => setSection(event.target.value)}>
          <option>All</option>
          <option>Sunrise &amp; sunset</option>
          {groups.map(group => <option key={group.title}>{group.title}</option>)}
        </select></label>
      </header>
      {(section === 'All' || section === 'Sunrise & sunset') && (
        <section className="ct-group">
          <h2>Sunrise &amp; sunset · 44 observations in 11 cities</h2>
          <FlintView spec={daylight} renderer="svg" width="100%" fit="scale-down" showWarnings />
          <Resolution input={daylight} channel="y" semantic={daylight.semantic_types.local_hour.semanticType} />
          <p>Should local clock times inherit the same aggregation default as a quantity? <Link to="../debug-gym?at=df-hour">Compare Hour, Category and Quantity in the debug gym</Link>.</p>
        </section>
      )}
      {groups.filter(group => section === 'All' || section === group.title).map(group => (
        <section className="ct-group" key={group.title}>
          <h2>{group.title}</h2>
          <div className="ct-grid">
            {group.cases.map(example => <ExampleChart key={example.title} example={example} />)}
          </div>
        </section>
      ))}
    </section>
  );
}

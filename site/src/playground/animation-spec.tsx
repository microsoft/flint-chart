import { useEffect, useRef, useState } from 'react';
import stringify from 'json-stringify-pretty-compact';
import type { ChartAssemblyInput } from 'flint-chart';
import { mountChart } from 'flint-chart/interactive';

const YEARS = [2000, 2008, 2016, 2024];
const NATIONS = [
  ['India', 'Asia', 12, 0.07], ['Vietnam', 'Asia', 8, 0.085], ['Japan', 'Asia', 40, 0.002],
  ['Poland', 'Europe', 18, 0.045], ['Spain', 'Europe', 30, 0.015],
  ['Chile', 'Americas', 22, 0.03], ['Peru', 'Americas', 9, 0.04],
] as const;
const rows = YEARS.flatMap((Year) => NATIONS.map(([Country, Region, base, growth]) => ({
  Year, Country, Region, Output: Math.round(base * (1 + growth) ** (Year - 2000)),
})));

const input = {
  data: { values: rows },
  semantic_types: { Year: 'Year', Country: 'Country', Region: 'Category', Output: 'Amount' },
  chart_spec: {
    chartType: 'Bar Chart',
    title: 'Output by country (illustrative)',
    encodings: { x: 'Country', y: 'Output', color: 'Region', version: 'Year' },
    baseSize: { width: 340, height: 210 },
  },
  theme_spec: 'economist',
  interaction_spec: {
    transition: { duration: 600, reveal: { by: 'Region' } },
    interactions: [
      { type: 'click-highlight' },
      { type: 'legend-toggle', options: { transition: false } },
    ],
  },
};

const ROWS_MARK = '"__rows__"';
const shown = stringify({ ...input, data: { values: '__rows__' } }, { maxLength: 54 })
  .replace(ROWS_MARK, `[ /* ${rows.length} rows */ ]`);

const KEYS: readonly [string, string, string][] = [
  ['interaction_spec.transition', 'How every committed change animates. reveal animates the first paint; reveal.by orders it by a field.', '300 ms, ease-in-out, no first-paint animation'],
  ['options.transition on an interaction', 'Overrides the chart\'s for that interaction\'s changes (duration and easing only).', 'The chart\'s transition'],
  ['chart_spec.encodings.version', 'Names the field whose values are versions of the chart: it draws one at a time, on measure axes that hold across them. A mounted chart gets a control that steps and plays them.', 'Every row is drawn at once'],
  ['play on the field in filter-controls', 'Sets how the control plays: interval, loop.', 'One second a version, no loop'],
];

/** One whole input with every animation key in it, beside the chart that input mounts. */
export function SpecExample() {
  const ref = useRef<HTMLDivElement>(null);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const surface = mountChart(ref.current, input as unknown as ChartAssemblyInput, { backend: 'vegalite', renderer: 'svg' });
    return () => surface.destroy();
  }, [run]);
  return (
    <>
      <div className="ua-spec">
        <pre className="ua-code">{shown}</pre>
        <article className="cf-probe ua-case" data-case="spec">
          <div className="cf-stage ua-stage"><div ref={ref} className="ua-mount" /></div>
          <div className="ua-controls">
            <button type="button" onClick={() => setRun((count) => count + 1)}>Replay first paint</button>
          </div>
        </article>
      </div>
      <div className="ua-table-wrap">
        <table className="ua-table">
          <thead><tr><th>Key</th><th>What it does</th><th>If left out</th></tr></thead>
          <tbody>
            {KEYS.map(([key, does, absent]) => (
              <tr key={key}><td><code>{key}</code></td><td>{does}</td><td>{absent}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

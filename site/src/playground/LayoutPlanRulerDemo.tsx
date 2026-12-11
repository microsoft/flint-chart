import { useMemo, useState } from 'react';
import type { TopLevelSpec } from 'vega-lite';
import { spacingRuler, type SpacingRulerInputs } from '../../../packages/flint-js/src/core/ruler';
import { Facts, SvgChart } from './layout-plan-shared';

type RoundingCase = Pick<SpacingRulerInputs, 'extent' | 'fixed' | 'minStep'> & { label: string };

const CASES: RoundingCase[] = [
  { label: 'Crossing zero', extent: [-6.1, 209.5], fixed: { min: false, max: false }, minStep: 0 },
  { label: 'Positive only', extent: [3, 209.5], fixed: { min: false, max: false }, minStep: 0 },
  { label: 'Negative only', extent: [-209.5, -6.1], fixed: { min: false, max: false }, minStep: 0 },
  { label: 'Small fractions', extent: [-0.0061, 0.2095], fixed: { min: false, max: false }, minStep: 0.001 },
  { label: 'Whole counts', extent: [0, 7], fixed: { min: true, max: false }, minStep: 1 },
  { label: 'Fixed bounds', extent: [-1, 1], fixed: { min: true, max: true }, minStep: 0 },
];

const number = (value: number) => String(Number(value.toPrecision(6)));

function RulerExample({ example, height, label }: { example: RoundingCase; height: number; label: string }) {
  const planned = useMemo(() => {
    const ruler = spacingRuler({ ...example, grid: true, length: height, spacing: 60, minSpacing: () => 20 });
    if (!ruler) return undefined;
    const y = {
      type: 'quantitative' as const,
      scale: { domain: ruler.domain, nice: false, zero: false },
      axis: { values: ruler.values, grid: true, domain: false, ticks: false, labelOverlap: false, labelFontSize: 12, title: 'Value' },
    };
    const [lo, hi] = example.extent;
    const spec: TopLevelSpec = {
      width: 360, height,
      layer: [
        {
          data: { values: [{ lo, hi }] },
          mark: { type: 'rect', color: '#e6eff8' },
          encoding: { y: { ...y, field: 'lo' }, y2: { field: 'hi' } },
        },
        {
          data: { values: Array.from({ length: 21 }, (_, index) => ({ index, value: lo + (hi - lo) * index / 20 })) },
          mark: { type: 'line', color: '#2f6fb0', strokeWidth: 2 },
          encoding: { x: { field: 'index', type: 'quantitative', axis: null }, y: { ...y, field: 'value' } },
        },
      ],
    };
    const gap = Math.min(...ruler.values.slice(1).map((value, index) =>
      height * (value - ruler.values[index]) / (ruler.domain[1] - ruler.domain[0])));
    return { ruler, spec, gap };
  }, [example, height]);

  return (
    <article className="lp-panel" data-ruler-example={label}>
      <h3>{label} axis: {height}px</h3>
      {planned ? <>
        <div className="lp-chart-cell"><SvgChart spec={planned.spec} /></div>
        <Facts rows={[
          ['Data extent', example.extent.map(number).join(' to ')],
          ['Rounded bounds', planned.ruler.domain.map(number).join(' to ')],
          ['Visible guides', planned.ruler.values.map(number).join(', ')],
          ['Minimum guide gap', `${planned.gap.toFixed(1)}px`],
        ]} />
      </> : <p className="lp-error" role="alert">No ruler fits this axis with the required label clearance.</p>}
    </article>
  );
}

export function RulerRoundingDemo() {
  const [selected, setSelected] = useState(0);
  const [height, setHeight] = useState(74);
  const example = CASES[selected];
  return (
    <section className="ov-demo lp-demo" id="gridline-rounding" data-demo="gridline-rounding">
      <header className="ov-demo-header">
        <div>
          <h2>Round the bounds, not every displayed gridline</h2>
          <p>Guides target the theme's spacing (60px here) with at least 20px label clearance. Each free bound is the first guide at or past the data. Where five intervals or fewer leave over a fifth of the plot empty, a finer step draws more guides.</p>
        </div>
      </header>
      <div className="ov-backends" role="group" aria-label="Rounding case">
        {CASES.map((item, index) => <button type="button" key={item.label} className={selected === index ? 'active' : ''} aria-pressed={selected === index} onClick={() => setSelected(index)}>{item.label}</button>)}
      </div>
      <label className="lp-slider">
        Test axis height: {height}px
        <input aria-label="Test axis height" type="range" min={40} max={320} value={height} onChange={event => setHeight(Number(event.target.value))} />
      </label>
      <div className="lp-ruler-comparison">
        <RulerExample example={example} height={height} label="Test" />
        <RulerExample example={example} height={300} label="Reference" />
      </div>
      <p className="lp-note">Synthetic data. The pale band is the data extent; white space is rounding headroom. Changing height changes both the guides and how far a bound may round. Fixed bounds and whole-unit ticks remain constraints, not suggestions.</p>
    </section>
  );
}

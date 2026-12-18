import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { siteTheme } from '../../shared/theme';
import { mono, muted, Section } from './parts';
import { WiringMatrix } from './WiringMatrix';

const STAGES: { title: string; owner: string; items: string[] }[] = [
  { title: 'Spec and data', owner: 'Author', items: ['chart type', 'encodings', 'semantic types', 'options'] },
  { title: 'Flint core', owner: 'Decides', items: ['field semantics', 'layout and canvas size', 'colour', 'number format', 'sort and zero baseline', 'legend and label fit'] },
  { title: 'Backend adapter', owner: 'Translates', items: ['shapes the data', 'maps each decision to an engine option'] },
  { title: 'Engine', owner: 'Draws', items: ['Vega-Lite, ECharts, Chart.js, Plotly, CanvasXpress'] },
];

function Pipeline() {
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, flexWrap: 'wrap' }}>
      {STAGES.map((stage, i) => (
        <div key={stage.title} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ width: 200, minHeight: 150, padding: '12px 14px', border: `1px solid ${siteTheme.border}`, borderRadius: 8, background: i === 1 ? 'rgba(9, 105, 218, 0.06)' : '#fff', boxSizing: 'border-box' }}>
            <div style={{ ...muted, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.4 }}>{stage.owner}</div>
            <div style={{ fontWeight: 600, fontSize: 14, margin: '2px 0 8px' }}>{stage.title}</div>
            <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.6 }}>{stage.items.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
          {i < STAGES.length - 1 && <span style={{ color: siteTheme.textMuted, fontSize: 18 }}>→</span>}
        </div>
      ))}
    </div>
  );
}

function Principle({ n, title, children, example }: { n: number; title: string; children: ReactNode; example: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '28px minmax(0, 1fr)', gap: 10, padding: '12px 0', borderTop: `1px solid ${siteTheme.border}`, maxWidth: 820 }}>
      <div style={{ fontSize: 18, fontWeight: 600, color: siteTheme.textMuted }}>{n}</div>
      <div>
        <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 13, lineHeight: 1.6 }}>{children}</div>
        <div style={{ ...muted, marginTop: 4 }}>For example: {example}</div>
      </div>
    </div>
  );
}

const RULES: { title: string; text: string }[] = [
  { title: 'Parity bar', text: 'A backend is asked to wire a decision when the other canvas backends (ECharts, Chart.js, Plotly) already wire it. Gaps they share are tracked, not blocking.' },
  { title: 'Engine bugs', text: 'A bug in the engine is listed as a known limitation. The adapter does not work around it.' },
  { title: 'Native chart types', text: 'Chart types only one engine draws are welcome. “Thin adapter” means not re-doing a step the core owns; it does not mean dropping what the engine can draw.' },
];

export function BackendsOverview() {
  return (
    <section style={{ padding: '12px 0 48px' }}>
      <h1 style={{ margin: '0 0 8px' }}>Backends</h1>
      <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 32px', maxWidth: 760 }}>
        A backend turns Flint’s plan into one charting library’s spec. Flint decides how the chart should read; the backend tells its engine to draw that.
      </p>

      <Section title="Who does what">
        <Pipeline />
      </Section>

      <Section title="Principles">
        <Principle n={1} title="Wire what the core already decided" example="canvas size and type sizes come from the layout, not from the engine’s default canvas.">
          Where Flint has planned, resolved or formatted something and the engine has an option for it, the adapter passes it through.
        </Principle>
        <Principle n={2} title="No second meaning for an existing concept" example="CanvasXpress’s packed circles are a Packed Bubble Chart, because Bubble Chart already names a scatter with size.">
          A chart type name that exists keeps its channels on every backend; a different chart gets its own name. Templates read only the channels they declare, and properties reuse existing keys.
        </Principle>
        <Principle n={3} title="Thin adapter" example="a template does not pick its own colour ramp; it takes the core’s colour decision.">
          Templates shape data. They do not make decisions the pipeline makes. Where the engine cannot do something, it is dropped, not emulated.
        </Principle>
      </Section>

      <Section title="How a backend is reviewed">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16, maxWidth: 980 }}>
          {RULES.map((rule) => (
            <div key={rule.title} style={{ padding: '12px 14px', border: `1px solid ${siteTheme.border}`, borderRadius: 8, background: '#fff' }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 4 }}>{rule.title}</div>
              <div style={{ fontSize: 13, lineHeight: 1.6 }}>{rule.text}</div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="What each backend takes from the core">
        <WiringMatrix />
      </Section>

      <Section title="More">
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.8 }}>
          <li><Link to="canvasxpress">CanvasXpress</Link>: the newest backend, reviewed against these principles</li>
          <li><Link to="../backend-layout/echarts">Layout per backend</Link>: what each backend’s frame measured</li>
          <li><Link to="/documentation/adding-a-backend">Extending backends</Link>: the assembly contract, <span style={mono}>docs/adding-a-backend.md</span></li>
        </ul>
      </Section>
    </section>
  );
}

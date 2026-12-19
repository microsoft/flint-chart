import { AnimationArchitectureIllustration } from './AnimationArchitectureIllustration';
import { AnimationOverview } from './animation-overview';
import { AnimationTabs } from './AnimationTabs';
import { SpecExample } from './animation-spec';
import './click-focus-lab.css';
import './overflow-viewport-lab.css';
import './layout-plan-lab.css';
import './animation-lab.css';

/** The animation design on one page: the architecture, the three rules, and the one knob. */
export function AnimationDesign() {
  return (
    <div className="dev-page ov-page ua-page">
      <header className="dev-page-heading ov-heading">
        <div className="ua-heading-row">
          <h1>Animation: design</h1>
          <AnimationTabs active="design" />
        </div>
        <p>
          A change animates so the reader can follow what changed. Three triggers (a first paint, a committed
          update, a new chart) become one pair of scenes, one plan and two drawers. Nothing asks for motion: it is
          on by default, and <code>transition</code> is the one knob.
        </p>
      </header>

      <AnimationArchitectureIllustration />

      <AnimationOverview />

      <section className="ua-overview" aria-labelledby="ua-knob-title">
        <h2 id="ua-knob-title">The one knob</h2>
        <pre className="ua-code">{`transition?: false | {
  duration?: number;                    // how long what stays takes to move; 300 ms
  easing?: 'ease-in-out' | 'linear';    // linear runs the stages together, for streams
  reveal?: boolean | { by: string };    // animate the first paint; by: a field to order by
}`}</pre>
        <h3 className="ua-subhead">In a whole spec</h3>
        <p className="ua-lede">
          Animation adds no section of its own: three optional keys inside <code>interaction_spec</code>, beside the
          data, the chart and the theme. The chart on the right is mounted from exactly this input.
        </p>
        <SpecExample />
        <h3 className="ua-subhead">What decides the rest</h3>
        <div className="ua-table-wrap">
          <table className="ua-table">
            <thead><tr><th>Decided by</th><th>What</th></tr></thead>
            <tbody>
              <tr><td>The data's semantic types</td><td>Which fields name an element; whether a field gives an order of arrival (a date, a rank, a bin)</td></tr>
              <tr><td>The chart type</td><td>The identity fields; the channel a mark draws its value along</td></tr>
              <tr><td>What a mark draws</td><td>How a first paint builds it: along an index, from an extent, from a size, or by fading</td></tr>
              <tr><td>The spec</td><td><code>transition</code>, <code>reveal</code>, and a <code>version</code> channel, whose control plays</td></tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

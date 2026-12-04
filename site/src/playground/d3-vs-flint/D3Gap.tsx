import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { APPS } from './apps';
import { KIND_LABEL, Panel } from './Case';
import { DF_SIDE, PLANS, type Plan, type PlanExample, type PlanStatus } from './plans';
import type { AppDef, CaseDef, Gap, GapKind } from './types';
import slopeBefore from '../../assets/d3-gap-slope-before.png';
import './d3-vs-flint.css';

const KINDS: GapKind[] = ['missing', 'workaround', 'bug', 'default', 'knob'];
const STATUS_LABEL: Record<PlanStatus, string> = { done: 'Done', next: 'Next', planned: 'Planned', later: 'Later' };
const BEFORE: Record<string, string> = { 'slope-before': slopeBefore };

interface Located { gap: Gap; app: AppDef; item: CaseDef }

const ALL_GAPS: Located[] = APPS.flatMap((app) => app.cases.flatMap((item) => item.gaps.map((gap) => ({ gap, app, item }))));

function findCase(example: PlanExample): { app: AppDef; item: CaseDef } | undefined {
  const app = APPS.find((entry) => entry.id === example.app);
  const item = app?.cases.find((entry) => entry.id === example.case);
  return app && item ? { app, item } : undefined;
}

function Example({ example }: { example: PlanExample }) {
  const found = findCase(example);
  if (!found) return <p className="dg-missing-example">No case {example.app}/{example.case}.</p>;
  const { app, item } = found;
  return (
    <figure className="dg-example">
      <figcaption>
        <Link to={`/playground/d3-vs-flint?app=${app.id}#${app.id}-${item.id}`}>{app.title} · {item.title}</Link>
        <span>{example.caption}</span>
      </figcaption>
      <div className="dvf-row">
        <Panel label="d3, by hand" width={item.width} app={app}>{item.d3}</Panel>
        <Panel label="Flint, as hand-tuned" width={item.width} app={app}>{item.flint}</Panel>
        {example.best && item.flintBest && <Panel label="Flint, every option that helps" width={item.width} app={app}>{item.flintBest}</Panel>}
      </div>
    </figure>
  );
}

function GapList({ gaps }: { gaps: Located[] }) {
  return (
    <ul className="dvf-gaps">
      {[...gaps].sort((a, b) => KINDS.indexOf(a.gap.kind) - KINDS.indexOf(b.gap.kind)).map(({ gap, app, item }, index) => (
        <li key={index}>
          <span className={`dvf-kind dvf-kind-${gap.kind}`}>{KIND_LABEL[gap.kind]}</span>
          <Link className="dvf-area" to={`/playground/d3-vs-flint?app=${app.id}#${app.id}-${item.id}`}>{app.id}/{item.id}</Link>
          <span>{gap.text}</span>
        </li>
      ))}
    </ul>
  );
}

function PlanSection({ plan, index, gaps }: { plan: Plan; index: number; gaps: Located[] }) {
  return (
    <section className="dg-plan" id={plan.id}>
      <h2>
        <span className="dg-index">{index + 1}</span>
        {plan.title}
        <span className={`dg-status dg-status-${plan.status}`}>{STATUS_LABEL[plan.status]}</span>
        <span className="dg-size">size {plan.size}</span>
      </h2>
      <p className="dg-problem">{plan.problem}</p>
      {plan.examples.map((example) => <Example key={`${example.app}-${example.case}`} example={example} />)}
      {plan.before && (
        <figure className="dg-example">
          <figcaption><span>{plan.before.caption}</span></figcaption>
          <img className="dg-before" src={BEFORE[plan.before.src]} alt={plan.before.caption} />
        </figure>
      )}
      <h3>{plan.status === 'done' ? 'What changed' : 'Plan'}</h3>
      <ol className="dg-steps">{plan.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
      <details className="dg-closes">
        <summary>{plan.status === 'done'
          ? `${gaps.length} related gap${gaps.length === 1 ? '' : 's'} still open (the ones this closed are gone from the catalogue)`
          : `${gaps.length} catalogued gap${gaps.length === 1 ? '' : 's'} this closes`}</summary>
        <GapList gaps={gaps} />
      </details>
    </section>
  );
}

/**
 * Where Flint falls short of hand-made d3 charts, shown on real charts (the App charts catalogue:
 * Data Formulator's hand-tuned sample apps), and the plan to close each gap.
 */
export function D3Gap() {
  const closedBy = useMemo(() => PLANS.map((plan) => ALL_GAPS.filter(({ gap }) => plan.closes(gap))), []);
  const unplanned = useMemo(() => ALL_GAPS.filter(({ gap }) => !PLANS.some((plan) => plan.closes(gap))), []);
  const cases = APPS.reduce((sum, app) => sum + app.cases.length, 0);
  const byKind = KINDS.map((kind) => [kind, ALL_GAPS.filter(({ gap }) => gap.kind === kind).length] as const);
  return (
    <div className="dev-page dvf-page dg-page">
      <header className="dev-page-heading">
        <h1>The gap to d3</h1>
        <p>
          Can Flint draw what a careful author draws by hand? Data Formulator&apos;s {APPS.length} hand-tuned sample apps were written
          twice, once with d3 and once with Flint; the <Link to="/playground/d3-vs-flint">App charts</Link> page draws all {cases} charts
          both ways from the same rows and lists {ALL_GAPS.length} gaps. Flint draws the structure of every one of them. What it misses
          is the finish: type that holds its size, labels that say exactly what the author meant, emphasis that reaches the words,
          notes with room of their own. Below, the gaps grouped into plans, each shown on the charts it comes from.
        </p>
      </header>

      <section className="dg-overview">
        <table>
          <thead>
            <tr><th>#</th><th>Plan</th><th>Status</th><th>Size</th><th>Gaps</th></tr>
          </thead>
          <tbody>
            {PLANS.map((plan, index) => (
              <tr key={plan.id}>
                <td>{index + 1}</td>
                <td><a href={`#${plan.id}`} onClick={(event) => { event.preventDefault(); document.getElementById(plan.id)?.scrollIntoView(); }}>{plan.title}</a></td>
                <td><span className={`dg-status dg-status-${plan.status}`}>{STATUS_LABEL[plan.status]}</span></td>
                <td>{plan.size}</td>
                <td>{plan.status === 'done' ? `${closedBy[index].length} open` : closedBy[index].length}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="dg-kinds">
          {byKind.map(([kind, count]) => (
            <p key={kind}><span className={`dvf-kind dvf-kind-${kind}`}>{KIND_LABEL[kind]}</span> {count}: {{
              missing: 'Flint has no way to say it.',
              workaround: 'Flint can only fake it (overlays placed by hand, pixel guesses).',
              bug: 'Flint draws it wrong.',
              default: 'Flint can, but decides worse unless told.',
              knob: 'An option Flint has closes it; the author did not find it.',
            }[kind]}</p>
          ))}
          <p className="dg-note">A gap can fall under more than one plan; {unplanned.length} fall under none yet (listed at the end).</p>
        </div>
      </section>

      {PLANS.map((plan, index) => <PlanSection key={plan.id} plan={plan} index={index} gaps={closedBy[index]} />)}

      <section className="dg-plan" id="df-side">
        <h2>On Data Formulator&apos;s side</h2>
        <p className="dg-problem">Some gaps are how DF drives Flint rather than Flint itself:</p>
        <ul className="dg-steps">{DF_SIDE.map((item, i) => <li key={i}>{item}</li>)}</ul>
      </section>

      {unplanned.length > 0 && (
        <section className="dg-plan" id="unplanned">
          <h2>Not yet in a plan</h2>
          <GapList gaps={unplanned} />
        </section>
      )}
    </div>
  );
}

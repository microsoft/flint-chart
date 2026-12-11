import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { APPS } from './apps';
import { Case, KIND_LABEL } from './Case';
import type { Gap, GapArea, GapKind } from './types';
import './d3-vs-flint.css';

const KINDS: GapKind[] = ['missing', 'workaround', 'bug', 'default', 'knob'];

/** Every gap across the apps, by the part of Flint it is about. */
function Summary() {
  const rows = useMemo(() => {
    const byArea = new Map<GapArea, { gap: Gap; where: string }[]>();
    for (const app of APPS) for (const item of app.cases) for (const gap of item.gaps) {
      if (!byArea.has(gap.area)) byArea.set(gap.area, []);
      byArea.get(gap.area)!.push({ gap, where: `${app.id}-${item.id}` });
    }
    return [...byArea.entries()].sort((a, b) => b[1].length - a[1].length);
  }, []);
  const cases = APPS.reduce((sum, app) => sum + app.cases.length, 0);
  return (
    <section className="dvf-summary">
      <p>
        {APPS.length} apps, {cases} charts. Each chart three ways where it helps: d3 by hand, Flint as the app hand-tuned it,
        and Flint with every option that helps. Gaps are sorted by the part of Flint they are about.
      </p>
      <table>
        <thead>
          <tr><th>Area</th>{KINDS.map((kind) => <th key={kind}>{KIND_LABEL[kind]}</th>)}<th>All</th></tr>
        </thead>
        <tbody>
          {rows.map(([area, gaps]) => (
            <tr key={area}>
              <td><a href={`#area-${area}`}>{area}</a></td>
              {KINDS.map((kind) => <td key={kind}>{gaps.filter(({ gap }) => gap.kind === kind).length || ''}</td>)}
              <td>{gaps.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.map(([area, gaps]) => (
        <div key={area} id={`area-${area}`} className="dvf-area-list">
          <h3>{area}</h3>
          <ul className="dvf-gaps">
            {[...gaps].sort((a, b) => KINDS.indexOf(a.gap.kind) - KINDS.indexOf(b.gap.kind)).map(({ gap, where }, index) => (
              <li key={index}>
                <span className={`dvf-kind dvf-kind-${gap.kind}`}>{KIND_LABEL[gap.kind]}</span>
                <a className="dvf-area" href={`?app=${where.split('-')[0]}#${where}`}>{where}</a>
                <span>{gap.text}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/**
 * The hand-tuned sample apps of Data Formulator (dev/samples), each chart drawn by hand in d3 and with
 * Flint, from the rows the running app gave each chart: is Flint expressive enough for what a careful
 * author draws by hand, and where not, what should Flint learn?
 */
export function D3VsFlint() {
  const [params, setParams] = useSearchParams();
  const selected = params.get('app') ?? 'summary';
  const app = APPS.find((entry) => entry.id === selected);
  return (
    <div className="dev-page dvf-page">
      <header className="dev-page-heading">
        <h1>App charts: d3 vs Flint</h1>
        <p>
          The charts of Data Formulator&apos;s hand-tuned sample apps, written twice by hand: once in d3, once with Flint.
          Same rows, same card width.
        </p>
      </header>
      <nav className="dvf-tabs" aria-label="App">
        <button type="button" className={selected === 'summary' ? 'is-on' : ''} onClick={() => setParams({})}>Summary</button>
        {APPS.map((entry) => (
          <button key={entry.id} type="button" className={entry.id === selected ? 'is-on' : ''} onClick={() => setParams({ app: entry.id })}>
            {entry.title}
          </button>
        ))}
      </nav>
      {!app && <Summary />}
      {app && (
        <div className="dvf-app" style={{ background: app.inks.page }}>
          <p className="dvf-app-summary">{app.summary}</p>
          {app.cases.map((item) => <Case key={item.id} app={app} item={item} />)}
        </div>
      )}
    </div>
  );
}

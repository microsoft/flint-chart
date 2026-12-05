/**
 * Theme improvement: what the style-guide houses add up to, and what was done about it.
 *
 * - Issues: every gap the houses left, grouped by the part of Flint a fix would change.
 * - Findings and bugs: what the review learned, and the Flint bugs it found.
 * - Fixes: the work, area by area and stage by stage. Each stage shows the cases it added, then every chart
 *   of the theme matrix it changed, before and after, so a fix can be reviewed for what it improves and what
 *   it moves in existing themes. Only charts whose rendered SVG changed are listed as visual.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FlintView } from '../../components/FlintView';
import { ScaleToFit } from '../../components/ScaleToFit';
import { VegaLiteView } from '../../components/VegaLiteView';
import { PREVIEW_CASES } from '../../shared/preview-cases';
import { useHouseFonts } from '../house-fonts';
import { Badge, Expected, Md, houseHref } from '../new-theme-test/gaps';
import { canonicalProbe } from '../new-theme-test/findings';
import { REVIEWS, StatusBadge } from '../new-theme-test/review';
import { STYLE_GUIDE_THEMES } from '../new-theme-test/themes';
import { AREAS, type Area, type Stage } from './stages';
import { AREA_CASES, type FixCase } from './cases';
import { REFERENCES, TOPICS, TOPIC_OF_ISSUE, TOPIC_ORDER, themeFor, weight, type Candidate, type CandidateExample, type D3Reference, type TopicFile } from './topics';
import summary from './stages/summary.json';

export interface Change {
  key: string;
  group: 'preset' | 'no-theme' | 'house' | 'case';
  theme: string;
  label: string;
  visual: boolean;
  paths: string[];
  coloursRemoved: string[];
  coloursAdded: string[];
  reportsRemoved: string[];
  reportsAdded: string[];
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}
interface StageData { total: number; byGroup: Record<string, number>; changes: Change[] }

const STAGE_FILES = import.meta.glob(['./stages/*.json', '!./stages/summary.json'], { import: 'default' }) as Record<string, () => Promise<StageData>>;
interface CaseResult { visual: boolean; paths: string[]; coloursRemoved: string[]; coloursAdded: string[]; reportsRemoved: string[]; reportsAdded: string[]; before?: Record<string, unknown>; after?: Record<string, unknown> }
interface CaseFile { baselines?: Record<string, string>; cases: Record<string, CaseResult> }
const CASE_FILES = import.meta.glob('./cases/*.results.json', { import: 'default' }) as Record<string, () => Promise<CaseFile>>;
const SUMMARY = summary as Record<string, { total: number; byGroup: Record<string, number>; changed: Record<string, number> }>;

/** Undo the pack step's de-duplication: data rows shared with `before` are stored once. */
function restore(before: any, after: any): any {
  if (after === '__same_as_before__') return before;
  if (!after || typeof after !== 'object') return after;
  if (Array.isArray(after)) return after.map((item, i) => restore(before?.[i], item));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(after)) out[key] = restore(before?.[key], value);
  return out;
}

const GROUP_LABEL: Record<Change['group'], string> = { preset: 'Shipped preset', 'no-theme': 'No theme', house: 'Style-guide house', case: 'Earlier case' };

function Swatch({ color }: { color: string }) {
  return (
    <span title={color} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, marginRight: 8 }}>
      <span style={{ width: 13, height: 13, background: color, border: '1px solid rgba(0,0,0,0.12)', borderRadius: 2 }} />
      <code>{color}</code>
    </span>
  );
}

export function ChangeCard({ change, look, beforeLabel = 'Before' }: { change: Change; look?: string; beforeLabel?: string }) {
  const after = useMemo(() => (change.after ? restore(change.before, change.after) : undefined), [change]);
  return (
    <article className="tp-card tp-change" data-change={change.key}>
      <header className="tp-change-head">
        <strong>{change.theme}</strong>
        <span className="tp-muted">{change.label}</span>
        {!look && <Badge>{GROUP_LABEL[change.group]}</Badge>}
        <Badge tone={change.visual ? 'warn' : undefined}>{change.visual ? 'visual change' : look ? 'no visible change' : 'spec only'}</Badge>
      </header>
      {look && <p style={{ margin: '0 0 6px' }}><strong>Look at:</strong> {look}</p>}
      <div style={{ fontSize: 12.5 }}>
        {change.coloursRemoved.length > 0 && <div><span className="tp-muted">Colours gone: </span>{change.coloursRemoved.map((c) => <Swatch key={c} color={c} />)}</div>}
        {change.coloursAdded.length > 0 && <div><span className="tp-muted">Colours new: </span>{change.coloursAdded.map((c) => <Swatch key={c} color={c} />)}</div>}
        {change.reportsAdded.map((r, i) => <div key={`${i}-${r}`}>+ report: {r}</div>)}
        {change.reportsRemoved.map((r, i) => <div key={`${i}-${r}`} className="tp-muted">− report: {r}</div>)}
        <details>
          <summary className="tp-muted" style={{ cursor: 'pointer' }}>Spec paths changed ({change.paths.length}{change.paths.length > 12 ? '+' : ''})</summary>
          <pre className="tp-json">{change.paths.join('\n')}</pre>
        </details>
      </div>
      {change.before && after && (
        <div className="tp-panels" style={{ marginTop: 10 }}>
          {[[beforeLabel, change.before], ['After', after]].map(([label, spec]) => (
            <figure key={label as string}>
              <figcaption>{label as string}</figcaption>
              <ScaleToFit height={360} minHeight={120} adaptiveHeight padding={2}>
                <VegaLiteView spec={spec} renderer="svg" />
              </ScaleToFit>
            </figure>
          ))}
        </div>
      )}
    </article>
  );
}


/** Mounts its children once scrolled near, so a page of charts draws as it is read. */
function Lazy({ height, children }: { height: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || shown) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) { setShown(true); observer.disconnect(); } }, { rootMargin: '400px' });
    observer.observe(el);
    return () => observer.disconnect();
  }, [shown]);
  return <div ref={ref} style={shown ? undefined : { minHeight: height }}>{shown ? children : null}</div>;
}

/** The cases a stage added, before and after. */
function StageCases({ area, stage }: { area: Area; stage: Stage }) {
  const [file, setFile] = useState<CaseFile | undefined>();
  useEffect(() => {
    let live = true;
    void CASE_FILES[`./cases/${area.id}.results.json`]?.().then((f) => { if (live) setFile(f); });
    return () => { live = false; };
  }, [area.id]);
  const cases = (AREA_CASES[area.id] ?? []).filter((c) => c.stage === stage.id);
  if (!cases.length) return <StageChanges stage={stage} />;
  const beforeLabel = (c: FixCase) => (c.before === 'baseline'
    ? (file?.baselines?.[c.stage] ? `Before (code just before ${c.stage.toUpperCase()})` : `Before (code before the ${area.label.toLowerCase()} work)`)
    : 'input' in c.before ? 'Before (the house as written)'
      : `Before (without ${c.before.strip.map((p) => p.split('.').pop()).join(', ')})`);
  if (!file) return <p className="tp-muted">Loading…</p>;
  return (
    <>
      {cases.map((c) => {
        const r = file.cases[c.id];
        if (!r) return null;
        const change: Change = { key: c.id, group: 'case', theme: c.theme, label: c.title, ...r };
        return <ChangeCard key={c.id} change={change} look={c.look} beforeLabel={beforeLabel(c)} />;
      })}
    </>
  );
}

/** A stage with no picked cases: the first house charts it visibly changed, before and after. */
function StageChanges({ stage }: { stage: Stage }) {
  const [data, setData] = useState<StageData | undefined>();
  useEffect(() => {
    let live = true;
    void STAGE_FILES[`./stages/${stage.id}.json`]?.().then((d) => { if (live) setData(d); });
    return () => { live = false; };
  }, [stage.id]);
  if (!data) return <p className="tp-muted">Loading…</p>;
  const shown = data.changes.filter((c) => c.visual && c.before && c.after).slice(0, 3);
  if (!shown.length) return <p className="tp-muted">No chart changed visibly: the stage is an option no house states yet, or it changed the spec only.</p>;
  return <>{shown.map((change) => <ChangeCard key={change.key} change={change} />)}</>;
}

const TYPE_LABEL: Record<Candidate['type'], string> = { bug: 'Flint bug', vocabulary: 'Missing word', visual: 'Visual quality' };
const TYPE_TONE: Record<Candidate['type'], string> = { bug: 'kind-realization', vocabulary: 'kind-expressiveness', visual: 'kind-visual-quality' };
const org = (house: string) => themeFor(STYLE_GUIDE_THEMES, house)?.org.replace(/\s*[(–—-].*$/, '') ?? house;
const topicHref = (topic: string, anchor?: string) => `#/playground/theme-improvement?topic=${topic}${anchor ? `&at=${anchor}` : ''}`;

/** Each stage, and the area that holds it, under the topic its issue belongs to. */
const STAGES_BY_TOPIC = new Map<string, { area: Area; stage: Stage }[]>();
for (const area of AREAS) {
  for (const stage of area.stages) {
    const topic = TOPIC_OF_ISSUE.get(canonicalProbe(stage.issue)) ?? 'marks';
    STAGES_BY_TOPIC.set(topic, [...(STAGES_BY_TOPIC.get(topic) ?? []), { area, stage }]);
  }
}

function HouseChips({ houses, limit = 12 }: { houses: string[]; limit?: number }) {
  const [all, setAll] = useState(false);
  const shown = all ? houses : houses.slice(0, limit);
  return (
    <span className="tp-chips">
      {shown.map((house) => <a key={house} className="tp-house-chip" href={houseHref(house)}>{org(house)}</a>)}
      {houses.length > limit && (
        <button type="button" className="tp-link-button" onClick={() => setAll((v) => !v)}>{all ? 'fewer' : `+${houses.length - limit} more`}</button>
      )}
    </span>
  );
}

/** The Flint input an example draws: its gap card's chart, or a gallery case under the house theme. */
function exampleInput(example: CandidateExample): { input?: any; label: string } {
  const theme = themeFor(STYLE_GUIDE_THEMES, example.house);
  const name = theme?.org.replace(/\s*[(–—-].*$/, '') ?? example.house;
  if (!theme) return { label: name };
  if (example.gap) return { input: theme.gaps.find((g) => g.id === example.gap)?.flint, label: name };
  const preview = PREVIEW_CASES.find((c) => c.id === example.chart);
  return {
    label: name,
    input: preview && {
      data: { values: preview.data },
      semantic_types: preview.semantic_types,
      chart_spec: { chartType: preview.chartType, encodings: preview.encodings, baseSize: { width: 340, height: 230 }, title: preview.title, ...(preview.chartProperties ? { chartProperties: preview.chartProperties } : {}) },
      theme_spec: theme.theme,
    },
  };
}

function ExampleNote({ example }: { example: CandidateExample }) {
  const theme = themeFor(STYLE_GUIDE_THEMES, example.house);
  const check = example.gap ? REVIEWS.get(example.house)?.gaps.find((g) => g.id === example.gap) : undefined;
  return (
    <p className="tp-example-note">
      <a href={houseHref(example.house)}>{theme?.org.replace(/\s*[(–—-].*$/, '') ?? example.house}</a>
      {' · '}<code className="tp-probe">{example.gap ?? example.chart}</code>
      {check && <> <StatusBadge status={check.status} /></>}
      <span> — <Md inline>{example.note}</Md></span>
    </p>
  );
}

function FlintPanel({ label, input }: { label: string; input: any }) {
  const spec = useMemo(() => input, [input]);
  return (
    <figure>
      <figcaption>{label}</figcaption>
      <ScaleToFit height={320} minHeight={120} adaptiveHeight padding={2}>
        <FlintView spec={spec} renderer="svg" compact showWarnings={false} />
      </ScaleToFit>
    </figure>
  );
}

function ReferencePanel({ reference }: { reference?: D3Reference }) {
  return (
    <figure className="tp-reference">
      <figcaption>D3 reference: {reference ? reference.caption : 'not drawn yet'}</figcaption>
      {reference && <ScaleToFit height={320} minHeight={120} adaptiveHeight padding={2}>{reference.render()}</ScaleToFit>}
    </figure>
  );
}

/** A further example: Flint under the house theme, beside the guide's hand-made chart where its gap card has one. */
function Example({ example }: { example: CandidateExample }) {
  const { input, label } = exampleInput(example);
  const gap = example.gap ? themeFor(STYLE_GUIDE_THEMES, example.house)?.gaps.find((g) => g.id === example.gap) : undefined;
  if (!input) return null;
  return (
    <div className="tp-example">
      <ExampleNote example={example} />
      <Lazy height={260}>
        <div className={gap?.expectedSpec ? 'tp-panels' : 'tp-panels tp-panels-one'}>
          <FlintPanel label={`Flint today, ${label} theme`} input={input} />
          {gap?.expectedSpec && (
            <figure>
              <figcaption>What the guide asks for (hand-made)</figcaption>
              <Expected gap={gap} />
            </figure>
          )}
        </div>
      </Lazy>
    </div>
  );
}

function CandidateCard({ topic, candidate }: { topic: string; candidate: Candidate }) {
  const [primary, ...rest] = candidate.examples;
  const reference = REFERENCES.get(`${topic}/${candidate.id}`);
  const { input, label } = primary ? exampleInput(primary) : { input: undefined, label: '' };
  const fixed = Boolean(candidate.resolved);
  return (
    <article className="tp-candidate" id={`${topic}-${candidate.id}`} data-candidate={`${topic}/${candidate.id}`}>
      <header className="tp-candidate-head">
        <span className={`tp-sev tp-sev-${candidate.severity}`} title={`${candidate.severity} severity`} />
        <h3>{candidate.title}</h3>
        {fixed ? <Badge tone="done">fixed · {candidate.resolved!.stage}</Badge> : candidate.status === 'regression' && <Badge tone="bad">regression</Badge>}
        <Badge tone={TYPE_TONE[candidate.type]}>{TYPE_LABEL[candidate.type]}</Badge>
        <span className="tp-count">{candidate.houses.length} {candidate.houses.length === 1 ? 'house' : 'houses'}</span>
      </header>
      {primary && <ExampleNote example={primary} />}
      <Lazy height={300}>
        <div className={fixed ? 'tp-panels tp-panels-three' : 'tp-panels'} data-panels>
          {fixed
            ? <figure><figcaption>Issue: Flint before {candidate.resolved!.stage}</figcaption><ScaleToFit height={320} minHeight={120} adaptiveHeight padding={2}><VegaLiteView spec={candidate.resolved!.before} renderer="svg" /></ScaleToFit></figure>
            : input && <FlintPanel label={`Issue: Flint today, ${label} theme`} input={input} />}
          <ReferencePanel reference={reference} />
          {fixed && input && <FlintPanel label="Fixed: Flint today" input={input} />}
        </div>
      </Lazy>
      <div className="tp-candidate-text">
        {fixed && <p className="tp-done"><Md inline>{candidate.resolved!.note}</Md></p>}
        <p><Md inline>{candidate.problem}</Md></p>
        <p><strong>Proposal.</strong> <Md inline>{candidate.proposal}</Md></p>
        <HouseChips houses={candidate.houses} />
      </div>
      {rest.length > 0 && (
        <details className="tp-more">
          <summary>{rest.length} more {rest.length === 1 ? 'example' : 'examples'}</summary>
          {rest.map((example, i) => <Example key={`${example.house}-${i}`} example={example} />)}
        </details>
      )}
    </article>
  );
}

function ResolvedStage({ area, stage, linked }: { area: Area; stage: Stage; linked?: boolean }) {
  const s = SUMMARY[stage.id];
  const houses = s?.changed?.['house:visual'] ?? 0;
  const [open, setOpen] = useState(Boolean(linked));
  useEffect(() => { if (linked) setOpen(true); }, [linked]);
  return (
    <details className="tp-resolved" id={`stage-${stage.id}`} open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="tp-resolved-head">
        <span className="tp-resolved-title">{stage.title}</span>
        <Badge tone="done">{stage.kind === 'option' ? 'option' : 'default'}</Badge>
        {houses > 0 && <span className="tp-count">{houses} house charts changed</span>}
        <span className="tp-resolved-rule">{stage.rule}</span>
      </summary>
      {/* The charts draw only once the entry is opened. */}
      {open && (
        <div className="tp-resolved-body">
          <details className="tp-more">
            <summary>How it was done</summary>
            <Md>{stage.doc}</Md>
          </details>
          <StageCases area={area} stage={stage} />
        </div>
      )}
    </details>
  );
}

function TopicPage({ topic, file, anchor }: { topic: (typeof TOPIC_ORDER)[number]; file?: TopicFile; anchor?: string }) {
  const resolved = STAGES_BY_TOPIC.get(topic.id) ?? [];
  const candidates = [...(file?.candidates ?? [])].filter((c) => !c.resolved).sort((a, b) => weight(b) - weight(a));
  const fixedCandidates = (file?.candidates ?? []).filter((c) => c.resolved);
  const houses = new Set(candidates.flatMap((c) => c.houses));
  return (
    <article>
      <p className="tp-eyebrow"><a href="#/playground/theme-improvement">Theme improvement</a> /</p>
      <h1>{file?.title ?? topic.label}</h1>
      {file && <p className="tp-lead">{file.summary}</p>}
      <div className="tp-stats">
        <div className="tp-stat"><strong>{candidates.length}</strong>open candidates</div>
        <div className="tp-stat"><strong>{candidates.filter((c) => c.status === 'regression').length}</strong>regressions</div>
        <div className="tp-stat"><strong>{houses.size}</strong>houses affected</div>
        <div className="tp-stat"><strong>{fixedCandidates.length + resolved.length}</strong>resolved</div>
      </div>
      {candidates.length > 1 && (
        <ol className="tp-toc">
          {candidates.map((c) => <li key={c.id}><a href={`#${topic.id}-${c.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`${topic.id}-${c.id}`)?.scrollIntoView({ behavior: 'smooth' }); }}>{c.title}</a> <span className="tp-count">{c.houses.length}</span></li>)}
        </ol>
      )}

      <section className="tp-section">
        <h2>Unresolved <span className="tp-count">{candidates.length}</span></h2>
        {!file && <p className="tp-muted">Candidates for this topic are not written yet.</p>}
        {candidates.map((candidate) => <CandidateCard key={candidate.id} topic={topic.id} candidate={candidate} />)}
      </section>

      {file?.vocabulary.length ? (
        <section className="tp-section">
          <h2>Missing words <span className="tp-count">{file.vocabulary.length}</span></h2>
          <p className="tp-section-lead">What the guides say here that no ThemeSpec field can state.</p>
          <table className="tp-table tp-vocab tp-vocab-topic">
            <thead><tr><th>Term</th><th>Houses</th><th>The guides ask</th><th>Proposal</th></tr></thead>
            <tbody>
              {file.vocabulary.map((entry) => (
                <tr key={entry.term}>
                  <td><code>{entry.term}</code></td>
                  <td className="tp-num" title={entry.houses.map(org).join(', ')}>{entry.houses.length}</td>
                  <td><Md inline>{entry.need}</Md></td>
                  <td><Md inline>{entry.proposal}</Md></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      <section className="tp-section tp-resolved-section">
        <h2>Resolved <span className="tp-count">{fixedCandidates.length + resolved.length}</span></h2>
        <p className="tp-section-lead">Fixes already landed for this topic. Open one to see the charts that show it before and after.</p>
        {fixedCandidates.map((candidate) => <CandidateCard key={candidate.id} topic={topic.id} candidate={candidate} />)}
        {resolved.length > 0 && fixedCandidates.length > 0 && <h3 className="tp-earlier">Earlier stages</h3>}
        {resolved.map(({ area, stage }) => <ResolvedStage key={stage.id} area={area} stage={stage} linked={anchor === `stage-${stage.id}`} />)}
        {!resolved.length && !fixedCandidates.length && <p className="tp-muted">None yet.</p>}
      </section>
    </article>
  );
}

function Cover({ onOpen }: { onOpen: (topic: string, anchor?: string) => void }) {
  const all = TOPIC_ORDER.flatMap((topic) => (TOPICS.get(topic.id)?.candidates ?? []).filter((c) => !c.resolved).map((candidate) => ({ topic, candidate })));
  const next = [...all].sort((a, b) => weight(b.candidate) - weight(a.candidate)).slice(0, 10);
  const reviewed = REVIEWS.size;
  return (
    <div>
      <h1>Theme improvement</h1>
      <p className="tp-lead">
        What the {reviewed} <a href="#/playground/new-theme-test">style guides</a> still find wrong, grouped by topic, as of their
        re-review on {[...REVIEWS.values()][0]?.date ?? '—'}. Each topic page lists its open candidates with charts, the words the
        ThemeSpec lacks, and the fixes already landed with their before and after.
      </p>

      <section className="tp-section">
        <h2>Next up</h2>
        <p className="tp-section-lead">The candidates worth doing first across topics: regressions, then by houses affected and severity.</p>
        <ol className="tp-next">
          {next.map(({ topic, candidate }) => (
            <li key={`${topic.id}-${candidate.id}`}>
              <a href={topicHref(topic.id, candidate.id)} onClick={(e) => { e.preventDefault(); onOpen(topic.id, candidate.id); }}>{candidate.title}</a>
              <span className="tp-next-meta">
                {candidate.status === 'regression' && <Badge tone="bad">regression</Badge>}
                <Badge tone={TYPE_TONE[candidate.type]}>{TYPE_LABEL[candidate.type]}</Badge>
                <span className="tp-count">{candidate.houses.length} {candidate.houses.length === 1 ? 'house' : 'houses'} · {topic.label}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section className="tp-section">
        <h2>Topics</h2>
        <div className="tp-topic-list">
          {TOPIC_ORDER.map((topic) => {
            const file = TOPICS.get(topic.id);
            const candidates = (file?.candidates ?? []).filter((c) => !c.resolved);
            const houses = new Set(candidates.flatMap((c) => c.houses)).size;
            const regressions = candidates.filter((c) => c.status === 'regression').length;
            const top = [...candidates].sort((a, b) => weight(b) - weight(a)).slice(0, 3);
            return (
              <a key={topic.id} className="tp-topic-row" href={topicHref(topic.id)} onClick={(e) => { e.preventDefault(); onOpen(topic.id); }}>
                <span className="tp-topic-name">{file?.title ?? topic.label}</span>
                <span className="tp-topic-counts">
                  {candidates.length} open{regressions ? <> · <span className="tp-bad">{regressions} regressed</span></> : null} · {houses} houses · {(STAGES_BY_TOPIC.get(topic.id) ?? []).length} resolved
                </span>
                <span className="tp-topic-summary">{file?.summary ?? 'Not written yet.'}</span>
                {top.length > 0 && <span className="tp-topic-top">{top.map((c) => c.title).join(' · ')}</span>}
              </a>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** The topic an old link meant: a stage, an issue, or an area. */
function topicOfOldLink(params: URLSearchParams): string | undefined {
  const stage = params.get('stage');
  if (stage) {
    for (const [topic, list] of STAGES_BY_TOPIC) if (list.some(({ stage: s }) => s.id === stage)) return topic;
  }
  const issue = params.get('issue');
  if (issue) return TOPIC_OF_ISSUE.get(canonicalProbe(issue));
  return undefined;
}

export function ThemeImprovement() {
  // The house faces load before any chart measures its text, so before and after draw in the house's type.
  const fontsReady = useHouseFonts();
  const [params, setParams] = useSearchParams();
  const requested = params.get('topic') ?? topicOfOldLink(params);
  const topic = TOPIC_ORDER.find((t) => t.id === requested);
  const anchor = params.get('at') ?? (params.get('stage') ? `stage-${params.get('stage')}` : undefined);
  const open = (id: string | null, at?: string) => {
    setParams(id ? { topic: id, ...(at ? { at } : {}) } : {});
    window.scrollTo({ top: 0 });
  };
  useEffect(() => {
    if (!anchor || !topic || !fontsReady) return;
    const id = anchor.startsWith('stage-') ? anchor : `${topic.id}-${anchor}`;
    const timer = window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 300);
    return () => window.clearTimeout(timer);
  }, [anchor, topic, fontsReady]);
  return (
    <div className="tp-page tp-improve">
      {topic && (
        <nav className="tp-topic-strip" aria-label="Topics">
          {TOPIC_ORDER.map((t) => (
            <button key={t.id} type="button" className={t.id === topic.id ? 'is-on' : undefined} onClick={() => open(t.id)}>{t.label}</button>
          ))}
        </nav>
      )}
      {!fontsReady ? <p className="tp-muted">Loading house fonts…</p>
        : topic ? <TopicPage key={topic.id} topic={topic} file={TOPICS.get(topic.id)} anchor={anchor} /> : <Cover onOpen={open} />}
    </div>
  );
}

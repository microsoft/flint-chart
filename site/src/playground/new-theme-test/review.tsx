/**
 * The re-review: each house drawn again with today's Flint and checked against its guide and reference charts
 * (reviews/<id>.json). A house page shows its verdict, every earlier gap's standing, the shortfalls nobody had
 * named and the words the ThemeSpec lacks; the index adds them up across houses.
 */
import { useState, type ReactNode } from 'react';
import { Badge, KindBadge, Md, houseHref } from './gaps';
import { PROBES, canonicalProbe } from './findings';
import type { GapStatus, HouseReview, ReviewGap, StyleGuideTheme, ThemeGap } from './types';

export const REVIEWS = new Map(
  Object.values(import.meta.glob('./reviews/*.json', { eager: true, import: 'default' }) as Record<string, HouseReview>)
    .map((review) => [review.id, review]),
);

export const STATUS_LABEL: Record<GapStatus, string> = {
  closed: 'closed', improved: 'improved', open: 'still open', regressed: 'regressed', obsolete: 'obsolete',
};
const STATUS_TONE: Record<GapStatus, string> = {
  closed: 'done', improved: 'better', open: 'neutral', regressed: 'bad', obsolete: 'faint',
};
const STATUS_ORDER: GapStatus[] = ['regressed', 'open', 'improved', 'closed', 'obsolete'];

export function StatusBadge({ status }: { status: GapStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>;
}

/** Five dots, as many filled as the house reads like itself. */
export function Likeness({ value }: { value: number }) {
  return (
    <span className="tp-likeness" title={`Likeness ${value} of 5`} aria-label={`Likeness ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((step) => <span key={step} className={step <= value ? 'is-on' : undefined} />)}
    </span>
  );
}

/** The house's verdict, under its name. */
export function Verdict({ review }: { review: HouseReview }) {
  return (
    <div className="tp-verdict">
      <Likeness value={review.likeness} />
      <p>{review.verdict}</p>
      <span className="tp-faint">Re-reviewed {review.date}</span>
    </div>
  );
}

/** Small issues the review saw on one gallery chart. */
export function ChartNotes({ review, chart }: { review: HouseReview | undefined; chart: string }) {
  const notes = review?.charts.find((entry) => entry.chart === chart)?.notes ?? [];
  if (!notes.length) return null;
  return <ul className="tp-chart-notes">{notes.map((note, i) => <li key={i}><Md inline>{note}</Md></li>)}</ul>;
}

function NewGap({ gap }: { gap: ReviewGap }) {
  return (
    <details className="tp-gap" id={`new-${gap.id}`}>
      <summary>
        <span className={`tp-sev tp-sev-${gap.severity}`} title={`${gap.severity} severity`} />
        <span className="tp-gap-title">{gap.title}</span>
        {gap.probe && <code className="tp-probe" title={PROBES[gap.probe]}>{gap.probe}</code>}
        <KindBadge kind={gap.kind} />
      </summary>
      <div className="tp-gap-detail">
        <dl className="tp-kv">
          <dt>Guide</dt><dd><Md inline>{gap.rule}</Md></dd>
          <dt>Flint now</dt><dd><Md inline>{gap.current}</Md></dd>
          <dt>Expected</dt><dd><Md inline>{gap.expected}</Md></dd>
          {gap.proposal && <><dt>Proposal</dt><dd><Md inline>{gap.proposal}</Md></dd></>}
          {gap.charts?.length ? <><dt>Charts</dt><dd>{gap.charts.map((chart) => <code key={chart} className="tp-probe">{chart}</code>)}</dd></> : null}
        </dl>
      </div>
    </details>
  );
}

/** 3. The review: earlier gaps re-checked, new ones, and what the vocabulary cannot say. */
export function ReviewSection({ theme, review, renderGap }: {
  theme: StyleGuideTheme; review: HouseReview; renderGap: (gap: ThemeGap) => ReactNode;
}) {
  const [shown, setShown] = useState<GapStatus | 'all'>('all');
  const byId = new Map(review.gaps.map((entry) => [entry.id, entry]));
  const checked = theme.gaps.flatMap((gap) => (byId.get(gap.id) ? [byId.get(gap.id)!] : []));
  const counts = STATUS_ORDER.map((status) => [status, checked.filter((entry) => entry.status === status).length] as const)
    .filter(([, count]) => count > 0);
  const earlier = theme.gaps
    .map((gap) => ({ gap, check: byId.get(gap.id) }))
    .filter(({ check }) => shown === 'all' || check?.status === shown)
    .sort((a, b) => STATUS_ORDER.indexOf(a.check?.status ?? 'open') - STATUS_ORDER.indexOf(b.check?.status ?? 'open'));
  const rank = { high: 0, medium: 1, low: 2 } as const;
  return (
    <>
      <section className="tp-section">
        <h2>New this review <span className="tp-count">{review.newGaps.length}</span></h2>
        <p className="tp-section-lead">Shortfalls no earlier gap names, found by drawing the house again and setting each chart beside the guide.</p>
        {review.newGaps.length
          ? [...review.newGaps].sort((a, b) => rank[a.severity] - rank[b.severity]).map((gap) => <NewGap key={gap.id} gap={gap} />)
          : <p className="tp-muted">None.</p>}
      </section>

      {review.vocabulary.length > 0 && (
        <section className="tp-section">
          <h2>Words the ThemeSpec lacks <span className="tp-count">{review.vocabulary.length}</span></h2>
          <p className="tp-section-lead">What this guide says that no ThemeSpec field can state, and how it might.</p>
          <table className="tp-table tp-vocab">
            <thead><tr><th>Term</th><th>The guide asks</th><th>Proposal</th></tr></thead>
            <tbody>
              {review.vocabulary.map((entry, i) => (
                <tr key={i}>
                  <td><code>{entry.term}</code>{entry.probe && <div className="tp-faint">{entry.probe}</div>}</td>
                  <td><Md inline>{entry.need}</Md></td>
                  <td><Md inline>{entry.proposal}</Md></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <section className="tp-section">
        <h2>Earlier gaps, re-checked <span className="tp-count">{theme.gaps.length}</span></h2>
        <div className="tp-filter">
          <button type="button" className={shown === 'all' ? 'is-on' : undefined} onClick={() => setShown('all')}>All</button>
          {counts.map(([status, count]) => (
            <button key={status} type="button" className={shown === status ? 'is-on' : undefined} onClick={() => setShown(status)}>
              {STATUS_LABEL[status]} <span className="tp-count">{count}</span>
            </button>
          ))}
        </div>
        {earlier.map(({ gap, check }) => (
          <div key={gap.id} className="tp-recheck">
            <div className="tp-recheck-head">
              {check ? <StatusBadge status={check.status} /> : <Badge>not re-checked</Badge>}
              {check?.note && <span className="tp-recheck-note"><Md inline>{check.note}</Md></span>}
            </div>
            {renderGap(gap)}
          </div>
        ))}
      </section>
    </>
  );
}

/** Across every reviewed house: how they stand, the vocabulary they lack, and where small issues gather. */
export function ReviewOverview({ themes, onOpen }: { themes: StyleGuideTheme[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const reviewed = themes.filter((theme) => REVIEWS.has(theme.id));
  if (!reviewed.length) return null;
  const reviews = reviewed.map((theme) => REVIEWS.get(theme.id)!);
  const tally = new Map<GapStatus, number>();
  for (const review of reviews) for (const entry of review.gaps) tally.set(entry.status, (tally.get(entry.status) ?? 0) + 1);
  const likeness = reviews.reduce((sum, review) => sum + review.likeness, 0) / reviews.length;
  const regressed = reviews.flatMap((review) => review.gaps.filter((entry) => entry.status === 'regressed').map((entry) => ({ house: review.id, ...entry })));
  const newGaps = reviews.flatMap((review) => review.newGaps.map((gap) => ({ house: review.id, gap })));
  const org = new Map(themes.map((theme) => [theme.id, theme.org]));

  // Vocabulary, grouped by its probe (or its term where it names none), largest first.
  const vocab = new Map<string, { key: string; houses: Set<string>; entries: { house: string; term: string; need: string; proposal: string }[] }>();
  for (const review of reviews) {
    for (const entry of review.vocabulary) {
      const key = entry.probe ? canonicalProbe(entry.probe) : entry.term;
      const group = vocab.get(key) ?? { key, houses: new Set(), entries: [] };
      group.houses.add(review.id);
      group.entries.push({ house: review.id, ...entry });
      vocab.set(key, group);
    }
  }
  const vocabGroups = [...vocab.values()].sort((a, b) => b.houses.size - a.houses.size || a.key.localeCompare(b.key));

  // New gaps by probe, and by kind.
  const byProbe = new Map<string, typeof newGaps>();
  for (const entry of newGaps) {
    const key = entry.gap.probe ? canonicalProbe(entry.gap.probe) : '(unfiled)';
    byProbe.set(key, [...(byProbe.get(key) ?? []), entry]);
  }
  const probeGroups = [...byProbe.entries()].sort((a, b) => new Set(b[1].map((e) => e.house)).size - new Set(a[1].map((e) => e.house)).size);

  // Small issues by gallery chart.
  const byChart = new Map<string, { house: string; note: string }[]>();
  for (const review of reviews) for (const entry of review.charts) {
    byChart.set(entry.chart, [...(byChart.get(entry.chart) ?? []), ...entry.notes.map((note) => ({ house: review.id, note }))]);
  }
  const chartGroups = [...byChart.entries()].sort((a, b) => b[1].length - a[1].length);

  const HouseLink = ({ id }: { id: string }) => (
    <a href={houseHref(id)} onClick={(event) => { event.preventDefault(); onOpen(id); }}>{org.get(id) ?? id}</a>
  );

  return (
    <section className="tp-section tp-overview">
      <h2>Re-review, {reviews[0].date}</h2>
      <p className="tp-section-lead">
        Every house drawn again with today&apos;s Flint and set beside its guide and reference charts: the earlier gaps re-checked,
        new ones named, and the words the ThemeSpec lacks gathered here across houses.
      </p>
      <div className="tp-stats">
        <div className="tp-stat"><strong>{reviews.length}</strong>houses re-reviewed</div>
        <div className="tp-stat"><strong>{likeness.toFixed(1)}</strong>mean likeness of 5</div>
        {STATUS_ORDER.map((status) => tally.get(status) ? (
          <div key={status} className="tp-stat"><strong>{tally.get(status)}</strong>earlier gaps {STATUS_LABEL[status]}</div>
        ) : null)}
        <div className="tp-stat"><strong>{newGaps.length}</strong>new gaps</div>
        <div className="tp-stat"><strong>{vocabGroups.length}</strong>missing words</div>
      </div>

      {regressed.length > 0 && (
        <>
          <h3>Regressions <span className="tp-count">{regressed.length}</span></h3>
          <p className="tp-section-lead">Earlier gaps that read worse today than when they were filed: the first things to look at.</p>
          <ul className="tp-compact-list tp-regressions">
            {regressed.map(({ house, id, note }) => (
              <li key={`${house}-${id}`}><HouseLink id={house} /> <code className="tp-probe">{id}</code> <Md inline>{note}</Md></li>
            ))}
          </ul>
        </>
      )}

      <h3>Words the ThemeSpec lacks, across houses</h3>
      <table className="tp-table tp-vocab">
        <thead><tr><th>Concept</th><th>Houses</th><th>What they ask, and a proposal</th></tr></thead>
        <tbody>
          {vocabGroups.map((group) => (
            <tr key={group.key}>
              <td><code>{group.key}</code>{PROBES[group.key] && <div className="tp-faint">{PROBES[group.key]}</div>}</td>
              <td className="tp-num">{group.houses.size}</td>
              <td>
                <button type="button" className="tp-link-button" onClick={() => setOpen(open === group.key ? null : group.key)}>
                  {open === group.key ? 'Hide' : `${group.entries[0].term}${group.entries.length > 1 ? ` and ${group.entries.length - 1} more` : ''}`}
                </button>
                {open === group.key && (
                  <ul className="tp-compact-list">
                    {group.entries.map((entry, i) => (
                      <li key={i}><HouseLink id={entry.house} />: <code>{entry.term}</code> — {entry.need} <span className="tp-muted">→ {entry.proposal}</span></li>
                    ))}
                  </ul>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>New gaps by issue</h3>
      <div className="tp-families">
        {probeGroups.map(([probe, entries]) => (
          <details key={probe} className="tp-family-details">
            <summary>
              <code className="tp-probe">{probe}</code>
              <span className="tp-count">{new Set(entries.map((e) => e.house)).size} houses · {entries.length} gaps</span>
              <span className="tp-faint tp-family-desc">{PROBES[probe] ?? ''}</span>
            </summary>
            <ul className="tp-compact-list">
              {entries.map(({ house, gap }) => (
                <li key={`${house}-${gap.id}`}>
                  <span className={`tp-sev tp-sev-${gap.severity}`} /> <HouseLink id={house} />: {gap.title} <KindBadge kind={gap.kind} />
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      <h3>Small issues by chart</h3>
      <div className="tp-families">
        {chartGroups.map(([chart, notes]) => (
          <details key={chart} className="tp-family-details">
            <summary><code className="tp-probe">{chart}</code><span className="tp-count">{notes.length} notes · {new Set(notes.map((n) => n.house)).size} houses</span></summary>
            <ul className="tp-compact-list">
              {notes.map((entry, i) => <li key={i}><HouseLink id={entry.house} />: <Md inline>{entry.note}</Md></li>)}
            </ul>
          </details>
        ))}
      </div>

      <h3>Houses by likeness</h3>
      <div className="tp-likeness-list">
        {[...reviews].sort((a, b) => b.likeness - a.likeness || a.id.localeCompare(b.id)).map((review) => (
          <div key={review.id} className="tp-likeness-row">
            <Likeness value={review.likeness} />
            <HouseLink id={review.id} />
            <span className="tp-muted">{review.verdict}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

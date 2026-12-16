/**
 * Theme vocabulary: Jonathan's chart-component inventory against Flint's theme spec, both ways —
 * which of his components Flint names (and where: the theme, the chart, or nowhere), and which of
 * Flint's terms his list has no row for. Each term carries a small patch drawing of itself.
 */
import { useMemo, useState } from 'react';
import { siteTheme } from '../../shared/theme';
import { useScrollToAt } from '../useScrollToAt';
import { Glyph } from './glyphs';
import { CATEGORIES, COMPONENTS, COVERAGE_META, FLINT_ONLY, toCsv, type Component, type Coverage } from './vocabulary';

const COVERAGES = Object.keys(COVERAGE_META) as Coverage[];
type Shown = 'all' | 'Visible' | 'Invisible';

function Badge({ coverage }: { coverage: Coverage }) {
  const meta = COVERAGE_META[coverage];
  return (
    <span title={meta.label} style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 999, whiteSpace: 'nowrap', color: meta.color, background: meta.background, fontWeight: 600 }}>
      {meta.short}
    </span>
  );
}

/** Backticks in a note set code. */
function Note({ text }: { text?: string }) {
  if (!text) return null;
  return (
    <p className="tv-note">
      {text.split(/(`[^`]+`)/).map((part, i) => (part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part))}
    </p>
  );
}

function Knobs({ item }: { item: Component }) {
  const knobs = [['Color', item.color], ['Thickness', item.thickness], ['Size', item.size]].filter(([, v]) => v);
  if (!knobs.length) return null;
  return (
    <dl className="tv-knobs">
      {knobs.map(([k, v]) => (
        <div key={k}><dt>{k}</dt><dd><code>{v}</code></dd></div>
      ))}
    </dl>
  );
}

function ComponentCard({ item }: { item: Component }) {
  return (
    <article className="tv-card" data-coverage={item.coverage}>
      <Glyph id={item.glyph} />
      <div className="tv-card-body">
        <div className="tv-card-head">
          <span className="tv-id">{item.id}</span>
          <strong>{item.component}</strong>
        </div>
        <div className="tv-tags">
          <Badge coverage={item.coverage} />
          {item.visibility === 'Invisible' && <span className="tv-invisible">invisible</span>}
        </div>
        {item.flint.length > 0 && (
          <div className="tv-paths">{item.flint.map((p) => <code key={p}>{p}</code>)}</div>
        )}
        <Knobs item={item} />
        <Note text={item.note} />
      </div>
    </article>
  );
}

function CoverageBar({ items }: { items: Component[] }) {
  return (
    <div className="tv-bar" aria-hidden="true">
      {COVERAGES.map((c) => {
        const n = items.filter((i) => i.coverage === c).length;
        return n ? <span key={c} style={{ flex: n, background: COVERAGE_META[c].color }} title={`${COVERAGE_META[c].short}: ${n}`} /> : null;
      })}
    </div>
  );
}

function download() {
  const blob = new Blob([toCsv()], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'chart-components-flint.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoking at once can cancel the download before the browser reads the blob.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ThemeVocabulary() {
  useScrollToAt();
  const [on, setOn] = useState<Set<Coverage>>(new Set(COVERAGES));
  const [shown, setShown] = useState<Shown>('all');
  const [query, setQuery] = useState('');

  const counts = useMemo(() => Object.fromEntries(COVERAGES.map((c) => [c, COMPONENTS.filter((i) => i.coverage === c).length])) as Record<Coverage, number>, []);
  const match = (text: string) => text.toLowerCase().includes(query.trim().toLowerCase());
  const visible = COMPONENTS.filter((i) => on.has(i.coverage)
    && (shown === 'all' || i.visibility === shown)
    && (!query.trim() || match(i.component) || i.flint.some(match) || match(i.category)));
  const flintOnly = FLINT_ONLY.filter((t) => !query.trim() || match(t.name) || match(t.path) || match(t.note));
  const flintGroups = [...new Set(FLINT_ONLY.map((t) => t.group))];

  const toggle = (c: Coverage) => setOn((prev) => {
    const next = new Set(prev);
    if (next.has(c) && next.size === 1) return new Set(COVERAGES);
    if (prev.size === COVERAGES.length) return new Set([c]);
    next.has(c) ? next.delete(c) : next.add(c);
    return next.size ? next : new Set(COVERAGES);
  });

  return (
    <div className="dev-page tv-page" style={{ gap: 24 }}>
      <style>{styles}</style>
      <header className="dev-page-heading tv-wide">
        <h1>Theme vocabulary: Jonathan’s components vs Flint</h1>
        <p className="tv-lead">
          Jonathan’s inventory (<code>chart-components.xlsx</code>) lists {COMPONENTS.length} parts of a chart in {CATEGORIES.length} groups. Each is answered against Flint’s vocabulary: named in the theme spec, named only per chart (chart spec, annotations, interactions), drawn by Flint with no word for it, or missing. The second half lists {FLINT_ONLY.length} Flint theme terms his list has no row for. Each term has a small drawing; the orange part is the term.
        </p>
        <div className="tv-summary">
          {COVERAGES.map((c) => (
            <button key={c} type="button" className="tv-chip" aria-pressed={on.has(c)} onClick={() => toggle(c)}
              style={{ color: COVERAGE_META[c].color, background: on.has(c) ? COVERAGE_META[c].background : 'transparent', borderColor: on.has(c) ? COVERAGE_META[c].color : siteTheme.border }}>
              <strong>{counts[c]}</strong> {COVERAGE_META[c].label}
            </button>
          ))}
        </div>
        <div className="tv-controls">
          <span className="tv-seg" role="radiogroup" aria-label="Visibility">
            {(['all', 'Visible', 'Invisible'] as Shown[]).map((s) => (
              <button key={s} type="button" role="radio" aria-checked={shown === s} onClick={() => setShown(s)}>{s === 'all' ? 'All' : s}</button>
            ))}
          </span>
          <input type="search" placeholder="Filter by name or Flint path" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button type="button" className="tv-download" onClick={download} title="Jonathan’s sheet with Does it Exist?, Color, Thickness and Size filled in">
            Download his sheet, filled in (CSV)
          </button>
        </div>
        <nav className="tv-index" aria-label="Groups">
          {CATEGORIES.map((cat) => {
            const items = COMPONENTS.filter((i) => i.category === cat);
            return (
              <a key={cat} href={`#/playground/theme-vocabulary?at=${encodeURIComponent(cat)}`}>
                <span>{cat}</span>
                <CoverageBar items={items} />
              </a>
            );
          })}
          <a href="#/playground/theme-vocabulary?at=flint-only"><span><strong>Flint only</strong> ({FLINT_ONLY.length})</span></a>
        </nav>
      </header>

      <section id="jonathan" className="tv-wide">
        <h2>Jonathan’s components, answered by Flint <span className="tv-count">{visible.length} of {COMPONENTS.length}</span></h2>
        {CATEGORIES.map((cat) => {
          const items = visible.filter((i) => i.category === cat);
          if (!items.length) return null;
          const all = COMPONENTS.filter((i) => i.category === cat);
          return (
            <div key={cat} id={cat} className="tv-group">
              <h3>
                {cat}
                <span className="tv-count">
                  {COVERAGES.map((c) => {
                    const n = all.filter((i) => i.coverage === c).length;
                    return n ? <span key={c} style={{ color: COVERAGE_META[c].color }}>{n} {COVERAGE_META[c].short.toLowerCase()}</span> : null;
                  })}
                </span>
              </h3>
              <div className="tv-grid">
                {items.map((item) => <ComponentCard key={item.id} item={item} />)}
              </div>
            </div>
          );
        })}
      </section>

      <section id="flint-only" className="tv-wide">
        <h2>In Flint’s theme, not in Jonathan’s list <span className="tv-count">{flintOnly.length}</span></h2>
        <p className="tv-lead">
          Mostly policy and roles rather than parts: how loud a rule is, which axis a style follows, what to drop when it repeats, and the inks a value takes by its role.
        </p>
        {flintGroups.map((group) => {
          const terms = flintOnly.filter((t) => t.group === group);
          if (!terms.length) return null;
          return (
            <div key={group} className="tv-group">
              <h3>{group}</h3>
              <div className="tv-grid">
                {terms.map((t) => (
                  <article key={t.path} className="tv-card" data-coverage="flint">
                    <Glyph id={t.glyph} />
                    <div className="tv-card-body">
                      <div className="tv-card-head"><strong>{t.name}</strong></div>
                      <div className="tv-paths"><code>{t.path}</code></div>
                      <Note text={t.note} />
                    </div>
                  </article>
                ))}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}

const styles = `
  .tv-wide { width: min(100%, 1240px); }
  .tv-lead { margin: 6px 0 0; font-size: 13.5px; line-height: 1.55; color: ${siteTheme.textMuted}; max-width: 900px; }
  .tv-lead code, .tv-note code, .tv-paths code, .tv-knobs code { font-size: 11px; }
  .tv-summary { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 14px; }
  .tv-chip { font-size: 12px; border: 1px solid; border-radius: 999px; padding: 4px 10px; cursor: pointer; }
  .tv-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 10px; }
  .tv-seg { display: inline-flex; border: 1px solid ${siteTheme.border}; border-radius: 6px; overflow: hidden; }
  .tv-seg button { border: 0; padding: 5px 10px; font-size: 12px; cursor: pointer; background: transparent; color: ${siteTheme.text}; }
  .tv-seg button[aria-checked="true"] { background: ${siteTheme.text}; color: ${siteTheme.surface}; }
  .tv-controls input { font-size: 12px; padding: 5px 8px; border: 1px solid ${siteTheme.border}; border-radius: 6px; min-width: 220px; }
  .tv-download { font-size: 12px; padding: 5px 10px; border: 1px solid ${siteTheme.border}; border-radius: 6px; background: #fff; cursor: pointer; margin-left: auto; }
  .tv-index { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 4px 16px; margin-top: 14px; font-size: 12px; }
  .tv-index a { display: flex; flex-direction: column; gap: 3px; color: ${siteTheme.text}; text-decoration: none; padding: 4px 0; }
  .tv-index a:hover span { text-decoration: underline; }
  .tv-bar { display: flex; height: 5px; border-radius: 3px; overflow: hidden; gap: 1px; }
  .tv-page section h2 { font-size: 18px; margin: 0 0 4px; padding-bottom: 6px; border-bottom: 1px solid ${siteTheme.border}; }
  .tv-count { font-size: 12px; font-weight: 400; color: ${siteTheme.textMuted}; margin-left: 8px; display: inline-flex; gap: 8px; }
  .tv-group { margin-top: 18px; }
  .tv-group h3 { font-size: 14.5px; margin: 0 0 8px; }
  .tv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(330px, 1fr)); gap: 10px; }
  .tv-card { display: flex; gap: 10px; padding: 8px; border: 1px solid ${siteTheme.border}; border-radius: 6px; background: #fff; min-width: 0; }
  .tv-card svg { flex: none; border: 1px solid #f0f1f3; }
  .tv-card[data-coverage="missing"] { background: #fffafa; }
  .tv-card-body { min-width: 0; display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
  .tv-card-head { display: flex; gap: 6px; align-items: baseline; line-height: 1.3; }
  .tv-card-head strong { font-size: 12.5px; }
  .tv-id { font-size: 10px; color: ${siteTheme.textMuted}; font-variant-numeric: tabular-nums; }
  .tv-tags { display: flex; gap: 6px; align-items: center; }
  .tv-invisible { font-size: 10.5px; color: ${siteTheme.textMuted}; border: 1px dashed ${siteTheme.border}; border-radius: 999px; padding: 0 6px; }
  .tv-paths { display: flex; flex-wrap: wrap; gap: 3px; }
  .tv-paths code { background: #f3f4f6; border-radius: 3px; padding: 0 4px; color: #33373d; overflow-wrap: anywhere; }
  .tv-knobs { margin: 0; display: grid; gap: 1px; }
  .tv-knobs div { display: flex; gap: 6px; }
  .tv-knobs dt { color: ${siteTheme.textMuted}; min-width: 56px; font-size: 11px; }
  .tv-knobs dd { margin: 0; overflow-wrap: anywhere; }
  .tv-note { margin: 0; color: ${siteTheme.textMuted}; line-height: 1.4; font-size: 11.5px; }
  @media (max-width: 640px) { .tv-grid { grid-template-columns: minmax(0, 1fr); } .tv-card { flex-direction: column; } }
  @media print {
    @page { size: letter; margin: 12mm 10mm; }
    .dev-header, .tv-controls, .tv-index { display: none !important; }
    html, body, #root, .dev-shell { background: #fff !important; }
    .dev-content { padding: 0 !important; background: #fff !important; }
    .tv-page { gap: 12px !important; }
    .tv-wide { width: 100%; }
    .tv-chip { pointer-events: none; }
    .tv-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
    .tv-card, .tv-group h3 { break-inside: avoid; }
    .tv-group h3 { break-after: avoid; }
    #flint-only { break-before: page; }
    * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  }
`;

import { Link } from 'react-router-dom';
import { siteTheme } from '../shared/theme';
import { useScrollToAt } from './useScrollToAt';

// Work in progress, a day at a time: what changed, and the pages that show it. Newest day first.
// A link `to` is a playground route (`?at=` names a section on its page) or a full URL.

type Pointer = { label: string; to: string; note?: string };
type Item = { id: string; title: string; summary: string[]; see: Pointer[]; code?: string[] };
type Day = { date: string; items: Item[] };

const DF_CPI = 'http://localhost:5173/dev/samples?workspace=sample_cpi_report&file=household_prices.flint.app.jsx&height=2000';

const DAYS: Day[] = [
  {
    date: '2026-11-30',
    items: [
      {
        id: 'value-stops',
        title: 'Value stops: axes, size keys and colour keys side by side',
        summary: [
          'A size key reads the marks as a ruler over them would, though sizing stays from zero: its ends are the guides at or just past the data (quakes 4.5–7.7 key 4 · 6 · 8, not 1 · 2.5 · 5 or 3 · 5 · 7), each about the size of the mark it stands for; 4.5–4.9 keys its own ends, not Vega’s 0 · 1 · 2 · 3 · 4.',
          'A new lab lists, for ten data ranges, the stops each surface draws (scatter axis, bar value axis, size key, colour key) beside d3’s, and which side picks them.',
          'A colour key now takes the same rules: a ramp labels a ruler’s round values inside its span (one per 40 px), and a ramp’s and a stepped key’s numbers compact as the axes do (200M, not 200,000,000) with exact decimals (0.2, not 0.20).',
          'Open: key stops are not a subset of the axis’s.',
        ],
        see: [{ label: 'Value stops: axes and keys', to: 'value-stops' }],
        code: ['packages/flint-js/src/core/legend-plan.ts', 'site/src/playground/ValueStopsLab.tsx'],
      },
    ],
  },
  {
    date: '2026-11-27',
    items: [
      {
        id: 'estimate',
        title: 'Layout estimate: the first layout holds (single pass)',
        summary: [
          'The canvas fit estimates the drawing nearer what Vega draws, so its first layout holds without a refit.',
          'It counts the line a house moves an axis title to above the plot (Datawrapper, NYT, Economist, Apple, BBC), pads an unthemed chart as the renderer does, and measures labels of counts, densities, fitted lines and weekdays.',
          'Tight canvas, across the gallery: mean height miss 21 px → 5 px; charts wrongly judged to fit 181 → 109.',
          'The shape check counts only furniture pushing the drawing further from its box’s shape; “shown smaller” alone no longer asks for a rescue.',
        ],
        see: [
          { label: 'Estimate audit · tight canvas', to: 'estimate-audit?canvas=base', note: '400 × 320 base' },
          { label: 'Estimate audit · default canvas', to: 'estimate-audit' },
          { label: 'Debug gym · shrink trigger', to: 'debug-gym?at=shrink-trigger' },
        ],
        code: ['packages/flint-js/src/core/canvas-fit.ts', 'packages/flint-js/src/core/furniture-reserve.ts', 'packages/flint-js/tests/canvas-fit.test.ts'],
      },
      {
        id: 'ruler',
        title: 'Measure ruler: ends on a labelled guide; more guides only where few leave the plot empty',
        summary: [
          'The theme’s spacing sets the step (1, 2 or 5). Each free end is the first guide at or past the data: data may reach a guide, never pass it. No peeks, no unlabelled ends.',
          'With ≤ 5 intervals leaving > 1/5 of the plot empty, a finer 1/2/5 step adds guides (least empty, giving back ≥ 1/3 of it, guides ≥ half the spacing apart).',
          'Research: ONS “extend to the next gridline… unless it would significantly reduce the size of the data”; no guide uses half or unlabelled gridlines.',
        ],
        see: [
          { label: 'Gridline rounding lab', to: 'gridline-rounding', note: 'one two-thumb value range, size sliders, each chart’s axis range, step and empty share' },
          { label: 'Layout plan · rounding and gridlines', to: 'layout-plan?at=gridline-rounding' },
          { label: 'Debug gym · CPI-style facet axes', to: 'debug-gym?at=facet-axis-labels' },
          { label: 'Data Formulator · CPI report', to: DF_CPI, note: 'real app, :5173' },
        ],
        code: ['packages/flint-js/src/core/ruler.ts', 'packages/flint-js/tests/measure-ruler.test.ts'],
      },
      {
        id: 'keys',
        title: 'Key placement follows the box',
        summary: [
          'A key that would push a full-width plot past its canvas stands in rows above or below, past two lines if the height allows.',
          'Each key row is as tall as its own longest name; one wrapped name no longer doubles every row.',
        ],
        see: [
          { label: 'Debug gym · stacked key of eleven names', to: 'debug-gym?at=stacked-key' },
          { label: 'Legend lab', to: 'legend' },
        ],
        code: ['packages/flint-js/src/core/legend-layout.ts', 'packages/flint-js/src/vegalite/key-layout.ts', 'packages/flint-js/tests/theme-legend-rows.test.ts'],
      },
      {
        id: 'value-labels',
        title: 'Value labels or value axis, not both',
        summary: [
          'A theme prints values by habit only where it drops its value axis, or where there is none (pie ≤ 5 slices, cells coloured by the measure).',
          'With the axis dropped, a stack labels every segment and prints totals past each end, or keeps the axis when a segment is too thin.',
          'A zero bar prints its label past its end. A chart’s labels share one precision (16.0% beside 18.3%).',
        ],
        see: [
          { label: 'Style guides', to: 'new-theme-test', note: 'compare Datawrapper with Economist / Swiss' },
          { label: 'Theme lab', to: 'theme-labs' },
        ],
        code: ['packages/flint-js/src/core/theme/ground.ts', 'packages/flint-js/src/core/value-label-plan.ts', 'packages/flint-js/src/core/theme/value-label-format.ts', 'packages/flint-js/tests/value-labels.test.ts'],
      },
      {
        id: 'axis-titles',
        title: 'Axis titles into the subtitle (axisTitles: "omit")',
        summary: [
          'An authored subtitle stands as written; a drawn axis keeps its title; an axis replaced by values adds only its unit.',
          'With no subtitle, the measure’s title becomes it; a column-name or overlong title stays on the axis.',
        ],
        see: [{ label: 'Titles', to: 'titles' }],
        code: ['packages/flint-js/src/core/title-plan.ts', 'packages/flint-js/tests/theme-titles.test.ts'],
      },
      {
        id: 'fixes',
        title: 'Smaller fixes',
        summary: [
          'Facet date axes: labels survive dates passed as strings, unused slots get no labels, start and end dates kept.',
          'Names above bars (labels.rowNames) add their line to each band instead of doubling it.',
          'An ordinal-coloured stack stacks in the series’ order, not alphabetically.',
        ],
        see: [
          { label: 'Debug gym · facet axes', to: 'debug-gym?at=facet-axis-labels' },
          { label: 'Names above bars', to: 'row-names' },
        ],
        code: ['packages/flint-js/src/vegalite/templates/utils.ts', 'packages/flint-js/tests/row-names-above.test.ts', 'packages/flint-js/tests/band-order-layers.test.ts'],
      },
      {
        id: 'new-pages',
        title: 'New pages',
        summary: ['A catalogue of gaps between the apps’ d3 charts and Flint, by area.'],
        see: [
          { label: 'App charts: d3 vs Flint', to: 'd3-vs-flint' },
          { label: 'Estimate audit', to: 'estimate-audit' },
          { label: 'Gridline rounding', to: 'gridline-rounding' },
        ],
      },
    ],
  },
];

const anchor = (date: string, id?: string) => (id ? `${date}-${id}` : date);

function PointerLink({ pointer }: { pointer: Pointer }) {
  const style = { color: siteTheme.accent };
  const link = /^https?:/.test(pointer.to)
    ? <a href={pointer.to} target="_blank" rel="noreferrer" style={style}>{pointer.label} ↗</a>
    : <Link to={`../${pointer.to}`} relative="path" style={style}>{pointer.label}</Link>;
  return (
    <li>
      {link}
      {pointer.note && <span style={{ color: siteTheme.textMuted }}> · {pointer.note}</span>}
    </li>
  );
}

export function Wip() {
  useScrollToAt();
  return (
    <div className="dev-page" style={{ gap: 20 }}>
      <header className="dev-page-heading">
        <h1>WIP</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: siteTheme.textMuted }}>
          Work in progress by day, with the pages that show each piece. Newest first.
        </p>
      </header>

      <nav aria-label="Index" style={{ width: 'min(100%, 960px)', fontSize: 13, border: `1px solid ${siteTheme.border}`, borderRadius: 6, padding: '10px 14px' }}>
        <strong>Index</strong>
        {DAYS.map((day) => (
          <div key={day.date} style={{ marginTop: 6 }}>
            <Link to={`?at=${anchor(day.date)}`} style={{ color: siteTheme.text, fontWeight: 600 }}>{day.date}</Link>
            <ol style={{ margin: '4px 0 0', paddingLeft: 22 }}>
              {day.items.map((item) => (
                <li key={item.id}><Link to={`?at=${anchor(day.date, item.id)}`} style={{ color: siteTheme.accent }}>{item.title}</Link></li>
              ))}
            </ol>
          </div>
        ))}
      </nav>

      {DAYS.map((day) => (
        <section key={day.date} id={anchor(day.date)} style={{ width: 'min(100%, 960px)', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 18, borderBottom: `1px solid ${siteTheme.border}`, paddingBottom: 4 }}>{day.date}</h2>
          {day.items.map((item, i) => (
            <article key={item.id} id={anchor(day.date, item.id)} style={{ fontSize: 13, lineHeight: 1.5 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 15 }}>{i + 1}. {item.title}</h3>
              <ul style={{ margin: 0, paddingLeft: 20 }}>
                {item.summary.map((line) => <li key={line}>{line}</li>)}
              </ul>
              <div style={{ display: 'grid', gridTemplateColumns: item.code ? '1fr 1fr' : '1fr', gap: 16, marginTop: 6 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>See</div>
                  <ul style={{ margin: 0, paddingLeft: 20 }}>
                    {item.see.map((p) => <PointerLink key={p.to + p.label} pointer={p} />)}
                  </ul>
                </div>
                {item.code && (
                  <div>
                    <div style={{ fontWeight: 600 }}>Code</div>
                    <ul style={{ margin: 0, paddingLeft: 20 }}>
                      {item.code.map((path) => <li key={path}><code style={{ fontSize: 12 }}>{path}</code></li>)}
                    </ul>
                  </div>
                )}
              </div>
            </article>
          ))}
        </section>
      ))}
    </div>
  );
}

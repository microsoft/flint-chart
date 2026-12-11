import { useMemo, useState } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';

/**
 * Slope charts as the series grow: 5 to 80 lines, in the houses that print the values at the axes
 * (nyt, economist) and those that read them off a ruler, at a few canvas sizes and period counts.
 * What to watch: the colour key (and whether colour still tells lines apart), which lines the end
 * labels name, and whether the plot keeps its room.
 */

const NAMES = [
  'Austria', 'Belgium', 'Brazil', 'Canada', 'Chile', 'China', 'Colombia', 'Czechia', 'Denmark', 'Egypt',
  'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Iceland', 'India', 'Indonesia', 'Ireland',
  'Israel', 'Italy', 'Japan', 'Kenya', 'Korea', 'Latvia', 'Lithuania', 'Malaysia', 'Mexico', 'Morocco',
  'Netherlands', 'New Zealand', 'Nigeria', 'Norway', 'Pakistan', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Romania',
  'Saudi Arabia', 'Serbia', 'Singapore', 'Slovakia', 'Slovenia', 'South Africa', 'Spain', 'Sweden', 'Switzerland', 'Thailand',
  'Turkey', 'Ukraine', 'United Kingdom', 'United States', 'Uruguay', 'Vietnam', 'Argentina', 'Australia', 'Bangladesh', 'Bulgaria',
  'Croatia', 'Cyprus', 'Ecuador', 'Ethiopia', 'Ghana', 'Guatemala', 'Jordan', 'Kazakhstan', 'Luxembourg', 'Malta',
  'Mongolia', 'Nepal', 'Oman', 'Panama', 'Paraguay', 'Qatar', 'Rwanda', 'Senegal', 'Sri Lanka', 'Tunisia',
];

const COUNTS = [5, 12, 25, 50, 80];
const THEMES = ['none', 'nyt', 'economist', 'datawrapper', 'powerbi-light'];
const SIZES = { S: { width: 360, height: 260 }, M: { width: 520, height: 360 }, L: { width: 760, height: 480 } } as const;
type SizeKey = keyof typeof SIZES;

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

/** One row per (country × period): a share that drifts from its start, a few countries moving far. */
function rows(count: number, periods: number): Record<string, unknown>[] {
  const rand = seeded(17);
  const years = Array.from({ length: periods }, (_, i) => String(2000 + Math.round((i * 20) / Math.max(1, periods - 1))));
  return NAMES.slice(0, count).flatMap((country) => {
    const start = 8 + rand() * 60;
    const drift = (rand() - 0.4) * (rand() < 0.15 ? 50 : 18);
    return years.map((year, i) => {
      const t = periods === 1 ? 0 : i / (periods - 1);
      const noise = i === 0 || i === periods - 1 ? 0 : (rand() - 0.5) * 6;
      return { year, country, share: Math.round(Math.max(1, Math.min(98, start + drift * t + noise))) };
    });
  });
}

export function SlopeGym() {
  const [size, setSize] = useState<SizeKey>('M');
  const [periods, setPeriods] = useState(2);
  const [values, setValues] = useState<'house' | 'on' | 'off'>('house');
  const [group, setGroup] = useState<'color' | 'detail'>('color');
  const [counts, setCounts] = useState<number[]>([5, 25, 80]);
  const [themes, setThemes] = useState<string[]>(['none', 'nyt', 'economist']);

  const inputs = useMemo(() => counts.map((count) => themes.map((theme) => ({
    count, theme,
    spec: {
      data: { values: rows(count, periods) },
      semantic_types: { year: 'Category', share: 'Percentage', country: 'Country' },
      chart_spec: {
        chartType: 'Slope Chart',
        encodings: { x: { field: 'year' }, y: { field: 'share' }, [group]: { field: 'country' } },
        baseSize: SIZES[size], canvasSize: SIZES[size],
        ...(values === 'house' ? {} : { chartProperties: values === 'on' ? { showText: true, showSeriesInLabel: true } : { showText: false } }),
      },
      ...(theme === 'none' ? {} : { theme_spec: theme }),
    } as ChartAssemblyInput,
  }))), [counts, themes, periods, size, values, group]);

  const toggle = (list: number[] | string[], value: number | string) =>
    (list as (number | string)[]).includes(value) ? (list as (number | string)[]).filter((v) => v !== value) : [...list, value];

  return (
    <div className="dev-page">
      <header className="dev-page-heading">
        <h1>Slope chart gym: many series</h1>
        <p style={{ maxWidth: 900, color: '#444', lineHeight: 1.5 }}>
          Renewable shares of 5 to 80 countries, drawn as parallel axes. Houses that print values (nyt, economist) name lines at the
          first and last axes, biggest changes first; the others read the values off the ruler on both outer axes. Past the palette,
          the colours go to the biggest changes: those lines are drawn in front and always named (at the last axis where values are
          not printed, in place of a key), and the rest are grey context.
        </p>
      </header>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 13, alignItems: 'center' }}>
        <label>Size{' '}
          <select value={size} onChange={(e) => setSize(e.target.value as SizeKey)}>
            {Object.entries(SIZES).map(([key, s]) => <option key={key} value={key}>{key} · {s.width}×{s.height}</option>)}
          </select>
        </label>
        <label>Periods{' '}
          <select value={periods} onChange={(e) => setPeriods(Number(e.target.value))}>
            {[2, 3, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label>Values at the axes{' '}
          <select value={values} onChange={(e) => setValues(e.target.value as typeof values)}>
            <option value="house">as the house prints them</option>
            <option value="on">printed (showText)</option>
            <option value="off">not printed</option>
          </select>
        </label>
        <label>Lines grouped by{' '}
          <select value={group} onChange={(e) => setGroup(e.target.value as typeof group)}>
            <option value="color">color</option>
            <option value="detail">detail (one ink)</option>
          </select>
        </label>
        <span>Series:{' '}{COUNTS.map((n) => (
          <label key={n} style={{ marginRight: 8 }}><input type="checkbox" checked={counts.includes(n)} onChange={() => setCounts(toggle(counts, n) as number[])} /> {n}</label>
        ))}</span>
        <span>Themes:{' '}{THEMES.map((t) => (
          <label key={t} style={{ marginRight: 8 }}><input type="checkbox" checked={themes.includes(t)} onChange={() => setThemes(toggle(themes, t) as string[])} /> {t}</label>
        ))}</span>
      </div>
      {/* Cells wrap with the window; each keeps the canvas size it is drawn at. */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 16, width: '100%' }}>
        {inputs.flat().map(({ count, theme, spec }) => (
          <figure key={`${count}-${theme}`} style={{ margin: 0, border: '1px solid #e5e5e5', borderRadius: 8, padding: 10, background: '#fff', width: SIZES[size].width, maxWidth: '100%', boxSizing: 'content-box', overflowWrap: 'anywhere' }}>
            <figcaption style={{ fontSize: 12, color: '#666', marginBottom: 6 }}>{count} series · {theme}</figcaption>
            <div style={{ width: SIZES[size].width, maxWidth: '100%', minHeight: SIZES[size].height, overflowX: 'auto' }}>
              <FlintView spec={spec} renderer="svg" showWarnings />
            </div>
          </figure>
        ))}
      </div>
    </div>
  );
}

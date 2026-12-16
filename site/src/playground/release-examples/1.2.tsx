import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../../components/FlintView';
import { siteTheme } from '../../shared/theme';
import { csvParseRows } from 'd3-dsv';
import { PREVIEW_CASES } from '../../shared/preview-cases';
import gapminderCsv from '../../assets/gapminder-five-year.csv?raw';
import classic from '../../data/classic-datasets.json';
import { CASE2_ANGLE_CONT } from '../ColorAuditLab';
import '../axis-label-lab.css';
import { Release122 } from './1.2.2';

/**
 * Flint 1.2 at a glance: one board, sized to be taken in a single screenshot for the release notes,
 * and the notes in Markdown, to paste. The first row follows the compiler laying out one chart in one
 * canvas, step by step; the second shows new features.
 */

type Row = Record<string, unknown>;
type Size = { width: number; height: number };

const BOX: Size = { width: 400, height: 300 };

const caseOf = (id: string) => {
  const c = PREVIEW_CASES.find((candidate) => candidate.id === id);
  if (!c) throw new Error(`No preview case "${id}"`);
  return c;
};

function chart(values: Row[], semantic_types: Record<string, string>, theme: unknown, chart_spec: Record<string, unknown>, more: Partial<ChartAssemblyInput> = {}, box: Size = BOX) {
  return {
    data: { values }, semantic_types, theme_spec: theme, options: { addTooltips: false },
    chart_spec: { ...chart_spec, baseSize: box, canvasSize: box }, ...more,
  } as ChartAssemblyInput;
}

/** The canvas each new feature is drawn for, in the second row. */
const FEATURE_BOX: Size = { width: 400, height: 330 };

/**
 * The chart the first row follows in its 400 × 300 canvas, at each step the compiler takes: the first
 * layout, with a fixed allowance for what stands around the plot; that layout's furniture, which the
 * compiler measures; the chart laid out again with it (P1); and the layout it keeps. Each is the
 * compiler's own, asked for by its try's name.
 */
const ANOMALY = caseOf('temp-anomaly');
/** Monthly mean temperatures in six cities, −9 to 34 °C: lopsided round freezing. */
const TEMPS = caseOf('temp-heatmap');
const step = (options: Record<string, unknown>) => {
  const input = chart(ANOMALY.data, ANOMALY.semantic_types, 'nature',
    { chartType: ANOMALY.chartType, title: ANOMALY.title, encodings: ANOMALY.encodings, ...(ANOMALY.chartProperties ? { chartProperties: ANOMALY.chartProperties } : {}) });
  return { ...input, options: { ...input.options, ...options } } as ChartAssemblyInput;
};
const GUESS = step({ layoutSearch: 'off', canvasFit: 'off' });

type Note = 'overrun' | 'furniture' | 'plot';
const STEPS: { label: string; text: string; input: ChartAssemblyInput; notes: Note[] }[] = [
  {
    label: 'Guess', input: GUESS, notes: ['overrun'],
    text: 'The first layout sets aside a fixed 50 × 40 px for the title, key and axes. This chart needs more, and runs past its canvas.',
  },
  {
    label: 'Measure', input: GUESS, notes: ['furniture'],
    text: 'Flint measures what that layout drew round the plot: the key, the axes and the title, each in px.',
  },
  {
    label: 'Lay out again', input: step({ layoutSearchTry: 'P1' }), notes: ['plot', 'overrun'],
    text: 'Laid out again with the room it measured, the chart fits its canvas, but the key beside it leaves the plot narrow.',
  },
  {
    label: 'Keep the best', input: step({}), notes: ['plot', 'overrun'],
    text: 'It tries a few layouts, here the key above the plot, scores each as it would be shown, and keeps the best.',
  },
];

const INK = { title: '#c26a12', legend: '#7b5ea7', axis: '#2f80c3', plot: '#57606a', over: '#cf222e' };

/** Draws the step's notes on the drawing itself, in its own px: what runs past the canvas, the furniture measured, the plot. */
function annotate(svg: SVGSVGElement, notes: Note[]) {
  if (svg.querySelector('[data-note]')) return;
  svg.style.overflow = 'visible';
  const frame = svg.getBoundingClientRect();
  const width = Number(svg.getAttribute('width'));
  const height = Number(svg.getAttribute('height'));
  const unit = width / frame.width;
  const local = (element: Element) => {
    const r = element.getBoundingClientRect();
    return { x: (r.left - frame.left) * unit, y: (r.top - frame.top) * unit, width: r.width * unit, height: r.height * unit };
  };
  const add = (tag: string, attrs: Record<string, string | number>, text?: string) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
    node.setAttribute('data-note', '');
    if (text) node.textContent = text;
    svg.appendChild(node);
    return node;
  };
  const label = (x: number, y: number, text: string, colour: string, anchor = 'start') => add('text', {
    x, y, fill: colour, 'font-size': 14, 'font-weight': 600, 'font-family': 'system-ui, sans-serif', 'text-anchor': anchor,
    stroke: '#fff', 'stroke-width': 3, 'paint-order': 'stroke',
  }, text);
  const box = (b: { x: number; y: number; width: number; height: number }, colour: string, dash?: string) => add('rect', {
    x: b.x - 2, y: b.y - 2, width: b.width + 4, height: b.height + 4, rx: 3, fill: colour, 'fill-opacity': dash ? 0 : 0.12,
    stroke: colour, 'stroke-width': 1.5, ...(dash ? { 'stroke-dasharray': dash } : {}),
  });
  if (notes.includes('furniture')) {
    for (const role of ['title', 'legend', 'axis'] as const) {
      const parts = [...svg.querySelectorAll(`.role-${role}`)].filter((element) => !element.parentElement?.closest(`.role-${role}`));
      for (const part of parts) {
        const b = local(part);
        if (b.width < 2 || b.height < 2) continue;
        box(b, INK[role]);
        const across = role === 'legend' || (role === 'axis' && b.height > b.width);
        const px = Math.round(across ? b.width : b.height);
        const name = role === 'legend' ? 'key' : role === 'title' ? 'title' : 'axis';
        if (role === 'axis' && across) label(b.x, b.y - 8, `${name} ${px} px`, INK[role]);
        else if (across) label(b.x + b.width / 2, b.y + b.height + 16, `${name} ${px} px`, INK[role], 'middle');
        else label(b.x + b.width + 6, b.y + b.height / 2 + 4, `${name} ${px} px`, INK[role]);
      }
    }
  }
  if (notes.includes('plot')) {
    const plot = svg.querySelector('.root > g > path.background, .root > g > rect.background');
    if (plot) {
      const b = local(plot);
      box(b, INK.plot, '5 4');
      label(b.x + b.width - 6, b.y + b.height - 8, `plot ${Math.round(b.width)} × ${Math.round(b.height)}`, INK.plot, 'end');
    }
  }
  if (notes.includes('overrun')) {
    // What runs past the canvas, said beside the part that does.
    const over = { width: Math.round(width - BOX.width), height: Math.round(height - BOX.height) };
    if (over.width > 0) label((BOX.width + width) / 2, BOX.height * 0.6, `+${over.width} px`, INK.over, 'middle');
    if (over.height > 0) label(width - 4, (BOX.height + height) / 2 + 5, `+${over.height} px`, INK.over, 'end');
  }
}


/** Palmer Station penguins, every bird measured. */
const PENGUINS = (() => {
  const { columns, rows } = (classic as any).penguins as { columns: string[]; rows: unknown[][] };
  return rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i]])));
})();

/** Life expectancy in seven countries, 1957, 1982 and 2007, from Gapminder's five-year table. */
const SLOPE_COUNTRIES = ['China', 'India', 'Japan', 'Nigeria', 'United States', 'Brazil', 'Germany'];
const LIFE = csvParseRows(gapminderCsv).slice(1)
  .filter(([country, year]) => SLOPE_COUNTRIES.includes(country) && ['1957', '1982', '2007'].includes(year))
  .map(([Country, Year, , , lifeExp]) => ({ Country, Year: Number(Year), 'Life expectancy': Math.round(Number(lifeExp)) }));

interface Tile { id: string; caption: string; input: ChartAssemblyInput }

/** Brands, two given their own colours; the rest take the house's palette recalculated without any entry too like those. */
const BRANDS = [['Acme', 31], ['Globex', 24], ['Initech', 17], ['Umbrella', 15], ['Hooli', 13]].map(([Brand, Share]) => ({ Brand, Share }));

/** A case from the colour audit page, laid out for the feature row's canvas under a new headline. */
const audited = (input: ChartAssemblyInput, title: string): ChartAssemblyInput => ({
  ...input, options: { ...input.options, addTooltips: false },
  chart_spec: { ...input.chart_spec, title, baseSize: FEATURE_BOX, canvasSize: FEATURE_BOX },
});

const FEATURES: Tile[] = [
  {
    id: 'designated', caption: 'Brand colours set; the rest recalculated around them',
    input: chart(BRANDS, { Brand: 'Category', Share: 'Percentage' }, 'economist',
      { chartType: 'Bar Chart', title: 'Market share by brand', encodings: { x: 'Brand', y: 'Share', color: { field: 'Brand', colors: { Acme: '#d62728', Globex: '#1f77b4' } } } }, {}, FEATURE_BOX),
  },
  { id: 'aspect', caption: 'A cyclic ramp: 360° meets 0°', input: audited(CASE2_ANGLE_CONT, 'Slope aspect (°)') },
  {
    id: 'diverging', caption: 'Diverging at 0 °C, each side at its true strength',
    input: chart(TEMPS.data, { ...TEMPS.semantic_types, 'Temp (°C)': { semanticType: 'Temperature', unit: '°C', divergingMidpoint: 0 } as any }, undefined,
      { chartType: TEMPS.chartType, title: 'Average temperature by month (°C)', encodings: TEMPS.encodings }, {}, FEATURE_BOX),
  },
  {
    id: 'slope', caption: 'Slope charts as parallel axes',
    input: chart(LIFE, { Country: 'Country', Year: 'Year', 'Life expectancy': 'Quantity' }, undefined,
      { chartType: 'Slope Chart', title: 'Life expectancy, 1957–2007', encodings: { x: 'Year', y: 'Life expectancy', color: 'Country' } }, {}, FEATURE_BOX),
  },
  {
    id: 'dots', caption: 'Tinted dots and an enclosure',
    input: chart(PENGUINS, { Species: 'Category', Sex: 'Category', 'Flipper length (mm)': 'Quantity', 'Body mass (g)': 'Quantity' },
      { extends: 'nature', geometry: { point: { fill: 'tint' } } },
      { chartType: 'Scatter Plot', title: 'Palmer penguins', encodings: { x: 'Flipper length (mm)', y: 'Body mass (g)', color: 'Species' } }, {
        updates: [{ id: 'gentoo', ops: [{ op: 'annotate-enclosure', name: 'gentoo', value: { targets: [{ select: { where: { Species: { in: ['Gentoo'] } } } }], text: 'Gentoo, the heaviest' } }] }],
      } as Partial<ChartAssemblyInput>, FEATURE_BOX),
  },
];

/** Every chart is compiled for its 400 × 300 canvas and drawn at full size; the whole board is scaled to fit the page. */
const SCALE = 1;
const TILE = { width: BOX.width * SCALE, height: BOX.height * SCALE };

/**
 * A chart drawn at its own size and shown at {@link SCALE}, centred in its tile. `canvas` sets it at the
 * top left of its canvas: the drawing, its chrome included, is outlined in grey dashes, and the canvas in green where
 * the drawing fits it and red where it runs past. `notes` are drawn on it once drawn.
 */
function Scaled({ input, canvas, notes, size = TILE }: { input: ChartAssemblyInput; canvas?: boolean; notes?: Note[]; size?: Size }) {
  const ref = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<Size>();
  useEffect(() => {
    if (!canvas && !notes?.length) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const svg = ref.current?.querySelector<SVGSVGElement>('svg.marks');
      if (svg?.querySelector('.role-axis') || ++tries > 60) {
        window.clearInterval(timer);
        if (!svg) return;
        if (notes?.length) annotate(svg, notes);
        setDrawn({ width: Number(svg.getAttribute('width')), height: Number(svg.getAttribute('height')) });
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [input, canvas, notes]);
  const place: CSSProperties = canvas
    ? { left: 0, top: 0, transform: `scale(${SCALE})`, transformOrigin: '0 0' }
    : { left: '50%', top: '50%', transform: `translate(-50%, -50%) scale(${SCALE})`, transformOrigin: '50% 50%' };
  const fits = drawn && drawn.width <= BOX.width + 0.5 && drawn.height <= BOX.height + 0.5;
  return (
    <div style={{
      // A step's slot takes in what its drawing runs past the canvas, so the steps stand evenly apart as drawn.
      width: canvas && drawn ? Math.max(size.width, drawn.width * SCALE) : size.width,
      height: size.height, position: 'relative', overflow: canvas ? 'visible' : 'hidden',
    }}>
      <div ref={ref} style={{ position: 'absolute', ...place }}>
        <FlintView spec={input} renderer="svg" compact />
      </div>
      {canvas && drawn ? (
        <div aria-hidden style={{
          position: 'absolute', left: 0, top: 0, width: drawn.width * SCALE, height: drawn.height * SCALE, boxSizing: 'border-box',
          border: '1.5px dashed #9aa3ad', pointerEvents: 'none',
        }} />
      ) : null}
      {canvas ? (
        <div aria-hidden style={{
          position: 'absolute', left: 0, top: 0, width: size.width, height: size.height, boxSizing: 'border-box', border: `2px solid ${drawn && !fits ? '#cf222e' : '#2da44e'}`, borderRadius: 2,
          opacity: drawn ? 1 : 0, pointerEvents: 'none',
        }} />
      ) : null}
    </div>
  );
}

/** Room between the steps on the board's width; the arrows share what the drawings leave of it. */
const GAP = 150;
const ARROW = <svg width="36" height="18" viewBox="0 0 36 18" aria-hidden style={{ flex: 'none' }}><path d="M2 9h30M26 3l6 6-6 6" fill="none" stroke="#8c959f" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>;

function Steps() {
  return (
    <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', gap: 0, padding: '28px 0 18px' }}>
      {STEPS.map((stepAt, i) => (
        <div key={i} style={{ display: 'contents' }}>
          {i ? <div style={{ flex: 1, minWidth: 48, height: TILE.height, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{ARROW}</div> : null}
          <figure style={{ margin: 0, display: 'grid', alignSelf: 'start' }}>
            <Scaled input={stepAt.input} canvas notes={stepAt.notes} />
            <figcaption style={{ width: TILE.width, marginTop: 44, position: 'relative', zIndex: 1, display: 'grid', gap: 6 }}>
              <strong style={{ fontSize: 19, color: '#1f2328' }}>{i + 1}&nbsp; {stepAt.label}</strong>
              <span style={{ fontSize: 15.5, lineHeight: 1.45, color: siteTheme.textMuted }}>{stepAt.text}</span>
            </figcaption>
          </figure>
        </div>
      ))}
    </div>
  );
}

function FeatureTile({ tile }: { tile: Tile }) {
  return (
    <figure style={{ margin: 0, display: 'grid', gap: 6, justifyItems: 'center', alignContent: 'start' }}>
      <Scaled input={tile.input} size={FEATURE_BOX} />
      <figcaption style={{ fontSize: 16, color: siteTheme.textMuted, textAlign: 'center' }}>{tile.caption}</figcaption>
    </figure>
  );
}

const NOTES = `## Flint 1.2: Better layouts, color and more

### Layout
- **First-layout search.** A chart's first layout used to set aside a fixed 50 × 40 px for its title, keys and axes and leave the canvas fit to repair the guess. Flint now measures that furniture and lays the chart out again with it, keeping whichever of a few tries reads best in the canvas (\`options.layoutSearch\`, on wherever a \`canvasSize\` is given). Single views compile slightly faster than in 1.1.
- **Small multiples** are laid out with their furniture measured too: the wrap is chosen for the room (four tall slivers become a 2 × 2 grid), long keys may move above the panels, and a layout that drops panels or shrinks them under 60 px pays for it. An author's \`facetColumns\` stands.
- **The plot keeps its shape.** A planned layout holds the plot within 1.15× of its first, base or banked shape, leaving spare room unused rather than stretching the plot. \`plotAspect: { min, max }\` states the range outright, per chart or per theme.
- **Overflow in tiers.** A drawing a few px over its canvas is absorbed without moving keys; larger overflows are blamed on the side they run over.
- **Keys.** Keys beside the plot start at its top and rise into free room above it before running below; rows of keys flow before a name wraps, and a name wraps only where it shows whole. A house's \`legend.placement\` lists the edges it allows; a key leaves them only when the plot gains a fifth more room.
- **Axis titles in editorial houses** (Datawrapper, NYT, The Economist): with a headline, only the measured axis is named in the deck; without one, the y title lies flat above its ruler. No more "X: …; Y: …".

### Themes and marks
- **Cyclic colour:** months, weekdays, hours and compass directions that wrap their cycle are coloured round a loop, so December stands beside January; \`scheme\` picks the loop (\`horizon\`, \`wheel\`, \`twilight\`, \`romao\`).
- **Colour keys and size keys** read their values as a ruler does (magnitudes 4.5–7.7 key 4 · 6 · 8); a lopsided diverging ramp keeps each side's true strength; colours set for some values recalculate the palette for the rest, so none looks like them.
- **Stack order:** stacks stand the first series on the baseline (\`marks.stackOrder\`: \`firstAtBase\`, \`firstOnTop\`, \`largestAtBase\`).
- **Dots:** \`geometry.point.fill: "tint"\` draws a pale fill under a ring; \`vertexFill\` styles a line's vertex dots apart from a scatter's.
- **Key swatches:** \`legend.swatch\` takes \`roundedSquare\` or one swatch per mark family; \`legend.swatchSize\` sets the chip.
- **Rulers:** \`tickDensity\` counts guides (sparse ≈ 3, normal ≈ 6, dense ≈ 12); themes bound guide counts, step in 2.5s, end an axis at the data, or never restep. Axes end on a labelled guide, a dot's radius past the data.
- **Zero lines:** a meaningful zero is ruled as the house rules it; an arbitrary one (°C, a year, an index) is not, unless \`chartProperties.zeroLine_x\` / \`zeroLine_y\` ask. New \`IndexNumber\` type.
- **Units** are written once, in the axis title by default (\`Population (millions)\`), or on the ticks where no title is drawn (\`unitPlacement\`).
- **Value labels or value axis, not both:** a house prints values by habit only where it drops the axis for them.

### Charts and annotations
- **Slope charts** are drawn as parallel axes, end labels packed beside each axis, the biggest changes named and coloured.
- **\`annotate-reference\`** draws an average or target line, its label in a gutter clear of the marks.
- **Hidden axes:** \`axis: false\` and \`labels: false\` on an encoding; a unit the hidden axis carried moves to the value labels or the subtitle.
- **Time axes** below the hour read one way (\`9:45 · 10:00 · 12:00 PM\`); small multiples stack the date context on a second row instead of colliding.

### Excel
- Excel charts follow Flint's shared layout: sizes follow bands and series, date axes follow the data, value axes stop on round numbers with the field's format; \`renderExcelChart\` takes \`worksheetName\`.

### Month and day names in other languages
- **\`options.locale\`** (e.g. \`'de'\`, \`'ja'\`): month and day names in that language sort in calendar order, thin on an axis and take their place on a cyclic colour scale. For now it covers month and day names only; numbers, dates and readouts stay \`en-US\`. Contributed by @PhilflowIO (#188, #192).

### Missing values
Thanks to @PhilflowIO for finding and fixing these (#187, #189, #190).
- **Heatmaps** in ECharts and Plotly no longer draw a missing value as 0: the cell is left empty, and a measured 0 keeps its colour.
- **Aggregates** skip missing values, as Vega does: \`[4, null]\` averages to 4, not 2, and a group with no value draws no mark.

See the [changelog](https://github.com/microsoft/flint-chart/blob/main/CHANGELOG.md) for every change and fix.
`;

function MarkdownBlock({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div style={{ position: 'relative', border: `1px solid ${siteTheme.border}`, borderRadius: 8, background: siteTheme.surface }}>
      <button type="button" className="ic-pill" style={{ position: 'absolute', top: 8, right: 8 }} onClick={copy}>{copied ? 'Copied' : 'Copy Markdown'}</button>
      <pre style={{ margin: 0, padding: '14px 16px', fontSize: 12.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{text}</pre>
    </div>
  );
}

const board: CSSProperties = {
  display: 'grid', gridTemplateColumns: `${STEPS.length * TILE.width + (STEPS.length - 1) * GAP}px`, rowGap: 14, alignItems: 'start',
  width: 'max-content', padding: '24px 30px 22px', border: `1px solid ${siteTheme.border}`, borderRadius: 10, background: '#fff',
};

/** Scales its content down, as a whole, to the width it is given, and takes the height that leaves. */
function FitWidth({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ scale: 1, height: 0 });
  useEffect(() => {
    const measure = () => {
      if (!outer.current || !inner.current) return;
      const scale = Math.min(1, outer.current.clientWidth / inner.current.offsetWidth);
      setFit({ scale, height: inner.current.offsetHeight * scale });
    };
    const observer = new ResizeObserver(measure);
    if (outer.current) observer.observe(outer.current);
    if (inner.current) observer.observe(inner.current);
    measure();
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={outer} style={{ width: '100%', minWidth: 0, overflow: 'hidden', height: fit.height || undefined }}>
      <div ref={inner} style={{ width: 'max-content', transform: `scale(${fit.scale})`, transformOrigin: '0 0' }}>{children}</div>
    </div>
  );
}

export function ReleaseExamples12() {
  return <section className="axis-label-lab release-examples" style={{ maxWidth: 'none' }}>
    <header className="axis-label-heading">
      <h1>Flint 1.2: Better layouts, color and more</h1>
    </header>

    <section id="board" aria-label="New in Flint 1.2" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, marginTop: 8 }}>
      <FitWidth>
      <div id="release-board" style={board}>
        <h2 style={{ gridColumn: '1 / -1', margin: 0, fontSize: 30 }}>New in Flint 1.2: Better layouts, color and more</h2>
        <Steps />
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: `1px solid ${siteTheme.border}` }}>
          {FEATURES.map((tile) => <FeatureTile key={tile.id} tile={tile} />)}
        </div>
      </div>
      </FitWidth>
    </section>

    <section id="notes" aria-label="Release notes" style={{ display: 'grid', gap: 10, marginTop: 28 }}>
      <MarkdownBlock text={NOTES} />
    </section>

    <Release122 notes={(text) => <MarkdownBlock text={text} />} />
  </section>;
}

import { useState, type CSSProperties } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../../components/FlintView';
import { siteTheme } from '../../shared/theme';
import { csvParseRows } from 'd3-dsv';
import { PREVIEW_CASES } from '../../shared/preview-cases';
import gapminderCsv from '../../assets/gapminder-five-year.csv?raw';
import classic from '../../data/classic-datasets.json';
import '../axis-label-lab.css';

/**
 * Flint 1.2 at a glance: one board, sized to be taken in a single screenshot for the release notes,
 * and the notes in Markdown, to paste. The first two charts are one chart in one canvas, laid out
 * without the first-layout search (as 1.1 did) and with it.
 */

type Row = Record<string, unknown>;
type Size = { width: number; height: number };

const BOX: Size = { width: 400, height: 300 };

const caseOf = (id: string) => {
  const c = PREVIEW_CASES.find((candidate) => candidate.id === id);
  if (!c) throw new Error(`No preview case "${id}"`);
  return c;
};

function chart(values: Row[], semantic_types: Record<string, string>, theme: unknown, chart_spec: Record<string, unknown>, more: Partial<ChartAssemblyInput> = {}) {
  return {
    data: { values }, semantic_types, theme_spec: theme, options: { addTooltips: false },
    chart_spec: { ...chart_spec, baseSize: BOX, canvasSize: BOX }, ...more,
  } as ChartAssemblyInput;
}

const UNEMPLOYMENT = caseOf('oecd-unemployment-facet');
const unemployment = (layoutSearch: 'off' | 'on') => {
  const input = chart(UNEMPLOYMENT.data, UNEMPLOYMENT.semantic_types, 'swiss',
    { chartType: UNEMPLOYMENT.chartType, title: 'Unemployment rate, 2000–2022 (%)', encodings: UNEMPLOYMENT.encodings });
  return { ...input, options: { ...input.options, layoutSearch } } as ChartAssemblyInput;
};

const RAIN = caseOf('seattle-rose');
const STACKED = caseOf('electricity-stacked');

/** Palmer Station penguins, every bird measured. */
const PENGUINS = (() => {
  const { columns, rows } = (classic as any).penguins as { columns: string[]; rows: unknown[][] };
  return rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i]])));
})();

/** Life expectancy in seven countries, 1957 and 2007, from Gapminder's five-year table. */
const SLOPE_COUNTRIES = ['China', 'India', 'Japan', 'Nigeria', 'United States', 'Brazil', 'Germany'];
const LIFE = csvParseRows(gapminderCsv).slice(1)
  .filter(([country, year]) => SLOPE_COUNTRIES.includes(country) && (year === '1957' || year === '2007'))
  .map(([Country, Year, , , lifeExp]) => ({ Country, Year: Number(Year), 'Life expectancy': Math.round(Number(lifeExp)) }));

/** `canvas`: outline the canvas the chart was laid out for, dashed, so what runs past it shows. */
interface Tile { id: string; caption: string; input: ChartAssemblyInput; canvas?: boolean }

const TILES: Tile[] = [
  { id: 'before', canvas: true, caption: 'Without the search: four slivers, running past the canvas', input: unemployment('off') },
  { id: 'after', canvas: true, caption: '1.2 measures its furniture, then rewraps for the room', input: unemployment('on') },
  {
    id: 'cyclic', caption: 'Cyclic colour: December stands beside January',
    input: chart(RAIN.data, { ...RAIN.semantic_types, Month: 'Month' }, 'swiss',
      { chartType: RAIN.chartType, title: 'Seattle rainfall by month (mm)', encodings: { ...RAIN.encodings, color: { field: 'Month', scheme: 'horizon' } } }),
  },
  {
    id: 'dots', caption: 'Tinted dots, and an enclosure · geometry.point.fill, annotate-enclosure',
    input: chart(PENGUINS, { Species: 'Category', Sex: 'Category', 'Flipper length (mm)': 'Quantity', 'Body mass (g)': 'Quantity' },
      { extends: 'nature', geometry: { point: { fill: 'tint' } } },
      { chartType: 'Scatter Plot', title: 'Palmer penguins', encodings: { x: 'Flipper length (mm)', y: 'Body mass (g)', color: 'Species' } }, {
        updates: [{ id: 'gentoo', ops: [{ op: 'annotate-enclosure', name: 'gentoo', value: { targets: [{ select: { where: { Species: { in: ['Gentoo'] } } } }], text: 'Gentoo, the heaviest' } }] }],
      } as Partial<ChartAssemblyInput>),
  },
  {
    id: 'slope', caption: 'Slope charts as parallel axes, the biggest changes named',
    input: chart(LIFE, { Country: 'Country', Year: 'Year', 'Life expectancy': 'Quantity' }, 'nyt',
      { chartType: 'Slope Chart', title: 'Life expectancy, 1957 to 2007', encodings: { x: 'Year', y: 'Life expectancy', color: 'Country' } }),
  },
  {
    id: 'stack', caption: 'First series on the baseline, rounded swatches · marks.stackOrder',
    input: chart(STACKED.data, STACKED.semantic_types, { extends: 'datawrapper', legend: { swatch: 'roundedSquare' } },
      { chartType: STACKED.chartType, title: 'Electricity generation mix, 2023 (%)', encodings: STACKED.encodings }),
  },
];

const dashed: CSSProperties = { position: 'absolute', inset: 0, border: `1.5px dashed ${siteTheme.textMuted}`, borderRadius: 2, pointerEvents: 'none' };

function TileView({ tile }: { tile: Tile }) {
  return (
    <figure style={{ margin: 0, display: 'grid', gap: 4, justifyItems: tile.canvas ? 'start' : 'center' }}>
      <div style={{ position: 'relative', width: BOX.width, height: BOX.height, overflow: tile.canvas ? 'visible' : 'hidden', display: 'grid', placeItems: tile.canvas ? 'start' : 'center' }}>
        <FlintView spec={tile.input} renderer="svg" compact />
        {tile.canvas ? <div style={dashed} /> : null}
      </div>
      <figcaption style={{ fontSize: 11, color: siteTheme.textMuted, justifySelf: 'center' }}>{tile.caption}</figcaption>
    </figure>
  );
}

const NOTES = `## Flint 1.2: Layouts that measure themselves

### Layout
- **First-layout search.** A chart's first layout used to set aside a fixed 50 × 40 px for its title, keys and axes and leave the canvas fit to repair the guess. Flint now measures that furniture and lays the chart out again with it, keeping whichever of a few tries reads best in the canvas (\`options.layoutSearch\`, on wherever a \`canvasSize\` is given). Single views compile slightly faster than in 1.1.
- **Small multiples** are laid out with their furniture measured too: the wrap is chosen for the room (four tall slivers become a 2 × 2 grid), long keys may move above the panels, and a layout that drops panels or shrinks them under 60 px pays for it. An author's \`facetColumns\` stands.
- **The plot keeps its shape.** A planned layout holds the plot within 1.15× of its first, base or banked shape, leaving spare room unused rather than stretching the plot. \`plotAspect: { min, max }\` states the range outright, per chart or per theme.
- **Overflow in tiers.** A drawing a few px over its canvas is absorbed without moving keys; larger overflows are blamed on the side they run over.
- **Keys.** Keys beside the plot start at its top and rise into free room above it before running below; rows of keys flow before a name wraps, and a name wraps only where it shows whole. A house's \`legend.placement\` lists the edges it allows; a key leaves them only when the plot gains a fifth more room.
- **Axis titles in editorial houses** (Datawrapper, NYT, The Economist): with a headline, only the measured axis is named in the deck; without one, the y title lies flat above its ruler. No more "X: …; Y: …".

### Themes and marks
- **Cyclic colour:** months, weekdays, hours and compass directions that wrap their cycle are coloured round a loop, so December stands beside January; \`scheme\` picks the loop (\`horizon\`, \`wheel\`, \`twilight\`, \`romao\`).
- **Colour keys and size keys** read their values as a ruler does (magnitudes 4.5–7.7 key 4 · 6 · 8); a lopsided diverging ramp keeps each side's true strength; a locked colour never stands beside a near twin.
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
  display: 'grid', gridTemplateColumns: `repeat(3, ${BOX.width}px)`, gap: '16px 40px', alignItems: 'start',
  width: 'max-content', padding: '16px 18px 14px', border: `1px solid ${siteTheme.border}`, borderRadius: 10, background: '#fff',
};

export function ReleaseExamples12() {
  return <section className="axis-label-lab release-examples" style={{ maxWidth: 1300 }}>
    <header className="axis-label-heading">
      <h1>Flint 1.2: Layouts that measure themselves</h1>
    </header>

    <section id="board" aria-label="New in Flint 1.2" style={{ display: 'grid', gap: 10, marginTop: 8 }}>
      <div id="release-board" style={board}>
        <h2 style={{ gridColumn: '1 / -1', margin: '0 0 4px', fontSize: 18 }}>New in Flint 1.2: layouts that measure themselves</h2>
        {TILES.map((tile) => <TileView key={tile.id} tile={tile} />)}
      </div>
    </section>

    <section id="notes" aria-label="Release notes" style={{ display: 'grid', gap: 10, marginTop: 28 }}>
      <MarkdownBlock text={NOTES} />
    </section>
  </section>;
}

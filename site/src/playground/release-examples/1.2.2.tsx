import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { assembleVegaLite, injectCanvasFurnitureSVG, readCanvasFurniture, readCanvasPatterns, type ChartAssemblyInput, type ChartWarning } from 'flint-chart';
import { fitScale } from 'flint-chart/react';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { FlintView } from '../../components/FlintView';
import { siteTheme } from '../../shared/theme';
import keywordBars from '../../data/df-layout/keyword-bars-crowded.json';
import smallMultiples from '../../data/df-layout/small-multiples-dropped.json';
import stripPlot from '../../data/df-layout/strip-legend-crowds-plot.json';

/**
 * Flint 1.2.2 on the 1.2 release page: charts Data Formulator compiled with 1.2.1 (datawrapper, base
 * 400 × 300 in a 600 × 450 canvas), before and after. "Before" is the spec 1.2.1 compiled from the same
 * input (public/release-examples/1.2.2/*.vl.json), drawn here; "after" is today's build.
 */

const CANVAS = { width: 600, height: 450 };
const strip = stripPlot as unknown as ChartAssemblyInput;
const CASES: { id: string; title: string; text: string; input: ChartAssemblyInput }[] = [
  {
    id: 'rows', title: 'Rows never closer than their names',
    text: '43 keywords. 1.2.1 kept 39 rows 8 px apart under 11 px names. Now no row is closer than a line of the least size its names may take; the rest are named in "…N items omitted", and the warning says how tall the chart would need to be.',
    input: keywordBars as unknown as ChartAssemblyInput,
  },
  {
    id: 'panels', title: 'Every panel, at a readable size',
    text: '21 panels. 1.2.1 drew 15 and said nothing on the chart. Now every panel is drawn at the least panel size (the grid larger than its canvas, for the host to scale or scroll); bins are ruled at round values, the x axis stands under each column’s last panel, long names take a second line where it pays, and the deck names one axis.',
    input: smallMultiples as unknown as ChartAssemblyInput,
  },
  {
    id: 'strip', title: 'The plot before the key',
    text: 'A strip of 1,000 papers in 21 areas. 1.2.1 left the strip 10 px tall beside its key. Now the key moves above and wraps before the plot is squeezed, the dots are jittered in a band, the ticks fall on round steps of the stated 1–10 scale, and folded colours are listed in the warning.',
    input: strip,
  },
  {
    id: 'redundant-key', title: 'No key that repeats the axis',
    text: 'Coloured by the field its rows are named by. Every dot already stands at its name, and 21 hues tell no one apart: the key is left out, colours run round the palette, nothing folds into "Others".',
    input: { ...strip, chart_spec: { ...strip.chart_spec, title: 'Rating by primary area', encodings: { ...strip.chart_spec.encodings, y: { field: 'primary_area' } } } } as ChartAssemblyInput,
  },
];

const beforeUrl = (id: string) => `${import.meta.env.BASE_URL}release-examples/1.2.2/${id}.vl.json`;

/** A spec 1.2.1 compiled, drawn to SVG with its canvas furniture. */
function useBefore(id: string): string | undefined {
  const [svg, setSvg] = useState<string>();
  useEffect(() => {
    let live = true;
    (async () => {
      const spec = await (await fetch(beforeUrl(id))).json();
      const view = new View(parse(compile(spec).spec as any), { renderer: 'none' });
      try {
        const drawn = injectCanvasFurnitureSVG(await view.toSVG(), readCanvasFurniture(spec), readCanvasPatterns(spec));
        if (live) setSvg(drawn);
      } finally {
        view.finalize();
      }
    })().catch(() => undefined);
    return () => { live = false; };
  }, [id]);
  return svg;
}

/** Content scaled down, never up, into the canvas, as a host card shows it. */
function InCanvas({ children }: { children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [natural, setNatural] = useState<{ width: number; height: number }>();
  useEffect(() => {
    const element = inner.current;
    if (!element) return;
    const measure = () => setNatural((was) => (was?.width === element.scrollWidth && was?.height === element.scrollHeight ? was : { width: element.scrollWidth, height: element.scrollHeight }));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);
  const scale = natural?.width && natural.height ? fitScale(natural, CANVAS, 'scale-down') : 1;
  return (
    <div style={{ width: CANVAS.width, height: CANVAS.height, overflow: 'hidden', outline: `1px dashed ${siteTheme.border}`, background: '#fff' }}>
      <div ref={inner} style={{ width: 'max-content', transform: `scale(${scale})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  );
}

function Cuts({ warnings }: { warnings: readonly ChartWarning[] }) {
  const cuts = warnings.filter((warning) => warning.code === 'overflow' || warning.code === 'color-folded');
  if (!cuts.length) return <div style={{ fontSize: 12, color: siteTheme.textMuted }}>_warnings: nothing cut</div>;
  return (
    <div style={{ fontSize: 12, lineHeight: 1.45, color: siteTheme.textMuted }}>
      {cuts.map((warning, index) => warning.total === undefined ? (
        <div key={index}><code>{warning.code}</code>: {warning.message}</div>
      ) : (
        <div key={index}><code>{warning.code}</code> <code>{warning.channel}</code>: {warning.shown} of {warning.total} shown
          {warning.needed ? <> · needs <code>{JSON.stringify(warning.needed)}</code></> : null}
          {warning.omitted?.length ? <> · folded <code>{warning.omitted.length}</code></> : null}</div>
      ))}
    </div>
  );
}

function Pair({ item }: { item: (typeof CASES)[number] }) {
  const before = useBefore(item.id);
  const beforeWarnings = useBeforeWarnings(item.id);
  const after = (() => { try { return (assembleVegaLite(item.input) as any)._warnings ?? []; } catch { return []; } })();
  const label: CSSProperties = { fontSize: 13, fontWeight: 600, letterSpacing: 0.3, textTransform: 'uppercase' };
  return (
    <figure style={{ margin: 0, display: 'grid', gap: 8 }}>
      <figcaption style={{ display: 'grid', gap: 4, maxWidth: 2 * CANVAS.width + 24 }}>
        <strong style={{ fontSize: 19, color: '#1f2328' }}>{item.title}</strong>
        <span style={{ fontSize: 15, lineHeight: 1.45, color: siteTheme.textMuted }}>{item.text}</span>
      </figcaption>
      <div style={{ display: 'flex', gap: 24 }}>
        <div style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
          <span style={{ ...label, color: siteTheme.textMuted }}>1.2.1</span>
          <InCanvas>{before ? <div dangerouslySetInnerHTML={{ __html: before }} /> : <div style={{ fontSize: 12 }}>drawing…</div>}</InCanvas>
          <Cuts warnings={beforeWarnings} />
        </div>
        <div style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
          <span style={{ ...label, color: '#1a7f37' }}>1.2.2</span>
          <div style={{ width: CANVAS.width, height: CANVAS.height, overflow: 'hidden', outline: `1px dashed ${siteTheme.border}`, background: '#fff' }}>
            <FlintView spec={item.input} renderer="svg" compact width={CANVAS.width} height={CANVAS.height} fit="scale-down" />
          </div>
          <Cuts warnings={after} />
        </div>
      </div>
    </figure>
  );
}

function useBeforeWarnings(id: string): readonly ChartWarning[] {
  const [warnings, setWarnings] = useState<readonly ChartWarning[]>([]);
  useEffect(() => {
    let live = true;
    fetch(beforeUrl(id)).then((r) => r.json()).then((spec) => live && setWarnings(spec._warnings ?? []), () => undefined);
    return () => { live = false; };
  }, [id]);
  return warnings;
}

export const NOTES_122 = `## Flint 1.2.2: A chart never hides data silently

What cannot fit is laid out so it reads, or marked on the chart, and reported in \`_warnings\` in a form a host can act on.

### Layout
- **Rows never closer than their names.** Names down a banded axis stand at least a line of the least size they may take apart (the theme's \`type.minSize\`, else 8 px). Where that leaves fewer rows than the data has, fewer are kept and the rest named in "…N items omitted".
- **Minor overflows are kept.** Values that miss the room by a little are all drawn, a little tighter, instead of cutting the last few.
- **Small multiples draw every panel** up to 36 (12 rows), each at the least readable panel size; the grid grows past its canvas for the host to scale or scroll. Past that, "N more panels not shown" is written under the grid.
- **A short last row** draws its x axis under each column's own last panel, with no height reserved in the rows above.
- **Panel names may take a second line** (\`facets.header.lines\`, default 2; \`chartProperties.facetLabelLines\` per chart), only where it pays over every name.
- **A strip plot keeps its plot:** the key moves above or below, or wraps, before the strip is squeezed.

### Ticks and scales
- An ordered numeric field drawn as bands (bin centres 1.124 … 3.875) is ruled at round values (\`1 · 2 · 3 · 4\`).
- A stated range (\`intrinsicDomain\`) bounds its axis rather than framing it, ticks fall on round steps (\`2 · 4 · 6 · 8 · 10\`), and a scale that starts above 0 has no zero line.
- Score and whole-unit axes are ruled at the house's density, never a fixed list (\`1 · 2 · 3 · 4\`, not \`1 · 4\`).

### Keys
- A colour key over the same field as a category axis is left out; the colours run round the palette. A chart of several views (a marginal density) and a rose keep it. \`legend.suppressWhenAxisNames: false\` keeps it everywhere.

### Warnings a host can act on
- \`overflow\` carries \`channel\`, \`total\`, \`shown\` and \`needed\` (\`{ height: 980 }\`): the room every value would take at a readable step.
- \`color-folded\` lists the values a key folds into "Others (N)" in \`omitted\`.

### Also
- Flint never chooses a log axis from the data; \`chartProperties.logScale_x\` / \`logScale_y\` ask for one.
- **Interactions (breaking):** a reported mark's \`element.value\` names what it shows (a box's \`{ Mass: { min, q1, median, … } }\`, a waterfall's \`from\` / \`to\`), not the renderer's columns.
- Fixed: a Sparkline's strips (and short facet panels) no longer grow to 80 px when a title or source takes room; a rose keeps its key in every house.

See the [changelog](https://github.com/microsoft/flint-chart/blob/main/CHANGELOG.md) for every change and fix.
`;

/** The 1.2.2 section of the 1.2 page: its examples, before and after, and its notes. */
export function Release122({ notes }: { notes: (text: string) => ReactNode }) {
  return (
    <section id="v1-2-2" aria-label="Flint 1.2.2" style={{ display: 'grid', gap: 18, marginTop: 40, paddingTop: 24, borderTop: `2px solid ${siteTheme.border}` }}>
      <h2 style={{ margin: 0, fontSize: 28 }}>1.2.2: A chart never hides data silently</h2>
      <p style={{ margin: 0, fontSize: 15, color: siteTheme.textMuted, maxWidth: 1000 }}>
        Charts Data Formulator compiled with 1.2.1 (Datawrapper, base 400 × 300 in a 600 × 450 card), the same input
        before and after. A chart larger than its card is scaled down into it, as the card does.
      </p>
      <div style={{ display: 'grid', gap: 36 }}>
        {CASES.map((item) => <Pair key={item.id} item={item} />)}
      </div>
      {notes(NOTES_122)}
    </section>
  );
}

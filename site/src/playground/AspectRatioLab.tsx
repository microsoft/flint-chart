import { useMemo, type CSSProperties } from 'react';
import { assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import { ScaleToFit } from '../components/ScaleToFit';
import { siteTheme } from '../shared/theme';
import uis from '../data/uis-completion.json';
import classic from '../data/classic-datasets.json';

type Row = Record<string, unknown>;
interface Series { country: string; region: string; values: [number, number][] }

const LATEST = uis.latest as unknown as Row[];
const SERIES = uis.series as Series[];
const CARS: Row[] = (() => {
  const { columns, rows } = (classic as any).autoMpg as { columns: string[]; rows: unknown[][] };
  return rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i]])));
})();
const LINE_ROWS: Row[] = SERIES.slice(0, 8).flatMap((s) =>
  s.values.map(([year, completion]) => ({ country: s.country, region: s.region, year, completion })),
);

const cardStyle: CSSProperties = {
  minWidth: 0,
  border: `1px solid ${siteTheme.border}`,
  borderRadius: siteTheme.radius,
  background: siteTheme.surface,
  padding: 12,
};

interface CaseDef {
  id: string;
  title: string;
  note: string;
  height: number;
  spec: ChartAssemblyInput;
}

function summarize(spec: ChartAssemblyInput): string {
  const compiled = assembleVegaLite(spec) as any;
  const width = compiled.width ?? compiled._canvasFit?.after?.panel?.width ?? compiled._canvasFit?.before?.panel?.width ?? 0;
  const height = compiled.height ?? compiled._canvasFit?.after?.panel?.height ?? compiled._canvasFit?.before?.panel?.height ?? 0;
  const drawn = height > 0 ? (width / height).toFixed(2) : '—';
  const scale = compiled._canvasFit?.after?.scale ?? compiled._canvasFit?.before?.scale ?? 1;
  return `plot ${width} × ${height} (${drawn}:1) · scale ${Math.round(scale * 100)}%`;
}

function CaseCard({ item }: { item: CaseDef }) {
  const metrics = useMemo(() => summarize(item.spec), [item.spec]);
  return (
    <article style={cardStyle}>
      <h3 style={{ margin: '0 0 2px', fontSize: 13 }}>{item.title}</h3>
      <p style={{ margin: '0 0 4px', fontSize: 11, color: siteTheme.textMuted }}>{item.note}</p>
      <code style={{ display: 'block', fontSize: 11, color: siteTheme.textMuted, marginBottom: 8 }}>{metrics}</code>
      <ScaleToFit height={item.height} minHeight={140} adaptiveHeight padding={0}>
        <FlintView spec={item.spec} renderer="svg" compact showWarnings={false} />
      </ScaleToFit>
    </article>
  );
}

function uisScatter(size: { width: number; height: number }, theme?: string, equalAxes = false, legendPlacement?: string): ChartAssemblyInput {
  const themeSpec = theme
    ? (legendPlacement ? { extends: theme, legend: { placement: [legendPlacement] } } : theme)
    : undefined;
  return {
    data: { values: LATEST },
    semantic_types: { girls: 'Percentage', boys: 'Percentage', region: 'Category' },
    chart_spec: {
      chartType: 'Scatter Plot',
      encodings: { x: 'girls', y: 'boys', color: 'region' },
      ...(equalAxes ? { chartProperties: { equalAxes: true } } : {}),
      baseSize: size,
      canvasSize: size,
    },
    ...(themeSpec ? { theme_spec: themeSpec as any } : {}),
  };
}

export function AspectRatioLab() {
  const uisCases = useMemo<CaseDef[]>(() => [
    {
      id: 'none-banked',
      title: 'No theme · banked (default)',
      note: '360 × 270 with legend. Guarded against refit warping past the banked-to-canvas band.',
      height: 270,
      spec: uisScatter({ width: 360, height: 270 }, undefined, false),
    },
    {
      id: 'none-equal',
      title: 'No theme · equalAxes: true',
      note: '360 × 270. Locked to 1:1 data units (45° parity line) even after legend refit.',
      height: 270,
      spec: uisScatter({ width: 360, height: 270 }, undefined, true),
    },
    {
      id: 'econ-banked',
      title: 'Economist · banked (default)',
      note: '360 × 270 with right-side legend. Preserves a balanced shape instead of 0.77:1 portrait.',
      height: 270,
      spec: uisScatter({ width: 360, height: 270 }, 'economist', false),
    },
    {
      id: 'econ-equal',
      title: 'Economist · equalAxes: true',
      note: '360 × 270 with right-side legend. Exact 1:1 square plot.',
      height: 270,
      spec: uisScatter({ width: 360, height: 270 }, 'economist', true),
    },
  ], []);

  const boxCases = useMemo<CaseDef[]>(() => [
    {
      id: 'strip-banked',
      title: 'Deliberate 4:1 strip (720 × 180) · banked',
      note: 'User asked for a 4:1 wide strip: soft guard respects boxAspect and does not crush it to 1:1.',
      height: 190,
      spec: uisScatter({ width: 720, height: 180 }, 'economist', false),
    },
    {
      id: 'strip-equal',
      title: '4:1 strip (720 × 180) · equalAxes: true',
      note: 'Explicit equalAxes overrides the 4:1 box to keep exact 1:1 data-unit scaling.',
      height: 190,
      spec: uisScatter({ width: 720, height: 180 }, 'economist', true),
    },
    {
      id: 'tall-banked',
      title: 'Tall card (320 × 380) · banked, top legend',
      note: 'Top legend in a tall card: stays close to 1:1 instead of stretching.',
      height: 360,
      spec: uisScatter({ width: 320, height: 380 }, 'economist', false, 'top'),
    },
    {
      id: 'tall-equal',
      title: 'Tall card (320 × 380) · equalAxes: true, top legend',
      note: 'Top legend in a tall card: exact 1:1 square.',
      height: 360,
      spec: uisScatter({ width: 320, height: 380 }, 'economist', true, 'top'),
    },
  ], []);

  const controlCases = useMemo((): CaseDef[] => [
    {
      id: 'cars',
      title: 'Cars: Horsepower vs MPG (360 × 270, Economist)',
      note: 'Incommensurable Quantity vs Quantity — stays banked by default, never falsely locked 1:1.',
      height: 270,
      spec: {
        data: { values: CARS },
        semantic_types: { Horsepower: 'Quantity', MPG: 'Quantity', Origin: 'Category' },
        chart_spec: {
          chartType: 'Scatter Plot',
          encodings: { x: 'Horsepower', y: 'MPG', color: 'Origin' },
          baseSize: { width: 360, height: 270 },
          canvasSize: { width: 360, height: 270 },
        },
        theme_spec: 'economist',
      },
    },
    {
      id: 'line-wide',
      title: 'Line chart in 3:1 wide box (660 × 220, Economist)',
      note: 'Connected line banking + deliberate wide canvas stay landscape after legend refit.',
      height: 230,
      spec: {
        data: { values: LINE_ROWS },
        semantic_types: { year: 'Year', completion: 'Percentage', region: 'Category', country: 'Country' },
        chart_spec: {
          chartType: 'Line Chart',
          encodings: { x: 'year', y: 'completion', color: 'region', detail: 'country' },
          baseSize: { width: 660, height: 220 },
          canvasSize: { width: 660, height: 220 },
        },
        theme_spec: 'economist',
      },
    },
  ], []);

  return (
    <div className="dev-page" style={{ gap: 22, maxWidth: 1280 }}>
      <header className="dev-page-heading">
        <h1>Aspect ratio</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: siteTheme.textMuted, maxWidth: 860, lineHeight: 1.5 }}>
          How continuous plots preserve their aspect ratio across legends and canvas refits. By default, banking picks the
          perceptual AR and refits stay within the band between the banked AR and the user&apos;s box aspect (so a deliberate
          4:1 strip is respected, while a legend cannot warp a 4:3 scatter into 2:1 or 0.7:1). Setting{' '}
          <code>chartProperties.equalAxes: true</code> hard-locks a scatter to equal pixels per data unit (1:1 when spans match).
        </p>
      </header>

      <section>
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Commensurable scatter: UIS girls % vs boys % (360 × 270)</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
          {uisCases.map((item) => <CaseCard key={item.id} item={item} />)}
        </div>
      </section>

      <section>
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Box shapes &amp; legend edges (4:1 strip vs tall card)</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
          {boxCases.map((item) => <CaseCard key={item.id} item={item} />)}
        </div>
      </section>

      <section>
        <h2 style={{ margin: '0 0 8px', fontSize: 16 }}>Controls: incommensurable scatter &amp; wide line chart</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
          {controlCases.map((item) => <CaseCard key={item.id} item={item} />)}
        </div>
      </section>
    </div>
  );
}

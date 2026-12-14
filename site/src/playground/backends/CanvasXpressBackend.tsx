import { useEffect, useMemo, useState } from 'react';
import { assembleCanvasXpress, type ChartAssemblyInput } from 'flint-chart';
import { TEST_GENERATORS, type TestCase } from 'flint-chart/test-data';
import { FlintView } from '../../components/FlintView';
import { BACKENDS, type PreviewBackend } from '../../shared/supported-backends';
import { testCaseToAssemblyInput } from '../../shared/test-case-utils';
import { siteTheme } from '../../shared/theme';
import { Block, Choice, chart, mono, muted, Pane, Row, Section, Slider, useSettled } from './parts';

const PR_URL = 'https://github.com/microsoft/flint-chart/pull/183';
const PEERS: PreviewBackend[] = ['vegalite', 'echarts', 'chartjs', 'plotly'];
const SMALL = { width: 300, height: 220 };

const PRODUCTS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'];
const sales = PRODUCTS.flatMap((product, i) => ['North', 'South'].map((region, j) => ({
  product,
  region,
  units: 140 + ((i * 97) % 260) + j * 80,
  share: 0.08 + ((i * 7) % 5) * 0.06 + j * 0.03,
  price: 9 + ((i * 5) % 6) * 3.5 + j * 2,
})));
const north = sales.filter((row) => row.region === 'North');

function categories(count: number) {
  return Array.from({ length: count }, (_, i) => ({ product: `Item ${String(i + 1).padStart(2, '0')}`, units: 60 + ((i * 37) % 90) }));
}

function manySeries(count: number) {
  return Array.from({ length: count }, (_, s) => PRODUCTS.map((product, i) => ({
    product,
    series: `Series ${String(s + 1).padStart(2, '0')}`,
    units: 40 + s * 12 + ((i * 29 + s * 17) % 60),
  }))).flat();
}

function Cx({ input, label = 'CanvasXpress' }: { input: ChartAssemblyInput; label?: string }) {
  return <Pane label={label}><FlintView spec={input} backend="canvasxpress" compact /></Pane>;
}

function Peer({ backend, input }: { backend: PreviewBackend; input: ChartAssemblyInput }) {
  return <Pane label={BACKENDS[backend].label}><FlintView spec={input} backend={backend} renderer="svg" compact /></Pane>;
}

const STRIP = {
  Bar: chart('Bar Chart', { x: 'product', y: 'units' }, north, {}, SMALL),
  Line: chart('Line Chart', { x: 'product', y: 'units', color: 'region' }, sales, {}, SMALL),
  Scatter: chart('Scatter Plot', { x: 'price', y: 'units', color: 'region' }, sales, {}, SMALL),
  'Stacked bar': chart('Stacked Bar Chart', { x: 'product', y: 'units', color: 'region' }, sales, {}, SMALL),
} as const;
type StripKey = keyof typeof STRIP;

function SameSpec() {
  const [key, setKey] = useState<StripKey>('Bar');
  return (
    <Section title="One spec, five backends">
      <div style={{ marginBottom: 10 }}><Choice options={Object.keys(STRIP) as StripKey[]} value={key} onChange={setKey} /></div>
      <Row wrap>
        <Cx input={STRIP[key]} />
        {PEERS.map((backend) => <Peer key={backend} backend={backend} input={STRIP[key]} />)}
      </Row>
    </Section>
  );
}

function CanvasSize() {
  const [count, setCount] = useState(40);
  const settled = useSettled(count);
  const input = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units' }, categories(settled)), [settled]);
  return (
    <Block title="Canvas size" note="The layout sets the canvas from the number of bands, so 100 categories get more room than 5. The engine on its own draws every chart in one fixed box." controls={<Slider label="Categories" value={count} min={5} max={100} onChange={setCount} />}>
      <Row><Cx input={input} /><Peer backend="chartjs" input={input} /></Row>
    </Block>
  );
}

function Colour() {
  const [count, setCount] = useState(18);
  const settled = useSettled(count);
  const input = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units', color: 'series' }, manySeries(settled)), [settled]);
  return (
    <Block title="Colour" note="Colours come from the core’s colour decision, the same palette on every backend. Templates no longer pick their own ramp." controls={<Slider label="Series" value={count} min={2} max={24} onChange={setCount} />}>
      <Row><Cx input={input} /><Peer backend="echarts" input={input} /></Row>
    </Block>
  );
}

function TextAndFormat() {
  const input = useMemo(() => ({
    ...chart('Bar Chart', { x: { field: 'product', sortBy: 'y', sortOrder: 'descending' }, y: 'share' }, north, {
      title: 'Charlie leads the northern region',
      subtitle: 'Market share by product, 2024',
    }),
    field_display_names: { product: 'Product line', share: 'Market share' },
  }) as ChartAssemblyInput, []);
  return (
    <Block title="Title, sort, display names, number format" note="The assembler applies the spec’s title and subtitle, the sort, field display names and the measure’s number format, as the other backends do.">
      <Row><Cx input={input} /><Peer backend="chartjs" input={input} /></Row>
    </Block>
  );
}

const sales3 = ['2024-01-15', '2024-02-15', '2024-03-15'].flatMap((month, i) => ['North', 'South'].map((region, j) => ({ month, region, units: 10 + i * 10 - j * 5 })));

function Facets() {
  const input = chart('Bar Chart', { x: 'month', y: 'units', column: 'region' }, sales3);
  return (
    <Block title="Facets" note="One shared panel builder replaces a facet routine in each template. A bar chart with dates on x and a facet used to freeze the tab.">
      <Row><Cx input={input} /><Peer backend="chartjs" input={input} /></Row>
    </Block>
  );
}

function FramedCx({ input }: { input: ChartAssemblyInput }) {
  const plot = useMemo(() => {
    try {
      const config = (assembleCanvasXpress(input) as { config: Record<string, number> }).config;
      return { left: config.setPlotLeft, top: config.setPlotTop, width: config.setPlotX, height: config.setPlotY };
    } catch {
      return null;
    }
  }, [input]);
  return (
    <Pane label="CanvasXpress, planned plot outlined">
      <FlintView spec={input} backend="canvasxpress" compact />
      {plot && Number.isFinite(plot.left) && <div style={{ position: 'absolute', ...plot, border: '1.5px dashed #d1242f', pointerEvents: 'none', boxSizing: 'border-box' }} />}
    </Pane>
  );
}

function Frame() {
  const [width, setWidth] = useState(380);
  const settled = useSettled(width);
  const input = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units' }, north, { title: 'Units by product' }, { width: settled, height: 260 }), [settled]);
  return (
    <Block title="Plot frame" note="The adapter pins the plot to the rectangle Flint planned, at any width, so axes and titles sit where they do on the other backends." controls={<Slider label="Width" value={width} min={240} max={640} step={20} onChange={setWidth} />}>
      <Row><FramedCx input={input} /><Peer backend="chartjs" input={input} /></Row>
    </Block>
  );
}

function casesOf(chartType: string): TestCase[] {
  return (TEST_GENERATORS[chartType]?.() ?? []).filter((testCase) => testCase.chartType === chartType);
}

const ONLY_HERE = ['Kaplan-Meier', 'Volcano Plot', 'Oncoprint', 'Circos Plot', 'Venn Diagram', 'UpSet Plot', 'Clustered Heatmap', 'Genome Browser'];

const GROUPS = ['Control', 'Dose 1', 'Dose 2'];
const trial = GROUPS.flatMap((group, g) => Array.from({ length: 21 }, (_, i) => ({
  group,
  response: Math.round((20 + g * 9 + ((i * 37 + g * 11) % 23) + (i % 7 === 0 ? 14 : 0)) * 10) / 10,
})));
const BOX = {
  data: { values: trial },
  semantic_types: { group: 'Category', response: 'Quantity' },
  chart_spec: { chartType: 'Boxplot', encodings: { x: 'group', y: 'response' }, baseSize: { width: 340, height: 260 } },
} as unknown as ChartAssemblyInput;

function Brings() {
  const cards = useMemo(() => ONLY_HERE.flatMap((chartType) => {
    const first = casesOf(chartType)[0];
    return first ? [{ chartType, input: testCaseToAssemblyInput(first, { width: 380, height: 260 }) as ChartAssemblyInput }] : [];
  }), []);
  return (
    <Section title="What CanvasXpress brings to Flint">
      <Block title="Charts no other backend draws">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))', gap: 16 }}>
          {cards.map((card) => <Cx key={card.chartType} input={card.input} label={card.chartType} />)}
        </div>
      </Block>
      <Block title="Statistics computed by the engine" note="CanvasXpress computes quartiles, densities, fits and stream layouts itself, following R’s methods. The same rows as a box plot on CanvasXpress and on Vega-Lite.">
        <Row><Cx input={BOX} /><Peer backend="vegalite" input={BOX} /></Row>
      </Block>
    </Section>
  );
}

const TYPE_GROUPS: { title: string; types: string[] }[] = [
  { title: 'Basic', types: ['Bar Chart', 'Stacked Bar Chart', 'Grouped Bar Chart', 'Line Chart', 'Area Chart', 'Scatter Plot'] },
  { title: 'Statistical', types: ['Boxplot', 'Violin Plot', 'Histogram', 'Density Plot', 'Density Contour', 'Regression', 'Streamgraph'] },
  { title: 'Relations and hierarchy', types: ['Sankey Diagram', 'Network Graph', 'Tree', 'Packed Bubble Chart', 'Chord Diagram'] },
  { title: 'Scientific', types: ['Kaplan-Meier', 'Volcano Plot', 'Venn Diagram', 'UpSet Plot', 'Oncoprint', 'Clustered Heatmap', 'Correlation Matrix', 'Circos Plot', 'Loess Fit', 'SPLOM', 'Genome Browser', 'Scatter 3D', 'Tag Cloud'] },
];

function channelsOf(backend: PreviewBackend, chartType: string): string[] {
  return [...(BACKENDS[backend].getTemplateDef(chartType)?.channels ?? [])];
}

function TypeTable() {
  const cell = { padding: '5px 12px', borderBottom: `1px solid ${siteTheme.border}`, fontSize: 12, verticalAlign: 'top' } as const;
  return (
    <Section title="Chart types">
      <p style={{ ...muted, margin: '0 0 10px', maxWidth: 760 }}>
        A name another backend registers takes the same channels here. Differences are listed per backend; a dash means the type is new to Flint.
      </p>
      <table style={{ borderCollapse: 'collapse' }}>
        <thead>
          <tr>{['Type', 'Channels', 'Also drawn by'].map((head) => <th key={head} style={{ ...cell, textAlign: 'left', fontSize: 13 }}>{head}</th>)}</tr>
        </thead>
        <tbody>
          {TYPE_GROUPS.flatMap((group) => [
            <tr key={group.title}><td colSpan={3} style={{ ...cell, fontWeight: 600, fontSize: 13, paddingTop: 14 }}>{group.title}</td></tr>,
            ...group.types.map((chartType) => {
              const own = channelsOf('canvasxpress', chartType);
              const peers = PEERS.filter((backend) => !!BACKENDS[backend].getTemplateDef(chartType));
              return (
                <tr key={chartType}>
                  <td style={{ ...cell, whiteSpace: 'nowrap' }}>{chartType}</td>
                  <td style={{ ...cell, ...mono }}>{own.join(', ')}</td>
                  <td style={cell}>
                    {peers.length === 0 && <span style={{ color: siteTheme.textMuted }}>–</span>}
                    {peers.map((backend) => {
                      const theirs = channelsOf(backend, chartType);
                      const diff = [...theirs.filter((c) => !own.includes(c)).map((c) => `−${c}`), ...own.filter((c) => !theirs.includes(c)).map((c) => `+${c}`)];
                      return (
                        <div key={backend}>
                          {BACKENDS[backend].label}{diff.length > 0 && <span style={{ ...mono, color: siteTheme.textMuted }}> {diff.join(' ')}</span>}
                        </div>
                      );
                    })}
                  </td>
                </tr>
              );
            }),
          ])}
        </tbody>
      </table>
    </Section>
  );
}

const FONT_CASE = chart('Bar Chart', { x: 'product', y: 'units' }, north, { title: 'Units by product' });
const DATE_CASE = chart('Bar Chart', { x: 'month', y: 'units' }, ['2015-01-01', '2015-02-01', '2015-03-01'].map((month, i) => ({ month, units: 40 + i * 9 })));
const LARGE_CASE = chart('Bar Chart', { x: 'product', y: 'units' }, north.map((row) => ({ ...row, units: row.units * 10000 })));

function redrawAll(host: HTMLElement | null) {
  const engine = (window as unknown as { CanvasXpress?: { $(id: string): { draw(): void } | undefined } }).CanvasXpress;
  host?.querySelectorAll('canvas[id^="cx-"]').forEach((canvas) => engine?.$(canvas.id)?.draw());
}

const button = { padding: '3px 10px', border: `1px solid ${siteTheme.border}`, borderRadius: 6, background: '#fff', font: 'inherit', fontSize: 12, cursor: 'pointer' } as const;

function FontReset() {
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  return (
    <Block
      title="Text sizes after a redraw"
      note="On bar, line, area and box charts the engine sets its default font sizes back after each draw, so the planned sizes hold for the first draw only."
      controls={<button type="button" onClick={() => redrawAll(host)} style={button}>Redraw</button>}
    >
      <div ref={setHost}><Row><Cx input={FONT_CASE} /></Row></div>
    </Block>
  );
}

function Requests() {
  const [requests, setRequests] = useState<string[]>([]);
  useEffect(() => {
    const read = () => setRequests([...new Set(performance.getEntriesByType('resource').map((entry) => entry.name).filter((name) => name.includes('canvasxpress.org')).map((name) => name.split('?')[0]))]);
    read();
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, []);
  return (
    <Block title="Requests to canvasxpress.org" note="The engine loads a stylesheet and a beacon image from canvasxpress.org. Setting disableBeacon or offline does not stop the beacon. Seen from this page:">
      <div style={mono}>{requests.length ? requests.map((url) => <div key={url}>{url}</div>) : 'none'}</div>
    </Block>
  );
}

function List({ title, items }: { title: string; items: string[] }) {
  return (
    <div style={{ flex: '1 1 280px' }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 14 }}>{title}</h3>
      <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.7 }}>{items.map((item) => <li key={item}>{item}</li>)}</ul>
    </div>
  );
}

function Limits() {
  return (
    <Section title="Limitations and next steps">
      <FontReset />
      <Block title="Dates west of UTC" note="The engine reads ISO dates in local time. In a zone behind UTC, 2015-01-01 shows as 12/31/2014.">
        <Row><Cx input={DATE_CASE} /><Peer backend="chartjs" input={DATE_CASE} /></Row>
      </Block>
      <Block title="Large values without a format" note="When the spec gives no number format, each engine uses its own default. CanvasXpress writes large values in exponent form.">
        <Row><Cx input={LARGE_CASE} /><Peer backend="chartjs" input={LARGE_CASE} /></Row>
      </Block>
      <Requests />
      <div style={{ borderTop: `1px solid ${siteTheme.border}`, paddingTop: 14, display: 'flex', gap: 32, flexWrap: 'wrap' }}>
        <List title="Left to the engine" items={['Facet layout: a pinned plot overlaps row panels', 'Kaplan-Meier and charts with decorations', 'Box order: always alphabetical']} />
        <List title="Dropped: no engine option" items={['Corner radius', 'Non-linear regression per group', 'Colour with size on a category grid', 'Network node colour and size']} />
        <List title="Next" items={['Annotations through decorations', 'Click and select as Flint interactions', 'Planned frame on facets', 'Theme (ECharts and Chart.js read none either)']} />
      </div>
    </Section>
  );
}

export function CanvasXpressBackend() {
  return (
    <section style={{ padding: '12px 0 48px' }}>
      <h1 style={{ margin: '0 0 8px' }}>CanvasXpress</h1>
      <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 32px', maxWidth: 760 }}>
        A canvas engine for scientific charts, added in <a href={PR_URL} target="_blank" rel="noreferrer">#183</a> with 29 chart types.
        Each example below draws the same spec on CanvasXpress and on another backend.
      </p>
      <SameSpec />
      <Section title="What Flint brings to CanvasXpress">
        <CanvasSize />
        <Colour />
        <TextAndFormat />
        <Facets />
        <Frame />
      </Section>
      <Brings />
      <TypeTable />
      <Limits />
    </section>
  );
}

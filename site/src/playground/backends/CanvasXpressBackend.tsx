import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { assembleCanvasXpress, type ChartAssemblyInput } from 'flint-chart';
import { TEST_GENERATORS, type TestCase } from 'flint-chart/test-data';
import { FlintView } from '../../components/FlintView';
import { BACKENDS, type PreviewBackend } from '../../shared/supported-backends';
import { testCaseToAssemblyInput } from '../../shared/test-case-utils';
import { siteTheme } from '../../shared/theme';
import { Block, Choice, chart, mono, muted, Pane, Row, Section, Slider, useSettled } from './parts';

const PR_URL = 'https://github.com/microsoft/flint-chart/pull/183';
const PEERS: PreviewBackend[] = ['vegalite', 'echarts', 'chartjs', 'plotly'];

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

const ReferenceOn = createContext(true);

function Reference({ input }: { input: ChartAssemblyInput }) {
  if (!useContext(ReferenceOn)) return null;
  return <Pane label="Vega-Lite reference"><FlintView spec={input} backend="vegalite" renderer="svg" compact /></Pane>;
}

type Assembled = { _width?: number; _height?: number; config: Record<string, unknown>; data?: { y?: { smps?: unknown[]; data?: unknown[][] } } };

function Decided({ input, keys }: { input: ChartAssemblyInput; keys: string[] }) {
  const lines = useMemo(() => {
    try {
      const spec = assembleCanvasXpress(input) as unknown as Assembled;
      const values: Record<string, unknown> = {
        canvas: spec._width && spec._height ? `${spec._width} × ${spec._height}` : undefined,
        categories: spec.data?.y?.smps?.length,
        values: spec.data?.y?.data?.[0],
        ...spec.config,
      };
      return keys.filter((key) => values[key] !== undefined).map((key) => `${key}: ${typeof values[key] === 'string' ? values[key] : JSON.stringify(values[key])}`);
    } catch {
      return [];
    }
  }, [input, keys]);
  return (
    <div style={{ flex: '1 1 240px', minWidth: 220 }}>
      <div style={{ ...muted, fontSize: 11, marginBottom: 3 }}>Set by Flint</div>
      <div style={{ ...mono, lineHeight: 1.7, wordBreak: 'break-word' }}>{lines.map((line) => <div key={line}>{line}</div>)}</div>
    </div>
  );
}

function CanvasSize() {
  const [count, setCount] = useState(40);
  const settled = useSettled(count);
  const input = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units' }, categories(settled)), [settled]);
  return (
    <Block title="Canvas size" note="The layout sets the canvas and the type sizes from the number of bands, so 100 categories get more room than 5." controls={<Slider label="Categories" value={count} min={5} max={100} onChange={setCount} />}>
      <Row><Cx input={input} /><Reference input={input} /><Decided input={input} keys={['canvas', 'setPlotX', 'setPlotY', 'smpTextFontSize', 'smpTextRotate']} /></Row>
    </Block>
  );
}

const SCHEMES = ['tableau20', 'set2', 'dark2', 'paired'] as const;

function Colour() {
  const [count, setCount] = useState(12);
  const [scheme, setScheme] = useState<(typeof SCHEMES)[number]>('tableau20');
  const settled = useSettled(count);
  const input = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units', color: { field: 'series', scheme } }, manySeries(settled)), [settled, scheme]);
  return (
    <Block
      title="Colour"
      note="A named scheme, or colours bound to values, reach the engine through the core’s colour decision. With neither, CanvasXpress keeps its own palette."
      controls={<><Choice options={SCHEMES} value={scheme} onChange={setScheme} /><Slider label="Series" value={count} min={2} max={24} onChange={setCount} /></>}
    >
      <Row><Cx input={input} /><Reference input={input} /><Decided input={input} keys={['colors', 'legendPosition', 'legendColumns']} /></Row>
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
    <Block title="Title, sort, display names, number format" note="The spec’s title and subtitle, the sort, field display names and the measure’s number format.">
      <Row><Cx input={input} /><Reference input={input} /><Decided input={input} keys={['title', 'subtitle', 'smpTitle', 'xAxisTitle', 'xAxisNumberFormat', 'tooltipNumberFormat']} /></Row>
    </Block>
  );
}

const sales3 = ['2024-01-15', '2024-02-15', '2024-03-15'].flatMap((month, i) => ['North', 'South'].map((region, j) => ({ month, region, units: 10 + i * 10 - j * 5 })));

function Facets() {
  const input = chart('Bar Chart', { x: 'month', y: 'units', column: 'region' }, sales3);
  return (
    <Block title="Facets" note="One shared panel builder replaces a facet routine in each template. A bar chart with dates on x and a facet used to freeze the tab.">
      <Row><Cx input={input} /><Reference input={input} /><Decided input={input} keys={['segregateVariablesBy', 'segregateSamplesBy', 'smpLabelFormat']} /></Row>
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
    <Block title="Plot frame" note="The adapter pins the plot to the rectangle Flint planned, at any width." controls={<Slider label="Width" value={width} min={240} max={640} step={20} onChange={setWidth} />}>
      <Row><FramedCx input={input} /><Reference input={input} /><Decided input={input} keys={['canvas', 'setPlotLeft', 'setPlotTop', 'setPlotX', 'setPlotY']} /></Row>
    </Block>
  );
}

function withTypes(input: ChartAssemblyInput, types: Record<string, unknown>, names?: Record<string, string>): ChartAssemblyInput {
  const base = input as unknown as { semantic_types: Record<string, unknown> };
  return { ...input, semantic_types: { ...base.semantic_types, ...types }, ...(names ? { field_display_names: names } : {}) } as unknown as ChartAssemblyInput;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div style={{ margin: '8px 0 28px' }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 16 }}>{title}</h3>
      {children}
    </div>
  );
}

function Case({ title, note, input, keys, controls }: { title: string; note: string; input: ChartAssemblyInput; keys: string[]; controls?: ReactNode }) {
  return (
    <Block title={title} note={note} controls={controls}>
      <Row><Cx input={input} /><Reference input={input} /><Decided input={input} keys={keys} /></Row>
    </Block>
  );
}

const OVERFLOW = chart('Bar Chart', { x: 'product', y: 'units' }, Array.from({ length: 300 }, (_, i) => ({ product: `P${String(i + 1).padStart(3, '0')}`, units: 20 + ((i * 41) % 80) })));

const LONG_TITLE = withTypes(
  chart('Bar Chart', { x: 'product', y: 'units' }, north, {}, { width: 260, height: 220 }),
  {},
  { units: 'Average number of units shipped per regional warehouse in the fiscal year' },
);

function LineDensity() {
  const [count, setCount] = useState(30);
  const settled = useSettled(count);
  const input = useMemo(() => chart('Line Chart', { x: 'product', y: 'units', color: 'series' }, manySeries(settled)), [settled]);
  return (
    <Case
      title="Many lines"
      note="Lines get thinner as more series share the panel."
      input={input}
      keys={['lineThickness']}
      controls={<Slider label="Series" value={count} min={2} max={40} onChange={setCount} />}
    />
  );
}

const RAMP = withTypes(
  chart('Scatter Plot', { x: 'price', y: 'units', color: { field: 'growth', scheme: 'viridis' } }, Array.from({ length: 40 }, (_, i) => ({ price: 5 + (i * 13) % 40, units: 20 + (i * 29) % 90, growth: ((i * 17) % 40) / 100 }))),
  { growth: 'Percentage', price: 'Quantity', units: 'Quantity' },
);

const CURRENCY = withTypes(
  chart('Bar Chart', { x: 'product', y: 'revenue' }, PRODUCTS.map((product, i) => ({ product, revenue: 1200000 + ((i * 7) % 6) * 450000 }))),
  { revenue: { semanticType: 'Amount', unit: 'USD' } },
);

const MONTHS = chart('Bar Chart', { x: 'month', y: 'units' }, Array.from({ length: 10 }, (_, i) => ({ month: `2024-${String(i + 1).padStart(2, '0')}-01`, units: 40 + ((i * 23) % 50) })));

const LABELS = chart('Bar Chart', { x: 'product', y: 'units' }, north, { chartProperties: { showValueLabels: true } });

const REPEATED = chart('Bar Chart', { x: 'product', y: 'units' }, [
  ...PRODUCTS.map((product, i) => ({ product, units: 10 + i })),
  ...PRODUCTS.map((product, i) => ({ product, units: i % 2 ? null : 5 })),
]);

const BASELINE = chart('Bar Chart', { x: 'product', y: 'units' }, PRODUCTS.map((product, i) => ({ product, units: 950 + i * 8 })));

function Pivot() {
  const base = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units', color: 'region' }, sales), []);
  const views = useMemo(() => {
    const arrange = (assembleCanvasXpress(base) as unknown as { _transform?: { arrange?: { ids: string[]; labels: string[] } } })._transform?.arrange;
    return arrange ? arrange.ids.map((id, i) => ({ id, label: arrange.labels[i] })) : [];
  }, [base]);
  const [view, setView] = useState('Default');
  const id = views.find((option) => option.label === view)?.id ?? 'default';
  const input = useMemo(() => chart('Bar Chart', { x: 'product', y: 'units', color: 'region' }, sales, { chartProperties: { arrange: id } }), [id]);
  return (
    <Case
      title="Pivot"
      note="The core lists the ways the same fields can be arranged, and the bar, line, area and scatter templates offer them."
      input={input}
      keys={['smpTitle', 'categories', 'graphOrientation', 'segregateVariablesBy']}
      controls={<Choice options={views.map((option) => option.label)} value={view} onChange={setView} />}
    />
  );
}

const DODGE = chart('Boxplot', { x: 'group', y: 'response', color: 'sex' }, ['Control', 'Dose 1', 'Dose 2'].flatMap((group, g) => ['F', 'M'].flatMap((sex, k) => Array.from({ length: 15 }, (_, i) => ({ group, sex, response: 20 + g * 6 + k * 3 + ((i * 7 + g * 3) % 11) })))));

function FlintBrings() {
  return (
    <Section title="What Flint brings to CanvasXpress">
      <Group title="Sized to fit">
        <CanvasSize />
        <Frame />
        <Case title="Too many categories" note="300 products on a 380-pixel chart: the core keeps the ones that fit and drops the rest." input={OVERFLOW} keys={['categories', 'smpTextRotate']} />
        <Case title="Long axis titles" note="A title longer than its axis is cut to the axis." input={LONG_TITLE} keys={['xAxisTitle', 'smpTitle']} />
        <LineDensity />
      </Group>
      <Group title="Colour">
        <Colour />
        <Case title="Colour ramps" note="A quantitative field takes the ramp the core picks, and the legend takes the field’s number format." input={RAMP} keys={['colorBy', 'colorSpectrum', 'legendNumberFormat']} />
      </Group>
      <Group title="Text and numbers">
        <TextAndFormat />
        <Case title="Currency" note="An amount in US dollars is printed with a dollar sign and thousands separators." input={CURRENCY} keys={['xAxisNumberFormat', 'tooltipNumberFormat']} />
        <Case title="Dates on bars" note="Where full dates would not fit flat in their bands, the bars show month names." input={MONTHS} keys={['smpLabelDateAuto', 'smpTextRotate']} />
        <Case title="Value labels" note="The Values option writes each bar’s value in the measure’s format." input={LABELS} keys={['showDataValues', 'dataLabelNumberFormat']} />
      </Group>
      <Group title="Data">
        <Case title="Repeated rows and missing values" note="Each product has a second row of 5 or a missing value. Repeated rows are summed and missing values skipped, not counted as 0." input={REPEATED} keys={['values']} />
        <Case title="Zero baseline" note="Values between 950 and 990: bar lengths start at zero." input={BASELINE} keys={['setMinX']} />
      </Group>
      <Group title="Arrangement">
        <Pivot />
        <Case title="Grouped boxes" note="A colour field splits each box into side-by-side boxes." input={DODGE} keys={['groupingFactors', 'colorBy']} />
        <Facets />
      </Group>
    </Section>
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
      <Block title="Statistics computed by the engine" note="CanvasXpress computes quartiles, densities, fits and stream layouts itself, following R’s methods.">
        <Row><Cx input={BOX} /><Reference input={BOX} /></Row>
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
      <Block title="Dates west of UTC" note="The engine reads ISO dates in local time. The data starts at 2015-01-01; in a zone behind UTC it shows as 12/31/2014.">
        <Row><Cx input={DATE_CASE} /><Reference input={DATE_CASE} /></Row>
      </Block>
      <Block title="Large values without a format" note="Values run from 1,400,000 to 3,650,000. When the spec gives no number format, the engine writes them in exponent form.">
        <Row><Cx input={LARGE_CASE} /><Reference input={LARGE_CASE} /></Row>
      </Block>
      <Requests />
      <div style={{ borderTop: `1px solid ${siteTheme.border}`, paddingTop: 14, display: 'flex', gap: 32, flexWrap: 'wrap' }}>
        <List title="Left to the engine" items={['UpSet set names: rows shrink with the font', 'Facet layout: a pinned plot overlaps row panels', 'Kaplan-Meier and charts with decorations', 'Box order: always alphabetical']} />
        <List title="Dropped: no engine option" items={['Corner radius', 'Non-linear regression per group', 'Colour with size on a category grid', 'Network node colour and size']} />
        <List title="Next" items={['Annotations through decorations', 'Click and select as Flint interactions', 'Planned frame on facets', 'Theme (ECharts and Chart.js read none either)']} />
      </div>
    </Section>
  );
}

export function CanvasXpressBackend() {
  const [reference, setReference] = useState(true);
  return (
    <ReferenceOn.Provider value={reference}>
    <section style={{ padding: '12px 0 48px' }}>
      <h1 style={{ margin: '0 0 8px' }}>CanvasXpress</h1>
      <p style={{ fontSize: 14, lineHeight: 1.6, margin: '0 0 32px', maxWidth: 760 }}>
        A canvas engine for scientific charts, added in <a href={PR_URL} target="_blank" rel="noreferrer">#183</a> with 29 chart types.
      </p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, margin: '-20px 0 24px' }}>
        <input type="checkbox" checked={reference} onChange={(event) => setReference(event.target.checked)} /> Vega-Lite reference
      </label>
      <FlintBrings />
      <Brings />
      <TypeTable />
      <Limits />
    </section>
    </ReferenceOn.Provider>
  );
}

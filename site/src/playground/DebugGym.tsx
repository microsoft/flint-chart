import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { assembleECharts, assemblePlotly, assembleVegaLite, type ChartAssemblyInput } from 'flint-chart';
import { mountChart, type ChartUpdate } from 'flint-chart/interactive';
import { genEChartsSlopeTests, TEST_GENERATORS } from 'flint-chart/test-data';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { expressionInterpreter } from 'vega-interpreter';
import { EChartsView } from '../components/EChartsView';
import { ScaleToFit } from '../components/ScaleToFit';
import { FlintView } from '../components/FlintView';
import { testCaseToAssemblyInput, withHouse } from '../shared/test-case-utils';
import { siteTheme } from '../shared/theme';
import { BeforeAfter, GYM_WIDTH, GymEntry, GymGroup } from './GymEntry';
import { STYLE_GUIDE_THEMES } from './new-theme-test/themes';
import { ReleaseBlockers } from './ReleaseBlockers';
import { KeyScaleGym } from './KeyScaleGym';
import { FurnitureCalibrationGym } from './FurnitureCalibrationGym';
import { SideKeyGym } from './SideKeyGym';
import { useScrollToAt } from './useScrollToAt';
import { DfLayoutGym } from './DfLayoutGym';
import daylight from '../data/df-layout/daylight.json';
import cpi from '../data/d3-vs-flint/cpi.json';
import { APPS } from './d3-vs-flint/apps';
import { dfFlintInput, type DfFlintProps } from './d3-vs-flint/df-flint';

const rows = [
  ['惠普', 2025, 49933.56], ['惠普', 2026, 30973.54],
  ['华为', 2025, 25407.73], ['华为', 2026, 14659.13],
  ['佳能', 2025, 14717.72], ['佳能', 2026, 5770.24],
  ['奔图', 2025, 6094.31], ['奔图', 2026, 2518.72],
  ['盈佳', 2025, 68500.12], ['盈佳', 2026, 63500.45],
  ['爱普生', 2025, 13120.44], ['爱普生', 2026, 8920.16],
].map(([品牌, 年度, 毛利]) => ({ 品牌, 年度, 毛利 }));

function makeInput(typed: boolean): ChartAssemblyInput {
  return {
    data: { values: rows },
    semantic_types: typed
      ? { 品牌: 'Category', 年度: 'Year', 毛利: 'Currency' }
      : { 品牌: 'Category', 毛利: 'Currency' },
    chart_spec: {
      chartType: 'Grouped Bar Chart',
      encodings: {
        x: { field: '品牌' },
        y: { field: '毛利' },
        group: { field: '年度' },
      },
      baseSize: { width: 400, height: 260 },
    },
  };
}

function findFieldEncoding(node: unknown, field: string): Record<string, any> | null {
  if (!node || typeof node !== 'object') return null;
  const record = node as Record<string, any>;
  for (const channel of ['color', 'fill', 'stroke']) {
    if (record.encoding?.[channel]?.field === field) return record.encoding[channel];
  }
  for (const value of Object.values(record)) {
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findFieldEncoding(item, field);
        if (found) return found;
      }
    } else {
      const found = findFieldEncoding(value, field);
      if (found) return found;
    }
  }
  return null;
}

function compileCase(typed: boolean) {
  const input = makeInput(typed);
  try {
    // Compiled here only to read the color encoding's resolved type.
    const spec = assembleVegaLite(input) as any;
    const color = findFieldEncoding(spec, '年度');
    const resolvedType = color?.type ?? 'not found';
    const legendKind = resolvedType === 'quantitative' || resolvedType === 'temporal'
      ? 'continuous gradient'
      : 'categorical swatches';
    return { input, error: null as string | null, resolvedType, legendKind };
  } catch (error) {
    return {
      input,
      error: String((error as Error)?.message ?? error),
      resolvedType: 'error',
      legendKind: 'error',
    };
  }
}

const cardStyle: CSSProperties = {
  minWidth: 0,
  border: `1px solid ${siteTheme.border}`,
  borderRadius: siteTheme.radius,
  background: siteTheme.surface,
  padding: 12,
};

function CasePanel({ typed }: { typed: boolean }) {
  const result = useMemo(() => compileCase(typed), [typed]);
  return (
    <article style={cardStyle}>
      <header style={{ marginBottom: 6 }}>
        <h2 style={{ margin: '0 0 2px', fontSize: 15 }}>
          {typed ? 'Year semantic type supplied' : 'Year semantic type missing'}
        </h2>
        <code style={{ fontSize: 11, color: siteTheme.textMuted }}>
          {typed ? 'semantic_types: { 年度: "Year" }' : 'semantic_types: { /* 年度 omitted */ }'}
        </code>
      </header>
      {result.error ? (
        <pre style={{ color: '#b42318', whiteSpace: 'pre-wrap' }}>{result.error}</pre>
      ) : (
        <ScaleToFit height={320} minHeight={220} adaptiveHeight>
          <FlintView spec={result.input} />
        </ScaleToFit>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '3px 16px', marginTop: 6, fontSize: 12 }}>
        <span><span style={{ color: siteTheme.textMuted }}>Color type </span><code>{result.resolvedType}</code></span>
        <span><span style={{ color: siteTheme.textMuted }}>Legend </span>{result.legendKind}</span>
      </div>
    </article>
  );
}

const SLOPE_WIDTHS = [534, 800] as const;

function legendTitle(option: any): any {
  return (option.graphic ?? []).find(
    (item: any) => item?.type === 'text' && item?.style?.fontWeight === 'bold',
  );
}

function EChartsSlopeEntry() {
  const [hostWidth, setHostWidth] = useState<(typeof SLOPE_WIDTHS)[number]>(800);
  const cases = useMemo(() => genEChartsSlopeTests().map((testCase) => {
    const input = testCaseToAssemblyInput(testCase, { width: 420, height: 280 });
    const option = assembleECharts(input) as any;
    return { testCase, option };
  }), []);

  return (
    <GymEntry
      id="echarts-slope"
      title="ECharts slope: the key stays pinned to the right gutter on resize"
      status="check"
      date="2026-08-18"
      folded
      summary={<>Issue #98. Switch the host width: the legend keeps <code>right: 16</code> and its title, centred over it, stays
        measured from the right edge, whatever the width.</>}
    >
      <div role="group" aria-label="Slope chart host width" style={{ display: 'inline-flex', padding: 2, borderRadius: 7, background: siteTheme.hover, marginBottom: 8 }}>
        {SLOPE_WIDTHS.map((width) => (
          <button
            key={width}
            type="button"
            onClick={() => setHostWidth(width)}
            aria-pressed={hostWidth === width}
            style={{
              border: 0,
              borderRadius: 5,
              padding: '4px 9px',
              background: hostWidth === width ? siteTheme.surface : 'transparent',
              boxShadow: hostWidth === width ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
              color: siteTheme.text,
              font: 'inherit',
              fontSize: 11,
              cursor: 'pointer',
            }}
          >
            {width}px
          </button>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 10 }}>
        {cases.map(({ testCase, option }) => {
          const resized = { ...option, _width: hostWidth };
          const title = legendTitle(option);
          // The key holds the right gutter; its title is centred over it, also measured from the right.
          const anchored = option.legend?.right === 16
            && option.legend?.left == null
            && typeof title?.right === 'number'
            && title?.left == null;
          return (
            <article key={testCase.title} style={{ ...cardStyle, padding: 10 }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 13 }}>{testCase.title}</h3>
              <ScaleToFit height={250} minHeight={165} adaptiveHeight>
                <EChartsView option={resized} constrain={false} />
              </ScaleToFit>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 4, fontSize: 11 }}>
                <span style={{ color: siteTheme.textMuted }}>Host <code>{hostWidth}px</code></span>
                <span style={{ color: anchored ? '#16794b' : '#b42318' }}>
                  {anchored ? 'anchored right ✓' : 'anchor failed'}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </GymEntry>
  );
}

const SPENDING = [
  1.59, 1.64, 1.85, 1.78, 2.06, 2.27, 2.35, 2.44, 2.47, 2.55, 2.52, 2.73,
  2.71, 2.68, 2.85, 3.34, 3.10, 3.02, 3.08, 3.23, 3.32, 3.37, 3.19, 3.31,
  3.27, 3.27, 3.50, 3.80, 4.10, 4.55, 4.92, 5.37,
];

// Monthly prices from the d3-vs-flint CPI app, each as its change since its first month (%).
const FACET_NAMES = ['Eggs', 'Ground beef', 'Chicken', 'Electricity', 'Bread', 'Gas', 'Bananas', 'Tomatoes', 'Milk', 'Oranges', 'Gasoline'];
const FACET_ROWS = cpi.items.map((entry, index) => {
  const first = Number(entry.points[0][1]);
  return entry.points.map(([date, price]) => ({ item: FACET_NAMES[index], date: String(date), change: Math.round((Number(price) / first - 1) * 1000) / 10 }));
});

function FacetAxisCase({ panels, stringDates = false }: { panels: number; stringDates?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ passed: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const container = host.current;
    let cancelled = false;
    let view: View | undefined;
    const run = async () => {
      const input: ChartAssemblyInput = {
        data: { values: FACET_ROWS.slice(0, panels).flat() },
        semantic_types: { item: 'Category', date: 'Date', change: { semanticType: 'Percentage', unit: '%' } },
        field_display_names: { item: ' ', date: ' ', change: ' ' },
        chart_spec: {
          chartType: 'Line Chart', encodings: { x: 'date', y: 'change', column: 'item' },
          baseSize: { width: 932, height: 553 }, canvasSize: { width: 932, height: 553 },
          chartProperties: { facetColumns: 4, showPoints: false },
        },
        theme_spec: { extends: 'nyt', type: { axisLabel: { size: 12 } }, legend: { show: 'never' } },
      };
      const compiled = compile(assembleVegaLite(input)).spec as Record<string, any>;
      if (stringDates) {
        const visit = (group: Record<string, any>): void => {
          for (const axis of group.axes ?? []) {
            const text = axis.encode?.labels?.update?.text;
            if (axis.scale === 'x' && typeof text?.signal === 'string') {
              text.signal = text.signal.replaceAll('datum.value', 'utcFormat(datum.value, "%Y-%m-%dT%H:%M:%S.%LZ")');
            }
          }
          for (const child of group.marks ?? []) if (child.type === 'group') visit(child);
        };
        visit(compiled);
      }
      view = new View(parse(compiled, undefined, { ast: true }), {
        renderer: 'svg', container, expr: expressionInterpreter,
      });
      await view.runAsync();
      if (cancelled) return;
      const labels = Array.from(container.querySelectorAll('.role-column-footer > g'),
        footer => Array.from(footer.querySelectorAll('.role-axis-label text'), text => text.textContent).filter(Boolean));
      const populated = panels % 4 || 4;
      const passed = labels.length === 4 && labels.slice(0, populated).every(row => row[0] === '2005' && row.at(-1) === '2025')
        && labels.slice(populated).every(row => row.length === 0);
      setResult({ passed, text: passed
        ? `Pass: 2005 and 2025 on all ${populated} bottom panels; no labels in empty slots`
        : `Fail: bottom-panel labels ${labels.map(row => row.join(' / ') || '(empty)').join('; ')}` });
    };
    void run().catch(error => {
      if (!cancelled) setResult({ passed: false, text: `Fail: ${String(error)}` });
    });
    return () => {
      cancelled = true;
      view?.finalize();
      container.replaceChildren();
    };
  }, [panels, stringDates]);

  return (
    <article style={cardStyle} data-case={`facet-axis-${panels}-${stringDates ? 'strings' : 'dates'}`}>
      <h3 style={{ margin: '0 0 4px', fontSize: 14 }}>{panels} panels · {stringDates ? 'serialized date labels' : 'native dates'}</h3>
      <ScaleToFit height={560} minHeight={320} adaptiveHeight><div ref={host} /></ScaleToFit>
      <div role="status" style={{ fontSize: 12, color: result ? (result.passed ? '#16794b' : '#b42318') : siteTheme.textMuted }}>
        {result?.text ?? 'Checking facet labels...'}
      </div>
    </article>
  );
}

function FacetAxisEntry() {
  return (
    <GymEntry
      id="facet-axis-labels"
      title="Small-multiple date axes keep their start and end years"
      status="fixed"
      date="2026-11-27"
      summary={<>Real monthly prices of 11 grocery and energy items, 2005–2025, as the change since the first month. Each bottom
        panel shows 2005 and 2025 inside its own width, and the unused slot of an 11-panel grid has no year label (8 panels
        fill the grid). The check reads the drawn labels.</>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        <FacetAxisCase panels={11} />
        <FacetAxisCase panels={11} stringDates />
        <FacetAxisCase panels={8} />
      </div>
    </GymEntry>
  );
}

function spendingInput(chartType = 'Line Chart'): ChartAssemblyInput {
  return {
    data: { values: SPENDING.map((Spending, index) => ({
      Month: `${2024 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`,
      Spending,
    })) },
    semantic_types: { Month: 'YearMonth', Spending: 'Quantity' },
    field_display_names: { Spending: 'Spending ($ billions)' },
    chart_spec: {
      chartType,
      title: 'Data center construction spending has more than tripled since 2024',
      subtitle: 'United States, monthly construction spending on data centers, 2024 to 2026, billions of dollars',
      encodings: { x: 'Month', y: 'Spending' },
      baseSize: { width: 430, height: 270 },
    },
  };
}

function TemporalAxisCase() {
  const host = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ passed: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const container = host.current;
    let cancelled = false;
    let surface: ReturnType<typeof mountChart> | undefined;
    let reference: View | undefined;
    const run = async () => {
      const input = spendingInput();
      reference = new View(parse(compile(assembleVegaLite(input) as any).spec), { renderer: 'none' });
      await reference.runAsync();
      if (cancelled) return;
      const expected: string[] = [];
      const labelKey = (item: any): string | null => item?.datum?.value instanceof Date
        && item.text && item.opacity !== 0
        ? `${Number(item.datum.value)}:${item.text}` : null;
      const visit = (node: any): void => {
        if (node?.role === 'axis-label') {
          for (const item of node.items ?? []) {
            const key = labelKey(item);
            if (key) expected.push(key);
          }
        }
        for (const item of node?.items ?? []) visit(item);
      };
      visit((reference.scenegraph() as any).root);
      reference.finalize();
      reference = undefined;
      surface = mountChart(container, input, {
        backend: 'vegalite', renderer: 'svg', expressionInterpreter,
      });
      await surface.ready;
      if (cancelled) return;
      const actual = Array.from(container.querySelectorAll('.role-axis-label text'),
        node => labelKey((node as any).__data__)).filter((key): key is string => key !== null);
      const passed = expected.length > 0 && JSON.stringify(actual) === JSON.stringify(expected);
      setResult({ passed, text: passed
        ? `Pass: ${actual.length} time labels match static Vega`
        : `Fail: ${actual.length} interactive / ${expected.length} static time labels` });
    };
    void run().catch(error => {
      if (!cancelled) setResult({ passed: false, text: `Fail: ${String(error)}` });
    });
    return () => {
      cancelled = true;
      reference?.finalize();
      surface?.destroy();
      container.replaceChildren();
    };
  }, []);

  return (
    <article style={{ ...cardStyle, maxWidth: 510 }} data-case="temporal-axis-interpreter">
      <ScaleToFit height={360} minHeight={220} adaptiveHeight>
        <div ref={host} />
      </ScaleToFit>
      <div role="status" style={{ marginTop: 6, fontSize: 12, color: result ? (result.passed ? '#16794b' : '#b42318') : siteTheme.textMuted }}>
        {result?.text ?? 'Checking time labels...'}
      </div>
    </article>
  );
}

function TemporalAxisEntry() {
  return (
    <GymEntry
      id="temporal-axis"
      title="Interactive time labels match static Vega"
      status="check"
      date="2026-10-05"
      folded
      summary={<>The interactive mount evaluates Vega expressions with the interpreter (no <code>eval</code>). Its time-axis
        labels must match a static Vega render of the same chart, label for label.</>}
    >
      <TemporalAxisCase />
    </GymEntry>
  );
}

const TARGET_MONTH = Date.UTC(2025, 5, 1);

const KEY_VALUE_CASES = [
  { id: 'source-text', label: 'Source text', code: "key: { Month: '2025-06' }", month: '2025-06' },
  { id: 'local-time', label: 'Local time', code: 'key: { Month: new Date(2025, 5, 1) }', month: new Date(2025, 5, 1) },
  { id: 'utc-ms', label: 'UTC milliseconds', code: 'key: { Month: Date.UTC(2025, 5, 1) }', month: TARGET_MONTH },
] as const;

type KeyValueCase = (typeof KEY_VALUE_CASES)[number];

function describeKey(value: unknown): string {
  if (value instanceof Date) return `${value.getTime()} (${value.toISOString().slice(0, 16).replace('T', ' ')} UTC)`;
  if (typeof value === 'number') return `${value} (${new Date(value).toISOString().slice(0, 16).replace('T', ' ')} UTC)`;
  return JSON.stringify(value);
}

function TemporalKeyCase({ keyCase }: { keyCase: KeyValueCase }) {
  const host = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ passed: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!host.current) return;
    const container = host.current;
    let cancelled = false;
    let surface: ReturnType<typeof mountChart> | undefined;
    const update: ChartUpdate = {
      id: 'june',
      ops: [{
        op: 'set-style',
        targets: [{ select: { key: { Month: keyCase.month } } }],
        value: { state: 'emphasized' },
      }],
    };
    const run = async () => {
      surface = mountChart(container, spendingInput('Bar Chart'), {
        backend: 'vegalite', renderer: 'svg', expressionInterpreter,
      });
      await surface.ready;
      if (cancelled) return;
      const [outcome] = await surface.setUpdates([update]);
      if (cancelled) return;
      const selected = surface.getState()?.selected ?? [];
      const hit = selected.find((element) => toMs(element.value.Month) === TARGET_MONTH);
      const passed = outcome?.status === 'applied' && hit !== undefined;
      setResult({ passed, text: passed
        ? `Pass: ${outcome.resolvedTargets} target resolved, selected Month = ${describeKey(hit.value.Month)}`
        : `Fail: ${outcome?.status ?? 'no result'}, ${outcome?.unresolvedTargets.length ?? 1} target matched nothing, `
          + `rows hold ${describeKey(TARGET_MONTH)}` });
    };
    void run().catch(error => {
      if (!cancelled) setResult({ passed: false, text: `Fail: ${String(error)}` });
    });
    return () => {
      cancelled = true;
      surface?.destroy();
      container.replaceChildren();
    };
  }, [keyCase]);

  return (
    <article style={{ ...cardStyle, padding: 10 }} data-case={`temporal-key-${keyCase.id}`}>
      <h3 style={{ margin: '0 0 2px', fontSize: 13 }}>{keyCase.label}</h3>
      <code style={{ display: 'block', fontSize: 11, color: siteTheme.textMuted, marginBottom: 4 }}>{keyCase.code}</code>
      <ScaleToFit height={300} minHeight={200} adaptiveHeight>
        <div ref={host} />
      </ScaleToFit>
      <div role="status" style={{ marginTop: 6, fontSize: 12, color: result ? (result.passed ? '#16794b' : '#b42318') : siteTheme.textMuted }}>
        {result?.text ?? 'Applying update...'}
      </div>
    </article>
  );
}

function toMs(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  if (typeof value === 'string') return Date.parse(value);
  return Number.NaN;
}

function TemporalValueEntry() {
  return (
    <GymEntry
      id="temporal-values"
      title="Update keys on a date field match UTC milliseconds"
      status="check"
      date="2026-10-07"
      folded
      summary={<>The same <code>set-style</code> emphasis on June 2025, keyed on <code>Month</code> three ways: source text, a
        local-time <code>Date</code> and UTC milliseconds. Each must resolve to the June row.</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 10 }}>
        {KEY_VALUE_CASES.map((keyCase) => (
          <TemporalKeyCase key={keyCase.id} keyCase={keyCase} />
        ))}
      </div>
    </GymEntry>
  );
}

const PICKING_CASES = [
  { id: 'scatter', generator: 'Scatter Plot', title: 'Palmer Penguins — flipper length vs body mass', mark: 'symbol',
    interactions: [{ type: 'click-highlight' }, { type: 'legend-toggle' }] },
  { id: 'faceted-line', generator: 'Omni: Line', title: undefined, mark: 'line',
    interactions: [{ type: 'hover-group-focus', options: { groupBy: 'gameType' } }] },
] as const;
const PICKING_THEMES = [undefined, 'economist'] as const;

/** Two rendering frames (layout observers have run), or half a second where frames don't come (a hidden tab). */
function settledFrames(): Promise<void> {
  return Promise.race([
    new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))),
    new Promise<void>((resolve) => setTimeout(resolve, 500)),
  ]);
}

/** Resolves once most of `element` is in the window. */
function onScreen(element: Element): Promise<void> {
  return new Promise((resolve) => {
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.intersectionRatio >= 0.9)) {
        observer.disconnect();
        resolve();
      }
    }, { threshold: [0.9] });
    observer.observe(element);
  });
}

function pickingInput(caseId: string, themeId: string | undefined): ChartAssemblyInput {
  const pick = PICKING_CASES.find((item) => item.id === caseId)!;
  const cases = TEST_GENERATORS[pick.generator]();
  const testCase = (pick.title ? cases.find((item) => item.title === pick.title) : cases[0])!;
  const base = withHouse(testCaseToAssemblyInput(testCase, { width: 460, height: 320 }), themeId);
  return { ...base, interaction_spec: { interactions: pick.interactions } } as unknown as ChartAssemblyInput;
}

/** What the reader's pointer lands on over a data mark: the mark itself, or something drawn above it. */
function PickingCase({ caseId, themeId }: { caseId: string; themeId: string | undefined }) {
  const host = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ passed: boolean; text: string } | null>(null);
  const mark = PICKING_CASES.find((item) => item.id === caseId)!.mark;

  useEffect(() => {
    if (!host.current) return;
    const container = host.current;
    let cancelled = false;
    let surface: ReturnType<typeof mountChart> | undefined;
    const run = async () => {
      surface = mountChart(container, pickingInput(caseId, themeId), {
        backend: 'vegalite', renderer: 'svg', expressionInterpreter,
      });
      await surface.ready;
      if (cancelled) return;
      const target = container.querySelector<SVGPathElement>(`.mark-${mark}.role-mark path`);
      if (!target) {
        setResult({ passed: false, text: `Fail: no .mark-${mark} element rendered` });
        return;
      }
      const card = container.closest('article');
      // elementFromPoint only sees the viewport: the probe waits for the reader to bring the card on
      // screen rather than scrolling the page to it.
      if (card) {
        await onScreen(card);
        if (cancelled) return;
      }
      const probePoint = () => {
        const at = target.getPointAtLength(mark === 'line' ? target.getTotalLength() / 2 : 0);
        const box = target.getBoundingClientRect();
        const matrix = target.getScreenCTM()!;
        const point = mark === 'line'
          ? { x: matrix.a * at.x + matrix.c * at.y + matrix.e, y: matrix.b * at.x + matrix.d * at.y + matrix.f }
          : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
        const clip = container.closest('[style*="overflow: hidden"]')?.getBoundingClientRect();
        const inside = (!clip || (point.x >= clip.left && point.x <= clip.right && point.y >= clip.top && point.y <= clip.bottom))
          && point.x >= 0 && point.y >= 0 && point.x <= window.innerWidth && point.y <= window.innerHeight;
        return { point, inside };
      };
      // ScaleToFit shrinks the chart a few frames after it renders; until then it spills over the
      // neighbouring cards and the probe would land on their marks. Wait for it to fit.
      let probe = probePoint();
      for (let attempt = 0; !probe.inside && attempt < 30; attempt += 1) {
        await settledFrames();
        await new Promise((resolve) => setTimeout(resolve, 100));
        if (cancelled) return;
        probe = probePoint();
      }
      if (!probe.inside) {
        setResult({ passed: false, text: `Info: the ${mark} probed stays outside the card's visible box or the window (scrolled away, or the tab is hidden?)` });
        return;
      }
      const { point } = probe;
      const top = document.elementFromPoint(point.x, point.y);
      const owner = top?.closest('g[class*="mark-"]');
      const elsewhere = top && card && !card.contains(top) ? ' (another card)' : '';
      const label = (owner?.getAttribute('class') ?? top?.tagName ?? 'nothing') + elsewhere;
      const passed = top === target || !!owner?.contains(target);
      setResult({ passed, text: passed
        ? `Pass: the pointer reaches the ${mark} mark`
        : `Fail: the pointer lands on "${label}" above the ${mark}` });
    };
    void run().catch(error => {
      if (!cancelled) setResult({ passed: false, text: `Fail: ${String(error)}` });
    });
    return () => {
      cancelled = true;
      surface?.destroy();
      container.replaceChildren();
    };
  }, [caseId, themeId, mark]);

  return (
    <article style={{ ...cardStyle, padding: 10 }} data-case={`picking-${caseId}-${themeId ?? 'plain'}`}>
      <h3 style={{ margin: '0 0 4px', fontSize: 13 }}>{caseId} · {themeId ?? 'no theme'}</h3>
      <ScaleToFit height={300} minHeight={200} adaptiveHeight>
        <div ref={host} />
      </ScaleToFit>
      <div role="status" style={{ marginTop: 6, fontSize: 12, color: result ? (result.passed ? '#16794b' : '#b42318') : siteTheme.textMuted }}>
        {result?.text ?? 'Probes the pointer target once this card is on screen…'}
      </div>
    </article>
  );
}

// The same drag, as fractions of the chart box, on every renderer.
const SELECT_DRAG = { from: { x: 0.3, y: 0.35 }, to: { x: 0.55, y: 0.65 } };

function selectInput(themeId: string | undefined): ChartAssemblyInput {
  const testCase = TEST_GENERATORS['Scatter Plot']()
    .find((item) => item.title === 'Palmer Penguins — flipper length vs body mass')!;
  const base = withHouse(testCaseToAssemblyInput(testCase, { width: 360, height: 280 }), themeId);
  return { ...base, interaction_spec: { interactions: [{ type: 'select' }] } } as ChartAssemblyInput;
}

async function dragSelect(container: HTMLElement, themeId: string | undefined, renderer: 'svg' | 'canvas') {
  const surface = mountChart(container, selectInput(themeId), { backend: 'vegalite', renderer, expressionInterpreter });
  await surface.ready;
  // The renderer's own element; overlays add other SVGs to the mount.
  const target = container.querySelector(renderer === 'svg' ? 'svg.marks' : 'canvas.marks') as Element;
  const box = target.getBoundingClientRect();
  const at = (point: { x: number; y: number }) => ({
    clientX: box.left + box.width * point.x, clientY: box.top + box.height * point.y,
    bubbles: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: 1,
  });
  target.dispatchEvent(new PointerEvent('pointerdown', at(SELECT_DRAG.from)));
  for (let step = 1; step <= 4; step += 1) {
    const t = step / 4;
    target.dispatchEvent(new PointerEvent('pointermove', at({
      x: SELECT_DRAG.from.x + (SELECT_DRAG.to.x - SELECT_DRAG.from.x) * t,
      y: SELECT_DRAG.from.y + (SELECT_DRAG.to.y - SELECT_DRAG.from.y) * t,
    })));
  }
  target.dispatchEvent(new PointerEvent('pointerup', { ...at(SELECT_DRAG.to), buttons: 0 }));
  await new Promise((resolve) => setTimeout(resolve, 300));
  const keys = (surface.getState()?.selected ?? [])
    .map((element) => `${element.value['Flipper length (mm)']}|${element.value['Body mass (g)']}`);
  return { surface, keys: new Set(keys) };
}

/** A drag selects by where the reader drew it; canvas must select what SVG (measured from its CTM) selects. */
function SelectAlignmentCase({ themeId }: { themeId: string | undefined }) {
  const svgHost = useRef<HTMLDivElement>(null);
  const canvasHost = useRef<HTMLDivElement>(null);
  const [result, setResult] = useState<{ passed: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!svgHost.current || !canvasHost.current) return;
    const hosts = [svgHost.current, canvasHost.current];
    let cancelled = false;
    const surfaces: { destroy(): void }[] = [];
    const run = async () => {
      const svg = await dragSelect(hosts[0], themeId, 'svg');
      surfaces.push(svg.surface);
      const canvas = await dragSelect(hosts[1], themeId, 'canvas');
      surfaces.push(canvas.surface);
      if (cancelled) return;
      const shared = [...svg.keys].filter((key) => canvas.keys.has(key)).length;
      const passed = svg.keys.size > 0 && shared === svg.keys.size && shared === canvas.keys.size;
      setResult({ passed, text: passed
        ? `Pass: both renderers select the same ${shared} points`
        : `Fail: SVG selects ${svg.keys.size}, canvas ${canvas.keys.size}, ${shared} in common` });
    };
    void run().catch(error => {
      if (!cancelled) setResult({ passed: false, text: `Fail: ${String(error)}` });
    });
    return () => {
      cancelled = true;
      for (const surface of surfaces) surface.destroy();
      for (const host of hosts) host.replaceChildren();
    };
  }, [themeId]);

  return (
    <article style={{ ...cardStyle, padding: 10 }} data-case={`select-alignment-${themeId ?? 'plain'}`}>
      <h3 style={{ margin: '0 0 4px', fontSize: 13 }}>select · {themeId ?? 'no theme'} · SVG | canvas</h3>
      <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
        <div ref={svgHost} />
        <div ref={canvasHost} />
      </div>
      <div role="status" style={{ marginTop: 6, fontSize: 12, color: result ? (result.passed ? '#16794b' : '#b42318') : siteTheme.textMuted }}>
        {result?.text ?? 'Dragging...'}
      </div>
    </article>
  );
}

function SelectAlignmentEntry() {
  return (
    <GymEntry
      id="select-alignment"
      title="A region drag selects the same points on SVG and canvas"
      status="check"
      date="2026-10-09"
      folded
      summary={<>Under the Economist theme the canvas renderer selected points offset from the drawn rectangle. Each card
        drags the same box across an SVG and a canvas mount and compares what each selects.</>}
    >
      <div style={{ display: 'grid', gap: 10 }}>
        {PICKING_THEMES.map((themeId) => <SelectAlignmentCase key={themeId ?? 'plain'} themeId={themeId} />)}
      </div>
    </GymEntry>
  );
}

function ThemePickingEntry() {
  return (
    <GymEntry
      id="theme-picking"
      title="Hover and click reach the data marks under a theme"
      status="check"
      date="2026-10-09"
      folded
      summary={<>Hover and click stopped responding under the Economist theme. Each card mounts the same interactive chart
        with and without the theme and reports what sits under a data mark, once the card is on screen.</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 10 }}>
        {PICKING_CASES.flatMap((item) => PICKING_THEMES.map((themeId) => (
          <PickingCase key={`${item.id}-${themeId ?? 'plain'}`} caseId={item.id} themeId={themeId} />
        )))}
      </div>
    </GymEntry>
  );
}

// ---------------------------------------------------------------- 1.0.1 fixes
const LAB_ROWS = [
  { date: '2025-01-01', value: 4 }, { date: '2025-03-01', value: 7 }, { date: '2025-05-01', value: 3 },
  { date: '2025-07-01', value: 8 }, { date: '2025-09-01', value: 5 }, { date: '2025-11-01', value: 6 },
];
const CURVE_THEMES = [undefined, 'cartoon', 'de-stijl'] as const;
const CURVES = [undefined, 'linear', 'monotone', 'step-after'] as const;
/** What Plotly should draw: the chart's curve when it asks for one, else the theme's. */
const EXPECTED_SHAPE: Record<string, string> = { linear: 'linear', monotone: 'spline', 'step-after': 'hv' };
const THEME_SHAPE: Record<string, string> = { cartoon: 'spline', 'de-stijl': 'hv|vh|hvh', plain: 'linear' };

function curveInput(curve: string | undefined, theme: string | undefined): ChartAssemblyInput {
  return {
    data: { values: LAB_ROWS },
    semantic_types: { date: 'DateTime', value: 'Quantity' },
    chart_spec: {
      chartType: 'Line Chart',
      encodings: { x: 'date', y: 'value' },
      baseSize: { width: 240, height: 140 },
      ...(curve ? { chartProperties: { interpolate: curve } } : {}),
    },
    ...(theme ? { theme_spec: theme } : {}),
  } as ChartAssemblyInput;
}

function CurveCase({ curve, theme }: { curve: string | undefined; theme: string | undefined }) {
  const input = useMemo(() => curveInput(curve, theme), [curve, theme]);
  const shape = useMemo(() => String((assemblePlotly(input) as any).data?.[0]?.line?.shape ?? 'linear'), [input]);
  const expected = curve ? EXPECTED_SHAPE[curve] : THEME_SHAPE[theme ?? 'plain'];
  const passed = new RegExp(`^(${expected})$`).test(shape);
  return (
    <div style={{ border: `1px solid ${passed ? '#cfe3d4' : '#f0c8c8'}`, borderRadius: 6, padding: 8, background: '#fff' }}>
      <div style={{ fontSize: 11, marginBottom: 4 }}>
        <strong>{theme ?? 'no theme'}</strong> · interpolate: <code>{curve ?? '(unset)'}</code>
      </div>
      <ScaleToFit height={150} minHeight={110} adaptiveHeight padding={0}>
        <FlintView spec={input} backend="plotly" renderer="svg" compact />
      </ScaleToFit>
      <div style={{ fontSize: 11, marginTop: 4, color: passed ? '#1a7f37' : '#b42318' }}>
        line.shape <code>{shape}</code> {passed ? '✓' : `✗ expected ${expected}`}
      </div>
    </div>
  );
}

function PlotlyCurveEntry() {
  return (
    <GymEntry
      id="plotly-curve"
      title="Plotly keeps the chart’s own curve under a theme"
      status="fixed"
      date="2026-10-21"
      folded
      summary={<>Issue #149. Cartoon (<code>monotone</code>) and De Stijl (<code>step</code>) used to bend an explicit{' '}
        <code>interpolate: &quot;linear&quot;</code>. Now the chart&apos;s choice wins; the theme&apos;s curve applies only in the
        first column, where the chart asks for none. Rows: theme; columns: the chart&apos;s interpolate.</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8 }}>
        {CURVE_THEMES.flatMap((theme) => CURVES.map((curve) => (
          <CurveCase key={`${theme ?? 'plain'}-${curve ?? 'unset'}`} curve={curve} theme={theme} />
        )))}
      </div>
    </GymEntry>
  );
}

/** A drawn chart's own size in px, unaffected by the card scaling it to fit. */
function ownSize(svg: SVGSVGElement): { width: number; height: number } | null {
  const width = Number(svg.getAttribute('width'));
  const height = Number(svg.getAttribute('height'));
  return width && height ? { width: Math.round(width), height: Math.round(height) } : null;
}

/** A chart drawn at its own size in its dashed canvas box, the two scaled together to fit the column. */
function InBox({ box, children, hostRef }: { box: { width: number; height: number }; children: ReactNode; hostRef?: RefObject<HTMLDivElement> }) {
  return (
    <ScaleToFit height={box.height * 1.6} adaptiveHeight padding={0}>
      <div style={{ position: 'relative', width: 'max-content', minWidth: box.width, minHeight: box.height }}>
        <div ref={hostRef} style={{ position: 'relative', zIndex: 1 }}>{children}</div>
        <div style={{ position: 'absolute', left: 0, top: 0, width: box.width, height: box.height, outline: '2px dashed #d93f0b', pointerEvents: 'none', zIndex: 2 }} />
      </div>
    </ScaleToFit>
  );
}

// ---------------------------------------------------------------- canvas box
const NETFLIX_TITLES = [
  ['Back in Action', 164.7, 'Movies'], ['Adolescence: Limited Series', 144.8, 'Shows'],
  ['Squid Game: Season 2 // 오징어 게임: 시즌 2', 117.3, 'Shows'], ['STRAW', 102.9, 'Movies'],
  ['The Life List', 95.5, 'Movies'], ['Exterritorial', 87.5, 'Movies'], ['Havoc', 86.9, 'Movies'],
  ['Squid Game: Season 3 // 오징어 게임: 시즌 3', 71.5, 'Shows'], ['Zero Day: Limited Series', 61.3, 'Shows'],
  ['Missing You: Limited Series', 58, 'Shows'],
].map(([title, views, format]) => ({ title, views: (views as number) * 1e6, format }));
const BOX_THEMES = [undefined, 'datawrapper', 'nyt', 'economist', 'bbc'] as const;
const BOX_STRETCHES = [1.5, 2] as const;

function boxInput(theme: string | undefined, stretch: number): ChartAssemblyInput {
  return {
    data: { values: NETFLIX_TITLES },
    semantic_types: { title: 'Name', views: 'Count', format: 'Category' },
    chart_spec: {
      chartType: 'Bar Chart',
      encodings: {
        x: { field: 'views', type: 'quantitative' },
        y: { field: 'title', type: 'nominal', sortOrder: 'descending', sortBy: 'x' },
        color: { field: 'format' },
      },
      title: 'Most-viewed movies and show seasons, January–June 2025',
      subtitle: 'Top five per format; views are runtime-normalized viewing equivalents',
      baseSize: { width: 400, height: 300 },
      canvasSize: { width: 400 * stretch, height: 300 * stretch },
    },
    options: { maxStretch: stretch },
    ...(theme ? { theme_spec: theme } : {}),
  } as ChartAssemblyInput;
}

function BoxCase({ theme, stretch }: { theme: string | undefined; stretch: number }) {
  const input = useMemo(() => boxInput(theme, stretch), [theme, stretch]);
  const fit = useMemo(() => ((assembleVegaLite(input) as any)._theme?.report ?? []).find((note: any) => note.code === 'canvas-fit') ?? null, [input]);
  const box = { width: 400 * stretch, height: 300 * stretch };
  const host = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    // The chart mounts its SVG a few frames after this card renders.
    const timer = setInterval(() => {
      const svg = host.current?.querySelector('svg');
      if (!svg) return;
      const rect = ownSize(svg);
      if (!rect) return;
      setDrawn((now) => (now && now.width === rect.width && now.height === rect.height ? now : rect));
    }, 250);
    return () => clearInterval(timer);
  }, [input]);
  // Judged as the canvas fit does: the host scales a drawing into its box, legibly down to 70%.
  const scale = drawn ? Math.min(1, box.width / drawn.width, box.height / drawn.height) : undefined;
  const verdict = scale === undefined ? undefined : scale >= 0.97 ? 'inside' : scale >= 0.7 ? 'scaled' : 'illegible';
  const ink = { inside: '#1a7f37', scaled: '#9a6700', illegible: '#b42318' } as const;
  return (
    <div style={{ border: `1px solid ${verdict === 'illegible' ? '#f0c8c8' : verdict === 'scaled' ? '#ead9a8' : '#cfe3d4'}`, borderRadius: 6, padding: 8, background: '#fff' }}>
      <div style={{ fontSize: 11, marginBottom: 6 }}>
        <strong>{theme ?? 'no theme'}</strong> · box {box.width} × {box.height} · drawn{' '}
        <code>{drawn ? `${drawn.width} × ${drawn.height}` : '…'}</code>{' '}
        {verdict ? <span style={{ color: ink[verdict] }}>{verdict === 'inside' ? '✓ inside' : verdict === 'scaled' ? `host scales to ${Math.round(scale! * 100)}%` : `✗ ${Math.round(scale! * 100)}%, past legibility`}</span> : null}
        {fit ? <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>fit: {fit.message.replace(/^.*— laid out with /, '')}</div> : null}
      </div>
      {/* Drawn at its own size: the dashed frame is the canvas the host asked for. */}
      <InBox box={box} hostRef={host}>
        <FlintView spec={input} renderer="svg" compact />
      </InBox>
    </div>
  );
}

function CanvasBoxEntry() {
  return (
    <GymEntry
      id="canvas-box"
      title="Long row names stay inside the canvas box in every house"
      status="check"
      date="2026-10-24"
      folded
      summary={<>Ten long titles at base 400 × 300. Rows: the stretch the host allows (the dashed frame); columns: the house.
        Charts are drawn at their own size; the verdict is the canvas fit&apos;s: inside the box, or legible when the host
        scales it down (70% or more).</>}
    >
      {BOX_STRETCHES.map((stretch) => (
        <div key={stretch} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 10, marginBottom: 10, alignItems: 'start' }}>
          {BOX_THEMES.map((theme) => <BoxCase key={`${stretch}-${theme ?? 'plain'}`} theme={theme} stretch={stretch} />)}
        </div>
      ))}
    </GymEntry>
  );
}

// ---------------------------------------------------------------- stacked key
const AREAS = ['Applications', 'Computer Vision', 'Data-centric AI', 'Deep Learning', 'General Machine Learning', 'Optimization',
  'Probabilistic Methods', 'Reinforcement Learning', 'Social Aspects', 'Theory', 'Unspecified'];
const AREA_PAPERS: Array<[string, number, number[]]> = [
  ['Company author', 3265, [642, 698, 133, 414, 196, 139, 39, 245, 282, 105, 372]],
  ['No identified company author', 5832, [1132, 953, 129, 815, 476, 361, 177, 371, 584, 464, 370]],
];
const AREA_COLORS: Record<string, string> = {
  Unspecified: '#d0d0d0', Applications: '#18a1cd', 'Computer Vision': '#c71e1d', 'Deep Learning': '#fa8c00',
  'Social Aspects': '#09bb9f', 'Data-centric AI': '#15607a', 'General Machine Learning': '#00dca6',
  'Probabilistic Methods': '#ffca76', Optimization: '#009076', 'Reinforcement Learning': '#1d81a2', Theory: '#ffe59c',
};
const STACK_KEY_CASES = [
  { id: 'auto', label: 'As asked: 11 areas, the key placed by Flint', areas: AREAS.length, keyTop: false },
  { id: 'top', label: 'The key pinned above by the author', areas: AREAS.length, keyTop: true },
  { id: 'few', label: 'Three areas: the key fits one row above', areas: 3, keyTop: false },
] as const;

function stackKeyInput(areas: number, keyTop: boolean): ChartAssemblyInput {
  const kept = AREAS.slice(0, areas);
  return {
    data: {
      values: AREA_PAPERS.flatMap(([status, total, papers]) => kept.map((area) => ({
        research_area: area, share: papers[AREAS.indexOf(area)] / total, group_label: `${status} (n=${total})`,
      }))),
    },
    semantic_types: { research_area: 'Category', share: { semanticType: 'Percentage', intrinsicDomain: [0, 1] } },
    chart_spec: {
      chartType: 'Stacked Bar Chart',
      encodings: {
        x: { field: 'share' },
        y: { field: 'group_label' },
        color: { field: 'research_area', colors: AREA_COLORS, ...(keyTop ? { legend: { orient: 'top' } } : {}) },
      },
      title: 'Research-area mix by company-author participation',
      subtitle: 'Identified company affiliations, not company-led research. Source: neurips.cc; ROR; OpenAlex; AI affiliation parsing',
      baseSize: { width: 400, height: 300 },
      canvasSize: { width: 600, height: 450 },
    },
    options: { addTooltips: true, maxStretch: 1.5 },
    theme_spec: 'datawrapper',
  } as ChartAssemblyInput;
}

function StackKeyCase({ item }: { item: (typeof STACK_KEY_CASES)[number] }) {
  const input = useMemo(() => stackKeyInput(item.areas, item.keyTop), [item]);
  const read = useMemo(() => {
    const spec = assembleVegaLite(input) as any;
    const bar = (spec.layer ?? []).find((unit: any) => unit.mark?.type === 'bar');
    const notes = (spec._theme?.report ?? []).filter((note: any) => /row-names|canvas|value-labels-hidden/.test(note.code));
    return { step: spec.height?.step, bar: bar?.mark?.height, key: bar?.encoding?.color?.legend?.orient ?? 'top', notes };
  }, [input]);
  return (
    <div style={{ border: `1px solid ${siteTheme.border}`, borderRadius: 6, padding: 8, background: '#fff' }}>
      <div style={{ fontSize: 11, marginBottom: 6 }}>
        <strong>{item.label}</strong>
        <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>
          key <code>{read.key}</code> · band <code>{read.step ?? '—'}px</code> · bar <code>{read.bar ?? '—'}px</code>
        </div>
        {read.notes.map((note: any) => (
          <div key={note.code} style={{ color: siteTheme.textMuted, marginTop: 2 }}><code>{note.code}</code> {note.message}</div>
        ))}
      </div>
      {/* Drawn at its own size: the dashed frame is the 600 × 450 canvas the host asked for. */}
      <InBox box={{ width: 600, height: 450 }}>
        <FlintView spec={input} renderer="svg" compact />
      </InBox>
    </div>
  );
}

function StackedKeyEntry() {
  return (
    <GymEntry
      id="stacked-key"
      title="A key of eleven names stands in rows above the bars"
      status="fixed"
      date="2026-11-27"
      summary={<>Two 100% bars of eleven research areas (Datawrapper, 600 × 450, the dashed frame). Beside the plot the key
        outgrew the canvas and shrank the drawing; it now stands in rows above, each row as tall as its longest name. Still
        open: the canvas fit counts a tall header against the chart.</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 10, alignItems: 'start' }}>
        {STACK_KEY_CASES.map((item) => <StackKeyCase key={item.id} item={item} />)}
      </div>
    </GymEntry>
  );
}

/** Mirrors RESULT_COPY_LIMIT and fitsInResult in packages/flint-mcp/src/board.ts (which needs Node). */
const RESULT_COPY_LIMIT = 4096;
type CardCase = { id: string; label: string; rows: Record<string, unknown>[]; fromFile?: boolean };
const CARD_CASES: CardCase[] = [
  { id: 'small', label: 'Small chart, rows passed inline', rows: SPENDING_SAMPLE() },
  { id: 'large', label: '200 rows passed inline', rows: Array.from({ length: 200 }, (_, i) => ({ month: `M${i}`, value: (i * 37) % 101 })) },
  { id: 'file', label: 'Small chart, rows read from a local data.url file', rows: SPENDING_SAMPLE(), fromFile: true },
];
function SPENDING_SAMPLE() {
  return [{ month: 'Jan', value: 12 }, { month: 'Feb', value: 18 }, { month: 'Mar', value: 9 }, { month: 'Apr', value: 15 }];
}

function CardCaseView({ item }: { item: CardCase }) {
  const board = useMemo(() => ({
    id: `chart-${item.id}`, kind: 'chart',
    charts: [{
      id: 'chart',
      input: {
        data: { values: item.rows },
        semantic_types: { month: 'Category', value: 'Quantity' },
        chart_spec: { chartType: 'Bar Chart', encodings: { x: 'month', y: 'value' }, baseSize: { width: 260, height: 150 } },
      },
      ...(item.fromFile ? { fromFile: true } : {}),
    }],
  }), [item]);
  const bytes = new TextEncoder().encode(JSON.stringify(board)).length;
  const copied = !item.fromFile && bytes <= RESULT_COPY_LIMIT;
  // What the Agent Host hands a card it draws again: content and structuredContent, never _meta.
  const rebuilt: { structuredContent?: { flint?: { board?: typeof board } } } = copied ? { structuredContent: { flint: { board } } } : {};
  const drawn = rebuilt.structuredContent?.flint?.board;
  return (
    <div style={{ border: `1px solid ${drawn ? '#cfe3d4' : '#e6dcc4'}`, borderRadius: 6, padding: 8, background: '#fff' }}>
      <div style={{ fontSize: 11, marginBottom: 4 }}><strong>{item.label}</strong></div>
      <div style={{ fontSize: 11, color: siteTheme.textMuted, marginBottom: 6 }}>
        {bytes.toLocaleString()} bytes · structuredContent: <code>{copied ? 'yes' : 'no'}</code>
        {item.fromFile ? ' (file rows never enter the conversation)' : !copied ? ` (over ${RESULT_COPY_LIMIT} bytes)` : ''}
      </div>
      {drawn ? (
        <ScaleToFit height={160} minHeight={110} adaptiveHeight padding={0}>
          <FlintView spec={drawn.charts[0].input as ChartAssemblyInput} renderer="svg" compact />
        </ScaleToFit>
      ) : (
        <div style={{ height: 120, display: 'grid', placeItems: 'center', background: '#faf7f0', borderRadius: 4, fontSize: 12, color: '#7a5d1a', textAlign: 'center', padding: 8 }}>
          <div><strong>Not drawn</strong><br />Waits for the VS Code fix (microsoft/vscode#343243).</div>
        </div>
      )}
    </div>
  );
}

function McpRedrawEntry() {
  return (
    <GymEntry
      id="mcp-redraw"
      title="MCP cards the Agent Host draws again"
      status="open"
      date="2026-10-21"
      folded
      summary={<>VS Code&apos;s Agent Host rebuilds a card from <code>content</code> and <code>structuredContent</code> and drops{' '}
        <code>_meta</code>, where <code>show</code> puts the chart. <code>show</code> now also puts a small inline chart in{' '}
        <code>structuredContent</code>; large or file-backed charts wait for microsoft/vscode#343243. Each card simulates the
        rebuilt result (rules mirror <code>fitsInResult</code> in <code>flint-mcp/src/board.ts</code>).</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 10 }}>
        {CARD_CASES.map((item) => <CardCaseView key={item.id} item={item} />)}
      </div>
    </GymEntry>
  );
}

// ---------------------------------------------------------------- shrink trigger
type ShrinkCase = { id: string; generator: string; title: string; theme: string; box: { width: number; height: number }; rescue: Record<string, unknown>; rescueLabel: string };
const SHRINK_CASES: ShrinkCase[] = [
  { id: 'nyt', generator: 'Line/Area Stretch', title: 'Line B: 12 dates × 20 series (240 pts)', theme: 'nyt',
    box: { width: 570, height: 510 }, rescue: { keys: 'top' }, rescueLabel: 'keys moved to a row above' },
  { id: 'de-stijl', generator: 'Line/Area Stretch', title: 'Line B: 12 dates × 20 series (240 pts)', theme: 'de-stijl',
    box: { width: 600, height: 480 }, rescue: { plotSpace: { height: 480 } }, rescueLabel: 'plot refit taller into the room left' },
  { id: 'cartoon', generator: 'Scatter Plot', title: 'Q×Q +color(N,20)+size(Q) hugeRange (20 pts)', theme: 'cartoon',
    box: { width: 570, height: 480 }, rescue: { oneKey: { index: 0, to: 'bottom', title: 'Segment' } }, rescueLabel: 'the colour key moved below' },
];

/** A generated case as the gallery sweep compiles it: its fields by name, its own options, in a house. */
function shrinkInput(item: ShrinkCase, rescue?: Record<string, unknown>): ChartAssemblyInput | null {
  const testCase: any = (TEST_GENERATORS as Record<string, () => any[]>)[item.generator]?.().find((t: any) => t.title === item.title);
  if (!testCase) return null;
  const names = new Map(testCase.fields.map((field: any) => [field.id, field.name]));
  const encodings: Record<string, any> = {};
  for (const [channel, encoding] of Object.entries<any>(testCase.encodingMap)) {
    const field = names.get(encoding?.fieldID);
    if (field) encodings[channel] = { field, ...(encoding.aggregate ? { aggregate: encoding.aggregate } : {}) };
  }
  return {
    data: { values: testCase.data },
    semantic_types: Object.fromEntries(Object.entries<any>(testCase.metadata).map(([field, meta]) => [field, meta.semanticType])),
    theme_spec: item.theme,
    chart_spec: { chartType: testCase.chartType, encodings, chartProperties: testCase.chartProperties },
    // The rescue the old shape flag picked, laid out as it was; the fit itself off so it stands.
    options: { ...testCase.assembleOptions, ...(rescue ? { canvasFit: 'off', canvasTreatment: rescue } : {}) },
  } as ChartAssemblyInput;
}

function FramedChart({ input, box, label }: { input: ChartAssemblyInput; box: { width: number; height: number }; label: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [drawn, setDrawn] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const timer = setInterval(() => {
      const svg = host.current?.querySelector('svg');
      if (!svg) return;
      const rect = ownSize(svg);
      if (!rect) return;
      setDrawn((now) => (now && now.width === rect.width && now.height === rect.height ? now : rect));
    }, 250);
    return () => clearInterval(timer);
  }, [input]);
  // What a host that scales the drawing into its box shows it at.
  const scale = drawn ? Math.min(1, box.width / drawn.width, box.height / drawn.height) : undefined;
  return (
    <div style={{ border: `1px solid ${siteTheme.border}`, borderRadius: 6, padding: 8, background: '#fff' }}>
      <div style={{ fontSize: 11, marginBottom: 6 }}>
        <strong>{label}</strong> · box {box.width} × {box.height} · drawn <code>{drawn ? `${drawn.width} × ${drawn.height}` : '…'}</code>
        {scale !== undefined ? <> · shown at <strong style={{ color: scale >= 0.9 ? '#1a7f37' : '#9a6700' }}>{Math.round(scale * 100)}%</strong></> : null}
      </div>
      <InBox box={box} hostRef={host}>
        <FlintView spec={input} renderer="svg" compact />
      </InBox>
    </div>
  );
}

function ShrinkTriggerEntry() {
  return (
    <GymEntry
      id="shrink-trigger"
      title="“Shown smaller” alone does not ask the canvas fit for a rescue"
      status="decided"
      date="2026-11-27"
      summary={<>The canvas fit rescues a chart only when something is flagged: chrome over 40% of a side, labels over 40% of
        the plot, a drawing pushed past 1.35× its box&apos;s shape, or one shrunk below 70%. A legible chart shown at 80% raises
        none, so these three keep their plan; the old rescue drew them no larger. Each chart is drawn at its own size in its
        box (dashed).</>}
    >
      {SHRINK_CASES.map((item) => {
        const now = shrinkInput(item);
        const rescued = shrinkInput(item, item.rescue);
        if (!now || !rescued) return <div key={item.id} style={{ color: '#b42318', fontSize: 12 }}>Case not found: {item.generator} · {item.title}</div>;
        return (
          <div key={item.id} style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 12, margin: '0 0 4px' }}><strong>{item.theme}</strong> · {item.title}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 10, alignItems: 'start' }}>
              <FramedChart input={now} box={item.box} label="After: no flag, no rescue" />
              <FramedChart input={rescued} box={item.box} label={`Before: ${item.rescueLabel}`} />
            </div>
          </div>
        );
      })}
    </GymEntry>
  );
}

// ---------------------------------------------------------------- tick density
const ENERGY = ['Fossil fuels', 'Renewables', 'Nuclear'].flatMap((Source, s) => Array.from({ length: 21 }, (_, i) => ({
  Year: `${2000 + i}-01-01`, Source,
  TWh: Math.round([7200 + i * 260 - (i > 18 ? 300 : 0), 1700 + i * i * 9, 2000 + Math.sin(i / 3) * 80][s]),
})));
const DENSITIES = ['sparse', 'normal', 'dense'] as const;
const DENSITY_SIZES = [{ width: 320, height: 220 }, { width: 520, height: 320 }, { width: 860, height: 420 }];

function densityInput(density: string, size: { width: number; height: number }): ChartAssemblyInput {
  return {
    data: { values: ENERGY },
    semantic_types: { Year: 'Date', Source: 'Category', TWh: 'Quantity' },
    chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'TWh', color: 'Source' }, baseSize: size, canvasSize: size },
    theme_spec: { extends: 'datawrapper', structure: { axis: { measure: { tickDensity: density } } } },
  } as ChartAssemblyInput;
}

function TickDensityEntry() {
  return (
    <GymEntry
      id="tick-density"
      title="Tick density counts guides, held between px gaps"
      status="fixed"
      date="2026-11-29"
      summary={<>A name now aims at a count of intervals, whatever the size: <code>sparse</code> about 3, <code>normal</code> about
        6, <code>dense</code> about 12, the gap held between px bounds (72–240, 40–140, 28–80) so a small chart is not crowded nor
        a large one stranded. Where the nearest round step stands guides too close, a sparser one is taken unless it leaves
        much more empty. Date axes count the same way: two decades read 2000 · 2010 · 2020 sparse, 2000 · 2005 · … · 2020 normal. Before, a name was a fixed gap
        (60 / 45 / 30 px) and a date axis took the densest step that fit. Columns: density; rows: canvas size.</>}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
        {DENSITY_SIZES.flatMap((size) => DENSITIES.map((density) => (
          <figure key={`${density}-${size.width}`} style={{ margin: 0, minWidth: 0 }}>
            <figcaption style={{ fontSize: 11, color: siteTheme.textMuted, marginBottom: 4 }}><strong>{density}</strong> · {size.width} × {size.height}</figcaption>
            <ScaleToFit height={size.height} minHeight={120} adaptiveHeight padding={0}>
              <FlintView spec={densityInput(density, size)} renderer="svg" compact showWarnings={false} />
            </ScaleToFit>
          </figure>
        )))}
      </div>
    </GymEntry>
  );
}

// ---------------------------------------------------------------- dot opacity (policy 2)
function DotOpacityBeforePreview({ input, opacity = 0.7 }: { input: ChartAssemblyInput; opacity?: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let view: View | undefined;
    let cancelled = false;
    const spec = assembleVegaLite(input) as Record<string, any>;
    const patch = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if (node.mark && typeof node.mark === 'object' && node.mark.point && typeof node.mark.point === 'object') {
        node.mark = { ...node.mark, point: { ...node.mark.point, opacity } };
      }
      for (const value of Object.values(node)) {
        if (Array.isArray(value)) value.forEach(patch);
        else if (value && typeof value === 'object') patch(value);
      }
    };
    patch(spec);
    if (spec.config) {
      for (const family of ['point', 'circle', 'square'] as const) {
        if (spec.config[family]) spec.config[family] = { ...spec.config[family], opacity };
      }
      if (spec.config.line?.point && typeof spec.config.line.point === 'object') {
        spec.config.line = { ...spec.config.line, point: { ...spec.config.line.point, opacity } };
      }
    }
    view = new View(parse(compile(spec as any).spec, undefined, { ast: true }), { renderer: 'svg', container, expr: expressionInterpreter });
    void view.runAsync().catch(() => { if (!cancelled) container.textContent = 'Failed to draw'; });
    return () => { cancelled = true; view?.finalize(); container.replaceChildren(); };
  }, [input, opacity]);
  return <div ref={host} />;
}

const CONTAIN_MONTHS = Array.from({ length: 12 }, (_, index) => `2024-${String(index + 1).padStart(2, '0')}`);
const CONTAIN_ROWS = CONTAIN_MONTHS.flatMap((month, index) => ['Furniture', 'Office', 'Technology'].map((category, at) => ({ month, category, revenue: 300000 + index * 10000 + at * 100000 })));
const containInput = (density: 'normal' | 'sparse'): ChartAssemblyInput => ({
  data: { values: CONTAIN_ROWS },
  semantic_types: { month: 'YearMonth', revenue: 'Amount' },
  chart_spec: {
    chartType: 'Stacked Bar Chart',
    encodings: { x: { field: 'month' }, y: { field: 'revenue' }, color: { field: 'category' } },
    baseSize: { width: 290, height: 240 },
    canvasSize: { width: 290, height: 240 },
  },
  options: { bandStepFit: 1 },
  theme_spec: { extends: 'datawrapper', structure: { axis: { measure: { tickDensity: density } } } } as any,
});

/** The compiled spec drawn as Vega draws it, at its own size: no host fitting it to a container. */
function StaticVega({ input }: { input: ChartAssemblyInput }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    const spec = JSON.parse(JSON.stringify(assembleVegaLite(input), (key, value) => (key.startsWith('_') ? undefined : value)));
    const view = new View(parse(compile(spec).spec, undefined, { ast: true }), { renderer: 'svg', container, expr: expressionInterpreter });
    void view.runAsync();
    return () => { view.finalize(); container.replaceChildren(); };
  }, [input]);
  return <div ref={host} />;
}

/** A chart at its true size in its canvas, the canvas outlined, so what runs past it shows. */
function InCanvas({ input, caption, note }: { input: ChartAssemblyInput; caption: string; note: string }) {
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <figcaption style={{ fontSize: 11, marginBottom: 6 }}>
        <strong>{caption}</strong>
        <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>{note}</div>
      </figcaption>
      <div style={{ position: 'relative', width: 290, height: 240, outline: `1px dashed ${siteTheme.error}`, outlineOffset: 0 }}>
        <div style={{ position: 'absolute', left: 0, top: 0 }}>
          <StaticVega input={input} />
        </div>
      </div>
    </figure>
  );
}

/** The header's gaps as drawn: headline to deck, deck to keys, keys to the plot's top label, with the type each follows. */
interface HeaderGaps { svg: string; headline?: number; deck?: number; keyLabel?: number; titleToDeck?: number; deckToKey?: number; keyToPlot?: number; plotSide?: number }

async function measureHeader(input: ChartAssemblyInput): Promise<HeaderGaps> {
  const spec = JSON.parse(JSON.stringify(assembleVegaLite(input), (key, value) => (key.startsWith('_') ? undefined : value)));
  const view = new View(parse(compile(spec).spec, undefined, { ast: true }), { renderer: 'none', expr: expressionInterpreter });
  await view.runAsync();
  const out: HeaderGaps = { svg: await view.toSVG() };
  const box = (role: string) => {
    let found: { y1: number; y2: number; size?: number } | undefined;
    const visit = (item: any, py: number) => {
      const g = item.mark?.marktype === 'group';
      const y = py + (item.y ?? 0);
      if (item.mark?.role === role && item.bounds && !g) {
        const b = { y1: py + item.bounds.y1, y2: py + item.bounds.y2, size: item.fontSize };
        found = found ? { y1: Math.min(found.y1, b.y1), y2: Math.max(found.y2, b.y2), size: found.size ?? b.size } : b;
      }
      for (const child of item.items ?? []) visit(child, g ? y : py);
    };
    visit((view.scenegraph() as any).root, 0);
    return found;
  };
  const head = box('title-text');
  const deck = box('title-subtitle');
  const key = box('legend-label') && (() => {
    let legend: { y1: number; y2: number } | undefined;
    const visit = (item: any, py: number) => {
      const y = py + (item.y ?? 0);
      if (item.mark?.role === 'legend' && item.mark.marktype === 'group' && !legend) legend = { y1: y, y2: y + (item.height ?? 0) };
      for (const child of item.items ?? []) visit(child, item.mark?.marktype === 'group' ? y : py);
    };
    visit((view.scenegraph() as any).root, 0);
    return legend;
  })();
  const label = box('legend-label');
  const axisTop = box('axis-label');
  const plotSide = Math.min(view.width(), view.height());
  view.finalize();
  Object.assign(out, {
    headline: head?.size, deck: deck?.size, keyLabel: label?.size, plotSide,
    titleToDeck: head && deck ? deck.y1 - head.y2 : undefined,
    deckToKey: key && (deck ?? head) ? key.y1 - (deck ?? head)!.y2 : undefined,
    keyToPlot: key && axisTop ? axisTop.y1 - key.y2 : undefined,
  });
  return out;
}

function HeaderGapsCell({ input, caption }: { input: ChartAssemblyInput; caption: string }) {
  const [m, setM] = useState<HeaderGaps>();
  useEffect(() => { let live = true; void measureHeader(input).then((r) => { if (live) setM(r); }); return () => { live = false; }; }, [input]);
  const f = (v?: number) => (v === undefined ? '–' : v.toFixed(0));
  return (
    <figure style={{ margin: 0, minWidth: 0 }} data-header-gaps={caption}>
      <figcaption style={{ fontSize: 11, marginBottom: 6 }}><strong>{caption}</strong></figcaption>
      {m && <div dangerouslySetInnerHTML={{ __html: m.svg }} />}
      {m && (
        <div style={{ fontSize: 11, color: siteTheme.textMuted, lineHeight: 1.5 }} data-gaps={JSON.stringify(m, (k, v) => (k === 'svg' ? undefined : v))}>
          type: headline {f(m.headline)} · deck {f(m.deck)} · key {f(m.keyLabel)} px<br />
          gaps: headline→deck {f(m.titleToDeck)} · title→key {f(m.deckToKey)} · key→plot {f(m.keyToPlot)} px
        </div>
      )}
    </figure>
  );
}

const ANOMALY = [['1880s', -0.17], ['1900s', -0.16], ['1920s', -0.27], ['1940s', 0.12], ['1960s', -0.03], ['1980s', 0.26], ['2000s', 0.4], ['2010s', 0.72], ['2020s', 1.02]]
  .map(([Decade, v]) => ({ Decade, 'Anomaly (°C)': v, Direction: (v as number) < 0 ? 'Below average' : 'Above average' }));

function headerInput(theme: unknown, width: number, height: number): ChartAssemblyInput {
  return {
    data: { values: ANOMALY },
    semantic_types: { Decade: 'Category', 'Anomaly (°C)': 'Quantity', Direction: 'Category' },
    chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Decade', y: 'Anomaly (°C)', color: 'Direction' }, title: 'Global temperature anomaly by decade (°C vs 1951–1980)', baseSize: { width, height } },
    theme_spec: theme as any,
    options: { addTooltips: false },
  } as ChartAssemblyInput;
}

const HEADER_SIZES = [[300, 200], [420, 280], [600, 400]] as const;

function HeaderGapsEntry() {
  const rows = useMemo(() => (['bbc', 'datawrapper', 'nzz'] as const).map((id) => ({
    id,
    theme: id === 'nzz' ? STYLE_GUIDE_THEMES.find((t) => t.id === 'nzz')?.theme : id,
    inputs: HEADER_SIZES.map(([w, h]) => headerInput(id === 'nzz' ? STYLE_GUIDE_THEMES.find((t) => t.id === 'nzz')?.theme : id, w, h)),
  })), []);
  return (
    <GymEntry
      id="header-gaps"
      title="The header's gaps keep their proportion as the title and plot grow"
      status="decided"
      date="2026-12-01"
      summary={<>Three gaps stack above the plot: headline to deck, the title block to the keys, the keys to the plot. Each was set
        in its own unit — the deck&apos;s size, the key labels&apos; em, the headline&apos;s gap eased with the plot — so on BBC the
        gap over the keys ran 8 → 21px and the one under them 10 → 37px across these sizes while the headline grew 22 → 27px.
        Now, under a title, both are set in one unit, the type of the title block&apos;s last line (its deck, else its headline),
        which grows with the canvas as the title does: the block to the keys at 0.7 of it, the keys to the plot at 1.6 times that
        (<code>HEADER_RHYTHM</code>; spare room no longer loosens it). BBC now 8 → 14 and 10 → 18. A house that sets
        <code> legend.gaps</code> keeps its own. Gaps below are measured to the top axis label, half a line above the plot.</>}
    >
      <section style={cardStyle}>
        {rows.map((row) => (
          <div key={row.id} style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start', paddingBottom: 16 }}>
            {row.inputs.map((input, i) => <HeaderGapsCell key={i} input={input} caption={`${row.id} · ${HEADER_SIZES[i][0]}×${HEADER_SIZES[i][1]}`} />)}
          </div>
        ))}
      </section>
    </GymEntry>
  );
}

function ContainFloorEntry() {
  const normal = useMemo(() => containInput('normal'), []);
  const sparse = useMemo(() => containInput('sparse'), []);
  return (
    <GymEntry
      id="contain-floor"
      title="A tight canvas that overflowed only in Node"
      status="decided"
      date="2026-12-01"
      summary={<>Datawrapper&apos;s <code>tickDensity: normal</code> widens the stacked bars&apos; y labels (0 · 200k … 1.6M). In the
        browser the plan measures them as drawn (&ldquo;1.6M&rdquo; ≈ 25px), sets the keys in a row above the plot and fits:
        274 × 239 in the 290 × 240 canvas. Node has no canvas, so the plan and Vega both take Vega&apos;s 0.8 em a character
        (&ldquo;1.6M&rdquo; ≈ 35px): there no layout fits and the drawing comes out 300 × 247, which contain reports as
        &ldquo;nearer, not within&rdquo; for the host to scale. The estimate agrees with each renderer; the canvas-contain test
        allows that conceded few percent. The dashed box is the canvas; both charts are drawn at their true size.</>}
    >
      <section style={cardStyle}>
        <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap', paddingBottom: 12 }}>
          <InCanvas input={normal} caption="Normal density" note="Keys in a row above the plot: within the canvas in the browser." />
          <InCanvas input={sparse} caption="Sparse density (before)" note="0 · 1M · 2M: narrower labels, keys beside the plot." />
        </div>
      </section>
    </GymEntry>
  );
}

function DotOpacityEntry() {
  const { lineSpec, sparseSpec, crowdedEconSpec, crowdedNytSpec } = useMemo(() => {
    const seriesNames = ['Automotive', 'Banking', 'Construction', 'Defense', 'Energy', 'Gaming', 'Healthcare', 'Jewelry'];
    const lineRows = seriesNames.flatMap((Series, s) =>
      Array.from({ length: 10 }, (_, t) => ({
        Date: `202${Math.floor(t / 4)}-${String((t % 4) * 3 + 1).padStart(2, '0')}-01`,
        Series,
        Value: Math.round(70 + s * 38 + Math.sin(t * 0.7 + s) * 26),
      })),
    );
    const sparseRows = Array.from({ length: 24 }, (_, i) => ({
      id: `p${i}`,
      x: Math.round(12 + ((i * 37) % 86)),
      y: Math.round(15 + ((i * 53) % 82)),
      group: ['North', 'South', 'East'][i % 3],
    }));
    const crowdedRows = Array.from({ length: 160 }, (_, i) => ({
      id: `c${i}`,
      x: Math.round(10 + (i * 0.52) + Math.sin(i * 1.7) * 8),
      y: Math.round(14 + (i * 0.48) + Math.cos(i * 2.1) * 9),
      group: ['North', 'South'][i % 2],
    }));
    const scatterInput = (values: any[], theme_spec: string): ChartAssemblyInput => ({
      data: { values },
      semantic_types: { x: 'Quantity', y: 'Quantity', group: 'Category', id: 'Category' },
      chart_spec: {
        chartType: 'Scatter Plot',
        encodings: { x: 'x', y: 'y', color: 'group', detail: 'id' },
        baseSize: { width: 420, height: 260 },
        canvasSize: { width: 420, height: 260 },
      },
      theme_spec,
    });
    return {
      lineSpec: {
        data: { values: lineRows },
        semantic_types: { Date: 'Date', Value: 'Quantity', Series: 'Category' },
        chart_spec: {
          chartType: 'Line Chart',
          encodings: { x: 'Date', y: 'Value', color: 'Series' },
          baseSize: { width: 480, height: 300 },
          canvasSize: { width: 480, height: 300 },
        },
        theme_spec: 'nyt',
      } as ChartAssemblyInput,
      sparseSpec: scatterInput(sparseRows, 'economist'),
      crowdedEconSpec: scatterInput(crowdedRows, 'economist'),
      crowdedNytSpec: scatterInput(crowdedRows, 'nyt'),
    };
  }, []);

  return (
    <GymEntry
      id="dot-opacity-policy"
      title="Dot opacity answers overlap instead of Vega-Lite's blanket 0.7"
      status="fixed"
      date="2026-11-29"
      summary={<>Vega-Lite defaults every unaggregated <code>point</code>, <code>circle</code>, and <code>square</code> mark
        (including a line&apos;s vertex overlay) to <code>opacity: 0.7</code>. Now line vertices always stay solid (<code>1</code>),
        sparse themed scatters keep their full ink (<code>1</code>), crowded unhaloed scatters ease down by actual touch share
        (<code>crowdedPointOpacity</code>), and haloed scatters stay solid so their rings cleanly separate overlaps.</>}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <section style={cardStyle}>
          <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>nyt · line vertices (solid vs Vega-Lite&apos;s 0.7)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <figure style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 11, marginBottom: 4 }}>
                <strong>Before</strong>
                <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>Vega-Lite&apos;s 0.7 leaks onto line vertices: the opaque line cuts through every dot.</div>
              </figcaption>
              <ScaleToFit height={300} minHeight={180} adaptiveHeight padding={0}>
                <DotOpacityBeforePreview input={lineSpec} opacity={0.7} />
              </ScaleToFit>
            </figure>
            <figure style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 11, marginBottom: 4 }}>
                <strong>After</strong>
                <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>Line vertex dots stay solid (opacity 1) with crisp white halos.</div>
              </figcaption>
              <ScaleToFit height={300} minHeight={180} adaptiveHeight padding={0}>
                <FlintView spec={lineSpec} renderer="svg" compact showWarnings={false} />
              </ScaleToFit>
            </figure>
          </div>
        </section>

        <section style={cardStyle}>
          <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>economist · sparse scatter (24 pts, no overlap)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <figure style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 11, marginBottom: 4 }}>
                <strong>Before</strong>
                <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>Blanket 0.7 washes out the palette on a tinted ground even with zero overlap.</div>
              </figcaption>
              <ScaleToFit height={260} minHeight={160} adaptiveHeight padding={0}>
                <DotOpacityBeforePreview input={sparseSpec} opacity={0.7} />
              </ScaleToFit>
            </figure>
            <figure style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 11, marginBottom: 4 }}>
                <strong>After</strong>
                <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>Sparse cloud stays solid (opacity 1), preserving true house inks.</div>
              </figcaption>
              <ScaleToFit height={260} minHeight={160} adaptiveHeight padding={0}>
                <FlintView spec={sparseSpec} renderer="svg" compact showWarnings={false} />
              </ScaleToFit>
            </figure>
          </div>
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
          <section style={cardStyle}>
            <h3 style={{ margin: '0 0 2px', fontSize: 13 }}>Crowded unhaloed scatter (economist, 160 pts)</h3>
            <p style={{ margin: '0 0 8px', fontSize: 11, color: siteTheme.textMuted }}>
              Overlap triggers density-driven fade (<code>fade-from-crowding</code>) so piles darken naturally.
            </p>
            <ScaleToFit height={260} minHeight={160} adaptiveHeight padding={0}>
              <FlintView spec={crowdedEconSpec} renderer="svg" compact showWarnings={false} />
            </ScaleToFit>
          </section>
          <section style={cardStyle}>
            <h3 style={{ margin: '0 0 2px', fontSize: 13 }}>Crowded haloed scatter (nyt, 160 pts)</h3>
            <p style={{ margin: '0 0 8px', fontSize: 11, color: siteTheme.textMuted }}>
              Halo house stays solid (opacity 1) so white rings cleanly separate overlapping dots.
            </p>
            <ScaleToFit height={260} minHeight={160} adaptiveHeight padding={0}>
              <FlintView spec={crowdedNytSpec} renderer="svg" compact showWarnings={false} />
            </ScaleToFit>
          </section>
        </div>
      </div>
    </GymEntry>
  );
}

// ---------------------------------------------------------------- row-name truncation tradeoff
function RowNameBeforePreview({ input, labelLimit, plotWidth }: { input: ChartAssemblyInput; labelLimit: number; plotWidth: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let view: View | undefined;
    let cancelled = false;
    const spec = assembleVegaLite(input) as Record<string, any>;
    spec.width = plotWidth;
    spec.config = { ...(spec.config ?? {}), axisY: { ...(spec.config?.axisY ?? {}), labelLimit } };
    view = new View(parse(compile(spec as any).spec, undefined, { ast: true }), { renderer: 'svg', container, expr: expressionInterpreter });
    void view.runAsync().catch(() => { if (!cancelled) container.textContent = 'Failed to draw'; });
    return () => { cancelled = true; view?.finalize(); container.replaceChildren(); };
  }, [input, labelLimit, plotWidth]);
  return <div ref={host} />;
}

const ROW_TRADE_INSTITUTIONS = [
  { institution: 'Stanford University', papers: 298, kind: 'University' },
  { institution: 'Massachusetts Institute of Technology', papers: 282, kind: 'University' },
  { institution: 'Carnegie Mellon University', papers: 238, kind: 'University' },
  { institution: 'Google (United States)', papers: 235, kind: 'Company' },
  { institution: 'University of California, Berkeley', papers: 224, kind: 'University' },
  { institution: 'University of Illinois Urbana-Champaign', papers: 175, kind: 'University' },
  { institution: 'Harvard University', papers: 171, kind: 'University' },
  { institution: 'Meta (United States)', papers: 155, kind: 'Company' },
  { institution: 'Amazon (United States)', papers: 151, kind: 'Company' },
  { institution: 'New York University', papers: 150, kind: 'University' },
];

const ROW_TRADE_THEME = {
  extends: 'datawrapper',
  type: { axisLabel: { size: 13 }, valueLabel: { size: 13 } },
  labels: { rowNames: 'beside' },
  legend: { show: 'never' },
};

function rowTradeBar(
  rows: Array<{ institution: string; papers: number; kind?: string }>,
  size: { width: number; height: number },
  theme: Record<string, any> = ROW_TRADE_THEME,
): ChartAssemblyInput {
  return {
    data: { values: rows },
    semantic_types: { papers: 'Count', institution: 'Category', kind: 'Category' },
    field_display_names: { papers: ' ', institution: ' ', kind: ' ' },
    theme_spec: theme as any,
    chart_spec: {
      chartType: 'Bar Chart',
      encodings: {
        x: { field: 'papers', title: null as any },
        y: { field: 'institution', sortBy: 'papers', sortOrder: 'descending', title: null as any },
        ...(rows[0]?.kind ? { color: 'kind' } : {}),
      },
      chartProperties: { showValueLabels: true },
      baseSize: size,
      canvasSize: size,
    },
  };
}

function RowNameTradeoffEntry() {
  const institutions = useMemo(() => dvfInput('neurips', 'institutions'), []);
  const edges = useMemo(() => {
    const outlierName = 'Consortium for Advanced Interdisciplinary Computational Sciences and Systems Research';
    const singleOutlier = ROW_TRADE_INSTITUTIONS.map((row, index) => (
      index === 1 ? { ...row, institution: outlierName }
        : index === 5 ? { ...row, institution: 'University of Michigan' }
          : row
    ));
    const mixed = ROW_TRADE_INSTITUTIONS.map((row, index) => (
      index === 9 ? { ...row, institution: outlierName } : row
    ));
    return [
      {
        id: 'narrow',
        title: 'Narrow card (380 × 330) — same institutions',
        note: 'Plot has no spare room to lend: tradeoff refuses to crush the bars and keeps the long names capped.',
        height: 330,
        spec: rowTradeBar(ROW_TRADE_INSTITUTIONS, { width: 380, height: 330 }),
      },
      {
        id: 'outlier',
        title: 'Single huge outlier (620 × 330, truncation: "never")',
        note: 'One 83-char label alongside 9 normal names: truncating reclaims huge plot room, so the outlier is still cut.',
        height: 330,
        spec: rowTradeBar(singleOutlier, { width: 620, height: 330 }),
      },
      {
        id: 'mixed',
        title: 'Mixed: 2 near-misses + 1 huge outlier (620 × 330)',
        note: 'Rescues MIT & UIUC (the two near-misses) while still cutting the single 83-char outlier.',
        height: 330,
        spec: rowTradeBar(mixed, { width: 620, height: 330 }),
      },
      {
        id: 'row-limit',
        title: 'Explicit labels.fit.rowLimit: 250 (460 × 300)',
        note: 'Theme rowLimit is now respected (up to the half-chart ceiling) instead of being overridden by the adaptive cap.',
        height: 300,
        spec: rowTradeBar(ROW_TRADE_INSTITUTIONS.slice(0, 6), { width: 460, height: 300 }, {
          ...ROW_TRADE_THEME,
          labels: { rowNames: 'beside', fit: { rowLimit: 250 } },
        }),
      },
    ];
  }, []);

  return (
    <GymEntry
      id="row-name-tradeoff"
      title="Row names trade plot room against truncation cost"
      status="fixed"
      date="2026-11-29"
      summary={<>Instead of a hard 0.6× plot-width cap, <code>adaptiveRowNameCap</code> weighs the plot room lost past the
        tolerant cap against the cost of truncating labels (with a steeper wall below a 240 px comfort floor and at half the
        chart, and higher cut resistance under <code>truncation: &quot;never&quot;</code>). Explicit <code>labels.fit.rowLimit</code> is
        respected up to the half-chart ceiling, and <code>judgeCanvas</code> relaxes its y-label share flag from 38% to 47.5% on
        roomy plots so canvas-fit agrees.</>}
    >
      <div style={{ display: 'grid', gap: 16 }}>
        <section style={cardStyle}>
          <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>neurips · institutions (620 × 330, datawrapper)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
            <figure style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 11, marginBottom: 4 }}>
                <strong>Before</strong>
                <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>
                  Capped at 220 px (plot 366 px): MIT and UIUC cut to &quot;Massachusetts Institute of Technol…&quot; and &quot;University of Illinois Urbana-Champ…&quot;.
                </div>
              </figcaption>
              {institutions && (
                <ScaleToFit height={330} minHeight={180} adaptiveHeight padding={0}>
                  <RowNameBeforePreview input={institutions} labelLimit={220} plotWidth={366} />
                </ScaleToFit>
              )}
            </figure>
            <figure style={{ margin: 0, minWidth: 0 }}>
              <figcaption style={{ fontSize: 11, marginBottom: 4 }}>
                <strong>After</strong>
                <div style={{ color: siteTheme.textMuted, marginTop: 2 }}>
                  Near-misses absorbed on a roomy plot (plot ~355 px): 0 names cut, scale 1, no canvas-fit flags.
                </div>
              </figcaption>
              {institutions && (
                <ScaleToFit height={330} minHeight={180} adaptiveHeight padding={0}>
                  <FlintView spec={institutions} renderer="svg" compact showWarnings={false} />
                </ScaleToFit>
              )}
            </figure>
          </div>
        </section>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 14 }}>
          {edges.map((edge) => (
            <section key={edge.id} style={cardStyle}>
              <h3 style={{ margin: '0 0 2px', fontSize: 13 }}>{edge.title}</h3>
              <p style={{ margin: '0 0 8px', fontSize: 11, color: siteTheme.textMuted }}>{edge.note}</p>
              <ScaleToFit height={edge.height} minHeight={180} adaptiveHeight padding={0}>
                <FlintView spec={edge.spec} renderer="svg" compact showWarnings={false} />
              </ScaleToFit>
            </section>
          ))}
        </div>
      </div>
    </GymEntry>
  );
}

// ---------------------------------------------------------------- ruler restep review
interface RulerOverride { domain: [number, number]; values: number[] }

/** A d3-vs-flint case's default Flint input (without the updates its app lays on after). */
function dvfInput(appId: string, caseId: string): ChartAssemblyInput | undefined {
  const element = APPS.find((app) => app.id === appId)?.cases.find((item) => item.id === caseId)?.flint as
    { props?: DfFlintProps & { spec?: ChartAssemblyInput } } | undefined;
  if (!element?.props) return undefined;
  return element.props.spec ?? dfFlintInput(element.props).spec;
}

/** Sets the measure axis Flint planned (its stated domain and guides) to another ruler. */
function patchRuler(node: any, ruler: RulerOverride): void {
  if (!node || typeof node !== 'object') return;
  if (typeof node.scale?.domainMin === 'number' && Array.isArray(node.axis?.values)) {
    node.scale = { ...node.scale, domainMin: ruler.domain[0], domainMax: ruler.domain[1] };
    // Vega thins stated values down to the axis's tickCount: the count must follow them.
    node.axis = { ...node.axis, values: ruler.values, tickCount: ruler.values.length };
  }
  for (const value of Object.values(node)) patchRuler(value, ruler);
}

function RulerPreview({ input, ruler }: { input: ChartAssemblyInput; ruler?: RulerOverride }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let view: View | undefined;
    let cancelled = false;
    const spec = assembleVegaLite(input) as Record<string, any>;
    if (ruler) patchRuler(spec, ruler);
    view = new View(parse(compile(spec as any).spec, undefined, { ast: true }), { renderer: 'svg', container, expr: expressionInterpreter });
    void view.runAsync().catch(() => { if (!cancelled) container.textContent = 'Failed to draw'; });
    return () => { cancelled = true; view?.finalize(); container.replaceChildren(); };
  }, [input, ruler]);
  return <div ref={host} />;
}

const RESTEP_CASES: Array<{ app: string; id: string; title: string; before: RulerOverride; was: string; now: string }> = [
  {
    app: 'stocks', id: 'indexed', title: 'stocks · indexed (datawrapper, sparse)',
    before: { domain: [50, 200], values: [50, 100, 150, 200] }, was: '50 · 100 · 150 · 200 — 34% empty',
    now: '75 · 100 · … · 200 by 25 — 21% empty. Every 20 would draw six intervals, past the sparse band of five.',
  },
  {
    app: 'cpi', id: 'price', title: 'cpi · price (eggs, sparse)',
    before: { domain: [0, 8], values: [0, 2, 4, 6, 8] }, was: '$0 · $2 · $4 · $6 · $8 — 22% empty',
    now: 'Unchanged, on the edge: every $1 would draw seven intervals, past the band; a $7 end (the peak passes $6 by a tenth of a step) needs 32 px for its label and stands 31.9 px on the 223 px plot the layout settles on. From 226 px it reads $0 · $2 · $4 · $6 · $7.',
  },
  {
    app: 'sakila', id: 'stores', title: 'sakila · stores (horizontal bars)',
    before: { domain: [0, 15000], values: [0, 5000, 10000, 15000] }, was: '$0 · $5K · $10K · $15K — 29% empty',
    now: 'Unchanged. $2.5K steps would crowd the flush end label ($12.5K needs 46 px), and a $12K end would stand 31 px from $10K.',
  },
];

function RulerRestepEntry() {
  const inputs = useMemo(() => RESTEP_CASES.map((item) => dvfInput(item.app, item.id)), []);
  const pane = (input: ChartAssemblyInput | undefined, label: string, text: string, ruler?: RulerOverride) => (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <figcaption style={{ fontSize: 11, marginBottom: 4 }}><strong>{label}</strong><div style={{ color: siteTheme.textMuted, marginTop: 2 }}>{text}</div></figcaption>
      {input && <ScaleToFit height={300} minHeight={160} adaptiveHeight padding={0}><RulerPreview input={input} ruler={ruler} /></ScaleToFit>}
    </figure>
  );
  return (
    <GymEntry
      id="ruler-restep-review"
      title="A sparse axis stays sparse: a finer step within its band, else a short labelled end"
      status="fixed"
      date="2026-11-29"
      summary={<>Where a few guides leave more than a fifth of the plot empty, a finer step may draw no more intervals than
        the top of the house's density band (sparse 5, normal 9), counting in 2.5s where they print whole, so a sparse axis never
        reads as a normal one. Where none fits and the data passes a guide by a third of a step or less, that end stops short on
        a finer round value, labelled, a label's room on; the step inside stands. An end holding something drawn past the data
        (a label moved past a bar, a dot) keeps its full step. Before is redrawn by setting the old axis on Flint's spec; the
        app's annotations are left out. The CPI facets stay as they are: at 128 px even a short end has no room for its label.
        The rule's own cases are pinned in measure-ruler tests.</>}
    >
      <div style={{ display: 'grid', gap: 18 }}>
        {RESTEP_CASES.map((item, index) => (
          <section key={item.id} style={cardStyle}>
            <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>{item.title}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              {pane(inputs[index], 'Before', item.was, item.before)}
              {pane(inputs[index], 'After', item.now)}
            </div>
          </section>
        ))}
      </div>
    </GymEntry>
  );
}

// ---------------------------------------------------------------- mark separator
const SECTOR_SHARE = [
  { Sector: 'Technology', Share: 31 }, { Sector: 'Finance', Share: 34 }, { Sector: 'Healthcare', Share: 41 },
  { Sector: 'Energy', Share: 50 }, { Sector: 'Retail', Share: 24 },
];
const SECTOR_MIX = ['North', 'South'].flatMap((Region, r) => ['Equities', 'Bonds', 'Cash'].map((Asset, a) => ({ Region, Asset, Share: [[55, 30, 15], [35, 45, 20]][r][a] })));

const SEPARATOR_HOUSES: Array<{ id: string; label: string; theme: unknown }> = [
  { id: 'morningstar', label: 'Morningstar (style guide)', theme: STYLE_GUIDE_THEMES.find((item) => item.id === 'morningstar')?.theme },
  { id: 'swiss', label: 'Swiss', theme: 'swiss' },
  { id: 'apple', label: 'Apple', theme: 'apple' },
  { id: 'material', label: 'Material', theme: 'material' },
  { id: 'de-stijl', label: 'De Stijl', theme: 'de-stijl' },
];

/** The house with its mark separator turned off. */
function withoutSeparator(theme: unknown): unknown {
  return typeof theme === 'string'
    ? { extends: theme, marks: { separator: { presence: 'omit' } } }
    : { ...(theme as Record<string, any>), marks: { ...(theme as Record<string, any>).marks, separator: { presence: 'omit' } } };
}

function separatorInput(theme: unknown, stacked: boolean): ChartAssemblyInput {
  return {
    data: { values: stacked ? SECTOR_MIX : SECTOR_SHARE },
    semantic_types: stacked ? { Region: 'Category', Asset: 'Category', Share: 'Percentage' } : { Sector: 'Category', Share: 'Percentage' },
    chart_spec: stacked
      ? { chartType: 'Stacked Bar Chart', encodings: { x: 'Region', y: 'Share', color: 'Asset' }, baseSize: { width: 300, height: 240 } }
      : { chartType: 'Bar Chart', encodings: { x: 'Sector', y: 'Share' }, baseSize: { width: 440, height: 240 } },
    theme_spec: theme,
  } as ChartAssemblyInput;
}

function SeparatorPane({ caption, input }: { caption: string; input: ChartAssemblyInput }) {
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      <figcaption style={{ fontSize: 11, color: siteTheme.textMuted, marginBottom: 4 }}>{caption}</figcaption>
      <ScaleToFit height={300} minHeight={120} adaptiveHeight padding={0}>
        <FlintView spec={input} renderer="svg" compact showWarnings={false} />
      </ScaleToFit>
    </figure>
  );
}

function MarkSeparatorEntry() {
  return (
    <GymEntry
      id="mark-separator"
      title="The mark separator stays on bars that touch nothing"
      status="decided"
      date="2026-11-29"
      folded
      summary={<>A house&apos;s <code>marks.separator</code> strokes every bar, so plain bars that already stand apart are
        shaved by a pixel or two and lifted off their baseline. The difference is too small to be worth a rule: the separator
        stays as it is. Left: as drawn; middle: separator off; right: the stacked bars it holds apart. De Stijl&apos;s black
        stroke is its frame; Pop&apos;s black edge is its <code>outline</code>.</>}
    >
      <div style={{ display: 'grid', gap: 12 }}>
        {SEPARATOR_HOUSES.map((house) => (
          <article key={house.id} style={{ ...cardStyle, padding: 10 }} data-case={`separator-${house.id}`}>
            <h3 style={{ margin: '0 0 6px', fontSize: 13 }}>{house.label}</h3>
            {house.theme ? (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 0.7fr', gap: 14, alignItems: 'start' }}>
                <SeparatorPane caption="Now: plain bars, stroked" input={separatorInput(house.theme, false)} />
                <SeparatorPane caption="Separator off" input={separatorInput(withoutSeparator(house.theme), false)} />
                <SeparatorPane caption="Stacked: where it holds segments apart" input={separatorInput(house.theme, true)} />
              </div>
            ) : <p style={{ fontSize: 12, color: '#b42318' }}>Theme not found.</p>}
          </article>
        ))}
      </div>
    </GymEntry>
  );
}

const morningstar = STYLE_GUIDE_THEMES.find((theme) => theme.id === 'morningstar');
const morningstarCase = (gap: string) => morningstar?.gaps.find((item) => item.id === gap)?.flint;

function HeaderRuleEntry() {
  const cases = [
    { gap: 'semantic-colors', caption: 'Horizontal bars with a key' },
    { gap: 'signature', caption: 'Vertical bars' },
  ];
  return (
    <GymEntry
      id="header-rule"
      title="The rule under the title spans the drawn chart"
      status="fixed"
      date="2026-11-29"
      summary={<>Morningstar&apos;s <code>headerRule</code> now runs from the left of the category labels to the right of the key,
        like the title. Before, it started at the plot&apos;s left edge and ran an estimated width, so it overshot the plot or
        stopped short of the key.</>}
    >
      <BeforeAfter after={
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 14 }}>
          {cases.map(({ gap, caption }) => {
            const input = morningstarCase(gap);
            return (
              <figure key={gap} style={{ margin: 0, minWidth: 0 }}>
                <figcaption style={{ fontSize: 12, color: siteTheme.textMuted, marginBottom: 6 }}>{caption}</figcaption>
                {input
                  ? <ScaleToFit height={340} minHeight={160} adaptiveHeight padding={0}><FlintView spec={input} renderer="svg" compact showWarnings={false} /></ScaleToFit>
                  : <p style={{ fontSize: 12, color: '#b42318' }}>Case not found.</p>}
              </figure>
            );
          })}
        </div>
      } />
    </GymEntry>
  );
}

function YearTypeEntry() {
  return (
    <GymEntry
      id="year-type"
      title="A Year field colours by category, not a gradient"
      status="fixed"
      date="2026-08-18"
      folded
      summary={<>Same two-year data, one difference: <code>年度: Year</code> resolves to ordinal and keys as swatches; left
        untyped, the numeric <code>年度</code> stays quantitative and keys as a gradient.</>}
    >
      <BeforeAfter
        after={<CasePanel typed />}
        before={<CasePanel typed={false} />}
        afterLabel="With the Year type"
        beforeLabel="Without it"
      />
    </GymEntry>
  );
}

export function DebugGym() {
  useScrollToAt();
  return (
    <div className="dev-page" style={{ gap: 18 }}>
      <header className="dev-page-heading" style={{ width: GYM_WIDTH }}>
        <h1>Debug gym</h1>
        <p style={{ margin: '4px 0 0', fontSize: 13, color: siteTheme.textMuted, maxWidth: 860, lineHeight: 1.5 }}>
          Fixes and decisions, newest first: what changed in a sentence or two, the chart after, and before where it can still be
          drawn. Older entries and live checks are folded at the bottom; open one to draw it.
        </p>
      </header>
      <GymEntry id="df-hour" title="Decimal hours and discrete rows" status="fixed" date="2026-12-21" folded
        summary="Hour now matches Quantity: decimals are measurements, not hour buckets. Category keeps two wrapped panels. Its 42 names used to overlap at 8 px; now each visible name gets a line and the axis reports any omitted rows.">
        <div style={{ display: 'flex', gap: 16, overflowX: 'auto' }}>
          {['Hour', 'Category', 'Quantity'].map(semanticType => (
            <div key={semanticType}>
              <strong>{semanticType}</strong>
              <StaticVega input={{
                ...daylight,
                semantic_types: { ...daylight.semantic_types, local_hour: { semanticType, unit: 'hr' } },
              }} />
            </div>
          ))}
        </div>
      </GymEntry>
      <DfLayoutGym />
      <FurnitureCalibrationGym />
      <HeaderGapsEntry />
      <ContainFloorEntry />
      <DotOpacityEntry />
      <RowNameTradeoffEntry />
      <RulerRestepEntry />
      <TickDensityEntry />
      <MarkSeparatorEntry />
      <HeaderRuleEntry />
      <SideKeyGym />
      <ShrinkTriggerEntry />
      <FacetAxisEntry />
      <StackedKeyEntry />
      <KeyScaleGym />
      <ReleaseBlockers />
      <GymGroup title="Older" note="Folded; each draws its charts when opened.">
        <CanvasBoxEntry />
        <PlotlyCurveEntry />
        <McpRedrawEntry />
        <SelectAlignmentEntry />
        <ThemePickingEntry />
        <TemporalValueEntry />
        <TemporalAxisEntry />
        <YearTypeEntry />
        <EChartsSlopeEntry />
      </GymGroup>
    </div>
  );
}

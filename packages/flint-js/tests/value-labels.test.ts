// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assemblePlotly, assembleVegaLite as assembleWithoutDecisions, getChartOptions } from '../src';
import { vegaLiteStages } from '../src/vegalite/assemble';

/** Compiles with the theme's full decisions attached, which these tests read. */
const assembleVegaLite = (input: any): any => assembleWithoutDecisions({ ...input, options: { ...input.options, themeDecisions: true } });

/**
 * The `showValueLabels` toggle — "print the numbers on the marks?".
 *
 * A house already has a standing habit here (`dataLabels.show`), and that habit
 * is what seeds the control. The toggle exists so a reader can overrule it for
 * one chart, in both directions, without ever being able to overprint a chart
 * too dense to read.
 *
 * The invariants worth protecting:
 *
 *   - the seed is the house's own answer at this density, so leaving the
 *     control alone and writing its seed back produce the same chart;
 *   - `false` silences even a house that always prints — this was impossible
 *     before, the theme printed labels no chartProperty could suppress;
 *   - `true` overrules a cautious house, but not the hard density ceiling;
 *   - past that ceiling the control is withheld, not offered inert;
 *   - templates that print their own labels (waterfall, heatmap) answer to the
 *     same toggle and expose only that one, while still accepting the older
 *     `showTextLabels` spelling as input.
 */

const bars = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ cat: `C${i + 1}`, val: 10 + ((i * 7) % 90) }));

/** Tall enough that each band can hold a number, up to a large n. */
const barChart = (n: number, theme: string | undefined, props?: Record<string, unknown>) => ({
  data: { values: bars(n) },
  semantic_types: { cat: 'nominal', val: 'quantitative' },
  chart_spec: {
    chartType: 'Bar Chart',
    encodings: { y: 'cat', x: 'val' },
    baseSize: { width: 700, height: 1800 },
    ...(props ? { chartProperties: props } : {}),
  },
  ...(theme ? { theme_spec: theme } : {}),
}) as any;

/** Count text marks anywhere in the spec — the value labels are text layers. */
function countTextMarks(spec: any): number {
  let n = 0;
  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { node.forEach(walk); return; }
    const mark = typeof node.mark === 'string' ? node.mark : node.mark?.type;
    if (mark === 'text') n += 1;
    for (const key of Object.keys(node)) if (key !== 'mark') walk(node[key]);
  };
  walk(spec);
  return n;
}

const option = (input: any, key: string) =>
  getChartOptions(input).find((o: any) => o.key === key);

/** Houses whose habit is `whenTheyFit`, vs. houses that always print. */
const WHEN_THEY_FIT = ['economist', 'nature', 'powerbi', 'datawrapper'];
const ALWAYS = ['nyt', 'mckinsey'];

describe('showValueLabels', () => {
  it('seeds from the house, so writing the seed back changes nothing', () => {
    for (const house of [...WHEN_THEY_FIT, ...ALWAYS]) {
      for (const n of [12, 30, 50, 90]) {
        const seed = option(barChart(n, house), 'showValueLabels')?.value;
        expect(typeof seed, `${house} n=${n}`).toBe('boolean');
        const untouched = countTextMarks(assembleVegaLite(barChart(n, house)));
        const reseeded = countTextMarks(assembleVegaLite(barChart(n, house, { showValueLabels: seed })));
        expect(reseeded, `${house} n=${n} round-trip`).toBe(untouched);
      }
    }
  });

  it('the seed reflects each house\'s own habit at a density where they disagree', () => {
    // 50 bars: comfortably readable, but past the point a cautious house bothers.
    for (const house of WHEN_THEY_FIT) {
      expect(option(barChart(50, house), 'showValueLabels')?.value, house).toBe(false);
    }
    for (const house of ALWAYS) {
      expect(option(barChart(50, house), 'showValueLabels')?.value, house).toBe(true);
    }
  });

  it('false silences a house that would otherwise print', () => {
    // The houses that print bar values by habit: those that drop the value axis for them.
    for (const house of ['datawrapper', ...ALWAYS]) {
      // Sparse enough that every house prints of its own accord.
      expect(countTextMarks(assembleVegaLite(barChart(12, house))), `${house} baseline`)
        .toBeGreaterThan(0);
      expect(countTextMarks(assembleVegaLite(barChart(12, house, { showValueLabels: false }))), house)
        .toBe(0);
    }
  });

  it('true overrules a cautious house', () => {
    for (const house of WHEN_THEY_FIT) {
      expect(countTextMarks(assembleVegaLite(barChart(50, house))), `${house} untouched`).toBe(0);
      expect(countTextMarks(assembleVegaLite(barChart(50, house, { showValueLabels: true }))), house)
        .toBeGreaterThan(0);
    }
  });

  it('true is not a licence to overprint: the density ceiling still holds', () => {
    for (const house of [...WHEN_THEY_FIT, ...ALWAYS]) {
      expect(countTextMarks(assembleVegaLite(barChart(130, house, { showValueLabels: true }))), house)
        .toBe(0);
    }
  });

  it('is withheld rather than offered inert once labels cannot be read', () => {
    for (const house of [...WHEN_THEY_FIT, ...ALWAYS]) {
      expect(option(barChart(12, house), 'showValueLabels')?.applicable, `${house} sparse`).toBe(true);
      expect(option(barChart(130, house), 'showValueLabels')?.applicable, `${house} dense`).toBe(false);
    }
  });

  it('is a toggle, not a multi-choice', () => {
    const opt = option(barChart(12, 'economist'), 'showValueLabels');
    expect(opt?.type).toBe('binary');
  });
});

describe('value labels the theme printed are reported', () => {
  const note = (input: any) => (assembleVegaLite(input)._warnings ?? [])
    .find((w: any) => w.code === 'value-labels-from-theme');

  it('says the ruler is gone where the house drops it for the values', () => {
    const found = note(barChart(12, 'nyt'));
    expect(found?.severity).toBe('info');
    expect(found?.message).toMatch(/nyt theme prints each value .* drops the x-axis ruler/);
    expect(found?.message).toContain('showValueLabels: false');
  });

  it('says only that the values are printed where no ruler is dropped (a pie)', () => {
    const pie = {
      data: { values: ['A', 'B', 'C', 'D'].map((c, i) => ({ c, v: 10 + i * 5 })) },
      semantic_types: { c: 'Category', v: 'Quantity' },
      chart_spec: { chartType: 'Pie Chart', encodings: { color: 'c', size: 'v' } },
      theme_spec: 'economist',
    };
    expect(note(pie)?.message).toBe('The economist theme prints each value on its mark. Set chartProperties.showValueLabels: false to leave them off.');
  });

  it('is silent where the spec decided, or nothing is printed', () => {
    expect(note(barChart(12, 'nyt', { showValueLabels: true }))).toBeUndefined();
    expect(note(barChart(12, 'nyt', { showValueLabels: false }))).toBeUndefined();
    expect(note(barChart(12, 'economist'))).toBeUndefined();
    expect(note(barChart(12, 'apple'))).toBeUndefined();
  });
});

describe('a stack whose values replace the ruler', () => {
  const stack = (theme: string, small: number, props?: Record<string, unknown>) => ({
    data: { values: ['North', 'South', 'East', 'West'].flatMap((c, i) => [{ c, s: 'Goods', v: 40 + i * 12 }, { c, s: 'Services', v: small + i }]) },
    semantic_types: { c: 'Category', s: 'Category', v: { semanticType: 'Amount', unit: 'USD' } },
    chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: 'c', y: 'v', color: 's' }, baseSize: { width: 420, height: 300 }, ...(props ? { chartProperties: props } : {}) },
    theme_spec: theme,
  }) as any;
  const totalsLayer = (spec: any) => (spec.layer ?? []).find((layer: any) => layer.mark?.type === 'text' && layer.mark.fontWeight === 'bold');
  const rulerShown = (spec: any) => spec._theme.decisions.axes.y.label.show !== false;

  it('labels every segment and prints each total past its stack, with no ruler', () => {
    const spec = assembleVegaLite(stack('nyt', 30));
    expect(rulerShown(spec)).toBe(false);
    expect(totalsLayer(spec)?.transform?.[0]).toEqual({ aggregate: [{ op: 'sum', field: 'v', as: 'v' }], groupby: ['c'] });
    expect(spec._warnings.find((w: any) => w.code === 'value-labels-from-theme')?.message).toContain('each stack\'s total');
    const fig: any = assemblePlotly(stack('nyt', 30));
    expect([...fig.data.find((trace: any) => trace.mode === 'text')?.y].sort((a, b) => a - b)).toEqual([70, 83, 96, 109]);
  });

  it('keeps the ruler where a segment is too thin for its number', () => {
    const habit = assembleVegaLite(stack('nyt', 1));
    expect(countTextMarks(habit)).toBe(0);
    expect(rulerShown(habit)).toBe(true);
    // A chart that asked for the values keeps them, and the ruler reads the thin ones.
    const asked = assembleVegaLite(stack('nyt', 1, { showValueLabels: true }));
    expect(countTextMarks(asked)).toBeGreaterThan(0);
    expect(rulerShown(asked)).toBe(true);
    expect(totalsLayer(asked)).toBeUndefined();
  });

  it('prints no total on a normalized stack, whose total is the whole', () => {
    expect(totalsLayer(assembleVegaLite(stack('nyt', 30, { stackMode: 'normalize' })))).toBeUndefined();
  });

  it('prints no total where every stack prints the same one, as shares that each make 100% do', () => {
    const shares = {
      data: { values: ['North', 'South', 'East'].flatMap((c, i) => [{ c, s: 'Goods', v: 60 - i * 10 }, { c, s: 'Services', v: 40 + i * 10 }]) },
      semantic_types: { c: 'Category', s: 'Category', v: 'Percentage' },
      chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: 'c', y: 'v', color: 's' }, baseSize: { width: 420, height: 300 } },
      theme_spec: 'nyt',
    } as any;
    expect(totalsLayer(assembleVegaLite(shares))).toBeUndefined();
  });

  it('stands a key above the plot clear of totals the scale cannot give room', async () => {
    // Shares held to 0–100: the full stack's total stands past the plot's top, under the key.
    const theme = { id: 't', dataLabels: { show: 'always' }, structure: { axis: { measure: { suppressWhenValuesPrinted: true } } }, legend: { placement: ['top'], gaps: { plot: 0.5 } } };
    const shares = (services: (i: number) => number) => ({
      data: { values: ['North', 'South', 'East'].flatMap((c, i) => [{ c, s: 'Goods', v: 60 - i * 10 }, { c, s: 'Services', v: services(i) }]) },
      semantic_types: { c: 'Category', s: 'Category', v: 'Percentage' },
      chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: 'c', y: 'v', color: 's' }, baseSize: { width: 420, height: 300 } },
      theme_spec: theme,
    }) as any;
    const totalled = vegaLiteStages(shares((i) => 40 - i * 5));
    const whole = vegaLiteStages(shares((i) => 40 + i * 10));
    expect(totalsLayer(totalled.spec)).toBeDefined();
    expect(totalsLayer(whole.spec)).toBeUndefined();
    // The totals' line and its gap are added to the key's air above the plot.
    const air = (stages: any) => stages.plan.legend.layout.offsets.top;
    expect(air(totalled) - air(whole)).toBeGreaterThanOrEqual(12);
    const clean = JSON.parse(JSON.stringify(totalled.spec, (k, v) => (k.startsWith('_') ? undefined : v)));
    const view = new View(parse(compile(clean).spec), { renderer: 'none' });
    await view.runAsync();
    let keyFoot = -Infinity;
    let totalsTop = Infinity;
    const walk = (node: any) => {
      for (const item of node?.items ?? []) {
        if (node.role === 'legend') keyFoot = Math.max(keyFoot, item.bounds.y2);
        if (node.marktype === 'text' && node.role === 'mark' && item.fontWeight === 'bold') totalsTop = Math.min(totalsTop, item.bounds.y1);
        for (const child of item.items ?? []) walk(child);
      }
    };
    walk((view.scenegraph() as any).root);
    view.finalize();
    expect(totalsTop).toBeLessThan(0);
    expect(keyFoot).toBeLessThanOrEqual(totalsTop);
  });
});

describe('a house prints values by habit only where it drops the value axis for them', () => {
  const rows = (n: number, s = 1) => Array.from({ length: n }, (_, i) => Array.from({ length: s }, (_, j) => ({
    cat: `C${i + 1}`, month: `2024-${String(i + 1).padStart(2, '0')}-01`, s: `S${j + 1}`, val: 10 + ((i * 7 + j * 5) % 40),
  }))).flat();
  const chart = (chartType: string, encodings: Record<string, string>, data: any[], theme: string, props?: Record<string, unknown>) => ({
    data: { values: data },
    semantic_types: { cat: 'Category', month: 'Date', s: 'Category', val: 'Quantity' },
    chart_spec: { chartType, encodings, baseSize: { width: 640, height: 480 }, ...(props ? { chartProperties: props } : {}) },
    theme_spec: theme,
  }) as any;
  const labelled = (input: any) => countTextMarks(assembleVegaLite(input)) > 0;

  // [case, economist (keeps its axis), datawrapper (drops it, whenTheyFit), nyt (drops it, always)]
  it.each([
    ['12 bars', 'Bar Chart', { x: 'cat', y: 'val' }, rows(12), false, true, true],
    ['20 horizontal bars', 'Bar Chart', { y: 'cat', x: 'val' }, rows(20), false, true, true],
    ['bars along time', 'Bar Chart', { x: 'month', y: 'val' }, rows(6), false, false, true],
    ['grouped bars', 'Grouped Bar Chart', { x: 'cat', y: 'val', group: 's' }, rows(4, 2), false, false, true],
    ['a stack of 3', 'Stacked Bar Chart', { x: 'cat', y: 'val', color: 's' }, rows(4, 3), false, true, true],
    ['a stack of 5', 'Stacked Bar Chart', { x: 'cat', y: 'val', color: 's' }, rows(4, 5), false, false, true],
    ['a pie of 4', 'Pie Chart', { color: 'cat', size: 'val' }, rows(4), true, true, true],
    ['a pie of 8', 'Pie Chart', { color: 'cat', size: 'val' }, rows(8), false, false, true],
  ])('%s', (_name, chartType, encodings, data, economist, datawrapper, nyt) => {
    expect(labelled(chart(chartType, encodings, data, 'economist')), 'economist').toBe(economist);
    expect(labelled(chart(chartType, encodings, data, 'datawrapper')), 'datawrapper').toBe(datawrapper);
    expect(labelled(chart(chartType, encodings, data, 'nyt')), 'nyt').toBe(nyt);
    // The habit narrows; the chart can still ask.
    expect(labelled(chart(chartType, encodings, data, 'economist', { showValueLabels: true })), 'asked').toBe(true);
  });
});

describe('showValueLabels without a theme', () => {
  it('is offered on a plain bar chart, defaulting to off', () => {
    const opt = option(barChart(12, undefined), 'showValueLabels');
    expect(opt?.applicable).toBe(true);
    expect(opt?.value).toBe(false);
  });

  it('prints the numbers when asked, with no house in sight', () => {
    expect(countTextMarks(assembleVegaLite(barChart(12, undefined)))).toBe(0);
    expect(countTextMarks(assembleVegaLite(barChart(12, undefined, { showValueLabels: true }))))
      .toBeGreaterThan(0);
  });

  it('obeys the same density ceiling as a house does', () => {
    expect(option(barChart(130, undefined), 'showValueLabels')?.applicable).toBe(false);
    expect(countTextMarks(assembleVegaLite(barChart(130, undefined, { showValueLabels: true })))).toBe(0);
  });

  it('leaves an untouched chart exactly as it was', () => {
    // The default is silence, so simply grounding the neutral house must not
    // put a single mark on a chart nobody asked to label.
    const strip = (s: any) => { const { _theme, _options, _warnings, ...rest } = s; return JSON.stringify(rest); };
    const untouched = strip(assembleVegaLite(barChart(12, undefined)));
    const explicitOff = strip(assembleVegaLite(barChart(12, undefined, { showValueLabels: false })));
    expect(explicitOff).toBe(untouched);
  });

  it('does not leak a _theme onto a chart that named no house', () => {
    expect((assembleVegaLite(barChart(12, undefined)) as any)._theme).toBeUndefined();
    expect((assembleVegaLite(barChart(12, undefined, { showValueLabels: true })) as any)._theme)
      .toBeUndefined();
  });
});

describe('an empty ThemeSpec is the neutral house, not an error', () => {
  it('grounds instead of throwing', () => {
    expect(() => assembleVegaLite({ ...barChart(12, undefined), theme_spec: {} } as any)).not.toThrow();
  });

  it('is a real theme, so it reports itself', () => {
    const spec = assembleVegaLite({ ...barChart(12, undefined), theme_spec: {} } as any) as any;
    expect(spec._theme?.id).toBe('flint');
  });
});

describe('showValueLabels on templates that print their own labels', () => {
  const waterfall = (props?: Record<string, unknown>) => ({
    data: {
      values: Array.from({ length: 12 }, (_, i) => ({
        step: `S${i + 1}`, delta: (i % 3 === 0 ? -1 : 1) * (5 + i),
      })),
    },
    semantic_types: { step: 'nominal', delta: 'quantitative' },
    chart_spec: {
      chartType: 'Waterfall Chart',
      encodings: { x: 'step', y: 'delta' },
      baseSize: { width: 600, height: 380 },
      ...(props ? { chartProperties: props } : {}),
    },
  }) as any;

  const heatmap = (props?: Record<string, unknown>) => ({
    data: {
      values: Array.from({ length: 12 }, (_, i) => ({
        row: `R${i % 4}`, col: `C${Math.floor(i / 4)}`, val: (i * 13) % 50,
      })),
    },
    semantic_types: { row: 'nominal', col: 'nominal', val: 'quantitative' },
    chart_spec: {
      chartType: 'Heatmap',
      encodings: { x: 'col', y: 'row', color: 'val' },
      baseSize: { width: 600, height: 380 },
      ...(props ? { chartProperties: props } : {}),
    },
  }) as any;

  for (const [name, build] of [['waterfall', waterfall], ['heatmap', heatmap]] as const) {
    it(`${name} answers to the same toggle`, () => {
      expect(countTextMarks(assembleVegaLite(build({ showValueLabels: true })))).toBeGreaterThan(0);
      expect(countTextMarks(assembleVegaLite(build({ showValueLabels: false })))).toBe(0);
    });

    it(`${name} still accepts the older showTextLabels spelling`, () => {
      expect(countTextMarks(assembleVegaLite(build({ showTextLabels: true })))).toBeGreaterThan(0);
    });

    it(`${name} offers one labels control, not two`, () => {
      const shown = getChartOptions(build())
        .filter((o: any) => /label/i.test(o.key))
        .map((o: any) => o.key);
      expect(shown).toEqual(['showValueLabels']);
    });
  }

  it('keeps heatmap label expressions valid after swapping fields with display names', () => {
    const input = {
      data: {
        values: [
          { 'Product Group': 'North', 'Sales Month': 'Jan', 'Gross Margin %': 62 },
          { 'Product Group': 'South', 'Sales Month': 'Jan', 'Gross Margin %': 37 },
        ],
      },
      semantic_types: {
        'Product Group': 'Category',
        'Sales Month': 'Month',
        'Gross Margin %': 'Percentage',
      },
      chart_spec: {
        chartType: 'Heatmap',
        encodings: {
          x: 'Sales Month',
          y: 'Product Group',
          color: 'Gross Margin %',
        },
        chartProperties: {
          arrange: 'flip:x-y',
          showValueLabels: true,
        },
      },
      theme_spec: 'cartoon',
    } as any;

    const spec = assembleVegaLite(input) as any;
    const text = spec.layer.find((layer: any) => layer.mark?.type === 'text');
    expect(text.encoding.x.field).toBe('Product Group');
    expect(text.encoding.y.field).toBe('Sales Month');
    const conditions = Array.isArray(text.encoding.color.condition)
      ? text.encoding.color.condition
      : [text.encoding.color.condition];
    const contrastTest = conditions.map((condition: any) => condition.test).join(' ');
    expect(contrastTest)
      .toContain('datum["Gross Margin %"]');
    expect(contrastTest)
      .not.toContain('datum.Gross Margin %');
  });

  it('is withheld where the template already writes its own text', () => {
    // A rose prints its own text on the marks, so the label layer stands down.
    // Offering a toggle there would be offering a control that changes nothing.
    const rose = (props?: Record<string, unknown>) => ({
      data: { values: bars(6) },
      semantic_types: { cat: 'nominal', val: 'quantitative' },
      chart_spec: {
        chartType: 'Rose Chart',
        encodings: { x: 'cat', y: 'val' },
        baseSize: { width: 600, height: 380 },
        ...(props ? { chartProperties: props } : {}),
      },
    }) as any;
    expect(option(rose(), 'showValueLabels')?.applicable).toBe(false);
    // ...and it is withheld precisely because it would be inert.
    const strip = (s: any) => { const { _theme, _options, _warnings, ...rest } = s; return JSON.stringify(rest); };
    expect(strip(assembleVegaLite(rose({ showValueLabels: true }))))
      .toBe(strip(assembleVegaLite(rose({ showValueLabels: false }))));
  });
});

/**
 * Bars that share a band — grouped and stacked.
 *
 * Both divide the room a single bar would have had, and each divides it a
 * different way, so each needs its own fit test:
 *
 *   - a *grouped* bar splits the band across the categorical axis, so the room
 *     for a number is the band over the series count. The applicability test
 *     used to read the whole band while the renderer read the slot, so between
 *     those two readings the control was offered on charts that then printed
 *     nothing; the horizontal case had no slot test at all and printed a
 *     hundred-odd clipped numbers over each other.
 *   - a *stacked* bar keeps the whole band but splits the measure axis, so
 *     what has to hold a line of text is each segment's own thickness. The
 *     number goes in the middle of the segment: at the edge it reads as the
 *     running total, which is why stacks went unlabelled before.
 */
describe('value labels on bars that share a band', () => {
  const grid = (cats: number, series: number, value: (c: number, s: number) => number) => {
    const out: any[] = [];
    for (let c = 0; c < cats; c++) {
      for (let s = 0; s < series; s++) out.push({ cat: `C${c + 1}`, grp: `S${s + 1}`, val: value(c, s) });
    }
    return out;
  };
  const spread = (c: number, s: number) => 10 + ((c * 7 + s * 13) % 60);

  const sharedBar = (
    chartType: 'Grouped Bar Chart' | 'Stacked Bar Chart',
    cats: number,
    series: number,
    opts: { horizontal?: boolean; props?: Record<string, unknown>; value?: (c: number, s: number) => number } = {},
  ) => ({
    data: { values: grid(cats, series, opts.value ?? spread) },
    semantic_types: { cat: 'nominal', grp: 'nominal', val: 'quantitative' },
    chart_spec: {
      chartType,
      encodings: chartType === 'Grouped Bar Chart'
        ? (opts.horizontal ? { y: 'cat', x: 'val', group: 'grp' } : { x: 'cat', y: 'val', group: 'grp' })
        : (opts.horizontal ? { y: 'cat', x: 'val', color: 'grp' } : { x: 'cat', y: 'val', color: 'grp' }),
      baseSize: { width: 800, height: 420 },
      ...(opts.props ? { chartProperties: opts.props } : {}),
    },
    theme_spec: 'nyt',
  }) as any;

  /** The synthetic label layer, wherever it ended up. */
  const labelLayer = (spec: any): any => {
    let found: any;
    const walk = (node: any) => {
      if (!node || typeof node !== 'object' || found) return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      const mark = typeof node.mark === 'string' ? node.mark : node.mark?.type;
      if (mark === 'text' && node.__themeSynthetic) { found = node; return; }
      for (const key of Object.keys(node)) if (key !== 'mark') walk(node[key]);
    };
    walk(spec);
    return found;
  };

  describe('grouped bars offer the control only where the slot holds the number', () => {
    for (const horizontal of [false, true]) {
      const way = horizontal ? 'horizontal' : 'vertical';

      it(`${way}: a roomy grid both offers and prints`, () => {
        const input = sharedBar('Grouped Bar Chart', 4, 3, { horizontal });
        expect(option(input, 'showValueLabels')?.applicable).toBe(true);
        const on = sharedBar('Grouped Bar Chart', 4, 3, { horizontal, props: { showValueLabels: true } });
        expect(countTextMarks(assembleVegaLite(on))).toBeGreaterThan(0);
      });

      it(`${way}: a crowded grid withholds the control rather than offering it inert`, () => {
        // 20 categories x 6 series leaves each bar a few pixels: the numbers
        // would overlap and clip. The control must be withheld *and* silent —
        // offering it while printing nothing is the bug this pins down.
        const input = sharedBar('Grouped Bar Chart', 20, 6, { horizontal });
        expect(option(input, 'showValueLabels')?.applicable).toBe(false);
        const on = sharedBar('Grouped Bar Chart', 20, 6, { horizontal, props: { showValueLabels: true } });
        expect(countTextMarks(assembleVegaLite(on))).toBe(0);
      });
    }
  });

  describe('stacked bars label each segment, in the middle of it', () => {
    it('offers the control and prints a number per segment', () => {
      const input = sharedBar('Stacked Bar Chart', 6, 3);
      expect(option(input, 'showValueLabels')?.applicable).toBe(true);
      const layer = labelLayer(assembleVegaLite(sharedBar('Stacked Bar Chart', 6, 3, { props: { showValueLabels: true } })));
      expect(layer).toBeTruthy();
      // Centred in the segment, not at its edge: the edge reads as the total.
      expect(layer.encoding.y.stack).toBeTruthy();
      expect(layer.encoding.y.bandPosition).toBe(0.5);
      expect(layer.mark.baseline).toBe('middle');
    });

    it('stacks its labels in the same order as the bars', () => {
      // Vega-Lite reads stack order off the colour field, which the label
      // layer does not carry; without a stated order every number lands on a
      // neighbour's segment. One order — the series from the base outward, as a
      // position in a stated sequence — is stated on the bars and the labels alike.
      for (const horizontal of [false, true]) {
        const spec: any = assembleVegaLite(
          sharedBar('Stacked Bar Chart', 6, 3, { horizontal, props: { showValueLabels: true } }));
        const label = labelLayer(spec);
        expect(label.encoding.order).toMatchObject({ field: '__flintStackOrder', sort: 'ascending' });
        const calc = (node: any) => node.transform?.find((t: any) => t.as === '__flintStackOrder')?.calculate;
        const bar = (spec.layer ?? [spec]).find((n: any) => (n.mark?.type ?? n.mark) === 'bar');
        expect(calc(label)).toBe(calc(bar));
      }
    });

    it('takes the order from the domain the bars stack by, not the alphabet', () => {
      // A Likert scale is pinned to its own order — "A great deal", "Some",
      // "Not much", "None at all" — which is not alphabetical. Sorting the
      // colour field instead put every number on the wrong segment: `Some`
      // sorts last but stacks second.
      const responses = ['A great deal', 'Some', 'Not much', 'None at all'];
      const values = [['Scientists', [39, 45, 12, 4]], ['Congress', [8, 30, 38, 24]]] as [string, number[]][];
      const spec: any = assembleVegaLite({
        data: {
          values: values.flatMap(([Institution, vals]) =>
            responses.map((Response, i) => ({ Institution, Response, Share: vals[i] }))),
        },
        semantic_types: { Institution: 'Category', Response: 'Category', Share: 'Quantity' },
        chart_spec: {
          chartType: 'Stacked Bar Chart',
          encodings: { x: 'Share', y: 'Institution', color: 'Response' },
          baseSize: { width: 600, height: 380 },
          chartProperties: { showValueLabels: true },
        },
        theme_spec: 'swiss',
      } as any);
      const bar = (spec.layer ?? []).find((l: any) => (l.mark?.type ?? l.mark) === 'bar');
      const domain = bar.encoding.color.scale.domain;
      expect(domain).toEqual(responses);
      // The label layer indexes into exactly that domain.
      const order = (labelLayer(spec).transform ?? [])
        .find((t: any) => t.as === '__flintStackOrder');
      expect(order).toBeTruthy();
      expect(order.calculate).toContain(JSON.stringify(domain));
    });

    it('stacks an ordinal series in its own order, the bars and their numbers both', async () => {
      // Vega-Lite orders a stack by the colour domain only for a nominal colour; an ordinal one
      // (an ordered series drawn as a graded ramp) stacked alphabetically, `11+` second, while
      // the legend and the numbers kept the stated order.
      const groups = ['1', '2–3', '4–6', '7–10', '11+'];
      for (const horizontal of [false, true]) {
        const val = { field: 'n' };
        const decade = { field: 'decade', type: 'ordinal' };
        const spec = assembleVegaLite({
          data: { values: ['1990s', '2000s'].flatMap((d, i) => groups.map((g, j) => ({ decade: d, group: g, n: 10 + i + j }))) },
          semantic_types: { decade: 'Category', group: { semanticType: 'Category', sortOrder: groups }, n: 'Count' },
          chart_spec: {
            chartType: 'Stacked Bar Chart',
            encodings: {
              x: horizontal ? val : decade, y: horizontal ? decade : val,
              color: { field: 'group', type: 'ordinal', sortBy: JSON.stringify(groups) },
            },
            baseSize: { width: 600, height: 500 },
            chartProperties: { showValueLabels: true },
          },
        });
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        await view.runAsync();
        const at: Record<string, [string, number][]> = { rect: [], text: [] };
        const walk = (scene: any) => {
          for (const item of scene.items ?? []) {
            if (item.datum?.decade === '1990s' && at[scene.marktype]) {
              at[scene.marktype].push([item.datum.group, horizontal ? item.x : item.y + (item.height ?? 0) / 2]);
            }
            for (const child of item.items ?? []) walk(child);
          }
        };
        walk((view.scenegraph() as any).root);
        const read = (marks: [string, number][]) => [...marks].sort((a, b) => a[1] - b[1]).map(([group]) => group);
        // First in the order stands on the baseline: at the foot of a column (read top-down, last) and the start of a row.
        const expected = horizontal ? groups : [...groups].reverse();
        expect(read(at.rect)).toEqual(expected);
        expect(read(at.text)).toEqual(expected);
      }
    });

    it('picks the ink per segment, so a dark series does not swallow its number', () => {
      // Swiss puts a near-black in its categorical palette and prints its
      // labels in a near-black ink: on that one series the number vanished.
      // One ink cannot serve a palette, so the label carries its own colour
      // scale over the same field — same sort, so the domains line up — and
      // each entry is the ink readable on the matching fill.
      const responses = ['A great deal', 'Some', 'Not much', 'None at all'];
      const spec: any = assembleVegaLite({
        data: {
          values: [['Scientists', [39, 45, 12, 4]], ['Congress', [8, 30, 38, 24]]]
            .flatMap(([Institution, vals]: any) =>
              responses.map((Response, i) => ({ Institution, Response, Share: vals[i] }))),
        },
        semantic_types: { Institution: 'Category', Response: 'Category', Share: 'Quantity' },
        chart_spec: {
          chartType: 'Stacked Bar Chart',
          encodings: { x: 'Share', y: 'Institution', color: 'Response' },
          baseSize: { width: 600, height: 380 },
          chartProperties: { showValueLabels: true },
        },
        theme_spec: 'swiss',
      } as any);
      const bar = (spec.layer ?? []).find((l: any) => (l.mark?.type ?? l.mark) === 'bar');
      const fills: string[] = bar.encoding.color.scale.range;
      const inks: string[] = labelLayer(spec).encoding.color.scale.range;
      expect(inks.length).toBe(fills.length);
      // Not one ink repeated: the palette spans light and dark, so the inks
      // must too, or one of them is sitting on its own colour.
      expect(new Set(inks).size).toBeGreaterThan(1);
      // And the two scales must not be merged into one by Vega-Lite, or the
      // fill range wins and the number is painted its own background.
      expect(spec.resolve?.scale?.color).toBe('independent');
    });

    it('drops the number from segments too thin to hold it', () => {
      // One series is a sliver against the others; it cannot carry a line of
      // text, so it is hidden by opacity — not dropped, which would restack
      // the surviving labels onto the wrong segments.
      const sliver = (_c: number, s: number) => (s === 0 ? 1 : 60);
      const layer = labelLayer(assembleVegaLite(
        sharedBar('Stacked Bar Chart', 6, 3, { props: { showValueLabels: true }, value: sliver })));
      expect(layer.encoding.opacity?.condition?.test).toBeTruthy();
      expect(layer.encoding.opacity.value).toBe(0);
    });

    it('prints shares, not raw values, when the stack is normalized', () => {
      // The axis is a percentage and the segment's length *is* its share, so a
      // raw value there would name a quantity the chart does not draw.
      const layer = labelLayer(assembleVegaLite(sharedBar('Stacked Bar Chart', 6, 3, {
        props: { stackMode: 'normalize', showValueLabels: true },
      })));
      expect(layer.encoding.text.format).toBe('.0%');
      expect(JSON.stringify(layer.transform)).toContain('joinaggregate');
    });

    it('withholds the control when the bars are narrower than the number', () => {
      // A stacked bar cannot move a too-wide number above itself the way a
      // single-series bar can — above the bar is the top of the whole stack.
      const wide = (c: number, s: number) => 1234567 + c * 100000 + s * 70000;
      const input = sharedBar('Stacked Bar Chart', 20, 4, { value: wide, props: { valueFormat: 'raw' } });
      expect(option(input, 'showValueLabels')?.applicable).toBe(false);
      const on = sharedBar('Stacked Bar Chart', 20, 4, {
        value: wide, props: { valueFormat: 'raw', showValueLabels: true },
      });
      expect(countTextMarks(assembleVegaLite(on))).toBe(0);
    });
  });

  describe('a ribbon is not a set of marks', () => {
    const stackedArea = (normalized: boolean) => {
      const values = ([[1990, [4430, 1780, 2160]], [2000, [5990, 2760, 2620]],
        [2010, [8670, 4760, 3440]], [2020, [9420, 6270, 4360]]] as [number, number[]][])
        .flatMap(([Year, vals]) => ['Coal', 'Gas', 'Hydro']
          .map((Source, i) => ({ Year, Source, TWh: vals[i] })));
      return {
        data: { values },
        semantic_types: { Year: 'Year', Source: 'Category', TWh: 'Quantity' },
        chart_spec: {
          chartType: 'Area Chart',
          encodings: { x: 'Year', y: 'TWh', color: 'Source' },
          baseSize: { width: 600, height: 380 },
          ...(normalized ? { chartProperties: { stackMode: 'normalize' } } : {}),
        },
        theme_spec: 'swiss',
      } as any;
    };

    it('does not print values on a normalized stacked area', () => {
      // `isPartToWhole` is true here — a normalized stack *is* parts of a
      // whole — but that test was written for wedges, which have a slot each.
      // An area is one continuous ribbon: the numbers land on the vertices,
      // which are sampling points rather than marks to read off one at a
      // time. Worse, on a normalized chart the axis is a percentage while the
      // number is a raw total, so it names a quantity nothing on the chart
      // draws.
      const spec: any = assembleVegaLite(stackedArea(true));
      expect(spec._theme?.decisions?.dataLabels?.possible).toBe(false);
      expect(countTextMarks(spec)).toBe(0);
    });

    it('does not print them on a plain stacked area either', () => {
      const spec: any = assembleVegaLite(stackedArea(false));
      expect(countTextMarks(spec)).toBe(0);
    });

    it('withholds the toggle rather than offering it inert', () => {
      const offered = getChartOptions(stackedArea(true)).map((o: any) => o.key);
      expect(offered).not.toContain('showValueLabels');
    });
  });
});

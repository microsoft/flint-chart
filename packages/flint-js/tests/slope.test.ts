// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleVegaLite, assembleECharts, assembleChartjs } from '../src';
import {
  genSlopeTests,
  genEChartsSlopeTests,
  genChartJsSlopeTests,
} from '../src/test-data';
import type { TestCase } from '../src/test-data/types';

/**
 * Slope Chart (slopegraph) on the Vega-Lite, ECharts and Chart.js backends.
 *
 * A slopegraph draws one straight line per category connecting that category's
 * value at exactly TWO periods, with a point at each end; the read is the slope
 * (direction of change) and the crossovers between categories. These tests
 * assert the invariants that make a chart a slopegraph on each backend:
 *   - exactly two x positions (the two periods);
 *   - one line / series / dataset per category;
 *   - straight segments (linear interpolation, never smoothed);
 *   - points shown at both ends;
 *   - the period axis is discrete and the value axis quantitative.
 * Plus a sweep asserting every bundled gallery example compiles per backend.
 */

/** Convert a gallery TestCase into the assembler input shape. */
function toInput(tc: TestCase) {
  const encodings: Record<string, string> = {};
  for (const [channel, item] of Object.entries(tc.encodingMap)) {
    const field = tc.fields.find((f) => f.id === (item as any).fieldID);
    if (field) encodings[channel] = field.name;
  }
  const semantic_types: Record<string, string> = {};
  for (const [name, meta] of Object.entries(tc.metadata)) {
    semantic_types[name] = meta.semanticType;
  }
  return {
    data: { values: tc.data },
    semantic_types,
    chart_spec: {
      chartType: tc.chartType,
      encodings,
      baseSize: { width: 500, height: 300 },
      ...(tc.chartProperties ? { chartProperties: tc.chartProperties } : {}),
    },
  };
}

const byTitle = (tcs: TestCase[], title: string) =>
  tcs.find((t) => t.title === title)!;

/** The unit that draws the lines: the spec itself, or its line layer (a slope draws its ruler or labels in layers). */
const lineOf = (spec: any) => (spec.mark ? spec : spec.layer.find((layer: any) => layer.mark?.type === 'line'));

describe('Vega-Lite Slope chart', () => {
  const cases = genSlopeTests();
  const basic = byTitle(cases, 'Two periods × 5 products + Color (basic)');
  const spec = assembleVegaLite(toInput(basic)) as any;

  it('draws a straight line with points at both ends', () => {
    expect(lineOf(spec).mark.type).toBe('line');
    expect(lineOf(spec).mark.point).toBe(true);
    // Straight segments — never monotone / smooth for a slopegraph.
    expect(lineOf(spec).mark.interpolate).toBe('linear');
  });

  it('renders the period axis as a discrete band with exactly two positions', () => {
    expect(['ordinal', 'nominal']).toContain(lineOf(spec).encoding.x.type);
    expect(Array.isArray(lineOf(spec).encoding.x.sort)).toBe(true);
    expect(lineOf(spec).encoding.x.sort).toHaveLength(2);
  });

  it('puts value on a quantitative y-axis and one line per category via color', () => {
    expect(lineOf(spec).encoding.y.type).toBe('quantitative');
    expect(lineOf(spec).encoding.color.type).toBe('nominal');
    expect(lineOf(spec).encoding.color.field).toBe('Product');
  });

  it('orders temporal (year) periods left → right as a discrete two-band axis', () => {
    const temporal = byTitle(
      cases,
      'Temporal years × 8 companies + Color (crossings)',
    );
    const tspec = assembleVegaLite(toInput(temporal)) as any;
    expect(['ordinal', 'nominal']).toContain(lineOf(tspec).encoding.x.type);
    expect(lineOf(tspec).encoding.x.sort).toEqual(['2018', '2023']);
  });

  it('lets the value axis span negatives for zero-crossing data', () => {
    const neg = byTitle(
      cases,
      'Two periods × 6 regions + Color (zero-crossing values)',
    );
    const nspec = assembleVegaLite(toInput(neg)) as any;
    expect(lineOf(nspec).encoding.y.type).toBe('quantitative');
    expect(lineOf(nspec).encoding.x.sort).toEqual(['Q1', 'Q4']);
  });

  it('facets into small multiples with a column encoding', () => {
    const facet = byTitle(
      cases,
      'Two periods × 4 products + Color, faceted by Segment',
    );
    const fspec = assembleVegaLite(toInput(facet)) as any;
    // A column encoding surfaces as a Vega-Lite facet (encoding.facet /
    // encoding.column) or a facet/spec wrapper depending on layout.
    const hasFacet =
      !!fspec.encoding?.facet ||
      !!fspec.encoding?.column ||
      !!fspec.facet ||
      !!fspec.spec?.encoding;
    expect(hasFacet).toBe(true);
    // The slope marks survive faceting: still a straight line with points.
    expect(fspec.mark?.type ?? fspec.spec?.mark?.type).toBe('line');
    expect(fspec.mark?.interpolate ?? fspec.spec?.mark?.interpolate).toBe(
      'linear',
    );
  });
});

describe('ECharts Slope chart', () => {
  const cases = genEChartsSlopeTests();
  const basic = byTitle(cases, 'Two periods × 5 products + Color (basic)');
  const option = assembleECharts(toInput(basic)) as any;

  it('uses a category x-axis with exactly two positions', () => {
    expect(option.xAxis.type).toBe('category');
    expect(option.xAxis.data).toHaveLength(2);
  });

  it('draws one straight line series per category, points shown', () => {
    expect(option.series.length).toBe(5);
    for (const s of option.series) {
      expect(s.type).toBe('line');
      // Straight segments — never smooth for a slopegraph.
      expect(s.smooth).toBe(false);
      expect(s.showSymbol).toBe(true);
      expect(s.symbolSize).toBeGreaterThan(0);
      // Exactly two values, one per period.
      expect(s.data).toHaveLength(2);
    }
  });

  it('positions value on a value y-axis', () => {
    expect(option.yAxis.type).toBe('value');
  });

  it('anchors the color legend from the right so chart.resize() keeps the gutter', () => {
    // Design-canvas `left` (e.g. 422 of 534) overlaps the plot once the host
    // is wider than `_width`. `right` is the inset to the legend box edge.
    expect(option.legend.right).toBe(16);
    expect(option.legend.left).toBeUndefined();
    expect(option.legend.orient).toBe('vertical');
    expect(option.grid.right).toBeGreaterThan(option.legend.right);
    const title = (option.graphic ?? []).find(
      (g: { type?: string; style?: { fontWeight?: string } }) =>
        g.type === 'text' && g.style?.fontWeight === 'bold',
    );
    // Pinned from the right too, where its text starts over the entries.
    expect(title?.right).toBeGreaterThanOrEqual(16);
    expect(title?.left).toBeUndefined();
  });

  it('orders temporal year periods as two ordered categories', () => {
    const temporal = byTitle(
      cases,
      'Temporal years × 8 companies + Color (crossings)',
    );
    const opt = assembleECharts(toInput(temporal)) as any;
    expect(opt.xAxis.data).toEqual(['2018', '2023']);
    expect(opt.series.length).toBe(8);
  });
});

describe('Chart.js Slope chart', () => {
  const cases = genChartJsSlopeTests();
  const basic = byTitle(cases, 'Two periods × 5 products + Color (basic)');
  const config = assembleChartjs(toInput(basic)) as any;

  it('uses a category x-axis with exactly two labels', () => {
    expect(config.type).toBe('line');
    expect(config.options.scales.x.type).toBe('category');
    expect(config.data.labels).toHaveLength(2);
  });

  it('draws one straight dataset per category with visible points', () => {
    expect(config.data.datasets.length).toBe(5);
    for (const d of config.data.datasets) {
      // Straight segments + visible end points.
      expect(d.tension).toBe(0);
      expect(d.pointRadius).toBeGreaterThan(0);
      expect(d.fill).toBe(false);
      // Exactly two values, one per period.
      expect(d.data).toHaveLength(2);
    }
  });

  it('insets the two period bands so end points are not clipped', () => {
    expect(config.options.scales.x.offset).toBe(true);
  });

  it('orders temporal year periods as two ordered labels', () => {
    const temporal = byTitle(
      cases,
      'Temporal years × 8 companies + Color (crossings)',
    );
    const cfg = assembleChartjs(toInput(temporal)) as any;
    expect(cfg.data.labels).toEqual(['2018', '2023']);
    expect(cfg.data.datasets.length).toBe(8);
  });
});

describe('Slope detail channel (group without color legend)', () => {
  const detail = byTitle(
    genSlopeTests(),
    'Two periods × 6 units + Detail (no legend)',
  );

  it('Vega-Lite groups one line per category via the detail channel', () => {
    const spec = assembleVegaLite(toInput(detail)) as any;
    expect(lineOf(spec).encoding.detail?.field).toBe('Unit');
    // No color legend for a detail-grouped slopegraph.
    expect(lineOf(spec).encoding.color).toBeUndefined();
    expect(lineOf(spec).mark.interpolate).toBe('linear');
  });

  it('ECharts builds one straight line series per category from detail', () => {
    const option = assembleECharts(toInput(detail)) as any;
    expect(option.series.length).toBe(6);
    for (const s of option.series) {
      expect(s.type).toBe('line');
      expect(s.smooth).toBe(false);
      expect(s.data).toHaveLength(2);
    }
  });

  it('Chart.js builds one straight dataset per category from detail', () => {
    const config = assembleChartjs(toInput(detail)) as any;
    expect(config.data.datasets.length).toBe(6);
    for (const d of config.data.datasets) {
      expect(d.tension).toBe(0);
      expect(d.data).toHaveLength(2);
    }
  });
});

describe('Slope gallery examples compile', () => {
  for (const tc of genSlopeTests()) {
    it(`Vega-Lite: ${tc.title}`, () => {
      const spec = assembleVegaLite(toInput(tc)) as any;
      // A single mark, layers (values printed at the axes), or a faceted wrapper.
      const ok = !!spec.mark || Array.isArray(spec.layer) || !!spec.facet || !!spec.spec;
      expect(ok).toBe(true);
    });
  }
  for (const tc of genEChartsSlopeTests()) {
    it(`ECharts: ${tc.title}`, () => {
      const option = assembleECharts(toInput(tc)) as any;
      expect(option.series?.length).toBeGreaterThan(0);
      expect(option.xAxis?.data).toHaveLength(2);
    });
  }
  for (const tc of genChartJsSlopeTests()) {
    it(`Chart.js: ${tc.title}`, () => {
      const config = assembleChartjs(toInput(tc)) as any;
      expect(config.type).toBe('line');
      expect(config.data?.datasets?.length).toBeGreaterThan(0);
      expect(config.data?.labels).toHaveLength(2);
    });
  }
});

describe('Vega-Lite Slope chart as parallel axes', () => {
  // Seventeen countries' shares in two years, crowded under 30% as most are.
  const shares: Array<[string, number, number]> = [
    ['Brazil', 90, 85], ['Canada', 62, 69], ['Mexico', 23, 21], ['Italy', 19, 42], ['China', 17, 28],
    ['Spain', 16, 44], ['India', 14, 20], ['Japan', 10, 20], ['France', 13, 25], ['Germany', 6, 44],
    ['United States', 9, 20], ['Thailand', 8, 14], ['Australia', 8, 26], ['Ukraine', 7, 12],
    ['United Kingdom', 3, 43], ['Poland', 2, 18], ['South Africa', 1, 6],
  ];
  const input = (chartProperties: Record<string, unknown>, theme?: string, count = shares.length) => ({
    data: { values: shares.slice(0, count).flatMap(([country, start, end]) => [
      { country, year: '2000', share: start }, { country, year: '2020', share: end },
    ]) },
    semantic_types: { year: 'Category', share: 'Percentage', country: 'Country' },
    chart_spec: {
      chartType: 'Slope Chart',
      encodings: { x: { field: 'year' }, y: { field: 'share' }, color: { field: 'country' } },
      baseSize: { width: 600, height: 400 },
      chartProperties,
    },
    ...(theme ? { theme_spec: theme } : {}),
  });
  const labelled = assembleVegaLite(input({ showText: true, showSeriesInLabel: true }) as any) as any;
  const lineLayer = labelled.layer.find((layer: any) => layer.mark?.type === 'line');
  const labelLayers = labelled.layer.filter((layer: any) => layer.mark?.type === 'text');

  it('reads values off the labels: no value ruler, a guide at each period', () => {
    expect(lineLayer.encoding.y.axis).toBeNull();
    expect(lineLayer.encoding.x.axis).toMatchObject({ grid: true, domain: false, ticks: false });
  });

  it('places the labels it prints apart, in the order the lines meet each axis, and names a line at both ends or neither', () => {
    // Each label's place is read from two lists by its key: `[places][indexof([keys], key)]`.
    const expr: string = labelLayers[0].transform.find((step: any) => step.as === '__slopeY').calculate;
    const [, places, keys] = expr.match(/^(\[.*?\])\[indexof\((\[.*?\]), /)!;
    const placed = (JSON.parse(keys) as string[]).map((key, index) => ({ __slopeAt: key, __slopeY: (JSON.parse(places) as number[])[index] }));
    const byPeriod = (period: string) => placed.filter((row) => row.__slopeAt.endsWith(`\u0001${period}`))
      .map((row) => ({ country: row.__slopeAt.split('\u0001')[0], y: row.__slopeY }));
    const first = byPeriod('2000');
    const last = byPeriod('2020');
    expect(new Set(first.map((row) => row.country))).toEqual(new Set(last.map((row) => row.country)));
    // The biggest movers are named first; a crowded column leaves some lines unnamed.
    expect(first.map((row) => row.country)).toEqual(expect.arrayContaining(['United Kingdom', 'Germany', 'Spain', 'Italy']));
    expect(first.length).toBeLessThan(shares.length);
    const [lo, hi] = lineLayer.encoding.y.scale.domain;
    for (const column of [first, last]) {
      const period = column === first ? 0 : 1;
      const sorted = [...column].sort((a, b) => b.y - a.y);
      // In value units, one line of label is at least the label's px over the plot's px of span.
      const gaps = sorted.slice(1).map((row, index) => sorted[index].y - row.y);
      expect(Math.min(...gaps)).toBeGreaterThan(((hi - lo) / 400) * 11);
      // Order kept: a line that meets the axis higher keeps its label higher.
      const at = (country: string) => shares.find((row) => row[0] === country)![period + 1];
      const byValue = [...column].sort((a, b) => Number(at(b.country)) - Number(at(a.country)) || 0);
      byValue.slice(1).forEach((row, index) => {
        if (at(row.country) < at(byValue[index].country)) expect(row.y).toBeLessThan(byValue[index].y);
      });
    }
  });

  it('stands the value ruler on the first period axis where values are not printed: no grid across, no frame', () => {
    // Six lines, within the palette: past it the last axis carries names instead (below).
    const spec = assembleVegaLite(input({}, undefined, 6) as any) as any;
    const y = lineOf(spec).encoding.y;
    const x = lineOf(spec).encoding.x;
    expect(y.axis).toMatchObject({ grid: false, domain: false });
    // The first period sits `padding` steps in from the plot's left edge; the ruler is moved there.
    const step = typeof spec.width === 'number' ? spec.width / (1 + 2 * x.scale.padding) : spec.width.step;
    expect(y.axis.offset).toBeCloseTo(-x.scale.padding * step, 5);
    expect(x.axis).toMatchObject({ grid: true, domain: false });
    expect(spec.config.view.stroke).toBeNull();
    // The same ruler again on the last period's axis, facing out, untitled, over the shared scale.
    const mirror = spec.layer.find((layer: any) => layer.encoding?.y?.axis?.orient === 'right');
    expect(mirror.encoding.y.axis).toMatchObject({ offset: y.axis.offset, title: null, values: y.axis.values });
    expect(spec.resolve.axis.y).toBe('independent');
    expect(spec.resolve.scale?.y).not.toBe('independent');
  });

  it('heads each period axis with its name, flat, and prints ISO dates as dates', () => {
    const dates = assembleVegaLite(toInput(byTitle(genSlopeTests(), 'ISO dates × 4 countries + Color (temporal)'))) as any;
    const axis = lineOf(dates).encoding.x.axis;
    expect(axis.labelAngle).toBe(0);
    expect(axis.labelExpr).toContain('["Jan 2020","Jun 2023"]');
  });

  it('leaves the dots off every line when showPoints is off, the house end dots included', () => {
    const spec = assembleVegaLite(input({ showText: true, showPoints: false }, 'nyt') as any) as any;
    const layers = spec.layer ?? spec.spec?.layer;
    expect(layers.find((layer: any) => layer.mark?.type === 'line').mark.point).toBe(false);
    expect(layers.some((layer: any) => layer.mark?.type === 'point')).toBe(false);
  });
});

describe('Vega-Lite Slope chart past its palette', () => {
  // 25 countries; the five that rise most are C20–C24, by 28 points each.
  const rows = Array.from({ length: 25 }, (_, i) => [
    { year: '2000', country: `C${String(i).padStart(2, '0')}`, share: 10 + i },
    { year: '2020', country: `C${String(i).padStart(2, '0')}`, share: 10 + i + (i >= 20 ? 28 : i % 4) },
  ]).flat();
  const compile = (theme?: string) => assembleVegaLite({
    data: { values: rows },
    semantic_types: { year: 'Category', share: 'Percentage', country: 'Country' },
    chart_spec: { chartType: 'Slope Chart', encodings: { x: { field: 'year' }, y: { field: 'share' }, color: { field: 'country' } }, baseSize: { width: 520, height: 360 } },
    ...(theme ? { theme_spec: theme } : {}),
  } as any) as any;
  const lines = (spec: any) => spec.layer.filter((layer: any) => layer.mark?.type === 'line');
  const colourOf = (spec: any, country: string) => {
    const color = lines(spec)[1].encoding.color;
    const order: string[] = color.scale?.domain ?? color.sort;
    return color.scale.range[order.indexOf(country)];
  };

  for (const theme of [undefined, 'nyt']) {
    it(`colours the biggest changes, draws them in front and names them (${theme ?? 'no theme'})`, () => {
      const spec = compile(theme);
      const [context, front] = lines(spec);
      // The grey context first, the coloured lines over it.
      expect(context.transform.at(-1).filter).toMatch(/^!\(/);
      expect(front.transform.at(-1).filter).toContain('"C24"');
      expect(context.mark.point).toBe(false);
      // The risers take the palette's first inks; the small movers share the overflow ink.
      const grey = colourOf(spec, 'C00');
      for (const riser of ['C20', 'C21', 'C22', 'C23', 'C24']) expect(colourOf(spec, riser)).not.toBe(grey);
      expect(colourOf(spec, 'C01')).toBe(grey);
      // No key: the names at the axes say which line is which; every coloured line is named, no grey one is.
      expect(lines(spec).every((layer: any) => layer.encoding.color.legend === null)).toBe(true);
      const labels = spec.layer.find((layer: any) => layer.mark?.type === 'text');
      const keys: string = labels.transform.find((step: any) => step.as === '__slopeY').calculate;
      for (const riser of ['C20', 'C21', 'C22', 'C23', 'C24']) expect(keys).toContain(riser);
      expect(keys).not.toContain('"C00');
    });
  }
});


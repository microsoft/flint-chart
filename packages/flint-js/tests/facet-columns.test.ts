// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * The `facetColumns` chart property: an interactive control that overrides the
 * auto-computed number of facet columns for a column-wrapped facet. It is a
 * LAYOUT-level option (read raw off chart_spec.chartProperties, honored by
 * every backend's assembler via effectiveOptions.facetColumns) rather than a
 * per-template mark property.
 */

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite, assemblePlotly, getChartOptions } from '../src';

const REGIONS = ['N', 'S', 'E', 'W', 'C', 'Co', 'NE', 'SW'];
const MONTHS = ['Jan', 'Feb', 'Mar'];

function facetedRows() {
  const rows: any[] = [];
  for (const r of REGIONS) for (const m of MONTHS) rows.push({ Region: r, Month: m, Sales: 50 });
  return rows;
}

function makeInput(facetColumns?: number) {
  return {
    data: { values: facetedRows() },
    semantic_types: { Region: 'Category', Month: 'Category', Sales: 'Quantity' },
    chart_spec: {
      chartType: 'Bar Chart',
      encodings: { x: 'Month', y: 'Sales', column: 'Region' },
      baseSize: { width: 600, height: 400 },
      ...(facetColumns != null ? { chartProperties: { facetColumns } } : {}),
    },
  } as any;
}

/** Count the distinct facet-column positions in a Plotly figure's xaxis domains. */
function plotlyColumnCount(spec: any): number {
  const lefts = Object.keys(spec.layout)
    .filter((k) => /^xaxis/.test(k))
    .map((k) => spec.layout[k].domain?.[0])
    .filter((v: any) => v != null)
    .map((v: number) => +v.toFixed(3));
  return new Set(lefts).size;
}

describe('facetColumns property', () => {
  it('surfaces as a getChartOptions control for a column-wrapped facet', () => {
    const opt = getChartOptions(makeInput()).find((o) => o.key === 'facetColumns');
    expect(opt).toBeTruthy();
    expect(opt!.applicable).toBe(true);
    expect((opt as any).type).toBe('continuous');
    expect((opt as any).min).toBe(1);
    expect((opt as any).max).toBe(REGIONS.length);
    // Default (no override) seeds from the auto grid — all 8 fit in one row.
    expect(opt!.value).toBe(REGIONS.length);
  });

  it('is NOT offered without a column facet', () => {
    const noFacet = {
      data: { values: [{ Month: 'Jan', Sales: 1 }, { Month: 'Feb', Sales: 2 }] },
      semantic_types: { Month: 'Category', Sales: 'Quantity' },
      chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Month', y: 'Sales' } },
    } as any;
    expect(getChartOptions(noFacet).find((o) => o.key === 'facetColumns')).toBeUndefined();
  });

  it('overrides the Vega-Lite facet column count', () => {
    const auto = assembleVegaLite(makeInput()) as any;
    expect(auto.encoding.facet.columns).toBe(REGIONS.length); // one row

    expect((assembleVegaLite(makeInput(2)) as any).encoding.facet.columns).toBe(2);
    expect((assembleVegaLite(makeInput(3)) as any).encoding.facet.columns).toBe(3);
    // Clamped to the distinct column count.
    expect((assembleVegaLite(makeInput(99)) as any).encoding.facet.columns).toBe(REGIONS.length);
  });

  it('overrides the Plotly facet grid column count (canvas grows with rows)', () => {
    expect(plotlyColumnCount(assemblePlotly(makeInput()))).toBe(REGIONS.length);
    expect(plotlyColumnCount(assemblePlotly(makeInput(2)))).toBe(2);
    expect(plotlyColumnCount(assemblePlotly(makeInput(3)))).toBe(3);
  });

  it.each([false, true])('keeps start and end labels inside every column, an empty slot\'s too (string ticks: %s)', async (stringTicks) => {
    for (const { panels, width } of [{ panels: 11, width: 932 }, { panels: 12, width: 932 }, { panels: 11, width: 600 }]) {
      const spec = assembleVegaLite({
        data: {
          values: Array.from({ length: panels }, (_, panel) =>
            Array.from({ length: 241 }, (_, month) => ({
              item: `Item ${panel}`,
              date: new Date(Date.UTC(2005, 7 + month)).toISOString().slice(0, 10),
              value: month + panel,
            }))).flat(),
        },
        semantic_types: { item: 'Category', date: 'Date', value: 'Number' },
        chart_spec: {
          chartType: 'Line Chart',
          encodings: { x: 'date', y: 'value', column: 'item' },
          baseSize: { width, height: 553 },
          canvasSize: { width, height: 553 },
          chartProperties: { facetColumns: 4, showPoints: false },
        },
        field_display_names: { item: ' ', date: ' ', value: ' ' },
        theme_spec: { extends: 'nyt', type: { axisLabel: { size: 12 } }, legend: { show: 'never' } },
      });
      const compiled: any = compile(spec).spec;
      if (stringTicks) {
        const visit = (group: any): void => {
          for (const axis of group.axes ?? []) {
            const text = axis.encode?.labels?.update?.text;
            if (axis.scale !== 'x' || typeof text?.signal !== 'string') continue;
            // A host may transport Date values as ISO strings rather than Date objects.
            text.signal = text.signal.replaceAll('datum.value', 'utcFormat(datum.value, "%Y-%m-%dT%H:%M:%S.%LZ")');
          }
          for (const child of group.marks ?? []) if (child.type === 'group') visit(child);
        };
        visit(compiled);
      }
      const view = new View(parse(compiled), { renderer: 'none' });
      try {
        await view.runAsync();
        // Every column's footer labels its axis, under a short last row's empty slot too, as Vega-Lite sets it.
        // Each column's labelled x axis: a shared footer under a full last row, else the axis its own
        // last panel draws (the others' set to nothing).
        const footers: any[][] = [];
        const widths: number[] = [];
        const visit = (item: any, labels?: any[], width?: number): void => {
          const role = item.mark?.role;
          if (role === 'column-footer' || (role === 'axis' && item.orient === 'bottom' && width !== undefined)) {
            labels = [];
            footers.push(labels);
            widths.push(role === 'column-footer' ? item.width : width!);
          }
          if (labels && role === 'axis-label' && item.opacity !== 0 && item.fontSize > 0 && item.text) labels.push(item);
          const cell = item.mark?.marktype === 'group' && /cell$/.test(item.mark?.name ?? '') ? item.width : width;
          for (const child of item.items ?? []) visit(child, labels, cell);
        };
        visit((view.scenegraph() as any).root);
        for (let index = footers.length - 1; index >= 0; index--) if (!footers[index].length) { footers.splice(index, 1); widths.splice(index, 1); }
        expect(footers).toHaveLength(4);
        for (const [index, labels] of footers.entries()) {
          expect(labels[0].text).toBe('2005');
          expect(labels.at(-1).text).toBe('2025');
          expect(Number(labels[0].datum.value)).toBe(Date.UTC(2005, 7, 1));
          expect(Number(labels.at(-1).datum.value)).toBe(Date.UTC(2025, 7, 1));
          expect(labels.length).toBeGreaterThanOrEqual(2);
          expect(labels[0].bounds.x1).toBeGreaterThanOrEqual(0);
          expect(labels.at(-1).bounds.x2).toBeLessThanOrEqual(widths[index]);
          for (let index = 1; index < labels.length; index++) {
            expect(labels[index].bounds.x1 - labels[index - 1].bounds.x2).toBeGreaterThanOrEqual(2);
          }
        }
      } finally {
        view.finalize();
      }
    }
  });

});

describe('the shape of a faceted line chart', () => {
    it('banks each panel on its own slopes, not on jumps from one panel to the next', async () => {
        const { vegaLiteStages } = await import('../src/vegalite/assemble');
        // Twelve rising lines, each in its own panel; across panels, the values at one date sit far apart.
        const values = Array.from({ length: 12 }, (_, panel) => Array.from({ length: 241 }, (_, month) => ({
            item: `Item ${panel}`,
            date: new Date(Date.UTC(2005, 7 + month)).toISOString().slice(0, 10),
            change: month * (0.15 + (12 - panel) * 0.06) + Math.sin(month / 6) * (panel + 1),
        }))).flat();
        const { plan } = vegaLiteStages({
            data: { values },
            semantic_types: { item: 'Category', date: 'Date', change: 'Quantity' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'date', y: 'change', column: 'item' }, baseSize: { width: 932, height: 553 }, chartProperties: { facetColumns: 4 } },
        } as any);
        const { subplotWidth, subplotHeight } = plan.layout as any;
        // Read as one series, the jumps banked every panel to the 3:1 cap (213 × 74 of a 156 px row).
        expect(subplotWidth / subplotHeight).toBeLessThan(2);
    });
});

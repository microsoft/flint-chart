// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleCanvasXpress } from '../src';
import { cxGetTemplateDef } from '../src/canvasxpress/templates';
import { textWidth } from '../src/core/text-width';

const months = ['2024-01-01', '2024-02-01', '2024-03-01', '2024-04-01', '2024-05-01', '2024-06-01'];
const rows = months.flatMap((d, i) => ['N', 'S'].map((r) => ({
  d, r, rate: 0.1 + 0.07 * i + (r === 'S' ? 0.15 : 0), price: 1200 + i * 310 + (r === 'S' ? 400 : 0),
})));
const semantic_types = { d: 'Date', r: 'Category', rate: 'Percentage', price: 'Price' };

function assemble(chartType: string, encodings: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return assembleCanvasXpress({
    data: { values: rows }, semantic_types,
    chart_spec: { chartType, encodings, baseSize: { width: 380, height: 260 }, ...extra },
  } as any) as any;
}

const products = Array.from({ length: 14 }, (_, i) => ({
  product: 'Product name number ' + i, revenue: 1200000 + i * 350000, region: ['N', 'S', 'E'][i % 3],
}));

function bar(color: unknown) {
  return assembleCanvasXpress({
    data: { values: products },
    semantic_types: { product: 'Category', revenue: 'Revenue', region: 'Category' },
    chart_spec: { chartType: 'Bar Chart', baseSize: { width: 380, height: 260 }, encodings: { x: 'product', y: 'revenue', color } },
  } as any) as any;
}

describe('CanvasXpress: number format on value axes', () => {
  it('prints a 0–1 share as a percent on the one value axis of a line', () => {
    const spec = assemble('Line Chart', { x: 'd', y: 'rate', color: 'r' });
    expect(spec.config.xAxisNumberFormat).toMatchObject({ style: 'percent', decimals: 0 });
    expect(spec.config.yAxisNumberFormat).toBeUndefined();
  });

  it('puts the format on the axis the field is drawn on in a scatter', () => {
    const spec = assemble('Scatter Plot', { x: 'price', y: 'rate' });
    expect(spec.config.yAxisNumberFormat).toMatchObject({ style: 'percent', decimals: 0 });
    expect(spec.config.xAxisNumberFormat).toBeUndefined();
  });

  it('prints a tooltip value with the field\'s tooltip format', () => {
    const spec = assemble('Line Chart', { x: 'd', y: 'rate' });
    expect(spec.config.tooltipNumberFormat).toMatchObject({ style: 'percent' });
  });

  it('keeps the semantic floor of a percentage', () => {
    expect(assemble('Scatter Plot', { x: 'price', y: 'rate' }).config.setMinY).toBe(0);
  });
});

describe('CanvasXpress: colour decision', () => {
  it('leaves a category colour with no scheme to the engine palette', () => {
    const spec = bar('region');
    expect(spec.config.colors).toBeUndefined();
    expect(spec.config.colorScheme).toBeUndefined();
  });

  it('draws colours bound to values, and the palette for the rest', () => {
    const spec = bar({ field: 'region', colors: { N: '#d62728', S: '#2ca02c' } });
    const inkOf = Object.fromEntries(spec.data.y.vars.map((v: string, i: number) => [v, spec.config.colors[i]]));
    expect(inkOf.N).toBe('#d62728');
    expect(inkOf.S).toBe('#2ca02c');
    expect(inkOf.E).toMatch(/^#/);
  });

  it('draws a named categorical scheme', () => {
    const spec = bar({ field: 'region', scheme: 'dark2' });
    expect(spec.config.colors).toContain('#1b9e77');
  });

  it('keys a colour bound by colorBy', () => {
    const spec = assemble('Scatter Plot', { x: 'price', y: 'rate', color: { field: 'r', colors: { N: '#d62728', S: '#2ca02c' } } });
    expect(spec.config.colorKey).toEqual({ r: { N: '#d62728', S: '#2ca02c' } });
  });

  it('gives a continuous colour a ramp, and a named one its stops', () => {
    const plain = assemble('Scatter Plot', { x: 'price', y: 'rate', color: 'price' });
    expect(plain.config.colorSpectrum).toHaveLength(2);
    const named = assemble('Scatter Plot', { x: 'price', y: 'rate', color: { field: 'price', scheme: 'viridis' } });
    expect(named.config.colorSpectrum[0]).toBe('#440154');
  });
});

describe('CanvasXpress: names along a band', () => {
  it('turns and cuts long names as the layout planned them', () => {
    const spec = bar('region');
    expect(spec.config.smpTextRotateAuto).toBe(false);
    expect(spec.config.smpTextRotate).toBe(0);
    expect(spec.config.maxSmpStringLen).toBeLessThan('Product name number 0'.length);
  });

  it('keeps short names flat and whole', () => {
    const spec = assembleCanvasXpress({
      data: { values: [{ m: 'Jan', v: 10 }, { m: 'Feb', v: 20 }, { m: 'Mar', v: 14 }] },
      semantic_types: { m: 'Category', v: 'Amount' },
      chart_spec: { chartType: 'Bar Chart', baseSize: { width: 380, height: 260 }, encodings: { x: 'm', y: 'v' } },
    } as any) as any;
    expect(spec.config.smpTextRotate).toBe(90);
    expect(spec.config.maxSmpStringLen).toBeUndefined();
  });
});

describe('CanvasXpress: legend', () => {
  it('stands beside the plot and widens the canvas by its room', () => {
    const keyed = assemble('Line Chart', { x: 'd', y: 'rate', color: 'r' });
    const plain = assemble('Line Chart', { x: 'd', y: 'rate' });
    expect(keyed.config.legendPosition).toBe('right');
    expect(keyed._width).toBeGreaterThan(plain._width);
  });

  it('places the key of a chart the engine lays out', () => {
    const spec = assembleCanvasXpress({
      data: { values: products },
      chart_spec: { chartType: 'Packed Bubble Chart', baseSize: { width: 380, height: 260 }, encodings: { x: 'product', size: 'revenue', color: 'region' } },
    } as any) as any;
    expect(['right', 'bottom']).toContain(spec.config.legendPosition);
  });
});

describe('CanvasXpress: chart properties', () => {
  it('layers an area with the stated opacity', () => {
    const spec = assemble('Area Chart', { x: 'd', y: 'rate', color: 'r' }, { chartProperties: { stackMode: 'layered', opacity: 0.4 } });
    expect(spec.config.areaType).toBe('overlapping');
    expect(spec.config.transparency).toBe(0.4);
  });

  it('smooths a line and shows its points', () => {
    const spec = assemble('Line Chart', { x: 'd', y: 'rate' }, { chartProperties: { interpolate: 'monotone', showPoints: true } });
    expect(spec.config.lineType).toBe('spline');
    expect(spec.config.lineDecoration).toBe('dot');
  });

  it('draws a stack whose first segment is absent', () => {
    const spec = bar('region');
    expect(spec.data.y.data.flat()).not.toContain(null);
  });
});

describe('CanvasXpress: shared pipeline stages', () => {
  it('says that a spec\'s updates are not in the compiled output', () => {
    const spec = assembleCanvasXpress({
      data: { values: rows }, semantic_types,
      chart_spec: { chartType: 'Line Chart', encodings: { x: 'd', y: 'rate' } },
      updates: [{ id: 'note-1', type: 'annotate-text', text: 'Peak' }],
    } as any) as any;
    expect(spec._warnings.map((w: any) => w.code)).toContain('updates-not-compiled');
  });

  it('reports the transform surface', () => {
    expect(assemble('Bar Chart', { x: 'r', y: 'price' })._transform).toBeDefined();
  });

  it('never aggregates two versions of the same marks together', () => {
    const summed = (options?: Record<string, unknown>) => assembleCanvasXpress({
      data: { values: rows }, semantic_types,
      chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'r', y: { field: 'price', aggregate: 'sum' } } },
      ...(options ? { options } : {}),
    } as any) as any;
    expect(summed().data.y.smps).toHaveLength(2);
    expect(summed({ versionFields: ['d'] }).data.y.smps).toHaveLength(rows.length);
  });
});

describe('CanvasXpress: bar variants', () => {
  it('stacks a Stacked Bar Chart by colour', () => {
    expect(assemble('Stacked Bar Chart', { x: 'd', y: 'price', color: 'r' }).config.graphType).toBe('Stacked');
  });

  it('sets a Grouped Bar Chart side by side by group', () => {
    const spec = assemble('Grouped Bar Chart', { x: 'd', y: 'price', group: 'r' });
    expect(spec.config.graphType).toBe('Bar');
    expect(spec.data.y.vars).toEqual(['N', 'S']);
  });
});

describe('CanvasXpress: title block and value labels', () => {
  it('breaks a long headline to the canvas and adds its room', () => {
    const plain = assemble('Bar Chart', { x: 'r', y: 'price' });
    const titled = assemble('Bar Chart', { x: 'r', y: 'price' }, {
      title: 'A fairly long chart headline that will certainly not fit on one line at this width, even with the room the box allows',
    });
    expect(titled.config.title.split('\n').length).toBeGreaterThan(1);
    expect(titled._width).toBeGreaterThan(plain._width);
    expect(titled.config.titleFontSize).toBeLessThan(titled.config.maxTextSize);
    expect(titled._height).toBeGreaterThan(plain._height);
  });

  it('prints values in the field\'s format when asked', () => {
    const spec = assemble('Bar Chart', { x: 'r', y: 'rate' }, { chartProperties: { showValueLabels: true } });
    expect(spec.config.showDataValues).toBe(true);
    expect(spec.config.dataLabelNumberFormat).toMatchObject({ style: 'percent' });
    expect(assemble('Bar Chart', { x: 'r', y: 'rate' }).config.showDataValues).toBeUndefined();
  });

  it('formats a continuous colour key as its field', () => {
    expect(assemble('Scatter Plot', { x: 'price', y: 'price', color: 'rate' }).config.legendNumberFormat)
      .toMatchObject({ style: 'percent' });
  });
});

describe('CanvasXpress frame and bar actions', () => {
    const rows = [{ c: 'A', n: 5 }, { c: 'B', n: 9 }, { c: 'C', n: 2 }, { c: 'D', n: 7 }];
    const bar = (chart_spec: Record<string, unknown>) => assembleCanvasXpress({
        data: { values: rows }, semantic_types: {},
        chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'c' }, y: { field: 'n' } }, ...chart_spec },
    } as any) as any;

    it('pins the planned plot and sizes the canvas around it', () => {
        const spec = bar({});
        const { setPlotLeft, setPlotTop, setPlotX, setPlotY } = spec.config;
        expect(setPlotX).toBeGreaterThan(0);
        expect(spec._width).toBeGreaterThan(setPlotLeft + setPlotX);
        expect(spec._height).toBeGreaterThan(setPlotTop + setPlotY);
        const titled = bar({ title: 'A headline' });
        expect(titled.config.setPlotX).toBe(setPlotX);
        expect(titled.config.setPlotTop).toBeGreaterThan(setPlotTop);
    });

    it('cuts an axis title to its axis', () => {
        const long = 'Annual recurring revenue in United States dollars per fiscal year, restated';
        const spec = assembleCanvasXpress({
            data: { values: rows.map((row) => ({ c: row.c, [long]: row.n })) }, semantic_types: {},
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'c' }, y: { field: long } } },
        } as any) as any;
        expect(spec.config.xAxisTitle.endsWith('…')).toBe(true);
    });

    it('sizes the value axis by its values when a display name renames it', () => {
        const big = rows.map((row) => ({ c: row.c, n: row.n * 1000000 }));
        const at = (names?: Record<string, string>) => assembleCanvasXpress({
            data: { values: big }, semantic_types: { c: 'Category', n: { semanticType: 'Amount', unit: 'USD' } },
            ...(names ? { field_display_names: names } : {}),
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'c' }, y: { field: 'n' } } },
        } as any) as any;
        const plain = at();
        const renamed = at({ n: 'Revenue (USD)' });
        expect(renamed.config.xAxisTitle).toBe('Revenue (USD)');
        expect(renamed.config.setPlotLeft).toBe(plain.config.setPlotLeft);
        expect(renamed.config.xAxisNumberFormat).toEqual(plain.config.xAxisNumberFormat);
        expect(renamed.config.xAxisNumberFormat).toMatchObject({ prefix: '$' });
    });

    it('breaks a title over the whole canvas, value-axis gutter included', () => {
        const title = 'Units shipped by product line across every regional warehouse in the year';
        const spec = assembleCanvasXpress({
            data: { values: rows.map((row) => ({ ...row, n: row.n * 100000 })) }, semantic_types: {},
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'c' }, y: { field: 'n' } }, title, baseSize: { width: 300, height: 220 } },
        } as any) as any;
        const lines = String(spec.config.title).split('\n');
        const widest = Math.max(...lines.map((line) => textWidth(line, spec.config.titleFontSize, undefined, 'bold')));
        expect(widest).toBeGreaterThan(spec.config.setPlotX);
        expect(widest).toBeLessThanOrEqual(spec._width);
    });

    it('writes no stack bound for a faceted stacked area with no rows', () => {
        const spec = assembleCanvasXpress({
            data: { values: [] }, semantic_types: { d: 'Date', r: 'Category', f: 'Category', n: 'Quantity' },
            chart_spec: { chartType: 'Area Chart', encodings: { x: { field: 'd' }, y: { field: 'n' }, color: { field: 'r' }, column: { field: 'f' } } },
        } as any) as any;
        expect(Number.isFinite(spec.config.setMaxX ?? 0)).toBe(true);
    });

    it('leaves a faceted chart to the engine', () => {
        const spec = assembleCanvasXpress({
            data: { values: rows.flatMap((row) => ['p', 'q'].map((f) => ({ ...row, f }))) }, semantic_types: {},
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'c' }, y: { field: 'n' }, column: { field: 'f' } } },
        } as any) as any;
        expect(spec.config.setPlotX).toBeUndefined();
    });

    it('sorts bars by value and offers the flip', () => {
        expect(bar({ chartProperties: { sort: 'value-desc' } }).data.y.smps).toEqual(['B', 'D', 'A', 'C']);
        expect(bar({})._transform.arrange.ids).toContain('flip:x-y');
        expect(bar({ chartProperties: { arrange: 'flip:x-y' } }).config.graphOrientation).toBe('horizontal');
    });

    it('frames the other axis charts and leaves engine extras alone', () => {
        const values = Array.from({ length: 40 }, (_, i) => ({ g: 'G' + (i % 3), v: (i * 37) % 90, t: i, e: i % 2 }));
        const of = (chartType: string, encodings: Record<string, unknown>) => (assembleCanvasXpress({
            data: { values }, semantic_types: {}, chart_spec: { chartType, encodings },
        } as any) as any).config;
        expect(of('Boxplot', { x: { field: 'g' }, y: { field: 'v' } }).setPlotX).toBeGreaterThan(0);
        expect(of('Histogram', { x: { field: 'v' } }).setPlotX).toBeGreaterThan(0);
        expect(of('Density Plot', { x: { field: 'v' } }).setPlotX).toBeGreaterThan(0);
    });

    it('lays the plot out smaller where the drawing would be shrunk past legibility', () => {
        const names = Array.from({ length: 9 }, (_, i) => 'A rather long series name number ' + (i + 1));
        const values = ['A', 'B', 'C', 'D', 'E'].flatMap((c, i) => names.map((g, j) => ({ c, g, n: 100 + i * 40 + j * 25 })));
        const input = (options?: Record<string, unknown>) => ({
            data: { values }, semantic_types: {}, options,
            chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'c' }, y: { field: 'n' }, color: { field: 'g' } }, canvasSize: { width: 400, height: 300 } },
        } as any);
        const planned = assembleCanvasXpress(input({ canvasFit: 'off' })) as any;
        const fitted = assembleCanvasXpress(input()) as any;
        expect(fitted._canvasFit.box).toEqual({ width: 400, height: 300 });
        expect(fitted._canvasFit.treatment.plotScale).toBeLessThan(1);
        expect(fitted._width).toBeLessThan(planned._width);
    });

    it('thins lines where many series share the panel', () => {
        const values = Array.from({ length: 30 }, (_, g) => ['A', 'B', 'C'].map((c, i) => ({ c, g: 'S' + g, n: g * 10 + i }))).flat();
        const spec = assembleCanvasXpress({
            data: { values }, semantic_types: {},
            chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'c' }, y: { field: 'n' }, color: { field: 'g' } } },
        } as any) as any;
        expect(spec.config.lineThickness).toBeLessThan(2.5);
    });

    it('offers the pivots the other backends offer', () => {
        for (const chart of ['Line Chart', 'Area Chart', 'Scatter Plot']) expect(cxGetTemplateDef(chart)?.pivot, chart).toBeTruthy();
        expect(cxGetTemplateDef('Regression')?.properties?.map((p) => p.key)).toContain('regressionMethod');
    });
});

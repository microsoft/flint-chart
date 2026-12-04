// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { vegaLiteStages } from '../src/vegalite/assemble';

/**
 * A row of keys above the plot starts where the headline does (`legend.frame: content`): at the
 * drawing's edge, past the y labels. Vega can only start a top row at the plot, so the row is placed
 * by its top-left corner; its depth is Vega's, so it stands where Vega would stand a top row — not
 * higher, which grew the drawing past its canvas, nor lower, into the plot, where a stroked swatch or
 * wrapped rows run taller than the plan's room for them.
 */

const MONTHS = Array.from({ length: 12 }, (_, index) => `2024-${String(index + 1).padStart(2, '0')}`);
const CATEGORIES = ['Furniture and fittings', 'Office supplies', 'Technology', 'Services'];
const VALUES = MONTHS.flatMap((month, index) => CATEGORIES.map((category, at) => ({ month, category, revenue: 300000 + index * 10000 + at * 100000 })));

const quiet: any = {
    level() { return this; }, warn() { return this; }, info() { return this; }, debug() { return this; }, error() { return this; },
};

function legendOf(spec: any): any {
    let found: any;
    JSON.stringify(spec, (key, value) => {
        if (key === 'legend' && value?.orient && !found && value !== spec.config?.legend) found = value;
        return value;
    });
    return found;
}

/** The key's box, the drawing's left edge as its axes reach, and as everything but the key reaches. */
async function drawn(spec: any): Promise<{ key: { x1: number; y1: number; y2: number }; left: number; edge: number }> {
    const view = new View(parse(compile(spec, { logger: quiet }).spec), { renderer: 'none', logLevel: 0 });
    await view.runAsync();
    const root = (view.scenegraph() as any).root.items[0];
    let key: any;
    let left = 0;
    let edge = 0;
    for (const mark of root.items) {
        if (mark.role === 'legend') key = mark.items[0].bounds;
        else {
            edge = Math.min(edge, mark.bounds.x1);
            if (mark.role === 'axis') left = Math.min(left, mark.bounds.x1);
        }
    }
    view.finalize();
    return { key, left, edge };
}

function chart(theme: any, chartType: string, width: number) {
    const { spec } = vegaLiteStages({
        data: { values: VALUES },
        semantic_types: { month: 'YearMonth', revenue: 'Amount' },
        chart_spec: {
            chartType, title: 'Revenue grew in every category',
            encodings: { x: { field: 'month' }, y: { field: 'revenue' }, color: { field: 'category' } },
            baseSize: { width, height: Math.round(width * 0.73) },
        },
        theme_spec: theme,
    } as any);
    return JSON.parse(JSON.stringify(spec, (key, value) => (key.startsWith('_') ? undefined : value)));
}

describe('a row of keys from the drawing edge', () => {
    it.each([
        ['datawrapper', 'Stacked Bar Chart', 600],
        ['datawrapper', 'Stacked Bar Chart', 300],
        // A swatch outlined by the bars' separator, and a line's thick round swatch, set in four rows.
        ['pop', 'Stacked Bar Chart', 300],
        ['pop', 'Line Chart', 300],
        ['swiss', 'Line Chart', 300],
    ])('starts at the drawing edge and stands where Vega stands a top row: %s %s %i', async (theme, chartType, width) => {
        const spec = chart(theme, chartType, width);
        const legend = legendOf(spec);
        expect(legend.orient).toBe('none');
        const placed = await drawn(spec);
        expect(Math.abs(placed.key.x1 - placed.left)).toBeLessThanOrEqual(1);
        legend.orient = 'top';
        delete legend.legendX;
        delete legend.legendY;
        const vega = await drawn(spec);
        expect(Math.abs(placed.key.y2 - vega.key.y2)).toBeLessThanOrEqual(3);
    });

    it('lets a row from the headline’s edge run as wide as the headline, keeping its title inline', () => {
        // Five cities and an inline “City” run wider than a plot the box has squeezed, but not wider than the headline.
        const cities = ['Seattle', 'New York', 'Los Angeles', 'Houston', 'Chicago'];
        const { plan } = vegaLiteStages({
            data: { values: cities.flatMap((City, c) => Array.from({ length: 12 }, (_, m) => ({ City, Temperature: -3 + c * 4 + m, Precipitation: 1 + ((c + m) % 6) }))) },
            semantic_types: { City: 'City', Temperature: { semanticType: 'Temperature', unit: '°C' }, Precipitation: 'Quantity' },
            chart_spec: {
                chartType: 'Scatter Plot', title: 'Seasonal climate phase portrait',
                encodings: { x: 'Temperature', y: 'Precipitation', color: 'City' },
                baseSize: { width: 640, height: 360 }, canvasSize: { width: 640, height: 360 },
            },
            theme_spec: 'datawrapper',
        } as any);
        const [key] = (plan as any).legend.layout.keys;
        expect(key.orient).toBe('top');
        expect(key.inlineTitle).toBe(true);
    });

    it('draws a key pinned beside the plot there, in a house whose keys stand on top', () => {
        const { spec, plan } = vegaLiteStages({
            data: { values: VALUES },
            semantic_types: { month: 'YearMonth', revenue: 'Amount' },
            chart_spec: {
                chartType: 'Line Chart', encodings: { x: { field: 'month' }, y: { field: 'revenue' }, color: { field: 'category', legend: { orient: 'right' } } },
                baseSize: { width: 400, height: 300 },
            },
            theme_spec: 'datawrapper',
        } as any);
        expect((plan as any).legend.layout.keys[0].orient).toBe('right');
        expect(spec.config.legend.orient).toBe('top');
        // The config's edge is the house's; the key states its own, or Vega-Lite draws it on top.
        expect(legendOf(spec).orient).toBe('right');
    });

    it('leaves the row at the plot where the house starts its keys there', () => {
        const legend = legendOf(chart({ extends: 'datawrapper', legend: { frame: 'plot' } }, 'Stacked Bar Chart', 600));
        expect(legend.orient).toBe('top');
        expect(legend.legendX).toBeUndefined();
    });

    it('starts a facet\'s row at the drawing edge too, above the first panel\'s header', async () => {
        const rows = ['N', 'E', 'S', 'W'].flatMap((region) => VALUES.map((row) => ({ ...row, region })));
        const { spec } = vegaLiteStages({
            data: { values: rows },
            semantic_types: { month: 'YearMonth', revenue: 'Amount', region: 'Category' },
            chart_spec: {
                chartType: 'Line Chart', title: 'Revenue grew in every region',
                encodings: { x: { field: 'month' }, y: { field: 'revenue' }, color: { field: 'category' }, column: { field: 'region' } },
                baseSize: { width: 600, height: 440 },
            },
            theme_spec: 'swiss',
        } as any);
        const facet = JSON.parse(JSON.stringify(spec, (key, value) => (key.startsWith('_') ? undefined : value)));
        const legend = legendOf(facet);
        expect(legend.orient).toBe('none');
        const placed = await drawn(facet);
        // Vega sets a facet's shared y axis a few px past what the panels draw left of the plot.
        expect(Math.abs(placed.key.x1 - placed.edge)).toBeLessThanOrEqual(4);
        legend.orient = 'top';
        delete legend.legendX;
        delete legend.legendY;
        const vega = await drawn(facet);
        expect(Math.abs(placed.key.y2 - vega.key.y2)).toBeLessThanOrEqual(3);
    });

    describe('a flat y title over a wrapped facet (no headline, keys on top)', () => {
        type Box = { x1: number; y1: number; x2: number; y2: number };
        const facetOf = (regions: string[], columns: number) => {
            const { spec } = vegaLiteStages({
                data: { values: regions.flatMap((region) => VALUES.map((row) => ({ ...row, region }))) },
                semantic_types: { month: 'YearMonth', revenue: 'Amount', region: 'Category' },
                chart_spec: {
                    chartType: 'Line Chart',
                    encodings: { x: { field: 'month' }, y: { field: 'revenue' }, color: { field: 'category' }, column: { field: 'region' } },
                    chartProperties: { facetColumns: columns },
                    baseSize: { width: 640, height: 480 }, canvasSize: { width: 640, height: 480 },
                },
                theme_spec: 'datawrapper',
                options: { canvasFit: 'off' },
            } as any);
            return JSON.parse(JSON.stringify(spec, (key, value) => (key.startsWith('_') ? undefined : value)));
        };
        /** The flat y titles, the axis labels and the key as drawn on the page: each group's children stand at its origin. */
        const boxes = async (spec: any) => {
            const view = new View(parse(compile(spec, { logger: quiet }).spec), { renderer: 'none', logLevel: 0 });
            await view.runAsync();
            const titles: Box[] = [];
            const labels: Box[] = [];
            let key: Box | undefined;
            const visit = (mark: any, dx: number, dy: number) => {
                for (const item of mark.items ?? []) {
                    const box = { x1: item.bounds.x1 + dx, y1: item.bounds.y1 + dy, x2: item.bounds.x2 + dx, y2: item.bounds.y2 + dy };
                    if (mark.role === 'legend' && !key) key = box;
                    if (mark.role === 'axis-title' && item.angle === 0 && /revenue/i.test(String(item.text))) titles.push(box);
                    if (mark.role === 'axis-label') labels.push(box);
                    for (const child of item.items ?? []) visit(child, dx + (item.x ?? 0), dy + (item.y ?? 0));
                }
            };
            visit((view.scenegraph() as any).root, 0, 0);
            view.finalize();
            return { titles, labels, key };
        };
        const overlaps = (a: Box, b: Box) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2;

        it('stands over a single row, below the keys', async () => {
            const { titles, labels, key } = await boxes(facetOf(['N', 'E', 'S', 'W'], 4));
            expect(titles.length).toBe(1);
            expect(key).toBeDefined();
            expect(overlaps(titles[0], key!)).toBe(false);
            expect(labels.filter((label) => overlaps(titles[0], label))).toEqual([]);
        });

        it('is said once, in the header slot, where every row would repeat it', async () => {
            const spec = facetOf(['N', 'E', 'S', 'W', 'NE', 'SE', 'SW', 'NW'], 4);
            const { titles } = await boxes(spec);
            expect(titles).toEqual([]);
            expect(JSON.stringify(spec.title ?? '')).toMatch(/revenue/i);
        });
    });
});

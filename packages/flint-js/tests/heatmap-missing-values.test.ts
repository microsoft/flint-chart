// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleECharts } from '../src/echarts/assemble';
import { assemblePlotly } from '../src';

/**
 * A heatmap's colour value that is missing (null, empty, not a number) is not a zero. ECharts and
 * Plotly read a measured 0 as a cell on the low end of the ramp, so a missing value drawn as 0 says
 * "nothing happened" where nothing was measured, and drags the colour domain down to 0. A missing
 * value adds nothing to its cell; a cell with no value left is not drawn, like a cell with no row.
 */

// One row per cell. Mon/A = 5, Mon/B missing, Tue/A = 0 (a measured zero), Tue/B has no row,
// Wed/A = 6, Wed/B = 8.
const values = [
    { day: 'Mon', team: 'A', calls: 5 },
    { day: 'Mon', team: 'B', calls: null },
    { day: 'Tue', team: 'A', calls: 0 },
    { day: 'Wed', team: 'A', calls: 6 },
    { day: 'Wed', team: 'B', calls: 8 },
];

const input = (chartType: string, rows: any[], encodings: Record<string, string>, semantic_types: Record<string, string>) => ({
    data: { values: rows },
    semantic_types,
    chart_spec: { chartType, encodings },
}) as any;

const heatmapInput = (rows = values) => input('Heatmap', rows, { x: 'day', y: 'team', color: 'calls' },
    { day: 'Category', team: 'Category', calls: 'Quantity' });

/** The ECharts heatmap's cells as `{ "x|y": value }`. */
function echartsCells(option: any): Record<string, unknown> {
    const series = option.series.find((s: any) => s.type === 'heatmap');
    const xs = [].concat(option.xAxis)[0] as any;
    const ys = [].concat(option.yAxis)[0] as any;
    return Object.fromEntries(series.data.map((d: any[]) => [`${xs.data[d[0]]}|${ys.data[d[1]]}`, d[2]]));
}

describe('ECharts Heatmap: a missing colour value', () => {
    it('draws no cell, as for a cell with no row', () => {
        const cells = echartsCells(assembleECharts(heatmapInput()));
        expect(cells).not.toHaveProperty('Mon|B');
        expect(cells).not.toHaveProperty('Tue|B');
    });

    it('keeps a measured zero', () => {
        const cells = echartsCells(assembleECharts(heatmapInput()));
        expect(cells['Tue|A']).toBe(0);
        expect(cells['Wed|A']).toBe(6);
    });

    it('does not pull the colour domain down to zero', () => {
        const option: any = assembleECharts(heatmapInput(values.filter((r) => r.calls !== 0)));
        expect(option.visualMap.min).toBe(5);
        expect(option.visualMap.max).toBe(8);
    });
});

describe('ECharts Calendar Heatmap: a missing colour value', () => {
    const days = [
        { date: '2026-03-02', calls: 4 },
        { date: '2026-03-03', calls: null },
        { date: '2026-03-04', calls: 0 },
        { date: '2026-03-05', calls: 7 },
        { date: '2026-03-05', calls: 'n/a' },
    ];

    it('draws no day for it, keeps a measured zero, and adds nothing to a day with a value', () => {
        const option: any = assembleECharts(input('Calendar Heatmap', days, { x: 'date', color: 'calls' },
            { date: 'Date', calls: 'Quantity' }));
        const cells = Object.fromEntries(option.series.find((s: any) => s.coordinateSystem === 'calendar').data);
        expect(cells).not.toHaveProperty('2026-03-03');
        expect(cells['2026-03-04']).toBe(0);
        expect(cells['2026-03-05']).toBe(7);
    });
});

describe('Plotly Heatmap: a missing colour value', () => {
    const trace = () => (assemblePlotly(heatmapInput()) as any).data.find((t: any) => t.type === 'heatmap');
    const z = (x: string, y: string) => { const t = trace(); return t.z[t.y.indexOf(y)][t.x.indexOf(x)]; };

    it('is a gap, as for a cell with no row', () => {
        expect(z('Mon', 'B')).toBeNull();
        expect(z('Tue', 'B')).toBeNull();
    });

    it('keeps a measured zero', () => {
        expect(z('Tue', 'A')).toBe(0);
        expect(z('Wed', 'A')).toBe(6);
    });
});

describe('Heatmap: a cell whose several rows are all missing', () => {
    // Mon/B has two rows, both missing; Wed/A has a value and a missing one. Several rows to a cell
    // make the heatmap aggregate them first.
    const rows = [
        { day: 'Mon', team: 'A', calls: 5 },
        { day: 'Mon', team: 'B', calls: null },
        { day: 'Mon', team: 'B', calls: null },
        { day: 'Wed', team: 'A', calls: 4 },
        { day: 'Wed', team: 'A', calls: null },
        { day: 'Wed', team: 'B', calls: 8 },
    ];
    const averaged = (rowsIn = rows) => input('Heatmap', rowsIn, { x: 'day', y: 'team', color: 'calls' },
        { day: 'Category', team: 'Category', calls: 'Quantity' });
    const meanInput = () => {
        const base = averaged();
        return { ...base, chart_spec: { ...base.chart_spec, encodings: { x: 'day', y: 'team', color: { field: 'calls', aggregate: 'average' } } } };
    };

    it('draws no cell in ECharts', () => {
        expect(echartsCells(assembleECharts(averaged()))).not.toHaveProperty('Mon|B');
    });

    it('is a gap in Plotly', () => {
        const trace = (assemblePlotly(averaged()) as any).data.find((t: any) => t.type === 'heatmap');
        expect(trace.z[trace.y.indexOf('B')][trace.x.indexOf('Mon')]).toBeNull();
    });

    it('averages only the values it has: [4, null] is 4', () => {
        expect(echartsCells(assembleECharts(meanInput()))['Wed|A']).toBe(4);
    });
});

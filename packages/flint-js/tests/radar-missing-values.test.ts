// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleChartjs, assembleECharts, assembleExcel, assemblePlotly, assembleVegaLite } from '../src';

/**
 * A radar averages the rows on one axis itself when the measure has no `aggregate`. A missing value
 * (null, empty, not a number) is not a 0: it adds nothing to the average, as in the shared
 * aggregate (#187), and an axis with no value left has none. A measured 0 still counts.
 */

type Row = { axis: string; score: unknown; team?: string };

const input = (rows: Row[], y: any = 'score') => ({
    data: { values: rows },
    semantic_types: { axis: 'Category', team: 'Category', score: 'Quantity' },
    chart_spec: {
        chartType: 'Radar Chart',
        encodings: { x: 'axis', y, ...(rows[0].team ? { color: 'team' } : {}) },
    },
}) as any;

// Price is asked twice. Speed (2 + 6) / 2 = 4 and support 5 hold in every case. The ceilings of the
// three axes differ (price 5, speed 10, support 5), so a backend that scales each spoke does so here.
const survey = (...price: unknown[]): Row[] => [
    ...price.map((score) => ({ axis: 'price', score })),
    { axis: 'speed', score: 2 }, { axis: 'speed', score: 6 }, { axis: 'support', score: 5 },
];
const inTeam = (team: string, rows: Row[]) => rows.map((row) => ({ ...row, team }));

/** Each polygon's values by axis, as the chart states them; an axis with no vertex is left out. */
type Polygons = Record<string, Record<string, unknown>>;
const byAxis = (axes: string[], values: unknown[]) => Object.fromEntries(axes.map((axis, i) => [axis, values[i]]));
const plain = (label: string) => label.replace(/ \([\d.]+\)$/, '');

const polygons: Record<string, (chart: any) => Polygons> = {
    ECharts: (option) => Object.fromEntries(option.series[0].data.map((d: any) =>
        [d.name ?? 'all', byAxis(option.radar.indicator.map((i: any) => i.name), d.value)])),
    'Chart.js': (config) => Object.fromEntries(config.data.datasets.map((d: any) =>
        [d.label.startsWith('score') ? 'all' : d.label, byAxis(config.data.labels, d.data)])),
    Plotly: (figure) => Object.fromEntries(figure.data.map((t: any) =>
        [t.name ?? 'all', byAxis(t.theta.slice(0, -1).map(plain), t.customdata)])),
    'Vega-Lite': (spec) => {
        const out: Polygons = {};
        for (const d of spec.layer.find((l: any) => l.mark.type === 'point').data.values) {
            (out[d.__group === '_all' ? 'all' : d.__group] ??= {})[d.__axis] = d.__raw;
        }
        return out;
    },
    Excel: (chart) => {
        const [[, ...series], ...rows] = chart.data;
        return Object.fromEntries(series.map((name: string, i: number) => [name === 'score' ? 'all' : name,
            Object.fromEntries(rows.map(([label, ...values]: any[]) =>
                [plain(label), values[i] * chart._flint.metricMaximums[plain(label)]]))]));
    },
};
const assemble: Record<string, (input: any) => any> = {
    ECharts: assembleECharts, 'Chart.js': assembleChartjs, Plotly: assemblePlotly,
    'Vega-Lite': assembleVegaLite, Excel: assembleExcel,
};
const read = (backend: string, chart: any) => polygons[backend](assemble[backend](chart));

describe.each(Object.keys(assemble))('%s Radar Chart: a missing value among several rows', (backend) => {
    it.each([['null', null], ['an empty string', ''], ['blanks', '  ']])(
        'adds nothing to the average: 4 and %s is 4', (_name, missing) => {
            expect(read(backend, input(survey(4, missing)))).toEqual({ all: { price: 4, speed: 4, support: 5 } });
            expect(read(backend, input(survey(missing, 4)))).toEqual({ all: { price: 4, speed: 4, support: 5 } });
        });

    // Excel refuses a measure with text in it before the template reads a row.
    it.skipIf(backend === 'Excel')('adds nothing to the average: 4 and text is 4', () => {
        expect(read(backend, input(survey(4, 'n/a')))).toEqual({ all: { price: 4, speed: 4, support: 5 } });
    });

    it('leaves a measured 0 in it: 4 and 0 is 2', () => {
        expect(read(backend, input(survey(4, 0)))).toEqual({ all: { price: 2, speed: 4, support: 5 } });
    });

    it('is skipped in each group on its own', () => {
        const rows = [...inTeam('A', survey(4, null)), ...inTeam('B', survey(4, 0))];
        expect(read(backend, input(rows))).toEqual({
            A: { price: 4, speed: 4, support: 5 },
            B: { price: 2, speed: 4, support: 5 },
        });
    });
});

// What an axis with no value reads as: null where the backend takes one, no vertex in Vega-Lite.
const nothing: Record<string, Record<string, unknown>> = {
    ECharts: { price: null }, 'Chart.js': { price: null }, Plotly: { price: null }, 'Vega-Lite': {},
};

describe.each(Object.keys(nothing))('%s Radar Chart: an axis with no value left', (backend) => {
    const none = { ...nothing[backend], speed: 4, support: 5 };

    it.each([['one missing row', [null]], ['several', [null, '']]])('has none, not 0 (%s)', (_name, price) => {
        expect(read(backend, input(survey(...price)))).toEqual({ all: none });
    });

    it('has none when the measure states its aggregate', () => {
        expect(read(backend, input(survey(null, null), { field: 'score', aggregate: 'average' }))).toEqual({ all: none });
    });

    it('has none in that group only, and a measured 0 stays 0', () => {
        const rows = [...inTeam('A', survey(null)), ...inTeam('B', survey(0))];
        expect(read(backend, input(rows))).toEqual({ A: none, B: { price: 0, speed: 4, support: 5 } });
    });
});

describe('the polygon of a radar with an axis without a value', () => {
    const missingFirst = input(survey(null));

    it('closes in Plotly on the first axis that has one', () => {
        // Price has no ceiling of its own (1); speed 4 of 10, support 5 of 5.
        const [trace] = (assemblePlotly(missingFirst) as any).data;
        expect(trace.r).toEqual([null, 0.4, 1, 0.4]);
        expect(trace.theta).toEqual(['price (1)', 'speed (10)', 'support (5)', 'speed (10)']);
        expect(trace.connectgaps).toBe(true);
    });

    it('runs past it in Chart.js', () => {
        expect((assembleChartjs(missingFirst) as any).data.datasets[0].spanGaps).toBe(true);
    });

    it('is drawn as before where every axis has a value', () => {
        const [trace] = (assemblePlotly(input(survey(4, 0))) as any).data;
        expect(trace.r).toEqual([0.4, 0.4, 1, 0.4]);
        expect(trace.theta[3]).toBe('price (5)');
        expect(trace).not.toHaveProperty('connectgaps');
        expect((assembleChartjs(input(survey(4, 0))) as any).data.datasets[0]).not.toHaveProperty('spanGaps');
    });

    it.each([[undefined], ['economist'], ['nyt']])(
        'keeps in Vega-Lite the key entry of a group with no value at all, and the other its colour (theme: %s)', async (theme) => {
            // Team B comes first in the rows; the key lists the teams by name, as it does when A has values.
            const chart = (a: unknown) => ({
                ...input([...inTeam('B', survey(4)), ...inTeam('A', survey(4).map((row) => ({ ...row, score: a })))]),
                ...(theme ? { theme_spec: theme } : {}),
            });
            const colours = async (spec: any) => {
                const view = new View(parse(compile(spec).spec), { renderer: 'none' });
                await view.runAsync();
                const scale = view.scale('color') ?? view.scale('stroke');
                const out = scale.domain().map((team: string) => [team, scale(team)]);
                view.finalize();
                return out;
            };
            const without: any = assembleVegaLite(chart(null));
            expect(Object.keys(polygons['Vega-Lite'](without))).toEqual(['B']);
            const drawn = await colours(without);
            expect(drawn.map(([team]: [string]) => team)).toEqual(['A', 'B']);
            expect(drawn).toEqual(await colours(assembleVegaLite(chart(3))));
        });

    it('draws in Vega-Lite one dot per axis that has a value', async () => {
        const view = new View(parse(compile(assembleVegaLite(missingFirst) as any).spec), { renderer: 'none' });
        await view.runAsync();
        const dots: any[] = [];
        const walk = (item: any) => {
            if (item.marktype === 'symbol' && item.role === 'mark') dots.push(...item.items);
            for (const child of item.items ?? []) walk(child);
        };
        walk((view.scenegraph() as any).root);
        view.finalize();
        expect(dots.map((dot) => dot.datum.__axis)).toEqual(['speed', 'support']);
    });
});

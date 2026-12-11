// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import * as vega from 'vega';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';
import { vegaLiteStages } from '../src/vegalite/assemble';
import { TEST_GENERATORS } from '../src/test-data';
import { tableTextMeasurer } from '../src/core/text-width';

/** vega re-exports vega-scenegraph's `textMetrics` at runtime, but vega's typings omit it. */
const { textMetrics } = vega as unknown as { textMetrics: { width: (item: any, text?: any) => number } };

/**
 * Vega drops a tick label only once its box *overlaps* its neighbour's. Two
 * numbers whose boxes merely abut therefore both survive, and on a log axis
 * `20,000` beside `30,000` prints as `20,00030,000` — one number that is not
 * in the data. Numbers need a character's worth of air between them before
 * they read as two.
 */

const nations = [
    { country: 'Ethiopia', income: 2000, life: 66.2 },
    { country: 'Bangladesh', income: 4200, life: 72.3 },
    { country: 'India', income: 6900, life: 69.4 },
    { country: 'Indonesia', income: 12400, life: 71.5 },
    { country: 'China', income: 16800, life: 76.7 },
    { country: 'Mexico', income: 19800, life: 75.0 },
    { country: 'Russia', income: 25800, life: 72.4 },
    { country: 'Germany', income: 50900, life: 81.0 },
    { country: 'Qatar', income: 116900, life: 80.1 },
];

function scatter(theme?: string): any {
    const out: any = assembleVegaLite({
        data: { values: nations },
        semantic_types: { country: 'Country', income: 'Quantity', life: 'Quantity' },
        chart_spec: {
            chartType: 'Scatter Plot',
            encodings: { x: { field: 'income' }, y: { field: 'life' } },
            chartProperties: { logScale_x: true },
            baseSize: { width: 400, height: 300 },
        },
        ...(theme ? { theme_spec: theme } : {}),
    } as any);
    return out.spec ?? out;
}

function bars(theme?: string): any {
    const out: any = assembleVegaLite({
        data: {
            values: [
                { region: 'North', sales: 120 },
                { region: 'South', sales: 90 },
                { region: 'East', sales: 140 },
                { region: 'West', sales: 70 },
            ],
        },
        semantic_types: { region: 'Category', sales: 'Quantity' },
        chart_spec: {
            chartType: 'Bar Chart',
            encodings: { x: { field: 'region' }, y: { field: 'sales' } },
            baseSize: { width: 400, height: 300 },
        },
        ...(theme ? { theme_spec: theme } : {}),
    } as any);
    return out.spec ?? out;
}

describe('pyramid outside-value clearance', () => {
    // Without a canvas Vega bounds text at 0.8em a character, wider than any digit is drawn. A
    // reader's browser measures the glyphs; so does this check, from the table Flint is calibrated to.
    const estimate = textMetrics.width;
    beforeAll(() => {
        textMetrics.width = (item: any, text: any) => tableTextMeasurer(item.fontSize ?? 11, item.font ?? 'sans-serif', item.fontWeight ?? 'normal', item.fontStyle ?? 'normal')(String(text ?? item.text ?? ''));
    });
    afterAll(() => { textMetrics.width = estimate; });
    it.each(['nature', 'mckinsey', 'datawrapper'])('keeps labels apart and both halves comparable (%s)', async (theme) => {
        for (const fixtureIndex of [3, 6]) {
            const fixture = TEST_GENERATORS['Pyramid Chart']()[fixtureIndex];
            const categoryField = fixture.encodingMap.y!.fieldID!;
            const valueField = fixture.encodingMap.x!.fieldID!;
            const seriesField = fixture.encodingMap.color!.fieldID!;
            const categories = new Set(fixture.data.map(row => String(row[categoryField])));
            const firstSeries = fixture.data[0][seriesField];
            const spec: any = assembleVegaLite({
                data: { values: fixture.data },
                semantic_types: { [categoryField]: 'Category', [valueField]: 'Quantity', [seriesField]: 'Category' },
                chart_spec: {
                    chartType: 'Pyramid Chart',
                    encodings: { x: valueField, y: categoryField, color: seriesField },
                    chartProperties: { showValueLabels: true },
                },
                theme_spec: theme,
            });
            const view = new View(parse(compile(spec).spec), { renderer: 'none' });
            try {
                await view.runAsync();
                const axes: any[] = [];
                const labels: any[] = [];
                const bars: any[] = [];
                const visit = (item: any, offset = { x: 0, y: 0 }): void => {
                    if (item.opacity !== 0 && item.bounds) {
                        const box = {
                            text: item.text, x1: offset.x + item.bounds.x1, x2: offset.x + item.bounds.x2,
                            y1: offset.y + item.bounds.y1, y2: offset.y + item.bounds.y2,
                        };
                        if (item.mark?.role === 'axis-label' && categories.has(String(item.text))) axes.push(box);
                        if (item.mark?.role === 'mark' && item.mark?.marktype === 'text') labels.push(box);
                        if (item.mark?.role === 'mark' && item.mark?.marktype === 'rect') {
                            bars.push({ width: item.width, value: item.datum[valueField],
                                zero: offset.x + item.x + (item.datum[seriesField] === firstSeries ? item.width : 0) });
                        }
                    }
                    const childOffset = item.mark?.marktype === 'group'
                        ? { x: offset.x + (item.x ?? 0), y: offset.y + (item.y ?? 0) } : offset;
                    for (const child of item.items ?? []) visit(child, childOffset);
                };
                visit((view.scenegraph() as any).root);
                expect(axes).toHaveLength(categories.size);
                expect(labels).toHaveLength(fixture.data.length);
                expect(bars).toHaveLength(fixture.data.length);
                const ratio = bars[0].width / bars[0].value;
                expect(ratio).toBeGreaterThan(0);
                for (const bar of bars) {
                    expect(bar.width).toBeGreaterThan(0);
                    expect(bar.width / bar.value).toBeCloseTo(ratio, 8);
                    expect(Math.abs(bar.zero - bars[0].zero)).toBeLessThanOrEqual(theme === 'datawrapper' ? 4 : 2);
                }
                for (const axis of axes) {
                    for (const label of labels) {
                        const sameRow = Math.min(axis.y2, label.y2) > Math.max(axis.y1, label.y1);
                        if (sameRow) expect(label.x1 - axis.x2, `${theme}: ${axis.text} / ${label.text}`).toBeGreaterThanOrEqual(4);
                    }
                }
            } finally {
                view.finalize();
            }
        }
    });
});

describe('Pop axis label clearance', () => {
    it('leaves room beside its heavy axis rules without changing Swiss', () => {
        const pop = bars('pop');
        const swiss = bars('swiss');
        for (const channel of ['axisX', 'axisY']) {
            const axis = pop.config[channel];
            expect(axis.domainWidth).toBe(4.5);
            expect(axis.labelPadding + Math.max(0, axis.tickSize + (axis.tickOffset ?? 0))).toBe(7);
            // Swiss sets its labels flush: 4px past the plot, or past the tick on its ticked measure axis.
            expect(swiss.config[channel].labelPadding).toBe(4);
        }
    });
});

describe('a ticked log axis', () => {
    it('ticks only the values it can label, at the plot\u2019s own width', () => {
        const values = [2000, 3500, 5200, 9000, 14000, 21000, 38000, 60000, 95000].map((GDP, i) => ({ GDP, Life: 55 + i * 3 }));
        const spec: any = assembleVegaLite({
            data: { values },
            semantic_types: { GDP: 'Quantity', Life: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'GDP', y: 'Life' }, chartProperties: { logScale_x: true }, baseSize: { width: 280, height: 220 } },
            theme_spec: 'swiss',
        } as any);
        expect(spec.config.axisX.grid).toBe(false);
        // Five ticks in each decade would crowd out their labels at this width; the decades stand.
        expect((spec.encoding ?? spec.layer[0].encoding).x.axis.values).toEqual([1000, 10000, 100000]);
    });

    it('keeps every decade the house can label, compacted each in its own unit', async () => {
        const films = Array.from({ length: 40 }, (_, i) => ({ budget: 10 ** (3 + (i % 6) * 1.05), gross: 10 ** (3 + (i % 7) * 1.02) }));
        const labelsOf = async (numberFormat?: object): Promise<Record<string, string[]>> => {
            const spec: any = assembleVegaLite({
                data: { values: films },
                semantic_types: { budget: { semanticType: 'Amount', unit: 'USD' }, gross: { semanticType: 'Amount', unit: 'USD' } },
                chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'budget', y: 'gross' }, chartProperties: { logScale_x: true, logScale_y: true }, baseSize: { width: 531, height: 546 } },
                // Apple asks for three ticks; seven decades must not be halved down to their two ends.
                theme_spec: numberFormat ? { extends: 'apple', annotation: { numberFormat } } : 'apple',
            } as any);
            const view = new View(parse(compile(spec).spec), { renderer: 'none' });
            try {
                await view.runAsync();
                const out: Record<string, string[]> = {};
                const visit = (item: any, orient?: string): void => {
                    const side = item.mark?.role === 'axis' ? item.orient ?? orient : orient;
                    if (item.mark?.role === 'axis-label' && item.opacity !== 0) (out[side!] ??= []).push(item.text);
                    for (const child of item.items ?? []) visit(child, item.orient ?? side);
                };
                visit((view.scenegraph() as any).root);
                return out;
            } finally {
                view.finalize();
            }
        };
        const full = await labelsOf({ compact: { show: 'never' } });
        expect(full.right).toEqual(['$1,000', '$10,000', '$100,000', '$1,000,000', '$10,000,000', '$100,000,000', '$1,000,000,000']);
        // Unstated, a ruler reaching a million compacts every decade from a thousand.
        expect((await labelsOf()).right).toEqual(['$1k', '$10k', '$100k', '$1M', '$10M', '$100M', '$1B']);
        const compact = await labelsOf({ compact: { style: 'upper' } });
        expect(compact.right).toEqual(['$1K', '$10K', '$100K', '$1M', '$10M', '$100M', '$1B']);
        expect(compact.bottom).toEqual(['$1K', '$10K', '$100K', '$1M', '$10M', '$100M']);
    });
});

describe('histogram bin-boundary labels', () => {
    const histogram = (binCount: number): any => assembleVegaLite({
        data: { values: Array.from({ length: 36 }, (_, index) => ({ Duration: 1.517 + index * 0.09857 })) },
        semantic_types: { Duration: 'Quantity' },
        chart_spec: {
            chartType: 'Histogram', baseSize: { width: 300, height: 300 },
            encodings: { x: { field: 'Duration' } },
            chartProperties: { binCount },
        },
    });

    it.each([0, 5, 20])('fits numeric ticks instead of raw observations (maxbins %s)', async (binCount) => {
        const spec = histogram(binCount);
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        try {
            await view.runAsync();
            const labels: any[] = [];
            const bars: any[] = [];
            const visit = (item: any): void => {
                if (item.mark?.role === 'axis-label' && item.opacity !== 0) labels.push(item);
                if (item.mark?.role === 'mark' && item.mark?.marktype === 'rect') bars.push(item);
                for (const child of item.items ?? []) visit(child);
            };
            visit((view.scenegraph() as any).root);
            expect(labels.length).toBeGreaterThan(4);
            expect(labels.every(label => (label.angle ?? 0) === 0)).toBe(true);
            expect(bars.length).toBeGreaterThan(1);
            expect(bars.length).toBeLessThanOrEqual(binCount || 10);
            if (!binCount) expect(bars).toHaveLength(7);
        } finally {
            view.finalize();
        }
    });

    it('allows a native tick-angle override after assembly', async () => {
        const spec = histogram(0);
        spec.encoding.x.axis = { labelAngle: -45 };
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        try {
            await view.runAsync();
            const angles: number[] = [];
            const visit = (item: any): void => {
                if (item.mark?.role === 'axis-label') angles.push(((item.angle ?? 0) + 360) % 360);
                for (const child of item.items ?? []) visit(child);
            };
            visit((view.scenegraph() as any).root);
            expect(angles).toContain(315);
        } finally {
            view.finalize();
        }
    });
});

describe('two tick numbers may not read as one', () => {
    it('holds numeric axis labels apart by about a character', () => {
        const spec = scatter('swiss');
        const sep = spec.config.axisX.labelSeparation;
        const size = spec.config.axisX.labelFontSize;
        expect(sep).toBeGreaterThan(0);
        expect(sep).toBeGreaterThanOrEqual(Math.round(size * 0.5));
    });

    it('holds them apart with no house named at all', () => {
        const spec = scatter();
        expect(spec.config.axisX.labelSeparation).toBeGreaterThan(0);
        expect(spec.config.axisY.labelSeparation).toBeGreaterThan(0);
    });

    it('leaves a band axis alone, where thinning would drop a category', () => {
        const spec = bars('swiss');
        expect(spec.config.axisX.labelSeparation).toBeUndefined();
        expect(spec.config.axisY.labelSeparation).toBeGreaterThan(0);
    });
});

/**
 * Some houses ask for the axis to be ticked at the values the data holds,
 * rather than at round numbers between them — an axis of Olympic years has no
 * 2014 on it. That is a claim the data is *spaced* by something. Fifteen
 * countries' incomes are not: 5,300 is Nigeria, not a mark on a ruler.
 */
describe('an axis is ticked at observations only where they are a step', () => {
    it('leaves a measure axis to its round numbers', () => {
        const spec = scatter('nyt');
        const enc = spec.encoding?.x ?? spec.layer?.[0]?.encoding?.x;
        // A log ruler is ticked at 1, 2 and 5 of its decades, never at the incomes observed.
        for (const value of enc.axis?.values ?? []) expect(value / 10 ** Math.floor(Math.log10(value))).toBeOneOf([1, 2, 5]);
    });

    it('still ticks a regularly spaced index at its own observations', () => {
        const games = [2012, 2016, 2020, 2024].flatMap((year) =>
            ['United States', 'China'].map((country, i) => ({ year, country, rank: i + 1 })),
        );
        const out: any = assembleVegaLite({
            data: { values: games },
            semantic_types: { year: 'Quantity', country: 'Category', rank: 'Quantity' },
            chart_spec: {
                chartType: 'Line Chart',
                encodings: { x: { field: 'year' }, y: { field: 'rank' }, color: { field: 'country' } },
                baseSize: { width: 500, height: 300 },
            },
            theme_spec: 'nyt',
        } as any);
        const spec = out.spec ?? out;
        const enc = spec.encoding?.x ?? spec.layer?.[0]?.encoding?.x;
        expect(enc.axis?.values).toEqual([2012, 2016, 2020, 2024]);
    });
});

describe('temporal axis year context', () => {
    it.each(['datawrapper', 'powerbi'])('keeps years visible across a multi-year date axis (%s)', async (theme) => {
        for (const width of [300, 640]) {
            const values = TEST_GENERATORS['Bar Chart']()[9].data;
            const spec: any = assembleVegaLite({
                data: { values },
                semantic_types: { Date: 'Date', Value: 'Quantity' },
                chart_spec: {
                    chartType: 'Bar Chart', encodings: { x: { field: 'Date', type: 'temporal' }, y: 'Value' },
                    baseSize: { width, height: 300 },
                },
                theme_spec: theme,
            });
            const view = new View(parse(compile(spec).spec), { renderer: 'none' });
            try {
                await view.runAsync();
                const labels: any[] = [];
                const visit = (item: any): void => {
                    if (item.mark?.role === 'axis-label' && item.opacity !== 0
                        && Number(item.datum?.value) >= Date.UTC(2020, 0, 1)) labels.push(item);
                    for (const child of item.items ?? []) visit(child);
                };
                visit((view.scenegraph() as any).root);
                expect(labels.length).toBeGreaterThanOrEqual(2);
                expect(labels.some(label => /2020/.test(label.text))).toBe(true);
                expect(labels.some(label => /2022/.test(label.text))).toBe(true);
                for (let index = 1; index < labels.length; index++) {
                    expect(labels[index].bounds.x1 - labels[index - 1].bounds.x2).toBeGreaterThanOrEqual(0);
                }
            } finally {
                view.finalize();
            }
        }
    });

    it('keeps single-year dates compact', async () => {
        const spec: any = assembleVegaLite({
            data: { values: [{ date: '2022-03-01', value: 10 }, { date: '2022-09-01', value: 20 }] },
            semantic_types: { date: 'Date', value: 'Quantity' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'date', type: 'temporal' }, y: 'value' } },
            theme_spec: 'datawrapper',
        });
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        try {
            await view.runAsync();
            const labels: any[] = [];
            const visit = (item: any): void => {
                if (item.mark?.role === 'axis-label' && item.opacity !== 0
                    && item.text != null && String(item.text).length > 0
                    && Number(item.datum?.value) >= Date.UTC(2022, 0, 1)) labels.push(item);
                for (const child of item.items ?? []) visit(child);
            };
            visit((view.scenegraph() as any).root);
            expect(labels.length).toBeGreaterThanOrEqual(2);
            expect(labels[0].text).toContain('2022');
            expect(labels.filter(label => String(label.text).includes('2022'))).toHaveLength(1);
            for (let index = 1; index < labels.length; index++) {
                expect(labels[index].text).toMatch(/^[A-Z][a-z]+( \d{1,2})?$/);
                expect(labels[index].bounds.x1 - labels[index - 1].bounds.x2).toBeGreaterThanOrEqual(0);
            }
        } finally {
            view.finalize();
        }
    });
});

describe('stacked measure endpoints', () => {
    function stackedArea(total: number): any {
        const values = [
            { year: 2000, cluster: 'A', share: 40 },
            { year: 2000, cluster: 'B', share: total - 40 },
            { year: 2001, cluster: 'A', share: 35 },
            { year: 2001, cluster: 'B', share: total - 35 },
        ];
        const out: any = assembleVegaLite({
            data: { values },
            semantic_types: { year: 'Year', cluster: 'Category', share: 'Quantity' },
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: 'year', y: 'share', color: 'cluster' },
                baseSize: { width: 400, height: 300 },
            },
            theme_spec: 'swiss',
        } as any);
        return out.spec ?? out;
    }

    it('keeps a clean stacked maximum flush with the axis', () => {
        const spec = stackedArea(100);
        expect(spec.encoding.y.scale).toMatchObject({ domainMin: 0, domainMax: 100, nice: false });
    });

    it('treats floating-point residue from calculated shares as flush', () => {
        const yearlyShares = [
            ['1955', 22.7131238639, 16.6700124857, 2.9797012748, 16.2510873496, 38.8083620953, 2.5777129306],
            ['1960', 23.1673306654, 15.8887417506, 3.0347038067, 16.6089891163, 38.6352683699, 2.6649662911],
            ['1965', 23.5800548972, 15.0968881093, 3.1139372122, 16.7420827415, 38.6837925492, 2.7832444907],
            ['1970', 23.8122264795, 14.1851153816, 3.1965034231, 16.5995289954, 39.3139453013, 2.8926804191],
            ['1975', 24.1962723441, 13.3226671714, 3.3192782807, 16.5053852188, 39.6345427027, 3.0218542823],
            ['1980', 24.9156312003, 12.5591286953, 3.5311844524, 16.5577898534, 39.2200529277, 3.2162128709],
            ['1985', 25.6874049251, 11.8031165523, 3.7351451602, 16.4680484502, 38.8244431604, 3.4818417517],
            ['1990', 26.3861262603, 11.0895550616, 3.9583434243, 16.3135719813, 38.5452173843, 3.7071858881],
            ['1995', 27.3018090463, 10.5337539377, 4.0952183708, 16.374040122, 37.8327450169, 3.8624335062],
            ['2000', 28.247815136, 10.0455245409, 4.3245615068, 16.4175767489, 36.9529066531, 4.0116154143],
            ['2005', 29.121162734, 9.7053050731, 4.5674750342, 16.3698617817, 36.0714490806, 4.1647462963],
        ] as const;
        const values = yearlyShares.flatMap(([year, ...shares]) =>
            shares.map((population_share, cluster) => ({ year, cluster: String(cluster), population_share }))
        );
        const out: any = assembleVegaLite({
            data: { values },
            semantic_types: { year: 'Year', cluster: 'Category', population_share: 'Quantity' },
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: 'year', y: 'population_share', color: 'cluster' },
                baseSize: { width: 300, height: 300 },
                title: 'Population share by cluster over time',
                subtitle: 'Shares are calculated within each year',
            },
        } as any);
        const spec = out.spec ?? out;
        const totals = yearlyShares.map(([, ...shares]) => shares.reduce((sum, share) => sum + share, 0));
        expect(Math.max(...totals)).toBeGreaterThan(100);
        expect(Math.max(...totals)).toBeCloseTo(100, 8);
        expect(spec.encoding.y.scale).toMatchObject({ domainMin: 0, domainMax: 100, nice: false });

        const compiled = compile(spec).spec as any;
        const yScale = compiled.scales.find((scale: any) => scale.name === 'y');
        expect(yScale).toMatchObject({ domainMin: 0, domainMax: 100, nice: false });
    });

    it('leaves a meaningful stacked excess eligible for outward nice rounding', () => {
        const out: any = assembleVegaLite({
            data: { values: [
                { year: 2000, cluster: 'A', share: 40 },
                { year: 2000, cluster: 'B', share: 60.3 },
            ] },
            semantic_types: { year: 'Year', cluster: 'Category', share: 'Quantity' },
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: 'year', y: 'share', color: 'cluster' },
                baseSize: { width: 400, height: 300 },
            },
        } as any);
        const spec = out.spec ?? out;
        // Not held at 100: the excess rounds outward like any free end.
        expect(spec.encoding.y.scale.domainMax).toBeGreaterThan(100.3);
        expect(spec.encoding.y.axis.values).toContain(100);
    });

});

describe('a wide, short plot is not a crowded one', () => {
    // A slide's strip: sixty-one yearly columns across a canvas three times as wide as it is tall.
    const years = Array.from({ length: 61 }, (_, i) => ({ year: 1957 + i, total: 40 + ((i * 37) % 90) }));
    const strip = (size: { width: number; height: number }) => vegaLiteStages({
        data: { values: years },
        semantic_types: { year: 'Year', total: 'Count' },
        chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'year' }, y: { field: 'total' } }, baseSize: size, canvasSize: size },
        theme_spec: { extends: 'economist', type: { axisLabel: { size: 14 } } },
    } as any).plan;

    it('keeps the house size on both axes: the years thin as a ruler, and the value axis is not pulled down with them', () => {
        const { axisLabels, design } = strip({ width: 894, height: 287 });
        for (const channel of ['x', 'y'] as const) {
            expect(axisLabels[channel].crowdedFrom).toBeUndefined();
            expect(axisLabels[channel].fontSize).toBe(design.axes[channel]!.label.fontSize);
        }
    });
});

// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { roundSample } from '../src/core/legend-plan';
import { exactPattern } from '../src/core/sample-format';
import { assembleVegaLite } from '../src/vegalite/assemble';
import { assembleECharts } from '../src/echarts/assemble';
import { assemblePlotly } from '../src/plotly/assemble';

/**
 * A size key lists three round values — a small, a middle and a large — however much room it has,
 * each symbol clearly larger than the last.
 */

const rows = (max: number) => Array.from({ length: 12 }, (_, i) => ({ v: 3 + (max - 3) * (i / 11) }));

describe('how many entries a size key lists', () => {
    it('three, even on a large chart with its key above the plot', () => {
        const values = rows(1350).map((row, i) => ({ ...row, x: i, y: i * 2, g: `g${i}` }));
        for (const canvasSize of [{ width: 400, height: 300 }, { width: 900, height: 700 }]) {
            const spec: any = assembleVegaLite({
                data: { values },
                semantic_types: { x: 'Quantity', y: 'Quantity', v: 'Quantity', g: 'Category' },
                chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', size: 'v', color: 'g' }, canvasSize },
            } as any);
            const sized = [spec, ...(spec.layer ?? [])].find((node: any) => node.encoding?.size?.legend?.values);
            expect(sized.encoding.size.legend.values).toHaveLength(3);
        }
    });
});

describe('a size key on large values', () => {
    const big = Array.from({ length: 12 }, (_, i) => ({ x: i, y: i * 2, v: 74e6 + (917e6 - 74e6) * (i / 11) }));
    const bubbles = (theme?: unknown): any => assembleVegaLite({
        data: { values: big }, semantic_types: { x: 'Quantity', y: 'Quantity', v: 'Quantity' },
        chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', size: 'v' }, canvasSize: { width: 500, height: 400 } },
        ...(theme ? { theme_spec: theme } : {}),
    } as any);

    it('draws area in proportion to value: a linear scale from zero, not a square root on top of the area', () => {
        for (const theme of [undefined, 'cartoon']) {
            const spec = bubbles(theme);
            const scale = (spec.encoding ?? spec.layer.find((l: any) => l.encoding?.size)?.encoding).size.scale;
            expect(scale.type).toBe('linear');
            expect(scale.zero).toBe(true);
        }
    });

    it('reaches the data’s largest, rounding just past it rather than far short', () => {
        expect(roundSample(big, 'v', 3)!.at(-1)).toBe(1e9);
        // Never far past: data reaching 600M keys 600M, not 1B.
        expect(roundSample([{ v: 50e6 }, { v: 600e6 }], 'v', 3)!.at(-1)).toBe(6e8);
    });

    it('prints its values as the house’s rulers do: compacted past a million unless the house never compacts', async () => {
        const never = { extends: 'cartoon', annotation: { numberFormat: { compact: { show: 'never' } } } };
        for (const [theme, expected] of [['nyt', ['200M', '500M', '1B']], ['cartoon', ['200M', '500M', '1B']], [never, ['200,000,000', '500,000,000', '1,000,000,000']]] as const) {
            const { _theme, ...spec } = bubbles(theme as any);
            expect((await legendLabels(spec)).filter((label) => /\d/.test(label))).toEqual(expected);
        }
    });
});

describe('the values a size key lists', () => {
    it('are round — two significant figures at most, as a ruler’s guides are', () => {
        for (const count of [3, 4, 5]) {
            for (const value of roundSample(rows(1350), 'v', count)!) expect(Number(value.toPrecision(2))).toBe(value);
        }
    });

    it('take as many as asked where the values hold them apart, the largest near the data’s largest', () => {
        expect(roundSample(rows(1350), 'v', 3)).toEqual([200, 500, 1500]);
        expect(roundSample(rows(1350), 'v', 4)).toEqual([100, 250, 1000, 1500]);
        expect(roundSample(rows(1350), 'v', 5)).toHaveLength(5);
    });

    it('span the data as a ruler does: ends on the guides at or just past its least and largest', () => {
        // Earthquake magnitudes 4.5–7.7, sized from zero: 4 · 6 · 8, not 3 · 5 · 7 nor 1 · 2.5 · 5.
        const quakes = [4.5, 4.8, 5.2, 5.6, 6.1, 6.5, 7.1, 7.7].map((v) => ({ v }));
        expect(roundSample(quakes, 'v', 3)).toEqual([4, 6, 8]);
        expect(roundSample([20, 35, 50, 65, 80].map((v) => ({ v })), 'v', 3)).toEqual([20, 50, 80]);
        expect(roundSample([0.12, 0.2, 0.28, 0.36].map((v) => ({ v })), 'v', 3)).toEqual([0.1, 0.25, 0.4]);
        expect(roundSample([{ v: 1e6 }, { v: 917e6 }], 'v', 3)!.at(-1)).toBe(1e9);
    });

    it('keep each end in the vicinity of the mark it stands for, else the guide just inside', () => {
        // 0–101 by 50 would end at 150, a bubble half again the largest: it ends at 100.
        expect(roundSample(Array.from({ length: 20 }, (_, i) => ({ v: (101 * i) / 19 })), 'v', 3)!.at(-1)).toBe(100);
        // 60–95: no 50 under the least.
        expect(roundSample([60, 70, 80, 95].map((v) => ({ v })), 'v', 3)).toEqual([60, 100]);
    });

    it('list the data’s own least and largest where no two round values look apart', () => {
        // 4.5–4.9 drawn from zero are one size: the key says so, rather than keying a scale from 0.
        expect(roundSample([4.5, 4.6, 4.7, 4.8, 4.9].map((v) => ({ v })), 'v', 3)).toEqual([4.5, 4.9]);
        expect(roundSample([0.31, 0.33, 0.36].map((v) => ({ v })), 'v', 3)).toEqual([0.31, 0.36]);
    });

    it('keep each symbol clearly larger than the last', () => {
        const values = roundSample(rows(1350), 'v', 5)!;
        for (let i = 1; i < values.length; i++) expect(Math.sqrt(values[i]) - Math.sqrt(values[i - 1])).toBeGreaterThan(Math.sqrt(1350) * 0.1);
    });

    it('are whole numbers where the field counts: no 2.5 people', () => {
        const crew = [1, 2, 3, 4, 6].map((v) => ({ v }));
        expect(roundSample(crew, 'v', 3)).toEqual([1, 2.5, 6]);
        expect(roundSample(crew, 'v', 3, true)).toEqual([1, 4, 6]);
        // A small count is keyed at whole numbers too, never a fraction below one.
        expect(roundSample([1, 2, 3, 4, 6].map((v) => ({ v })), 'v', 5, true)).toEqual([1, 2, 4, 6]);
    });

    it('key the data’s least where it is round and the smallest value lands just off it', () => {
        // A crew that dwindles to ten men keys 10, not 25: the least is what the reader meets.
        const crew = [600, 528, 522, 46, 45, 39, 10, 10].map((v) => ({ v }));
        expect(roundSample(crew, 'v', 5, true)![0]).toBe(10);
        expect(roundSample(crew, 'v', 5)![0]).toBe(10);
        // A least that is not round, or far below the smallest value, is left alone.
        expect(roundSample([600, 46, 3].map((v) => ({ v })), 'v', 5, true)![0]).not.toBe(3);
        expect(roundSample([{ v: 1 }, { v: 400 }, { v: 1000 }], 'v', 3)![0]).toBeGreaterThan(3);
    });

    it('never list zero', () => {
        expect(roundSample([{ v: 0 }, { v: 40 }, { v: 90 }], 'v', 5)!.every((v) => v > 0)).toBe(true);
    });
});

describe('a size key without a theme', () => {
    it('lists the planned round values rather than every tick of the scale', () => {
        const spec: any = assembleVegaLite({
            data: { values: rows(1350).map((row, i) => ({ ...row, x: i, y: i * 2 })) },
            semantic_types: { x: 'Quantity', y: 'Quantity', v: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', size: 'v' }, baseSize: { width: 300, height: 300 } },
        } as any);
        const values = spec.encoding?.size?.legend?.values ?? spec.layer?.find((layer: any) => layer.encoding?.size)?.encoding.size.legend?.values;
        expect(values).toBeDefined();
        expect(values.length).toBeGreaterThanOrEqual(3);
        expect(values.length).toBeLessThanOrEqual(5);
        expect(values).not.toContain(0);
    });
});

/** The labels a Vega-Lite spec's legend draws, title last. */
async function legendLabels(spec: any): Promise<string[]> {
    const svg = await new View(parse(compile(spec).spec), { renderer: 'none' }).toSVG();
    return [...svg.slice(svg.indexOf('role-legend')).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
}

const sizedBy = (scale: number, v: any = 'Quantity') => ({
    data: { values: [3.74, 3.29, 2.26, 1.59, 1.12, 0.11].map((n, i) => ({ x: i, y: i * 2, lon: -100 + i * 5, lat: 35 + i, v: +(n * scale).toPrecision(4) })) },
    semantic_types: { x: 'Quantity', y: 'Quantity', lon: 'Longitude', lat: 'Latitude', v },
});
const scatter = { chartType: 'Scatter Plot', encodings: { x: { field: 'x' }, y: { field: 'y' }, size: { field: 'v' } }, canvasSize: { width: 400, height: 300 } };

describe('the labels a size key prints', () => {
    it('print each sampled value as it is, not rounded to the scale’s ticks', async () => {
        for (const [scale, expected] of [
            [1, ['0.5', '2', '4']],
            [0.3, ['0.2', '0.5', '1']],
            [0.01, ['0.005', '0.02', '0.04']],
            [10, ['5', '20', '40']],
            [1000, ['500', '2,000', '4,000']],
        ] as const) {
            const spec: any = assembleVegaLite({ ...sizedBy(scale), chart_spec: scatter } as any);
            expect(spec.encoding.size.legend.values.length).toBe(expected.length);
            expect((await legendLabels(spec)).slice(0, -1)).toEqual(expected);
        }
    });

    it('do so on a map’s bubbles too', async () => {
        const spec: any = assembleVegaLite({ ...sizedBy(1), chart_spec: {
            chartType: 'Map', encodings: { longitude: { field: 'lon' }, latitude: { field: 'lat' }, size: { field: 'v' } }, canvasSize: { width: 500, height: 400 },
        } } as any);
        // The map is planned inside its box at its frame's shape — its keys above it, where that shows it
        // larger — so its bubbles size to that plot.
        expect((await legendLabels(spec)).slice(0, -1)).toEqual(['0.5', '2', '4']);
    });

    it('keep the field’s own format — a share, a currency — at the precision the samples need', async () => {
        const share: any = assembleVegaLite({ ...sizedBy(0.01, { semanticType: 'Percentage', intrinsicDomain: [0, 1] }), chart_spec: scatter } as any);
        expect((await legendLabels(share)).slice(0, -1)).toEqual(['0.5%', '2%', '4%']);
        const money: any = assembleVegaLite({ ...sizedBy(1, { semanticType: 'Amount', unit: 'USD' }), chart_spec: scatter } as any);
        expect((await legendLabels(money)).slice(0, -1)).toEqual(['$0.5', '$2', '$4']);
    });

    it('raise a format’s precision only where it would round a value away', () => {
        expect(exactPattern([0.5, 1, 2.5])).toBe(',.1~f');
        expect(exactPattern([500, 1000, 2500])).toBe(',.0~f');
        expect(exactPattern([0.0005, 0.001, 0.0025])).toBe(',.4~f');
        expect(exactPattern([0.5, 1, 2.5], ',d')).toBe(',.1~f');
        expect(exactPattern([5, 10, 25], ',d')).toBe(',d');
        expect(exactPattern([0.005, 0.01, 0.025], '.0~%')).toBe('.1~%');
        expect(exactPattern([0.05, 0.1, 0.25], '.0~%')).toBe('.0~%');
        expect(exactPattern([0.5, 1, 2.5], ',.2f')).toBe(',.2f');
        expect(exactPattern([0.005, 0.01, 0.025], ',.2f')).toBe(',.3~f');
        expect(exactPattern([2500, 5000], '.1~s')).toBe('.2~s');
        expect(exactPattern([2500, 5000], '~s')).toBe('~s');
    });

    it('print exactly in Plotly’s key and ECharts’ size map, however small the values', () => {
        const input = (scale: number): any => ({
            data: { values: Array.from({ length: 20 }, (_, i) => ({ x: i, y: i * 2, v: +((0.11 + 3.63 * i / 19) * scale).toPrecision(4) })) },
            semantic_types: { x: 'Quantity', y: 'Quantity', v: 'Quantity' },
            chart_spec: scatter,
        });
        const plotly: any = assemblePlotly(input(0.0001));
        const notes = ((plotly.figure ?? plotly).layout.annotations ?? []).map((a: any) => a.text).filter((t: string) => !t.startsWith('<b>'));
        expect(notes).toEqual(['0.00005', '0.0002', '0.0004']);
        const echarts: any = assembleECharts(input(0.01));
        expect((echarts.option ?? echarts).visualMap[0].text).toEqual(['0.037', '0.0011']);
        const big: any = assembleECharts(input(1));
        expect((big.option ?? big).visualMap[0].text).toEqual(['3.7', '0.11']);
    });
});

describe('a size key on a field that counts', () => {
    it('lists whole numbers where the semantic type is a count, and may list fractions for a quantity', () => {
        const legendValues = (sizeType: string): number[] => {
            const spec: any = assembleVegaLite({
                data: { values: [6, 5, 4, 3, 2, 1].map((v, i) => ({ v, x: i, y: i * 2 })) },
                semantic_types: { x: 'Quantity', y: 'Quantity', v: sizeType },
                chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', size: 'v' }, canvasSize: { width: 400, height: 300 } },
            } as any);
            const sized = [spec, ...(spec.layer ?? [])].find((node: any) => node.encoding?.size?.legend?.values);
            return sized?.encoding.size.legend.values ?? [];
        };
        const counted = legendValues('Count');
        expect(counted.length).toBeGreaterThan(1);
        expect(counted.every((value) => Number.isInteger(value))).toBe(true);
        expect(legendValues('Quantity')).toContain(2.5);
    });
});

describe('a colour key to values prints its stops as the size key and the rulers do', () => {
    const coloured = (lo: number, hi: number, color: Record<string, unknown>, theme?: string): any => assembleVegaLite({
        data: { values: Array.from({ length: 40 }, (_, i) => ({ x: i, y: (i * 7) % 40, v: lo + (hi - lo) * i / 39 })) },
        semantic_types: { x: 'Number', y: 'Number', v: 'Quantity' },
        chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color }, canvasSize: { width: 360, height: 240 } },
        ...(theme ? { theme_spec: theme } : {}),
    } as any);
    const numbers = async (spec: any) => (await legendLabels(spec)).filter((label) => /\d/.test(label));

    it('compacts a ramp’s and a stepped key’s numbers past a million, themed or not', async () => {
        for (const theme of [undefined, 'nyt']) {
            for (const color of [{ field: 'v' }, { field: 'v', bins: 5 }]) {
                expect(await numbers(coloured(1e6, 917e6, color, theme))).toEqual(['200M', '400M', '600M', '800M']);
            }
        }
    });

    it('labels a ramp at a ruler’s round values inside its span, each as exact as it needs', async () => {
        expect(await numbers(coloured(0.12, 0.36, { field: 'v' }))).toEqual(['0.15', '0.2', '0.25', '0.3', '0.35']);
        // However many the ramp's length holds, they step evenly by a round step and stay in the span.
        const quakes = (await numbers(coloured(4.5, 7.7, { field: 'v' }))).map(Number);
        const step = quakes[1] - quakes[0];
        expect([0.5, 1, 2]).toContain(step);
        quakes.forEach((value, i) => {
            expect(value).toBeGreaterThanOrEqual(4.5);
            expect(value).toBeLessThanOrEqual(7.7);
            if (i > 0) expect(value - quakes[i - 1]).toBeCloseTo(step);
        });
    });
});

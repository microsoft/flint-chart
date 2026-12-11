import { describe, it, expect } from 'vitest';
import { assembleVegaLite, type ChartAssemblyInput } from '../src';
import { CYCLIC_SCHEME_STOPS, DEFAULT_CYCLIC_SCHEME, sampleCyclicDiscrete } from '../src/core/cyclic-schemes';
import { inferCyclicPlacement } from '../src/core/semantic-types';

const DEFAULT_STOPS = CYCLIC_SCHEME_STOPS[DEFAULT_CYCLIC_SCHEME];

describe('cyclic colour scales', () => {
    it('gives Direction a half-open cyclic range without duplicating start and end', () => {
        const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const spec = assembleVegaLite({
            data: { values: dirs.map((dir, i) => ({ dir, speed: 10 + i, gusts: 15 + i })) },
            semantic_types: { dir: 'Direction', speed: 'Quantity', gusts: 'Quantity' },
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: 'speed', y: 'gusts', color: 'dir' },
            },
        }) as any;

        const scale = spec.encoding?.color?.scale;
        expect(scale?.scheme).toBeUndefined();
        expect(scale?.domain).toEqual(dirs);
        expect(scale?.range).toHaveLength(8);
        // Half-open [0, 1): N (0/8) and NW (7/8) are distinct adjacent colours, not duplicates.
        expect(scale.range[0]).not.toBe(scale.range[7]);
        expect(scale.range).toEqual(sampleCyclicDiscrete(DEFAULT_STOPS, dirs, inferCyclicPlacement('Direction', dirs)));
    });

    it('places wrapping partial cyclic subsets at their true canonical phase', () => {
        const full = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        const fullRange = sampleCyclicDiscrete(DEFAULT_STOPS, full, inferCyclicPlacement('Direction', full));
        const subset = ['N', 'E', 'S', 'NW'];
        const spec = assembleVegaLite({
            data: { values: subset.map((dir, i) => ({ dir, speed: 10 + i, gusts: 15 + i })) },
            semantic_types: { dir: 'Direction', speed: 'Quantity', gusts: 'Quantity' },
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: 'speed', y: 'gusts', color: 'dir' },
            },
        }) as any;

        const scale = spec.encoding?.color?.scale;
        expect(scale?.domain).toEqual(subset);
        expect(scale?.range).toEqual([fullRange[0], fullRange[2], fullRange[4], fullRange[7]]);
    });

    it('falls back to categorical colours when a discrete cycle is incomplete (e.g. only N and W, Jan–Mar, or W1–W4)', () => {
        for (const [semType, vals] of [
            ['Direction', ['N', 'W']],
            ['Direction', ['N', 'NE', 'E', 'SE']],
            ['Month', ['Jan', 'Feb', 'Mar']],
            ['Week', ['W1', 'W2', 'W3', 'W4']],
        ] as const) {
            const spec = assembleVegaLite({
                data: { values: vals.map((v, i) => ({ k: v, x: i + 1, y: i * 2 + 1 })) },
                semantic_types: { k: semType, x: 'Quantity', y: 'Quantity' },
                chart_spec: {
                    chartType: 'Scatter Plot',
                    encodings: { x: 'x', y: 'y', color: 'k' },
                },
            }) as any;

            const scale = spec.encoding?.color?.scale;
            expect(scale?.scheme).toBe('tableau10');
            expect(scale?.range).toBeUndefined();
        }
    });

    it('uses cyclic colours for Month and Hour while keeping Year sequential', () => {
        const monthSpec = assembleVegaLite({
            data: {
                values: ['Jan', 'Apr', 'Jul', 'Oct', 'Dec'].map((m, i) => ({ m, x: i, y: i * 2 })),
            },
            semantic_types: { m: 'Month', x: 'Quantity', y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: 'm' } },
        }) as any;
        expect(Array.isArray(monthSpec.encoding?.color?.scale?.range)).toBe(true);
        expect(monthSpec.encoding?.color?.scale?.range).toHaveLength(5);

        const hourSpec = assembleVegaLite({
            data: {
                values: [0, 6, 12, 18, 23].map((h) => ({ h: String(h), x: h, y: h * 2 })),
            },
            semantic_types: { h: 'Hour', x: 'Quantity', y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: { field: 'h', scheme: 'twilightshifted' } } },
        }) as any;
        const hourRange = hourSpec.encoding?.color?.scale?.range;
        expect(hourRange).toHaveLength(5);
        // 0h is midnight dark (#2f1436), 12h is noon light (#e2d9e2)
        expect(hourRange[0]).toBe('#2f1436');
        expect(hourRange[2]).toBe('#e2d9e2');

        const yearSpec = assembleVegaLite({
            data: {
                values: [2020, 2021, 2022, 2023].map((yr, i) => ({ yr, x: i, y: i + 1 })),
            },
            semantic_types: { yr: 'Year', x: 'Quantity', y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: 'yr' } },
        }) as any;
        expect(yearSpec.encoding?.color?.scale?.scheme).toBe('viridis');
    });

    it('supports explicit circular continuous schemes + domain + half-open bins on quantitative fields', () => {
        const rows = [
            { x: 'A', y: 'R1', aspect: 15 },
            { x: 'B', y: 'R1', aspect: 120 },
            { x: 'A', y: 'R2', aspect: 245 },
            { x: 'B', y: 'R2', aspect: 350 },
        ];
        const baseInput: ChartAssemblyInput = {
            data: { values: rows },
            semantic_types: { x: 'Category', y: 'Category', aspect: { semanticType: 'Quantity', unit: '°' } },
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: 'x', y: 'y', color: { field: 'aspect', scheme: 'horizon', domain: [0, 360] } },
            },
        };

        const continuous = assembleVegaLite(baseInput) as any;
        expect(continuous.encoding?.color?.scale?.domain).toEqual([0, 360]);
        expect(continuous.encoding?.color?.scale?.range).toEqual(DEFAULT_STOPS);
        expect(continuous.encoding?.color?.scale?.scheme).toBeUndefined();

        const binned = assembleVegaLite({
            ...baseInput,
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: 'x', y: 'y', color: { field: 'aspect', scheme: 'horizon', domain: [0, 360], bins: 8 } },
            },
        }) as any;
        expect(binned.encoding?.color?.scale?.type).toBe('threshold');
        expect(binned.encoding?.color?.scale?.domain).toEqual([45, 90, 135, 180, 225, 270, 315]);
        expect(binned.encoding?.color?.scale?.range).toHaveLength(8);
        expect(binned.encoding?.color?.scale?.range[0]).not.toBe(binned.encoding?.color?.scale?.range[7]);
    });

    it('preserves an explicit cyclic scheme when a house theme is applied', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { site: 'A', doy: 5, lat: 40 },
                    { site: 'B', doy: 185, lat: 45 },
                    { site: 'C', doy: 360, lat: 50 },
                ],
            },
            semantic_types: { site: 'Category', lat: 'Quantity', doy: 'Quantity' },
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: {
                    x: 'doy',
                    y: 'lat',
                    color: { field: 'doy', scheme: 'twilight', domain: [1, 366] },
                },
            },
            theme_spec: 'economist',
        }) as any;

        expect(spec.encoding?.color?.scale?.domain).toEqual([1, 366]);
        expect(spec.encoding?.color?.scale?.range).toEqual(CYCLIC_SCHEME_STOPS.twilight);
    });
});

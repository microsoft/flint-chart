import { describe, expect, it } from 'vitest';
import { assembleVegaLite } from '../src';

const house = { id: 'in', label: 'In', ink: { surface: { canvas: '#ffffff' } }, legend: { show: 'always', placement: ['inside', 'right'], direction: 'vertical', title: 'omit' } } as any;
const codes = (spec: any) => spec._theme.report.map((r: any) => r.code);
const orient = (spec: any) => spec.config?.legend?.orient;

describe('LG1: a key inside the plot gives way where the marks fill its corner', () => {
    it('moves a pie’s key to the next placement: the pie fills the plot', () => {
        const spec = assembleVegaLite({
            data: { values: [{ B: 'Chrome', S: 65 }, { B: 'Safari', S: 18 }, { B: 'Edge', S: 5 }, { B: 'Firefox', S: 3 }] },
            semantic_types: { B: 'Category', S: 'Percentage' },
            chart_spec: { chartType: 'Pie Chart', encodings: { color: 'B', size: 'S' }, baseSize: { width: 300, height: 300 } },
            theme_spec: house,
        } as any) as any;
        expect(orient(spec)).toBe('right');
        expect(codes(spec)).toContain('legend-inside-covered');
    });

    it('moves a rising line chart’s key to the corner the lines leave clear', () => {
        const values = ['Norway', 'China'].flatMap((C, s) => [2018, 2019, 2020, 2021, 2022, 2023].map((Year, i) => ({ Year, C, V: 10 + i * (s ? 6 : 16) })));
        const spec = assembleVegaLite({
            data: { values }, semantic_types: { Year: 'Year', C: 'Country', V: 'Percentage' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'V', color: 'C' }, baseSize: { width: 400, height: 260 } },
            theme_spec: house,
        } as any) as any;
        expect(orient(spec)).toBe('top-left');
        expect(codes(spec)).not.toContain('legend-inside-covered');
    });

    it('moves the key out of the plot where the marks reach every corner', () => {
        const values = ['Up', 'Down'].flatMap((C, s) => [2018, 2019, 2020, 2021, 2022, 2023].map((Year, i) => ({ Year, C, V: s ? 100 - i * 20 : i * 20 })));
        const spec = assembleVegaLite({
            data: { values }, semantic_types: { Year: 'Year', C: 'Category', V: 'Quantity' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'V', color: 'C' }, baseSize: { width: 400, height: 260 } },
            theme_spec: house,
        } as any) as any;
        expect(orient(spec)).toBe('right');
        expect(codes(spec)).toContain('legend-inside-covered');
    });

    it('keeps the key inside where its corner is clear', () => {
        const values = ['A', 'B'].flatMap((C, s) => [2018, 2019, 2020, 2021, 2022, 2023].map((Year, i) => ({ Year, C, V: 90 - i * 12 - s * 10 })));
        const spec = assembleVegaLite({
            data: { values }, semantic_types: { Year: 'Year', C: 'Category', V: 'Quantity' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'V', color: 'C' }, baseSize: { width: 400, height: 260 } },
            theme_spec: house,
        } as any) as any;
        expect(orient(spec)).toBe('top-right');
        expect(codes(spec)).not.toContain('legend-inside-covered');
    });
});

describe('a map keeps its key inside, over its open sea', () => {
    // Quakes along the Pacific and Atlantic rims; the North and South Pacific's far west stay open.
    const quakes = [
        [-72, -33, 6.1], [-70, -20, 5.4], [-77, -12, 5.0], [-80, 8, 7.7], [-90, 14, 5.2], [-105, 19, 5.6],
        [-122, 38, 4.8], [-152, 58, 6.5], [-30, 0, 6.8], [-15, -30, 5.0], [140, 36, 6.0], [146, -6, 6.4],
        [168, -21, 6.6], [178, -18, 5.9], [120, 14, 5.7], [95, 3, 6.2], [25, 38, 4.9], [70, 36, 5.1],
    ].map(([lon, lat, magnitude]) => ({ lon, lat, magnitude }));
    const map = (theme?: unknown, rows = quakes, properties: Record<string, unknown> = {}) => assembleVegaLite({
        data: { values: rows }, semantic_types: { lon: 'Longitude', lat: 'Latitude', magnitude: 'Quantity' },
        chart_spec: { chartType: 'Map', encodings: { longitude: 'lon', latitude: 'lat', size: 'magnitude' }, chartProperties: { region: 'world', ...properties }, canvasSize: { width: 930, height: 380 } },
        ...(theme ? { theme_spec: theme } : {}),
    } as any) as any;
    const keyOrient = (spec: any) => spec.encoding?.size?.legend?.orient ?? spec.layer?.find((layer: any) => layer.encoding?.size)?.encoding.size.legend?.orient ?? spec.config?.legend?.orient;

    it('takes a corner its points leave clear, whatever edge the house ranks; the house\u2019s edge where none is', () => {
        const inside = map('economist');
        expect(['top-left', 'top-right', 'bottom-left', 'bottom-right']).toContain(keyOrient(inside));
        // A Mercator frame filled edge to edge leaves no corner clear: the key keeps the house's edge.
        const grid = Array.from({ length: 21 }, (_, i) => Array.from({ length: 11 }, (_, j) => ({ lon: -120 + i * 2.5, lat: 25 + j * 2.5, magnitude: 5 }))).flat();
        const crowded = map('economist', grid, { projection: 'mercator' });
        expect(['top', 'right', 'bottom', 'left']).toContain(keyOrient(crowded));
    });
});

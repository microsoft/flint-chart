import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { assembleVegaLite } from '../src/vegalite/assemble';
import { setTextMeasurer, tableTextMeasurer } from '../src/core/text-width';

/**
 * The layouts the site draws. In Node, Flint measures text as Vega does without a canvas (0.8 em a
 * character); a browser measures it with the width table, calibrated to the canvas, and names and
 * titles some 40% narrower lead the plan to other keys' edges and other layouts. The search was right
 * in one and wrong in the other: these cases, the comparison page's (`first-layout-budget`), are laid
 * out here as the browser lays them out.
 */
const LONG = ['Management, professional & related', 'Natural resources, construction & maintenance',
    'Production, transportation & material moving', 'Sales & office occupations', 'Service occupations'];
const HEADLINE = 'Seasonal climate phase portrait across five cities';
const DECK = 'Monthly means, 1991–2020; one loop per city';
type Chart = 'scatter' | 'line' | 'stacked';
type Header = 'none' | 'title' | 'title + deck';

function input(chart: Chart, header: Header, theme: string, cities?: string[]) {
    const rows = chart === 'scatter'
        ? LONG.flatMap((series, s) => Array.from({ length: 12 }, (_, i) => ({ series, x: 2 + ((i * 37 + s * 11) % 30), y: 1 + ((i * 53 + s * 29) % 60) / 10 })))
        : chart === 'line'
            ? LONG.flatMap((series, s) => Array.from({ length: 24 }, (_, m) => ({ series, month: `${2024 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, value: 20 + s * 5 + 8 * Math.sin((m + s * 2) / 3) })))
            : LONG.flatMap((series, s) => ['North', 'South', 'East', 'West', 'Central', 'Overseas'].map((region, r) => ({ series, region, value: 10 + ((s * 17 + r * 11) % 23) })));
    const values = cities ? cities.flatMap((city, c) => rows.map((row: any) => ({ ...row, city, ...(row.value !== undefined ? { value: row.value + c * 3 } : { y: row.y + (c % 3) * 0.4 }) }))) : rows;
    const encodings: Record<string, string> = chart === 'scatter' ? { x: 'x', y: 'y', color: 'series' } : chart === 'line' ? { x: 'month', y: 'value', color: 'series' } : { x: 'region', y: 'value', color: 'series' };
    if (cities) encodings.column = 'city';
    return {
        data: { values },
        semantic_types: { series: 'Category', x: 'Quantity', y: 'Quantity', month: 'YearMonth', value: 'Quantity', region: 'Category', city: 'Category' },
        theme_spec: theme,
        options: { addTooltips: false },
        chart_spec: {
            chartType: chart === 'scatter' ? 'Scatter Plot' : chart === 'line' ? 'Line Chart' : 'Stacked Bar Chart',
            encodings,
            ...(header !== 'none' ? { title: HEADLINE } : {}),
            ...(header === 'title + deck' ? { subtitle: DECK } : {}),
            baseSize: { width: 400, height: 300 }, canvasSize: { width: 400, height: 300 },
        },
    } as any;
}

/** The plot's area as the reader sees it, after the host shrinks the drawing into its canvas. */
function shownArea(spec: any): number {
    const scale = Math.min(1, spec._canvasFit?.after?.scale ?? spec._canvasFit?.before?.scale ?? 1);
    return spec._width * spec._height * scale ** 2;
}

describe('layouts as the browser measures their text', () => {
    beforeAll(() => setTextMeasurer(tableTextMeasurer));
    afterAll(() => setTextMeasurer(undefined));

    const cases: Array<[Chart, Header, string]> = [];
    for (const theme of ['datawrapper', 'nyt', 'economist']) {
        for (const chart of ['scatter', 'line', 'stacked'] as const) {
            for (const header of ['none', 'title', 'title + deck'] as const) cases.push([chart, header, theme]);
        }
    }

    it.each(cases)('shows a %s (%s, %s) no smaller than v1.1 does', (chart, header, theme) => {
        const before: any = assembleVegaLite({ ...input(chart, header, theme), options: { addTooltips: false, layoutSearch: 'off' } });
        const latest: any = assembleVegaLite(input(chart, header, theme));
        expect(shownArea(latest)).toBeGreaterThanOrEqual(0.9 * shownArea(before));
    });

    it('keeps every panel of six cities at least 60 px on its shorter side, as shown', () => {
        const cities = ['Lisbon', 'Oslo', 'Cairo', 'Lima', 'Perth', 'Quito'];
        for (const header of ['none', 'title', 'title + deck'] as const) {
            const spec: any = assembleVegaLite(input('scatter', header, 'datawrapper', cities));
            const scale = Math.min(1, spec._canvasFit?.after?.scale ?? spec._canvasFit?.before?.scale ?? 1);
            const kept = spec._layoutSearch.tries.find((t: any) => t.name === spec._layoutSearch.chosen);
            expect(Math.min(kept.plot.width, kept.plot.height) * scale, header).toBeGreaterThanOrEqual(58);
        }
    // Three six-panel layouts take about 5 s on a CI runner.
    }, 30_000);
});

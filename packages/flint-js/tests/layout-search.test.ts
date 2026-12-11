import { describe, expect, it } from 'vitest';
import { assembleVegaLite, openVegaLiteSession } from '../src/vegalite/assemble';
import { MOST_LAYOUTS, scoreLayout } from '../src/core/layout-search';

/**
 * The first-layout search: a chart's furniture is measured and it is laid out again with that as its
 * allowance, more tried only where that does not read well, and the best kept — never worse than the
 * fixed allowance and the fit alone.
 */

const LONG = ['Management, professional & related', 'Natural resources, construction & maintenance',
    'Production, transportation & material moving', 'Sales & office occupations', 'Service occupations'];

const scatter = (names: string[], theme: string | Record<string, unknown>, canvas: { width: number; height: number }, options: Record<string, unknown> = {}) => ({
    data: { values: names.flatMap((series, s) => Array.from({ length: 12 }, (_, i) => ({ series, x: 2 + ((i * 37 + s * 11) % 30), y: 1 + ((i * 53 + s * 29) % 60) / 10 }))) },
    semantic_types: { series: 'Category', x: 'Quantity', y: 'Quantity' },
    theme_spec: theme,
    options: { addTooltips: false, ...options },
    chart_spec: {
        chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: 'series' },
        title: 'Seasonal climate phase portrait across five cities', baseSize: canvas, canvasSize: canvas,
    },
} as any);

describe('the first-layout search', () => {
    it('keeps the measured layout of a chart that reads well, in two layouts, within its canvas', () => {
        const canvas = { width: 640, height: 480 };
        const search = openVegaLiteSession(scatter(['North', 'South', 'West'], 'nyt', canvas)).plan.layoutSearch!;
        expect(search.chosen).toBe('P1');
        expect(search.layouts).toBe(2);
        // Every layout counted, the containment's included: the measured allowance lands within the canvas.
        expect(search.planned).toBe(2);
        const [kept] = search.tries;
        expect(kept.drawing.width).toBeLessThanOrEqual(canvas.width);
        expect(kept.drawing.height).toBeLessThanOrEqual(canvas.height);
    });

    it('tries more where the measured layout does not read well, keeping none worse than today\'s', () => {
        for (const theme of ['datawrapper', 'nyt', 'economist']) {
            const search = openVegaLiteSession(scatter(LONG, theme, { width: 400, height: 300 })).plan.layoutSearch!;
            const today = search.tries.find((entry) => entry.name === 'T');
            const kept = search.tries.find((entry) => entry.name === search.chosen)!;
            expect(today, theme).toBeDefined();
            expect(kept.score.score, theme).toBeGreaterThanOrEqual(today!.score.score);
            expect(search.layouts, theme).toBeLessThanOrEqual(MOST_LAYOUTS);
        }
    });

    it('starts a resize from the arrangement on screen', () => {
        // A house whose long names the fit sets above the plot, the headline a size down: the arrangement on screen has edits.
        const session = openVegaLiteSession(scatter(LONG, 'bbc', { width: 400, height: 300 }));
        expect(session.plan.layoutSearch!.choice.treatment).toBeDefined();
        const resized = session.replan({ size: { width: 410, height: 300 } }).plan.layoutSearch!;
        expect(resized.warm).toBe(true);
        expect(resized.tries[0].name).toBe('warm');
    });

    it('draws the first layout again where measuring would give its plot no more room', () => {
        // A canvas larger than the base: the plot stops at what the base lets it stretch to, and the
        // drawing stands within the canvas, so a layout for the measured furniture would only repeat it.
        const input = scatter(['North', 'South', 'West'], 'nyt', { width: 400, height: 300 });
        input.chart_spec.canvasSize = { width: 600, height: 450 };
        const search = openVegaLiteSession(input).plan.layoutSearch!;
        expect(search.chosen).toBe('P1');
        expect(search.tries[0].plot).toEqual(search.first);
        expect(search.planned).toBe(1);
    });

    it('lays out as today a plot no allowance sizes, or one its furniture leaves no room', () => {
        const pie = {
            data: { values: ['A', 'B', 'C', 'D'].map((slice, i) => ({ slice, share: 10 + i * 5 })) },
            semantic_types: { slice: 'Category', share: 'Quantity' },
            chart_spec: { chartType: 'Pie Chart', encodings: { color: 'slice', size: 'share' }, baseSize: { width: 400, height: 300 }, canvasSize: { width: 400, height: 300 } },
        } as any;
        expect(openVegaLiteSession(pie).plan.layoutSearch).toBeUndefined();
    });

    it('lays out small multiples at the wrap that reads best, never worse than today, and holds an author\'s', () => {
        const cities = ['Lisbon', 'Oslo', 'Cairo', 'Lima', 'Perth', 'Quito'];
        const grid = (chartProperties?: Record<string, unknown>) => ({
            data: { values: cities.flatMap((city, c) => Array.from({ length: 10 }, (_, i) => ({ city, x: i + c, y: (i * 7 + c * 3) % 20 }))) },
            semantic_types: { city: 'Category', x: 'Quantity', y: 'Quantity' },
            theme_spec: 'datawrapper',
            options: { addTooltips: false },
            chart_spec: {
                chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', column: 'city' }, title: 'Six cities',
                baseSize: { width: 400, height: 300 }, canvasSize: { width: 600, height: 450 }, ...(chartProperties ? { chartProperties } : {}),
            },
        } as any);
        const today = openVegaLiteSession({ ...grid(), options: { addTooltips: false, layoutSearch: 'off' } }).plan;
        const search = openVegaLiteSession(grid()).plan;
        const tried = search.layoutSearch!;
        const kept = tried.tries.find((entry) => entry.name === tried.chosen)!;
        // Six panels in one row of a 600 px canvas are narrow and tall; a wrap into rows fills it better.
        expect(today.layout.facet!.columns).toBe(6);
        expect(search.layout.facet!.rows).toBeGreaterThan(1);
        expect(search.layout.facet!.rows).toBeLessThanOrEqual(4);
        const t = tried.tries.find((entry) => entry.name === 'T');
        if (t) expect(kept.score.score).toBeGreaterThanOrEqual(t.score.score);
        // A resize keeps the wrap on screen.
        expect(tried.choice.treatment?.columns).toBe(search.layout.facet!.columns);
        // The author's columns stand: no other wrap is tried.
        const held = openVegaLiteSession(grid({ facetColumns: 6 })).plan;
        expect(held.layout.facet!.columns).toBe(6);
        expect(held.layoutSearch!.tries.some((entry) => entry.name === 'W')).toBe(false);
    });

    it('holds every layout it plans to the shape of the first layout or the base, the room it frees unused', () => {
        const canvas = { width: 400, height: 300 };
        for (const theme of ['datawrapper', 'nyt', 'economist']) {
            const search = openVegaLiteSession(scatter(['North', 'South', 'West'], theme, canvas)).plan.layoutSearch!;
            const first = search.first.width / search.first.height;
            const lo = Math.min(first, canvas.width / canvas.height) / 1.15;
            const hi = Math.max(first, canvas.width / canvas.height) * 1.15;
            for (const entry of search.tries.filter((tried) => tried.name !== 'T')) {
                const ratio = entry.plot.width / entry.plot.height;
                expect(ratio, `${theme} ${entry.name}`).toBeGreaterThanOrEqual(lo - 0.02);
                expect(ratio, `${theme} ${entry.name}`).toBeLessThanOrEqual(hi + 0.02);
            }
        }
    });

    it('counts only the panels a layout draws, and each it leaves out costs more than any gain', () => {
        // Six panels in a grid capped at one row of four (the room its furniture leaves holds no more),
        // against all six in two rows of three: the same panels, the same canvas.
        const estimate = (panel: { width: number; height: number }) => ({
            panel, scale: 1, flags: [], drawing: { width: 390, height: 290 },
        }) as any;
        const score = (grid: { columns: number; rows: number }, panel: { width: number; height: number }) => scoreLayout({
            estimate: estimate(panel), box: { width: 400, height: 300 }, cut: 0, names: 0, keyMoved: false, turned: 0,
            grid: { ...grid, panels: 6 },
        });
        const capped = score({ columns: 4, rows: 1 }, { width: 80, height: 110 });
        const all = score({ columns: 3, rows: 2 }, { width: 100, height: 80 });
        expect(capped.fill).toBeCloseTo((4 * 80 * 110) / (400 * 300), 5);
        expect(capped.score).toBeLessThan(all.score - 0.2);
    });

    it('runs only where asked: not with the search off, nor without a canvas', () => {
        const canvas = { width: 400, height: 300 };
        expect(openVegaLiteSession(scatter(LONG, 'datawrapper', canvas, { layoutSearch: 'off' })).plan.layoutSearch).toBeUndefined();
        const loose = scatter(LONG, 'datawrapper', canvas);
        delete loose.chart_spec.canvasSize;
        expect(openVegaLiteSession(loose).plan.layoutSearch).toBeUndefined();
    });
});

describe('a stated plot shape (plotAspect)', () => {
    const canvas = { width: 640, height: 480 };
    const ratioOf = (input: any) => {
        const spec: any = assembleVegaLite(input);
        return spec._width / spec._height;
    };

    it('holds the plot inside the range the author or the house states, the search on or off', () => {
        expect(ratioOf(scatter(['North', 'South', 'West'], 'nyt', canvas))).toBeGreaterThan(1.3);
        expect(ratioOf(scatter(['North', 'South', 'West'], 'nyt', canvas, { plotAspect: { max: 1 } }))).toBeLessThanOrEqual(1.01);
        expect(ratioOf(scatter(['North', 'South', 'West'], 'nyt', canvas, { plotAspect: { max: 1 }, layoutSearch: 'off' }))).toBeLessThanOrEqual(1.01);
        const house = { extends: 'nyt', compileDefaults: { plotAspect: { max: 1 } } };
        expect(ratioOf(scatter(['North', 'South', 'West'], house, canvas))).toBeLessThanOrEqual(1.01);
        expect(ratioOf(scatter(['North', 'South', 'West'], 'nyt', canvas, { plotAspect: { min: 2, max: 2 } }))).toBeCloseTo(2, 1);
    });

    it('moves only a side the bands do not set', () => {
        const bars = (options: Record<string, unknown>) => ({
            data: { values: ['North', 'East', 'South', 'West', 'Central'].map((region, r) => ({ region, value: 10 + r * 3 })) },
            semantic_types: { region: 'Category', value: 'Quantity' }, theme_spec: 'nyt',
            options: { addTooltips: false, ...options },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'region', y: 'value' }, baseSize: { width: 400, height: 300 }, canvasSize: { width: 400, height: 300 } },
        } as any);
        const free: any = assembleVegaLite(bars({}));
        const held: any = assembleVegaLite(bars({ plotAspect: { min: 2 } }));
        expect(free._width / free._height).toBeLessThan(2);
        expect(held._width).toBe(free._width);
        expect(held._width / held._height).toBeCloseTo(2, 1);
    });
});

import { describe, expect, it } from 'vitest';
import { compile } from 'vega-lite';
import { openVegaLiteSession } from '../src/vegalite/assemble';

/**
 * The canvas fit judges a plan on its estimate of what stands around the plot; each part here was
 * found off against what Vega draws (debug gym, furniture calibration).
 */

const canvas = { width: 640, height: 360 };
const scatter = (theme?: unknown, extra: Record<string, unknown> = {}) => openVegaLiteSession({
    data: { values: Array.from({ length: 36 }, (_, i) => ({ x: 2 + ((i * 37) % 30), y: 1 + ((i * 53) % 60) / 10, series: ['North', 'South', 'West'][i % 3] })) },
    semantic_types: { x: 'Quantity', y: 'Quantity', series: 'Category' },
    ...(theme ? { theme_spec: theme } : {}),
    // The estimate on the first layout, which the fit judges; the first-layout search would measure it and lay out again.
    options: { addTooltips: false, layoutSearch: 'off' },
    chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y' }, baseSize: canvas, canvasSize: canvas, ...extra },
} as any);
const partsOf = (session: ReturnType<typeof openVegaLiteSession>) => {
    const fit = session.plan.canvasFit;
    return ((fit?.after ?? fit?.before)?.parts?.reserve ?? {}) as Record<string, number>;
};

describe('the furniture estimate counts what is drawn', () => {
    it('counts an x title a house lays flat: only a y title has anything to turn', () => {
        expect(partsOf(scatter('economist')).xTitle).toBeGreaterThan(15);
    });

    it('counts a flat y title once under a key above the plot that already clears it', () => {
        const session = scatter('datawrapper', { encodings: { x: 'x', y: 'y', color: 'series' } });
        expect(session.plan.legend.layout?.footprint.some((edge) => edge.orient === 'top')).toBe(true);
        expect(partsOf(session).stackedKeys).toBeGreaterThan(0);
        expect(partsOf(session).flatYTitle).toBeUndefined();
    });

    it('counts the half line a top tick label stands above the plot', () => {
        const top = partsOf(scatter(undefined, { title: 'A headline' })).rulerTop;
        expect(top).toBeGreaterThanOrEqual(5);
        expect(top).toBeLessThanOrEqual(7);
    });

    it('counts a headline wider than the chart in the drawing width', () => {
        const session = scatter('datawrapper', { title: 'A headline long enough to run past a chart its plot keeps narrow, and wrap' });
        const before = session.plan.canvasFit?.after ?? session.plan.canvasFit?.before;
        expect(before?.drawing.width).toBeGreaterThan(session.plan.plot.width + 100);
    });
});

describe('series named at the line ends keep the y title', () => {
    it('draws the flat y title the plan reserved', () => {
        const series = ['North', 'South', 'West'];
        const session = openVegaLiteSession({
            data: { values: series.flatMap((s, i) => Array.from({ length: 24 }, (_, m) => ({ series: s, month: `${2024 + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`, value: 20 + i * 5 + 8 * Math.sin((m + i * 2) / 3) }))) },
            semantic_types: { series: 'Category', month: 'YearMonth', value: 'Quantity' },
            theme_spec: 'nyt',
            options: { addTooltips: false },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'month', y: 'value', color: 'series' }, title: 'T', subtitle: 'D', baseSize: canvas, canvasSize: canvas },
        } as any);
        expect(session.plan.legend.placement).toBe('seriesEnd');
        const clean = JSON.parse(JSON.stringify(session.spec, (key, value) => (key.startsWith('_') ? undefined : value)));
        expect(JSON.stringify(compile(clean).spec.axes ?? [])).toContain('"title":"value"');
    });
});

describe('the estimate of small multiples', () => {
    const quiet: any = { level() { return this; }, warn() { return this; }, info() { return this; }, debug() { return this; }, error() { return this; } };
    const drawnHeight = async (spec: any) => {
        const { parse, View } = await import('vega');
        const clean = JSON.parse(JSON.stringify(spec, (key, value) => (key.startsWith('_') ? undefined : value)));
        const view = new View(parse(compile(clean, { logger: quiet }).spec), { renderer: 'none', logLevel: 0 });
        const svg = await view.toSVG();
        view.finalize();
        return Number(svg.match(/<svg[^>]*height="([\d.]+)"/)![1]);
    };
    const cities = ['Lisbon', 'Oslo', 'Cairo', 'Lima'];
    const grid = (theme: string | undefined, encodings: Record<string, string | undefined>) => openVegaLiteSession({
        data: { values: cities.flatMap((city, c) => Array.from({ length: 10 }, (_, i) => ({ city, half: i % 2 ? 'A' : 'B', x: i + c, y: (i * 7 + c * 3) % 20 }))) },
        semantic_types: { city: 'Category', half: 'Category', x: 'Quantity', y: 'Quantity' },
        ...(theme ? { theme_spec: theme } : {}),
        options: { addTooltips: false, layoutSearch: 'off' },
        chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', ...encodings }, baseSize: { width: 300, height: 300 }, canvasSize: { width: 300, height: 300 } },
    } as any);

    // Vega-Lite heads every row of a wrapped grid, spaces rows by the planned gap, and bounds each row of
    // a row facet by its y ruler's end; a house's rule comes out of every panel. Heights hang on font
    // sizes alone, so they hold without the browser's text measure.
    it('comes within a few px of the height Vega draws, wrapped, by rows and both', async () => {
        const off: string[] = [];
        for (const theme of [undefined, 'datawrapper', 'economist']) {
            for (const encodings of [{ column: 'city' }, { row: 'city' }, { column: 'half', row: 'city' }]) {
                const session = grid(theme, encodings);
                const fit = session.plan.canvasFit;
                const estimate = (fit?.after ?? fit?.before)!.drawing.height;
                const drawn = await drawnHeight(session.spec);
                // Economist's grids draw 7–9 px past the estimate whatever the panel's height (its wrapped
                // grid did in 1.2.1 too); its row grids stood within 8 only while their 60 px panels were
                // raised to 80 by taking room from them.
                if (Math.abs(estimate - drawn) > 10) off.push(`${theme ?? 'none'} ${Object.keys(encodings).join('×')}: estimated ${Math.round(estimate)}, drawn ${drawn}`);
            }
        }
        expect(off).toEqual([]);
    });
});

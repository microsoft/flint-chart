// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { openVegaLiteSession, vegaLiteStages } from '../src/vegalite/assemble';

/**
 * A chart given a canvas is drawn within it. The canvas-fit pass left a chart that still read well
 * drawn larger than its box — keys, labels and title stood past it — for the host to scale down;
 * a host that draws the SVG at its own size cut them off. The chart is now laid out again for a
 * smaller room, so the plot gives up the room and the drawing stands within the canvas.
 */

const MONTHS = Array.from({ length: 12 }, (_, index) => `2024-${String(index + 1).padStart(2, '0')}`);
const CATEGORIES = ['Furniture', 'Office', 'Technology'];
const MONTHLY = MONTHS.flatMap((month, index) => CATEGORIES.map((category, at) => ({ month, category, revenue: 300000 + index * 10000 + at * 100000 })));
const SOURCES = Array.from({ length: 20 }, (_, index) => ['Fossil fuels', 'Nuclear', 'Renewables'].map((source, at) => ({
    year: 2000 + index, source, share: 20 + at * 10 + Math.sin(index) * 3,
}))).flat();

/** The charts the issue showed, each with keys beside or above the plot. */
const CHARTS: Record<string, { values: any[]; chart_spec: any; semantic_types: Record<string, string> }> = {
    stacked: {
        values: MONTHLY,
        chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: { field: 'month' }, y: { field: 'revenue' }, color: { field: 'category' } } },
        semantic_types: { month: 'YearMonth', revenue: 'Amount' },
    },
    line: {
        values: SOURCES,
        chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'year' }, y: { field: 'share' }, color: { field: 'source' } } },
        semantic_types: { year: 'Year', share: 'Number' },
    },
    donut: {
        values: CATEGORIES.map((category, index) => ({ category, revenue: 1 + index })),
        chart_spec: { chartType: 'Donut Chart', encodings: { size: { field: 'revenue' }, color: { field: 'category' } } },
        semantic_types: { revenue: 'Amount' },
    },
    bars: {
        values: ['East', 'North', 'South', 'West'].map((region, index) => ({ region, revenue: 3000000 + index * 300000 })),
        chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'revenue' }, y: { field: 'region' } } },
        semantic_types: { revenue: 'Amount' },
    },
};

const THEMES: Record<string, any> = { none: undefined, 'keys on top': { legend: { placement: ['top'] } }, nyt: 'nyt', datawrapper: 'datawrapper' };
const BOXES = [{ width: 600, height: 300 }, { width: 290, height: 300 }, { width: 290, height: 240 }];

function input(chart: string, theme: any, box: { width: number; height: number }, options: Record<string, unknown> = {}, canvas = true): any {
    const { values, chart_spec, semantic_types } = CHARTS[chart]!;
    return {
        data: { values },
        semantic_types,
        chart_spec: { ...chart_spec, baseSize: box, ...(canvas ? { canvasSize: box } : {}) },
        options: { bandStepFit: 1, ...options },
        ...(theme ? { theme_spec: theme } : {}),
    };
}

const quiet: any = {
    level() { return this; }, warn() { return this; }, info() { return this; }, debug() { return this; }, error() { return this; },
};

/** The size of the SVG Vega draws for a spec. */
async function drawnSize(spec: any): Promise<{ width: number; height: number }> {
    const clean = JSON.parse(JSON.stringify(spec, (key, value) => (key.startsWith('_') ? undefined : value)));
    const view = new View(parse(compile(clean, { logger: quiet }).spec), { renderer: 'none', logLevel: 0 });
    const svg = await view.toSVG();
    view.finalize();
    const size = svg.match(/<svg[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/)!;
    return { width: Number(size[1]), height: Number(size[2]) };
}

describe('a chart given a canvas is drawn within it', () => {
    it('with its keys, under the default, keys-on-top and house themes', async () => {
        const over: string[] = [];
        for (const [themeName, theme] of Object.entries(THEMES)) {
            for (const chart of Object.keys(CHARTS)) {
                for (const box of BOXES) {
                    const { spec, plan } = vegaLiteStages(input(chart, theme, box));
                    const drawn = await drawnSize(spec);
                    // A chart whose keys and labels leave too little room is brought nearer, not within, and says
                    // so: the host scales it, by no more than a few percent.
                    const conceded = plan.report.some((entry) => entry.code === 'canvas-contain' && entry.message.includes('nearer, not within'));
                    const slack = conceded ? 1.035 : 1;
                    if (drawn.width > box.width * slack + 0.5 || drawn.height > box.height * slack + 0.5) {
                        over.push(`${chart} ${themeName} ${box.width}×${box.height}: drawn ${drawn.width}×${drawn.height}`);
                    }
                }
            }
        }
        expect(over).toEqual([]);
    }, 120_000);

    it('says how, where it lays the chart out for less room', () => {
        const { plan } = vegaLiteStages(input('stacked', undefined, { width: 600, height: 300 }, { layoutSearch: 'off' }));
        const contain = plan.canvasFit?.treatment?.contain;
        expect(contain).toBeDefined();
        expect(contain!.width).toBeLessThanOrEqual(600);
        expect(contain!.height).toBeLessThanOrEqual(300);
        expect(plan.report.some((note) => note.code === 'canvas-contain' && /600 × 300 canvas/.test(note.message))).toBe(true);
    });

    it('leaves a chart with no canvas, or with the canvas fit off, as it was', () => {
        const box = { width: 600, height: 300 };
        const loose = vegaLiteStages(input('stacked', undefined, box, {}, false)).plan;
        expect(loose.canvasFit?.treatment?.contain).toBeUndefined();
        expect(loose.report.some((note) => note.code === 'canvas-contain')).toBe(false);
        const off = vegaLiteStages(input('stacked', undefined, box, { canvasFit: 'off' })).plan;
        expect(off.canvasFit?.treatment?.contain).toBeUndefined();
        expect(off.report.some((note) => note.code === 'canvas-contain')).toBe(false);
    });

    it('a session replanned at its size draws what it drew', () => {
        const box = { width: 600, height: 300 };
        const contained = openVegaLiteSession(input('stacked', undefined, box, { layoutSearch: 'off' }));
        expect(contained.plan.canvasFit?.treatment?.contain).toBeDefined();
        expect(JSON.stringify(contained.replan({ size: box }).spec)).toBe(JSON.stringify(contained.spec));
        const searched = openVegaLiteSession(input('stacked', undefined, box));
        expect(JSON.stringify(searched.replan({ size: box }).spec)).toBe(JSON.stringify(searched.spec));
    });
});

describe('a base narrower than its canvas gives up the room too', () => {
    // Five long occupation names a top-only house cannot hold above the plot: the key stands beside it,
    // and runs the drawing a little past a canvas wider than the base.
    const OCCUPATIONS = [
        'Management, professional & related', 'Natural resources, construction & maintenance',
        'Production, transportation & material moving', 'Sales & office occupations', 'Service occupations',
    ];
    const RATES = OCCUPATIONS.flatMap((occupation, at) => Array.from({ length: 33 }, (_, month) => ({
        date: `${2024 + Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, '0')}-01`,
        occupation, rate: 3 + at * 1.5 + 2 * Math.sin((month + at * 3) / 2.5),
    })));

    it('keeps the key beside the plot and narrows the plot, not moving the key above a squashed plot', () => {
        const unemployment = (options: Record<string, unknown>) => vegaLiteStages({
            data: { values: RATES },
            semantic_types: { date: 'Date', occupation: 'Category', rate: 'Percentage' },
            chart_spec: {
                chartType: 'Line Chart', encodings: { x: 'date', y: 'rate', color: 'occupation' },
                title: 'Unemployment rate by occupation group, 2024–2026', subtitle: 'Not seasonally adjusted; CPS Table A-13',
                baseSize: { width: 400, height: 300 }, canvasSize: { width: 630, height: 450 },
            },
            options: { maxStretch: 1.5, ...options },
            theme_spec: 'datawrapper',
        } as any).plan;
        // Under the fixed first allowance the drawing runs past the canvas, and contain narrows the plot;
        // measured first, the chart is laid out within it. Either way the key stands beside a tall plot.
        for (const plan of [unemployment({ layoutSearch: 'off' }), unemployment({})]) {
            expect(plan.legend.layout?.keys.find(Boolean)?.orient).toBe('right');
            expect(plan.plot.height).toBeGreaterThan(290);
        }
        expect(unemployment({ layoutSearch: 'off' }).report.some((entry) => entry.code === 'canvas-contain')).toBe(true);
    });
});

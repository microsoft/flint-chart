// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View, type Bounds, type Scene } from 'vega';
import { assembleVegaLite, vegaLiteStages } from '../src/vegalite/assemble';
import { nameLineStep } from '../src/core/plan';
import { MAX_FACET_PANELS } from '../src/core/compute-layout';
import type { ChartAssemblyInput } from '../src/core/types';
import daylight from '../../../site/src/data/df-layout/daylight.json';

/**
 * Layouts Data Formulator met with Flint 1.2.1 (datawrapper, base 400 × 300, canvas 600 × 450): a
 * chart never hides data silently — what it cannot fit it lays out to read and reports, or marks.
 */

const box = { baseSize: { width: 400, height: 300 }, canvasSize: { width: 600, height: 450 } };
const keywords = Array.from({ length: 43 }, (_, i) => ({ keyword: `keyword ${i + 1}`, delta: 0.19 - i * 0.009 }));

const keywordBars = (rows = keywords): any => ({
    data: { values: rows },
    semantic_types: { keyword: 'Category', delta: { semanticType: 'PercentageChange', divergingMidpoint: 0 } },
    chart_spec: { chartType: 'Bar Chart', title: 'Title keywords vs. rating, deviation from average',
        encodings: { x: { field: 'delta' }, y: { field: 'keyword', sortBy: 'x', sortOrder: 'descending' } }, ...box },
    options: { addTooltips: false, maxStretch: 1.5 },
    theme_spec: 'datawrapper',
});

const overflowOf = (spec: any, channel: string) => (spec._warnings ?? []).find((w: any) => w.code === 'overflow' && w.channel === channel);

interface SceneNode { role?: string; text?: string; y?: number; items?: SceneNode[]; bounds: Bounds }

async function daylightAxes(input: ChartAssemblyInput) {
    const { spec, analysis } = vegaLiteStages(input);
    const view = await new View(parse(compile(spec).spec), { renderer: 'none' }).runAsync();
    const axes: SceneNode[][] = [];
    const visit = (node: SceneNode): void => {
        if (node.role === 'axis-label' && node.items && node.items[0]?.y !== node.items[1]?.y) {
            axes.push([...node.items].sort((a, b) => a.bounds.y1 - b.bounds.y1));
        }
        node.items?.forEach(visit);
    };
    visit((view.scenegraph() as Scene & { root: SceneNode }).root);
    view.finalize();
    return { axes, type: analysis.channelSemantics.y.type, cut: overflowOf(spec, 'y') };
}

describe('rows never closer than their names', () => {
    it.each([
        { height: 1200, names: false },
        { height: 1200, names: true },
        { height: 1800, names: false },
    ])('separates Category labels on both wrapped scatter axes ($height px, names: $names)', async ({ height, names }) => {
        const slots = [...new Set(daylight.data.values.map(row => row.local_hour))];
        const input: ChartAssemblyInput = {
            ...daylight,
            data: names ? { values: daylight.data.values.map(row => ({
                ...row, local_hour: `Slot ${slots.indexOf(row.local_hour) + 1}`,
            })) } : daylight.data,
            chart_spec: { ...daylight.chart_spec, canvasSize: { width: 600, height } },
            semantic_types: { ...daylight.semantic_types, local_hour: 'Category' },
        };
        const { axes, type, cut } = await daylightAxes(input);
        expect(type).toBe('nominal');
        expect(axes).toHaveLength(2);
        if (height === 1800) expect(cut).toBeUndefined();
        for (const labels of axes) {
            expect(labels).toHaveLength(cut ? cut.shown + 1 : 42);
            if (cut) expect(labels.at(-1)?.text).toContain('omitted');
            for (let i = 1; i < labels.length; i++) {
                expect(labels[i].bounds.y1).toBeGreaterThan(labels[i - 1].bounds.y2);
            }
        }
    });

    it('draws the decimal Hour observations on a continuous scale', async () => {
        const { axes, type, cut } = await daylightAxes(daylight);
        expect(type).toBe('quantitative');
        expect(cut).toBeUndefined();
        expect(axes.map(labels => labels.map(item => Number(item.text)))).toEqual([[20, 18, 16, 14, 12, 10, 8, 6]]);
    });

    it('keeps fewer rows rather than set them closer than a line of their label type, and says how tall all would be', () => {
        const { plan, spec } = vegaLiteStages(keywordBars());
        const font = plan.design.axes.y!.label.fontSize!;
        expect(plan.layout.yStep).toBeGreaterThanOrEqual(nameLineStep(font));
        const cut = overflowOf(spec, 'y');
        expect(cut).toMatchObject({ field: 'keyword', total: 43 });
        expect(cut.shown).toBeLessThan(43);
        // The room every row would need at the step drawn.
        expect(cut.needed.height).toBeGreaterThanOrEqual(43 * plan.layout.yStep);
    });

    it('holds an unthemed chart\'s rows a line of the default least name size apart', () => {
        const { theme_spec: _none, ...unthemed } = keywordBars(Array.from({ length: 120 }, (_, i) => ({ keyword: `keyword ${i + 1}`, delta: 0.19 - i * 0.003 })));
        const { plan, spec } = vegaLiteStages(unthemed);
        expect(plan.layout.yStep).toBeGreaterThanOrEqual(nameLineStep(8));
        expect(overflowOf(spec, 'y')).toMatchObject({ total: 120 });
    });

    it('keeps every value of a minor overflow, the drawing shown a little smaller', () => {
        const { spec } = vegaLiteStages(keywordBars(keywords.slice(0, 25)));
        expect(overflowOf(spec, 'y')).toBeUndefined();
    });

    it('rules a scrolled window on the whole chart\'s scale, labels past the end of bars below zero', () => {
        // The first window of a cut axis: only rows above zero, the rest of the chart's rows given as its scale.
        const first = keywordBars(keywords.slice(0, 20));
        const spec: any = assembleVegaLite({ ...first, options: { ...first.options, scaleRows: keywords } });
        const bar = spec.layer.find((layer: any) => (layer.mark?.type ?? layer.mark) === 'bar');
        expect(bar.encoding.x.scale.domainMin).toBeLessThan(0);
        const text = spec.layer.find((layer: any) => (layer.mark?.type ?? layer.mark) === 'text');
        expect(text.mark.align.expr).toContain('< 0');
    });
});

const panels = (count: number): any => {
    const areas = Array.from({ length: count }, (_, i) => `area ${String(i + 1).padStart(2, '0')}`);
    const bins = [1.124, 1.375, 1.625, 1.875, 2.125, 2.375, 2.625, 2.875, 3.125, 3.375, 3.625, 3.875];
    return {
        data: { values: areas.flatMap((area, a) => bins.map((bin, b) => ({ area, bin, count: ((a + 1) * (b + 3) * 37) % 1300 }))) },
        semantic_types: { area: 'Category', bin: { semanticType: 'Score', sortOrder: bins }, count: 'Count' },
        chart_spec: { chartType: 'Bar Chart', title: 'Rating distribution by area',
            encodings: { x: { field: 'bin' }, y: { field: 'count' }, column: { field: 'area' } }, ...box },
        options: { addTooltips: false, maxStretch: 1.5 },
        theme_spec: 'datawrapper',
    };
};

describe('small multiples', () => {
    it('draws every panel at a readable size, the grid larger than its canvas, and names one axis in the deck', () => {
        const { plan, spec } = vegaLiteStages(panels(21));
        expect(overflowOf(spec, 'column')).toBeUndefined();
        const facet = plan.layout.facet!;
        expect(facet.columns * facet.rows).toBeGreaterThanOrEqual(21);
        expect(plan.layout.subplotHeight).toBeGreaterThanOrEqual(60);
        expect(JSON.stringify(spec.title)).not.toMatch(/X: /);
    });

    it('rules bins centred between round values at round values', () => {
        const spec: any = assembleVegaLite(panels(4));
        const x = JSON.stringify(spec).match(/"field":"bin","type":"quantitative"[^}]*\}[^}]*"axis":\{[^}]*"values":\[([^\]]*)\]/);
        expect(x).not.toBeNull();
        const ticks = x![1].split(',').map(Number);
        expect(ticks.every((tick) => Number.isInteger(tick * 2))).toBe(true);
    });

    it('marks where a ruler of bins starts and ends, however narrow the panels', () => {
        const spec: any = assembleVegaLite(panels(21));
        const x = JSON.stringify(spec).match(/"field":"bin","type":"quantitative"[^}]*\}[^}]*"axis":\{[^}]*"values":\[([^\]]*)\]/);
        const ticks = x![1].split(',').map(Number);
        expect(ticks[0]).toBeLessThanOrEqual(1.124 + 0.25);
        expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(3.875 - 0.25);
    });

    it('labels each column under its own last panel where the last row is short', async () => {
        const spec: any = assembleVegaLite(panels(8));
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        await view.runAsync();
        // x tick labels ("1"…"4") drawn at a size, by the row of panels they stand under.
        const rows = new Map<number, number>();
        const visit = (item: any, y: number): void => {
            const group = item.mark?.marktype === 'group';
            const at = y + (group ? item.y ?? 0 : 0);
            if (item.mark?.role === 'axis-label' && item.fontSize > 0 && /^[1-4]$/.test(item.text ?? '')) {
                const row = Math.round(at + item.y);
                rows.set(row, (rows.get(row) ?? 0) + 1);
            }
            for (const child of item.items ?? []) visit(child, group ? at : y);
        };
        visit((view.scenegraph() as any).root, 0);
        view.finalize();
        const columns = spec.columns;
        expect(columns).toBeGreaterThan(1);
        expect(8 % columns).not.toBe(0);
        // Two rows of ticks: under the short last row's panels, and under the row above for the rest.
        const levels = [...rows.keys()].sort((a, b) => a - b);
        expect(levels).toHaveLength(2);
        const perPanel = [...rows.values()].reduce((sum, n) => sum + n, 0) / columns;
        expect(rows.get(levels[1])! / perPanel).toBe(8 % columns);
        expect(rows.get(levels[0])! / perPanel).toBe(columns - (8 % columns));
    });

    it('moves no row for the axes it adds: they hang into the empty slots', async () => {
        const feetOf = async (spec: any) => {
            const view = new View(parse(compile(spec).spec), { renderer: 'none' });
            await view.runAsync();
            // Each row's y ruler foot ("0"), top to bottom.
            const feet = new Set<number>();
            const visit = (item: any, y: number): void => {
                const group = item.mark?.marktype === 'group';
                const at = y + (group ? item.y ?? 0 : 0);
                if (item.mark?.role === 'axis-label' && item.text === '0') feet.add(Math.round(at + item.y));
                for (const child of item.items ?? []) visit(child, group ? at : y);
            };
            visit((view.scenegraph() as any).root, 0);
            view.finalize();
            return [...feet].sort((a, b) => a - b);
        };
        const { plan, spec: assembled } = vegaLiteStages(panels(21));
        const spec: any = JSON.parse(JSON.stringify(assembled, (key, value) => (key.startsWith('_') ? undefined : value)));
        // The same grid with its shared footer, as Vega-Lite sets it.
        const plain = structuredClone(spec);
        delete plain.bounds;
        delete plain.resolve;
        // Vega-Lite's own bounds count each row's header; the flush grid's gap kept it instead.
        plain.spacing = { ...plain.spacing, row: plain.spacing.row - plan.shortRowAxes!.headerRoom };
        const shared = (node: any): void => {
            const axis = node?.encoding?.x?.axis;
            if (axis) for (const key of ['labelFontSize', 'labelPadding', 'tickSize', 'domainOpacity', 'titleFontSize', 'titlePadding', 'title']) delete axis[key];
            for (const layer of node?.layer ?? []) shared(layer);
        };
        shared(plain.spec);
        const [labelled, unlabelled] = [await feetOf(spec), await feetOf(plain)];
        expect(labelled.length).toBeGreaterThanOrEqual(3);
        // Every row stands where it stood, to the few px flush bounds round to: the axes under the row
        // above the short one hang into its empty slots, and no row grows for them.
        labelled.forEach((foot, index) => expect(Math.abs(foot - unlabelled[index])).toBeLessThanOrEqual(4));
    });

    it('cuts only past the cap, marks the cut on the chart, and says how tall the whole grid would be', () => {
        const { plan, spec } = vegaLiteStages(panels(100));
        const cut = overflowOf(spec, 'column');
        expect(cut).toMatchObject({ total: 100 });
        expect(cut.shown).toBeLessThanOrEqual(Math.max(MAX_FACET_PANELS, plan.layout.facet!.columns * plan.layout.facet!.rows));
        expect(cut.needed.height).toBeGreaterThan(0);
        const notes = (plan.source?.lines ?? []).map((line) => line.runs.map((run) => run.text).join(' '));
        expect(notes).toContain(`${100 - cut.shown} more panels not shown`);
    });
});

describe('a strip of dots on a stated scale', () => {
    const areas = Array.from({ length: 21 }, (_, i) => `primary area number ${i + 1}, with a long descriptive name`);
    const strip: any = {
        data: { values: Array.from({ length: 400 }, (_, i) => ({ area: areas[i % 21], rating: 1 + ((i * 7) % 31) / 10 })) },
        semantic_types: { area: 'Category', rating: { semanticType: 'Score', intrinsicDomain: [1, 10] } },
        chart_spec: { chartType: 'Strip Plot', title: 'Rating distribution by area',
            encodings: { x: { field: 'rating' }, color: { field: 'area' } }, ...box },
        options: { addTooltips: false, maxStretch: 1.5 },
        theme_spec: 'datawrapper',
    };

    it('fits the data within the scale, ticks on a round step, and no zero on a scale above it', () => {
        const { plan } = vegaLiteStages(strip);
        const ruler = plan.rulers.x!;
        expect(ruler.domain[0]).toBeGreaterThanOrEqual(1);
        expect(ruler.domain[1]).toBeLessThan(10);
        const step = ruler.values[1] - ruler.values[0];
        expect(ruler.values.every((value) => Math.abs(value / step - Math.round(value / step)) < 1e-9)).toBe(true);
    });

    it('is one band of jittered dots, its key at the house\'s edge, and names the values its key folds', () => {
        const { plan, spec } = vegaLiteStages(strip);
        expect(plan.plot.height).toBeLessThan(100);
        expect(spec.encoding.yOffset?.field).toBe('__jitter');
        expect(spec.encoding.xOffset).toBeUndefined();
        expect(plan.legend.layout?.keys.find(Boolean)?.orient).toBe('top');
        const folded = (spec._warnings ?? []).find((w: any) => w.code === 'color-folded');
        expect(folded).toMatchObject({ field: 'area', total: 21 });
        expect(folded.omitted).toHaveLength(21 - folded.shown);
    });
});

describe('panel names on more lines', () => {
    const named = (rename: (area: string, index: number) => string, lines?: number): any => {
        const input = panels(12);
        const index = (area: string) => Number(area.slice(5)) - 1;
        return { ...input, data: { values: input.data.values.map((row: any) => ({ ...row, area: rename(row.area, index(row.area)) })) },
            chart_spec: { ...input.chart_spec, ...(lines ? { chartProperties: { facetLabelLines: lines } } : {}) } };
    };
    const allLong = (area: string) => `${area} applications to computer vision, audio and language`;

    it('breaks names wider than their panel onto a second line where many are cut, and Vega draws the lines', () => {
        const two = vegaLiteStages(named(allLong));
        const lines = two.plan.headerLines!;
        expect(lines.count).toBe(2);
        const broken = Object.values(lines.lines);
        expect(broken.length).toBe(12);
        expect(broken.every((name) => name.length === 2)).toBe(true);
        expect(two.spec.config.headerFacet.labelLineHeight).toBe(lines.lineHeight);
        expect(two.spec.config.headerFacet.labelExpr).toContain('datum.value');
        return new View(parse(compile(two.spec).spec as any), { renderer: 'none' }).toSVG().then((svg) => {
            expect(svg).toMatch(/<tspan>area 01[^<]*<\/tspan><tspan[^>]*>[^<]+<\/tspan><\/text>/);
        });
    });

    it('keeps one line where a single long name would give every row a second, and where the chart caps it at one', () => {
        const oneLong = vegaLiteStages(named((area, i) => (i === 0 ? allLong(area) : area)));
        expect(oneLong.plan.headerLines).toBeUndefined();
        expect(JSON.stringify(oneLong.spec.config?.headerFacet ?? {})).not.toContain('labelExpr');
        expect(vegaLiteStages(named(allLong, 1)).plan.headerLines).toBeUndefined();
    });
});

describe('a colour that restates a category axis', () => {
    const areas = Array.from({ length: 21 }, (_, i) => `area ${String(i + 1).padStart(2, '0')}`);
    const strip = (theme?: string): any => ({
        data: { values: areas.flatMap((area, a) => [1, 2, 3].map((r) => ({ area, rating: 1 + ((a * 7 + r * 3) % 30) / 10 }))) },
        semantic_types: { area: 'Category', rating: 'Score' },
        chart_spec: { chartType: 'Strip Plot', encodings: { x: { field: 'rating' }, y: { field: 'area' }, color: { field: 'area' } }, ...box },
        ...(theme ? { theme_spec: theme } : {}),
    });

    it('draws no key, folds nothing, and runs round the palette instead of greying the tail', () => {
        for (const theme of [undefined, 'datawrapper']) {
            const spec: any = assembleVegaLite(strip(theme));
            expect(spec.encoding.color.legend).toBeNull();
            expect((spec._warnings ?? []).some((w: any) => w.code === 'color-folded')).toBe(false);
        }
        const range: string[] = (assembleVegaLite(strip('datawrapper')) as any).encoding.color.scale.range;
        expect(range.length).toBe(21);
        expect(range.slice(11)).toEqual(range.slice(0, 10));
    });

    it('keeps the key of a rose, whose directions are angles no axis names', () => {
        const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        for (const theme of [undefined, 'nyt', 'apple']) {
            const spec: any = assembleVegaLite({
                data: { values: directions.map((direction, i) => ({ direction, speed: 3 + i })) },
                semantic_types: { direction: 'Direction', speed: 'Amount' },
                chart_spec: { chartType: 'Rose Chart', encodings: { x: { field: 'direction' }, y: { field: 'speed' }, color: { field: 'direction' } } },
                ...(theme ? { theme_spec: theme } : {}),
            } as any);
            expect(JSON.stringify(spec)).not.toContain('"legend":null');
        }
    });

    it('keeps the key where a view draws the colour without the axis that names it (a marginal density)', () => {
        const species = ['setosa', 'versicolor', 'virginica'];
        const spec: any = assembleVegaLite({
            data: { values: species.flatMap((name, i) => Array.from({ length: 20 }, (_, k) => ({ Species: name, Length: 4.5 + i + (k % 7) / 5 }))) },
            semantic_types: { Species: 'Category', Length: 'Amount' },
            chart_spec: { chartType: 'Marginal Plot', encodings: { x: { field: 'Species' }, y: { field: 'Length' }, color: { field: 'Species' } }, ...box },
            theme_spec: 'datawrapper',
        } as any);
        expect(JSON.stringify(spec)).not.toContain('"legend":null');
    });
});

describe('a grid the template lays out itself', () => {
    it('keeps a sparkline\'s strips at their own height when the plot gives room to a note', () => {
        const metrics = Array.from({ length: 15 }, (_, i) => `Metric ${i + 1}`);
        const spec: any = assembleVegaLite({
            data: { values: metrics.flatMap((metric, m) => Array.from({ length: 24 }, (_, t) => ({ metric, t, value: 50 + m * 5 + ((t * 7) % 11) }))) },
            semantic_types: { metric: 'Category', t: 'Count', value: 'Amount' },
            chart_spec: { chartType: 'Sparkline', encodings: { x: { field: 't' }, y: { field: 'value' }, color: { field: 'metric' } }, ...box },
            theme_spec: 'datawrapper',
        } as any);
        const heights = (spec.hconcat ?? []).map((column: any) => column.spec?.height).filter((h: unknown) => typeof h === 'number');
        expect(heights.length).toBeGreaterThan(0);
        expect(Math.max(...heights)).toBeLessThanOrEqual(64);
    });
});

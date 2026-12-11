// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { gapEase, keyGap, keyGaps, headerInnerGap, keyRowGap, keyStackGap } from '../src/core/header-gaps';
import { assembleVegaLite } from '../src/vegalite/assemble';
import { vegaLiteStages } from '../src/vegalite/assemble';

/**
 * A key stands an em of its type from the plot, by the house's density; a title over keys above
 * the plot makes one header block with them, grouped by its gaps — keys closest, the title further
 * over them, the plot further again. Every gap eases smoothly with the plot's size, and a theme may
 * set each.
 */

const institutions = ['Small business', 'Scientists', 'The military', 'The police', 'The Supreme Court', 'The press', 'Congress'];
const answers = ['A great deal', 'Some', 'Not much', 'None at all'];
const likert = (theme?: string | object, title = 'Confidence in US institutions') => ({
    data: { values: institutions.flatMap((Institution, i) => answers.map((Answer, k) => ({ Institution, Answer, Share: 10 + ((i + k) % 4) * 10 }))) },
    semantic_types: { Institution: 'Category', Answer: 'Category', Share: 'Percentage' },
    chart_spec: {
        chartType: 'Stacked Bar Chart', encodings: { x: 'Share', y: 'Institution', color: 'Answer' },
        baseSize: { width: 300, height: 260 }, ...(title ? { title } : {}),
    },
    ...(theme ? { theme_spec: theme } : {}),
    options: { canvasFit: 'off' },
}) as any;

/** The drawn bounds of the title and keys, and the plot's top, in the drawing's coordinates. */
async function drawnHeader(spec: any): Promise<{ title?: { y2: number }; keys: Array<{ y1: number; y2: number }> }> {
    const view = new View(parse(compile(spec).spec), { renderer: 'none' });
    await view.runAsync();
    const out: { title?: { y2: number }; keys: Array<{ y1: number; y2: number }> } = { keys: [] };
    const walk = (node: any, dy: number) => {
        for (const item of node?.items ?? []) {
            const role = item.mark?.role;
            if (role === 'title' && item.bounds) out.title = { y2: item.bounds.y2 + dy };
            if (role === 'legend' && item.bounds) out.keys.push({ y1: item.bounds.y1 + dy, y2: item.bounds.y2 + dy });
            if (item.items) walk(item, item.mark?.marktype === 'group' ? (item.y ?? 0) + dy : dy);
        }
    };
    walk((view.scenegraph() as any).root, 0);
    view.finalize();
    return out;
}

describe('key gaps', () => {
    it('stand an em of the keys’ type from the plot, by the house’s density', () => {
        expect(keyGap(11)).toBe(11);
        expect(keyGap(11, 'compact')).toBe(9);
        expect(keyGap(11, 'airy')).toBe(15);
        expect(keyGap(2)).toBeGreaterThanOrEqual(8);
    });

    it('move the title’s gap below keys standing under it, the title an em over them', () => {
        const gaps = keyGaps({ labelFontSize: 12, titled: true, topKeys: true, titleGap: 15 });
        expect(gaps.offsets.top).toBe(15);
        expect(gaps.headerGap).toBe(12);
        expect(gaps.offsets.right).toBe(12);
        expect(gaps.headerGap).toBe(headerInnerGap(12));
        expect(keyGaps({ labelFontSize: 12, titled: false, topKeys: true, titleGap: 15 }).headerGap).toBeUndefined();
        expect(keyGaps({ labelFontSize: 12, titled: true, topKeys: false, titleGap: 15 }).offsets.top).toBe(12);
    });

    it('group the header: keys closest, the title further over them, the plot further again', () => {
        for (const size of [9, 10, 11, 12, 14]) for (const side of [120, 200, 300, 450, 700]) {
            const stack = keyStackGap(size, side);
            const title = headerInnerGap(size, side);
            expect(title).toBeGreaterThan(stack);
            // Clearly more than a deck's own leading, at any size.
            expect(title).toBeGreaterThanOrEqual(7);
            for (const titleGap of [8, 14, 20, 32, 48]) {
                const below = keyGaps({ labelFontSize: size, plotSide: side, titled: true, topKeys: true, titleGap }).offsets.top;
                expect(below).toBeGreaterThanOrEqual(Math.round(title * 1.25) - 1);
                expect(below).toBeLessThanOrEqual(Math.round(title * 2.5) + 1);
            }
        }
        expect(keyStackGap(11, 300)).toBe(7);
        expect(headerInnerGap(11, 300)).toBe(11);
        expect(keyRowGap(11, 300)).toBeGreaterThan(keyStackGap(11, 300));
    });

    it('hold a loose house’s title gap near the header, and lift a tight one off the plot', () => {
        // McKinsey's loose gap — twice its headline — would float the plot off the keys.
        expect(keyGaps({ labelFontSize: 11, plotSide: 300, titled: true, topKeys: true, titleGap: 32 }).offsets.top).toBe(28);
        expect(keyGaps({ labelFontSize: 11, plotSide: 300, titled: true, topKeys: true, titleGap: 6 }).offsets.top).toBe(14);
    });

    it('ease with the plot: closer on a small tile, more air on a large chart, with no step', () => {
        expect(gapEase(100)).toBeCloseTo(0.7);
        expect(gapEase(300)).toBeCloseTo(1);
        expect(gapEase(500)).toBeCloseTo(1.3);
        expect(gapEase(800)).toBeCloseTo(1.3);
        for (let side = 100; side < 500; side += 5) {
            expect(gapEase(side + 5)).toBeGreaterThanOrEqual(gapEase(side));
            expect(gapEase(side + 5) - gapEase(side)).toBeLessThan(0.03);
        }
        expect(keyStackGap(11, 180)).toBeLessThan(keyStackGap(11, 300));
        expect(keyStackGap(11, 450)).toBeGreaterThan(keyStackGap(11, 300));
        expect(keyGap(11, 'normal', 180)).toBeLessThan(keyGap(11, 'normal', 450));
    });

    it('take a theme’s own gaps, each apart', () => {
        const spec = { title: 1, stack: 0.25, row: 2, plot: 0.5 };
        expect(headerInnerGap(12, 300, spec)).toBe(12);
        expect(keyStackGap(12, 300, spec)).toBe(4);
        expect(keyRowGap(12, 300, spec)).toBe(24);
        expect(keyGap(12, 'normal', 300, spec)).toBe(6);
        // A house's own gap to the plot stands as set, not held to the header's share.
        expect(keyGaps({ labelFontSize: 12, plotSide: 300, spec, titled: true, topKeys: true, titleGap: 40 }).offsets.top).toBe(6);
    });

    it('never stand a key nearer the plot than three quarters of an em of its type, however squeezed', () => {
        // A canvas at 60% of the house's room squeezes the gaps; the key's 16 px type is not squeezed.
        expect(keyGap(16, 'normal', 233, undefined, 0.6)).toBe(12);
        // A house's own gap stands as set.
        expect(keyGap(16, 'normal', 233, { plot: 0.25 }, 0.6)).toBeLessThan(12);
    });

    it('hold an edge clear of what stands there', () => {
        expect(keyGaps({ labelFontSize: 11, titled: false, topKeys: true, titleGap: 15, atLeast: { top: 40 } }).offsets.top).toBe(40);
    });

    it('let legend-to-plot gaps breathe when the canvas has spare room, and stay tight without it', () => {
        const tight = keyGaps({ labelFontSize: 12, plotSide: 300, titled: false, topKeys: false, titleGap: 15, spare: { width: 0, height: 0 } });
        const roomy = keyGaps({ labelFontSize: 12, plotSide: 300, titled: false, topKeys: false, titleGap: 15, spare: { width: 60, height: 60 } });
        expect(roomy.offsets.right).toBeGreaterThan(tight.offsets.right);
        expect(roomy.offsets.right - tight.offsets.right).toBeLessThanOrEqual(12);
        expect(roomy.offsets.top).toBeGreaterThan(tight.offsets.top);
    });

    it('clear overhanging bubbles on a side legend', () => {
        const rows = [
            { x: 10, y: 20, s: 100, g: 'A' },
            { x: 50, y: 50, s: 400, g: 'B' },
            { x: 98, y: 70, s: 1000, g: 'C' },
        ];
        const plain = vegaLiteStages({
            data: { values: rows },
            semantic_types: { x: 'Quantity', y: 'Quantity', g: 'Category' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', color: 'g' }, baseSize: { width: 570, height: 420 }, canvasSize: { width: 570, height: 420 } },
            theme_spec: 'cartoon',
        } as any).plan.legend.layout!.offsets!.right;
        const bubbles = vegaLiteStages({
            data: { values: rows },
            semantic_types: { x: 'Quantity', y: 'Quantity', s: 'Quantity', g: 'Category' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y', size: 's', color: 'g' }, baseSize: { width: 570, height: 420 }, canvasSize: { width: 570, height: 420 } },
            theme_spec: 'cartoon',
        } as any).plan.legend.layout!.offsets!.right;
        expect(bubbles).toBeGreaterThan(plain);
    });
});

describe('the header block', () => {
    it('draws the keys under a title at the header’s rhythm, and the title’s gap between them and the plot', async () => {
        const { plan, spec } = vegaLiteStages(likert('datawrapper'));
        const layout = plan.legend.layout!;
        expect(layout.footprint.some((edge) => edge.orient === 'top')).toBe(true);
        expect(layout.headerGap).toBeDefined();
        expect(spec.config.title.offset).toBe(layout.headerGap);
        const header = await drawnHeader(spec);
        const key = header.keys[0];
        expect(Math.abs(key.y1 - header.title!.y2 - layout.headerGap!)).toBeLessThanOrEqual(2);
        // The plot's top is 0: the keys stand the title's gap above it.
        expect(Math.abs(-key.y2 - layout.offsets!.top)).toBeLessThanOrEqual(2);
    });

    it('draws a theme’s own gaps', async () => {
        const gaps = { title: 1.5, plot: 2 };
        const { plan, spec } = vegaLiteStages(likert({ extends: 'datawrapper', legend: { gaps } }));
        const layout = plan.legend.layout!;
        const key = layout.keys.find(Boolean)!;
        const side = Math.min(layout.plot.width, layout.plot.height);
        // On a canvas smaller than the house's own, the theme's gaps come in with the rest.
        expect(layout.headerGap).toBe(headerInnerGap(key.labelFontSize, side, gaps, plan.legend.preferences?.gapScale));
        const header = await drawnHeader(spec);
        expect(Math.abs(header.keys[0].y1 - header.title!.y2 - layout.headerGap!)).toBeLessThanOrEqual(2);
    });

    it('keeps a key beside the plot an em away, and reserves what it draws', () => {
        const { plan, spec } = vegaLiteStages(likert(undefined));
        const layout = plan.legend.layout!;
        const side = layout.keys.find((key) => key?.orient === 'right');
        expect(side).toBeDefined();
        const legend = spec.encoding?.color?.legend ?? spec.layer?.find((layer: any) => layer.encoding?.color)?.encoding.color.legend;
        expect(legend.offset).toBe(layout.offsets!.right);
        expect(layout.offsets!.right).toBe(keyGap(side!.labelFontSize, 'normal', Math.min(layout.plot.width, layout.plot.height)));
    });
});

describe('keys running down beside the x axis', () => {
    const gapminder = [
        ['Norway', 64800, 82.3, 5.3, 'Europe'], ['United States', 62600, 78.6, 327, 'Americas'], ['Japan', 39300, 84.2, 127, 'Asia'],
        ['China', 16800, 76.7, 1393, 'Asia'], ['India', 6900, 69.4, 1353, 'Asia'], ['Nigeria', 5300, 54.3, 196, 'Africa'],
        ['Brazil', 15600, 75.7, 209, 'Americas'], ['Germany', 50900, 81.0, 83, 'Europe'], ['Ethiopia', 2000, 66.2, 109, 'Africa'],
        ['Russia', 25800, 72.4, 145, 'Europe'], ['Mexico', 19800, 75.0, 126, 'Americas'], ['Indonesia', 12400, 71.5, 268, 'Asia'],
        ['Qatar', 116900, 80.1, 2.8, 'Asia'], ['South Africa', 13000, 63.9, 57, 'Africa'], ['Bangladesh', 4200, 72.3, 161, 'Asia'],
    ].map(([Country, gdp, life, pop, Continent]) => ({ Country, GDP: gdp, Life: life, Population: pop, Continent }));

    it('stand their gap past the last x label, which Vega does not count, not on it', async () => {
        // A log x ends past its 100,000 tick, whose label runs past the plot's end; the stacked keys
        // run down beside it.
        const { plan, spec } = vegaLiteStages({
            data: { values: gapminder },
            semantic_types: { GDP: 'Quantity', Life: 'Quantity', Population: 'Quantity', Continent: 'Category' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'GDP', y: 'Life', size: 'Population', color: 'Continent' }, chartProperties: { logScale_x: true }, baseSize: { width: 320, height: 140 } },
            theme_spec: 'cartoon',
        } as any);
        const layout = plan.legend.layout!;
        const side = layout.keys.find((key) => key?.orient === 'right')!;
        expect(layout.offsets!.right).toBeGreaterThan(keyGap(side.labelFontSize, 'normal', Math.min(layout.plot.width, layout.plot.height)) + 4);

        const { _theme, ...vl } = spec as any;
        const view = new View(parse(compile(vl).spec), { renderer: 'none' });
        await view.runAsync();
        type Box = { x1: number; x2: number; y1: number; y2: number };
        const keys: Box[] = [], labels: Box[] = [];
        // An item's bounds are in its group's space.
        const visit = (item: any, inKey: boolean, dx: number, dy: number) => {
            const role = item.mark?.role ?? '';
            const key = inKey || role === 'legend';
            const box = item.bounds && { x1: item.bounds.x1 + dx, x2: item.bounds.x2 + dx, y1: item.bounds.y1 + dy, y2: item.bounds.y2 + dy };
            if (box && key && (item.mark?.marktype === 'symbol' || (item.mark?.marktype === 'text' && item.text))) keys.push(box);
            if (box && role === 'axis-label' && item.text) labels.push(box);
            const group = item.mark?.marktype === 'group';
            (item.items ?? []).forEach((child: any) => visit(child, key, group ? dx + (item.x ?? 0) : dx, group ? dy + (item.y ?? 0) : dy));
        };
        visit((view as any).scenegraph().root, false, 0, 0);
        view.finalize();
        const touching = keys.filter((a) => labels.some((b) => a.x1 < b.x2 && b.x1 < a.x2 && a.y1 < b.y2 && b.y1 < a.y2));
        expect(touching).toEqual([]);
    });
});

describe('a pie in a plot a broken title shortened', () => {
    it('keeps its wedges, hole and labels inside the plot', () => {
        const spec: any = assembleVegaLite({
            data: { values: [{ OS: 'Android', Share: 71 }, { OS: 'iOS', Share: 28 }, { OS: 'Other', Share: 1 }] },
            semantic_types: { OS: 'Category', Share: 'Quantity' },
            chart_spec: {
                chartType: 'Donut Chart', encodings: { size: 'Share', color: 'OS' },
                title: 'Mobile OS market share, 2024', subtitle: 'Share of mobile operating systems worldwide',
                baseSize: { width: 200, height: 200 }, canvasSize: { width: 240, height: 240 },
            },
            theme_spec: 'pop',
        } as any);
        const find = (node: any): any => (node?.mark && (node.mark.type ?? node.mark) === 'arc' ? node : (node?.layer ?? []).map(find).find(Boolean));
        const host = [spec, ...(spec.vconcat ?? []), ...(spec.hconcat ?? [])].find((node: any) => typeof node.height === 'number' && find(node));
        const arc = find(host);
        expect(arc.mark.outerRadius).toBeLessThanOrEqual(Math.min(host.width, host.height) / 2);
        if (typeof arc.mark.innerRadius === 'number') expect(arc.mark.innerRadius).toBeLessThan(arc.mark.outerRadius);
    });
});

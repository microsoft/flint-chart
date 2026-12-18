// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { HELD_AXIS_PEAK_RATIO, heldAxisExtents, heldSpansOf } from '../src/core/held-axes';
import { filterControls } from '../src/interactive/filter-controls';
import { playbackAxes } from '../src/interactive/playback-axes';
import { openVegaLiteSession } from '../src/vegalite/assemble';

const YEARS = [2000, 2008, 2016, 2024];
const NATIONS = [['India', 12, 0.07, 63], ['Vietnam', 8, 0.085, 73], ['Japan', 40, 0.002, 81], ['Chile', 22, 0.03, 76], ['Poland', 18, 0.045, 74], ['Kenya', 6, 0.05, 53]] as const;
const rows = YEARS.flatMap((Year, step) => NATIONS.map(([Country, base, growth, life]) => ({
    Year, Country, Group: base > 15 ? 'Large' : 'Small', Output: Math.round(base * (1 + growth) ** (Year - 2000)), Life: life + step,
})));
const TYPES = { Year: 'Year', Country: 'Country', Group: 'Category', Output: 'Amount', Life: 'Quantity' };
const frameOf = (values: readonly Record<string, unknown>[], year: number) => values.filter((row) => row.Year === year);

function play(chartType: string, encodings: Record<string, string>, values: readonly Record<string, unknown>[] = rows, chartProperties?: Record<string, unknown>) {
    const session = openVegaLiteSession({
        data: { values: [...values] },
        semantic_types: TYPES,
        chart_spec: { chartType, encodings, baseSize: { width: 340, height: 220 }, ...(chartProperties ? { chartProperties } : {}) },
        options: { versionFields: ['Year'] },
    } as any);
    const frames = YEARS.map((year) => frameOf(values, year));
    const found = heldAxisExtents(frames.map((frame) => session.replan({ rows: frame }).plan.domains));
    const rulers = (extents?: typeof found.extents) => frames.map((frame) => {
        const { plan } = session.replan({ rows: frame, ...(extents ? { extents } : {}) });
        return { x: plan.rulers.x?.domain, y: plan.rulers.y?.domain };
    });
    return { session, frames, found, each: rulers(), held: rulers(found.extents) };
}

const distinct = (values: readonly unknown[]) => new Set(values.map((value) => JSON.stringify(value))).size;

describe('the span a measure axis holds across frames', () => {
    it('is the union of the frames\' spans', () => {
        const found = heldAxisExtents([
            { y: { dropZero: false, extent: [0, 40] } },
            { y: { dropZero: false, extent: [-5, 61] } },
        ]);
        expect(found).toEqual({ extents: { y: { extent: [-5, 61] } }, released: [] });
    });

    it('is decided for each scale: one whose frames differ past the ratio is released, the other held', () => {
        const found = heldAxisExtents([
            { x: { dropZero: false, extent: [0, 60] }, y: { dropZero: false, extent: [50, 70] } },
            { x: { dropZero: false, extent: [0, 60 * HELD_AXIS_PEAK_RATIO] }, y: { dropZero: false, extent: [52, 80] } },
        ]);
        expect(found.extents).toEqual({ y: { extent: [50, 80] } });
        expect(found.released).toEqual([{ channel: 'x', ratio: HELD_AXIS_PEAK_RATIO }]);
    });

    it('keeps the clean stack top of the frame that reaches furthest', () => {
        const found = heldAxisExtents([
            { y: { dropZero: false, extent: [0, 100], stackTop: 100 } },
            { y: { dropZero: false, extent: [0, 73] } },
        ]);
        expect(found.extents.y).toEqual({ extent: [0, 100], stackTop: 100 });
    });

    it('needs two frames with a span', () => {
        expect(heldAxisExtents([{ y: { dropZero: false, extent: [0, 4] } }, {}]).extents).toEqual({});
    });
});

describe('a chart planned for the frames it steps through', () => {
    it('rules a vertical bar\'s y alike at every step, where each step alone rules its own', () => {
        const { each, held } = play('Bar Chart', { x: 'Country', y: 'Output' });
        expect(distinct(each.map((ruler) => ruler.y))).toBeGreaterThan(1);
        expect(distinct(held.map((ruler) => ruler.y))).toBe(1);
        expect(held[0].y).toEqual(each[each.length - 1].y);
    });

    it('rules a horizontal bar\'s x alike at every step', () => {
        const { each, held, found } = play('Bar Chart', { y: 'Country', x: 'Output' });
        expect(Object.keys(found.extents)).toEqual(['x']);
        expect(distinct(each.map((ruler) => ruler.x))).toBeGreaterThan(1);
        expect(distinct(held.map((ruler) => ruler.x))).toBe(1);
    });

    it('rules both of a scatter\'s axes alike, and holds its plot', () => {
        const { session, frames, found, held } = play('Scatter Plot', { x: 'Output', y: 'Life' });
        expect(Object.keys(found.extents).sort()).toEqual(['x', 'y']);
        expect(distinct(held.map((ruler) => ruler.x))).toBe(1);
        expect(distinct(held.map((ruler) => ruler.y))).toBe(1);
        const plots = frames.map((frame) => session.replan({ rows: frame, extents: found.extents, pinPlot: true }).plan.plot);
        expect(distinct(plots)).toBe(1);
    });

    it('holds a stack to the tallest step\'s total, not the sum over every step', () => {
        const { session, held } = play('Stacked Bar Chart', { x: 'Group', y: 'Output', color: 'Country' });
        const tallest = Math.max(...YEARS.map((year) => Math.max(...['Large', 'Small'].map((group) =>
            frameOf(rows, year).filter((row) => row.Group === group).reduce((sum, row) => sum + (row.Output as number), 0)))));
        expect(distinct(held.map((ruler) => ruler.y))).toBe(1);
        expect(held[0].y![1]).toBeGreaterThanOrEqual(tallest);
        expect(held[0].y![1]).toBeLessThan(session.plan.rulers.y!.domain[1]);
    });

    it('lets a category axis follow each step while the measure axis holds', () => {
        const top = YEARS.flatMap((year) => [...frameOf(rows, year)].sort((a, b) => (b.Output as number) - (a.Output as number)).slice(0, 3));
        const { session, frames, found } = play('Bar Chart', { y: 'Country', x: 'Output' }, top);
        const drawn = frames.map((frame) => {
            const { spec } = session.replan({ rows: frame, extents: found.extents });
            return [...new Set((spec.data.values as any[]).map((row) => row.Country))];
        });
        expect(drawn.every((names) => names.length === 3)).toBe(true);
        expect(distinct(drawn.map((names) => [...names].sort()))).toBeGreaterThan(1);
    });

    it('holds a log axis by its ends', () => {
        const { session, frames, found } = play('Scatter Plot', { x: 'Output', y: 'Life' }, rows, { logScale_x: true });
        expect(found.extents.x).toBeDefined();
        const scales = frames.map((frame) => session.replan({ rows: frame, extents: found.extents }).spec.encoding.x.scale);
        expect(distinct(scales.map((scale: any) => [scale.domainMin, scale.domainMax]))).toBe(1);
        expect(scales[0]).toMatchObject({ type: 'log', domainMin: found.extents.x!.extent[0], domainMax: found.extents.x!.extent[1] });
    });

    it('leaves out a y each facet panel scales for itself, and holds a y the panels share', () => {
        const spans = (chartProperties?: Record<string, unknown>) => {
            const { session, frames } = play('Bar Chart', { x: 'Country', y: 'Output', column: 'Group' }, rows, chartProperties);
            return heldAxisExtents(frames.map((frame) => heldSpansOf(session.replan({ rows: frame }).plan))).extents;
        };
        expect(spans().y).toBeDefined();
        expect(spans({ independentYAxis: true })).toEqual({});
    });

    it('marks the axes it holds on the plan', () => {
        const { session, frames, found } = play('Bar Chart', { x: 'Country', y: 'Output' });
        expect(session.replan({ rows: frames[0], extents: found.extents }).plan.domains.y?.held).toBe(true);
        expect(session.replan({ rows: frames[0] }).plan.domains.y?.held).toBeUndefined();
    });
});

describe('the axes a playing field asks for', () => {
    it('are shared unless the field says independent', () => {
        const shared = filterControls({ fields: [{ field: 'Year', all: false, play: true }, 'Country'] });
        const independent = filterControls({ fields: [{ field: 'Year', all: false, play: true, axes: 'independent' }] });
        expect(playbackAxes(shared.filterControls.options, 'Year')).toBe('shared');
        expect(playbackAxes(shared.filterControls.options, 'Country')).toBe('shared');
        expect(playbackAxes(independent.filterControls.options, 'Year')).toBe('independent');
    });
});

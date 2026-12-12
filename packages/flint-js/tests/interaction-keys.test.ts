import { describe, expect, it } from 'vitest';
import { parse, View } from 'vega';
import { compile } from 'vega-lite';
import { assembleVegaLite } from '../src/vegalite/assemble';
import { addVegaLiteInteractions, injectVegaInteractionStore } from '../src/vegalite/interactions/compile';
import { INTERACTION_KEY, renderHit, sceneItems } from '../src/vegalite/interactions/hit-adapter';
import { clickHighlight } from '../src/interactive/interactions';
import { heldElementNow, valueNames } from '../src/core/interaction-semantics';
import type { ChartAssemblyInput } from '../src';

async function drawnKeys(input: ChartAssemblyInput): Promise<string[]> {
    const spec = assembleVegaLite(input) as Record<string, any>;
    const plan = addVegaLiteInteractions(spec, [clickHighlight()] as never)!;
    const compiled = compile(spec as never).spec as Record<string, any>;
    injectVegaInteractionStore(compiled, plan);
    const view = new View(parse(compiled), { renderer: 'none' });
    await view.runAsync();
    const keys = sceneItems(view)
        .map(renderHit)
        .flatMap((hit) => (hit && hit.source === 'mark' && typeof hit.datum[INTERACTION_KEY] === 'string' ? [hit.datum[INTERACTION_KEY] as string] : []));
    view.finalize();
    return keys;
}

describe('interaction keys', () => {
    it('keys each row of a chart that draws a mark per row, rows equal in every key field included', async () => {
        const keys = await drawnKeys({
            data: { values: [{ Name: 'A', X: 1, Y: 1 }, { Name: 'A', X: 1, Y: 1 }, { Name: 'B', X: 2, Y: 3 }] },
            semantic_types: { Name: 'Category', X: 'Quantity', Y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'X', y: 'Y', color: 'Name' } },
        } as ChartAssemblyInput);
        expect(keys).toHaveLength(3);
        expect(new Set(keys).size).toBe(3);
    });

    it('keys a summarized group once, however many rows it summarizes', async () => {
        const keys = await drawnKeys({
            data: { values: ['Spring', 'Summer'].flatMap((season, index) => Array.from({ length: 10 }, (_, row) => ({ Season: season, Temperature: 5 + row * 2 + index * 10 }))) },
            semantic_types: { Season: 'Category', Temperature: 'Temperature' },
            chart_spec: { chartType: 'Boxplot', encodings: { x: 'Season', y: 'Temperature' } },
        } as ChartAssemblyInput);
        expect([...new Set(keys)].sort()).toEqual(['Spring', 'Summer']);
    });

    it('keys a group once where an encoding aggregates its rows', async () => {
        const keys = await drawnKeys({
            data: { values: [
                { Date: '2024-01-01', Steps: 1000 },
                { Date: '2024-01-01', Steps: 2000 },
                { Date: '2024-01-02', Steps: 3000 },
            ] },
            semantic_types: { Date: 'Date', Steps: 'Quantity' },
            chart_spec: { chartType: 'Calendar Heatmap', encodings: { x: 'Date', color: 'Steps' } },
        } as ChartAssemblyInput);
        expect(keys).toHaveLength(2);
        expect(keys.some((key) => key.includes('#'))).toBe(false);
    });

    it('names identity columns as a mark\'s value reports them', () => {
        expect(valueNames(['__flintCalendarWeek', '__flintCalendarDate', 'Region'], {
            week: '__flintCalendarWeek', Day: '__flintCalendarDate',
        })).toEqual(['week', 'Day', 'Region']);
        expect(valueNames(['__bin_start', '__bin_end'], { range: { start: '__bin_start', end: '__bin_end' } })).toEqual(['range']);
        expect(valueNames(['Region'], undefined)).toEqual(['Region']);
    });

    it('reports a held mark found again as a click on it would', () => {
        const held = { value: { range: { start: 40, end: 50 }, count: 6 }, records: [{ Score: 41 }] };
        const bar = { kind: 'mark', role: 'bar' } as const;
        const drawn = () => ({ range: { start: 40, end: 50 } });
        expect(heldElementNow(held, bar, {
            visual: bar,
            elements: [{ value: { field: 'Score', range: { start: 40, end: 50 }, count: 7 }, records: [{ Score: 41 }, { Score: 45 }] }],
        }, drawn)).toEqual({ value: { field: 'Score', range: { start: 40, end: 50 }, count: 7 }, records: [{ Score: 41 }, { Score: 45 }] });
    });

    it('keeps a held mark a mark when resolving its marks names another kind', () => {
        const held = { value: { Month: 'Mar', Sales: 10, Region: 'East' }, records: [{ Month: 'Mar', Sales: 10, Region: 'East' }] };
        const point = { kind: 'mark', role: 'point' } as const;
        const series = { visual: { kind: 'path', role: 'line' } as const, elements: [{ value: { Region: 'East' } }] };
        expect(heldElementNow(held, point, series, () => ({ Month: 'Mar', Sales: 12, Region: 'East' })))
            .toEqual({ value: { Month: 'Mar', Sales: 12, Region: 'East' } });
        expect(heldElementNow(held, point, null, () => ({ Month: 'Mar', Sales: 12, Region: 'East' })))
            .toEqual({ value: { Month: 'Mar', Sales: 12, Region: 'East' } });
    });
});

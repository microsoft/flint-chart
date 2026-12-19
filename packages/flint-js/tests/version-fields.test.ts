// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { applyAggregation, resolveImplicitAggregation } from '../src/core/aggregate';
import { openVegaLiteSession } from '../src/vegalite/assemble';

const week = (name: string, base: number) => ['Mon', 'Tue'].flatMap((Day, i) => ['9am', '10am'].map((Slot, j) => ({
    Week: name, Day, Slot, Visits: base + 10 * (i + j),
})));

const heatmap = (version?: string) => ({
    data: { values: [...week('W1', 10), ...week('W2', 20)] },
    semantic_types: { Week: 'Category', Day: 'Category', Slot: 'Category', Visits: 'Count' },
    chart_spec: {
        chartType: 'Heatmap',
        encodings: { x: 'Day', y: 'Slot', color: 'Visits', ...(version ? { version } : {}) },
        baseSize: { width: 300, height: 200 },
    },
}) as any;

describe('versions of the same marks', () => {
    it('are never aggregated together, implicitly or when asked', () => {
        const encodings = { x: { field: 'Day' }, y: { field: 'Slot' }, color: { field: 'Visits' } } as any;
        const rows = [...week('W1', 10), ...week('W2', 20)];
        expect(resolveImplicitAggregation('Heatmap', encodings, rows, {}).encodings.color.aggregate).toBe('average');
        expect(resolveImplicitAggregation('Heatmap', encodings, rows, {}, ['Week']).encodings.color.aggregate).toBeUndefined();
        const summed = applyAggregation({ ...encodings, color: { field: 'Visits', aggregate: 'sum' } }, rows, ['Week']);
        expect(summed).toHaveLength(8);
        expect(summed[0]).toMatchObject({ Week: 'W1', Day: 'Mon', Slot: '9am', Visits_sum: 10 });
    });

    it('draw a heatmap that names its measure as it is, not as a sum', () => {
        expect(openVegaLiteSession(heatmap()).spec.encoding.color.field).toBe('Visits_sum');
        expect(openVegaLiteSession(heatmap('Week')).spec.encoding.color.field).toBe('Visits');
    });

    it('keep a sent version shaped as the first rows were', () => {
        const shaped = openVegaLiteSession(heatmap('Week')).shapeRows(week('W2', 20));
        expect(shaped).toHaveLength(4);
        expect(shaped[0]).toMatchObject({ Week: 'W2', Day: 'Mon', Slot: '9am', Visits: 20 });
    });
});

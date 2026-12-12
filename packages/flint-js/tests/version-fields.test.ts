// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { applyAggregation, resolveImplicitAggregation } from '../src/core/aggregate';
import { filterControls, versionFieldsOf } from '../src/interactive/filter-controls';
import { openVegaLiteSession } from '../src/vegalite/assemble';

const week = (name: string, base: number) => ['Mon', 'Tue'].flatMap((Day, i) => ['9am', '10am'].map((Slot, j) => ({
    Week: name, Day, Slot, Visits: base + 10 * (i + j),
})));

const heatmap = (options?: Record<string, unknown>) => ({
    data: { values: [...week('W1', 10), ...week('W2', 20)] },
    semantic_types: { Week: 'Category', Day: 'Category', Slot: 'Category', Visits: 'Count' },
    chart_spec: { chartType: 'Heatmap', encodings: { x: 'Day', y: 'Slot', color: 'Visits' }, baseSize: { width: 300, height: 200 } },
    ...(options ? { options } : {}),
}) as any;

describe('versions of the same marks', () => {
    it('are the fields a filter control shows one value of at a time', () => {
        expect(versionFieldsOf(heatmap(), [filterControls({ fields: ['Week'] })])).toEqual(['Week']);
        expect(versionFieldsOf(heatmap(), [filterControls({ fields: ['Week'], mode: 'highlight' })])).toEqual([]);
        expect(versionFieldsOf(heatmap(), [])).toEqual([]);
    });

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
        expect(openVegaLiteSession(heatmap({ versionFields: ['Week'] })).spec.encoding.color.field).toBe('Visits');
    });

    it('keep a sent version shaped as the first rows were', () => {
        const shaped = openVegaLiteSession(heatmap({ versionFields: ['Week'] })).shapeRows(week('W2', 20));
        expect(shaped).toHaveLength(4);
        expect(shaped[0]).toMatchObject({ Week: 'W2', Day: 'Mon', Slot: '9am', Visits: 20 });
    });
});

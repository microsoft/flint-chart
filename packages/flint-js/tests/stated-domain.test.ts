// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';

const ROWS = ['A', 'B'].flatMap((series, s) => [1, 2, 3, 4].map((step) => ({ step, series, value: s * 10 + step * 5 })));

async function drawnY(rows: typeof ROWS, domain?: [number, number]): Promise<[number, number]> {
    const vl = assembleVegaLite({
        data: { values: rows },
        semantic_types: { step: 'Quantity', series: 'Category', value: 'Quantity' },
        chart_spec: {
            chartType: 'Line Chart',
            encodings: { x: 'step', y: { field: 'value', ...(domain ? { domain } : {}) }, color: 'series' },
            baseSize: { width: 400, height: 300 },
        },
    } as any) as any;
    const view = new View(parse(compile(vl).spec), { renderer: 'none' });
    await view.runAsync();
    const scale = (view as any).scale('y');
    return scale.domain() as [number, number];
}

describe('a domain stated on a position axis', () => {
    it('frames the axis over every state the host prepared, not the data drawn first', async () => {
        const [lo, hi] = await drawnY(ROWS, [-20, 240]);
        expect(lo).toBeLessThanOrEqual(-20);
        expect(hi).toBeGreaterThanOrEqual(240);
        const [, fitted] = await drawnY(ROWS);
        expect(fitted).toBeLessThan(100);
    });

    it('still reaches data outside it', async () => {
        const [, hi] = await drawnY([...ROWS, { step: 5, series: 'A', value: 400 }], [0, 240]);
        expect(hi).toBeGreaterThanOrEqual(400);
    });
});

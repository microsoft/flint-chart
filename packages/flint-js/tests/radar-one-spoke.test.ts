// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleVegaLite, openVegaLiteSession } from '../src/vegalite/assemble';

/**
 * A radar whose rows hold one value of its axis field draws that one spoke, with each group's dot
 * on it: the same radar with fewer spokes, sized as a radar and not as a band axis.
 */

const table: Record<string, Record<string, number>> = {
    Almonds: { Protein: 21, Fat: 50, Carbs: 22, Fiber: 12, Sugar: 4 },
    Oats: { Protein: 17, Fat: 7, Carbs: 66, Fiber: 11, Sugar: 1 },
};
const rows = Object.entries(table).flatMap(([Food, by]) => Object.entries(by).map(([Nutrient, grams]) => ({ Food, Nutrient, Grams: grams })));
const oneSpoke = rows.filter((row) => row.Nutrient === 'Fat');
const radar = (values: typeof rows, theme?: string) => ({
    data: { values },
    semantic_types: { Nutrient: 'Category', Food: 'Category', Grams: 'Quantity' },
    chart_spec: { chartType: 'Radar Chart', encodings: { x: 'Nutrient', y: 'Grams', color: 'Food' } },
    ...(theme ? { theme_spec: theme } : {}),
}) as any;

const layersOf = (spec: any): any[] => spec.layer ?? spec.vconcat?.flatMap(layersOf) ?? [];
const radarMarks = ['rule', 'rule', 'text', 'line', 'point'];

describe('a radar with one spoke', () => {
    for (const theme of [undefined, 'economist', 'nyt']) {
        it(`is drawn when the rows narrow to one axis value (${theme ?? 'no theme'})`, () => {
            const replanned = openVegaLiteSession(radar(rows, theme)).replan({ rows: oneSpoke });
            expect(layersOf(replanned.spec).map((layer) => layer.mark.type).slice(0, 5)).toEqual(radarMarks);
        });

        it(`is sized as a radar when built from one axis value (${theme ?? 'no theme'})`, () => {
            const spec: any = assembleVegaLite(radar(oneSpoke, theme));
            expect(typeof spec.width).toBe('number');
            expect(typeof spec.height).toBe('number');
            expect(layersOf(spec).map((layer) => layer.mark.type).slice(0, 5)).toEqual(radarMarks);
        });
    }
});

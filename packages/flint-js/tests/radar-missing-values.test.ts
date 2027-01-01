// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleVegaLite } from '../src/vegalite/assemble';

/**
 * A radar plots the values its rows hold: a row with no value is no 0 and pulls no average down, and
 * the vertex of a single row keeps that row's other fields.
 */

const row = (id: string, Food: string, Nutrient: string, Grams: unknown) => ({ id, Food, Nutrient, Grams });
const rows = [
    row('a1', 'Almonds', 'Protein', 21), row('a2', 'Almonds', 'Fat', 50), row('a3', 'Almonds', 'Fiber', 12),
    row('o1', 'Oats', 'Protein', 17), row('o2', 'Oats', 'Fat', 7), row('o3', 'Oats', 'Fiber', 11),
];
const verticesOf = (values: any[]): any[] => {
    const spec: any = assembleVegaLite({
        data: { values },
        semantic_types: { Nutrient: 'Category', Food: 'Category', Grams: 'Quantity' },
        chart_spec: { chartType: 'Radar Chart', encodings: { x: 'Nutrient', y: 'Grams', color: 'Food' } },
    } as any);
    return spec.layer.find((layer: any) => layer.mark.type === 'point').data.values;
};
const at = (vertices: any[], food: string, nutrient: string) =>
    vertices.filter((v) => v.__group === food && v.__axis === nutrient);

describe('a radar with a row that holds no value', () => {
    it.each([[null], [undefined], [''], ['n/a'], [NaN]])('draws no vertex for %s', (missing) => {
        const vertices = verticesOf(rows.map((r) => (r.id === 'o2' ? { ...r, Grams: missing } : r)));
        expect(at(vertices, 'Oats', 'Fat')).toEqual([]);
        expect(vertices).toHaveLength(5);
    });

    it('draws a 0 that a row does hold', () => {
        const vertices = verticesOf(rows.map((r) => (r.id === 'o2' ? { ...r, Grams: 0 } : r)));
        expect(at(vertices, 'Oats', 'Fat')).toMatchObject([{ __raw: 0 }]);
    });

    it('averages only the rows that hold a value', () => {
        const vertices = verticesOf([...rows, row('o4', 'Oats', 'Fat', null)]);
        expect(at(vertices, 'Oats', 'Fat')).toMatchObject([{ __raw: 7 }]);
    });
});

describe('the vertex of a radar', () => {
    it('keeps the other fields of its one row', () => {
        expect(verticesOf(rows).map((v) => v.id)).toEqual(rows.map((r) => r.id));
    });

    it('has none of them where it averages several rows', () => {
        const vertices = verticesOf([...rows, row('o4', 'Oats', 'Fat', 9)]);
        expect(at(vertices, 'Oats', 'Fat')).toMatchObject([{ __raw: 8 }]);
        expect(at(vertices, 'Oats', 'Fat')[0]).not.toHaveProperty('id');
    });
});

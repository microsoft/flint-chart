// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { parse, View } from 'vega';
import { assembleVegaLite, openVegaLiteSession } from '../src/vegalite/assemble';
import { shapeInteractiveVega } from '../src/vegalite/interactive';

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
const dots = async (vegaSpec: any): Promise<any[]> => {
    const view = new View(parse(vegaSpec), { renderer: 'none' });
    await view.runAsync();
    const found: any[] = [];
    const visit = (item: any) => {
        if (item.marktype === 'symbol' && item.role === 'mark') found.push(...item.items);
        for (const child of item.items ?? []) if (child.items || child.marktype) visit(child);
    };
    visit((view.scenegraph() as any).root);
    view.finalize();
    return found;
};

describe('a radar with one spoke', () => {
    for (const theme of [undefined, 'economist', 'nyt']) {
        it(`is drawn when a filter leaves one axis value (${theme ?? 'no theme'})`, async () => {
            const input = radar(rows, theme);
            const session = openVegaLiteSession(input);
            const setup = {
                input, interactions: [], enableSemanticUpdates: true, viewports: [], filtersRows: true, replan: session.replan,
                allRows: session.spec.data?.values ?? [],
            } as any;
            const replanned = session.replan({ rows: oneSpoke });
            const marks = layersOf(replanned.spec).map((layer) => layer.mark.type);
            expect(marks.slice(0, 5)).toEqual(['rule', 'rule', 'text', 'line', 'point']);
            expect(await dots(shapeInteractiveVega(replanned, setup).vegaSpec)).toHaveLength(2);
        });
    }

    it('is drawn when the chart is built from one axis value', () => {
        const spec: any = assembleVegaLite(radar(oneSpoke));
        expect(typeof spec.width).toBe('number');
        expect(typeof spec.height).toBe('number');
        expect(layersOf(spec).map((layer) => layer.mark.type)).toEqual(['rule', 'rule', 'text', 'line', 'point']);
    });
});

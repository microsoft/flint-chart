// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { openVegaLiteSession } from '../src/vegalite/assemble';

describe('a template that reads the full table', () => {
    it('is given the rows a replan is for, not every row the chart was mounted with', () => {
        const products = ['Laptops', 'Phones', 'Tablets'];
        const rows = ['2024', '2025'].flatMap((Year, at) => products.map((Product, i) => ({ Year, Product, Units: 10 + i + at * 100 })));
        const session = openVegaLiteSession({
            data: { values: rows },
            semantic_types: { Year: 'Category', Product: 'Category', Units: 'Count' },
            chart_spec: { chartType: 'Bar Table', encodings: { y: 'Product', x: 'Units' }, baseSize: { width: 300, height: 200 } },
            options: { versionFields: ['Year'] },
        } as any);
        expect(session.spec.datasets.__bt_displayTable).toHaveLength(6);
        const replanned = session.replan({ rows: rows.filter((row) => row.Year === '2025') }).spec;
        expect(replanned.datasets.__bt_displayTable).toHaveLength(3);
        expect(replanned.datasets.__bt_displayTable.every((row: any) => row.Year === '2025')).toBe(true);
    });
});

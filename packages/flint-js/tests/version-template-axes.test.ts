// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { PANEL_Y_SPANS, openVegaLiteSession } from '../src/vegalite/assemble';

const YEARS = [2000, 2010, 2020];
const TYPES = { Year: 'Year', Country: 'Country', Output: 'Amount', Region: 'Category', Month: 'Category', Sales: 'Amount' };
const open = (chartType: string, values: Record<string, unknown>[], encodings: Record<string, unknown>, chartProperties?: Record<string, unknown>) =>
    openVegaLiteSession({
        data: { values },
        semantic_types: TYPES,
        chart_spec: { chartType, encodings, baseSize: { width: 340, height: 240 }, ...(chartProperties ? { chartProperties } : {}) },
    } as any);
const param = (spec: any, name: string) => (spec.params ?? []).find((entry: any) => entry.name === name)?.value;

describe('a Bar Table across its versions', () => {
    const rows = YEARS.flatMap((Year, step) => ['A', 'B', 'C', 'D'].map((Country, at) => ({ Year, Country, Output: (at + 1) * 10 * (step + 1) })));
    const barScale = (spec: any) => spec.hconcat[0].encoding.x.scale;

    it('ends its bars on the span of every version, at every version', () => {
        const session = open('Bar Table', rows, { y: 'Country', x: 'Output', version: 'Year' });
        const last = session.replan({ rows: rows.filter((row) => row.Year === 2020) }).spec;
        for (const spec of [session.spec, last]) {
            expect(param(spec, '__flint_ends_x_held')).toEqual([0, 120]);
            expect(barScale(spec)).toMatchObject({ nice: false, domainMin: { expr: '__flint_ends_x_held[0]' }, domainMax: { expr: '__flint_ends_x_held[1]' } });
        }
    });

    it('measures the rows it draws: the tail folded into Others', () => {
        const tail = YEARS.flatMap((Year, step) => ['A', 'B', 'C', 'D', 'E'].map((Country, at) => ({ Year, Country, Output: at === 0 ? 50 * (step + 1) : 30 })));
        const session = open('Bar Table', tail, { y: 'Country', x: 'Output', version: 'Year' }, { maxRows: 3 });
        expect(param(session.spec, '__flint_ends_x_held')).toEqual([0, 150]);
        const flat = tail.map((row) => ({ ...row, Output: 30 }));
        expect(open('Bar Table', flat, { y: 'Country', x: 'Output', version: 'Year' }, { maxRows: 3 }).plan.domains.x?.extent).toEqual([0, 90]);
    });

    it('fits its bars to its rows where it has no version field, or its axes follow each version', () => {
        expect(barScale(open('Bar Table', rows, { y: 'Country', x: 'Output' }).spec)).toEqual({ nice: false });
        expect(barScale(open('Bar Table', rows, { y: 'Country', x: 'Output', version: { field: 'Year', axes: 'independent' } }).spec)).toEqual({ nice: false });
    });
});

describe('a Sparkline across its versions', () => {
    const rows = YEARS.flatMap((Year, step) => ['North', 'South'].flatMap((Region, at) => ['Jan', 'Feb', 'Mar', 'Apr'].map((Month, month) => ({
        Year, Region, Month, Sales: (at ? 100 : 10) * (step + 1) + month * 2,
    }))));
    const trendScale = (spec: any) => spec.hconcat[1].spec.layer[0].encoding.y.scale;

    it('holds each strip on its own span, fitted to its values', () => {
        const session = open('Sparkline', rows, { x: 'Month', y: 'Sales', row: 'Region', version: 'Year' });
        expect(session.plan.versionAxes?.panels).toEqual({ field: 'Region', y: { North: [10, 36], South: [100, 306] }, released: [] });
        expect(session.plan.versionAxes?.extents.y).toBeUndefined();
        const last = session.replan({ rows: rows.filter((row) => row.Year === 2020) }).spec;
        for (const spec of [session.spec, last]) {
            expect(param(spec, PANEL_Y_SPANS)).toEqual({ North: [10, 36], South: [100, 306] });
            expect(trendScale(spec).domainMax.expr).toContain(`${PANEL_Y_SPANS}[toString(parent["Region"])]`);
        }
    });

    it('keeps zero in every strip where the zero line is drawn', () => {
        const session = open('Sparkline', rows, { x: 'Month', y: 'Sales', row: 'Region', version: 'Year' }, { baseline: 'zero' });
        expect(session.plan.versionAxes?.panels?.y).toEqual({ North: [0, 36], South: [0, 306] });
        expect(trendScale(session.spec).domainMin.expr).toContain('min(0,');
    });

    it('holds its one strip where there is no series field', () => {
        const north = rows.filter((row) => row.Region === 'North');
        const session = open('Sparkline', north, { x: 'Month', y: 'Sales', version: 'Year' });
        expect(param(session.spec, '__flint_ends_y_held')).toEqual([10, 36]);
        expect(trendScale(session.spec)).toMatchObject({ domainMin: { expr: '__flint_ends_y_held[0]' } });
    });

    it('reads its Average column from the rows it draws, so the column follows them', () => {
        const average = open('Sparkline', rows, { x: 'Month', y: 'Sales', row: 'Region', version: 'Year' }).spec.hconcat[2];
        const median = open('Sparkline', rows, { x: 'Month', y: 'Sales', row: 'Region', version: 'Year' }, { baseline: 'median' }).spec.hconcat[2];
        expect(average.data).toEqual(open('Sparkline', rows, { x: 'Month', y: 'Sales', row: 'Region', version: 'Year' }).spec.hconcat[1].data);
        expect(average.transform).toEqual([{ aggregate: [{ op: 'mean', field: 'Sales', as: 'flintSparkAvg' }], groupby: ['Region'] }]);
        expect(median.transform[0].aggregate[0].op).toBe('median');
    });

    it('fits each strip to its rows where it has no version field', () => {
        const spec = open('Sparkline', rows, { x: 'Month', y: 'Sales', row: 'Region' }).spec;
        expect(spec.params).toBeUndefined();
        expect(trendScale(spec).domainMin).toBeUndefined();
    });
});

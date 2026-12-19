// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { heldPanelSpans } from '../src/core/held-axes';
import { PANEL_Y_SPANS, openVegaLiteSession } from '../src/vegalite/assemble';

const YEARS = [2021, 2022, 2023];
const sales = (extra: (step: number) => number | undefined = () => undefined) => YEARS.flatMap((Year, step) => ['Q1', 'Q2'].flatMap((Quarter, at) => [
    { Year, Quarter, Channel: 'Online', Sales: 30 + step * 30 + at * 5 },
    { Year, Quarter, Channel: 'Store', Sales: 58 - step * 5 + at * 3 },
    ...(extra(step) === undefined ? [] : [{ Year, Quarter, Channel: 'New', Sales: extra(step)! }]),
]));

const open = (values: Record<string, unknown>[], chartProperties: Record<string, unknown> | undefined = { independentYAxis: true }, version: unknown = 'Year') =>
    openVegaLiteSession({
        data: { values },
        semantic_types: { Year: 'Year', Quarter: 'Category', Channel: 'Category', Sales: 'Amount' },
        chart_spec: {
            chartType: 'Bar Chart',
            encodings: { x: 'Quarter', y: 'Sales', column: 'Channel', version },
            baseSize: { width: 340, height: 210 },
            ...(chartProperties ? { chartProperties } : {}),
        },
    } as any);

const spansIn = (spec: any) => (spec.params ?? []).find((param: any) => param.name === PANEL_Y_SPANS)?.value;
const yScale = (spec: any) => (spec.spec ?? spec).encoding?.y?.scale ?? spec.encoding?.y?.scale;

describe('the span each panel holds', () => {
    const span = (rows: any[]): [number, number] => [0, Math.max(...rows.map((row) => row.v))];

    it('is the union of the panel\'s span in every version', () => {
        const held = heldPanelSpans('p', [
            [{ p: 'a', v: 10 }, { p: 'b', v: 4 }],
            [{ p: 'a', v: 30 }, { p: 'b', v: 2 }],
        ], span);
        expect(held).toEqual({ field: 'p', y: { a: [0, 30], b: [0, 4] }, released: [] });
    });

    it('releases only the panel whose versions differ past the ratio', () => {
        const held = heldPanelSpans('p', [
            [{ p: 'a', v: 1 }, { p: 'b', v: 4 }],
            [{ p: 'a', v: 500 }, { p: 'b', v: 2 }],
        ], span);
        expect(held).toEqual({ field: 'p', y: { b: [0, 4] }, released: [{ panel: 'a', ratio: 500 }] });
    });

    it('holds a panel some versions leave out', () => {
        expect(heldPanelSpans('p', [[{ p: 'a', v: 10 }], [{ p: 'a', v: 20 }, { p: 'b', v: 3 }]], span)?.y).toEqual({ a: [0, 20], b: [0, 3] });
    });

    it('is not planned where a facet value cannot name its panel', () => {
        expect(heldPanelSpans('p', [[{ p: new Date(0), v: 1 }]], span)).toBeUndefined();
    });
});

describe('a faceted chart whose panels scale their own y, across its versions', () => {
    it('plans one span per panel', () => {
        expect(open(sales()).plan.versionAxes?.panels).toEqual({
            field: 'Channel', y: { Online: [0, 95], Store: [0, 61] }, released: [],
        });
    });

    it('ends each panel\'s scale on its own span, the same at every version', () => {
        const session = open(sales());
        const specs = [session.spec, ...YEARS.slice(1).map((year) => session.replan({ rows: sales().filter((row) => row.Year === year) }).spec)];
        for (const spec of specs) {
            expect(spansIn(spec)).toEqual({ Online: [0, 95], Store: [0, 61] });
            expect(yScale(spec).domainMax.expr).toContain(`${PANEL_Y_SPANS}[toString(parent["Channel"])]`);
            expect(yScale(spec).domainMin.expr).toContain(PANEL_Y_SPANS);
        }
    });

    it('lets a panel whose versions differ a hundredfold follow, and says which', () => {
        const session = open(sales((step) => (step === 0 ? 1 : 400 * step)));
        expect(Object.keys(session.plan.versionAxes!.panels!.y)).toEqual(['Online', 'Store']);
        expect(session.plan.versionAxes!.panels!.released).toEqual([{ panel: 'New', ratio: 800 }]);
        const notes = session.plan.warnings.filter((warning) => warning.code === 'version_axis_follows');
        expect(notes).toHaveLength(1);
        expect(notes[0]!.message).toContain('of panel "New"');
    });

    it('plans no panel spans where the panels share their y', () => {
        const session = open(sales(), {});
        expect(session.plan.versionAxes?.panels).toBeUndefined();
        expect(spansIn(session.spec)).toBeUndefined();
        expect(session.plan.versionAxes?.extents.y).toBeDefined();
    });

    it('plans none where the axes follow each version, or the chart has no version field', () => {
        expect(spansIn(open(sales(), { independentYAxis: true }, { field: 'Year', axes: 'independent' }).spec)).toBeUndefined();
        const plain = openVegaLiteSession({
            data: { values: sales() },
            semantic_types: { Year: 'Year', Quarter: 'Category', Channel: 'Category', Sales: 'Amount' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Quarter', y: 'Sales', column: 'Channel' }, baseSize: { width: 340, height: 210 }, chartProperties: { independentYAxis: true } },
        } as any);
        expect(spansIn(plain.spec)).toBeUndefined();
    });
});

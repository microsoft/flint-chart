// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleVegaLite } from '../src';
import { planProjection } from '../src/chart-types/geo-frame';

const BASE = {
    data: {
        values: [
            { flops: 1.2e20, loss: 2.81 },
            { flops: 7.0e20, loss: 2.42 },
            { flops: 2.8e21, loss: 2.34 },
            { flops: 5.4e21, loss: 2.11 },
        ],
    },
    semantic_types: { flops: 'Quantity', loss: 'Quantity' },
};

function assemble(chartProperties: Record<string, any>): any {
    return assembleVegaLite({
        ...BASE,
        chart_spec: {
            chartType: 'Regression',
            encodings: { x: { field: 'flops' }, y: { field: 'loss' } },
            chartProperties,
        },
    });
}

/** Pull the regression transform out of the assembled layered spec. */
function regressionTransform(spec: any): any {
    const layer = spec.layer.find((l: any) =>
        (l.transform ?? []).some((t: any) => 'regression' in t),
    );
    return layer.transform.find((t: any) => 'regression' in t);
}

describe('Regression — discrete property value validation', () => {
    it('passes a valid accepted value through unchanged', () => {
        const spec = assemble({ regressionMethod: 'log' });
        expect(regressionTransform(spec).method).toBe('log');
        expect(spec._warnings).toBeUndefined();
    });

    it('coerces a known display label to its accepted value', () => {
        const spec = assemble({ regressionMethod: 'Logarithmic' });
        // The invalid label must not reach the backend transform verbatim.
        expect(regressionTransform(spec).method).toBe('log');
        const warn = (spec._warnings ?? []).find(
            (w: any) => w.code === 'coerced-option-label',
        );
        expect(warn).toBeDefined();
        expect(warn.severity).toBe('info');
    });

    it('is case-insensitive when matching a label', () => {
        const spec = assemble({ regressionMethod: 'EXPONENTIAL' });
        expect(regressionTransform(spec).method).toBe('exp');
    });

    it('drops an unrecognized value and warns instead of emitting it', () => {
        const spec = assemble({ regressionMethod: 'Nonsense' });
        // Falls back to the default (linear) → no `method` on the transform.
        expect(regressionTransform(spec).method).toBeUndefined();
        const warn = (spec._warnings ?? []).find(
            (w: any) => w.code === 'invalid-option-value',
        );
        expect(warn).toBeDefined();
        expect(warn.severity).toBe('warning');
    });

    it('leaves a valid default value without warnings', () => {
        const spec = assemble({ regressionMethod: 'linear' });
        expect(regressionTransform(spec).method).toBeUndefined();
        expect(spec._warnings).toBeUndefined();
    });
});

describe('array-valued options', () => {
    it('keeps a map centre that arrives as a fresh array, as from JSON', () => {
        const spec: any = assembleVegaLite({
            data: { values: [{ City: 'Paris', Lon: 2.35, Lat: 48.86 }, { City: 'Tokyo', Lon: 139.7, Lat: 35.7 }] },
            semantic_types: { City: 'City', Lon: 'Longitude', Lat: 'Latitude' },
            chart_spec: {
                chartType: 'Map', encodings: { longitude: 'Lon', latitude: 'Lat' },
                chartProperties: JSON.parse('{"region":"world","projection":"orthographic","projectionCenter":[10,50]}'),
            },
        } as any);
        expect(spec.projection.rotate).toEqual([-10, -50, 0]);
        expect((spec._warnings ?? []).some((w: any) => w.code === 'invalid-option-value')).toBe(false);
    });

    it('takes any centre, not only the presets, and reports one that is no place', () => {
        const map = (projectionCenter: unknown): any => assembleVegaLite({
            data: { values: [{ Lon: -175, Lat: -20 }, { Lon: -171, Lat: 53 }, { Lon: 140, Lat: 36 }, { Lon: -70, Lat: -20 }, { Lon: 25, Lat: 38 }] },
            semantic_types: { Lon: 'Longitude', Lat: 'Latitude' },
            chart_spec: { chartType: 'Map', encodings: { longitude: 'Lon', latitude: 'Lat' }, chartProperties: { region: 'world', projectionCenter }, canvasSize: { width: 900, height: 420 } },
        } as any);
        const layered = (spec: any) => spec.projection ?? spec.layer?.find((layer: any) => layer.projection)?.projection;
        const turned = map([15, 0]);
        expect(layered(turned).rotate).toEqual([-15, 0, 0]);
        expect((turned._warnings ?? []).some((w: any) => w.code === 'invalid-option-value')).toBe(false);
        // The turned world is fitted from its own seam: every point stands inside the plot.
        const project = planProjection(layered(turned), [turned.width, turned.height]);
        for (const [lon, lat] of [[-175, -20], [-171, 53], [140, 36], [-70, -20], [25, 38]]) {
            const [x, y] = project!([lon, lat])!;
            expect(x).toBeGreaterThanOrEqual(0);
            expect(x).toBeLessThanOrEqual(turned.width);
            expect(y).toBeGreaterThanOrEqual(0);
            expect(y).toBeLessThanOrEqual(turned.height);
        }
        const nowhere = map([400, 0]);
        expect(layered(nowhere).rotate).toBeUndefined();
        expect(nowhere._warnings).toContainEqual(expect.objectContaining({ code: 'invalid-option-value' }));
    });
});

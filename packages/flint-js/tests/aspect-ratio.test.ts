// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { vegaLiteStages } from '../src/vegalite/assemble';

const DIAGONAL = Array.from({ length: 80 }, (_, i) => ({
    girls: Math.round(5 + (i * 90) / 79),
    boys: Math.round(5 + (i * 90) / 79 + ((i % 5) - 2) * 2),
    region: ['Europe and Northern America', 'Latin America and the Caribbean', 'Sub-Saharan Africa', 'Eastern and South-Eastern Asia'][i % 4],
}));

const scatter = (size: { width: number; height: number }, theme?: unknown, equalAxes?: boolean) => vegaLiteStages({
    data: { values: DIAGONAL },
    semantic_types: { girls: 'Percentage', boys: 'Percentage', region: 'Category' },
    chart_spec: {
        chartType: 'Scatter Plot',
        encodings: { x: 'girls', y: 'boys', color: 'region' },
        ...(equalAxes ? { chartProperties: { equalAxes: true } } : {}),
        baseSize: size,
        canvasSize: size,
    },
    ...(theme ? { theme_spec: theme } : {}),
} as any).plan;

describe('continuous plot aspect ratio and equalAxes', () => {
    it('locks equalAxes scatters to equal data units even when a legend triggers canvas-fit refit', () => {
        for (const theme of [undefined, 'economist']) {
            const plan = scatter({ width: 360, height: 270 }, theme, true);
            const ar = plan.plot.width / plan.plot.height;
            expect(Math.abs(ar - plan.layout.idealAspect!), String(theme)).toBeLessThan(0.03);
        }
    });

    it('keeps banked scatters near their banked-to-canvas aspect band after legend refit', () => {
        for (const theme of [undefined, 'economist']) {
            const plan = scatter({ width: 360, height: 270 }, theme, false);
            const ar = plan.plot.width / plan.plot.height;
            expect(ar, String(theme)).toBeGreaterThan(0.8);
            expect(ar, String(theme)).toBeLessThan(1.6);
        }
    });

    it('respects a deliberate 4:1 wide canvas when equalAxes is not set, and locks 1:1 when set', () => {
        const wide = scatter({ width: 720, height: 180 }, 'economist', false);
        expect(wide.plot.width / wide.plot.height).toBeGreaterThan(2);

        const locked = scatter({ width: 720, height: 180 }, 'economist', true);
        const lockedAR = locked.plot.width / locked.plot.height;
        expect(Math.abs(lockedAR - locked.layout.idealAspect!)).toBeLessThan(0.03);
    });
});

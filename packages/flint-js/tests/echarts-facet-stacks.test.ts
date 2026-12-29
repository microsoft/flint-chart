// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { assembleECharts } from '../src';

/**
 * ECharts stacks every series that shares a `stack` name, whichever grid it is drawn in. Panels that all
 * named their stack `total` made one stack, so the second panel's bars started where the first panel's
 * ended. Each panel's stack has its own name, shared by the series of that panel only.
 */

const values = ['EU', 'US'].flatMap((region) => ['Jan', 'Feb'].flatMap((month) => [
    { region, month, plan: 'Free', users: 10, score: 1 },
    { region, month, plan: 'Paid', users: 30, score: 5 },
]));

const assemble = (chartType: string, encodings: Record<string, string>): any => assembleECharts({
    data: { values },
    semantic_types: { region: 'Category', month: 'Month', plan: 'Category', users: 'Quantity', score: 'Quantity' },
    chart_spec: { chartType, encodings },
} as any);

/** The stack names each panel's series use, by grid or polar. */
function stacksByPanel(option: any): string[][] {
    const panels = new Map<number, Set<string>>();
    for (const series of option.series) {
        const panel = series.xAxisIndex ?? series.polarIndex;
        panels.set(panel, (panels.get(panel) ?? new Set()).add(series.stack));
    }
    return [...panels.values()].map((names) => [...names]);
}

describe('ECharts small multiples: a stack stays in its panel', () => {
    it.each([
        ['Stacked Bar Chart', 'column', { x: 'month', y: 'users', color: 'plan', column: 'region' }],
        ['Stacked Bar Chart', 'row', { x: 'month', y: 'users', color: 'plan', row: 'region' }],
        ['Area Chart', 'column', { x: 'month', y: 'users', color: 'plan', column: 'region' }],
        ['Histogram', 'column', { x: 'score', color: 'plan', column: 'region' }],
        ['Rose Chart', 'column', { x: 'month', y: 'users', color: 'plan', column: 'region' }],
    ])('%s by %s', (chartType, _facet, encodings) => {
        const stacks = stacksByPanel(assemble(chartType, encodings as any));
        expect(stacks).toHaveLength(2);
        for (const names of stacks) expect(names).toEqual([expect.any(String)]);
        expect(stacks[0]).not.toEqual(stacks[1]);
    });

    it('gives an unstacked series no stack', () => {
        const option = assemble('Grouped Bar Chart', { x: 'month', y: 'users', group: 'plan', column: 'region' });
        expect(option.series.length).toBeGreaterThan(0);
        for (const series of option.series) expect(series.stack).toBeUndefined();
    });
});

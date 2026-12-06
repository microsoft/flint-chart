// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';

/**
 * The order series stack in (`marks.stackOrder`). Most guides put colour 1 on the baseline, the key in
 * the same order; Vega-Lite stacks it on top. A key listed down beside a vertical stack reads top-down,
 * as the segments stand.
 */
const quiet: any = { level() { return this; }, warn() { return this; }, info() { return this; }, debug() { return this; }, error() { return this; } };
const ROWS = ['France', 'Germany'].flatMap((Country, c) => [['Renewables', 25 + c * 30], ['Nuclear', 65 - c * 60], ['Fossil', 10 + c * 30]]
    .map(([Source, Share]) => ({ Country, Source, Share })));

function chart(theme?: unknown, color: Record<string, unknown> = {}, chartType = 'Stacked Bar Chart'): any {
    return assembleVegaLite({
        data: { values: ROWS },
        semantic_types: { Share: 'Percentage', Country: 'Country', Source: 'Category' },
        chart_spec: { chartType, encodings: { x: 'Country', y: 'Share', color: { field: 'Source', ...color } } },
        ...(theme ? { theme_spec: theme } : {}),
    } as any);
}

/** France's segments from the baseline up, and the key's entries as listed. */
async function drawn(spec: any): Promise<{ stack: string[]; key: string[] }> {
    const clean = JSON.parse(JSON.stringify(spec, (k, v) => (k.startsWith('_') ? undefined : v)));
    const view = new View(parse(compile(clean, { logger: quiet }).spec), { renderer: 'none', logLevel: 0 });
    await view.runAsync();
    const bars: [string, number][] = [];
    const key: string[] = [];
    const walk = (node: any, inKey = false) => {
        const keyed = inKey || node?.role === 'legend';
        for (const item of node?.items ?? []) {
            if (node.marktype === 'rect' && node.role === 'mark' && item.datum?.Country === 'France') bars.push([item.datum.Source, item.y]);
            if (keyed && node.marktype === 'text' && node.role === 'legend-label') key.push(item.text);
            for (const child of item.items ?? []) walk(child, keyed);
        }
    };
    walk((view.scenegraph() as any).root);
    view.finalize();
    return { stack: bars.sort((a, b) => b[1] - a[1]).map(([source]) => source), key };
}

describe('stack order', () => {
    it('stands the first series on the baseline by default, the key read down as the segments stand', async () => {
        const { stack, key } = await drawn(chart());
        expect(stack).toEqual(['Renewables', 'Nuclear', 'Fossil']);
        expect(key).toEqual(['Fossil', 'Nuclear', 'Renewables']);
    });

    it('puts the series the colour order lists first on the baseline', async () => {
        expect((await drawn(chart(undefined, { sortBy: JSON.stringify(['Fossil', 'Nuclear', 'Renewables']) }))).stack)
            .toEqual(['Fossil', 'Nuclear', 'Renewables']);
    });

    it('stacks the first series on top, or the largest on the baseline, where the house says so', async () => {
        expect((await drawn(chart({ id: 't', marks: { stackOrder: 'firstOnTop' } }))).stack).toEqual(['Fossil', 'Nuclear', 'Renewables']);
        // France, the first country, is mostly nuclear.
        expect((await drawn(chart({ id: 't', marks: { stackOrder: 'largestAtBase' } }))).stack).toEqual(['Nuclear', 'Renewables', 'Fossil']);
    });

    it('leaves a centred stack in its own order', () => {
        const spec = chart(undefined, {}, 'Streamgraph');
        expect(JSON.stringify(spec)).not.toContain('__flintStackOrder');
    });
});

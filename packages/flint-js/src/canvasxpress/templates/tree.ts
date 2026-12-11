// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Tree template (graphType 'Tree'): a collapsible node-link tree.
 *
 * The same channels as the ECharts Tree: `color` = the branch (first level) and
 * `detail` = the leaf under it. The leaves are the `smps`; the branch rides as a
 * per-leaf `x` annotation named by `hierarchy`. `xAxis` points at an `Order` row
 * that fixes the leaf sequence.
 */

import { ChartTemplateDef } from '../../core/types';
import { engineLayout } from './channel-kind';

export const cxTreeDef: ChartTemplateDef = {
    chart: 'Tree',
    template: { graphType: 'Tree', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['color', 'detail'],
    markCognitiveChannel: 'position',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table } = ctx;
        const branchField = channelSemantics.color?.field;
        const leafField = channelSemantics.detail?.field;
        if (!branchField || !leafField) return;

        // One leaf per distinct (branch, leaf) pair; a leaf name repeated under two
        // branches is qualified by its branch so the sample names stay unique.
        const pairs: Array<{ branch: string; leaf: string }> = [];
        const seen = new Set<string>();
        const leafUses = new Map<string, number>();
        for (const row of table) {
            const branch = String(row[branchField]);
            const leaf = String(row[leafField]);
            const key = branch + '\u0000' + leaf;
            if (seen.has(key)) continue;
            seen.add(key);
            pairs.push({ branch, leaf });
            leafUses.set(leaf, (leafUses.get(leaf) ?? 0) + 1);
        }
        if (!pairs.length) return;

        const smps = pairs.map((p) => ((leafUses.get(p.leaf) ?? 0) > 1 ? p.branch + ' / ' + p.leaf : p.leaf));

        spec.graphType = 'Tree';
        spec.data = {
            y: { vars: ['Order'], smps, data: [pairs.map((_, i) => i + 1)] },
            x: { [branchField]: pairs.map((p) => p.branch) },
        };
        spec.config = {
            ...spec.config,
            graphType: 'Tree',
            graphOrientation: 'horizontal',
            hierarchy: [branchField],
            xAxis: ['Order'],
            treeLabelAlign: 'left',
            colorBy: branchField,
            showLegend: true,
        };
    },
};

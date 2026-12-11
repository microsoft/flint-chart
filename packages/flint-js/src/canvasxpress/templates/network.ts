// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Network template (graphType 'Network').
 *
 * One row per edge, the same channels as the ECharts Network Graph: `x` = source
 * node, `y` = target node, `size` = edge weight. The engine uses its own data
 * form; nodes are the distinct endpoints of the edges:
 *   data.nodes = [{ id, name }]
 *   data.edges = [{ id1, id2, [weight] }]
 */

import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { engineLayout } from './channel-kind';

export const cxNetworkDef: ChartTemplateDef = {
    chart: 'Network Graph',
    template: { graphType: 'Network', data: {}, config: {} },
    channels: ['x', 'y', 'size'],
    markCognitiveChannel: 'position',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;
        const sourceField = channelSemantics.x?.field;
        const targetField = channelSemantics.y?.field;
        const weightField = channelSemantics.size?.field;
        if (!sourceField || !targetField) return;

        const weightOf = new Map<string, number>();
        for (const row of table) {
            const source = String(row[sourceField] ?? '');
            const target = String(row[targetField] ?? '');
            if (!source || !target || source === target) continue;
            const key = source + '\u0000' + target;
            const weight = weightField ? Number(row[weightField]) || 0 : 1;
            weightOf.set(key, (weightOf.get(key) ?? 0) + weight);
        }
        if (!weightOf.size) return;

        const nodeIds = new Set<string>();
        const edges: Array<Record<string, string | number>> = [];
        for (const [key, weight] of weightOf) {
            const [id1, id2] = key.split('\u0000');
            nodeIds.add(id1);
            nodeIds.add(id2);
            edges.push(weightField ? { id1, id2, [weightField]: weight } : { id1, id2 });
        }

        spec.graphType = 'Network';
        spec.data = { nodes: Array.from(nodeIds).map((id) => ({ id, name: id })), edges };
        spec.config = {
            ...spec.config,
            graphType: 'Network',
            networkLayoutType: (chartProperties as any)?.layout === 'force' ? 'forceDirected' : 'circular',
            ...(weightField ? { sizeEdgeBy: weightField } : {}),
            showLegend: false,
        };
    },
    properties: [
        {
            key: 'layout', label: 'Layout', type: 'discrete', options: [
                { value: 'circular', label: 'Circular (default)' },
                { value: 'force', label: 'Force-directed' },
            ],
        } as ChartPropertyDef,
    ],
};

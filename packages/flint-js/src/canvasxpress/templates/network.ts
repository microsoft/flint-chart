// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Network template (graphType 'Network').
 *
 * Each row names a link and describes the node it leads to: `x` = source node,
 * `y` = target node, `size` = link weight. A row with no source adds its target
 * as a node without a link, which is how a root or an isolated node gets its
 * values. The node channels read the row where the node is the target; the first
 * such row wins:
 *   color     → colorNodeBy (Flint's planned palette or ramp)
 *   shape     → shapeNodeBy
 *   nodeSize  → sizeNodeBy
 *   nodeColor → the node's own `color`, values the engine paints as given
 *   text      → the node's label
 * The engine's data form:
 *   data.nodes = [{ id, name, ...attributes }]
 *   data.edges = [{ id1, id2, [weight] }]
 */

import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { engineLayout } from './channel-kind';

/** Node keys the engine reads as drawing instructions. */
const ENGINE_NODE_KEYS = new Set([
    'id', 'name', 'label', 'color', 'outline', 'size', 'shape', 'pattern', 'rotate',
    'x', 'y', 'width', 'height', 'hide', 'tooltip', 'image',
]);

/** The node attribute a field is stored under, clear of the engine's own node keys. */
export function cxNodeAttribute(field: string): string {
    return ENGINE_NODE_KEYS.has(field) ? field.charAt(0).toUpperCase() + field.slice(1) : field;
}

const NODE_CHANNELS = [
    ['color', 'colorNodeBy'],
    ['shape', 'shapeNodeBy'],
    ['nodeSize', 'sizeNodeBy'],
] as const;

export const cxNetworkDef: ChartTemplateDef = {
    chart: 'Network Graph',
    template: { graphType: 'Network', data: {}, config: {} },
    channels: ['x', 'y', 'size', 'color', 'shape', 'nodeSize', 'nodeColor', 'text'],
    markCognitiveChannel: 'position',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;
        const sourceField = channelSemantics.x?.field;
        const targetField = channelSemantics.y?.field;
        const weightField = channelSemantics.size?.field;
        if (!sourceField || !targetField) return;
        const textField = channelSemantics.text?.field;
        const literalColorField = channelSemantics.color?.field ? undefined : channelSemantics.nodeColor?.field;
        const attributes = NODE_CHANNELS.flatMap(([channel, key]) => {
            const field = channelSemantics[channel]?.field;
            return field ? [{ field, attribute: cxNodeAttribute(field), key }] : [];
        });

        const nodes = new Map<string, Record<string, unknown>>();
        const described = new Set<string>();
        const nodeOf = (id: string) => {
            let node = nodes.get(id);
            if (!node) nodes.set(id, (node = { id, name: id }));
            return node;
        };
        const weightOf = new Map<string, number>();
        for (const row of table) {
            const source = String(row[sourceField] ?? '');
            const target = String(row[targetField] ?? '');
            if (!target) continue;
            const node = nodeOf(target);
            if (!described.has(target)) {
                described.add(target);
                if (textField && row[textField] != null) node.name = String(row[textField]);
                if (literalColorField && row[literalColorField] != null) node.color = String(row[literalColorField]);
                for (const { field, attribute } of attributes) if (row[field] != null) node[attribute] = row[field];
            }
            if (!source || source === target) continue;
            nodeOf(source);
            const key = source + '\u0000' + target;
            const weight = weightField ? Number(row[weightField]) || 0 : 1;
            weightOf.set(key, (weightOf.get(key) ?? 0) + weight);
        }
        if (!nodes.size) return;

        const edges = Array.from(weightOf, ([key, weight]) => {
            const [id1, id2] = key.split('\u0000');
            return weightField ? { id1, id2, [weightField]: weight } : { id1, id2 };
        });

        spec.graphType = 'Network';
        spec.data = { nodes: Array.from(nodes.values()), edges };
        spec.config = {
            ...spec.config,
            graphType: 'Network',
            ...((chartProperties as any)?.layout === 'circular' ? { networkLayoutType: 'circular' } : {}),
            ...(weightField ? { sizeEdgeBy: weightField } : {}),
            ...Object.fromEntries(attributes.map(({ attribute, key }) => [key, attribute])),
            showLegend: attributes.length > 0,
        };
    },
    properties: [
        {
            key: 'layout', label: 'Layout', type: 'discrete', options: [
                { value: 'force', label: 'Force-directed (default)' },
                { value: 'circular', label: 'Circular' },
            ],
        } as ChartPropertyDef,
    ],
};

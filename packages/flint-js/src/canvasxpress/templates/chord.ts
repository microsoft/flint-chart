// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Chord template (graphType 'Chord'). CanvasXpress-exclusive.
 *
 * Entities sit around a circle; ribbons connect pairs with width proportional to
 * the flow. One row per flow, the same channels as Sankey and Network: `x` = source,
 * `y` = target, `size` = value. The rows fold into the
 * square relationship matrix the engine draws:
 *   data.y.vars = data.y.smps = [entity…]
 *   data.y.data[i][j] = flow from entity i to entity j
 */

import { ChartTemplateDef } from '../../core/types';
import { encodingField, engineLayout } from './channel-kind';

export const cxChordDef: ChartTemplateDef = {
    chart: 'Chord Diagram',
    template: { graphType: 'Chord', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'size'],
    markCognitiveChannel: 'length',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, encodings } = ctx;
        const sourceField = channelSemantics.x?.field ?? encodingField((encodings as any)?.x);
        const targetField = channelSemantics.y?.field ?? encodingField((encodings as any)?.y);
        const valueField = channelSemantics.size?.field ?? encodingField((encodings as any)?.size);
        if (!sourceField || !targetField) return;

        // Entity list in first-seen order.
        const entities: string[] = [];
        const index = new Map<string, number>();
        const see = (e: string) => { if (!index.has(e)) { index.set(e, entities.length); entities.push(e); } };
        for (const r of table) { see(String(r[sourceField])); see(String(r[targetField])); }

        const matrix = entities.map(() => entities.map(() => 0));
        for (const r of table) {
            const i = index.get(String(r[sourceField]))!;
            const j = index.get(String(r[targetField]))!;
            const v = valueField != null ? Number(r[valueField]) : 1;
            matrix[i][j] += Number.isNaN(v) ? 0 : v;
        }

        spec.graphType = 'Chord';
        spec.data = { y: { vars: entities, smps: entities, data: matrix } };
        spec.config = {
            ...spec.config,
            graphType: 'Chord',
            showLegend: true,
        };
    },
};

// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Sankey template (graphType 'Sankey').
 *
 * One row per link, the same channels as the ECharts Sankey: `x` = source node,
 * `y` = target node, `size` = flow weight (1 per row when unbound). A ribbon takes
 * the colour of its source node. The engine
 * reads the weight as the single variable, the links as samples, and the two
 * node names as sample annotations named by `sankeySource` / `sankeyTarget`:
 *   data.y.vars = [weight]
 *   data.y.smps = [link id…]
 *   data.y.data = [[weight…]]
 *   data.x[source] / data.x[target] = [node per link]
 */

import { ChartTemplateDef } from '../../core/types';
import { engineLayout } from './channel-kind';

export const cxSankeyDef: ChartTemplateDef = {
    chart: 'Sankey Diagram',
    template: { graphType: 'Sankey', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'size'],
    markCognitiveChannel: 'area',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table } = ctx;
        const sourceField = channelSemantics.x?.field;
        const targetField = channelSemantics.y?.field;
        const weightField = channelSemantics.size?.field;
        if (!sourceField || !targetField || sourceField === targetField) return;

        const links = table.filter((r: any) => {
            const source = String(r[sourceField] ?? '');
            const target = String(r[targetField] ?? '');
            return source && target && source !== target;
        });
        if (!links.length) return;

        const weightName = weightField ?? 'Count';
        const weights = links.map((r: any) => (weightField ? Number(r[weightField]) || 0 : 1));

        spec.graphType = 'Sankey';
        spec.data = {
            y: { vars: [weightName], smps: links.map((_: any, i: number) => 'link' + (i + 1)), data: [weights] },
            x: {
                [sourceField]: links.map((r: any) => String(r[sourceField])),
                [targetField]: links.map((r: any) => String(r[targetField])),
            },
        };
        spec.config = {
            ...spec.config,
            graphType: 'Sankey',
            sankeySource: sourceField,
            sankeyTarget: targetField,
            xAxis: [weightName],
            colorBy: sourceField,
            showLegend: false,
        };
    },
};

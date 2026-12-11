// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Tag Cloud template (graphType 'TagCloud'). CanvasXpress-exclusive:
 * words laid out with each word sized by its weight.
 *
 * One `vars` row (the weight) across one `smps` column per word; the engine sizes
 * and packs the word labels from those weights. A `color` category rides as a
 * per-word `x` annotation picked up by `colorBy`.
 */

import { ChartTemplateDef } from '../../core/types';
import { encodingField, engineLayout } from './channel-kind';

const toNum = (raw: any): number | null => {
    const n = raw == null || raw === '' ? null : Number(raw);
    return Number.isNaN(n as number) ? null : n;
};

export const cxTagCloudDef: ChartTemplateDef = {
    chart: 'Tag Cloud',
    template: { graphType: 'TagCloud', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'size', 'color'],
    markCognitiveChannel: 'area',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, encodings } = ctx;
        const encs = (encodings as any) || {};
        const wordField = channelSemantics.x?.field ?? encodingField(encs.x);
        const weightField = channelSemantics.size?.field ?? encodingField(encs.size);
        const colorField = channelSemantics.color?.field;
        if (!wordField || !weightField) return;

        const smps = table.map((r: any) => String(r[wordField]));
        const data = [table.map((r: any) => toNum(r[weightField]))];

        spec.graphType = 'TagCloud';
        spec.data = {
            y: { vars: [weightField], smps, data },
            ...(colorField ? { x: { [colorField]: table.map((r: any) => String(r[colorField] ?? '')) } } : {}),
        };
        spec.config = {
            ...spec.config,
            graphType: 'TagCloud',
            showLegend: !!colorField,
            ...(colorField ? { colorBy: colorField } : {}),
        };
    },
};

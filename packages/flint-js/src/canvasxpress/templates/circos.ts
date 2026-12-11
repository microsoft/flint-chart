// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Circos template (graphType 'Circular'). CanvasXpress-exclusive: a
 * circular layout with grouped segments, concentric data tracks and centre
 * connection ribbons — modelled on the CanvasXpress "Circle Plot" gallery example.
 *
 * Each row is a sample placed around the ring; a `color`/group channel splits the
 * ring into segments (`segregateSamplesBy`), and the `var0…varN` channels name the
 * concentric data tracks (`data.y.vars`, one ring each). Connection ribbons
 * (`circularConnections` = `[color, sampleA, sampleB]`) are drawn ONLY from
 * explicit relationship data supplied via the `source`/`target` channels — each
 * row binding both names a ribbon between those two samples. Without that data no
 * ribbons are drawn; the library never synthesises relationships that were not in
 * the input (gallery examples carry their own `source`/`target` columns).
 */

import { ChartTemplateDef } from '../../core/types';
import { encodingField, engineLayout } from './channel-kind';

const toNum = (raw: any): number | null => {
    const n = raw == null || raw === '' ? null : Number(raw);
    return Number.isNaN(n as number) ? null : n;
};

const RIBBON_COLORS = [
    'rgba(31,119,180,0.45)', 'rgba(214,39,40,0.45)', 'rgba(44,160,44,0.45)',
    'rgba(148,103,189,0.45)', 'rgba(255,127,14,0.45)', 'rgba(23,190,207,0.45)',
];

export const cxCircosDef: ChartTemplateDef = {
    chart: 'Circos Plot',
    template: { graphType: 'Circular', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'var0', 'var1', 'var2', 'var3', 'var4', 'var5', 'var6', 'var7', 'color', 'source', 'target'],
    markCognitiveChannel: 'length',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, encodings } = ctx;
        if (!table.length) return;
        const encs = (encodings as any) || {};
        const sampleField = channelSemantics.x?.field ?? encodingField(encs.x);
        const groupField = channelSemantics.color?.field ?? encodingField(encs.color);
        const sourceField = channelSemantics.source?.field ?? encodingField(encs.source);
        const targetField = channelSemantics.target?.field ?? encodingField(encs.target);
        if (!sampleField) return;

        const trackFields = Object.keys(encs)
            .filter((k) => /^var\d+$/.test(k))
            .sort((a, b) => Number(a.slice(3)) - Number(b.slice(3)))
            .map((k) => encodingField(encs[k]))
            .filter((f): f is string => !!f);
        if (!trackFields.length) return;

        const smps = table.map((r: any) => String(r[sampleField]));
        const data = trackFields.map((t) => table.map((r: any) => toNum(r[t])));
        const x: Record<string, string[]> = {};
        if (groupField) x[groupField] = table.map((r: any) => String(r[groupField]));

        // Connection ribbons come ONLY from explicit relationship data: each row that
        // binds both source and target names a ribbon between those two samples. No
        // source/target channels → no ribbons (never synthesised from row position).
        const sampleSet = new Set(smps);
        const connections: Array<[string, string, string]> = [];
        if (sourceField && targetField) {
            table.forEach((r: any, i: number) => {
                const a = r[sourceField] == null ? '' : String(r[sourceField]);
                const b = r[targetField] == null ? '' : String(r[targetField]);
                if (!a || !b || a === b) return;
                // Only link samples that actually sit on the ring.
                if (!sampleSet.has(a) || !sampleSet.has(b)) return;
                connections.push([RIBBON_COLORS[i % RIBBON_COLORS.length], a, b]);
            });
        }

        spec.graphType = 'Circular';
        spec.data = groupField
            ? { y: { vars: trackFields, smps, data }, x }
            : { y: { vars: trackFields, smps, data } };
        spec.config = {
            ...spec.config,
            graphType: 'Circular',
            circularTrackGraphType: trackFields.map(() => 'bar'),
            ...(groupField ? { segregateSamplesBy: [groupField], colorBy: groupField } : {}),
            ...(connections.length ? { circularConnections: connections, showCircularConnections: true } : {}),
            showLegend: true,
        };
    },
};

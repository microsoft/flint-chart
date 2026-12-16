// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Oncoprint template — CanvasXpress-exclusive cancer-genomics view.
 *
 * An oncoprint stacks per-gene × per-sample alteration glyphs (copy-number
 * amplifications/deletions as background tiles, mutations as a narrower inner
 * bar) so mutual-exclusivity and co-occurrence patterns across a cohort read at
 * a glance. CanvasXpress drives it from a Heatmap with PARALLEL categorical
 * matrices named by config:
 *   data.y.vars  = [gene…]                 rows
 *   data.y.smps  = [sample…]               columns
 *   data.y.data  = [[null …] …]            empty base matrix
 *   data.y.data2 = [['Amplification'|'Deep deletion'|null …] …]   CNA
 *   data.y.data3 = [['Mutation'|'Fusion / SV'|'' …] …]            mutation
 *   config.oncoprintCNA = 'data2', oncoprintMUT = 'data3'
 *   config.oncoprintPresorted = true, showHeatmapOncoprint = false
 *
 * Encodings (tidy/long form, one row per gene×sample cell): `y` = gene,
 * `x` = sample, `cna` = copy-number class, `mut` = mutation class.
 */

import { ChartTemplateDef } from '../../core/types';
import { encodingField, engineLayout } from './channel-kind';

/** @private */
function distinct(table: any[], field: string): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const row of table) {
        const key = String(row[field]);
        if (!seen.has(key)) { seen.add(key); out.push(key); }
    }
    return out;
}

export const cxOncoprintDef: ChartTemplateDef = {
    chart: 'Oncoprint',
    template: { graphType: 'Heatmap', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'cna', 'mut'],
    markCognitiveChannel: 'color',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, encodings } = ctx;
        const geneField = channelSemantics.y?.field;
        const sampleField = channelSemantics.x?.field;
        const cnaField = channelSemantics.cna?.field ?? encodingField((encodings as any)?.cna);
        const mutField = channelSemantics.mut?.field ?? encodingField((encodings as any)?.mut);
        if (!geneField || !sampleField || (!cnaField && !mutField)) return;

        const genes = distinct(table, geneField);
        const samples = distinct(table, sampleField);
        const cnaCell = new Map<string, string | null>();
        const mutCell = new Map<string, string>();
        for (const r of table) {
            const key = String(r[geneField]) + '\u0000' + String(r[sampleField]);
            if (cnaField) {
                const v = r[cnaField];
                cnaCell.set(key, v == null || v === '' ? null : String(v));
            }
            if (mutField) {
                const v = r[mutField];
                mutCell.set(key, v == null ? '' : String(v));
            }
        }

        const y: any = { vars: genes, smps: samples };
        const config: any = { ...spec.config, graphType: 'Heatmap', oncoprintPresorted: true };

        // The alteration glyphs only: an empty base matrix with the heatmap overlay off.
        y.data = genes.map(() => samples.map(() => null));
        config.showHeatmapOncoprint = false;

        let next = 2;
        if (cnaField) {
            const slot = 'data' + next++;
            y[slot] = genes.map((g) => samples.map((s) => cnaCell.get(g + '\u0000' + s) ?? null));
            config.oncoprintCNA = slot;
        }
        if (mutField) {
            const slot = 'data' + next++;
            y[slot] = genes.map((g) => samples.map((s) => mutCell.get(g + '\u0000' + s) ?? ''));
            config.oncoprintMUT = slot;
        }

        spec.graphType = 'Heatmap';
        spec.data = { y };
        spec.config = config;
        spec._labelRows = { count: samples.length, share: 0.75 };
    },
};

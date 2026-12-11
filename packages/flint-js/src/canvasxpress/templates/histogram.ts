// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress single-variable distribution templates: Histogram and Density.
 *
 * CanvasXpress bins/estimates a SAMPLE (a column), so a one-variable distribution
 * is modelled with the raw values down a single column — the TRANSPOSE of the
 * y-matrix:
 *   data.y.vars = one id per observation   (rows)
 *   data.y.smps = [valueField]             (the single sample to summarise)
 *   data.y.data = [[v], [v], …]            (N × 1)
 *   config.xAxis = [valueField]
 * Histogram is a Scatter2D with `showHistogram`; Density is graphType 'Density'.
 */

import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { facetBinding, facetConfig } from './channel-kind';

/**
 * Build the transposed single-column data CanvasXpress histograms/density-plots.
 * Any bound colour/group or facet fields ride as per-variable `z` annotations (one
 * value per observation), which `showHistogram`/`colorBy`/`segregateVariablesBy`
 * split the distribution by.
 * @private
 */
function buildTransposedSingle(table: any[], valueField: string, annotationFields: string[] = []) {
    const vars: string[] = [];
    const data: (number | null)[][] = [];
    const z: Record<string, string[]> = {};
    for (const f of annotationFields) z[f] = [];
    for (let i = 0; i < table.length; i++) {
        const raw = table[i][valueField];
        const n = raw == null || raw === '' ? null : Number(raw);
        vars.push('obs' + (i + 1));
        data.push([Number.isNaN(n as number) ? null : n]);
        for (const f of annotationFields) z[f].push(String(table[i][f]));
    }
    const y = { vars, smps: [valueField], data };
    return annotationFields.length ? { y, z } : { y };
}

export const cxHistogramDef: ChartTemplateDef = {
    chart: 'Histogram',
    template: { graphType: 'Scatter2D', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'color', 'column', 'row'],
    markCognitiveChannel: 'length',
    declareLayoutMode: () => ({ axisFlags: {} }),

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;
        const valueField = channelSemantics.x?.field;
        if (!valueField) return;

        const colorField = channelSemantics.color?.field;

        spec.graphType = 'Scatter2D';
        const facet = facetBinding(ctx);
        const annotated = [...(colorField ? [colorField] : []), ...(facet?.fields ?? [])].filter((f, i, a) => a.indexOf(f) === i);
        spec.data = buildTransposedSingle(table, valueField, annotated);
        spec.config = {
            ...spec.config,
            graphType: 'Scatter2D',
            // A histogram is a Scatter2D that bins the chosen sample into frequency bars.
            // With a colour group, `showHistogram` names the per-variable annotation to
            // split by; the bars STACK per bin (Vega-Lite's binned-+-colour default).
            showHistogram: colorField || true,
            ...(colorField ? { histogramType: 'stacked', colorBy: colorField } : {}),
            histogramBins: Number((chartProperties as any)?.binCount) || 10,
            xAxis: [valueField],
            xAxisTitle: valueField,
            yAxisTitle: 'Count',
            showLegend: !!colorField,
            ...(facet ? facetConfig(facet, 'variables') : {}),
        };
    },
    properties: [
        { key: 'binCount', label: 'Max Bins', type: 'continuous', min: 5, max: 50, step: 1, defaultValue: 10 } as ChartPropertyDef,
    ],
};

export const cxDensityDef: ChartTemplateDef = {
    chart: 'Density Plot',
    template: { graphType: 'Density', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'color', 'column', 'row'],
    markCognitiveChannel: 'area',
    declareLayoutMode: () => ({ axisFlags: {} }),

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;
        const valueField = channelSemantics.x?.field;
        if (!valueField) return;

        // CanvasXpress's Density (Scatter2D + filled KDE) splits by `colorBy` — one
        // filled, layered curve per colour value (Vega-Lite's density-+-colour default).
        const colorField = channelSemantics.color?.field;
        const facet = facetBinding(ctx);

        const annotations: string[] = [];
        if (colorField) annotations.push(colorField);
        for (const f of facet?.fields ?? []) {
            if (!annotations.includes(f)) annotations.push(f);
        }

        spec.graphType = 'Density';
        spec.data = buildTransposedSingle(table, valueField, annotations);
        spec.config = {
            ...spec.config,
            graphType: 'Density',
            xAxis: [valueField],
            xAxisTitle: valueField,
            yAxisTitle: 'Density',
            histogramStat: 'density',
            showLegend: !!colorField,
            ...(colorField ? { colorBy: colorField } : {}),
        };

        // Grouped density has two distinct looks the engine supports via
        // `densityPosition`. `stackMode: 'layered'` draws every group's filled
        // curve on one shared baseline, translucent so they read through each
        // other; the default stacks the group areas so they sit apart. Only
        // meaningful once there is a colour grouping.
        if (colorField) {
            const layered = (chartProperties as any)?.stackMode === 'layered';
            spec.config.densityPosition = layered ? 'normal' : 'stacked';
            if (layered) spec.config.transparency = 0.4;
        }

        if (facet) Object.assign(spec.config, facetConfig(facet, 'variables'));
    },
};

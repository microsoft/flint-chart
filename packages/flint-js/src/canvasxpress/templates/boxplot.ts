// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress distribution-by-group templates: Boxplot and Violin.
 *
 * These summarise the raw values of a measure within each category. CanvasXpress
 * keeps the raw observations and groups them itself, so — unlike the aggregating
 * y-matrix (buildYMatrix) — the data is one measure variable across one sample
 * per observation, with the category carried as a per-sample annotation in
 * `data.x` and named to the engine via `groupingFactors`:
 *   data.y.vars = [measureField]            (one row: the measure)
 *   data.y.smps = one id per observation    (columns)
 *   data.y.data = [[ every raw value ]]     (1 × N)
 *   data.x[groupField] = [ group per obs ]  (the category annotation)
 *   config.groupingFactors = [groupField]   (draw one box/violin/dot column per group)
 */

import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { planBandDodge } from '../../core/band-dodge';
import { facetBinding, facetConfig } from './channel-kind';

/** @private */
function isDiscrete(type?: string): boolean {
    return type === 'nominal' || type === 'ordinal';
}

/**
 * Build CanvasXpress grouped-raw data: the measure as the single variable, one
 * sample per observation, and the category (plus any colour/facet) as `data.x`
 * annotations.
 * @private
 */
function buildGroupedRaw(
    table: any[],
    valueField: string,
    groupField: string,
    extraFields: string[],
) {
    const smps: string[] = [];
    const values: (number | null)[] = [];
    const x: Record<string, (string | number)[]> = { [groupField]: [] };
    for (const f of extraFields) if (f !== groupField) x[f] = [];
    for (let i = 0; i < table.length; i++) {
        const raw = table[i][valueField];
        const n = raw == null || raw === '' ? null : Number(raw);
        smps.push('obs' + (i + 1));
        values.push(Number.isNaN(n as number) ? null : n);
        for (const f of Object.keys(x)) x[f].push(table[i][f]);
    }
    return { y: { vars: [valueField], smps, data: [values] }, x };
}

/**
 * Shared distribution-by-group instantiate.
 * @private
 */
function buildDistInstantiate(graphType: 'Boxplot' | 'Violin') {
    return (spec: any, ctx: any) => {
        const { channelSemantics, table, chartProperties } = ctx;
        // Category is the discrete channel; the measure is the quantitative one.
        const yDiscrete = isDiscrete(channelSemantics.y?.type);
        const groupField = yDiscrete ? channelSemantics.y?.field : channelSemantics.x?.field;
        const valueField = yDiscrete ? channelSemantics.x?.field : channelSemantics.y?.field;
        if (!groupField || !valueField) return;

        const colorField = channelSemantics.color?.field;
        const facet = facetBinding(ctx);

        const extra: string[] = [];
        if (colorField) extra.push(colorField);
        for (const f of facet?.fields ?? []) extra.push(f);

        // Does the colour channel sub-divide each category band into side-by-side lanes
        // (dodge), or is it redundant/nested with the axis? An explicit
        // chartProperties.dodge wins; otherwise the shared band-dodge heuristic decides.
        // CanvasXpress draws only PRESENT (group, colour) combos, so its dodge is always
        // COMPACT — it cannot reserve empty lanes for a 'global' aligned grid, so 'global'
        // renders the same as 'local'. A dodging colour becomes a second grouping factor
        // (one box/violin per (group, colour)); colorBy still tints it.
        const dodgeProp = (chartProperties as any)?.dodge as string | undefined;
        let dodgeColor = false;
        if (colorField) {
            if (dodgeProp === 'none') dodgeColor = false;
            else if (dodgeProp === 'local' || dodgeProp === 'global') dodgeColor = true;
            else dodgeColor = planBandDodge(table, groupField, colorField).mode !== 'none';
        }

        // Grouping factors: the category, then a dodging colour (inner lanes), then the
        // facet fields. The engine computes a per-panel violin only when the segregated
        // factor is also a grouping factor.
        const groupingFactors = [groupField];
        if (dodgeColor && colorField) groupingFactors.push(colorField);
        for (const f of facet?.fields ?? []) {
            if (!groupingFactors.includes(f)) groupingFactors.push(f);
        }

        spec.graphType = graphType;
        spec.data = buildGroupedRaw(table, valueField, groupField, extra);

        spec.config = {
            ...spec.config,
            graphType,
            groupingFactors,
            graphOrientation: yDiscrete ? 'horizontal' : 'vertical',
            xAxis: [valueField],
            // 1D-plot titling: `smpTitle` is the category axis, `xAxisTitle` the value axis.
            smpTitle: groupField,
            xAxisTitle: valueField,
            showLegend: !!colorField,
            // The measure is the only variable (one row); the group axis comes from
            // groupingFactors and any colour from colorBy — no variable legend.
            showVariableLegend: false,
            // Colour/split the distributions by a second category.
            ...(colorField ? { colorBy: colorField } : {}),
            ...(graphType === 'Boxplot' && ctx.chartProperties?.showPoints ? { showBoxplotOriginalData: true } : {}),
        };

        if (facet) Object.assign(spec.config, facetConfig(facet, 'samples'));
    };
}

const distChannels = ['x', 'y', 'color', 'column', 'row'];

export const cxBoxplotDef: ChartTemplateDef = {
    chart: 'Boxplot',
    template: { graphType: 'Boxplot', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: distChannels,
    markCognitiveChannel: 'position',
    declareLayoutMode: () => ({ axisFlags: {} }),
    instantiate: buildDistInstantiate('Boxplot'),
    properties: [
        { key: 'showPoints', label: 'Points', type: 'binary', defaultValue: false } as ChartPropertyDef,
    ],
};

export const cxViolinDef: ChartTemplateDef = {
    chart: 'Violin Plot',
    template: { graphType: 'Violin', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: distChannels,
    markCognitiveChannel: 'position',
    declareLayoutMode: () => ({ axisFlags: {} }),
    instantiate: buildDistInstantiate('Violin'),
};

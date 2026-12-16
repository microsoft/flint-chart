// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { defaultBuildEncodings } from './utils';
import { makeCartesianPivot } from '../../core/pivot';
import {
    fieldsFromEncodingChannels,
    firstDiscreteEncodingField,
    legendMatchedHits,
    MUTED_HOVER_STROKE,
    targetFromHits,
} from '../../core/interaction-semantics';
import { annotationCandidates, presentAnnotationUpdate } from '../../interactive/presentation/annotation';


/** The measured axis of a strip with no category axis (dots along one ruler), or undefined. */
function loneStripAxis(cs: Record<string, { field?: string; type?: string } | undefined>): 'x' | 'y' | undefined {
    const measured = (channel: 'x' | 'y') => Boolean(cs[channel]?.field) && (cs[channel]?.type === 'quantitative' || cs[channel]?.type === 'temporal');
    if (measured('x') && !cs.y?.field) return 'x';
    if (measured('y') && !cs.x?.field) return 'y';
    return undefined;
}

/** The band a lone strip's dots spread across, in px: three times the jitter a category gets. */
function loneStripBand(chartProperties: Record<string, any> | undefined): number {
    return Math.max(40, 3 * (chartProperties?.stepWidth ?? 20));
}

export const stripPlotDef: ChartTemplateDef = {
    chart: "Strip Plot",
    template: {
        mark: { type: "circle", opacity: 0.7 },
        encoding: {},
    },
    channels: ["x", "y", "color", "size", "column", "row"],
    interactionSupport: {
        elements: true,
        region: ['cartesian'],
        navigation: {},
        reorder: {},
        legend: true,
        discreteAxis: true,
    },
    markCognitiveChannel: 'position',
    semanticInteractions: ({ resolvedEncodings }) => {
        const categoryField = firstDiscreteEncodingField(resolvedEncodings, ['x', 'y']);
        const seriesField = firstDiscreteEncodingField(resolvedEncodings, ['color']);
        const colorField = resolvedEncodings.color?.field;
        const sizeField = resolvedEncodings.size?.field;
        return {
            fields: fieldsFromEncodingChannels(resolvedEncodings, ['x', 'y', 'color', 'size']),
            categoryField,
            seriesField,
            legendFields: {
                ...(colorField ? { color: colorField } : {}),
                ...(sizeField ? { size: sizeField } : {}),
            },
            selectableMarks: ['circle'],
            renderHoverStyles: { symbol: { stroke: MUTED_HOVER_STROKE, strokeWidth: 2 } },
            resolve: (event, context) => {
                const legendField = event.legend?.field ?? seriesField;
                const hits = event.role === 'legend-item' && legendField
                    ? legendMatchedHits(event, context, legendField)
                    : event.hits;
                return targetFromHits(hits, context, { kind: 'mark', role: 'point' });
            },
            presentUpdate: presentAnnotationUpdate(() => annotationCandidates(
                'center', 'top', 'right', 'bottom', 'left',
            )),
        };
    },
    // A lone strip (one measured axis, no category) is one band of dots, not a plot the canvas's height.
    planPlot: (ctx) => {
        const along = loneStripAxis(ctx.channelSemantics);
        if (!along) return undefined;
        const band = loneStripBand(ctx.chartProperties);
        return along === 'x' ? { width: ctx.layout.subplotWidth, height: band } : { width: band, height: ctx.layout.subplotHeight };
    },
    declareLayoutMode: (cs, _table, chartProperties) => {
        // Jittered points sit on an offset within each category's band.
        const discrete = (type: string | undefined) => type === 'nominal' || type === 'ordinal';
        const catAxis = discrete(cs.x?.type) ? 'x' : discrete(cs.y?.type) ? 'y' : undefined;
        const jitters = (chartProperties?.stepWidth ?? 20) > 0;
        return {
            paramOverrides: { defaultBandSize: 50, minStep: 16 },
            ...(catAxis && jitters ? { bandAxes: { [catAxis]: { scale: 'band', nested: true } } } : {}),
        };
    },
    instantiate: (spec, ctx) => {
        defaultBuildEncodings(spec, ctx.resolvedEncodings);

        const table = ctx.table;
        const canvasSize = ctx.canvasSize;
        const config = ctx.chartProperties;

        const stepWidth = config?.stepWidth ?? 20;
        let pointSize = config?.pointSize ?? 0;
        let opacity = config?.opacity ?? 0;

        // Determine which axis is categorical
        const xType = spec.encoding?.x?.type;
        const yType = spec.encoding?.y?.type;

        const catAxis = (xType === 'nominal' || xType === 'ordinal') ? 'x'
            : (yType === 'nominal' || yType === 'ordinal') ? 'y'
            : null;

        // Count points in the largest categorical group
        let maxGroupCount = table?.length ?? 0;
        if (catAxis && spec.encoding?.[catAxis]?.field && table) {
            const catField = spec.encoding[catAxis].field;
            const groupCounts: Record<string, number> = {};
            for (const row of table) {
                const key = String(row[catField] ?? '');
                groupCounts[key] = (groupCounts[key] || 0) + 1;
            }
            maxGroupCount = Math.max(1, ...Object.values(groupCounts));
        }

        // Continuous axis length
        const contLen = catAxis === 'x'
            ? (canvasSize?.height || 400)
            : (canvasSize?.width || 400);

        const areaBudget = stepWidth * contLen;
        const targetCoverage = 0.35;

        // Auto-compute size
        if (pointSize === 0) {
            const idealSize = (targetCoverage * areaBudget) / maxGroupCount;
            pointSize = Math.max(5, Math.min(100, Math.round(idealSize)));
        }

        // Auto-compute opacity
        if (opacity === 0) {
            const density = (maxGroupCount * pointSize) / areaBudget;
            if (density < 0.2) {
                opacity = 0.8;
            } else if (density < 0.5) {
                opacity = 0.6;
            } else if (density < 1) {
                opacity = 0.4;
            } else {
                opacity = Math.max(0.1, 0.3 / density);
            }
            opacity = Math.round(opacity * 20) / 20;
        }

        // Apply mark properties
        if (typeof spec.mark === 'string') {
            spec.mark = { type: spec.mark };
        }
        spec.mark.size = pointSize;
        spec.mark.opacity = opacity;

        // Set step width and derive jitter
        const jitterWidth = stepWidth * 0.6;
        if (catAxis === 'x') {
            spec.width = { step: stepWidth };
        } else if (catAxis === 'y') {
            spec.height = { step: stepWidth };
        }

        // A lone strip jitters across its own band, the axis it does not measure: along the measured
        // axis an offset would move each dot off its value, and Vega-Lite drops one there anyway.
        const lone = catAxis ? undefined : loneStripAxis(ctx.channelSemantics);
        if (lone && jitterWidth > 0) {
            const band = loneStripBand(config);
            const spread = band * 0.7;
            if (!spec.transform) spec.transform = [];
            spec.transform.push({ calculate: `${-spread / 2} + random() * ${spread}`, as: '__jitter' });
            const across = lone === 'x' ? 'yOffset' : 'xOffset';
            spec.encoding[across] = { field: '__jitter', type: 'quantitative', axis: null, scale: { domain: [-band / 2, band / 2] } };
            if (lone === 'x') spec.height = band;
            else spec.width = band;
        } else if (jitterWidth > 0) {
            if (!spec.transform) spec.transform = [];
            spec.transform.push({
                calculate: `${-jitterWidth / 2} + random() * ${jitterWidth}`,
                as: "__jitter",
            });

            const offsetEnc = {
                field: "__jitter",
                type: "quantitative",
                axis: null,
                scale: { domain: [-stepWidth / 2, stepWidth / 2] },
            };

            if (catAxis === 'x') {
                spec.encoding.xOffset = offsetEnc;
            } else if (catAxis === 'y') {
                spec.encoding.yOffset = offsetEnc;
            }
        }
    },
    properties: [
        { key: "stepWidth", label: "Jitter", type: "continuous", min: 10, max: 100, step: 5, defaultValue: 20 },
        { key: "pointSize", label: "Size", type: "continuous", min: 0, max: 150, step: 5, defaultValue: 0 },
        { key: "opacity", label: "Opacity", type: "continuous", min: 0, max: 1, step: 0.1, defaultValue: 0 },
    ] as ChartPropertyDef[],
    // θ chart-type transition (Strip → Scatter) is declared centrally in
    // core/chart-transitions.ts; the strip plot has no local τ/σ/γ group.
    pivot: makeCartesianPivot({}),
};

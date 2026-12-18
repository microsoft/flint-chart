// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Line Chart template.
 *
 * Emits graphType 'Line' with a y-matrix: the ordered axis supplies `smps` (the
 * points along the line), the measure fills the matrix, and a bound `color`
 * channel produces one `vars` row per line.
 */

import { makeCartesianPivot } from '../../core/pivot';
import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { buildYMatrix, buildPanelMatrix, resolveMatrixReduce } from '../spec';
import {
    CX_PALETTE, encodingField, categoryOrder, facetBinding, facetConfig, zeroBaseline,
} from './channel-kind';

/** @private */
function isDiscrete(type?: string): boolean {
    return type === 'nominal' || type === 'ordinal';
}

/** CanvasXpress's default first series colour, for lines that share one hue. @private */
const FIRST_COLOR = CX_PALETTE[0];

/**
 * Line charts put the ordered/temporal field on x and the measure on y.
 * Falls back to treating x as the category axis when neither is clearly discrete.
 * @private
 */
function detectAxes(
    channelSemantics: Record<string, any>,
): { categoryAxis: 'x' | 'y'; valueAxis: 'x' | 'y' } {
    if (!isDiscrete(channelSemantics.x?.type)
        && channelSemantics.x?.type === 'quantitative'
        && isDiscrete(channelSemantics.y?.type)) {
        return { categoryAxis: 'y', valueAxis: 'x' };
    }
    return { categoryAxis: 'x', valueAxis: 'y' };
}

const toNum = (raw: unknown): number | null => {
    const n = raw == null || raw === '' ? null : Number(raw);
    return Number.isNaN(n as number) ? null : n;
};

/**
 * A CONTINUOUS colour channel (color is quantitative) has no discrete series to
 * pivot into `vars` (doing so makes one bogus flat line per distinct value). Keep
 * a single line and colour each POINT by the continuous value via `colorBy`, shown
 * as filled circles at every sample — the gradient-dotted line Vega-Lite draws.
 * @private
 */
function buildLineContinuousColor(
    table: any[],
    categoryField: string,
    valueField: string,
    colorField: string,
    isHorizontal: boolean,
): { data: any; config: Record<string, any> } {
    const smps = table.map((row) => String(row[categoryField]));
    const values = table.map((row) => toNum(row[valueField]));
    const colors = table.map((row) => toNum(row[colorField]));
    return {
        data: { y: { vars: [valueField], smps, data: [values] }, x: { [colorField]: colors } },
        config: {
            graphType: 'Line',
            graphOrientation: isHorizontal ? 'horizontal' : 'vertical',
            colorBy: colorField,
            smpTitle: categoryField,
            xAxisTitle: valueField,
            showLegend: true,
            showVariableLegend: false,
            // Circles at each point, coloured by the continuous value (like Vega-Lite).
            lineDecoration: 'dot',
            dataPointSize: 20,
        },
    };
}

/**
 * Shared Line instantiate. `extraConfig` lets a variant strip
 * the axis/legend chrome without duplicating the matrix-building logic.
 * @private
 */
function buildLineInstantiate(extraConfig?: Record<string, unknown>) {
    return (spec: any, ctx: any) => {
        const { channelSemantics, table, encodings } = ctx;
        const { categoryAxis, valueAxis } = detectAxes(channelSemantics);

        const categoryField = channelSemantics[categoryAxis]?.field;
        const valueField = channelSemantics[valueAxis]?.field;
        if (!categoryField || !valueField) return;

        const colorField = channelSemantics.color?.field;
        const encs = (encodings as any) || {};
        const valueReduce = resolveMatrixReduce(channelSemantics[valueAxis], encs[valueAxis]);
        const isHorizontal = categoryAxis === 'y';
        const categories = categoryOrder(ctx, categoryAxis);

        // A temporal axis gets a proportional time scale with calendar labels, a
        // quantitative one a value scale. Two points sit at the ends either way, so
        // they keep plain category labels rather than ticks that hold no data.
        const categoryType = channelSemantics[categoryAxis]?.type;
        const proportional = categories.length > 2;
        const scaleConfig = proportional && categoryType === 'temporal'
            ? { smpTimeScale: true, smpLabelTimeAuto: true, smpTextRotate: 90 }
            : proportional && categoryType === 'quantitative'
                ? { smpValueScale: true, smpTextRotate: 90 }
                : {};

        const lineConfig = {
            graphType: 'Line',
            graphOrientation: isHorizontal ? 'horizontal' : 'vertical',
            // 1D-plot titling: `smpTitle` is the category axis, `xAxisTitle` the value axis.
            smpTitle: categoryField,
            xAxisTitle: valueField,
            lineDecoration: ctx.chartProperties?.showPoints ? 'dot' : false,
            ...(ctx.chartProperties?.interpolate === 'monotone' ? { lineType: 'spline' } : {}),
            lineThickness: 2.5,
            ...zeroBaseline(ctx, valueAxis, 'setMinX'),
            ...scaleConfig,
        };

        // A continuous colour has no discrete series: one line, points coloured by value.
        if (colorField && channelSemantics.color?.type === 'quantitative') {
            const cont = buildLineContinuousColor(table, categoryField, valueField, colorField, isHorizontal);
            spec.graphType = 'Line';
            spec.data = cont.data;
            spec.config = { ...spec.config, ...lineConfig, connectNullData: true, ...cont.config, ...(extraConfig || {}) };
            return;
        }

        // `detail` splits the rows into lines without a colour legend.
        const detailField = channelSemantics.detail?.field ?? encodingField(encs.detail);
        const seriesField = colorField ?? detailField;
        const dashField = channelSemantics.strokeDash?.field ?? encodingField(encs.strokeDash);
        const facet = facetBinding(ctx);

        // Facet and dash values belong to a whole line, so each (series, panel, dash)
        // is one `vars` row carrying them as per-variable annotations.
        const lineFields = [...(facet?.fields ?? []), ...(dashField ? [dashField] : [])]
            .filter((f, i, a) => f !== seriesField && a.indexOf(f) === i);
        spec.graphType = 'Line';
        spec.data = lineFields.length
            ? buildPanelMatrix(table, categoryField, valueField, seriesField, lineFields, valueReduce, categories)
            : buildYMatrix(table, categoryField, valueField, seriesField, valueReduce, categories);

        const annotated = lineFields.length > 0;
        const oneHue = { colors: spec.data.y.vars.map(() => FIRST_COLOR) };
        spec.config = {
            ...spec.config,
            ...lineConfig,
            showLegend: !!colorField || !!dashField,
            // A dashed line ends where the next begins; elsewhere a gap is bridged.
            connectNullData: !dashField,
            ...(colorField ? (annotated ? { colorBy: colorField } : {}) : oneHue),
            ...(colorField ? {} : { showVariableLegend: false }),
            ...(dashField ? { patternBy: dashField, linePatterns: ['solid', 'dashed'] } : {}),
            ...(facet ? facetConfig(facet, 'variables') : {}),
            ...(extraConfig || {}),
        };
    };
}

const lineLayoutMode = (channelSemantics: Record<string, any>) => {
    const bandOnX = isDiscrete(channelSemantics.x?.type);
    return { axisFlags: bandOnX ? { x: { banded: true } } : {} };
};

function lineSeed() {
    return { graphType: 'Line', data: { y: { vars: [], smps: [], data: [] } }, config: {} };
}

export const cxLineChartDef: ChartTemplateDef = {
    chart: 'Line Chart',
    template: lineSeed(),
    channels: ['x', 'y', 'color', 'column', 'row', 'strokeDash', 'detail'],
    markCognitiveChannel: 'position',
    declareLayoutMode: lineLayoutMode,
    instantiate: buildLineInstantiate(),
    properties: [
        { key: 'showValueLabels', label: 'Values', type: 'binary', defaultValue: false },
        {
            key: 'interpolate', label: 'Curve', type: 'discrete', options: [
                { value: undefined, label: 'Default (linear)' },
                { value: 'linear', label: 'Linear' },
                { value: 'monotone', label: 'Monotone (smooth)' },
            ],
        } as ChartPropertyDef,
        { key: 'showPoints', label: 'Points', type: 'binary', defaultValue: false } as ChartPropertyDef,
    ],
    pivot: makeCartesianPivot({
        permute: [['y', 'color']],
        shift: ['color', 'group', 'column', 'row'],
    }),
};

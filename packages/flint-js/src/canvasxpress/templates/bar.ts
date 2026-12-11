// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Bar Chart template.
 *
 * Emits a y-matrix: categories are `smps`, a bound `color`/`group` channel makes
 * one `vars` row per series, a bare measure makes a single row. The engine draws
 * several `vars` side by side under graphType 'Bar' and stacked under 'Stacked'.
 */

import { ChartTemplateDef } from '../../core/types';
import { crowdedCalendarLabels } from '../../core/calendar-labels';
import { makeCartesianPivot } from '../../core/pivot';
import { makeSortAction } from '../../core/encoding-actions';
import { buildYMatrix, buildPanelMatrix, resolveMatrixReduce } from '../spec';
import {
    encodingField, categoryOrder, extractCategories, facetBinding, facetConfig, zeroBaseline, CX_PALETTE,
} from './channel-kind';

/**
 * Build bars for a CONTINUOUS colour channel. A continuous colour has no
 * discrete series to pivot into `vars` (doing so makes one bogus series per
 * distinct value). Instead keep every row as its own bar, labelled by the
 * category (CanvasXpress clusters adjacent same-named bars under one category
 * tick) and coloured by the continuous value via `colorBy` — the gradient bar
 * group Vega-Lite draws. Verified against the engine.
 *
 * @param table         Data rows.
 * @param categoryField The category field → repeated sample labels (bar clusters).
 * @param valueField    The measure field → bar height.
 * @param colorField    The continuous colour field → per-bar gradient colour.
 * @param isHorizontal  True when the category axis is y.
 * @returns A spec patch: long-form data + colour config.
 * @private
 */
function buildBarContinuousColor(
    table: any[],
    categoryField: string,
    valueField: string,
    colorField: string,
    isHorizontal: boolean,
): { data: any; config: Record<string, any> } {
    const toNum = (raw: any) => {
        const n = raw == null || raw === '' ? null : Number(raw);
        return Number.isNaN(n as number) ? null : n;
    };
    const smps = table.map((row) => String(row[categoryField]));
    const values = table.map((row) => toNum(row[valueField]));
    const colors = table.map((row) => toNum(row[colorField]));
    return {
        data: { y: { vars: [valueField], smps, data: [values] }, x: { [colorField]: colors } },
        config: {
            graphType: 'Bar',
            graphOrientation: isHorizontal ? 'horizontal' : 'vertical',
            xAxis: [valueField],
            colorBy: colorField,
            smpTitle: categoryField,
            xAxisTitle: valueField,
            showLegend: true,
            // The single measure is the only variable; its name needs no legend
            // (the colour gradient legend stays).
            showVariableLegend: false,
        },
    };
}

/**
 * Pick the banded (category) axis and the measure axis from the resolved
 * channel semantics. Bars are vertical when x is the banded axis, horizontal
 * when y is — mirroring the ECharts backend's detectAxes.
 *
 * A TEMPORAL axis bands like a categorical one here (a time-series bar puts the
 * dates on the band axis and the measure on the value axis), so for Q×T the
 * dates become the category and the quantity the bar height — not the reverse,
 * which plots an unparseable date as the value and renders blank.
 * @private
 */
function detectAxes(
    channelSemantics: Record<string, any>,
): { categoryAxis: 'x' | 'y'; valueAxis: 'x' | 'y' } {
    // Horizontal bar: the measure is on x, the band (category/time) on y.
    if (!isBandAxis(channelSemantics.x?.type) && isBandAxis(channelSemantics.y?.type)) {
        return { categoryAxis: 'y', valueAxis: 'x' };
    }
    return { categoryAxis: 'x', valueAxis: 'y' };
}

/** A bar's band axis is categorical OR temporal (both label discrete bars). @private */
function isBandAxis(type?: string): boolean {
    return isDiscrete(type) || type === 'temporal';
}

/** @private */
function isDiscrete(type?: string): boolean {
    return type === 'nominal' || type === 'ordinal';
}

// CanvasXpress's default first series colour (config `colors[0]`). A bare count
// grid carries no colour scale, so every defined cell is painted this one colour.
const FIRST_COLOR = CX_PALETTE[0];

/**
 * Index permutation that puts series `vars` in rank order, or undefined when the
 * order can't be determined. Numeric ranks sort ascending by value; string ranks
 * follow the declared ordinal order — the channel's explicit sort values or the
 * semantic annotation's `sortOrder` (e.g. Low < Medium < High < Critical).
 * @private
 */
function rankOrder(vars: any[], annotation: any, channelSemantic: any): number[] | undefined {
    const indices = vars.map((_, i) => i);
    const allNumeric = vars.every((v) => v !== '' && v != null && !Number.isNaN(Number(v)));
    if (allNumeric) {
        return indices.sort((a, b) => Number(vars[a]) - Number(vars[b]));
    }
    const declared: string[] | undefined =
        (channelSemantic?.sort?.kind === 'values' && Array.isArray(channelSemantic.sort.values)
            ? channelSemantic.sort.values
            : undefined)
        ?? (annotation && typeof annotation === 'object' && Array.isArray(annotation.sortOrder)
            ? annotation.sortOrder
            : undefined);
    if (declared && declared.length) {
        const rankOf = new Map(declared.map((v, i) => [String(v), i]));
        const LAST = Number.MAX_SAFE_INTEGER;
        return indices.sort((a, b) =>
            (rankOf.get(String(vars[a])) ?? LAST) - (rankOf.get(String(vars[b])) ?? LAST));
    }
    return undefined;
}

/**
 * Put the series of an ordered colour column in rank order: reorders the y-matrix
 * vars (and their data rows) in place, so a sequential ramp runs low→high.
 * @private
 */
function orderSeriesByRank(spec: any, annotation: any, channelSemantic: any): void {
    const y = spec?.data?.y;
    const vars: any[] = y?.vars;
    if (Array.isArray(vars) && vars.length > 1) {
        const order = rankOrder(vars, annotation, channelSemantic);
        if (order) {
            y.vars = order.map((i) => vars[i]);
            y.data = order.map((i) => y.data[i]);
        }
    }
}

/**
 * Build a Heatmap for a bar whose BOTH axes are categorical (or temporal). A bar
 * needs one quantitative axis; with two band axes the natural view is a tiled
 * heatmap, styled like the gallery examples (separated tiles, blue→white→red
 * spectrum). CanvasXpress Heatmap draws y.vars on the X-axis and y.smps on the
 * Y-axis, so x→vars and y→smps matches Vega-Lite.
 *
 * The cell value and colour mode follow the bound colour "column":
 *   • no colour       → per-cell COUNT, continuous gradient (heatmap-23).
 *   • continuous colour→ per-cell mean of the measure, continuous (heatmap-23).
 *   • categorical colour→ the category per cell, discrete binned tiles (heatmap-22).
 * @private
 */
function buildCountHeatmap(
    table: any[],
    xField: string,
    yField: string,
    colorField?: string,
    colorIsCategorical?: boolean,
    xIsTemporal?: boolean,
    yIsTemporal?: boolean,
): { data: any; config: Record<string, any> } {
    const xCats = extractCategories(table, xField);
    const yCats = extractCategories(table, yField);
    const cellKey = (row: any) => String(row[xField]) + '\u0000' + String(row[yField]);
    const categorical = !!(colorField && colorIsCategorical);
    const cell = new Map<string, number | string>();
    let missing: number | null = 0;

    if (colorField && colorIsCategorical) {
        // Categorical colour: put the raw category STRING in each cell. CanvasXpress
        // natively detects an all-string Heatmap matrix and draws it as discrete
        // categories (one qualitative colour per level + a named legend) — the
        // three real colours Vega-Lite shows, not a numeric spectrum.
        for (const row of table) cell.set(cellKey(row), String(row[colorField]));
        missing = null;
    } else if (colorField) {
        // Continuous colour: mean of the measure per cell.
        const sum = new Map<string, number>();
        const n = new Map<string, number>();
        for (const row of table) {
            const v = Number(row[colorField]);
            if (Number.isNaN(v)) continue;
            const k = cellKey(row);
            sum.set(k, (sum.get(k) || 0) + v);
            n.set(k, (n.get(k) || 0) + 1);
        }
        for (const k of sum.keys()) cell.set(k, sum.get(k)! / n.get(k)!);
        missing = null;
    } else {
        // No colour: per-cell count. Unobserved cells are undefined (not a real
        // zero) so they stay blank rather than taking the low end of the scale.
        for (const row of table) {
            const k = cellKey(row);
            cell.set(k, (Number(cell.get(k)) || 0) + 1);
        }
        missing = null;
    }

    const data = xCats.map((xv) => yCats.map((yv) => cell.get(xv + '\u0000' + yv) ?? missing));

    // A TEMPORAL heatmap axis gets the same hierarchical date labelling the bars use
    // (year at first occurrence, short month otherwise), thinned so a dozen show and
    // drawn FLAT. vars = the x field → columns (the engine's inverted convention makes
    // flat = varTextRotate 90); smps = the y field → rows, already flat.
    // Detect dates from the axis VALUES (what the engine relabels), not only the channel
    // semantic type: flint can type the same Date field as discrete on the y channel, so
    // the semantic flag alone misses N×T. ISO-ish date strings are the signal.
    const looksDate = (vals: string[]): boolean =>
        vals.length > 1 && vals.every((v) => /^\d{4}[-/]\d{1,2}([-/]\d{1,2})?/.test(String(v)));
    const varsAreDates = xIsTemporal || looksDate(xCats as string[]);
    const smpsAreDates = yIsTemporal || looksDate(yCats as string[]);
    const dateAxisConfig: Record<string, unknown> = {
        ...(varsAreDates
            ? {
                varLabelDateAuto: true,
                varLabelInterval: Math.max(1, Math.ceil(xCats.length / 12)),
                varTextRotate: 90,
                varTextRotateAuto: false,
            }
            : {}),
        ...(smpsAreDates
            ? {
                smpLabelDateAuto: true,
                smpLabelInterval: Math.max(1, Math.ceil(yCats.length / 12)),
            }
            : {}),
    };

    return {
        data: { y: { vars: xCats, smps: yCats, data } },
        config: {
            graphType: 'Heatmap',
            showLegend: true,
            ...dateAxisConfig,
            // Tiled look of the gallery heatmap examples.
            heatmapCellSpace: 8,
            heatmapCellBox: false,
            ...(categorical
                // Categorical colour column: the matrix holds strings, so the engine
                // auto-detects a categorical heatmap — discrete qualitative colours
                // with a named legend (heatmap-22-style). Undefined cells stay white.
                ? {
                    missingDataColor: 'rgb(255,255,255)',
                }
                : colorField
                    // Continuous colour: the cells carry the colour scale and its indicator.
                    ? { showHeatmapIndicator: true }
                    // Bare count: no colour scale. Defined cells are the single first
                    // colour; undefined cells stay white (the graph background). No
                    // colour indicator, since there is nothing to key.
                    : {
                        colorSpectrum: [FIRST_COLOR, FIRST_COLOR],
                        showHeatmapIndicator: false,
                        missingDataColor: 'rgb(255,255,255)',
                    }),
        },
    };
}

/**
 * Shared bar instantiate. `mode` selects the multi-series rendering:
 *   • 'Bar'     → grouped (side-by-side).
 *   • 'Stacked' → stacked.
 *   • 'auto'    → the plain Bar Chart: stacked when a colour/group channel
 *                 produces multiple series (matching Vega-Lite's default for a
 *                 coloured bar), plain 'Bar' for a single series.
 * @private
 */
function buildBarInstantiate(mode: 'Bar' | 'Stacked' | 'auto') {
    return (spec: any, ctx: any) => {
        const { channelSemantics, table, encodings } = ctx;

        // No quantitative axis (both are band axes — categorical or temporal) →
        // there is no measure for bar height; render a per-cell count Heatmap
        // instead (what a "grid" of two band axes means), matching the Vega-Lite
        // rect/heatmap. Covers N×N, N×T, T×N and T×T.
        const xField0 = channelSemantics.x?.field;
        const yField0 = channelSemantics.y?.field;
        if (xField0 && yField0
            && isBandAxis(channelSemantics.x?.type) && isBandAxis(channelSemantics.y?.type)) {
            // The bound colour "column" picks the heatmap colour mode (discrete
            // tiles for a categorical colour, continuous gradient otherwise).
            const gridColorField = channelSemantics.color?.field ?? encodingField((encodings as any)?.color);
            const gridColorType = channelSemantics.color?.type;
            const gridColorCategorical = gridColorType === 'nominal' || gridColorType === 'ordinal';
            const grid = buildCountHeatmap(
                table, xField0, yField0, gridColorField, gridColorCategorical,
                channelSemantics.x?.type === 'temporal', channelSemantics.y?.type === 'temporal',
            );
            spec.graphType = 'Heatmap';
            spec.data = grid.data;
            spec.config = { ...spec.config, ...grid.config };
            return;
        }

        const { categoryAxis, valueAxis } = detectAxes(channelSemantics);

        const categoryField = channelSemantics[categoryAxis]?.field;
        const valueField = channelSemantics[valueAxis]?.field;
        if (!categoryField || !valueField) return;
        // How duplicate (series, category) cells combine: additive measures sum,
        // intensive ones (rates/ratios) average. See resolveMatrixReduce.
        const valueReduce = resolveMatrixReduce(channelSemantics[valueAxis], (encodings as any)?.[valueAxis]);

        // Dates along x: the calendar's names where the dates as written would not stand flat in
        // their bands and the calendar's do; otherwise the layout's band-label fit applies.
        let scaleConfig: Record<string, unknown> = {};
        const categorySemantics = channelSemantics[categoryAxis];
        if (categoryAxis === 'x' && (categorySemantics?.type === 'temporal' || categorySemantics?.temporalFormat)) {
            const names = [...new Set<string>(table.map((row: any) => String(row[categoryField])))];
            if (crowdedCalendarLabels(names, ctx.layout.xStep, ctx.layout.xLabel.fontSize ?? 12)) {
                scaleConfig = { smpLabelDateAuto: true, smpTextRotate: 90, smpTextRotateAuto: false };
            }
        }

        // The multi-series split. Bar/Stacked bind it to the `color` channel;
        // Grouped Bar binds it to `group` (see bar-tests barMatrixToTestCase). Read
        // both so the series isn't dropped (which collapses to a single bar).
        const encs = (encodings as any) || {};
        const seriesField = channelSemantics.color?.field
            ?? channelSemantics.group?.field
            ?? encodingField(encs.group);

        const seriesType = channelSemantics.color?.field
            ? channelSemantics.color?.type
            : channelSemantics.group?.type;
        const seriesIsContinuous = seriesType === 'quantitative' || seriesType === 'temporal';

        // 'auto' (plain Bar Chart) stacks the series when there is one, like Vega-Lite.
        const graphType: 'Bar' | 'Stacked' = mode === 'auto'
            ? (seriesField ? 'Stacked' : 'Bar')
            : mode;

        // A CONTINUOUS colour on a GROUPED/plain bar has no discrete series to
        // pivot — render gradient-coloured clustered bars (colorBy). But when the
        // chart is STACKED, Vega-Lite stacks the rows into one gradient segment per
        // value, so keep the pivot-into-series path below (and colour the resulting
        // numeric series sequentially, further down).
        if (seriesField && seriesIsContinuous && graphType !== 'Stacked') {
            const cont = buildBarContinuousColor(
                table, categoryField, valueField, seriesField, categoryAxis === 'y',
            );
            spec.graphType = 'Bar';
            spec.data = cont.data;
            spec.config = { ...spec.config, ...cont.config, ...scaleConfig };
            return;
        }

        const isHorizontal = categoryAxis === 'y';
        const categories = categoryOrder(ctx, categoryAxis);
        const facet = facetBinding(ctx);

        spec.graphType = graphType;
        spec.data = facet
            ? buildPanelMatrix(table, categoryField, valueField, seriesField, facet.fields, valueReduce, categories)
            : buildYMatrix(table, categoryField, valueField, seriesField, valueReduce, categories);
        // The engine drops a whole stack whose first segment is absent, so an absent segment is zero height.
        if (graphType === 'Stacked') {
            spec.data.y.data = spec.data.y.data.map((row: (number | null)[]) => row.map((cell) => cell ?? 0));
        }

        spec.config = {
            ...spec.config,
            graphType,
            graphOrientation: isHorizontal ? 'horizontal' : 'vertical',
            // 1D-plot titling: `smpTitle` is the category axis, `xAxisTitle` the value axis.
            smpTitle: categoryField,
            xAxisTitle: valueField,
            showLegend: !!seriesField,
            ...(seriesField ? {} : { showVariableLegend: false }),
            ...zeroBaseline(ctx, valueAxis, 'setMinX'),
            ...scaleConfig,
        };

        if (facet) {
            // One `vars` row per panel (and series): colour by the series, or one hue for all.
            Object.assign(spec.config, facetConfig(facet, 'variables'), seriesField
                ? { colorBy: seriesField }
                : { colors: spec.data.y.vars.map(() => FIRST_COLOR) });
            return;
        }

        // A Rank series, or a continuous colour pivoted into stacked series, is ordered.
        if (seriesField) {
            const ann = (ctx.semanticTypes as any)?.[seriesField];
            const semType = typeof ann === 'string' ? ann : ann?.semanticType;
            if (semType === 'Rank' || (graphType === 'Stacked' && seriesIsContinuous)) {
                const seriesChannel = channelSemantics.color?.field
                    ? channelSemantics.color
                    : channelSemantics.group;
                orderSeriesByRank(spec, ann, seriesChannel);
            }
        }
    };
}

/** Bars want a banded category axis; default to x unless y is the band (categorical/temporal) one. */
const barLayoutMode = (channelSemantics: Record<string, any>) => {
    const bandOnY = !isBandAxis(channelSemantics.x?.type) && isBandAxis(channelSemantics.y?.type);
    return { axisFlags: bandOnY ? { y: { banded: true } } : { x: { banded: true } } };
};

export const cxBarChartDef: ChartTemplateDef = {
    chart: 'Bar Chart',
    template: { graphType: 'Bar', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'color', 'column', 'row'],
    markCognitiveChannel: 'length',
    declareLayoutMode: barLayoutMode,
    // Plain Bar Chart: stacks when a colour channel yields multiple series
    // (Vega-Lite's default), otherwise a single-series bar.
    instantiate: buildBarInstantiate('auto'),
    properties: [{ key: 'showValueLabels', label: 'Values', type: 'binary', defaultValue: false }],    encodingActions: [makeSortAction()],
    pivot: makeCartesianPivot({
        transpose: [['x', 'y']],
        permute: [['x', 'y', 'color']],
        shift: ['color', 'column', 'row'],
    }),
};

export const cxStackedBarChartDef: ChartTemplateDef = {
    chart: 'Stacked Bar Chart',
    template: { graphType: 'Stacked', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'color', 'column', 'row'],
    markCognitiveChannel: 'length',
    declareLayoutMode: barLayoutMode,
    instantiate: buildBarInstantiate('Stacked'),
    properties: [{ key: 'showValueLabels', label: 'Values', type: 'binary', defaultValue: false }],    encodingActions: [makeSortAction()],
    pivot: makeCartesianPivot({
        transpose: [['x', 'y']],
        permute: [['x', 'y', 'color']],
        shift: ['color', 'group', 'column', 'row'],
    }),
};

export const cxGroupedBarChartDef: ChartTemplateDef = {
    chart: 'Grouped Bar Chart',
    template: { graphType: 'Bar', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'group', 'color', 'column', 'row'],
    markCognitiveChannel: 'length',
    declareLayoutMode: barLayoutMode,
    instantiate: buildBarInstantiate('Bar'),
    properties: [{ key: 'showValueLabels', label: 'Values', type: 'binary', defaultValue: false }],    encodingActions: [makeSortAction()],
    pivot: makeCartesianPivot({
        transpose: [['x', 'y']],
        permute: [['x', 'y', 'color']],
        shift: ['color', 'group', 'column', 'row'],
    }),
};

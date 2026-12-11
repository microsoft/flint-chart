// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Scatter template (graphType 'Scatter2D').
 *
 * Scatter does NOT use the Bar/Line/Area y-matrix. CanvasXpress models a 2-D
 * scatter as:
 *   data.y.vars  — one id per point (one per data row)
 *   data.y.smps  — the two axis variables, [xField, yField]
 *   data.y.data  — one [x, y] pair per point (vars × smps matrix)
 *   data.z       — per-point (per-var) annotations: the color / size / shape
 *                  factors, each an array aligned to vars
 *   config       — xAxis/yAxis name the plotted variables; colorBy/sizeBy/
 *                  shapeBy name the z annotations driving those channels.
 *
 * This is why scatter gets its own data builder rather than buildYMatrix.
 */

import { makeCartesianPivot } from '../../core/pivot';
import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { CanvasXpressMatrixData } from '../spec';
import {
    isCategorical, channelKind, extractCategories, facetBinding, facetConfig, zeroBaseline,
    type FacetBinding,
} from './channel-kind';

/**
 * Scatter data: the y-matrix of [x,y] points plus the `z` legend annotations and
 * optional `data2`/`x` the grid and Dotplot builders use. The matrix data block
 * already models all of these, so scatter builds that shape directly.
 */
type ScatterData = CanvasXpressMatrixData;

/**
 * Build the native CanvasXpress grid (Heatmap) form for a categorical×categorical
 * scatter: a size-driven bubble grid, or a colour-filled grid.
 *
 * A numeric Scatter2D can't place two categorical axes (CanvasXpress date-parses
 * the category strings and draws nothing). The engine's native equivalent is a
 * Heatmap. With a `size` channel the cells become sized bubbles (sizeBy a
 * parallel matrix); with only a `color` channel the cells are filled by the
 * colour value; with neither, the per-cell count drives bubble size.
 *
 * CanvasXpress Heatmap draws y.vars on the X-axis and y.smps on the Y-axis, so
 * the x field becomes vars and the y field becomes smps to match Vega-Lite.
 *
 * @param table      Data rows (one per point).
 * @param xField     Categorical x-channel field → matrix vars (the X axis).
 * @param yField     Categorical y-channel field → matrix smps (the Y axis).
 * @param sizeField  Quantitative field driving bubble size, if any.
 * @param colorField Quantitative field driving cell colour when there is no size, if any.
 * @returns A spec patch: graphType 'Heatmap', the pivoted data, and the channel config.
 * @private
 */
function buildCategoricalGrid(
    table: any[],
    xField: string,
    yField: string,
    sizeField: string | undefined,
    colorField: string | undefined,
    sizeIsNumeric: boolean,
    colorIsNumeric: boolean,
    facet?: FacetBinding,
): { data: ScatterData; config: Record<string, any> } {
    const xCats = extractCategories(table, xField);
    // Size wins the cell value (bubble grid); otherwise colour fills the cell.
    const valueField = sizeField || colorField;
    const sized = !!sizeField || !valueField; // bubbles for size or bare count
    // A categorical colour with no size: each cell holds its category, which the
    // engine draws as discrete colours with a named legend.
    const categoryCells = !sized && !colorIsNumeric;

    // Samples are the y categories, or — when faceting — the distinct (yCat, facet)
    // pairs so each facet becomes its own panel of the grid (segregateSamplesBy).
    // Keying the grid only on (x, y) merged rows from different facets into one grid.
    const sampleKeys: string[] = [];        // the key used to look cells up
    const smps: string[] = [];              // display label = the y category
    const facetFields = facet?.fields ?? [];
    const facetAnno: Record<string, string[]> = {};
    for (const f of facetFields) facetAnno[f] = [];
    const panelOf = (row: any) => facetFields.map((f) => String(row[f])).join('\u0000');
    const seenSample = new Set<string>();
    for (const row of table) {
        const yv = String(row[yField]);
        const key = yv + '\u0000' + panelOf(row);
        if (!seenSample.has(key)) {
            seenSample.add(key);
            sampleKeys.push(key);
            smps.push(yv);
            for (const f of facetFields) facetAnno[f].push(String(row[f]));
        }
    }

    const cells = new Map<string, number | string>();
    for (const row of table) {
        const key = String(row[xField]) + '\u0000' + String(row[yField]) + '\u0000' + panelOf(row);
        if (categoryCells) {
            cells.set(key, String(row[valueField as string]));
            continue;
        }
        const raw = valueField ? Number(row[valueField]) : 1;
        if (Number.isNaN(raw)) continue;
        cells.set(key, (Number(cells.get(key)) || 0) + raw);
    }
    // y.data is [var][smp] = [xCat][(yCat, panel)]; a cell with no rows stays empty.
    const matrix = xCats.map((xv) => sampleKeys.map((sk) => cells.get(xv + '\u0000' + sk) ?? null));

    const data: any = { y: { vars: xCats, smps, data: matrix } };
    if (facet) data.x = facetAnno;
    // This grid is a categorical×categorical SCATTER rendered through Heatmap, so
    // draw the cells as circles (a dot grid), not filled square tiles: oval cell
    // shape and no cell box. The size case is already circular (sizeBy bubbles);
    // this makes the colour and bare-count cases match.
    const config: Record<string, any> = {
        graphType: 'Heatmap',
        showLegend: true,
        shapeByShape: 'oval',
        heatmapCellBox: false,
    };
    if (facet) Object.assign(config, facetConfig(facet, 'samples'));
    if (categoryCells) config.missingDataColor = 'rgb(255,255,255)';
    if (sized) {
        // `data2` is the parallel matrix `sizeByData` reads; an empty cell sizes to nothing.
        data.y.data2 = matrix.map((row) => row.map((v) => v ?? 0));
        config.sizeBy = sizeField || 'Count';
        config.sizeByData = 'data2';
        // A numeric sizeBy legend reads best as nested concentric rings; a
        // categorical size field keeps the flat legend. (The bare-count case has
        // no size field and is numeric by construction.)
        config.sizeLegendNested = sizeField ? sizeIsNumeric : true;
    }
    // When size is the ONLY encoding (no colour channel), size alone should carry
    // the meaning: draw uniform-coloured circles and drop the colour indicator,
    // rather than double-encoding the same value as both size and fill.
    if (sized) {
        config.colorSpectrum = ['rgb(49,130,189)', 'rgb(49,130,189)'];
        config.showHeatmapIndicator = false;
        config.missingDataColor = 'rgb(255,255,255)';
    } else if (colorField && colorIsNumeric) {
        config.showHeatmapIndicator = true;
    }
    return { data: data as ScatterData, config };
}

/**
 * Build the native CanvasXpress Dotplot (strip plot) for a scatter with exactly
 * one categorical axis and one continuous axis.
 *
 * A numeric Scatter2D mis-renders a categorical axis (date-parsed → blank). The
 * engine's native equivalent is a Dotplot: a single value variable whose points
 * are grouped into bands by the categorical field (`groupingFactors`). The
 * category lands on the position axis, the value on the other — the same strip
 * Vega-Lite draws. `graphOrientation` flips it so the categorical axis matches
 * the channel it was bound to (x vs y).
 *
 * @param table      Data rows (one per point).
 * @param catField   The categorical channel's field (the grouping / category axis).
 * @param valField   The continuous channel's field (the value axis).
 * @param catOnY     True when the categorical field was the y channel (horizontal strip).
 * @param colorField Optional colour channel field.
 * @param sizeField  Optional size channel field.
 * @param idField    Optional point-id field; defaults to a positional id.
 * @returns A spec patch: graphType 'Dotplot', the data, and the channel config.
 * @private
 */
function buildDotplotStrip(
    table: any[],
    catField: string,
    valField: string,
    catOnY: boolean,
    colorField: string | undefined,
    sizeField: string | undefined,
    idField: string | undefined,
    sizeIsNumeric: boolean,
    colorIsNumeric: boolean,
    facet?: FacetBinding,
): { data: ScatterData; config: Record<string, any> } {
    const toNum = (raw: any) => {
        const n = raw == null || raw === '' ? null : Number(raw);
        return Number.isNaN(n as number) ? null : n;
    };
    const smps = table.map((row, i) => (idField != null ? String(row[idField]) : 'p' + i));
    const values = table.map((row) => toNum(row[valField]));

    // Sample annotations: the category (for groupingFactors) plus any colour/size.
    const x: Record<string, any[]> = { [catField]: table.map((row) => String(row[catField])) };
    if (colorField && colorField !== catField) x[colorField] = table.map((row) => row[colorField]);
    if (sizeField && sizeField !== catField) x[sizeField] = table.map((row) => toNum(row[sizeField]));
    for (const f of facet?.fields ?? []) {
        if (!x[f]) x[f] = table.map((row) => String(row[f]));
    }

    const config: Record<string, any> = {
        graphType: 'Dotplot',
        groupingFactors: [catField],
        xAxis: [valField],
        // CanvasXpress shows per-group mean/CI error bars by default; a strip plot
        // reads as raw points, so suppress them.
        showErrorBars: false,
    };
    // Default Dotplot puts the grouping on the X-axis (value on Y); when the
    // category was the y channel, flip to a horizontal strip.
    if (catOnY) config.graphOrientation = 'horizontal';
    if (facet) Object.assign(config, facetConfig(facet, 'samples'));
    if (colorField) {
        config.colorBy = colorField;
    }
    if (sizeField) {
        config.sizeBy = sizeField;
        // Nested concentric legend only for a numeric size scale.
        config.sizeLegendNested = sizeIsNumeric;
    }

    const data: any = { y: { vars: [valField], smps, data: [values] }, x };
    return { data: data as ScatterData, config };
}

/**
 * Build CanvasXpress Scatter2D data from tabular rows.
 *
 * @param table      Post-overflow data rows (ctx.table).
 * @param xField     Field plotted on the x axis (quantitative).
 * @param yField     Field plotted on the y axis (quantitative).
 * @param annotations Map of z-annotation name → source field, for color/size/shape.
 * @param idField    Optional field to use as the point id; defaults to the row index.
 * @param xIsTemporal True when the x axis is a date axis (coordinates parsed to epoch ms).
 * @param yIsTemporal True when the y axis is a date axis (coordinates parsed to epoch ms).
 * @returns ScatterData with y.vars (point ids), y.smps ([xField,yField]), y.data ([x,y] rows), and z annotations.
 * @private
 */
function buildScatterData(
    table: any[],
    xField: string,
    yField: string,
    annotations: Record<string, string>,
    idField?: string,
    xIsTemporal?: boolean,
    yIsTemporal?: boolean,
): ScatterData {
    const vars: string[] = [];
    const data: (number | null)[][] = [];
    const z: Record<string, (string | number)[]> = {};
    for (const name of Object.keys(annotations)) z[name] = [];

    // A temporal axis arrives as normalized date strings (convertTemporalData), which
    // Number() turns to NaN; parse those to epoch ms so the points plot and the engine
    // prints date ticks (xAxisTime/yAxisTime), mirroring the streamgraph builder. A
    // numeric axis keeps its real numbers.
    const makeCoord = (isTemporal?: boolean) => (raw: any): number | null => {
        if (raw == null || raw === '') return null;
        if (isTemporal && typeof raw !== 'number') {
            const t = Date.parse(String(raw));
            return Number.isNaN(t) ? null : t;
        }
        const n = Number(raw);
        return Number.isNaN(n) ? null : n;
    };
    const xCoord = makeCoord(xIsTemporal);
    const yCoord = makeCoord(yIsTemporal);

    for (let i = 0; i < table.length; i++) {
        const row = table[i];
        vars.push(idField != null ? String(row[idField]) : String(i + 1));

        data.push([xCoord(row[xField]), yCoord(row[yField])]);

        for (const [name, field] of Object.entries(annotations)) {
            z[name].push(row[field]);
        }
    }

    const out: ScatterData = { y: { vars, smps: [xField, yField], data } };
    if (Object.keys(z).length > 0) out.z = z;
    return out;
}

export const cxScatterPlotDef: ChartTemplateDef = {
    chart: 'Scatter Plot',
    template: { graphType: 'Scatter2D', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    // Scatter supports the legend channels CanvasXpress maps via colorBy/sizeBy/shapeBy.
    channels: ['x', 'y', 'color', 'size', 'shape', 'column', 'row'],
    markCognitiveChannel: 'position',

    // Both axes are continuous — no banded axis for a scatter.
    declareLayoutMode: () => ({ axisFlags: {} }),

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;

        const xField = channelSemantics.x?.field;
        const yField = channelSemantics.y?.field;
        if (!xField || !yField) return;

        const sizeFieldEarly = channelSemantics.size?.field;
        // A nested (concentric-ring) size legend only reads correctly for a
        // numeric size scale; a categorical size field should use the flat legend.
        const sizeIsNumeric = channelSemantics.size?.type === 'quantitative';
        const colorFieldEarly = channelSemantics.color?.field;

        const facet = facetBinding(ctx);
        const colorIsNumeric = channelSemantics.color?.type === 'quantitative';

        // A category axis has no place on a numeric Scatter2D. Two categories make a
        // grid; so do a category and a date, whose dates band like categories. A
        // category against a number is a strip of points.
        const xCat = isCategorical(ctx, 'x');
        const yCat = isCategorical(ctx, 'y');
        const xBand = xCat || (yCat && channelKind(ctx, 'x') === 'temporal');
        const yBand = yCat || (xCat && channelKind(ctx, 'y') === 'temporal');
        if (xBand && yBand) {
            const grid = buildCategoricalGrid(
                table, xField, yField, sizeFieldEarly, colorFieldEarly, sizeIsNumeric, colorIsNumeric, facet,
            );
            spec.graphType = 'Heatmap';
            spec.data = grid.data;
            spec.config = { ...spec.config, ...grid.config };
            return;
        }

        if (xCat !== yCat) {
            const catField = xCat ? xField : yField;
            const valField = xCat ? yField : xField;
            const strip = buildDotplotStrip(
                table, catField, valField, /* catOnY */ yCat,
                colorFieldEarly, sizeFieldEarly, channelSemantics.id?.field, sizeIsNumeric, colorIsNumeric, facet,
            );
            spec.graphType = 'Dotplot';
            spec.data = strip.data;
            spec.config = { ...spec.config, ...strip.config, ...zeroBaseline(ctx, xCat ? 'y' : 'x', 'setMinX') };
            return;
        }

        // Collect the legend channels that are actually bound, as z annotations.
        const annotations: Record<string, string> = {};
        const colorField = channelSemantics.color?.field;
        const sizeField = channelSemantics.size?.field;
        const shapeField = channelSemantics.shape?.field;
        if (colorField) annotations[colorField] = colorField;
        if (sizeField && sizeField !== colorField) annotations[sizeField] = sizeField;
        if (shapeField && shapeField !== colorField && shapeField !== sizeField) {
            annotations[shapeField] = shapeField;
        }

        // Points are `vars`, so each facet field rides as a per-point z annotation.
        for (const f of facet?.fields ?? []) {
            if (!annotations[f]) annotations[f] = f;
        }

        // Use an explicit id channel as point ids when present (CanvasXpress keys
        // tooltips/selection off vars); otherwise fall back to a positional id.
        const idField = channelSemantics.id?.field;

        // A continuous axis may be temporal (Date); its coordinates are parsed to
        // epoch ms and the engine is told to print date ticks (xAxisTime/yAxisTime).
        const xIsTemporal = channelSemantics.x?.type === 'temporal';
        const yIsTemporal = channelSemantics.y?.type === 'temporal';

        spec.graphType = 'Scatter2D';
        spec.data = buildScatterData(table, xField, yField, annotations, idField, xIsTemporal, yIsTemporal);

        spec.config = {
            ...spec.config,
            graphType: 'Scatter2D',
            xAxis: [xField],
            yAxis: [yField],
            xAxisTitle: xField,
            yAxisTitle: yField,
            ...(Number(ctx.chartProperties?.opacity) < 1 ? { transparency: Number(ctx.chartProperties?.opacity) } : {}),
            showLegend: !!(colorField || sizeField || shapeField),
            ...zeroBaseline(ctx, 'x', 'setMinX'),
            ...zeroBaseline(ctx, 'y', 'setMinY'),
        };
        if (xIsTemporal) spec.config.xAxisTime = true;
        if (yIsTemporal) spec.config.yAxisTime = true;
        if (colorField) {
            spec.config.colorBy = colorField;
        }
        if (sizeField) {
            spec.config.sizeBy = sizeField;
            // Nested concentric size legend only for a numeric size scale; a
            // categorical size field uses the flat legend.
            spec.config.sizeLegendNested = sizeIsNumeric;
        }
        if (shapeField) spec.config.shapeBy = shapeField;

        // Axis log transforms (chart_spec.chartProperties.logScale_x / _y).
        const props = (chartProperties as any) || {};
        if (props.logScale_x) { spec.config.xAxisTransform = 'log10'; spec.config.xAxisTransformTicks = true; }
        if (props.logScale_y) { spec.config.yAxisTransform = 'log10'; spec.config.yAxisTransformTicks = true; }

        if (facet) Object.assign(spec.config, facetConfig(facet, 'variables'));
    },
    properties: [
        { key: 'opacity', label: 'Opacity', type: 'continuous', min: 0.1, max: 1, step: 0.05, defaultValue: 1 } as ChartPropertyDef,
    ],
    pivot: makeCartesianPivot({
        transpose: [['x', 'y']],
        permute: [['x', 'y', 'color', 'size']],
        shift: ['color', 'group', 'column', 'row'],
    }),
};

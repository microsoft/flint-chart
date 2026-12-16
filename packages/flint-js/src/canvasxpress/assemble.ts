// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * @module flint-chart/canvasxpress
 *
 * CanvasXpress backend for flint-chart.
 *
 * Compiles the core semantic layer into a CanvasXpress render spec
 * ({ graphType, data, config }), the object passed to `new CanvasXpress(...)`.
 *
 *   VL: encoding-channel-based — { encoding: { x: {...}, y: {...} } }
 *   EC: series-based           — { series: [{ type, data }], xAxis, yAxis }
 *   CX: matrix-based           — { data: { y: { vars, smps, data } }, config }
 *
 * The shared pipeline (semantics, zero baseline, overflow, layout) runs as in the
 * other backends; templates fill the y-matrix and config block. The engine lays
 * out its own frame (axes, legend, facet panels) inside the canvas size the
 * shared layout asks for.
 */

import {
    ChartAssemblyInput,
    ChartEncoding,
    AssembleOptions,
    LayoutDeclaration,
    LayoutResult,
    InstantiateContext,
    ChartWarning,
} from '../core/types';
import { cxGetTemplateDef } from './templates';
import { isEngineLayout } from './templates/channel-kind';
import { applyEncodingOverrides } from '../core/encoding-overrides';
import { applyTransform } from '../core/pivot';
import { noteSpecUpdates } from '../core/spec-updates';
import { applyAggregation, resolveImplicitAggregation } from '../core/aggregate';
import { resolveChannelSemantics, convertTemporalData, repairEncodingSorts } from '../core/resolve-semantics';
import { computeZeroDecision, zeroMarkType } from '../core/semantic-types';
import { filterOverflow } from '../core/filter-overflow';
import {
    computeLayout, computeChannelBudgets, deriveStretchCaps, planBandLabels, resolveBaseSize, resolveFacetColumnsOption,
} from '../core/compute-layout';
import { normalizeStaticSeries } from '../core/static-series';
import { normalizeChartProperties } from '../core/normalize-properties';
import { withEncodingColorAnnotations } from '../core/color-controls';
import { decideColorMaps } from '../core/color-decisions';
import { xLabelOverflow } from '../core/plan';
import { tableTextMeasurer } from '../core/text-width';
import { BACKEND_MIN_LABEL_SIZE, canvasFitSummary, fitBox, judgeBackendCanvas, refitCanvas, withTreatment } from '../core/backend-frame';
import { CanvasXpressSpec } from './spec';
import { plannedFrame } from './frame';
import {
    CX_FONT, plannedBandLabels, plannedColors, plannedLegend, plannedTitle, plannedLineWidth, plannedValueAxes,
} from './planned';

/** Config keys whose value is a field name shown as an axis title. */
const AXIS_TITLE_KEYS = ['smpTitle', 'xAxisTitle', 'yAxisTitle', 'zAxisTitle'];

/** The mark the zero-baseline decision reads, from what the template says its mark encodes. */
const MARK_OF_COGNITIVE_CHANNEL: Record<string, string> = { length: 'bar', area: 'area', position: 'point' };

/**
 * The plot area the shared layout planned: a banded axis is its step times its
 * items, a continuous one the subplot size. The engine lays out its own frame
 * inside the canvas, so the canvas is never smaller than the designed size.
 */
function plannedPlot(layout: LayoutResult, fallback: { width: number; height: number }): { width: number; height: number } {
    const xItems = layout.xStepUnit !== 'group' ? (layout.xNominalCount || layout.xContinuousAsDiscrete) : 0;
    const yItems = layout.yStepUnit !== 'group' ? (layout.yNominalCount || layout.yContinuousAsDiscrete) : 0;
    return {
        width: xItems > 0 ? layout.xStep * xItems : (layout.subplotWidth || fallback.width),
        height: yItems > 0 ? layout.yStep * yItems : (layout.subplotHeight || fallback.height),
    };
}

/** Line height of a row label, as a multiple of its font size. */
const LABEL_LINE = 1.2;

/**
 * Room for the labelled rows of a layout the engine draws: the canvas grows to give each row a line
 * of the planned label size, up to `ceiling`; past it, the label shrinks, never below the backends' minimum.
 */
export function labelRowFit(
    rows: { count: number; share: number }, height: number, label: number, ceiling: number,
): { height: number; fontSize: number } {
    const need = Math.ceil((rows.count * label * LABEL_LINE) / rows.share);
    const grown = Math.max(height, Math.min(need, ceiling));
    const fits = Math.floor((rows.share * grown) / rows.count / LABEL_LINE);
    return { height: grown, fontSize: Math.max(BACKEND_MIN_LABEL_SIZE, Math.min(label, fits)) };
}

/**
 * The planned type sizes, in place of the engine's canvas-scaled ones. A layout the engine draws
 * has no Flint axes, so its labels take the size before crowded bands shrank it.
 */
function plannedFonts(layout: LayoutResult, engineLaidOut = false): Record<string, unknown> {
    const banded = Math.min(layout.xLabel.fontSize, layout.yLabel.fontSize);
    const label = engineLaidOut ? (layout.tickBase ?? banded) : banded;
    const title = layout.titleFontSize;
    const legend = layout.legendFontSize;
    return {
        autoScaleFont: false,
        maxTextSize: title + 1,
        smpTextFontSize: label, xAxisTextFontSize: label, yAxisTextFontSize: label, zAxisTextFontSize: label,
        smpTitleFontSize: title, xAxisTitleFontSize: title, yAxisTitleFontSize: title, zAxisTitleFontSize: title,
        legendTextFontSize: legend, legendTitleFontSize: legend,
    };
}

/** Print axis titles as the reader's display names. */
function applyFieldDisplayNames(spec: CanvasXpressSpec, names: Record<string, string> | undefined): void {
    if (!names) return;
    for (const key of AXIS_TITLE_KEYS) {
        const title = spec.config[key];
        if (typeof title === 'string' && names[title]) spec.config[key] = names[title];
    }
}

/**
 * Assemble a CanvasXpress render spec from the core semantic input.
 *
 * @param input The backend-agnostic chart assembly input (see core/types.ts).
 * @returns A CanvasXpressSpec: { graphType, data, config } ready for `new CanvasXpress(...)`.
 * @public
 */
export function assembleCanvasXpress(input: ChartAssemblyInput): CanvasXpressSpec {
    const chartType = input.chart_spec.chartType;

    let template = cxGetTemplateDef(chartType);
    if (!template) {
        throw new Error(
            `Unknown CanvasXpress chart type: ${chartType}. Use cxAllTemplateDefs to see available types.`,
        );
    }

    const semanticTypes = withEncodingColorAnnotations(
        input.semantic_types ?? {}, input.chart_spec.encodings as Record<string, unknown>,
    );
    const options = input.options ?? {};
    const warnings: ChartWarning[] = [];

    const normalizedProps = normalizeChartProperties(template.properties, input.chart_spec.chartProperties);
    const chartProperties = normalizedProps.chartProperties;
    warnings.push(...normalizedProps.warnings);

    const sizeCeiling = input.chart_spec.canvasSize;
    const baseSize = resolveBaseSize(input.chart_spec.baseSize, sizeCeiling);
    const canvasSize = baseSize;

    const rawData = input.data.values ?? [];

    // ── PRE-PHASE: normalize encodings ────────────────────────────────────
    const sortRepair = repairEncodingSorts(input.chart_spec.encodings, rawData, { fieldSort: false });
    warnings.push(...sortRepair.warnings);
    const normalized = normalizeStaticSeries(sortRepair.encodings, rawData, semanticTypes, template.chart);
    const staticSeries = normalized.staticSeries;

    // Several rows on one mark's key: aggregate the measure (and say so) rather than overplot.
    const prelimSemantics = resolveChannelSemantics(
        normalized.encodings, normalized.data, semanticTypes, convertTemporalData(normalized.data, semanticTypes),
        { chartType: template.chart },
    );
    const typedEncodings: Record<string, ChartEncoding> = {};
    for (const [channel, encoding] of Object.entries(normalized.encodings)) {
        typedEncodings[channel] = encoding.type ? encoding : { ...encoding, type: prelimSemantics[channel]?.type };
    }

    const transformed = applyTransform(template, typedEncodings, normalized.data, chartProperties, cxGetTemplateDef);
    if (transformed.chartType && transformed.chartType !== chartType) {
        template = cxGetTemplateDef(transformed.chartType) ?? template;
    }
    const overridden = applyEncodingOverrides(template, transformed.encodings, chartProperties);

    const implicit = resolveImplicitAggregation(template.chart, overridden, normalized.data, semanticTypes, options.versionFields);
    const encodings = implicit.encodings;
    warnings.push(...implicit.warnings);
    const data = applyAggregation(encodings, normalized.data, options.versionFields);

    // ── PHASE 0: resolve semantics ────────────────────────────────────────
    const convertedData = convertTemporalData(data, semanticTypes);
    const channelSemantics = resolveChannelSemantics(
        encodings, data, semanticTypes, convertedData, { chartType: template.chart },
    );

    const effectiveMarkType = zeroMarkType(template.chart, MARK_OF_COGNITIVE_CHANNEL[template.markCognitiveChannel]);
    for (const [channel, cs] of Object.entries(channelSemantics)) {
        if ((channel === 'x' || channel === 'y') && cs.type === 'quantitative') {
            const numericValues = data
                .map((r) => r[cs.field])
                .filter((v: any) => v != null && typeof v === 'number' && !isNaN(v));
            cs.zero = computeZeroDecision(
                cs.semanticAnnotation.semanticType, channel, effectiveMarkType, numericValues,
            );
        }
    }

    // ── STEP 0a: declareLayoutMode ────────────────────────────────────────
    const declaration: LayoutDeclaration = template.declareLayoutMode
        ? template.declareLayoutMode(channelSemantics, data, chartProperties)
        : {};

    const effectiveOptions: AssembleOptions = {
        // The engine fills its canvas, as Chart.js does: bands follow the room they have.
        defaultBandSize: 24,
        bandStepFit: 1,
        maxBandSize: 100,
        baseLabelFontSize: 12,
        baseTitleFontSize: 12,
        ...options,
        ...(declaration.paramOverrides || {}),
    };
    Object.assign(effectiveOptions, deriveStretchCaps(baseSize, sizeCeiling, effectiveOptions));
    effectiveOptions.bandStepFitCapacityX = sizeCeiling?.width ?? baseSize.width;
    effectiveOptions.bandStepFitCapacityY = sizeCeiling?.height ?? baseSize.height;
    effectiveOptions.facetColumns = resolveFacetColumnsOption(input.chart_spec.chartProperties);

    // ── STEP 0b: filterOverflow ───────────────────────────────────────────
    const budgets = computeChannelBudgets(channelSemantics, declaration, convertedData, canvasSize, effectiveOptions);
    const engineLaidOut = isEngineLayout(declaration);
    const overflow = engineLaidOut
        ? undefined
        : filterOverflow(channelSemantics, declaration, encodings, convertedData, budgets, new Set<string>());
    const table = overflow?.filteredData ?? convertedData;
    warnings.push(...(overflow?.warnings ?? []));

    // ── PHASE 1: compute layout ───────────────────────────────────────────
    const layout = computeLayout(channelSemantics, declaration, table, canvasSize, effectiveOptions, budgets.facetGrid);
    if (overflow) layout.truncations = overflow.truncations;

    // ── PHASE 2: instantiate ──────────────────────────────────────────────
    const spec: CanvasXpressSpec = structuredClone(template.template) as CanvasXpressSpec;

    const ctx: InstantiateContext = {
        channelSemantics,
        layout,
        table,
        fullTable: convertedData,
        resolvedEncodings: {},
        encodings,
        chartProperties,
        staticSeries,
        canvasSize,
        semanticTypes,
        chartType: template.chart,
        assembleOptions: effectiveOptions,
        colorDecisions: decideColorMaps({
            chartType: template.chart, encodings, channelSemantics, table, background: 'light',
        }),
    };

    if (!engineLaidOut) {
        planBandLabels(ctx, {
            measure: (fontSize) => tableTextMeasurer(fontSize, CX_FONT, 'normal', 'normal'),
            minFontSize: BACKEND_MIN_LABEL_SIZE,
            ...xLabelOverflow(undefined, chartProperties, channelSemantics),
        });
    }

    template.instantiate(spec, ctx);

    if (template.postProcess) {
        template.postProcess(spec, ctx);
    }

    plannedColors(spec, ctx);
    spec.config = { ...plannedFonts(layout, engineLaidOut), ...spec.config };
    if (!engineLaidOut) {
        plannedValueAxes(spec, ctx, template.markCognitiveChannel === 'length' || template.markCognitiveChannel === 'area');
        plannedBandLabels(spec, layout);
    }
    const plot = engineLaidOut ? baseSize : plannedPlot(layout, baseSize);
    const panels = budgets.facetGrid ?? { columns: 1, rows: 1 };
    if (!engineLaidOut) plannedLineWidth(spec, ctx, plot.height);
    const key = plannedLegend(spec, ctx, plot, engineLaidOut);
    applyFieldDisplayNames(spec, input.field_display_names);
    const titles = { title: input.chart_spec.title, subtitle: input.chart_spec.subtitle };
    if (engineLaidOut) {
        if (titles.title) spec.config.title = titles.title;
        if (titles.subtitle) spec.config.subtitle = titles.subtitle;
    }
    const titleBlock = (width: number) => (engineLaidOut ? { height: 0, width: 0 } : plannedTitle(spec, titles, width));
    const box = fitBox(baseSize, sizeCeiling, options.maxStretch);
    const framed = engineLaidOut ? undefined : plannedFrame(spec, ctx, plot, { title: titleBlock, titleWidth: box.width, key });
    if (framed) {
        spec._width = framed.width;
        spec._height = framed.height;
        const judged = judgeBackendCanvas({ plot: framed.plot, parts: framed.parts, padding: 0, box, base: baseSize });
        const refit = refitCanvas(judged, options, (treatment) => assembleCanvasXpress(withTreatment(input, treatment, box)));
        if (refit) return refit;
        spec._canvasFit = canvasFitSummary(judged.estimate, box, options.canvasTreatment);
    } else {
        spec._width = Math.round(Math.max(baseSize.width, plot.width * panels.columns) + key.right);
        spec._height = Math.round(Math.max(baseSize.height, plot.height * panels.rows) + key.bottom);
        spec._height += titleBlock(spec._width).height;
        if (spec._labelRows) {
            const fonts = plannedFonts(layout, true);
            const fit = labelRowFit(spec._labelRows, spec._height, fonts.smpTextFontSize as number, box.height);
            spec._height = fit.height;
            spec.config = { ...spec.config, ...fonts, smpTextFontSize: fit.fontSize, varTextFontSize: fit.fontSize };
        }
    }

    spec.graphType = spec.graphType || 'Bar';
    spec._dataLength = table.length;
    if (warnings.length) spec._warnings = warnings;
    if (transformed.surface) spec._transform = transformed.surface;
    return noteSpecUpdates(spec, input);
}

// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * =============================================================================
 * PHASE 2: INSTANTIATE SPEC — Chart.js backend
 * =============================================================================
 *
 * Translates semantic decisions (Phase 0) and layout dimensions (Phase 1)
 * into Chart.js-specific config properties.
 *
 * Key differences from ECharts/Vega-Lite instantiation:
 *   - CJS uses { type, data: { labels, datasets[] }, options: { scales } }
 *   - CJS scales use 'x'/'y' keys (not xAxis/yAxis)
 *   - CJS sizing via canvas element dimensions + responsive: false
 *   - CJS label rotation via scales[axis].ticks.maxRotation
 *   - CJS stacking via stacked property on scales
 *   - CJS bar sizing via barPercentage and categoryPercentage
 *
 * CJS dependency: **Yes — this is where Chart.js-specific syntax lives**
 * =============================================================================
 */

import type {
    InstantiateContext,
    ChartWarning,
} from '../core/types';
import { isDateField } from '../core/decisions';
import { crowdedCalendarLabels } from '../core/calendar-labels';
import { toTypeString } from '../core/field-semantics';

/**
 * Phase 2: Apply layout and semantic decisions to the Chart.js config object.
 *
 * Handles common Chart.js plumbing across all templates:
 *   - Canvas sizing (_width, _height)
 *   - Axis label rotation and font sizing
 *   - Bar sizing (barPercentage, categoryPercentage)
 *   - Overflow truncation warnings
 */
export function cjsApplyLayoutToSpec(
    config: any,
    context: InstantiateContext,
    warnings: ChartWarning[],
): void {
    const { channelSemantics, layout, canvasSize } = context;

    // ── Axis-less chart types (pie, radar, doughnut) ─────────────────────
    const hasAxes = !!(config.options?.scales?.x || config.options?.scales?.y);
    const isRadar = config.type === 'radar';

    // ── Canvas dimensions ────────────────────────────────────────────────
    // Chart.js uses the canvas element dimensions.
    // For non-axis charts (pie, radar), templates set their own _width/_height.
    if (hasAxes && !config._width) {
        // Axes + optional right legend column (see legend block below for extra gutter).
        const PADDING = 80; // approximate space for axes, labels

        const xIsDiscrete = layout.xNominalCount > 0 || layout.xContinuousAsDiscrete > 0;
        const yIsDiscrete = layout.yNominalCount > 0 || layout.yContinuousAsDiscrete > 0;

        let plotWidth: number;
        let plotHeight: number;

        if (xIsDiscrete && layout.xStepUnit !== 'group') {
            const xItemCount = layout.xNominalCount || layout.xContinuousAsDiscrete || 0;
            plotWidth = xItemCount > 0 ? layout.xStep * xItemCount : (layout.subplotWidth || canvasSize.width);
        } else {
            plotWidth = layout.subplotWidth || canvasSize.width;
        }

        if (yIsDiscrete && layout.yStepUnit !== 'group') {
            const yItemCount = layout.yNominalCount || layout.yContinuousAsDiscrete || 0;
            plotHeight = yItemCount > 0 ? layout.yStep * yItemCount : (layout.subplotHeight || canvasSize.height);
        } else {
            plotHeight = layout.subplotHeight || canvasSize.height;
        }

        const legendGutter = cjsLegendLikelyVisible(config) ? 96 : 0;
        config._width = plotWidth + PADDING + legendGutter;
        config._height = plotHeight + PADDING;
        // The plot the layout planned, for the frame to measure around (see `cjsFitFrame`).
        config._plot = { width: plotWidth, height: plotHeight };
    }

    // ── Bar sizing ───────────────────────────────────────────────────────
    if (config.data?.datasets) {
        const barDatasets = config.data.datasets.filter(
            (ds: any) => config.type === 'bar' || ds.type === 'bar'
        );
        if (barDatasets.length > 0 && hasAxes) {
            const bandPadding = layout.stepPadding;
            // Chart.js uses:
            //   categoryPercentage: fraction of available space per category (default 0.8)
            //   barPercentage: fraction of category space per bar (default 0.9)
            // Total bar space = categoryPercentage × barPercentage
            const categoryPct = 1 - bandPadding;
            for (const ds of barDatasets) {
                if (ds.categoryPercentage == null) {
                    ds.categoryPercentage = categoryPct;
                }
            }
        }
    }

    // ── X-axis label sizing ──────────────────────────────────────────────
    if (hasAxes && config.options?.scales?.x && layout.xLabel) {
        if (!config.options.scales.x.ticks) config.options.scales.x.ticks = {};

        if (layout.xLabel.labelAngle && layout.xLabel.labelAngle !== 0) {
            config.options.scales.x.ticks.maxRotation = Math.abs(layout.xLabel.labelAngle);
            config.options.scales.x.ticks.minRotation = Math.abs(layout.xLabel.labelAngle);
        }

        if (layout.xLabel.fontSize) {
            config.options.scales.x.ticks.font = {
                ...(config.options.scales.x.ticks.font || {}),
                size: layout.xLabel.fontSize,
            };
        }

        // Dates on a category x axis: as written, or as a calendar names them where crowded.
        const xcs = channelSemantics.x;
        const labels = config.data?.labels;
        if (Array.isArray(labels) && xcs?.field && (xcs.type === 'nominal' || xcs.type === 'ordinal')
            && (config.options.scales.x.type ?? 'category') === 'category') {
            const values: string[] = labels.map((label: unknown) => String(label));
            const named = isDateField(toTypeString(context.semanticTypes?.[xcs.field]), values)
                ? crowdedCalendarLabels(values, layout.xStep, layout.xLabel.fontSize ?? 12)
                : undefined;
            if (named) {
                const byValue = new Map(values.map((value, index) => [value, named[index]]));
                const ticks = config.options.scales.x.ticks;
                // An array draws as lines, the year under the month.
                ticks.callback = function (this: any, value: number) {
                    const label = String(this.getLabelForValue(value));
                    const lines = byValue.get(label);
                    return lines ? (lines.length > 1 ? lines : lines[0]) : label;
                };
                // Marked so a planned band-label decision can set it aside (see `cjsFitFrame`).
                ticks.callback._flintCalendar = true;
                ticks.minRotation = 0;
                ticks.maxRotation = 0;
            }
        }
        // Axis title (scale title) font — canvas-adaptive header size.
        if (config.options.scales.x.title?.display) {
            config.options.scales.x.title.font = {
                ...(config.options.scales.x.title.font || {}),
                size: layout.titleFontSize,
            };
        }
    }

    // ── Y-axis label sizing ──────────────────────────────────────────────
    if (hasAxes && config.options?.scales?.y && layout.yLabel) {
        if (!config.options.scales.y.ticks) config.options.scales.y.ticks = {};

        if (layout.yLabel.fontSize) {
            config.options.scales.y.ticks.font = {
                ...(config.options.scales.y.ticks.font || {}),
                size: layout.yLabel.fontSize,
            };
        }
        if (config.options.scales.y.title?.display) {
            config.options.scales.y.title.font = {
                ...(config.options.scales.y.title.font || {}),
                size: layout.titleFontSize,
            };
        }
    }

    // Chart.js uses linear scales without a date adapter.
    for (const channel of ['x', 'y'] as const) {
        const cs = channelSemantics[channel];
        const scale = config.options?.scales?.[channel];
        if (!scale || !cs?.clockSource || !cs.temporalFormat) continue;
        for (const dataset of config.data.datasets) {
            for (const point of dataset.data) {
                if (typeof point?.[channel] === 'string') point[channel] = Date.parse(point[channel]);
            }
        }
        const seconds = cs.temporalFormat.includes('%S');
        scale.ticks = { ...scale.ticks, callback: (value: number) => new Date(value).toTimeString().slice(0, seconds ? 8 : 5) };
    }

    // ── Legend / chart title font — canvas-adaptive header sizes ──────────
    if (config.options?.plugins?.legend) {
        const legend = config.options.plugins.legend;
        if (!legend.labels) legend.labels = {};
        legend.labels.font = { ...(legend.labels.font || {}), size: layout.legendFontSize };
    }
    if (config.options?.plugins?.title?.display) {
        config.options.plugins.title.font = {
            ...(config.options.plugins.title.font || {}),
            size: layout.titleFontSize,
        };
    }

    // ── Overflow truncation warnings ─────────────────────────────────────
    if (layout.truncations && layout.truncations.length > 0) {
        for (const trunc of layout.truncations) {
            warnings.push({
                severity: 'warning',
                code: 'overflow',
                message: trunc.message,
                channel: trunc.channel,
                field: trunc.field,
            });
            // Chart.js: append placeholder to labels
            if (config.data?.labels && Array.isArray(config.data.labels)) {
                config.data.labels.push(trunc.placeholder);
            }
        }
    }

    // ── Legend: right side (Chart.js stacks items vertically for position 'right') ──
    cjsApplyLegendRightColumn(config);
}

/** Whether the Chart.js legend is expected to show (respects display:false; default is show when multiple datasets). */
function cjsLegendLikelyVisible(config: any): boolean {
    const legend = config.options?.plugins?.legend;
    if (legend?.display === false) return false;
    if (legend?.display === true) return true;
    const n = config.data?.datasets?.length ?? 0;
    return n > 1;
}

/** How many legend rows we expect (pie/doughnut: slice labels; else: one per dataset). */
function cjsLegendEntryCount(config: any): number {
    const t = config.type;
    if (t === 'pie' || t === 'doughnut') {
        return config.data?.labels?.length ?? 0;
    }
    return config.data?.datasets?.length ?? 0;
}

/**
 * Place legend on the right in a vertical column; match EC/VL legend text size so labels fit the canvas.
 * (Chart.js defaults ~12px; VL labelFontSize 8, EC textStyle 11 or 8 when high-cardinality.)
 */
function cjsApplyLegendRightColumn(config: any): void {
    if (!cjsLegendLikelyVisible(config)) return;
    if (!config.options) config.options = {};
    if (!config.options.plugins) config.options.plugins = {};
    const prev = config.options.plugins.legend ?? {};
    const prevLabels = prev.labels ?? {};
    const prevFont = prevLabels.font ?? {};
    const entryCount = cjsLegendEntryCount(config);
    const highCardinality = entryCount >= 16;
    const fontSize = prevFont.size ?? (highCardinality ? 8 : 10);
    const boxW = prevLabels.boxWidth ?? (highCardinality ? 8 : 10);
    const boxH = prevLabels.boxHeight ?? (highCardinality ? 8 : 10);
    config.options.plugins.legend = {
        ...prev,
        position: 'right' as const,
        labels: {
            ...prevLabels,
            font: {
                ...prevFont,
                size: fontSize,
            },
            boxWidth: boxW,
            boxHeight: boxH,
        },
    };
}

/**
 * Apply tooltips to a Chart.js config.
 * Chart.js tooltips are configured under options.plugins.tooltip.
 */
export function cjsApplyTooltips(config: any): void {
    if (!config.options) config.options = {};
    if (!config.options.plugins) config.options.plugins = {};
    if (!config.options.plugins.tooltip) {
        config.options.plugins.tooltip = { enabled: true };
    }
}

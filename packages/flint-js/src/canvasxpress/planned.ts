// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * What the core decided, written as engine config: colours, number formats,
 * axis bounds and band-label fit. Templates shape the data; these apply to
 * every axis chart after the template ran.
 */

import { denseLineWidth, linesPerPanel } from '../core/line-density';
import { ChannelSemantics, InstantiateContext, LayoutResult } from '../core/types';
import { detectBandedAxisFromSemantics } from '../core/axis-detection';
import type { FormatSpec } from '../core/field-semantics';
import { authoredColorScale, resampleStops } from '../core/color-controls';
import { CATEGORICAL_SCHEMES, chartValueColors, valueKey } from '../core/value-colors';
import { measureDomain } from '../core/measure-domain';
import { planKeyLayout, type KeyToLayout } from '../core/legend-layout';
import { tableTextMeasurer } from '../core/text-width';
import { planTitleBlock, treatedKeyEdge, treatedKeyFontSize, type BackendTextStyle } from '../core/backend-frame';
import { CanvasXpressSpec } from './spec';
import { CX_PALETTE, extractCategories } from './templates/channel-kind';
import { cxNodeAttribute } from './templates/network';

const SEQUENTIAL_STOPS = ['#d3d3d3', CX_PALETTE[0]];
const DIVERGING_STOPS = ['#2166ac', '#67a9cf', '#f7f7f7', '#ef8a62', '#b2182b'];
const NAMED_STOPS: Record<string, string[]> = {
    viridis: ['#440154', '#46327e', '#365c8d', '#277f8e', '#1fa187', '#4ac16d', '#a0da39', '#fde725'],
    rdbu: ['#b2182b', '#d6604d', '#f4a582', '#fddbc7', '#f7f7f7', '#d1e5f0', '#92c5de', '#4393c3', '#2166ac'],
    blues: ['#deebf7', '#9ecae1', '#4292c6', '#08519c'],
    greens: ['#e5f5e0', '#a1d99b', '#41ab5d', '#006d2c'],
    reds: ['#fee0d2', '#fc9272', '#ef3b2c', '#a50f15'],
};

/** The field the engine colours by, and the attribute it reads it from. */
function colorTarget(config: Record<string, unknown>, ctx: InstantiateContext): { field: string; attribute: string } | undefined {
    if (typeof config.colorBy === 'string') return { field: config.colorBy, attribute: config.colorBy };
    const field = ctx.channelSemantics.color?.field;
    if (field && typeof config.colorNodeBy === 'string' && config.colorNodeBy === cxNodeAttribute(field)) {
        return { field, attribute: config.colorNodeBy };
    }
    return undefined;
}

/**
 * The colour decision: a categorical channel takes the named scheme and the
 * colours the chart binds to values; a continuous one takes a sequential or a
 * diverging ramp as the core classed it. With neither named, a categorical
 * channel keeps the engine palette.
 */
export function plannedColors(spec: CanvasXpressSpec, ctx: InstantiateContext): void {
    const decision = ctx.colorDecisions?.color ?? ctx.colorDecisions?.group;
    if (!decision) return;
    const cs = ctx.channelSemantics[decision.channel];
    const field = cs?.field;
    if (!field) return;
    const config = spec.config;
    const authored = authoredColorScale(ctx.encodings as Record<string, unknown>);
    const schemeId = decision.schemeId?.toLowerCase();

    // The core classes any named scheme as categorical, so the field's own type says which it is.
    const continuous = cs.type === 'quantitative';
    const values = extractCategories(ctx.table, field, cs.ordinalSortOrder);
    const vars: unknown[] = (spec.data as any)?.y?.vars ?? [];
    const target = colorTarget(config, ctx);
    const coloursField = target?.field === field;
    const seriesAreVars = !target && vars.length > 0 && vars.every((v) => values.includes(String(v)));

    if (decision.schemeType === 'categorical' && !continuous) {
        const scheme = schemeId
            ? Object.entries(CATEGORICAL_SCHEMES).find(([name]) => name.toLowerCase() === schemeId)?.[1]
            : undefined;
        const bound = chartValueColors(cs);
        if (!scheme && !authored?.stops && !bound) return;
        const palette = authored?.stops ?? scheme ?? CX_PALETTE;
        const inkOf = (value: string) => bound?.[valueKey(value)] ?? palette[Math.max(0, values.indexOf(value)) % palette.length];
        if (coloursField) {
            config.colorKey = { ...(config.colorKey as object), [target.attribute]: Object.fromEntries(values.map((v) => [v, inkOf(v)])) };
        } else if (seriesAreVars) {
            config.colors = vars.map((v) => inkOf(String(v)));
        }
        return;
    }

    const ramp = authored?.stops
        ?? (schemeId ? NAMED_STOPS[schemeId] : undefined)
        ?? (decision.schemeType === 'diverging' ? DIVERGING_STOPS : SEQUENTIAL_STOPS);
    const stops = authored?.reverse ? [...ramp].reverse() : ramp;
    if (seriesAreVars) {
        // An ordered field pivoted into series: one step of the ramp per series, in their order.
        config.colors = resampleStops(stops, vars.length);
    } else if (continuous && (coloursField || config.showHeatmapIndicator === true)) {
        config.colorSpectrum = stops;
    }
}

/** A core number format (a d3 pattern with a prefix and suffix) as the engine's number-format object. */
function numberFormat(format: FormatSpec | undefined): Record<string, unknown> | undefined {
    if (!format) return undefined;
    const parts = /^[+]?(,?)(?:\.(\d+))?(~?)([a-z%]?)$/.exec(format.pattern ?? '');
    if (!parts && !format.prefix && !format.suffix && !format.abbreviate) return undefined;
    const [, grouping, precision, trim, type] = parts ?? [];
    const style = type === '%' ? 'percent' : type === 's' || format.abbreviate ? 'compact' : 'decimal';
    const decimals = type === 'd' ? 0 : precision !== undefined && !trim ? Number(precision) : type === '%' ? 0 : undefined;
    return {
        style,
        ...(decimals !== undefined ? { decimals } : {}),
        grouping: grouping === ',',
        ...(format.prefix ? { prefix: format.prefix } : {}),
        ...(format.suffix ? { suffix: format.suffix } : {}),
    };
}

/** Graph types with one value axis, which the engine names X whatever its orientation. */
export const ONE_D = new Set(['Bar', 'Stacked', 'Line', 'Area', 'Boxplot', 'Violin']);

/** On a one-value-axis graph, the channel across the band axis Flint detected. */
export function valueChannelOf(ctx: InstantiateContext): ChannelSemantics | undefined {
    const band = detectBandedAxisFromSemantics(ctx.channelSemantics, ctx.table)?.axis ?? 'x';
    return ctx.channelSemantics[band === 'x' ? 'y' : 'x'];
}

/** The engine axis the template drew a field on. */
function engineAxisOf(config: Record<string, unknown>, ctx: InstantiateContext, field: string): 'X' | 'Y' | undefined {
    const listed = (key: string) => ([] as unknown[]).concat(config[key] ?? []).includes(field);
    if (listed('yAxis')) return 'Y';
    if (listed('xAxis')) return 'X';
    if (ONE_D.has(config.graphType as string)) return valueChannelOf(ctx)?.field === field ? 'X' : undefined;
    if (config.yAxisTitle === field) return 'Y';
    if (config.xAxisTitle === field) return 'X';
    return undefined;
}

/**
 * Number format and semantic bounds on each value axis. A bound is written
 * only when the template left that end to the engine.
 */
export function plannedValueAxes(spec: CanvasXpressSpec, ctx: InstantiateContext, lengthMark: boolean): void {
    const config = spec.config;
    const summed = (config.graphType === 'Stacked' || config.areaType === 'stacked') && !!ctx.channelSemantics.color?.field;
    const tooltips: Record<string, unknown>[] = [];
    for (const channel of ['x', 'y'] as const) {
        const cs = ctx.channelSemantics[channel];
        const axis = cs?.type === 'quantitative' ? engineAxisOf(config, ctx, cs.field) : undefined;
        if (!axis) continue;
        const format = numberFormat(cs.format);
        const formatKey = axis === 'X' ? 'xAxisNumberFormat' : 'yAxisNumberFormat';
        const tickKey = axis === 'X' ? 'xAxisTickFormat' : 'yAxisTickFormat';
        if (format && config[formatKey] === undefined && config[tickKey] === undefined) config[formatKey] = format;
        const tooltip = numberFormat(cs.tooltipFormat ?? cs.format);
        if (tooltip) tooltips.push(tooltip);

        const { bounds } = measureDomain({
            channel, field: cs.field, summed, lengthMark, channelSemantics: ctx.channelSemantics, rows: ctx.table,
        });
        if (bounds?.min !== undefined && config['setMin' + axis] === undefined) config['setMin' + axis] = bounds.min;
        if (bounds?.max !== undefined && config['setMax' + axis] === undefined) config['setMax' + axis] = bounds.max;
    }
    // The engine has one tooltip format, so it is written where one value axis has one.
    if (tooltips.length === 1 && config.tooltipNumberFormat === undefined) config.tooltipNumberFormat = tooltips[0];
    if (ctx.chartProperties?.showValueLabels === true) {
        config.showDataValues = true;
        if (tooltips.length === 1) config.dataLabelNumberFormat = tooltips[0];
    }
    const color = ctx.channelSemantics.color;
    const keyFormat = color?.type === 'quantitative' ? numberFormat(color.format) : undefined;
    if (keyFormat && config.legendNumberFormat === undefined) config.legendNumberFormat = keyFormat;
}

/**
 * The fit the layout chose for names along a band: their angle and the length
 * they are cut to. The engine measures sample-label angles from upright on a
 * vertical chart and from flat on a horizontal one.
 */
export function plannedBandLabels(spec: CanvasXpressSpec, layout: LayoutResult): void {
    const config = spec.config;
    if (config.smpTitle === undefined) return;
    if (config.smpTextRotate !== undefined || config.segregateSamplesBy || config.segregateVariablesBy) return;
    const horizontal = config.graphOrientation === 'horizontal';
    if (horizontal ? layout.yNominalCount === 0 : layout.xNominalCount === 0) return;
    const sizing = horizontal ? layout.yLabel : layout.xLabel;
    const angle = Math.abs(sizing.labelAngle ?? 0);
    config.smpTextFontSize = sizing.fontSize;
    config.smpTextRotate = horizontal ? angle : 90 - angle;
    config.smpTextRotateAuto = false;
    if (sizing.labelLimit > 0 && !config.groupingFactors) {
        const widthOf = tableTextMeasurer(sizing.fontSize, CX_FONT, 'normal', 'normal');
        const names = (((spec.data as any)?.y?.smps ?? []) as unknown[]).map(String);
        const fits = (name: string) => {
            let n = name.length;
            while (n > 1 && widthOf(name.slice(0, n) + '…') > sizing.labelLimit) n--;
            return n;
        };
        const cut = names.filter((name) => widthOf(name) > sizing.labelLimit).map(fits);
        if (cut.length) config.maxSmpStringLen = Math.min(...cut);
    }
}

/** A line chart's stroke, thinned where many series share the panel. */
export function plannedLineWidth(spec: CanvasXpressSpec, ctx: InstantiateContext, plotHeight: number): void {
    const base = spec.config.lineThickness;
    if (spec.config.graphType !== 'Line' || typeof base !== 'number') return;
    const series = (((spec.data as any)?.y?.vars ?? []) as unknown[]).length;
    const width = denseLineWidth(base, Math.max(series, linesPerPanel(ctx.table, ctx.channelSemantics)), plotHeight);
    if (width !== undefined) spec.config.lineThickness = width;
}

/** The engine's default type. */
export const CX_FONT = 'Roboto, sans-serif';

const CX_TITLE = {
    gap: 4,
    padding: 10,
    headline: { fontSize: 12, fontWeight: 'bold', font: CX_FONT } as BackendTextStyle,
    deck: { fontSize: 12, fontWeight: 'normal', font: CX_FONT } as BackendTextStyle,
};

/**
 * The headline and deck broken to the canvas width, as every backend breaks them.
 * Returns the height the canvas adds for the block and the width it takes.
 */
export function plannedTitle(spec: CanvasXpressSpec, text: { title?: string; subtitle?: string }, width: number): { height: number; width: number } {
    const block = planTitleBlock(text, width - 2 * CX_TITLE.padding, CX_TITLE);
    if (!block) return { height: 0, width: 0 };
    const config = spec.config;
    if (block.headline) {
        config.title = block.headline.lines.join('\n');
        config.titleFontSize = block.headline.fontSize;
        config.titleFontStyle = 'bold';
    }
    if (block.deck) {
        config.subtitle = block.deck.lines.join('\n');
        config.subtitleFontSize = block.deck.fontSize;
    }
    const largest = Math.max(block.headline?.fontSize ?? 0, block.deck?.fontSize ?? 0);
    if (typeof config.maxTextSize === 'number') config.maxTextSize = Math.max(config.maxTextSize, largest + 1);
    return { height: Math.ceil(block.height + CX_TITLE.padding), width: Math.ceil(block.width + 2 * CX_TITLE.padding) };
}

/**
 * The key, placed as the layout places every backend's: a column beside the
 * plot, or rows at its foot when the side has no room. Returns the room the
 * canvas adds for it, so the plot keeps its planned size.
 */
export function plannedLegend(
    spec: CanvasXpressSpec, ctx: InstantiateContext, plot: { width: number; height: number }, engineLaidOut = false,
): { right: number; bottom: number } {
    const config = spec.config;
    const none = { right: 0, bottom: 0 };
    if (!config.showLegend || config.segregateSamplesBy || config.segregateVariablesBy) return none;
    const colorBy = colorTarget(config, ctx)?.field;
    const colorSemantics = Object.values(ctx.channelSemantics).find((cs) => cs.field === colorBy);
    // A chart the engine lays out keys only a bound colour field; its variables are not series.
    if (engineLaidOut && !colorSemantics) return none;
    const ramp = !!colorBy && colorSemantics?.type === 'quantitative';
    const names = ramp ? [] : colorBy
        ? extractCategories(ctx.table, colorBy, colorSemantics?.ordinalSortOrder)
        : config.showVariableLegend === false ? [] : (((spec.data as any)?.y?.vars ?? []) as unknown[]).map(String);
    if (!ramp && names.length === 0) return none;
    const fontSize = treatedKeyFontSize(ctx.layout.legendFontSize, ctx.assembleOptions);
    if (fontSize !== ctx.layout.legendFontSize) config.legendTextFontSize = config.legendTitleFontSize = fontSize;
    const preferred = treatedKeyEdge(ctx.assembleOptions) === 'bottom' || config.legendPosition === 'bottom' ? 'bottom' : 'right';
    const key: KeyToLayout = {
        gradient: ramp,
        ...(ramp ? { valueLabels: rampValues(ctx.table, colorBy as string) } : { labels: names }),
        count: ramp ? 3 : names.length,
        title: colorBy ?? null,
        style: {
            labelFont: CX_FONT, labelFontSize: fontSize, labelFontWeight: 'normal', labelFontStyle: 'normal',
            titleFont: CX_FONT, titleFontSize: fontSize, titleFontWeight: 'normal', titleFontStyle: 'normal',
            symbolSize: fontSize * fontSize, padding: 4,
        },
        orient: preferred,
        edges: preferred === 'bottom' ? ['bottom', 'right'] : ['right', 'bottom'],
        fixed: false,
        fixedTitle: true,
    };
    const plan = planKeyLayout([key], plot, tableTextMeasurer);
    const laid = plan.keys[0];
    if (!laid) return none;
    const bottom = laid.orient === 'bottom' || laid.orient === 'top';
    config.legendPosition = bottom ? 'bottom' : 'right';
    if (laid.columns && !ramp) config.legendColumns = laid.columns;
    return bottom ? { right: 0, bottom: Math.ceil(laid.height) } : { right: Math.ceil(laid.width), bottom: 0 };
}

/** The values a ramp prints: its ends and its middle. */
function rampValues(rows: any[], field: string): string[] {
    const nums = rows.map((row) => Number(row[field])).filter(Number.isFinite);
    if (!nums.length) return [];
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    return [lo, (lo + hi) / 2, hi].map((v) => String(Number(v.toPrecision(3))));
}

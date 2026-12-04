// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * Template registry — collects all chart template definitions.
 * No UI/icon dependencies. This is the pure-data template catalog.
 *
 * Each template file exports individual ChartTemplateDef objects.
 * Categories are defined here to group related charts in the UI.
 */

import { ChartTemplateDef } from '../../core/types';
import type { ChartPropertyDef, OptionEvalContext } from '../../core/types';
import { BANDED_CHART_TYPES, readsAsSnapshots } from '../../core/decisions';

// --- Individual chart imports ---
import { scatterPlotDef, regressionDef, rangedDotPlotDef, boxplotDef } from './scatter';
import { connectedScatterDef } from './connected-scatter';
import { barChartDef, pyramidChartDef, groupedBarChartDef, stackedBarChartDef, histogramDef, heatmapDef } from './bar';
import { lineChartDef } from './line';
import { sparklineDef } from './sparkline';
import { bumpChartDef } from './bump';
import { slopeChartDef } from './slope';
import { areaChartDef, streamgraphDef } from './area';
import { rangeAreaChartDef } from './range-area';
import { donutChartDef, pieChartDef } from './pie';
import { lollipopChartDef } from './lollipop';
import { densityPlotDef } from './density';
import { ridgelinePlotDef } from './ridgeline';
import { marginalPlotDef } from './marginal';
import { violinPlotDef } from './violin';
import { ecdfPlotDef } from './ecdf';
import { stripPlotDef } from './jitter';
import { candlestickChartDef } from './candlestick';
import { waterfallChartDef } from './waterfall';
import { ganttChartDef } from './gantt';
import { bulletChartDef } from './bullet';
import { barTableDef } from './bar-table';
import { radarChartDef } from './radar';
import { roseChartDef } from './rose';
import { mapDef, choroplethDef } from './map';
import { kpiCardDef } from './kpi-card';
import { tableDef } from './table';
import { vlCalendarHeatmapDef } from './calendar';

/**
 * Cross-cutting properties injected into every template that supports
 * column/row faceting. `independentYAxis` lets the user give each facet its own
 * y-scale. Its `check` reports *applicability* purely (the chart is faceted
 * *and* its y is quantitative); the recommended default — whether to turn it on
 * by default — is layout-coupled (it depends on the resolved facet grid and the
 * per-facet range spread) and is supplied by the compiler at assembly time.
 */
const FACET_AXIS_PROPERTIES: ChartPropertyDef[] = [
    {
        key: 'independentYAxis', label: 'Independent Y', type: 'binary',
        check: (ctx) => ({
            applicable:
                (!!ctx.encodings.column?.field || !!ctx.encodings.row?.field) &&
                ctx.channelSemantics?.y?.type === 'quantitative',
        }),
    },
];

/**
 * Cross-cutting per-axis log-scale controls, injected into every
 * position-cognitive template (scatter/line/strip — never length/area marks,
 * where a zero baseline matters). Their `check` decides per render which axes
 * are eligible (continuous quantitative, wide-range data) and reports the
 * recommended default. Each is a simple on/off toggle: ON forces a log/symlog
 * scale, OFF forces linear.
 */
function makeLogScaleCheck(axis: 'x' | 'y') {
    return (ctx: OptionEvalContext): { applicable: boolean; recommendedValue?: any } => {
        const cs = ctx.channelSemantics?.[axis];
        if (!cs?.field || cs.type !== 'quantitative') return { applicable: false };
        let posMin = Infinity, posMax = -Infinity, posCount = 0, hasNegative = false;
        for (const row of ctx.data ?? []) {
            const v = row[cs.field];
            if (typeof v !== 'number' || !isFinite(v)) continue;
            if (v < 0) hasNegative = true;
            else if (v > 0) { posCount++; if (v < posMin) posMin = v; if (v > posMax) posMax = v; }
        }
        // Offer only on non-negative data with enough positive spread (≥ 3
        // orders of magnitude); log is undefined for negatives.
        const offerEligible = !hasNegative && posCount >= 5 && posMax / posMin >= 1000;
        const choice = ctx.chartProperties?.[`logScale_${axis}`];
        // The engine's recommendation survives in cs.scaleType whenever it
        // matters: an unset choice never overrides it, and a set choice wins via
        // chartProperties anyway (so recommendedValue is moot in that case).
        const recommendsLog = cs.scaleType === 'log' || cs.scaleType === 'symlog';
        return {
            applicable: offerEligible || choice === true || choice === false,
            recommendedValue: recommendsLog,
        };
    };
}

const LOG_SCALE_PROPERTIES: ChartPropertyDef[] = [
    {
        key: 'logScale_x', label: 'Log X', type: 'binary', defaultValue: false,
        check: makeLogScaleCheck('x'),
    },
    {
        key: 'logScale_y', label: 'Log Y', type: 'binary', defaultValue: false,
        check: makeLogScaleCheck('y'),
    },
];

/**
 * Cross-cutting per-axis zero-baseline controls, injected into every
 * position-cognitive template (scatter/line/strip — never length/area marks,
 * where the baseline is structurally required). Each is an on/off toggle: ON
 * anchors the axis at zero, OFF lets it fit the data range.
 *
 * The control is *passive*: it never re-derives a zero recommendation of its
 * own. The engine already decided (computeZeroDecision → cs.zero); the `check`
 * just reads that decision. To keep the UI uncluttered it offers the toggle
 * ONLY when the engine flags the choice as a genuine toss-up worth surfacing
 * (`cs.zero.uncertain === true`) — i.e. a zero-meaningful field on a position
 * mark whose data sits far enough from zero that anchoring at zero would
 * noticeably compress the view. Every other case (arbitrary types where zero is
 * meaningless, contextual data-range calls, meaningful data that already spans
 * to zero, and forced/unknown cases) is hidden, since there is nothing to
 * debate. The recommended default is the engine's own `cs.zero.zero`. Once the
 * host has set an explicit value the toggle stays visible so the choice can be
 * reverted.
 */
function makeZeroBaselineCheck(axis: 'x' | 'y') {
    return (ctx: OptionEvalContext): { applicable: boolean; recommendedValue?: any } => {
        const cs = ctx.channelSemantics?.[axis];
        if (!cs?.field || cs.type !== 'quantitative') return { applicable: false };
        const decision = cs.zero;
        if (!decision) return { applicable: false };
        const choice = ctx.chartProperties?.[`includeZero_${axis}`];
        return {
            applicable: decision.uncertain || choice === true || choice === false,
            recommendedValue: decision.zero,
        };
    };
}

/**
 * The reference line at an axis's zero (`zeroLine_x` / `zeroLine_y`), offered where the measure's data
 * crosses zero, or its stated pivot. Unset, a zero that means something is ruled as the house rules it
 * and an arbitrary one (°C, a year) is not: the recommended value follows that.
 */
function makeZeroLineCheck(axis: 'x' | 'y') {
    return (ctx: OptionEvalContext): { applicable: boolean; recommendedValue?: any } => {
        const cs = ctx.channelSemantics?.[axis];
        if (!cs?.field || cs.type !== 'quantitative') return { applicable: false };
        const pivot = cs.semanticAnnotation?.divergingMidpoint ?? 0;
        let below = false;
        let above = false;
        for (const row of ctx.data ?? []) {
            const value = Number(row?.[cs.field]);
            if (!Number.isFinite(value)) continue;
            if (value < pivot) below = true;
            if (value > pivot) above = true;
        }
        const choice = ctx.chartProperties?.[`zeroLine_${axis}`];
        return {
            applicable: (below && above) || choice === true || choice === false,
            recommendedValue: cs.zero?.zeroClass !== 'arbitrary',
        };
    };
}

const ZERO_BASELINE_PROPERTIES: ChartPropertyDef[] = [
    {
        key: 'includeZero_x', label: 'Zero X', type: 'binary',
        check: makeZeroBaselineCheck('x'),
    },
    {
        key: 'includeZero_y', label: 'Zero Y', type: 'binary',
        check: makeZeroBaselineCheck('y'),
    },
    {
        key: 'zeroLine_x', label: 'Zero line X', type: 'binary',
        check: makeZeroLineCheck('x'),
    },
    {
        key: 'zeroLine_y', label: 'Zero line Y', type: 'binary',
        check: makeZeroLineCheck('y'),
    },
];

/**
 * Cross-cutting X-axis dtype toggle, injected into banded/categorical-x
 * templates (bar, line, area, lollipop) whose category axis carries a genuine
 * *dual* interpretation: a date-like field the resolver classified as
 * `temporal` but whose distinct values also form a modest, readable set of
 * discrete labels (e.g. year-month buckets like "2010-01"). The control lets
 * the user force that axis between a continuous time scale (`temporal`) and
 * discrete bands (`nominal`). It applies to *either* position axis — x on a
 * vertical bar/line, y on a horizontal (transposed) bar/lollipop. The chosen
 * value is applied at the *encoding* level (encoding.<axis>.type) by the
 * assembler, so the whole pipeline — sorting, layout, formatting — honors the
 * override (resolveChannelSemantics treats an explicit encoding.type as
 * authoritative). See assembleVegaLite.
 *
 * Charts that qualify (a position axis is a discrete-capable band that also
 * accepts a continuous time scale).
 */
const AXIS_DTYPE_CHARTS = new Set([
    'Bar Chart', 'Line Chart', 'Area Chart', 'Lollipop Chart', 'Heatmap',
]);

/** Above this distinct-value count, discrete bands are unreadable — only the
 *  continuous time scale makes sense, so the toggle is not offered. */
const AXIS_DTYPE_MAX_CATEGORIES = 50;

function makeAxisDtypeCheck(axis: 'x' | 'y', banded: boolean) {
    return (ctx: OptionEvalContext): { applicable: boolean; recommendedValue?: any } => {
        const cs = ctx.channelSemantics?.[axis];
        if (!cs?.field) return { applicable: false };
        const values = (ctx.data ?? []).map(r => r[cs.field]);
        // Dates read as snapshots along a banded chart are drawn discrete by default; a time scale
        // stays one choice away.
        const snapshots = Boolean(cs.snapshots) || (banded && cs.type === 'temporal' && readsAsSnapshots(values));
        const recommendedValue = snapshots ? 'nominal' : 'temporal';
        // Once the user picks a value the override flips cs.type, so keep
        // the control visible on any explicit choice.
        const choice = ctx.chartProperties?.[`${axis}AxisType`];
        if (choice != null || cs.snapshots) return { applicable: true, recommendedValue };
        // Otherwise offer only the genuine dual-interpretation case: a
        // date-like axis the resolver made temporal, with a modest number of
        // distinct values so discrete bands stay readable.
        if (cs.type !== 'temporal') return { applicable: false };
        const distinct = new Set(
            (ctx.data ?? []).map(r => r[cs.field]).filter(v => v != null && v !== ''),
        );
        const dual = distinct.size >= 2 && distinct.size <= AXIS_DTYPE_MAX_CATEGORIES;
        return { applicable: dual, recommendedValue };
    };
}

function axisDtypeProperties(banded: boolean): ChartPropertyDef[] {
    return (['x', 'y'] as const).map((axis) => ({
        key: `${axis}AxisType`, label: `${axis.toUpperCase()} as`, type: 'discrete' as const,
        options: [
            { value: 'temporal', label: 'Temporal' },
            { value: 'nominal', label: 'Discrete' },
        ],
        check: makeAxisDtypeCheck(axis, banded),
    }));
}

/**
 * The reader's answer to "print the numbers on the marks?".
 *
 * A plain switch, seeded from what the house and the density already decided:
 * the compiler supplies the recommended default at assembly time (same shape as
 * `independentYAxis`), so an untouched control shows the theme's own habit and
 * flipping it is an explicit decision about *this* chart.
 *
 * Switching it on is still not a licence to overprint — it inherits the same
 * hard density ceiling the houses obey. And where that ceiling is already
 * breached the control is reported inapplicable rather than offered inert: the
 * compiler answers this from the grounded `dataLabels.possible`, so what the
 * host shows can never drift from what the compiler would do.
 */
const VALUE_LABEL_PROPERTIES: ChartPropertyDef[] = [
    {
        key: 'showValueLabels', label: 'Values', type: 'binary',
        defaultValue: false,
        // Both applicability and the recommended default are measured, not
        // guessed: they need the resolved layout (band width) and the house's
        // policy, neither of which exists this early.
        check: () => ({ applicable: false }),
    },
];

/**
 * Charts that can print one number per mark: a banded axis to key values to,
 * or wedges of a whole. Stacked bars are absent on purpose — a number at a
 * segment edge reads as the running total, and the compiler refuses to print
 * them for the same reason.
 */
const VALUE_LABEL_CHARTS = new Set([
    'Bar Chart', 'Grouped Bar Chart', 'Stacked Bar Chart', 'Lollipop Chart', 'Pyramid Chart',
    'Pie Chart', 'Donut Chart', 'Rose Chart', 'Heatmap', 'Waterfall Chart',
]);

/**
 * Attach the cross-cutting properties (faceting, log scale, axis dtype) a
 * template qualifies for, based on its channels and mark-cognitive role. Keeps
 * these options co-located with the engine that evaluates them, so a downstream
 * consumer of Flint sees a self-describing template catalog. Idempotent:
 * any property the template already declares with the same key wins.
 */
function withInjectedProperties(def: ChartTemplateDef): ChartTemplateDef {
    const hasFacetChannels = def.channels?.some(ch => ch === 'column' || ch === 'row');
    const supportsFacetAxisControl = hasFacetChannels && def.chart !== 'Sparkline';
    const isPosition = def.markCognitiveChannel === 'position' && def.channels.some((channel) => channel === 'x' || channel === 'y');
    const wantsAxisDtype = AXIS_DTYPE_CHARTS.has(def.chart);
    const extra: ChartPropertyDef[] = [
        ...(supportsFacetAxisControl ? FACET_AXIS_PROPERTIES : []),
        ...(isPosition ? LOG_SCALE_PROPERTIES : []),
        ...(isPosition ? ZERO_BASELINE_PROPERTIES : []),
        ...(wantsAxisDtype ? axisDtypeProperties(BANDED_CHART_TYPES.has(def.chart)) : []),
        ...(VALUE_LABEL_CHARTS.has(def.chart) ? VALUE_LABEL_PROPERTIES : []),
    ];
    if (extra.length === 0) return def;
    const ownKeys = new Set((def.properties ?? []).map(p => p.key));
    return {
        ...def,
        properties: [...(def.properties ?? []), ...extra.filter(p => !ownKeys.has(p.key))],
    };
}

/**
 * All chart template definitions, grouped by category.
 * Keys are category names shown in the UI, values are arrays of template definitions.
 *
 * Categories are organized by *mark family* — charts in the same group share
 * their dominant visual primitive (point, bar, line/area, etc.). This keeps
 * placement objective and the picker readable.
 */
export const vlTemplateDefs: { [key: string]: ChartTemplateDef[] } = Object.fromEntries(
    Object.entries({
        "Points":          [scatterPlotDef, marginalPlotDef, regressionDef, connectedScatterDef, rangedDotPlotDef, stripPlotDef],
        "Bars":            [barChartDef, groupedBarChartDef, stackedBarChartDef, lollipopChartDef, waterfallChartDef, ganttChartDef, bulletChartDef],
        "Distributions":   [histogramDef, densityPlotDef, ridgelinePlotDef, ecdfPlotDef, violinPlotDef, boxplotDef, pyramidChartDef, candlestickChartDef],
        "Lines & Areas":   [lineChartDef, sparklineDef, bumpChartDef, slopeChartDef, areaChartDef, streamgraphDef, rangeAreaChartDef],
        "Circular":        [pieChartDef, donutChartDef, roseChartDef, radarChartDef],
        "Tables & Maps":   [heatmapDef, vlCalendarHeatmapDef, barTableDef, kpiCardDef, tableDef, mapDef, choroplethDef],
    }).map(([category, defs]) => [category, defs.map(withInjectedProperties)]),
);

/**
 * Flat list of all Vega-Lite chart template definitions.
 */
export const vlAllTemplateDefs: ChartTemplateDef[] = Object.values(vlTemplateDefs).flat();

/**
 * Look up a Vega-Lite chart template definition by chart type name.
 */
export function vlGetTemplateDef(chartType: string): ChartTemplateDef | undefined {
    return vlAllTemplateDefs.find(t => t.chart === chartType);
}

/** Whether a host with a page draws the chart type as a table rather than its compiled spec. */
export function drawsAsTable(chartType: string): boolean {
    return vlGetTemplateDef(chartType)?.drawnAs === 'table';
}

/**
 * Get the available channels for a Vega-Lite chart type.
 */
export function vlGetTemplateChannels(chartType: string): string[] {
    return vlGetTemplateDef(chartType)?.channels || [];
}

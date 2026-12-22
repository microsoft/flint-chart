// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import type { ChartChrome } from './theme/chrome';
import type { ZeroDecision, ColorSchemeRecommendation } from './semantic-types';
import type { LabelSizingDecision } from './decisions';
import type { SemanticAnnotation, FormatSpec, DomainConstraint, TickConstraint } from './field-semantics';
import type { ColorDecisionResult } from './color-decisions';
import type { DateFormats, GeometryKind, ThemeGeometry, ThemeSpec } from './theme/types';
import type { ChartInteractionSupport, InteractionSpec } from './interaction-spec';
import type { ChartUpdate, ChartUpdateOp, UpdateTarget } from './interaction-contracts';
import type { ChartStructure, StructureContext } from './structure';
import type { ViewNode } from './views';
import type { FamilyMeasure } from './text-width';

/**
 * Core types for the chart engine library.
 * No React or UI framework dependencies — pure TypeScript.
 */

// ---------------------------------------------------------------------------
// Data Types
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Channel & Encoding
// ---------------------------------------------------------------------------

export const channels = [
    "x", "y", "x2", "y2", "id", "color", "opacity", "size", "shape", "strokeDash", "column",
    "row", "latitude", "longitude", "radius", "detail", "group",
    // Scatter 3D: the third spatial axis.
    "z",
    "open", "high", "low", "close", "angle",
    // Connected Scatter Plot: the sequence field that defines the line's
    // connection order (the trajectory), independent of the x value.
    "order",
    // KPI Card: one row per tile, no chart axes.
    "metric", "value", "goal",
] as const;

export const channelGroups: Record<string, string[]> = {
    "": ["x", "x2", "y", "y2", "latitude", "longitude", "id", "radius", "detail", "order"],
    "legends": ["color", "group", "size", "shape", "text", "opacity", "strokeDash"],
    "price": ["open", "high", "low", "close"],
    "facets": ["column", "row"],
    "kpi": ["metric", "value", "goal"],
};

/**
 * Encoding definition for a single channel, using field names directly.
 * This is the library-level encoding — no fieldID indirection.
 */
export interface ChartEncoding {
    field?: string;
    type?: "quantitative" | "nominal" | "ordinal" | "temporal";
    aggregate?: 'count' | 'sum' | 'average' | 'mean';
    sortOrder?: "ascending" | "descending";
    sortBy?: string;
    /**
     * Colour channel: a Vega scheme name (`viridis`, `redblue`), or the stops a ramp or palette runs
     * through, low end first (`["#c0392b", "#f2f2f2", "#2e75b6"]`). Wins over the theme's ramp.
     */
    scheme?: string | string[];
    /** Colour channel: run the scale the other way round. */
    reverse?: boolean;
    /** Colour channel: the value a diverging scale pivots on, for this chart (the field's `divergingMidpoint`). */
    mid?: number;
    /**
     * The extent the channel spans, `[low, high]`, in place of the data's. On the colour channel, the
     * measure extent the ramp spans. On a quantitative x or y, the frame the host prepared over every
     * state the chart will show (each date a series is re-indexed to, each frame of an animation): the
     * axis spans it, and reaches past it only for data outside, so updates move the marks, not the axes.
     */
    domain?: [number, number];
    /**
     * Colour channel: step a continuous measure into about this many classes; `0` keeps the ramp
     * continuous. `'auto'` (the default) lets Flint choose: a diverging measure a few values stretch
     * far out is classed at quantiles of its distance from the pivot, anything else stays continuous.
     */
    bins?: number | 'auto';
    /** Colour channel: colours bound to values, for this chart (the field's `colors`): `{ "Win": "#2a9d8f" }`. */
    colors?: Record<string, string>;
    /**
     * The name the channel's axis or key prints, in place of the field's; `null` prints none. A
     * theme still decides whether a key is titled at all: a name given here renames it where it is.
     */
    title?: string | null;
    /**
     * `false` hides this channel's axis: its labels, ticks, line and title (gridlines stay the theme's
     * call). Where the axis carried the field's unit, it moves to the value labels or the deck.
     */
    axis?: boolean;
    /** `false` hides this axis's tick labels only; ticks, line and title stay. */
    labels?: boolean;
}

/**
 * An encoding value that allows either a single encoding or an array of
 * encodings (static series). Array form is only valid on measure channels
 * (y, x-as-measure) where all fields resolve to quantitative.
 *
 * When an array is provided, the assembler folds (unpivots) the specified
 * fields into a long-form representation with a synthesized key column
 * (for color/legend) and value column (for the measure axis).
 */
export type EncodingValue = ChartEncoding | ChartEncoding[];

/**
 * Shorthand for a channel encoding: a bare field-name string is treated as
 * `{ field: <string> }`. This lets callers write `{ x: "weight" }` instead of
 * `{ x: { field: "weight" } }` to keep simple specs terse (e.g. for demos).
 *
 * Shorthands are also accepted inside static-series arrays, so
 * `{ y: ["sales", "profit"] }` expands to `[{ field: "sales" }, { field: "profit" }]`.
 */
export type EncodingShorthand = string;

/**
 * Channel value as accepted in raw user input, before shorthand normalization.
 * Normalized to {@link EncodingValue} by `normalizeEncodingShorthand`.
 */
export type RawEncodingValue =
    | ChartEncoding
    | EncodingShorthand
    | (ChartEncoding | EncodingShorthand)[];

/**
 * Metadata produced by static series normalization.
 * Captures the original multi-field intent so backends can emit
 * appropriate legend labels and the pipeline can short-circuit
 * series counting.
 */
export interface StaticSeriesMetadata {
    /** Which channel had the array encoding ('y' or 'x') */
    channel: string;
    /** Original field names from the array entries */
    fields: string[];
    /** Synthetic column name for the series discriminator */
    keyColumn: string;
    /** Synthetic column name for the measure values */
    valueColumn: string;
}

// ============================================================================
// Phase 0: Semantic Resolution Types
// ============================================================================

/**
 * Everything Phase 0 decides for a single channel.
 *
 * Combines the original ChartEncoding (user intent) with resolved
 * decisions derived from semantic type, data values, and channel context.
 * All downstream phases (layout, assembly, instantiation) read this —
 * no nested FieldSemantics reference needed.
 */
export interface ChannelSemantics {
    // --- Identity ---
    /** Field name bound to this channel */
    field: string;
    /** The semantic annotation for this field */
    semanticAnnotation: SemanticAnnotation;

    // --- Encoding type ---
    /**
     * Final encoding type for this channel.
     * Resolved from semantic type + data characteristics + channel rules.
     */
    type: 'quantitative' | 'nominal' | 'ordinal' | 'temporal';
    /**
     * A position axis of dates drawn as a row of snapshots: discrete bands, one per date, because
     * the dates are few or sparse along a banded chart. Every band keeps its name: the axis never
     * thins its labels to round dates.
     */
    snapshots?: boolean;

    // --- Formatting ---
    /** Axis/legend number format */
    format?: FormatSpec;
    /** Tooltip format (typically higher precision) */
    tooltipFormat?: FormatSpec;
    /**
     * Temporal format string (temporal fields on any channel).
     * E.g., "%Y", "%b %d", "%H:%M".
     */
    temporalFormat?: string;
    /** Written clock field, separate from its position when also used as a category. */
    clockSource?: string;

    // --- Aggregation ---
    /** Default aggregate function when used as a measure */
    aggregationDefault?: 'sum' | 'average';

    // --- Scale ---
    /**
     * Zero-baseline decision (positional quantitative channels only).
     * Present only on 'x' and 'y' channels with type 'quantitative'.
     */
    zero?: ZeroDecision;
    /** Scale type — log/symlog only when the chart asks (chartProperties.logScale_x/_y). */
    scaleType?: 'linear' | 'log' | 'sqrt' | 'symlog';
    /** Whether to apply "nice" rounding to domain endpoints */
    nice?: boolean;
    /** Domain bounds constraint */
    domainConstraint?: DomainConstraint;
    /** Tick mark constraints */
    tickConstraint?: TickConstraint;

    // --- Ordering ---
    /**
     * Canonical ordinal sort order for this field's values.
     * E.g., month names, day-of-week, quarters.
     */
    ordinalSortOrder?: string[];
    /** Whether the canonical order is cyclic (wraps around) */
    cyclic?: boolean;
    /** Whether the axis should be reversed (e.g., Rank: 1 at top) */
    reversed?: boolean;
    /** Default sort direction */
    sortDirection?: 'ascending' | 'descending';

    // --- Color ---
    /** Color scheme recommendation (color channel only) */
    colorScheme?: ColorSchemeRecommendation;

    // --- Histogram ---
    /** Whether this field benefits from binning */
    binningSuggested?: boolean;

    // --- Stacking ---
    /** Whether values can be stacked, and how */
    stackable?: 'sum' | 'normalize' | false;
}

/** Phase 0 output: one entry per channel. */
export type SemanticResult = Record<string, ChannelSemantics>;

// ============================================================================
// Phase 1: Layout Types
// ============================================================================

/**
 * How the template's primary mark encodes its quantitative value
 * on the positional (value) axis.
 *
 * Grounded in perceptual accuracy ranking:
 *   1. Position along a common scale — most accurate
 *   2. Length from a shared baseline
 *   3. Area
 *   4. Color saturation / luminance
 *
 * Drives zero-baseline, scale tightness, and compression behavior.
 */
export type MarkCognitiveChannel = 'position' | 'length' | 'area' | 'color';

/**
 * Template's layout intent — returned by declareLayoutMode().
 */
/** How a banded axis spaces its bands; its span is the step times the bands it spans. */
export type BandAxisShape =
    | { scale: 'band'; nested: boolean }
    | { scale: 'point'; padding: number };

export interface LayoutDeclaration {
    /**
     * Which axes allocate fixed bands per data position.
     * Banded axes use the spring model; non-banded use gas pressure.
     */
    axisFlags?: {
        x?: { banded: boolean };
        y?: { banded: boolean };
    };

    /**
     * Resolved encoding types after any template-driven type conversion.
     * E.g., detectBandedAxis may convert Q→O for a bar chart axis.
     * These override the Phase 0 decisions for layout purposes.
     */
    resolvedTypes?: Record<string, 'nominal' | 'ordinal' | 'quantitative' | 'temporal'>;

    /**
     * Template-specific overrides to layout parameters.
     */
    paramOverrides?: Partial<AssembleOptions>;

    /** Tick label decisions a template makes for an axis it labels itself; the plan holds them as given. */
    axisLabels?: Partial<Record<'x' | 'y', { fontSize?: number; angle?: number }>>;

    /**
     * How a banded axis spaces its bands, where it is not the default (a band scale,
     * nested when the axis steps per group): a point scale inset from the plot edges,
     * or a band whose offset channel does or does not nest within each band.
     */
    bandAxes?: Partial<Record<'x' | 'y', BandAxisShape>>;

    /**
     * Which axes use binned encoding (e.g. histogram).
     * The assembler auto-detects this from template.encoding if not set.
     */
    binnedAxes?: Record<string, boolean | { maxbins?: number }>;

    /**
     * Treat a discrete `color` field as an axis-grouping field for sizing,
     * even though the template uses the `color` channel rather than `group`.
     * When set, computeLayout sizes the discrete axis per-band (xStepUnit
     * 'group') and budgets the band step across categories, so the chart does
     * not balloon and each sub-lane shrinks as the subgroup count grows.
     * Used by charts (e.g. boxplot) that dodge by color via an explicit offset.
     */
    colorActsAsGroup?: boolean;

    /**
     * Override the number of sub-lanes the grouping field reserves per band.
     * When unset, computeLayout uses the global distinct count of the group
     * field. Templates that render `local` (compact) dodge set this to the
     * per-band max cardinality (`maxPerBand`) so the band is budgeted for only
     * as many lanes as the busiest band actually uses.
     */
    groupLaneCount?: number;

    /**
     * Custom overflow strategy for deciding which discrete values to keep
     * when a channel overflows. If not provided, the default strategy is used.
     *
     * @param channel       The overflowing channel ('x', 'y', 'color', etc.)
     * @param fieldName     The field on that channel
     * @param uniqueValues  All unique values in the data for that field
     * @param maxToKeep     Maximum number of values that fit
     * @param context       Abstract context with data and channel info
     * @returns             The values to keep (in display order)
     */
    overflowStrategy?: OverflowStrategy;
}

/**
 * Custom overflow strategy function type.
 * Returns the values to keep when a channel has too many discrete values.
 */
export type OverflowStrategy = (
    channel: string,
    fieldName: string,
    uniqueValues: any[],
    maxToKeep: number,
    context: OverflowStrategyContext,
) => any[];

/** Context passed to overflow strategy functions. */
export interface OverflowStrategyContext {
    /** Full data table */
    data: any[];
    /** Per-channel semantic info */
    channelSemantics: Record<string, ChannelSemantics>;
    /** Original user encodings (for sort info) */
    encodings: Record<string, ChartEncoding>;
    /** Mark types present in the template */
    allMarkTypes: Set<string>;
}

/**
 * Per-channel maximum values that can fit on the canvas.
 *
 * Computed once by `computeChannelBudgets` using the most conservative
 * assumptions (minStep, minSubplotSize, maxStretch).  Passed to
 * `filterOverflow` so it only needs to decide *which* values to keep
 * and filter rows — no layout math.
 *
 * Pipeline:  computeChannelBudgets → filterOverflow → computeLayout
 */
export interface ChannelBudgets {
    /** Maximum discrete values to keep per channel.
     *  Channels not present here are uncapped (`Infinity`). */
    maxValues: Record<string, number>;
    /** Facet grid decision (if facet channels exist) */
    facetGrid?: FacetGridResult;
}

/** A scrollable window over an ordered positional category domain. */
export interface CategoryViewport {
    /** Positional channel controlled by this viewport. */
    channel: 'x' | 'y';
    /** Source field whose values define the category domain. */
    field: string;
    /** Complete display order, before the static fallback window is applied. */
    orderedValues: any[];
    /** Number of categories shown in an interactive window at the minimum valid step. */
    visibleCount: number;
    /** Total number of categories in the ordered domain. */
    totalCount: number;
}

/** Result of overflow filtering. */
export interface OverflowResult {
    /** Data after removing overflow rows */
    filteredData: any[];
    /** Nominal value counts per channel (post-overflow) */
    nominalCounts: Record<string, number>;
    /** Detailed truncation info for overflow styling */
    truncations: TruncationWarning[];
    /** Warning messages for the UI */
    warnings: ChartWarning[];
    /** Positional category windows that an interactive host can navigate. */
    viewports: CategoryViewport[];
}

/**
 * Result of facet grid computation (from computeFacetGrid).
 *
 * Decides the visual grid layout (including column-only wrapping)
 * and the maximum number of unique values to keep per facet channel.
 *
 * Pipeline:  computeFacetGrid → filterOverflow (uses caps) → computeLayout (uses grid)
 */
export interface FacetGridResult {
    /** Visual columns per row (after wrapping for column-only) */
    columns: number;
    /** Visual rows (after wrapping for column-only) */
    rows: number;
    /** Max unique values to keep for the column channel */
    maxColumnValues: number;
    /** Max unique values to keep for the row channel */
    maxRowValues: number;
}

/**
 * Describes one axis that was truncated due to overflow.
 */
export interface TruncationWarning {
    /** Severity level for UI display */
    severity: 'warning';
    /** Machine-readable code */
    code: 'overflow';
    /** Human-readable message */
    message: string;
    /** Which channel overflowed ('x', 'y', 'color', etc.) */
    channel: string;
    /** Field name on the overflowing axis */
    field: string;
    /** Values retained (in display order) */
    keptValues: any[];
    /** Number of items omitted */
    omittedCount: number;
    /** Placeholder string to append to the axis domain */
    placeholder: string;
}

/**
 * Phase 1 output: all layout decisions.
 *
 * LayoutResult is **target-agnostic** — it describes abstract dimensions
 * and step sizes that any rendering backend can consume.  It is the
 * backend's responsibility to translate these values into its own
 * coordinate system:
 *
 *   subplotWidth / subplotHeight
 *     The intended data-area (plot area) size in pixels.  This does NOT
 *     include axis labels, titles, legends, or margins.  Each backend
 *     must add its own margins/padding around this area.
 *
 *   xStep / yStep
 *     Pixel distance per discrete position on each axis.  A backend
 *     rendering bars should derive bar width from step and stepPadding.
 *     VL uses `width: {step: N}` natively; ECharts must compute
 *     explicit barWidth / barCategoryGap.
 *
 *   stepPadding
 *     Fraction of each step reserved for inter-category spacing (0–1).
 *     Usable bar width = step × (1 − stepPadding).
 *
 *   facet (columns / rows / subplot sizes)
 *     When faceting is active, the subplot dimensions are already
 *     divided for the facet grid.  Each backend is responsible for
 *     facet wrapping (e.g. column-only → wrapped rows), panel
 *     positioning, header labels, and shared/per-panel axis titles.
 *
 * Backends should NOT modify LayoutResult.  They read it and translate
 * to their native format (VL encoding props, ECharts grid/axis config, etc.).
 */
export interface LayoutResult {
    /** Final subplot width in px (after stretch) */
    subplotWidth: number;
    /** Final subplot height in px (after stretch) */
    subplotHeight: number;

    /** Computed step size for X axis (px per discrete position) */
    xStep: number;
    /** Computed step size for Y axis (px per discrete position) */
    yStep: number;

    /** Whether the step size is per-item or per-group. */
    xStepUnit?: 'item' | 'group';
    yStepUnit?: 'item' | 'group';

    /** Whether each step was blended toward the room the plot has (`bandStepFit`), so it moves with what that room reserves. */
    xStepFitted?: boolean;
    yStepFitted?: boolean;
    /**
     * Where the names stand above their bars: whether the y bands, held to their least step, stay
     * within the stretch the canvas allows.
     */
    rowNamesAboveFit?: boolean;
    /** Target plot aspect ratio (width ÷ height) from banking or explicit `equalAxes`, for continuous x/y plots. */
    idealAspect?: number;

    /** Number of banded continuous items on each axis (0 if not banded-continuous) */
    xContinuousAsDiscrete: number;
    yContinuousAsDiscrete: number;

    /** Number of nominal/ordinal items on each axis */
    xNominalCount: number;
    yNominalCount: number;

    /** Label sizing decisions per axis */
    xLabel: LabelSizingDecision;
    yLabel: LabelSizingDecision;

    /**
     * Canvas-adaptive header font size (px) for axis titles and chart title.
     * Derived from the backend's `baseTitleFontSize`, scaled subtly with the
     * (sub)plot size. Backends should use this instead of hardcoded constants.
     */
    titleFontSize: number;
    /**
     * Canvas-adaptive font size (px) for legend entries. Slightly smaller than
     * {@link titleFontSize}. Backends should use this for legend text.
     */
    legendFontSize: number;
    /**
     * The tick-label ceiling the canvas allowed before any band shrank its names: below the
     * backend's base on a small (sub)plot. A tick size under it was shrunk for crowded bands.
     */
    tickBase?: number;

    /** Facet layout (if applicable) */
    facet?: {
        columns: number;
        rows: number;
        subplotWidth: number;
        subplotHeight: number;
    };

    /**
     * Gap between facet panels in px, as set by the backend.
     * Backends use this to configure their own spacing
     * (VL config.facet.spacing, ECharts GAP, etc.).
     */
    effectiveFacetGap: number;

    /**
     * Inter-category padding fraction (0–1) used by the layout engine.
     * Renderers (especially ECharts) should use this to size bars:
     *   barWidth = step × (1 − stepPadding)
     */
    stepPadding: number;

    /** Items truncated due to overflow */
    truncations: TruncationWarning[];

    /** How each dimension and step came to its value, stage by stage. */
    trace?: LayoutTrace;
}

/** One stage a value passed through: the rule applied, what it read, and the value it left. */
export interface PlanStage {
    rule: string;
    value: number | string;
    /** The numbers the rule read, by name. */
    read?: Record<string, number | string | boolean | undefined>;
    /** What the rule did with them, where the value alone does not say. */
    note?: string;
}

/** The plot's width and height and each axis's step, stage by stage. */
export interface LayoutTrace {
    width: PlanStage[];
    height: PlanStage[];
    xStep: PlanStage[];
    yStep: PlanStage[];
}

// ============================================================================
// Phase 2: Instantiation Types
// ============================================================================

/**
 * Context passed to template instantiate() and to the shared assembler's
 * Phase 2 logic. Combines semantic decisions, layout results, and original
 * inputs.
 */
/** What a template reads to size its plot in the plan. */
export type PlotPlanContext = Pick<InstantiateContext, 'layout' | 'canvasSize' | 'assembleOptions' | 'channelSemantics' | 'table' | 'fullTable' | 'semanticTypes' | 'chartProperties' | 'measureText'> & {
    /** Original user-level encodings, where the plan has them. */
    encodings?: Record<string, ChartEncoding>;
    /** The room the title, keys and axes take round the plot, where the plan measured it (a template that `fillsCanvas`). */
    reserve?: { width: number; height: number };
};

/** What a template reads to plan its views: the plot the plan sized and the gap it keeps between facet panels. */
export type ViewPlanContext = PlotPlanContext & {
    plot: { width: number; height: number };
    spacing: number | { row: number; column: number };
    /** The title each encoded channel prints, where it prints one. */
    titles: Partial<Record<string, string>>;
    /** The columns a facet on the column field alone wraps into. */
    facetColumns: number;
    /** How far a panel's y ruler labels hang past its top and bottom together; rows stacked by the template keep it between them. */
    rulerOverhang: number;
};

export interface InstantiateContext {
    /** Per-channel semantic decisions (Phase 0) */
    channelSemantics: Record<string, ChannelSemantics>;

    /** Layout decisions (Phase 1) */
    layout: LayoutResult;

    /** The plot the plan sized; a template that sets its own size draws at this one. */
    plot?: { width: number; height: number };
    /** The views the plan stated, where the template plans them; it draws their sizes and gaps. */
    views?: ViewNode;
    /** How wide text is in the family the chart's text is set in, as the plan measures it. */
    measureText?: FamilyMeasure;

    /** The data table (array of row objects, post-overflow filtering) */
    table: any[];

    /**
     * The full data table (array of row objects, BEFORE overflow filtering).
     *
     * `table` may have categories silently dropped by `filterOverflow` to
     * fit the canvas. Templates that need an honest view of the raw data
     * — e.g. a "top-N + Others" rollup, an annotation that summarizes
     * what wasn't shown, or a sparkline reference — should read from
     * `fullTable` instead.
     *
     * Optional for backwards-compatibility; backends that don't set it
     * fall back to `table`.
     */
    fullTable?: any[];

    /** Resolved VL encoding objects (built by assembler from Phase 0 decisions) */
    resolvedEncodings: Record<string, any>;

    /** Original user-level encodings */
    encodings: Record<string, ChartEncoding>;

    /** User-configured chart properties */
    chartProperties?: Record<string, any>;

    /**
     * The house's geometry for this chart type, already merged from its common
     * profile and any per-chart specialisation, and filtered to the shapes this
     * template declares.
     *
     * Templates read it when the geometry changes what is *built* rather than
     * how it is painted — whether a line carries dots, how wide a bar's band is
     * — because those cannot be restyled onto a finished spec.
     */
    geometry?: ThemeGeometry;

    /** Static series metadata (present when input used array-valued encoding) */
    staticSeries?: StaticSeriesMetadata;

    /**
     * Base (target) chart dimensions — the size layout aims for before
     * pressure-driven stretch. This is the resolved `chart_spec.baseSize`
     * (NOT the hard ceiling). The ceiling is `baseSize × maxStretchX/Y`,
     * available via `assembleOptions.maxStretchX` / `maxStretchY`.
     */
    canvasSize: { width: number; height: number };

    /** Field name → semantic type (string or enriched annotation) */
    semanticTypes: Record<string, string | SemanticAnnotation>;

    /** Chart type name */
    chartType: string;

    /** The names the chart prints for fields, where the author gave some. */
    fieldDisplayNames?: Record<string, string>;

    /** Assembly options (layout tuning parameters from the caller) */
    assembleOptions?: AssembleOptions;

    /**
     * Backend-agnostic color decisions.
     * Computed once per chart from semantic + layout context and reused
     * by all backends to map into their native color configuration.
     */
    colorDecisions?: ColorDecisionResult;
}



// ---------------------------------------------------------------------------
// Chart Template
// ---------------------------------------------------------------------------

/**
 * The minimal, render-time context an option's applicability check reads.
 *
 * Shared by both option families so they use one predicate convention:
 *   - `ChartPropertyDef.check` (Category A, data-aware properties)
 *   - `EncodingActionDef.isApplicable` (Category B, encoding actions)
 *
 * `encodings` is always present (it's all a host needs to gate an encoding
 * action). The remaining fields are populated by the compiler during assembly
 * and let data-aware *properties* inspect the actual values + resolved
 * semantics; a predicate that only reads `encodings` (e.g. "is color bound?")
 * works with the bare `{ encodings }` a host can build on its own.
 */
export interface OptionEvalContext {
    /** User-level encodings (channel → field binding). Always present. */
    encodings: Record<string, ChartEncoding>;
    /** Per-channel semantic decisions (Phase 0). Present during assembly. */
    channelSemantics?: Record<string, ChannelSemantics>;
    /** Full (pre-overflow) data rows, for data-aware preconditions. */
    data?: any[];
    /** Current user-set chart property overrides. */
    chartProperties?: Record<string, any>;
}

/**
 * Defines a configurable property for a chart template.
 * Describes the value domain; the app decides how to render it.
 */

/** The value-domain variants a property can take (the discriminated arm). */
export type ChartPropertyVariant =
    | { type: 'continuous'; min: number; max: number; step?: number; defaultValue?: number }
    | { type: 'discrete';  options: { value: any; label: string }[]; defaultValue?: any }
    | { type: 'binary';    defaultValue?: boolean };

/**
 * The renderable descriptor of a property: its identity, label, and value
 * domain. This is the part a host needs to draw a control, and it is shared
 * verbatim by both sides of the Flint↔host boundary:
 *
 *   - `ChartPropertyDef`  = `ChartProperty` + the applicability *rule* (`check`)
 *   - `ChartOption`       = `ChartProperty` + the resolved *answer* (`applicable`/`value`)
 *
 * Keeping the descriptor common means the template definition and the resolved
 * option never drift in shape; they differ only by rule-vs-answer.
 */
export type ChartProperty = {
    key: string;
    label: string;
} & ChartPropertyVariant;

export type ChartPropertyDef = ChartProperty & {
    /**
     * The single applicability check for this property, co-located with it so a
     * reader sees *why* an option is offered without digging into the compiler.
     * Pure — reads only `OptionEvalContext` — and returns:
     *   - `applicable`: is this property worth offering for the current spec +
     *     data? It subsumes both structural gates (a channel is bound, e.g.
     *     `!!ctx.encodings.color?.field`) and data-aware ones (a wide-range axis,
     *     an additive single-sign measure, …). A property with no `check`
     *     is always offered.
     *   - `recommendedValue` (optional): the engine's suggested default, used to
     *     seed the control when the host hasn't set an explicit value.
     *
     * Because it requires no live data to answer a structural check, a static
     * host (the encoding-shelf popover) can call it with just `{ encodings }`;
     * a data-aware property then reports `applicable: false` there — surfacing
     * only in the data-aware quick-config bar — without needing a separate flag.
     */
    check?: (ctx: OptionEvalContext) => { applicable: boolean; recommendedValue?: any };
    /**
     * Values a discrete property takes beside its options — a map's boundaries, as a file of its
     * own — kept as given where this test accepts them. Any other value not among the options is
     * dropped for the default, with a warning that quotes `acceptsLabel`.
     */
    accepts?: (value: unknown) => boolean;
    /** What `accepts` takes, for the warning when a value is neither an option nor that. */
    acceptsLabel?: string;
};

/**
 * A chart property descriptor annotated with its applicability and resolved
 * value for a *specific* spec + dataset. Produced by `getChartOptions` (and
 * carried on the assembled spec under `_options`).
 *
 * This is the contract between Flint and any host (Data Formulator, an AI agent,
 * another renderer):
 *
 *   - `applicable` — did this property pass its precondition for this render?
 *     Each property answers via its own `check`: structural ones (e.g. stack
 *     mode) are applicable when their channel is bound; data-aware ones (e.g.
 *     per-axis log scale, faceted independent y) only when the data warrants it
 *     (wide-range continuous axis, faceted quantitative y, …). A host should
 *     surface a control only when it is applicable; passing a non-applicable
 *     property to the compiler is accepted but silently ignored.
 *   - `value` — the value Flint will actually use: the host's explicit choice
 *     (from `chart_spec.chartProperties[key]`) when set, otherwise the engine's
 *     recommended default. Hosts seed their control from this so an "auto"
 *     recommendation (e.g. log on a 10⁶× axis) is reflected without the host
 *     having to recompute it.
 *
 * A `ChartOption` shares the renderable `ChartProperty` descriptor with the
 * template def but carries the *answer* (`applicable`/`value`) instead of the
 * *rule* (`check`). That keeps it a resolved, serializable view a host consumes
 * across the spec/JSON boundary (Python path included), where the rule function
 * wouldn't survive anyway.
 */
export type ChartOption = ChartProperty & {
    /** Did this property pass its precondition for the current spec + data? */
    applicable: boolean;
    /** Explicit host choice if set, otherwise the engine's recommended default. */
    value: any;
};


/**
 * Defines a "quick action" whose effect is an **encoding transform** (Category B):
 * sort, color scheme, aggregate, type, orientation (x↔y swap), etc.
 *
 * These operate at a different pipeline stage than ChartPropertyDef:
 *
 *   Category B (this type):  (encoding + override) ──► transformed encoding ──► assemble ──► spec
 *                                         └──── set() ────┘
 *   Category A (properties): encoding ──► assemble ──► spec ──► (props tweak spec in instantiate)
 *
 * An encoding action transforms the *input* to assembly, so the full pipeline
 * (semantic resolution → overflow → layout → assembly) re-runs on the result.
 * That is exactly why structural options must live here: sort changes which
 * categories survive overflow, aggregate changes the data values, orientation
 * changes which axis is banded — none of which can be faked by patching the
 * assembled spec afterwards. ChartPropertyDef, by contrast, only overrides the
 * already-assembled spec and is limited to visual decoration (cornerRadius,
 * opacity, curve, donut hole).
 *
 * Storage = override, not encoding state. The action's value is stored by the
 * host as a *configuration override* (exactly like a chart property), keyed by
 * `key` inside `chart_spec.chartProperties`. The encoding map (the encoding
 * shelf's state) is left untouched. The compiler — not the host — applies the
 * override at assemble time:
 *
 *   transformedEncodings = set(currentEncodings, chartProperties[key])
 *
 * So Flint always sees just "override value + current encoding" and composes
 * them; it never mutates persistent encoding state. (See applyEncodingOverrides.)
 *
 *   get(encodings)        → derive the control's displayed value from the base
 *                           encodings when no override is set
 *   set(encodings, value) → compose: return the encodings with the override applied
 *
 * `set` is declarative: it returns what the encodings should be after the
 * override, not a list of imperative operations. Any transform — changing one
 * property, swapping two channels, clearing a channel — is just "produce a new
 * map", so there is no operation taxonomy to grow.
 *
 * `dependencies` declares which encoding channels the override is computed
 * against. It is a pure declaration consumed by the *host*: when the user edits
 * one of these channels in the encoding shelf, the host clears (resets) the
 * override so a stale value can't linger. Flint never resets — reset is host
 * logic; Flint only ever composes override + current encoding.
 *
 * The control shape mirrors ChartPropertyDef so the host can reuse the same
 * renderers; only the pipeline stage differs (encoding transform vs spec tweak).
 */
export type EncodingActionDef = {
    key: string;
    label: string;
    /**
     * Channels this override is computed against. When the host detects an edit
     * to any of these channels in the encoding shelf, it resets this override to
     * default. Pure declaration — Flint itself never reads this for composition.
     */
    dependencies?: string[];
    /** How to render the control (same value domains as ChartPropertyDef). */
    control:
        | { type: 'continuous'; min: number; max: number; step?: number }
        | { type: 'discrete';  options: { value: any; label: string }[] }
        | { type: 'binary' };
    /**
     * Optional applicability predicate — the single gate for whether this action
     * is offered. It reads the shared `OptionEvalContext`; in practice an action
     * only needs `ctx.encodings`, so it subsumes both channel-assignment checks
     * (is a channel bound? e.g. `!!ctx.encodings.color?.field`) and type checks
     * (e.g. Sort needs a discrete category axis, so it must not appear on a
     * purely temporal/quantitative chart). Pure. Defaults to always-applicable.
     */
    isApplicable?: (ctx: OptionEvalContext) => boolean;
    /** Derive the displayed control value from the base encodings map (pure). */
    get: (encodings: Record<string, ChartEncoding>) => any;
    /** Compose: return the encodings with this override value applied (pure). */
    set: (encodings: Record<string, ChartEncoding>, value: any) => Record<string, ChartEncoding>;
};

/**
 * A chart-type transition: a pivot state that re-views the same data as a
 * *sibling* chart type. Unlike orientation/role/series moves (which stay within
 * one template), a transition changes `chartType` and, optionally, re-routes one
 * field across channels. It is the "chart type as another group coordinate"
 * generator (see design doc §4.6). Examples: Grouped Bar ↔ Stacked Bar (the
 * dodge series moves between `group` and `color`), Scatter ↔ Strip/Jitter (a
 * discrete `color` swaps onto the `x` category axis).
 */
export interface PivotTransition {
    /** Target chart type to render as. Must be a registered sibling template. */
    to: string;
    /** State label shown in the pivot control (e.g. 'Stacked', 'Grouped', 'Jitter'). */
    label: string;
    /**
     * Optional channel re-route applied before switching templates.
     * - `move`: source field → target channel; source channel cleared (target must be empty).
     * - `swap`: exchange the fields on the two channels (or spill the displaced
     *   field to a third channel — see `spill`).
     *
     * `from` may be a literal channel name or the sentinel `'series'`, which
     * resolves at runtime to whichever grouping channel (`color`/`column`/`row`/
     * `group`) currently holds the discrete series field.
     */
    route?: { from: string; to: string; mode?: 'move' | 'swap'; spill?: string };
    /** Only offer when the routed source field is discrete (nominal/ordinal). */
    requireDiscreteSource?: boolean;
    /** Only offer when the routed source field's distinct count is within this budget. */
    maxSourceCardinality?: number;
    /**
     * Only offer when the *domain* position axis (the non-measure x/y) carries an
     * ordered type — `temporal` or `ordinal`, never plain `nominal`. This is the
     * hard gate for bar → line/area: you may not connect unordered categories.
     * Per the design decision, order is taken from the resolved encoding type
     * (derived from the semantic type), NOT inferred from sort state.
     */
    requireOrderedAxis?: boolean;
    /**
     * Only offer when every value on the *measure* position axis is ≥ 0. The gate
     * for part-to-whole / filled siblings (pie, area) where a negative magnitude
     * would misread.
     */
    requireNonNegative?: boolean;
    /**
     * Only offer when the *domain* axis distinct count is within this budget — the
     * low-cardinality guard for pie/rose (few slices) and line → bar (few ticks).
     */
    maxCategoryCardinality?: number;
    /**
     * Only offer when NO discrete series channel (color/group/column/row) is bound
     * — the single-series guard for a part-to-whole pie/donut.
     */
    requireNoSeries?: boolean;
    /**
     * Only offer when a discrete series channel (color/group/detail/column/row) IS
     * bound — the multi-series guard for small-multiple siblings (e.g. Line →
     * Sparkline needs a series to make one strip per category).
     */
    requireSeries?: boolean;
    /**
     * Only offer when BOTH position axes (x and y) are measures (quantitative or
     * aggregated) — the guard for a fitted trend (Scatter → Regression): a
     * regression line is meaningless over a nominal/category axis.
     */
    requireBiaxialMeasure?: boolean;
    /**
     * Only offer when the `size` channel is NOT bound — keeps a fitted-trend
     * sibling (Regression) to a clean 2-variable scatter rather than layering it
     * over a bubble chart.
     */
    requireNoSize?: boolean;
    /**
     * After routing, force the *domain* (non-measure) position axis onto this
     * channel, swapping `x`/`y` wholesale if it currently sits on the other. Used
     * for bar → line/area: a *horizontal* bar carries the ordered/temporal domain
     * on `y`, but a line pins time to the horizontal, so the transition must
     * re-orient to `x` (otherwise you get a nonsensical vertical line chart).
     */
    orientDomainAxis?: 'x' | 'y';
}

/**
 * Declarative pivot configuration carried by a chart template. Each generator
 * declares its *permissible transformation domain* compactly — the candidate
 * swap pairs, the shiftable channels, the sibling chart types — and the compiler
 * filters those candidates lazily against the actual encodings + data (type
 * compatibility, channel availability, cardinality budgets) when assembling. See
 * core/pivot.ts for the enumeration/composition semantics.
 */
export interface PivotDef {
    /** Override key the host stores the chosen state id under. Default `'pivot'`. */
    key?: string;
    /** Human label for the control. Default `'View'`. */
    label?: string;
    /**
     * τ (transpose): axis-slot pairs that may be exchanged *wholesale* — the
     * orientation/flip generator. Each pair (typically `['x','y']`) swaps the two
     * channels' full encodings, so it is profile-agnostic (a bar's category↔measure
     * flip, a scatter's measure↔measure flip, a heatmap's dimension↔dimension flip
     * all read the same). It is suppressed only when a continuous-temporal position
     * axis must stay horizontal (line/area). Because both slots stay occupied, a
     * transpose can never violate a must-present constraint. A template that should
     * never flip (e.g. a line, to avoid a vertical line chart) simply omits this.
     * Ids/labels: `flip:x-y` / `τ_x↔y`. Default none.
     */
    transpose?: string[][];
    /**
     * σ (permute): permutable *blocks* of channels whose *fields* may be reordered
     * among themselves — distinct from {@link transpose}, this reassigns a field to
     * a compatible channel rather than flipping two slots. The compiler enumerates
     * the within-block pairings and admits an *axis ↔ auxiliary* swap only when the
     * two ends share a profile (the Young-block rule of the design doc §3.6.1):
     *   - measure ↔ measure, on position marks only — a quantitative field trades a
     *     precise position axis for a demoted `color`/`size` channel (scatter);
     *   - category ↔ discrete `color` — a banded axis dimension trades places with
     *     the legend series (bars).
     * `x↔y` is NOT a permute (it is a {@link transpose}); pure auxiliary↔auxiliary
     * pairs (e.g. `color↔size`) are not offered. Order within a block is irrelevant;
     * ids/labels canonicalize each pair (`swap:x-color` / `σ_x↔color`). Default none.
     */
    permute?: string[][];
    /**
     * γ (shift): grouping channels the single discrete *series* field may be
     * routed across — typically `['color','group','column','row']`. The compiler
     * filters to channels the template actually declares, that are empty, and
     * within the per-channel cardinality budget. This is what unifies stacked /
     * grouped / faceted presentations as states of one template. Default none.
     */
    shift?: string[];
    /** Max distinct categories for a facet split to be offered. Default 12. */
    facetBudget?: number;
    /**
     * θ (chart-type transition): sibling chart types to consider re-rendering the
     * same data as (e.g. Grouped Bar ↔ Stacked Bar, Scatter ↔ Jitter). Each
     * admitted transition becomes one extra state in the orbit. Default none.
     */
    transitions?: PivotTransition[];
}

/**
 * Chart template definition — pure data, no UI/icon dependencies.
 * This is the reusable core that defines chart structure, encoding channels,
 * and processing logic.
 *
 * Three-phase pipeline hooks:
 *   1. declareLayoutMode — declare axis flags, type overrides, param overrides
 *   2. instantiate — build final spec from resolved encodings + layout
 */
/** What a chart draws past its plot on each side, in px, and whether it fills the plot itself. */
export interface PlotOverhang {
    left: number;
    right: number;
    top: number;
    bottom: number;
    /** The marks fill the plot, as a pie or a radar does: no corner of it is free for a key. */
    fills?: boolean;
    /**
     * Where the marks stand, as boxes in plot px from its top-left, where the chart's axes do not
     * say (a map's projected points and regions): a key inside the plot takes a corner none covers.
     */
    marks?: ReadonlyArray<{ x: number; y: number; width: number; height: number }>;
    /**
     * Points at their place in plot px (a map's, projected), each with its value as a share of the
     * size field's largest where the points are sized: the plan draws each at the size its scale gives.
     */
    points?: ReadonlyArray<{ x: number; y: number; share?: number }>;
}

export interface ChartTemplateDef {
    /** Display name of the chart type, e.g. "Scatter Plot" */
    chart: string;
    /** Vega-Lite spec skeleton (mark + encoding structure) */
    template: any;
    /** Which encoding channels are available for this chart */
    channels: string[];

    /**
     * What this chart type offers to interaction presets: the marks that resolve
     * to data, the drag regions, the navigable and reorderable axes, the legend,
     * the discrete axis labels, the index axis. Absent means the chart type
     * supports no interaction.
     */
    interactionSupport?: ChartInteractionSupport;

    /**
     * How the primary mark encodes its quantitative value.
     * Determines zero-baseline, scale tightness, and compression behavior.
     *
     * Examples:
     *   - Bar, Histogram, Lollipop, Waterfall, Pyramid: 'length'
     *   - Area, Streamgraph, Density: 'area'
     *   - Line, Scatter, Boxplot, Candlestick, Strip: 'position'
     *   - Heatmap: 'color'
     */
    markCognitiveChannel: MarkCognitiveChannel;

    /** Template-owned semantic resolution and chart-specific presentation. */
    semanticInteractions?: (context: {
        resolvedEncodings: Readonly<Record<string, any>>;
        /** The encodings as Flint resolved them, before any backend spelling, and their semantics. */
        encodings: Readonly<Record<string, ChartEncoding>>;
        channelSemantics: Readonly<Record<string, ChannelSemantics>>;
    }) => {
        fields: string[];
        /** What a mark's value states beside the chart's own columns, each name read from a column of the drawn row. */
        value?: import('./interaction-contracts').StatedValue;
        provenanceFields?: readonly string[];
        temporalProvenanceFields?: readonly string[];
        rangeProvenance?: readonly { field: string; startField: string; endField: string }[];
        categoryField?: string;
        seriesField?: string;
        resolveGroupValue?: (element: import('./interaction-contracts').SemanticElement) => unknown;
        reorderAxis?: { axis: 'x' | 'y'; field: string; includeConnectiveMarks?: boolean; markTypes?: readonly string[] };
        reorderAxes?: readonly { axis: 'x' | 'y'; field: string; includeConnectiveMarks?: boolean; markTypes?: readonly string[] }[];
        legendFields?: Record<string, string>;
        selectableMarks: string[];
        /** Backend marktype to anchor annotations to when one key matches several marks. */
        annotationMarkType?: string;
        renderHoverStyles?: Record<string, {
            fill?: string;
            fillOpacity?: number;
            opacity?: 'contrast' | 'spotlight';
            stroke?: string;
            strokeWidth?: number;
        }>;
        renderSelectionStyles?: Record<string, {
            strokeWidthMultiplier?: number;
            boundary?: 'contiguous-region';
        }>;
        resolve: import('./interaction-contracts').ChartInteractionResolver;
        presentUpdate: import('./interaction-contracts').ChartUpdatePresenter;
    };

    /**
     * Phase 1a: Declare layout intent.
     * Runs BEFORE layout computation.
     *
     * Inspects channel semantics and data to decide:
     * - Which axes are banded (need spring model)
     * - Any type conversions (Q→O for banded axis)
     * - Layout parameter overrides (σ, step multiplier, etc.)
     * Grouping (from group channel + discrete axis detection)
     */
    declareLayoutMode?: (
        channelSemantics: Record<string, ChannelSemantics>,
        table: any[],
        chartProperties?: Record<string, any>,
    ) => LayoutDeclaration;

    /**
     * How a host with a page draws the chart: `table` draws its rows as a table (FlintTable)
     * rather than the compiled spec, which stays the static rendering.
     */
    drawnAs?: 'table';

    /**
     * How the chart's table orders its columns: `by-role` (the default) puts categories and dates
     * before measures, `as-given` keeps the order the encodings name the fields.
     */
    tableColumns?: 'by-role' | 'as-given';

    /**
     * Optional encoding-normalization hook.
     * Runs BEFORE semantics resolution and layout, after pivot / encoding-action
     * overrides have been composed. Lets a template re-route the *authored*
     * channel map so the WHOLE pipeline (semantics, faceting, overflow, layout)
     * resolves against the normalized encodings — not just the final spec.
     *
     * Example: a sparkline "table" remaps its series field (`color`/`detail`)
     * onto the `row` facet channel when no `row` is bound, so the layout engine
     * allocates one stacked strip per series instead of overlaying them.
     *
     * Return the (possibly new) encoding map. Returning the input unchanged is a
     * no-op. Pure — must not mutate the input.
     *
     * NOTE: currently honored by the Vega-Lite assembler only; ECharts / Chart.js
     * wiring is a follow-up.
     */
    normalizeEncodings?: (
        encodings: Record<string, ChartEncoding>,
        table: any[],
    ) => Record<string, ChartEncoding>;

    /**
     * Build the final spec from resolved encodings + layout.
     * Runs AFTER layout computation.
     *
     * Receives the spec skeleton (deep clone of template),
     * and a context with resolved encodings, semantic decisions,
     * and layout result. Handles both encoding mapping and mark sizing.
     *
     * @param spec       The Vega-Lite spec skeleton (deep clone of template)
     * @param context    Complete context with all phase outputs
     */
    instantiate: (
        spec: any,
        context: InstantiateContext,
    ) => void;

    /**
     * Draws several views side by side (columns, halves, tiles, strips, per-category panels),
     * so the chart has no single plot to report.
     */
    composite?: boolean;

    /**
     * The plot size this chart type draws when it is not the layout's, such as a square pie.
     * Runs in the plan; `instantiate` draws at `context.plot`. Undefined keeps the layout's size.
     */
    planPlot?: (context: PlotPlanContext) => { width: number; height: number } | undefined;

    /**
     * The plot grows to the canvas less its furniture, as a map does, rather than holding its base
     * size where nothing presses on it. The plan measures the title, keys and axes on both sides
     * and hands `planPlot` that room as `context.reserve`.
     */
    fillsCanvas?: boolean;

    /** What the chart's drawing owes a credit for — a map, the boundaries it draws — set at its foot. */
    credit?: (context: PlotPlanContext) => ChartCredit | undefined;

    /**
     * How far this chart type draws past its plot on each side, in px — a radar's spoke labels stand
     * outside its outer ring — and whether it fills the plot, so a key beside the plot stands clear
     * of what it draws there and a key inside the plot knows it has no empty corner. Runs in the
     * plan, at the planned plot.
     */
    planOverhang?: (context: PlotPlanContext, plot: { width: number; height: number }) => PlotOverhang | undefined;

    /**
     * A key inside the plot is this chart's first choice, whatever edge the house ranks: a map's key
     * stands in its emptiest corner (the open sea), taking nothing from the map's width. Where every
     * corner holds marks, or where they are not known, the key takes the house's own placement.
     */
    keyInside?: 'prefer';

    /**
     * The views this chart type draws and how they stand, where it composes them itself rather
     * than faceting one plot by its column and row fields. Runs in the plan, after the plot;
     * `instantiate` draws the sizes and gaps it finds in `context.views`.
     */
    planViews?: (context: ViewPlanContext) => ViewNode | undefined;

    /**
     * What the chart draws, where `instantiate` builds marks, fields or stacking its skeleton does
     * not show. Runs before the plan sizes the chart; a test keeps it equal to what `instantiate`
     * builds. Undefined derives the structure from the skeleton.
     */
    structure?: (context: StructureContext) => ChartStructure;

    /** Optional configurable properties for the chart type */
    properties?: ChartPropertyDef[];

    /**
     * The geometries this template actually builds.
     *
     * A theme states geometry once and every chart made of that shape reads it,
     * so the template has to say which shapes it makes: a line chart hears
     * `line` and `point` and is deaf to `arc`. Geometry a template does not
     * declare is dropped and reported rather than carried into a renderer that
     * would ignore it. A template that declares nothing keeps the whole profile.
     */
    geometryKinds?: GeometryKind[];

    /**
     * This template draws its own value text instead of using the generic
     * theme label layer. The public control is still `showValueLabels`;
     * templates may retain older internal/input spellings for compatibility.
     */
    ownsValueLabels?: boolean;

    /**
     * The template already presents values in a dedicated table column, so a
     * generic label layer would repeat the same number on the data mark.
     */
    suppressValueLabels?: boolean;

    /**
     * Opt out of a backend's *generic* column/row facet-splitting pass, even
     * though the template declares `x`/`y` (so the axis-less `hasAxes` gate
     * alone would not exempt it).
     *
     * Set by templates that build their own composite, self-contained figure
     * — one that already spans multiple internal axis pairs / sub-panels
     * (e.g. a Sparkline table's one-row-per-series strips, a Bar Table's
     * bar+%+value columns) — and so handle `column`/`row` themselves inside
     * `instantiate` rather than being pre-split into N single-facet calls
     * whose per-panel output a generic single-axis-pair combiner (e.g. the
     * Plotly backend's `facet.ts`) cannot correctly recombine.
     *
     * Currently honored by the Plotly assembler only.
     */
    selfManagesFacets?: boolean;

    /**
     * Optional encoding-level quick actions (Category B). Clicking one of these
     * mutates the encodings map (the same state the encoding shelf edits),
     * rather than chart-native config. See EncodingActionDef.
     */
    encodingActions?: EncodingActionDef[];

    /**
     * Optional pivot declaration — a derived Category-B operator that re-routes
     * encoding fields across position/legend/facet channels to surface
     * alternative views (orientation swap, series↔axis role swap, facet split).
     * The host stores the chosen state id under `PivotDef.key` in
     * chartProperties; the compiler enumerates + composes the permutation. See
     * core/pivot.ts (computePivot / applyPivot).
     */
    pivot?: PivotDef;

    /**
     * Optional post-processing hook.
     * Called after instantiation and layout application, before the final
     * result is returned.  Receives the assembled spec/option and the
     * effective canvas size so the template can adjust visual parameters
     * (e.g. symbol size, line width) proportionally.
     */
    postProcess?: (
        spec: any,
        context: InstantiateContext,
    ) => void;
}

// ---------------------------------------------------------------------------
// Warnings
// ---------------------------------------------------------------------------

/** A warning produced during chart assembly */
export interface ChartWarning {
    /** Warning severity */
    severity: 'info' | 'warning' | 'error';
    /** Short machine-readable warning code */
    code: string;
    /** Human-readable description */
    message: string;
    /** Optional: which channel(s) or field(s) triggered the warning */
    channel?: string;
    field?: string;
    /**
     * Optional, on an `overflow` (values cut from an axis, panels dropped from a grid) and on a
     * `color-folded` key: how many values there were, how many the chart shows, and, where the chart
     * could show them all at the readable step it drew, the width or height in px the whole drawing
     * would need — for the host to give the chart that room (and scroll it) rather than lose values.
     */
    total?: number;
    shown?: number;
    needed?: { width?: number; height?: number };
    /** Optional, on `color-folded`: the values folded into the key's "Others" entry. */
    omitted?: readonly unknown[];
    /** Optional: on an update the chart applied only in part, its id and what it left out. */
    update?: {
        id: string;
        unsupportedOps: readonly ChartUpdateOp['op'][];
        unresolvedTargets: readonly UpdateTarget[];
    };
}

// ---------------------------------------------------------------------------
// Unified Assembly Input
// ---------------------------------------------------------------------------

/**
 * Unified input for all chart assembly functions (Vega-Lite, ECharts, Chart.js).
 *
 * Instead of passing multiple positional arguments, callers provide a single
 * JSON-serializable object with four top-level keys:
 *
 * ```ts
 * const result = assembleVegaLite({
 *   data: { values: myRows },
 *   semantic_types: { weight: 'Quantity', origin: 'Country' },
 *   chart_spec: {
 *     chartType: 'Scatter Plot',
 *     encodings: { x: { field: 'weight' }, y: { field: 'mpg' } },
 *     canvasSize: { width: 400, height: 300 },
 *   },
 *   options: { addTooltips: true },
 * });
 * ```
 */
export interface ChartAssemblyInput {
    /**
    * Data source — either inline rows or a reference the host can resolve.
     *
     * - `{ values: any[] }` — an array of row objects (like Vega-Lite `data.values`).
    * - `{ url: string }`   — a URL or path reference to JSON/CSV data.
    *   Hosts that need local semantic/layout decisions should resolve this to
    *   rows before assembly. The MCP renderer reads local JSON/CSV/TSV
    *   files referenced by path; it does not fetch remote URLs.
     *
     * At least one of `values` or `url` must be provided.
     */
    data: { values: any[]; url?: never } | { url: string; values?: never };

    /**
     * Per-column semantic type annotations.
     *
     * Maps field names to semantic type strings (e.g., `"Quantity"`, `"Country"`,
     * `"Year"`, `"Percentage"`). These drive encoding type resolution, zero-baseline
     * decisions, color schemes, formatting, and more.
     *
     * Fields not listed here fall back to `inferVisCategory()` which inspects
     * raw data values.
     */
    semantic_types?: Record<string, string | SemanticAnnotation>;

    /**
     * Chart specification — describes *what* to draw.
     */
    chart_spec: {
        /** Template name, e.g. `"Scatter Plot"`, `"Bar Chart"` */
        chartType: string;
        /**
         * The headline — what this chart says, in words.
         *
         * Themes that omit required axis titles append their names and units
         * to the subtitle instead. The compiler does not interpret this text
         * to decide whether it explains an axis.
         */
        title?: string;
        /** The deck: the reading of the headline — what is measured, of whom, when, in what units. */
        subtitle?: string;
        /**
         * A short line above the headline: a figure label (“Figure 2”) or a kicker. Set in the
         * theme's `type.kicker`.
         */
        label?: string;
        /**
         * Where the data comes from, drawn as the chart's source line in the house's way (the theme's
         * `source`). Optional: give it only where the source is known — an agent should not invent one.
         */
        source?: string | { text: string; href?: string };
        /**
         * The house chrome this chart keeps. Unset follows the theme, except on a map (`Map`,
         * `Choropleth`), which keeps none unless it asks. `false` drops it all; an object
         * turns off parts: `header` (rules, tabs, wordmarks and logos above or beside the title),
         * `footer` (the closing rule and the house's credit beside the source) and `logos` (every
         * logo, header or footer — a footer credit then shows its words). The source line itself is
         * drawn whenever `source` is given.
         */
        chrome?: ChartChrome;
        /** Channel → encoding map (e.g., `{ x: { field: 'weight' }, y: { field: 'mpg' } }`).
         * A bare string is shorthand for `{ field: <string> }` (e.g. `{ x: 'weight' }`). */
        encodings: Record<string, RawEncodingValue>;
        /**
         * Base (target) chart size in pixels — the size layout aims for when the
         * data fits comfortably (default: `{ width: 400, height: 320 }`).
         *
         * For faceted charts this is the whole-chart target; panels divide it.
         * The chart may grow beyond `baseSize` under pressure (dense axes, many
         * facet panels), bounded by `canvasSize`.
         */
        baseSize?: { width: number; height: number };
        /**
         * The box the host shows the chart in, in pixels (optional).
         *
         * The plot — a single plot OR an entire facet grid — never stretches past
         * it. The per-dimension growth allowance is derived from the ratio
         * to `baseSize`: `βx = canvasSize.width / baseSize.width`,
         * `βy = canvasSize.height / baseSize.height` (each clamped to ≥ 1).
         * The title, keys and axes stand in the same box: the canvas fit
         * (`options.canvasFit`) lays the chart out to read well in it, then,
         * where the drawing still runs past the box, lays it out again for a
         * smaller room so the plot gives up the room and the keys, labels and
         * title stand inside it (Vega-Lite; a single view, not a composite).
         * What it cannot bring within — the plot kept at least half each side,
         * no value cut, no label turned — is the host's to scale down into
         * the box, never past 70%, where the fit brings the plot down instead.
         *
         * When omitted, the box defaults to `baseSize × options.maxStretch`
         * (default 1.5×) in each dimension.
         */
        canvasSize?: { width: number; height: number };
        /** Chart configuration, including overrides of the theme's temporal axis formats. */
        chartProperties?: Record<string, any> & {
            /** One fixed D3 pattern for all temporal axes, or overrides by label role. */
            dateFormat?: string | DateFormats;
        };
    };

    /**
     * Theme — describes *how it should look*.
     *
     * Either the name of a house Flint ships (`'economist'`, `'nature'`, …see
     * `listThemePresets()`), a `ThemeSpec` of your own, or a `ThemeSpec` that
     * `extends` a shipped house and overrides selected fields. A ThemeSpec is a
     * portable design language (ink, type, structure, marks, chrome policy),
     * stated without ever naming a channel, field, or backend property. The
     * compiler grounds it against this chart and then realizes it in the
     * target backend.
     *
     * Sits beside `chart_spec` rather than inside it because the same theme
     * applies to every chart and the same chart accepts any theme — nesting it
     * would make that independence unstatable.
     *
     * Currently realized by the Vega-Lite assembler only. Other assemblers
     * accept the shared input field but do not apply it.
     */
    theme_spec?: ThemeSpec | string;

    /**
     * Interactions — describes *how it behaves*.
     *
     * Presets named by type with their options, each with its own reset
     * gestures, and the targeting policies. Retained state is not part of it;
     * a host applies that through the interactive surface.
     * Sits beside `chart_spec` for the same reason `theme_spec`
     * does: one behaviour applies to many charts, and a static backend ignores
     * it without harm.
     *
     * Read by the interactive surface in `flint-chart/interactive` (Vega-Lite
     * only). The assemblers leave it untouched. A preset the chart cannot
     * honour is dropped with a warning rather than failing the chart.
     */
    interaction_spec?: InteractionSpec;

    /**
     * Updates the chart applies once it is drawn — notes, overlays, emphasis, a viewport — the
     * same updates a host passes to `mountChart` (`options.updates`) or `<FlintChart updates>`,
     * kept with the spec so a copied spec keeps them. A host's own update with the same `id`
     * replaces the spec's.
     *
     * Applied by the interactive runtime only (Vega-Lite). A static output — `assembleVegaLite`'s
     * spec, `renderSvg`, the other backends — draws the chart without them, with an `info`
     * warning (`updates-not-compiled`).
     */
    updates?: readonly ChartUpdate[];

    /**
     * Options for the assembler — layout tuning, tooltips, etc.
     * All fields are optional and have sensible defaults.
     */
    options?: AssembleOptions;

    /**
     * Localized display names for fields (column name → display label).
     * When present, used as axis titles and legend headers instead of raw field names.
     */
    field_display_names?: Record<string, string>;
}

// ---------------------------------------------------------------------------
// Assembly Options
// ---------------------------------------------------------------------------

/**
 * Options for the chart assembly function.
 * Includes layout tuning parameters — all have sensible defaults.
 */
/**
 * A treatment the canvas-fit pass lays a chart out under, to win back room the title, keys and
 * names took from the chart area (see `AssembleOptions.canvasFit`).
 */
export interface CanvasTreatment {
    /** Small multiples wrapped into this many columns (the first-layout search's wrap); an author's `facetColumns` wins. */
    columns?: number;
    /** Every key at one edge: beside the plot, or in one row above or below it. */
    keys?: 'side' | 'top' | 'bottom';
    /**
     * One key moved to another edge, the others left where they stand: the key at `index` among
     * the chart's keys. `title` names it, for reports.
     */
    oneKey?: { index: number; to: 'side' | 'top' | 'bottom'; title?: string };
    /**
     * The width the names down the y axis are given, in px: longer ones wrap onto a second line, so
     * the chart area — its plot and its names — takes the width the box leaves it.
     */
    rowNames?: number;
    /**
     * The room the box leaves the plot once what is around the chart is settled, in px: the plot is
     * laid out again in it, once. A continuous side takes it; a banded side keeps its steps.
     */
    plotSpace?: { width?: number; height?: number };
    /** The headline and deck set at this share of their size, never below a legible floor. */
    titleScale?: number;
    /**
     * The axis labels on both axes set at this share of the house's size, never below its floor: names
     * wrapped onto two lines then take shorter rows, and the chart enters its box with every name whole.
     */
    labelScale?: number;
    /** Long key names kept to this many px a column, wrapped onto lines before they are cut. */
    names?: { keyWidth: number };
    /**
     * The keys' text set at this share of the library's size, never below the legible floor: a key
     * of long names takes less room beside or above the plot. Read by the non-Vega-Lite backends.
     */
    keyScale?: number;
    /**
     * The plot laid out at this share of its base size, both ways, so it keeps its shape: what the
     * box cannot hold comes out of the plot rather than out of every glyph, as a host shrinking the
     * whole drawing would take it.
     */
    plotScale?: number;
    /**
     * The canvas the chart is laid out for, in px, smaller than the one the host states by what the
     * drawing ran past it: the chart is planned again for this room so its keys, labels and title
     * stand inside the stated canvas (see `canvasSize`). `keys` holds the keys at the edge they stood
     * at, where the fit set no edge of its own, so a smaller plot does not send them to another.
     */
    contain?: { width: number; height: number; keys?: 'side' | 'top' | 'bottom' };
}

/** A credit a chart's drawing owes, drawn at the foot of the chart: words, a link, and a note shown on hover. */
export interface ChartCredit {
    text: string;
    href?: string;
    title?: string;
}

/**
 * What a boundary file's feature ids are, so the rows' keys are matched to them: ISO 3166-1
 * numeric (840), alpha-3 (`USA`) or alpha-2 (`US`) country codes, US FIPS codes (6, 06037), or the
 * file's own keys, matched exactly as the rows give them (`as-is`).
 */
export type BoundaryIds = 'iso-numeric' | 'iso3' | 'iso2' | 'fips' | 'as-is';

/**
 * Boundaries a map draws from a file of its own — by `url`, or inline as `values` — rather than a
 * set Flint ships (`chartProperties.boundaries` as an object).
 *
 * Files whose ids are country codes draw as the world map does: framed on the countries the rows
 * name, a globe where the projection asks, the rows read as names or codes. Files keyed by FIPS or
 * by their own keys are fitted to their shapes.
 */
export interface BoundaryFile {
    /** The file: TopoJSON (give `feature`) or a GeoJSON FeatureCollection. One URL, or one per detail: `coarse` for the world, `medium` for a region. */
    url?: string | { coarse?: string; medium?: string };
    /** The shapes inline, so the compiled spec needs no network: a TopoJSON topology (give `feature`) or a GeoJSON FeatureCollection. */
    values?: Record<string, unknown>;
    /** The TopoJSON object holding the regions. Unset, the file is GeoJSON. */
    feature?: string;
    /** What the features' ids are. Default: `fips` on a US map, else `iso-numeric`. */
    ids?: BoundaryIds;
    /** Where each feature keeps its id, as a dotted path (`properties.code`). Default: `id`. */
    key?: string;
    /** A TopoJSON object of lines drawn dotted over the regions: borders in dispute. */
    disputed?: string;
    /** Who drew the boundaries, credited at the map's foot (`Boundaries: …`); or the credit itself, with a link and a note on hover. */
    attribution?: string | ChartCredit;
}

/**
 * The boundaries a map draws (`chartProperties.boundaries`): a set Flint ships, by name, or a file
 * of the chart's own. Unset, a world map draws `world-bank` and a US map the US Census Bureau's.
 *
 * - `'world-bank'`: World Bank Official Boundaries (CC BY 4.0), areas of non-determined legal
 *   status as regions of their own, the borders they share dotted, credited at the map's foot.
 * - `'natural-earth'`: Natural Earth's de facto boundaries at 1:110m (public domain).
 *
 * A named set compiles to its URL on Flint's site (`https://microsoft.github.io/flint-chart/geo/v1/…`,
 * a version that never changes once published). Flint's renderers (`mountChart`, `<FlintChart>`,
 * `renderSvg`) serve those URLs from copies bundled in the package; `inlineBoundaries` from
 * `flint-chart/geo` writes them into a compiled spec for a renderer with no network. Flint takes no
 * position on disputed boundaries: a chart whose audience needs others gives its own file.
 */
export type Boundaries = 'world-bank' | 'natural-earth' | BoundaryFile;

export interface AssembleOptions {
    /** Whether to add tooltips to the chart (default: false) */
    addTooltips?: boolean;
    /**
     * The language the chart's data is written in and its reader reads, as one BCP 47 tag
     * (`'de-DE'`, `'ja'`). The host states it: it knows its user's language, a single spec does not.
     *
     * Today it covers recognising and ordering month and day names: the names of that language,
     * read from `Intl` at run time (long and short, standing alone and in a date), are tried next to
     * the English ones, so `Okt, Mär, Jan` sorts as `Jan, Mär, Okt`, a month axis thins to round
     * months, and months take their place on a cyclic colour scheme. Where the data's names fit
     * English as well as the locale, the locale's reading is used; English data reads as English.
     * Days run Monday first, as the English ones do. Formatting numbers, dates and readouts in the
     * locale is part of the same meaning and follows in a later release; until then they stay `en-US`.
     *
     * Names match in the language's own casing (Turkish `KASIM`, Greek capitals without accents),
     * always in the Gregorian calendar; a name one character long (Japanese `金`) counts only in a
     * field declared `Month` or `Day`.
     *
     * Unset, only English names are read, exactly as before; an English tag (`en`, `en-GB` …) is
     * the same as unset. A tag that is not BCP 47, or names a language the runtime has no dates for,
     * is read as unset and the chart carries an `unknown-locale` warning (`locale-names-unavailable`
     * where the runtime knows the tag but gives no names); it never stops the chart. Not a theme
     * setting: a theme's `compileDefaults` cannot set it.
     */
    locale?: string;
    /**
     * Notes the chart is drawn with from the start: each names its mark by the fields of the row the
     * mark stands for (`key`) and gives the caption's text. A noted mark at the top of a vertical
     * measure axis — the tallest bar, the highest point — gets room over it for its caption: the
     * axis runs on just far enough for the caption at its nearest seat, ending at a fine round step,
     * using at most a third of the axis. Bars keep their proportions; an axis with a
     * stated domain is left as it is. Set by the interactive Vega-Lite renderer from the first
     * `annotate-text` updates; a note added later is placed in the room the chart has.
     */
    notes?: readonly { key: Record<string, unknown>; text: string }[];
    /**
     * Regions the chart is drawn with from the start, as `annotate-region` sets them. A captioned
     * stretch of x whose marks rise too near the plot's top for its caption to stand clear over them
     * gets room as a note does: the measure axis runs on past the stretch's tallest mark, to a fine
     * round step, within a third of the axis. A stretch with room above or below its marks, or a
     * caption placed elsewhere, takes none. Set by the interactive Vega-Lite renderer from the first
     * updates.
     */
    regions?: readonly { x?: readonly unknown[]; y?: readonly unknown[]; text?: string; placement?: string }[];
    /**
     * Measure values the chart's updates mark across the plot (a `set-overlay` reference rule on y, a
     * band of y): the measure axis reaches them, so a line the reader asked for is drawn in the plot
     * rather than cut off past its end. Set by the interactive Vega-Lite renderer from the first updates.
     */
    references?: readonly number[];
    /**
     * The labels of the reference lines the chart is drawn with (`annotate-reference` with text): the
     * plot gives a gutter beside it (right, for a line across y) or over it (for a line across x),
     * as wide as the longest label, so each label reads past the plot's end at its line. Set by the
     * interactive Vega-Lite renderer from the first updates.
     */
    referenceLabels?: readonly { axis: 'x' | 'y'; text: string }[];
    /**
     * Enclosures the chart is drawn with from the start, as `annotate-enclosure` sets them: where a
     * dot they enclose sits at the edge of a continuous axis, the axis is padded by the px the outline
     * needs, so it is drawn whole. Set by the interactive Vega-Lite renderer from the first updates.
     */
    enclosures?: readonly { targets: readonly unknown[] }[];
    /**
     * The host page's background, as a CSS colour. A chart with no theme draws on it, and so does a
     * theme whose surface defers to the host (`ink.surface.source: 'host'`); a theme with its own
     * canvas keeps it.
     */
    background?: string;
    /**
     * Set by the interactive renderer when a viewport will change the rows in view:
     * value labels are built for any window that could print them, and this signal
     * decides whether they show.
     */
    liveLayoutSignal?: string;
    /**
     * Set by the interactive renderer when a control shows one value of these fields at a time:
     * each value is a version of the same marks, so rows of different versions are never
     * aggregated together.
     */
    versionFields?: readonly string[];
    /**
     * Fraction of each step reserved for inter-category padding (0–1).
     * VL pads *inside* the step (band = step × (1 − padding)), so this
     * value should match VL's paddingInner.  ECharts pads *outside* the
     * band, so the layout engine passes this through so ECharts can
     * compute barWidth = step × (1 − stepPadding) explicitly.
     *
     * Default: 0.1 (matching VL's default band paddingInner).
     */
    stepPadding?: number;
    /** Power-law exponent for discrete axis stretch (default: 0.5) */
    elasticity?: number;
    /**
     * Default maximum stretch multiplier used when the spec provides no
     * explicit `canvasSize` ceiling (default: 2).
     *
     * This is a **unified** budget: the combined stretch from facet
     * layout AND discrete/banded axis sizing must stay within this
     * factor.  For example, with maxStretch=2 and a 400px base,
     * the total chart width never exceeds 800px regardless of how
     * many facet columns or discrete axis items there are.
     *
     * When `chart_spec.canvasSize` IS set, the per-dimension caps
     * `maxStretchX`/`maxStretchY` are derived from `canvasSize / baseSize`
     * instead and this scalar is ignored.
     */
    maxStretch?: number;
    /**
     * Resolved per-dimension stretch cap for the X (width) axis.
     *
     * Normally derived by the assembler from `canvasSize / baseSize`
     * (or `maxStretch` when no ceiling is set). Callers rarely set this
     * directly. Falls back to `maxStretch` when absent.
     */
    maxStretchX?: number;
    /**
     * Resolved per-dimension stretch cap for the Y (height) axis.
     *
     * Normally derived by the assembler from `canvasSize / baseSize`
     * (or `maxStretch` when no ceiling is set). Callers rarely set this
     * directly. Falls back to `maxStretch` when absent.
     */
    maxStretchY?: number;
    /** Power-law exponent for facet subplot stretch — lower = more conservative (default: 0.3) */
    facetElasticity?: number;
    /** Minimum pixels per discrete axis item (default: 6) */
    minStep?: number;
    /** Maximum number of distinct color values before overflow truncation (default: 24) */
    maxColorValues?: number;
    /** Minimum facet subplot size in px (default: 60) */
    minSubplotSize?: number;
    /**
     * Fixed overhead in px for axis labels, titles, legend, etc.
     * Subtracted once from the total canvas budget (not per-panel).
     * Each backend sets its own default; core uses { width: 0, height: 0 }.
     */
    facetFixedPadding?: { width: number; height: number };
    /**
     * Gap in px between adjacent facet panels (spacing, headers).
     * Used directly by the core layout engine to compute subplot sizes
     * and max canvas dimensions.
     * Each backend sets its own value (VL ≈ 10, ECharts ≈ 14); core uses 0.
     */
    facetGap?: number;
    /** The gap between facet columns and between facet rows the panels are laid out for, where it differs from `facetGap`; set by the plan. */
    facetGapColumn?: number;
    facetGapRow?: number;
    /**
     * Explicit number of facet COLUMNS for a column-wrapped facet, overriding
     * the auto-computed wrap. When set (≥ 1) the layout uses this many columns
     * (clamped to the distinct column count) and wraps the remaining panels
     * into as many rows as needed. Surfaced to hosts as the `facetColumns`
     * chart property so users can dial the wrap in interactively; undefined =
     * auto (fill the width).
     */
    facetColumns?: number;
    /**
     * Base pixels per discrete category at a 300px baseline canvas.
     * Scaled proportionally with canvas size by the core layout engine.
     * The final default step size is:
     *
     *   defaultStepSize = defaultBandSize × max(1, canvasSize/300)
     *
     * Backends set this to match their native bar/band rendering:
     *   - VL:  ~20 (VL uses width:{step:N} which auto-sizes the plot area)
     *   - EC:  ~20 (ECharts adds generous grid margins)
     *   - CJS: ~30 (Chart.js fills the canvas; wider bands look more native)
     *
     * Templates can override via paramOverrides for chart types that need
     * more space per band (e.g. jitter: 40, funnel: 50, sankey: 60).
     *
     * Default: 20.
     */
    defaultBandSize?: number;
    /**
     * Blend between the scaled base band and the available span per item.
     *
    *   baseSpanStep = baseSpan / N
    *   capacityStep = availableCapacity / N
    *   preferredStep = baseSpanStep > baseStep
    *       ? baseStep × (1 − fit) + capacityStep × fit
    *       : baseStep
     *
    * `0` gives fixed-step behavior (Vega-Lite); `1` aims toward the available
    * canvas capacity on sparse axes (ECharts, Chart.js, Plotly). The selected
    * pitch then passes through normal elastic stretch/compression. Two-banded
    * cell grids bypass this policy. Default: 0.
     */
    bandStepFit?: number;
    /** Explicit X-axis capacity for sparse band fitting. Internal assembler bridge. */
    bandStepFitCapacityX?: number;
    /** Explicit Y-axis capacity for sparse band fitting. Internal assembler bridge. */
    bandStepFitCapacityY?: number;
    /**
     * The smallest band step (per group where bars are grouped) the value labels need on each axis,
     * which the plan has checked the canvas can hold. Internal: the plan sets it when it widens the
     * bands for their labels.
     */
    labelStep?: { x?: number; y?: number };
    /**
     * Internal: the least step of a discrete axis naming every value — a name's line and a little
     * air — so neighbouring names never overlap. It floors the step and the overflow budget alike:
     * where the axis cannot give each value that much, fewer values are kept. The plan sets it from
     * the axis label font.
     */
    nameStep?: { x?: number; y?: number };
    /**
     * Internal: the template lays out its own grid of strips (a Sparkline, a Bar Table), so the facet
     * budget only counts its rows: no panel is held at the least panel size.
     */
    selfLaidGrid?: boolean;
    /**
     * Internal: the rows the measure's scale, and its value labels' sides, are planned from where the
     * rows drawn are a window over more — a cut axis the host scrolls. Every window keeps the whole
     * chart's scale, and a bar a scroll brings in below zero gets its label past its own end.
     */
    scaleRows?: readonly any[];
    /**
     * Internal: value labels too wide for their band are shortened in the house's compact style. A
     * house that compacts sparingly does so only once wider bands could not hold them; the plan sets it then.
     */
    shortenValueLabels?: boolean;
    /**
     * Internal: the names down y stand on their own line above each bar. Each y band is the house
     * band and `room` px — a name's line and its gap to the bar — never under `minStep`: a name's
     * line, a readable bar and the air between.
     */
    rowNamesAbove?: { room: number; minStep?: number };
    /**
     * What the layout does when the chart will not read well in its canvas: the title, keys, labels
     * and chrome taking the chart area's room, the drawing overflowing its box past legibility, or
     * stretched out of its box's shape. `'auto'` (the default) lays such a chart out again — each part
     * given a box from the canvas and fitted to it (keys on the edge with room, their names wrapped;
     * the title set down to fit), then, where that is not enough, cheap treatments one at a time — and
     * keeps the cheapest that reads well. A chart that reads well as planned is never changed.
     * `'off'` lays every chart out as planned.
     */
    canvasFit?: 'off' | 'auto';
    /**
     * The first-layout search, where the host states a canvas. A chart is first laid out with a fixed
     * allowance for what stands around its plot; `'auto'` (the default) measures that furniture and lays
     * the chart out again with it, and only where that layout does not read well tries the canvas fit
     * on it, today's layout and a second round, keeping the one that reads best as shown — at most six
     * layouts. `'off'` keeps the fixed allowance and the fit alone. A single view or small multiples.
     */
    layoutSearch?: 'off' | 'auto';
    /**
     * The shapes the plot may take, as width ÷ height (in small multiples, each panel's); either end may
     * be left open, and `min` equal to `max` fixes the shape. The plot is held inside the range by its
     * free sides: a continuous side shrinks to it, or, where the other side is set by its bands, grows
     * toward it within the stretch cap; the bands themselves are never re-stepped. The first-layout
     * search ranks its layouts by it. `equalAxes` and a pinned plot win over it. A house may state it
     * in `compileDefaults`. Unset, Flint keeps the shape it gives the plot (banking, `equalAxes`, the
     * stretch cap) and only guards against a plot plainly bent out of shape.
     */
    plotAspect?: { min?: number; max?: number };
    /**
     * @internal The first-layout search's hold on the plot's shape (width ÷ height, each panel's), on
     * every layout it plans for measured furniture: a continuous side past it shrinks, never grows; bands
     * the room widened step back toward their first layout's steps (`xStep`, `yStep`), never under them.
     */
    shapeHold?: { lo: number; hi: number; xStep?: number; yStep?: number };
    /**
     * Whether the canvas fit, once it has settled what is around the chart, lays the plot out once
     * more in the room the box leaves it — kept only where the chart reads better for it (default true).
     */
    canvasRefit?: boolean;
    /** Internal: the treatment a canvas-fit pass lays the chart out under. */
    canvasTreatment?: CanvasTreatment;
    /**
     * Internal: the layout the first-layout search keeps, by its try's name (`P1`, `F1`, `T`, `P2`, `F2`,
     * `W`, `K`), where the search tried it; else the best, as usual. For pages that show the search's steps.
     */
    layoutSearchTry?: string;
    /** Attach the theme's resolved decisions to the spec as `_theme.decisions`, for tools that inspect them. Default: false. */
    themeDecisions?: boolean;
    /**
     * Chart-specific **floor** on the per-category band step (at a 300px
     * baseline canvas), which a house's `layout.bandStep` may grow but not
     * undercut. Ordinary charts have no such floor: a compact house is right
     * to print thin bars. But a few chart types are only legible above a
     * minimum band width regardless of house — a slopegraph draws its whole
     * meaning from the angle of two columns, and a house that packs them 46px
     * apart turns every slope near-vertical and leaves no room for the end
     * labels. Such a template states the width its read needs here, and the
     * house is held to it as a minimum while still free to spread wider.
     *
     * Unset for most templates (no floor). Set via paramOverrides.
     */
    minBandStep?: number;
    /**
     * Maximum pixels per discrete category at a 300px baseline canvas,
     * scaled proportionally with canvas size (like {@link defaultBandSize}).
     *
     * This is the **sparse-expansion ceiling**. When few categories share a
     * wide plot, each band grows to fill the available width but never past
     * `maxBandSize`, so one or two bars can't balloon to the whole canvas.
     * The band is thus clamped to `[minStep, maxBandSize]`:
     *
     *   step = clamp(availableWidth / N, minStep, maxBandSize)
     *
     * Backends set this to match their native sparse-bar rendering:
     *   - VL:  = defaultBandSize (VL's step-based sizing doesn't fill a container)
     *   - EC / CJS / Plotly: much larger (these fill their plot area natively)
     *
     * Defaults to {@link defaultBandSize} (no expansion beyond the base band).
     */
    maxBandSize?: number;
    /**
     * When a discrete axis is **grouped** (dodged lanes within each category
     * band), by default the band's elastic stretch target is the *per-item*
     * step — so a category holding N lanes is only sized as if it held one.
     * For thin marks (grouped bars) that's fine: 4 lanes share a ~66px band
     * comfortably. But wide marks — a box-and-whisker glyph — need real room
     * per lane, and the per-item target leaves grouped boxplots compressed on
     * an otherwise roomy canvas.
     *
     * When set, the grouped band instead targets `itemsPerGroup × step`, so
     * the category band stretches to give each lane its full width (still
     * bounded by `maxBandSize × itemsPerGroup` and the canvas budget). Scoped
     * to templates whose grouped glyph is wide (boxplot); left off for bars so
     * their tuned grouped spacing does not change.
     */
    groupBandFillsLanes?: boolean;
    /**
     * Backend-native base font size (px) for axis **tick labels**, at a 300px
     * reference canvas. The core scales it subtly with canvas size and uses it
     * as the ceiling of the shrink→rotate→cap ladder, so a chart never renders
     * ticks below its backend's native scale on a comfortable canvas.
     *
     * Learned from each renderer's defaults:
     *   - Vega-Lite: 10   - ECharts: 12   - Chart.js: 12   - Plotly: 12
     *
     * Default: 10.
     */
    baseLabelFontSize?: number;
    /**
     * The smallest axis tick label (px) the shrink ladder may reach, as small multiples
     * shrink their plots. A themed chart takes its theme's `type.minSize`. Default: 6.
     */
    minLabelFontSize?: number;
    /**
     * Backend-native base font size (px) for **headers** (axis titles, legend,
     * chart title), at a 300px reference canvas. Scaled subtly with canvas size
     * (grows up to +4 on large canvases, shrinks toward the base in small
     * multiples) so headers stay proportionate to the chart.
     *
     * Learned from each renderer's defaults:
     *   - Vega-Lite: 11   - ECharts: 12   - Chart.js: 12   - Plotly: 14
     *
     * Default: 11.
     */
    baseTitleFontSize?: number;
    /**
     * When true, continuous X and Y axes stretch together using the
     * larger of the two per-axis stretch factors. This preserves the
     * aspect ratio of the data space. (default: false — axes stretch
     * independently based on their own density.)
     */
    maintainContinuousAxisRatio?: boolean;
    /**
     * When true on a continuous scatter/dot plot, lock the plot's aspect ratio to equal pixels per
     * data unit (`xSpan / ySpan`, 1:1 square when x and y share the same span), preserved through
     * canvas-fit and legend refits.
     */
    equalAxes?: boolean;
    /** Original canvas box aspect ratio (width ÷ height) before `contain` shrinks one side for furniture. */
    boxAspect?: number;
    /**
     * Gas-pressure tuning for continuous axes (default: scatter-plot settings).
     * - A single number overrides markCrossSection (σ) for both axes.
     * - An object allows per-axis σ plus optional elasticity / maxStretch:
     *   `{ x: 100, y: 0, elasticity: 0.7, maxStretch: 2 }`
     *   x/y = 0 means "don't stretch this axis".
     *   Useful for line/area charts where horizontal crowding matters
     *   far more than vertical.
     */
    continuousMarkCrossSection?: number | {
        x: number;
        y: number;
        /** Per-axis stretch elasticity (default: 0.3). Higher → more responsive. */
        elasticity?: number;
        /** Per-axis stretch cap (default: 1.5). */
        maxStretch?: number;
        /**
         * Which axis uses series-count-based pressure instead of pixel counting.
         * - 'x' or 'y': that axis uses nSeries × σ / dim for pressure.
         * - 'auto': auto-detect — in 2D (both continuous), defaults to 'y';
         *   in 1D (one continuous + one discrete), uses the continuous axis.
         * The σ for the series axis is used directly (not sqrt'd) since series
         * count is inherently 1D.
         */
        seriesCountAxis?: 'x' | 'y' | 'auto';
    };
    /**
     * Resistance to aspect-ratio distortion when faceting.
     *
     * When faceting divides one dimension (e.g. width by column count),
     * the subplot aspect ratio drifts away from the single-plot ratio.
     * Line and area charts are very sensitive to this because their
     * visual signal is encoded in slopes and curve shapes.
     *
     * This parameter partially compensates by shrinking the undivided
     * dimension so the panel aspect ratio stays closer to the original:
     *
     *   arDrift = facetedAR / baseAR          (< 1 when panel is narrower)
     *   correctedDim = dim × arDrift ^ resistance
     *
     * - 0 (default): no correction — current behavior.
     * - 0.3–0.5: moderate resistance (recommended for line / area).
     * - 1: fully preserve the single-plot aspect ratio.
     */
    facetAspectRatioResistance?: number;
    /**
     * Whether to auto-wrap column-only facets into a 2D grid.
     *
     * When `true` (default), `computeFacetGrid` considers wrapping N
     * column facets into multiple rows, choosing the layout whose
     * overall aspect ratio best matches the canvas AR.
     *
     * When `false`, column-only facets stay in a single row (capped
     * at the maximum that fits the canvas budget). Useful for small
     * multiples that should always be side-by-side.
     */
    autoFacetWrap?: boolean;
    /**
     * Target aspect ratio for a single band (step height ÷ step width).
     *
     * When a banded (discrete) axis is opposite a continuous axis, each
     * band has a natural AR = continuousAxisSize / stepSize.  If that
     * exceeds the target, the continuous axis is shrunk via a log-space
     * blend so bands don't become excessively tall/wide.
     *
     * - `undefined` / 0: no band-AR correction.
     * - Typical values: 8–15 (VL default ≈ 10, ECharts ≈ 12).
     *
     * Only affects charts with exactly one banded axis and one
     * continuous axis (e.g. bar, lollipop).  Has no effect on
     * scatter, line, or fully-banded charts.
     */
    targetBandAR?: number;

    /**
     * How far a grid's cells grow past their reading target (28 px) toward the size that fills the
     * base, from 0 (not at all, the default) to 1 (to twice the target at most). Set from a house's
     * `layout.bandStepFit`.
     */
    cellGrowth?: number;

    /**
     * Whether a plot with one banded axis leans back where its bands, with the labels it cannot
     * drop, put it outside the shapes a chart of its base takes on its own (default true). That
     * range runs from the base with its height stretched to the base with its width stretched
     * (at least 1.25× either side); where it cannot be reached readably, a range half as wide
     * again is aimed for instead.
     */
    bandBalance?: boolean;

    /**
     * Whether an x axis of few bands fills at least a share of the room the canvas leaves its plot
     * (default false): the bands thicken past the sparse-fit ceiling until the plot spans `share` of
     * that room (0.85), a band growing to at most `barCap` px where it holds bars (200) or
     * `pointCap` px where it holds points (360). One view, y not banded.
     */
    sparseFill?: boolean | { share?: number; barCap?: number; pointCap?: number };

    /**
     * Whether a themed title wraps to the drawing rather than to the canvas (default false): its block
     * is the plot with what stands beside it, which the title may overhang by `overhang` (1.15×),
     * never narrower than `floor` of the canvas (0.6) nor `minWidth` px (320), never wider than the
     * canvas unless the drawing is.
     */
    titleWrap?: boolean | { floor?: number; minWidth?: number; overhang?: number };

    /** @internal Whether the plot's marks are filled bands (bars, boxes) rather than points, for the sparse fill's cap. */
    sparseFillBars?: boolean;

    /** The centre of that range, as width over height: unset, the base's. */
    targetAspect?: number;

    /** The range's spread either side of its centre, as a ratio: unset, the stretch allowed. */
    aspectTolerance?: number;
}

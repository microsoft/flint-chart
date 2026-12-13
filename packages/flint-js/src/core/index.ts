// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * @module flint-chart/core
 *
 * Target-language-agnostic core of the chart engine.
 *
 * Contains semantic type system, layout computation, overflow filtering,
 * decision functions, and shared type definitions. No Vega-Lite or other
 * rendering-library dependencies.
 */

// Types & constants
export {
    channels,
    channelGroups,
    type ChartAssemblyInput,
    type ChartEncoding,
    type EncodingValue,
    type EncodingShorthand,
    type RawEncodingValue,
    type StaticSeriesMetadata,
    type AssembleOptions,
    type Boundaries,
    type BoundaryFile,
    type BoundaryIds,
    type ChartCredit,
    type ChartTemplateDef,
    type ChartWarning,
    type ChannelSemantics,
    type SemanticResult,
    type MarkCognitiveChannel,
    type LayoutDeclaration,
    type TruncationWarning,
    type LayoutResult,
    type InstantiateContext,
    type ChartPropertyDef,
    type ChartOption,
    type OptionEvalContext,
    type EncodingActionDef,
    type PivotDef,
    type OverflowStrategy,
    type OverflowStrategyContext,
    type OverflowResult,
    type CategoryViewport,
    type ChannelBudgets,
} from './types';

// Encoding-action override composition
export { applyEncodingOverrides } from './encoding-overrides';

// Pivot (derived Category-B operator) enumeration + composition
export {
    computePivot,
    applyPivot,
    makeCartesianPivot,
    computeArrangeStates,
    computeChartTypeStates,
    applyTransform,
    TRANSFORM_CHART_TYPE_KEY,
    TRANSFORM_ARRANGE_KEY,
    type PivotSurface,
    type PivotComputation,
    type TransformSurface,
} from './pivot';

// Central chart-type transition registry (the θ graph)
export { CHART_TRANSITIONS, getChartTransitions } from './chart-transitions';

// Reusable encoding-action factories
export { makeSortAction, type SortChoice } from './encoding-actions';

// Backend-neutral position-axis detection for bar-like templates
export {
    detectBandedAxisFromSemantics,
    detectBandedAxisForceDiscrete,
} from './axis-detection';

// Band-dodge decision (dodge-by-color/group vs. nested full-width)
export {
    planBandDodge,
    resolveBandDodge,
    resolveDodge,
    laneCountForMode,
    DEFAULT_NESTED_SNAP_THRESHOLD,
    type BandDodgePlan,
    type PlanBandDodgeOptions,
    type DodgeMode,
    type DodgeOption,
    type ColorLayoutMode,
} from './band-dodge';

// Semantic type system
export {
    SemanticTypes,
    type SemanticType,
    type VisCategory,
    type ZeroClass,
    type ZeroDecision,
    getVisCategory,
    inferVisCategory,
    getZeroClass,
    computeZeroDecision,
    computePaddedDomain,
    isMeasureType,
    isTimeSeriesType,
    isCategoricalType,
    isOrdinalType,
    isGeoType,
    getRecommendedColorScheme,
    inferOrdinalSortOrder,
} from './semantic-types';

// Reusable decision functions
export {
    resolveEncodingType,
    computeElasticBudget,
    computeAxisStep,
    computeFacetLayout,
    computeLabelSizing,
    computeFontSizing,
    computeOverflow,
    computeGasPressure,
    DEFAULT_GAS_PRESSURE_PARAMS,
    type EncodingTypeDecision,
    type ElasticStretchParams,
    type ElasticBudget,
    type AxisStepDecision,
    type FacetLayoutDecision,
    type LabelSizingDecision,
    type FontSizingDecision,
    type OverflowDecision,
    type GasPressureParams,
    type GasPressureDecision,
} from './decisions';

// Phase modules (analysis pipeline — VL-free)
export { resolveChannelSemantics, convertTemporalData } from './resolve-semantics';
export { filterOverflow, resolveCategoryViewport, applyCategoryViewports } from './filter-overflow';
export { computeLayout, computeChannelBudgets } from './compute-layout';
export { setTextMeasurer } from './text-width';
export { planFrameFurniture, type FrameFurniture } from './frame-furniture';
export type { HeaderPlan, HeaderPiece } from './header-plan';
export type { ClosingRule } from './rule-plan';
export type { TextMeasurer } from './legend-layout';
export {
    normalizeStaticSeries,
    normalizeEncodingShorthand,
    normalizeChartEncodingAliases,
    coerceEncodingValue,
    STATIC_SERIES_KEY_COLUMN,
    STATIC_SERIES_VALUE_COLUMN,
    type NormalizeStaticSeriesResult,
} from './static-series';

// Recommendation & adaptation engine
export {
    adaptChannels,
    recommendChannels,
    type SemanticRole,
} from './recommendation';

// Data-driven chart *type* recommendation
export {
    profileData,
    rankChartTypes,
    recommendChartTypes,
    recommendChartTypesDetailed,
    type ChartFieldRole,
    type ProfiledField,
    type DataProfile,
    type ChartTypeSuggestion,
    type RecommendChartTypesOptions,
    type RecommendedChart,
} from './chart-type-recommendation';

// Field semantics
export {
    type SemanticAnnotation,
    type FormatSpec,
    type DomainConstraint,
    type TickConstraint,
    type ColorSchemeHint,
    type DivergingInfo,
    type FieldSemantics,
    resolveFieldSemantics,
    normalizeAnnotation,
    getRegistryEntry,
    toTypeString,
    resolveFormat,
    fullValueFormat,
    resolveDefaultVisType,
    resolveAggregationDefault,
    resolveDisplayAggregate,
    resolvePivotAggregate,
    resolveZeroClassFromAnnotation,
    resolveScaleType,
    resolveDomainConstraint,
    resolveTickConstraint,
    resolveCanonicalOrder,
    resolveCyclic,
    resolveReversed,
    resolveNice,
    resolveDivergingInfo,
    resolveColorSchemeHint,
    resolveBinningSuggested,
    resolveStackable,
    resolveSortDirection,
} from './field-semantics';
export { isRegistered, getRegisteredTypes } from './type-registry';

// Declarative interactions: the JSON contract read by flint-chart/interactive
export {
    INTERACTION_PRESET_TYPES,
    TRANSITION_EASINGS,
    INTERACTION_CAPABILITIES,
    INTERACTION_CAPABILITY_DESCRIPTIONS,
    INTERACTION_PRESET_REQUIREMENTS,
    declaredInteractionCapabilities,
    supportedInteractionPresets,
    type InteractionPresetType,
    type InteractionCapability,
    type ChartInteractionSupport,
    type InteractionEntry,
    type InteractionSpec,
    type AssistedTargetingOptions,
    type ChartTransition,
    type ChartUpdateTransition,
    type TransitionEasing,
    type TargetDetailsOptions,
    type TargetFeedbackOptions,
} from './interaction-spec';
export {
    CHART_UPDATE_OPS, DEPRECATED_UPDATE_OPS, EMPHASIS_OPACITY, canonicalUpdateOp, isDeprecatedUpdateOp, isTextAnnotationOp,
    type ChartUpdate, type ChartUpdateOp, type EnclosureAnnotationSpec, type ReferenceAnnotationSpec, type RegionAnnotationSpec,
} from './interaction-contracts';
export { comparableValue, selectorConditions, selectorPredicate, selectorRowTest, selectorText, type RowComparison } from './target-selector';
export { chartTable, chartTableRowTest, chartTableStyle, type ChartTable, type ChartTableCell, type ChartTableHeading, type ChartTableFurniture, type ChartTableColumn, type ChartTableStyle, type ChartTableText } from './chart-table';

// ThemeSpec: public visual-system vocabulary and chart-specific grounding
export {
    type ThemeSpec,
    type ThemeInteraction,
    type ThemePreset,
    type DesignDecisions,
    type ThemeReport,
    type Presence,
    type GeometryKind,
    type ThemeGeometry,
    type GroundingContext,
    groundTheme,
    resolveGeometry,
    tokenToPx,
    THEME_PRESETS,
    DEFAULT_THEME_ICON,
    listThemePresets,
    resolveThemeSpec,
    withChrome,
    type ChartChrome,
} from './theme';

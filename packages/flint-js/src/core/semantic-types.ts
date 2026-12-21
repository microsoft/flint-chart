// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { getRegistryEntry, getRegisteredTypes, isRegistered, type VisCategory } from './type-registry';
import { DEFAULT_CYCLIC_SCHEME, type CyclePlacement } from './cyclic-schemes';
import { localeCalendarNames } from './calendar-names';
import { parseTemporalByType } from './temporal-parse';
export type { VisCategory } from './type-registry';

/**
 * =============================================================================
 * SEMANTIC TYPE SYSTEM
 * =============================================================================
 * 
 * Semantic types classify data fields for intelligent chart recommendations.
 * Uses strings for flexibility and easy JSON serialization.
 * 
 * DESIGN GOALS:
 * 1. Comprehensive: Cover common data types seen in real-world datasets
 * 2. Visualization-aware: Map to Vega-Lite encoding types (Q, O, N, T)
 * 3. Hierarchical: Support generalization via lattice structure
 * 4. Simple: Use strings with helper functions, no complex enums
 * 
 * =============================================================================
 * SEMANTIC TYPE LATTICE
 * =============================================================================
 * 
 *                           ┌─────────────┐
 *                           │   AnyType   │
 *                           └──────┬──────┘
 *            ┌────────────────────┼────────────────────┐
 *            ▼                    ▼                    ▼
 *     ┌──────────┐         ┌──────────┐         ┌───────-───┐
 *     │ Temporal │         │ Numeric  │         │Categorical│
 *     └────┬─────┘         └────┬─────┘         └─────┬────┘
 *          │                    │                     │
 *    ┌─────┴─────┐        ┌─────┴─────┐         ┌─────┴─────┐
 *    │           │        │           │         │           │
 *  DateTime     Granule    Measure   Discrete    Entity     Coded
 *    │           │        │           │         │           │
 * DateTime    Year     Quantity    Rank      Category   Status
 * Date        Month    Count       Score     Name       Boolean
 * Time        Day      Price       ID                   Direction
 *             Quarter  Percentage
 *             Decade   Amount
 *                      Temperature
 * 
 * =============================================================================
 */

// ---------------------------------------------------------------------------
// All Semantic Types (as string constants)
// ---------------------------------------------------------------------------

/**
 * All recognized semantic types.
 * Use these constants when comparing or assigning types.
 */
export const SemanticTypes = {
    // =========================================================================
    // TEMPORAL TYPES - Time-related concepts
    // =========================================================================
    
    // Point-in-time (full timestamp precision)
    DateTime: 'DateTime',       // Full date and time: "2024-01-15T14:30:00"
    Date: 'Date',               // Date only: "2024-01-15"
    Time: 'Time',               // Time only: "14:30:00"
    Timestamp: 'Timestamp',     // Unix timestamp (seconds or milliseconds since epoch)
    
    // Temporal granules (discrete time units, inherently ordered)
    Year: 'Year',               // "2024" (as a time unit, not a measure)
    Quarter: 'Quarter',         // "Q1", "Q2", "2024-Q1"
    Month: 'Month',             // "January", "Jan", 1-12
    Week: 'Week',               // "Week 1", 1-52
    Day: 'Day',                 // "Monday", "Mon", 1-31
    Hour: 'Hour',               // 0-23
    
    // Combined temporal
    YearMonth: 'YearMonth',     // "2024-01", "Jan 2024"
    YearQuarter: 'YearQuarter', // "2024-Q1"
    YearWeek: 'YearWeek',       // "2024-W01"
    Decade: 'Decade',           // "1990s", "2000s"
    
    // Temporal duration/span
    Duration: 'Duration',       // Time span: "2 hours", "3 days", milliseconds
    
    // =========================================================================
    // NUMERIC MEASURE TYPES - Continuous values for aggregation
    // =========================================================================
    
    Quantity: 'Quantity',       // Generic continuous measure
    Count: 'Count',             // Discrete count of items
    Amount: 'Amount',           // Monetary or general amounts
    Price: 'Price',             // Unit price
    Percentage: 'Percentage',   // 0-100% or 0-1 ratio
    Temperature: 'Temperature', // Degrees
    
    // Signed measures (can be positive or negative, zero has meaning)
    Profit: 'Profit',             // Gain/loss, profit/deficit
    PercentageChange: 'PercentageChange', // Growth rate, change %
    Sentiment: 'Sentiment',       // Positive/negative sentiment score
    Correlation: 'Correlation',   // Positive/negative correlation coefficient
    
    // =========================================================================
    // NUMERIC DISCRETE TYPES - Numbers with ordinal/identifier meaning
    // =========================================================================
    
    Rank: 'Rank',               // Position in ordered list: 1st, 2nd, 3rd
    ID: 'ID',                   // Unique identifier (not for aggregation!)
    Score: 'Score',             // Rating score: 1-5, 1-10, 0-100
    
    // =========================================================================
    // GEOGRAPHIC TYPES - Location-based data
    // =========================================================================
    
    Latitude: 'Latitude',       // -90 to 90
    Longitude: 'Longitude',     // -180 to 180
    Country: 'Country',         // Country name or code
    State: 'State',             // State/Province
    City: 'City',               // City name
    Region: 'Region',           // Geographic region
    Address: 'Address',         // Street address (geo lookup)
    ZipCode: 'ZipCode',         // Postal code (geo lookup)
    
    // =========================================================================
    // CATEGORICAL ENTITY TYPES - Named entities
    // =========================================================================
    
    Category: 'Category',       // Discrete category / product / entity class
    Name: 'Name',               // Generic named entity (person, company, product, etc.)
    
    // =========================================================================
    // CATEGORICAL CODED TYPES - Discrete categories/statuses
    // =========================================================================
    
    Status: 'Status',           // State: "Active", "Pending", "Closed"
    Boolean: 'Boolean',         // True/False, Yes/No
    Direction: 'Direction',     // Compass direction: "N", "NE", "East", etc.
    
    // =========================================================================
    // BINNED/RANGE TYPES - Discretized continuous values
    // =========================================================================
    
    Range: 'Range',             // Numeric range, age group, binned values
    
    // =========================================================================
    // FALLBACK TYPES
    // =========================================================================
    
    Number: 'Number',           // Measure not to be added up (or additivity unknown); totals are Count, Amount, Quantity or Profit
    IndexNumber: 'IndexNumber', // A value against a base (100 = the start, or 2015 = 100); not a row index (that is ID)
    Unknown: 'Unknown',         // Cannot determine type
} as const;

// Type for any semantic type string
export type SemanticType = typeof SemanticTypes[keyof typeof SemanticTypes];

// ---------------------------------------------------------------------------
// Visualization Categories  →  defined in type-registry.ts (single source of truth)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Type Sets for Classification — derived from type-registry.ts
// ---------------------------------------------------------------------------

// timeseriesXTypes: REMOVED — derived from type-registry.ts via isTimeSeriesType()

/**
 * Types suitable for quantitative encoding (true continuous measures).
 *
 * Derived from the registry: aggRole ∈ {additive, intensive, signed-additive, measure},
 * excluding Score/Rating (t1='Score') which behave as bounded ordinal scales
 * for vis purposes (e.g., 1–5 star rating). This is an intentional vis-level
 * distinction, not a mathematical one.
 */
export const measureTypes = new Set<string>(
    getRegisteredTypes().filter(t => {
        const e = getRegistryEntry(t);
        return ['additive', 'intensive', 'signed-additive', 'measure'].includes(e.aggRole) && e.t1 !== 'Score';
    })
);

/** Numeric types that should NOT be used as measures (don't aggregate) */
export const nonMeasureNumericTypes = new Set<string>([
    'Rank', 'ID', 'Score',
    'Year', 'Month', 'Day', 'Hour',
    'Latitude', 'Longitude',
]);

/**
 * Types suitable for categorical color/grouping encoding.
 *
 * Derived from the registry: types that include 'nominal' in visEncodings
 * (at any position — Direction has ['ordinal','nominal']),
 * plus binned types (Range, AgeGroup) which also work as categorical for
 * color/grouping despite having 'ordinal' as their primary encoding.
 * Excludes identifiers (ID) which are nominal but not useful for grouping.
 */
export const categoricalTypes = new Set<string>(
    getRegisteredTypes().filter(t => {
        const e = getRegistryEntry(t);
        return (e.visEncodings.includes('nominal') && e.aggRole !== 'identifier') || e.t1 === 'Binned';
    })
);

/**
 * Types suitable for ordinal encoding (have inherent order).
 *
 * Derived from the registry: types whose visEncodings include 'ordinal'.
 */
export const ordinalTypes = new Set<string>(
    getRegisteredTypes().filter(t => {
        const e = getRegistryEntry(t);
        return e.visEncodings.includes('ordinal');
    })
);

// geoTypes, geoCoordinateTypes, geoLocationTypes: REMOVED — derived from type-registry.ts
// via isGeoType(), isGeoCoordinateType(), isGeoLocationString()

// ---------------------------------------------------------------------------
// Type Hierarchy — REMOVED
// ---------------------------------------------------------------------------
// The typeHierarchy map and its helper functions (getParentType,
// getAncestorTypes, isSubtypeOf) have been removed. They were unused
// externally — no consumer ever imported them.
//
// The registry's t0/t1 dimensions capture family grouping (e.g., all
// Amount types share t1='Amount'). If fine-grained parent-child lattice
// traversal is ever needed in the future, it can be rebuilt from
// type-registry.ts with an explicit `parent` field per entry.
// ---------------------------------------------------------------------------

// visCategoryMap: REMOVED — derived from type-registry.ts via getRegistryEntry().visEncodings[0]

// ---------------------------------------------------------------------------
// Helper Functions
// ---------------------------------------------------------------------------

/**
 * Get the Vega-Lite visualization category for a semantic type.
 * Derived from the registry's visEncodings[0] (primary encoding).
 * Returns null for unrecognised types so callers can fall back
 * to data-driven inference.
 */
export function getVisCategory(semanticType: string): VisCategory | null {
    // Return null for empty, 'Unknown', or any unregistered type string
    // so callers fall back to data-driven inference (inferVisCategory).
    if (!semanticType || !isRegistered(semanticType)) return null;
    return getRegistryEntry(semanticType).visEncodings[0] ?? null;
}

/** Only numeric observations can contradict a calendar bucket. Leave labels, mixed
 * fields and compound date codes to their own ordering and parsing rules. */
export function checkedGranuleType(type: string, values: readonly unknown[]): string {
    if (!['Hour', 'Day', 'Week', 'Month', 'Quarter', 'Year', 'Decade'].includes(type)) return type;
    let continuous = false;
    for (const value of values) {
        if (value == null) continue;
        if (typeof value !== 'number' || !Number.isFinite(value)) return type;
        if (!Number.isInteger(value) || (type === 'Hour' && (value < 0 || value > 23))) continuous = true;
    }
    return continuous ? 'Quantity' : type;
}


/** ISO 8601 calendar dates and times: `2025-07`, `2025-07-01`, `2025-07-01T09:30:00Z`. */
const ISO_DATE = /^\d{4}-\d{2}(-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?)?$/;
/** US slash dates (`7/1/2025`), which every engine reads the same way. */
const US_SLASH_DATE = /^\d{1,2}\/\d{1,2}\/\d{4}$/;

/**
 * Whether an untyped string is a date every renderer reads the same way: an ISO date or time,
 * or a full calendar date Flint reads itself (`Jan 15, 2025`, `2025/01/15`). Labels that only some
 * engines parse (`2025-July`, `Jul 2025`) stay categories unless a semantic type says otherwise.
 */
export function isUnambiguousDateString(value: string): boolean {
    const text = value.trim();
    if (ISO_DATE.test(text)) return Number.isFinite(Date.parse(text));
    if (US_SLASH_DATE.test(text)) return Number.isFinite(Date.parse(text));
    return parseTemporalByType(text, 'Date') !== null;
}

/**
 * Infer a VisCategory from raw data values when no semantic type is available.
 * Mirrors the DataType → VL encoding type mapping:
 *   number/integer → quantitative, boolean → nominal, date → temporal, string → nominal.
 */
export function inferVisCategory(values: any[]): VisCategory {
    if (values.length === 0) return 'nominal';
    const isBoolean = (v: any) => v === true || v === false || Object.prototype.toString.call(v) === '[object Boolean]';
    const isNumber = (v: any) => !isNaN(+v) && !(Object.prototype.toString.call(v) === '[object Date]');
    const isDate = (v: any) => {
        if (v instanceof Date) return !isNaN(v.getTime());
        if (typeof v === 'string') return isUnambiguousDateString(v);
        return !isNaN(Date.parse(v));
    };
    const nonNull = values.filter(v => v != null);
    if (nonNull.length === 0) return 'nominal';
    if (nonNull.every(isBoolean)) return 'nominal';
    if (nonNull.every(isNumber)) return 'quantitative';
    if (nonNull.every(isDate)) return 'temporal';
    return 'nominal';
}

/**
 * Check if a semantic type is a true measure (suitable for quantitative encoding).
 */
export function isMeasureType(semanticType: string): boolean {
    return measureTypes.has(semanticType);
}

/**
 * Check if a semantic type is suitable for time-series X axis.
 * Derived from type-registry: t0 === 'Temporal' but not Duration.
 */
export function isTimeSeriesType(semanticType: string): boolean {
    const entry = getRegistryEntry(semanticType);
    return entry.t0 === 'Temporal' && entry.t1 !== 'Duration';
}

/**
 * Check if a semantic type is categorical (suitable for color/grouping).
 */
export function isCategoricalType(semanticType: string): boolean {
    return categoricalTypes.has(semanticType);
}

/**
 * Check if a semantic type is ordinal (has inherent order).
 */
export function isOrdinalType(semanticType: string): boolean {
    return ordinalTypes.has(semanticType);
}

/**
 * Check if a semantic type is geographic.
 * Derived from type-registry: t0 === 'Geographic'.
 */
export function isGeoType(semanticType: string): boolean {
    return getRegistryEntry(semanticType).t0 === 'Geographic';
}

/**
 * Check if a semantic type is a geographic coordinate (lat/lon).
 * Derived from type-registry: t1 === 'GeoCoordinate'.
 */
export function isGeoCoordinateType(semanticType: string): boolean {
    return getRegistryEntry(semanticType).t1 === 'GeoCoordinate';
}

/**
 * Check if a semantic type is a named geographic location.
 * Derived from type-registry: t1 === 'GeoPlace'.
 */
export function isGeoLocationString(semanticType: string): boolean {
    return getRegistryEntry(semanticType).t1 === 'GeoPlace';
}

/**
 * Check if a semantic type is numeric but should not be aggregated.
 */
export function isNonMeasureNumeric(semanticType: string): boolean {
    return nonMeasureNumericTypes.has(semanticType);
}

// ---------------------------------------------------------------------------
// Zero-Baseline Classification  →  data lives in type-registry.ts (zeroBaseline, zeroPad)
// ---------------------------------------------------------------------------

/**
 * Classification of whether zero is a meaningful baseline for a semantic type.
 *
 * - `meaningful`: 0 has a real-world interpretation (absence of the measured thing).
 *   Comparisons to zero and ratios between values are meaningful.
 *   Examples: Count, Revenue, Distance, Weight.
 *
 * - `arbitrary`: 0 is either meaningless, doesn't exist, or is an arbitrary
 *   reference point. The data's range is what matters.
 *   Examples: Temperature (0°F is arbitrary), Year (year 0 doesn't exist),
 *   Rank (0th place doesn't exist).
 *
 * - `contextual`: 0 is meaningful but data-fitting may be better when data
 *   is concentrated far from zero and the mark is not bar/area.
 *   Examples: Percentage (0–100% natural, but 48–52% benefits from zoom),
 *   Score (1–5 scale, but 4.2–4.8 benefits from zoom).
 */
export type ZeroClass = 'meaningful' | 'arbitrary' | 'contextual';

/**
 * Result of the zero-baseline decision.
 * Encapsulates both the boolean decision and domain padding for non-zero axes.
 */
export interface ZeroDecision {
    /** Whether the axis should include zero */
    zero: boolean;
    /**
     * For non-zero axes: fraction of data range to pad on each side
     * so edge values aren't crushed against the axis boundary.
     * e.g. 0.05 = 5% padding on each side.
     */
    domainPadFraction: number;
    /** The zero class that drove this decision */
    zeroClass: ZeroClass | 'unknown';
    /**
     * Whether this is a *forced* (non-debatable) decision:
     *   - `true`  → mandatory: a length/area mark, data that crosses zero, or a
     *     zero-meaningful type on a length mark. Including zero is structural.
     *   - `false` → the engine still has a recommended `zero`, but anchoring at
     *     zero is at least conceptually a choice.
     * `forced` records the structural side of the decision; it is NOT the gate
     * for the UI toggle — see `uncertain` below.
     */
    forced: boolean;
    /**
     * Whether the zero-vs-fit choice is a *genuine toss-up worth surfacing* to
     * the user. Hosts read this (via the property `check`) to decide whether to
     * show the "Zero X/Y" toggle at all.
     *
     * We deliberately keep this narrow to avoid UI clutter: it is `true` ONLY
     * for a zero-meaningful field on a position mark whose data sits far enough
     * from zero that anchoring at zero would noticeably compress the view (a
     * real zoom-in-vs-anchor tradeoff). Every other case — arbitrary types
     * (zero is meaningless, just fit the data), contextual types (the engine's
     * data-range call is confident enough), meaningful types whose data already
     * spans most of the way to zero (the choice barely changes anything), and
     * all forced/unknown cases — is `false`, so no toggle is shown and the
     * engine's `zero` value simply applies. The engine's `zero` remains the
     * recommended default when the toggle is shown.
     */
    uncertain: boolean;
}

// zeroMeaningfulTypes, zeroArbitraryTypes, zeroContextualTypes, zeroPadMap:
// REMOVED — now stored as zeroBaseline/zeroPad in type-registry.ts

/**
 * Classify a semantic type's relationship to zero.
 * Derived from the registry's zeroBaseline dimension.
 */
export function getZeroClass(semanticType: string): ZeroClass | 'unknown' {
    const baseline = getRegistryEntry(semanticType).zeroBaseline;
    if (baseline === 'none') return 'unknown';
    return baseline;
}

/**
 * Compute whether a quantitative axis should start at zero, based on
 * semantic type, mark type, channel, and data values.
 *
 * Priority: semantic type > mark type > data range > VL default.
 *
 * This is a pure decision function — it returns a ZeroDecision object
 * without modifying any spec. The caller applies the decision to VL.
 *
 * @param semanticType  The semantic type of the field (e.g. 'Amount', 'Temperature')
 * @param channel       The VL channel ('x', 'y', 'size', etc.)
 * @param markType      The mark type ('bar', 'line', 'point', etc.)
 * @param values        Optional numeric data values for data-range analysis
 */
/**
 * Above this ratio of dataMin/dataMax, the data band sits far enough above
 * zero that anchoring the axis at zero would leave at least half the axis
 * empty — a big enough gap that "zoom into the data" vs "keep the zero
 * reference" is a genuine toss-up worth offering as a toggle. Below it, the
 * data already spans most of the way to zero, so including zero barely changes
 * the view and we keep it on silently.
 */
const ZERO_BASELINE_GAP_THRESHOLD = 0.5;

/**
 * True when strictly-positive data sits far enough from zero that anchoring at
 * zero would noticeably compress the view (see ZERO_BASELINE_GAP_THRESHOLD).
 * Returns false for empty data or any data that touches/crosses zero (there the
 * baseline is inside the data range, so it is not a debatable gap).
 */
function dataFarFromZero(values?: number[]): boolean {
    if (!values || values.length === 0) return false;
    const dataMin = Math.min(...values);
    const dataMax = Math.max(...values);
    if (dataMin <= 0 || dataMax <= 0) return false;
    return dataMin / dataMax >= ZERO_BASELINE_GAP_THRESHOLD;
}

/**
 * Charts that draw a distribution: where values fall and how they spread is the read, so their value
 * axis is a position, not a length. (A density's own height is computed, never a data channel.)
 */
const DISTRIBUTION_CHARTS = new Set(['Boxplot', 'Violin Plot', 'Density Plot', 'Ridgeline Plot', 'ECDF Plot']);

/** The mark the zero baseline is decided for: a distribution chart's value axis reads as positions. */
export function zeroMarkType(chartType: string | undefined, templateMarkType: string | undefined): string {
    if (chartType && DISTRIBUTION_CHARTS.has(chartType)) return 'boxplot';
    return templateMarkType || 'point';
}

/** The value a rebased series starts at. */
const INDEX_BASE = 100;
/** Generic measures an author may type an index as. */
const INDEX_CANDIDATES = new Set(['Quantity', 'Number', 'Amount', 'Price']);

/** A value to order rows by along the index axis: a number, or a date's time. */
function orderOf(value: unknown): number {
    if (typeof value === 'number') return value;
    if (value instanceof Date) return value.getTime();
    return Date.parse(String(value));
}

/**
 * The type a measure's zero is decided for. An index is read against its base, not zero: where a
 * generic measure (Quantity, Number, Amount, Price) has several series that each start at exactly 100
 * at their first point along the index axis, it is decided as an `IndexNumber`, whatever it was typed.
 * Bars keep their type: a bar is a length from zero.
 */
export function zeroSemanticType(
    semanticType: string,
    rows: readonly Record<string, unknown>[],
    field: string,
    orderField: string | undefined,
    seriesField: string | undefined,
    markType: string,
): string {
    if (!INDEX_CANDIDATES.has(semanticType) || !orderField || !seriesField) return semanticType;
    if (['bar', 'area', 'rect'].includes(markType)) return semanticType;
    const first = new Map<unknown, { at: number; value: unknown }>();
    for (const row of rows) {
        const at = orderOf(row[orderField]);
        if (!Number.isFinite(at)) continue;
        const seen = first.get(row[seriesField]);
        if (!seen || at < seen.at) first.set(row[seriesField], { at, value: row[field] });
    }
    if (first.size < 2) return semanticType;
    return [...first.values()].every(({ value }) => typeof value === 'number' && Math.abs(value - INDEX_BASE) < 1e-6) ? 'IndexNumber' : semanticType;
}

export function computeZeroDecision(
    semanticType: string,
    channel: string,
    markType: string,
    values?: number[],
    intrinsicDomain?: readonly [number, number],
): ZeroDecision {
    const isBarLike = ['bar', 'area', 'rect'].includes(markType);
    // A distribution's values are positions too: the box and its spread are the read, not a length.
    const isScatterMark = markType === 'circle' || markType === 'point' || markType === 'boxplot';
    // A line runs along x, so x is its index, not a measured length.
    const isLineIndex = (markType === 'line' || markType === 'trail') && channel === 'x';
    const isPositional = ['x', 'y'].includes(channel);
    const entry = getRegistryEntry(semanticType);
    // A stated scale that starts above zero (a 1–5 rating) has no meaningful zero.
    const zeroClass = intrinsicDomain && intrinsicDomain[0] > 0 ? 'arbitrary' : getZeroClass(semanticType);

    // A distribution whose values reach or cross zero keeps it in view: the data already spans it.
    if (markType === 'boxplot' && isPositional && values && values.length > 0 && Math.min(...values) <= 0) {
        return { zero: true, domainPadFraction: 0, zeroClass, forced: true, uncertain: false };
    }

    // --- Zero-meaningful types: zero is the conventional baseline ---
    if (zeroClass === 'meaningful') {
        // Length marks (bar/area/rect): the baseline is structurally required —
        // a bar's length is meaningless without zero. Not debatable.
        if (isBarLike) {
            return { zero: true, domainPadFraction: 0, zeroClass, forced: true, uncertain: false };
        }
        // Scatter (circle/point position) and a line's index axis: the read is
        // shape along the data, not distance from zero — data-fit is the
        // conventional default. Offer Zero X/Y as an opt-in toggle when the
        // user wants a zero reference.
        if (isPositional && (isScatterMark || isLineIndex)) {
            if (values && values.length > 0 && Math.min(...values) <= 0) {
                return { zero: true, domainPadFraction: 0, zeroClass, forced: true, uncertain: false };
            }
            return {
                zero: false,
                domainPadFraction: entry.zeroPad || 0.05,
                zeroClass,
                forced: false,
                uncertain: true,
            };
        }
        // Position marks (line/strip): zero is the conventional reference,
        // so the recommended default is ON. We only *offer* the toggle when the
        // data sits far enough from zero that anchoring at zero would noticeably
        // compress the view — a genuine zoom-in-vs-keep-the-reference toss-up.
        // When the data already spans most of the way to zero, the choice barely
        // changes anything, so we keep zero on silently and hide the toggle.
        return {
            zero: true,
            domainPadFraction: 0,
            zeroClass,
            forced: false,
            uncertain: dataFarFromZero(values),
        };
    }

    // --- Zero-arbitrary types: never zero, apply padding ---
    if (zeroClass === 'arbitrary') {
        // Exception: bar/area marks with data that touches/crosses zero —
        // the baseline is structurally required, so this is forced.
        if (isBarLike && values && values.length > 0) {
            const dataMin = Math.min(...values);
            if (dataMin <= 0) {
                return { zero: true, domainPadFraction: 0, zeroClass, forced: true, uncertain: false };
            }
        }
        // Strictly away from zero on an arbitrary scale: zero is meaningless
        // here, so data-fit is simply the right answer — there is nothing to
        // debate and no toggle is offered.
        return {
            zero: false,
            domainPadFraction: entry.zeroPad || 0.05,
            zeroClass,
            forced: false,
            uncertain: false,
        };
    }

    // --- Contextual types: use data range + mark to decide ---
    if (zeroClass === 'contextual' && values && values.length > 0) {
        const dataMin = Math.min(...values);
        const dataMax = Math.max(...values);

        // Data touches/crosses zero → include it (forced: the baseline is
        // inside the data range).
        if (dataMin <= 0) {
            return { zero: true, domainPadFraction: 0, zeroClass, forced: true, uncertain: false };
        }

        // How far is data from zero?
        const proximity = dataMax > 0 ? dataMin / dataMax : 0;

        // Close to zero → include it. The engine's data-range call is confident
        // enough here, so no toggle is offered.
        if (proximity < 0.3) {
            return { zero: true, domainPadFraction: 0, zeroClass, forced: false, uncertain: false };
        }

        // Far from zero + bar/area → still include (bar length integrity, forced).
        if (isBarLike) {
            return { zero: true, domainPadFraction: 0, zeroClass, forced: true, uncertain: false };
        }

        // Far from zero + non-bar → data-fit with padding (engine's call, no toggle).
        return { zero: false, domainPadFraction: 0.05, zeroClass, forced: false, uncertain: false };
    }

    // --- No semantic type or unrecognized → no opinion, let VL decide ---
    // Unknown class is never debatable: we have no basis for a toggle.
    if (isBarLike && isPositional) {
        return { zero: true, domainPadFraction: 0, zeroClass: 'unknown', forced: true, uncertain: false };
    }
    return { zero: false, domainPadFraction: 0.05, zeroClass: 'unknown', forced: true, uncertain: false };
}

/**
 * Compute padded domain bounds for a non-zero axis.
 * Pure computation — returns [paddedMin, paddedMax] without modifying any spec.
 *
 * @param values         Numeric data values
 * @param padFraction    Fraction of data range to pad on each side
 * @returns              [paddedMin, paddedMax] or null if padding is not applicable
 */
export function computePaddedDomain(
    values: number[],
    padFraction: number,
): [number, number] | null {
    if (padFraction <= 0 || values.length < 2) return null;

    const dataMin = Math.min(...values);
    const dataMax = Math.max(...values);
    const span = dataMax - dataMin;
    if (span <= 0) return null;

    const padding = span * padFraction;
    return [dataMin - padding, dataMax + padding];
}

// ---------------------------------------------------------------------------
// Color Scheme Recommendations
// ---------------------------------------------------------------------------

export type ColorSchemeType = 'categorical' | 'sequential' | 'diverging' | 'cyclic';

export interface ColorSchemeRecommendation {
    scheme: string;
    type: ColorSchemeType;
    reason: string;
    /** For diverging schemes, the recommended midpoint value */
    domainMid?: number;
    /**
     * For diverging schemes stepped into classes, how the midpoint sits among them: a neutral class
     * `'auto'` (a step wide) or this far either side of it; unset, the midpoint is a break.
     */
    neutral?: number | 'auto';
}

// getDivergingMidpoint: REMOVED — superseded by resolveDivergingInfo() in field-semantics.ts
// which uses a priority chain (unit → type-intrinsic → domain → data) and
// distinguishes inherent vs conditional diverging.

/**
 * Vega-Lite color schemes organized by use case
 * See: https://vega.github.io/vega/docs/schemes/
 */
const colorSchemes = {
    // Categorical (nominal) - good for distinct categories
    categorical: {
        default: 'category10',
        large: 'category20',
        pastel: 'pastel1',
        accent: 'accent',
        paired: 'paired',      // Good for paired comparisons
        set1: 'set1',          // Distinct, saturated
        set2: 'set2',          // Pastel
        set3: 'set3',          // Larger set
        tableau10: 'tableau10',
        tableau20: 'tableau20',
    },
    // Sequential - good for ordered/quantitative data
    sequential: {
        blues: 'blues',
        greens: 'greens',
        oranges: 'oranges',
        reds: 'reds',
        purples: 'purples',
        greys: 'greys',
        // Multi-hue sequential
        viridis: 'viridis',
        inferno: 'inferno',
        magma: 'magma',
        plasma: 'plasma',
        turbo: 'turbo',
        // Domain-specific
        yellowGreen: 'yellowgreen',
        yellowOrangeBrown: 'yelloworangebrown',
        goldGreen: 'goldgreen',
        goldOrange: 'goldorange',
        goldRed: 'goldred',
    },
    // Diverging - good for data with meaningful center point
    diverging: {
        redBlue: 'redblue',
        blueOrange: 'blueorange',
        redGrey: 'redgrey',
        redYellowBlue: 'redyellowblue',
        redYellowGreen: 'redyellowgreen',
        pinkYellowGreen: 'pinkyellowgreen',
        purpleGreen: 'purplegreen',
        purpleOrange: 'purpleorange',
        brownBlueGreen: 'brownbluegreen',
    },
};

/**
 * Which end of a diverging scale gets the warm arm.
 *
 * Every diverging scheme Vega names runs from its *first*-named colour at the
 * domain minimum to its last at the maximum: `redblue` is red at the bottom
 * and blue at the top, `blueorange` the other way round. So choosing a scheme
 * is choosing a polarity, and the polarity belongs to the field, not to the
 * palette. Only two orders are intrinsic, and they point opposite ways:
 *
 *   - **Intensity.** Warm means *more*. Nobody reads blue as hotter, denser or
 *     faster. Temperature is the plain case, but so is any measure whose two
 *     ends are simply less and more of one thing, pivoted at a reference we
 *     picked. Warm belongs at the top.
 *   - **Valence.** Red means *loss*. Money below zero, a shrinking share, a
 *     poor score, a negative sentiment. Here the sign is the reading, and red
 *     is the side the reader is meant to wince at. Warm belongs at the bottom.
 *
 * Nothing else is intrinsic. Two named sides — a political lean, agree against
 * disagree — carry their colour in the categories, not in the scale. And a
 * field with no valence at all still leaves the reader holding "warmer is
 * more", which is why intensity, not valence, is what we assume when the type
 * tells us nothing.
 */
const DIVERGING_WARM_HIGH = 'blueorange';
const DIVERGING_WARM_LOW = 'redblue';

/**
 * Get recommended color scheme based on semantic type and encoding context.
 * 
 * @param semanticType - The semantic type of the field
 * @param encodingType - The Vega-Lite encoding type ('nominal', 'ordinal', 'quantitative')
 * @param uniqueValueCount - Number of unique values (for categorical sizing)
 * @param fieldName - Field name (for consistent hashing)
 * @param values - Optional actual data values (for inspecting data range)
 * @param colorHint - Optional classification from resolveColorSchemeHint().
 *        When provided, the hint's type ('diverging'|'sequential'|'categorical')
 *        overrides inline detection, avoiding duplicate diverging logic.
 */
export function getRecommendedColorScheme(
    semanticType: string | undefined,
    encodingType: 'nominal' | 'ordinal' | 'quantitative' | 'temporal',
    uniqueValueCount: number = 10,
    fieldName: string = '',
    values: any[] = [],
    colorHint?: { type: 'categorical' | 'sequential' | 'diverging' | 'cyclic' },
): ColorSchemeRecommendation {
    
    // Helper for consistent scheme selection from array
    const pickScheme = (schemes: string[], name: string): string => {
        let hash = 0;
        for (let i = 0; i < name.length; i++) {
            hash = ((hash << 5) - hash) + name.charCodeAt(i);
            hash = hash & hash;
        }
        return schemes[Math.abs(hash) % schemes.length];
    };

    // If no semantic type, use defaults based on encoding type
    if (!semanticType) {
        if (encodingType === 'quantitative') {
            return { scheme: 'viridis', type: 'sequential', reason: 'default for quantitative' };
        }
        if (encodingType === 'ordinal') {
            return { scheme: 'blues', type: 'sequential', reason: 'default for ordinal' };
        }
        // nominal/temporal default to categorical — use saturated schemes for readability
        return { 
            scheme: uniqueValueCount > 10 ? 'tableau20' : 'tableau10', 
            type: 'categorical', 
            reason: 'default for categorical' 
        };
    }

    // --- Diverging-capable types ---
    // When a colorHint is provided (from resolveColorSchemeHint), it drives the
    // diverging/sequential decision. Without a hint, fall back to sequential.
    // This avoids duplicating the diverging detection logic from field-semantics.ts.

    // Temperature
    if (semanticType === 'Temperature') {
        if (colorHint?.type === 'diverging') {
            return { scheme: DIVERGING_WARM_HIGH, type: 'diverging', reason: 'temperature diverging around freezing point, warm end high' };
        }
        return { scheme: 'reds', type: 'sequential', reason: 'temperature single-direction uses sequential' };
    }

    // Percentage
    if (semanticType === 'Percentage') {
        if (colorHint?.type === 'diverging') {
            return { scheme: DIVERGING_WARM_LOW, type: 'diverging', reason: 'percentage spans positive and negative, red is the losing side' };
        }
        return { scheme: 'oranges', type: 'sequential', reason: 'percentage all same sign uses sequential' };
    }

    // Price/Amount
    if (['Price', 'Amount'].includes(semanticType)) {
        if (colorHint?.type === 'diverging') {
            return { scheme: DIVERGING_WARM_LOW, type: 'diverging', reason: 'financial data spans positive and negative, red is the losing side' };
        }
        return { scheme: 'goldgreen', type: 'sequential', reason: 'financial data uses gold-green' };
    }

    // Score - evaluation metrics; diverging when hint says so (e.g., domain midpoint)
    if (semanticType === 'Score') {
        if (colorHint?.type === 'diverging') {
            return { scheme: DIVERGING_WARM_LOW, type: 'diverging', reason: 'score diverging around midpoint, red is the poor side' };
        }
        return { scheme: 'yelloworangebrown', type: 'sequential', reason: 'scores use warm sequential' };
    }

    // Rank - use single-hue sequential
    if (semanticType === 'Rank') {
        return { scheme: 'purples', type: 'sequential', reason: 'ranks use single-hue sequential' };
    }

    // Ranges - use sequential
    if (semanticType === 'Range') {
        return { scheme: 'blues', type: 'sequential', reason: 'range groups use sequential' };
    }

    // Cyclic discrete fields (Direction, Month, Quarter, Week, Day, Hour) wrap seamlessly from end
    // back to start when the cycle is sufficiently populated; incomplete arcs (e.g. only N and W,
    // or Jan–Mar) fall back to categorical for crisp distinction.
    if (colorHint?.type === 'cyclic') {
        return {
            scheme: DEFAULT_CYCLIC_SCHEME,
            type: 'cyclic',
            reason: 'cyclic field wraps seamlessly without a start/end seam',
        };
    }
    if (colorHint?.type === 'categorical' && getRegistryEntry(semanticType).domainShape === 'cyclic') {
        return {
            scheme: uniqueValueCount > 10 ? 'tableau20' : 'tableau10',
            type: 'categorical',
            reason: 'incomplete cycle uses categorical palette for clear distinction',
        };
    }

    // Non-cyclic temporal granules (Year, Decade) - sequential for continuity
    if (ordinalTypes.has(semanticType) && ['Year', 'Decade'].includes(semanticType)) {
        return { scheme: 'viridis', type: 'sequential', reason: 'temporal granules use perceptually uniform' };
    }

    // Geographic locations - use geographic-friendly palettes
    if (getRegistryEntry(semanticType ?? '').t1 === 'GeoPlace') {
        if (uniqueValueCount <= 10) {
            // Not a pastel set. A pastel is chosen for filled area — a
            // choropleth, a stacked band — where there is enough of it to read
            // a faint hue. A place just as often arrives as a one-pixel line
            // or as the colour of its own label, and set2's yellow on white is
            // then a line the reader has to hunt for.
            return { scheme: 'tableau10', type: 'categorical', reason: 'places are named categories, at a contrast that survives thin marks' };
        }
        return { scheme: 'tableau20', type: 'categorical', reason: 'many regions use large categorical' };
    }

    // Status/Boolean - use accent colors for clear distinction
    if (['Status', 'Boolean'].includes(semanticType)) {
        return { scheme: 'set1', type: 'categorical', reason: 'status uses high-contrast categorical' };
    }

    // Categories - use standard categorical
    if (semanticType === 'Category') {
        return { 
            scheme: uniqueValueCount > 10 ? 'tableau20' : 'tableau10', 
            type: 'categorical', 
            reason: 'categories use standard categorical' 
        };
    }

    // Names (persons, companies, products) - use saturated schemes for readability
    if (semanticType === 'Name') {
        return {
            scheme: uniqueValueCount > 8 ? 'tableau20' : 'tableau10',
            type: 'categorical',
            reason: 'names use readable categorical'
        };
    }

    // Duration - use sequential (longer = more intense)
    if (semanticType === 'Duration') {
        return { scheme: 'oranges', type: 'sequential', reason: 'duration uses intensity-based sequential' };
    }

    // Quantity/Count/Distance/etc. - general measures
    // Check colorHint first — signed measures (Profit, Sentiment, Correlation,
    // PercentageChange) pass through here and should honor their diverging hint.
    if (measureTypes.has(semanticType)) {
        if (colorHint?.type === 'diverging') {
            // A signed measure splits into gain and loss, so red goes to the
            // bottom. Everything else that happens to straddle a pivot — a
            // bare Quantity, a Count, a Distance — splits into less and more,
            // and there red at the bottom would tell the reader that small is
            // bad when all we meant was small.
            const signed = getRegistryEntry(semanticType).t1 === 'SignedMeasure';
            return signed
                ? { scheme: DIVERGING_WARM_LOW, type: 'diverging', reason: 'signed measure, red is the negative side' }
                : { scheme: DIVERGING_WARM_HIGH, type: 'diverging', reason: 'measure with no valence, warm end high' };
        }
        const sequentialSchemes = ['viridis', 'blues', 'greens', 'reds', 'yelloworangebrown', 'goldgreen'];
        return { 
            scheme: pickScheme(sequentialSchemes, fieldName), 
            type: 'sequential', 
            reason: 'measures use perceptually uniform sequential' 
        };
    }

    // Ordinal types not already handled
    if (ordinalTypes.has(semanticType) || encodingType === 'ordinal') {
        const ordinalSchemes = ['blues', 'greens', 'purples', 'oranges'];
        return { 
            scheme: pickScheme(ordinalSchemes, fieldName), 
            type: 'sequential', 
            reason: 'ordinal data uses sequential scheme' 
        };
    }

    // Default categorical for nominal
    if (encodingType === 'nominal' || encodingType === 'temporal') {
        return { 
            scheme: uniqueValueCount > 10 ? 'tableau20' : 'tableau10', 
            type: 'categorical', 
            reason: 'default categorical palette' 
        };
    }

    // Fallback
    return { scheme: 'viridis', type: 'sequential', reason: 'universal fallback' };
}

// getRecommendedColorSchemeWithMidpoint: REMOVED — diverging midpoint is now
// resolved via resolveDivergingInfo() in field-semantics.ts and applied directly
// by the caller in resolve-semantics.ts. See resolveChannelSemantics().

// ===========================================================================
// Canonical Ordinal Sort Orders
// ===========================================================================

/**
 * Well-known canonical ordinal sequences.
 *
 * Used to detect when data values belong to a known ordinal domain
 * (months, days of the week, quarters, etc.) and sort them in their
 * natural order instead of alphabetically or by a quantitative axis.
 */

/** Full and abbreviated English month names (case-insensitive lookup). */
const MONTH_FULL = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const MONTH_ABBR3 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTH_NUM = ['1','2','3','4','5','6','7','8','9','10','11','12'];

/** Full and abbreviated English day-of-week names. */
const DOW_FULL = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const DOW_ABBR3 = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const DOW_ABBR2 = ['Mo','Tu','We','Th','Fr','Sa','Su'];

/** Sunday-first variant (US convention). */
const DOW_FULL_SUN = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DOW_ABBR3_SUN = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

/** Quarter labels. */
const QUARTER_LABELS = ['Q1','Q2','Q3','Q4'];

/** Compass directions — clockwise from North (top of chart). */
const COMPASS_8 = ['N','NE','E','SE','S','SW','W','NW'];
const COMPASS_8_FULL = ['North','Northeast','East','Southeast','South','Southwest','West','Northwest'];
const COMPASS_4 = ['N','E','S','W'];
const COMPASS_4_FULL = ['North','East','South','West'];

/** Hours of the day (0..23) in 24-hour numeric and HH:00 label forms. */
const HOUR_NUM = Array.from({ length: 24 }, (_, h) => String(h));
const HOUR_PAD = Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0'));
const HOUR_CLOCK = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);

/** Weeks of the year (1..52) in numeric and W1..W52 forms. */
const WEEK_NUM = Array.from({ length: 52 }, (_, w) => String(w + 1));
const WEEK_W = Array.from({ length: 52 }, (_, w) => `W${w + 1}`);
const WEEK_WPAD = Array.from({ length: 52 }, (_, w) => `W${String(w + 1).padStart(2, '0')}`);

interface OrdinalSequence {
    /** Canonical labels in order */
    labels: string[];
    /** Case-insensitive matching */
    caseInsensitive: boolean;
    /**
     * Every name of each place, by match key (`key`): a locale's month or day names, which know
     * each place by several names (long and short, alone and in a date).
     */
    names?: ReadonlyMap<string, number>;
    /** The match key of a value among `names`, folded as the locale folds it (`calendarKey`). */
    key?: (text: string) => string;
}

/** All known ordinal sequences, keyed by semantic type. */
const ORDINAL_SEQUENCES: Record<string, OrdinalSequence[]> = {
    Month: [
        { labels: MONTH_FULL, caseInsensitive: true },
        { labels: MONTH_ABBR3, caseInsensitive: true },
        { labels: MONTH_NUM, caseInsensitive: false },
    ],
    Day: [
        { labels: DOW_FULL, caseInsensitive: true },
        { labels: DOW_ABBR3, caseInsensitive: true },
        { labels: DOW_ABBR2, caseInsensitive: true },
        { labels: DOW_FULL_SUN, caseInsensitive: true },
        { labels: DOW_ABBR3_SUN, caseInsensitive: true },
    ],
    Quarter: [
        { labels: QUARTER_LABELS, caseInsensitive: true },
    ],
    Direction: [
        { labels: COMPASS_8, caseInsensitive: true },
        { labels: COMPASS_8_FULL, caseInsensitive: true },
        { labels: COMPASS_4, caseInsensitive: true },
        { labels: COMPASS_4_FULL, caseInsensitive: true },
    ],
    Hour: [
        { labels: HOUR_NUM, caseInsensitive: false },
        { labels: HOUR_PAD, caseInsensitive: false },
        { labels: HOUR_CLOCK, caseInsensitive: false },
    ],
    Week: [
        { labels: WEEK_NUM, caseInsensitive: false },
        { labels: WEEK_W, caseInsensitive: true },
        { labels: WEEK_WPAD, caseInsensitive: true },
    ],
};

/**
 * Build a case-insensitive lookup map from a sequence's labels.
 * Returns map: lowercased label → index.
 */
function buildLookup(seq: OrdinalSequence): ReadonlyMap<string, number> {
    if (seq.names) return seq.names;
    const m = new Map<string, number>();
    for (let i = 0; i < seq.labels.length; i++) {
        const key = seq.caseInsensitive ? seq.labels[i].toLowerCase() : seq.labels[i];
        m.set(key, i);
    }
    return m;
}

/** How a value is looked up in a sequence's labels. */
function keyOf(seq: OrdinalSequence, value: string): string {
    if (seq.key) return seq.key(value);
    return seq.caseInsensitive ? value.toLowerCase() : value;
}

/**
 * The sequences of a semantic type in the language of `locale`: its month or day names, one
 * sequence each. None for other types, and none where the locale is unset or cannot be read.
 * `declared`: the field is declared that type; where its type is only guessed from its values,
 * names one character long are left out (`金` is Friday and gold, see `guessMonths`).
 */
function localeSequences(semanticType: string, locale: string | undefined, declared: boolean): OrdinalSequence[] {
    if (semanticType !== 'Month' && semanticType !== 'Day') return [];
    const names = localeCalendarNames(locale);
    if (!names) return [];
    return semanticType === 'Month'
        ? [{ labels: names.monthLabels, caseInsensitive: true, names: declared ? names.months : names.guessMonths, key: names.key }]
        : [{ labels: names.weekdayLabels, caseInsensitive: true, names: declared ? names.weekdays : names.guessWeekdays, key: names.key }];
}

/** The distinct, non-empty values, as strings, in data order. */
function distinctValues(values: any[]): string[] {
    return [...new Set(values.map(v => v != null ? String(v) : ''))].filter(v => v !== '');
}

/** Enough of the values to sort them by a sequence: at least 60% of them, and at least two. */
const ENOUGH_TO_SORT = (matched: number, total: number) => matched >= total * 0.6 && matched >= 2;

/** All of the values, to place them on a cycle. */
const ALL_OF_THEM = (matched: number, total: number) => matched === total;

/**
 * The sequence that reads `uniqueValues`, and the place in it of each value it holds: the first of
 * the English `sequences` that `holds` them, against the first of the locale's `own` that does.
 * The one holding more of the values wins, the locale's where they hold as many, so names a
 * language shares with English (German `Jan`, `Feb`, `Apr`) do not leave the rest to English, and
 * English data under a locale reads as English. The sort order and the cyclic colour wheel both
 * choose by this one rule, each with its own `holds`.
 */
function chooseSequence(
    uniqueValues: string[],
    sequences: OrdinalSequence[],
    own: OrdinalSequence[],
    holds: (matched: number, total: number) => boolean,
): { seq: OrdinalSequence; lookup: ReadonlyMap<string, number>; places: Array<number | undefined> } | undefined {
    const firstHolding = (candidates: OrdinalSequence[]) => {
        for (const seq of candidates) {
            const lookup = buildLookup(seq);
            let matched = 0;
            for (const val of uniqueValues) if (lookup.has(keyOf(seq, val))) matched++;
            if (holds(matched, uniqueValues.length)) return { seq, lookup, matched };
        }
        return undefined;
    };
    const english = firstHolding(sequences);
    const local = firstHolding(own);
    const chosen = local && (!english || local.matched >= english.matched) ? local : english;
    if (!chosen) return undefined;
    return { seq: chosen.seq, lookup: chosen.lookup, places: uniqueValues.map((val) => chosen.lookup.get(keyOf(chosen.seq, val))) };
}

/**
 * Try to match a set of data values against a type's well-known ordinal sequences, and those of
 * `locale` (see `chooseSequence`).
 *
 * Returns the canonical sort order (subset of the sequence, in order) if
 * enough values match, or `undefined` if no match.
 *
 * Matching rules:
 * - At least 60% of unique data values must be found in the sequence
 * - All matched values are returned in canonical order
 * - Unmatched values are appended at the end (preserving data order)
 */
function matchSequences(
    values: any[], sequences: OrdinalSequence[], semanticType: string, locale: string | undefined, declared: boolean,
): string[] | undefined {
    const unique = distinctValues(values);
    if (unique.length === 0) return undefined;
    const chosen = chooseSequence(unique, sequences, localeSequences(semanticType, locale, declared), ENOUGH_TO_SORT);
    if (!chosen) return undefined;
    // Matched values by canonical index, then the unmatched in data order.
    const matched = unique
        .map((value, i) => ({ value, index: chosen.places[i] }))
        .filter((m): m is { value: string; index: number } => m.index !== undefined)
        .sort((a, b) => a.index - b.index)
        .map((m) => m.value);
    return [...matched, ...unique.filter((_, i) => chosen.places[i] === undefined)];
}

/**
 * Infer a canonical ordinal sort order for a field based on its semantic type
 * and data values.
 *
 * Works for:
 * - Month names (full/abbreviated/numeric): Jan, Feb, ... or January, February, ...
 * - Day-of-week names (full/abbreviated): Mon, Tue, ... or Monday, Tuesday, ...
 * - Quarter labels: Q1, Q2, Q3, Q4
 *
 * Falls back to `undefined` if no known sequence is detected, letting the
 * caller use its own default sort logic.
 *
 * @param semanticType  The semantic type of the field (e.g. 'Month', 'Day')
 * @param values        The data values on this channel
 * @param locale        `options.locale`: month and day names of that language are tried next to
 *                      the English ones (see `chooseSequence`). Unset, only English is read.
 * @returns Sorted unique values in canonical order, or undefined
 */
/**
 * The cycle of `values` (e.g. all 12 months, 8 compass bearings, 24 hours) and the place of each
 * value on it, so discrete cyclic sampling can place partial subsets at their true angular phase
 * (`place / period`). With `locale`, a cycle of that language's month or day names is tried next
 * to the English ones, by the rule of the sort order (`chooseSequence`). A value is placed as the
 * sort order matches it, so every spelling of a place shares its phase (German `Jan`, `Januar`).
 */
export function inferCyclicPlacement(
    semanticType: string,
    values: any[],
    locale?: string,
): CyclePlacement | undefined {
    const sequences = ORDINAL_SEQUENCES[semanticType];
    if (!sequences) return undefined;
    const uniqueValues = distinctValues(values);
    if (uniqueValues.length === 0) return undefined;
    // The same rule as the sort order (see `chooseSequence`), holding every value.
    const chosen = chooseSequence(uniqueValues, sequences, localeSequences(semanticType, locale, true), ALL_OF_THEM);
    if (!chosen) return undefined;
    const { seq, lookup } = chosen;
    return { period: seq.labels.length, placeOf: (value) => lookup.get(keyOf(seq, String(value).trim())) };
}

export function inferOrdinalSortOrder(
    semanticType: string,
    values: any[],
    locale?: string,
): string[] | undefined {
    // 1. Check by explicit semantic type
    const sequences = ORDINAL_SEQUENCES[semanticType];
    if (sequences) {
        return matchSequences(values, sequences, semanticType, locale, true);
    }

    // 2. Auto-detect: try all sequences if semantic type is generic
    if (!semanticType || semanticType === 'Category' || semanticType === 'Unknown') {
        for (const [type, seqs] of Object.entries(ORDINAL_SEQUENCES)) {
            const result = matchSequences(values, seqs, type, locale, false);
            if (result) return result;
        }
    }

    return undefined;
}


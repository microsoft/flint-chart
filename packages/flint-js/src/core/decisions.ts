import type { LabelFitStep } from './theme/types';
// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * =============================================================================
 * REUSABLE DECISION LOGIC
 * =============================================================================
 *
 * Pure decision functions that determine chart layout behavior.
 * These functions take data/config inputs and return decision objects —
 * NO Vega-Lite spec mutation happens here.
 *
 * The separation ensures:
 * 1. Decision logic is testable in isolation
 * 2. Same decisions can drive different output formats (VL, SVG, etc.)
 * 3. Templates can call decision functions without coupling to VL
 *
 * Naming conventions:
 *   - `compute*()` — returns a decision/value from inputs
 *   - `resolve*()` — picks from alternatives (type resolution, etc.)
 *   - `classify*()` — categorizes an input
 * =============================================================================
 */

import {
    checkedGranuleType,
    inferVisCategory,
    type VisCategory,
} from './semantic-types';
import { getRegistryEntry, isRegistered } from './type-registry';
import { clockFormat } from './temporal-parse';

// ---------------------------------------------------------------------------
// Encoding Type Resolution
// ---------------------------------------------------------------------------

/**
 * Result of encoding type resolution.
 * Separates the decision from what gets written into VL.
 */
export interface EncodingTypeDecision {
    /** The resolved VL encoding type */
    vlType: 'quantitative' | 'ordinal' | 'nominal' | 'temporal';
    /** The VisCategory that drove the decision */
    visCategory: VisCategory;
    /** Whether the type was overridden by channel rules */
    channelOverride: boolean;
    /** Whether the type was overridden by cardinality/fraction guard */
    cardinalityGuard: boolean;
    /** A date drawn as a row of snapshots: discrete bands, one per date ({@link readsAsSnapshots}). */
    snapshots?: boolean;
}

/** What the chart around a channel says about how its type is read. */
export interface EncodingTypeContext {
    /** The chart type the channel is drawn in. */
    chartType?: string;
    /** `options.locale`: the language the data is written in, for its month and day names. */
    locale?: string;
}

/**
 * Charts whose position axis is a row of bands. A date on that axis is laid out as bands either
 * way; a time scale there only places them, so where the dates read as a few snapshots the axis
 * names each one instead.
 */
export const BANDED_CHART_TYPES: ReadonlySet<string> = new Set([
    'Bar Chart', 'Stacked Bar Chart', 'Grouped Bar Chart', 'Lollipop Chart', 'Bar Table',
    'Waterfall Chart', 'Pyramid Chart', 'Heatmap', 'Boxplot', 'Violin Plot', 'Strip Plot', 'Ranged Dot Plot',
]);

/** Up to this many dates, a banded axis names each one. */
export const SNAPSHOT_MAX_DATES = 8;
/** Dates filling less than this share of the periods between the first and the last are snapshots. */
export const SNAPSHOT_MAX_COVERAGE = 0.5;
/** Past this many dates, bands are too many to name: the axis stays a time scale. */
export const SNAPSHOT_MAX_BANDS = 50;

const DAY_MS = 86_400_000;

/** A date value as UTC epoch ms, reading a bare year (2025, "2025") as its first day. */
export function snapshotTime(value: unknown): number | undefined {
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : undefined;
    if (typeof value === 'number') {
        if (Number.isInteger(value) && value >= 1000 && value <= 2999) return Date.UTC(value, 0, 1);
        return Number.isFinite(value) ? value : undefined;
    }
    if (typeof value !== 'string') return undefined;
    const text = value.trim();
    if (/^\d{4}$/.test(text)) return Date.UTC(Number(text), 0, 1);
    const time = Date.parse(text);
    return Number.isFinite(time) ? time : undefined;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** A field of points in open time (dates, years, months of a year), not a cycle (months, weekdays). */
export function isDateField(semanticType: string | undefined, values: readonly unknown[]): boolean {
    if (semanticType && isRegistered(semanticType)) {
        const entry = getRegistryEntry(checkedGranuleType(semanticType, values));
        return entry.t0 === 'Temporal' && entry.t1 !== 'Duration' && entry.domainShape !== 'cyclic';
    }
    return inferVisCategory([...values]) === 'temporal';
}

/**
 * The distinct values of a date field in time order, as strings, where every value reads as a
 * date; undefined where any does not (the field keeps the order its rows give).
 */
export function chronologicalOrder(values: readonly unknown[]): string[] | undefined {
    const seen = new Map<string, number>();
    for (const value of values) {
        if (value == null || value === '') continue;
        const key = value instanceof Date ? value.toISOString() : String(value);
        if (seen.has(key)) continue;
        const time = snapshotTime(value);
        if (time === undefined) return undefined;
        seen.set(key, time);
    }
    if (seen.size < 2) return undefined;
    return [...seen.entries()].sort((a, b) => a[1] - b[1]).map(([key]) => key);
}

/** The mean length of a month in days, and how far a date may sit off it and still step by months. */
const MONTH_DAYS = 365.2425 / 12;
const MONTH_SLACK_DAYS = 4;
/** Gaps within this share of the usual one keep about one step (13 or 14 days; the 1st and the 15th). */
const CADENCE_SLACK = 0.25;

/**
 * The period each date stands for, read from the dates themselves (a field may hold timestamps
 * whatever its type says):
 *
 * - `months`: one date per calendar period, each a whole number of months after the last whatever
 *   its day or time (quarter ends, the 5th of each month, years); a date stands for its month,
 *   quarter or year.
 * - `ms`, `exact`: every gap a whole number of the step (days, weeks, hours); a date stands for
 *   the step from it.
 * - `ms`, not `exact`: the gaps keep about one step (13 or 14 days); a date stands until the next.
 *
 * With the dates counted and the periods spanned at that step. Undefined for fewer than two dates,
 * or times of day that keep no step.
 */
export interface DateCadence { months?: number; ms?: number; exact: boolean; count: number; periods: number }

export function dateCadence(times: readonly number[]): DateCadence | undefined {
    if (times.length < 2) return undefined;
    const count = times.length;
    const span = times[count - 1] - times[0];
    const gaps = times.slice(1).map((time, i) => time - times[i]);
    const month = times.map((time) => { const d = new Date(time); return d.getUTCFullYear() * 12 + d.getUTCMonth(); });
    const monthGaps = month.slice(1).map((value, i) => value - month[i]);
    if (monthGaps.every((g, i) => g > 0 && Math.abs(gaps[i] / DAY_MS - g * MONTH_DAYS) <= MONTH_SLACK_DAYS)) {
        const step = monthGaps.reduce((g, value) => gcd(g, value), 0);
        return { months: step, exact: true, count, periods: (month[count - 1] - month[0]) / step + 1 };
    }
    const least = Math.min(...gaps);
    const common = gaps.reduce((g, value) => gcd(g, value), 0);
    if (!(least > 0) || !(common > 0)) return undefined;
    if (common === least) return { ms: least, exact: true, count, periods: Math.round(span / least) + 1 };
    const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
    const keeps = gaps.every((g) => Math.abs(g - Math.max(1, Math.round(g / usual)) * usual) <= CADENCE_SLACK * usual);
    if (keeps) return { ms: usual, exact: false, count, periods: Math.round(span / usual) + 1 };
    // No step: whole days where the dates are days, at their finest common step; times of day keep none.
    const midnight = times.every((time) => time % DAY_MS === 0);
    return midnight ? { ms: common, exact: true, count, periods: span / common + 1 } : undefined;
}

/**
 * Where each date's cell runs along a time axis, from {@link dateCadence}: the start and end of the
 * period it stands for, by date. Undefined where the dates keep no step.
 */
export function dateCells(values: readonly unknown[]): { cadence: DateCadence; cells: Map<number, [number, number]> } | undefined {
    const times = distinctTimes(values);
    const cadence = dateCadence(times);
    if (!cadence) return undefined;
    const cells = new Map<number, [number, number]>();
    times.forEach((time, i) => {
        if (cadence.months) {
            const d = new Date(time);
            const step = cadence.months;
            // Quarters, halves and years keep to the calendar's; other steps start at each date's month.
            const from = 12 % step === 0 ? Math.floor(d.getUTCMonth() / step) * step : d.getUTCMonth();
            cells.set(time, [Date.UTC(d.getUTCFullYear(), from, 1), Date.UTC(d.getUTCFullYear(), from + step, 1)]);
        } else if (cadence.exact || i === times.length - 1) {
            cells.set(time, [time, time + cadence.ms!]);
        } else {
            // About one step: a date stands until the next, unless a date is missing between them.
            const next = times[i + 1];
            cells.set(time, [time, next - time <= (1 + CADENCE_SLACK) * cadence.ms! ? next : time + cadence.ms!]);
        }
    });
    return { cadence, cells };
}

/**
 * How fully dates fill the periods between the first and the last at their step
 * ({@link dateCadence}): the dates counted and the periods spanned, and whether the step is in
 * months. Undefined where the dates keep no step.
 */
function calendarCoverage(times: readonly number[]): { count: number; periods: number; monthly: boolean; step: number } | undefined {
    const cadence = dateCadence(times);
    if (!cadence) return undefined;
    return {
        count: cadence.count, periods: cadence.periods, monthly: cadence.months !== undefined,
        step: cadence.months ?? Math.round(cadence.ms! / DAY_MS),
    };
}

const distinctTimes = (values: readonly unknown[]): number[] =>
    [...new Set(values.map(snapshotTime).filter((time): time is number => time !== undefined))].sort((a, b) => a - b);

/**
 * Whether dates on a banded axis read as a few snapshots rather than a run of time: few of them
 * ({@link SNAPSHOT_MAX_DATES}), or calendar dates that fill under half the periods between the
 * first and the last at their finest regular step (July and December fill two of six months;
 * weekly dates fill every week). Dates off the calendar grid (times of day) count by number only.
 */
export function readsAsSnapshots(values: readonly unknown[]): boolean {
    const times = distinctTimes(values);
    if (times.length < 2) return false;
    if (times.length <= SNAPSHOT_MAX_DATES) return true;
    if (times.length > SNAPSHOT_MAX_BANDS) return false;
    const coverage = calendarCoverage(times);
    return !!coverage && coverage.count / coverage.periods < SNAPSHOT_MAX_COVERAGE;
}

/**
 * The regular step dates keep on the calendar: whole months (one date per month, quarter or year,
 * whatever its day) or whole days, at their finest common step (3 months for quarters, 7 days for
 * weeks). Undefined for dates that keep no exact step in whole days (times of day, 13 or 14 days).
 */
export function calendarStep(values: readonly unknown[]): { unit: 'month' | 'day'; step: number } | undefined {
    const cadence = dateCadence(distinctTimes(values));
    if (cadence?.months) return { unit: 'month', step: cadence.months };
    if (!cadence?.exact || cadence.ms! % DAY_MS !== 0) return undefined;
    return { unit: 'day', step: cadence.ms! / DAY_MS };
}

// ---------------------------------------------------------------------------
// Helpers for encoding type resolution
// ---------------------------------------------------------------------------

/**
 * Map a VisCategory to the corresponding VL encoding type string.
 * Geographic maps to quantitative since VL uses quantitative for coordinates.
 */
function visCategoryToVLType(vc: VisCategory): 'quantitative' | 'ordinal' | 'nominal' | 'temporal' {
    switch (vc) {
        case 'quantitative': return 'quantitative';
        case 'ordinal': return 'ordinal';
        case 'temporal': return 'temporal';
        case 'geographic': return 'quantitative';
        case 'nominal':
        default: return 'nominal';
    }
}

/**
 * Validate that field values actually parse as dates.
 *
 * @param fromRegistry  If true, uses a looser threshold (≥30%) since the
 *                      semantic type explicitly identified the field as temporal.
 *                      If false (data-inferred), requires ≥50%.
 */
function validateTemporalParsing(
    data: any[],
    fieldName: string,
    fromRegistry: boolean,
): boolean {
    // Sample distinct values, not rows. Cartesian data is commonly ordered
    // outer-axis first: in a 60 × 40 heatmap the first StartDate repeats for
    // 40 rows while EndDate changes immediately. Sampling rows therefore
    // declared one date field ordinal and the other temporal solely because of
    // loop order. Walk until we have enough distinct evidence instead.
    const sampleValues: any[] = [];
    const seen = new Set<string>();
    for (const row of data) {
        const value = row[fieldName];
        if (value == null) continue;
        const key = value instanceof Date
            ? `date:${value.getTime()}`
            : `${typeof value}:${String(value)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        sampleValues.push(value);
        if (sampleValues.length >= 15) break;
    }
    if (sampleValues.length === 0) return false;

    // Single unique value → not useful as temporal axis (would show a single point)
    if (sampleValues.length <= 1) return false;

    const looksTemporalValue = (val: any): boolean => {
        if (val instanceof Date) return true;
        if (typeof val === 'number') {
            // Year-like integers (1500–2200)
            if (val >= 1500 && val <= 2200 && val % 1 === 0) return true;
            // Unix-ms timestamps: 86_400_000 (Jan 2, 1970) to ~year 2103
            if (val > 86400000 && val < 4200000000000) return true;
            return false;
        }
        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (!trimmed) return false;
            if (/^\d{4}$/.test(trimmed)) return true;
            return !Number.isNaN(Date.parse(trimmed));
        }
        return false;
    };

    const passingCount = sampleValues.filter(looksTemporalValue).length;
    const minFraction = fromRegistry ? 0.3 : 0.5;
    return passingCount / sampleValues.length >= minFraction;
}

/**
 * Apply temporal channel-compatibility adjustments, shared by both
 * registry-driven and data-inferred temporal paths.
 */
function resolveTemporalEncoding(
    visCategory: VisCategory,
    channel: string,
    data: any[],
    fieldName: string,
    fromRegistry: boolean,
    context: EncodingTypeContext = {},
    fieldValues: any[] = data.map(r => r[fieldName]),
): EncodingTypeDecision {
    // Temporal on facet/size channels → ordinal (VL limitation)
    if (['size', 'column', 'row'].includes(channel)) {
        return { vlType: 'ordinal', visCategory, channelOverride: true, cardinalityGuard: false };
    }
    // Temporal on color/group with low cardinality → ordinal for distinct colors
    if (channel === 'color' || channel === 'group') {
        const uniqueCount = new Set(data.map(r => r[fieldName])).size;
        if (uniqueCount <= 12) {
            return { vlType: 'ordinal', visCategory, channelOverride: true, cardinalityGuard: false };
        }
    }
    // Validate temporal parsing
    if (!validateTemporalParsing(data, fieldName, fromRegistry)) {
        return { vlType: 'ordinal', visCategory, channelOverride: false, cardinalityGuard: false };
    }
    // A few dates along a row of bands are snapshots: each band is named, not placed on a time scale.
    if ((channel === 'x' || channel === 'y') && context.chartType && BANDED_CHART_TYPES.has(context.chartType)
        && readsAsSnapshots(fieldValues)) {
        return { vlType: 'ordinal', visCategory, channelOverride: true, cardinalityGuard: true, snapshots: true };
    }
    return { vlType: 'temporal', visCategory, channelOverride: false, cardinalityGuard: false };
}

/**
 * Apply channel-context guards to an ordinal encoding.
 *
 * Even when the registry says a field is ordinal, channel context may
 * require promoting to quantitative:
 *   - High cardinality on color/group → unreadable legend
 *   - High cardinality on x/y        → bars/lollipops need proportional
 *     spacing and baseline anchoring (y2/x2)
 *   - Fractional values + high cardinality → mis-classified continuous measure
 *
 * @param fromRegistry  Whether the ordinal type came from the registry
 *        (true) or was data-inferred (false). Data-inferred additionally
 *        checks for fractional values (Guard 1).
 */
function applyOrdinalGuards(
    visCategory: VisCategory,
    channel: string,
    data: any[],
    fieldName: string,
    fieldValues: any[],
    fromRegistry: boolean,
): EncodingTypeDecision {
    const numericVals = fieldValues.filter(v => v != null && !isNaN(+v)).map(Number);
    if (numericVals.length > 0) {
        const uniqueCount = new Set(numericVals).size;
        const hasFractions = numericVals.some(v => v % 1 !== 0);

        // Guard 1 (data-inferred only): fractional + high-cardinality →
        // mis-classified continuous measure. Registry types are explicit,
        // so this guard only applies when the type was inferred from data.
        if (!fromRegistry && hasFractions && uniqueCount > 20) {
            return { vlType: 'quantitative', visCategory, channelOverride: false, cardinalityGuard: true };
        }

        // Guard 2: integer ordinal with high cardinality on color/group →
        // a discrete legend with 12+ entries is unreadable; promote to
        // quantitative so VL renders a continuous gradient instead.
        if (!hasFractions && uniqueCount > 12 && ['color', 'group'].includes(channel)) {
            return { vlType: 'quantitative', visCategory, channelOverride: true, cardinalityGuard: true };
        }

        // Guard 3: integer ordinal with high cardinality on position
        // axes (x, y) → charts like bar/lollipop need a quantitative
        // axis for proportional length; treating 12+ unique integers
        // as discrete categories produces an unreadable axis and
        // prevents baseline anchoring (y2/x2).
        if (!hasFractions && uniqueCount > 12 && ['x', 'y'].includes(channel)) {
            return { vlType: 'quantitative', visCategory, channelOverride: true, cardinalityGuard: true };
        }
    }
    return { vlType: 'ordinal', visCategory, channelOverride: false, cardinalityGuard: false };
}

/**
 * Disambiguate when the registry lists multiple visEncodings for a type.
 *
 * Uses channel context and data characteristics to select the most
 * appropriate encoding from the candidates. Each combination of
 * candidate encodings has dedicated logic:
 *
 *   temporal + ordinal  (Year, YearMonth, Decade, …)
 *   quantitative + ordinal  (Score, Rating)
 *   quantitative + geographic  (Latitude, Longitude)
 *   ordinal + nominal  (Direction)
 */
function disambiguateMultiEncoding(
    candidates: VisCategory[],
    channel: string,
    data: any[],
    fieldName: string,
    fieldValues: any[],
    context: EncodingTypeContext = {},
): EncodingTypeDecision {
    const has = (vc: VisCategory) => candidates.includes(vc);

    // ── Temporal + Ordinal (Year, YearMonth, Decade, …) ────────
    // Time-unit granules. Temporal for continuous time axes (x/y);
    // ordinal for grouping channels (color, facet, size).
    if (has('temporal') && has('ordinal')) {
        return resolveTemporalEncoding('temporal', channel, data, fieldName, true, context, fieldValues);
    }

    // ── Quantitative + Ordinal (Score, Rating) ────────────────────
    // Bounded discrete numerics. Use ordinal for grouping channels
    // with low cardinality (distinct colors/symbols); quantitative
    // for position axes (proportional spacing, zero-baseline).
    if (has('quantitative') && has('ordinal')) {
        if (['color', 'group'].includes(channel)) {
            const uniqueCount = new Set(data.map(r => r[fieldName])).size;
            if (uniqueCount <= 12) {
                return { vlType: 'ordinal', visCategory: 'ordinal', channelOverride: false, cardinalityGuard: false };
            }
            // High-cardinality Score/Rating on color → quantitative gradient
            return { vlType: 'quantitative', visCategory: 'quantitative', channelOverride: false, cardinalityGuard: true };
        }
        if (['column', 'row'].includes(channel)) {
            return { vlType: 'ordinal', visCategory: 'ordinal', channelOverride: false, cardinalityGuard: false };
        }
        // x, y, size → quantitative (proportional axis)
        return { vlType: 'quantitative', visCategory: 'quantitative', channelOverride: false, cardinalityGuard: false };
    }

    // ── Quantitative + Geographic (Latitude, Longitude) ───────────
    // Geographic is for map projections; standard encodings use quantitative.
    if (has('quantitative') && has('geographic')) {
        return { vlType: 'quantitative', visCategory: 'quantitative', channelOverride: false, cardinalityGuard: false };
    }

    // ── Ordinal + Nominal (Direction) ─────────────────────────────
    // Inherently ordered, but nominal for grouping channels to get
    // distinct (unordered) colors rather than a sequential scale.
    if (has('ordinal') && has('nominal')) {
        if (['color', 'group'].includes(channel)) {
            return { vlType: 'nominal', visCategory: 'nominal', channelOverride: false, cardinalityGuard: false };
        }
        return { vlType: 'ordinal', visCategory: 'ordinal', channelOverride: false, cardinalityGuard: false };
    }

    // ── Fallback: first candidate ─────────────────────────────────
    const fallback = candidates[0];
    return { vlType: visCategoryToVLType(fallback), visCategory: fallback, channelOverride: false, cardinalityGuard: false };
}

// ---------------------------------------------------------------------------
// Main API
// ---------------------------------------------------------------------------

/**
 * Resolve the VL encoding type for a field.
 *
 * Two-stage pipeline:
 *
 * **Stage 1 — Registry-driven** (when semanticType is registered):
 *   - Single visEncoding  → use it directly (with channel adjustments)
 *   - Multiple visEncodings → `disambiguateMultiEncoding()` selects best
 *     option using channel context + data characteristics
 *
 * **Stage 2 — Data-inferred fallback** (no registered semantic type):
 *   - `inferVisCategory()` inspects raw values → VisCategory
 *   - Heuristic guards catch common mis-classifications (e.g., dense
 *     fractional data inferred as ordinal)
 *
 * This is a pure decision — it does NOT mutate any spec.
 *
 * @param semanticType   Semantic type string (e.g. 'Quantity', 'Country')
 * @param fieldValues    Sampled values from the field
 * @param channel        VL channel name (e.g. 'x', 'y', 'color')
 * @param data           Full data table (for computing unique value counts)
 * @param fieldName      Field name (for data lookups)
 * @param context        The chart around the channel (its type)
 */
export function resolveEncodingType(
    semanticType: string,
    fieldValues: any[],
    channel: string,
    data: any[],
    fieldName: string,
    context: EncodingTypeContext = {},
): EncodingTypeDecision {
    // ═══════════════════════════════════════════════════════════════════
    // Stage 1: Registry-driven resolution
    // ═══════════════════════════════════════════════════════════════════
    // The registry's visEncodings array is the source of truth.
    //   - Single encoding  → resolved directly
    //   - Multiple encodings → disambiguated by channel + data
    if (semanticType && isRegistered(semanticType)) {
        const entry = getRegistryEntry(checkedGranuleType(semanticType, fieldValues));
        const candidates = entry.visEncodings;

        if (candidates.length > 1) {
            // Multiple encodings listed — disambiguate semantically
            return disambiguateMultiEncoding(candidates, channel, data, fieldName, fieldValues, context);
        }

        // Single encoding — use it directly with channel adjustments
        const baseType = candidates[0];

        // Guard: if the registry says quantitative but the actual values
        // are strings (e.g. semantic "Quantity" on a binned field like
        // "91-95"), fall back to data-inferred type.  Numeric strings
        // that parse as numbers (e.g. "42") still count as numeric.
        if (baseType === 'quantitative') {
            const nonNull = fieldValues.filter(v => v != null);
            const allNumeric = nonNull.length > 0 &&
                nonNull.every(v => typeof v === 'number' || (typeof v === 'string' && !isNaN(+v) && v.trim() !== ''));
            if (!allNumeric) {
                // Values aren't actually numeric — infer from data instead
                const inferred = inferVisCategory(fieldValues);
                return {
                    vlType: visCategoryToVLType(inferred),
                    visCategory: inferred,
                    channelOverride: false,
                    cardinalityGuard: false,
                };
            }
        }

        if (baseType === 'temporal') {
            return resolveTemporalEncoding(baseType, channel, data, fieldName, true, context, fieldValues);
        }
        if (baseType === 'ordinal') {
            if (entry.t1 === 'DateGranule' && (channel === 'x' || channel === 'y')) {
                // A missing hour is distance on a scatter or line plot, not an extra bar or cell.
                if (semanticType === 'Hour' && (context.chartType === 'Scatter Plot' || context.chartType === 'Line Chart')) {
                    if (clockFormat(fieldValues)) {
                        return { vlType: 'temporal', visCategory: 'ordinal', channelOverride: true, cardinalityGuard: false };
                    }
                    if (fieldValues.some(v => v != null) && fieldValues.every(v => v == null || Number.isInteger(v))) {
                        return { vlType: 'quantitative', visCategory: 'ordinal', channelOverride: true, cardinalityGuard: false };
                    }
                }
                // A full clock or calendar is still a sequence of buckets, even past 12 ticks.
                return { vlType: 'ordinal', visCategory: 'ordinal', channelOverride: false, cardinalityGuard: false };
            }
            return applyOrdinalGuards(baseType, channel, data, fieldName, fieldValues, true);
        }
        return {
            vlType: visCategoryToVLType(baseType),
            visCategory: baseType,
            channelOverride: false,
            cardinalityGuard: false,
        };
    }

    // ═══════════════════════════════════════════════════════════════════
    // Stage 2: Data-inferred fallback
    // ═══════════════════════════════════════════════════════════════════
    // No registered semantic type — infer from raw data values, then
    // apply heuristic guards for common data-inference mis-classifications.
    const visCategory: VisCategory = inferVisCategory(fieldValues);
    const channelOverride = false;
    const cardinalityGuard = false;

    switch (visCategory) {
        case 'temporal':
            return resolveTemporalEncoding(visCategory, channel, data, fieldName, false, context, fieldValues);

        case 'ordinal':
            return applyOrdinalGuards(visCategory, channel, data, fieldName, fieldValues, false);

        case 'quantitative':
            return { vlType: 'quantitative', visCategory, channelOverride, cardinalityGuard };

        case 'geographic':
            return { vlType: 'quantitative', visCategory, channelOverride, cardinalityGuard };

        case 'nominal':
        default:
            return { vlType: 'nominal', visCategory, channelOverride, cardinalityGuard };
    }
}

// ---------------------------------------------------------------------------
// Continuous Axis Gas Pressure Model (docs/design-stretch-model.md §2)
// ---------------------------------------------------------------------------

/**
 * Parameters for the per-axis stretch model (docs/design-stretch-model.md §2).
 *
 * Each axis is stretched independently based on how many distinguishable
 * positions (or series) compete for pixel space along that axis.
 */
export interface GasPressureParams {
    /** Mark cross-section in px² — used as default σ for both axes (default: 30) */
    markCrossSection: number;
    /** Per-axis cross-section overrides. When set, the per-axis stretch
     *  uses these instead of `markCrossSection`.
     *  Useful for line charts where X needs more stretch than Y. */
    markCrossSectionX?: number;
    markCrossSectionY?: number;
    /** Override X item count for stretch.
     *  When set, X stretch uses this count (e.g. number of series)
     *  instead of counting unique X pixel positions. */
    xItemCountOverride?: number;
    /** Override Y item count for stretch.
     *  When set, Y stretch uses this count (e.g. number of series)
     *  instead of counting unique Y pixel positions. */
    yItemCountOverride?: number;
    /** Power-law exponent for continuous stretch (default: 0.3) */
    elasticity: number;
    /** Maximum stretch multiplier cap (default: 1.5) */
    maxStretch: number;
}

/** Default gas pressure parameters (§2 recommendations). */
export const DEFAULT_GAS_PRESSURE_PARAMS: GasPressureParams = {
    markCrossSection: 30,
    elasticity: 0.3,
    maxStretch: 1.5,
};

/**
 * Result of the per-axis stretch decision.
 */
export interface GasPressureDecision {
    /** Per-axis stretch: X axis (1 = no stretch, capped by maxStretch) */
    stretchX: number;
    /** Per-axis stretch: Y axis (1 = no stretch, capped by maxStretch) */
    stretchY: number;
    /** Uncapped stretch for X (raw pressure^elasticity, not clipped to maxStretch).
     *  Used by the layout engine to compute ideal aspect ratio before squeezing. */
    rawStretchX: number;
    /** Uncapped stretch for Y (raw pressure^elasticity, not clipped to maxStretch). */
    rawStretchY: number;
}

/**
 * Compute per-axis stretch for a continuous 2D axis region.
 *
 * Implements docs/design-stretch-model.md §2: each axis is stretched independently based
 * on how many distinguishable positions (or series) compete for pixel
 * space along that axis.
 *
 * Two modes per axis:
 *   - Positional: count unique pixel positions, σ_1d = √σ.
 *   - Series-count: when xItemCountOverride / yItemCountOverride is set,
 *     use that count directly with σ (not sqrt'd) since it's already 1D.
 *
 * @param xValues      Numeric x-coordinates of data points
 * @param yValues      Numeric y-coordinates of data points
 * @param xDomain      Scale domain [min, max] for x-axis
 * @param yDomain      Scale domain [min, max] for y-axis
 * @param canvasWidth  Base canvas width W₀
 * @param canvasHeight Base canvas height H₀
 * @param params       Gas pressure parameters (optional, uses defaults)
 */
export function computeGasPressure(
    xValues: number[],
    yValues: number[],
    xDomain: [number, number],
    yDomain: [number, number],
    canvasWidth: number,
    canvasHeight: number,
    params: GasPressureParams = DEFAULT_GAS_PRESSURE_PARAMS,
): GasPressureDecision {
    const N = xValues.length;

    if (N <= 1 || canvasWidth <= 0 || canvasHeight <= 0) {
        return { stretchX: 1, stretchY: 1, rawStretchX: 1, rawStretchY: 1 };
    }

    // Per-axis stretch via unique-position linear packing.
    // The question for each axis is: "how many distinguishable positions
    // compete for pixel space along this axis?"
    //
    // Count unique positions (bucketed to ~1px resolution) along each
    // axis. Each unique position needs σ_1d ≈ √σ pixels of space.
    // 1D pressure = uniquePositions × σ_1d / axisDimension.
    const sigma1dDefault = Math.sqrt(params.markCrossSection); // ~5 px

    /** Returns [cappedStretch, rawStretch] for one axis. */
    const computeAxisStretch = (values: number[], domain: [number, number], baseDim: number, sigma1d: number): [number, number] => {
        if (baseDim <= 0 || values.length <= 1) return [1, 1];

        const range = domain[1] - domain[0];
        if (range <= 0) return [1, 1];

        // Bucket values to ~1px resolution in pixel space
        const pxPerUnit = baseDim / range;
        const seen = new Set<number>();
        for (const v of values) {
            seen.add(Math.round((v - domain[0]) * pxPerUnit));
        }
        const uniquePositions = seen.size;

        // 1D pressure: how many sigma-sized marks fight for baseDim pixels
        const pressure = (uniquePositions * sigma1d) / baseDim;
        if (pressure <= 1) return [1, 1];
        const raw = Math.pow(pressure, params.elasticity);
        return [Math.min(params.maxStretch, raw), raw];
    };

    const sigma1dX = params.markCrossSectionX != null ? Math.sqrt(params.markCrossSectionX) : sigma1dDefault;
    const sigma1dY = params.markCrossSectionY != null ? Math.sqrt(params.markCrossSectionY) : sigma1dDefault;

    // Helper: compute stretch for one axis, using series-count override if set.
    // When a series override is provided, σ is used directly (not sqrt'd)
    // because series count is already a 1D concept.
    /** Returns [cappedStretch, rawStretch] for one axis, with series-count override support. */
    const computeStretchForAxis = (
        values: number[], domain: [number, number], baseDim: number,
        sigma1d: number, sigmaRaw: number, itemCountOverride?: number,
    ): [number, number] => {
        if (itemCountOverride != null && sigmaRaw > 0) {
            const pressure = (itemCountOverride * sigmaRaw) / baseDim;
            if (pressure <= 1) return [1, 1];
            const raw = Math.pow(pressure, params.elasticity);
            return [Math.min(params.maxStretch, raw), raw];
        }
        return sigma1d > 0 ? computeAxisStretch(values, domain, baseDim, sigma1d) : [1, 1];
    };

    const sigmaRawX = params.markCrossSectionX ?? params.markCrossSection;
    const sigmaRawY = params.markCrossSectionY ?? params.markCrossSection;
    const [stretchX, rawStretchX] = computeStretchForAxis(xValues, xDomain, canvasWidth, sigma1dX, sigmaRawX, params.xItemCountOverride);
    const [stretchY, rawStretchY] = computeStretchForAxis(yValues, yDomain, canvasHeight, sigma1dY, sigmaRawY, params.yItemCountOverride);

    return { stretchX, stretchY, rawStretchX, rawStretchY };
}

// ---------------------------------------------------------------------------
// Elastic Stretch Computation
// ---------------------------------------------------------------------------

/**
 * Parameters for elastic axis stretch computation.
 * These control the spring-model behavior from docs/design-stretch-model.md §1.
 */
export interface ElasticStretchParams {
    /** Power-law exponent for stretch (default: 0.5) */
    elasticity: number;
    /** Maximum stretch multiplier cap (default: 2) */
    maxStretch: number;
    /** Default step size in px per discrete item */
    defaultStepSize: number;
    /** Blend from base step (0) to available span per item (1). */
    bandStepFit?: number;
    /** Explicit available-span multiplier; does not include fallback stretch. */
    bandStepFitCapacity?: number;
    /** Minimum pixels per discrete item (default: 6) */
    minStep: number;
}

/**
 * Result of elastic budget computation for a single axis.
 */
export interface ElasticBudget {
    /** Elastic-stretched canvas budget in px */
    budget: number;
    /** Stretch multiplier applied (1 = no stretch) */
    stretchFactor: number;
}

/**
 * Compute the elastic canvas budget for an axis with N discrete items.
 *
 * When N items at defaultStepSize exceed the base dimension, the axis
 * stretches using a power-law: stretch = min(maxStretch, pressure^elasticity).
 *
 * @param itemCount       Number of discrete items on the axis
 * @param baseDimension   Base canvas size (width or height) in px
 * @param params          Elastic stretch parameters
 */
export function computeElasticBudget(
    itemCount: number,
    baseDimension: number,
    params: ElasticStretchParams,
): ElasticBudget {
    if (itemCount <= 0) {
        return { budget: baseDimension, stretchFactor: 1 };
    }
    const pressure = (itemCount * params.defaultStepSize) / baseDimension;
    if (pressure <= 1) {
        return { budget: baseDimension, stretchFactor: 1 };
    }
    const stretchFactor = Math.min(params.maxStretch, Math.pow(pressure, params.elasticity));
    return {
        budget: baseDimension * stretchFactor,
        stretchFactor,
    };
}

/**
 * Result of per-axis step computation.
 */
export interface AxisStepDecision {
    /** Computed step size in px per item */
    step: number;
    /** Total canvas budget in px */
    budget: number;
    /** Number of items this step was computed for */
    itemCount: number;
    /** Whether the step was blended toward a capacity past the base span, so it moves with that capacity. */
    fitted: boolean;
}

/**
 * Compute the step size for a single axis, covering both discrete
 * and continuous-as-discrete (banded) cases.
 *
 * @param nominalCount       Number of discrete (nominal/ordinal) items
 * @param continuousCount    Number of continuous-as-discrete items (banded Q/T)
 * @param baseDimension      Base canvas size (width or height) in px
 * @param params             Elastic stretch parameters
 */
export function computeAxisStep(
    nominalCount: number,
    continuousCount: number,
    baseDimension: number,
    params: ElasticStretchParams,
): AxisStepDecision {
    const itemCount = nominalCount > 0 ? nominalCount : continuousCount;
    if (itemCount > 0) {
        const fit = Math.max(0, Math.min(1, params.bandStepFit ?? 0));
        const baseSpanStep = baseDimension / itemCount;
        const capacityStep = baseDimension * (params.bandStepFitCapacity ?? 1) / itemCount;
        // Fit only addresses unused room on a sparse categorical axis. When
        // the base pitch is already under pressure, preserve it as the target
        // and let the existing elastic budget stretch/compress the canvas.
        const fitted = fit > 0 && baseSpanStep > params.defaultStepSize && (params.bandStepFitCapacity ?? 1) > 1;
        const preferredStep = baseSpanStep > params.defaultStepSize
            ? params.defaultStepSize * (1 - fit) + capacityStep * fit
            : params.defaultStepSize;

        // A preferred pitch that already fits should not be expanded to consume
        // unused room. Under pressure, the existing elastic budget decides how
        // much the canvas may grow before the pitch is compressed.
        if (preferredStep <= baseSpanStep) {
            return { step: Math.floor(preferredStep), budget: baseDimension, itemCount, fitted };
        }
        const { budget } = computeElasticBudget(itemCount, baseDimension, {
            ...params,
            defaultStepSize: preferredStep,
        });
        return {
            step: Math.floor(Math.min(preferredStep, budget / itemCount)),
            budget,
            itemCount,
            fitted,
        };
    }
    return { step: params.defaultStepSize, budget: baseDimension, itemCount: 0, fitted: false };
}

// ---------------------------------------------------------------------------
// Facet Layout Decisions
// ---------------------------------------------------------------------------

/**
 * Result of facet layout computation.
 */
export interface FacetLayoutDecision {
    /** Number of facet columns */
    columns: number;
    /** Number of facet rows */
    rows: number;
    /** Per-subplot width in px */
    subplotWidth: number;
    /** Per-subplot height in px */
    subplotHeight: number;
}

/**
 * Parameters for facet layout computation.
 */
export interface FacetLayoutParams {
    /** Power-law exponent for facet stretch (default: 0.3) */
    facetElasticity: number;
    /** Maximum total stretch multiplier cap (default: 2) */
    maxStretch: number;
    /** Minimum subplot size in px (default: 60) */
    minSubplotSize: number;
}

/**
 * Compute facet subplot dimensions.
 *
 * @param facetCols       Number of facet columns
 * @param facetRows       Number of facet rows
 * @param baseWidth       Base canvas width in px
 * @param baseHeight      Base canvas height in px
 * @param params          Facet layout parameters
 */
export function computeFacetLayout(
    facetCols: number,
    facetRows: number,
    baseWidth: number,
    baseHeight: number,
    params: FacetLayoutParams,
): FacetLayoutDecision {
    // Minimum subplot dimension — use the caller-supplied parameter
    // (default 60px) so subplots remain readable.
    const minContinuousSize = params.minSubplotSize;

    let subplotWidth: number;
    if (facetCols > 1) {
        const stretch = Math.min(params.maxStretch, Math.pow(facetCols, params.facetElasticity));
        subplotWidth = Math.round(Math.max(minContinuousSize, baseWidth * stretch / facetCols));
    } else {
        subplotWidth = baseWidth;
    }

    let subplotHeight: number;
    if (facetRows > 1) {
        const stretch = Math.min(params.maxStretch, Math.pow(facetRows, params.facetElasticity));
        subplotHeight = Math.round(Math.max(minContinuousSize, baseHeight * stretch / facetRows));
    } else {
        subplotHeight = baseHeight;
    }

    return { columns: facetCols, rows: facetRows, subplotWidth, subplotHeight };
}

// ---------------------------------------------------------------------------
// Label Sizing Decisions
// ---------------------------------------------------------------------------

/**
 * Result of label sizing computation for a discrete axis.
 */
export interface LabelSizingDecision {
    /** Font size in px */
    fontSize: number;
    /** Max label width in px */
    labelLimit: number;
    /** Label rotation angle (undefined = no rotation) */
    labelAngle?: number;
    /** Label alignment (for rotated labels) */
    labelAlign?: string;
    /** Label baseline (for rotated labels) */
    labelBaseline?: string;
    labelValues?: string[];
    labelLines?: string[][];
    /** The size band labels were fitted at, where the theme's did not fit and they shrank toward its floor. */
    fittedFontSize?: number;
    labelLineHeight?: number;
    /** Row names past their cap, cut at `labelLimit` with an ellipsis whatever the theme's truncation. */
    labelCut?: boolean;
    /** How names along x that did not stand flat and whole were set (`chooseXLabels`), for the renderers and the report. */
    overflow?: { step: LabelFitStep; trimmed: boolean; needed: number; band: number; shown?: string[] };
    /**
     * `calendar`: dates along x are named as a calendar names them (`labelLines`, by `labelValues`),
     * because as written they would not stand flat and whole and the calendar's names read shorter.
     */
    labelForm?: 'calendar';
}

export function fitTwoLineLabels(labels: string[], fontSize: number, maxWidth: number, ellipsis = false,
    widthOf: (text: string) => number = (text) => text.length * fontSize * 0.62): {
    lines: string[][];
    width: number;
} | null {
    const lines: string[][] = [];
    let width = 0;
    for (const label of labels) {
        if (widthOf(label) <= maxWidth) {
            lines.push([label]);
            width = Math.max(width, widthOf(label));
            continue;
        }
        let best: string[] | undefined;
        let bestWidth = Infinity;
        for (const match of label.matchAll(/\s+/g)) {
            const candidate = [label.slice(0, match.index), label.slice(match.index + match[0].length)];
            if (candidate.some((line) => !line)) continue;
            const candidateWidth = Math.max(...candidate.map(widthOf));
            const avoidsWidow = /\s/.test(candidate[1].trim());
            const bestAvoidsWidow = best && /\s/.test(best[1].trim());
            if (candidateWidth <= maxWidth
                ? bestWidth > maxWidth || avoidsWidow || !bestAvoidsWidow
                : bestWidth > maxWidth && candidateWidth < bestWidth) {
                best = candidate;
                bestWidth = candidateWidth;
            }
        }
        if (!best || bestWidth > maxWidth) {
            if (!ellipsis) return null;
            let split: RegExpMatchArray | undefined;
            for (const match of label.matchAll(/\s+/g)) {
                if (widthOf(label.slice(0, match.index)) <= maxWidth) split = match;
            }
            if (split) {
                lines.push([label.slice(0, split.index), label.slice(split.index! + split[0].length)]);
            } else {
                lines.push(best ?? [label]);
            }
            width = Math.max(width, maxWidth);
            continue;
        }
        lines.push(best);
        width = Math.max(width, bestWidth);
    }
    return lines.some((label) => label.length > 1) ? { lines, width } : null;
}

export function computeBandLabelLayout(input: {
    labels: string[];
    axis: 'x' | 'y';
    fontSize: number;
    step: number;
    baseSpan: number;
    maxSpan: number;
    gutterLimit: number;
    baselineLimit: number;
    elasticity: number;
    /** How the labels are measured, in the font they are drawn in; unset, 0.62 em a character. */
    measure?: (text: string) => number;
    /** Widen the bands past the elastic budget, up to `maxSpan`, until every name fits flat or wrapped. */
    stretchToFit?: boolean;
    /** `false`: return the flat layout and its cost without weighing it against cut or turned names (the caller weighs every way). */
    compareBaseline?: boolean;
}): { step: number; width: number; lines: string[][]; lineHeight: number; cost: number } | null {
    const { labels, axis, fontSize, step, baseSpan, maxSpan, gutterLimit, baselineLimit, elasticity, measure } = input;
    if (!labels.length || baseSpan <= 0 || maxSpan <= 0) return null;
    const widthOf = measure ?? ((text: string) => text.length * fontSize * 0.62);
    const lineHeight = Math.ceil(fontSize * 1.2);
    const widths = labels.map(widthOf);
    const demands = labels.map((label, index) => {
        let width = widths[index];
        for (const match of label.matchAll(/\s+/g)) {
            if (!match.index || match.index + match[0].length === label.length) continue;
            width = Math.min(width, Math.max(widthOf(label.slice(0, match.index)), widthOf(label.slice(match.index + match[0].length))));
        }
        return width;
    });
    const count = labels.length;
    const baseStep = baseSpan / count;
    const preferredWidth = Math.min(Math.max(...demands), gutterLimit);
    const wrappedLabelBandFraction = 0.75;
    const minimumYStepForLines = (rows: number) => rows > 1
        ? Math.ceil((fontSize + (rows - 1) * lineHeight) / wrappedLabelBandFraction)
        : fontSize + 4;
    const preferredDemands = axis === 'x'
        ? demands.map((width) => width + 6)
        : widths.map((width) => width > preferredWidth ? minimumYStepForLines(2) : lineHeight + 6);
    const excess = preferredDemands.reduce((sum, demand) => sum + Math.min(baseStep, Math.max(0, demand - baseStep)), 0) / count;
    const preferredStep = Math.max(step, Math.min(Math.max(...preferredDemands), baseStep) + excess);
    const solved = computeAxisStep(count, 0, baseSpan, {
        defaultStepSize: Math.ceil(preferredStep),
        minStep: Math.min(step, baseStep),
        elasticity,
        maxStretch: Math.max(1, maxSpan / baseSpan),
    });
    const minimumYStep = minimumYStepForLines(widths.some(width => width > preferredWidth) ? 2 : 1);
    const needed = input.stretchToFit && axis === 'x' ? Math.ceil(Math.max(...preferredDemands)) : 0;
    const proposedStep = Math.min(maxSpan / count, Math.max(step, solved.step, needed, axis === 'y' ? minimumYStep : 0));
    const width = axis === 'x' ? proposedStep - 6 : preferredWidth;
    // Too narrow to wrap into: measured, a band narrower than the widest single word; estimated, 4 em.
    const widestWord = Math.max(0, ...labels.flatMap((label) => label.split(/\s+/)).map(widthOf));
    if ((measure ? width < widestWord : width < fontSize * 4) && widths.some((labelWidth) => labelWidth > width)) return null;
    const fit = fitTwoLineLabels(labels, fontSize, width, true, widthOf);
    const lines = fit?.lines ?? labels.map((label) => [label]);
    const rows = Math.max(...lines.map((parts) => parts.length));
    if (axis === 'y' && minimumYStepForLines(rows) > proposedStep) return null;
    const retainedWidth = (text: string, limit: number) => widthOf(text) <= limit
        ? widthOf(text) : Math.max(0, limit - fontSize);
    const loss = (parts: string[][], limit: number) => parts.reduce((sum, row, index) => {
        const retained = row.reduce((total, line) => total + retainedWidth(line, limit), 0)
            + (row.length - 1) * widthOf(' ');
        return sum + Math.max(0, 1 - retained / Math.max(1, widths[index]));
    }, 0) / count;
    const imbalance = (parts: string[][], limit: number) => {
        const extents = parts.map((row) => Math.min(limit, Math.max(...row.map(widthOf))));
        return (Math.max(...extents) - extents.reduce((sum, value) => sum + value, 0) / count) / Math.max(1, gutterLimit);
    };
    const baseline = labels.map((label) => [label]);
    const expansion = Math.max(0, (Math.min(proposedStep * count, baseSpan) - Math.min(step * count, baseSpan)) / baseSpan);
    const stretch = Math.max(0, proposedStep * count / baseSpan - 1);
    const baselineStretch = Math.max(0, step * count / baseSpan - 1);
    const wrappedShare = lines.filter((row) => row.length > 1).length / count;
    const horizontalCost = loss(lines, width) + 0.18 * expansion + Math.max(0, stretch * stretch - baselineStretch * baselineStretch)
        + 0.04 * wrappedShare + (axis === 'y' ? 0.15 * imbalance(lines, width) : 0);
    const baselineCost = loss(baseline, baselineLimit)
        + (axis === 'x' ? 0.3 : 0.15 * imbalance(baseline, baselineLimit));
    if (input.compareBaseline !== false && horizontalCost > baselineCost) return null;
    if (axis === 'x' && !fit && widths.some((labelWidth) => labelWidth > width)) return null;
    if (axis === 'y' && !fit) return null;
    return { step: proposedStep, width, lines, lineHeight, cost: horizontalCost };
}

/**
 * Compute label sizing for a discrete axis based on the effective step size.
 * Pure decision — returns sizing params without modifying any spec.
 *
 * The font descends the **shrink → rotate → cap** ladder from a backend-native
 * base font (`baseFont`), never exceeding it and never dropping below `minFont`:
 *   1. Wide band  → horizontal label at (up to) `baseFont`.
 *   2. Medium band → shrink a little and stand upright (-90°).
 *   3. Narrow band → shrink more and stand upright (-90°).
 * Labels never turn -45° here: a turn, when needed, is upright. Category names are then set by
 * the band-label choice (`chooseXLabels`), which weighs every way the theme allows.
 * `labelLimit` caps the label width so long text is truncated (…) rather than
 * overflowing arbitrarily.
 *
 * @param effectiveStep      Pixels per discrete item
 * @param hasDiscreteItems   Whether the axis has discrete items
 * @param opts               `baseFont` (native ceiling) and `minFont` (floor)
 */
export function computeLabelSizing(
    effectiveStep: number,
    hasDiscreteItems: boolean,
    opts?: { baseFont?: number; minFont?: number },
): LabelSizingDecision {
    const baseFont = opts?.baseFont ?? 10;
    const minFont = opts?.minFont ?? 6;
    const defaultLimit = 100;

    if (!hasDiscreteItems) {
        return { fontSize: baseFont, labelLimit: defaultLimit };
    }

    // Shrink lever: font tracks the band step, in whole pixels, bounded by [minFont, baseFont].
    const fontStep = Math.floor(effectiveStep);
    let fontSize = Math.max(minFont, Math.min(baseFont, fontStep - 1));
    let labelLimit = Math.max(30, Math.min(100, effectiveStep * 8));
    let labelAngle: number | undefined;
    let labelAlign: string | undefined;
    let labelBaseline: string | undefined;

    if (effectiveStep < 10) {
        // Narrow band → rotate vertical, shrink harder (but keep the ceiling
        // one notch below base so a 12-native backend still reads ~10 here).
        labelAngle = -90;
        fontSize = Math.max(minFont, Math.min(baseFont - 2, fontStep));
        labelLimit = 40;
        labelAlign = 'right';
        labelBaseline = 'middle';
    } else if (effectiveStep < 16) {
        // Medium band → upright, shrink slightly.
        labelAngle = -90;
        fontSize = Math.max(minFont, Math.min(baseFont - 1, fontStep));
        labelLimit = 60;
        labelAlign = 'right';
        labelBaseline = 'middle';
    }

    return { fontSize, labelLimit, labelAngle, labelAlign, labelBaseline };
}

/**
 * Canvas-adaptive font sizes for headers (axis titles, legend, chart title) and
 * the base for axis tick labels.
 *
 * The per-backend base fonts are the preferred (native) sizes. Fonts render at
 * that base and only **shrink** for genuinely small small-multiple subplots
 * (so dense facets don't overflow); they are never grown above native, matching
 * how the underlying renderers keep fonts constant across canvas sizes.
 *
 * @param minPlotDimension  The smaller of the (sub)plot width/height in px
 * @param opts              Backend-native base font sizes
 */
export interface FontSizingDecision {
    /** Ceiling for axis tick labels (feeds computeLabelSizing `baseFont`). */
    tickBase: number;
    /** Header font for axis titles and chart title. */
    titleFontSize: number;
    /** Legend entry font (one notch below the title). */
    legendFontSize: number;
}

export function computeFontSizing(
    minPlotDimension: number,
    opts?: { baseLabelFontSize?: number; baseTitleFontSize?: number },
): FontSizingDecision {
    const baseLabel = opts?.baseLabelFontSize ?? 10;
    const baseTitle = opts?.baseTitleFontSize ?? 11;
    // The per-backend base fonts ARE the preferred (native) sizes: native
    // renderers (Plotly/VL/ECharts) keep tick/title/legend fonts CONSTANT at
    // every canvas size. So we do NOT grow above base — growth made large
    // charts render heavy, oversized text. Fonts only SHRINK for genuinely
    // small small-multiple subplots (minDim < 220) so dense facets don't
    // overflow; otherwise they render at native base.
    const minDim = minPlotDimension || 320;
    const ratio = minDim >= 220 ? 1 : Math.max(0.7, minDim / 220);
    const atMostNative = (base: number) =>
        Math.round(Math.max(base - 2, Math.min(base, base * ratio)));
    const tickBase = atMostNative(baseLabel);
    const titleFontSize = atMostNative(baseTitle);
    const legendFontSize = Math.max(baseTitle - 2, titleFontSize - 1);
    return { tickBase, titleFontSize, legendFontSize };
}

// ---------------------------------------------------------------------------
// Overflow Decision
// ---------------------------------------------------------------------------

/**
 * Result of overflow analysis for a discrete axis.
 */
export interface OverflowDecision {
    /** Whether overflow occurred (more items than can fit) */
    overflowed: boolean;
    /** Maximum items to keep */
    maxToKeep: number;
    /** Number of items omitted */
    omittedCount: number;
}

/**
 * Compute whether a discrete axis overflows and how many items to keep.
 *
 * @param uniqueCount    Number of unique values on the axis
 * @param maxDimension   Maximum canvas dimension (with stretch) in px
 * @param minStepSize    Minimum px per item
 */
export function computeOverflow(
    uniqueCount: number,
    maxDimension: number,
    minStepSize: number,
): OverflowDecision {
    const maxToKeep = Math.floor(maxDimension / minStepSize);
    const overflowed = uniqueCount > maxToKeep;
    return {
        overflowed,
        maxToKeep,
        omittedCount: overflowed ? uniqueCount - maxToKeep : 0,
    };
}

// ---------------------------------------------------------------------------
// Circumference-pressure model for radial charts (§3)
// ---------------------------------------------------------------------------

/**
 * Parameters for circumference-pressure scaling (spring model on polar axis).
 */
export interface CircumferencePressureParams {
    /** Minimum arc-length (px) each "effective bar" needs on the
     *  circumference — analogous to defaultStepSize in the spring model.
     *  Default: 45 */
    minArcPx?: number;
    /** Minimum chart radius in px. Default: 60 */
    minRadius?: number;
    /** Maximum chart radius in px. Caps runaway growth. Default: 400 */
    maxRadius?: number;
    /** Power-law exponent for pressure → stretch (same as spring model).
     *  0.5 = square-root growth. Default: 0.5 */
    elasticity?: number;
    /** Per-dimension maximum stretch multiplier cap (matches bar-chart
     *  default of 2.0).  The effective max stretch on the radius is
     *  derived from min(baseW, baseH) × maxStretch so that the chart
     *  never exceeds the cap in either dimension.  Default: 2.0 */
    maxStretch?: number;
    /** Per-dimension cap for the width axis. Defaults to `maxStretch`.
     *  Lets the radius ceiling honor an asymmetric canvas (canvasW/baseW). */
    maxStretchX?: number;
    /** Per-dimension cap for the height axis. Defaults to `maxStretch`.
     *  Lets the radius ceiling honor an asymmetric canvas (canvasH/baseH). */
    maxStretchY?: number;
    /** Extra margin outside the chart circle (px) for labels, legend, etc.
     *  Added to each side when computing canvas dimensions. Default: 20 */
    margin?: number;
}

/**
 * Result of circumference pressure computation.
 */
export interface CircumferencePressureResult {
    /** Computed chart radius in px */
    radius: number;
    /** Recommended canvas width (px) */
    canvasW: number;
    /** Recommended canvas height (px) */
    canvasH: number;
}

/**
 * Compute radial chart sizing using the spring model mapped to a polar axis.
 *
 * Treats the circumference as a linear "bar axis":
 *   baseCircumference = 2π × baseRadius
 *   pressure = effectiveItemCount × minArcPx / baseCircumference
 *   if pressure > 1:  stretch = min(maxStretch, pressure ^ elasticity)
 *   radius = baseRadius × stretch
 *
 * **effectiveItemCount** varies by chart type:
 *   - Rose / Radar: N categories (uniform slices/spokes)
 *   - Pie: total / minValue — how many of the smallest slice fit in the
 *     full circle.  This captures the worst-case thin slice that needs
 *     minimum arc width.
 *   - Sunburst: same as pie but computed on the outer ring leaves only.
 *
 * Both canvas dimensions grow equally (maintains 1:1 circular aspect).
 *
 * @param effectiveItemCount  Effective number of uniform "bars" around
 *                            the circle (see above)
 * @param canvasSize          Base canvas dimensions (from context)
 * @param params              Optional tuning parameters
 */
export function computeCircumferencePressure(
    effectiveItemCount: number,
    canvasSize: { width: number; height: number },
    params: CircumferencePressureParams = {},
): CircumferencePressureResult {
    const {
        minArcPx = 45,
        minRadius = 60,
        maxRadius = 400,
        elasticity = 0.5,
        maxStretch = 2.0,
        margin = 20,
    } = params;

    // Per-dimension caps default to the scalar maxStretch (symmetric canvas).
    const maxStretchX = Math.max(1, params.maxStretchX ?? maxStretch);
    const maxStretchY = Math.max(1, params.maxStretchY ?? maxStretch);

    const baseW = canvasSize.width;
    const baseH = canvasSize.height;

    // Base radius: largest circle that fits in the base canvas
    const baseRadius = Math.max(minRadius,
        (Math.min(baseW, baseH) / 2) - margin);

    // ── Effective max-stretch on the radius ──────────────────────────
    // The radius stretch expands the canvas in BOTH x and y equally.
    // Cap so that neither dimension exceeds its per-dimension budget.
    const maxCanvasW = baseW * maxStretchX;
    const maxCanvasH = baseH * maxStretchY;
    const maxDiameter = Math.min(maxCanvasW, maxCanvasH);
    const effectiveMaxRadius = Math.min(maxRadius,
        (maxDiameter - 2 * margin) / 2);
    const effectiveMaxStretch = Math.max(1, effectiveMaxRadius / baseRadius);

    // Spring model: pressure = items × step / baseDimension
    const baseCircumference = 2 * Math.PI * baseRadius;
    const pressure = (effectiveItemCount * minArcPx) / baseCircumference;

    let radius: number;
    if (pressure <= 1) {
        // No pressure — base radius is sufficient
        radius = baseRadius;
    } else {
        // Elastic stretch (same power law as bar-chart spring model)
        const stretch = Math.min(effectiveMaxStretch, Math.pow(pressure, elasticity));
        radius = Math.round(baseRadius * stretch);
    }

    // Clamp
    radius = Math.min(maxRadius, Math.max(minRadius, radius));

    // Canvas = diameter + margins
    const diameter = 2 * radius + 2 * margin;
    const canvasW = Math.max(baseW, diameter);
    const canvasH = Math.max(baseH, diameter);

    return { radius, canvasW, canvasH };
}

/**
 * Compute effective bar count for variable-width slices (pie / sunburst).
 *
 * If all slices are equal, this returns N (number of slices).
 * If slices vary, this returns `total / minValue` — i.e., how many of the
 * thinnest slice would fill the whole circle.  This is the worst-case
 * pressure that determines whether the chart needs to grow.
 *
 * Capped at 100 to prevent degenerate cases (near-zero slices) from
 * blowing up the radius.
 *
 * @param values  Array of slice values (must be > 0)
 */
export function computeEffectiveBarCount(values: number[]): number {
    if (values.length === 0) return 0;
    const positiveValues = values.filter(v => v > 0);
    if (positiveValues.length === 0) return values.length;

    const total = positiveValues.reduce((s, v) => s + v, 0);
    const minVal = Math.min(...positiveValues);

    // effectiveCount = total / minVal → how many of the smallest slice fill the circle
    const effective = total / minVal;

    // Cap at 100 to prevent degenerate cases
    return Math.min(100, effective);
}

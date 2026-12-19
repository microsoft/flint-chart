import type { ChartAssemblyInput, ChartEncoding } from './types';

/** The channel naming a field whose values are versions of the same marks: a chart draws one value's rows at a time. */
export const VERSION_CHANNEL = 'version';

/** A version field as a chart states it. */
export interface ChartVersions {
    field: string;
    /** The field's values, in the order they step. */
    values: unknown[];
    /** The value the chart draws until something picks another. */
    drawn: unknown;
    /** Whether the measure axes hold across the versions or follow each. */
    axes: 'shared' | 'independent';
}

/** Values in the order a reader follows: numbers and dates by their own order, anything else as the data brings it. */
export function valueOrder<T>(values: readonly T[]): T[] {
    const time = (value: unknown): number => (value instanceof Date ? value.getTime()
        : typeof value === 'number' ? value
        : typeof value === 'string' && /^\d{4}(-\d\d){0,2}/.test(value) ? Date.parse(value)
        : Number.NaN);
    return values.every((value) => Number.isFinite(time(value))) ? [...values].sort((a, b) => time(a) - time(b)) : [...values];
}

/** A version value as a key: a date by its time, anything else by its text. */
export const versionKey = (value: unknown): string => (value instanceof Date ? `t${value.getTime()}` : String(value));

/** The `version` encoding a chart states, a bare field name read as `{ field }`. */
export function versionEncoding(encodings: Record<string, unknown> | undefined): ChartEncoding | undefined {
    const stated = encodings?.[VERSION_CHANNEL];
    if (typeof stated === 'string') return stated ? { field: stated } : undefined;
    if (!stated || typeof stated !== 'object' || Array.isArray(stated)) return undefined;
    return typeof (stated as ChartEncoding).field === 'string' && (stated as ChartEncoding).field ? stated as ChartEncoding : undefined;
}

/** The encodings a template reads: every channel but `version`, which no mark draws. */
export function drawnEncodings<T>(encodings: Record<string, T>): Record<string, T> {
    if (!(VERSION_CHANNEL in encodings)) return encodings;
    const { [VERSION_CHANNEL]: _version, ...rest } = encodings;
    return rest;
}

/** The versions a chart's `version` channel names among these rows; undefined where it names no field the rows hold. */
export function chartVersions(
    encodings: Record<string, unknown> | undefined, rows: readonly Record<string, unknown>[],
): ChartVersions | undefined {
    const stated = versionEncoding(encodings);
    if (!stated?.field) return undefined;
    const field = stated.field;
    const seen = new Map<string, unknown>();
    for (const row of rows) {
        const value = row?.[field];
        if (value === undefined || value === null) continue;
        const key = versionKey(value);
        if (!seen.has(key)) seen.set(key, value);
    }
    if (seen.size === 0) return undefined;
    const values = valueOrder([...seen.values()]);
    const asked = stated.initial === undefined ? undefined : versionKey(stated.initial);
    const drawn = values.find((value) => versionKey(value) === asked) ?? values[0];
    return { field, values, drawn, axes: stated.axes === 'independent' ? 'independent' : 'shared' };
}

/** The rows of one version. */
export function versionRows<Row extends Record<string, unknown>>(rows: readonly Row[], field: string, value: unknown): Row[] {
    const key = versionKey(value);
    return rows.filter((row) => row?.[field] !== undefined && row[field] !== null && versionKey(row[field]) === key);
}

/**
 * Rows holding several versions, narrowed to the one drawn: the version the chart states, or the
 * first the rows hold where that one is absent. Rows of a single version come back as they are.
 */
export function drawnVersionRows<Row extends Record<string, unknown>>(rows: readonly Row[], versions: Pick<ChartVersions, 'field' | 'drawn'>): Row[] {
    const held = chartVersions({ [VERSION_CHANNEL]: { field: versions.field, initial: versions.drawn } }, rows);
    if (!held || held.values.length < 2) return rows as Row[];
    return versionRows(rows, versions.field, held.drawn);
}

/**
 * The input a backend with no plan of its own draws: the rows of the version drawn, the `version`
 * channel taken off the encodings, and its field named so its rows are never aggregated with another's.
 */
export function drawnVersionInput(input: ChartAssemblyInput): ChartAssemblyInput {
    const encodings = input.chart_spec?.encodings as Record<string, unknown> | undefined;
    if (!encodings || !(VERSION_CHANNEL in encodings)) return input;
    const rows = (input.data?.values ?? []) as Record<string, unknown>[];
    const versions = chartVersions(encodings, rows);
    const chart_spec = { ...input.chart_spec, encodings: drawnEncodings(encodings) } as ChartAssemblyInput['chart_spec'];
    if (!versions) return { ...input, chart_spec };
    return {
        ...input,
        chart_spec,
        data: { values: drawnVersionRows(rows, versions) },
        options: { ...input.options, versionFields: [...new Set([...(input.options?.versionFields ?? []), versions.field])] },
    };
}

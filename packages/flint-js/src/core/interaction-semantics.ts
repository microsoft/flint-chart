import type {
    RenderHit,
    SemanticElement,
    SemanticResolveContext,
    SemanticResolveEvent,
    SemanticTarget,
    StatedValue,
} from './interaction-contracts';
import { largestValue, spanHolds } from './target-selector';

export type {
    ChartInteractionResolver,
    AxisTargetValue,
    RenderHit,
    LegendDomain,
    LegendTargetValue,
    SemanticElement,
    SemanticResolveContext,
    SemanticResolveEvent,
    SemanticTarget,
    StatedValue,
} from './interaction-contracts';

export type SemanticVisualFamily = 'legend' | 'axis' | 'facet' | 'annotation' | 'element';

export function semanticVisualFamily(role: string | undefined): SemanticVisualFamily {
    if (role?.startsWith('legend-')) return 'legend';
    if (role?.startsWith('axis-')) return 'axis';
    if (role?.startsWith('facet-')) return 'facet';
    if (role?.startsWith('annotation')) return 'annotation';
    return 'element';
}

/** Neutral hover ink that blends with the mark instead of reading as a hard outline. */
export const MUTED_HOVER_STROKE = 'rgba(71, 82, 92, 0.58)';
export const MUTED_HOVER_FILL = '#eef1f3';

/** The position of a source row, stamped on each rendered datum by a window transform; 1-based, as Vega's row_number counts. */
export const INTERACTION_ROW = '__flint_interaction_row';

const renderKeysByElement = new WeakMap<SemanticElement, readonly string[]>();
const sourceRowsByElement = new WeakMap<SemanticElement, readonly number[]>();

/** The 1-based source positions an element's rendered records carry, when every record carries one. */
export function semanticElementSourceRows(element: SemanticElement): readonly number[] | undefined {
    return sourceRowsByElement.get(element);
}

export function associateSemanticElementSourceRows(
    element: SemanticElement,
    rows: readonly number[],
): SemanticElement {
    sourceRowsByElement.set(element, [...new Set(rows)].sort((left, right) => left - right));
    return element;
}

function sourceRowsOf(data: readonly Record<string, unknown>[]): number[] | undefined {
    const rows = data.map((datum) => datum[INTERACTION_ROW]);
    return rows.every((row): row is number => typeof row === 'number' && Number.isInteger(row) && row > 0)
        ? rows
        : undefined;
}

export function semanticElementRenderKeys(element: SemanticElement): readonly string[] {
    return renderKeysByElement.get(element) ?? [];
}

export function associateSemanticElementRenderKeys(
    element: SemanticElement,
    renderKeys: readonly string[],
): SemanticElement {
    renderKeysByElement.set(element, [...new Set(renderKeys)]);
    return element;
}

export function withoutRenderIdentity(
    datum: Record<string, unknown>,
    keyField: string,
): Record<string, unknown> {
    return Object.fromEntries(Object.entries(datum).filter(([field]) =>
        field !== keyField && !field.startsWith('__flint_interaction_')));
}

const columnsByRows = new WeakMap<readonly Record<string, unknown>[], { stated: StatedValue | undefined; columns: ReadonlySet<string> }>();

/**
 * The columns of a drawn row that are a mark's values: those of the chart's rows, and those its
 * statement reads. A column the chart computes to tell its marks apart is none unless stated.
 */
export function chartColumns(rows: readonly Record<string, unknown>[], stated?: StatedValue): ReadonlySet<string> {
    const known = columnsByRows.get(rows);
    if (known && known.stated === stated) return known.columns;
    const columns = new Set([
        ...rows.flatMap((row) => Object.keys(row)),
        ...Object.values(stated ?? {}).flatMap((source) => (typeof source === 'string' ? [source] : Object.values(source))),
    ]);
    columnsByRows.set(rows, { stated, columns });
    return columns;
}

/**
 * A mark's value, read from its drawn row: the chart's columns the row carries, and what the chart
 * states, each in place of the column it is read from. A stated name stands in place of a column
 * of the same name. A group gives way to the row's own column of its name: a row that holds the
 * measure is a reading, not a summary of it (an outlier beside its box). A name or group the row
 * holds nothing for is left out.
 */
export function markValue(
    datum: Record<string, unknown>,
    context: Pick<SemanticResolveContext, 'keyField' | 'columns' | 'stated'>,
): Record<string, unknown> {
    const { columns, stated } = context;
    const restated = new Set(Object.values(stated ?? {}).flatMap((source) =>
        (typeof source === 'string' ? [source] : Object.values(source))));
    const value: Record<string, unknown> = Object.fromEntries(Object.entries(withoutRenderIdentity(datum, context.keyField))
        .filter(([field]) => !restated.has(field) && (!columns || columns.has(field))));
    for (const [name, source] of Object.entries(stated ?? {})) {
        if (typeof source === 'string') {
            if (datum[source] !== undefined) value[name] = datum[source];
            continue;
        }
        if (name in value) continue;
        const group = Object.fromEntries(Object.entries(source)
            .filter(([, column]) => datum[column] !== undefined)
            .map(([part, column]) => [part, datum[column]]));
        if (Object.keys(group).length > 0) value[name] = group;
    }
    return value;
}

/** The names a mark's value reports these drawn-row columns under: a stated name or group that reads one, else the column's own. */
export function valueNames(columns: readonly string[], stated: StatedValue | undefined): string[] {
    const nameOf = new Map(Object.entries(stated ?? {}).flatMap(([name, source]): [string, string][] =>
        (typeof source === 'string' ? [source] : Object.values(source)).map((column) => [column, name])));
    return [...new Set(columns.map((column) => nameOf.get(column) ?? column))];
}

/**
 * A held element as the chart draws it now: what resolving its marks reports, where that is the
 * same kind of mark the element was held as, else its value read from the drawn row.
 */
export function heldElementNow(
    element: SemanticElement,
    visual: SemanticTarget['visual'],
    resolved: SemanticTarget | null | undefined,
    drawnValue: () => Record<string, unknown>,
): SemanticElement {
    const { records: _held, ...rest } = element;
    const found = resolved && resolved.visual.kind === visual.kind && resolved.visual.role === visual.role
        ? resolved.elements[0]
        : undefined;
    return found
        ? { ...rest, value: found.value, ...(found.records ? { records: found.records } : {}) }
        : { ...rest, value: drawnValue() };
}

/** A value as the drawn rows hold it: each stated name back under its column, the rest as they are. */
export function valueInColumns(value: Record<string, unknown>, stated: StatedValue | undefined): Record<string, unknown> {
    if (!stated) return value;
    const columns: Record<string, unknown> = {};
    for (const [name, held] of Object.entries(value)) {
        const source = stated[name];
        if (source === undefined) columns[name] = held;
        else if (typeof source === 'string') columns[source] = held;
        else if (held && typeof held === 'object') {
            for (const [part, column] of Object.entries(source)) {
                const partValue = (held as Record<string, unknown>)[part];
                if (partValue !== undefined) columns[column] = partValue;
            }
        } else columns[name] = held;
    }
    return columns;
}

export function sourceRecordsForRenderedRecords(
    renderedRecords: readonly Record<string, unknown>[],
    sourceRecords: readonly Record<string, unknown>[],
    provenanceFields: readonly string[],
    temporalFields: readonly string[] = [],
    rangeProvenance: readonly {
        field: string;
        startField: string;
        endField: string;
    }[] = [],
): readonly Record<string, unknown>[] {
    const temporal = new Set(temporalFields);
    const temporalValue = (value: unknown): number | undefined => {
        if (value instanceof Date) return value.getTime();
        if (typeof value === 'number') {
            return Number.isInteger(value) && value >= 1000 && value <= 9999
                ? Date.UTC(value, 0, 1)
                : value;
        }
        if (typeof value !== 'string') return undefined;
        const parsed = Date.parse(value);
        return Number.isNaN(parsed) ? undefined : parsed;
    };
    const sameValue = (field: string, left: unknown, right: unknown): boolean => {
        if (Object.is(left, right)) return true;
        if (!temporal.has(field)) return false;
        const leftTime = temporalValue(left);
        const rightTime = temporalValue(right);
        return leftTime !== undefined && rightTime !== undefined && leftTime === rightTime;
    };
    const largest = rangeProvenance.map(({ field }) => largestValue(sourceRecords, field));
    return sourceRecords.filter((sourceRecord) => renderedRecords.some((renderedRecord) => {
        const sourceFields = provenanceFields.filter((field) => field in sourceRecord);
        const equalityMatches = provenanceFields.length === 0 || (sourceFields.length > 0
            && sourceFields.every((field) =>
                field in renderedRecord && sameValue(field, sourceRecord[field], renderedRecord[field])));
        if (!equalityMatches) return false;
        return rangeProvenance.every(({ field, startField, endField }, index) => {
            const value = sourceRecord[field];
            const start = renderedRecord[startField];
            const end = renderedRecord[endField];
            if (typeof value !== 'number' || typeof start !== 'number' || typeof end !== 'number') return false;
            return spanHolds(start, end, value, largest[index]);
        });
    }));
}

export function elementsFromHits(
    hits: readonly RenderHit[],
    context: Pick<SemanticResolveContext, 'keyField' | 'columns' | 'stated'>,
): SemanticElement[] {
    const { keyField } = context;
    const seen = new Set<string>();
    const startKeys = new Set(hits
        .map((hit) => hit.datum[keyField])
        .filter((key): key is string => typeof key === 'string'));
    const elements: SemanticElement[] = [];
    for (const hit of hits) {
        const key = hit.datum[keyField];
        if (typeof key !== 'string' || seen.has(key)) continue;
        seen.add(key);
        const records = (hit.endDatum ? [hit.datum, hit.endDatum] : [hit.datum])
            .map((datum) => withoutRenderIdentity(datum, keyField));
        // A path's final vertex only ever appears as a segment end, so the
        // last segment carries its key too; otherwise hiding the path would
        // strand that vertex as a zero-length stub.
        const endKey = hit.endDatum?.[keyField];
        const renderKeys = typeof endKey === 'string' && !startKeys.has(endKey) ? [key, endKey] : [key];
        const element = associateSemanticElementRenderKeys({
            value: markValue(hit.datum, context),
            records,
        }, renderKeys);
        const rows = sourceRowsOf(hit.endDatum ? [hit.datum, hit.endDatum] : [hit.datum]);
        elements.push(rows ? associateSemanticElementSourceRows(element, rows) : element);
    }
    return elements;
}

export function fieldsFromEncodingChannels(
    resolvedEncodings: Readonly<Record<string, any>>,
    channels: readonly string[],
    additionalFields: readonly string[] = [],
): string[] {
    return [...new Set([
        ...channels.map((channel) => resolvedEncodings[channel]?.field).filter(Boolean),
        ...additionalFields,
    ])];
}

export function firstDiscreteEncodingField(
    resolvedEncodings: Readonly<Record<string, any>>,
    channels: readonly string[],
): string | undefined {
    return channels
        .map((channel) => resolvedEncodings[channel])
        .find((encoding) => encoding?.field && (encoding.type === 'nominal' || encoding.type === 'ordinal'))
        ?.field;
}

export function legendMatchedHits(
    event: SemanticResolveEvent,
    context: SemanticResolveContext,
    field: string,
): RenderHit[] {
    const domain = event.legend?.domain;
    if (!domain) return [];
    const matches = (datum: Record<string, unknown>): boolean => {
        if (domain.kind === 'value') return datum[field] === domain.value;
        const rawValue = datum[field];
        const value = rawValue instanceof Date ? rawValue.getTime() : rawValue;
        return typeof value === 'number'
            && (domain.start === undefined || value >= domain.start)
            && (domain.end === undefined || value < domain.end);
        };
    return context.allHits
        .filter((hit) => matches(hit.datum))
        .flatMap((hit) => {
            const pathData = (hit.markType === 'line' || hit.markType === 'area')
                && Array.isArray(hit.pathData)
                ? hit.pathData.filter(matches)
                : [];
            return pathData.length > 0
                ? [
                    { ...hit, source: 'legend-item' as const },
                    ...pathData.map((datum) => ({ ...hit, datum, source: 'legend-item' as const })),
                ]
                : [{ ...hit, source: 'legend-item' as const }];
        });
}

export function targetFromHits(
    hits: readonly RenderHit[],
    context: Pick<SemanticResolveContext, 'keyField' | 'columns' | 'stated'>,
    visual: SemanticTarget['visual'],
): SemanticTarget | null {
    const elements = elementsFromHits(hits, context);
    return elements.length > 0 ? { visual, elements } : null;
}

export function resolveSeriesTarget(
    event: SemanticResolveEvent,
    context: SemanticResolveContext,
    seriesField: string | undefined,
): SemanticTarget | null {
    const legendField = event.legend?.field ?? seriesField;
    const hits = event.role === 'legend-item' && legendField
        ? legendMatchedHits(event, context, legendField)
        : event.hits;
    const markType = event.hits[0]?.markType;
    return targetFromHits(hits, context, {
        kind: markType === 'line' || markType === 'area' ? 'path' : 'mark',
        role: event.role === 'legend-item' ? 'legend-item' : markType ?? event.role,
    });
}

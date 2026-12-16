import { isTextAnnotationOp, type PresentedAnnotationSpec, type RegionAnnotationSpec } from '../../core/interaction-contracts';
import type {
    AnnotationCandidate,
    AnnotationConnection,
    ChartUpdate,
    ChartUpdatePresenter,
    InteractionContext,
    SemanticElement,
} from '../interactions';

export function annotationCandidates(
    ...connections: readonly AnnotationConnection[]
): readonly AnnotationCandidate[] {
    return connections.map((connection) => ({ connection }));
}

export function valueEndAnnotationCandidates(
    valueAxis: 'x' | 'y',
    ...fallbacks: readonly AnnotationConnection[]
): readonly AnnotationCandidate[] {
    return [
        { connection: 'value-end', valueAxis },
        ...fallbacks.map((connection) => ({ connection })),
    ];
}

export function lollipopAnnotationCandidates(
    valueAxis: 'x' | 'y',
): readonly AnnotationCandidate[] {
    const sideConnections: readonly AnnotationConnection[] = valueAxis === 'y'
        ? ['right', 'left']
        : ['top', 'bottom'];
    return [
        { connection: 'value-end', valueAxis },
        ...sideConnections.map((connection) => ({ connection })),
    ];
}

export function barAnnotationCandidates(
    valueAxis: 'x' | 'y',
): readonly AnnotationCandidate[] {
    const crossAxisEdges: readonly AnnotationConnection[] = valueAxis === 'y'
        ? ['top', 'bottom']
        : ['right', 'left'];
    return [
        { connection: 'value-end', valueAxis },
        { connection: 'value-side', valueAxis, crossSide: 'start', valueInset: 1 / 8 },
        { connection: 'value-side', valueAxis, crossSide: 'end', valueInset: 1 / 8 },
        ...crossAxisEdges.map((connection) => ({ connection })),
    ];
}

export function presentAnnotationUpdate(
    presentAnnotation: (
        element: SemanticElement,
        context: InteractionContext,
        visual?: Partial<import('../../core/interaction-semantics').SemanticTarget['visual']>,
    ) => AnnotationCandidate | readonly AnnotationCandidate[],
    formatAnnotation: (
        element: SemanticElement,
        context: InteractionContext,
        visual?: Partial<import('../../core/interaction-semantics').SemanticTarget['visual']>,
    ) => string | undefined = defaultAnnotationText,
): ChartUpdatePresenter {
    return (update, context) => ({
        id: update.id,
        ops: update.ops.flatMap((op) => {
            if (!isTextAnnotationOp(op) || op.value === null || 'select' in op.target) return op;
            const element = op.target.elements[0];
            if (!element) return [];
            const presentation = presentAnnotation(
                element,
                context,
                op.value.anchor === 'point' ? { ...op.target.visual, kind: 'mark' } : op.target.visual,
            );
            // An empty text is a cue with no caption; an absent one is the chart's own wording.
            const text = op.value.text ?? formatAnnotation(element, context, op.target.visual);
            if (text === undefined || (text === '' && op.value.text !== '')) return [];
            const value: PresentedAnnotationSpec = {
                ...op.value,
                text,
                candidates: Array.isArray(presentation) ? presentation : [presentation],
                subject: op.target.visual,
            };
            return { ...op, value };
        }),
    });
}

export const suppressAnnotationUpdate: ChartUpdatePresenter = (update) => ({
    id: update.id,
    ops: update.ops.filter((op) => !isTextAnnotationOp(op)),
});

/**
 * The notes a list of updates sets, each by the fields that name its mark and its text, for a
 * compile to make room for them: a note by `select.key`, or on an element with its row. A note
 * whose text the chart would write, or set on a `where` selection, is left out.
 */
export function notesOfUpdates(updates: readonly ChartUpdate[] | undefined): { key: Record<string, unknown>; text: string }[] {
    return (updates ?? []).flatMap((update) => update.ops.flatMap((op) => {
        if (!isTextAnnotationOp(op) || !op.value || typeof op.value.text !== 'string' || !op.value.text) return [];
        const text = op.value.text;
        if ('select' in op.target) return 'key' in op.target.select && op.target.select.key ? [{ key: { ...op.target.select.key }, text }] : [];
        const record = op.target.elements[0]?.records?.[0];
        return record && typeof record === 'object' ? [{ key: { ...(record as Record<string, unknown>) }, text }] : [];
    }));
}

/** The enclosures a list of updates sets, for a compile to make room for their outlines (`AssembleOptions.enclosures`). */
export function enclosuresOfUpdates(updates: readonly ChartUpdate[] | undefined): { targets: readonly unknown[] }[] {
    return (updates ?? []).flatMap((update) => update.ops.flatMap((op) => op.op === 'annotate-enclosure' && op.value ? [{ targets: op.value.targets }] : []));
}

/** The regions a list of updates sets, for a compile to make room for their captions (`AssembleOptions.regions`). */
/**
 * The y values the updates mark across the plot: a reference rule's (an overlay with y and no x) and
 * a band's ends (an overlay rect, or a region, with y and no x), for the compile to keep in the axis.
 */
export function referencesOfUpdates(updates: readonly ChartUpdate[] | undefined): number[] {
    const numbers = (values: readonly unknown[]) => values.filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    return (updates ?? []).flatMap((update) => update.ops.flatMap((op) => {
        if (op.op === 'set-overlay' && op.value && (op.value.mark === 'rule' || op.value.mark === 'rect')) {
            const { y, y2, x } = op.value.encodings ?? {};
            if (!y || x) return [];
            return numbers((op.value.data?.values ?? []).flatMap((row) => [row[y.field], ...(y2 ? [row[y2.field]] : [])]));
        }
        if (op.op === 'annotate-region' && op.value && op.value.y && !op.value.x) return numbers(op.value.y);
        if (op.op === 'annotate-reference' && op.value && op.value.y !== undefined) return numbers([op.value.y]);
        return [];
    }));
}

/** The labelled reference lines the updates draw, for a compile to set a gutter beside the plot for their labels. */
export function referenceLabelsOfUpdates(updates: readonly ChartUpdate[] | undefined): { axis: 'x' | 'y'; text: string }[] {
    return (updates ?? []).flatMap((update) => update.ops.flatMap((op) => {
        if (op.op !== 'annotate-reference' || !op.value || !op.value.text) return [];
        return [{ axis: op.value.y !== undefined ? 'y' as const : 'x' as const, text: op.value.text }];
    }));
}

export function regionsOfUpdates(updates: readonly ChartUpdate[] | undefined): RegionAnnotationSpec[] {
    return (updates ?? []).flatMap((update) => update.ops.flatMap((op) => op.op === 'annotate-region' && op.value ? [op.value] : []));
}

// In the chart's locale: Vega labels axes in en-US whatever the browser's.
function displayValue(field: string | undefined, value: unknown): string | undefined {
    if (value === null || value === undefined) return undefined;
    if (value instanceof Date) return value.toLocaleString('en-US');
    if (typeof value === 'number' && Number.isFinite(value)) {
        if (field && /date|time|start|end/i.test(field)) {
            const date = new Date(value);
            if (date.getFullYear() >= 1900 && date.getFullYear() <= 2200) {
                return date.toLocaleDateString('en-US');
            }
        }
        return new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value);
    }
    return String(value);
}

export function rangeAnnotationText(
    startField: string | undefined,
    endField: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        if (!startField || !endField) return undefined;
        const value = element.value ?? {};
        const record = startField in value || endField in value
            ? value
            : element.records?.[0] ?? value;
        const start = displayValue(startField, record[startField]);
        const end = displayValue(endField, record[endField]);
        return start && end ? `${start} → ${end}` : start ?? end;
    };
}

export function transitionAnnotationText(
    field: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        if (!field) return undefined;
        const records = element.records ?? (element.value ? [element.value] : []);
        const start = displayValue(field, records[0]?.[field]);
        const end = displayValue(field, records[1]?.[field]);
        return start && end ? `${start} → ${end}` : start ?? end;
    };
}

export function seriesValuesAnnotationText(
    seriesField: string | undefined,
    valueField: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        if (!seriesField || !valueField) return undefined;
        const records = element.records ?? (element.value ? [element.value] : []);
        const values = records.flatMap((record) => {
            const series = displayValue(seriesField, record[seriesField]);
            const value = displayValue(valueField, record[valueField]);
            return series && value ? [`${series}: ${value}`] : [];
        });
        return values.length > 0 ? [...new Set(values)].join(', ') : undefined;
    };
}

export function categoryValueAnnotationText(
    categoryField: string | undefined,
    valueField: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        const record = element.records?.[0] ?? element.value ?? {};
        const category = displayValue(categoryField, categoryField ? record[categoryField] : undefined);
        const value = displayValue(valueField, valueField ? record[valueField] : undefined);
        return category && value ? `${category}: ${value}` : category ?? value;
    };
}

export function valueAnnotationText(
    valueField: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        if (!valueField) return undefined;
        const record = element.records?.[0] ?? element.value ?? {};
        return displayValue(valueField, record[valueField]);
    };
}

export function comparisonAnnotationText(
    actualField: string | undefined,
    expectedField: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        if (!actualField || !expectedField) return undefined;
        const record = element.records?.[0] ?? element.value ?? {};
        const actual = displayValue(actualField, record[actualField]);
        const expected = displayValue(expectedField, record[expectedField]);
        if (!actual || !expected) return actual ?? expected;
        return `Actual: ${actual}\nExpected: ${expected}`;
    };
}

function defaultAnnotationText(element: SemanticElement, context: InteractionContext): string | undefined {
    const record = element.records?.[0] ?? element.value ?? {};
    const candidates = Object.entries(record).filter(([field, value]) => !field.startsWith('__')
        && field !== context.categoryField && field !== context.seriesField
        && value !== null && value !== undefined);
    const selected = [...candidates].reverse().find(([, value]) => typeof value === 'number' && Number.isFinite(value))
        ?? candidates[candidates.length - 1];
    return displayValue(selected?.[0], selected?.[1]);
}

export function countAnnotationText(element: SemanticElement): string | undefined {
    const count = [element.value, ...(element.records ?? [])]
        .flatMap((record) => Object.entries(record ?? {}))
        .find(([field, value]) => /count/i.test(field)
            && typeof value === 'number' && Number.isFinite(value));
    return displayValue(count?.[0], count?.[1]);
}

/** A box's median and quartiles, read from the statistics its value states under the measure; an outlier's own reading. */
export function boxplotAnnotationText(
    measureField: string | undefined,
): (element: SemanticElement) => string | undefined {
    return (element) => {
        const summary = measureField ? element.value?.[measureField] : undefined;
        if (!summary || typeof summary !== 'object') return displayValue(measureField, summary);
        const { median, q1, q3 } = summary as Record<string, unknown>;
        const medianText = displayValue(measureField, median);
        const lowerText = displayValue(measureField, q1);
        const upperText = displayValue(measureField, q3);
        const iqrText = lowerText && upperText ? `IQR: ${lowerText} → ${upperText}` : undefined;
        return [medianText ? `Median: ${medianText}` : undefined, iqrText].filter(Boolean).join('\n') || undefined;
    };
}
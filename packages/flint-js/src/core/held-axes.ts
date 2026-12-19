import type { MeasureDomain } from './measure-domain';
import type { HeldExtents, LayoutPlan } from './plan';

/** A frame's largest value against another's past which a shared axis would draw the smaller one flat. */
export const HELD_AXIS_PEAK_RATIO = 100;

/**
 * The span each measure axis holds across the frames a chart steps through: the union of the
 * spans the frames are planned, with the clean stack top of the frame that reaches furthest. An
 * axis whose frames differ past `HELD_AXIS_PEAK_RATIO` in their largest value is released to
 * follow each frame, and reported.
 */
export function heldAxisExtents(
    frames: readonly Partial<Record<'x' | 'y', MeasureDomain>>[],
): { extents: HeldExtents; released: { channel: 'x' | 'y'; ratio: number }[] } {
    const extents: HeldExtents = {};
    const released: { channel: 'x' | 'y'; ratio: number }[] = [];
    for (const channel of ['x', 'y'] as const) {
        const spans = frames.map((domains) => domains[channel]).filter((domain) => domain?.extent);
        if (spans.length < 2) continue;
        const peaks = spans.map((domain) => Math.max(Math.abs(domain!.extent![0]), Math.abs(domain!.extent![1]))).filter((peak) => peak > 0);
        const ratio = peaks.length > 1 ? Math.max(...peaks) / Math.min(...peaks) : 1;
        if (ratio >= HELD_AXIS_PEAK_RATIO) {
            released.push({ channel, ratio });
            continue;
        }
        const widest = spans.reduce((best, domain) => domain!.extent![1] > best!.extent![1] ? domain : best);
        extents[channel] = {
            extent: [Math.min(...spans.map((domain) => domain!.extent![0])), widest!.extent![1]],
            ...(widest!.stackTop !== undefined ? { stackTop: widest!.stackTop } : {}),
        };
    }
    return { extents, released };
}

/** The field whose values each scale the chart's y for themselves: a facet's panels, or the strips a template draws. */
export function ownYField(plan: Pick<LayoutPlan, 'furniture' | 'structure'>, facetField: string | undefined): string | undefined {
    return plan.structure.y?.perPanel ?? (plan.furniture.facets.independentY ? facetField : undefined);
}

/** The spans a planned frame offers to hold: a y each panel scales for itself is left out. */
export function heldSpansOf(plan: Pick<LayoutPlan, 'domains' | 'furniture' | 'structure'>): Partial<Record<'x' | 'y', MeasureDomain>> {
    if (!plan.furniture.facets.independentY && !plan.structure.y?.perPanel) return plan.domains;
    return plan.domains.x ? { x: plan.domains.x } : {};
}

/** The y span each facet panel holds across a chart's versions, where each panel scales its own y. */
export interface HeldPanelSpans {
    /** The facet field, whose value names a panel. */
    field: string;
    /** By panel, the span of every version's values in it. */
    y: Record<string, readonly [number, number]>;
    /** Panels whose versions differ past `HELD_AXIS_PEAK_RATIO`: they follow each version. */
    released: { panel: string; ratio: number }[];
}

/** The name a panel has in {@link HeldPanelSpans}: its facet value, where that is text, a number or a boolean. */
export function panelKey(value: unknown): string | undefined {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? String(value) : undefined;
}

/**
 * The span each panel holds, from the span of each version's rows in it (`spanOf`, undefined where
 * the panel's rows give none). Undefined where a facet value cannot name its panel.
 */
export function heldPanelSpans(
    field: string,
    versions: readonly (readonly any[])[],
    spanOf: (rows: any[]) => readonly [number, number] | undefined,
): HeldPanelSpans | undefined {
    const spans = new Map<string, (readonly [number, number])[]>();
    for (const rows of versions) {
        const panels = new Map<string, any[]>();
        for (const row of rows) {
            const key = panelKey(row?.[field]);
            if (key === undefined) return undefined;
            panels.set(key, [...(panels.get(key) ?? []), row]);
        }
        for (const [key, own] of panels) {
            const span = spanOf(own);
            if (span) spans.set(key, [...(spans.get(key) ?? []), span]);
        }
    }
    const out: HeldPanelSpans = { field, y: {}, released: [] };
    for (const [panel, found] of spans) {
        const peaks = found.map((span) => Math.max(Math.abs(span[0]), Math.abs(span[1]))).filter((peak) => peak > 0);
        const ratio = peaks.length > 1 ? Math.max(...peaks) / Math.min(...peaks) : 1;
        if (ratio >= HELD_AXIS_PEAK_RATIO) out.released.push({ panel, ratio });
        else out.y[panel] = [Math.min(...found.map((span) => span[0])), Math.max(...found.map((span) => span[1]))];
    }
    return out;
}

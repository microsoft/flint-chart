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

/** The spans a planned frame offers to hold: a y each facet panel scales for itself is left out. */
export function heldSpansOf(plan: Pick<LayoutPlan, 'domains' | 'furniture'>): Partial<Record<'x' | 'y', MeasureDomain>> {
    if (!plan.furniture.facets.independentY) return plan.domains;
    return plan.domains.x ? { x: plan.domains.x } : {};
}

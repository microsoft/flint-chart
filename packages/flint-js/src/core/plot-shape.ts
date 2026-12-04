// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * The shapes a plot may take (design-layout-plan §4.10). The author or the house states them
 * (`plotAspect`); Flint never infers a range from the base. Where neither does, the plot keeps the
 * shape Flint gives it (banking, `equalAxes`, the stretch cap, the aspect guard), and the first-layout
 * search holds every layout it plans to it (`shapeHold`).
 */

export interface AspectBounds { lo: number; hi: number }

/**
 * How far a layout the search plans for its measured furniture may move the plot's shape, either way,
 * past the shapes it is held between: the aspect guard's margin.
 */
export const SHAPE_HOLD = 1.15;

/**
 * The hold, as the aspect guard holds a refitted plot: from the least of the shapes given — the first
 * layout's, the base's, the banked ideal where there is one — less the margin, to the greatest, plus it.
 */
export function shapeHold(...shapes: Array<number | undefined>): AspectBounds {
    const known = shapes.filter((shape): shape is number => shape !== undefined && shape > 0 && Number.isFinite(shape));
    return { lo: Math.min(...known) / SHAPE_HOLD, hi: Math.max(...known) * SHAPE_HOLD };
}

/** A stated `plotAspect` as bounds: an end left out is open; `min` above `max` reads as the two swapped. */
export function askedBounds(asked: { min?: number; max?: number } | undefined): AspectBounds | undefined {
    if (!asked) return undefined;
    const min = asked.min !== undefined && asked.min > 0 ? asked.min : 0;
    const max = asked.max !== undefined && asked.max > 0 ? asked.max : Infinity;
    if (min === 0 && max === Infinity) return undefined;
    return { lo: Math.min(min, max), hi: Math.max(min, max) };
}

/** How far a ratio stands past the bounds, in log units: none within them. */
export function pastBounds(ratio: number, bounds: AspectBounds): number {
    if (!(ratio > 0)) return 0;
    return ratio < bounds.lo ? Math.log(bounds.lo / ratio) : ratio > bounds.hi ? Math.log(ratio / bounds.hi) : 0;
}

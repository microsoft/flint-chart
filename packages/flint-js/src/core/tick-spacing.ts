/**
 * How far apart an axis's guides stand: a house's density as a gap rule, read at the axis's length.
 */

/** The gap between guides a house's density asks for: a count of intervals, held between px bounds. */
export interface TickSpacing {
    /** Intervals the axis aims at, whatever its length; unset for a fixed gap. */
    count?: number;
    /** The fewest px between guides: a short axis draws fewer, never closer. */
    min: number;
    /** The most px between guides: a long axis draws more, never farther apart. */
    max: number;
}

/** The closest a step's guides may stand, as a share of the gap asked for, before a sparser step is preferred. */
export const NO_DENSER = 0.8;

/**
 * A house's density as a gap rule. A ruler reads as sparse, ordinary or dense by how many guides it
 * draws, not by their spacing in px: about three intervals, six or twelve, on a chart of any ordinary
 * size. The count alone would crowd a small chart and strand a large one, so the gap it gives is held
 * between px bounds. A number is a fixed gap, in px.
 */
export function measureTickSpacing(density: 'sparse' | 'normal' | 'dense' | number | undefined): TickSpacing {
    if (typeof density === 'number' && Number.isFinite(density) && density > 0) return { min: density, max: density };
    return density === 'sparse' ? { count: 3, min: 72, max: 240 }
        : density === 'dense' ? { count: 12, min: 28, max: 80 }
            : { count: 6, min: 40, max: 140 };
}

/** How far past its aim a house's count of intervals may grow before it reads as the next density. */
const BAND = 1.5;

/**
 * The most intervals a finer step may draw where the house's own step leaves the plot empty: the top
 * of its density's band (sparse 5, normal 9, dense 18), so a sparse axis never reads as a normal one.
 * A fixed gap counts what it would draw on the axis.
 */
export function mostIntervals(spacing: TickSpacing, length: number): number {
    const aim = spacing.count ?? (length > 0 ? length / tickGap(spacing, length) : 1);
    return Math.max(5, Math.round(aim * BAND));
}

/** The px between guides a gap rule aims at on an axis `length` px long. */
export function tickGap(spacing: TickSpacing, length: number): number {
    const even = spacing.count && length > 0 ? length / spacing.count : spacing.min;
    return Math.min(spacing.max, Math.max(spacing.min, even));
}

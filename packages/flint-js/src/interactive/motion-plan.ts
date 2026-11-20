import type { TransitionEasing } from '../core/interaction-spec';
import { easingCurve } from './transition';

/** Past this many drawn items a committed change jumps: mixing every item each frame would stutter. */
export const MAX_MOVING_ITEMS = 2000;
/** Past this many items or parts on either side a change of chart cross-fades. */
export const MAX_MORPHED_ITEMS = 1000;

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** What names a row as an element: its identity fields' values, or nothing when one is missing. */
export function identityOf(datum: Record<string, unknown>, fields: readonly string[]): string | undefined {
    if (fields.length === 0) return undefined;
    for (const field of fields) {
        const value = datum[field];
        if (value === null || value === undefined || Number.isNaN(value)) return undefined;
    }
    return fields.map((field) => String(datum[field])).join('|');
}

/** A colour part-way between two, each given as red, green and blue. */
export function mixRgb(from: readonly [number, number, number], to: readonly [number, number, number], t: number): string {
    return `rgb(${from.map((channel, index) => Math.round(channel + (to[index]! - channel) * t)).join(',')})`;
}

/** What a change has to do: rows that leave, something that stays and moves, rows that arrive. */
export interface StageNeeds {
    readonly leaving: boolean;
    readonly moving: boolean;
    readonly arriving: boolean;
}

/** Where each stage stands at a moment of a change: 0 before it starts, 1 once it has ended. */
export interface StageProgress {
    readonly leave: number;
    readonly move: number;
    readonly arrive: number;
}

export interface Stages {
    /** How long the whole change takes, in milliseconds. */
    readonly duration: number;
    /** Each stage's eased progress when the clock stands at `t`, from 0 to 1 over the whole change. */
    at(t: number): StageProgress;
}

/** How long a stage that fades takes, as a share of the move's duration. */
const FADE_SHARE = 0.5;

/**
 * The stages of a change, in order: leave, move, arrive. Each has its own time: `duration` is the
 * move's, a stage that fades takes half of it, and a stage with nothing to do takes none. A linear
 * change is a stream, so its stages run together over exactly the duration and nothing pauses.
 * `fit` squeezes the stages into the duration, for a change carried over the time another had left.
 */
export function planStages(duration: number, needs: StageNeeds, easing?: TransitionEasing, fit = false): Stages {
    const ease = easingCurve(easing);
    if (easing === 'linear') {
        return {
            duration,
            at: (t) => ({ leave: needs.leaving ? ease(t) : 1, move: ease(t), arrive: needs.arriving ? ease(t) : 1 }),
        };
    }
    const leave = needs.leaving ? FADE_SHARE : 0;
    const move = needs.moving ? 1 : 0;
    const arrive = needs.arriving ? FADE_SHARE : 0;
    const sum = leave + move + arrive || 1;
    const stage = (t: number, start: number, length: number): number => (length > 0 ? ease(clamp((t * sum - start) / length)) : ease(t));
    return {
        duration: fit ? duration : duration * sum,
        at: (t) => ({
            leave: needs.leaving ? stage(t, 0, leave) : 1,
            move: stage(t, leave, move),
            arrive: needs.arriving ? stage(t, leave + move, arrive) : 1,
        }),
    };
}

/** The share of a change of chart over which a part with no counterpart leaves, and over which one arrives. */
const UNPAIRED_SHARE = 0.25;

/** How much of a part with no counterpart in the next chart still shows at `t`. */
export const leavingShown = (t: number): number => 1 - clamp(t / UNPAIRED_SHARE);

/** How much of a part with no counterpart in the last chart shows at `t`. */
export const arrivingShown = (t: number): number => clamp((t - (1 - UNPAIRED_SHARE)) / UNPAIRED_SHARE);

/** Which of `count` equal stages the clock stands in at `t`, and how far through it. */
export function stageAt(t: number, count: number): { index: number; local: number } {
    const scaled = t * count;
    const index = Math.min(count - 1, Math.max(0, Math.ceil(scaled) - 1));
    return { index, local: scaled - index };
}

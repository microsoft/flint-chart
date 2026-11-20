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

const LEAVE_SHARE = 0.25;
const ARRIVE_SHARE = 0.25;

/**
 * The stages of a change, in order: leave, move, arrive. They share the duration; a move with
 * nothing to move gives its share to the others. A linear change is a stream, so its stages run
 * together over the whole duration and nothing pauses.
 */
export function planStages(duration: number, needs: StageNeeds, easing?: TransitionEasing): Stages {
    const staged = easing !== 'linear';
    const leaveShare = !needs.moving && needs.arriving ? 0.5 : LEAVE_SHARE;
    const arriveShare = !needs.moving && needs.leaving ? 0.5 : ARRIVE_SHARE;
    const moveStart = needs.leaving && staged ? leaveShare : 0;
    const moveEnd = needs.arriving && staged ? 1 - arriveShare : 1;
    const ease = easingCurve(easing);
    const stage = (t: number, start: number, end: number): number => ease(clamp((t - start) / (end - start)));
    return {
        duration,
        at: (t) => ({
            leave: needs.leaving ? stage(t, 0, staged ? leaveShare : 1) : 1,
            move: stage(t, moveStart, moveEnd),
            arrive: needs.arriving ? stage(t, staged ? moveEnd : 0, 1) : 1,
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

import type { TransitionEasing } from '../core/interaction-spec';
import { oklabToRgb, rgbToOklab } from '../core/value-colors';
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

/**
 * A colour part-way between two, each given as red, green and blue. It moves in OKLab, where equal
 * steps look equally far apart, so the way from one hue to another keeps its lightness and does
 * not pass through grey.
 */
export function mixRgb(from: readonly [number, number, number], to: readonly [number, number, number], t: number): string {
    const [ra, ga, ba] = from;
    const [rb, gb, bb] = to;
    const a = rgbToOklab({ r: ra, g: ga, b: ba });
    const b = rgbToOklab({ r: rb, g: gb, b: bb });
    const { r, g, b: blue } = oklabToRgb([0, 1, 2].map((index) => a[index]! + (b[index]! - a[index]!) * t) as [number, number, number]);
    return `rgb(${[r, g, blue].map(Math.round).join(',')})`;
}

/** What a change has to do: rows that leave, something that stays and moves, rows that arrive. */
export interface StageNeeds {
    readonly leaving: boolean;
    readonly moving: boolean;
    readonly arriving: boolean;
    /** What arrives is built, as on a first paint, so arriving takes as long as a move. */
    readonly building?: boolean;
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
    const arrive = needs.arriving ? (needs.building ? 1 : FADE_SHARE) : 0;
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

/** A stretch of a change, as the shares of its progress where it starts and where it ends. */
export type ChangeWindow = readonly [start: number, end: number];

/**
 * When the parts of a change of chart play: what has no counterpart in the next chart leaves in
 * `leave`, what both draw moves in `move`, and what has none in the last arrives in `arrive`.
 */
export interface ChangeWindows {
    readonly leave: ChangeWindow;
    readonly move: ChangeWindow;
    readonly arrive: ChangeWindow;
}

/** How far through `window` a change stands at `t`, from 0 to 1. */
export const through = ([start, end]: ChangeWindow, t: number): number =>
    (end > start ? clamp((t - start) / (end - start)) : t >= end ? 1 : 0);

/** A change in one stage: what has no counterpart leaves over its first quarter and arrives over its last. */
export const ONE_STAGE: ChangeWindows = { leave: [0, 0.25], move: [0, 1], arrive: [0.75, 1] };

/** A cross-fade: everything leaves, moves and arrives over the whole change. */
export const CROSS_FADE: ChangeWindows = { leave: [0, 1], move: [0, 1], arrive: [0, 1] };

/** Which of `count` equal stages the clock stands in at `t`, and how far through it. */
export function stageAt(t: number, count: number): { index: number; local: number } {
    const scaled = t * count;
    const index = Math.min(count - 1, Math.max(0, Math.ceil(scaled) - 1));
    return { index, local: scaled - index };
}

/** What an arriving item does: it fades in where it stands, or is built from its own zero. */
export type ItemEffect = 'fade' | 'build';

/** When each item of a stage starts within it, by the item's value of one field. */
export interface ItemOrder {
    readonly field: string;
    /** Where in the stage the items of each value start, from 0 to 1. */
    readonly starts: Readonly<Record<string, number>>;
    /** The share of the stage each item takes. */
    readonly span: number;
    /** Whether the values arrive one group after another, as an author asks, rather than as a wave along an index. */
    readonly groups: boolean;
}

/** Values in the order a reader follows: numbers and dates by their own order, anything else as the data brings it. */
export function valueOrder<T>(values: readonly T[]): T[] {
    const time = (value: unknown): number => (value instanceof Date ? value.getTime()
        : typeof value === 'number' ? value
        : typeof value === 'string' && /^\d{4}(-\d\d){0,2}/.test(value) ? Date.parse(value)
        : Number.NaN);
    return values.every((value) => Number.isFinite(time(value))) ? [...values].sort((a, b) => time(a) - time(b)) : [...values];
}

/** The share of a stage one item of a wave takes; the rest spreads the items' starts. */
const WAVE_SPAN = 0.3;

/** A value as a key: a date by its time, anything else by its text. */
export const orderKey = (value: unknown): string => (value instanceof Date ? String(value.getTime()) : String(value));

/**
 * The order the items of a stage start in, from the values of one field in the order they come.
 * Along an index the items form a wave: each takes a share of the stage and the last ends with it,
 * so ten items and a thousand both end on time. In groups, each value has the stage's next part to
 * itself. Nothing when fewer than two values give no order to follow.
 */
export function planOrder(field: string, values: readonly unknown[], groups: boolean): ItemOrder | undefined {
    const keys = [...new Set(values.map(orderKey))];
    if (keys.length < 2) return undefined;
    const span = groups ? 1 / keys.length : WAVE_SPAN;
    const starts = Object.fromEntries(keys.map((key, index) => [
        key,
        groups ? index / keys.length : (index / (keys.length - 1)) * (1 - span),
    ]));
    return { field, starts, span, groups };
}

/** How far an item is through a stage that stands at `progress`, by its place in the order. */
export function itemProgress(progress: number, order: ItemOrder | null | undefined, datum: Record<string, unknown> | undefined): number {
    if (!order) return progress;
    const start = order.starts[orderKey(datum?.[order.field])];
    return start === undefined ? progress : clamp((progress - start) / order.span);
}

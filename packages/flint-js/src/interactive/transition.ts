import type { ChartTransition, ChartUpdateTransition, TransitionEasing } from './types';

/** How long a committed change animates when nothing names a duration. */
export const DEFAULT_TRANSITION_MS = 300;

export const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export const nextFrame = (callback: () => void): void => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => callback());
    else setTimeout(callback, 16);
};

export const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2);
const EASINGS: Record<TransitionEasing, (t: number) => number> = { 'ease-in-out': easeInOut, linear: (t) => t };

/** The curve a named easing follows over a change's progress. */
export const easingCurve = (easing: TransitionEasing | undefined): ((t: number) => number) => EASINGS[easing ?? 'ease-in-out'];

/** A transition as it runs: how long the move takes, and how it eases. */
export interface ResolvedTransition {
    duration: number;
    easing?: TransitionEasing;
}

/** How a chart's first paint is revealed, or nothing when it shows at once. */
export function revealOf(transition: ChartTransition | false | undefined): { by?: string } | undefined {
    const reveal = transition ? transition.reveal : undefined;
    if (!reveal) return undefined;
    return typeof reveal === 'object' && reveal.by ? { by: reveal.by } : {};
}

/**
 * Validates a transition option and writes `false` as a duration of 0; throws on a negative or
 * non-finite duration, an unknown easing, or a `reveal` anywhere but on the chart's own transition.
 */
export function validateTransition(owner: string, transition: ChartTransition | false | undefined, chart = false): ChartTransition | undefined {
    if (transition === undefined) return undefined;
    if (transition === false) return { duration: 0 };
    const duration = transition && typeof transition === 'object' ? transition.duration : Number.NaN;
    if (duration !== undefined && !(Number.isFinite(duration) && duration >= 0)) {
        throw new Error(`${owner} requires a finite, non-negative transition duration.`);
    }
    if (transition.easing !== undefined && !(transition.easing in EASINGS)) {
        throw new Error(`${owner}: transition easing must be one of ${Object.keys(EASINGS).join(', ')}.`);
    }
    const reveal = transition.reveal;
    if (reveal !== undefined) {
        if (!chart) throw new Error(`${owner}: reveal belongs to the chart's own transition.`);
        const by = reveal && typeof reveal === 'object' ? reveal.by : undefined;
        if ((typeof reveal !== 'boolean' && (reveal === null || typeof reveal !== 'object')) || (by !== undefined && typeof by !== 'string')) {
            throw new Error(`${owner}: reveal must be true, false, or { by: a field }.`);
        }
    }
    return {
        ...(duration !== undefined ? { duration } : {}),
        ...(transition.easing ? { easing: transition.easing } : {}),
        ...(reveal !== undefined ? { reveal } : {}),
    };
}

type TransitionSource = ChartUpdateTransition | false | undefined;

/** The easing of the first transition named, from the most specific source to the least. */
export function transitionEasing(...sources: TransitionSource[]): TransitionEasing {
    const named = sources.find((source) => source !== undefined);
    return (named ? named.easing : undefined) ?? 'ease-in-out';
}

function prefersReducedMotion(): boolean {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The duration a committed change animates over: the first transition named, from the most
 * specific source to the least, else the default. Reduced motion, and a page that draws no
 * animation frames, turn the default off; reduced motion turns every duration off.
 */
export function transitionDuration(...sources: TransitionSource[]): number {
    if (prefersReducedMotion()) return 0;
    const named = sources.find((source) => source !== undefined);
    if (named === false) return 0;
    if (named?.duration !== undefined) return named.duration;
    return typeof requestAnimationFrame === 'function' ? DEFAULT_TRANSITION_MS : 0;
}

export interface Motion {
    readonly done: Promise<void>;
    cancel(): void;
}

/**
 * Runs `frame` once per animation frame with progress from 0 to 1, eased by `ease`, over `duration` ms,
 * waiting for each frame's work before the next. `frame(1)` always runs last, unless cancelled. A frame
 * that throws ends the motion where it stands, and `done` rejects with the error.
 */
export function runMotion(
    duration: number,
    frame: (t: number) => void | Promise<void>,
    ease: (t: number) => number = easeInOut,
): Motion {
    let cancelled = false;
    let finish!: () => void;
    let fail!: (error: unknown) => void;
    const done = new Promise<void>((resolve, reject) => { finish = resolve; fail = reject; });
    const stop = (error: unknown): void => { cancelled = true; fail(error); };
    // The clock starts at the first frame, so a render that delays it never eats into the motion.
    let startedAt: number | undefined;
    const step = (): void => {
        if (cancelled) return;
        startedAt ??= now();
        const t = duration > 0 ? Math.min(1, (now() - startedAt) / duration) : 1;
        let drawn: void | Promise<void>;
        try {
            drawn = frame(t >= 1 ? 1 : ease(t));
        } catch (error) {
            stop(error);
            return;
        }
        void Promise.resolve(drawn).then(() => {
            if (cancelled) return;
            if (t >= 1) finish();
            else nextFrame(step);
        }, stop);
    };
    nextFrame(step);
    return { done, cancel: () => { cancelled = true; finish(); } };
}

const NUMBER_IN_TEXT = /[-\u2212]?\d[\d,]*(?:\.\d+)?/g;

/**
 * A text part-way between two that say the same but for their numbers ("72" and "88", "90% of 80"
 * and "104% of 85"): each number counts from one to the other, shown with as many decimals as
 * either end has. Undefined when the words around the numbers differ, so the text does not count.
 */
export function mixNumbersInText(from: string, to: string, t: number): string | undefined {
    if (from === to) return undefined;
    const words = (text: string) => text.split(NUMBER_IN_TEXT);
    const a = from.match(NUMBER_IN_TEXT) ?? [];
    const b = to.match(NUMBER_IN_TEXT) ?? [];
    if (a.length === 0 || a.length !== b.length || words(from).join('\u0000') !== words(to).join('\u0000')) return undefined;
    const parse = (text: string) => Number(text.replace(/,/g, '').replace('\u2212', '-'));
    const decimals = (text: string) => text.split('.')[1]?.length ?? 0;
    const numbers = a.map((start, index) => {
        const end = b[index]!;
        const value = parse(start) + (parse(end) - parse(start)) * t;
        const shown = value.toFixed(Math.max(decimals(start), decimals(end)));
        const grouped = start.includes(',') || end.includes(',')
            ? shown.replace(/^(-?)(\d+)/, (_, sign: string, whole: string) => sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ','))
            : shown;
        return /\u2212/.test(start + end) ? grouped.replace('-', '\u2212') : grouped;
    });
    return words(to).map((word, index) => word + (numbers[index] ?? '')).join('');
}

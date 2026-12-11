// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { mixHex } from './theme/presence';

/**
 * Perceptually balanced, wrap-around cyclic colour schemes (`stops[0] === stops[last]`).
 *
 * - `horizon` (default): editorial 2-pole cyclic loop (slate blue ↔ warm gold/terracotta via
 *   cerulean and plum). Sits at theme-like saturation and medium contrast so every stop reads
 *   cleanly on both light and dark canvases without muddy olives or near-white washouts.
 * - `wheel`: full-hue cyclic loop passing through Tableau/Observable-like hues (blue → teal →
 *   green → amber → coral → rose → purple → blue).
 * - `romao`: Fabio Crameri's scientific cyclic colormap `romaO`.
 * - `twilight` / `twilightshifted`: Matplotlib's light-start or dark-start cyclic ramp.
 */
export const CYCLIC_SCHEME_STOPS: Record<string, string[]> = {
    horizon: [
        '#2b4c7e', '#3b73a8', '#569ec4', '#88b7bd',
        '#d4a656', '#d97a4a', '#c25468', '#7c4d84',
        '#2b4c7e',
    ],
    wheel: [
        '#4c78a8', '#4e9a9b', '#54a24b', '#a5aa3f',
        '#e5a035', '#e46a45', '#d65778', '#9467bd',
        '#4c78a8',
    ],
    romao: [
        '#725b91', '#5a67a1', '#467ba8', '#428e9b',
        '#4d9b81', '#6b9d63', '#90984c', '#b08f45',
        '#c27e4b', '#c26956', '#b75c65', '#a15678',
        '#895689', '#725b91',
    ],
    twilight: [
        '#e2d9e2', '#b9c4db', '#7fa1cb', '#5e79b9',
        '#57539e', '#522f78', '#3e1a4d', '#2f1436',
        '#4d1a3b', '#762844', '#9e434d', '#be695c',
        '#d1957e', '#dcc1ad', '#e2d9e2',
    ],
    twilightshifted: [
        '#2f1436', '#4d1a3b', '#762844', '#9e434d',
        '#be695c', '#d1957e', '#dcc1ad', '#e2d9e2',
        '#b9c4db', '#7fa1cb', '#5e79b9', '#57539e',
        '#522f78', '#3e1a4d', '#2f1436',
    ],
};

/** Default cyclic scheme name when a cyclic field does not name one. */
export const DEFAULT_CYCLIC_SCHEME = 'horizon';

/**
 * Whether a set of observed phases `t ∈ [0, 1)` actually wraps around the cycle rather than
 * sitting on one small arc (e.g. only `N` and `W`, or `Jan–Mar`).
 *
 * Requires at least 4 distinct positions and a largest circular gap strictly below half the
 * period (`< 0.5`). Below that, categorical colours give much clearer contrast.
 */
export function isCycleCompleteEnough(phases: readonly number[]): boolean {
    const sorted = [...new Set(phases.map((p) => ((p % 1) + 1) % 1))].sort((a, b) => a - b);
    if (sorted.length < 4) return false;
    let maxGap = 1 - sorted[sorted.length - 1] + sorted[0];
    for (let i = 1; i < sorted.length; i++) {
        const gap = sorted[i] - sorted[i - 1];
        if (gap > maxGap) maxGap = gap;
    }
    return maxGap < 0.5 - 1e-9;
}

/** Look up closed-loop stops for a named cyclic scheme (case/hyphen/underscore insensitive). */
export function cyclicSchemeStops(name: string | undefined): string[] | undefined {
    if (!name) return undefined;
    const key = name.toLowerCase().replace(/[-_\s]/g, '');
    return CYCLIC_SCHEME_STOPS[key];
}

/** Sample a closed-loop cyclic ramp at wrapped phase `t` ∈ [0, 1). */
export function sampleCyclicColor(stops: readonly string[], t: number): string {
    if (stops.length === 0) return '#725b91';
    if (stops.length === 1) return stops[0];
    const wrapped = ((t % 1) + 1) % 1;
    const pos = wrapped * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(pos));
    return mixHex(stops[idx], stops[idx + 1], pos - idx, stops[idx]);
}

/**
 * Sample `count` evenly spaced colours over a half-open cycle `[0, 1)`: `t = i / count`.
 * Avoids duplicating the start colour at the end of a stepped cyclic legend.
 */
export function sampleCyclicBins(stops: readonly string[], count: number): string[] {
    if (count <= 0) return [];
    if (count === 1) return [sampleCyclicColor(stops, 0)];
    return Array.from({ length: count }, (_, i) => sampleCyclicColor(stops, i / count));
}

/**
 * Where the values of a cyclic field sit on their cycle (12 months, 8 compass bearings, 24 hours):
 * `period` places, and the place of a value, undefined where it has none. Every spelling of a
 * place has that place (German `Jan` and `Januar` are both 0), so they share its phase.
 */
export interface CyclePlacement {
    period: number;
    placeOf: (value: unknown) => number | undefined;
}

/**
 * Sample a cyclic ramp for discrete `values` over a half-open period `[0, 1)`.
 *
 * When the `cycle` is known (e.g. 12 months, 8 compass bearings, 24 hours) and places every
 * value, each value takes its true phase `place / period` so partial subsets keep their angular
 * relationship (e.g. Dec and Jan stay adjacent even when spring months are absent).
 * Otherwise, values are spaced at `i / values.length` so the first and last value never repeat.
 */
export function sampleCyclicDiscrete(
    stops: readonly string[],
    values: readonly unknown[],
    cycle?: CyclePlacement,
): string[] {
    if (values.length === 0) return [];
    if (cycle && cycle.period > 0) {
        const places = values.map((v) => cycle.placeOf(v));
        if (places.every((place) => place !== undefined)) {
            return places.map((place) => sampleCyclicColor(stops, place! / cycle.period));
        }
    }
    return sampleCyclicBins(stops, values.length);
}

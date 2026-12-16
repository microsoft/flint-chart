// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { classColors, jenksColorClasses, quantileColorClasses, roundColorClasses, skewedColorClasses, SKEWED_CLASSES, type ColorClasses, type NeutralBand } from '../core/color-controls';
import { DIVERGING_SCHEME_STOPS } from '../core/diverging-schemes';
import { contrastRatio, luminance, mixHex, parseColor } from '../core/theme/presence';
import { exactLegendLabels } from './exact-labels';
import { withTickValues } from './tick-values';

/** Scale properties that describe a continuous or quantized domain, which a threshold scale states for itself. */
const DOMAIN_KEYS = ['domain', 'domainMid', 'domainMin', 'domainMax', 'domainRaw', 'zero', 'nice', 'scheme', 'interpolate', 'bins'];

/**
 * A colour encoding stepped at round classes ({@link roundColorClasses}): a threshold scale at the
 * breaks, a colour per class from the ramp ({@link classColors}), and a key that prints each break
 * as it is. The ramp is its stops, or a named scheme: a diverging one Vega names takes its stops
 * too, so each class can take the colour at its far edge; any other is sampled evenly by Vega.
 * About `target` classes, exactly where `exact` and a round step allows; a field that crosses
 * `pivot` has it as a break, or as the centre of a `neutral` class. False where the rows cannot say
 * where the classes fall — an aggregated or binned measure, a column the rows do not hold, values
 * that do not spread — and the encoding is left as it was. `method` places the breaks at the
 * quantiles or natural breaks instead, each printed to two significant figures. `skew` classes a
 * field about its pivot at quantiles of the distance from it when a few values lie far out
 * ({@link skewedColorClasses}), as about that many classes; round classes serve any other.
 */
export function stepColorScale(
    enc: any, ramp: string[] | { scheme: string }, target: number, table: readonly any[], pivot?: number,
    options: { exact?: boolean; neutral?: NeutralBand; method?: 'round' | 'quantile' | 'jenks'; skew?: number } = {},
): boolean {
    if (!enc?.field || enc.aggregate || enc.bin || enc.type !== 'quantitative') return false;
    if (Array.isArray(ramp) && ramp.length < 2) return false;
    const values: number[] = [];
    for (const row of table) {
        const value = row?.[enc.field];
        if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
    }
    // Quantiles and natural breaks follow the values, not a pivot; a diverging field keeps classes about it.
    const skewed = options.skew !== undefined && pivot !== undefined && (options.method ?? 'round') === 'round'
        ? skewedColorClasses(values, pivot, options.skew) : undefined;
    const classes = skewed
        ?? (options.method === 'quantile' ? quantileColorClasses(values, target)
        : options.method === 'jenks' ? jenksColorClasses(values, target)
        : roundColorClasses(values, target, pivot, options));
    if (!classes) return false;
    applyColorClasses(enc, ramp, classes);
    return true;
}

/** Lay classes on a colour encoding: a threshold scale at the breaks, a colour per class, and a key that prints each break. */
export function applyColorClasses(enc: any, ramp: string[] | { scheme: string }, classes: ColorClasses): void {
    const scale = { ...(enc.scale ?? {}) };
    for (const key of DOMAIN_KEYS) delete scale[key];
    delete scale.range;
    const count = classes.breaks.length + 1;
    const stops = Array.isArray(ramp) ? ramp : DIVERGING_SCHEME_STOPS[ramp.scheme.toLowerCase()];
    let colors: Record<string, unknown>;
    if (stops && (Array.isArray(ramp) || classes.below !== undefined)) colors = { range: classColors(stops, classes) };
    else {
        // A scheme Flint holds no stops for, sampled evenly over the stretch the classes take.
        const { below, above } = classes;
        const side = below !== undefined && above !== undefined ? Math.max(below, above) : undefined;
        const extent = side === undefined ? [0, 1] : [(side - below!) / (2 * side - 1), (side + above! - 1) / (2 * side - 1)];
        colors = { scheme: { name: (ramp as { scheme: string }).scheme, count, ...(extent[0] > 0 || extent[1] < 1 ? { extent } : {}) } };
    }
    enc.scale = { ...scale, type: 'threshold', domain: classes.breaks, ...colors };
    if (enc.legend !== null && enc.legend !== false) {
        enc.legend = { ...(enc.legend ?? {}), ...exactLegendLabels(enc.legend ?? {}, classes.breaks) };
    }
}

const COLOR_CHANNELS = ['color', 'fill', 'stroke'] as const;
const CONTINUOUS = new Set([undefined, 'linear']);

function walkViews(node: any, visit: (node: any, parent?: any) => void, parent?: any): void {
    if (!node || typeof node !== 'object') return;
    visit(node, parent);
    for (const key of ['layer', 'concat', 'hconcat', 'vconcat']) {
        if (Array.isArray(node[key])) for (const child of node[key]) walkViews(child, visit, node);
    }
    if (node.spec) walkViews(node.spec, visit, node);
}

const markOf = (mark: any): string | undefined => (typeof mark === 'string' ? mark : mark?.type);

/**
 * The pivot of each diverging colour field the chart drew, by field: read before a theme lays its
 * ramp, which clears the scale's `domainMid`.
 */
export function divergingColorPivots(spec: any): Map<string, number> {
    const pivots = new Map<string, number>();
    walkViews(spec, (node) => {
        if (markOf(node.mark) === 'text') return;
        for (const channel of COLOR_CHANNELS) {
            const enc = node.encoding?.[channel];
            if (enc?.field && enc.type === 'quantitative' && typeof enc.scale?.domainMid === 'number') pivots.set(enc.field, enc.scale.domainMid);
        }
    });
    return pivots;
}

/** Whether a stated domain is one Flint made: the data's extent balanced about the pivot. */
function balancedDataDomain(domain: unknown, values: readonly number[], pivot: number): boolean {
    if (!Array.isArray(domain) || domain.length !== 2 || !values.length) return false;
    let min = Infinity;
    let max = -Infinity;
    for (const value of values) {
        if (value < min) min = value;
        if (value > max) max = value;
    }
    const side = Math.max(pivot - min, max - pivot);
    const near = (a: unknown, b: number) => typeof a === 'number' && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(side), Math.abs(pivot));
    return near(domain[0], pivot - side) && near(domain[1], pivot + side);
}

/** The two ink names templates write, as colours the contrast check reads. */
const NAMED_INKS: Record<string, string> = { white: '#ffffff', black: '#000000' };
const hexOf = (ink: string): string => NAMED_INKS[ink.toLowerCase()] ?? ink;

/** The one of `inks` that reads best on `fill`. */
function bestInk(fill: string, inks: string[]): string {
    return inks.reduce((best, ink) => (contrastRatio(hexOf(ink), fill) > contrastRatio(hexOf(best), fill) ? ink : best));
}

/** The light and dark inks a text layer's colour already chooses between, or undefined where it holds no such pair. */
function inkPair(color: any): string[] | undefined {
    const inks = new Set<string>();
    if (Array.isArray(color?.scale?.range)) for (const ink of color.scale.range) inks.add(ink);
    for (const c of [color?.condition].flat()) if (c && typeof c.value === 'string' && !/isValid/.test(String(c.test))) inks.add(c.value);
    if (typeof color?.value === 'string') inks.add(color.value);
    const parsed = [...inks].filter((ink) => parseColor(hexOf(ink)));
    if (parsed.length < 2) return undefined;
    const byLight = parsed.sort((a, b) => luminance(parseColor(hexOf(a))!) - luminance(parseColor(hexOf(b))!));
    return [byLight[0], byLight[byLight.length - 1]];
}

/**
 * Numbers printed on the classed fill take their ink from the class they sit in. A text layer that
 * chose light or dark ink along the continuous ramp it replaced (the theme's ink scale, or a
 * template's strong-value test) chooses again per class; a missing-value condition stays.
 */
function reinkTextOnClasses(parent: any, enc: any): void {
    if (!Array.isArray(parent?.layer)) return;
    for (const layer of parent.layer) {
        if (markOf(layer.mark) !== 'text') continue;
        const color = layer.encoding?.color;
        if (color?.field === enc.field && color.scale?.type === 'threshold') continue;
        const reads = color?.field === enc.field
            || [color?.condition].flat().some((c: any) => typeof c?.test === 'string' && c.test.includes(JSON.stringify(enc.field)) && !/isValid/.test(c.test));
        const inks = reads ? inkPair(color) : undefined;
        if (!inks) continue;
        const missing = [color.condition].flat().filter((c: any) => c && /isValid/.test(String(c.test)));
        layer.encoding.color = {
            ...(missing.length ? { condition: missing.length === 1 ? missing[0] : missing } : {}),
            field: enc.field,
            type: 'quantitative',
            legend: null,
            scale: { type: 'threshold', domain: enc.scale.domain, range: enc.scale.range.map((fill: string) => bestInk(fill, inks)) },
        };
        // Vega-Lite merges a layer's colour scales, and the fill's would paint the numbers their own background.
        parent.resolve = { ...(parent.resolve ?? {}), scale: { ...(parent.resolve?.scale ?? {}), color: 'independent' } };
    }
}

/** A colour field the auto rule classed: its breaks, and how many values fall past the outer two. */
export interface SkewClassed {
    field: string;
    breaks: number[];
    outliers: number;
}

/**
 * The default for a diverging colour scale the spec left continuous: where a few values lie far out
 * ({@link skewedColorClasses}), the ramp is classed at quantiles of the distance from the pivot so the
 * bulk is not washed into the pale middle. Only a continuous scale over the rows' own field, whose
 * domain Flint chose (none, or the data's extent balanced about the pivot), and not a field in `keep`
 * (one the author set a domain or bins on). The class colours are the ramp the scale already holds.
 */
export function classSkewedColorScales(
    spec: any, table: readonly any[], pivots: ReadonlyMap<string, number>, keep: ReadonlySet<string> = new Set(),
): SkewClassed[] {
    const done: SkewClassed[] = [];
    walkViews(spec, (node, parent) => {
        if (markOf(node.mark) === 'text') return;
        for (const channel of COLOR_CHANNELS) {
            const enc = node.encoding?.[channel];
            if (!enc?.field || enc.type !== 'quantitative' || enc.aggregate || enc.bin) continue;
            const pivot = pivots.get(enc.field);
            const scale = enc.scale ?? {};
            if (pivot === undefined) continue;
            // Classes the theme or the author already cut: numbers printed on them still read per class.
            if (scale.type === 'threshold' && Array.isArray(scale.range)) reinkTextOnClasses(parent, enc);
            if (!CONTINUOUS.has(scale.type) || keep.has(enc.field)) continue;
            const ramp = Array.isArray(scale.range) && scale.range.length >= 2 && scale.range.every((c: unknown) => typeof c === 'string') ? scale.range
                : typeof scale.scheme === 'string' ? { scheme: scale.scheme }
                : typeof scale.scheme?.name === 'string' ? { scheme: scale.scheme.name }
                : undefined;
            if (!ramp) continue;
            const values: number[] = [];
            for (const row of table) {
                const value = row?.[enc.field];
                if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
            }
            if (scale.domain !== undefined && !balancedDataDomain(scale.domain, values, pivot)) continue;
            const classes = skewedColorClasses(values, pivot, SKEWED_CLASSES);
            if (!classes) continue;
            applyColorClasses(enc, ramp, classes);
            if (Array.isArray(enc.scale.range)) reinkTextOnClasses(parent, enc);
            const [lo, hi] = [classes.breaks[0], classes.breaks[classes.breaks.length - 1]];
            if (!done.some((d) => d.field === enc.field)) {
                done.push({ field: enc.field, breaks: classes.breaks, outliers: values.filter((v) => v < lo || v >= hi).length });
            }
        }
    });
    return done;
}

/** Sample a piecewise-linear colour ramp at `t` ∈ [0, 1]. */
function sampleRampAt(stops: readonly string[], t: number): string {
    const clamped = Math.max(0, Math.min(1, t));
    const pos = clamped * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(pos));
    return mixHex(stops[idx], stops[idx + 1], pos - idx, stops[idx]);
}

/**
 * Evenly resample the `[tLo, tHi]` sub-interval of `stops` so Vega-Lite's uniform piecewise
 * scale over `domain = [dmin, dmax]` reproduces the exact symmetric colour at every data value.
 */
function sliceRampStops(stops: readonly string[], tLo: number, tHi: number): string[] {
    const count = Math.max(7, stops.length);
    return Array.from({ length: count }, (_, i) => {
        const t = tLo + (i / (count - 1)) * (tHi - tLo);
        return sampleRampAt(stops, t);
    });
}

/** 1-2-5 step of a power of ten, matching `rulerStep` in `legend-plan.ts`. */
function niceStep(span: number, targetIntervals: number): number {
    if (!(span > 0) || targetIntervals < 1) return 0;
    const raw = span / targetIntervals;
    const power = 10 ** Math.floor(Math.log10(raw));
    const error = raw / power;
    return Number(((error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.sqrt(2) ? 2 : 1) * power).toPrecision(12));
}

/**
 * Clip continuous asymmetric diverging scales to nice outward-rounded ends `[lo, hi]` anchored on
 * `pivot` (multiples of a 1-2-5 step), while preserving the authentic symmetric colour strength
 * about `pivot` via `scheme.extent` or sliced `range`.
 *
 * Anchoring `[lo, hi]` on `pivot` guarantees that both ends of the gradient bar and the diverging
 * midpoint (`pivot`) land on labelled, collision-free ticks — avoiding both phantom empty halves
 * (like −49 to 0 on `[−0.9, 49]`) and unlabelled bar overhangs.
 */
export function clipDivergingColorScales(
    spec: any,
    table: readonly any[],
    pivots: ReadonlyMap<string, number>,
    keep: ReadonlySet<string> = new Set(),
): void {
    const ASYMMETRY_CLIP_RATIO = 0.75;
    const round = (v: number) => Number(v.toPrecision(12));
    const roundExtent = (t: number) => Number(Math.max(0, Math.min(1, t)).toFixed(4));
    walkViews(spec, (node) => {
        if (markOf(node.mark) === 'text') return;
        for (const channel of COLOR_CHANNELS) {
            const enc = node.encoding?.[channel];
            if (!enc?.field || enc.type !== 'quantitative' || enc.aggregate || enc.bin) continue;
            const pivot = pivots.get(enc.field);
            if (pivot === undefined || keep.has(enc.field)) continue;
            const scale = enc.scale ?? {};
            if (!CONTINUOUS.has(scale.type)) continue;
            const values: number[] = [];
            for (const row of table) {
                const value = row?.[enc.field];
                if (typeof value === 'number' && Number.isFinite(value)) values.push(value);
            }
            if (!values.length) continue;
            if (scale.domain !== undefined && !balancedDataDomain(scale.domain, values, pivot)) continue;
            let dmin = Infinity;
            let dmax = -Infinity;
            for (const v of values) {
                if (v < dmin) dmin = v;
                if (v > dmax) dmax = v;
            }
            if (!(dmin < pivot && dmax > pivot)) continue;
            const rawBelow = pivot - dmin;
            const rawAbove = dmax - pivot;
            const rawReach = Math.max(rawBelow, rawAbove);
            if (!(rawReach > 0) || Math.min(rawBelow, rawAbove) / rawReach >= ASYMMETRY_CLIP_RATIO) continue;

            // Pick a tight 1-2-5 step (~4 intervals across the observed span) and round both ends
            // outward from `pivot` to the nearest stop; label only `[lo, pivot, hi]` so the middle
            // and both ends are always clear without crowding the bar with intermediate ticks.
            const step = niceStep(dmax - dmin, 4);
            if (!(step > 0)) continue;
            const stepsBelow = Math.ceil(rawBelow / step - 1e-9);
            const stepsAbove = Math.ceil(rawAbove / step - 1e-9);
            const lo = round(pivot - stepsBelow * step);
            const hi = round(pivot + stepsAbove * step);
            const reach = Math.max(pivot - lo, hi - pivot);
            const tLo = 0.5 - (pivot - lo) / (2 * reach);
            const tHi = 0.5 + (hi - pivot) / (2 * reach);
            // If rounding outward made the two arms equal, keep the simpler symmetric scale.
            if (tLo <= 1e-6 && tHi >= 1 - 1e-6) continue;

            const next: Record<string, any> = { ...scale, domain: [lo, hi] };
            delete next.domainMid;

            if (Array.isArray(scale.range) && scale.range.length >= 2 && scale.range.every((c: unknown) => typeof c === 'string')) {
                const ordered = scale.reverse ? [...scale.range].reverse() : scale.range;
                next.range = sliceRampStops(ordered, tLo, tHi);
                delete next.reverse;
            } else if (typeof scale.scheme === 'string' || typeof scale.scheme?.name === 'string') {
                const name = typeof scale.scheme === 'string' ? scale.scheme : scale.scheme.name;
                // Vega applies scheme.extent before scale.reverse, so invert the slice when reversed.
                const extent = scale.reverse
                    ? [roundExtent(1 - tHi), roundExtent(1 - tLo)]
                    : [roundExtent(tLo), roundExtent(tHi)];
                next.scheme = { ...(typeof scale.scheme === 'object' ? scale.scheme : {}), name, extent };
            } else {
                continue;
            }
            enc.scale = next;
            if (enc.legend !== null && enc.legend !== false && enc.legend?.values === undefined) {
                const ticks = [lo, round(pivot), hi];
                enc.legend = withTickValues(enc.legend, ticks);
            }
        }
    });
}

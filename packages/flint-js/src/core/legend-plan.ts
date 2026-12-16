import type { CategoryOrder } from './channel-decisions';
import type { KeyPreferences, KeyStyle, KeyToLayout, LegendLayoutPlan } from './legend-layout';
import type { LegendPlacementPlan } from './series-end';
import type { ChartStructure, KeyChannel } from './structure';
import type { DesignDecisions } from './theme/types';
import type { ChannelSemantics, LayoutResult } from './types';
import { format as formatNumber } from 'd3-format';
import { niceTicks } from './ruler';
import { DEFAULT_BASE_SIZE } from './compute-layout';
import { exactFormat, printFormatted } from './sample-format';
import type { FormatSpec } from './field-semantics';
import { compactPrint, formatCompact, type CompactRule } from './number-compact';

/** A key the chart may draw, and what the plan decides about it. */
export interface PlannedKey {
    channel: KeyChannel;
    /** The data field the key names, where it names one. */
    field?: string;
    /** The working column the template draws the key through. */
    via?: string;
    type?: string;
    /** A key to values (a size or opacity scale) rather than one that names series. */
    valueKey: boolean;
    /** Whether the key is drawn. */
    show: boolean;
    /** Whether the theme drops the key's title, its labels naming themselves. */
    untitled: boolean;
    /** The values a key to values is sampled at. */
    samples?: number[];
    /** The samples as the key prints them: in the field's format, precise enough for each. */
    sampleLabels?: string[];
    /** The sample labels are compacted (250M, 1B), so a backend prints them as planned rather than in the field's format. */
    sampleLabelsCompact?: boolean;
    /**
     * A colour ramp's span and how its numbers print: its stops are a ruler's ({@link rampStops}),
     * chosen once the ramp's length is known, and printed as a size key's are.
     */
    ramp?: RampKey;
    /** The categories a colour key keeps by name, largest share first, and the entry the rest share. */
    /** The categories named on the key, the label of the entry the rest share, and those it folds. */
    fold?: { kept: unknown[]; others: string; folded: unknown[] };
    /** The labels a key that names categories lists, in order. */
    entries?: string[];
}

/** A colour ramp a key draws: the values it spans and how its numbers print. */
export interface RampKey {
    lo: number;
    hi: number;
    integersOnly?: boolean;
    format?: FormatSpec;
    compact?: CompactRule;
}

/** The keys a chart draws and how much room they take, beside where it names its series. */
export interface LegendPlan extends LegendPlacementPlan {
    keys: PlannedKey[];
    /** Every key is untitled: the theme drops series titles and no key to values keeps one. */
    untitled: boolean;
    /** A horizontal colour ramp the theme leaves to the chart: its length and the block it spans, in px. */
    gradient?: { length: number; block: number };
    /** How thick a colour ramp is drawn, in px: slimmer on a small plot, as its labels and marks are. */
    rampThickness?: number;
    /** How much further a top key stands above the plot to clear a flat y title, in px. */
    titleClearance?: number;
    /** What each drawn key needs laid out, by key. */
    keyInputs?: Array<KeyToLayout | undefined>;
    /** Where each key sits and how its text is set, by key; a composite chart's keys are laid out against its drawn panel. */
    layout?: LegendLayoutPlan;
    /** The edge keys besides colour move to, clear of names drawn at the series' ends. */
    secondaryEdge?: 'bottom';
    /** How the theme asks several keys to stand. */
    preferences?: KeyPreferences;
}

/**
 * How many anchors a size key spends when the house has not said, whatever room it has: a small,
 * a middle and a large fix the mapping and show that area, not radius, carries the value; more only
 * spend room (a key above the plot wraps onto a second row) to tell the reader nothing new.
 */
export const SIZE_KEY_SWATCHES = 3;
/** The round values a key lists of each power of ten, roundest first: 1, then 2, 2.5 and 5. */
const ROUND_TIERS: readonly (readonly number[])[] = [[1], [2, 2.5, 5]];
/** How far from its target a stop may stand and still be chosen for being rounder or inside the data. */
const NEAR_TARGET = Math.log(1.35);
/** How far apart two sampled values' symbols stand in width, as a share of the largest's. */
const SAMPLE_SEPARATION = 0.12;
const CONNECTED_MARKS = new Set(['line', 'area', 'trail']);
const NAMING_CHANNELS = new Set<KeyChannel>(['color', 'fill', 'stroke', 'shape', 'size', 'opacity']);

/**
 * A few round numbers spanning what a field holds, smallest first: a key reads the marks drawn, as a
 * ruler over them would, though the scale sizes every mark from zero. Its ends are the guides of a
 * ruler stepping the span in `count`, at or just past the data's least and largest, each where its
 * symbol draws about the size of that mark ({@link VICINITY}), else the guide just inside: 4.5–7.7
 * keys 4 · 6 · 8, not 3 · 5 · 7 or 1 · 2.5 · 5; 0–101 keys up to 100, not 150. Near zero, the
 * smallest is spaced up from it (1M–917M keys 100M, never 0). Between them, the roundest values near
 * targets even in width, each clearly apart from its neighbours. Where no two stand apart, the
 * data's own least and largest.
 */
export function roundSample(rows: any[], field: string, count: number, integersOnly = false): number[] | undefined {
    let max = -Infinity;
    let min = Infinity;
    for (const row of rows ?? []) {
        const v = Number(row?.[field]);
        if (!Number.isFinite(v)) continue;
        if (v > max) max = v;
        if (v < min) min = v;
    }
    if (!Number.isFinite(max) || max <= 0) return undefined;
    const low = Math.max(min, 0);
    const ends = (): number[] => (min > 0 && min < max ? [min, max] : [max]);
    // Each symbol stands clearly apart in width (the square root of its area) from the next.
    const apart = Math.sqrt(max) * SAMPLE_SEPARATION;
    const separate = (a: number, b: number) => Math.abs(Math.sqrt(a) - Math.sqrt(b)) >= apart;
    const close = (value: number, end: number) => value > 0 && Math.max(Math.sqrt(value / end), Math.sqrt(end / value)) <= VICINITY;
    const off = (value: number, target: number) => Math.abs(Math.log(value / target));
    const at = (k: number, step: number) => Number((k * step).toPrecision(12));

    let step = rulerStep(max - low, count);
    // A field that counts (its semantic type whole numbers: a count, a rank) is keyed in whole
    // numbers: no 2.5 people, no half a ship.
    if (integersOnly) step = Math.max(1, Math.round(step));
    if (!(step > 0)) return ends();
    const outer = at(Math.ceil(max / step - 1e-9), step);
    const inner = at(Math.floor(max / step + 1e-9), step);
    const largest = close(outer, max) ? outer : close(inner, max) ? inner : undefined;
    if (largest === undefined) return ends();
    // Its smallest, where the data stands away from zero, the guide at or just under its least; near
    // zero, a value spaced up from it instead.
    let smallest: number | undefined;
    if (count > 1 && low > 0 && off(low, low + (max - low) / (count * count)) <= NEAR_TARGET) {
        smallest = [at(Math.floor(low / step + 1e-9), step), at(Math.ceil(low / step - 1e-9), step)]
            .find((value) => close(value, low) && value < largest && separate(value, largest));
    }

    // Round values a reader takes in at a glance between the ends: 1, 2, 2.5 or 5 of a power of ten,
    // and the ruler's own guides.
    const ladder: { value: number; tier: number }[] = [];
    for (let k = Math.floor(largest / step) - 1; k >= 1 && at(k, step) >= low; k--) ladder.push({ value: at(k, step), tier: ROUND_TIERS.length });
    for (let exp = Math.floor(Math.log10(largest)); exp >= Math.floor(Math.log10(largest)) - 4; exp--) {
        ROUND_TIERS.forEach((digits, tier) => {
            for (const digit of digits) {
                // Rounded off the float the power leaves (0.1 × 3 is not 0.3), so 25 is an integer.
                const value = Number((digit * 10 ** exp).toPrecision(12));
                if (integersOnly && (value < 1 || !Number.isInteger(value))) continue;
                if (value >= low && value < largest) {
                    const known = ladder.find((rung) => rung.value === value);
                    if (known) known.tier = Math.min(known.tier, tier); else ladder.push({ value, tier });
                }
            }
        });
    }
    const roundest = (options: { value: number; tier: number }[], target: number) =>
        options.reduce((a, b) => ((b.tier - a.tier || off(b.value, target) - off(a.value, target)) < 0 ? b : a));
    const out: number[] = [largest];
    for (let i = count - 2; i >= (smallest !== undefined ? 1 : 0); i--) {
        const t = (i + 1) / count;
        const target = low + (max - low) * t * t;
        const last = out[out.length - 1];
        const options = ladder.filter(({ value }) => value < last && separate(value, last)
            && (smallest === undefined || (value > smallest && separate(value, smallest))));
        if (!options.length) break;
        const nearTarget = options.filter(({ value }) => off(value, target) <= NEAR_TARGET);
        out.push(nearTarget.length ? roundest(nearTarget, target).value : options.reduce((a, b) => (off(b.value, target) < off(a.value, target) ? b : a)).value);
    }
    if (smallest !== undefined) out.push(smallest);
    out.reverse();
    // The smallest value keyed just off the data's least, where that least is itself round, is the
    // least: what the reader meets in the data (a crew that dwindles to one man keys 1, not 2).
    if (smallest === undefined && min > 0 && min < out[0] && out[0] / min <= LEAST_SNAP && isRound(min, integersOnly)) out[0] = min;
    // Values too close for two round ones to look different (4.5–4.9 from zero): the data's own
    // least and largest, which show how little the sizes differ, rather than a scale from zero.
    return out.length > 1 ? out : ends();
}

/** How much wider or narrower than the data's least or largest mark a key's end symbol may draw: about the same size. */
const VICINITY = 1.1;
/** How far above the data's least a key's smallest value may stand and still be moved onto it. */
const LEAST_SNAP = 3;

/** Whether a value is one of the round values a key lists: 1, 2, 2.5 or 5 of a power of ten. */
function isRound(value: number, integersOnly: boolean): boolean {
    if (integersOnly && !Number.isInteger(value)) return false;
    const exp = Math.floor(Math.log10(value));
    return ROUND_TIERS.flat().some((digit) => Number((digit * 10 ** exp).toPrecision(12)) === Number(value.toPrecision(12)));
}

const RAMP_CHANNELS = new Set<KeyChannel>(['color', 'fill', 'stroke']);
/** The room each labelled stop on a colour ramp takes, in px: a 200 px ramp lists about five. */
export const RAMP_STOP_SPACING = 40;

/** A colour ramp's span over the rows, with the field's format and the compaction a ruler on it takes. */
function rampKey(rows: any[], field: string, semantics: ChannelSemantics | undefined, compact: CompactRule | undefined): RampKey | undefined {
    let lo = Infinity;
    let hi = -Infinity;
    for (const row of rows ?? []) {
        const v = Number(row?.[field]);
        if (row?.[field] == null || !Number.isFinite(v)) continue;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
    }
    if (!(hi > lo)) return undefined;
    return {
        lo, hi,
        ...(semantics?.tickConstraint?.integersOnly === true ? { integersOnly: true } : {}),
        ...(semantics?.format ? { format: semantics.format } : {}),
        ...(compact ? { compact } : {}),
    };
}

/**
 * The stops a colour ramp labels, as a ruler over its span ticks it: a 1-2-5 step of a power of ten
 * at about one stop per {@link RAMP_STOP_SPACING} px of its length, inside the span, printed as a
 * size key's values are — compacted as the house's rulers are, else exact in the field's format.
 * Undefined where the span holds fewer than two.
 */
/** Next finer 1-2-5 step below `step` (`5 → 2`, `2 → 1`, `1 → 0.5`). */
function prevRulerStep(step: number): number {
    const power = 10 ** Math.floor(Math.log10(step));
    const unit = Math.round((step / power) * 10) / 10;
    if (unit > 2) return Number((2 * power).toPrecision(12));
    if (unit > 1) return Number(power.toPrecision(12));
    return Number((0.5 * power).toPrecision(12));
}

export function rampStops(ramp: RampKey, length: number): Pick<PlannedKey, 'samples' | 'sampleLabels' | 'sampleLabelsCompact'> | undefined {
    const count = Math.max(2, Math.round(length / RAMP_STOP_SPACING));
    let step = rulerStep(ramp.hi - ramp.lo, count);
    if (ramp.integersOnly) step = Math.max(1, step);
    if (!(step > 0)) return undefined;
    const collect = (s: number): number[] => {
        const out: number[] = [];
        for (let k = Math.ceil(ramp.lo / s - 1e-9); k * s <= ramp.hi + s * 1e-9; k++) out.push(Number((k * s).toPrecision(12)));
        return out;
    };
    let samples = collect(step);
    // When a short ramp picks a coarse step that lands only once inside [lo, hi] (e.g. 500M on
    // 1M–917M), step down one 1-2-5 rung so at least two round stops sit inside the span.
    for (let tries = 0; samples.length < 2 && tries < 3; tries++) {
        const finer = prevRulerStep(step);
        if (ramp.integersOnly && finer < 1) break;
        if (!(finer > 0) || finer >= step) break;
        step = finer;
        samples = collect(step);
    }
    if (samples.length < 2) return undefined;
    const printed = sampleLabels(samples, ramp.format, ramp.compact);
    return { samples, sampleLabels: printed.labels, ...(printed.compact ? { sampleLabelsCompact: true } : {}) };
}

/** The 1-2-5 step of a power of ten that cuts a span into about `count` intervals, as a ruler's ticks (d3's tickStep). */
function rulerStep(span: number, count: number): number {
    if (!(span > 0) || count < 1) return 0;
    const raw = span / count;
    const power = 10 ** Math.floor(Math.log10(raw));
    const error = raw / power;
    return Number(((error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.sqrt(2) ? 2 : 1) * power).toPrecision(12));
}

/** Each sampled value as its key prints it: compacted as the house's rulers are, else the field's format raised to the precision the samples need. */
export function sampleLabels(samples: number[], fmt: FormatSpec | undefined, rule: CompactRule | undefined): { labels: string[]; compact?: true } {
    const compacted = rule ? compactKeyLabels(samples, rule, fmt) : undefined;
    if (compacted) return { labels: compacted, compact: true };
    const exact = exactFormat(samples, fmt);
    return { labels: samples.map((value) => printFormatted(value, exact)) };
}

/**
 * A key's sampled values compacted under a ruler's rule (250M, 1B), as a ruler's ticks print, with
 * the field's prefix and suffix; undefined where the rule leaves them whole.
 */
export function compactKeyLabels(samples: number[], rule: CompactRule, fmt?: FormatSpec): string[] | undefined {
    const print = compactPrint(samples, { ...rule, decimals: undefined }, 'exact');
    if (!print) return undefined;
    return samples.map((value) => `${fmt?.prefix ?? ''}${formatCompact(value, print, formatNumber)}${fmt?.suffix ?? ''}`);
}

/** The ticks a key to a field's values lists where none are sampled: a scale's five or so, from zero for a size. */
function valueKeyTicks(rows: any[], field: string, fromZero: boolean): string[] | undefined {
    let min = Infinity;
    let max = -Infinity;
    for (const row of rows ?? []) {
        const value = Number(row?.[field]);
        if (!Number.isFinite(value)) continue;
        if (value < min) min = value;
        if (value > max) max = value;
    }
    if (!Number.isFinite(min)) return undefined;
    const ticks = niceTicks(fromZero ? Math.min(0, min) : min, fromZero ? Math.max(0, max) : max, 5);
    return ticks.length ? ticks.map((tick) => formatNumber(',')(tick)) : undefined;
}

/**
 * The labels a key naming categories lists: the fold's kept categories and its shared entry; else
 * the categories the overflow kept and its placeholder; else what the template lists; else a
 * colour's stated order; else each category in the order the rows first meet it.
 */
function keyEntries(key: PlannedKey, stated: string[] | undefined, inputs: LegendInputs): string[] | undefined {
    const discrete = key.fold || key.type === 'nominal' || key.type === 'ordinal' || stated;
    if (!discrete) return undefined;
    const label = (values: unknown[]) => [...new Set(values.filter((value) => value != null).map(String))];
    if (key.fold) return label([...key.fold.kept, key.fold.others]);
    const truncation = key.channel === 'color' ? inputs.layout.truncations.find((entry) => entry.channel === 'color') : undefined;
    if (truncation) return label([...truncation.keptValues, truncation.placeholder]);
    if (stated) return label(stated);
    const order = key.channel === 'color' ? inputs.orders.color : undefined;
    if (order?.by === 'values') return label(order.values);
    const column = key.field;
    return column ? label(inputs.rows.map((row) => row?.[column])) : undefined;
}

export interface LegendInputs {
    placement: LegendPlacementPlan;
    structure: ChartStructure;
    /** The theme's decisions; undefined where no theme is applied. */
    design?: DesignDecisions;
    /** How a key to values prints its numbers, as the rulers do, themed or not. */
    keyCompact?: DesignDecisions['legend']['compact'];
    channelSemantics: Record<string, ChannelSemantics>;
    orders: Partial<Record<string, CategoryOrder>>;
    rows: any[];
    layout: LayoutResult;
    plot: { width: number; height: number };
    /** The size the spec asks for, which a colour ramp's thickness follows; none is the default room. */
    canvas?: { width: number; height: number };
    /** The size the house lays its charts out at, the room a ramp keeps its full thickness in; Flint's default where unstated. */
    roomy?: { width: number; height: number };
    composite: boolean;
    /** The width the views of a chart of several views span, which its keys are planned along. */
    viewsWidth?: number;
    /** Whether a flat y title sits above the plot and no facet header holds that line. */
    flatYTitle: boolean;
    /** How far above the plot the flat y title's baseline sits, in px. */
    flatYTitleLift?: number;
    /** The title each axis prints, `null` where none: a key on an axis's field whose title is printed need not repeat it. */
    axisTitles?: Record<'x' | 'y', string | null | undefined>;
}

/**
 * The categories of a colour key folded so the house's inks name the largest: where the house
 * folds an overflow tail, has an overflow ink, runs short of inks for the series, and no series is
 * a connected run (a folded line would thread through two series). Categories rank by their summed
 * share of the chart's measure (the angle, a size, then the quantitative axis), ties keeping order.
 */
function foldedColour(inputs: LegendInputs, field: string, design: DesignDecisions): PlannedKey['fold'] {
    const { structure, channelSemantics, orders, rows } = inputs;
    // Colour that restates a position axis keys nothing (the axis names each mark): no tail to fold.
    if (!inputs.composite && namesAnAxis(structure, field)) return undefined;
    const s = design.series;
    if (s.mode === 'single' || s.mode === 'status' || ((s.mode === 'sequential' || s.mode === 'diverging') && s.range?.length)) return undefined;
    if (channelSemantics.color?.type === 'quantitative' || channelSemantics.color?.type === 'temporal') return undefined;
    const order = orders.color;
    const declared = order?.by === 'values' ? order.values.length : 0;
    const need = Math.max(design.bound.seriesCount || s.categorical.length || 1, declared);
    if (s.exhausted && need > s.categorical.length) return undefined;
    if (!s.overflowTail || !s.overflow || need <= s.categorical.length) return undefined;
    if (structure.marks.some((mark) => CONNECTED_MARKS.has(mark))) return undefined;
    const domain = order?.by === 'values' && order.values.length
        ? order.values.slice()
        : [...new Set(rows.map((row) => row?.[field]).filter((value) => value != null))];
    if (domain.length < 2) return undefined;
    const sizeKey = structure.keys?.find((key) => key.channel === 'size' && key.field && (key.type === 'quantitative' || key.type == null));
    const axisMeasure = (['y', 'x'] as const).map((channel) => structure[channel])
        .find((axis) => axis && !axis.derived && (axis.type === 'quantitative' || axis.type == null) && axis.fields.length);
    const measure = (structure.angle?.type === 'quantitative' ? structure.angle.fields[0] : undefined)
        ?? sizeKey?.field ?? axisMeasure?.fields[0];
    if (!measure) return undefined;
    const total = new Map<unknown, number>();
    for (const row of rows) {
        const key = row?.[field];
        if (key == null) continue;
        const value = Number(row?.[measure]);
        total.set(key, (total.get(key) ?? 0) + (Number.isFinite(value) ? Math.abs(value) : 0));
    }
    if (total.size === 0) return undefined;
    const ordered = domain
        .map((value, index) => ({ value, index, weight: total.get(value) ?? 0 }))
        .sort((a, b) => (b.weight - a.weight) || (a.index - b.index))
        .map((entry) => entry.value);
    const k = s.categorical.length;
    if (ordered.length <= k) return undefined;
    // A tail of one is still a named category: it takes the overflow ink under its own name, not
    // an "Others (1)" that hides what it is.
    const others = ordered.length - k === 1 ? String(ordered[k]) : `Others (${ordered.length - k})`;
    return { kept: ordered.slice(0, k), others, folded: ordered.slice(k) };
}

/** Whether a field is a category position axis's, so a colour key over it lists the names the axis prints. */
function namesAnAxis(structure: LegendInputs['structure'], field: string): boolean {
    if (structure.marks.includes('arc')) return false;
    return (['x', 'y'] as const).some((axis) => {
        const drawn = structure[axis];
        return Boolean(drawn && !drawn.derived && drawn.fields.includes(field) && drawn.type !== 'quantitative' && drawn.type !== 'temporal');
    });
}

/** A colour ramp's thickness in px: Vega's own on a canvas with the default room, and the least it slims to. */
const RAMP_THICKNESS = { full: 16, min: 8 } as const;

/**
 * How much of the room a chart is designed for (the house's own size, else Flint's 400 × 320) a canvas
 * has, on its tighter side: 1 at that size or more, or where the spec asks for none.
 */
export function canvasSqueeze(
    canvas: { width: number; height: number } | undefined,
    roomy: { width: number; height: number } = DEFAULT_BASE_SIZE,
): number {
    return canvas ? Math.min(1, canvas.width / roomy.width, canvas.height / roomy.height) : 1;
}

/**
 * The keys a chart draws. Without a theme every key the structure states is drawn as it is. A
 * theme that names series some other way (or not at all) drops the keys that name series and keeps
 * the keys to values, which nothing else explains; a theme that leaves series titles off drops
 * those titles, while a key to values keeps its title, a number naming nothing until it says what
 * it counts, and every key keeps its title where a chart draws several. A size key is sampled at three round values,
 * fewer where the house allows fewer; an opacity key only where the house says how many. A horizontal ramp the house does not size runs 45% of the
 * block, between 80 and 200 px, and a top key clears a flat y title by its line and 12 px. A colour
 * ramp keeps Vega's 16 px on a canvas with the house's room (else Flint's 400 × 320) or more, and on a
 * smaller one slims by the share of that room it has, to 8 px at the least.
 */
export function planLegend(inputs: LegendInputs): LegendPlan {
    const { placement, structure, design, rows, layout, plot, composite, flatYTitle } = inputs;
    const named = !design || (design.legend.show && placement.placement !== 'seriesEnd' && placement.placement !== 'inline');
    const drafted: PlannedKey[] = (structure.keys ?? []).map((key) => {
        // A size, a line width, an opacity or a colour ramp lists numbers, and a number names nothing until the key says what it counts.
        const sized = key.channel === 'size' || key.channel === 'strokeWidth';
        const valueKey = (sized || INK_CHANNELS.has(key.channel)) && key.type === 'quantitative';
        const governed = Boolean(design) && NAMING_CHANNELS.has(key.channel);
        // Without a theme a colour key over a category axis's own field is left out, as a house leaves it out.
        const restatesAxis = !design && !composite && key.channel === 'color' && Boolean(key.field) && !valueKey && namesAnAxis(structure, key.field!);
        const show = !restatesAxis && (!governed || named || valueKey);
        // A key the template makes itself — a waterfall's total, increase and decrease — is explained
        // by the chart it keys, so it is titled only where the house titles every key.
        const madeByChart = Boolean(key.derived) && design?.legend.titlePolicy !== 'always';
        // Nor need a key repeat the name an axis on the same field already prints.
        const printedOnAxis = Boolean(key.field) && design?.legend.titlePolicy !== 'always' && (['x', 'y'] as const).some((axis) =>
            structure[axis]?.fields.includes(key.field!) && typeof inputs.axisTitles?.[axis] === 'string' && design?.axes[axis]?.title.show !== false);
        const untitled = Boolean(design) && named && (!design!.legend.title || madeByChart || printedOnAxis) && governed && !valueKey;
        // A key to values is sampled wherever it is drawn, a house that names no series in a key included.
        const cap = !show || !key.field || key.type !== 'quantitative' ? undefined
            : sized ? Math.min(design?.legend.maxSwatches ?? Infinity, SIZE_KEY_SWATCHES)
                : key.channel === 'opacity' ? design?.legend.maxSwatches : undefined;
        const samples = cap
            ? roundSample(rows, key.field!, cap, inputs.channelSemantics[key.channel]?.tickConstraint?.integersOnly === true)
            : undefined;
        const printed = samples ? sampleLabels(samples, inputs.channelSemantics[key.channel]?.format,
            key.channel === 'size' || key.channel === 'opacity' ? inputs.keyCompact?.[key.channel] : undefined) : undefined;
        const fold = design && key.channel === 'color' && key.field && !key.via ? foldedColour(inputs, key.field, design) : undefined;
        const ramp = show && key.field && key.type === 'quantitative' && RAMP_CHANNELS.has(key.channel)
            ? rampKey(rows, key.field, inputs.channelSemantics[key.channel] ?? inputs.channelSemantics.color, inputs.keyCompact?.color)
            : undefined;
        const planned: PlannedKey = {
            channel: key.channel,
            ...(key.field ? { field: key.field } : {}),
            ...(key.via ? { via: key.via } : {}),
            ...(key.type ? { type: key.type } : {}),
            valueKey, show, untitled,
            ...(samples && printed ? { samples, sampleLabels: printed.labels, ...(printed.compact ? { sampleLabelsCompact: true } : {}) } : {}),
            ...(fold ? { fold } : {}),
            ...(ramp ? { ramp } : {}),
        };
        const entries = show ? keyEntries(planned, key.entries, inputs) : undefined;
        return entries ? { ...planned, entries } : planned;
    });
    // Several keys each say what they key: untitled, one key's names run on into the next's. Keys on
    // one field merge into one key, so they count once.
    const several = new Set(drafted.filter((key) => key.show).map((key) => key.field ?? key.channel)).size > 1;
    const keys = several ? drafted.map((key) => (key.untitled ? { ...key, untitled: false } : key)) : drafted;
    const valueKeys = keys.filter((key) => key.show && key.valueKey && NAMING_CHANNELS.has(key.channel)).length;
    const untitled = Boolean(design) && named && !design!.legend.title && valueKeys === 0 && !several;
    let gradient: LegendPlan['gradient'];
    if (design && named && !design.legend.gradientLength && (placement.direction ?? 'horizontal') === 'horizontal' && (!composite || inputs.viewsWidth)) {
        const field = structure.x?.derived ? undefined : structure.x?.fields[0];
        const bands = layout.xNominalCount > 0 && field ? new Set(rows.map((row) => row?.[field]).filter((v) => v != null)).size : 0;
        const block = Math.round((inputs.viewsWidth ?? (bands ? layout.xStep * bands : plot.width)) * 1.07);
        if (block) gradient = { length: Math.round(Math.min(200, Math.max(80, block * 0.45))), block };
    }
    // A ramp keeps Vega's 16 px on a canvas with Flint's default room; on a smaller one it slims as the
    // canvas does, so a squeezed chart's key does not outweigh its marks. The canvas, unlike the plot,
    // holds still while the plan lays the chart out again around its keys.
    const ramped = Boolean(design) && keys.some((key) => key.show && key.valueKey && INK_CHANNELS.has(key.channel) && !key.entries);
    const squeeze = canvasSqueeze(inputs.canvas, inputs.roomy);
    const rampThickness = ramped && squeeze < 1
        ? Math.round(Math.max(RAMP_THICKNESS.min, RAMP_THICKNESS.full * squeeze))
        : undefined;
    // Names drawn at the ends of lines take the right margin, so the other keys move below the plot.
    const secondaryEdge = design && design.legend.show && (placement.placement === 'seriesEnd' || placement.placement === 'inline')
        && !structure.marks.includes('text') && structure.marks.some((mark) => mark === 'line' || mark === 'trail')
        && Boolean(structure.series?.field ?? design.bound.seriesField)
        && Boolean(structure.x && !structure.x.derived && structure.y && !structure.y.derived) ? 'bottom' as const : undefined;
    // The key's last row stands clear of the title's top: the title's lift above the plot, its own
    // line and a gap, past the key's usual 18 px offset.
    const titleSize = design?.axes.y?.title.fontSize ?? 11;
    const titleClearance = design && named && placement.orient === 'top' && flatYTitle
        ? Math.max(titleSize + 12, (inputs.flatYTitleLift ?? 0) + titleSize + 6 - 18) : undefined;
    return {
        ...placement,
        keys,
        untitled,
        ...(gradient ? { gradient } : {}),
        ...(rampThickness !== undefined && rampThickness < RAMP_THICKNESS.full ? { rampThickness } : {}),
        ...(titleClearance !== undefined ? { titleClearance } : {}),
        ...(secondaryEdge ? { secondaryEdge } : {}),
    };
}

export interface KeyLayoutInputs {
    rows: any[];
    /** The edge and title seat an author pins a channel's key to. */
    authored: Partial<Record<string, { orient?: string; titleOrient?: string }>>;
    design?: DesignDecisions;
    structure: ChartStructure;
    layout: LayoutResult;
    /** The title each key's channel prints, from its encoding. */
    /** Each channel's key title; `null` where the author asked for none. */
    titles: Partial<Record<string, string | null>>;
    /** The areas a size channel spans, in px². */
    sizes?: { range: [number, number] };
    /** Whether a theme is applied. */
    themed: boolean;
    /** The placements the theme ranks, best first; unset where it ranks none. */
    placements?: string[];
}

const INK_CHANNELS = new Set<KeyChannel>(['color', 'fill', 'stroke', 'opacity']);
const SIDES = new Set(['left', 'right', 'top', 'bottom']);
const SECONDARY_CHANNELS = new Set<KeyChannel>(['strokeDash', 'shape', 'size', 'opacity']);

/**
 * Whether a theme marks where each line lands with a dot beside a colour key: the dot would swell
 * every swatch, so the key's symbols are set to the label's size instead.
 */
function emphasisDots(design: DesignDecisions, structure: ChartStructure): boolean {
    if (!design.pointEmphasis || !design.legend.show || !structure.series?.field) return false;
    if (!structure.marks.some((mark) => mark === 'line' || mark === 'trail')) return false;
    if (design.marks.point?.show === true || structure.marks.includes('point')) return false;
    return Boolean(structure.x && !structure.x.derived && structure.y && !structure.y.derived);
}

/**
 * What each drawn key needs laid out: its labels or entry count, its title, how it is set, and the
 * edge it prefers. A theme sets keys in its label face and size, titles in its key-title role, and seats them on its
 * edge; without one, keys take the layout's legend sizes on the right. Keys over a plot's corner
 * keep 4 px of padding; a ramp is a key to values on an ink channel the theme does not step.
 */
export function keysToLayout(plan: LegendPlan, inputs: KeyLayoutInputs): Array<KeyToLayout | undefined> {
    const { design, structure, layout, titles, sizes, themed } = inputs;
    const l = design?.legend;
    const named = !design || (design.legend.show && plan.placement !== 'seriesEnd' && plan.placement !== 'inline');
    // The theme sets its keys where it draws them, or keeps a key to values while naming series otherwise.
    const styled = themed && Boolean(l) && (named || plan.keys.some((key) => key.show && key.valueKey));
    const orient = !styled ? 'right' : named ? (plan.orient ?? 'right') : (!plan.orient || plan.orient === 'none' ? 'right' : plan.orient);
    const labelFontSize = styled ? l!.label.fontSize ?? 10 : layout.legendFontSize;
    const titleFontSize = styled ? l!.titleText?.fontSize ?? l!.label.fontSize ?? 10 : layout.titleFontSize;
    const font = styled ? l!.label.font ?? 'sans-serif' : 'sans-serif';
    const titleFont = styled ? l!.titleText?.font ?? font : font;
    const symbolSize = themed && design?.legend.swatchSize ? design.legend.swatchSize ** 2
        : themed && design && emphasisDots(design, structure) ? ((l!.label.fontSize ?? 10) * 0.8) ** 2 : undefined;
    const corner = themed && named && ['top-right', 'top-left', 'bottom-left', 'bottom-right'].includes(orient);
    const stated = new Map((structure.keys ?? []).map((key) => [key.channel, key.title]));
    return plan.keys.map((key) => {
        if (!key.show) return undefined;
        const discrete = Boolean(key.entries);
        const series = design?.series;
        const stepped = key.channel === 'color' && key.type === 'quantitative' && Boolean(series?.quantize)
            && (series!.mode === 'sequential' || series!.mode === 'diverging') && Boolean(series!.range?.length);
        const gradient = !discrete && INK_CHANNELS.has(key.channel) && !stepped;
        const statedTitle = stated.get(key.channel);
        const title = plan.untitled || key.untitled ? null
            : statedTitle !== undefined ? statedTitle
                : titles[key.channel] !== undefined ? titles[key.channel] as string | null : key.via ?? key.field ?? null;
        const style: KeyStyle = {
            labelFont: font, labelFontSize,
            // Measured in the weight, slope and case the key is drawn in.
            labelFontWeight: (styled && l!.label.fontWeight) || 'normal', labelFontStyle: (styled && l!.label.fontStyle) || 'normal',
            ...(styled && l!.label.textCase ? { labelCase: l!.label.textCase } : {}),
            titleFont, titleFontSize,
            titleFontWeight: (styled && l!.titleText?.fontWeight) || 'bold', titleFontStyle: (styled && l!.titleText?.fontStyle) || 'normal',
            ...(symbolSize !== undefined ? { symbolSize } : {}),
            padding: corner ? 4 : 0,
            ...(plan.gradient ? { gradientLength: plan.gradient.length } : l?.gradientLength ? { gradientLength: l.gradientLength } : {}),
            ...(plan.rampThickness !== undefined ? { gradientThickness: plan.rampThickness } : {}),
        };
        // A key to values with none sampled draws its scale's ticks, about five, as the backend does:
        // those are what it lists, not the rows' values.
        const drawnTicks = !gradient && !key.samples && !key.entries && key.field && key.type === 'quantitative'
            ? valueKeyTicks(inputs.rows, key.field, key.channel === 'size') : undefined;
        const relocated = plan.secondaryEdge && SECONDARY_CHANNELS.has(key.channel);
        const pinned = inputs.authored[key.channel];
        const edge = pinned?.orient ?? (relocated ? plan.secondaryEdge! : orient);
        const ranked = styled ? inputs.placements?.filter((placement) => SIDES.has(placement)) : undefined;
        return {
            gradient,
            ...(stepped && !discrete ? { bar: true } : {}),
            ...(key.entries ? { labels: key.entries } : {}),
            ...(!key.entries && (key.samples || key.field)
                ? { valueLabels: key.sampleLabels ?? key.samples?.map(String) ?? drawnTicks ?? [...new Set(inputs.rows.map((row) => String(row?.[key.field!])))] } : {}),
            count: key.samples?.length ?? key.entries?.length ?? drawnTicks?.length ?? 5,
            title,
            style,
            ...(key.channel === 'size' ? { largestSymbol: design?.marks.sizeRange?.[1] ?? sizes?.range[1] ?? 400 } : {}),
            orient: edge,
            ...(ranked?.length ? { edges: ranked } : {}),
            fixed: pinned?.orient !== undefined || !SIDES.has(edge),
            fixedTitle: pinned?.titleOrient !== undefined,
            ...(pinned?.titleOrient !== undefined ? { titleOrient: pinned.titleOrient } : {}),
            ...(styled && named && plan.direction ? { direction: plan.direction } : {}),
        };
    });
}

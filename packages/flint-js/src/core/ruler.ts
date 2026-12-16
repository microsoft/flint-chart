import { NO_DENSER } from './tick-spacing';
const E10 = Math.sqrt(50);
const E5 = Math.sqrt(10);
const E2 = Math.SQRT2;

/** The tick step about `count` intervals over [start, stop] take: positive, or the negated reciprocal below 1. */
function tickIncrement(start: number, stop: number, count: number): number {
    const step = (stop - start) / Math.max(0, count);
    const power = Math.floor(Math.log10(step));
    const error = step / 10 ** power;
    const factor = error >= E10 ? 10 : error >= E5 ? 5 : error >= E2 ? 2 : 1;
    return power >= 0 ? factor * 10 ** power : -(10 ** -power) / factor;
}

/** A domain widened to whole steps of about `count` intervals, as a linear scale's `nice` does. */
export function niceDomain(start: number, stop: number, count: number): [number, number] {
    let lo = start;
    let hi = stop;
    let previous: number | undefined;
    for (let index = 0; index < 10; index += 1) {
        const step = tickIncrement(lo, hi, count);
        if (step === previous || step === 0 || !Number.isFinite(step)) break;
        if (step > 0) {
            lo = Math.floor(lo / step) * step;
            hi = Math.ceil(hi / step) * step;
        } else {
            lo = Math.ceil(lo * step) / step;
            hi = Math.floor(hi * step) / step;
        }
        previous = step;
    }
    return [lo, hi];
}

/** The multiples of a 1, 2 or 5 step within [start, stop], about `count` of them, as a linear scale ticks. */
export function niceTicks(start: number, stop: number, count: number): number[] {
    if (!(count > 0)) return [];
    if (start === stop) return [start];
    const step = tickIncrement(start, stop, count);
    if (!Number.isFinite(step) || step === 0) return [];
    return multiples(start, stop, step);
}

/** The multiples of `step` within [start, stop]; a negative step is the negated reciprocal of a step below 1. */
function multiples(start: number, stop: number, step: number): number[] {
    const out: number[] = [];
    if (step < 0) {
        const inc = -step;
        let i1 = Math.round(start * inc);
        let i2 = Math.round(stop * inc);
        if (i1 / inc < start) i1 += 1;
        if (i2 / inc > stop) i2 -= 1;
        for (let i = i1; i <= i2; i += 1) out.push(i / inc);
    } else {
        let i1 = Math.round(start / step);
        let i2 = Math.round(stop / step);
        if (i1 * step < start) i1 += 1;
        if (i2 * step > stop) i2 -= 1;
        for (let i = i1; i <= i2; i += 1) out.push(i * step);
    }
    return out;
}

/** The ruler Flint draws on a measure axis. */
export interface AxisRuler {
    domain: [number, number];
    values: number[];
    /**
     * The scale's domain, where an open end runs a sliver past its last guide so the outermost
     * gridline does not read as a frame (a scatter's top and right); `domain` otherwise.
     */
    scale?: [number, number];
}

/**
 * A ruler whose open end runs `px` past its last guide, on an axis `length` px long. The other end
 * stays on its guide: zero or a bound where the domain is closed, else the low end the spine sits on.
 */
export function openRulerEnd(ruler: AxisRuler, end: 'min' | 'max', px: number, length: number): AxisRuler {
    if (!(px > 0) || length <= px * 4) return ruler;
    const [lo, hi] = ruler.domain;
    const share = px / length;
    const scale: [number, number] = end === 'max'
        ? [lo, +((hi - share * lo) / (1 - share)).toPrecision(12)]
        : [+((lo - share * hi) / (1 - share)).toPrecision(12), hi];
    return { ...ruler, scale };
}

export interface RulerInputs {
    /** The values the axis must show, before rounding. */
    extent: [number, number];
    /** Ends that stay where they are: semantic bounds, a stack's clean top, a template that turns rounding off. */
    fixed: { min: boolean; max: boolean };
    /** Whether the theme rules a grid, so the plot edge falls on a grid line. */
    grid: boolean;
    /** The tick count the theme asks for along this axis. */
    tickCount: number;
}

/**
 * The ruler a themed measure axis draws, as Vega-Lite draws it today: a gridded axis rounds its
 * free ends to the theme's tick count so the plot edge falls on a grid line, an ungridded one to
 * about ten intervals; ticks are the round steps of about the theme's count inside the domain.
 */
export function countRuler(inputs: RulerInputs): AxisRuler | undefined {
    const { extent, fixed, grid, tickCount } = inputs;
    const [lo, hi] = extent;
    if (!(hi > lo)) return undefined;
    const [niceLo, niceHi] = niceDomain(lo, hi, grid ? tickCount : 10);
    const domain: [number, number] = [fixed.min ? lo : niceLo, fixed.max ? hi : niceHi];
    return { domain, values: niceTicks(domain[0], domain[1], tickCount) };
}

export interface SpacingRulerInputs {
    extent: [number, number];
    /** Ends that stay where they are. */
    fixed: { min: boolean; max: boolean };
    /** Whether a grid is drawn, so a step that lands a guide on each fixed end is preferred. */
    grid: boolean;
    /** The axis's drawn length, in px. */
    length: number;
    /** The px between labels the theme graduates at, on this axis. */
    spacing: number;
    /** The fewest px a set of tick values can stand apart without their labels touching. */
    minSpacing: (values: number[]) => number;
    /** The smallest step the axis can name: a whole unit for counts, or what the format prints. */
    minStep: number;
    /** Data units past each end where ticks still fall inside the drawn scale, as a dot's padding opens it. */
    overhang?: number;
    /**
     * Where a scale of points both of whose ends are set starts (a 1–5 rating's 1): a step that divides
     * its span counts from there, so both ends are named (1 · 3 · 5, not 2 · 4). Never on a scale that
     * crosses zero, which keeps its zero guide. Unset, steps count from zero.
     */
    origin?: number;
    /**
     * Whether the axis is a scale of points (a 1–5 rating's whole points), each a value a reader may
     * look up: it names as many as the house's density band holds, its guides no closer than
     * `leastSpacing`, rather than the step nearest the spacing.
     */
    points?: boolean;
    /** The fewest px between guides the house's density allows (`TickSpacing.min`). */
    leastSpacing?: number;
    /**
     * The px drawn past the data at each end before its room counts: a dot's radius, so the outermost
     * dot shows whole, or a value label moved past a bar too short to hold it.
     */
    clearance?: { min: number; max: number };
    /** How many guides the house allows: the step nearest its spacing inside the range, else the spacing alone. */
    guides?: { min?: number; max?: number };
    /** The round steps the house counts in. */
    steps?: '1-2-5' | '1-2-2.5-5';
    /** Where free ends fall: on the first guide at or past the data, or at the data itself, unlabelled. */
    ends?: 'guide' | 'data';
    /** Whether few guides over a plot left much empty may give way to a finer step, or a short end. */
    restep?: 'auto' | 'never';
    /**
     * The most intervals a finer step may draw: the top of the house's density band, so a sparse axis
     * never reads as a normal one. Unset, one and a half times what the spacing draws on the axis, five at least.
     */
    maxIntervals?: number;
}

/**
 * The most of the plot the theme's step may leave empty past the data, on an axis of at most
 * FEW_INTERVALS intervals, before a finer step, more guides, is tried (ONS: extend to the next
 * gridline, unless that "would significantly reduce the size of the data points").
 */
const MOST_EMPTY = 1 / 5;
/** An axis with more intervals than this loses little to one more step: its step stands. */
const FEW_INTERVALS = 5;
/** The least share of that empty plot a finer step must give back to be taken. */
const CUT = 1 / 3;
/** The most more of the plot a sparser step may leave empty than the nearest step, to be taken for its spacing. */
const MORE_EMPTY = 1 / 10;
/** The most a datum may pass the guide inside it, as a share of the step, for its end to stop short of the next. */
const STUB_REACH = 1 / 3;


/** The steps of the given factors of a power of ten, from below `smallest` up past `largest`. */
function roundSteps(smallest: number, largest: number, factors: number[]): number[] {
    const out: number[] = [];
    for (let power = Math.floor(Math.log10(smallest)) - 1; power <= Math.ceil(Math.log10(largest)) + 1; power += 1) {
        for (const factor of factors) out.push(+(power >= 0 ? factor * 10 ** power : factor / 10 ** -power).toPrecision(12));
    }
    return out;
}

/**
 * The ruler of a measure axis. Guides take the 1, 2 or 5 step nearest, in ratio, to the step that
 * puts the theme's spacing between them on the drawn axis; where that stands them closer than four
 * fifths of it, the nearest sparser step, unless its ends leave a tenth more of the plot empty; with three guides where labels fit,
 * otherwise two, no closer than labels can stand, and no finer than the axis can name. Each free end
 * is the first guide at or past the data, clear of what is drawn beyond it (a dot's radius, a value
 * label moved past a bar too short to hold it); data may reach a guide, never pass it.
 *
 * Where that step draws few guides (five intervals or fewer) and leaves more than a fifth of the plot
 * empty past the data, a finer 1, 2 or 5 step, more guides, is taken instead: of those whose guides
 * stand no closer than half the theme's spacing (on an axis shorter than twice it, a quarter of the
 * axis: a small panel still takes four intervals, where labels stand apart), and no more of them than
 * the top of the house's density band (`maxIntervals`: sparse 5, normal 9), counting in 2.5s too where
 * they print whole, the one leaving least empty, where it gives back at least a third of the empty
 * plot. Failing that, where the data passes the guide inside a free end by a third of a step or less,
 * the end stops short on a finer round value past it, a labelled guide a label's room on (−50 · 0 ·
 * 100 · 200 · 250 for data at −6 to 210): the step inside stands, so the density does. An end that
 * holds something drawn past the data keeps its full step. Room never carries an end across zero. A fixed end stays where it is, and where a grid is drawn a step that lands a guide on it is
 * preferred.
 *
 * A house may bound the count of guides, count in 2.5s too (only where a 2.5 step prints whole: 25,
 * 250, 25K, never 0.25M), end the axis at the data itself, unlabelled, or keep its step however
 * empty the plot.
 *
 * A scale of points set at both ends (a 1–5 rating) names the most of its points the density's band
 * holds, no closer than the house's least gap, and its step counts from the scale's start where it
 * divides the span (1 · 3 · 5, not 2 · 4), unless the scale crosses zero.
 */
export function spacingRuler(inputs: SpacingRulerInputs): AxisRuler | undefined {
    const { extent, fixed, grid, length, spacing, minSpacing, minStep, overhang = 0, clearance = { min: 0, max: 0 } } = inputs;
    const { guides, ends = 'guide', restep = 'auto' } = inputs;
    const [lo, hi] = extent;
    if (!(hi > lo) || !(length > 0)) return undefined;
    const onStep = (value: number, step: number) => Math.abs(value / step - Math.round(value / step)) < 1e-9;
    const desired = ((hi - lo) * spacing) / length;
    const off = (size: number) => Math.abs(Math.log(size / desired));
    // A 2.5 step only where it prints whole: 25 or 250 of the thousands its labels count in, 25 points of
    // a share, and a multiple of what the axis can name.
    const top = Math.max(Math.abs(lo), Math.abs(hi));
    const unit = top >= 1 ? 1000 ** Math.floor(Math.log10(top) / 3 + 1e-9) : 0.01;
    const whole = (size: number) => onStep(size / 10 ** Math.floor(Math.log10(size) + 1e-9), 1)
        || (size / unit >= 25 - 1e-9 && (!(minStep > 0) || onStep(size, minStep)));
    const rounds = roundSteps((hi - lo) / 100, hi - lo, inputs.steps === '1-2-2.5-5' ? [1, 2, 2.5, 5] : [1, 2, 5]);
    // No step wider than the first round one that spans the data: an axis too short for its spacing
    // draws one interval over the data (0–20K for 19.4K), not one that dwarfs it (0–100K).
    const widest = rounds.find((size) => size >= hi - lo - 1e-9) ?? Infinity;
    const steps = rounds.filter((size) => size >= minStep - 1e-12 && size <= widest + 1e-9 && whole(size));
    // A finer step, or a short end, may count in 2.5s wherever they print whole, whatever the house counts in.
    const finerSteps = roundSteps((hi - lo) / 100, hi - lo, [1, 2, 2.5, 5])
        .filter((size) => size >= minStep - 1e-12 && size <= widest + 1e-9 && whole(size));
    const most = inputs.maxIntervals ?? Math.max(FEW_INTERVALS, Math.round((1.5 * length) / spacing));
    // The theme's steps, nearest its spacing first.
    const sizes = [...steps].sort((a, b) => off(a) - off(b));
    // A step counts from zero, or from a set scale's start where it divides the span from there.
    const fromOrigin = (size: number) => inputs.origin !== undefined && fixed.min && fixed.max && (lo >= 0 || hi <= 0)
        && Math.abs(inputs.origin - lo) < 1e-9 && !onStep(lo, size) && onStep(hi - lo, size);
    const startOf = (size: number) => (fromOrigin(size) ? lo : 0);
    const lands = (size: number) => fromOrigin(size) || ((!fixed.min || onStep(lo, size)) && (!fixed.max || onStep(hi, size)));
    // The first guide at or past `value` clear of what is drawn past it, measured against the span to
    // `other`; room never carries an end across zero into values of the other sign the data does not have.
    // At `data` ends, the data itself, out past what is drawn beyond it:
    // (edge − value) / (edge − other) = clear / length.
    const end = (value: number, other: number, up: boolean, size: number): number => {
        const clear = up ? clearance.max : clearance.min;
        const dir = up ? 1 : -1;
        const limit = (edge: number) => (up ? (value <= 0 ? Math.min(edge, 0) : edge) : (value >= 0 ? Math.max(edge, 0) : edge));
        if (ends === 'data') {
            const share = Math.min(clear / length, 0.5);
            return limit(+((value - share * other) / (1 - share)).toPrecision(12));
        }
        const from = (up ? Math.ceil(value / size - 1e-9) : Math.floor(value / size + 1e-9)) * size;
        for (let whole = 0; whole <= 8; whole += 1) {
            const raw = +(from + dir * whole * size).toPrecision(12);
            const edge = limit(raw);
            if (edge !== raw || (Math.abs(edge - value) * length) / Math.abs(edge - other) >= clear - 1e-9) return edge;
        }
        return limit(+(from + dir * 8 * size).toPrecision(12));
    };
    // The ruler a step draws, where it has the ticks asked for and its labels stand apart. Each end is
    // measured against the other as the data leaves it, then as the first pass placed it.
    const ruler = (size: number, minTicks: number, maxTicks = Infinity) => {
        const first = [fixed.min ? lo : end(lo, hi, false, size), fixed.max ? hi : end(hi, lo, true, size)];
        const domain: [number, number] = [fixed.min ? lo : end(lo, first[1], false, size), fixed.max ? hi : end(hi, first[0], true, size)];
        const start = startOf(size);
        const values = multiples(domain[0] - overhang - start, domain[1] + overhang - start, size >= 1 ? size : -1 / size)
            .map((value) => +(value + start).toPrecision(12));
        if (values.length < minTicks || values.length > maxTicks) return undefined;
        const span = domain[1] - domain[0];
        const gap = (length * size) / span;
        if (gap < minSpacing(values)) return undefined;
        return { domain, values, gap, intervals: span / size, empty: 1 - (hi - lo) / span };
    };
    // The step nearest the spacing; where its guides stand denser than the house asked, the nearest that
    // stands them far enough apart, unless its ends leave much more of the plot empty.
    const themed = (minTicks: number, maxTicks: number) => {
        let nearest: { size: number; found: NonNullable<ReturnType<typeof ruler>> } | undefined;
        for (const size of grid ? [...sizes.filter(lands), ...sizes.filter((size) => !lands(size))] : sizes) {
            const found = ruler(size, minTicks, maxTicks);
            if (!found) continue;
            const apart = found.gap >= spacing * NO_DENSER - 1e-9;
            if (!nearest) {
                if (apart) return { size, found };
                nearest = { size, found };
                continue;
            }
            if (apart && found.empty <= nearest.found.empty + MORE_EMPTY + 1e-9) return { size, found };
        }
        return nearest;
    };
    // A short end: where the data passes the guide inside a free end by a third of a step or less, the end
    // stops on the nearest finer round value past it, a labelled guide, at least a label's room past that
    // guide, if it gives back a third of the room the full step leaves there. The step inside stands.
    const stubbed = (size: number, found: NonNullable<ReturnType<typeof ruler>>, maxTicks: number): AxisRuler | undefined => {
        const [from, to] = found.domain;
        const options = (up: boolean): number[] => {
            // An end that holds something drawn past the data (a label moved past a short bar, a dot) is not
            // empty room: it keeps its full step.
            const free = up ? !fixed.max && !(clearance.max > 0) : !fixed.min && !(clearance.min > 0);
            const value = up ? hi : lo;
            const edge = up ? to : from;
            const inner = up ? Math.floor(value / size + 1e-9) * size : Math.ceil(value / size - 1e-9) * size;
            const reach = Math.abs(value - inner) / size;
            if (!free || reach <= 1e-9 || reach > STUB_REACH + 1e-9) return [edge];
            const out = [edge];
            for (const fine of finerSteps.filter((fine) => fine < size - 1e-12 && onStep(size, fine))) {
                const stop = end(value, up ? from : to, up, fine);
                const gives = Math.abs(edge - stop) >= CUT * Math.abs(edge - value) - 1e-9;
                if ((up ? stop < edge - 1e-9 : stop > edge + 1e-9) && gives && !out.includes(stop)) out.push(stop);
            }
            return out;
        };
        let best: AxisRuler & { span: number } | undefined;
        for (const top of options(true)) {
            for (const bottom of options(false)) {
                if (top === to && bottom === from) continue;
                const span = top - bottom;
                const inside = multiples(bottom - overhang, top + overhang, size >= 1 ? size : -1 / size).map((value) => +value.toPrecision(12));
                const values = [...new Set([bottom, ...inside, top])].sort((a, b) => a - b);
                if (values.length > maxTicks) continue;
                let shortest = Infinity;
                for (let index = 0; index + 1 < values.length; index += 1) shortest = Math.min(shortest, values[index + 1] - values[index]);
                if ((length * shortest) / span < minSpacing(values) - 1e-6) continue;
                if (!best || span < best.span - 1e-9) best = { domain: [bottom, top], values, span };
            }
        }
        return best && { domain: best.domain, values: best.values };
    };
    // The house's count of guides first, three where labels fit before two; a count the axis cannot
    // hold gives way to the spacing alone.
    const spaced = (): AxisRuler | undefined => {
        const counts: [number, number][] = [[3, Infinity], [2, Infinity]];
        if (guides) counts.unshift([Math.max(2, guides.min ?? 3), guides.max ?? Infinity], [2, guides.max ?? Infinity]);
        for (const [minTicks, maxTicks] of counts) {
            const base = themed(minTicks, maxTicks);
            if (!base) continue;
            const { found } = base;
            // Few guides and much of the plot empty: a finer step, more guides, where they still stand well apart
            // and no more of them than the house's density allows; else a short end where the data barely passes a guide.
            if (restep === 'auto' && found.intervals <= FEW_INTERVALS + 1e-9 && found.empty > MOST_EMPTY + 1e-9) {
                let best: typeof found | undefined;
                for (const size of finerSteps.filter((size) => size < base.size - 1e-12 && (!grid || lands(size))).reverse()) {
                    const finer = ruler(size, minTicks, maxTicks);
                    if (!finer) continue;
                    if (finer.gap < Math.min(spacing / 2, length / 4) || finer.intervals > most + 1e-9) break;
                    if (!best || finer.empty < best.empty - 1e-9) best = finer;
                }
                if (best && best.empty <= found.empty * (1 - CUT) + 1e-9) return { domain: best.domain, values: best.values };
                const short = ends === 'guide' ? stubbed(base.size, found, maxTicks) : undefined;
                if (short) return short;
            }
            return { domain: found.domain, values: found.values };
        }
        return undefined;
    };
    const standard = spaced();
    // A scale of points, set at both ends, names the most of its points the density band holds: the
    // finest whole step whose guides land on both ends, stand the house's least spacing apart and
    // draw no more intervals than the band's top (1 · 2 · 3 · 4 · 5 on a sparse axis with room).
    // It only ever names more of them than the spacing would.
    if (inputs.points && fixed.min && fixed.max) {
        const least = inputs.leastSpacing ?? spacing * NO_DENSER;
        for (const size of steps.filter(lands).sort((a, b) => a - b)) {
            const found = ruler(size, 2, guides?.max ?? Infinity);
            if (!found || found.intervals > most + 1e-9 || found.gap < least - 1e-9) continue;
            if (!standard || found.values.length > standard.values.length) return { domain: found.domain, values: found.values };
            break;
        }
    }
    return standard;
}

/**
 * Number compaction: 1,250,000 → 1.25M. The theme says whether, how and where (its
 * `annotation.numberFormat.compact`); the field says whether it may be — by its semantic type
 * (an amount or a count, never a share, a rank, a year or an id) and by its unit (a value already
 * counted in millions is not compacted again).
 */
import { getRegistryEntry, isRegistered } from './type-registry';
import { trailingParenthetical } from './trailing-parenthetical';

/** How each power of a thousand is written. */
export type CompactStyle = 'short' | 'upper' | 'lower' | 'editorial' | 'si';

/** The suffixes for thousands, millions, billions and trillions. */
export const COMPACT_SUFFIXES: Record<CompactStyle, readonly [string, string, string, string]> = {
    // d3's own, with billions written B rather than SI's G.
    short: ['k', 'M', 'B', 'T'],
    // BI tools: Power BI, Tableau, Excel.
    upper: ['K', 'M', 'B', 'T'],
    // Lower-case throughout (Visa, Government of Canada).
    lower: ['k', 'm', 'b', 't'],
    // The Economist, the FT.
    editorial: ['k', 'm', 'bn', 'tn'],
    si: ['k', 'M', 'G', 'T'],
};

/** Where compaction applies. */
export type CompactTarget = 'axis' | 'labels';

/** A theme's compaction, resolved. */
export interface CompactRule {
    suffixes: readonly [string, string, string, string];
    /**
     * `value` (the default): each number in its own unit (`500M`, `1B`). `scale`: one unit for the
     * whole set, from a label set's largest value or a ruler's step (`500M`, `1,000M`), never a
     * fraction of a unit (`0.5B`).
     */
    per: 'scale' | 'value';
    /** How value labels compact, where it differs from the ruler: unstated, each label its own unit. */
    labelPer?: 'scale' | 'value';
    /** The least largest value from which a set is compacted; once it is, every value from a thousand is. */
    threshold: number;
    on: CompactTarget[];
    /** The semantic types (or their families) it applies to. */
    types: readonly string[];
    /** Fixed decimals for value labels, from the house's stated precision. */
    decimals?: number;
    /** Leave a set alone where three significant figures would print two values the same (d3's suffix rule). */
    distinct?: boolean;
    /** What a stored value counts: a field in millions (`unit: 'm'`) prints `value × 1e6`, so 1,429 reads 1.4B. */
    multiplier?: number;
}

/** The semantic types compacted unless the theme names its own. */
export const DEFAULT_COMPACT_TYPES = ['Amount', 'Price', 'Profit', 'Count', 'Number', 'Quantity'];

/**
 * Whether a field counted in thousands or millions (`unit: 'm'`) prints at its real size (1,429 →
 * 1.4B): under a house that compacts at all. Without a house, or where it never compacts, the numbers
 * stay as stored and carry their unit (1,429, titled "millions", or `1,429m` on the ticks).
 */
export function printsScaleAtRealSize(theme: { annotation?: { numberFormat?: { compact?: { show?: string } } } } | undefined | null): boolean {
    return Boolean(theme) && theme!.annotation?.numberFormat?.compact?.show !== 'never';
}

/** Units that already state a scale: a value in them is not compacted again. */
const SCALED_UNITS = /^(k|K|m|M|mn|mm|bn|b|B|tn|t|thousands?|millions?|billions?|trillions?|'?000s?|thousand\b.*|million\b.*|billion\b.*)$/;
/** The scale a field name states in its closing parentheses: `Population (m)`, `Debt ($bn)`, `Sales (000s)`. */
const SCALED_NAME_UNIT = /^\$?(k|K|m|M|mn|bn|tn|thousands?|millions?|billions?|trillions?|'?000s?)$/;

/** Whether a field name ends by stating its scale in parentheses, as its last word there. */
function namesScale(name: string): boolean {
    const parenthetical = trailingParenthetical(name);
    if (!parenthetical) return false;
    const words = parenthetical.inner.split(/\s/);
    const last = words[words.length - 1];
    // A `(` inside the last word opens the parenthetical there: `Debt (net ($bn)` names `$bn`.
    return SCALED_NAME_UNIT.test(last.slice(last.lastIndexOf('(') + 1));
}

/** A headline or deck that says the values are already scaled: `(millions)`, `$bn`, `'000s`. */
const SCALED_TEXT = /\b(thousands|millions|billions|trillions)\b|\(\s*(?:[$£€]\s*)?(k|m|mn|bn|tn)\s*\)|[$£€](k|m|mn|bn|tn)\b|\b(mn|bn|tn)\b|'000s?/i;

/**
 * Whether a field may be compacted: its semantic type is one the theme compacts (or, without a
 * registered type, it is a plain quantity), and neither its unit, its name nor the chart's
 * headline and deck already state a scale.
 */
export function compactApplies(
    field: { name?: string; semanticType?: string; unit?: string; isPercent?: boolean; said?: string },
    types: readonly string[],
): boolean {
    if (field.isPercent) return false;
    if (field.said && SCALED_TEXT.test(field.said)) return false;
    const unit = field.unit?.trim();
    if (unit && SCALED_UNITS.test(unit)) return false;
    if (field.name && namesScale(field.name)) return false;
    const type = field.semanticType;
    if (!type || type === 'Unknown' || !isRegistered(type)) return types === DEFAULT_COMPACT_TYPES;
    if (types.includes(type)) return true;
    // A type the theme names by its family (`Amount` covers `Price`).
    const entry = getRegistryEntry(type);
    return types.includes(entry.t1);
}

/**
 * The least magnitude that prints in a power of a thousand: the power itself, or for the powers
 * above the first, the point where the unit below rounds to 1000 (999,500 prints as 1M, not
 * 1000k). Three significant figures round at 999.5; `decimals` fixed decimals at 1000 − ½·10⁻ᵈ.
 */
export function compactFloor(power: number, decimals?: number): number {
    if (power <= 1) return 10 ** (3 * power);
    const rollsAt = decimals === undefined ? 999.5 : 1000 - 0.5 * 10 ** -decimals;
    return rollsAt * 10 ** (3 * (power - 1));
}

/** The power of a thousand a magnitude prints in, at three significant figures or `decimals` fixed decimals. */
export function compactPower(a: number, decimals?: number): number {
    let power = 0;
    while (power < 4 && a >= compactFloor(power + 1, decimals)) power++;
    return power;
}

/** The unit a set of values is compacted to: the largest power of a thousand its largest value reaches. */
export function compactUnit(maxAbs: number, rule: CompactRule): { divisor: number; suffix: string; power: number } | undefined {
    if (!(maxAbs >= rule.threshold) || maxAbs < 1000) return undefined;
    const power = Math.min(4, Math.floor(Math.log10(maxAbs) / 3));
    return { divisor: 10 ** (3 * power), suffix: rule.suffixes[power - 1], power };
}

/**
 * The decimals a set of values needs once divided: as few as print every value exactly (up to
 * two), for a ruler's ticks; or three significant figures at the top of the scale, for labels.
 */
export function compactDecimals(values: number[], divisor: number, mode: 'exact' | 'significant'): number {
    const scaled = values.filter(Number.isFinite).map((v) => Math.abs(v) / divisor);
    if (!scaled.length) return 0;
    if (mode === 'significant') {
        const top = Math.max(...scaled);
        return top > 0 ? Math.max(0, Math.min(2, 2 - Math.floor(Math.log10(top)))) : 0;
    }
    for (let p = 0; p <= 2; p++) {
        if (scaled.every((v) => Math.abs(v * 10 ** p - Math.round(v * 10 ** p)) < 1e-6)) return p;
    }
    return 2;
}

/** How a compacted set prints: one unit for all (`scale`), or each value its own (`value`). */
export type CompactPrint = (
    | { per: 'scale'; divisor: number; suffix: string; decimals: number; trim: boolean }
    | {
        per: 'value'; suffixes: readonly string[]; threshold: number; below?: string; signed?: boolean; decimals?: number;
        /** One decimal below 10 of its unit, none above (`$6.6M`, `$15M`, `$826M`), where that tells every value apart. */
        readable?: boolean;
    }
) & {
    /** What a stored value counts (`CompactRule.multiplier`): the number printed is the value times it. */
    multiplier?: number;
};

/** A compacted number as a reader says it: one decimal below 10 of its unit, none above. */
const readableDigits = (scaled: number) => (Math.abs(scaled) < 10 ? 1 : 0);
/** The readable rounding of a value in its own unit, as text, to tell values apart. */
function readableText(value: number, decimals: number | undefined): string {
    const power = Math.max(1, compactPower(Math.abs(value), decimals));
    const scaled = value / 10 ** (3 * power);
    return `${Number(scaled.toFixed(readableDigits(scaled)))}|${power}`;
}

/**
 * A label set compacted in one unit prints every value: where a non-zero value would round to 0
 * (`$1.6M` of a set reaching `$1B` as `$0B`) or two values would print alike, each label takes
 * its own unit instead.
 */
function scaleHoldsEveryLabel(values: number[], divisor: number, decimals: number): boolean {
    const printed = new Map<string, number>();
    for (const value of values) {
        if (!Number.isFinite(value) || value === 0) continue;
        const text = (value / divisor).toFixed(decimals);
        if (Number(text) === 0) return false;
        const seen = printed.get(text);
        if (seen !== undefined && seen !== value) return false;
        printed.set(text, value);
    }
    return true;
}

/** How a set of values prints under a rule, or undefined where the rule leaves them as they are. */
export function compactPrint(values: number[], rule: CompactRule, mode: 'exact' | 'significant', below?: string): CompactPrint | undefined {
    const multiplier = rule.multiplier && rule.multiplier !== 1 ? rule.multiplier : undefined;
    const print = compactPrintOf(multiplier ? values.map((v) => v * multiplier) : values, rule, mode, below);
    return print && multiplier ? { ...print, multiplier } : print;
}

/**
 * The compaction a log ruler takes: each tick in its own unit (`$1K`, `$1M`, `$1B`), since one unit
 * from its step would print `$1,000,000K`; every tick from a thousand alike, where the largest
 * reading reaches the house's threshold.
 */
export function logRulerCompact(rule: CompactRule, largest: number): CompactRule {
    const reaches = Math.abs(largest) * (rule.multiplier ?? 1) >= rule.threshold;
    return { ...rule, per: 'value', threshold: reaches ? 1000 : Infinity };
}

/** The decades a positive span is ruled at on a log scale, from the one at or below its least. */
export function logDecades(lo: number, hi: number): number[] {
    if (!(lo > 0) || !(hi >= lo)) return [];
    const from = Math.floor(Math.log10(lo));
    return Array.from({ length: Math.ceil(Math.log10(hi)) - from + 1 }, (_, i) => 10 ** (from + i));
}

/** Whether `figures` significant figures, each value in its own unit, print every distinct value its own way. */
function threeFiguresApart(values: number[], threshold: number, figures = 3): boolean {
    const printed = new Map<string, number>();
    for (const value of values) {
        if (!Number.isFinite(value) || value === 0) continue;
        const power = Math.abs(value) < threshold ? 0 : compactPower(Math.abs(value));
        const text = `${Number((value / 10 ** (3 * power)).toPrecision(figures))}|${power}`;
        const seen = printed.get(text);
        if (seen !== undefined && seen !== value) return false;
        printed.set(text, value);
    }
    return true;
}

function compactPrintOf(values: number[], rule: CompactRule, mode: 'exact' | 'significant', below?: string): CompactPrint | undefined {
    const maxAbs = Math.max(0, ...values.filter(Number.isFinite).map(Math.abs));
    if (rule.per === 'value') {
        if (!(maxAbs >= Math.max(1000, rule.threshold))) return undefined;
        // The threshold says whether a set compacts; once it does, every value from a thousand does,
        // so one ruler never mixes `5,000` with `10K`.
        const from = 1000;
        if (rule.distinct) {
            const distinct = new Set(values.filter(Number.isFinite));
            if (new Set([...distinct].map((v) => Number(v.toPrecision(3)))).size < distinct.size) return undefined;
        }
        // Ticks too close for three figures (1.002B, 1.004B) print in one unit, with the digits they need.
        if (mode === 'exact' && !threeFiguresApart(values, from)) {
            return compactPrintOf(values, { ...rule, per: 'scale' }, mode, below);
        }
        // A ruler's ticks keep the digits that tell them apart; labels take the house's stated precision.
        const decimals = mode === 'significant' ? rule.decimals : undefined;
        // Unstated, labels print as a reader says them, where that still tells every value apart.
        const readable = mode === 'significant' && decimals === undefined && readableApart(values, from);
        return {
            per: 'value', suffixes: rule.suffixes, threshold: from,
            ...(below ? { below } : {}), ...(decimals !== undefined ? { decimals } : {}), ...(readable ? { readable } : {}),
        };
    }
    // A ruler in one unit takes its step's (500M, 1,000M), never a fraction of its top's (0.5B).
    const sorted = [...new Set(values.filter(Number.isFinite))].sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((v, i) => v - sorted[i]).filter((gap) => gap > 0);
    const step = mode === 'exact' && gaps.length ? Math.min(...gaps) : maxAbs;
    const found = compactUnit(step, rule) ?? compactUnit(maxAbs, rule);
    if (!found) return undefined;
    // A stated precision is for labels; a ruler's ticks keep only the digits that tell them apart.
    const stated = rule.decimals !== undefined && mode === 'significant';
    const decimalsIn = (divisor: number) => stated ? rule.decimals! : compactDecimals(values, divisor, mode);
    let { power } = found;
    let decimals = decimalsIn(found.divisor);
    // 999,600 rounds to 1000k; the set prints in M. A ruler in its step's unit may run past 1,000.
    if (mode === 'significant' && power < 4 && Number((maxAbs / found.divisor).toFixed(decimals)) >= 1000) {
        power += 1;
        decimals = decimalsIn(10 ** (3 * power));
    }
    const divisor = 10 ** (3 * power);
    if (mode === 'significant' && !scaleHoldsEveryLabel(values, divisor, decimals)) {
        return compactPrintOf(values, { ...rule, per: 'value' }, mode, below);
    }
    return { per: 'scale', divisor, suffix: rule.suffixes[power - 1], decimals, trim: !stated && mode === 'significant' };
}

/** Whether the readable rounding prints every distinct value of a set its own way. */
function readableApart(values: number[], threshold: number): boolean {
    const printed = new Map<string, number>();
    for (const value of values) {
        if (!Number.isFinite(value) || Math.abs(value) < threshold) continue;
        const text = readableText(value, undefined);
        const seen = printed.get(text);
        if (seen !== undefined && seen !== value) return false;
        printed.set(text, value);
    }
    return true;
}

/**
 * A set of value labels in one unit prints at one precision: `1.5M` beside `2.0M`, never `2M`.
 * Trailing zeros go only where every label would carry them, and then the set prints whole.
 */
export function evenLabelPrecision(print: CompactPrint | undefined, values: number[]): CompactPrint | undefined {
    if (!print || print.per !== 'scale' || !print.trim) return print;
    const m = print.multiplier ?? 1;
    const whole = values.every((v) => !Number.isFinite(v) || Number.isInteger(Number(((v * m) / print.divisor).toFixed(print.decimals))));
    return { ...print, trim: false, ...(whole ? { decimals: 0 } : {}) };
}

/** A value as it prints, compacted. */
export function formatCompact(value: number, print: CompactPrint, format: (pattern: string) => (n: number) => string): string {
    if (value === 0) return '0';
    if (print.multiplier) value *= print.multiplier;
    if (print.per === 'scale') {
        return format(`,.${print.decimals}${print.trim ? '~' : ''}f`)(value / print.divisor) + print.suffix;
    }
    const a = Math.abs(value);
    const sign = print.signed ? '+' : '';
    if (a < print.threshold) return format(print.below ?? `${sign},.3~r`)(value);
    const power = Math.max(1, compactPower(a, print.decimals));
    const scaled = value / 10 ** (3 * power);
    const pattern = print.decimals !== undefined ? `${sign},.${print.decimals}f`
        : print.readable ? `${sign},.${readableDigits(scaled)}~f` : `${sign}.3~r`;
    return format(pattern)(scaled) + print.suffixes[power - 1];
}

/** The same, as a Vega expression over `value`. */
export function compactExpr(value: string, print: CompactPrint): string {
    const q = JSON.stringify;
    if (print.multiplier) value = `(${value} * ${print.multiplier})`;
    if (print.per === 'scale') {
        return `(${value} === 0 ? '0' : format(${value} / ${print.divisor}, ${q(`,.${print.decimals}${print.trim ? '~' : ''}f`)}) + ${q(print.suffix)})`;
    }
    const sign = print.signed ? '+' : '';
    let expr = `format(${value}, ${q(print.below ?? `${sign},.3~r`)})`;
    for (let power = 1; power <= 4; power++) {
        const at = 10 ** (3 * power);
        const floor = Math.max(compactFloor(power, print.decimals), print.threshold);
        const scaled = `${value} / ${at}`;
        const number = print.decimals !== undefined ? `format(${scaled}, ${q(`${sign},.${print.decimals}f`)})`
            : print.readable ? `(abs(${scaled}) < 10 ? format(${scaled}, ${q(`${sign},.1~f`)}) : format(${scaled}, ${q(`${sign},.0f`)}))`
                : `format(${scaled}, ${q(`${sign}.3~r`)})`;
        expr = `(abs(${value}) >= ${floor} ? ${number} + ${q(print.suffixes[power - 1])} : ${expr})`;
    }
    return `(${value} === 0 ? '0' : ${expr})`;
}

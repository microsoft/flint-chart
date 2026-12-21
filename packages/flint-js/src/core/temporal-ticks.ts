// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import {
    timeMillisecond, timeSecond, timeMinute, timeHour, timeDay, timeWeek, timeMonth, timeYear,
    utcMillisecond, utcSecond, utcMinute, utcHour, utcDay, utcWeek, utcMonth, utcYear,
} from 'd3-time';
import { timeFormat, utcFormat } from 'd3-time-format';
import { AXIS_LABEL_LIMIT } from './compute-layout';
import { hostTextMeasurer } from './text-width';
import type { DateFormats, TimeContext } from './theme/types';
import { NO_DENSER, tickGap, type TickSpacing } from './tick-spacing';

export function resolveDateFormat(theme: DateFormats | undefined, override: unknown): DateFormats | string | undefined {
    const valid = (pattern: unknown): pattern is string => typeof pattern === 'string' && pattern.trim() !== ''
        && !/%(?![-_0]?[aAbBcdefgGHIjLmMpqQsSuUVwWxXyYZ])/.test(pattern.replace(/%%/g, ''));
    if (typeof override === 'string') {
        if (!valid(override)) throw new Error('chartProperties.dateFormat must be a valid D3 time format string');
        return override;
    }
    const result: DateFormats = {};
    for (const formats of [theme, override]) {
        if (formats === undefined) continue;
        if (!formats || typeof formats !== 'object' || Array.isArray(formats)) throw new Error('dateFormat must be a D3 time format string or an object of patterns');
        for (const [key, pattern] of Object.entries(formats)) {
            if (!['date', 'monthYear', 'monthDay', 'hour', 'minute', 'second'].includes(key) || !valid(pattern)) {
                throw new Error(`Invalid dateFormat.${key}: expected a supported date role and D3 time format string`);
            }
            result[key as keyof DateFormats] = pattern;
        }
    }
    return Object.keys(result).length ? result : undefined;
}

/**
 * The calendar tick plan of a continuous time axis: which ticks it draws, which it labels and in
 * what form, laid out across the pixels the axis spans. Shared by the layout plan, which decides
 * from it whether the axis takes a second row, and by the Vega-Lite realization, which draws it.
 */
const TEMPORAL_LEVELS = [
    { unit: 'millisecond', local: timeMillisecond, utc: utcMillisecond, steps: [1, 2, 5, 10, 20, 50, 100, 200, 500], format: '.%L', context: '%b %-d, %Y %-I:%M:%S.%L %p' },
    { unit: 'second', local: timeSecond, utc: utcSecond, steps: [1, 5, 15, 30], format: ':%S', context: '%b %-d, %Y %-I:%M:%S %p' },
    { unit: 'minute', local: timeMinute, utc: utcMinute, steps: [1, 5, 15, 30], format: '%-I:%M', context: '%b %-d, %Y %-I:%M %p' },
    { unit: 'hour', local: timeHour, utc: utcHour, steps: [1, 3, 6, 12], format: '%-I %p', context: '%b %-d, %Y %-I %p' },
    { unit: 'day', local: timeDay, utc: utcDay, steps: [1, 2, 7, 14], format: '%-d', context: '%b %-d, %Y' },
    { unit: 'month', local: timeMonth, utc: utcMonth, steps: [1, 3, 6], format: '%b', context: '%b %Y' },
    { unit: 'year', local: timeYear, utc: utcYear, steps: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000], format: '%Y', context: '%Y' },
] as const;

export interface TemporalTickPlan {
    values: string[];
    labels: Record<string, string | string[]>;
    labelExpr: string;
    labelOverlap: false;
    labelFlush: boolean;
    /** The period names stand on a second row, under the tick labels. */
    stacked: boolean;
    /** Labels set from their left edge rather than centred: the px from the tick to that edge, by tick. */
    offsets: Record<string, number>;
}

export interface TemporalTickLayout {
    start: number;
    end: number;
    semanticType: string | undefined;
    utc: boolean;
    span: number;
    vertical: boolean;
    settings: any;
    fontSize: number;
    seam?: number;
    timeContext?: TimeContext;
    /** How far apart the ticks stand: the house's density. Unset, the finest calendar step that fits. */
    spacing?: TickSpacing;
}

/** The calendar periods a date field of this semantic type counts between `start` and `end`, both ends included. */
export function calendarPeriods(start: number, end: number, semanticType: string | undefined, utc: boolean): number {
    const unit = semanticType === 'Year' || semanticType === 'Decade' ? (utc ? utcYear : timeYear)
        : semanticType === 'YearMonth' || semanticType === 'YearQuarter' ? (utc ? utcMonth : timeMonth)
            : utc ? utcDay : timeDay;
    return unit.count(new Date(start), new Date(end)) + 1;
}

export function planTemporalTicks({
    start, end, semanticType, utc, span, vertical, settings, fontSize, seam, timeContext, spacing,
}: TemporalTickLayout): TemporalTickPlan | undefined {
    if (!(end > start && span > 0)) return;
    if (['Month', 'Quarter', 'Week', 'Day', 'Hour', 'Time', 'YearWeek'].includes(semanticType ?? '')) return;
    const fixed = typeof settings.dateFormat === 'string' ? settings.dateFormat : undefined;
    const formats: DateFormats = fixed ? {} : settings.dateFormat ?? {};
    const fullDate = formats.date ?? '%b %-d, %Y';
    const monthDay = formats.monthDay ?? '%b %-d';
    const levels = TEMPORAL_LEVELS.map(level => {
        const unit = level.unit;
        const clock = unit === 'hour' || unit === 'minute' || unit === 'second' ? formats[unit] : undefined;
        const clockContext = clock ?? level.context.replace('%b %-d, %Y ', '');
        const context = unit === 'month' ? formats.monthYear ?? level.context
            : unit === 'day' ? fullDate : unit === 'year' ? level.context
            : `${fullDate} ${clockContext}`;
        return { ...level, interval: utc ? level.utc : level.local, format: fixed ?? clock ?? level.format, context: fixed ?? context, clock, clockContext };
    });
    const format = utc ? utcFormat : timeFormat;
    const minimumUnit = semanticType === 'Date' ? 'day'
        : semanticType === 'YearMonth' || semanticType === 'YearQuarter' ? 'month'
        : semanticType === 'Year' || semanticType === 'Decade' ? 'year' : 'millisecond';
    const minimumLevel = levels.findIndex(level => level.unit === minimumUnit);
    const dayLevel = levels.findIndex(level => level.unit === 'day');
    const month = levels[dayLevel + 1].interval;
    const monthsCrossed = month.count(new Date(start), new Date(end));
    let monthDayLabels = false;
    const ordinaryFormat = (level: number): string =>
        level === dayLevel && monthDayLabels ? fixed ?? monthDay : levels[level].format;
    const minimumStep = semanticType === 'YearQuarter' ? 3 : semanticType === 'Decade' ? 10 : 1;
    const canvas = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
    if (canvas) canvas.font = `${settings.labelFontStyle ?? 'normal'} ${settings.labelFontWeight ?? 'normal'} ${fontSize}px ${settings.labelFont ?? 'sans-serif'}`;
    const angle = (typeof settings.labelAngle === 'number' ? settings.labelAngle : 0) * Math.PI / 180;
    const host = canvas ? undefined : hostTextMeasurer()?.(fontSize, settings.labelFont ?? 'sans-serif', settings.labelFontWeight ?? 'normal', settings.labelFontStyle ?? 'normal');
    const textWidth = (text: string): number => canvas ? canvas.measureText(text).width : host ? host(text) : text.length * fontSize * 0.8;
    const extent = (text: string): number => {
        const width = textWidth(text);
        return vertical ? Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * fontSize
            : Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * fontSize;
    };
    const gap = typeof settings.labelSeparation === 'number' ? settings.labelSeparation : Math.round(fontSize * 0.6);
    const position = (value: number): number => (value - start) / (end - start) * span;
    const rank = (value: number, base: number): number => {
        for (let level = levels.length - 1; level > base; level--) {
            if (+levels[level].interval.floor(new Date(value)) === value) return level;
        }
        return base;
    };
    const hourLevel = levels.findIndex(level => level.unit === 'hour');
    // An axis tells the time in one form: below the hour, as its ticks do (9:45, 10:00), never as an
    // hour axis does (10 AM), and on the same 12-hour clock, its context naming the half-day (9:30 AM).
    const contextAt = (level: number, base: number): string =>
        levels[base].clock ? levels[base].context
            : base < hourLevel && level === hourLevel ? levels[hourLevel - 1].context : levels[level].context;
    const boundaryFormat = (level: number, base: number): string => {
        if (fixed) return fixed;
        if (base < dayLevel && level >= dayLevel && (levels[base].clock || formats.monthDay || formats.date)) {
            return `${level === levels.length - 1 ? fullDate : monthDay} ${levels[base].clockContext}`;
        }
        if (levels[base].clock) return levels[base].format;
        if (base === dayLevel && monthDayLabels) {
            return levels[level].unit === 'year' ? '%Y' : ordinaryFormat(base);
        }
        if (level === base) return ordinaryFormat(base);
        const detail = base + 1;
        if (levels[level].unit === 'year') return contextAt(detail, base);
        if (level >= dayLevel && base < dayLevel) return contextAt(detail, base).replace(', %Y', '');
        if (levels[detail].unit === 'second' && level > detail) return '%-I:%M:%S';
        if (detail === hourLevel && base < hourLevel) return '%-I:%M';
        return levels[detail].format;
    };
    let candidates: number[] = [];
    let base = minimumLevel;
    let cadence = 1;
    // The calendar step nearest the house's density on the sparse side: the first, finest first, whose
    // ticks fit and stand no closer than it asks, keeping three where the finest that fits has three.
    // Where none does, the step of two ticks or more whose spacing is nearest it, either side; else
    // the finest that fits.
    const target = spacing ? tickGap(spacing, span) : 0;
    type Fit = { ticks: number[]; level: number; step: number; monthDay: boolean };
    let densest: Fit | undefined;
    let nearest: (Fit & { off: number }) | undefined;
    for (let level = minimumLevel; level < levels.length && candidates.length === 0; level++) {
        for (const step of levels[level].steps) {
            if (level === minimumLevel && step % minimumStep !== 0) continue;
            if (levels[level].interval.count(new Date(start), new Date(end)) / step > Math.max(2, span / fontSize)) continue;
            const interval = levels[level].unit === 'day' && step >= 7
                ? (utc ? utcWeek : timeWeek).every(step / 7)
                : levels[level].interval.every(step);
            if (!interval) continue;
            const ticks = interval.range(new Date(start), new Date(end + 1)).map(Number);
            if (!ticks.length) continue;
            if (fixed && ticks.length > 1) {
                const print = format(fixed);
                if (ticks.some((value, i) => i > 0 && print(new Date(value)) === print(new Date(ticks[i - 1])))) continue;
            }
            monthDayLabels = false;
            if (level === dayLevel && monthsCrossed >= 2) {
                const repetitions = new Map<number, number>();
                for (const value of ticks) {
                    const period = +month.floor(new Date(value));
                    repetitions.set(period, (repetitions.get(period) ?? 0) + 1);
                }
                monthDayLabels = Math.max(...repetitions.values()) <= 5;
            }
            const ordinarySize = (value: number): number => extent(format(ordinaryFormat(level))(new Date(value)));
            const fits = ticks.every((value, index) => index === 0 || position(value) - position(ticks[index - 1])
                >= (ordinarySize(value) + ordinarySize(ticks[index - 1])) / 2 + gap);
            if (!fits) continue;
            const fit = { ticks, level, step, monthDay: monthDayLabels };
            densest ??= fit;
            const spread = ticks.length < 2 ? Infinity : (position(ticks[ticks.length - 1]) - position(ticks[0])) / (ticks.length - 1);
            const apart = spread >= target * NO_DENSER - 1e-9;
            if (ticks.length >= 2 && target > 0) {
                const off = Math.abs(Math.log(spread / target));
                if (!nearest || off < nearest.off) nearest = { ...fit, off };
            }
            if (apart && ticks.length >= Math.min(3, densest.ticks.length)) {
                candidates = ticks;
                base = level;
                cadence = step;
                break;
            }
        }
    }
    const fallback = candidates.length ? undefined : nearest ?? densest;
    if (fallback) ({ ticks: candidates, level: base, step: cadence, monthDay: monthDayLabels } = fallback);
    if (!candidates.length && fixed) candidates = [start];
    if (!candidates.length) return;
    let startAnchor = +levels[minimumLevel].interval.ceil(new Date(start));
    if (levels[base].unit === 'day' && cadence > 1) {
        // A month whose start is drawn after it is cut into near-equal steps, so its start keeps its
        // tick and no step runs a day off the cadence (1, 9, 17, 24 in January). Where no month start
        // follows — the axis ends first — nothing needs cutting: the days step at the cadence itself
        // from the period's first day (1, 8, 15, 22, 29), not into equal parts.
        const day = levels[base].interval;
        const month = levels[base + 1].interval;
        let periodStart = day.ceil(new Date(start));
        const openingDays = day.count(periodStart, month.ceil(new Date(+periodStart + 1)));
        const openingStep = openingDays / Math.max(1, Math.round(openingDays / cadence));
        if (Math.abs(openingStep - cadence) > 2) periodStart = month.floor(periodStart);
        candidates = [];
        while (+periodStart <= end) {
            const periodEnd = month.ceil(new Date(+periodStart + 1));
            const days = day.count(periodStart, periodEnd);
            const closed = +periodEnd <= end;
            const divisions = closed ? Math.max(1, Math.round(days / cadence)) : Math.ceil(days / cadence);
            for (let index = 0; index < divisions; index++) {
                const value = +day.offset(periodStart, closed ? Math.round(days * index / divisions) : index * cadence);
                if (value >= start && value <= end) candidates.push(value);
            }
            periodStart = periodEnd;
        }
        startAnchor = candidates[0];
    }
    // The ticks of the base unit alone, before the larger periods' boundaries join them: a stacked axis's first row.
    const rowTicks = [...new Set(candidates)].sort((left, right) => left - right);
    for (let level = base + 1; level < levels.length; level++) {
        candidates.push(...levels[level].interval.range(new Date(start), new Date(end + 1)).map(Number));
    }
    // The first period, labelled in full, gives a month or day axis its year. Years carry their own: an
    // off-step start year would only stand unevenly before the first tick.
    if (startAnchor <= end && (levels[base].unit !== 'year' || candidates.includes(startAnchor))) candidates.push(startAnchor);
    const keepRangeEnds = seam !== undefined && !vertical && angle === 0 && levels[base].unit === 'year';
    if (keepRangeEnds) candidates.push(start, end);
    // Where a label must stay so that neighbouring panels' labels keep their gap: within half the
    // seam, less half that gap, past either end; anywhere without a neighbour.
    const room = seam === undefined ? Infinity : Math.max(0, (seam - gap) / 2);
    const lo = -room;
    const hi = span + room;
    const labelPosition = (value: number, size: number): number => position(value)
        + (keepRangeEnds && value === start ? size / 2 : keepRangeEnds && value === end ? -size / 2 : 0);
    const outside = (value: number, size: number): boolean =>
        labelPosition(value, size) - size / 2 < lo || labelPosition(value, size) + size / 2 > hi;
    const choose = (anchor: number, from: number, walled: boolean, contextFirst = false) => {
        const ticks = [...new Set(candidates)].sort((left, right) => left - right).map(value => {
            const level = rank(value, base);
            const calendarLevel = rank(value, minimumLevel);
            const endpoint = keepRangeEnds && (value === start || value === end);
            const initial = !endpoint && value === anchor && calendarLevel < levels.length - 1;
            let pattern = endpoint ? ordinaryFormat(base) : initial ? contextAt(calendarLevel, base) : boundaryFormat(level, base);
            // Noon names the half-day the ticks after it stand in, as midnight names the date.
            if (!fixed && !levels[base].clock && !initial && !endpoint && base < hourLevel && level === hourLevel && format('%H:%M')(new Date(value)) === '12:00') pattern += ' %p';
            const text = format(pattern)(new Date(value));
            // The range's ends define the time window; interior calendar ticks give way to them.
            const priority = endpoint ? levels.length + 1 : initial ? (contextFirst ? levels.length : Math.min(base, calendarLevel) + 0.5)
                : base === dayLevel && monthDayLabels && levels[level].unit === 'month' ? base : level;
            return { value, pattern, text, priority, size: extent(text), initial, level: calendarLevel };
        });
        const selected: typeof ticks = [];
        for (const tick of [...ticks].sort((left, right) => right.priority - left.priority || left.value - right.value)) {
            if (tick.value < from) continue;
            if (tick.initial) {
                const parent = levels[Math.min(base + 1, levels.length - 1)].interval;
                const periodEnd = +parent.offset(parent.floor(new Date(tick.value)), 1);
                const hasYearContext = selected.some(other => other.level > base && levels[other.level].unit === 'year'
                    && other.value > tick.value && other.value <= periodEnd);
                if (hasYearContext) {
                    const floor = Math.max(base, tick.level);
                    tick.pattern = boundaryFormat(rank(tick.value, floor), floor);
                    tick.text = format(tick.pattern)(new Date(tick.value));
                    tick.size = extent(tick.text);
                }
            }
            if (walled && outside(tick.value, tick.size)) continue;
            if (selected.every(other => Math.abs(labelPosition(tick.value, tick.size) - labelPosition(other.value, other.size))
                >= (tick.size + other.size) / 2 + gap)) {
                selected.push(tick);
            }
        }
        return { ticks, selected };
    };
    const pick = (walled: boolean) => {
        let chosen = choose(startAnchor, -Infinity, walled);
        // An opening label crowded out (say a half-hour start beside the next full hour) would leave
        // the axis without its date; the earliest label that fits carries it instead — the next,
        // where that one would run past the axis's bounds.
        if (chosen.selected.length > 0 && chosen.ticks.some(tick => tick.initial) && !chosen.selected.some(tick => tick.initial)) {
            const fitting = chosen.selected.map(tick => tick.value).sort((left, right) => left - right);
            for (const first of fitting.slice(0, walled ? 4 : 1)) {
                const carried = choose(first, first, walled);
                chosen = carried;
                if (carried.selected.some(tick => tick.value === first)) break;
            }
        }
        // Where no label can carry it among the others, the date comes first and its neighbours give way:
        // an axis of times without its day reads as no day at all.
        // Beside facet panels (walled) the carried label is the answer: the opening one would run past the wall.
        if (!walled && chosen.ticks.some(tick => tick.initial) && !chosen.selected.some(tick => tick.initial)) {
            chosen = choose(startAnchor, -Infinity, walled, true);
        }
        return chosen;
    };
    let { ticks, selected } = pick(false);
    // Every panel draws the same labels, so one's last label meets its neighbour's first across the
    // seam: how far each runs past its end of the axis, or (negative) falls short of it.
    const overhang = (side: 'start' | 'end'): number => Math.max(...selected.map(tick => side === 'start'
        ? tick.size / 2 - labelPosition(tick.value, tick.size) : labelPosition(tick.value, tick.size) + tick.size / 2 - span));
    const crossing = seam !== undefined && selected.length > 0 && overhang('start') + overhang('end') + gap > seam;
    const context = fixed || vertical || angle !== 0 ? 'inline' : timeContext ?? 'auto';
    // The date is never lost: where no label inline can carry it, it stands on a row of its own.
    const contextLost = ticks.some(tick => tick.initial) && !selected.some(tick => tick.initial);
    const parentLevel = base < dayLevel ? dayLevel : base + 1;
    const parent = levels[parentLevel]?.interval;
    const preferSecondRow = () => {
        if (!parent || rowTicks.length < 2) return false;
        if (parent.count(new Date(start), new Date(end)) > 0) return true;
        const opening = selected.find(tick => tick.initial);
        if (opening) {
            const ordinary = format(ordinaryFormat(base));
            const widest = Math.max(...rowTicks.map(value => extent(ordinary(new Date(value)))));
            if (opening.size >= 2 * widest) return true;
        }
        // Compare calendar steps, not milliseconds: February and March are one step apart.
        const visible = new Set(selected.map(tick => tick.value));
        const indices = rowTicks.map((_, i) => i).filter(i => visible.has(rowTicks[i]));
        return indices.some((index, i) => i >= 2 && index - indices[i - 1] !== indices[1] - indices[0]);
    };
    if (context === 'stacked' || (context === 'auto' && (crossing || contextLost || preferSecondRow()))) {
        const stacked = planStackedTicks();
        if (stacked) return stacked;
    }
    // Inline labels that would run into a neighbour's give way; the earliest that fits carries the context.
    if (crossing) ({ ticks, selected } = pick(true));
    selected.sort((left, right) => left.value - right.value);
    // Boundary promotion can reintroduce two ticks within the same printed period.
    if (fixed) selected = selected.filter((tick, i) => !i || tick.text !== selected[i - 1].text);
    const expandMonth = (pattern: string): string =>
        !fixed && !Object.values(formats).includes(pattern) && (pattern === '%b' || pattern === '%b %Y') ? pattern.replace('%b', '%B') : pattern;
    const expanded = selected.map(tick => {
        const pattern = expandMonth(tick.pattern);
        const text = format(pattern)(new Date(tick.value));
        return { value: tick.value, size: extent(text), width: textWidth(text), changed: pattern !== tick.pattern };
    });
    const labelLimit = typeof settings.labelLimit === 'number' ? settings.labelLimit : AXIS_LABEL_LIMIT;
    const fullMonthNames = expanded.every((tick, index) =>
        (!tick.changed || labelLimit <= 0 || tick.width <= labelLimit)
        && (!tick.changed || !outside(tick.value, tick.size))
        && (index === 0 || position(tick.value) - position(expanded[index - 1].value)
            >= (tick.size + expanded[index - 1].size) / 2 + gap));
    const labelPattern = (pattern: string): string => JSON.stringify(fullMonthNames ? expandMonth(pattern) : pattern);
    const formatter = utc ? 'utcFormat' : 'timeFormat';
    const boundaries = [
        ['', ''], ['%L', '000'], ['%S.%L', '00.000'], ['%M:%S.%L', '00:00.000'],
        ['%H:%M:%S.%L', '00:00:00.000'], ['%d %H:%M:%S.%L', '01 00:00:00.000'],
        ['%m-%d %H:%M:%S.%L', '01-01 00:00:00.000'],
    ];
    const boundaryExpr = (level: number, value: string): string =>
        `${formatter}(toDate(${value}), ${JSON.stringify(boundaries[level][0])}) === ${JSON.stringify(boundaries[level][1])}`;
    const patternExpr = (floor: number, context: boolean): string => {
        let pattern = labelPattern(context ? contextAt(floor, base) : ordinaryFormat(floor));
        for (let level = floor + 1; level < levels.length; level++) {
            const promoted = context ? contextAt(level, base) : boundaryFormat(level, floor);
            pattern = `(${boundaryExpr(level, 'datum.value')} ? ${labelPattern(promoted)} : ${pattern})`;
            if (!fixed && !levels[floor].clock && !context && level === hourLevel && floor < hourLevel) {
                pattern = `(${formatter}(toDate(datum.value), "%H:%M:%S.%L") === "12:00:00.000" ? ${labelPattern(`${boundaryFormat(level, floor)} %p`)} : ${pattern})`;
            }
        }
        return pattern;
    };
    let pattern = fixed ? JSON.stringify(fixed) : patternExpr(base, false);
    const initial = selected.find(tick => tick.initial);
    if (initial && !fixed) {
        const parent = levels[Math.min(base + 1, levels.length - 1)].interval;
        const periodEnd = +parent.offset(parent.floor(new Date(initial.value)), 1);
        const yearContext = selected.filter(tick => tick.level > base && levels[tick.level].unit === 'year'
            && tick.value > initial.value && tick.value <= periodEnd)
            .map(tick => `(${boundaryExpr(levels.length - 1, String(tick.value))})`).join(' || ') || 'false';
        pattern = `(time(datum.value) === ${initial.value} && !(${yearContext}) ? ${patternExpr(minimumLevel, true)} : ${pattern})`;
    }
    const labels = Object.fromEntries(selected.map(tick => [tick.value, true]));
    return {
        values: ticks.map(tick => new Date(tick.value).toISOString()),
        labels: Object.fromEntries(selected.map(tick =>
            [tick.value, format(fullMonthNames ? expandMonth(tick.pattern) : tick.pattern)(new Date(tick.value))])),
        labelExpr: `(${JSON.stringify(labels)})[toString(time(datum.value))] ? ${formatter}(toDate(datum.value), ${pattern}) : ''`,
        labelOverlap: false,
        labelFlush: keepRangeEnds,
        stacked: false,
        offsets: {},
    };

    /**
     * Two rows: the ticks in the base unit, all in one short form, and under them the period each
     * run of ticks falls in — the month over days, the year over months, the date over hours —
     * named where the axis starts, with its year, and again where the period changes. A label
     * centred on its tick moves inward to stay within the axis's bounds; a period name runs from
     * its tick label's left edge into the plot, in the longest form that fits before the next one.
     * Undefined for a year axis, or where the opening period finds no room.
     */
    function planStackedTicks(): TemporalTickPlan | undefined {
        const yearLevel = levels.length - 1;
        if (!parent) return;
        const year = levels[yearLevel].interval;
        const rowPattern = (value: number, previous?: number): string => {
            if (base >= dayLevel) return levels[base].format;
            if (base === hourLevel || levels[base].clock) return levels[base].format;
            // Keep the same precision even on the hour. Name the half-day on the first
            // visible tick after it changes, even if thinning skipped noon or midnight.
            const clock = levels[base].clockContext.replace(' %p', '');
            const halfDay = format('%p');
            return previous === undefined || halfDay(new Date(previous)) !== halfDay(new Date(value))
                ? `${clock} %p` : clock;
        };
        const periodPatterns = (withYear: boolean): string[] => {
            if (parentLevel === yearLevel) return ['%Y'];
            if (levels[parentLevel].unit === 'month') {
                if (!withYear) return ['%B', '%b'];
                return formats.monthYear ? [formats.monthYear] : ['%B %Y', '%b %Y', '%b'];
            }
            return withYear ? [fullDate, monthDay] : [monthDay];
        };
        type RowTick = { value: number; pattern: string; width: number; left: number; period?: string };
        // The row thins evenly — every tick, every other one, … — rather than losing single labels where they crowd.
        const rowAt = (stride: number): RowTick[] | undefined => {
            const out: RowTick[] = [];
            for (let index = 0; index < rowTicks.length; index += stride) {
                const value = rowTicks[index];
                const pattern = rowPattern(value, out.at(-1)?.value);
                const width = textWidth(format(pattern)(new Date(value)));
                const left = Math.min(Math.max(position(value) - width / 2, lo), hi - width);
                const previous = out[out.length - 1];
                if (previous && left < previous.left + previous.width + gap) return undefined;
                out.push({ value, pattern, width, left });
            }
            return out;
        };
        let row: RowTick[] | undefined;
        for (let stride = 1; stride <= rowTicks.length && !row; stride++) row = rowAt(stride);
        if (!row?.length) return;
        let periodEnd = -Infinity;
        let lastPeriod = NaN;
        let shownYear = NaN;
        for (const [index, tick] of row.entries()) {
            const date = new Date(tick.value);
            const period = +parent.floor(date);
            if (index > 0 && period === lastPeriod) continue;
            lastPeriod = period;
            const tickYear = +year.floor(date);
            for (const candidate of periodPatterns(index === 0 || tickYear !== shownYear)) {
                const width = textWidth(format(candidate)(date));
                if (tick.left >= periodEnd + gap && tick.left + Math.max(width, tick.width) <= hi) {
                    tick.period = candidate;
                    periodEnd = tick.left + width;
                    shownYear = tickYear;
                    break;
                }
            }
            if (index === 0 && !tick.period) return;
        }
        const key = 'toString(time(datum.value))';
        const lookup = `(${JSON.stringify(Object.fromEntries(row.map(tick =>
            [tick.value, tick.period ? [tick.pattern, tick.period] : [tick.pattern]])))})[${key}]`;
        const formatter = utc ? 'utcFormat' : 'timeFormat';
        const line = (index: number): string => `${formatter}(datum.value, ${lookup}[${index}])`;
        const centred = (tick: typeof row[number]): boolean =>
            !tick.period && Math.abs(tick.left - (position(tick.value) - tick.width / 2)) < 0.01;
        return {
            values: rowTicks.map(value => new Date(value).toISOString()),
            labels: Object.fromEntries(row.map(tick => {
                const date = new Date(tick.value);
                const text = format(tick.pattern)(date);
                return [tick.value, tick.period ? [text, format(tick.period)(date)] : text];
            })),
            labelExpr: `${lookup} ? (${lookup}[1] ? [${line(0)}, ${line(1)}] : ${line(0)}) : ''`,
            labelOverlap: false,
            labelFlush: false,
            stacked: true,
            offsets: Object.fromEntries(row.filter(tick => !centred(tick))
                .map(tick => [tick.value, Math.round((tick.left - position(tick.value)) * 10) / 10])),
        };
    }
}

/** The height a time axis's second row takes: one line of its labels, which Vega sets a font size and 2px apart. */
export function timeRowRoom(fontSize: number): number {
    return Math.ceil(fontSize + 2);
}

/**
 * Whether a horizontal time axis over `field` sets its periods on a second row: where the theme
 * asks for it (`stacked`), or where the automatic calendar plan prefers it.
 */
export function timeAxisStacks(inputs: {
    rows: readonly Record<string, unknown>[];
    field: string;
    semanticType: string | undefined;
    span: number;
    seam: number | undefined;
    fontSize: number;
    settings: Record<string, unknown>;
    timeContext: TimeContext | undefined;
    spacing?: TickSpacing;
}): boolean {
    if (inputs.timeContext === 'inline') return false;
    let start = Infinity;
    let end = -Infinity;
    let utc = true;
    for (const row of inputs.rows) {
        const value = row[inputs.field];
        if (value == null) continue;
        const date = new Date(value as string | number);
        const time = +date;
        if (!Number.isFinite(time)) continue;
        start = Math.min(start, time);
        end = Math.max(end, time);
        if (date.getUTCHours() || date.getUTCMinutes() || date.getUTCSeconds() || date.getUTCMilliseconds()) utc = false;
    }
    return planTemporalTicks({
        start, end, utc, semanticType: inputs.semanticType, span: inputs.span, vertical: false,
        settings: inputs.settings, fontSize: inputs.fontSize, seam: inputs.seam, timeContext: inputs.timeContext,
        ...(inputs.spacing ? { spacing: inputs.spacing } : {}),
    })?.stacked === true;
}

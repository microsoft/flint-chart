// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { wrapNote, balanceNote } from './annotation/style';
import { WRAP_COST } from './band-label-choice';
import { textWidth } from './text-width';

/**
 * What a line of header costs a grid, by the share of each row of panels it takes. A wrapped x axis
 * pays for its second line once; a grid pays for it over every row, so it is dearer: a line is worth
 * taking where many names are cut and by much, not for one long name among many.
 */
export const HEADER_LINE_COST = 0.5;

/** The lines each panel's name above it is set on, where some name takes more than one. */
export interface HeaderLines {
    field: string;
    /** Each name broken into its lines, by the name as Vega reads it (`'' + value`); one-line names are left out. */
    lines: Record<string, string[]>;
    /** The most lines a name takes: what every row of panels gives its header. */
    count: number;
    lineHeight: number;
}

/** A header's line cap as stated (a theme's `facets.header.lines`, a chart's `facetLabelLines`): 1–3 whole lines. */
export function headerLineCap(stated: unknown): number | undefined {
    if (typeof stated !== 'number' || !Number.isFinite(stated)) return undefined;
    return Math.max(1, Math.min(3, Math.round(stated)));
}

/** The line height a header label is stacked at. */
export function headerLineHeight(fontSize: number): number {
    return Math.ceil(fontSize * 1.2);
}

const CJK = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/;

/** The text of several lines run back onto one, a space between words but none beside a CJK character. */
function rejoin(lines: readonly string[]): string {
    return lines.reduce((out, line) => (!out ? line : CJK.test(out.slice(-1)) || CJK.test(line[0] ?? '') ? out + line : `${out} ${line}`), '');
}

/** The share of a name's text a reader loses, its lines cut at `width` (the last with an ellipsis). */
function lost(lines: readonly string[], width: number, fontSize: number, measure: (text: string) => number): number {
    const widths = lines.map(measure);
    const full = widths.reduce((sum, w) => sum + w, 0);
    if (full <= 0) return 0;
    const kept = widths.reduce((sum, w) => sum + (w <= width ? w : Math.max(0, width - fontSize)), 0);
    return Math.max(0, 1 - kept / full);
}

/**
 * The lines the panels' names take, up to `maxLines` each, none wider than `width`: broken evenly
 * where a name fits in the lines it is given, else filled from the first line and the rest run onto
 * the last, which Vega cuts at the label limit with an ellipsis. How many lines the grid gives its
 * headers is a cost, weighed over every name: the share of the names' text cut away, a small charge
 * for each name set on more lines, and the height every row of panels (`rowHeight`, its header
 * included) gives up for each line past the first. Undefined where one line is cheapest.
 */
export function planHeaderLines(inputs: {
    field: string; values: readonly unknown[]; width: number; fontSize: number; font?: string; fontWeight?: string | number;
    maxLines: number; rowHeight: number;
}): HeaderLines | undefined {
    const { field, values, width, fontSize, font, fontWeight, maxLines, rowHeight } = inputs;
    if (maxLines < 2 || !(width > 0)) return undefined;
    const measure = (text: string) => textWidth(text, fontSize, font, fontWeight ?? 'normal');
    const lineHeight = headerLineHeight(fontSize);
    const names = [...new Set(values.map((value) => String(value)))];
    if (!names.length) return undefined;
    const setOn = (cap: number) => {
        const lines: Record<string, string[]> = {};
        let count = 1;
        let loss = 0;
        let wrapped = 0;
        for (const value of names) {
            const name = value.replace(/\s*\n\s*/g, ' ');
            if (measure(name) <= width) continue;
            const greedy = wrapNote(name, width, measure);
            const broken = cap < 2 ? [name]
                : greedy.length <= cap ? balanceNote(name, width, measure)
                : [...greedy.slice(0, cap - 1), rejoin(greedy.slice(cap - 1))];
            loss += lost(broken, width, fontSize, measure);
            if (broken.length < 2) continue;
            lines[value] = broken;
            wrapped += 1;
            count = Math.max(count, broken.length);
        }
        const room = (count - 1) * lineHeight / Math.max(1, rowHeight + (count - 1) * lineHeight);
        return { lines, count, cost: loss / names.length + WRAP_COST * wrapped / names.length + HEADER_LINE_COST * room };
    };
    let best = setOn(1);
    for (let cap = 2; cap <= maxLines; cap++) {
        const tried = setOn(cap);
        if (tried.count === cap && tried.cost < best.cost - 1e-9) best = tried;
    }
    return best.count > 1 ? { field, lines: best.lines, count: best.count, lineHeight } : undefined;
}

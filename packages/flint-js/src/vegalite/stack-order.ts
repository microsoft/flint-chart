// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import type { StackOrder } from '../core/theme/types';

/**
 * The order a chart's series stack in, from the base outward (`marks.stackOrder`), and the pass that
 * states it on every stacked layer. Vega-Lite stacks a nominal colour's first value on top of a
 * vertical stack, so its key read top-down matches; most guides put colour 1 on the baseline instead,
 * with the key in the same order (`firstAtBase`, the default). One sequence is stated on the bars or
 * areas, their value labels and band labels alike, so every layer stacks the same way.
 */

const STACKED_MARKS = new Set(['bar', 'area']);

type Encoding = Record<string, any>;

function markTypeOf(mark: unknown): string | undefined {
    return typeof mark === 'string' ? mark : (mark as any)?.type;
}

/** The measure channel a unit stacks along, where it stacks from a base: not centred, not switched off. */
function stackedMeasure(enc: Encoding, type: string | undefined): 'x' | 'y' | undefined {
    for (const channel of ['y', 'x'] as const) {
        const e = enc[channel];
        if (!e || (e.type !== 'quantitative' && !e.aggregate)) continue;
        const other = enc[channel === 'y' ? 'x' : 'y'];
        if (other && other.type === 'quantitative' && !other.aggregate && e.stack === undefined) continue;
        const stack = e.stack;
        if (stack === null || stack === false || stack === 'none' || stack === 'center') return undefined;
        // A bar or area stacks by default; a text layer only where it is told to ride the stack.
        if (stack === undefined && !STACKED_MARKS.has(type ?? '')) return undefined;
        return channel;
    }
    return undefined;
}

/** Whether a unit carries the series: on its colour, or among its detail fields. */
function carriesSeries(enc: Encoding, field: string): boolean {
    if (enc.color?.field === field || enc.fill?.field === field) return true;
    const detail = Array.isArray(enc.detail) ? enc.detail : enc.detail ? [enc.detail] : [];
    return detail.some((d: any) => d?.field === field);
}

/** The series in the colour scale's order: its stated domain, its stated sort, else sorted as Vega-Lite sorts them. */
export function seriesDomain(color: Encoding | undefined, rows: readonly any[]): unknown[] {
    if (!color?.field) return [];
    if (Array.isArray(color.scale?.domain) && color.scale.domain.length) return color.scale.domain;
    if (Array.isArray(color.sort)) return color.sort;
    const values = [...new Set((rows ?? []).map((row) => row?.[color.field]).filter((v) => v !== undefined && v !== null))];
    if (color.sort === null) return values;
    const sorted = values.sort((a, b) => (String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0));
    return color.sort === 'descending' ? sorted.reverse() : sorted;
}

/**
 * The series from the base of the stack outward. `largestAtBase` ranks them by their value at the
 * first point along the run (the earliest date, the first category), ties keeping the colour order.
 */
export function stackSequence(
    order: StackOrder | undefined,
    domain: readonly unknown[],
    rows: readonly any[],
    fields?: { series: string; measure?: string; run?: string },
): unknown[] {
    const list = [...domain];
    if (order === 'firstOnTop') return list.reverse();
    if (order !== 'largestAtBase' || !fields?.measure || !fields.run) return list;
    const runs = (rows ?? []).map((row) => row?.[fields.run!]).filter((v) => v !== undefined && v !== null);
    if (!runs.length) return list;
    // The first point along the run: the least number or date, else the first category the rows give.
    const at0 = (v: unknown) => (typeof v === 'number' ? v : v instanceof Date ? +v : Date.parse(String(v)));
    const keys = runs.map(at0);
    const first = keys.every(Number.isFinite) ? runs[keys.indexOf(Math.min(...keys))] : runs[0];
    const at = new Map<unknown, number>();
    for (const row of rows ?? []) {
        if (String(row?.[fields.run]) !== String(first)) continue;
        const value = Number(row?.[fields.measure]);
        if (!Number.isFinite(value)) continue;
        const key = row?.[fields.series];
        at.set(String(key), (at.get(String(key)) ?? 0) + value);
    }
    return list
        .map((value, index) => ({ value, index, size: at.get(String(value)) ?? 0 }))
        .sort((a, b) => b.size - a.size || a.index - b.index)
        .map((entry) => entry.value);
}

/** The units of a spec, each with the encoding it inherits merged under its own. */
function units(spec: any, visit: (node: any, merged: Encoding) => void, inherited: Encoding = {}): void {
    if (!spec || typeof spec !== 'object') return;
    const merged = { ...inherited, ...(spec.encoding ?? {}) };
    if (spec.mark) visit(spec, merged);
    for (const child of spec.layer ?? []) units(child, visit, merged);
    for (const key of ['vconcat', 'hconcat', 'concat'] as const) for (const child of spec[key] ?? []) units(child, visit, {});
    if (spec.spec) units(spec.spec, visit, merged);
}

/**
 * State the house's stack order on every stacked layer of the chart, and list a key read down
 * beside a vertical stack top-down, as the segments stand. Layers that state an order of their own
 * (an author's `order`, a template's) and centred stacks are left as they are.
 */
export function applyStackOrder(spec: any, order: StackOrder | undefined, rows: readonly any[]): void {
    let series: { field: string; color: Encoding; measure: 'x' | 'y'; enc: Encoding } | undefined;
    units(spec, (node, enc) => {
        const type = markTypeOf(node.mark);
        if (series || !STACKED_MARKS.has(type ?? '')) return;
        const color = enc.color?.field ? enc.color : enc.fill?.field ? enc.fill : undefined;
        if (!color || (color.type !== 'nominal' && color.type !== 'ordinal' && color.type !== undefined)) return;
        const measure = stackedMeasure(enc, type);
        if (!measure) return;
        series = { field: color.field, color, measure, enc };
    });
    if (!series) return;
    const { field, color, measure, enc } = series;
    const domain = seriesDomain(color, rows);
    if (domain.length < 2) return;
    const run = enc[measure === 'y' ? 'x' : 'y']?.field;
    const sequence = stackSequence(order, domain, rows, { series: field, measure: enc[measure]?.field, run });
    const calculate = { calculate: `indexof(${JSON.stringify(sequence)}, datum[${JSON.stringify(field)}])`, as: '__flintStackOrder' };
    units(spec, (node, merged) => {
        if (!carriesSeries(merged, field) || !stackedMeasure(merged, markTypeOf(node.mark))) return;
        const stated = merged.order;
        if (stated && !(stated.field === '__flintStackOrder')) return;
        node.transform = [...(node.transform ?? []).filter((t: any) => t?.as !== '__flintStackOrder'), calculate];
        node.encoding = { ...(node.encoding ?? {}), order: { field: '__flintStackOrder', type: 'quantitative', sort: 'ascending' } };
    });
    // A key listed down beside a vertical stack reads top-down, as the segments stand; a key in a
    // row, or beside a horizontal stack, reads from the base outward.
    if (measure !== 'y' || color.legend === null || color.legend === false) return;
    const legend = color.legend ?? {};
    const orient = legend.orient ?? spec.config?.legend?.orient ?? 'right';
    const direction = legend.direction ?? spec.config?.legend?.direction
        ?? (orient === 'left' || orient === 'right' ? 'vertical' : 'horizontal');
    const listedDown = direction === 'vertical' || legend.columns === 1;
    if (!listedDown || legend.values !== undefined) return;
    color.legend = { ...legend, values: [...sequence].reverse() };
}

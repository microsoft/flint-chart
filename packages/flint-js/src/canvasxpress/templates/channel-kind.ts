// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * Channel semantic-kind classifier shared by the CanvasXpress templates.
 *
 * Flint already resolves each channel's encoding type (`channelSemantics[ch].type`
 * = quantitative | nominal | ordinal | temporal). Templates that assume a channel
 * is numeric — e.g. plotting it on a value axis — silently mis-render when the
 * bound field is actually categorical (CanvasXpress even date-parses category
 * strings, producing a blank `0-01-01` axis). Branching on the kind lets a
 * template pick the right native CanvasXpress shape instead.
 *
 * This is the systematic version of the per-template data-reshaping the backend
 * contract calls for: read the semantics, don't assume the axis is a number.
 */

import { InstantiateContext, LayoutDeclaration, OverflowStrategy } from '../../core/types';

/** A coarse kind used to choose the native CanvasXpress treatment for a channel. */
export type ChannelKind = 'numeric' | 'categorical' | 'temporal';

/**
 * Classify the field bound to `channel` into a coarse kind, or `undefined` when
 * the channel is not bound.
 *
 * @param ctx     The template instantiate context.
 * @param channel The channel name (e.g. 'x', 'y', 'size').
 * @returns 'numeric' (quantitative), 'temporal', 'categorical' (nominal/ordinal), or undefined.
 * @public
 */
export function channelKind(ctx: InstantiateContext, channel: string): ChannelKind | undefined {
    const type = ctx.channelSemantics?.[channel]?.type;
    if (!type) return undefined;
    if (type === 'quantitative') return 'numeric';
    if (type === 'temporal') return 'temporal';
    return 'categorical'; // nominal | ordinal
}

/**
 * True when the channel is bound to a categorical (nominal/ordinal) field.
 *
 * @param ctx     The template instantiate context.
 * @param channel The channel name.
 * @returns Whether the bound field is categorical.
 * @public
 */
export function isCategorical(ctx: InstantiateContext, channel: string): boolean {
    return channelKind(ctx, channel) === 'categorical';
}

/** Resolve a channel's field name from a raw encoding (string or { field }). @public */
export function encodingField(encoding: unknown): string | undefined {
    if (typeof encoding === 'string') return encoding;
    if (encoding && typeof encoding === 'object' && 'field' in (encoding as any)) {
        return (encoding as any).field;
    }
    return undefined;
}

/** Distinct values of `field`, in first-seen order; a canonical order (months, weekdays) wins when given. */
export function extractCategories(table: any[], field: string, ordinalSortOrder?: string[]): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const row of table) {
        const key = String(row[field]);
        if (!seen.has(key)) { seen.add(key); out.push(key); }
    }
    if (ordinalSortOrder && ordinalSortOrder.length > 0) {
        const rank = new Map(ordinalSortOrder.map((v, i) => [String(v), i]));
        out.sort((a, b) => {
            const ia = rank.get(a);
            const ib = rank.get(b);
            if (ia !== undefined && ib !== undefined) return ia - ib;
            if (ia !== undefined) return -1;
            if (ib !== undefined) return 1;
            return 0;
        });
    }
    return out;
}

/**
 * Display order of the categories on a banded channel: the channel's canonical
 * order, the Sort action (`sortBy` a measure channel + `sortOrder`), or data
 * order. Dates on a band run in time order. Same contract as the other
 * backends' `resolveCategoryOrder`.
 * @public
 */
export function categoryOrder(ctx: InstantiateContext, channel: string): string[] {
    const cs = ctx.channelSemantics?.[channel];
    const field = cs?.field;
    if (!field) return [];
    const base = extractCategories(ctx.table, field, cs.ordinalSortOrder);
    if (cs.type === 'temporal') {
        const time = (v: string) => { const t = Date.parse(v); return Number.isNaN(t) ? Number(v) : t; };
        return [...base].sort((a, b) => time(a) - time(b));
    }
    const enc = ctx.encodings?.[channel];
    const sortByField = enc?.sortBy ? ctx.channelSemantics?.[enc.sortBy]?.field : undefined;
    if (!sortByField) return base;
    const total = new Map<string, number>();
    for (const row of ctx.table) {
        const v = Number(row[sortByField]);
        if (Number.isFinite(v)) total.set(String(row[field]), (total.get(String(row[field])) ?? 0) + v);
    }
    const dir = enc?.sortOrder === 'ascending' ? 1 : -1;
    return [...base].sort((a, b) => dir * ((total.get(a) ?? 0) - (total.get(b) ?? 0)));
}

/** The engine's default qualitative palette, for a template that must name colours itself. */
export const CX_PALETTE = [
    '#0ab0db', '#fe6969', '#fed385', '#47db0a', '#9e0adb', '#ff7d00', '#ffa2c0', '#a0d7e7',
    '#63b5e5', '#f9a7a7', '#fef0c7', '#83e16f', '#c763e5', '#ffb347', '#ffc1d3', '#bfe2ed',
];

const keepEveryValue: OverflowStrategy = (_channel, _field, uniqueValues) => uniqueValues;

/**
 * Layout mode for a chart whose marks the engine places itself (networks, sets,
 * matrices, packed shapes). Its x and y name items rather than axes, so no value
 * is dropped to fit an axis and the canvas keeps its designed size.
 * @public
 */
export function engineLayout(): LayoutDeclaration {
    return { axisFlags: {}, overflowStrategy: keepEveryValue };
}

/** Whether a template declared {@link engineLayout}. @public */
export function isEngineLayout(declaration: LayoutDeclaration): boolean {
    return declaration.overflowStrategy === keepEveryValue;
}

/** The facet fields bound to a chart, and the panel grid they make. */
export interface FacetBinding {
    /** Fields to segregate by: row first, then column. */
    fields: string[];
    /** CanvasXpress `layoutTopology`, "ROWSxCOLS". */
    topology: string;
}

/**
 * Read the row/column facet channels. A row and a column together make a
 * rows × columns grid; a column alone wraps into a near-square grid (or
 * `facetColumns`); a row alone stacks.
 * @public
 */
export function facetBinding(ctx: InstantiateContext): FacetBinding | undefined {
    const encs = (ctx.encodings as any) || {};
    const column = ctx.channelSemantics?.column?.field ?? encodingField(encs.column);
    const row = ctx.channelSemantics?.row?.field ?? encodingField(encs.row);
    if (!column && !row) return undefined;
    const count = (field: string) => new Set(ctx.table.map((r: any) => String(r[field]))).size;
    if (column && row && column !== row) {
        return { fields: [row, column], topology: count(row) + 'X' + count(column) };
    }
    const field = (column || row) as string;
    const facetColumns = Number((ctx.chartProperties as any)?.facetColumns) || undefined;
    return { fields: [field], topology: facetLayoutTopology(count(field), !!column, facetColumns) };
}

/**
 * Config that splits a chart into one panel per facet value. `by` names what
 * the facet annotation is attached to: `'samples'` (`data.x`) or `'variables'`
 * (`data.z`). Panels share their axis scales.
 * @public
 */
export function facetConfig(facet: FacetBinding, by: 'samples' | 'variables'): Record<string, unknown> {
    return {
        [by === 'samples' ? 'segregateSamplesBy' : 'segregateVariablesBy']: facet.fields,
        layoutTopology: facet.topology,
        layoutAdjust: false,
        stripTextColor: 'rgb(0,0,0)',
        stripBackgroundColor: 'rgb(255,255,255)',
    };
}

/**
 * Value-axis floor from the shared zero-baseline decision: `{ [key]: 0 }` when
 * the core decided the channel starts at zero and no value is negative.
 * `key` is the engine's axis-minimum key for that axis (`setMinX` / `setMinY`).
 * @public
 */
export function zeroBaseline(ctx: InstantiateContext, channel: string, key: 'setMinX' | 'setMinY'): Record<string, number> {
    const cs = ctx.channelSemantics?.[channel];
    if (!cs?.zero?.zero) return {};
    const anyNegative = ctx.table.some((row: any) => Number(row[cs.field]) < 0);
    return anyNegative ? {} : { [key]: 0 };
}

/**
 * CanvasXpress `layoutTopology` ("ROWSxCOLS") for `nGroups` panels of one facet field.
 * @public
 */
export function facetLayoutTopology(nGroups: number, isColumn: boolean, facetColumns?: number): string {
    const cols = facetColumns
        || (isColumn ? (nGroups <= 4 ? nGroups : Math.ceil(Math.sqrt(nGroups))) : 1);
    const rows = Math.max(1, Math.ceil(nGroups / Math.max(1, cols)));
    return rows + 'X' + cols;
}

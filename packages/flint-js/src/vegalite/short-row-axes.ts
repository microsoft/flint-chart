// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import type { LayoutPlan } from '../core/plan';

/** The least px between two neighbouring panel headers. */
const HEADER_GAP = 6;

/** Every x encoding with an axis under a view, through its layers. */
function xAxesOf(node: any, out: any[] = []): any[] {
    const x = node?.encoding?.x;
    if (x?.field && x.axis !== null && x.axis !== false) out.push(x);
    for (const layer of node?.layer ?? []) xAxesOf(layer, out);
    return out;
}

/**
 * A wrapped grid whose last row is short draws its shared x axis under each column's own last panel,
 * not at the grid's foot under the empty slots. Vega-Lite sets a wrapped facet's shared axis in one
 * row of footers at the foot, so each panel takes its own axis (one shared scale still), drawn whole
 * only on the panels last in their column and set to nothing on the rest: no labels, ticks or line,
 * and a zero font for its labels and title. The grid is laid out by its plots alone (`bounds: flush`),
 * so no row grows for an axis: those under the row above the short one hang into its empty slots.
 * Flush bounds no longer count the header over each row, so the plan's row gap keeps it.
 */
export function vlLabelShortRowColumns(spec: any, plan: LayoutPlan['shortRowAxes']): void {
    if (!plan || !spec) return;
    if (!spec.facet && spec.encoding?.facet) toFacetOperator(spec);
    const facet = spec.facet;
    if (!facet || facet.field !== plan.field || !spec.spec || typeof spec.columns !== 'number') return;
    // The panels are drawn in the order the plan read them: the data's, unless the facet sorts them.
    if (facet.sort !== null && facet.sort !== undefined && !Array.isArray(facet.sort)) return;
    if (spec.resolve?.axis?.x === 'independent' || spec.resolve?.scale?.x === 'independent') return;
    const axes = xAxesOf(spec.spec);
    if (!axes.length) return;
    const labelled = Array.isArray(facet.sort)
        ? facet.sort.slice(Math.max(0, facet.sort.length - spec.columns))
        : plan.labelled;
    const show = `indexof(${JSON.stringify(labelled.map(String))}, '' + parent[${JSON.stringify(plan.field)}]) >= 0`;
    const on = (value: unknown, off: unknown) => ({ expr: `${show} ? ${JSON.stringify(value)} : ${JSON.stringify(off)}` });
    const config = spec.config?.axisX ?? {};
    const axisConfig = spec.config?.axis ?? {};
    const own = (axis: any, key: string, fallback: number) => {
        const value = axis?.[key] ?? config[key] ?? axisConfig[key];
        return typeof value === 'number' ? value : fallback;
    };
    for (const x of axes) {
        const axis = x.axis ?? {};
        const title = axis.title !== undefined ? axis.title : x.title !== undefined ? x.title : x.field;
        x.axis = {
            ...axis,
            labelFontSize: on(own(axis, 'labelFontSize', 10), 0),
            labelPadding: on(own(axis, 'labelPadding', 2), 0),
            tickSize: on(own(axis, 'tickSize', 5), 0),
            domainOpacity: on(own(axis, 'domainOpacity', 1), 0),
            ...(typeof title === 'string' && title ? {
                title: { expr: `${show} ? ${JSON.stringify(title)} : ''` },
                titleFontSize: on(own(axis, 'titleFontSize', 11), 0),
                titlePadding: on(own(axis, 'titlePadding', 4), 0),
            } : {}),
        };
    }
    spec.resolve = { ...spec.resolve, axis: { ...spec.resolve?.axis, x: 'independent' } };
    const configured = spec.config?.facet?.spacing;
    const gapOf = (side: 'row' | 'column') => (typeof spec.spacing === 'number' ? spec.spacing : spec.spacing?.[side])
        ?? (typeof configured === 'number' ? configured : configured?.[side]) ?? 20;
    // Flush bounds no longer widen a column for its header: each header is held to its own column.
    const panelWidth = typeof spec.spec.width === 'number' ? spec.spec.width : spec.config?.view?.continuousWidth;
    const column = gapOf('column');
    if (typeof panelWidth === 'number') {
        const limit = Math.max(1, panelWidth + column - HEADER_GAP);
        const header = spec.config?.headerFacet ?? {};
        spec.config = { ...spec.config, headerFacet: { ...header, labelLimit: Math.min(header.labelLimit ?? Infinity, limit) } };
    }
    // The row gap the plan sets already keeps the headers' room, which flush bounds stop counting.
    spec.spacing = { row: gapOf('row'), column };
    spec.bounds = 'flush';
}

/** A single view faceted by its `facet` encoding as the facet operator, which this pass rewrites. */
function toFacetOperator(spec: any): void {
    const { facet, ...rest } = spec.encoding;
    if (!facet || spec.layer) return;
    const { columns, ...field } = facet;
    spec.facet = field;
    if (typeof columns === 'number') spec.columns = columns;
    const inner: any = { encoding: rest };
    for (const key of ['mark', 'width', 'height', 'params', 'projection', 'view']) {
        if (spec[key] !== undefined) { inner[key] = spec[key]; delete spec[key]; }
    }
    delete spec.encoding;
    spec.spec = inner;
}

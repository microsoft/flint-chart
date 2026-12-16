// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress native-spec types and shared data builders.
 *
 * A CanvasXpress chart is instantiated from a plain object:
 *     new CanvasXpress(targetId, { graphType, data, config, events?, afterRender? })
 * so the backend's job is to produce `CanvasXpressSpec` — the second argument,
 * minus the DOM target, which the renderer (`mountChart`) supplies.
 *
 * CanvasXpress's primary data model is a "y-matrix":
 *     data.y = { vars, smps, data }
 *       smps  — column keys   (the shared category axis, e.g. x values)
 *       vars  — row keys      (the series, e.g. one per color group)
 *       data  — vars.length × smps.length matrix of measures
 * This maps cleanly onto Flint's channel model: the banded axis supplies `smps`,
 * the `color`/`group` channel supplies `vars`, and the measure fills the matrix.
 */

import { ChannelSemantics, ChartEncoding } from '../core/types';
import { resolveDisplayAggregate } from '../core/field-semantics';

/** The object handed to `new CanvasXpress(target, spec)`, minus the DOM target. */
import type { BackendCanvasFit } from '../core/backend-frame';

export interface CanvasXpressSpec {
    /** CanvasXpress graph type, e.g. 'Bar', 'Line', 'Area', 'Scatter2D'. */
    graphType: string;
    /** CanvasXpress data block (y-matrix form for most Cartesian charts). */
    data: CanvasXpressData;
    /** CanvasXpress config block (axis titles, orientation, theme, …). */
    config: Record<string, any>;
    /** Optional event handlers (click/dblclick/mousemove/mouseout). */
    events?: Record<string, string>;
    /** Optional post-render hook source. */
    afterRender?: unknown[];

    // ---- Internal metadata, mirroring the ECharts backend's `_*` keys. ----
    /** Warnings surfaced by the shared pipeline (see assembleCanvasXpress). */
    _warnings?: unknown[];
    /** Row count after overflow filtering, for parity with ecOption._dataLength. */
    _dataLength?: number;
    /** Canvas size from the shared layout, in CSS px. The renderer draws at this size. */
    _width?: number;
    _height?: number;
    /** The chart-type and arrange choices this input offers. */
    _transform?: unknown;
    _canvasFit?: BackendCanvasFit;
    /** Labelled rows the engine stacks in its own layout, and the share of the canvas height they get. */
    _labelRows?: { count: number; share: number };
}

/**
 * CanvasXpress y-matrix data block — Cartesian charts (bar/line/area/scatter/
 * heatmap/dotplot/statistical). `z` carries the per-point (per-var) legend
 * annotations (colour/size/shape/facet) the scatter and statistical templates emit.
 */
export interface CanvasXpressMatrixData {
    y: {
        vars: string[];
        smps: string[];
        data: (number | null)[][];
        /** Parallel matrix some configs read by name (e.g. `sizeByData: 'data2'`). */
        data2?: (number | null)[][];
    };
    /** Optional per-sample annotations (facet / grouping / stage values). */
    x?: Record<string, (string | number | null)[]>;
    /** Optional per-variable (per-point) annotations driving colorBy/sizeBy/shapeBy. */
    z?: Record<string, (string | number | null)[]>;
}

/** Venn data block (Venn Diagram template). */
export interface CanvasXpressVennData {
    venn: { data: Record<string, number>; legend?: Record<string, string> };
}

/** Node/edge data block (Network Graph template). */
export interface CanvasXpressNetworkData {
    nodes: unknown[];
    edges: unknown[];
}

/** Track data block (Genome Browser template). */
export interface CanvasXpressGenomeData {
    tracks: unknown[];
}

/**
 * The `data` block handed to the engine. A discriminated union over the shapes the
 * templates actually emit: the y-matrix form (most charts), plus the self-describing
 * Venn/Network/Genome forms that have no `y` matrix. Narrow on the present key
 * (`'y' in data`, `'venn' in data`, `'nodes' in data`, `'tracks' in data`).
 */
export type CanvasXpressData =
    | CanvasXpressMatrixData
    | CanvasXpressVennData
    | CanvasXpressNetworkData
    | CanvasXpressGenomeData;

/**
 * Distinct values of `field` across the table, in encounter order.
 * Mirrors ECharts' extractCategories without its sort/order plumbing (deferred).
 */
export function distinctValues(table: any[], field: string): string[] {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const row of table) {
        const key = String(row[field]);
        if (!seen.has(key)) {
            seen.add(key);
            out.push(key);
        }
    }
    return out;
}

/**
 * The reduce op `buildYMatrix` should use for a measure channel: the measure's
 * semantic display aggregate — additive types (counts, amounts) sum, intensive
 * types (rates, ratios, temperatures) average — falling back to `'sum'` when the
 * channel carries no measure semantics. Thin wrapper over `resolveDisplayAggregate`
 * so bar/line/area resolve the collision reduction identically.
 *
 * @param measure  The measure channel's resolved semantics (e.g. `channelSemantics.y`).
 * @param encoding The measure channel's user encoding, for its declared `aggregate`.
 * @returns `'sum'` or `'average'`.
 * @public
 */
export function resolveMatrixReduce(
    measure: ChannelSemantics | undefined,
    encoding?: ChartEncoding,
): 'sum' | 'average' {
    return resolveDisplayAggregate(measure, encoding?.aggregate) ?? 'sum';
}

/** Numeric cell value, or null when the raw value is missing or not a number. */
function toCell(raw: unknown): number | null {
    const num = raw == null || raw === '' ? null : Number(raw);
    return num == null || Number.isNaN(num) ? null : num;
}

/** Fill a vars × smps matrix from rows, reducing rows that share a cell. */
function fillMatrix(
    table: any[],
    rowOf: (row: any) => number | undefined,
    colOf: (row: any) => number | undefined,
    valueField: string,
    nRows: number,
    nCols: number,
    reduce: 'sum' | 'average',
): (number | null)[][] {
    const matrix: (number | null)[][] = Array.from({ length: nRows }, () => new Array(nCols).fill(null));
    const counts: number[][] = Array.from({ length: nRows }, () => new Array(nCols).fill(0));
    for (const row of table) {
        const ri = rowOf(row);
        const ci = colOf(row);
        const num = toCell(row[valueField]);
        if (ri == null || ci == null || num == null) continue;
        const prev = matrix[ri][ci];
        matrix[ri][ci] = prev == null ? num : prev + num;
        counts[ri][ci] += 1;
    }
    if (reduce === 'average') {
        for (let ri = 0; ri < nRows; ri++) {
            for (let ci = 0; ci < nCols; ci++) {
                const n = counts[ri][ci];
                if (n > 1 && matrix[ri][ci] != null) matrix[ri][ci] = (matrix[ri][ci] as number) / n;
            }
        }
    }
    return matrix;
}

/**
 * Build a y-matrix from tabular rows.
 *
 * @param table         Data rows (ctx.table).
 * @param categoryField Field whose values become `smps` (the banded axis).
 * @param valueField    Field whose values fill the matrix (the measure).
 * @param seriesField   Optional field whose values become `vars` (the color/group split);
 *                      when absent, a single row keyed by `valueField` is produced.
 * @param reduce        How several rows on one (series, category) cell combine:
 *                      `'sum'` (additive measures) or `'average'` (intensive ones).
 * @param categories    The `smps` in display order; defaults to data order.
 * @returns A y-matrix, nulls where a (series, category) pair is absent.
 */
export function buildYMatrix(
    table: any[],
    categoryField: string,
    valueField: string,
    seriesField?: string,
    reduce: 'sum' | 'average' = 'sum',
    categories?: string[],
): CanvasXpressMatrixData {
    const smps = categories ?? distinctValues(table, categoryField);
    const smpIndex = new Map(smps.map((s, i) => [s, i]));
    const vars = seriesField ? distinctValues(table, seriesField) : [valueField];
    const varIndex = new Map(vars.map((v, i) => [v, i]));
    const data = fillMatrix(
        table,
        (row) => (seriesField ? varIndex.get(String(row[seriesField])) : 0),
        (row) => smpIndex.get(String(row[categoryField])),
        valueField, vars.length, smps.length, reduce,
    );
    return { y: { vars, smps, data } };
}

/**
 * Build a y-matrix for a faceted chart. The categories stay one shared `smps`
 * axis; each (series, facet panel) pair is one `vars` row, and the panel and
 * series values ride as per-variable `z` annotations, so the caller splits
 * panels with `segregateVariablesBy` and colours with `colorBy`.
 *
 * @param table         Data rows.
 * @param categoryField Field whose values label the banded axis (`smps`).
 * @param valueField    Measure field filling the matrix.
 * @param seriesField   Optional color/group field; one row per value in each panel.
 * @param facetFields   Fields that split the rows into panels.
 * @param reduce        How rows sharing a cell combine.
 * @param categories    The `smps` in display order; defaults to data order.
 * @returns A y-matrix with `z[facetField]` (and `z[seriesField]`) annotations.
 * @public
 */
export function buildPanelMatrix(
    table: any[],
    categoryField: string,
    valueField: string,
    seriesField: string | undefined,
    facetFields: string[],
    reduce: 'sum' | 'average' = 'sum',
    categories?: string[],
): CanvasXpressMatrixData {
    const smps = categories ?? distinctValues(table, categoryField);
    const smpIndex = new Map(smps.map((s, i) => [s, i]));

    const keyOf = (row: any) => [
        seriesField ? String(row[seriesField]) : '',
        ...facetFields.map((f) => String(row[f])),
    ].join('\u0001');
    const varIndex = new Map<string, number>();
    const vars: string[] = [];
    const z: Record<string, string[]> = {};
    for (const f of facetFields) z[f] = [];
    if (seriesField && !z[seriesField]) z[seriesField] = [];
    for (const row of table) {
        const key = keyOf(row);
        if (varIndex.has(key)) continue;
        varIndex.set(key, vars.length);
        const panel = facetFields.map((f) => String(row[f])).join(', ');
        vars.push(seriesField ? String(row[seriesField]) + ' (' + panel + ')' : panel);
        for (const f of facetFields) z[f].push(String(row[f]));
        if (seriesField && !facetFields.includes(seriesField)) z[seriesField].push(String(row[seriesField]));
    }

    const data = fillMatrix(
        table,
        (row) => varIndex.get(keyOf(row)),
        (row) => smpIndex.get(String(row[categoryField])),
        valueField, vars.length, smps.length, reduce,
    );
    return { y: { vars, smps, data }, z };
}

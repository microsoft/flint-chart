// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * Vega-Lite Slope Chart (slopegraph) template.
 *
 * A slopegraph draws one straight line **per category** connecting that
 * category's value at **two periods** (e.g. "2019" → "2024"), or at a few
 * (2000 → 2010 → 2020), with a point marker at each period. The read is the slope/direction of change and the
 * crossovers between categories — it is the 2-point value-change cousin of the
 * Bump Chart (multi-period ranking), so this template mirrors bump.ts wherever
 * practical.
 *
 * Contract:
 *   x      — period, rendered as a *discrete band* axis, one position per
 *            period (usually two). Temporal / numeric period fields are
 *            converted to ordered ordinal categories so the periods always sit
 *            at equally-spaced columns (the slope, not the gap, carries meaning).
 *            Values are printed at the first and last periods only.
 *   y      — value (quantitative position).
 *   color  — category → one line per value (legend).
 *   detail — category → one line per value (no legend); used when the lines
 *            should not be color-coded.
 *
 * The line is always straight (interpolate: linear — never monotone/smooth) and
 * shows points at both ends unless `showPoints` is off.
 *
 * Drawn as parallel axes, not as a line chart: each period is a vertical axis
 * of its own (a guide at its column), and where the ends carry their values
 * (`showText`) the value ruler and its grid go — the numbers are read where the
 * lines meet each axis. The labels then stand in a column beside each axis,
 * packed apart so none overlaps; where a column is too crowded to name every
 * line, the biggest changes are named first and the rest stay unnamed context.
 * The value scale is still one scale for both axes, so the slopes compare.
 */

import { ChartTemplateDef, ChartPropertyDef, type InstantiateContext } from '../../core/types';
import { skeletonStructure } from '../../core/structure';
import { resolveDiscreteType } from '../../core/axis-detection';
import { defaultBuildEncodings } from './utils';
import {
    fieldsFromEncodingChannels,
    firstDiscreteEncodingField,
    MUTED_HOVER_STROKE,
    resolveSeriesTarget,
} from '../../core/interaction-semantics';
import { annotationCandidates, presentAnnotationUpdate, transitionAnnotationText } from '../../interactive/presentation/annotation';

const isDiscrete = (type: string | undefined) =>
    type === 'nominal' || type === 'ordinal';

/**
 * Distinct values of `field` in `table`, ordered naturally: numerically when
 * every value parses as a number, chronologically when every value parses as a
 * date, otherwise in data-encounter order. Used to order the two period bands.
 */
function orderedDistinct(table: any[], field: string): any[] {
    const seen = new Map<string, any>();
    for (const row of table) {
        const v = row[field];
        if (v == null) continue;
        const key = String(v);
        if (!seen.has(key)) seen.set(key, v);
    }
    const values = [...seen.values()];
    if (values.length <= 1) return values;

    const allNumeric = values.every(v => typeof v === 'number' ||
        (typeof v === 'string' && v.trim() !== '' && !isNaN(Number(v))));
    if (allNumeric) {
        return [...values].sort((a, b) => Number(a) - Number(b));
    }
    const allDates = values.every(v => !isNaN(Date.parse(String(v))));
    if (allDates) {
        return [...values].sort((a, b) => Date.parse(String(a)) - Date.parse(String(b)));
    }
    return values;
}

/**
 * How far the two periods sit in from the plot edges, in steps, so the end points and their
 * value labels are not clipped (classic slopegraph framing): more when the ends carry labels.
 */
function periodInset(chartProperties: Record<string, any> | undefined): number {
    const labelled = chartProperties?.showText === true;
    const named = labelled && chartProperties?.showSeriesInLabel === true;
    return named ? 0.75 : labelled ? 0.55 : 0.4;
}

/** The air (px) the value scale leaves above the highest end and below the lowest. */
const VALUE_PADDING = 12;
/** One line of end label (px): the label's size and the air between two labels. */
const LABEL_LINE = 15;
/** How far (px) a label may stand from its line's end before the line goes unnamed. */
const MAX_LABEL_SHIFT = 2 * LABEL_LINE;

/** One line of the slopegraph: where it meets each axis (px from the plot's top) and how much it moved. */
export interface SlopeLine {
    key: string;
    ends: readonly [number, number];
    change: number;
    /** A line that must be named (a coloured one, past the palette): placed first, as far from its end as it takes. */
    required?: boolean;
}

/**
 * A column of labels, in order, none closer than `line` to the next: labels that would overlap are
 * merged into a run centred on where they want to be, and the run is kept inside [low, high].
 */
function packColumn(desired: readonly number[], line: number, low: number, high: number): number[] {
    const order = desired.map((at, index) => ({ at, index })).sort((a, b) => a.at - b.at || a.index - b.index);
    const runs: { members: typeof order; start: number }[] = [];
    const place = (run: { members: typeof order; start: number }) => {
        const mean = run.members.reduce((sum, member, j) => sum + member.at - j * line, 0) / run.members.length;
        run.start = Math.min(Math.max(mean, low), Math.max(low, high - (run.members.length - 1) * line));
    };
    for (const member of order) {
        const run = { members: [member], start: member.at };
        place(run);
        runs.push(run);
        while (runs.length > 1) {
            const previous = runs[runs.length - 2];
            const current = runs[runs.length - 1];
            if (previous.start + previous.members.length * line <= current.start) break;
            previous.members.push(...current.members);
            runs.pop();
            place(previous);
        }
    }
    const out = new Array<number>(desired.length);
    for (const run of runs) run.members.forEach((member, j) => { out[member.index] = run.start + j * line; });
    return out;
}

/**
 * Where each line's two labels stand, in px from the plot's top: a column beside each axis, no two
 * labels closer than `line`, all inside `height`, in the order the lines meet the axis. Required
 * lines are named first, wherever their column has room; then lines are named biggest change first
 * (the slopegraph's story) while a label can stand within `maxShift` of its line's end. A line is
 * named at both axes or at neither; the rest stay unnamed context.
 */
export function packSlopeLabels(
    lines: readonly SlopeLine[],
    height: number,
    line = LABEL_LINE,
    maxShift = MAX_LABEL_SHIFT,
): Map<string, [number, number]> {
    const taken: [number[], number[]] = [[], []];
    const low = line / 2;
    const high = Math.max(low, height - line / 2);
    const slot = (column: 0 | 1, desired: number, reach: number): number | undefined => {
        for (let offset = 0; offset <= reach; offset += 1) {
            for (const signed of offset === 0 ? [0] : [offset, -offset]) {
                const at = desired + signed;
                if (at < low || at > high) continue;
                if (taken[column].every((other) => Math.abs(other - at) >= line)) return at;
            }
        }
        return undefined;
    };
    const named: SlopeLine[] = [];
    const order = [...lines].sort((a, b) => Number(!!b.required) - Number(!!a.required)
        || Math.abs(b.change) - Math.abs(a.change) || a.ends[1] - b.ends[1]);
    for (const entry of order) {
        const reach = entry.required ? height : maxShift;
        const first = slot(0, entry.ends[0], reach);
        const last = first === undefined ? undefined : slot(1, entry.ends[1], reach);
        if (first === undefined || last === undefined) continue;
        taken[0].push(first);
        taken[1].push(last);
        named.push(entry);
    }
    // The names chosen, each column packed in the order its lines meet the axis.
    const firsts = packColumn(named.map((entry) => entry.ends[0]), line, low, high);
    const lasts = packColumn(named.map((entry) => entry.ends[1]), line, low, high);
    return new Map(named.map((entry, index) => [entry.key, [firsts[index], lasts[index]]]));
}

/** The field an end label's text is written to. */
const END_LABEL = '__slopeLabel';

/** The unit spec that draws the lines and its layers, at the top or under a facet. */
function slopeLayers(spec: any): { unit: any; layers: any[] } | undefined {
    const unit = Array.isArray(spec?.layer) ? spec : Array.isArray(spec?.spec?.layer) ? spec.spec : undefined;
    return unit ? { unit, layers: unit.layer } : undefined;
}

const lineLayerOf = (layers: any[]) => layers.find((layer) => (layer.mark?.type ?? layer.mark) === 'line');
const endLabelLayers = (layers: any[]) => layers.filter((layer) =>
    Array.isArray(layer.transform) && layer.transform.some((step: any) => step?.as === END_LABEL));

/**
 * Each period is an axis of its own, as in parallel coordinates: a guide down its column in the
 * ink of the house's axis labels, no floor line, no ticks and no frame around the plot. Where the
 * value scale is read off a ruler (the values are not printed), the ruler stands on the first
 * period's axis (the last, where the house puts its value axis on the right), with no grid across
 * the plot: the guide is its line. Written after the theme, which owns axis styling and otherwise
 * stands down gridlines on a two-position line axis.
 */
function drawPeriodAxes(spec: any, options: { mirror: boolean } = { mirror: true }): void {
    const unit = slopeLayers(spec)?.unit ?? (spec?.spec?.encoding || Array.isArray(spec?.spec?.layer) ? spec.spec : spec);
    const layers: any[] = Array.isArray(unit?.layer) ? unit.layer : unit ? [unit] : [];
    const config = (spec.config ??= {});
    // A box round the plot would draw a floor and a ceiling the slopes are not measured from.
    config.view = { ...(config.view ?? {}), stroke: null };
    // At half strength, so the lines stay in front.
    const ink = config.axisX?.labelColor ?? config.axis?.labelColor ?? '#888888';
    let inset: number | undefined;
    for (const layer of layers) {
        const x = layer.encoding?.x;
        if (!x?.field || x.axis === null) continue;
        // Each period's name heads its axis, flat: there is a column of room for it.
        const names = periodLabelExpr(Array.isArray(x.sort) ? x.sort : []);
        x.axis = {
            ...(x.axis ?? {}), grid: true, gridColor: ink, gridOpacity: 0.5, gridWidth: 1, gridDash: [], domain: false, ticks: false,
            labelAngle: 0, labelAlign: 'center', ...(names ? { labelExpr: names } : {}),
        };
        inset ??= periodAxisInset(unit, x);
    }
    // Where the values are printed the line draws no ruler, and no layer the house adds (a zero rule,
    // end dots) brings one back over the shared scale.
    const printed = layers.some((layer) => (layer.mark?.type ?? layer.mark) === 'line' && layer.encoding?.y?.axis === null);
    for (const layer of layers) {
        const y = layer.encoding?.y;
        if (!y || y.axis === null) continue;
        if (printed) layer.encoding.y = { ...y, axis: null };
        else if (inset !== undefined && y.field) y.axis = { ...(y.axis ?? {}), grid: false, domain: false, offset: -inset };
    }
    if (!printed && inset !== undefined && options.mirror) mirrorRuler(spec, inset);
}

/**
 * Period names as a reader says them: ISO dates as a year (all on 1 January), a month (all on the
 * 1st) or a day, in UTC so no time zone moves them; other names as they are. Read by the axis label's
 * value from two lists, so no date function is needed in the expression.
 */
function periodLabelExpr(periods: readonly unknown[]): string | undefined {
    const iso = /^\d{4}-\d{2}(-\d{2})?$/;
    if (!periods.length || !periods.every((period) => typeof period === 'string' && iso.test(period))) return undefined;
    const dates = periods.map((period) => new Date(`${String(period).slice(0, 7)}-${String(period).slice(8, 10) || '01'}T00:00:00Z`));
    if (dates.some((date) => Number.isNaN(date.getTime()))) return undefined;
    const month = (date: Date) => date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    const labels = dates.every((date) => date.getUTCMonth() === 0 && date.getUTCDate() === 1)
        ? dates.map((date) => String(date.getUTCFullYear()))
        : dates.every((date) => date.getUTCDate() === 1)
            ? dates.map((date) => `${month(date)} ${date.getUTCFullYear()}`)
            : dates.map((date) => `${month(date)} ${date.getUTCDate()}, ${date.getUTCFullYear()}`);
    return `${JSON.stringify(labels)}[indexof(${JSON.stringify(periods.map(String))}, datum.value)] || datum.label`;
}

/**
 * The value ruler again on the far axis (the last period's, or the first where the house keeps its
 * value axis on the right), facing out and untitled: on one scale it says nothing new, but a line
 * ending at the far axis is read where it ends. A chart of one plot only; Vega-Lite gives an encoding
 * one axis, so the ruler is a layer of no marks whose y axis is resolved apart over the shared scale.
 */
function mirrorRuler(spec: any, inset: number): void {
    if (spec.facet || spec.spec || spec.encoding?.column || spec.encoding?.row || spec.encoding?.facet) return;
    if (!Array.isArray(spec.layer)) {
        if (!spec.mark || !spec.encoding) return;
        const { mark, encoding, transform, params } = spec;
        spec.layer = [{ mark, encoding, ...(transform ? { transform } : {}), ...(params ? { params } : {}) }];
        delete spec.mark;
        delete spec.encoding;
        delete spec.transform;
        delete spec.params;
    }
    const line = lineLayerOf(spec.layer);
    const y = line?.encoding?.y;
    if (!y?.field || !y.axis || y.axis === null) return;
    const config = spec.config ?? {};
    const orient = y.axis.orient ?? config.axisY?.orient ?? config.axisQuantitative?.orient ?? config.axis?.orient ?? 'left';
    spec.layer.push({
        mark: { type: 'point', opacity: 0, size: 0 },
        transform: [{ filter: 'false' }],
        encoding: {
            y: {
                field: y.field, type: y.type, ...(y.scale ? { scale: y.scale } : {}),
                axis: { ...y.axis, orient: orient === 'right' ? 'left' : 'right', offset: -inset, title: null },
            },
        },
    });
    spec.resolve = { ...(spec.resolve ?? {}), axis: { ...(spec.resolve?.axis ?? {}), y: 'independent' } };
}

/**
 * How far (px) the first period's axis stands in from the plot's left edge (and the last from its
 * right): the point scale's outer padding, in steps, times the step.
 */
function periodAxisInset(unit: any, x: any): number | undefined {
    const padding = Number(x.scale?.padding);
    if (!(padding > 0)) return undefined;
    const periods = Array.isArray(x.sort) ? x.sort.length : Array.isArray(x.scale?.domain) ? x.scale.domain.length : 2;
    const width = unit?.width;
    const step = typeof width === 'number' ? width / Math.max(1, periods - 1 + 2 * padding)
        : width && typeof width === 'object' && Number(width.step) > 0 ? Number(width.step) : undefined;
    return step === undefined ? undefined : padding * step;
}

/**
 * Every point of a slopegraph is an end, so a house's end dots (`annotation.pointEmphasis`) would put
 * back the dots the author turned off with `showPoints: false`.
 */
function dropEndDots(spec: any): void {
    const unit = slopeLayers(spec)?.unit ?? (Array.isArray(spec?.spec?.layer) ? spec.spec : spec);
    if (!Array.isArray(unit?.layer)) return;
    unit.layer = unit.layer.filter((layer: any) => !(layer.__themeSynthetic && (layer.mark?.type ?? layer.mark) === 'point'
        && Array.isArray(layer.transform) && layer.transform.some((step: any) => Array.isArray(step?.window)
            && step.window.some((op: any) => op?.as === '__peFirst' || op?.as === '__peLast'))));
}

/**
 * The end labels in a column beside each axis, none over another (`packSlopeLabels`). Reads the value
 * scale the line layer will draw — its domain, padding and the plot's height — and places each label
 * through the same scale, so a label only moves where a neighbour needs the room. A line that cannot
 * be named at both axes keeps no label. Panels on independent scales keep labels at their points.
 */
function packEndLabels(spec: any, ctx: InstantiateContext, highlight?: Highlight): void {
    const found = slopeLayers(spec);
    if (!found) return;
    const line = lineLayerOf(found.layers);
    const labels = endLabelLayers(found.layers);
    const y = line?.encoding?.y;
    const x = line?.encoding?.x;
    if (!y?.field || !x?.field || !labels.length || labels.length > 2 || !Array.isArray(x.sort) || x.sort.length < 2) return;
    if (spec.resolve?.scale?.y === 'independent') return;
    const scale = y.scale ?? {};
    const domain: [number, number] | undefined = Array.isArray(scale.domain) && scale.domain.length === 2
        ? [Number(scale.domain[0]), Number(scale.domain[1])]
        : Number.isFinite(scale.domainMin) && Number.isFinite(scale.domainMax) ? [scale.domainMin, scale.domainMax] : undefined;
    const values = ctx.table.map((row) => Number(row?.[y.field])).filter(Number.isFinite);
    if (!values.length) return;
    const [lo, hi] = domain && domain.every(Number.isFinite) && domain[1] > domain[0]
        ? domain : [Math.min(...values), Math.max(...values)];
    if (!(hi > lo)) return;
    // Without a stated domain the scale is pinned to the data, unrounded, so its px are known.
    if (!domain) line.encoding.y.scale = { ...scale, nice: false, domain: [lo, hi] };
    const height = typeof found.unit.height === 'number' ? found.unit.height
        : typeof spec.height === 'number' ? spec.height : ctx.plot?.height ?? ctx.canvasSize.height;
    const padding = Number.isFinite(scale.padding) ? Number(scale.padding) : 0;
    const span = Math.max(1, height - 2 * padding);
    const toPx = (value: number) => padding + (hi - value) / (hi - lo) * span;
    const fromPx = (px: number) => hi - (px - padding) / span * (hi - lo);
    const fontSize = Number(labels[0].mark?.fontSize) || Number(spec.config?.text?.fontSize) || 11;

    const facetFields = [ctx.channelSemantics?.column?.field, ctx.channelSemantics?.row?.field]
        .filter((field): field is string => !!field);
    const seriesField = ctx.channelSemantics?.color?.field ?? ctx.channelSemantics?.detail?.field;
    const keyFields = [...facetFields, ...(seriesField ? [seriesField] : [])];
    const SEP = '\u0001';
    const keyOf = (row: any) => keyFields.map((field) => String(row?.[field])).join(SEP);
    const keyExpr = keyFields.length
        ? keyFields.map((field) => `'' + datum[${JSON.stringify(field)}]`).join(` + '${SEP}' + `)
        : `''`;
    const periods = labels.map((layer) => layer.transform.find((step: any) => step?.filter?.field === x.field)?.filter?.equal);
    if (periods.some((period) => period === undefined)) return;
    // The lines run from the chart's first period to its last; a column of names may stand at the last alone.
    const first = String(x.sort[0]);
    const last = String(x.sort[x.sort.length - 1]);

    const ends = new Map<string, { first?: number; last?: number; panel: string }>();
    for (const row of ctx.table) {
        const value = Number(row?.[y.field]);
        if (!Number.isFinite(value)) continue;
        const key = keyOf(row);
        const entry = ends.get(key) ?? { panel: facetFields.map((field) => String(row?.[field])).join(SEP) };
        const period = String(row?.[x.field]);
        if (period === first) entry.first = value;
        if (period === last) entry.last = value;
        ends.set(key, entry);
    }
    const panels = new Map<string, SlopeLine[]>();
    for (const [key, entry] of ends) {
        if (entry.first === undefined || entry.last === undefined) continue;
        const series = seriesField ? String(key.split(SEP).pop()) : undefined;
        const required = !!highlight && series !== undefined && highlight.coloured.has(series);
        if (highlight && !required) continue;
        const lines = panels.get(entry.panel) ?? [];
        lines.push({ key, ends: [toPx(entry.first), toPx(entry.last)], change: entry.last - entry.first, required });
        panels.set(entry.panel, lines);
    }
    const placed: Array<Record<string, unknown>> = [];
    const columns = periods.map(String);
    for (const lines of panels.values()) {
        // One column of names packs against the line ends it stands at, alone.
        const packed = columns.length === 1
            ? packSlopeLabels(lines.map((entry) => ({ ...entry, ends: [entry.ends[1], entry.ends[1]] as const })), height, Math.ceil(fontSize) + 3, 2 * (Math.ceil(fontSize) + 3))
            : packSlopeLabels(lines, height, Math.ceil(fontSize) + 3, 2 * (Math.ceil(fontSize) + 3));
        for (const [key, [at0, at1]] of packed) {
            for (const period of columns) placed.push({ __slopeAt: `${key}${SEP}${period}`, __slopeY: fromPx(period === first && columns.length > 1 ? at0 : at1) });
        }
    }
    // Each label's place, read by its key from two lists (a lookup from inline data cannot be named
    // inside layers and facets); a label left unplaced reads no place and is filtered out.
    const keys = JSON.stringify(placed.map((entry) => entry.__slopeAt));
    const places = JSON.stringify(placed.map((entry) => entry.__slopeY));
    for (const layer of labels) {
        layer.transform = [
            ...layer.transform,
            { calculate: `${keyExpr} + '${SEP}' + datum[${JSON.stringify(x.field)}]`, as: '__slopeAt' },
            { calculate: `${places}[indexof(${keys}, datum.__slopeAt)]`, as: '__slopeY' },
            { filter: 'isValid(datum.__slopeY)' },
        ];
        // A label's place is read through the line's own scale and axis: no axis where the line draws
        // none, the same one where it does (Vega-Lite drops a shared axis that one layer nulls).
        layer.encoding = { ...layer.encoding, y: { ...layer.encoding.y, field: '__slopeY',
            ...(y.axis === null ? { axis: null } : { axis: y.axis, title: y.title ?? y.field }) } };
    }
}

/** Inks for a chart with no house past its tenth series: Tableau's first nine, then grey for the rest. */
const PLAIN_INKS = ['#4e79a7', '#f28e2b', '#e15759', '#76b7b2', '#59a14f', '#edc948', '#b07aa1', '#ff9da7', '#9c755f'];
const PLAIN_OVERFLOW = '#c8c8c8';

/** The lines that keep a colour when the series outnumber the palette: named, and drawn in front. */
interface Highlight { field: string; coloured: Set<string>; ranked: string[] }

/** The unit that draws the slopegraph: the spec, or the spec a facet repeats. */
const unitOf = (spec: any) => (spec?.spec && typeof spec.spec === 'object' ? spec.spec : spec);

/** The unit as layers, its single view moved into a layer where it had none. */
function ensureLayers(unit: any): any[] {
    if (Array.isArray(unit.layer)) return unit.layer;
    const { mark, encoding, transform, params } = unit;
    unit.layer = [{ mark, encoding, ...(transform ? { transform } : {}), ...(params ? { params } : {}) }];
    delete unit.mark;
    delete unit.encoding;
    delete unit.transform;
    delete unit.params;
    return unit.layer;
}

/**
 * Past the palette, colour goes to the lines that moved most. The series are ranked by their change
 * from the first period to the last; the colour scale takes them in that order, so the house's inks
 * land on the biggest changes and its overflow ink (grey) on the rest. With no house, Tableau's nine
 * inks and a grey. A chart whose author coloured its values keeps them; one within its palette is left
 * as it is. Returns the coloured lines where some lines went grey.
 */
function inkBiggestChanges(spec: any, ctx: InstantiateContext): Highlight | undefined {
    const field = ctx.channelSemantics?.color?.field;
    const unit = unitOf(spec);
    const layers: any[] = Array.isArray(unit?.layer) ? unit.layer : [unit];
    const line = lineLayerOf(layers);
    const x = line?.encoding?.x;
    const y = line?.encoding?.y;
    if (!field || !x?.field || !y?.field || !Array.isArray(x.sort) || x.sort.length < 2) return undefined;
    const authored = ctx.encodings?.color as any;
    const semantic = ctx.semanticTypes?.[field] as any;
    if (authored?.colors || (semantic && typeof semantic === 'object' && semantic.colors)) return undefined;
    const first = String(x.sort[0]);
    const last = String(x.sort[x.sort.length - 1]);
    const ends = new Map<string, { first?: number; last?: number }>();
    for (const row of ctx.table) {
        const value = Number(row?.[y.field]);
        if (!Number.isFinite(value) || row?.[field] == null) continue;
        const entry = ends.get(String(row[field])) ?? {};
        if (String(row?.[x.field]) === first) entry.first = value;
        if (String(row?.[x.field]) === last) entry.last = value;
        ends.set(String(row[field]), entry);
    }
    const change = (key: string) => {
        const entry = ends.get(key)!;
        return entry.first === undefined || entry.last === undefined ? 0 : entry.last - entry.first;
    };
    const ranked = [...ends.keys()].sort((a, b) => Math.abs(change(b)) - Math.abs(change(a))
        || (ends.get(b)!.last ?? 0) - (ends.get(a)!.last ?? 0));
    const colourings: any[] = [];
    const walkLayers = (node: any) => {
        for (const layer of Array.isArray(node?.layer) ? node.layer : [node]) {
            const color = layer?.encoding?.color;
            if (color?.field === field && color.type !== 'quantitative') colourings.push(color);
        }
    };
    walkLayers(unit);
    if (!colourings.length) return undefined;
    const range = colourings[0].scale?.range;
    let kept: number;
    if (Array.isArray(range) && range.length) {
        // The house's set, then its overflow ink on every position past it.
        const overflow = range[range.length - 1];
        let tail = range.length;
        while (tail > 0 && range[tail - 1] === overflow) tail -= 1;
        kept = tail === range.length - 1 && range.length >= ranked.length ? range.length : Math.max(1, tail);
        if (kept >= ranked.length) return undefined;
        for (const color of colourings) color.sort = ranked;
    } else {
        if (ranked.length <= PLAIN_INKS.length + 1) return undefined;
        kept = PLAIN_INKS.length;
        const scale = { domain: ranked, range: [...PLAIN_INKS, ...ranked.slice(kept).map(() => PLAIN_OVERFLOW)] };
        for (const color of colourings) {
            color.scale = scale;
            delete color.sort;
        }
    }
    return { field, coloured: new Set(ranked.slice(0, kept)), ranked };
}

/**
 * The coloured lines in front: the line layer is drawn twice, the grey context first (no dots, no
 * ruler of its own) and the coloured lines over it. Where the values are not printed, the coloured
 * lines are named at the last axis in place of a key that could not list them all, so nothing else
 * stands on that side.
 */
function frontColouredLines(spec: any, highlight: Highlight, dots: boolean): void {
    const unit = unitOf(spec);
    const layers = ensureLayers(unit);
    const index = layers.findIndex((layer) => (layer.mark?.type ?? layer.mark) === 'line');
    if (index < 0) return;
    const line = layers[index];
    const coloured = JSON.stringify([...highlight.coloured]);
    const test = `indexof(${coloured}, '' + datum[${JSON.stringify(highlight.field)}]) >= 0`;
    const mark = typeof line.mark === 'object' ? line.mark : { type: 'line' };
    // Every layer over a drawn axis carries the same axis: Vega-Lite drops a shared axis that any one layer nulls.
    const context = {
        ...line,
        mark: { ...mark, point: false },
        transform: [...(line.transform ?? []), { filter: `!(${test})` }],
    };
    const front = {
        ...line,
        ...(dots ? {} : { mark: { ...mark, point: false } }),
        transform: [...(line.transform ?? []), { filter: test }],
    };
    layers.splice(index, 1, context, front);
    // Past the palette a key cannot list the lines; the names at the axes say which is which.
    for (const layer of layers) {
        if (layer.encoding?.color?.field === highlight.field) layer.encoding.color = { ...layer.encoding.color, legend: null };
    }
    const printed = front.encoding?.y?.axis === null;
    if (printed) return;
    // Vega-Lite fails to merge an axis title it derives from the field across layers one of which
    // draws no axis; stated, the titles draw the same.
    for (const layer of [context, front]) {
        for (const channel of ['x', 'y'] as const) {
            const encoding = layer.encoding?.[channel];
            if (encoding?.field && encoding.title === undefined) layer.encoding = { ...layer.encoding, [channel]: { ...encoding, title: encoding.field } };
        }
    }
    const config = spec.config ?? {};
    layers.push({
        transform: [
            { filter: { field: front.encoding.x.field, equal: front.encoding.x.sort[front.encoding.x.sort.length - 1] } },
            { calculate: `'' + datum[${JSON.stringify(highlight.field)}]`, as: END_LABEL },
        ],
        mark: {
            type: 'text', align: 'left', baseline: 'middle', dx: 8,
            fontSize: Number(config.axisY?.labelFontSize ?? config.axis?.labelFontSize) || 11,
            ...(config.axisY?.labelFont ?? config.axis?.labelFont ? { font: config.axisY?.labelFont ?? config.axis?.labelFont } : {}),
        },
        // The names draw no axis of their own (Vega-Lite cannot merge a copied axis title across layers).
        encoding: {
            x: front.encoding.x,
            y: front.encoding.y,
            color: front.encoding.color,
            text: { field: END_LABEL, type: 'nominal' },
        },
    });
}

export const slopeChartDef: ChartTemplateDef = {
    chart: "Slope Chart",
    template: {
        mark: { type: "line", point: true, interpolate: "linear", strokeWidth: 2 },
        encoding: {},
    },
    channels: ["x", "y", "color", "detail", "column", "row"],
    interactionSupport: {
        elements: true,
        region: ['cartesian'],
        navigation: {},
        reorder: {},
        legend: true,
        discreteAxis: true,
        index: true,
    },
    markCognitiveChannel: 'position',
    semanticInteractions: ({ resolvedEncodings }) => {
        const seriesField = firstDiscreteEncodingField(resolvedEncodings, ['color', 'detail']);
        const colorField = resolvedEncodings.color?.field;
        return {
            fields: fieldsFromEncodingChannels(resolvedEncodings, ['x', 'y', 'color', 'detail']),
            categoryField: firstDiscreteEncodingField(resolvedEncodings, ['x']),
            seriesField,
            legendFields: colorField ? { color: colorField } : undefined,
            selectableMarks: ['line', 'point'],
            renderHoverStyles: {
                line: { strokeWidth: 3 },
                symbol: { stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
            },
            renderSelectionStyles: { line: { strokeWidthMultiplier: 1.2 } },
            resolve: (event, context) => resolveSeriesTarget(event, context, seriesField),
            presentUpdate: presentAnnotationUpdate(
                (_element, _context, visual) => visual?.kind === 'path'
                    ? annotationCandidates('segment-midpoint', 'center', 'right', 'left')
                    : annotationCandidates('center', 'right', 'left'),
                transitionAnnotationText(resolvedEncodings.y?.field),
            ),
        };
    },
    declareLayoutMode: (cs, table, chartProperties) => {
        // Force the period axis to a discrete band so the two periods sit at two
        // equally-spaced positions regardless of the field's native type.
        const resolvedTypes: Record<string, 'nominal' | 'ordinal' | 'quantitative' | 'temporal'> = {};
        const xcs = cs.x;
        if (xcs?.field && !isDiscrete(xcs.type)) {
            resolvedTypes.x = resolveDiscreteType(xcs.type, xcs.field, table);
        }
        return {
            axisFlags: { x: { banded: true } },
            bandAxes: { x: { scale: 'point', padding: periodInset(chartProperties) } },
            ...(Object.keys(resolvedTypes).length ? { resolvedTypes } : {}),
            paramOverrides: {
                // Spread the two periods well apart and keep the plot from being
                // squeezed tall: a wide band step + no series-count vertical
                // stretch yields the classic balanced slopegraph framing. The
                // band step is also a floor (`minBandStep`): a compact house may
                // spread the two columns wider, but not pack them so close the
                // slopes go near-vertical and the end labels have no room.
                defaultBandSize: 120,
                minBandStep: 120,
                continuousMarkCrossSection: { x: 0, y: 0, seriesCountAxis: 'auto' },
                facetAspectRatioResistance: 0.4,
            },
        };
    },
    structure: (ctx) => {
        // A slope is read from where each line starts, so its values are fitted to the data, not to zero.
        const base = skeletonStructure(slopeChartDef.template, ctx);
        const periodField = ctx.channelSemantics.x?.field;
        // The two periods read left to right in their natural order unless the author orders them.
        const periods = periodField ? orderedDistinct(ctx.table, periodField) : [];
        const ordered = base.x && periods.length > 1 ? { ...base, x: { ...base.x, order: { order: { by: 'values' as const, values: periods }, fixed: false } } } : base;
        const structure = ordered.y ? { ...ordered, y: { ...ordered.y, baseline: 'data' as const, rounded: true } } : ordered;
        const labelled = ctx.chartProperties?.showText === true && Boolean(periodField && ctx.channelSemantics.y?.field)
            && orderedDistinct(ctx.table, periodField!).length >= 2;
        // Names printed at the line ends make the colour key redundant.
        const named = labelled && ctx.chartProperties?.showSeriesInLabel === true;
        const keyed = named && ctx.channelSemantics.color?.field ? { ...structure, keys: [] } : structure;
        return labelled ? { ...keyed, marks: [...keyed.marks, 'text'] } : keyed;
    },
    instantiate: (spec, ctx) => {
        defaultBuildEncodings(spec, ctx.resolvedEncodings);

        const xEnc = spec.encoding?.x;
        const yEnc = spec.encoding?.y;
        if (!xEnc || !yEnc) return;

        // Defensive: the period axis must be discrete (declareLayoutMode already
        // converts it, but a caller could pass an explicit type override).
        if (!isDiscrete(xEnc.type)) {
            xEnc.type = resolveDiscreteType(xEnc.type, xEnc.field, ctx.table);
        }

        xEnc.scale = { ...xEnc.scale, padding: periodInset(ctx.chartProperties) };

        const props = ctx.chartProperties;
        if (props?.showPoints === false && spec.mark && typeof spec.mark === 'object') {
            spec.mark = { ...spec.mark, point: false };
        }

        // Give the value axis a little breathing room (in pixels) so the
        // extreme top / bottom end-point markers — common with zero-crossing
        // data — are not flush against the plot edges. Slopegraphs read the
        // *slope* (change), not the absolute level, so the value axis fits the
        // data rather than anchoring at zero — matching the ECharts / Chart.js
        // slope templates and classic slopegraph convention.
        yEnc.scale = { ...yEnc.scale, zero: false, nice: true, padding: VALUE_PADDING };

        // A slopegraph is a table that happens to be drawn. Its two columns of
        // numbers are the point of it — the line only says which way the pair
        // moved — so printing the values at both ends is the chart's own job,
        // not an annotation added over it. And a value with no name attached is
        // half a row: `showSeriesInLabel` puts the two back together and makes
        // the colour legend redundant.
        if (props?.showText !== true) return;
        const periods = orderedDistinct(ctx.table, xEnc.field);
        if (periods.length < 2) return;
        const first = periods[0];
        const last = periods[periods.length - 1];
        const seriesField = ctx.channelSemantics?.color?.field
            ?? ctx.channelSemantics?.detail?.field;
        const withSeries = props.showSeriesInLabel === true && !!seriesField;
        // Names on the marks make the colour legend redundant: it would
        // only repeat, in a second place, the words already printed at
        // each line's ends. Drop it so the plot is the whole story.
        if (withSeries && (spec.encoding as any)?.color) {
            (spec.encoding as any).color = {
                ...(spec.encoding as any).color, legend: null,
            };
        }
        // The values are printed where the lines meet the axes, so the value ruler and its grid go.
        yEnc.axis = null;
        const fmt = props.labelFormat ?? '.3~s';
        const valueExpr = `format(datum[${JSON.stringify(yEnc.field)}], ${JSON.stringify(fmt)})`;
        const labelExpr = withSeries
            ? `datum[${JSON.stringify(seriesField)}] + ' ' + ${valueExpr}`
            : valueExpr;
        const endLayer = (period: unknown, align: 'left' | 'right') => ({
            transform: [
                { filter: { field: xEnc.field, equal: period as any } },
                { calculate: labelExpr, as: END_LABEL },
            ],
            mark: {
                type: 'text',
                align,
                baseline: 'middle',
                dx: align === 'right' ? -8 : 8,
                fontSize: 11,
            },
            encoding: {
                ...JSON.parse(JSON.stringify(spec.encoding)),
                text: { field: END_LABEL, type: 'nominal' },
            },
        });
        // Facet channels split the data and stay on the outer spec: inside a layer they are ignored.
        const { column, row, facet, ...drawn } = spec.encoding as Record<string, unknown>;
        const split = Object.fromEntries(Object.entries({ column, row, facet }).filter(([, def]) => def !== undefined));
        spec.encoding = drawn;
        const lineLayer: Record<string, unknown> = { mark: spec.mark, encoding: spec.encoding };
        if (spec.transform) lineLayer.transform = spec.transform;
        spec.layer = [
            lineLayer,
            endLayer(first, 'right'),
            endLayer(last, 'left'),
        ];
        delete spec.mark;
        delete spec.transform;
        if (Object.keys(split).length) spec.encoding = split;
        else delete spec.encoding;
    },
    // After the theme and the planned ruler: the period guides take the house's grid ink, and the end
    // labels are packed against the value scale as it will be drawn.
    postProcess: (spec, ctx) => {
        const highlight = inkBiggestChanges(spec, ctx);
        const plain = lineLayerOf(Array.isArray(unitOf(spec)?.layer) ? unitOf(spec).layer : [unitOf(spec)])?.encoding?.y?.axis !== null;
        // A column of names at the last axis takes the side a second ruler would.
        drawPeriodAxes(spec, { mirror: !(highlight && plain) });
        const showPoints = ctx.chartProperties?.showPoints;
        if (showPoints === false) dropEndDots(spec);
        // The coloured lines keep their dots; the grey context draws none.
        if (highlight) frontColouredLines(spec, highlight, showPoints !== false);
        packEndLabels(spec, ctx, highlight);
    },
    properties: [
        {
            key: 'showPoints', label: 'Points', type: 'binary', defaultValue: true,
        },
        {
            key: 'showText', label: 'Values', type: 'binary', defaultValue: false,
        },
        {
            key: 'showSeriesInLabel', label: 'Name in label', type: 'binary', defaultValue: false,
            // A name only goes in the label when there is a name to put there.
            check: (ctx) => ({
                applicable: Boolean(ctx.encodings?.color?.field || ctx.encodings?.detail?.field),
            }),
        },
    ] as ChartPropertyDef[],
};

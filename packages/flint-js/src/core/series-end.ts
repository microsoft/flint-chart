import type { CategoryOrder } from './channel-decisions';
import type { ChartStructure, KeyDescription } from './structure';
import type { DesignDecisions, LegendPlacement } from './theme/types';
import type { ChannelSemantics } from './types';

/** Where each series-end name stands once neighbours are dodged apart. */
export interface SeriesEndLayout {
    adjustedValues: Map<unknown, number>;
    maxDisplacement: number;
    /**
     * One line of label in value units, and whether larger values sit lower (a reversed scale): what
     * the chart needs to keep its names apart itself when its rows are replaced after it is drawn.
     */
    gap?: number;
    reverse?: boolean;
}

/** Where the chart names its series: the theme's placement, or the next it ranked where that cannot stand. */
export interface LegendPlacementPlan {
    placement: LegendPlacement;
    orient: DesignDecisions['legend']['orient'];
    direction: DesignDecisions['legend']['direction'];
    /** Why the theme's series-end naming, or its key inside the plot, gave way, where it did. */
    demoted?: string;
    /** The placement that gave way. */
    demotedFrom?: LegendPlacement;
    /** The dodged positions of series-end names, where they needed dodging. */
    seriesEnd?: SeriesEndLayout;
    /** The chart prints a name at the end of each run itself, so none is drawn for it. */
    ownNames?: boolean;
    /** The house's edge a chart that keeps its key inside (a map) left for a clear corner. */
    insideFrom?: LegendPlacement;
}

/** The value scale the runs are read against, as the plan draws it. */
export interface RunValueScale {
    min?: number;
    max?: number;
    zero: boolean;
    reverse: boolean;
    linear: boolean;
}

export interface SeriesEndInputs {
    design: DesignDecisions;
    structure: ChartStructure;
    channelSemantics: Record<string, ChannelSemantics>;
    orders: Partial<Record<string, CategoryOrder>>;
    value: RunValueScale;
    rows: any[];
    /** The plot's size in px, where known: a key inside the plot is tested against what is drawn there. */
    plot?: { width: number; height: number };
    /** The chart fills its plot (a radar), so no corner of it is free. */
    fills?: boolean;
    /** Where the marks stand in plot px, where the chart's axes do not say (a map's projected points). */
    marks?: ReadonlyArray<{ x: number; y: number; width: number; height: number }>;
    /** The chart's key reads best inside it (a map): a clear corner is tried before the house's edge. */
    keyInside?: 'prefer';
}

const ENDABLE_MARKS = new Set(['line', 'trail', 'area']);

/** The channel a series runs along: across a measure on y, up a measure on x, else across. */
function runChannel(d: DesignDecisions): 'x' | 'y' {
    if (d.bound.measureChannels.includes('y')) return 'x';
    if (d.bound.measureChannels.includes('x')) return 'y';
    return 'x';
}

/**
 * Whether names at the series' ends can stand apart and how far each moves (categories stand in
 * the order the plan gives them, encounter order included): only on horizontal
 * runs of up to eight series, unfaceted, on a linear value scale. Names that collide are packed a
 * line apart from their endpoints; they give way where their endpoints spread wider than a quarter
 * of the median step (at least 8 px), where they do not fit the plot's height, or where one moves
 * more than a line.
 */
function seriesEndLayout(inputs: SeriesEndInputs, seriesField: string): { layout?: SeriesEndLayout; reason?: string } {
    const { design: d, structure, orders, value, rows } = inputs;
    if (runChannel(d) !== 'x') return {};
    if (d.bound.isFaceted) return { reason: '`seriesEnd` collision checks do not guess across facet scales' };
    if (d.bound.seriesCount > 8) return { reason: '`seriesEnd` is limited to eight series so the margin stays readable' };

    const domainField = structure.x?.derived ? undefined : structure.x?.fields[0];
    const valueField = structure.y?.derived ? undefined : structure.y?.fields[0];
    if (!domainField || !valueField || structure.y?.type !== 'quantitative') return {};
    if (!value.linear) return { reason: '`seriesEnd` collision checks need a linear value scale' };

    const domainType = structure.x?.type;
    const order = orders.x;
    const orderedDomain = domainType === 'quantitative' || domainType === 'temporal' || domainType === 'ordinal';
    const listed = order?.by === 'values' ? order.values
        : order?.by === 'data' ? [...new Set(rows.map((row) => row?.[domainField]))] : undefined;
    const explicitOrder = listed ? new Map(listed.map((entry, index): [unknown, number] => [entry, index])) : undefined;
    const descending = order?.by === 'value' && order.descending;
    const comparable = (raw: unknown): number | undefined => {
        if (explicitOrder) return explicitOrder.get(raw);
        if (domainType === 'temporal') {
            const time = raw instanceof Date ? raw.getTime() : Date.parse(String(raw));
            return Number.isFinite(time) ? time : undefined;
        }
        const number = Number(raw);
        return Number.isFinite(number) ? number : undefined;
    };

    const endpoints = new Map<unknown, { domain: number; value: number; order: number }>();
    const allDomain: number[] = [];
    const allValues: number[] = [];
    rows.forEach((row, index) => {
        const series = row?.[seriesField];
        const domainValue = comparable(row?.[domainField]);
        const valueNumber = Number(row?.[valueField]);
        if (series == null || domainValue == null || !Number.isFinite(valueNumber)) return;
        allDomain.push(domainValue);
        allValues.push(valueNumber);
        const previous = endpoints.get(series);
        const takesEnd = !previous || (orderedDomain
            ? (descending ? domainValue < previous.domain : domainValue > previous.domain)
            : index > previous.order);
        if (takesEnd) endpoints.set(series, { domain: domainValue, value: valueNumber, order: index });
    });
    if (endpoints.size < 2 || allDomain.length < 2 || allValues.length < 2) return {};

    const plotWidth = Number(d.layout.plotWidth);
    const plotHeight = Number(d.layout.plotHeight);
    if (!(plotWidth > 0) || !(plotHeight > 0)) return { reason: '`seriesEnd` could not measure the plot for collision checks' };

    const domainMin = Math.min(...allDomain);
    const domainSpan = Math.max(...allDomain) - domainMin;
    if (!(domainSpan > 0)) return {};
    const endDomain = Array.from(endpoints.values(), (endpoint) => endpoint.domain);
    const endSpreadPx = (Math.max(...endDomain) - Math.min(...endDomain)) / domainSpan * plotWidth;
    const uniqueDomain = [...new Set(allDomain)].sort((a, b) => a - b);
    const steps = uniqueDomain.slice(1).map((entry, index) => entry - uniqueDomain[index]).filter((step) => step > 0);
    const medianStep = steps.length ? steps.sort((a, b) => a - b)[Math.floor(steps.length / 2)] / domainSpan * plotWidth : 0;
    const alignmentTolerance = Math.max(8, medianStep * 0.25);

    let valueMin = value.min ?? Math.min(...allValues);
    let valueMax = value.max ?? Math.max(...allValues);
    if (value.zero) {
        valueMin = Math.min(0, valueMin);
        valueMax = Math.max(0, valueMax);
    }
    const valueSpan = valueMax - valueMin;
    if (!(valueSpan > 0)) return {};

    const toPixel = (number: number) => value.reverse
        ? (number - valueMin) / valueSpan * plotHeight
        : (valueMax - number) / valueSpan * plotHeight;
    const fromPixel = (pixel: number) => value.reverse
        ? valueMin + pixel / plotHeight * valueSpan
        : valueMax - pixel / plotHeight * valueSpan;
    const fontSize = Math.max(9, (d.legend.label.fontSize ?? 11) - 1);
    const separation = fontSize + 2;
    const naturalRows = Array.from(endpoints.values(), (endpoint) => toPixel(endpoint.value)).sort((a, b) => a - b);
    const naturallyCollides = naturalRows.some((pixel, index) => index > 0 && pixel - naturalRows[index - 1] < separation);
    if (!naturallyCollides) return {};
    if (endSpreadPx > alignmentTolerance) {
        return { reason: `series-end labels overlap and their endpoints span ${Math.round(endSpreadPx)}px horizontally, so they cannot be dodged as one column` };
    }
    if (endpoints.size * separation > plotHeight) return { reason: '`seriesEnd` labels cannot fit vertically without overlap' };

    const packed = Array.from(endpoints, ([series, endpoint]) => ({
        series, desired: toPixel(endpoint.value), placed: toPixel(endpoint.value),
    })).sort((a, b) => a.desired - b.desired);
    // A boundary label may straddle the plot edge; it stays pinned and only its neighbours pack.
    packed[0].placed = Math.max(0, packed[0].desired);
    for (let index = 1; index < packed.length; index += 1) {
        packed[index].placed = Math.max(packed[index].desired, packed[index - 1].placed + separation);
    }
    const overflow = packed[packed.length - 1].placed - plotHeight;
    if (overflow > 0) packed.forEach((entry) => { entry.placed -= overflow; });
    for (let index = packed.length - 2; index >= 0; index -= 1) {
        packed[index].placed = Math.min(packed[index].placed, packed[index + 1].placed - separation);
    }
    if (packed[0].placed < 0) {
        const shift = -packed[0].placed;
        packed.forEach((entry) => { entry.placed += shift; });
    }
    const maxDisplacement = Math.max(...packed.map((entry) => Math.abs(entry.placed - entry.desired)));
    if (maxDisplacement > fontSize) {
        return { reason: `series-end labels need ${Math.round(maxDisplacement)}px of dodge, more than one line of text` };
    }
    return {
        layout: {
            adjustedValues: new Map(packed.map((entry) => [entry.series, fromPixel(entry.placed)])),
            maxDisplacement,
            gap: separation / plotHeight * valueSpan,
            reverse: value.reverse,
        },
    };
}

/** The corners a key inside the plot may take, in the order a reader looks for one. */
const CORNERS = ['top-right', 'top-left', 'bottom-left', 'bottom-right'] as const;
type Corner = typeof CORNERS[number];
/** How far a key inside the plot stands from its edges, in px: the backend's offset for a corner key. */
const KEY_INSET = 12;
/** Clear air round a box in a corner past which it reads as standing apart from the marks, in px. */
const COMFORTABLE = 12;
/** A size key's circles as shares of the largest mark's width, largest first: its round values below the data's largest. */
const SIZE_KEY_WIDTHS = [0.8, 0.57, 0.36];

/** A box in plot px from the plot's top-left. */
interface PlotBox { x: number; y: number; width: number; height: number }

/** The gap between two boxes, in px; negative where they overlap. */
function boxGap(a: PlotBox, b: PlotBox): number {
    const dx = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
    const dy = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
    if (dx < 0 && dy < 0) return Math.max(dx, dy);
    return Math.hypot(Math.max(0, dx), Math.max(0, dy));
}

/**
 * The first corner, in the order a reader looks, where a box of this size, `inset` px from the plot's
 * edges, stands comfortably clear of the marks; none where it would crowd or overlap them in every
 * corner, so a key stands outside the plot instead.
 */
function clearCorner(plot: { width: number; height: number }, size: { width: number; height: number }, inset: number, marks: readonly PlotBox[]): Corner | undefined {
    const width = Math.min(size.width, plot.width - 2 * inset);
    const height = Math.min(size.height, plot.height - 2 * inset);
    return CORNERS.find((corner) => {
        const box = {
            x: corner.endsWith('right') ? plot.width - inset - width : inset,
            y: corner.startsWith('bottom') ? plot.height - inset - height : inset,
            width, height,
        };
        return marks.every((mark) => boxGap(box, mark) >= COMFORTABLE);
    });
}

/**
 * The box a key inside the plot takes, estimated from the keys the chart shows, one above another:
 * its title's line, a line of the label size per entry, as wide as its longest label and a swatch;
 * a size key's three values beside its circles; a colour ramp's bar; the corner's padding round
 * them. Undefined where the chart shows no key.
 */
function insideKeySize(inputs: SeriesEndInputs): { width: number; height: number } | undefined {
    const { design: d, structure, rows } = inputs;
    const size = d.legend.label.fontSize ?? 11;
    const titleSize = d.legend.titleText?.fontSize ?? size;
    const line = size + 6;
    const textWidth = (text: string, at = size) => text.length * at * 0.6;
    const seriesField = structure.series?.field ?? d.bound.seriesField;
    const keys: KeyDescription[] = structure.keys?.length ? structure.keys : seriesField ? [{ channel: 'color', field: seriesField, type: 'nominal' }] : [];
    let width = 0;
    let height = 0;
    for (const key of keys) {
        const title = typeof key.title === 'string' ? key.title : key.field ?? '';
        const titled = title ? titleSize + 6 : 0;
        const quantitative = key.type === 'quantitative';
        if (key.channel === 'size' && quantitative) {
            // The sampled values run below the data's largest, area with value: their circles about
            // 0.8, 0.57 and 0.36 the largest's width, each row as tall as its circle or its label.
            const diameter = 2 * Math.sqrt((d.marks.sizeRange?.[1] ?? 400) / Math.PI);
            const rows = SIZE_KEY_WIDTHS.slice(0, Math.min(SIZE_KEY_WIDTHS.length, d.legend.maxSwatches ?? SIZE_KEY_WIDTHS.length));
            width = Math.max(width, diameter * rows[0] + 6 + textWidth('0000M'), textWidth(title, titleSize));
            height += titled + rows.reduce((sum, share) => sum + Math.max(size + 3, diameter * share), 0);
        } else if (quantitative) {
            width = Math.max(width, 16 + 6 + textWidth('00000'), textWidth(title, titleSize));
            height += titled + (d.legend.gradientLength ?? 120);
        } else {
            const names = key.entries ?? (key.field ? [...new Set(rows.map((row) => row?.[key.field!]).filter((v) => v != null).map(String))] : []);
            if (!names.length) continue;
            width = Math.max(width, Math.max(...names.map((name) => name.length)) * size * 0.6 + size + 24, textWidth(title, titleSize));
            height += titled + Math.min(names.length, d.legend.maxSwatches ?? names.length) * line;
        }
    }
    return width > 0 && height > 0 ? { width: width + 8, height: height + 8 } : undefined;
}

/**
 * The marks' boxes in plot px from its top-left: the template's own where it says where its marks
 * fall (a map's projected points), else each row's position on the two scales — a bar by its full
 * length, a line or area by the points it joins. Undefined where a scale is not known.
 */
function markBoxes(inputs: SeriesEndInputs, plot: { width: number; height: number }): Array<{ x: number; y: number; width: number; height: number }> | undefined {
    if (inputs.marks) return [...inputs.marks];
    const { design: d, structure, rows } = inputs;
    const fraction = (axis: 'x' | 'y'): ((row: any) => [number, number] | undefined) | undefined => {
        const a = structure[axis];
        const f = a && !a.derived ? a.fields[0] : undefined;
        if (!a || !f) return undefined;
        const type = a.type ?? '';
        if (type === 'nominal' || type === 'ordinal') {
            const cats = [...new Set(rows.map((row) => String(row?.[f])))];
            const n = Math.max(1, cats.length);
            // A band, top-down on y: the first category nearest the top.
            return (row) => {
                const i = cats.indexOf(String(row?.[f]));
                if (i < 0) return undefined;
                return axis === 'y' ? [1 - (i + 1) / n, 1 - i / n] : [i / n, (i + 1) / n];
            };
        }
        const read = (v: unknown) => (type === 'temporal' ? +new Date(v as string) : Number(v));
        const vals = rows.map((row) => read(row?.[f])).filter(Number.isFinite);
        if (!vals.length) return undefined;
        const measure = d.bound.measureChannels.includes(axis);
        const lo = measure && a.baseline !== 'data' ? Math.min(0, ...vals) : Math.min(...vals);
        const hi = measure && a.baseline !== 'data' ? Math.max(0, ...vals) : Math.max(...vals);
        if (hi === lo) return undefined;
        const bars = structure.marks.some((m) => m === 'bar' || m === 'area') && measure;
        return (row) => {
            const v = read(row?.[f]);
            if (!Number.isFinite(v)) return undefined;
            const at = (v - lo) / (hi - lo);
            // A bar or area covers from zero to its value.
            if (bars) { const z = (0 - lo) / (hi - lo); return [Math.min(z, at), Math.max(z, at)]; }
            return [at, at];
        };
    };
    const fx = fraction('x');
    const fy = fraction('y');
    if (!fx || !fy) return undefined;
    const boxes: Array<{ x: number; y: number; width: number; height: number }> = [];
    for (const row of rows) {
        const x = fx(row);
        const y = fy(row);
        if (!x || !y) continue;
        boxes.push({ x: x[0] * plot.width, y: (1 - y[1]) * plot.height, width: (x[1] - x[0]) * plot.width, height: (y[1] - y[0]) * plot.height });
    }
    return boxes;
}

/**
 * The corner a key inside the plot takes, or why none can hold it (LG1): the first a reader looks at
 * that stands comfortably clear of the marks — over a map, its open sea; where it would crowd or
 * overlap them in every corner, none. A pie or donut fills its square, so the key stands beside it only where
 * the plot is wide enough. Where the plot, the key or the marks' positions are not known, the key
 * keeps the top-right corner.
 */
function insideCorner(inputs: SeriesEndInputs): { corner: Corner; known: boolean } | { covered: string } {
    const { structure } = inputs;
    if (!inputs.plot || !(inputs.plot.width > 0) || !(inputs.plot.height > 0)) return { corner: 'top-right', known: false };
    const key = insideKeySize(inputs);
    if (!key) return { corner: 'top-right', known: false };
    const plot = inputs.plot;
    if (structure.marks.includes('arc') || inputs.fills) {
        const side = Math.min(plot.width, plot.height);
        return plot.width - side >= key.width ? { corner: 'top-right', known: true }
            : { covered: inputs.fills ? 'the chart fills its plot, its labels around it, so a key in its corner would sit on them'
                : 'the pie fills the plot, so a key in its corner would sit on the wedges' };
    }
    // Judged at the plot this pass draws: a plot that grows once the key moves in only spreads the
    // marks further from it, so a seat clear here stays clear.
    const marks = markBoxes(inputs, plot);
    if (!marks) return { corner: 'top-right', known: false };
    const corner = clearCorner(plot, key, KEY_INSET, marks);
    if (!corner) return { covered: 'no corner of the plot stands clear of the marks, so a key inside it would crowd or cover them' };
    return { corner, known: true };
}

/**
 * Where the chart names its series. Series-end naming needs a run with an end (a line or a band),
 * a series that is not the category axis, an open run, and, for bands, a margin the value axis
 * leaves free. A chart that prints its own names as text keeps them; otherwise names that would
 * collide follow the dodge rules above. Where it cannot stand, the key takes the next placement
 * the theme ranked, else the right.
 */
export function planLegendPlacement(inputs: SeriesEndInputs): LegendPlacementPlan {
    const { design: d, structure, channelSemantics } = inputs;
    const own: LegendPlacementPlan = { placement: d.legend.placement, orient: d.legend.orient, direction: d.legend.direction };
    // A key is drawn where the house names series in one, and wherever the chart keys values (a
    // size or a colour ramp), whatever the house does with names.
    const keyed = d.legend.show || (structure.keys ?? []).some((key) => key.type === 'quantitative');
    // A key inside the plot takes the first corner its marks leave clear; where they reach every
    // corner it would cover them, so it takes the next placement the theme ranked (LG1).
    if (d.legend.placement === 'inside' && keyed) {
        const seat = insideCorner(inputs);
        if ('covered' in seat) {
            const next = d.legend.fallbacks?.find((p) => p !== 'inside' && p !== 'seriesEnd' && p !== 'inline') ?? 'right';
            return {
                placement: next,
                orient: next as LegendPlacementPlan['orient'],
                direction: next === 'top' || next === 'bottom' ? 'horizontal' : 'vertical',
                demoted: `${seat.covered} — the key is drawn \`${next}\` instead`,
                demotedFrom: 'inside',
            };
        }
        return { ...own, orient: seat.corner, direction: 'vertical' };
    }
    // A chart whose key reads best inside it (a map, over its open sea) takes a clear corner first,
    // where its marks are known; else the house's own placement.
    if (inputs.keyInside === 'prefer' && keyed && ['top', 'right', 'bottom', 'left'].includes(d.legend.placement)) {
        const seat = insideCorner(inputs);
        if ('corner' in seat && seat.known) {
            return { placement: 'inside', orient: seat.corner, direction: 'vertical', insideFrom: d.legend.placement };
        }
        return own;
    }
    if (d.legend.placement !== 'seriesEnd' && d.legend.placement !== 'inline') return own;
    if (!d.legend.show) return own;
    const runs = structure.marks.filter((mark) => ENDABLE_MARKS.has(mark));
    const field = structure.series?.field ?? d.bound.seriesField ?? channelSemantics.detail?.field;
    const bands = runs.includes('area');
    const runsAlongX = runChannel(d) === 'x';
    const marginTaken = bands && (runsAlongX ? d.axes.y?.orient === 'right' : d.axes.x?.orient === 'top');
    const closedRun = runs.length > 0 && !structure.x && !structure.y;
    const reason = runs.length === 0
        ? '`seriesEnd` needs a line mark'
        : !field ? '`seriesEnd` needs a series field to name'
            : field === d.bound.categoryField ? '`seriesEnd` would restate the categorical axis'
                : closedRun ? '`seriesEnd` needs an open run — a closed polygon has no last point'
                    : marginTaken
                        ? `the ${runsAlongX ? 'right' : 'top'} margin holds the value axis, so a name too big for its band has nowhere to stand`
                        : undefined;
    if (!reason && structure.marks.includes('text')) return { ...own, ownNames: true };
    const collision = !reason && !bands ? seriesEndLayout(inputs, field!) : undefined;
    const demoted = reason ?? collision?.reason;
    if (!demoted) return { ...own, ...(collision?.layout ? { seriesEnd: collision.layout } : {}) };
    const next = d.legend.fallbacks?.find((p) => p !== 'seriesEnd' && p !== 'inline') ?? 'right';
    return {
        placement: next,
        orient: (next === 'inside' ? 'top-right' : next) as LegendPlacementPlan['orient'],
        direction: next === 'top' || next === 'bottom' ? 'horizontal' : 'vertical',
        demoted: `${demoted} — the key is drawn \`${next}\` instead`,
    };
}

import type { AxisTitleFit } from './axis-title-fit';
import { format as formatNumber } from 'd3-format';
import type { AxisLabelPlan } from './axis-labels';
import type { FurniturePlan } from './furniture-plan';
import type { TextMeasurer } from './legend-layout';
import type { LegendPlan } from './legend-plan';
import type { MeasureDomain } from './measure-domain';
import { compactPrint, formatCompact, logDecades, logRulerCompact } from './number-compact';
import { niceDomain, niceTicks, type AxisRuler } from './ruler';
import type { ChartStructure } from './structure';
import type { DesignDecisions } from './theme/types';
import type { TitlePlan } from './title-plan';
import type { ChannelSemantics, LayoutResult } from './types';

/** What a chart draws around its plot that takes room from it. */
export type ReservePart =
    | 'yLabels' | 'yTitle' | 'sideKeys' | 'seriesEnd'
    | 'xLabels' | 'xTitle' | 'title' | 'flatYTitle' | 'stackedKeys' | 'facetHeaders' | 'footer' | 'rulerTop';

/** The room a chart's furniture takes beside and above or below its plot, in px. */
export interface FurnitureReserve {
    width: number;
    height: number;
    /** What each part takes. */
    parts: Partial<Record<ReservePart, number>>;
    /** Parts the chart draws that the plan cannot measure; they reserve nothing. */
    unmeasured?: ReservePart[];
}

/** The room the backend sets around text where the theme states none, in px. */
export interface FurnitureSpacing {
    tickSize: number;
    labelPadding: number;
    axisTitlePadding: number;
    keyOffset: number;
    titleOffset: number;
    deckPadding: number;
}

export const NO_RESERVE: FurnitureReserve = { width: 0, height: 0, parts: {} };

export interface ReserveInputs {
    /** The dimensions to measure: the ones a fitted axis runs along. */
    along: { width: boolean; height: boolean };
    /** The source line's and credit's room at the foot, where the plot is sized round it rather than giving it up after. */
    footer?: number;
    structure: ChartStructure;
    design: DesignDecisions;
    themed: boolean;
    layout: LayoutResult;
    channelSemantics: Record<string, ChannelSemantics>;
    axisLabels: Record<'x' | 'y', AxisLabelPlan>;
    axisTitles: Record<'x' | 'y', string | null | undefined>;
    /** How a title longer than its axis is wrapped, where the plan fitted it: a second line takes its depth. */
    axisTitleFit?: Partial<Record<'x' | 'y', AxisTitleFit>>;
    domains: Partial<Record<'x' | 'y', MeasureDomain>>;
    rulers: Partial<Record<'x' | 'y', AxisRuler>>;
    furniture: FurniturePlan;
    legend: LegendPlan;
    /** The headline and deck the chart prints, and how they were fitted where the plan fitted them. */
    title?: { text: string; subtitle?: string[] };
    titlePlan?: TitlePlan;
    /**
     * Whether a deck printed with no headline — axis titles a theme moves above the plot — counts its
     * line. The plot is sized without it; what the drawing measures against a stated canvas counts it.
     */
    deckAlone?: boolean;
    rows: any[];
    spacing: FurnitureSpacing;
    measure: TextMeasurer;
}

const SIDES = new Set(['left', 'right']);
const ROWS = new Set(['top', 'bottom']);

/**
 * The widest tick label an axis prints: its category names, cut to the label limit, or the ends
 * of its measured ruler, else of its extent rounded as the backend rounds it. Undefined where the
 * plan does not know the values, such as dates or a backend aggregate.
 */
/**
 * The span a measure the backend computes labels, for its labels' width only — never its domain: a
 * fitted curve's field's data, a count up to every row (its most), a single distribution's density
 * up to its peak, about 0.4 over the spread of the field it estimates.
 */
function labelledExtent(axis: NonNullable<ChartStructure['x']>, inputs: ReserveInputs): [number, number] | undefined {
    const values = (field: string | undefined) => (field ? inputs.rows.map((row) => Number(row?.[field])).filter(Number.isFinite) : []);
    if (axis.fitted && !axis.derived) {
        const data = values(axis.fields[0]);
        return data.length ? [Math.min(...data), Math.max(...data)] : undefined;
    }
    if (axis.derived === 'count') return [0, inputs.rows.length];
    if (axis.derived === 'density') {
        const other = axis === inputs.structure.y ? inputs.structure.x : inputs.structure.y;
        const data = values(other?.fields[0]);
        if (data.length < 2) return undefined;
        const mean = data.reduce((sum, value) => sum + value, 0) / data.length;
        const spread = Math.sqrt(data.reduce((sum, value) => sum + (value - mean) ** 2, 0) / data.length);
        return spread > 0 ? [0, 0.4 / spread] : undefined;
    }
    return undefined;
}

function widestTick(channel: 'x' | 'y', inputs: ReserveInputs): number | undefined {
    const { structure, channelSemantics, axisLabels, domains, rulers, design, rows, measure } = inputs;
    const axis = structure[channel];
    const labels = axisLabels[channel];
    const widthOf = measure(labels.fontSize, labels.font ?? design.font ?? 'sans-serif', 'normal', 'normal');
    const cs = channelSemantics[channel];
    const cut = (width: number) => (labels.limit ? Math.min(width, labels.limit) : width);
    if (axis?.type === 'nominal' || axis?.type === 'ordinal') {
        // Names a template computes (weekdays of a date) are the ones it lists.
        if (axis.categories?.length) return cut(Math.max(...axis.categories.map((name) => widthOf(String(name)))));
        const field = cs?.field;
        if (!field) return undefined;
        let widest = 0;
        for (const name of new Set(rows.map((row) => row?.[field]))) {
            if (name != null) widest = Math.max(widest, widthOf(String(name)));
        }
        return cut(widest);
    }
    if (axis?.type !== 'quantitative') return undefined;
    const extent = rulers[channel]?.values ?? domains[channel]?.extent ?? labelledExtent(axis, inputs);
    if (!extent?.length) return undefined;
    const [lo, hi] = [Math.min(...extent), Math.max(...extent)];
    const log = cs?.scaleType === 'log' && lo > 0;
    // A log ruler names its decades and their 2× and 5×, not the ends of a linear rounding.
    const inLog = log ? logDecades(lo, hi).flatMap((decade) => [decade, 5 * decade]).filter((value) => value >= lo && value <= hi) : [];
    const ends = rulers[channel] ? extent
        : log ? (inLog.length ? inLog : [lo, hi])
            : niceDomain(lo, hi, design.axes[channel]?.tickCount ?? 5);
    const text = tickText(channel, inputs, ends, log ? hi : undefined);
    return cut(Math.max(...ends.map((value) => widthOf(text(value)))));
}

/**
 * A measure axis's tick labels as the backend prints them: compacted where the house compacts the
 * axis, a log ruler each tick in its own unit (`logRulerCompact`, reading its largest value).
 */
function tickText(channel: 'x' | 'y', inputs: ReserveInputs, ticks: number[], logLargest?: number): (value: number) => string {
    const cs = inputs.channelSemantics[channel];
    const print = formatNumber(cs?.format?.pattern ?? ',.12~g');
    const rule = inputs.design.axes[channel]?.compact;
    const ruler = rule && logLargest !== undefined ? logRulerCompact(rule, logLargest) : rule;
    const shrunk = ruler ? compactPrint(ticks, { ...ruler, decimals: undefined }, 'exact') : undefined;
    return (value) => `${cs?.format?.prefix ?? ''}${shrunk ? formatCompact(value, shrunk, formatNumber) : print(value)}${cs?.format?.suffix ?? ''}`;
}

/**
 * How far the x axis's labels run past the plot's right edge, `plotWidth` px wide. A value label
 * centres on its tick, set on the axis's scale; one at the very end stands flush with it, as
 * Vega-Lite sets a continuous x's end labels. A name centres on its band, so it runs past only by
 * what it is wider than the band. None where the labels are turned, hidden, or dates.
 */
export function xLabelOverhang(inputs: ReserveInputs, plotWidth: number): number {
    const { structure, design, axisLabels, layout, channelSemantics, rulers, domains, measure } = inputs;
    const axis = structure.x;
    const labels = axisLabels.x;
    if (!axis || design.axes.x?.label.show === false || (labels.angle ?? 0) % 180 !== 0 || !(plotWidth > 0)) return 0;
    if (axis.type === 'nominal' || axis.type === 'ordinal') {
        const widest = widestTick('x', inputs);
        return widest ? Math.max(0, Math.ceil(widest / 2 - (layout.xStep ?? 0) / 2)) : 0;
    }
    if (axis.type !== 'quantitative') return 0;
    const cs = channelSemantics.x;
    const [lo, hi] = rulers.x?.domain ?? domains.x?.extent ?? [NaN, NaN];
    if (!(hi > lo)) return 0;
    const log = cs?.scaleType === 'log' && lo > 0;
    // A log axis Flint does not rule labels its decades and their small multiples; the one nearest the
    // end is what runs past it.
    const values = log
        ? Array.from({ length: Math.floor(Math.log10(hi)) - Math.floor(Math.log10(lo)) + 1 }, (_, index) => 10 ** (Math.floor(Math.log10(lo)) + index))
            .flatMap((decade) => [1, 2, 3, 4, 5].map((multiple) => multiple * decade))
        : rulers.x?.values ?? niceTicks(lo, hi, design.axes.x?.tickCount ?? 5);
    const at = (value: number) => plotWidth * (log ? Math.log(value / lo) / Math.log(hi / lo) : (value - lo) / (hi - lo));
    const widthOf = measure(labels.fontSize, labels.font ?? design.font ?? 'sans-serif', 'normal', 'normal');
    const text = tickText('x', inputs, values.filter((value) => value >= lo && value <= hi), log ? hi : undefined);
    let past = 0;
    for (const value of values) {
        if (value < lo || value > hi || (log && value <= 0)) continue;
        const x = at(value);
        if (plotWidth - x < 0.5) continue;
        past = Math.max(past, x + widthOf(text(value)) / 2 - plotWidth);
    }
    return Math.max(0, Math.ceil(past));
}

type AxisDecided = NonNullable<DesignDecisions['axes']['x']>;

/** How far a measure axis's grid runs on past the plot to end under its label, where the theme draws no ticks. */
export function gridOvershoot(axis: AxisDecided): number {
    return Math.max(4, Math.round((axis.label.padding ?? 4) * 0.75));
}

/**
 * Whether a faceted chart's y axis drops its ticks: where it draws no axis line, its ticks only carry
 * the grid on to the labels, and beside facet panels Vega sets the axis apart from the grid's ends.
 */
export function facetDropsTicks(axis: AxisDecided): boolean {
    return !axis.domain.show;
}

/** The tick a themed axis draws: its own, or its grid carried past the plot to the label. */
export function drawnTickSize(axis: AxisDecided, facetY = false): number {
    if (facetY && facetDropsTicks(axis)) return 0;
    if (axis.ticks.show) return axis.ticks.size;
    return axis.grid.show && axis.role === 'measure' && axis.label.show !== false ? gridOvershoot(axis) : 0;
}

/** The tick, its padding and the labels' depth across an axis. */
function tickDepth(channel: 'x' | 'y', inputs: ReserveInputs, labelDepth: number): number {
    const { design, themed, spacing } = inputs;
    const axis = themed ? design.axes[channel] : undefined;
    const tick = axis ? drawnTickSize(axis, channel === 'y' && Boolean(inputs.layout.facet)) : spacing.tickSize;
    return tick + (axis?.label.padding ?? spacing.labelPadding) + labelDepth;
}

/** The line a turned axis title takes across its axis; none where the theme lays it flat, moves it or hides it. */
function axisTitleDepth(channel: 'x' | 'y', inputs: ReserveInputs): number {
    const { design, themed, axisTitles, layout, spacing } = inputs;
    if (typeof axisTitles[channel] !== 'string' || !axisTitles[channel]) return 0;
    const fit = inputs.axisTitleFit?.[channel];
    const extra = fit ? (fit.lines.length - 1) * fit.lineHeight : 0;
    if (!themed) return layout.titleFontSize + spacing.axisTitlePadding + extra;
    const title = design.axes[channel]?.title;
    if (!title?.show) return 0;
    // Only a y title has anything to turn or lift above its ruler: an x title placed flat or inline is
    // drawn under its labels as any other. A title moved into the deck is the deck's line.
    const drawnUnder = channel === 'x' ? title.placement !== 'subtitle' : !title.placement || title.placement === 'rotated';
    if (!drawnUnder) return 0;
    return (title.fontSize ?? layout.titleFontSize) + (title.gap ?? spacing.axisTitlePadding) + extra;
}

/**
 * How far the topmost y tick label stands above the plot: half its line, where the label sits on
 * the plot's top edge — the theme's ruler ends on a labelled guide, or an unthemed axis rounds its
 * domain to a tick — and is not flushed inside the plot.
 */
function rulerTop(inputs: ReserveInputs): number {
    const { structure, design, themed, rulers, axisLabels } = inputs;
    const label = design.axes.y?.label;
    if (!structure.y || (structure.y.type !== 'quantitative' && structure.y.type !== 'temporal')) return 0;
    if (label?.show === false || label?.flush) return 0;
    const ruler = rulers.y;
    const onTop = ruler ? ruler.values.at(-1) === ruler.domain[1] : !themed && structure.y.type === 'quantitative';
    if (!onTop) return 0;
    return Math.ceil((label?.fontSize ?? axisLabels.y?.fontSize ?? 10) / 2);
}

/** The keys' room at each edge, the edge's offset from the plot included. */
function keyRoom(inputs: ReserveInputs, edges: Set<string>, dimension: 'width' | 'height'): number {
    const room = inputs.legend.layout?.footprint ?? [];
    return room.filter((edge) => edges.has(edge.orient))
        .reduce((sum, edge) => sum + edge[dimension] + (inputs.legend.layout?.offsets?.[edge.orient as 'top'] ?? inputs.spacing.keyOffset), 0);
}

/** The names a series-end placement sets past the runs' ends: the widest, at the size and offset it is set with. */
function seriesEndWidth(inputs: ReserveInputs): number {
    const { design, structure, channelSemantics, rows, measure } = inputs;
    const field = structure.series?.field ?? channelSemantics.color?.field ?? channelSemantics.detail?.field;
    if (!field) return 0;
    const text = design.legend.label;
    const widthOf = measure(Math.max(9, (text.fontSize ?? 11) - 1), text.font ?? design.font ?? 'sans-serif', text.fontWeight ?? 'normal', text.fontStyle ?? 'normal');
    let widest = 0;
    for (const name of new Set(rows.map((row) => row?.[field]))) {
        if (name != null) widest = Math.max(widest, widthOf(String(name)));
    }
    return widest ? widest + 5 : 0;
}

/**
 * The headline's and deck's first lines and their gaps; the lines a fit breaks them onto already
 * come out of the plot.
 */
function titleHeight(inputs: ReserveInputs): number {
    const { title, titlePlan, design, themed, layout, spacing } = inputs;
    const deck = titlePlan?.deck ?? title?.subtitle?.join(' ');
    if (!title?.text && !(inputs.deckAlone && deck)) return 0;
    const headline = !title?.text ? 0 : titlePlan?.headline?.fontSize ?? (themed ? design.title.headline.fontSize : undefined) ?? layout.titleFontSize;
    const deckSize = (themed ? design.title.deck.fontSize : undefined) ?? Math.round(layout.titleFontSize * 0.85);
    const deckRoom = deck ? (headline ? (themed ? design.title.deckPadding : spacing.deckPadding) : 0) + deckSize : 0;
    // Over keys above the plot the title stands at the header's inner gap; its own gap is the keys'.
    return headline + deckRoom + (inputs.legend.layout?.headerGap ?? (themed ? design.title.offset : spacing.titleOffset));
}

/**
 * The room a chart's furniture takes, measured from what the plan decided: beside the plot, the
 * y tick labels and a turned y title, keys at a side and series-end names; above and below, the x
 * tick labels (their turned depth where they turn), a turned x title, the headline and deck, a flat
 * y title and keys above or below. Only the dimensions asked for are measured.
 */
export function measureReserve(inputs: ReserveInputs): FurnitureReserve {
    const { along, structure, design, layout, axisLabels, legend, furniture } = inputs;
    const parts: Partial<Record<ReservePart, number>> = {};
    const unmeasured: ReservePart[] = [];
    const shown = (channel: 'x' | 'y') => Boolean(structure[channel]) && design.axes[channel]?.label.show !== false;

    if (along.width) {
        if (shown('y')) {
            const widest = widestTick('y', inputs);
            if (widest === undefined) unmeasured.push('yLabels');
            else parts.yLabels = tickDepth('y', inputs, widest);
        }
        const yTitle = axisTitleDepth('y', inputs);
        if (yTitle) parts.yTitle = yTitle;
        if (legend.placement === 'seriesEnd' && !legend.ownNames) {
            const names = seriesEndWidth(inputs);
            if (names) parts.seriesEnd = names;
        }
        const keys = keyRoom(inputs, SIDES, 'width');
        if (keys) parts.sideKeys = keys;
    }
    if (along.height) {
        if (shown('x')) {
            const labels = axisLabels.x;
            const lines = Math.max(1, ...(layout.xLabel.labelLines ?? []).map((line) => line.length));
            const straight = labels.fontSize + (lines - 1) * (labels.lineHeight ?? labels.fontSize);
            const radians = ((labels.angle ?? 0) * Math.PI) / 180;
            if (radians) {
                const widest = widestTick('x', inputs);
                if (widest === undefined) unmeasured.push('xLabels');
                else parts.xLabels = tickDepth('x', inputs, Math.ceil(Math.abs(widest * Math.sin(radians)) + Math.abs(labels.fontSize * Math.cos(radians))));
            } else {
                parts.xLabels = tickDepth('x', inputs, straight);
            }
        }
        const xTitle = axisTitleDepth('x', inputs);
        if (xTitle) parts.xTitle = xTitle;
        const title = titleHeight(inputs);
        if (title) parts.title = title;
        // A key above the plot that clears a flat y title holds the title's line in its offset.
        const clearedByKeys = legend.titleClearance !== undefined && (legend.layout?.footprint ?? []).some((edge) => edge.orient === 'top');
        if (furniture.yTitle?.top && !clearedByKeys) parts.flatYTitle = furniture.yTitle.top;
        const top = rulerTop(inputs);
        if (top) parts.rulerTop = top;
        const keys = keyRoom(inputs, ROWS, 'height');
        if (keys) parts.stackedKeys = keys;
        if (inputs.footer) parts.footer = inputs.footer;
        if (layout.facet && inputs.channelSemantics.column?.field && design.facets.header.show !== false) {
            parts.facetHeaders = Math.round((design.facets.header.fontSize ?? 11) * 1.7);
        }
    }
    if (legend.keys.length && !legend.layout) {
        if (along.width) unmeasured.push('sideKeys');
        if (along.height) unmeasured.push('stackedKeys');
    }

    const sum = (names: ReservePart[]) => names.reduce((total, name) => total + (parts[name] ?? 0), 0);
    return {
        width: Math.ceil(sum(['yLabels', 'yTitle', 'sideKeys', 'seriesEnd'])),
        height: Math.ceil(sum(['xLabels', 'xTitle', 'title', 'flatYTitle', 'stackedKeys', 'facetHeaders', 'footer', 'rulerTop'])),
        parts,
        ...(unmeasured.length ? { unmeasured } : {}),
    };
}

import { planKeyLayout, type KeyLayout, type KeyToLayout, type LegendLayoutPlan, type TextMeasurer } from '../core/legend-layout';
import type { LayoutResult } from '../core/types';
import { compactKeyLabels, rampStops, sampleLabels, type LegendPlan, type RampKey } from '../core/legend-plan';
import { KEY_CHANNELS } from '../core/structure';
import { rendererTextMeasurer } from '../core/text-width';
import { caseLabelExpr } from '../core/text-case';
import { sampledKeyLegend } from './exact-labels';
import { plannedKeyFor } from './theme';



const walk = (node: any, visit: (node: any) => void): void => {
    if (!node || typeof node !== 'object') return;
    visit(node);
    if (node.spec) walk(node.spec, visit);
    for (const key of ['layer', 'concat', 'hconcat', 'vconcat']) for (const child of node[key] ?? []) walk(child, visit);
};

/** The legend settings of a key's planned layout, written over what its encoding already states. */
function keyLegend(legend: any, layout: KeyLayout, labels: string[] | undefined, offset?: number, configOrient?: string): any {
    const out = { ...(legend ?? {}) };
    // The key's air to the plot, as planned; an author's offset stands.
    if (offset !== undefined && out.offset === undefined) out.offset = offset;
    // A key moved off its edge, or pinned to one by its author (`legend.orient` on a Flint encoding,
    // which the encoding Vega-Lite reads does not carry), stands on the edge planned for it; Vega-Lite
    // would otherwise draw it at the config's edge (a house's), else on the right.
    if (layout.moved || (out.orient === undefined && (layout.orient !== 'right' || (configOrient ?? 'right') !== 'right'))) {
        out.orient = layout.orient;
        if (out.direction === undefined) out.direction = ['top', 'bottom'].includes(layout.orient) ? 'horizontal' : 'vertical';
        if (out.titleOrient === undefined) out.titleOrient = 'top';
    }
    if (layout.gradientLength !== undefined) out.gradientLength = layout.gradientLength;
    if (layout.gradientThickness !== undefined) out.gradientThickness = layout.gradientThickness;
    if (layout.inlineTitle) {
        out.titleOrient = 'left';
        if (layout.titlePadding !== undefined && out.titlePadding === undefined) out.titlePadding = layout.titlePadding;
    }
    if (layout.titleFitted) out.titleLimit = 0;
    if (layout.titleLines) {
        out.title = layout.titleLines;
        out.titleLineHeight = layout.titleLineHeight;
    }
    // A row of values too wide for its edge wraps onto the columns planned for it.
    if (!layout.labelsFitted && layout.columns !== undefined && out.columns === undefined) out.columns = layout.columns;
    if (layout.labelsFitted && labels?.length) {
        if (layout.columns !== undefined) out.columns = layout.columns;
        out.labelFontSize = layout.labelFontSize;
        out.labelLimit = layout.labelLimit;
        out.rowPadding = layout.rowPadding;
        if (out.symbolLimit === undefined) out.symbolLimit = 0;
        if (layout.labelLines) {
            const index = `indexof(${JSON.stringify(labels)}, toString(datum.label))`;
            out.labelExpr = `${index} < 0 ? datum.label : ${JSON.stringify(layout.labelLines)}[${index}]`;
            if (out.clipHeight === undefined && out.labelBaseline === undefined && !out.encoding?.symbols) {
                const fontSize = layout.labelFontSize;
                const lineHeight = Math.ceil(fontSize * 1.2);
                const horizontal = ['top', 'bottom'].includes(layout.orient) && layout.direction !== 'vertical';
                const rowHeight = (lines: number) => Math.max(fontSize + (lines - 1) * lineHeight, Math.sqrt(layout.symbolSize ?? 100)) + 4;
                if (horizontal) {
                    // Each row stands as tall as its own longest name: a row of one-line names takes one line.
                    const columns = Math.max(1, out.columns ?? layout.labelLines.length);
                    const rows: number[] = [];
                    layout.labelLines.forEach((lines, index) => {
                        const row = Math.floor(index / columns);
                        rows[row] = Math.max(rows[row] ?? 1, lines.length);
                    });
                    const heights = rows.map(rowHeight);
                    out.clipHeight = heights.every((height) => height === heights[0])
                        ? heights[0]
                        : { expr: `${JSON.stringify(heights)}[floor(datum.index / ${columns})]` };
                }
                out.labelBaseline = 'top';
                // Rows and columns each take their own size, as planned: a row as tall as its longest name.
                out.gridAlign = out.gridAlign ?? 'each';
                out.encoding = {
                    ...out.encoding,
                    labels: { y: { value: 2 }, lineHeight: { value: lineHeight } },
                    symbols: { y: { value: 2 + fontSize / 2 } },
                };
            }
        }
        out.encoding = {
            ...out.encoding,
            labels: { ...out.encoding?.labels, tooltip: { value: { expr: 'datum.value' } }, description: { value: { expr: 'toString(datum.value)' } } },
        };
    }
    return out;
}

/** Colour scales whose key Vega-Lite draws as a stepped ramp, dropping the key's own `gradientLength`. */
const BINNED_SCALES = new Set(['quantize', 'quantile', 'threshold', 'bin-ordinal']);
/** Ramps whose stops a ruler's even steps place: a linear scale (the default), not a log or power one. */
const LINEAR_RAMP = new Set([undefined, 'linear']);
/** Vega-Lite's ramp length where nothing states one, in px. */
const VEGA_GRADIENT_LENGTH = 200;

/** A stepped colour key's breaks, compacted as the house's rulers are (200M, 1B), where the rule shortens them. */
function compactBreaks(encoding: any, ramp: RampKey): void {
    const breaks = encoding.scale?.domain;
    if (!ramp.compact || !Array.isArray(breaks) || !breaks.every((v: unknown) => typeof v === 'number' && Number.isFinite(v))) return;
    const labels = compactKeyLabels(breaks, ramp.compact, ramp.format);
    if (!labels) return;
    const { format: _format, ...legend } = encoding.legend;
    void _format;
    encoding.legend = { ...legend, labelExpr: breaks.reduceRight((rest: string, value: number, i: number) => `datum.value === ${value} ? ${JSON.stringify(labels[i])} : ${rest}`, 'datum.label') };
}

/**
 * A stepped ramp standing up beside the plot runs the length the plan gave it, or where the plan
 * gave none — it lays a stepped key out as a list of swatches — no longer than the plot is tall. Vega-Lite drops a
 * binned key's own `gradientLength` and reads the config's, which a theme sizes for a row of bins
 * above the plot ({@link fitBinnedKeyLength}): a ramp twice the height of a short plot, running past
 * it. Only an upright one is held here, never shorter than a line of label per bin.
 */
function holdBinnedKeyLength(spec: any, encoding: any, layout: KeyLayout, plot: { width: number; height: number }): void {
    if (!BINNED_SCALES.has(encoding.scale?.type)) return;
    const config = (spec.config ??= {});
    const legendConfig = (config.legend ??= {});
    const direction = encoding.legend?.direction ?? legendConfig.direction ?? (['top', 'bottom'].includes(layout.orient) ? 'horizontal' : 'vertical');
    if (direction !== 'vertical') return;
    const bins = Array.isArray(encoding.scale.range) ? encoding.scale.range.length
        : encoding.scale.type === 'threshold' && Array.isArray(encoding.scale.domain) ? encoding.scale.domain.length + 1
            : encoding.scale.scheme?.count ?? 0;
    const fontSize = encoding.legend?.labelFontSize ?? legendConfig.labelFontSize ?? 10;
    const planned = encoding.legend?.gradientLength;
    let length: number;
    if (typeof planned === 'number') length = planned;
    else {
        // The plot's height, less the key's title above the ramp.
        const titled = encoding.legend?.title !== null;
        const titleSize = encoding.legend?.titleFontSize ?? legendConfig.titleFontSize ?? 11;
        const lines = Array.isArray(encoding.legend?.title) ? encoding.legend.title.length : 1;
        const title = titled ? lines * Math.ceil(titleSize * 1.2) + (encoding.legend?.titlePadding ?? legendConfig.titlePadding ?? 5) : 0;
        length = Math.min(legendConfig.gradientLength ?? 200, plot.height - title);
    }
    const held = Math.round(Math.max(length, bins * (fontSize + 2)));
    // Keys share the config's length: an upright stepped ramp holds the shortest any of them asks for.
    legendConfig.gradientLength = Math.min(legendConfig.gradientLength ?? Infinity, held);
}

/** Stack keys that share an edge as the plan says: one row each, or side by side. */
function writeEdges(spec: any, edges: LegendLayoutPlan['edges']): void {
    if (!edges.length) return;
    spec.config ??= {};
    spec.config.legend ??= {};
    spec.config.legend.layout ??= {};
    for (const edge of edges) {
        spec.config.legend.layout[edge.orient] = { ...(spec.config.legend.layout[edge.orient] ?? {}),
            direction: edge.direction, anchor: edge.anchor, margin: edge.gap,
            // Keys of different heights in a row share its middle rather than its top, so their entries line up.
            ...(edge.direction === 'horizontal' && (edge.orient === 'top' || edge.orient === 'bottom') ? { center: true } : {}) };
    }
}

/**
 * Write each key's planned layout to every encoding that draws it, a theme's redundant channels on
 * the same field included, and stack keys that share an edge as the plan says.
 */
/** The panel a composite chart draws its keys beside: the width and height its plot child states, repeated over facets. */
function drawnPanel(spec: any, plot: { width: number; height: number }, layout: LayoutResult): { width: number; height: number } {
    let { width, height } = plot;
    const dimensions = (node: any): void => {
        if (typeof node.width === 'number' && node.width > 0) width = node.width;
        if (typeof node.height === 'number' && node.height > 0) height = node.height;
        if (node.spec) dimensions(node.spec);
        for (const child of node.layer ?? []) dimensions(child);
        const children = node.vconcat ?? node.hconcat ?? node.concat;
        if (children) {
            const panel = children.find((child: any) => child.facet || child.encoding?.x?.field || child.encoding?.y?.field || child.layer);
            if (panel) dimensions(panel);
        }
    };
    dimensions(spec);
    const columns = layout.facet?.columns ?? 1;
    const rows = layout.facet?.rows ?? 1;
    const gap = layout.effectiveFacetGap ?? 10;
    return { width: width * columns + Math.max(0, columns - 1) * gap, height: height * rows + Math.max(0, rows - 1) * gap };
}

/**
 * Keys above the plot that start at the drawing's edge, flush with a headline standing there
 * (`legend.frame: content`). Vega sets such a row from the plot's edge and has no way to start it past
 * the y labels, so it is placed: across, from the drawing's edge, the y labels' and title's planned
 * width out from the plot; down, where Vega stands a row there — the planned air above the plot's top,
 * which the y labels do not reach. Keys sharing the edge follow one another as planned. Where nothing
 * stands left of the plot, Vega's own place is that edge. Keys below the plot stay Vega's: the plot's
 * height, which they stand under, is the renderer's to settle when it fits the drawing to its box.
 * A wrapped facet's keys start there too, above the first panel's header.
 */
function placeFromDrawingEdge(
    plan: LegendPlan, layout: LegendLayoutPlan, spec: any, drawnDepth: (index: number, laid: KeyLayout) => number, headers = 0,
): Map<number, { x: number; y: number; direction: string }> {
    const placed = new Map<number, { x: number; y: number; direction: string }>();
    const prefs = plan.preferences;
    const gutter = prefs?.besidePlot?.start ?? 0;
    if (prefs?.frame !== 'content' || (prefs.align ?? 'start') !== 'start' || gutter < 0.5) return placed;
    for (const orient of ['top'] as const) {
        const onEdge = layout.keys.map((laid, index) => ({ laid, index }))
            .filter((entry): entry is { laid: KeyLayout; index: number } => entry.laid?.orient === orient && !plan.keyInputs?.[entry.index]?.fixed);
        if (!onEdge.length) continue;
        const edge = layout.edges.find((e) => e.orient === orient);
        const direction = edge?.direction ?? 'horizontal';
        const gap = edge?.gap ?? 0;
        const air = layout.offsets?.[orient] ?? spec.config?.legend?.offset ?? VEGA_LEGEND_OFFSET;
        const across = direction === 'horizontal';
        const depths = new Map(onEdge.map(({ laid, index }) => [index, drawnDepth(index, laid)]));
        const depth = across ? Math.max(...depths.values())
            : [...depths.values()].reduce((sum, value) => sum + value, 0) + gap * (onEdge.length - 1);
        let x = -gutter;
        // Above an x axis set on top, past its labels, and past a facet's panel headers.
        let y = -((prefs.abovePlot ?? 0) + headers + air + depth);
        for (const { laid, index } of onEdge) {
            // A row of keys of different depths shares its middle, as Vega centres them.
            const middle = across ? (depth - depths.get(index)!) / 2 : 0;
            placed.set(index, { x: Math.round(x), y: Math.round(y + middle), direction: laid.direction ?? (across ? 'horizontal' : 'vertical') });
            if (across) x += laid.width + gap;
            else y += depths.get(index)! + gap;
        }
    }
    return placed;
}

/**
 * Keys beside a single plot, on its right, stand from its top as Vega sets them. Too deep for the plot
 * and the x axis's band under it (`belowPlot`), they rise first into the band over the plot that
 * nothing spans beside it (`besideAbove`: a flat y title, the ruler's top label), only as far as they
 * must, and run on below only past that. Vega cannot raise a key set on an edge, so a rising one is
 * placed: across, past the plot and what stands right of it (`besidePlot.end`) at the keys' air;
 * down, from the plot's top less the rise. Keys stacked at the edge follow one another as planned.
 */
function placeBesideFromTop(
    plan: LegendPlan, layout: LegendLayoutPlan, spec: any, plot: { width: number; height: number },
    drawnDepth: (index: number, laid: KeyLayout) => number,
): Map<number, { x: number; y: number; direction: string }> {
    const placed = new Map<number, { x: number; y: number; direction: string }>();
    const prefs = plan.preferences;
    const above = Math.max(0, prefs?.besideAbove ?? 0);
    if (!above || (prefs?.align ?? 'start') !== 'start') return placed;
    const beside = layout.keys.map((laid, index) => ({ laid, index }))
        .filter((entry): entry is { laid: KeyLayout; index: number } => entry.laid?.orient === 'right' && !plan.keyInputs?.[entry.index]?.fixed);
    if (!beside.length) return placed;
    const edge = layout.edges.find((e) => e.orient === 'right');
    if ((edge?.direction ?? 'vertical') !== 'vertical') return placed;
    const gap = edge?.gap ?? 0;
    const depths = beside.map(({ laid, index }) => drawnDepth(index, laid));
    const depth = depths.reduce((sum, value) => sum + value, 0) + gap * (beside.length - 1);
    const rise = Math.min(above, depth - plot.height - Math.max(0, prefs?.belowPlot ?? 0));
    if (!(rise >= 1)) return placed;
    const air = layout.offsets?.right ?? spec.config?.legend?.offset ?? VEGA_LEGEND_OFFSET;
    const x = plot.width + (prefs?.besidePlot?.end ?? 0) + air;
    let y = -rise;
    beside.forEach(({ laid, index }, k) => {
        placed.set(index, { x: Math.round(x), y: Math.round(y), direction: laid.direction ?? 'vertical' });
        y += depths[k] + gap;
    });
    return placed;
}

/** Vega-Lite's header label size and its gap to the panel where nothing states them, in px. */
const VEGA_HEADER_LABEL_SIZE = 10;
const VEGA_HEADER_LABEL_PADDING = 10;

/**
 * How far a chart's panel headers stand above its first plot, as Vega-Lite sets them: none on a single
 * view; on a wrapped facet, a label over each panel, its size and padding above it. Undefined where
 * the headers are not known so (a row facet's stand left of the y labels; a header title or a label
 * set elsewhere), so the keys keep Vega's place.
 */
function facetHeaderDepth(spec: any, layoutResult: LayoutResult): number | undefined {
    if (!layoutResult.facet) return 0;
    const fields = spec.facet && spec.spec ? spec.facet : spec.encoding;
    const def = fields?.facet ?? (spec.facet && spec.spec && spec.facet.field ? spec.facet : undefined);
    if (!def) return undefined;
    const header = { ...spec.config?.header, ...def.header };
    if (header.title !== null && def.title !== null) return undefined;
    if (header.labels === false) return 0;
    if ((header.labelOrient ?? 'top') !== 'top' || header.labelAngle) return undefined;
    return (header.labelPadding ?? VEGA_HEADER_LABEL_PADDING) + (header.labelFontSize ?? VEGA_HEADER_LABEL_SIZE);
}

/** Marks Vega-Lite draws unfilled by default, so their swatch is a stroke in the key's colour. */
const UNFILLED_MARKS = new Set(['line', 'trail', 'rule', 'point']);

/** The swatch Vega-Lite draws for one mark's key, as Vega bounds it: its half-height, and its stroke. */
function keySwatch(legend: any, node: any, config: any): { half: number; stroke: number; size: number } {
    const keyConfig = config?.legend ?? {};
    const mark = typeof node.mark === 'string' ? { type: node.mark } : node.mark ?? {};
    // Vega-Lite styles a key's swatch from the mark's config, not its definition (`getMarkConfig`).
    const markConfig = { ...config?.mark, ...config?.[mark.type] };
    const symbols = legend.encoding?.symbols?.update ?? legend.encoding?.symbols ?? {};
    const valueOf = (ref: any) => (typeof ref === 'number' ? ref : typeof ref?.value === 'number' ? ref.value : undefined);
    const size = valueOf(symbols.size) ?? legend.symbolSize ?? keyConfig.symbolSize ?? 100;
    const withPoints = Boolean(mark.point ?? markConfig.point);
    const type = legend.symbolType ?? keyConfig.symbolType ?? mark.shape ?? markConfig.shape
        ?? (['line', 'trail', 'rule'].includes(mark.type) ? (withPoints ? 'circle' : 'stroke') : ['bar', 'rect', 'image', 'square'].includes(mark.type) ? 'square' : 'circle');
    const filled = mark.filled ?? markConfig.filled ?? !UNFILLED_MARKS.has(mark.type);
    const stroked = !filled || symbols.stroke !== undefined || mark.stroke !== undefined || markConfig.stroke !== undefined;
    const stroke = valueOf(symbols.strokeWidth) ?? legend.symbolStrokeWidth ?? markConfig.strokeWidth ?? keyConfig.symbolStrokeWidth ?? 1.5;
    // Vega bounds a stroked symbol a full stroke width out on every side; a stroke swatch is a line.
    return { half: (type === 'stroke' ? 0 : Math.sqrt(size) / 2) + (stroked ? stroke : 0), stroke, size };
}

/**
 * How tall Vega draws a key of swatches, in px, as its legend layout sets it: the title, then the rows.
 * An entry centres its swatch and label on half of max(ceil(√size + stroke), label size); rows stand
 * `rowPadding` apart (a px more where a stroked swatch runs above its row), or as tall as the rows the
 * plan wrapped names into. A key set by its top edge needs this depth, not the plan's, which allows each
 * line its leading to budget room; else it stands higher, or lower, than Vega would set it. A ramp keeps
 * the planned depth.
 */
function drawnKeyDepth(legend: any, nodes: any[], config: any, laid: KeyLayout): number {
    if (laid.rows === undefined) return laid.height;
    const keyConfig = config?.legend ?? {};
    const rows = laid.rows;
    const rowPadding = legend.rowPadding ?? keyConfig.rowPadding ?? laid.rowPadding;
    const clip = legend.clipHeight;
    const clipped = typeof clip === 'number' ? Array<number>(rows).fill(clip)
        : typeof clip?.expr === 'string' && /^\[[\d.,\s]+\]/.test(clip.expr) ? JSON.parse(clip.expr.match(/^\[[\d.,\s]+\]/)![0]) as number[] : undefined;
    let entries: number;
    if (clipped) {
        entries = clipped.slice(0, rows).reduce((sum, height) => sum + height, 0) + (rows - 1) * rowPadding;
    } else {
        const fontSize = laid.labelFontSize;
        // Vega sets a label on its middle baseline from rounded fractions of its size (`offset`, text bounds).
        const labelRise = Math.round(0.3 * fontSize) - Math.round(0.8 * fontSize);
        const labelHeight = fontSize + ((laid.lines ?? 1) - 1) * (fontSize + 2);
        let top = 0;
        let bottom = 0;
        for (const node of nodes) {
            const swatch = keySwatch(legend, node, config);
            const middle = Math.max(Math.ceil(Math.sqrt(swatch.size) + swatch.stroke), fontSize) / 2;
            top = Math.min(top, middle - swatch.half, middle + labelRise);
            bottom = Math.max(bottom, middle + swatch.half, middle + labelRise + labelHeight);
        }
        entries = (rows - 1) * (bottom - top + rowPadding + (top < 0 ? 1 : 0)) + bottom;
    }
    const titled = legend.title !== null && keyConfig.title !== null && !laid.inlineTitle && (legend.titleOrient ?? keyConfig.titleOrient ?? 'top') === 'top';
    const titleSize = legend.titleFontSize ?? keyConfig.titleFontSize ?? 11;
    const title = titled ? titleSize + ((laid.titleLines?.length ?? 1) - 1) * (laid.titleLineHeight ?? titleSize) + (legend.titlePadding ?? keyConfig.titlePadding ?? 5) : 0;
    const padding = legend.padding ?? keyConfig.padding ?? 0;
    return Math.ceil(title + entries + 2 * padding);
}

/** Vega-Lite's air between a key and the plot where nothing states it, in px. */
const VEGA_LEGEND_OFFSET = 18;

export function vlWriteKeyLayout(
    spec: any, plan: LegendPlan, plot: { width: number; height: number }, layoutResult: LayoutResult, measure: TextMeasurer,
): void {
    // A colour key the plan leaves out (one restating a category axis) is not drawn, theme or none.
    walk(spec, (node) => {
        const encoding = node.encoding?.color;
        if (encoding?.field && plannedKeyFor(plan.keys, 'color', encoding)?.show === false) encoding.legend = null;
    });
    const layout = plan.layout ?? (plan.keyInputs ? planKeyLayout(plan.keyInputs, drawnPanel(spec, plot, layoutResult), measure, plan.preferences) : undefined);
    if (!layout || spec.config?.legend?.disable || !layout.keys.some(Boolean)) return;
    const written = new Map<number, Array<{ node: any; encoding: any }>>();
    walk(spec, (node) => {
        for (const channel of KEY_CHANNELS) {
            const encoding = node.encoding?.[channel];
            if (!encoding?.field || encoding.legend === null || encoding.legend === false || encoding.scale === null) continue;
            const key = plannedKeyFor(plan.keys, channel, encoding);
            const index = key ? plan.keys.indexOf(key) : -1;
            const keyLayout = index >= 0 ? layout.keys[index] : undefined;
            if (!key || !keyLayout) continue;
            encoding.legend = keyLegend(encoding.legend, keyLayout, key.entries, layout.offsets?.[keyLayout.orient as 'top'], spec.config?.legend?.orient);
            written.set(index, [...written.get(index) ?? [], { node, encoding }]);
            // A colour ramp labels a ruler's round values over its span, one per 40 px of its length, printed
            // as a size key's are (compacted as the house's rulers are, else exact). Vega-Lite would label
            // a ramp under 200 px at its two raw ends (−53,901 and 43,635), in its own tick format.
            if (key.ramp && encoding.legend.labelExpr === undefined) {
                if (encoding.legend.values === undefined && encoding.legend.tickCount === undefined) {
                    if (BINNED_SCALES.has(encoding.scale?.type)) compactBreaks(encoding, key.ramp);
                    else if (LINEAR_RAMP.has(encoding.scale?.type)) {
                        const domain = encoding.scale?.domain;
                        const span = Array.isArray(domain) && domain.length === 2 && domain.every((v: unknown) => typeof v === 'number' && Number.isFinite(v))
                            ? { lo: Math.min(domain[0], domain[1]), hi: Math.max(domain[0], domain[1]) } : {};
                        const length = keyLayout.gradientLength ?? spec.config?.legend?.gradientLength ?? VEGA_GRADIENT_LENGTH;
                        const stops = rampStops({ ...key.ramp, ...span }, length);
                        if (stops) encoding.legend = { ...encoding.legend, ...sampledKeyLegend(encoding.legend, stops) };
                    }
                } else if (LINEAR_RAMP.has(encoding.scale?.type) && Array.isArray(encoding.legend.values) && encoding.legend.values.every((v: unknown) => typeof v === 'number')) {
                    const printed = sampleLabels(encoding.legend.values, key.ramp.format, key.ramp.compact);
                    encoding.legend = {
                        ...encoding.legend,
                        ...sampledKeyLegend(encoding.legend, {
                            samples: encoding.legend.values,
                            sampleLabels: printed.labels,
                            ...(printed.compact ? { sampleLabelsCompact: true } : {}),
                        }),
                    };
                }
            }
            // A key to values lists the round values the plan sampled, with or without a theme.
            if (key.samples && encoding.legend.values === undefined) {
                encoding.legend = { ...encoding.legend, ...sampledKeyLegend(encoding.legend, key) };
            }
            holdBinnedKeyLength(spec, encoding, keyLayout, layout.plot);
        }
    });
    const headers = facetHeaderDepth(spec, layoutResult);
    const depthOf = (index: number, laid: KeyLayout) => {
        const first = written.get(index)?.[0];
        return first ? drawnKeyDepth(first.encoding.legend, written.get(index)!.map((entry) => entry.node), spec.config, laid) : laid.height;
    };
    if (!layoutResult.facet) {
        for (const [index, at] of placeBesideFromTop(plan, layout, spec, layout.plot, depthOf)) {
            for (const { encoding } of written.get(index) ?? []) {
                if (encoding.legend.orient === 'none' || encoding.legend.legendX !== undefined) continue;
                encoding.legend = { ...encoding.legend, orient: 'none', legendX: at.x, legendY: at.y, direction: encoding.legend.direction ?? at.direction };
            }
        }
    }
    if (headers !== undefined) {
        for (const [index, at] of placeFromDrawingEdge(plan, layout, spec, depthOf, headers)) {
            for (const { encoding } of written.get(index) ?? []) {
                if (encoding.legend.orient === 'none' || encoding.legend.legendX !== undefined) continue;
                encoding.legend = { ...encoding.legend, orient: 'none', legendX: at.x, legendY: at.y, direction: encoding.legend.direction ?? at.direction };
            }
        }
    }
    writeEdges(spec, layout.edges);
    // A title over keys above the plot stands at the header's inner gap; the keys keep the title's gap below them.
    if (layout.headerGap !== undefined && spec.title) {
        spec.config ??= {};
        spec.config.title = { ...spec.config.title, offset: layout.headerGap };
    }
    spec._legendLayout = {
        plotWidth: layout.plot.width, plotHeight: layout.plot.height,
        legends: plan.keys.map((key, index) => ({ key, laid: layout.keys[index] })).filter((entry) => entry.laid)
            .map(({ key, laid }) => ({ field: key.via ?? key.field, orient: laid!.orient, width: laid!.width, height: laid!.height, fontSize: laid!.labelFontSize })),
        overflow: layout.overflow,
    };
}

/**
 * Key labels in the case the theme asks for (T3). Runs after the layout is written: a label the
 * layout broke over lines was measured and broken in that case already, so only the fallback text
 * of its lookup — or the bare label — is cased here.
 */
export function vlCaseKeyLabels(spec: any, plan: LegendPlan): void {
    walk(spec, (node) => {
        for (const channel of KEY_CHANNELS) {
            const encoding = node.encoding?.[channel];
            if (!encoding?.field || encoding.legend === null || encoding.legend === false) continue;
            const key = plannedKeyFor(plan.keys, channel, encoding);
            const index = key ? plan.keys.indexOf(key) : -1;
            const textCase = index >= 0 ? plan.keyInputs?.[index]?.style.labelCase : undefined;
            if (!key || !textCase || !key.entries) continue;
            const labelExpr = caseLabelExpr(encoding.legend?.labelExpr, textCase, key.entries);
            if (labelExpr) encoding.legend = { ...(encoding.legend ?? {}), labelExpr };
        }
    });
}

/** What a Vega-Lite legend states for itself: its config merged under its own settings. */
function keyFromSpec(spec: any, channel: string, encoding: any, table: any[], layout: LayoutResult, encodings: Record<string, any> | undefined): KeyToLayout {
    const config = spec.config?.legend ?? {};
    const legend = encoding.legend ?? {};
    const settings = { ...config, ...legend };
    const discrete = ['nominal', 'ordinal'].includes(encoding.type);
    const labelsStated = settings.labelExpr !== undefined || settings.format !== undefined || settings.formatType !== undefined
        || Boolean(legend.encoding?.labels);
    const values = Array.isArray(settings.values) ? settings.values : Array.isArray(encoding.scale?.domain) ? encoding.scale.domain : undefined;
    const tableValues = table.map((row) => row[encoding.field]);
    const labels = discrete ? [...new Set<string>((values ?? tableValues).filter((value: any) => value != null).map(String))] : undefined;
    const title = settings.title !== undefined ? settings.title
        : encoding.title !== undefined ? encoding.title : encoding.aggregate ? null : encoding.field;
    const numericGradient = !discrete && ['color', 'fill', 'stroke', 'opacity'].includes(channel)
        && settings.type !== 'symbol' && !['quantize', 'quantile', 'threshold', 'bin-ordinal'].includes(encoding.scale?.type);
    const preferred = legend.orient ?? config.orient ?? 'right';
    const authored = encodings?.[channel]?.legend;
    const fixed = authored?.orient !== undefined || (!encodings && (legend.orient !== undefined || config.orient !== undefined))
        || !['left', 'right', 'top', 'bottom'].includes(preferred);
    const fixedTitle = authored?.titleOrient !== undefined || (!encodings && (legend.titleOrient !== undefined || config.titleOrient !== undefined))
        || Boolean(legend.encoding?.title);
    const font = spec.config?.font ?? 'sans-serif';
    return {
        gradient: numericGradient,
        // A stepped scale's bins are drawn side by side as one bar.
        ...(!discrete && ['color', 'fill', 'stroke', 'opacity'].includes(channel) && settings.type !== 'symbol'
            && ['quantize', 'quantile', 'threshold'].includes(encoding.scale?.type) ? { bar: true } : {}),
        ...(labels ? { labels } : { valueLabels: (values ?? tableValues).map((value: any) => String(value)) }),
        count: Array.isArray(values) ? values.length : discrete ? new Set(tableValues).size : 5,
        title: typeof title === 'string' ? title : null,
        style: {
            labelFont: settings.labelFont ?? font, labelFontSize: settings.labelFontSize ?? layout.legendFontSize,
            labelFontWeight: settings.labelFontWeight ?? 'normal', labelFontStyle: settings.labelFontStyle ?? 'normal',
            titleFont: settings.titleFont ?? font, titleFontSize: settings.titleFontSize ?? layout.titleFontSize,
            titleFontWeight: settings.titleFontWeight ?? 'bold', titleFontStyle: settings.titleFontStyle ?? 'normal',
            ...(settings.symbolSize !== undefined ? { symbolSize: settings.symbolSize } : {}),
            padding: settings.padding ?? 0,
            ...(settings.rowPadding !== undefined ? { rowPadding: settings.rowPadding } : {}),
            ...(settings.columnPadding !== undefined ? { columnPadding: settings.columnPadding } : {}),
            ...(settings.labelOffset !== undefined ? { labelOffset: settings.labelOffset } : {}),
            ...(settings.titlePadding !== undefined ? { titlePadding: settings.titlePadding } : {}),
            ...(settings.gradientLength !== undefined ? { gradientLength: settings.gradientLength } : {}),
            ...(settings.gradientThickness !== undefined ? { gradientThickness: settings.gradientThickness } : {}),
            ...(settings.columns !== undefined ? { columns: settings.columns } : {}),
            ...(settings.labelLimit !== undefined ? { labelLimit: settings.labelLimit } : {}),
            ...(settings.titleLimit !== undefined || settings.titleLineHeight !== undefined || legend.encoding?.title ? { titleLimit: settings.titleLimit ?? 0 } : {}),
            labelsStated,
        },
        ...(channel === 'size' ? { largestSymbol: Math.max(...(encoding.scale?.range?.filter?.((value: any) => typeof value === 'number') ?? [400])) } : {}),
        orient: preferred,
        fixed,
        fixedTitle,
        ...(config.direction !== undefined ? { direction: config.direction } : {}),
        ...(config.titleOrient !== undefined ? { titleOrient: config.titleOrient } : {}),
        ...(legend.direction !== undefined ? { ownDirection: legend.direction } : {}),
        ...(legend.titleOrient !== undefined ? { ownTitleOrient: legend.titleOrient } : {}),
    };
}

/**
 * Lay out the legends of a Vega-Lite spec Flint did not plan, from the settings the spec states:
 * one key per field, type, scale and legend, set by the same rules as a planned chart's keys.
 */
export function vlWrapLegendText(
    spec: any,
    context: Pick<import('../core/types').InstantiateContext, 'layout' | 'canvasSize' | 'table' | 'plot'> & { encodings?: Record<string, any> },
    measure: TextMeasurer = rendererTextMeasurer,
): void {
    if (spec.config?.legend?.disable) return;
    const groups: Array<{ channel: string; encoding: any; refs: any[] }> = [];
    const seen = new Map<string, number>();
    walk(spec, (node) => {
        for (const channel of KEY_CHANNELS) {
            const encoding = node.encoding?.[channel];
            if (!encoding?.field || encoding.legend === null || encoding.legend === false || encoding.scale === null) continue;
            const id = JSON.stringify([encoding.field, encoding.type, channel === 'size' ? 'size' : 'ink', encoding.scale, encoding.legend, encoding.title]);
            const found = seen.get(id);
            if (found !== undefined) groups[found].refs.push(encoding);
            else {
                seen.set(id, groups.length);
                groups.push({ channel, encoding, refs: [encoding] });
            }
        }
    });
    if (!groups.length) return;
    const layoutResult = context.layout;
    const plot = context.plot ?? { width: layoutResult.subplotWidth ?? context.canvasSize.width, height: layoutResult.subplotHeight ?? context.canvasSize.height };
    const keys = groups.map((group) => keyFromSpec(spec, group.channel, group.encoding, context.table ?? [], layoutResult, context.encodings));
    const planned = planKeyLayout(keys, drawnPanel(spec, plot, layoutResult), measure);
    groups.forEach((group, index) => {
        const laid = planned.keys[index];
        if (!laid) return;
        const legend = keyLegend(group.encoding.legend, laid, keys[index].labels, undefined, spec.config?.legend?.orient);
        for (const encoding of group.refs) encoding.legend = structuredClone(legend);
    });
    writeEdges(spec, planned.edges);
    spec._legendLayout = {
        plotWidth: planned.plot.width, plotHeight: planned.plot.height,
        legends: groups.map((group, index) => ({ field: group.encoding.field, orient: planned.keys[index]!.orient,
            width: planned.keys[index]!.width, height: planned.keys[index]!.height, fontSize: planned.keys[index]!.labelFontSize })),
        overflow: planned.overflow,
    };
}

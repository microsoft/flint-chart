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
function keyLegend(legend: any, layout: KeyLayout, labels: string[] | undefined, offset?: number): any {
    const out = { ...(legend ?? {}) };
    // The key's air to the plot, as planned; an author's offset stands.
    if (offset !== undefined && out.offset === undefined) out.offset = offset;
    // A key moved off its edge, or pinned to one by its author (`legend.orient` on a Flint encoding,
    // which the encoding Vega-Lite reads does not carry), stands on the edge planned for it; Vega-Lite
    // would otherwise draw it on the right.
    if (layout.moved || (out.orient === undefined && layout.orient !== 'right')) {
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

export function vlWriteKeyLayout(
    spec: any, plan: LegendPlan, plot: { width: number; height: number }, layoutResult: LayoutResult, measure: TextMeasurer,
): void {
    const layout = plan.layout ?? (plan.keyInputs ? planKeyLayout(plan.keyInputs, drawnPanel(spec, plot, layoutResult), measure, plan.preferences) : undefined);
    if (!layout || spec.config?.legend?.disable || !layout.keys.some(Boolean)) return;
    walk(spec, (node) => {
        for (const channel of KEY_CHANNELS) {
            const encoding = node.encoding?.[channel];
            if (!encoding?.field || encoding.legend === null || encoding.legend === false || encoding.scale === null) continue;
            const key = plannedKeyFor(plan.keys, channel, encoding);
            const index = key ? plan.keys.indexOf(key) : -1;
            const keyLayout = index >= 0 ? layout.keys[index] : undefined;
            if (!key || !keyLayout) continue;
            encoding.legend = keyLegend(encoding.legend, keyLayout, key.entries, layout.offsets?.[keyLayout.orient as 'top']);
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
        const legend = keyLegend(group.encoding.legend, laid, keys[index].labels);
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

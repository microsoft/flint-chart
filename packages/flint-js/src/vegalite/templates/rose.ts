// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * Rose Chart (Nightingale / Coxcomb chart) template.
 *
 * A rose chart is essentially a bar chart on a polar axis:
 *   - x (categorical)  → theta (angular position of each category)
 *   - y (quantitative)  → radius (bar height / sector radius)
 *   - color             → stacking within each angular slice (like stacked bar)
 *
 * Implementation note: the template uses a flat (non-layered) spec as its
 * base.  For non-faceted charts the instantiate function dynamically adds
 * a text-label layer.  Faceted charts stay flat and use encoding.facet,
 * because the restructureFacets pipeline path (facet + spec.layer) does
 * not render arc marks correctly.
 */

import { ChartTemplateDef, ChartPropertyDef, PlotPlanContext } from '../../core/types';
import {
    fieldsFromEncodingChannels,
    firstDiscreteEncodingField,
    legendMatchedHits,
    targetFromHits,
} from '../../core/interaction-semantics';
import {
    annotationCandidates,
    presentAnnotationUpdate,
    valueAnnotationText,
} from '../../interactive/presentation/annotation';
import { withInteractionTextLabel } from '../interaction-provenance';
import { setMarkProp } from './utils';

/** A rose is square: the shorter side of the subplot, which accounts for faceting. */
function roseSize(ctx: PlotPlanContext): number {
    const subW = ctx.layout.subplotWidth ?? ctx.canvasSize.width;
    const subH = ctx.layout.subplotHeight ?? ctx.canvasSize.height;
    return Math.min(subW, subH);
}

export const roseChartDef: ChartTemplateDef = {
    planPlot: (ctx) => {
        const size = roseSize(ctx);
        return { width: size, height: size };
    },
    chart: "Rose Chart",
    template: {
        mark: {
            type: "arc",
            stroke: "white",
            padAngle: 0.02,
        },
        encoding: {},
    },
    channels: ["x", "y", "color", "column", "row"],
    interactionSupport: {
        elements: true,
        region: ['cartesian', 'angular'],
        legend: true,
    },
    markCognitiveChannel: 'area',
    semanticInteractions: ({ resolvedEncodings }) => {
        const categoryField = firstDiscreteEncodingField(resolvedEncodings, ['x']);
        const seriesField = firstDiscreteEncodingField(resolvedEncodings, ['color']);
        const valueField = resolvedEncodings.y?.field;
        const colorLegendField = resolvedEncodings.color?.field ?? resolvedEncodings.x?.field;
        return {
            fields: fieldsFromEncodingChannels(resolvedEncodings, ['x', 'color']),
            categoryField,
            seriesField,
            legendFields: colorLegendField ? { color: colorLegendField } : undefined,
            selectableMarks: ['arc'],
            annotationMarkType: 'arc',
            renderHoverStyles: { arc: { opacity: 'contrast' } },
            resolve: (event, context) => {
                const legendField = event.legend?.field ?? seriesField ?? categoryField;
                let hits = event.role === 'legend-item' && legendField
                    ? legendMatchedHits(event, context, legendField)
                    : event.hits;
                if (event.role === 'text-label' && categoryField) {
                    const category = event.hits[0]?.datum[categoryField];
                    hits = context.allHits.filter((hit) => hit.datum[categoryField] === category);
                }
                return targetFromHits(hits, context.keyField, {
                    kind: 'mark',
                    role: event.role === 'text-label' ? 'text-label' : 'polar-bar',
                });
            },
            presentUpdate: presentAnnotationUpdate(
                () => annotationCandidates('outer-radial'),
                valueAnnotationText(valueField),
            ),
        };
    },

    // Polar charts have no positional axes — declare no banded axes
    // so the layout pipeline won't produce step-based sizing.
    declareLayoutMode: () => ({}),

    structure: (ctx) => {
        // Categories go round the circle and values out from it, so no field sits on x or y.
        const { x, y, color, column, row } = ctx.channelSemantics;
        const sliceColor = color?.field ? { field: color.field, type: color.type }
            : x?.field ? { field: x.field, type: ctx.resolvedTypes?.x ?? x.type ?? 'nominal' } : undefined;
        return {
            marks: column?.field || row?.field ? ['arc'] : ['arc', 'text'],
            ...(x?.field ? { angle: { type: 'nominal', fields: [x.field] } } : {}),
            ...(y?.field ? { radius: { type: 'quantitative', fields: [y.field] } } : {}),
            ...(sliceColor ? { series: sliceColor } : {}),
            stacking: 'none',
        };
    },
    instantiate: (spec, ctx) => {
        if (!spec.encoding) spec.encoding = {};

        const { x, y, color, column, row, ...rest } = ctx.resolvedEncodings;
        const isFaceted = !!(column || row);

        // Slice ordering: 'none' keeps the category/data order; 'descending' /
        // 'ascending' reorder the angular wedges (and their colours) by each
        // category's total. We resolve the order to an EXPLICIT array so that
        // both theta (slice angle) and the colour/legend follow the same order —
        // a `{field, op}` sort on theta alone does not reliably reorder the
        // wedges of a stacked arc.
        const sortSlices = ctx.chartProperties?.sortSlices;
        let sliceOrder: string[] | undefined;
        if ((sortSlices === 'descending' || sortSlices === 'ascending') && x?.field && y?.field) {
            const totals = new Map<string, number>();
            for (const rr of ctx.table) {
                const c = String((rr as any)[x.field] ?? '');
                totals.set(c, (totals.get(c) ?? 0) + (Number((rr as any)[y.field]) || 0));
            }
            sliceOrder = [...totals.keys()].sort((a, b) =>
                sortSlices === 'descending'
                    ? (totals.get(b) ?? 0) - (totals.get(a) ?? 0)
                    : (totals.get(a) ?? 0) - (totals.get(b) ?? 0),
            );
        }

        // ── theta encoding (shared) ──
        if (x) {
            const thetaEnc: any = { ...x };
            if (thetaEnc.type === 'quantitative' || thetaEnc.type === 'temporal') {
                thetaEnc.type = 'nominal';
            }
            // Remove sort references to positional channels (x/y) — they are
            // remapped to theta/radius and Vega-Lite can't resolve "-y" etc.
            if (typeof thetaEnc.sort === 'string' && /^-?[xy]$/.test(thetaEnc.sort)) {
                delete thetaEnc.sort;
            }
            delete thetaEnc.scale;
            thetaEnc.stack = true;

            // Rotate so the first slice aligns to 12 o'clock.
            // 'center' (default): wedge center at top; 'left': wedge left edge at top.
            const n = new Set(ctx.table.map((r: any) => r[x.field])).size;
            if (n > 0) {
                const alignment = ctx.chartProperties?.alignment ?? 'left';
                if (alignment === 'center') {
                    const halfSlice = Math.PI / n;
                    thetaEnc.scale = { range: [-halfSlice, 2 * Math.PI - halfSlice] };
                }
                // 'left': no range offset needed — default [0, 2π] puts left edge at top
            }

            // Reorder the angular wedges by category total when sorting.
            if (sliceOrder) {
                thetaEnc.sort = sliceOrder;
            }

            spec.encoding.theta = thetaEnc;
        }

        // ── Build radius encoding ──
        let radiusEnc: any | undefined;
        let radiusField: string | undefined;
        if (y) {
            radiusEnc = { ...y };
            if (typeof radiusEnc.sort === 'string' && /^-?[xy]$/.test(radiusEnc.sort)) {
                delete radiusEnc.sort;
            }
            radiusEnc.scale = { type: 'sqrt' };
            // Colour on the slice's own field names each wedge whole; only another field stacks within it.
            if (color && color.field !== x?.field) {
                radiusEnc.stack = true;
            }
            radiusField = radiusEnc.field;
        }

        // ── Build color encoding ──
        let colorEnc: any | undefined;
        if (color) {
            colorEnc = color;
        } else if (x) {
            // No color channel: color by category (like a pie chart)
            colorEnc = { field: x.field, type: x.type || 'nominal' };
            if (sliceOrder) {
                colorEnc.sort = sliceOrder;
            } else if (Array.isArray(x.sort)) {
                colorEnc.sort = x.sort;
            }
        }

        if (isFaceted) {
            // ── FACETED: keep flat spec with encoding.facet ──
            // The VL facet + spec.layer restructuring doesn't render arc
            // marks correctly.  Using encoding.facet inline on a unit
            // spec (single mark) works reliably.
            if (radiusEnc) spec.encoding.radius = radiusEnc;
            if (colorEnc)  spec.encoding.color  = colorEnc;

            if (column && !row) {
                const facetEnc: any = { ...column };
                const facetCount = new Set(ctx.table.map((r: any) => r[column.field])).size;
                facetEnc.columns = facetCount <= 6
                    ? facetCount
                    : Math.ceil(Math.sqrt(facetCount));
                spec.encoding.facet = facetEnc;
            } else if (row && !column) {
                spec.encoding.row = row;
            } else {
                spec.encoding.column = column;
                spec.encoding.row = row;
            }
        } else {
            // ── NON-FACETED: convert to layered spec for text labels ──
            const arcMark = spec.mark;
            spec.layer = [
                { mark: arcMark, encoding: {} as any },
                withInteractionTextLabel({
                    mark: { type: "text", radiusOffset: 15, fontSize: 11 },
                    encoding: {} as any,
                }, {
                    fields: x?.field ? [x.field] : undefined,
                    presentation: 'independent',
                }),
            ];
            delete spec.mark;

            // radius → arc layer only
            if (radiusEnc) {
                spec.layer[0].encoding.radius = radiusEnc;
            }

            // color → arc layer only (so text layer isn't split by color)
            if (colorEnc) {
                spec.layer[0].encoding.color = colorEnc;
            }

            // text label layer: one label per category
            if (x && spec.layer[1]) {
                const textLayer = spec.layer[1];
                textLayer.encoding.text = { field: x.field, type: x.type || 'nominal' };

                if (radiusField) {
                    // Aggregate: collapse to one row per category so labels
                    // aren't duplicated per color segment.
                    textLayer.transform = [
                        {
                            aggregate: [{ op: 'sum', field: radiusField, as: radiusField }],
                            groupby: [x.field],
                        },
                    ];
                    textLayer.encoding.radius = {
                        field: radiusField,
                        type: 'quantitative',
                        scale: { type: 'sqrt' },
                    };
                }
            }
        }

        // ── Fallbacks ──
        const hasRadius = spec.encoding.radius || spec.layer?.[0]?.encoding?.radius;
        if (!hasRadius) {
            const fallback = { aggregate: 'count', type: 'quantitative', scale: { type: 'sqrt' } };
            if (spec.layer) {
                spec.layer[0].encoding.radius = fallback;
            } else {
                spec.encoding.radius = fallback;
            }
        }
        if (!spec.encoding.theta) {
            spec.encoding.theta = { aggregate: 'count', type: 'quantitative' };
        }

        // ── Pass-through channels ──
        const mappedChannels = new Set(['x', 'y', 'color', 'column', 'row', 'radius', 'size', 'theta', 'facet']);
        for (const [ch, enc] of Object.entries(rest)) {
            if (mappedChannels.has(ch)) continue;
            if (!enc.field && !enc.aggregate) continue;
            spec.encoding[ch] = enc;
        }

        // ── Sizing: square aspect ratio, planned by `planPlot` ──
        const size = roseSize(ctx);
        spec.width = ctx.plot?.width ?? size;
        spec.height = ctx.plot?.height ?? size;

        // ── Chart properties ──
        const config = ctx.chartProperties;
        if (config) {
            const markTarget = spec.layer ? spec.layer[0] : spec;
            if (config.padAngle > 0) {
                markTarget.mark = setMarkProp(markTarget.mark, 'padAngle', config.padAngle);
            }
        }
    },

    properties: [
        { key: "padAngle", label: "Gap", type: "continuous", min: 0, max: 0.1, step: 0.005, defaultValue: 0 },
        {
            key: 'alignment', label: 'Alignment', type: 'discrete', options: [
                { value: 'left', label: 'Left (default)' },
                { value: 'center', label: 'Center' },
            ],
        },
        {
            key: 'sortSlices', label: 'Sort slices', type: 'discrete', options: [
                { value: 'none', label: 'Data order' },
                { value: 'descending', label: 'Largest first' },
                { value: 'ascending', label: 'Smallest first' },
            ],
            defaultValue: 'none',
        },
    ] as ChartPropertyDef[],
};

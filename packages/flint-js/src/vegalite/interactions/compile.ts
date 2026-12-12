import { DISPUTED_FEATURE } from '../../chart-types/boundaries';
import { ROUTE_DATUM } from '../templates/map-routes';
import type { ChartInteractionResolver, StatedValue } from '../../core/interaction-semantics';
import type { InteractionCapability } from '../../core/interaction-spec';
import {
    isCanvasInteraction,
    type ChartUpdatePresenter,
    type InteractionContext,
    type InteractionDef,
} from '../../interactive/interactions';
import { toCanvasInteractionEvent } from '../../interactive/canvas-interaction';
import { admitInteractions, navigationAxesFor } from '../../interactive/spec/admission';
import { INTERACTION_ROW } from '../../core/interaction-semantics';
import { affordsTarget } from '../../interactive/affordances';
import { DEFAULT_DIM_OPACITY } from '../../interactive/presets/utils';
import { INTERACTION_PROVENANCE, type InteractionProvenance } from '../interaction-provenance';
import type { AnnotationDesign } from '../../core/theme/types';
import type {
    HoverStyle,
    SelectionBoundaryStyle,
    ContinuousColorFocusStyle,
    LegendDomain,
    SelectionStyle,
    VegaInteractionPlan,
} from './contracts';
import { injectSceneMotion } from './scene-motion';
import {
    INTERACTION_KEY,
    INTERACTION_LEGEND_CHANNEL,
    INTERACTION_LEGEND_FIELD,
    INTERACTION_ROLE,
    PATH_KEY_SUFFIX,
} from './hit-adapter';
import {
    HIDDEN_STORE,
    LEGEND_HIDDEN_STORE,
    HOVER_STORE,
    INTERACTION_STORE,
    LEGEND_HOVER_STORE,
    AXIS_HOVER_STORE,
    LEGEND_SELECTION_STORE,
    STYLE_SIGNAL,
    DIM_SIGNAL,
    DIM_RELATIVE_SIGNAL,
} from './stores';
import { isDarkPage } from '../../core/annotation/color';
import type { TemporalAxisPlanInputs } from '../instantiate-spec';
import { bindTemporalAxisTicks, navigationDomainSignal, walkVegaGroups } from './live-layout';
import {
    GEO_AXIS_SCALES,
    GEO_EXTENT_SIGNAL,
    GEO_PROJECTION_SIGNAL,
    GEO_ROTATE_SIGNAL,
    geoLevelGate,
    isGlobeProjection,
    type GeoLevelConfig,
    type GeoPreProjection,
} from './navigation-geo';

const CLEAR_MARK = '__flint_interaction_clear';
const LEGEND_ENTRY_MARK = '__flint_legend_entry';
const SUPPORTED_SPEC_MARKS = new Set(['arc', 'area', 'bar', 'boxplot', 'circle', 'geoshape', 'line', 'point', 'rect', 'rule', 'tick']);

interface TemplateInteractionSemantics {
    chartType?: string;
    capabilities: readonly InteractionCapability[];
    fields: string[];
    identityFields?: readonly string[];
    identityCandidates?: readonly string[];
    orderField?: string;
    value?: StatedValue;
    sourceRecords?: readonly Record<string, unknown>[];
    provenanceFields?: readonly string[];
    temporalProvenanceFields?: readonly string[];
    rangeProvenance?: readonly { field: string; startField: string; endField: string }[];
    categoryField?: string;
    seriesField?: string;
    resolveGroupValue?: InteractionContext['resolveGroupValue'];
    legendFields?: Record<string, string>;
    axisFields?: Partial<Record<'x' | 'y', { field: string; type: string }>>;
    /** The axis the series run along; `inspect-index` reads along it unless the author names one. */
    indexAxis?: 'x' | 'y';
    rangeLegendChannels?: readonly string[];
    selectableMarks: string[];
    annotationMarkType?: string;
    navigationAxes?: ('x' | 'y')[];
    geoNavigation?: boolean;
    geoLevels?: GeoLevelConfig;
    geoPreProjection?: GeoPreProjection;
    reorderAxis?: { axis: 'x' | 'y'; field: string; includeConnectiveMarks?: boolean; markTypes?: readonly string[] };
    reorderAxes?: readonly { axis: 'x' | 'y'; field: string; includeConnectiveMarks?: boolean; markTypes?: readonly string[] }[];
    renderHoverStyles?: Record<string, HoverStyle>;
    renderSelectionStyles?: Record<string, SelectionStyle>;
    selectionBoundary?: SelectionBoundaryStyle;
    continuousColorFocus?: ContinuousColorFocusStyle;
    annotationDesign?: AnnotationDesign;
    neutralizeContinuousColor?: boolean;
    resolve?: ChartInteractionResolver;
    presentUpdate?: ChartUpdatePresenter;
}

export function withoutSemanticInteractionField(value: unknown): unknown {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
        .filter(([field]) => field !== '_vgsid_' && !field.startsWith('__')));
}

function markType(mark: unknown): string | undefined {
    return typeof mark === 'string'
        ? mark
        : typeof mark === 'object' && mark !== null
            ? (mark as Record<string, unknown>).type as string | undefined
            : undefined;
}

function expandInteractiveLinePoints(spec: Record<string, any>): void {
    const type = markType(spec.mark);
    if (type === 'line' && typeof spec.mark === 'object' && spec.mark.point) {
        const lineMark = { ...spec.mark };
        const point = lineMark.point;
        // The dots move to their own layer; `false` keeps a house's `config.line.point` from drawing them again.
        lineMark.point = false;
        spec.layer = [
            { mark: lineMark },
            { mark: typeof point === 'object' ? { type: 'point', ...point } : { type: 'point', filled: true } },
        ];
        delete spec.mark;
        const { facet, row, column, ...encoding } = spec.encoding ?? {};
        if (facet || row || column) {
            // A layer drops facet channels, so the facet becomes the operator around it.
            if (facet) {
                const { columns, ...field } = facet;
                spec.facet = field;
                if (columns !== undefined) spec.columns = columns;
            } else {
                spec.facet = { ...(row ? { row } : {}), ...(column ? { column } : {}) };
            }
            const inner: Record<string, any> = { layer: spec.layer, encoding };
            for (const key of ['width', 'height', 'params', 'projection', 'view'] as const) {
                if (spec[key] === undefined) continue;
                inner[key] = spec[key];
                delete spec[key];
            }
            delete spec.layer;
            delete spec.encoding;
            spec.spec = inner;
        }
    }
    if (spec.spec && typeof spec.spec === 'object') expandInteractiveLinePoints(spec.spec);
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) expandInteractiveLinePoints(child);
    }
}

function keyExpression(fields: readonly string[]): string {
    return fields
    .map((field) => `replace(toString(datum[${JSON.stringify(field)}]), '|', '\\|')`)
        .join(` + '|' + `);
}

/** Dots, whichever glyph draws them: a house that redraws a template's circles as squares keeps them selectable. */
const DOT_MARKS = new Set(['point', 'circle', 'square']);

/** Vega-Lite's opacity for unaggregated dots and ticks that state none. */
const VEGA_LITE_REDUCED_OPACITY = 0.7;

/** A mark property as Vega-Lite resolves it: the mark's own, then its styles (later wins), then `config[type]`, then `config.mark`. */
function markPropOrConfig(node: Record<string, any>, type: string, property: string, config: Record<string, any> | undefined): unknown {
    const mark = typeof node.mark === 'object' && node.mark !== null ? node.mark : {};
    if (mark[property] !== undefined) return mark[property];
    const styles = [type, ...(Array.isArray(mark.style) ? mark.style : mark.style ? [mark.style] : [])];
    const styled = styles.reduce<unknown>((value, style) => config?.style?.[style]?.[property] ?? value, undefined);
    return styled ?? config?.[type]?.[property] ?? config?.mark?.[property];
}

/**
 * The opacity an unencoded mark is drawn at, which focus keeps for the marks it does not dim: the
 * mark's or its config's, else Vega-Lite's 0.7 for unaggregated dots and ticks, else 1. A theme
 * that fades its dots, or leaves them at Vega-Lite's fade, keeps the fade once interactive.
 */
function idleMarkOpacity(node: Record<string, any>, type: string, encoding: Record<string, any>, config: Record<string, any> | undefined): number {
    const opacity = markPropOrConfig(node, type, 'opacity', config);
    if (typeof opacity === 'number') return opacity;
    if (opacity !== undefined || markPropOrConfig(node, type, 'fillOpacity', config) !== undefined) return 1;
    const aggregated = Object.values(encoding).some((definition) =>
        (Array.isArray(definition) ? definition : [definition]).some((entry) => entry && typeof entry === 'object' && entry.aggregate));
    return ['point', 'circle', 'square', 'tick'].includes(type) && !aggregated ? VEGA_LITE_REDUCED_OPACITY : 1;
}

function isSelectable(type: string, selectableMarks: ReadonlySet<string>): boolean {
    if (selectableMarks.has(type)) return true;
    return DOT_MARKS.has(type) && [...DOT_MARKS].some((dot) => selectableMarks.has(dot));
}

/**
 * The opacity a mark recedes to outside an emphasis: an emphasis level scales the mark's own
 * opacity (a dot drawn at 0.7 recedes from 0.7, not from 1), a stated opacity replaces it.
 */
function recededOpacity(authored: number): string {
    return `${DIM_RELATIVE_SIGNAL} ? ${authored} * ${DIM_SIGNAL} : min(${DIM_SIGNAL}, ${authored})`;
}

function instrumentNode(
    node: Record<string, any>,
    inherited: Record<string, any>,
    semanticFields: readonly string[],
    continuousColorFocus: ContinuousColorFocusStyle | undefined,
    selectableMarks: ReadonlySet<string>,
    config: Record<string, any> | undefined,
    pageInk?: string,
): boolean {
    const type = markType(node.mark);
    const selectable = !!type && SUPPORTED_SPEC_MARKS.has(type) && isSelectable(type, selectableMarks);
    const provenance = node[INTERACTION_PROVENANCE] as InteractionProvenance | undefined;
    if (provenance?.role === 'decorative') {
        // Chrome drawn from the chart's rows — a panel's floor rule keeps its first one — must not
        // carry that row's identity: keyed upstream, it would answer the pointer as the data point.
        node.transform = [...(Array.isArray(node.transform) ? node.transform : []), { calculate: 'null', as: INTERACTION_KEY }];
        return false;
    }
    const textLabel = provenance?.role === 'text-label';
    const legendLabel = provenance?.role === 'legend-label';
    if (!selectable && !textLabel && !legendLabel) return false;
    if (textLabel || legendLabel) {
        const identityFields = provenance.identity === 'inherit'
            ? semanticFields
            : provenance.identity.fields;
        node.transform = [
            ...(Array.isArray(node.transform) ? node.transform : []),
            ...keyTransforms(identityFields, !aggregatesRows(node, inherited)),
            { calculate: `'${provenance.role}'`, as: INTERACTION_ROLE },
            ...(legendLabel && provenance.legend ? [
                { calculate: JSON.stringify(provenance.legend.channel), as: INTERACTION_LEGEND_CHANNEL },
                { calculate: JSON.stringify(provenance.legend.field), as: INTERACTION_LEGEND_FIELD },
            ] : []),
        ];
    }
    const encoding = { ...inherited, ...(node.encoding ?? {}) };
    // Value conditions the template put on the opacity — a globe hiding what stands behind its
    // horizon — are gates focus must not lift: they stay first, and focus manages the rest.
    const opacityGates = opacityValueGates(encoding.opacity);
    const encodedOpacity = opacityGates ? undefined : encoding.opacity;
    const encodedColor = encoding.color;
    const continuousColor = continuousColorFocus
        && encodedColor?.field
        && (encodedColor.type === 'quantitative' || encodedColor.type === 'temporal')
        && !encodedColor.condition;
    const dataDrivenOpacity = encodedOpacity?.field && !encodedOpacity.condition;
    const receded = `length(data('${INTERACTION_STORE}')) && !indata('${INTERACTION_STORE}', 'key', datum.${INTERACTION_KEY})`;
    if ((textLabel || legendLabel) && provenance.presentation === 'on-mark') {
        // A label drawn on its mark was inked against the mark's fill; as the mark recedes toward
        // the page, the label takes the page's ink so it stays readable.
        if (textLabel && pageInk) {
            const markColor = typeof node.mark === 'object' ? node.mark?.color ?? node.mark?.fill : undefined;
            const existing = node.encoding?.color;
            const recededInk = { test: receded, value: pageInk };
            node.encoding = {
                ...(node.encoding ?? {}),
                color: existing && typeof existing === 'object'
                    ? { ...existing, condition: [recededInk, ...(existing.condition ? (Array.isArray(existing.condition) ? existing.condition : [existing.condition]) : [])] }
                    : { condition: recededInk, ...(typeof markColor === 'string' ? { value: markColor } : {}) },
            };
        }
        return true;
    }
    if ((encodedOpacity && typeof encodedOpacity.value !== 'number' && !dataDrivenOpacity)
        || encoding.fillOpacity || encoding.strokeOpacity) return false;
    const authoredOpacity = typeof encodedOpacity?.value === 'number'
        ? encodedOpacity.value
        : idleMarkOpacity(node, type!, encoding, config);
    if (typeof node.mark === 'object' && typeof node.mark.opacity === 'number') {
        node.mark = { ...node.mark };
        delete node.mark.opacity;
    }
    const isPath = type === 'line' || type === 'area';
    const hoverTest = `indata('${HOVER_STORE}', 'key', datum.${INTERACTION_KEY})`;
    const existingDetail = node.encoding?.detail;
    const selectionTest = isPath
        ? `!length(data('${INTERACTION_STORE}'))`
        : `!length(data('${INTERACTION_STORE}')) || indata('${INTERACTION_STORE}', 'key', datum.${INTERACTION_KEY})`;
    const gated = (opacity: Record<string, any>): Record<string, any> => {
        if (!opacityGates) return opacity;
        const own = opacity.condition === undefined ? [] : Array.isArray(opacity.condition) ? opacity.condition : [opacity.condition];
        return { ...opacity, condition: [...opacityGates, ...own] };
    };
    node.encoding = {
        ...(node.encoding ?? {}),
        ...(isPath ? {} : {
            detail: existingDetail == null
                ? { field: INTERACTION_KEY, type: 'nominal' }
                : [...(Array.isArray(existingDetail) ? existingDetail : [existingDetail]), { field: INTERACTION_KEY, type: 'nominal' }],
        }),
        ...(continuousColor ? {
            color: {
                ...(encodedColor.legend !== undefined ? { legend: encodedColor.legend } : {}),
                condition: {
                    test: `${selectionTest} || ${hoverTest}`,
                    ...Object.fromEntries(Object.entries(encodedColor).filter(([key]) => key !== 'legend')),
                },
                value: continuousColorFocus.mutedFill,
            },
        } : {}),
        // The receded opacity follows the emphasis level each render (DIM_SIGNAL); a label recedes
        // less than its mark, so the values of the marks set back can still be read.
        opacity: gated(continuousColor ? { value: authoredOpacity } : dataDrivenOpacity ? {
            condition: { test: selectionTest, ...encodedOpacity },
            value: { expr: DIM_SIGNAL },
        } : {
            condition: {
                test: `${selectionTest} || ${hoverTest}`,
                value: authoredOpacity,
            },
            value: { expr: textLabel ? `min(${authoredOpacity}, max(${recededOpacity(authoredOpacity)}, 0.5))` : recededOpacity(authoredOpacity) },
        }),
    };
    return true;
}

/**
 * The value conditions of an opacity that states nothing else — no field, no value of its own —
 * which a template set to hide marks under a test; undefined for any other opacity.
 */
function opacityValueGates(opacity: any): Record<string, any>[] | undefined {
    if (!opacity || typeof opacity !== 'object' || opacity.field !== undefined || opacity.value !== undefined) return undefined;
    const conditions = Array.isArray(opacity.condition) ? opacity.condition : opacity.condition ? [opacity.condition] : [];
    if (!conditions.length || !conditions.every((condition: any) => typeof condition?.test === 'string' && typeof condition.value === 'number')) return undefined;
    return conditions;
}

/** The ink text reads in on the chart's page, for a label whose mark recedes into it. */
function pageTextInk(spec: Record<string, any>): string {
    const background = typeof spec.background === 'string' ? spec.background
        : typeof spec.config?.background === 'string' ? spec.config.background : '#ffffff';
    return isDarkPage(background) ? '#e6e6e6' : '#333333';
}

function instrumentMarks(
    spec: Record<string, any>,
    inherited: Record<string, any>,
    semanticFields: readonly string[],
    continuousColorFocus: ContinuousColorFocusStyle | undefined,
    selectableMarks: ReadonlySet<string>,
    config: Record<string, any> | undefined,
    pageInk?: string,
): boolean {
    const encoding = { ...inherited, ...(spec.encoding ?? {}) };
    let instrumented = instrumentNode(
        spec,
        inherited,
        semanticFields,
        continuousColorFocus,
        selectableMarks,
        config,
        pageInk,
    );
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) {
            instrumented = instrumentMarks(
                child,
                encoding,
                semanticFields,
                continuousColorFocus,
                selectableMarks,
                config,
                pageInk,
            ) || instrumented;
        }
    }
    if (spec.spec && typeof spec.spec === 'object') {
        instrumented = instrumentMarks(
            spec.spec,
            encoding,
            semanticFields,
            continuousColorFocus,
            selectableMarks,
            config,
            pageInk,
        ) || instrumented;
    }
    return instrumented;
}

/** The node that owns the inline rows, searched the way `inlineRows` reads them. */
function inlineDataNode(spec: Record<string, any>): Record<string, any> | undefined {
    if (Array.isArray(spec?.data?.values)) return spec;
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) {
            const node = inlineDataNode(child);
            if (node && node.data.values.length > 0) return node;
        }
    }
    return spec.spec && typeof spec.spec === 'object' ? inlineDataNode(spec.spec) : undefined;
}

function inlineRows(spec: Record<string, any>): Record<string, any>[] {
    return inlineDataNode(spec)?.data.values ?? [];
}

function sameRow(left: Record<string, unknown>, right: Record<string, unknown>): boolean {
    const fields = Object.keys(left);
    return fields.length === Object.keys(right).length
        && fields.every((field) => field in right && Object.is(left[field], right[field]));
}

/**
 * Number the inline rows before any other transform, so each rendered datum
 * names its source row and provenance needs no matching. Only when the inline
 * rows are the source records, row for row; a template that reshapes its data
 * keeps the field match.
 */
function stampSourceRows(spec: Record<string, any>, sourceRecords: readonly Record<string, unknown>[]): boolean {
    const node = inlineDataNode(spec);
    const rows: Record<string, unknown>[] = node?.data.values ?? [];
    if (!node || rows.length !== sourceRecords.length || !rows.every((row, index) => sameRow(row, sourceRecords[index]))) {
        return false;
    }
    node.transform = [
        { window: [{ op: 'row_number', as: INTERACTION_ROW }] },
        ...(Array.isArray(node.transform) ? node.transform : []),
    ];
    return true;
}

function pinChannelDomain(
    spec: Record<string, any>,
    channel: string,
    field: string,
    rows: readonly Record<string, any>[],
    live: LegendDomain[],
): void {
    const encoding = spec.encoding?.[channel];
    if (encoding && encoding.field === field && encoding.scale?.domain === undefined) {
        const values = [...new Set(rows.map((row) => row?.[field]).filter((value) => value !== undefined))];
        const sort = encoding.sort;
        if (Array.isArray(sort)) {
            const order = new Map(sort.map((value: unknown, index: number) => [value, index]));
            values.sort((left, right) => (order.get(left) ?? Number.POSITIVE_INFINITY)
                - (order.get(right) ?? Number.POSITIVE_INFINITY));
        } else if (sort && typeof sort === 'object') {
            const grouped = new Map<unknown, number[]>();
            for (const row of rows) {
                const key = row?.[field];
                const value = sort.op === 'count' ? 1 : Number(row?.[sort.field]);
                if (key === undefined || !Number.isFinite(value)) continue;
                grouped.set(key, [...(grouped.get(key) ?? []), value]);
            }
            const aggregate = (key: unknown): number => {
                const entries = grouped.get(key) ?? [];
                if (sort.op === 'count') return entries.length;
                if (sort.op === 'min') return Math.min(...entries);
                if (sort.op === 'max') return Math.max(...entries);
                if (sort.op === 'mean' || sort.op === 'average') {
                    return entries.reduce((sum, value) => sum + value, 0) / entries.length;
                }
                return entries.reduce((sum, value) => sum + value, 0);
            };
            const direction = sort.order === 'ascending' ? 1 : -1;
            values.sort((left, right) => direction * (aggregate(left) - aggregate(right)));
        } else if (sort !== null) {
            // `sort: null` is the order the rows give, which `values` already holds.
            values.sort((left, right) => (left as any) < (right as any) ? -1 : (left as any) > (right as any) ? 1 : 0);
            if (sort === 'descending') values.reverse();
        }
        const continuous = encoding.type === 'quantitative' || encoding.type === 'temporal';
        const domain = continuous && values.length > 1
            ? [values[0], values[values.length - 1]]
            : values;
        encoding.scale = { ...(encoding.scale ?? {}), domain };
        if (encoding.type === 'quantitative' && values.length > 1 && !live.some((entry) => entry.channel === channel)) {
            live.push({ channel, field, descending: Number(values[0]) > Number(values[values.length - 1]) });
        }
    }
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) pinChannelDomain(child, channel, field, rows, live);
    }
    if (spec.spec && typeof spec.spec === 'object') pinChannelDomain(spec.spec, channel, field, rows, live);
}

/**
 * Hiding filters rows, which would otherwise shrink the legend and strand the hidden series
 * with no key left to click. Pinning the domain keeps every series listed.
 */
function pinLegendDomains(
    spec: Record<string, any>,
    legendFields: Readonly<Record<string, string>> | undefined,
): LegendDomain[] {
    const live: LegendDomain[] = [];
    const rows = inlineRows(spec);
    if (rows.length === 0) return live;
    for (const [channel, field] of Object.entries(legendFields ?? {})) {
        if (channel === 'size' || channel === 'opacity') continue;
        const values = [...new Set(rows.map((row) => row?.[field]).filter((value) => value !== undefined))];
        if (values.length === 0 || values.some((value) => typeof value !== 'string' && typeof value !== 'number')) continue;
        pinChannelDomain(spec, channel, field, rows, live);
        // A theme can draw the same field again as a mark's edge or fill (a faint ink's darker
        // outline): it must keep the colour's order, or each mark takes another series' edge.
        if (channel === 'color') for (const twin of ['stroke', 'fill']) pinChannelDomain(spec, twin, field, rows, []);
    }
    return live;
}

/** A row's key fields joined, and where it stands among the rows of its mark that they cannot tell apart. */
const INTERACTION_KEY_FIELDS = '__flint_interaction_key_fields';
const INTERACTION_TWIN = '__flint_interaction_twin';

/** Marks Vega-Lite draws one of per group of rows, whatever transforms come before them. */
const AGGREGATING_MARKS = new Set(['boxplot', 'errorbar', 'errorband']);

/** Whether a unit draws one mark per group of its rows: a composite that summarizes them, or an encoding that aggregates. */
function aggregatesRows(spec: Record<string, any>, inherited: Record<string, any> = {}): boolean {
    const type = markType(spec.mark);
    if (type && AGGREGATING_MARKS.has(type)) return true;
    return Object.values({ ...inherited, ...(spec.encoding ?? {}) }).some((encoding: any) => !!encoding?.aggregate);
}

/** Whether any unit of the spec draws one mark per group of its rows. */
function anyUnitAggregates(spec: Record<string, any>, inherited: Record<string, any> = {}): boolean {
    const encoding = { ...inherited, ...(spec.encoding ?? {}) };
    if (spec.mark !== undefined && aggregatesRows(spec, inherited)) return true;
    const children = (['layer', 'hconcat', 'vconcat', 'concat'] as const).flatMap((property) => (Array.isArray(spec[property]) ? spec[property] : []));
    return children.some((child) => anyUnitAggregates(child, encoding))
        || (!!spec.spec && typeof spec.spec === 'object' && anyUnitAggregates(spec.spec, encoding));
}

/**
 * A row's key. Where each row is its own mark, rows equal in every key field are still separate
 * marks: each after the first is named by its place among them. Where the mark summarizes groups
 * of rows, rows equal in every key field are one mark and share one key.
 */
function keyTransforms(fields: readonly string[], rowPerMark = true): Record<string, any>[] {
    return [
        { calculate: keyExpression(fields), as: INTERACTION_KEY_FIELDS },
        ...(rowPerMark ? [
            { window: [{ op: 'row_number', as: INTERACTION_TWIN }], groupby: [INTERACTION_KEY_FIELDS] },
            {
                calculate: `datum.${INTERACTION_TWIN} > 1 ? datum.${INTERACTION_KEY_FIELDS} + '#' + datum.${INTERACTION_TWIN} : datum.${INTERACTION_KEY_FIELDS}`,
                as: INTERACTION_KEY,
            },
        ] : [{ calculate: `datum.${INTERACTION_KEY_FIELDS}`, as: INTERACTION_KEY }]),
        // Hiding filters rows rather than blanking marks, so implicit domains, stacks and
        // aggregates redraw against what is left. Domains Flint pinned explicitly are unaffected.
        { filter: `!(length(data('${HIDDEN_STORE}')) && indata('${HIDDEN_STORE}', 'key', datum.${INTERACTION_KEY}))` },
    ];
}

function addLocalKeyTransforms(
    spec: Record<string, any>,
    fields: readonly string[],
    selectableMarks: ReadonlySet<string>,
    inherited: Record<string, any> = {},
): void {
    const type = markType(spec.mark);
    const provenance = spec[INTERACTION_PROVENANCE] as InteractionProvenance | undefined;
    if (provenance?.role === 'decorative') return;
    // A composition can hoist `data` to an ancestor, so a unit is keyed on its
    // own mark rather than on owning a data source.
    if (type && SUPPORTED_SPEC_MARKS.has(type) && isSelectable(type, selectableMarks)) {
        spec.transform = [
            ...(Array.isArray(spec.transform) ? spec.transform : []),
            ...keyTransforms(fields, !aggregatesRows(spec, inherited)),
        ];
    }
    const encoding = { ...inherited, ...(spec.encoding ?? {}) };
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) addLocalKeyTransforms(child, fields, selectableMarks, encoding);
    }
    if (spec.spec && typeof spec.spec === 'object') {
        addLocalKeyTransforms(spec.spec, fields, selectableMarks, encoding);
    }
}

function stripInteractionProvenance(spec: Record<string, any>): void {
    delete spec[INTERACTION_PROVENANCE];
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) stripInteractionProvenance(child);
    }
    if (spec.spec && typeof spec.spec === 'object') stripInteractionProvenance(spec.spec);
}

function clipNavigableMarks(spec: Record<string, any>): void {
    if (spec.mark !== undefined) {
        spec.mark = typeof spec.mark === 'string'
            ? { type: spec.mark, clip: true }
            : { ...spec.mark, clip: true };
    }
    for (const property of ['layer', 'hconcat', 'vconcat', 'concat'] as const) {
        if (!Array.isArray(spec[property])) continue;
        for (const child of spec[property]) clipNavigableMarks(child);
    }
}

export function addVegaLiteInteractions(
    spec: Record<string, any>,
    interactions: readonly InteractionDef[],
    enableSemanticUpdates = false,
): VegaInteractionPlan | null {
    if (interactions.length === 0 && !enableSemanticUpdates) return null;
    const canvasInteractions = interactions.filter(isCanvasInteraction);
    const templateSemantics = spec._interactionSemantics as TemplateInteractionSemantics | undefined;
    delete spec._interactionSemantics;
    if (!templateSemantics) {
        const builtInInteraction = canvasInteractions[0];
        if (builtInInteraction) {
            throw new Error(`Interaction "${builtInInteraction.id}" requires chart interaction semantics.`);
        }
        return null;
    }
    // Admission decides what this chart can honour. A code definition throws; a spec
    // entry is dropped with a warning. Everything below reads the admitted list, and the plan
    // carries it so the runtime mounts the same list.
    const admission = admitInteractions(templateSemantics, canvasInteractions);
    const admitted = admission.admitted;
    const navigationInteraction = admitted.find(
        (interaction) => interaction.eventSource.type === 'navigation',
    );
    const declaredReorderAxes = templateSemantics.reorderAxes
        ?? (templateSemantics.reorderAxis ? [templateSemantics.reorderAxis] : []);
    const hasElementDrag = admitted.some(
        (interaction) => interaction.eventSource.type === 'element'
            && interaction.eventSource.gesture === 'drag',
    );
    const semanticInteractions = admitted.filter(
        (interaction) => interaction.eventSource.type !== 'navigation',
    );
    const presentationInteractions = semanticInteractions.filter(
        (interaction) => !interaction.eventSource.viewport,
    );
    const needsSemanticPresentation = enableSemanticUpdates
        || presentationInteractions.length > 0
        || canvasInteractions.length < interactions.length;
    const availableNavigationAxes = templateSemantics.navigationAxes ?? [];
    // A region interaction can drive the viewport, which still needs domain signals.
    const viewportRegion = admitted.find((interaction) => interaction.eventSource.viewport);
    const requestedNavigationAxes = navigationInteraction
        ? navigationAxesFor(navigationInteraction.eventSource.axes, availableNavigationAxes)
        : viewportRegion
            ? availableNavigationAxes
            : [];
    const selectableMarks = new Set(templateSemantics.selectableMarks ?? SUPPORTED_SPEC_MARKS);
    const fields = templateSemantics.fields ?? [];
    if (needsSemanticPresentation) expandInteractiveLinePoints(spec);
    if (navigationInteraction || viewportRegion) clipNavigableMarks(spec);

    const dimOpacity = presentationInteractions.reduce((value, interaction) => {
        if (!interaction.handle) return value;
        const semanticEvent = {
            type: 'semantic',
            source: interaction.eventSource.type === 'region' ? 'region' : 'element',
            phase: 'commit',
            target: {
                visual: { kind: 'mark', role: 'probe' },
                elements: [{ value: {} }],
            },
        } as const;
        const interactionContext = { chartType: 'Unknown', selected: [] };
        const update = interaction.handle(toCanvasInteractionEvent(semanticEvent, interaction.eventSource), interactionContext);
        const style = update?.ops.find((op) => op.op === 'set-style');
        return style?.op === 'set-style'
            ? Math.min(value, style.value.mutedOpacity ?? DEFAULT_DIM_OPACITY)
            : value;
    }, DEFAULT_DIM_OPACITY);

    const instrumented = needsSemanticPresentation
        ? instrumentMarks(
            spec, {}, fields,
            templateSemantics.neutralizeContinuousColor ? templateSemantics.continuousColorFocus : undefined,
            selectableMarks,
            spec.config,
            pageTextInk(spec),
        )
        : false;
    if (needsSemanticPresentation && !instrumented) return null;
    const sourceRecords = templateSemantics.sourceRecords ?? inlineRows(spec).map((record) => ({ ...record }));
    const rowIndexed = instrumented ? stampSourceRows(spec, sourceRecords) : false;
    if (instrumented) addLocalKeyTransforms(spec, fields, selectableMarks);
    const legendDomains = instrumented && admitted.some((interaction) => affordsTarget(interaction, 'legend-item'))
        ? pinLegendDomains(spec, templateSemantics.legendFields)
        : [];
    stripInteractionProvenance(spec);
    if (instrumented) {
        spec.transform = [
            ...(Array.isArray(spec.transform) ? spec.transform : []),
            ...keyTransforms(fields, !anyUnitAggregates(spec)),
        ];
    }
    return {
        fields,
        identityFields: templateSemantics.identityFields,
        identityCandidates: templateSemantics.identityCandidates,
        orderField: templateSemantics.orderField,
        ...(templateSemantics.value ? { value: templateSemantics.value } : {}),
        sourceRecords,
        rowIndexed,
        provenanceFields: templateSemantics.provenanceFields ?? fields,
        temporalProvenanceFields: templateSemantics.temporalProvenanceFields ?? [],
        rangeProvenance: templateSemantics.rangeProvenance ?? [],
        categoryField: templateSemantics.categoryField,
        seriesField: templateSemantics.seriesField,
        // A line drawn wider stands out on its own; a point's ring or a bar's contrast step does not.
        groupHoverEmphasis: templateSemantics.renderHoverStyles?.line ? 'highlight' : 'spotlight',
        resolveGroupValue: templateSemantics.resolveGroupValue,
        legendFields: templateSemantics.legendFields,
        ...(legendDomains.length > 0 ? { legendDomains } : {}),
        axisFields: templateSemantics.axisFields,
        indexAxis: templateSemantics.indexAxis,
        rangeLegendChannels: templateSemantics.rangeLegendChannels,
        annotationMarkType: templateSemantics.annotationMarkType,
        semanticStores: instrumented,
        dimOpacity,
        renderHoverStyles: templateSemantics.renderHoverStyles,
        renderSelectionStyles: templateSemantics.renderSelectionStyles,
        selectionBoundary: templateSemantics.selectionBoundary,
        continuousColorFocus: templateSemantics.continuousColorFocus,
        annotationDesign: templateSemantics.annotationDesign,
        navigationChannels: [...requestedNavigationAxes],
        geoNavigation: templateSemantics.geoNavigation ?? false,
        geoLevels: templateSemantics.geoLevels,
        geoPreProjection: templateSemantics.geoPreProjection,
        angularXBrush: templateSemantics.capabilities?.includes('angular-region') ?? false,
        reorderAxis: hasElementDrag && declaredReorderAxes[0]
            ? { ...declaredReorderAxes[0], scale: '', signal: '' }
            : undefined,
        reorderAxes: hasElementDrag
            ? declaredReorderAxes.map((axis) => ({ ...axis, scale: '', signal: '' }))
            : [],
        resolve: templateSemantics.resolve,
        presentUpdate: templateSemantics.presentUpdate,
        interactions: admitted,
        warnings: admission.warnings,
    };
}

/**
 * Composed specs (a themed `vconcat`, for example) rename `x` to `concat_0_x`,
 * so an axis is matched by suffix when it is unambiguous.
 */
export function findVegaAxisScale(
    vegaSpec: Record<string, any>,
    axis: 'x' | 'y',
): Record<string, any> | undefined {
    const scales: any[] = vegaSpec.scales ?? [];
    const exact = scales.find((candidate) => candidate.name === axis);
    if (exact) return exact;
    const suffixed = scales.filter((candidate) => typeof candidate.name === 'string'
        && candidate.name.endsWith(`_${axis}`));
    return suffixed.length === 1 ? suffixed[0] : undefined;
}

export function injectVegaReorderSignal(
    vegaSpec: Record<string, any>,
    reorderAxis: { axis: 'x' | 'y'; field: string; includeConnectiveMarks?: boolean; markTypes?: readonly string[] } | undefined,
): import('./contracts').VegaReorderAxis | undefined {
    if (!reorderAxis) return undefined;
    const scale = findVegaAxisScale(vegaSpec, reorderAxis.axis);
    if (!scale || !['band', 'point', 'ordinal'].includes(scale.type)) {
        throw new Error(`Vega category reorder requires a top-level discrete "${reorderAxis.axis}" scale.`);
    }
    const signal = `__flint_reorder_${reorderAxis.axis}_domain`;
    vegaSpec.signals = [...(vegaSpec.signals ?? []), { name: signal, value: null }];
    scale.domainRaw = { signal };
    return { ...reorderAxis, scale: scale.name, signal };
}

export function injectVegaNavigationSignals(
    vegaSpec: Record<string, any>,
    channels: readonly ('x' | 'y')[] = [],
    temporalPlans: Partial<Record<'x' | 'y', TemporalAxisPlanInputs>> = {},
): Partial<Record<'x' | 'y', import('./contracts').VegaNavigationAxis>> {
    const result: Partial<Record<'x' | 'y', import('./contracts').VegaNavigationAxis>> = {};
    for (const channel of channels) {
        const scale = findVegaAxisScale(vegaSpec, channel);
        if (!scale || !['linear', 'log', 'time', 'utc'].includes(scale.type)) {
            throw new Error(`Vega navigation requires a top-level continuous "${channel}" scale.`);
        }
        const signal = navigationDomainSignal(channel);
        vegaSpec.signals = [...(vegaSpec.signals ?? []), { name: signal, value: null }];
        scale.domainRaw = { signal };
        const inputs = temporalPlans[channel];
        if (inputs && (scale.type === 'time' || scale.type === 'utc')) {
            bindTemporalAxisTicks(vegaSpec, channel, scale, inputs);
        } else if (scale.type === 'linear') {
            // A zoomed window needs its own ticks: past the planned view, the values give way to a count of the same density.
            walkVegaGroups(vegaSpec, (group) => {
                for (const axis of group.axes ?? []) {
                    if (axis.scale !== scale.name || !Array.isArray(axis.values)) continue;
                    axis.tickCount = axis.tickCount ?? axis.values.length;
                    axis.values = { signal: `${signal} ? null : ${JSON.stringify(axis.values)}` };
                }
            });
        }
        result[channel] = { scale: scale.name, signal, type: scale.type };
    }
    if (channels.length > 0) clipStackGroups(vegaSpec);
    return result;
}

/**
 * Rounded stacked bars draw each stack as a faceted group, and Vega-Lite puts a mark's clip
 * on the rects inside it, which clips them to the stack group instead of the plot. The clip
 * belongs on the stack group, whose items then clip to the plot that holds it. A group that
 * fills the plot, such as the one a multi-series line draws its paths in, keeps its marks'
 * own clip.
 */
function clipStackGroups(group: Record<string, any>): void {
    const unclip = (mark: Record<string, any>): boolean => {
        let clipped = mark.clip === true;
        delete mark.clip;
        for (const child of mark.marks ?? []) clipped = unclip(child) || clipped;
        return clipped;
    };
    for (const mark of group.marks ?? []) {
        if (mark.type !== 'group') continue;
        const update = mark.encode?.update ?? {};
        if (mark.from?.facet && (update.x || update.xc || update.y || update.yc)) {
            if ((mark.marks ?? []).map(unclip).some(Boolean)) mark.clip = true;
        } else {
            clipStackGroups(mark);
        }
    }
}

/**
 * Geo navigation keeps Vega-Lite's automatic `fit`, but feeds it an extent
 * signal instead of the fixed `[width, height]` size. Panning shifts that
 * extent in pixels and zooming scales it about an anchor, so the fitted
 * projection follows without the base scale and translate ever being known at
 * compile time. A second signal copies the live projection (`copy()` tracks
 * the projection as a dependency) so the runtime can invert pixels exactly.
 */
export function injectVegaGeoNavigationSignals(
    vegaSpec: Record<string, any>,
    channels: readonly ('x' | 'y')[] = [],
): Partial<Record<'x' | 'y', import('./contracts').VegaNavigationAxis>> {
    const projections: any[] = Array.isArray(vegaSpec.projections) ? vegaSpec.projections : [];
    const projection = projections.find((entry) => entry?.name === 'projection') ?? projections[0];
    if (!projection || !projection.fit) {
        throw new Error('Vega geo navigation requires a fitted top-level projection.');
    }
    vegaSpec.signals = [
        ...(vegaSpec.signals ?? []),
        { name: GEO_EXTENT_SIGNAL, value: null },
        { name: GEO_PROJECTION_SIGNAL, update: `copy(${JSON.stringify(projection.name)})` },
    ];
    projection.extent = { signal: `${GEO_EXTENT_SIGNAL} || [[0, 0], [width, height]]` };
    delete projection.size;
    // A globe turns: its rotation becomes a signal the navigation drives. Its
    // fit (the whole sphere) does not depend on the rotation, so it holds its size.
    if (isGlobeProjection(projection.type)) {
        const authored = Array.isArray(projection.rotate) ? projection.rotate : [0, 0, 0];
        // A globe that hides its far side declares the signal itself, at the same rotation.
        if (!vegaSpec.signals.some((signal: any) => signal?.name === GEO_ROTATE_SIGNAL)) {
            vegaSpec.signals.push({ name: GEO_ROTATE_SIGNAL, value: authored });
        }
        projection.rotate = { signal: GEO_ROTATE_SIGNAL };
    }
    const result: Partial<Record<'x' | 'y', import('./contracts').VegaNavigationAxis>> = {};
    for (const channel of channels) {
        result[channel] = { scale: GEO_AXIS_SCALES[channel], signal: GEO_EXTENT_SIGNAL, type: 'geo' };
    }
    return result;
}

/**
 * The dataset a single-level map's focus and region viewports read: the
 * regions the reader can point at, which are the shapes the chart keys for
 * interaction. Structure drawn under them (a globe's no-data land) carries no
 * key, so it is passed over; without any key, the last shape layer drawn is
 * taken, since data sits over its base map.
 */
export function vegaGeoFocusSource(vegaSpec: Record<string, any>): string | undefined {
    const datasets: any[] = Array.isArray(vegaSpec.data) ? vegaSpec.data : [];
    const byName = new Map(datasets.map((dataset) => [dataset.name, dataset]));
    const keyed = (name: string | undefined): boolean => {
        const seen = new Set<string>();
        for (let dataset = name ? byName.get(name) : undefined; dataset && !seen.has(dataset.name);
            dataset = byName.get(dataset.source)) {
            seen.add(dataset.name);
            // Decorative structure carries the key too, but always null.
            if ((dataset.transform ?? []).some((transform: any) => transform?.as === INTERACTION_KEY
                && transform.expr !== 'null')) return true;
        }
        return false;
    };
    // The lines a map draws over its regions (the disputed borders, its routes) are no region to focus.
    const lines = (name: string | undefined): boolean => {
        const seen = new Set<string>();
        for (let dataset = name ? byName.get(name) : undefined; dataset && !seen.has(dataset.name); dataset = byName.get(dataset.source)) {
            seen.add(dataset.name);
            if (dataset.format?.feature === DISPUTED_FEATURE) return true;
            // A mesh of borders is lines, not regions.
            if (typeof dataset.format?.mesh === 'string') return true;
            if (Array.isArray(dataset.values) && dataset.values[0]?.[ROUTE_DATUM] === true) return true;
        }
        return false;
    };
    const shapes = (Array.isArray(vegaSpec.marks) ? vegaSpec.marks : [])
        .filter((mark: any) => mark?.type === 'shape' && typeof mark.from?.data === 'string' && !lines(mark.from.data));
    return (shapes.find((mark: any) => keyed(mark.from.data)) ?? shapes[shapes.length - 1])?.from.data;
}

/**
 * A chart with runtime detail levels gates each level's rows behind a filter
 * on the level signal, so a hidden level costs nothing per frame. The fitted
 * projection must not follow that gate: it would refit to whichever level is
 * showing, and the map would shift by the difference between the levels'
 * outlines on every swap. A choropleth gates its coarsest shapes at their own
 * source, so that gate moves downstream and the projection fits the ungated
 * source alone. A bubble map gates only its points, so the projection fits
 * the base shapes. Either way the fitted dataset is recorded on the config as
 * the source of focus regions.
 */
export function injectVegaGeoLevelFit(vegaSpec: Record<string, any>, levels: GeoLevelConfig): void {
    const coarsest = levels.levels[0]?.name;
    if (coarsest === undefined) return;
    const gate = geoLevelGate(levels.signal, coarsest);
    const datasets: any[] = Array.isArray(vegaSpec.data) ? vegaSpec.data : [];
    const marks: any[] = Array.isArray(vegaSpec.marks) ? vegaSpec.marks : [];
    const isGate = (transform: any): boolean => transform?.type === 'filter' && transform.expr === gate;
    const gated = datasets.findIndex((dataset) => dataset.transform?.some(isGate));
    let fitSource: string | undefined;
    if (gated >= 0) {
        const source = datasets[gated];
        const derived = {
            name: `${source.name}_${coarsest}`,
            source: source.name,
            transform: source.transform.filter(isGate),
        };
        source.transform = source.transform.filter((transform: any) => !isGate(transform));
        datasets.splice(gated + 1, 0, derived);
        for (const mark of marks) {
            if (mark.from?.data === source.name) mark.from.data = derived.name;
        }
        fitSource = source.name;
    } else {
        fitSource = marks.find((mark) => mark.type === 'shape')?.from?.data;
    }
    if (!fitSource) return;
    const projections: any[] = Array.isArray(vegaSpec.projections) ? vegaSpec.projections : [];
    const projection = projections.find((entry) => entry?.name === 'projection') ?? projections[0];
    if (projection) projection.fit = { signal: `data(${JSON.stringify(fitSource)})` };
    levels.source = fitSource;
}

export function collectVegaAxisTargets(
    vegaSpec: Record<string, any>,
    axisFields: VegaInteractionPlan['axisFields'],
    reorderAxes: readonly Pick<import('./contracts').VegaReorderAxis, 'axis' | 'field'>[] = [],
    hoverColor?: string,
): Record<string, import('./contracts').VegaAxisTarget> {
    const targets: Record<string, import('./contracts').VegaAxisTarget> = {};
    const visit = (scope: Record<string, any>): void => {
        for (const axis of scope.axes ?? []) {
            const channel = axis.orient === 'top' || axis.orient === 'bottom' ? 'x'
                : axis.orient === 'left' || axis.orient === 'right' ? 'y' : undefined;
            const field = channel ? axisFields?.[channel] : undefined;
            if (!channel || !field || typeof axis.scale !== 'string') continue;
            targets[axis.scale] = { axis: channel, ...field };
            const hoveredAxisLabel = hoverColor
                ? `length(data('${AXIS_HOVER_STORE}')) && `
                    + `data('${AXIS_HOVER_STORE}')[0].scale === ${JSON.stringify(axis.scale)} && `
                    + `data('${AXIS_HOVER_STORE}')[0].value === datum.value`
                : undefined;
            // The label's own colour, so the hover rule does not repaint a themed axis in the default ink.
            const config = vegaSpec.config ?? {};
            const orient = String(axis.orient);
            const themedLabelColor = [
                axis.labelColor,
                config[`axis${orient[0].toUpperCase()}${orient.slice(1)}`]?.labelColor,
                config[`axis${channel.toUpperCase()}`]?.labelColor,
                config.axis?.labelColor,
            ].find((color) => color !== undefined);
            const existingLabelFill = hoverColor
                ? axis.encode?.labels?.update?.fill ?? axis.encode?.labels?.enter?.fill
                    ?? (typeof themedLabelColor === 'string' ? { value: themedLabelColor } : themedLabelColor ?? { value: '#4a4a4a' })
                : undefined;
            const existingFontWeight = hoverColor
                ? axis.encode?.labels?.update?.fontWeight ?? axis.encode?.labels?.enter?.fontWeight ?? { value: 'normal' }
                : undefined;
            axis.encode = {
                ...(axis.encode ?? {}),
                labels: {
                    ...(axis.encode?.labels ?? {}),
                    interactive: true,
                    update: {
                        ...(axis.encode?.labels?.update ?? {}),
                        ...(hoveredAxisLabel && existingLabelFill && existingFontWeight ? {
                            fill: [
                            { test: hoveredAxisLabel, value: hoverColor },
                            ...(Array.isArray(existingLabelFill) ? existingLabelFill : [existingLabelFill]),
                            ],
                            fontWeight: [
                            { test: hoveredAxisLabel, value: 600 },
                            ...(Array.isArray(existingFontWeight) ? existingFontWeight : [existingFontWeight]),
                            ],
                        } : {}),
                    },
                },
                ticks: {
                    ...(axis.encode?.ticks ?? {}),
                    interactive: true,
                    update: { ...(axis.encode?.ticks?.update ?? {}) },
                },
            };
        }
        for (const mark of scope.marks ?? []) visit(mark);
    };
    visit(vegaSpec);
    return targets;
}

function applyCompiledHoverStyles(
    marks: Record<string, any>[],
    renderHoverStyles: Readonly<Record<string, HoverStyle>>,
    config: Record<string, any> | undefined,
): void {
    for (const mark of marks) {
        if (Array.isArray(mark.marks)) applyCompiledHoverStyles(mark.marks, renderHoverStyles, config);
        const style = renderHoverStyles[mark.type];
        const update = mark.encode?.update;
        if (!style || !update || !JSON.stringify(mark.encode).includes(INTERACTION_KEY)) continue;
        if (mark.type === 'line') continue;
        const hoverKey = mark.type === 'line' || mark.type === 'area'
            ? `datum.${INTERACTION_KEY} + '${PATH_KEY_SUFFIX}'`
            : `datum.${INTERACTION_KEY}`;
        const hoverTest = `indata('${HOVER_STORE}', 'key', ${hoverKey})`;
        // A hover outline is drawn at the width of the outline the mark already has: a wider one
        // reaches past the mark's bounds, and a legend or a title laid out from the drawing's
        // bounds would move with every hover at the edge.
        // A mark with no stroke of its own takes a transparent one, which its width already counts.
        const idleWidth = idleConstant(update.strokeWidth ?? mark.encode?.enter?.strokeWidth
            ?? configuredEntry(mark, 'strokeWidth', config) ?? { value: defaultStrokeWidth(mark.type) });
        const hoverStyle: Record<string, unknown> = typeof style.strokeWidth === 'number' && idleWidth !== undefined && idleWidth > 0
            ? { ...style, strokeWidth: idleWidth }
            : { ...style };
        // A hollow point is drawn by its outline, so recolouring the outline would grey the point out
        // as if it were muted; it fills with its own colour instead.
        const idleStroke = lastEntry(update.stroke ?? mark.encode?.enter?.stroke);
        const idleFill = lastEntry(update.fill ?? mark.encode?.enter?.fill);
        if (mark.type === 'symbol' && hoverStyle.stroke !== undefined && idleStroke
            && (idleFill?.value === 'transparent' || idleFill?.value === 'none')) {
            const { test: _test, ...colour } = idleStroke as Record<string, unknown>;
            const existingFill = update.fill ?? mark.encode?.enter?.fill;
            update.fill = [{ test: hoverTest, ...colour }, ...(Array.isArray(existingFill) ? existingFill : [existingFill])];
            delete hoverStyle.stroke;
            delete hoverStyle.fill;
        }
        for (const [channel, value] of Object.entries(hoverStyle)) {
            if (channel === 'opacity' && (value === 'contrast' || value === 'spotlight')) {
                const currentOpacity = Array.isArray(update.opacity) ? update.opacity : [update.opacity];
                // A data-driven opacity is the author's; the receded level's signal is Flint's own.
                if (value === 'spotlight' && currentOpacity.some((entry: any) =>
                    entry?.field !== undefined
                    || (entry?.signal !== undefined && !String(entry.signal).includes(DIM_SIGNAL))
                    || entry?.condition?.field !== undefined
                )) continue;
                const numericValues = currentOpacity
                    .map((entry: any) => entry?.value)
                    .filter((entry: unknown): entry is number => typeof entry === 'number');
                const authoredOpacity = numericValues.length > 0 ? Math.max(...numericValues) : 1;
                update.opacity = [
                    {
                        test: value === 'spotlight' && mark.type === 'area'
                            ? `!length(data('${INTERACTION_STORE}')) && ${hoverTest}`
                            : hoverTest,
                        value: value === 'spotlight'
                            ? Math.min(authoredOpacity, 0.9)
                            : authoredOpacity < 1 ? 1 : 0.9,
                    },
                    ...currentOpacity,
                ];
                continue;
            }
            const existing = update[channel] ?? mark.encode?.enter?.[channel] ?? configuredEntry(mark, channel, config) ?? (
                channel === 'stroke'
                    ? { value: mark.type === 'line' || mark.type === 'rule' ? 'black' : 'transparent' }
                    : channel === 'strokeWidth'
                    ? { value: defaultStrokeWidth(mark.type) }
                    : undefined
            );
            if (existing === undefined) continue;
            update[channel] = [
                { test: hoverTest, value },
                ...(Array.isArray(existing) ? existing : [existing]),
            ];
        }
    }
}

/** A channel a Vega mark takes from its config rather than its encoding: its styles (later wins), then `config[type]`. */
function configuredEntry(mark: Record<string, any>, channel: string, config: Record<string, any> | undefined): { value: unknown } | undefined {
    const styles = Array.isArray(mark.style) ? mark.style : mark.style ? [mark.style] : [];
    const value = styles.reduce<unknown>((found, style) => config?.style?.[style]?.[channel] ?? found, undefined)
        ?? config?.[mark.type]?.[channel];
    return value === undefined ? undefined : { value };
}

/** The width Vega strokes a mark at when it states none. */
function defaultStrokeWidth(type: string): number {
    return type === 'line' ? 2 : type === 'rule' ? 1 : type === 'symbol' ? 1.5 : 0;
}

/** An encoding's entry when nothing tests it: its last one. */
function lastEntry(encoding: unknown): Record<string, any> | undefined {
    const last = Array.isArray(encoding) ? encoding[encoding.length - 1] : encoding;
    return last && typeof last === 'object' ? last as Record<string, any> : undefined;
}

/** An encoding's value when nothing tests it: its last entry, where that is a constant number. */
function idleConstant(encoding: unknown): number | undefined {
    const value = lastEntry(encoding)?.value;
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function applyCompiledStyleChannels(marks: Record<string, any>[]): void {
    for (const mark of marks) {
        if (Array.isArray(mark.marks)) applyCompiledStyleChannels(mark.marks);
        const update = mark.encode?.update;
        if (!update || !JSON.stringify(mark.encode).includes(INTERACTION_KEY)) continue;
        const key = `datum.${INTERACTION_KEY}`;
        for (const channel of ['opacity', 'fill', 'stroke', 'strokeWidth'] as const) {
            const existing = update[channel] ?? mark.encode?.enter?.[channel];
            if (existing === undefined) continue;
            const styleValue = `${STYLE_SIGNAL}[${key}] && ${STYLE_SIGNAL}[${key}].${channel}`;
            update[channel] = [
                { test: `isValid(${styleValue})`, signal: styleValue },
                ...(Array.isArray(existing) ? existing : [existing]),
            ];
        }
    }
}

export function injectVegaInteractionStore(
    vegaSpec: Record<string, any>,
    plan?: Pick<VegaInteractionPlan, 'dimOpacity' | 'renderHoverStyles' | 'selectionBoundary' | 'identityFields' | 'valueChannels' | 'revealPaths'>,
): void {
    // Stores go first: transforms are parsed in data order, so a filter that reads a store
    // cannot resolve one declared after it.
    vegaSpec.data = [
        { name: INTERACTION_STORE, values: [] },
        { name: HOVER_STORE, values: [] },
        { name: HIDDEN_STORE, values: [] },
        { name: LEGEND_HIDDEN_STORE, values: [] },
        { name: LEGEND_HOVER_STORE, values: [] },
        { name: AXIS_HOVER_STORE, values: [] },
        { name: LEGEND_SELECTION_STORE, values: [] },
        ...(Array.isArray(vegaSpec.data) ? vegaSpec.data : []),
    ];
    vegaSpec.signals = [
        ...(Array.isArray(vegaSpec.signals) ? vegaSpec.signals : []),
        { name: STYLE_SIGNAL, value: {} },
        { name: DIM_SIGNAL, value: plan?.dimOpacity ?? DEFAULT_DIM_OPACITY },
        { name: DIM_RELATIVE_SIGNAL, value: false },
    ];
    const instrumentLegends = (scope: Record<string, any>): void => {
        for (const legend of scope.legends ?? []) {
            const scaleChannel = ['fill', 'stroke', 'size', 'shape', 'opacity']
                .find((channel) => legend[channel] !== undefined);
            const channel = scaleChannel === 'fill' || scaleChannel === 'stroke' ? 'color' : scaleChannel;
            const peerOfSelectedLegend = channel
                ? `isValid(datum.value) && length(data('${LEGEND_SELECTION_STORE}')) && ` +
                    `data('${LEGEND_SELECTION_STORE}')[0].channel === ${JSON.stringify(channel)} && ` +
                    `data('${LEGEND_SELECTION_STORE}')[0].value !== datum.value`
                : undefined;
            const selectedLegendItem = channel
                ? `isValid(datum.value) && length(data('${LEGEND_SELECTION_STORE}')) && ` +
                    `data('${LEGEND_SELECTION_STORE}')[0].channel === ${JSON.stringify(channel)} && ` +
                    `data('${LEGEND_SELECTION_STORE}')[0].value === datum.value`
                : undefined;
            const hoveredLegendItem = channel
                ? `isValid(datum.value) && length(data('${LEGEND_HOVER_STORE}')) && ` +
                    `data('${LEGEND_HOVER_STORE}')[0].channel === ${JSON.stringify(channel)} && ` +
                    `data('${LEGEND_HOVER_STORE}')[0].value === datum.value`
                : undefined;
            const hiddenLegendItem = channel
                ? `isValid(datum.value) && length(data('${LEGEND_HIDDEN_STORE}')) && ` +
                    `indata('${LEGEND_HIDDEN_STORE}', 'identity', ${JSON.stringify(channel)} + ':' + datum.value)`
                : undefined;
            const interactiveItem = (
                encode: Record<string, any> | undefined,
                kind: 'gradient' | 'symbol' | 'label',
            ): Record<string, any> => {
                const existingOpacity = encode?.update?.opacity ?? encode?.enter?.opacity ?? { value: 1 };
                const existingStroke = encode?.update?.stroke ?? encode?.enter?.stroke ?? { value: null };
                const existingStrokeWidth = encode?.update?.strokeWidth ?? encode?.enter?.strokeWidth ?? { value: 0 };
                const existingStrokeOpacity = encode?.update?.strokeOpacity ?? encode?.enter?.strokeOpacity ?? { value: 1 };
                const existingFill = encode?.update?.fill ?? encode?.enter?.fill;
                const existingFontWeight = encode?.update?.fontWeight ?? encode?.enter?.fontWeight ?? { value: 'normal' };
                const selectionBoundary = plan?.selectionBoundary;
                return {
                    ...(encode ?? {}),
                    interactive: true,
                    update: {
                        ...(encode?.update ?? {}),
                        opacity: hiddenLegendItem ? [
                            { test: hiddenLegendItem, signal: `data('${LEGEND_HIDDEN_STORE}')[0].opacity` },
                            ...(peerOfSelectedLegend ? [
                            { test: peerOfSelectedLegend, signal: DIM_SIGNAL },
                            ] : []),
                            ...(kind === 'symbol' && hoveredLegendItem
                                ? [{ test: hoveredLegendItem, value: 0.72 }]
                                : []),
                            ...(Array.isArray(existingOpacity) ? existingOpacity : [existingOpacity]),
                        ] : kind === 'symbol' && hoveredLegendItem ? [
                            { test: hoveredLegendItem, value: 0.72 },
                            ...(Array.isArray(existingOpacity) ? existingOpacity : [existingOpacity]),
                        ] : existingOpacity,
                        ...(kind === 'gradient' && selectedLegendItem ? {
                            stroke: [
                                { test: selectedLegendItem, value: selectionBoundary?.color ?? '#20262c' },
                                ...(Array.isArray(existingStroke) ? existingStroke : [existingStroke]),
                            ],
                            strokeWidth: [
                                { test: selectedLegendItem, value: selectionBoundary?.width ?? 1.25 },
                                ...(Array.isArray(existingStrokeWidth) ? existingStrokeWidth : [existingStrokeWidth]),
                            ],
                            strokeOpacity: [
                                { test: selectedLegendItem, value: selectionBoundary?.opacity ?? 0.68 },
                                ...(Array.isArray(existingStrokeOpacity) ? existingStrokeOpacity : [existingStrokeOpacity]),
                            ],
                        } : {}),
                        ...(kind === 'label' && hoveredLegendItem ? {
                            ...(existingFill ? {
                                fill: [
                                    { test: hoveredLegendItem, value: selectionBoundary?.color ?? '#20262c' },
                                    ...(Array.isArray(existingFill) ? existingFill : [existingFill]),
                                ],
                            } : {}),
                            fontWeight: [
                                { test: hoveredLegendItem, value: 600 },
                                ...(Array.isArray(existingFontWeight) ? existingFontWeight : [existingFontWeight]),
                            ],
                        } : {}),
                    },
                };
            };
            legend.encode = {
                ...(legend.encode ?? {}),
                entries: {
                    ...(legend.encode?.entries ?? {}),
                    name: legend.encode?.entries?.name ?? LEGEND_ENTRY_MARK,
                    interactive: true,
                    update: {
                        ...(legend.encode?.entries?.update ?? {}),
                    },
                },
                gradient: interactiveItem(legend.encode?.gradient, 'gradient'),
                symbols: interactiveItem(legend.encode?.symbols, 'symbol'),
                labels: interactiveItem(legend.encode?.labels, 'label'),
            };
        }
        for (const mark of scope.marks ?? []) instrumentLegends(mark);
    };
    instrumentLegends(vegaSpec);
    if (!Array.isArray(vegaSpec.marks)) return;
    if (plan?.renderHoverStyles) applyCompiledHoverStyles(vegaSpec.marks, plan.renderHoverStyles, vegaSpec.config);
    applyCompiledStyleChannels(vegaSpec.marks);
    injectSceneMotion(vegaSpec, plan?.identityFields ?? [], { valueChannels: plan?.valueChannels, revealPaths: plan?.revealPaths });
    vegaSpec.marks.unshift({
        type: 'rect',
        name: CLEAR_MARK,
        encode: {
            enter: {
                x: { value: 0 }, x2: { signal: 'width' },
                y: { value: 0 }, y2: { signal: 'height' },
                opacity: { value: 0 }, tooltip: { value: null },
            },
        },
    });
}

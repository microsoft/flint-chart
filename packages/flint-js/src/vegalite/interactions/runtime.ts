import { changeset } from 'vega';
import {
    associateSemanticElementRenderKeys,
    type AxisTargetValue,
    chartColumns,
    semanticElementRenderKeys,
    markValue,
    valueInColumns,
    valueNames,
    heldElementNow,
    semanticElementSourceRows,
    sourceRecordsForRenderedRecords,
    type ChartInteractionResolver,
    type LegendTargetValue,
    type SemanticResolveContext,
} from '../../core/interaction-semantics';
import type {
    CanvasInteractionDef,
    ChartOverlaySpec,
    ReferenceAnnotationSpec,
    RegionAnnotationSpec,
    ChartUpdate,
    ChartUpdateOp,
    ChartUpdatePresenter,
    FlintInteractionEventDetail,
    InteractionDef,
    NavigationInteractionEvent,
    RenderHit,
    SemanticElement,
    SemanticTarget,
    SemanticInteractionEvent,
} from '../../interactive/interactions';
import { isCanvasInteraction } from '../../interactive/interactions';
import {
    affordanceCursor,
    affordsTarget,
    resolveInteractionAffordance,
    type InteractionAffordanceTarget,
} from '../../interactive/affordances';
import type {
    ChartUpdateResult,
    SemanticTargetRef,
    UpdateTarget,
} from '../../interactive/language/updates';
import { isWhereSelector, markSelectorTest } from '../../core/target-selector';
import type { VegaInteractionPlan, VegaReorderAxis } from './contracts';
import { toCanvasInteractionEvent } from '../../interactive/canvas-interaction';
import { interactionsToReset, type InteractionResetGesture } from '../../interactive/reset';
import { keyboardTrigger } from '../../interactive/triggers';
import { normalizeInspectGuideOptions } from '../../interactive/guides';
import { wheelZoomFactor } from '../../interactive/gestures/navigation';
import { keepsWindow, rowsContinue, windowAxisRole } from '../../interactive/held-windows';
import type { CanvasInteractionEvent, DomainGeometry } from '../../interactive/language/events';
import type { ChartAnnotation, ChartHiddenValue, ChartStateEntry, DomainValue, PresentedAnnotationSpec } from '../../core/interaction-contracts';
import { EMPHASIS_OPACITY, canonicalUpdateOp, isTextAnnotationOp } from '../../core/interaction-contracts';
import { DEFAULT_DIM_OPACITY } from '../../interactive/presets/utils';
import type { ChartChangeReport, ChartTransition, ChartUpdateApplyOptions, ChartUpdateTransition, HeldUpdate } from '../../interactive/types';
import { runMotion, transitionDuration, transitionEasing, type Motion, type ResolvedTransition } from '../../interactive/transition';
import { MAX_MOVING_ITEMS, planOrder, planStages, valueOrder, type ItemOrder } from '../../interactive/motion-plan';
import {
    captureGhosts,
    captureScene,
    EMPTY_SNAPSHOT,
    drawnItemCount,
    domainPath,
    hasSceneMotion,
    identityRepeats,
    legendDomainOf,
    placeOutlineStarts,
    SCENE_CLIP_SIGNAL,
    type SceneGhosts,
    SCENE_EFFECT_SIGNAL,
    SCENE_ORDER_SIGNAL,
    SCENE_REVEAL_SIGNAL,
    SCENE_ENTER_SIGNAL,
    SCENE_EXIT_SIGNAL,
    SCENE_FROM_SIGNAL,
    SCENE_OUTLINE_SIGNAL,
    SCENE_T_SIGNAL,
    setSceneExits,
    SUBTITLE_DY_SIGNAL,
    TITLE_ORIENT_SIGNAL,
    TITLE_X_SIGNAL,
    TITLE_Y_SIGNAL,
    titlePosition,
    axisExtentsAtRest,
    axisTicksShown,
    axisTicksSignal,
    type HeldTicks,
    viewRoom,
    type ViewRoom,
} from './scene-motion';
import { identityKey, resetSceneMoves, sceneMoves } from './motion-transform';

import {
    INTERACTION_KEY,
    PATH_KEY_SUFFIX,
    axisItemAt,
    axisItems,
    axisTargetIdentity,
    clientToPlotPoint,
    clientToRendererPoint,
    interactionModifiers,
    isPickable,
    normalizeVegaElementEvent,
    nearestInteractiveSceneItem,
    sceneItemsUnder,
    nearestSceneItem,
    nearestThinItem,
    pathHoverPresentationKey,
    pickBounds,
    polarFrameFromItems,
    polarGuideSegment,
    polarInspectHits,
    tolerantInspectHits,
    indexInspectAcquisition,
    legendSemanticTarget,
    oneMarkHits,
    renderHit,
    rendererElement,
    rendererPlotOrigin,
    facetPlotFrames,
    sceneItems,
    shapeReadingBounds,
    vegaRendererOrigin,
    type RendererCoordinateSpace,
    type LegendHitIdentity,
    type SpatialDirection,
} from './hit-adapter';
import { isInteractiveControlTarget, mountVegaRegionGesture } from './gestures/region';
import { mountVegaNavigationGesture, resolvedNavigationAxes } from './gestures/navigation';
import { createVegaNavigationController, type NavigationApplyOptions } from './navigation-scale';
import { createVegaGeoNavigationController } from './navigation-geo';
import { createAnnotationOverlay, type PlacedCaption } from './presentation/annotation-overlay';
import { createMarkupOverlay, type ResolvedEnclosure } from './presentation/markup-overlay';
import {
    createDragReorderOverlay,
    eligibleReorderAxesForAxis,
    eligibleReorderAxesForHit,
} from './presentation/drag-reorder-overlay';
import { createFocusOverlay, type FocusFade } from './presentation/focus-overlay';
import { createFreeformOverlay } from './presentation/freeform-overlay';
import { createHoverDotOverlay, type HoverDot } from './presentation/hover-dot-overlay';
import { createTargetFeedbackOverlay } from './presentation/target-feedback-overlay';
import { createLegendRangeOverlay } from './presentation/legend-range-overlay';
import { createReorderResetControls } from './presentation/reorder-reset-controls';
import { createViewportResetControl } from './presentation/viewport-reset-control';
import { createInspectGuideOverlay, inspectValuePanel } from './presentation/inspect-guide-overlay';
import { createDataOverlay, overlayChannels, type OverlayProjection } from './presentation/data-overlay';
import { geoOverlayChannels, isGeoOverlay } from './presentation/overlay-channels';
import { buildAccessibleTree, type AccessibleNode } from './accessible-navigation/model';
import { mountAccessibleNavigation } from './accessible-navigation/controller';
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
    MARK_IDENTITY,
    DIM_RELATIVE_SIGNAL,
} from './stores';

/** How long a note or overlay takes to fade in once the marks it points at have landed. */
const REVEAL_MS = 200;
/** An update's content as text, to tell a repeat from a change; undefined when it cannot be written out. */
function updateKey(update: ChartUpdate): string | undefined {
    try {
        return JSON.stringify(update, (_key, value) => (value instanceof Date ? value.getTime() : value));
    } catch {
        return undefined;
    }
}

/** Whether two field values are the same value; a date and its time in ms are. */
function sameValue(a: unknown, b: unknown): boolean {
    if (Object.is(a, b)) return true;
    const time = (value: unknown): number | undefined =>
        value instanceof Date ? value.getTime() : typeof value === 'number' ? value : undefined;
    const left = time(a);
    return left !== undefined && left === time(b);
}

function sameRows(a: readonly Record<string, unknown>[], b: readonly Record<string, unknown>[]): boolean {
    if (a.length !== b.length) return false;
    const same = (x: unknown, y: unknown): boolean => Object.is(x, y)
        || (x instanceof Date && y instanceof Date && x.getTime() === y.getTime());
    return a.every((row, index) => {
        const other = b[index]!;
        if (row === other) return true;
        const keys = Object.keys(row);
        return keys.length === Object.keys(other).length && keys.every((key) => same(row[key], other[key]));
    });
}

const EMPTY_SEMANTIC_SELECTION_KEY = '__flint_empty_semantic_selection';

export { mergeContiguousSelectionBounds } from './presentation/focus-overlay';

// Readouts speak the chart's language: Vega labels axes in en-US whatever the browser's locale.
const inspectValueFormatter = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** A numeric inspect readout. A value inverted from a pixel lands a hair off zero; one that rounds to zero reads "0", not "-0". */
export function inspectNumberText(value: unknown): string {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '';
    return inspectValueFormatter.format(Math.abs(value) < 0.005 ? 0 : value);
}

export function resolveLegendPresentationTarget(
    legend: LegendTargetValue,
    resolve: ChartInteractionResolver,
    context: SemanticResolveContext,
): SemanticTarget {
    const resolved = resolve({
        gesture: 'click', role: 'legend-item', hits: [], legend,
    }, context);
    if (resolved) return resolved;
    return {
        visual: { kind: 'legend', role: 'legend-item' },
        elements: [associateSemanticElementRenderKeys(
            { value: legend },
            [EMPTY_SEMANTIC_SELECTION_KEY],
        )],
    };
}

function legendDomainIdentity(legend: LegendTargetValue): string {
    return JSON.stringify([legend.channel, legend.field, legend.domain]);
}

export function resolveRetainedLegendPresentationTarget(
    legend: LegendTargetValue,
    resolve: ChartInteractionResolver,
    context: SemanticResolveContext,
    retained: Map<string, SemanticTarget>,
): SemanticTarget {
    const identity = legendDomainIdentity(legend);
    const resolved = resolveLegendPresentationTarget(legend, resolve, context);
    const hasConcreteKeys = resolved.elements.some((element) =>
        semanticElementRenderKeys(element).some((key) => key !== EMPTY_SEMANTIC_SELECTION_KEY));
    if (hasConcreteKeys) {
        retained.set(identity, resolved);
        return resolved;
    }
    return retained.get(identity) ?? resolved;
}

export function resolveRetainedLegendPresentationTargets(
    legends: readonly LegendTargetValue[],
    resolve: ChartInteractionResolver,
    context: SemanticResolveContext,
    retained: Map<string, SemanticTarget>,
): SemanticTarget {
    return {
        visual: { kind: 'legend', role: 'legend-item' },
        elements: legends.flatMap((legend) =>
            resolveRetainedLegendPresentationTarget(legend, resolve, context, retained).elements),
    };
}

export function resolvedLegendInteractionTarget(
    legend: LegendTargetValue,
    resolved: SemanticTarget | null,
): SemanticTarget {
    const records = [...new Set(resolved?.elements.flatMap((element) => element.records ?? []) ?? [])];
    const renderKeys = resolved?.elements.flatMap(semanticElementRenderKeys) ?? [];
    return {
        visual: { kind: 'legend', role: 'legend-item' },
        elements: [associateSemanticElementRenderKeys({
            value: legend,
            ...(records.length > 0 ? { records } : {}),
        }, renderKeys.length > 0 ? renderKeys : [EMPTY_SEMANTIC_SELECTION_KEY])],
    };
}

export function resolveSupportedOperation(
    op: ChartUpdateOp,
    plan: Pick<VegaInteractionPlan, 'navigationAxes' | 'reorderAxis' | 'reorderAxes'>,
): { op: ChartUpdateOp | null; unsupported: boolean } {
    if (op.op === 'set-viewport') {
        const requestedAxes = op.axes === 'xy' ? ['x', 'y'] as const : [op.axes];
        const supportedAxes = requestedAxes.filter((axis) => plan.navigationAxes?.[axis]);
        if (supportedAxes.length === 0) return { op: null, unsupported: true };
        const axes = supportedAxes.length === 2 ? 'xy' : supportedAxes[0];
        return {
            op: {
                ...op,
                axes,
                value: {
                    ...Object.fromEntries(supportedAxes
                        .filter((axis) => op.value[axis] !== undefined)
                        .map((axis) => [axis, op.value[axis]])),
                    ...(op.value.region ? { region: op.value.region } : {}),
                },
            },
            unsupported: supportedAxes.length < requestedAxes.length,
        };
    }
    if (op.op === 'set-order') {
        const reorderAxes = plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []);
        const supported = op.scope === 'category'
            && reorderAxes.some((axis) => axis.field === op.field);
        return { op: supported ? op : null, unsupported: !supported };
    }
    return { op, unsupported: false };
}

export function domainForPlotGeometry(
    plot: CanvasInteractionEvent['geometry']['plot'],
    axes: VegaInteractionPlan['navigationAxes'],
    scaleFor: (name: string) => {
        invert?(value: number): unknown;
    } | undefined,
    fallbackScales?: Partial<Record<'x' | 'y', string>>,
): DomainGeometry | undefined {
    if (!plot) return undefined;
    // Navigation axes name the authoritative scales; the overlay scales cover
    // charts that project overlays but do not navigate.
    const inverter = (axis: 'x' | 'y'): ((pixel: number) => DomainValue | undefined) | undefined => {
        const name = axes?.[axis]?.scale ?? fallbackScales?.[axis];
        if (!name) return undefined;
        const scale = scaleFor(name);
        if (typeof scale?.invert !== 'function') return undefined;
        // Vega's scales invert to a number, a Date on a time scale, or the category on a band.
        return (pixel: number) => scale.invert!(pixel) as DomainValue | undefined;
    };
    if (plot.kind === 'rect') {
        const domain: DomainGeometry = {};
        for (const axis of ['x', 'y'] as const) {
            const invert = inverter(axis);
            if (!invert) continue;
            const lower = axis === 'x' ? plot.rect.x : plot.rect.y;
            const upper = lower + (axis === 'x' ? plot.rect.width : plot.rect.height);
            const lowerValue = invert(lower);
            const upperValue = invert(upper);
            const start = axis === 'y' ? upperValue : lowerValue;
            const end = axis === 'y' ? lowerValue : upperValue;
            if (start === undefined || end === undefined) continue;
            domain[axis] = { kind: 'interval', start, end };
        }
        return domain.x || domain.y ? domain : undefined;
    }
    if (plot.kind === 'point' || plot.kind === 'drag') {
        const point = plot.kind === 'point' ? plot.point : plot.current;
        const domain: DomainGeometry = {};
        for (const axis of ['x', 'y'] as const) {
            const invert = inverter(axis);
            if (!invert) continue;
            const value = invert(axis === 'x' ? point.x : point.y);
            if (value === undefined) continue;
            domain[axis] = { kind: 'value', value };
        }
        return domain.x || domain.y ? domain : undefined;
    }
    if (plot.kind === 'polygon') {
        const invertX = inverter('x');
        const invertY = inverter('y');
        if (!invertX && !invertY) return undefined;
        const points = plot.polygon.points.map((vertex) => ({
            ...(invertX ? { x: invertX(vertex.x) } : {}),
            ...(invertY ? { y: invertY(vertex.y) } : {}),
        }));
        return { points };
    }
    return undefined;
}

export function nearestReorderHit(
    items: readonly any[],
    axis: 'x' | 'y',
    field: string,
    coordinate: number,
): RenderHit | null {
    const start = axis === 'x' ? 'x1' : 'y1';
    const end = axis === 'x' ? 'x2' : 'y2';
    const slots = new Map<unknown, { hit: RenderHit; center: number }>();
    for (const item of items) {
        const hit = renderHit(item);
        const value = hit?.datum[field];
        if (!hit || value === undefined || !item.bounds || !isPickable(item, axis) || slots.has(value)) continue;
        slots.set(value, { hit, center: (item.bounds[start] + item.bounds[end]) / 2 });
    }
    let nearest: { hit: RenderHit; distance: number } | undefined;
    for (const slot of slots.values()) {
        const distance = Math.abs(coordinate - slot.center);
        if (!nearest || distance < nearest.distance) nearest = { hit: slot.hit, distance };
    }
    return nearest?.hit ?? null;
}

/** Outer boundary of the visual primitives that represent one categorical slot. */
export function reorderProjectionBounds(
    items: readonly any[],
    axis: Pick<VegaReorderAxis, 'field' | 'markTypes'>,
    value: unknown,
): { x1: number; y1: number; x2: number; y2: number } | undefined {
    const candidates = items.filter((item) => {
        const hit = renderHit(item);
        return item.bounds && hit && Object.is(hit.datum[axis.field], value)
            && (!axis.markTypes || axis.markTypes.includes(item.mark?.marktype));
    });
    // Bars define their slot more authoritatively than decorative dots or
    // target symbols. For grouped bars, combine every bar in the category.
    const bars = candidates.filter((item) => item.mark?.marktype === 'rect');
    const owned = bars.length > 0 ? bars : candidates;
    if (owned.length === 0) return undefined;
    return owned.reduce((bounds, item) => ({
        x1: Math.min(bounds.x1, item.bounds.x1),
        y1: Math.min(bounds.y1, item.bounds.y1),
        x2: Math.max(bounds.x2, item.bounds.x2),
        y2: Math.max(bounds.y2, item.bounds.y2),
    }), { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity });
}

function previewOpIdentity(op: ChartUpdateOp): string {
    if (op.op === 'set-order') return `${op.op}:${op.scope}:${op.field}`;
    if (op.op === 'set-overlay') return `${op.op}:${op.name}`;
    if (op.op === 'set-freeform-overlay') return `${op.op}:${op.name}`;
    if (op.op === 'set-data') return `${op.op}:${op.source}`;
    // Styles, annotations, and viewports are complete presentations for one
    // interaction. A preview of the same kind replaces its retained version.
    return op.op;
}

/** Overlay a live preview on retained state, replacing only operations it updates. */
export function mergeRetainedPreview(
    retained: ChartUpdate | undefined,
    preview: ChartUpdate | undefined,
): ChartUpdate | undefined {
    if (!preview) return retained;
    if (!retained) return preview;
    const replaced = new Set(preview.ops.map(previewOpIdentity));
    return {
        id: preview.id,
        ops: [
            ...retained.ops.filter((op) => !replaced.has(previewOpIdentity(op))),
            ...preview.ops,
        ],
    };
}

export interface VegaInteractionController {
    getInteractionContext(): import('../../interactive/interactions').InteractionContext;
    /** Hears every change to what the chart shows, with the state after it. */
    onChange(listener: (change: ChartChangeReport) => void): () => void;
    /** Reports a change the renderer made outside the controller, such as a rail scroll. */
    reportChange(change: Omit<ChartChangeReport, 'state'>): void;
    applyUpdate(update: ChartUpdate, options?: ChartUpdateApplyOptions): Promise<ChartUpdateResult>;
    setUpdates(updates: readonly ChartUpdate[], options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<readonly ChartUpdateResult[]>;
    /** What the chart holds, in the order it applies: each update's id, and a reader's own update as it was given. */
    getHeldUpdates(): readonly HeldUpdate[];
    /** The rows the chart shows now. */
    getShownRows(): readonly Record<string, unknown>[];
    /** Holds the updates of the chart this one is built to replace, in their order, for the rows it is built for; `from` is the rows that chart showed. */
    takeHeldUpdates(updates: readonly ChartUpdate[], from?: readonly Record<string, unknown>[]): Promise<readonly ChartUpdateResult[]>;
    /** Shows the first paint of a chart that mounted in its empty state. */
    reveal(): Promise<void>;
    clearUpdate(id: string, options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<void>;
    refresh(): void;
    /** Draws the retained updates again, as after a rail scroll moves the category window. */
    rerender(): Promise<void>;
    destroy(): void;
}

export function interactionsForHoverPresentation(
    clickInteractions: readonly CanvasInteractionDef[],
    hoverInteractions: readonly CanvasInteractionDef[],
    elementDragInteractions: readonly CanvasInteractionDef[] = [],
    inspectInteractions: readonly CanvasInteractionDef[] = [],
): CanvasInteractionDef[] {
    return [
        ...hoverInteractions,
        ...clickInteractions,
        ...elementDragInteractions,
        ...inspectInteractions,
    ].filter((interaction, index, candidates) => Object.values(interaction.affordances).some((affordance) => affordance.hover)
        && candidates.findIndex((candidate) => candidate.id === interaction.id) === index);
}

export function initialInspectSeries(
    items: readonly any[],
    seriesBy: string,
    preferred?: unknown,
): unknown {
    const values = items.flatMap((item) => item?.datum?.[seriesBy] === undefined
        ? []
        : [item.datum[seriesBy]]);
    return preferred !== undefined && values.some((value) => Object.is(value, preferred))
        ? preferred
        : values[0];
}

/** Visual identity used to avoid reapplying an unchanged inspect emphasis. */
export function inspectEmphasisSignature(
    target: SemanticTarget | null,
    modifiers: SemanticInteractionEvent['modifiers'],
): string {
    const modifierKey = `${modifiers?.shift ? 1 : 0}${modifiers?.ctrl ? 1 : 0}${modifiers?.meta ? 1 : 0}`;
    if (!target) return `none\u0000${modifierKey}`;
    const keys = target.elements.flatMap((element) => {
        const renderKeys = semanticElementRenderKeys(element);
        return renderKeys.length > 0 ? renderKeys : [JSON.stringify(element.value)];
    }).sort();
    return `${target.visual.kind}\u0000${target.visual.role}\u0000${keys.join('\u0000')}\u0000${modifierKey}`;
}

export function inspectSeriesPresentationKeys(
    items: readonly any[],
    seriesBy: string,
    series: unknown,
): string[] {
    return [...new Set(items.flatMap((item) => {
        if (!Object.is(item?.datum?.[seriesBy], series)) return [];
        const hit = renderHit(item);
        const key = hit?.datum?.[INTERACTION_KEY];
        return typeof key === 'string' ? [key] : [];
    }))];
}

export function longPressMovedBeyond(
    start: { x: number; y: number },
    current: { x: number; y: number },
    tolerance = 6,
): boolean {
    return Math.hypot(current.x - start.x, current.y - start.y) > tolerance;
}

/** Resolves one target an op carries; `oneMark` asks for the one mark a note anchors to. */
export type OpTargetResolver = (target: UpdateTarget, how: { oneMark: boolean }) => UpdateTarget | null;

/**
 * An op with each target it carries resolved: a style's targets, a note's target, an enclosure's
 * targets and a freeform overlay's component targets. A target that resolves to nothing is dropped,
 * and an op left with nothing to draw is null. `report` hears each target and what it resolved to.
 * An op that carries no targets comes back as it is.
 */
export function mapOpTargets(
    op: ChartUpdateOp,
    resolve: OpTargetResolver,
    report: (given: UpdateTarget, resolved: UpdateTarget | null) => void = () => {},
): ChartUpdateOp | null {
    const elementCount = (target: UpdateTarget): number | undefined => ('select' in target ? undefined : target.elements.length);
    const all = (targets: readonly UpdateTarget[], accept: (target: UpdateTarget) => boolean = () => true): UpdateTarget[] =>
        targets.flatMap((given) => {
            const found = resolve(given, { oneMark: false });
            const resolved = found && accept(found) ? found : null;
            report(given, resolved);
            return resolved ? [resolved] : [];
        });
    if (op.op === 'set-style') {
        const targets = all(op.targets);
        return targets.length > 0 || op.targets.length === 0 ? { ...op, targets } as ChartUpdateOp : null;
    }
    if (op.op === 'annotate-text' && op.value !== null) {
        // A note anchors to one mark, which a set does not name.
        const found = 'select' in op.target && isWhereSelector(op.target) ? null : resolve(op.target, { oneMark: true });
        const count = found ? elementCount(found) : 0;
        const target = found && (count === undefined || count === 1) ? found : null;
        report(op.target, target);
        return target ? { ...op, target } : null;
    }
    if (op.op === 'annotate-enclosure' && op.value !== null) {
        const targets = all(op.value.targets, (target) => elementCount(target) !== 0);
        return targets.length > 0 ? { ...op, value: { ...op.value, targets } } as ChartUpdateOp : null;
    }
    if (op.op === 'set-freeform-overlay' && op.value !== null) {
        const body = op.value.body.flatMap((component): (typeof op.value.body)[number][] => {
            if (component.type === 'svg') return [component];
            const targets = all(component.targets);
            return targets.length > 0 ? [{ ...component, targets }] : [];
        });
        return body.length > 0 ? { ...op, value: { ...op.value, body } } as ChartUpdateOp : null;
    }
    return op;
}

export interface EffectiveAnnotationEntry {
    key: string;
    element: SemanticTarget['elements'][number];
    /** The note as its template presented it: where on the mark it may connect. */
    value: PresentedAnnotationSpec;
}

/**
 * A note's key: its update and the element it points at, named by the chart's identity fields when
 * the element carries them all, so the same element keeps its note when the rows change; else by
 * the rows drawn for it.
 */
function annotationEntryKey(id: string, element: SemanticTarget['elements'][number], identity: readonly string[] = []): string {
    if (identity.length > 0 && identity.every((name) => element.value[name] !== undefined)) {
        return `${id}\u001e${JSON.stringify(identity.map((name) => element.value[name]))}`;
    }
    const renderKeys = semanticElementRenderKeys(element);
    const targetIdentity = renderKeys.length > 0
        ? renderKeys.join('\u001f')
        : JSON.stringify([element.value, element.records ?? []]);
    return `${id}\u001e${targetIdentity}`;
}

export function effectiveAnnotationEntries(updates: readonly ChartUpdate[], identity: readonly string[] = []): EffectiveAnnotationEntry[] {
    const entries = new Map<string, EffectiveAnnotationEntry>();
    for (const update of updates) {
        for (const op of update.ops) {
            if (!isTextAnnotationOp(op) || 'select' in op.target) continue;
            const element = op.target.elements[0];
            if (!element) continue;
            const key = annotationEntryKey(update.id, element, identity);
            if (op.value === null) entries.delete(key);
            else entries.set(key, { key, element, value: op.value });
        }
    }
    return [...entries.values()];
}

function keyboardRepresentativeRank(item: any): [number, number] {
    const markType = item?.mark?.marktype;
    const width = Math.max(0, (item?.bounds?.x2 ?? 0) - (item?.bounds?.x1 ?? 0));
    const height = Math.max(0, (item?.bounds?.y2 ?? 0) - (item?.bounds?.y1 ?? 0));
    const markRank = markType === 'rect' ? 3 : markType === 'arc' ? 2 : markType === 'rule' ? 0 : 1;
    return [markRank, width * height];
}

export function keyboardTargetItems(scene: readonly any[], direction: SpatialDirection = 'right'): any[] {
    const itemsByKey = new Map<string, any>();
    for (const item of scene) {
        const key = renderHit(item)?.datum[INTERACTION_KEY];
        if (typeof key !== 'string' || !item.bounds || !isPickable(item)) continue;
        const existing = itemsByKey.get(key);
        if (!existing) {
            itemsByKey.set(key, item);
            continue;
        }
        const [rank, area] = keyboardRepresentativeRank(item);
        const [existingRank, existingArea] = keyboardRepresentativeRank(existing);
        if (rank > existingRank || (rank === existingRank && area > existingArea)) {
            itemsByKey.set(key, item);
        }
    }
    const position = (item: any): { x: number; y: number } => {
        if (item.mark?.marktype === 'symbol' && Number.isFinite(item.x) && Number.isFinite(item.y)) {
            return { x: item.x, y: item.y };
        }
        if ((item.mark?.marktype === 'rect' || item.mark?.marktype === 'bar')
            && Number.isFinite(item.x) && Number.isFinite(item.y)
            && Number.isFinite(item.width) && Number.isFinite(item.height)) {
            return { x: item.x + Math.min(0, item.width), y: item.y + Math.min(0, item.height) };
        }
        const bounds = shapeReadingBounds(item, item.bounds);
        return { x: bounds.x1, y: bounds.y1 };
    };
    const vertical = direction === 'up' || direction === 'down';
    return [...itemsByKey.values()].sort((left, right) => {
        const leftPosition = position(left);
        const rightPosition = position(right);
        return vertical
            ? leftPosition.y - rightPosition.y || leftPosition.x - rightPosition.x
            : leftPosition.x - rightPosition.x || leftPosition.y - rightPosition.y;
    });
}

export function nextKeyboardTarget(scene: readonly any[], activeKey: string | undefined, direction: SpatialDirection): any | undefined {
    const items = keyboardTargetItems(scene, direction);
    const forward = direction === 'right' || direction === 'down';
    const index = activeKey === undefined ? -1
        : items.findIndex((item) => renderHit(item)?.datum[INTERACTION_KEY] === activeKey);
    return index < 0 ? items[forward ? 0 : items.length - 1] : items[index + (forward ? 1 : -1)];
}

/** The context a chart's resolver reads a hit in. */
export function vegaResolveContext(
    plan: Pick<VegaInteractionPlan, 'fields' | 'sourceRecords' | 'value' | 'categoryField' | 'seriesField'>,
    hits: readonly RenderHit[],
): SemanticResolveContext {
    return {
        allHits: hits,
        keyField: INTERACTION_KEY,
        categoryField: plan.categoryField,
        seriesField: plan.seriesField,
        columns: chartColumns(plan.sourceRecords, plan.value),
        ...(plan.value ? { stated: plan.value } : {}),
    };
}

export function enrichTargetWithSourceProvenance(
    target: SemanticTarget | null,
    plan: Pick<VegaInteractionPlan,
        'sourceRecords' | 'provenanceFields' | 'temporalProvenanceFields' | 'rangeProvenance' | 'rowIndexed'>,
): SemanticTarget | null {
    if (!target) return null;
    const elements = target.elements.map((element) => {
        const renderedRecords = element.records?.length ? element.records : [element.value];
        const rows = plan.rowIndexed ? semanticElementSourceRows(element) : undefined;
        const records = rows
            ? rows.flatMap((row) => (row <= plan.sourceRecords.length ? [plan.sourceRecords[row - 1]] : []))
            : sourceRecordsForRenderedRecords(
                renderedRecords,
                plan.sourceRecords,
                plan.provenanceFields,
                plan.temporalProvenanceFields,
                plan.rangeProvenance,
            );
        const value = plan.rangeProvenance.length > 0
            ? { ...element.value, count: records.length }
            : element.value;
        const publicElement = {
            value,
            ...(records.length > 0 ? { records } : {}),
        };
        return associateSemanticElementRenderKeys(publicElement, semanticElementRenderKeys(element));
    });
    return { ...target, elements };
}

const ASSISTED_GESTURES = new Set(['click', 'hover', 'context', 'long-press', 'double']);

export function resolveAssistDistance(
    interactions: readonly CanvasInteractionDef[],
    override?: number,
): number {
    const eligible = interactions.filter((interaction) =>
        interaction.eventSource.type === 'element'
        && ASSISTED_GESTURES.has(interaction.eventSource.gesture ?? ''));
    if (eligible.length === 0) return 0;
    return override ?? Math.max(0, ...eligible.map((interaction) =>
        interaction.eventSource.defaultAssistDistance ?? 0));
}

export function evictRetainedStateSiblings(
    interaction: CanvasInteractionDef,
    interactions: readonly CanvasInteractionDef[],
    retained: Map<string, ChartUpdate>,
    preview: Map<string, ChartUpdate>,
): CanvasInteractionDef[] {
    if (!interaction.retainedStateGroup) return [];
    const siblings = interactions.filter((candidate) => candidate.id !== interaction.id
        && candidate.retainedStateGroup === interaction.retainedStateGroup);
    for (const sibling of siblings) {
        retained.delete(sibling.id);
        preview.delete(sibling.id);
    }
    return siblings;
}

const hasViewportOp = (update: ChartUpdate): boolean => update.ops.some((op) => op.op === 'set-viewport');

/**
 * Drop the `set-viewport` ops of every retained update except `exceptId`, and
 * the updates that held nothing else. Retained updates apply in insertion
 * order, so without this an older viewport stored after a newer one's id
 * would keep winning every render.
 */
export function supersedeRetainedViewports(retained: Map<string, ChartUpdate>, exceptId: string): void {
    for (const [id, update] of [...retained]) {
        if (id === exceptId || !hasViewportOp(update)) continue;
        const ops = update.ops.filter((op) => op.op !== 'set-viewport');
        if (ops.length === 0) retained.delete(id);
        else retained.set(id, { ...update, ops });
    }
}

/**
 * The baseline tooltip: Vega's own tooltip element. Near a line, rule or point it shows that
 * mark's values; elsewhere it `release`s to Vega's exact hover.
 */
export interface ProximityReadout {
    show(event: PointerEvent, value: unknown): void;
    release(): void;
    hide(): void;
}

/** How far, in renderer px past a line's stroke or a point's edge, the baseline tooltip still reads it. */
export const PROXIMITY_READOUT_DISTANCE = 6;

/**
 * What the baseline tooltip reads from a line, rule or point near the pointer: the values and
 * where they sit. A line's segment reads at the vertex nearer along it: the series' value at that x.
 */
export function proximityTooltip(item: any, point: { x: number; y: number }): { value: unknown; dot?: HoverDot } {
    const ends = item.interactionGeometry?.points as readonly { x: number; y: number }[] | undefined;
    const marktype = item.mark?.marktype;
    if ((marktype === 'line' || marktype === 'area' || marktype === 'trail') && ends && ends.length >= 2) {
        const items: any[] = item.mark?.items ?? [];
        const index = items.findIndex((candidate) => candidate.datum === item.datum);
        const [a, b] = [ends[0], ends[ends.length - 1]];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const along = dx * dx + dy * dy === 0 ? 0 : ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy);
        const nearerEnd = along > 0.5 && index >= 0 && items[index + 1] !== undefined;
        const vertex = nearerEnd ? items[index + 1] : items[index] ?? item;
        const at = nearerEnd ? b : a;
        const color = [item.stroke, vertex?.stroke, item.fill].find((paint) => typeof paint === 'string' && paint !== 'transparent');
        return { value: vertex?.tooltip ?? item.tooltip, dot: { x: at.x, y: at.y, color, lineWidth: typeof item.strokeWidth === 'number' ? item.strokeWidth : undefined } };
    }
    if (marktype === 'symbol' && typeof item.x === 'number' && typeof item.y === 'number') {
        // Vega draws a circle symbol of `size` with radius √size / 2, its stroke centred on that edge.
        const radius = Math.sqrt(typeof item.size === 'number' ? item.size : 64) / 2;
        const paint = (value: unknown): string | undefined =>
            typeof value === 'string' && value !== 'transparent' && value !== 'none' ? value : undefined;
        const stroke = paint(item.stroke) && typeof item.strokeWidth === 'number' && item.strokeWidth > 0
            ? { stroke: paint(item.stroke), strokeWidth: item.strokeWidth } : {};
        return { value: item.tooltip, dot: { x: item.x, y: item.y, radius, color: paint(item.fill) ?? paint(item.stroke), ...stroke } };
    }
    return { value: item.tooltip };
}

/**
 * A tooltip value with an overlong raw decimal trimmed to about four significant digits
 * (1.34216696571 → 1.342); anything Vega-Lite formatted, and every other value, is left as it is.
 */
export function readableTooltip(value: unknown): unknown {
    const trim = (text: unknown): unknown => {
        if (typeof text !== 'string' || !/^-?\d+\.\d{5,}$/.test(text)) return text;
        const number = Number(text);
        const whole = Math.max(1, Math.floor(Math.log10(Math.abs(number) || 1)) + 1);
        const fixed = number.toFixed(Math.max(0, 4 - whole));
        return fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
    };
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => [key, trim(entry)]));
    }
    return trim(value);
}

export function mountVegaInteractions(
    view: any,
    container: HTMLElement,
    chartType: string,
    plan: VegaInteractionPlan,
    interactions: readonly InteractionDef[],
    resolve: ChartInteractionResolver | undefined,
    presentUpdate: ChartUpdatePresenter,
    assistDistance: number | undefined = undefined,
    hoverTolerance = 0,
    keyboardTargeting = false,
    targetFeedback: {
        assisted: import('../../interactive/types').TargetFeedbackOptions | false;
        keyboard: import('../../interactive/types').TargetFeedbackOptions | false;
    } | undefined = undefined,
    defaultTransition: ChartTransition | false | undefined = undefined,
    readout: ProximityReadout | undefined = undefined,
): VegaInteractionController {
    const canvasInteractions = interactions.filter(isCanvasInteraction);
    /** The transition a committed change runs with, or undefined when it jumps. */
    const commitTransition = (...sources: (ChartUpdateTransition | false | undefined)[]): ResolvedTransition | undefined => {
        const duration = transitionDuration(...sources, defaultTransition);
        return duration > 0 ? { duration, easing: transitionEasing(...sources, defaultTransition) } : undefined;
    };
    const clickInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.gesture === 'click')
        : [];
    const hoverInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.gesture === 'hover')
        : [];
    // One list per gesture and kind of hit, each defined by the affordance it needs.
    const axisClickInteractions = clickInteractions.filter((interaction) => affordsTarget(interaction, 'axis-label'));
    const markClickInteractions = clickInteractions.filter((interaction) => affordsTarget(interaction, 'mark'));
    const legendClickInteractions = clickInteractions.filter((interaction) => affordsTarget(interaction, 'legend-item'));
    const axisHoverInteractions = hoverInteractions.filter((interaction) => affordsTarget(interaction, 'axis-label'));
    const markHoverInteractions = hoverInteractions.filter((interaction) => affordsTarget(interaction, 'mark'));
    const legendHoverInteractions = hoverInteractions.filter((interaction) => affordsTarget(interaction, 'legend-item'));
    const axisHoverPresentationInteractions = [...axisClickInteractions, ...axisHoverInteractions]
        .filter((interaction) => interaction.affordances['axis-label']?.hover);
    const contextInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.gesture === 'context')
        : [];
    const inspectInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.gesture === 'inspect')
        : [];
    const longPressInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.gesture === 'long-press')
        : [];
    const doubleInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.gesture === 'double')
        : [];
    const elementDragInteractions = resolve
        ? canvasInteractions.filter((interaction) => interaction.eventSource.type === 'element'
            && interaction.eventSource.gesture === 'drag')
        : [];
    const hoverPresentationInteractions = interactionsForHoverPresentation(
        [...markClickInteractions, ...legendClickInteractions, ...longPressInteractions, ...doubleInteractions, ...contextInteractions],
        markHoverInteractions,
        elementDragInteractions,
        inspectInteractions,
    );
    const hoverPresentationForTarget = (target: InteractionAffordanceTarget): CanvasInteractionDef[] =>
        hoverPresentationInteractions.filter((interaction) =>
            resolveInteractionAffordance([interaction], target)?.hover);
    const regionInteraction = resolve
        ? canvasInteractions.find((interaction) => interaction.eventSource.type === 'region'
            && interaction.eventSource.gesture === 'drag')
        : undefined;
    const navigationInteraction = canvasInteractions.find(
        (interaction) => interaction.eventSource.type === 'navigation',
    );
    const elementDragInteraction = elementDragInteractions[0];
    const assistDistanceFor = (eligible: readonly CanvasInteractionDef[]): number =>
        resolveAssistDistance(eligible, assistDistance);
    const retainedUpdates = new Map<string, ChartUpdate>();
    const previewUpdates = new Map<string, ChartUpdate>();
    /** Each update as it was given, by its id in the layer that holds it, so the chart built in this one's place can take it again. */
    const givenRetained = new Map<string, ChartUpdate>();
    const givenPreviewed = new Map<string, ChartUpdate>();
    const hiddenLegendDomains = new Map<string, { legend: LegendTargetValue; opacity: number; dimmed?: boolean }>();
    const changeListeners = new Set<(change: ChartChangeReport) => void>();
    let lastPreviewKey: string | undefined;
    let hoverCueActive = false;
    // A pointer move on the same mark is not a change. Two reader previews with one
    // interaction, one target and one domain report once.
    const notifyChange = (change: Omit<ChartChangeReport, 'state'>): void => {
        if (change.phase === 'preview' && change.source === 'reader') {
            const key = JSON.stringify([
                change.interactionId,
                change.action,
                change.target?.elements.map((element) => [semanticElementRenderKeys(element), element.value]) ?? null,
                change.geometry?.domain ?? null,
            ]);
            if (key === lastPreviewKey) return;
            lastPreviewKey = key;
        } else {
            lastPreviewKey = undefined;
        }
        if (changeListeners.size === 0) return;
        const state = context();
        for (const listener of changeListeners) listener({ ...change, state });
    };
    const changePhase = (phase: 'start' | 'preview' | 'commit' | 'cancel'): ChartChangeReport['phase'] =>
        phase === 'start' ? 'preview' : phase;
    const selectedElements = new Map<string, import('../../core/interaction-semantics').SemanticElement>();
    // The selected marks the chart emphasizes, receding the rest; a highlighted mark is reported
    // as selected but leaves the rest as drawn.
    const emphasizedRenderKeys = new Set<string>();
    const hiddenKeys = new Set<string>();
    const retainedLegendTargets = new Map<string, SemanticTarget>();
    let selectedLegend: LegendHitIdentity | null = null;
    let hoveredLegend: LegendHitIdentity | null = null;
    let hoveredPathKeys = new Set<string>();
    let hoveredMarkKeys = new Set<string>();
    let suppressClick = false;
    let regionDragging = false;
    const inspectSeriesLocks = new Map<string, unknown>();
    const inspectSeriesPresentation = new Map<string, Set<string>>();

    const containerLayoutSize = (): { width: number; height: number } => {
        const rect = container.getBoundingClientRect();
        return {
            width: container.offsetWidth || rect.width,
            height: container.offsetHeight || rect.height,
        };
    };

    const coordinateSpace = (): RendererCoordinateSpace => {
        const renderer = rendererElement(container);
        const rect = (renderer ?? container).getBoundingClientRect();
        const viewOrigin = vegaRendererOrigin(view);
        const svgConstructor = container.ownerDocument.defaultView?.SVGSVGElement;
        const svg = svgConstructor && renderer instanceof svgConstructor ? renderer : undefined;
        // SVG autosize/padding can make View#origin differ from the renderer's
        // final plot translation. The rendered root-frame CTM is authoritative.
        const rootFrame = svg?.querySelector<SVGGraphicsElement>('.mark-group.role-frame.root');
        const rootMatrix = rootFrame?.getCTM();
        // A canvas's layout size is its renderer size; its client rect also carries any ancestor CSS scale.
        const logicalWidth = svg?.viewBox.baseVal.width || renderer?.offsetWidth || rect.width;
        const logicalHeight = svg?.viewBox.baseVal.height || renderer?.offsetHeight || rect.height;
        const origin = rendererPlotOrigin(rootMatrix, viewOrigin);
        const originX = origin.x;
        const originY = origin.y;
        const viewWidth = view.width();
        const viewHeight = view.height();
        return {
            rect,
            logicalWidth,
            logicalHeight,
            originX,
            originY,
            plotWidth: viewWidth > 0 ? viewWidth : Math.max(0, logicalWidth - originX),
            plotHeight: viewHeight > 0 ? viewHeight : Math.max(0, logicalHeight - originY),
        };
    };

    const focusOverlay = createFocusOverlay({ view, container, plan, coordinateSpace, containerLayoutSize });
    const targetFeedbackOverlay = createTargetFeedbackOverlay({
        container,
        feedback: targetFeedback?.assisted || targetFeedback?.keyboard || {},
        coordinateSpace,
        containerLayoutSize,
    });
    const hoverDot = createHoverDotOverlay({ container, coordinateSpace, containerLayoutSize });
    const legendRangeOverlay = createLegendRangeOverlay({ container, coordinateSpace, containerLayoutSize });
    // The captions the chart's notes stand in, one slot per note in the order they came: each
    // keeps clear of those before it.
    const placedCaptions: { slots: (PlacedCaption | undefined)[]; fixed?: PlacedCaption[] } = { slots: [] };
    const annotationOverlayOptions = {
        view,
        container,
        coordinateSpace,
        containerLayoutSize,
        annotationMarkType: plan.annotationMarkType,
        placedCaptions,
        ...(plan.annotationDesign ? { design: plan.annotationDesign } : {}),
        // A map (it has a projection) keeps its notes inside the plot it is panned and zoomed in.
        containWithinPlot: Boolean(plan.overlayProjectionSignal),
    };
    const annotationOverlays = new Map<string, ReturnType<typeof createAnnotationOverlay>>();
    // Regions and enclosures: drawn before the notes, which keep clear of their captions.
    // A map's projection as drawn now, through which overlays and regions placed by longitude and latitude go.
    const overlayProjection = plan.overlayProjectionSignal
        ? (): OverlayProjection | undefined => {
            const projection = view.signal(plan.overlayProjectionSignal!);
            return typeof projection === 'function' ? projection : undefined;
        }
        : undefined;
    const markupOverlay = createMarkupOverlay({
        view, container, coordinateSpace, containerLayoutSize, placedCaptions,
        ...(overlayProjection ? { geoProjection: overlayProjection } : {}),
        ...(plan.annotationDesign ? { design: plan.annotationDesign } : {}),
        scales: { ...(plan.overlayScales?.x ? { x: plan.overlayScales.x } : {}), ...(plan.overlayScales?.y ? { y: plan.overlayScales.y } : {}) },
        axisValue: (axis, value) => axisValue(axis, value),
    });
    const clearAnnotations = (): void => {
        for (const overlay of annotationOverlays.values()) overlay.clear();
    };
    const inspectGuideOverlay = createInspectGuideOverlay({
        view,
        container,
        coordinateSpace,
        containerLayoutSize,
    });
    const dragPreviewOverlay = createDragReorderOverlay({
        view, container,
        reorderAxes: plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []),
        axisTargets: plan.axisTargets,
        coordinateSpace, containerLayoutSize,
    });
    const freeformOverlay = createFreeformOverlay({
        container, coordinateSpace, containerLayoutSize,
    });
    const styledAxisElements = new Map<SVGGraphicsElement, Map<string, string | null>>();
    const restoreAxisStyles = (): void => {
        for (const [element, attributes] of styledAxisElements) {
            for (const [name, value] of attributes) {
                if (value === null) element.removeAttribute(name);
                else element.setAttribute(name, value);
            }
        }
        styledAxisElements.clear();
    };
    const dataOverlay = createDataOverlay({
        view, container, scales: plan.overlayScales ?? {}, coordinateSpace, containerLayoutSize,
        clipToPlot: Object.keys(plan.navigationAxes ?? {}).length > 0,
        ...(overlayProjection ? { geoProjection: overlayProjection } : {}),
    });
    const initialDataRows = plan.initialDataRows ?? plan.sourceRecords;
    // Cached by identity: a retained update re-rendered must not swap in a fresh copy of the same rows.
    const preparedDataRows = new WeakMap<readonly Record<string, unknown>[], readonly Record<string, unknown>[]>();
    const preparedRows = (rows: readonly Record<string, unknown>[]): readonly Record<string, unknown>[] => {
        if (!plan.prepareDataRows) return rows;
        let prepared = preparedDataRows.get(rows);
        if (!prepared) {
            prepared = plan.prepareDataRows(rows);
            preparedDataRows.set(rows, prepared);
        }
        return prepared;
    };
    let renderedDataRows: readonly Record<string, unknown>[] = plan.drawnDataRows ?? initialDataRows;
    const reorderResetControls = createReorderResetControls({
        container,
        axes: plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []),
        containerLayoutSize,
        isActive: (axis) => [retainedUpdates, previewUpdates].some((layer) =>
            [...layer.values()].some((update) => update.ops.some((op) =>
                op.op === 'set-order'
                && op.scope === 'category'
                && op.field === axis.field))),
        reset: (axis) => {
            for (const layer of [retainedUpdates, previewUpdates]) {
                for (const [id, update] of layer) {
                    const ops = update.ops.filter((op) =>
                        op.op !== 'set-order' || op.scope !== 'category' || op.field !== axis.field);
                    if (ops.length > 0) layer.set(id, { id, ops });
                    else layer.delete(id);
                }
            }
            void renderUpdates();
        },
    });
    const resetViewportRegion = (): void => {
        if (!regionInteraction?.eventSource.viewport) return;
        if (flyViewportHome(regionInteraction)) return;
        retainedUpdates.delete(regionInteraction.id);
        previewUpdates.delete(regionInteraction.id);
        void renderUpdates();
    };
    const viewportResetControl = createViewportResetControl({
        container,
        coordinateSpace,
        containerLayoutSize,
        isActive: () => Boolean(regionInteraction?.eventSource.viewport
            && [retainedUpdates, previewUpdates].some((layer) =>
                layer.get(regionInteraction.id)?.ops.some((op) => op.op === 'set-viewport'))),
        reset: resetViewportRegion,
    });
    const navigationController = plan.geoNavigation
        ? createVegaGeoNavigationController(
            view, plan.navigationAxes ?? {}, plan.geoLevels, plan.geoPreProjection, { focusSource: plan.geoFocusSource },
        )
        : createVegaNavigationController(view, plan.navigationAxes ?? {});
    const selectedKeys = (): Set<string> => new Set(emphasizedRenderKeys);
    // While a transition runs, the selection drawn on top cross-fades from the one drawn before.
    let focusFade: FocusFade | undefined;
    const renderPathFocus = (): void => focusOverlay.render(selectedKeys(), hoveredPathKeys, hoveredMarkKeys, focusFade);
    const renderLegendRange = (): void => legendRangeOverlay.render(selectedLegend, hoveredLegend);
    renderPathFocus();

    const allHits = (): RenderHit[] => sceneItems(view)
        .map(renderHit)
        .filter((hit): hit is RenderHit => hit !== null);
    /**
     * The fields that say which element a drawn row is: the chart type's identity, joined by each
     * field typed as a name of things that tells the drawn rows of every mark apart. `element` is
     * that identity unless it still names several rows within a mark. Both change only with the
     * rows, so they are kept until the rows change.
     */
    let identityCache: { drawn: readonly string[]; element: readonly string[] } | undefined;
    const identities = () => identityCache ??= (() => {
        const base = plan.identityFields ?? [];
        const marks = allHits().filter((hit) => hit.source === 'mark').map((hit) => ({ mark: hit.markName, datum: hit.datum }));
        const named = (plan.identityCandidates ?? []).filter((field) => !base.includes(field)
            && marks.length > 0
            && marks.every((entry) => entry.datum[field] !== null && entry.datum[field] !== undefined)
            && !identityRepeats(marks, [field]));
        const drawn = [...base, ...named];
        return { drawn, element: identityRepeats(marks, drawn) ? [] : drawn };
    })();
    const elementIdentity = (): readonly string[] => identities().element;
    /** The names a note's element carries its identity under, which key its note. */
    const noteIdentity = (): readonly string[] => valueNames(elementIdentity(), plan.value);
    // A mark that states what its items are (a series' end dot) is named by that, as the motion names it.
    const focusIdentityOf = (datum: Record<string, unknown>): string => {
        const stated = datum[MARK_IDENTITY];
        return typeof stated === 'string' ? stated : String(identityKey(datum, elementIdentity()));
    };
    /** The identities of the elements emphasized now, so a selection is followed across a change of rows. */
    const focusedIdentities = (): Set<string> => new Set(allHits()
        .filter((hit) => emphasizedRenderKeys.has(String(hit.datum[INTERACTION_KEY])))
        .map((hit) => focusIdentityOf(hit.datum)));
    const resolveContext = (hits: readonly RenderHit[]) => vegaResolveContext(plan, hits);
    const withSourceProvenance = (target: SemanticTarget | null): SemanticTarget | null =>
        enrichTargetWithSourceProvenance(target, plan);
    /** The render keys an update emphasizes, focuses or highlights. */
    const emphasizedKeys = (update: ChartUpdate | undefined): Set<string> => {
        const keys = new Set<string>();
        for (const op of update?.ops ?? []) {
            if (op.op !== 'set-style'
                || (op.value.state !== 'emphasized' && op.value.state !== 'focused' && op.value.state !== 'highlighted')) continue;
            for (const target of op.targets) {
                if ('select' in target) continue;
                for (const element of target.elements) {
                    for (const key of semanticElementRenderKeys(element)) keys.add(key);
                }
            }
        }
        return keys;
    };
    // An element held under several render keys (a line's point and the segment from it) is listed once.
    const selectedByKeys = (keys?: ReadonlySet<string>): SemanticElement[] =>
        [...new Set([...selectedElements].flatMap(([key, element]) => !keys || keys.has(key) ? [element] : []))];
    const selectedForInteraction = (interaction: CanvasInteractionDef): SemanticElement[] => {
        if (!interaction.retainedStateGroup) return selectedByKeys();
        return selectedByKeys(emphasizedKeys(mergeRetainedPreview(
            retainedUpdates.get(interaction.id),
            previewUpdates.get(interaction.id),
        )));
    };
    const stateEntries = (): ReadonlyMap<string, ChartStateEntry> => {
        const entries = new Map<string, ChartStateEntry>();
        for (const id of new Set([...retainedUpdates.keys(), ...previewUpdates.keys()])) {
            const preview = previewUpdates.get(id);
            entries.set(id, {
                layer: preview ? 'preview' : 'retained',
                elements: selectedByKeys(emphasizedKeys(mergeRetainedPreview(retainedUpdates.get(id), preview))),
            });
        }
        return entries;
    };
    // A dimmed legend value is still drawn: it is not reported as hidden.
    const hiddenValues = (): ChartHiddenValue[] => [...hiddenLegendDomains.values()]
        .filter(({ legend, dimmed }) => !dimmed && legend.domain.kind === 'value')
        .map(({ legend }) => ({
            channel: legend.channel ?? legend.field ?? '',
            value: legend.domain.kind === 'value' ? legend.domain.value : undefined,
        }));
    const annotationEntries = (): ChartAnnotation[] => {
        const annotations: ChartAnnotation[] = [];
        for (const id of new Set([...retainedUpdates.keys(), ...previewUpdates.keys()])) {
            const update = mergeRetainedPreview(retainedUpdates.get(id), previewUpdates.get(id));
            for (const op of update?.ops ?? []) {
                if (op.op !== 'annotate-text' || !op.value) continue;
                const element = 'select' in op.target ? undefined : op.target.elements[0];
                const inView = element ? annotationOverlays.get(annotationEntryKey(id, element, noteIdentity()))?.inView() : undefined;
                annotations.push({
                    id,
                    target: op.target,
                    ...(op.value.text !== undefined ? { text: op.value.text } : {}),
                    ...(inView !== undefined ? { inView } : {}),
                });
            }
        }
        return annotations;
    };
    const context = (includeAvailable = true, interaction?: CanvasInteractionDef) => {
        // The scan behind `available` walks the whole scene and resolves
        // provenance for every mark, which a county map turns into hundreds of
        // milliseconds. Most handlers never read it, and navigation never may
        // (the flag), so it runs on first access only.
        let available: readonly SemanticElement[] | undefined;
        const scanAvailable = (): readonly SemanticElement[] | undefined => {
            if (!includeAvailable) return undefined;
            if (!available) {
                const hits = allHits();
                available = withSourceProvenance(resolve?.(
                    { gesture: 'rectangle', role: 'region', hits },
                    resolveContext(hits),
                ) ?? null)?.elements ?? [];
            }
            return available;
        };
        const reorderAxes = plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []);
        const currentReorderAxes = reorderAxes.map((axis) => {
            const signaledOrder = view.signal(axis.signal);
            return {
                axis: axis.axis,
                field: axis.field,
                order: Array.isArray(signaledOrder) ? signaledOrder : view.scale(axis.scale).domain(),
            };
        });
        const reorderAxis = currentReorderAxes[0];
        const categoryOrder = reorderAxis
            ? reorderAxis.order
            : undefined;
        const legendDomains = Object.fromEntries(Object.entries(plan.legendFields ?? {}).map(([channel, field]) => [
            channel,
            [...new Set(plan.sourceRecords
                .map((record) => record[field])
                .filter((value) => value !== undefined))],
        ]));
        return {
            chartType,
            selected: interaction ? selectedForInteraction(interaction) : selectedByKeys(),
            get entries() { return stateEntries(); },
            get hidden() { return hiddenValues(); },
            get viewport() { return currentViewport(); },
            get annotations() { return annotationEntries(); },
            get available() { return scanAvailable(); },
            resolveGroupValue: plan.resolveGroupValue,
            resolveNavigation: navigationController.resolve,
            categoryField: plan.categoryField,
            seriesField: plan.seriesField,
            get identityFields() { return valueNames(elementIdentity(), plan.value); },
            groupHoverEmphasis: plan.groupHoverEmphasis,
            legendDomains,
            categoryAxis: reorderAxis?.axis,
            categoryOrder,
            reorderAxes: currentReorderAxes,
        };
    };
    const temporalValue = (field: string, value: unknown): unknown =>
        plan.temporalValue && plan.temporalProvenanceFields.includes(field) ? plan.temporalValue(field, value) : value;
    const axisValue = (axis: 'x' | 'y', value: unknown): unknown => {
        const field = plan.axisFields?.[axis];
        return field?.type === 'temporal' ? temporalValue(field.field, value) : value;
    };
    const withTemporalOverlayRows = (spec: ChartOverlaySpec | null): ChartOverlaySpec | null => spec && {
        ...spec,
        data: {
            values: spec.data.values.map((row) => {
                const next = { ...row };
                for (const channel of ['x', 'x2', 'y', 'y2'] as const) {
                    const field = spec.encodings[channel]?.field;
                    if (field !== undefined && field in row) next[field] = axisValue(channel[0] as 'x' | 'y', row[field]);
                }
                return next;
            }),
        },
    };
    /** Targets resolved through a line's last point, which a note marks at its point. */
    const lastPointTargets = new WeakSet<SemanticTargetRef>();
    // The selector a resolved target came from, so it can run again over new rows.
    const selectorOf = new WeakMap<object, UpdateTarget>();
    /**
     * `oneMark` finds the one mark a note anchors to. `reread` reads an element's value again from
     * the marks its keys name, since a mark keeps its key while its rows change (a histogram bin).
     */
    const resolveUpdateTarget = (
        target: UpdateTarget,
        { oneMark = false, reread = false }: { oneMark?: boolean; reread?: boolean } = {},
    ): SemanticTargetRef | null => {
        if (!('select' in target)) {
            if (target.visual.kind === 'axis') {
                const elements = target.elements.filter((element) => {
                    const value = element.value as AxisTargetValue;
                    return Object.values(plan.axisTargets ?? {}).some((axisTarget) =>
                        axisTarget.axis === value.axis && axisTarget.field === value.field);
                });
                return elements.length > 0 ? { ...target, elements } : null;
            }
            if (target.visual.kind === 'legend') {
                if (!resolve) return null;
                const hits = allHits();
                const legends = target.elements
                    .map((element) => element.value as LegendTargetValue)
                    .filter((legend) => Boolean(legend.domain));
                const resolved = withSourceProvenance(resolveRetainedLegendPresentationTargets(
                    legends, resolve, resolveContext(hits), retainedLegendTargets,
                ));
                return resolved && resolved.elements.length > 0 ? {
                    visual: target.visual,
                    elements: [...resolved.elements, ...target.elements],
                } : null;
            }
            const selector = selectorOf.get(target);
            if (selector) return resolveUpdateTarget(selector, { oneMark });
            const renderedKeys = drawnKeys();
            let drawnHits: RenderHit[] | undefined;
            // An element is what its identity says; a measure that changed does not make it another one.
            const sameElement = (element: SemanticElement, hits: readonly RenderHit[]): RenderHit[] => {
                const value = valueInColumns(element.value as Record<string, unknown>, plan.value);
                const named = elementIdentity().filter((field) => field in value);
                const byIdentity = named.length > 0
                    ? hits.filter((hit) => named.every((field) => sameValue(hit.datum[field], value[field])))
                    : [];
                return byIdentity.length > 0
                    ? byIdentity
                    : hits.filter((hit) => (element.records?.length ? element.records : [value]).some((record) =>
                        Object.entries(record).every(([field, recorded]) => sameValue(hit.datum[field], recorded))));
            };
            const elements = target.elements.flatMap((element) => {
                const drawn = new Set(semanticElementRenderKeys(element).filter((key) => renderedKeys.has(key)));
                if (drawn.size > 0 && !reread) return [element];
                const hits = drawnHits ??= allHits();
                const matched = drawn.size > 0
                    ? hits.filter((hit) => drawn.has(hit.datum[INTERACTION_KEY] as string))
                    : sameElement(element, hits);
                const keys = matched.map((hit) => hit.datum[INTERACTION_KEY]).filter((key): key is string => typeof key === 'string');
                if (keys.length === 0) return [];
                const resolved = resolve
                    ? withSourceProvenance(resolve({ gesture: 'rectangle', role: target.visual.role, hits: matched }, resolveContext(hits)))
                    : null;
                const now = heldElementNow(element, target.visual, resolved, () => markValue(matched[0]!.datum, resolveContext(hits)));
                return [associateSemanticElementRenderKeys(now, keys)];
            });
            return elements.length > 0 ? { ...target, elements } : null;
        }

        const matches = markSelectorTest(target, plan, temporalValue);
        if (!matches) return null;
        const all = allHits();
        let hits = all.filter((hit) => matches(hit.datum));
        // A note anchors to one mark: on a line drawn with points, the point, not the segment from it.
        if (oneMark) hits = oneMarkHits(hits, target.select.visual?.kind === 'path');
        // The final point of a line or area starts no segment, so it is found as the end of the segment before it.
        const startKeys = new Set(all.map((hit) => hit.datum[INTERACTION_KEY]));
        const lastPoints = (): RenderHit[] => all.flatMap((hit): RenderHit[] => {
            const end = hit.endDatum;
            if (!end || startKeys.has(`${String(end[INTERACTION_KEY])}${PATH_KEY_SUFFIX}`)) return [];
            if (!matches(end)) return [];
            return [{ ...hit, datum: { ...end, [INTERACTION_KEY]: hit.datum[INTERACTION_KEY] }, endDatum: undefined }];
        });
        const lastPoint = hits.length === 0;
        if (lastPoint) hits = lastPoints();
        // A set holds the last points it covers beside the segments it starts.
        else if (isWhereSelector(target)) hits = [...hits, ...lastPoints()];
        if (hits.length === 0 || !resolve) return null;
        const resolved = withSourceProvenance(resolve({
            gesture: 'rectangle',
            role: target.select.visual?.role ?? 'external-selection',
            hits,
        }, resolveContext(hits)));
        if (!resolved) return null;
        if (target.select.visual?.kind && target.select.visual.kind !== resolved.visual.kind) return null;
        if (target.select.visual?.role && target.select.visual.role !== resolved.visual.role) return null;
        if (lastPoint) lastPointTargets.add(resolved);
        selectorOf.set(resolved, target);
        return resolved;
    };
    // The render keys the chart draws now; they change only with the rows.
    let drawnKeyCache: Set<string> | undefined;
    const drawnKeys = (): Set<string> => drawnKeyCache ??= new Set(allHits()
        .map((hit) => hit.datum[INTERACTION_KEY])
        .filter((key): key is string => typeof key === 'string'));
    /**
     * After new rows, every held target finds its elements again, walked as `mapOpTargets` walks an
     * update when it is applied: a selector re-runs as the predicate it is, a target made from marks
     * finds the marks with the same identity, and a note finds its one mark. A target that finds
     * nothing is kept, so its elements light again when they return.
     */
    const refreshHeldTargets = (): void => {
        const refresh: OpTargetResolver = (target, { oneMark }) =>
            ('select' in target ? target : resolveUpdateTarget(target, { oneMark, reread: true }) ?? target);
        for (const layer of [retainedUpdates, previewUpdates]) {
            for (const [id, update] of layer) {
                layer.set(id, { ...update, ops: update.ops.map((op) => mapOpTargets(op, refresh) ?? op) });
            }
        }
    };

    /** Whether a map overlay's rows each name a place for every channel its mark reads. */
    const geoOverlayProjects = (spec: ChartOverlaySpec): boolean => {
        const channels = geoOverlayChannels(spec);
        if (!channels || spec.data.values.length === 0) return false;
        return spec.data.values.every((row) => channels.every((channel) => {
            const value = row[spec.encodings[channel]!.field];
            const number = Number(value);
            return value !== null && value !== '' && Number.isFinite(number) && (!channel.startsWith('latitude') || Math.abs(number) <= 90);
        }));
    };

    const overlayProjects = (spec: ChartOverlaySpec | null): boolean => {
        if (spec === null) return true;
        const channels = overlayChannels(spec);
        if (!channels) return false;
        const xScale = view.scale(plan.overlayScales?.x ?? '');
        const yScale = view.scale(plan.overlayScales?.y ?? '');
        if (typeof xScale !== 'function' || typeof yScale !== 'function') return false;
        return channels.every((channel) => {
            const encoding = spec.encodings[channel];
            const scale = channel.startsWith('x') ? xScale : yScale;
            return !!encoding && spec.data.values.every((row) => Number.isFinite(scale(row[encoding.field])));
        });
    };

    const resolveUpdate = (
        update: ChartUpdate,
        held = false,
    ): { update: ChartUpdate; result: ChartUpdateResult } => {
        const unresolvedTargets: UpdateTarget[] = [];
        const unsupportedOps: ChartUpdateOp['op'][] = [];
        let resolvedTargets = 0;
        const ops: ChartUpdateOp[] = [];
        const resolveTarget: OpTargetResolver = (target, { oneMark }) => resolveUpdateTarget(target, { oneMark, reread: held });
        const reportTarget = (given: UpdateTarget, resolved: UpdateTarget | null): void => {
            if (!resolved) unresolvedTargets.push(given);
            else resolvedTargets += 'select' in resolved ? 0 : resolved.elements.length;
        };
        for (const op of update.ops.map(canonicalUpdateOp)) {
            const walked = mapOpTargets(op, resolveTarget, reportTarget);
            if (walked !== op) {
                if (walked?.op === 'annotate-text' && walked.value && !('select' in walked.target) && lastPointTargets.has(walked.target)) {
                    ops.push({ ...walked, value: { ...walked.value, anchor: 'point' } });
                } else if (walked) ops.push(walked);
                continue;
            }
            if (op.op === 'annotate-region' && op.value !== null) {
                // A region is read off the chart's scales: it shades only where they name its stretch.
                const problem = markupOverlay.check(op.value);
                if (problem) unsupportedOps.push(op.op);
                else ops.push(op);
            } else if (op.op === 'annotate-reference' && op.value !== null) {
                // A reference line is read off the chart's scales, as a region is.
                const axis = op.value.y !== undefined ? 'y' : 'x';
                const problem = markupOverlay.checkReference(axis, op.value[axis]);
                if (problem) unsupportedOps.push(op.op);
                else ops.push(op);
            } else if (op.op === 'set-viewport') {
                const bound = (axis: 'x' | 'y') => {
                    const domain = op.value[axis];
                    return domain ? { [axis]: [axisValue(axis, domain[0]), axisValue(axis, domain[1])] as const } : {};
                };
                const supported = resolveSupportedOperation({ ...op, value: { ...op.value, ...bound('x'), ...bound('y') } }, plan);
                if (supported.unsupported) unsupportedOps.push(op.op);
                if (supported.op) ops.push(supported.op);
            } else if (op.op === 'set-order') {
                const supported = resolveSupportedOperation(op, plan);
                if (supported.unsupported) unsupportedOps.push(op.op);
                if (supported.op) ops.push(supported.op);
            } else if (op.op === 'set-overlay') {
                // A map's overlay is placed by longitude and latitude through its projection.
                if (op.value !== null && isGeoOverlay(op.value)) {
                    if (!overlayProjection || !geoOverlayProjects(op.value)) unsupportedOps.push(op.op);
                    else ops.push(op);
                    continue;
                }
                const overlay = { ...op, value: withTemporalOverlayRows(op.value) };
                if (!plan.overlayScales?.x || !plan.overlayScales?.y || !overlayProjects(overlay.value)) unsupportedOps.push(op.op);
                else ops.push(overlay);
            } else if (op.op === 'set-data') {
                if ((!plan.mutableDataSource && !plan.reshapeRows) || op.source !== 'main'
                    || (!plan.mutableDataSource && plan.reshapeRows?.(op.value.rows) === null)
                    || (!(held && plan.onRebuild) && plan.rebuildsFor?.(op.value.rows))) unsupportedOps.push(op.op);
                else ops.push(op);
            } else {
                ops.push(op);
            }
        }
        const hasUnsupported = unresolvedTargets.length > 0 || unsupportedOps.length > 0;
        return {
            update: { id: update.id, ops },
            result: {
                status: !hasUnsupported
                    ? 'applied'
                    : ops.length > 0 ? 'partially-applied' : 'unsupported',
                resolvedTargets,
                unresolvedTargets,
                unsupportedOps: [...new Set(unsupportedOps)],
            },
        };
    };

    let windowsCarried = false;
    /** The rows a chart built in this one's place was showing, which a held window was chosen on. */
    let carriedRows: readonly Record<string, unknown>[] | undefined;
    /**
     * Releases each held window the new rows no longer show: one outside what the axis spans
     * without it, and one on a value axis where the rows do not continue `before`. True where one was.
     */
    const releaseMissedViewports = (before: readonly Record<string, unknown>[] | undefined): boolean => {
        let continues: boolean | undefined;
        const rowsContinueBefore = (): boolean => continues ??= !before
            || rowsContinue(before, renderedDataRows, elementIdentity(), plan.fields);
        const kept = (op: Extract<ChartUpdateOp, { op: 'set-viewport' }>): boolean => {
            const roles = (['x', 'y'] as const)
                .filter((axis) => op.value[axis] && plan.navigationAxes?.[axis])
                .map((axis) => windowAxisRole(plan.navigationAxes![axis]!.type));
            const inside = !navigationController.misses?.(op);
            return keepsWindow(roles, { inside, continues: !inside || roles.every((role) => role === 'index') || rowsContinueBefore() });
        };
        let released = false;
        for (const [id, update] of [...retainedUpdates]) {
            const ops = update.ops.filter((op) => op.op !== 'set-viewport' || kept(op));
            if (ops.length === update.ops.length) continue;
            released = true;
            if (ops.length === 0) {
                retainedUpdates.delete(id);
                continue;
            }
            retainedUpdates.set(id, { ...update, ops });
        }
        return released;
    };
    // A retained region survives a pan or zoom; new rows or a new category order clear it.
    let shownLayout: { rows: unknown; order: string } | undefined;
    // Assigned once the surface is built, below; `renderUpdates` may run before then, so it cannot be a const.
    // eslint-disable-next-line prefer-const
    let onLayoutChange: (() => void) | undefined;
    let renderedHidden = '[[],[]]';
    const drawUpdates = async (): Promise<void> => {
        // A preview overlays the same interaction's retained state. It replaces
        // only operation identities that it supplies, so a transient drag ghost
        // does not discard the category order committed by an earlier drag.
        const shownUpdates = (): ChartUpdate[] => [
            ...[...retainedUpdates]
                .map(([id, update]) => mergeRetainedPreview(update, previewUpdates.get(id))!),
            ...[...previewUpdates]
                .filter(([id]) => !retainedUpdates.has(id))
                .map(([, update]) => update),
        ];
        let displayUpdates = shownUpdates();
        hiddenLegendDomains.clear();
        const activeHiddenLegendDomains = new Set<string>();
        const stylesByKey: Record<string, Pick<import('../../core/interaction-contracts').StyleSpec,
            'opacity' | 'fill' | 'stroke' | 'strokeWidth'>> = {};
        // A muted legend value's marks: its rows carry no legend element's render keys, so they are
        // found by value once every update is read.
        const mutedLegendValues = new Map<string, Set<string>>();
        let mutedLegendOpacity: number | undefined;
        const overlays = new Map<string, ChartOverlaySpec>();
        const axisStyles: { value: AxisTargetValue; style: import('../../core/interaction-contracts').StyleSpec }[] = [];
        let dataRows = initialDataRows;
        let hostRows: readonly Record<string, unknown>[] | undefined;
        let emptyEmphasisActive = false;
        // How far the marks outside an emphasis recede: the deepest level any active emphasis asks for.
        let recedeTo: number | undefined;
        let recedeRelative = true;
        const recede = (opacity: number, relative: boolean) => {
            if (recedeTo === undefined || opacity < recedeTo) { recedeTo = opacity; recedeRelative = relative; }
        };
        const freeformOverlays = new Map<string, import('../../core/interaction-contracts').FreeformOverlaySpec>();
        selectedElements.clear();
        emphasizedRenderKeys.clear();
        hiddenKeys.clear();
        const reorderAxes = plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []);
        for (const axis of reorderAxes) view.signal(axis.signal, null);
        for (const axis of Object.keys(plan.navigationAxes ?? {}) as ('x' | 'y')[]) {
            navigationController.apply({ op: 'set-viewport', axes: axis, value: {} }, { baseline: true });
        }
        for (const update of displayUpdates) {
            for (const op of update.ops) {
                if (op.op !== 'set-data') continue;
                hostRows = op.value.rows;
                dataRows = preparedRows(op.value.rows);
            }
        }
        // A windowed chart shows only the rows inside its category window, cut from whatever rows are current.
        if (plan.windowDataRows) dataRows = preparedRows(plan.windowDataRows(hostRows));
        const rowsChange = dataRows !== renderedDataRows && !sameRows(dataRows, renderedDataRows);
        if (rowsChange) {
            for (const pin of plan.legendDomains ?? []) {
                const domain = pin.signal ? legendDomainOf(pin, dataRows) : undefined;
                if (domain) view.signal(pin.signal!, domain);
            }
        }
        const rowsDrawn = rowsChange && (plan.mutableDataSource || plan.reshapeRows);
        const rowsLayout = rowsDrawn ? plan.layoutFor?.(hostRows) : undefined;
        if (rowsLayout) {
            for (const [name, value] of Object.entries(rowsLayout.signals)) view.signal(name, value);
            if (rowsLayout.width !== undefined) view.width(rowsLayout.width);
            if (rowsLayout.height !== undefined) view.height(rowsLayout.height);
            if (rowsLayout.padding !== undefined) view.padding(rowsLayout.padding as any);
            if (rowsLayout.width !== undefined || rowsLayout.height !== undefined || rowsLayout.padding !== undefined) view.resize();
        }
        if (plan.mutableDataSource && rowsChange) {
            view.change(
                plan.mutableDataSource,
                changeset().remove(() => true).insert([...dataRows]),
            );
            plan.sourceRecords = dataRows;
        } else if (plan.reshapeRows && rowsChange) {
            for (const [name, values] of Object.entries(plan.reshapeRows(hostRows) ?? {})) {
                view.change(name, changeset().remove(() => true).insert([...values]));
            }
        }
        const rowsBefore = rowsDrawn ? renderedDataRows : carriedRows;
        if (rowsDrawn) {
            renderedDataRows = dataRows;
            layoutMayMove = true;
            // Held targets name elements, not marks: they find their elements among the new rows.
            // Vega encodes some guide parts on enter only; the enter set lets them read the values set.
            await (rowsLayout?.enter ? (view as unknown as { runAsync(encode: string): Promise<unknown> }).runAsync('enter') : view.runAsync());
            drawnKeyCache = undefined;
            identityCache = undefined;
            refreshHeldTargets();
            displayUpdates = shownUpdates();
        }
        // A window held from other rows stays while it frames what these rows show.
        if (rowsDrawn || windowsCarried) {
            const windows = [...retainedUpdates.values()].some(hasViewportOp);
            if (windows && !rowsDrawn) await view.runAsync();
            windowsCarried = false;
            carriedRows = undefined;
            if (windows && releaseMissedViewports(rowsBefore)) displayUpdates = shownUpdates();
        }
        for (const update of displayUpdates) {
            for (const op of update.ops) {
                if (op.op === 'set-overlay') {
                    if (op.value === null) overlays.delete(op.name);
                    else overlays.set(op.name, op.value);
                    continue;
                }
                if (op.op === 'set-freeform-overlay') {
                    if (op.value === null) freeformOverlays.delete(op.name);
                    else freeformOverlays.set(op.name, op.value);
                    continue;
                }
                if (op.op === 'set-data') continue;
                if (op.op === 'set-style' && op.value.state === 'muted' && op.value.visible !== false) {
                    // A muted legend value fades its legend entry as a hidden one does; its marks take the style's opacity.
                    for (const target of op.targets) {
                        if ('select' in target || target.visual.kind !== 'legend') continue;
                        for (const element of target.elements) {
                            const legend = element.value as LegendTargetValue;
                            if (legend.domain?.kind !== 'value' || !legend.channel) continue;
                            activeHiddenLegendDomains.add(legendDomainIdentity(legend));
                            hiddenLegendDomains.set(`${legend.channel}:${String(legend.domain.value)}`, {
                                legend, opacity: op.value.mutedOpacity ?? 0.35, dimmed: true,
                            });
                            const field = legend.field ?? plan.legendFields?.[legend.channel];
                            if (field && op.value.opacity !== undefined) {
                                const values = mutedLegendValues.get(field) ?? new Set<string>();
                                values.add(String(legend.domain.value));
                                mutedLegendValues.set(field, values);
                                mutedLegendOpacity = Math.min(mutedLegendOpacity ?? 1, op.value.opacity);
                            }
                        }
                    }
                }
                if (op.op === 'set-style' && op.value.visible === false) {
                    for (const target of op.targets) {
                        if ('select' in target) continue;
                        for (const element of target.elements) {
                            for (const key of semanticElementRenderKeys(element)) {
                                hiddenKeys.add(key.endsWith(PATH_KEY_SUFFIX)
                                    ? key.slice(0, -PATH_KEY_SUFFIX.length)
                                    : key);
                            }
                            const legend = element.value as LegendTargetValue;
                            if (target.visual.kind === 'legend'
                                && legend.domain?.kind === 'value'
                                && legend.channel) {
                                activeHiddenLegendDomains.add(legendDomainIdentity(legend));
                            }
                            if (target.visual.kind === 'legend'
                                && legend.domain?.kind === 'value'
                                && legend.channel
                                && op.value.mutedOpacity !== undefined) {
                                const identity = `${legend.channel}:${String(legend.domain.value)}`;
                                hiddenLegendDomains.set(identity, { legend, opacity: op.value.mutedOpacity });
                            }
                        }
                    }
                }
                if (op.op === 'annotate-text' && op.value?.highlight === 'exclusive' && !('select' in op.target)) {
                    // An exclusive note recedes every other mark, as an exclusive emphasis does.
                    recede(EMPHASIS_OPACITY.exclusive, true);
                    for (const element of op.target.elements) {
                        for (const key of semanticElementRenderKeys(element)) {
                            selectedElements.set(key, element);
                            emphasizedRenderKeys.add(key);
                        }
                    }
                }
                if (op.op === 'set-style') {
                    const emphasis = op.value.state === 'emphasized' || op.value.state === 'focused';
                    if (emphasis) {
                        if (op.value.mutedOpacity !== undefined) recede(op.value.mutedOpacity, false);
                        else recede(EMPHASIS_OPACITY[op.value.emphasis ?? 'light'] ?? EMPHASIS_OPACITY.light, true);
                    }
                    // An emphasis whose elements are absent from the rows recedes the rest until they return.
                    if (emphasis && op.targets.every((target) => 'select' in target
                        || target.elements.every((element) => !semanticElementRenderKeys(element).some((key) => drawnKeys().has(key))))) {
                        emptyEmphasisActive = true;
                    }
                    for (const target of op.targets) {
                        if ('select' in target) continue;
                        // An axis element styles its label, and its marks below, through the
                        // render keys the axis resolver attached to it.
                        if (target.visual.kind === 'axis') {
                            for (const element of target.elements) {
                                axisStyles.push({
                                    value: element.value as AxisTargetValue,
                                    style: op.value,
                                });
                            }
                        }
                        for (const element of target.elements) {
                            for (const key of semanticElementRenderKeys(element)) {
                                if (op.value.state === 'emphasized' || op.value.state === 'focused') {
                                    selectedElements.set(key, element);
                                    emphasizedRenderKeys.add(key);
                                } else if (op.value.state === 'highlighted' && !selectedElements.has(key)) {
                                    selectedElements.set(key, element);
                                }
                                const style = Object.fromEntries(
                                    (['opacity', 'fill', 'stroke', 'strokeWidth'] as const)
                                        .filter((channel) => op.value[channel] !== undefined)
                                        .map((channel) => [channel, op.value[channel]]),
                                );
                                if (Object.keys(style).length === 0) continue;
                                // A path's first vertex resolves under the path key, but the
                                // rendered item keeps the plain row key, and Vega styles a
                                // whole line from that first item. Style both spellings.
                                const styleKeys = key.endsWith(PATH_KEY_SUFFIX)
                                    ? [key, key.slice(0, -PATH_KEY_SUFFIX.length)]
                                    : [key];
                                for (const styleKey of styleKeys) {
                                    stylesByKey[styleKey] = { ...stylesByKey[styleKey], ...style };
                                }
                            }
                        }
                    }
                } else if (op.op === 'set-viewport') {
                    navigationController.apply(op, transitionOptionsFor(update.id));
                } else if (op.op === 'set-order' && op.scope === 'category') {
                    const axis = reorderAxes.find((candidate) => candidate.field === op.field);
                    if (axis) view.signal(axis.signal, orderWithin(op.values, dataRows.map((row) => row[op.field])));
                }
            }
        }
        const clone = [...freeformOverlays.values()]
            .flatMap((overlay) => overlay.body)
            .find((component) => component.type === 'clone');
        const cloneTargets = clone?.targets.filter((target): target is SemanticTargetRef => !('select' in target)) ?? [];
        const markTarget = cloneTargets.find((target) => target.visual.kind !== 'axis');
        const axisTarget = cloneTargets.find((target) => target.visual.kind === 'axis');
        const axisValue = axisTarget?.elements[0]?.value as AxisTargetValue | undefined;
        const cloneTarget = markTarget ?? axisTarget;
        if (clone?.type === 'clone' && cloneTarget) {
            const translate = clone.transform?.translate ?? { x: 0, y: 0 };
            dragPreviewOverlay.render({
                source: cloneTarget,
                destination: cloneTarget,
                start: { x: 0, y: 0 },
                current: translate,
                axis: axisValue?.axis,
                field: axisValue?.field,
                includeControl: Boolean(axisTarget),
                ghostOpacity: clone.opacity,
                dimmerOpacity: 0,
                sourceDimmerOpacity: 0,
            });
        }
        else dragPreviewOverlay.clear();
        const keys = [...selectedKeys()];
        const layout = {
            rows: hostRows,
            order: JSON.stringify(displayUpdates.flatMap((update) => update.ops).filter((op) => op.op === 'set-order')),
        };
        const layoutChanged = shownLayout !== undefined
            && (shownLayout.rows !== layout.rows || shownLayout.order !== layout.order);
        shownLayout = layout;
        for (const identity of retainedLegendTargets.keys()) {
            if (!activeHiddenLegendDomains.has(identity)) retainedLegendTargets.delete(identity);
        }
        if (keys.length === 0) selectedLegend = null;
        // A navigation-only chart compiles without the selection stores.
        if (mutedLegendOpacity !== undefined) {
            for (const item of sceneItems(view)) {
                const datum = item.datum as Record<string, unknown> | undefined;
                const key = datum?.[INTERACTION_KEY];
                if (key === undefined || key === null) continue;
                const muted = [...mutedLegendValues].some(([field, values]) =>
                    datum![field] !== undefined && values.has(String(datum![field])));
                if (!muted) continue;
                const styleKey = String(key);
                stylesByKey[styleKey] = { ...stylesByKey[styleKey], opacity: mutedLegendOpacity };
            }
        }
        if (plan.semanticStores !== false) {
            view.signal(STYLE_SIGNAL, stylesByKey);
            view.signal(DIM_SIGNAL, recedeTo ?? plan.dimOpacity ?? DEFAULT_DIM_OPACITY);
            view.signal(DIM_RELATIVE_SIGNAL, recedeTo !== undefined && recedeRelative);
            view.change(
                INTERACTION_STORE,
                changeset().remove(() => true).insert(emptyEmphasisActive && keys.length === 0
                    ? [{}]
                    : keys.map((key) => ({ key }))),
            );
            view.change(
                HIDDEN_STORE,
                changeset().remove(() => true).insert([...hiddenKeys].map((key) => ({ key }))),
            );
            // Hidden items leave what is drawn: the drawn keys and identities are found again, and the room may move.
            const hidden = JSON.stringify([[...hiddenKeys].sort(), [...hiddenLegendDomains.keys()].sort()]);
            if (hidden !== renderedHidden) {
                renderedHidden = hidden;
                drawnKeyCache = undefined;
                identityCache = undefined;
                layoutMayMove = true;
            }
            view.change(
                LEGEND_HIDDEN_STORE,
                changeset().remove(() => true).insert([...hiddenLegendDomains]
                    .map(([identity, { opacity }]) => ({ identity, opacity }))),
            );
            view.change(
                LEGEND_SELECTION_STORE,
                changeset().remove(() => true).insert(selectedLegend ? [selectedLegend] : []),
            );
        }
        // An overlay installed by a click must become acquireable before a
        // following pointer-down, even while unrelated Vega work is pending.
        dataOverlay.render(overlays);
        await view.runAsync();
        if (layoutChanged) onLayoutChange?.();
        restoreAxisStyles();
        const renderer = rendererElement(container);
        const rendererSvg = renderer?.tagName.toLowerCase() === 'svg' ? renderer : null;
        if (rendererSvg) {
            for (const item of axisItems(view, plan.axisTargets)) {
                const identity = axisTargetIdentity(item, plan.axisTargets);
                if (!identity || identity.role !== 'axis-label') continue;
                const presentation = axisStyles.find(({ value }) =>
                    value.axis === identity.axis
                    && value.field === identity.field
                    && Object.is(value.value, identity.value));
                if (!presentation) continue;
                const rendered = [...rendererSvg.querySelectorAll<SVGGraphicsElement>('text')]
                    .find((candidate) => {
                        const datum = (candidate as any).__data__;
                        return datum?.mark === item.mark && datum?.datum === item.datum;
                    });
                if (!rendered) continue;
                const values: [string, string | number | undefined][] = [
                    ['opacity', presentation.style.opacity],
                    ['fill', presentation.style.fill],
                    ['stroke', presentation.style.stroke],
                    ['stroke-width', presentation.style.strokeWidth],
                ];
                const originals = new Map<string, string | null>();
                for (const [name, value] of values) {
                    if (value === undefined) continue;
                    originals.set(name, rendered.getAttribute(name));
                    rendered.setAttribute(name, String(value));
                }
                styledAxisElements.set(rendered, originals);
            }
        }
        dataOverlay.render(overlays);
        freeformOverlay.render(freeformOverlays);
        observeRenderer();
        renderPathFocus();
        renderLegendRange();
        reorderResetControls.layout();
        viewportResetControl.layout();
        const regions = new Map<string, RegionAnnotationSpec>();
        const enclosures = new Map<string, ResolvedEnclosure>();
        const references = new Map<string, ReferenceAnnotationSpec>();
        for (const update of displayUpdates) {
            for (const op of update.ops) {
                if (op.op === 'annotate-region') {
                    if (op.value === null) regions.delete(op.name);
                    else regions.set(op.name, op.value);
                } else if (op.op === 'annotate-reference') {
                    if (op.value === null) references.delete(op.name);
                    else references.set(op.name, op.value);
                } else if (op.op === 'annotate-enclosure') {
                    if (op.value === null) enclosures.delete(op.name);
                    else enclosures.set(op.name, op.value as ResolvedEnclosure);
                }
            }
        }
        markupOverlay.render(regions, enclosures, references);
        const annotations = effectiveAnnotationEntries(displayUpdates, noteIdentity())
            .filter((entry) => entry.value.text !== undefined && entry.value.candidates);
        const annotationKeys = new Set(annotations.map((entry) => entry.key));
        for (const [key, overlay] of annotationOverlays) {
            if (annotationKeys.has(key)) continue;
            overlay.destroy();
            annotationOverlays.delete(key);
        }
        for (const annotation of annotations) {
            let overlay = annotationOverlays.get(annotation.key);
            if (!overlay) {
                overlay = createAnnotationOverlay(annotationOverlayOptions);
                annotationOverlays.set(annotation.key, overlay);
            }
            overlay.render(annotation.element, {
                ...annotation.value,
                text: annotation.value.text!,
                candidates: annotation.value.candidates!,
            });
        }
    };
    // One draw at a time: a call during a draw waits for it, then draws the state as it is by then,
    // once for every call that waited.
    let drawing: Promise<void> | undefined;
    let redraw: Promise<void> | undefined;
    const renderUpdates = (): Promise<void> => {
        if (!drawing) {
            drawing = drawUpdates().finally(() => { drawing = undefined; });
            return drawing;
        }
        redraw ??= drawing.catch(() => undefined).then(() => {
            redraw = undefined;
            return renderUpdates();
        });
        return redraw;
    };

    const sceneMovable = hasSceneMotion(view);
    const heldHostUpdates = new Map<string, { key: string; presented: ChartUpdate; result: ChartUpdateResult }>();
    // Notes and overlays an update adds wait for the marks they point at to land, then fade in.
    const REVEAL_ATTRIBUTE = 'data-flint-reveal';
    const holdWaiting = (): void => {
        for (const element of container.querySelectorAll<HTMLElement | SVGElement>(`[${REVEAL_ATTRIBUTE}]`)) {
            element.style.transition = 'none';
            element.style.opacity = '0';
        }
    };
    /** A note an update removes fades out where it stood, as a note an update adds fades in. */
    const fadeOutNote = (note: HTMLElement): void => {
        const ghost = note.cloneNode(true) as HTMLElement;
        ghost.removeAttribute('data-flint-annotation');
        ghost.removeAttribute(REVEAL_ATTRIBUTE);
        ghost.setAttribute('aria-hidden', 'true');
        ghost.style.pointerEvents = 'none';
        container.append(ghost);
        if (typeof ghost.animate !== 'function') {
            ghost.remove();
            return;
        }
        ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: REVEAL_MS, easing: 'ease-in' }).finished
            .then(() => ghost.remove(), () => ghost.remove());
    };
    const revealWaiting = (): void => {
        for (const element of container.querySelectorAll<HTMLElement | SVGElement>(`[${REVEAL_ATTRIBUTE}]`)) {
            element.removeAttribute(REVEAL_ATTRIBUTE);
            element.style.transition = `opacity ${REVEAL_MS}ms ease-out`;
            element.style.opacity = '';
        }
    };
    let sceneMotion: Motion | undefined;
    /** Whether the chart still stands in the empty state it mounted in, its first paint not yet shown. */
    let revealPending = plan.reveal !== undefined;
    /** Ends the running motion where it was heading, once a change can no longer move from it. */
    let settleRunning: (() => void) | undefined;
    /** When the running motion ends, and how it eases, so a change that would jump during it is carried there instead. */
    let motionEnd: { at: number; easing?: ChartUpdateTransition['easing'] } | undefined;
    /** Rows or hidden items changed since the resting layout was last read, so the room around them may move. */
    let layoutMayMove = false;
    const axisExtents = plan.axisExtents ?? [];
    const tickAxes = plan.tickAxes ?? [];
    type TicksShown = ReturnType<typeof axisTicksShown>;
    /** The frame a resting layout draws: where its title stands, the room each axis and the plot take, and the ticks it shows. */
    interface FramePlace {
        readonly title?: { x: number; y: number; subtitle: number };
        readonly extents?: ReadonlyMap<string, number>;
        readonly room?: ViewRoom;
        readonly ticks?: TicksShown;
    }
    /** The frame of the last resting layout, which a change moves from. */
    let rest: FramePlace = {};
    /** The frame a running motion holds now and the one it heads to; a change during it starts from the first. */
    let held: FramePlace | undefined;
    let heading: FramePlace | undefined;
    const autosizeOf = (value: any): Record<string, any> => (typeof value === 'string' ? { type: value } : value ?? {});
    let restSizing: { autosize: any; padding: { left: number; top: number; right: number; bottom: number } } | undefined;
    const roomMovable = (): boolean => {
        const autosize = autosizeOf(restSizing?.autosize ?? view.autosize());
        return Boolean(plan.plotRoom) && (autosize.type ?? 'pad') === 'pad' && !autosize.resize && autosize.contains !== 'padding';
    };
    const readFrame = (): FramePlace => ({
        title: plan.titleMotion ? titlePosition(view) : undefined,
        extents: axisExtents.length > 0 ? axisExtentsAtRest(view, axisExtents) : undefined,
        room: roomMovable() ? viewRoom(view) : undefined,
        ticks: tickAxes.length > 0 ? axisTicksShown(view, tickAxes) : undefined,
    });
    const mixFrame = (from: FramePlace, to: FramePlace, move: number): FramePlace => {
        const mix = (a: number, b: number) => a + (b - a) * move;
        return {
            title: from.title && to.title
                ? { x: mix(from.title.x, to.title.x), y: mix(from.title.y, to.title.y), subtitle: mix(from.title.subtitle, to.title.subtitle) }
                : to.title,
            extents: from.extents && to.extents
                ? new Map([...from.extents].map(([key, value]) => [key, mix(value, to.extents!.get(key) ?? value)]))
                : undefined,
            room: from.room && to.room
                ? { left: mix(from.room.left, to.room.left), top: mix(from.room.top, to.room.top), right: mix(from.room.right, to.room.right), bottom: mix(from.room.bottom, to.room.bottom) }
                : undefined,
        };
    };
    /**
     * Holds the frame at a place while a motion runs; with nothing to hold, the title stands at the
     * resting layout's place and Vega lays out the axes' room and the room around the plot again.
     */
    const holdFrame = (frame: FramePlace | undefined): void => {
        held = frame;
        const title = frame?.title ?? rest.title;
        if (plan.titleMotion && title) {
            view.signal(TITLE_ORIENT_SIGNAL, 'none').signal(TITLE_X_SIGNAL, title.x).signal(TITLE_Y_SIGNAL, title.y).signal(SUBTITLE_DY_SIGNAL, title.subtitle);
        }
        for (const entry of axisExtents) {
            const extent = frame?.extents?.get(entry.key);
            view.signal(entry.min, extent ?? entry.restMin).signal(entry.max, extent ?? entry.restMax);
        }
        const room = frame?.room;
        if (room) {
            restSizing ??= { autosize: view.autosize(), padding: view.padding() };
            const pad = restSizing.padding;
            view.autosize({ ...autosizeOf(restSizing.autosize), type: 'none' }).padding({
                left: pad.left + room.left,
                top: pad.top + room.top,
                right: pad.right + room.right,
                bottom: pad.bottom + room.bottom,
            });
        } else {
            if (restSizing) view.autosize(restSizing.autosize).padding(restSizing.padding);
            restSizing = undefined;
            view.resize();
        }
    };
    /** The ticks a motion carries across, both sides of it, while one does. */
    let ticksSides: [TicksShown, TicksShown] | undefined;
    const holdTicks = (from?: TicksShown, to?: TicksShown): void => {
        ticksSides = from && to ? [from, to] : undefined;
        for (const scale of tickAxes) {
            const before = from?.get(scale);
            const after = to?.get(scale);
            if (!before || !after) {
                view.signal(axisTicksSignal(scale), null);
                continue;
            }
            const values = new Map([...before.values, ...after.values]);
            view.signal(axisTicksSignal(scale), {
                values: [...values.values()].sort((a, b) => +(a as number) - +(b as number)),
                from: Object.fromEntries([...before.values.keys()].map((key) => [key, true])),
                to: Object.fromEntries([...after.values.keys()].map((key) => [key, true])),
                fromText: before.text,
                toText: after.text,
            } satisfies HeldTicks);
        }
    };
    let outlineGeneration = 0;
    /**
     * Settles the resting layout drawn now: Vega lays out the title and the room around the plot
     * once, the frame is read, and the title stands at that place until the next committed layout.
     * A preview never moves the frame.
     */
    const settleLayout = async (): Promise<void> => {
        if (sceneMotion) return;
        holdFrame(undefined);
        if (plan.titleMotion) view.signal(TITLE_ORIENT_SIGNAL, 'top').signal(SUBTITLE_DY_SIGNAL, 0);
        await view.runAsync();
        rest = readFrame();
        layoutMayMove = false;
        // The title now stands by place where Vega drew it, so the next run draws it unmoved.
        holdFrame(undefined);
    };
    /** Ends the running motion at the frame it was heading to. */
    const endMotion = (): void => {
        const running = sceneMotion;
        const settle = settleRunning;
        sceneMotion = undefined;
        settleRunning = undefined;
        motionEnd = undefined;
        running?.cancel();
        settle?.();
    };
    /** The order a first paint's items start in: the author's field in its own order, else the field the data orders them by. */
    const revealOrder = (by: string | undefined): ItemOrder | undefined => {
        const field = by ?? plan.orderField;
        if (!field) return undefined;
        const values = allHits().filter((hit) => hit.source === 'mark').map((hit) => hit.datum[field])
            .filter((value) => value !== undefined && value !== null);
        return planOrder(field, valueOrder(values), by !== undefined);
    };
    /** Arriving items fade in and start together again, as in any change that is not a first paint. */
    const restArrivals = (): void => {
        view.signal(SCENE_EFFECT_SIGNAL, 'fade').signal(SCENE_ORDER_SIGNAL, null).signal(SCENE_REVEAL_SIGNAL, null);
    };
    /**
     * Renders a committed change. Over a positive duration, what is drawn now moves to what the
     * change draws: the scene is captured, the change renders at progress 0, then the progress
     * runs to 1. A change during a motion starts from the frame on screen, and one that would jump
     * is carried to where the motion was heading over the time it had left. `first` is the first
     * paint of a chart that mounted in its empty state: the change from a scene that holds nothing,
     * whose items are built. Resolves with the render; `settled` resolves when the motion ends.
     */
    const startTransition = async (
        duration: number,
        easing?: ChartUpdateTransition['easing'],
        committed = true,
        first = false,
    ): Promise<{ settled: Promise<void> }> => {
        if (first && !revealPending) return { settled: sceneMotion?.done ?? Promise.resolve() };
        const carried = committed && duration <= 0 && Boolean(sceneMotion && motionEnd);
        if (carried) {
            duration = Math.max(0, motionEnd!.at - performance.now());
            easing ??= motionEnd!.easing;
        }
        if (!sceneMovable || duration <= 0 || drawnItemCount(view, identities().drawn) > MAX_MOVING_ITEMS) {
            if (first) {
                revealPending = false;
                view.signal(SCENE_FROM_SIGNAL, null).signal(SCENE_ENTER_SIGNAL, 1);
                restArrivals();
            }
            if (committed) endMotion();
            await renderUpdates();
            if (committed) await settleLayout();
            if (!sceneMotion) revealWaiting();
            return { settled: sceneMotion?.done ?? Promise.resolve() };
        }
        if (first) await settleLayout();
        // The old frame and the new one are keyed alike, by the identity the old rows were drawn with.
        const identity = identities().drawn;
        const from = first ? EMPTY_SNAPSHOT : captureScene(view, identity);
        const ghosts: SceneGhosts = first ? { items: new Map(), paths: [] } : captureGhosts(view, identity);
        const order = first ? revealOrder(plan.reveal?.by) : undefined;
        // Lines and areas are revealed along their axis, unless the author's groups arrive in turn.
        const revealed = first && !order?.groups;
        const scales = plan.movingScales ?? [];
        const domainsBefore = scales.map((scale) => [...(view.scale(scale.name)?.domain() ?? [])]);
        const sizes = plan.movingSizes ?? [];
        const sizesBefore = sizes.map((size) => Number(view.signal(size.dimension)));
        // On a first paint every note and overlay is new, so each waits for the marks to land.
        const overlaysBefore = new Set(first ? [] : [...container.querySelectorAll('[data-flint-overlay]')]
            .map((element) => element.getAttribute('data-flint-overlay')));
        const notesBefore = new Set<Element>(first ? [] : container.querySelectorAll('[data-flint-annotation]'));
        const focusFrom = focusedIdentities();
        focusFade = { from: focusFrom, identityOf: focusIdentityOf, progress: 0 };
        // The motion this one interrupts hands over the frame it holds and where it was heading.
        const interrupted = sceneMotion;
        const restNow = held ? undefined : readFrame();
        const frameFrom = held ?? restNow!;
        const headingBefore = interrupted ? heading : undefined;
        const ticksBefore = ticksSides ? ticksSides[Number(view.signal(SCENE_T_SIGNAL)) < 0.5 ? 0 : 1] : rest.ticks;
        sceneMotion = undefined;
        settleRunning = undefined;
        interrupted?.cancel();
        revealPending = false;
        view.signal(SCENE_EFFECT_SIGNAL, first ? 'build' : 'fade').signal(SCENE_ORDER_SIGNAL, order ?? null).signal(SCENE_REVEAL_SIGNAL, revealed ? 0 : null);
        resetSceneMoves(view);
        for (const scale of scales) view.signal(scale.signal, null);
        for (const size of sizes) view.signal(size.signal, null);
        view.signal(SCENE_FROM_SIGNAL, from);
        view.signal(SCENE_T_SIGNAL, 0);
        view.signal(SCENE_ENTER_SIGNAL, 0);
        view.signal(SCENE_EXIT_SIGNAL, 0);
        await renderUpdates();
        for (const note of notesBefore) if (!note.isConnected) fadeOutNote(note as HTMLElement);
        const focusNow = focusedIdentities();
        if (focusNow.size === focusFrom.size && [...focusNow].every((key) => focusFrom.has(key))) focusFade = undefined;
        outlineGeneration += 1;
        const outlinesStay = placeOutlineStarts(view, from, identity);
        view.signal(SCENE_OUTLINE_SIGNAL, outlinesStay ? outlineGeneration : null);
        const moving = scales.flatMap((scale, index) => {
            const before = domainsBefore[index]!;
            const after = [...(view.scale(scale.name)?.domain() ?? [])];
            const same = before.length === after.length && before.every((value, at) => +value === +after[at]);
            return same || before.length < 2 || before.length !== after.length ? [] : [{ scale, path: domainPath(scale.type, before, after) }];
        });
        const resizing = sizes.flatMap((size, index) => {
            const before = sizesBefore[index]!;
            const after = Number(view.signal(size.dimension));
            return Number.isFinite(before) && Number.isFinite(after) && Math.abs(after - before) > 0.5 ? [{ size, before, after }] : [];
        });
        // The frame moves only by the difference between the two resting layouts. When the rows, the
        // hidden items, a scale or a size changed, the next one is read by drawing the change's last
        // frame, before the leaving rows' copies are added; otherwise the frame keeps its heading.
        const next = layoutMayMove || moving.length > 0 || resizing.length > 0 ? await (async () => {
            view.signal(SCENE_T_SIGNAL, 1).signal(SCENE_ENTER_SIGNAL, 1).signal(SCENE_EXIT_SIGNAL, 1);
            holdTicks();
            holdFrame(undefined);
            if (plan.titleMotion) view.signal(TITLE_ORIENT_SIGNAL, 'top').signal(SUBTITLE_DY_SIGNAL, 0);
            if (revealed) view.signal(SCENE_REVEAL_SIGNAL, null);
            await view.runAsync();
            const frame = readFrame();
            view.signal(SCENE_T_SIGNAL, 0).signal(SCENE_ENTER_SIGNAL, 0).signal(SCENE_EXIT_SIGNAL, 0);
            if (revealed) view.signal(SCENE_REVEAL_SIGNAL, 0);
            return frame;
        })() : undefined;
        layoutMayMove = false;
        const target: FramePlace = next ?? headingBefore ?? restNow ?? rest;
        heading = target;
        const ticksAfter = next?.ticks ?? headingBefore?.ticks;
        const ghostsAfter = captureGhosts(view, identity);
        const leaving = setSceneExits(view, ghosts, ghostsAfter) > 0;
        const drawnBefore = new Set(ghosts.paths.flatMap((path) => path.keys.map((key) => `${path.name}\u0000${key}`)));
        const arriving = [...ghostsAfter.items.keys()].some((id) => !ghosts.items.has(id))
            || ghostsAfter.paths.some((path) => !path.keys.some((key) => drawnBefore.has(`${path.name}\u0000${key}`)));
        holdFrame(mixFrame(frameFrom, target, 0));
        holdTicks(ticksBefore, ticksAfter);
        for (const { scale, path } of moving) view.signal(scale.signal, path(0));
        view.signal(SCENE_CLIP_SIGNAL, moving.length > 0 || leaving || arriving);
        const drawnSize = ({ before, after }: typeof resizing[number], move: number): number => (before + (after - before) * move) / after;
        for (const entry of resizing) view.signal(entry.size.signal, drawnSize(entry, 0));
        if (!arriving) view.signal(SCENE_ENTER_SIGNAL, 1);
        await view.runAsync();
        for (const element of container.querySelectorAll<HTMLElement | SVGElement>('[data-flint-overlay], [data-flint-annotation]')) {
            const added = element.hasAttribute('data-flint-annotation')
                ? !notesBefore.has(element)
                : !overlaysBefore.has(element.getAttribute('data-flint-overlay'));
            if (added) element.setAttribute(REVEAL_ATTRIBUTE, '');
        }
        holdWaiting();
        // The move stage has time only when something that stays is drawn differently, or a scale or a size moves.
        const stages = planStages(
            duration,
            { leaving, moving: sceneMoves(view) || moving.length > 0 || resizing.length > 0, arriving, building: first },
            easing,
            carried,
        );
        let settled = false;
        /** Lays the change's resting layout: the frame at its new rest, every held scale, size and copy released. */
        const settle = (): void => {
            if (settled) return;
            settled = true;
            rest = { ...target, ticks: ticksAfter ?? rest.ticks };
            heading = undefined;
            holdTicks();
            holdFrame(undefined);
            for (const { scale } of moving) view.signal(scale.signal, null);
            for (const { size } of resizing) view.signal(size.signal, null);
            setSceneExits(view, null);
            view.signal(SCENE_FROM_SIGNAL, null);
            view.signal(SCENE_OUTLINE_SIGNAL, null);
            view.signal(SCENE_CLIP_SIGNAL, false);
            view.signal(SCENE_T_SIGNAL, 1);
            view.signal(SCENE_ENTER_SIGNAL, 1);
            view.signal(SCENE_EXIT_SIGNAL, 1);
            restArrivals();
            focusFade = undefined;
        };
        const motion = runMotion(stages.duration, async (t) => {
            if (t >= 1) settle();
            else {
                const { leave, move, arrive } = stages.at(t);
                view.signal(SCENE_EXIT_SIGNAL, leave);
                view.signal(SCENE_T_SIGNAL, move);
                view.signal(SCENE_ENTER_SIGNAL, arrive);
                if (revealed) view.signal(SCENE_REVEAL_SIGNAL, arrive);
                for (const { scale, path } of moving) view.signal(scale.signal, path(move));
                holdFrame(mixFrame(frameFrom, target, move));
                for (const entry of resizing) view.signal(entry.size.signal, drawnSize(entry, move));
                if (focusFade) focusFade = { ...focusFade, progress: move };
            }
            await view.runAsync();
            if (t >= 1 && sceneMotion === motion) rest = { ...readFrame(), ticks: rest.ticks };
            renderPathFocus();
            syncOverlays();
            holdWaiting();
        }, (t) => t);
        sceneMotion = motion;
        settleRunning = settle;
        motionEnd = { at: performance.now() + stages.duration, easing };
        // However the motion ends (run out, or a frame that throws), the chart comes to rest; a
        // motion a newer one interrupted hands its frame over instead.
        const ended = (): void => {
            if (sceneMotion !== motion) return;
            sceneMotion = undefined;
            settleRunning = undefined;
            motionEnd = undefined;
            revealWaiting();
            if (!settled) {
                settle();
                void view.runAsync();
            }
            renderPathFocus();
        };
        void motion.done.then(ended, ended);
        return { settled: motion.done };
    };
    // Changes that start together take turns: each waits until the one before has drawn its first
    // frame, then starts from that frame and cancels it, so the chart moves once to where both lead.
    let transitionTurn: Promise<unknown> = Promise.resolve();
    const renderTransition = (duration: number, easing?: ChartUpdateTransition['easing'], committed = true, first = false): Promise<{ settled: Promise<void> }> => {
        const turn = transitionTurn.then(() => startTransition(duration, easing, committed, first));
        transitionTurn = turn.catch(() => undefined);
        return turn;
    };
    /**
     * Shows the first paint of a chart that mounted in its empty state, as the change from a scene
     * that holds nothing. A chart too dense to move, or one with motion off, shows at once.
     */
    const reveal = async (): Promise<void> => {
        if (!revealPending) return;
        const transition = commitTransition();
        const { settled } = await renderTransition(transition?.duration ?? 0, transition?.easing, true, true);
        await settled.catch(() => undefined);
    };
    /** The duration of a change that moves marks; a viewport alone moves its domain instead. An empty layer clears what it held. */
    const sceneDuration = (update: ChartUpdate, transition: ResolvedTransition | undefined): number =>
        transition && (update.ops.length === 0 || update.ops.some((op) => op.op !== 'set-viewport')) ? transition.duration : 0;

    // A host may ask for one update's viewport to animate. Only that update's
    // op gets the motion; the render still re-applies every retained viewport.
    let pendingTransition: { id: string; duration: number } | undefined;
    const transitionOptionsFor = (id: string): NavigationApplyOptions | undefined =>
        pendingTransition && pendingTransition.id === id
            ? { transition: { duration: pendingTransition.duration, onFrame: emitTransitionFrame } }
            : undefined;

    const storeUpdate = async (
        update: ChartUpdate,
        destination: Map<string, ChartUpdate>,
        legendSelection: LegendHitIdentity | null = null,
        options?: Omit<ChartUpdateApplyOptions, 'transition'> & { transition?: ResolvedTransition },
        waitForTransition = true,
    ): Promise<ChartUpdateResult> => {
        const resolved = resolveUpdate(update, destination === retainedUpdates);
        // Nothing in it the chart can take: it holds what it drew, and there is nothing to move.
        if (resolved.result.status === 'unsupported' && resolved.result.unsupportedOps.length > 0) return resolved.result;
        // A viewport-only update presents nothing that needs the scene's
        // available elements; skipping that scan keeps navigation frames cheap
        // on dense charts (a county map has thousands of shapes).
        const needsAvailable = update.ops.some((op) => op.op !== 'set-viewport');
        const presented = presentUpdate(resolved.update, context(needsAvailable));
        // A chart shows one viewport. A host's set-viewport (a reset button, a
        // report's framing) must not keep overriding the gestures that follow
        // it, and a gesture's retained viewport must yield to a later host
        // update, so the newest viewport retires every other retained one.
        if (hasViewportOp(update)) supersedeRetainedViewports(retainedUpdates, update.id);
        destination.set(update.id, presented);
        (destination === retainedUpdates ? givenRetained : givenPreviewed).set(update.id, update);
        if (legendSelection) selectedLegend = legendSelection;
        pendingTransition = options?.transition && options.transition.duration > 0
            ? { id: update.id, duration: options.transition.duration }
            : undefined;
        const pendingTransitionUsed = pendingTransition !== undefined;
        let rendered: { settled: Promise<void> };
        try {
            const committed = destination === retainedUpdates;
            rendered = await renderTransition(committed ? sceneDuration(update, options?.transition) : 0, options?.transition?.easing, committed);
        } finally {
            pendingTransition = undefined;
        }
        // A host's update settles with its last frame, so it can chain on it;
        // a gesture's motion runs on, so the next gesture is not held behind it.
        if (waitForTransition) {
            if (pendingTransitionUsed) await navigationController.settled?.();
            await rendered.settled;
        }
        return resolved.result;
    };

    /** The axes of the viewport an interaction holds, or undefined when it holds none. */
    const heldViewportAxes = (id: string): 'x' | 'y' | 'xy' | undefined => {
        for (const layer of [retainedUpdates, previewUpdates]) {
            const op = layer.get(id)?.ops.find((candidate) => candidate.op === 'set-viewport');
            if (op?.op === 'set-viewport') return op.axes;
        }
        return undefined;
    };
    // A held viewport flies home the way a navigate reset does: the home
    // update moves, then leaves, so nothing stays retained once it lands.
    const flyViewportHome = (interaction: CanvasInteractionDef): boolean => {
        const transition = commitTransition(interaction.transition);
        const axes = heldViewportAxes(interaction.id);
        if (!transition || axes === undefined) return false;
        previewUpdates.delete(interaction.id);
        const home: ChartUpdate = { id: interaction.id, ops: [{ op: 'set-viewport', axes, value: {} }] };
        void storeUpdate(home, retainedUpdates, null, { transition }).then(async () => {
            const landed = retainedUpdates.get(interaction.id);
            if (!landed?.ops.every((op) => op.op === 'set-viewport' && Object.keys(op.value).length === 0)) return;
            retainedUpdates.delete(interaction.id);
            await renderUpdates();
            notifyChange({ phase: 'commit', source: 'reader', interactionId: interaction.id, geometry: { domain: currentViewport() } });
        });
        return true;
    };

    const applyInteractionUpdate = async (
        interaction: CanvasInteractionDef,
        phase: import('../../interactive/interactions').InteractionPhase,
        update: ChartUpdate | null,
        legendSelection: LegendHitIdentity | null = null,
        options?: { transition?: ResolvedTransition },
    ): Promise<void> => {
        if (phase === 'cancel') {
            if (previewUpdates.delete(interaction.id)) await renderUpdates();
            return;
        }
        if (update) {
            const preview = phase === 'start' || phase === 'preview';
            if (!preview) previewUpdates.delete(interaction.id);
            if (!preview && interaction.retainedStateGroup) {
                for (const sibling of evictRetainedStateSiblings(
                    interaction, canvasInteractions, retainedUpdates, previewUpdates,
                )) {
                    if (affordsTarget(sibling, 'legend-item')) selectedLegend = null;
                }
            }
            await storeUpdate(update, preview ? previewUpdates : retainedUpdates, legendSelection, options, false);
            return;
        }
        if (phase === 'commit') {
            const pending = previewUpdates.get(interaction.id);
            if (pending) {
                retainedUpdates.set(interaction.id, pending);
                const given = givenPreviewed.get(interaction.id);
                if (given) givenRetained.set(interaction.id, given);
                previewUpdates.delete(interaction.id);
                await renderUpdates();
            }
        }
    };
    const emitCanvasInteractionEvent = (
        interaction: CanvasInteractionDef,
        event: CanvasInteractionEvent,
        transactionId?: string,
    ): void => {
        const root = container.closest<HTMLElement>('[data-flint-chart-id]');
        const detail: FlintInteractionEventDetail = {
            chartId: root?.dataset.flintChartId ?? '',
            interactionId: interaction.id,
            timestamp: Date.now(),
            transactionId,
            event,
        };
        container.dispatchEvent(new CustomEvent<FlintInteractionEventDetail>('flint-interaction', {
            detail,
            bubbles: true,
            composed: true,
        }));
    };
    const emitInteractionEvent = (
        interaction: CanvasInteractionDef,
        event: SemanticInteractionEvent | NavigationInteractionEvent,
        transactionId?: string,
    ): void => emitCanvasInteractionEvent(
        interaction,
        toCanvasInteractionEvent(event, interaction.eventSource),
        transactionId,
    );
    // A region can be read as data domains, which is what viewport updates need.
    const domainForGeometry = (plot: CanvasInteractionEvent['geometry']['plot']) =>
        domainForPlotGeometry(
            plot,
            plan.navigationAxes,
            (name) => navigationController.scale?.(name) ?? view.scale(name),
            plan.overlayScales,
        );
    /**
     * The viewport a change resulted in: the visible data domain of the plot
     * rectangle, and on a multi-level map the level and the focus region.
     */
    const currentViewport = (): DomainGeometry | undefined => {
        // A chart that cannot navigate always shows its whole domain, so it has no viewport to report.
        if (!plan.geoNavigation && Object.keys(plan.navigationAxes ?? {}).length === 0) return undefined;
        const space = coordinateSpace();
        const domain = domainForGeometry({
            kind: 'rect',
            rect: { x: 0, y: 0, width: space.plotWidth, height: space.plotHeight },
            axis: 'xy',
        });
        const level = navigationController.level?.();
        const focus = navigationController.focus?.();
        return domain || level !== undefined
            ? { ...domain, ...(level !== undefined ? { level } : {}), ...(focus ? { focus } : {}) }
            : undefined;
    };
    const withViewportState = (base: CanvasInteractionEvent): CanvasInteractionEvent => {
        const domain = currentViewport();
        return domain ? { ...base, geometry: { ...base.geometry, domain } } : base;
    };
    /** A frame of a host-requested viewport tween reports like a zoom or reset gesture. */
    // While a tween moves the scene as drawn, what is drawn over the chart stands where the scene was:
    // it is hidden, and shown again once the last frame has placed it.
    let hiddenOverlays: Map<HTMLElement | SVGElement, string> | undefined;
    const hideOverlays = (): void => {
        hiddenOverlays ??= new Map();
        const renderer = rendererElement(container);
        for (const child of Array.from(container.children) as (HTMLElement | SVGElement)[]) {
            if (hiddenOverlays.has(child) || (renderer && (child === renderer || child.contains(renderer)))) continue;
            hiddenOverlays.set(child, child.style.visibility);
            child.style.visibility = 'hidden';
        }
    };
    const showOverlays = (): void => {
        if (!hiddenOverlays) return;
        for (const [element, visibility] of hiddenOverlays) element.style.visibility = visibility;
        hiddenOverlays = undefined;
    };
    const emitTransitionFrame = (phase: 'preview' | 'commit', operation: 'zoom' | 'reset', moved?: 'moved'): void => {
        if (moved) {
            // The scene was moved, not drawn: no overlay or reading follows it until the commit.
            hideOverlays();
            return;
        }
        // A tween moves the scales without a render pass, so overlays re-project on each frame.
        if (phase === 'commit') {
            syncOverlays();
            showOverlays();
        } else projectOverlays();
        if (!navigationInteraction) return;
        const base = toCanvasInteractionEvent(
            { type: 'navigation', phase, operation, axes: 'xy' },
            navigationInteraction.eventSource,
        );
        const frame = withViewportState(base);
        emitCanvasInteractionEvent(navigationInteraction, frame);
        notifyChange({ phase, source: 'reader', interactionId: navigationInteraction.id, action: frame.action, geometry: frame.geometry });
    };
    const dispatch = async (
        interaction: CanvasInteractionDef,
        event: SemanticInteractionEvent,
        legendSelection: LegendHitIdentity | null = null,
        actionOverride?: CanvasInteractionEvent['action'],
        applyHandler = true,
    ): Promise<void> => {
        const base = toCanvasInteractionEvent(event, interaction.eventSource);
        const domain = domainForGeometry(base.geometry.plot);
        const withDomain = domain
            ? { ...base, geometry: { ...base.geometry, domain } }
            : base;
        const canvasEvent = actionOverride ? { ...withDomain, action: actionOverride } : withDomain;
        emitCanvasInteractionEvent(interaction, canvasEvent);
        const request = applyHandler && interaction.handle
            ? interaction.handle(canvasEvent, context(!interaction.eventSource.viewport, interaction))
            : null;
        const transition = event.phase === 'commit' && request
            ? commitTransition(interaction.transition)
            : undefined;
        await applyInteractionUpdate(interaction, event.phase, request, legendSelection, transition ? { transition } : undefined);
        notifyChange({
            phase: changePhase(event.phase),
            source: 'reader',
            interactionId: interaction.id,
            action: canvasEvent.action,
            target: canvasEvent.target,
            geometry: canvasEvent.geometry,
        });
    };
    let navigationDispatch = Promise.resolve();
    // Navigation frames queue behind the render they trigger. While one is in
    // flight, later frames of the same kind merge (pan deltas add, zoom factors
    // multiply) so a burst of wheel ticks or pointer moves never builds a backlog.
    const navigationQueue: NavigationInteractionEvent[] = [];
    let navigationDraining = false;
    const mergeNavigationEvents = (
        previous: NavigationInteractionEvent,
        next: NavigationInteractionEvent,
    ): NavigationInteractionEvent | null => {
        if (previous.phase !== next.phase || previous.operation !== next.operation
            || previous.axes !== next.axes) return null;
        if (next.operation === 'pan' && previous.delta && next.delta) {
            return { ...next, delta: { x: previous.delta.x + next.delta.x, y: previous.delta.y + next.delta.y } };
        }
        if (next.operation === 'zoom' && previous.factor && next.factor && previous.anchor && next.anchor) {
            return { ...next, factor: previous.factor * next.factor };
        }
        return null;
    };
    const dispatchNavigation = (
        interaction: CanvasInteractionDef,
        event: NavigationInteractionEvent,
    ): Promise<void> => {
        const run = async (event: NavigationInteractionEvent): Promise<void> => {
            const base = toCanvasInteractionEvent(event, interaction.eventSource);
            const request = interaction.handle?.(base, context(false)) ?? null;
            // A reset may move home; its frames then report themselves.
            const transition = event.operation === 'reset' && event.phase === 'commit' && request
                ? commitTransition(interaction.transition)
                : undefined;
            await applyInteractionUpdate(interaction, event.phase, request, null, transition ? { transition } : undefined);
            if (transition) return;
            // The event reports the viewport that resulted from the gesture.
            const moved = withViewportState(base);
            emitCanvasInteractionEvent(interaction, moved);
            notifyChange({
                phase: changePhase(event.phase),
                source: 'reader',
                interactionId: interaction.id,
                action: moved.action,
                geometry: moved.geometry,
            });
        };
        const drain = async (): Promise<void> => {
            if (navigationDraining) return;
            navigationDraining = true;
            try {
                while (navigationQueue.length > 0) {
                    const next = navigationQueue.shift()!;
                    try {
                        await run(next);
                    } catch {
                        // A failed frame must not stall the frames behind it.
                    }
                }
            } finally {
                navigationDraining = false;
            }
        };
        const last = navigationQueue[navigationQueue.length - 1];
        const merged = last ? mergeNavigationEvents(last, event) : null;
        if (merged) navigationQueue[navigationQueue.length - 1] = merged;
        else navigationQueue.push(event);
        navigationDispatch = navigationDraining ? navigationDispatch : drain();
        return navigationDispatch;
    };
    const resolveTarget = (
        gesture: 'click' | 'hover' | 'rectangle' | 'angular',
        role: string,
        hits: readonly RenderHit[],
        legend?: LegendTargetValue,
    ): SemanticTarget | null => {
        if (!resolve) return null;
        const availableHits = allHits();
        return withSourceProvenance(resolve(
            { gesture, role, hits, legend },
            resolveContext(availableHits),
        ));
    };
    const resolveAxisTarget = (item: any): SemanticTarget | null => {
        const identity = axisTargetIdentity(item, plan.axisTargets);
        if (!identity) return null;
        const hits = allHits().filter((hit) => Object.is(hit.datum[identity.field], identity.value));
        if (hits.length === 0) return null;
        const represented = resolveTarget('click', 'axis-tick', hits);
        const records = [...new Set(represented?.elements.flatMap((element) => element.records ?? []) ?? [])];
        const keys = [...new Set(represented?.elements.flatMap(semanticElementRenderKeys) ?? [])];
        return {
            visual: { kind: 'axis', role: identity.role },
            elements: [associateSemanticElementRenderKeys({
                value: { axis: identity.axis, field: identity.field, value: identity.value },
                ...(records.length > 0 ? { records } : {}),
            }, keys)],
        };
    };
    let hoveredKeys = '\u0001\u0000';
    let hoverActive = false;
    let lastHoverTarget: SemanticTarget | null = null;
    let lastHoverPoint: import('../../interactive/interactions').PlotPoint | null = null;
    // What the hover last showed, and the target that showed it: a pointer still on one of those
    // marks keeps it, so crossing another series's mark drawn over it does not flip the hover.
    let shownKeys = new Set<string>();
    let shownTarget: SemanticTarget | null = null;
    let hoverClearTimer: ReturnType<typeof setTimeout> | undefined;
    const setHover = async (
        keys: readonly string[],
        legend: LegendHitIdentity | null = null,
        axis: { scale: string; value: unknown } | null = null,
    ): Promise<void> => {
        const tracked = [...inspectSeriesPresentation.values()].flatMap((seriesKeys) => [...seriesKeys]);
        const next = [...new Set([...tracked, ...keys])].sort();
        const signature = `${next.join('\u0000')}\u0001${legend?.channel ?? ''}\u0000${String(legend?.value ?? '')}`
            + `\u0001${axis?.scale ?? ''}\u0000${String(axis?.value ?? '')}`;
        if (signature === hoveredKeys) return;
        hoveredKeys = signature;
        hoveredPathKeys = new Set(next.filter((key) => key.endsWith(PATH_KEY_SUFFIX)));
        hoveredMarkKeys = new Set(next.filter((key) => !key.endsWith(PATH_KEY_SUFFIX)));
        hoveredLegend = legend;
        const renderedItems = hoveredPathKeys.size > 0 ? sceneItems(view) : [];
        const presentationKeys = [...new Set(next.map(
            (key) => pathHoverPresentationKey(renderedItems, key),
        ))];
        view.change(
            HOVER_STORE,
            changeset().remove(() => true).insert(presentationKeys.map((key) => ({ key }))),
        );
        view.change(
            LEGEND_HOVER_STORE,
            changeset().remove(() => true).insert(legend ? [legend] : []),
        );
        view.change(
            AXIS_HOVER_STORE,
            changeset().remove(() => true).insert(axis ? [axis] : []),
        );
        await view.runAsync();
        renderPathFocus();
        renderLegendRange();
    };
    const setTrackedInspectSeries = (
        interaction: CanvasInteractionDef,
        series: unknown,
        items = sceneItems(view),
    ): void => {
        const seriesBy = interaction.eventSource.inspectIndex?.seriesBy;
        if (!seriesBy) return;
        inspectSeriesLocks.set(interaction.id, series);
        inspectSeriesPresentation.set(
            interaction.id,
            new Set(inspectSeriesPresentationKeys(items, seriesBy, series)),
        );
    };
    for (const interaction of inspectInteractions) {
        const policy = interaction.eventSource.inspectIndex;
        if (!policy?.seriesBy || (policy.show !== 'single' && typeof policy.show !== 'object')) continue;
        const items = sceneItems(view);
        const preferred = typeof policy.show === 'object' ? policy.show.series : undefined;
        setTrackedInspectSeries(
            interaction,
            initialInspectSeries(items, policy.seriesBy, preferred),
            items,
        );
    }
    if (inspectSeriesPresentation.size > 0) void setHover([]);
    const clearHover = (): void => {
        if (hoverClearTimer !== undefined) {
            clearTimeout(hoverClearTimer);
            hoverClearTimer = undefined;
        }
        targetFeedbackOverlay.clear();
        lastHoverTarget = null;
        lastHoverPoint = null;
        shownKeys = new Set();
        shownTarget = null;
        void setHover([]);
        if (hoverCueActive) {
            hoverCueActive = false;
            notifyChange({ phase: 'cancel', source: 'reader', action: 'hover-element', target: null });
        }
        if (hoverInteractions.length > 0 && hoverActive) {
            hoverActive = false;
            for (const interaction of hoverInteractions) {
                void dispatch(interaction, {
                    type: 'semantic', source: 'element', phase: 'cancel', target: null,
                });
            }
        }
        if (!regionInteraction && !navigationInteraction) container.style.cursor = previousCursor;
    };
    const scheduleHoverClear = (): void => {
        if (hoverClearTimer !== undefined) clearTimeout(hoverClearTimer);
        hoverClearTimer = setTimeout(() => {
            hoverClearTimer = undefined;
            clearHover();
        }, 16);
    };
    // A pointer that misses every mark still acquires the nearest one, so small
    // marks stay reachable without changing which action the preset receives.
    const acquire = (
        item: any,
        point: import('../../interactive/interactions').PlotPoint,
        rootPoint: import('../../interactive/interactions').PlotPoint,
        phase: 'preview' | 'commit',
        modifiers: ReturnType<typeof interactionModifiers>,
        tolerance = 0,
    ) => {
        const space = coordinateSpace();
        const direct = normalizeVegaElementEvent(
            view, item, point, phase, modifiers, plan.legendFields, plan.rangeLegendChannels, rootPoint,
        );
        if (tolerance <= 0 || direct.legend || direct.event.hits.length > 0) return { ...direct, feedbackItem: null };
        const rawPlotPoint = { x: rootPoint.x - space.originX, y: rootPoint.y - space.originY };
        const overPlot = rawPlotPoint.x >= 0 && rawPlotPoint.x <= space.plotWidth
            && rawPlotPoint.y >= 0 && rawPlotPoint.y <= space.plotHeight;
        const snapped = nearestInteractiveSceneItem(
            view, rawPlotPoint, tolerance, rootPoint, overPlot,
        );
        return snapped
            ? { ...normalizeVegaElementEvent(
                view, snapped, point, phase, modifiers, plan.legendFields, plan.rangeLegendChannels, rootPoint,
            ), feedbackItem: snapped }
            : { ...direct, feedbackItem: null };
    };
    const hoverHandler = (event: MouseEvent, item: any): void => {
        if ((hoverPresentationInteractions.length === 0 && axisHoverPresentationInteractions.length === 0)
            || regionDragging) return;
        if (hoverClearTimer !== undefined) {
            clearTimeout(hoverClearTimer);
            hoverClearTimer = undefined;
        }
        const { point, rootPoint } = pointerPoints(event as unknown as PointerEvent);
        const axisTarget = resolveAxisTarget(item);
        if (axisTarget) {
            const identity = axisTargetIdentity(item, plan.axisTargets);
            if (!identity) return clearHover();
            const reorderEligible = !!elementDragInteraction && !!identity
                && eligibleReorderAxesForAxis(
                    plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []),
                    identity,
                ).length > 0;
            if (axisHoverPresentationInteractions.length === 0 && !reorderEligible) return clearHover();
            hoverActive = true;
            for (const interaction of axisHoverInteractions) {
                void dispatch(interaction, {
                    type: 'semantic', source: 'element', phase: 'preview', target: axisTarget, point,
                    modifiers: interactionModifiers(event),
                });
            }
            void setHover(
                axisTarget.elements.flatMap(semanticElementRenderKeys),
                null,
                { scale: identity.scale, value: identity.value },
            );
            return;
        }
        const markHoverPresentationInteractions = hoverPresentationForTarget('mark');
        const normalized = acquire(
            item, point, rootPoint, 'preview', interactionModifiers(event),
            assistDistanceFor(markHoverPresentationInteractions),
        );
        const legend = normalized.legend;
        if (legend) {
            if (hoverPresentationForTarget('legend-item').length === 0) return clearHover();
            const resolved = legendSemanticTarget(legend);
            hoverActive = true;
            for (const interaction of legendHoverInteractions) {
                void dispatch(interaction, {
                    type: 'semantic', source: 'element', phase: 'preview', target: resolved, point,
                    modifiers: normalized.event.modifiers,
                });
            }
            void setHover([], legend);
            return;
        }
        const hovered = normalized.event.hits[0];
        const reorderAxes = plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []);
        const reorderEligible = !!hovered && !!elementDragInteraction
            && eligibleReorderAxesForHit(reorderAxes, hovered).length > 0;
        let directResolved = resolveTarget('hover', normalized.role, normalized.event.hits);
        // Hysteresis: the topmost mark is not always the one the reader is following. While a mark
        // of what is shown is still under the pointer, the hover stays on it; it moves only once
        // the pointer has left those marks.
        if (directResolved && shownTarget && shownKeys.size > 0
            && !directResolved.elements.flatMap(semanticElementRenderKeys).some((key) => shownKeys.has(key))) {
            const space = coordinateSpace();
            const plotPoint = { x: rootPoint.x - space.originX, y: rootPoint.y - space.originY };
            const stillOn = sceneItemsUnder(view, plotPoint).some((under) => {
                const at = normalizeVegaElementEvent(
                    view, under, point, 'preview', interactionModifiers(event), plan.legendFields, plan.rangeLegendChannels, rootPoint,
                );
                return (resolveTarget('hover', at.role, at.event.hits)?.elements ?? [])
                    .flatMap(semanticElementRenderKeys).some((key) => shownKeys.has(key));
            });
            if (stillOn) directResolved = shownTarget;
        }
        let resolved = directResolved;
        if (!resolved && hoverTolerance > 0 && lastHoverTarget && lastHoverPoint
            && Math.hypot(rootPoint.x - lastHoverPoint.x, rootPoint.y - lastHoverPoint.y) <= hoverTolerance) {
            resolved = lastHoverTarget;
        }
        if (!resolved) {
            clearHover();
            return;
        }
        if (directResolved) {
            lastHoverTarget = directResolved;
            lastHoverPoint = rootPoint;
        }
        if (normalized.feedbackItem && targetFeedback?.assisted) {
            targetFeedbackOverlay.render(normalized.feedbackItem, resolved, 'assisted');
        } else {
            targetFeedbackOverlay.clear();
        }
        hoverActive = true;
        const interactionContext = context();
        const presentationElements = markHoverPresentationInteractions.flatMap((interaction) => {
            if (interaction.eventSource.type === 'element' && interaction.eventSource.gesture === 'drag') {
                return reorderEligible ? resolved?.elements ?? [] : [];
            }
            if (!interaction.handle) return resolved?.elements ?? [];
            const preview = interaction.handle(toCanvasInteractionEvent({
                type: 'semantic', source: 'element', phase: 'preview', target: resolved, point,
                modifiers: normalized.event.modifiers,
            }, interaction.eventSource), interactionContext);
            return preview?.ops.flatMap((op) => op.op === 'set-style'
                && (op.value.state === 'emphasized' || op.value.state === 'focused' || op.value.state === 'highlighted')
                ? op.targets.flatMap((target) => 'select' in target ? [] : target.elements)
                : []) ?? [];
        });
        shownKeys = new Set(presentationElements.flatMap(semanticElementRenderKeys));
        shownTarget = resolved;
        const hoverDispatched = markHoverInteractions.filter((candidate) =>
            markHoverPresentationInteractions.includes(candidate));
        for (const interaction of hoverDispatched) {
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'preview', target: resolved, point,
                modifiers: normalized.event.modifiers,
            });
        }
        // A click preset's hover cue is a visible reaction with no handler, so it reports as a preview too.
        if (hoverDispatched.length === 0 && presentationElements.length > 0) {
            hoverCueActive = true;
            notifyChange({
                phase: 'preview',
                source: 'reader',
                interactionId: markHoverPresentationInteractions[0]?.id,
                action: 'hover-element',
                target: resolved,
                geometry: { plot: { kind: 'point', point } },
            });
        }
        void setHover(presentationElements
            .flatMap(semanticElementRenderKeys));
    };

    const singleSeriesInspectInteractions = inspectInteractions.filter((interaction) => {
        const show = interaction.eventSource.inspectIndex?.show;
        return show === 'single' || typeof show === 'object';
    });
    const clickHandler = (event: MouseEvent, item: any): void => {
        if ((clickInteractions.length === 0 && singleSeriesInspectInteractions.length === 0) || suppressClick) return;
        const { point, rootPoint } = pointerPoints(event as unknown as PointerEvent);
        const axisTarget = resolveAxisTarget(item);
        if (axisTarget) {
            for (const interaction of axisClickInteractions) {
                void dispatch(interaction, {
                    type: 'semantic', source: 'element', phase: 'commit', target: axisTarget, point,
                    modifiers: interactionModifiers(event),
                });
            }
            return;
        }
        const normalized = acquire(
            item, point, rootPoint, 'commit', interactionModifiers(event),
            assistDistanceFor(markClickInteractions),
        );
        const { legend } = normalized;
        const target = legend ? resolvedLegendInteractionTarget(
            { channel: legend.channel, field: legend.field, domain: legend.domain },
            resolveTarget('click', 'legend-item', [], legend),
        )
            : resolveTarget('click', normalized.role, normalized.event.hits);
        for (const interaction of legend ? legendClickInteractions : markClickInteractions) {
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'commit', target, point,
                modifiers: normalized.event.modifiers,
            }, legend);
        }
        if (legend) {
            for (const interaction of singleSeriesInspectInteractions) {
                const policy = interaction.eventSource.inspectIndex!;
                if (!policy.seriesBy || legend.field !== policy.seriesBy) continue;
                setTrackedInspectSeries(interaction, legend.value);
                void setHover([], legend);
                void dispatch(interaction, {
                    type: 'semantic', source: 'element', phase: 'commit', target, point,
                    modifiers: normalized.event.modifiers,
                }, legend);
                inspectHandler(event);
            }
        }
    };
    const contextHandler = (event: MouseEvent): void => {
        if (contextInteractions.length === 0) return;
        event.preventDefault();
        const point = localPoint(event as unknown as PointerEvent);
        // A zero radius resolves the mark under the pointer; assist widens it.
        const item = nearestSceneItem(view, point, assistDistanceFor(contextInteractions));
        const normalized = normalizeVegaElementEvent(
            view, item, point, 'commit', interactionModifiers(event), plan.legendFields, plan.rangeLegendChannels,
            { x: point.x + coordinateSpace().originX, y: point.y + coordinateSpace().originY },
        );
        const { legend } = normalized;
        const target = legend ? legendSemanticTarget(legend)
            : resolveTarget('click', normalized.role, normalized.event.hits);
        for (const interaction of contextInteractions.filter((candidate) => affordsTarget(candidate, legend ? 'legend-item' : 'mark'))) {
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'commit', target, point,
                modifiers: normalized.event.modifiers,
            });
        }
    };
    const inspectModeIndices = new Map(inspectInteractions.map((interaction) => [interaction.id, 0]));
    const inspectModes = (interaction: CanvasInteractionDef) => interaction.eventSource.inspectCycle ?? [{
        inspect: interaction.eventSource.inspect ?? 'xy',
        predicate: interaction.eventSource.inspectPredicate ?? {},
    }];
    const activeInspectMode = (interaction: CanvasInteractionDef) => {
        const modes = inspectModes(interaction);
        return modes[inspectModeIndices.get(interaction.id) ?? 0] ?? modes[0];
    };
    const inspectValueText = (value: unknown): string => value instanceof Date
        ? inspectDateFormatter('day').format(value)
        : inspectNumberText(value);
    // A snapped reading names the observation at the data's own grain; one between observations names the day.
    const inspectIndexText = (
        scale: any, coordinate: number, continuous: boolean, snapped: boolean, field: string,
    ): string | undefined => {
        if (!scale) return undefined;
        if (!continuous) {
            const half = (Number(scale.bandwidth?.()) || 0) / 2;
            const value = scale.domain().find((candidate: unknown) => Math.abs(Number(scale(candidate)) + half - coordinate) < 1);
            return value === undefined ? undefined : String(value);
        }
        const value = scale.invert?.(coordinate);
        if (!(value instanceof Date)) return inspectValueText(value);
        const grain = indexGrain(field);
        return inspectDateFormatter(snapped || grain === 'time' ? grain : 'day').format(value);
    };
    const inspectDateFormatters = new Map<string, Intl.DateTimeFormat>();
    type DateGrain = 'year' | 'month' | 'day' | 'time';
    // The finest grain any observation needs: monthly data reads as months, January included.
    const indexGrains = new Map<string, DateGrain>();
    const indexGrain = (field: string): DateGrain => {
        const cached = indexGrains.get(field);
        if (cached) return cached;
        let grain: DateGrain = 'year';
        for (const record of plan.sourceRecords) {
            const raw = record[field];
            const value = raw instanceof Date ? raw : typeof raw === 'string' || typeof raw === 'number' ? new Date(raw) : null;
            if (!value || Number.isNaN(value.getTime())) continue;
            if (value.getUTCHours() || value.getUTCMinutes() || value.getUTCSeconds()) { grain = 'time'; break; }
            if (value.getUTCDate() !== 1) grain = 'day';
            else if (value.getUTCMonth() !== 0 && grain === 'year') grain = 'month';
        }
        indexGrains.set(field, grain);
        return grain;
    };
    const inspectDateFormatter = (grain: 'year' | 'month' | 'day' | 'time'): Intl.DateTimeFormat => {
        let formatter = inspectDateFormatters.get(grain);
        if (!formatter) {
            formatter = new Intl.DateTimeFormat('en-US', {
                timeZone: 'UTC',
                year: 'numeric',
                ...(grain !== 'year' ? { month: 'short' as const } : {}),
                ...(grain === 'day' || grain === 'time' ? { day: 'numeric' as const } : {}),
                ...(grain === 'time' ? { hour: 'numeric' as const, minute: '2-digit' as const } : {}),
            });
            inspectDateFormatters.set(grain, formatter);
        }
        return formatter;
    };
    // Hover reads only over the plot (a facet's panels when faceted): never from the legend, the
    // axes or the padding. The plot point `localPoint` gives is clamped to the plot, so this reads
    // the pointer unclamped.
    const overPlotArea = (event: PointerEvent): boolean => {
        const space = coordinateSpace();
        const root = clientToRendererPoint({ x: event.clientX, y: event.clientY }, space);
        const point = { x: root.x - space.originX, y: root.y - space.originY };
        const panels = facetPlotFrames(view);
        if (panels.length > 0) {
            return panels.some((panel) => point.x >= panel.x && point.x <= panel.x + panel.width
                && point.y >= panel.y && point.y <= panel.y + panel.height);
        }
        return point.x >= 0 && point.x <= space.plotWidth && point.y >= 0 && point.y <= space.plotHeight;
    };
    let inspectOutside = false;
    const inspectHandler = (event: MouseEvent): void => {
        if (inspectInteractions.length === 0) return;
        const point = localPoint(event as unknown as PointerEvent);
        if (!overPlotArea(event as unknown as PointerEvent)) {
            if (!inspectOutside) inspectLeave();
            inspectOutside = true;
            return;
        }
        inspectOutside = false;
        const space = coordinateSpace();
        const items = sceneItems(view);
        const polarFrame = polarFrameFromItems(items, point);
        let guideRendered = false;
        for (const interaction of inspectInteractions) {
            const activeMode = activeInspectMode(interaction);
            const mode = activeMode.inspect;
            const eligible = interaction.eventSource.selector && markSelectorTest(interaction.eventSource.selector, plan);
            const eligibleItems = interaction.eventSource.selector
                ? items.filter((item) => !!eligible && eligible(item.datum ?? {}))
                : items;
            const tolerance = interaction.eventSource.inspectTolerance ?? 0.01;
            const guide = interaction.eventSource.inspectGuide ?? normalizeInspectGuideOptions(undefined);
            const indexPolicy = interaction.eventSource.inspectIndex;
            const singleSeries = indexPolicy?.show === 'single' || typeof indexPolicy?.show === 'object';
            if (singleSeries && indexPolicy?.seriesBy && !inspectSeriesLocks.has(interaction.id)) {
                const preferred = typeof indexPolicy.show === 'object' ? indexPolicy.show.series : undefined;
                setTrackedInspectSeries(
                    interaction,
                    initialInspectSeries(eligibleItems, indexPolicy.seriesBy, preferred),
                    eligibleItems,
                );
                void setHover([]);
            }
            const effectiveShow = singleSeries
                ? { series: inspectSeriesLocks.get(interaction.id) }
                : indexPolicy?.show;
            const indexAxis = indexPolicy?.axis ?? plan.indexAxis ?? 'x';
            const indexField = indexPolicy ? plan.axisFields?.[indexAxis] : undefined;
            const continuousIndex = indexField?.type === 'temporal' || indexField?.type === 'quantitative';
            const indexScaleName = indexPolicy && indexField
                ? Object.entries(plan.axisTargets ?? {}).find(([, target]) =>
                    target.axis === indexAxis && target.field === indexField.field)?.[0]
                    ?? plan.overlayScales?.[indexAxis]
                : undefined;
            const indexScale = indexScaleName ? view.scale(indexScaleName) : undefined;
            // Scales read a facet panel's own px: a position in the chart is read less its panel's corner.
            const panels = facetPlotFrames(view);
            const pointerPanel = panels.find((panel) => point.x >= panel.x && point.x <= panel.x + panel.width
                && point.y >= panel.y && point.y <= panel.y + panel.height);
            const indexOffset = pointerPanel?.[indexAxis] ?? 0;
            const discreteCoordinates = !continuousIndex && indexScale?.domain
                ? indexScale.domain().map((value: unknown) =>
                    indexOffset + Number(indexScale(value)) + (Number(indexScale.bandwidth?.()) || 0) / 2)
                : undefined;
            const indexAcquisition = indexPolicy && !polarFrame
                ? indexInspectAcquisition(
                    eligibleItems,
                    point,
                    indexAxis,
                    { show: effectiveShow as 'all' | { series: unknown }, seriesBy: indexPolicy.seriesBy },
                    continuousIndex,
                    discreteCoordinates,
                    (indexAxis === 'x' ? space.plotWidth : space.plotHeight) * tolerance,
                )
                : undefined;
            const hits = indexAcquisition
                ? indexAcquisition.hits
                : polarFrame
                ? polarInspectHits(eligibleItems, point, polarFrame)
                : tolerantInspectHits(
                    eligibleItems,
                    point,
                    mode,
                    activeMode.predicate,
                    { x: space.plotWidth * tolerance, y: space.plotHeight * tolerance },
                );
            if (guide.visible && indexAcquisition) {
                const guidePoint = indexAxis === 'x'
                    ? { x: indexAcquisition.coordinate, y: point.y }
                    : { x: point.x, y: indexAcquisition.coordinate };
                const valueAxis = indexAxis === 'x' ? 'y' : 'x';
                const valueField = plan.axisFields?.[valueAxis];
                const valueScaleName = indexPolicy!.displayValue && valueField
                    ? Object.entries(plan.axisTargets ?? {}).find(([, target]) =>
                        target.axis === valueAxis && target.field === valueField.field)?.[0]
                        ?? plan.overlayScales?.[valueAxis]
                    : undefined;
                const valueScale = valueScaleName ? view.scale(valueScaleName) : undefined;
                const valueRange = (valueScale?.range?.() as number[] | undefined)?.map(Number);
                // A value the zoom cuts off keeps its readout; the label says where it lies.
                const outOfView = (coordinate: number): string => {
                    if (!plan.navigationAxes?.[valueAxis] || !valueRange?.every(Number.isFinite)) return '';
                    const low = Math.min(...valueRange) - 0.5;
                    const high = Math.max(...valueRange) + 0.5;
                    if (coordinate < low) return valueAxis === 'y' ? ' (above view)' : ' (left of view)';
                    if (coordinate > high) return valueAxis === 'y' ? ' (below view)' : ' (right of view)';
                    return '';
                };
                const valueLabels = indexPolicy!.displayValue && valueScale?.invert
                    ? indexAcquisition.valueCoordinates.map((coordinate, index) => {
                        const panel = panels.length
                            ? inspectValuePanel(panels, indexAxis, indexAcquisition.coordinate, coordinate)
                            : undefined;
                        const local = coordinate - (panel?.[valueAxis] ?? 0);
                        return {
                            text: `${inspectValueText(valueScale.invert(local))}${outOfView(local)}`,
                            color: indexAcquisition.valueColors?.[index],
                        };
                    })
                    : undefined;
                const indexLabel = indexPolicy!.displayValue && indexField && indexAcquisition.valueCoordinates.length > 0
                    ? inspectIndexText(
                        indexScale, indexAcquisition.coordinate - indexOffset, continuousIndex, indexAcquisition.snapped, indexField.field,
                    )
                    : undefined;
                inspectGuideOverlay.renderAxes(guidePoint, indexAxis, guide.style, indexLabel);
                inspectGuideOverlay.renderValueRules(
                    indexAcquisition.valueCoordinates,
                    indexAxis,
                    guide.style,
                    valueLabels,
                );
                guideRendered = true;
            } else if (guide.visible && polarFrame) {
                const segment = polarGuideSegment(polarFrame, point);
                inspectGuideOverlay.renderSegment(segment.start, segment.end, guide.style);
                guideRendered = true;
            } else if (guide.visible) {
                inspectGuideOverlay.renderAxes(point, mode, guide.style);
                guideRendered = true;
            }
            const target = hits.length > 0 ? resolveTarget('hover', 'mark', hits) : null;
            const modifiers = interactionModifiers(event);
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'preview',
                target,
                point,
                modifiers,
            });
        }
        if (!guideRendered) inspectGuideOverlay.clear();
    };
    let lastInspectWheelAt = 0;
    const cycleInspect = (event: MouseEvent, direction: 1 | -1): void => {
        const cycling = inspectInteractions.filter((interaction) => inspectModes(interaction).length > 1);
        if (cycling.length === 0) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        for (const interaction of cycling) {
            const modes = inspectModes(interaction);
            const current = inspectModeIndices.get(interaction.id) ?? 0;
            inspectModeIndices.set(interaction.id, (current + direction + modes.length) % modes.length);
        }
        inspectHandler(event);
    };
    const inspectWheel = (event: WheelEvent): void => {
        const zooming = inspectInteractions.filter((interaction) => interaction.eventSource.zoom);
        if (zooming.length > 0) {
            event.preventDefault();
            const space = coordinateSpace();
            const point = clientToPlotPoint({ x: event.clientX, y: event.clientY }, space);
            for (const interaction of zooming) {
                void dispatchNavigation(interaction, {
                    type: 'navigation', phase: 'preview', operation: 'zoom', axes: 'xy',
                    factor: wheelZoomFactor(
                        event.deltaY,
                        event.deltaMode,
                        space.plotHeight,
                        interaction.eventSource.wheelSensitivity ?? 0.002,
                    ),
                    anchor: {
                        x: space.plotWidth > 0 ? point.x / space.plotWidth : 0.5,
                        y: space.plotHeight > 0 ? point.y / space.plotHeight : 0.5,
                    },
                    modifiers: interactionModifiers(event),
                });
            }
            return;
        }
        const now = performance.now();
        event.preventDefault();
        if (now - lastInspectWheelAt < 160 || event.deltaY === 0) return;
        lastInspectWheelAt = now;
        cycleInspect(event, event.deltaY > 0 ? 1 : -1);
    };
    const inspectContext = (event: MouseEvent): void => cycleInspect(event, 1);
    const inspectLeave = (): void => {
        inspectGuideOverlay.clear();
        for (const interaction of inspectInteractions) {
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'cancel', target: null,
            });
        }
    };
    if (inspectInteractions.length > 0) {
        container.addEventListener('pointermove', inspectHandler);
        container.addEventListener('pointerleave', inspectLeave);
        if (inspectInteractions.some((interaction) =>
            interaction.eventSource.zoom || inspectModes(interaction).length > 1)) {
            container.addEventListener('wheel', inspectWheel, { passive: false });
            container.addEventListener('contextmenu', inspectContext);
        }
    }
    // The baseline tooltip: the nearest mark's values, whether or not the pointer is exactly on it.
    const readoutMove = (event: PointerEvent): void => {
        if (!readout) return;
        if (event.buttons !== 0) return readoutLeave();
        const point = localPoint(event);
        if (!overPlotArea(event)) {
            hoverDot.clear();
            readout.release();
            return;
        }
        const item = nearestThinItem(view, point, PROXIMITY_READOUT_DISTANCE);
        const read = item ? proximityTooltip(item, point) : undefined;
        const value = read?.value;
        if (value === undefined || value === null || value === '') {
            hoverDot.clear();
            readout.release();
            return;
        }
        readout.show(event, readableTooltip(value));
        if (read?.dot) hoverDot.render(read.dot);
        else hoverDot.clear();
    };
    const readoutLeave = (): void => {
        hoverDot.clear();
        readout?.hide();
    };
    const readoutDown = readoutLeave;
    if (readout) {
        container.addEventListener('pointermove', readoutMove);
        container.addEventListener('pointerleave', readoutLeave);
        container.addEventListener('pointerdown', readoutDown);
    }
    const pointerTarget = (event: MouseEvent, eligible: readonly CanvasInteractionDef[]) => {
        const point = localPoint(event as unknown as PointerEvent);
        const item = nearestSceneItem(view, point, assistDistanceFor(eligible));
        const normalized = normalizeVegaElementEvent(
            view, item, point, 'commit', interactionModifiers(event), plan.legendFields, plan.rangeLegendChannels,
            { x: point.x + coordinateSpace().originX, y: point.y + coordinateSpace().originY },
        );
        return {
            point,
            modifiers: normalized.event.modifiers,
            legend: normalized.legend,
            target: normalized.legend ? legendSemanticTarget(normalized.legend)
                : resolveTarget('click', normalized.role, normalized.event.hits),
        };
    };
    let longPressTimer: number | undefined;
    let longPressPointer: { id: number; x: number; y: number } | undefined;
    // Per-interaction reset. A gesture resets only the interactions whose `reset` list holds
    // it, each by its own id. Host updates and the other interactions keep their state.
    const clickNoneResets = interactionsToReset(canvasInteractions, 'click-none').length > 0;
    const doubleClickResets = interactionsToReset(canvasInteractions, 'double-click').length > 0;
    const escapeResets = interactionsToReset(canvasInteractions, 'escape').length > 0;
    let dismissTimer: number | undefined;
    let consumeDismissClick = false;
    const cancelPendingDismiss = (): void => {
        if (dismissTimer === undefined) return;
        window.clearTimeout(dismissTimer);
        dismissTimer = undefined;
    };
    const resetInteraction = (interaction: CanvasInteractionDef): boolean => {
        if (interaction.eventSource.type === 'navigation') {
            // The viewport flies home through the navigation path, so its retained state is not dropped first.
            void dispatchNavigation(interaction, {
                type: 'navigation', phase: 'commit', operation: 'reset',
                axes: resolvedNavigationAxes(
                    interaction.eventSource.axes,
                    Object.keys(plan.navigationAxes ?? {}) as ('x' | 'y')[],
                ),
            });
            interaction.onReset?.();
            return false;
        }
        if (flyViewportHome(interaction)) {
            if (interaction === regionInteraction) regionGesture?.reset();
            interaction.onReset?.();
            return false;
        }
        let changed = false;
        for (const layer of [retainedUpdates, previewUpdates]) {
            if (layer.delete(interaction.id)) changed = true;
        }
        if (inspectSeriesLocks.delete(interaction.id)) {
            inspectSeriesPresentation.delete(interaction.id);
            changed = true;
        }
        if (interaction === regionInteraction) regionGesture?.reset();
        interaction.onReset?.();
        return changed;
    };
    const runReset = (gesture: InteractionResetGesture): void => {
        cancelPendingDismiss();
        let changed = false;
        for (const interaction of interactionsToReset(canvasInteractions, gesture)) {
            changed = resetInteraction(interaction) || changed;
        }
        if (!changed) {
            notifyChange({ phase: 'commit', source: 'reader', reset: gesture });
            return;
        }
        selectedLegend = null;
        const transition = commitTransition(interactionsToReset(canvasInteractions, gesture)[0]?.transition);
        void renderTransition(transition?.duration ?? 0, transition?.easing).then(() => notifyChange({ phase: 'commit', source: 'reader', reset: gesture }));
    };
    onLayoutChange = () => {
        if (!regionInteraction || !retainedUpdates.has(regionInteraction.id)) return;
        resetInteraction(regionInteraction);
        void renderUpdates().then(() => notifyChange({ phase: 'commit', source: 'reader', interactionId: regionInteraction.id }));
    };
    const resetOnClick = (event: MouseEvent, item: any): void => {
        if (suppressClick || isInteractiveControlTarget(event.target)) return;
        if (consumeDismissClick) {
            consumeDismissClick = false;
            return;
        }
        const { point, rootPoint } = pointerPoints(event as unknown as PointerEvent);
        const normalized = acquire(
            item, point, rootPoint, 'commit', interactionModifiers(event),
            assistDistanceFor(clickInteractions),
        );
        const target = normalized.legend
            ? resolvedLegendInteractionTarget(
                { channel: normalized.legend.channel, field: normalized.legend.field, domain: normalized.legend.domain },
                resolveTarget('click', 'legend-item', [], normalized.legend),
            )
            : resolveTarget('click', normalized.role, normalized.event.hits);
        // click-none: the hit resolved to nothing. A mark, a legend item, or an axis label is something.
        if (target || resolveAxisTarget(item)) return;
        cancelPendingDismiss();
        if (doubleInteractions.length > 0) {
            // The first click of a double-click must not reset what the double-click is about to select.
            dismissTimer = window.setTimeout(() => {
                dismissTimer = undefined;
                runReset('click-none');
            }, 250);
        } else {
            runReset('click-none');
        }
    };
    const resetOnDoubleClick = (event: MouseEvent): void => {
        if (isInteractiveControlTarget(event.target)) return;
        event.preventDefault();
        runReset('double-click');
    };
    const cancelLongPress = (): void => {
        if (longPressTimer !== undefined) window.clearTimeout(longPressTimer);
        longPressTimer = undefined;
        longPressPointer = undefined;
    };
    const longPressStart = (event: PointerEvent): void => {
        if (longPressInteractions.length === 0 || event.button !== 0) return;
        event.preventDefault();
        cancelLongPress();
        longPressPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
        const holdMs = longPressInteractions[0].eventSource.holdMs ?? 500;
        longPressTimer = window.setTimeout(() => {
            longPressTimer = undefined;
            longPressPointer = undefined;
            const acquired = pointerTarget(event, longPressInteractions);
            if (!acquired.target) return;
            consumeDismissClick = true;
            suppressClick = true;
            window.setTimeout(() => { suppressClick = false; }, 0);
            for (const interaction of longPressInteractions.filter((candidate) => affordsTarget(candidate, acquired.legend ? 'legend-item' : 'mark'))) {
                void dispatch(interaction, {
                    type: 'semantic', source: 'element', phase: 'commit',
                    target: acquired.target, point: acquired.point, modifiers: acquired.modifiers,
                });
            }
        }, holdMs);
    };
    const longPressMove = (event: PointerEvent): void => {
        if (!longPressPointer || event.pointerId !== longPressPointer.id) return;
        if (longPressMovedBeyond(
            longPressPointer,
            { x: event.clientX, y: event.clientY },
        )) cancelLongPress();
    };
    const doubleHandler = (event: MouseEvent): void => {
        if (doubleInteractions.length === 0) return;
        event.preventDefault();
        cancelPendingDismiss();
        const acquired = pointerTarget(event, doubleInteractions);
        for (const interaction of doubleInteractions.filter((candidate) => affordsTarget(candidate, acquired.legend ? 'legend-item' : 'mark'))) {
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'commit',
                target: acquired.target, point: acquired.point, modifiers: acquired.modifiers,
            });
        }
    };
    if (longPressInteractions.length > 0) {
        container.addEventListener('pointerdown', longPressStart, true);
        container.addEventListener('pointerup', cancelLongPress, true);
        container.addEventListener('pointermove', longPressMove, true);
        container.addEventListener('pointercancel', cancelLongPress, true);
    }
    if (doubleInteractions.length > 0) container.addEventListener('dblclick', doubleHandler);
    if (clickNoneResets) view.addEventListener('click', resetOnClick);
    if (doubleClickResets) container.addEventListener('dblclick', resetOnDoubleClick);
    if (contextInteractions.length > 0) {
        container.addEventListener('contextmenu', contextHandler);
    }
    if (clickInteractions.length > 0 || singleSeriesInspectInteractions.length > 0) {
        view.addEventListener('click', clickHandler);
    }
    if (hoverPresentationInteractions.length > 0) {
        view.addEventListener('mousemove', hoverHandler);
        view.addEventListener('mouseout', scheduleHoverClear);
    }

    const previousCursor = container.style.cursor;
    const previousUserSelect = container.style.userSelect;
    const previousTouchAction = container.style.touchAction;
    if (longPressInteractions.length > 0) container.style.touchAction = 'none';
    const suppressTextSelection = doubleInteractions.length > 0
        || canvasInteractions.some((interaction) => affordsTarget(interaction, 'legend-item'));
    if (suppressTextSelection) container.style.userSelect = 'none';
    const localPoint = (event: PointerEvent): { x: number; y: number } => {
        return clientToPlotPoint({ x: event.clientX, y: event.clientY }, coordinateSpace());
    };
    const pointerPoints = (event: PointerEvent) => {
        const space = coordinateSpace();
        const client = { x: event.clientX, y: event.clientY };
        return {
            point: clientToPlotPoint(client, space),
            rootPoint: clientToRendererPoint(client, space),
        };
    };
    const cursorInteractions = canvasInteractions.filter((interaction) =>
        Object.values(interaction.affordances).some((affordance) => affordance.cursor));
    const setAffordanceCursor = (
        target: InteractionAffordanceTarget,
        reorderEligible: boolean,
    ): void => {
        const eligibleIds = new Set(cursorInteractions
            .filter((interaction) => reorderEligible || interaction !== elementDragInteraction)
            .map((interaction) => interaction.id));
        container.style.cursor = affordanceCursor(
            resolveInteractionAffordance(cursorInteractions, target, eligibleIds),
        ) ?? previousCursor;
    };
    const affordanceHandler = (event: MouseEvent, item: any): void => {
        if (regionDragging) return;
        const axisTarget = resolveAxisTarget(item);
        if (axisTarget) {
            const identity = axisTargetIdentity(item, plan.axisTargets);
            const reorderEligible = !!elementDragInteraction && !!identity
                && eligibleReorderAxesForAxis(
                    plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []),
                    identity,
                ).length > 0;
            setAffordanceCursor('axis-label', reorderEligible);
            return;
        }
        const { point, rootPoint } = pointerPoints(event as unknown as PointerEvent);
        const normalized = acquire(
            item, point, rootPoint, 'preview', interactionModifiers(event),
            assistDistanceFor(cursorInteractions),
        );
        if (normalized.legend) {
            setAffordanceCursor('legend-item', false);
            return;
        }
        const editingCursor = regionGesture?.cursorAt(point);
        if (editingCursor) {
            container.style.cursor = editingCursor;
            return;
        }
        const hit = normalized.event.hits[0];
        const reorderEligible = !!hit && !!elementDragInteraction
            && eligibleReorderAxesForHit(
                plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []), hit,
            ).length > 0;
        setAffordanceCursor(hit ? 'mark' : 'plot', reorderEligible);
    };
    if (cursorInteractions.length > 0) view.addEventListener('mousemove', affordanceHandler);
    let elementDrag: {
        start: { x: number; y: number };
        source: SemanticTarget;
        destination: SemanticTarget;
        projection?: import('../../interactive/interactions').AxisProjection;
        moved: boolean;
        axis?: 'x' | 'y';
        eligibleAxes: readonly ('x' | 'y')[];
        overlayName?: string;
    } | undefined;
    const reorderItemAt = (event: PointerEvent): any => {
        const eventItem = (event.target as any)?.__data__;
        if (renderHit(eventItem)) return eventItem;
        const point = localPoint(event);
        return sceneItems(view).find((item) => {
            if (!item.bounds || !isPickable(item)) return false;
            const bounds = pickBounds(item);
            return renderHit(item)
                && point.x >= bounds.x1 && point.x <= bounds.x2
                && point.y >= bounds.y1 && point.y <= bounds.y2;
        });
    };
    const resolveDraggedTarget = (
        event: PointerEvent,
    ): { target: SemanticTarget; item?: any; eligibleAxes: readonly ('x' | 'y')[]; overlayName?: string } | null => {
        const axes = plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []);
        const eventItem = (event.target as any)?.__data__;
        const axisItem = axisTargetIdentity(eventItem, plan.axisTargets)
            ? eventItem
            : axisItemAt(view, pointerPoints(event).rootPoint, plan.axisTargets);
        const axisIdentity = axisTargetIdentity(axisItem, plan.axisTargets);
        if (axisIdentity) {
            const eligibleAxes = eligibleReorderAxesForAxis(axes, axisIdentity).map(({ axis }) => axis);
            const target = eligibleAxes.length > 0 ? resolveAxisTarget(axisItem) : null;
            if (target) return { target, item: axisItem, eligibleAxes };
        }
        // A retained overlay is a visual enhancement, not a replacement for an
        // underlying semantic mark. Prefer a real mark whenever pointer-down
        // lands on or near one; fall back to the overlay for its remaining path.
        const point = localPoint(event);
        const exactItem = reorderItemAt(event);
        const item = renderHit(exactItem)
            ? exactItem
            : nearestSceneItem(
                view,
                point,
                elementDragInteraction?.eventSource.targetTolerance ?? 0,
            );
        const hit = renderHit(item);
        if (hit) {
            const target = resolveTarget('click', hit.layerRole ?? hit.markType ?? 'mark', [hit]);
            if (target) {
                return {
                    target,
                    item,
                    eligibleAxes: eligibleReorderAxesForHit(axes, hit).map(({ axis }) => axis),
                };
            }
        }
        const overlay = dataOverlay.targetForElement(event.target)
            ?? dataOverlay.targetAt(
                point,
                elementDragInteraction?.eventSource.targetTolerance ?? 0,
            );
        return overlay
            ? { target: overlay.target, eligibleAxes: [], overlayName: overlay.name }
            : null;
    };
    const resolveReorderDestination = (
        current: { x: number; y: number },
        axis: 'x' | 'y',
    ): { target: SemanticTarget; projection: import('../../interactive/interactions').AxisProjection } | null => {
        const axes = plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []);
        const active = axes.find((candidate) => candidate.axis === axis) ?? axes[0];
        if (!active) return null;
        const items = sceneItems(view);
        const hit = nearestReorderHit(items, active.axis, active.field, current[active.axis]);
        const target = hit ? resolveTarget('click', hit.layerRole ?? hit.markType ?? 'mark', [hit]) : null;
        if (!hit || !target) return null;
        const bounds = reorderProjectionBounds(items, active, hit.datum[active.field]);
        if (!bounds) return null;
        const space = coordinateSpace();
        return {
            target,
            projection: {
                kind: 'axis',
                axis: active.axis,
                point: active.axis === 'x'
                    ? { x: current.x, y: elementDrag?.start.y ?? current.y }
                    : { x: elementDrag?.start.x ?? current.x, y: current.y },
                targetBounds: {
                    x: bounds.x1,
                    y: bounds.y1,
                    width: bounds.x2 - bounds.x1,
                    height: bounds.y2 - bounds.y1,
                },
                plotBounds: { x: 0, y: 0, width: space.plotWidth, height: space.plotHeight },
            },
        };
    };
    const dispatchElementDrag = async (
        phase: 'start' | 'preview' | 'commit' | 'cancel',
        event: PointerEvent,
        current: { x: number; y: number },
        invokeHandler = true,
    ): Promise<void> => {
        if (!elementDragInteraction || !elementDrag) return;
        if (!elementDrag.overlayName && elementDrag.eligibleAxes.length === 0) {
            elementDrag.overlayName = dataOverlay.targetAt(
                current,
                elementDragInteraction.eventSource.targetTolerance ?? 0,
            )?.name;
        }
        const canvasEvent: CanvasInteractionEvent = {
            action: 'drag',
            phase,
            geometry: {
                plot: {
                    kind: 'drag',
                    start: elementDrag.start,
                    current,
                    delta: { x: current.x - elementDrag.start.x, y: current.y - elementDrag.start.y },
                    axis: elementDrag.axis,
                },
            },
            target: elementDrag.source,
            dropTarget: elementDrag.destination,
            modifiers: interactionModifiers(event),
        };
        if (elementDrag.overlayName) {
            canvasEvent.geometry.projection = dataOverlay.project(elementDrag.overlayName, current);
        } else if (elementDrag.projection) {
            canvasEvent.geometry.projection = elementDrag.projection;
        }
        const dragDomain = domainForGeometry(canvasEvent.geometry.plot);
        if (dragDomain) canvasEvent.geometry.domain = dragDomain;
        emitCanvasInteractionEvent(elementDragInteraction, canvasEvent);
        const request = invokeHandler
            ? elementDragInteraction.handle?.(canvasEvent, context()) ?? null
            : null;
        await applyInteractionUpdate(elementDragInteraction, phase, request);
    };
    const elementDragStart = (event: PointerEvent): void => {
        if (!elementDragInteraction
            || (event.button !== undefined && event.button !== 0)
            || isInteractiveControlTarget(event.target)) return;
        const source = resolveDraggedTarget(event);
        if (!source) return;
        const start = localPoint(event);
        elementDrag = {
            start, source: source.target, destination: source.target,
            moved: false, eligibleAxes: source.eligibleAxes,
            overlayName: source.overlayName,
        };
        try {
            container.setPointerCapture?.(event.pointerId);
        } catch {
            // Synthetic pointer events have no active pointer to capture.
        }
        clearHover();
        clearAnnotations();
        container.style.cursor = 'grab';
        void dispatchElementDrag('start', event, start);
    };
    const elementDragMove = (event: PointerEvent): void => {
        if (!elementDrag) {
            const source = resolveDraggedTarget(event);
            setAffordanceCursor(
                source?.target.visual.kind === 'axis' ? 'axis-label' : source ? 'mark' : 'plot',
                Boolean(source),
            );
            return;
        }
        const current = localPoint(event);
        if (!elementDrag.moved && Math.hypot(
            current.x - elementDrag.start.x,
            current.y - elementDrag.start.y,
        ) < 4) return;
        if (!elementDrag.axis && elementDrag.eligibleAxes.length > 0) {
            const deltaX = Math.abs(current.x - elementDrag.start.x);
            const deltaY = Math.abs(current.y - elementDrag.start.y);
            const preferred = deltaY > deltaX ? 'y' : 'x';
            const axes = (plan.reorderAxes ?? (plan.reorderAxis ? [plan.reorderAxis] : []))
                .filter(({ axis }) => elementDrag?.eligibleAxes.includes(axis));
            elementDrag.axis = axes.find((axis) => axis.axis === preferred)?.axis ?? axes[0]?.axis;
        }
        if (elementDrag.axis) {
            const destination = resolveReorderDestination(current, elementDrag.axis);
            if (destination) {
                elementDrag.destination = destination.target;
                elementDrag.projection = destination.projection;
            }
        }
        elementDrag.moved = true;
        suppressClick = true;
        regionDragging = true;
        container.style.cursor = 'grabbing';
        void dispatchElementDrag('preview', event, current);
    };
    const elementDragEnd = (event: PointerEvent): void => {
        if (!elementDrag) return;
        const drag = elementDrag;
        const current = localPoint(event);
        const destination = drag.axis
            ? resolveReorderDestination(current, drag.axis)
            : null;
        if (destination) {
            drag.destination = destination.target;
            drag.projection = destination.projection;
        }
        if (drag.moved) void dispatchElementDrag('commit', event, current);
        else void dispatchElementDrag('commit', event, current, false);
        elementDrag = undefined;
        regionDragging = false;
        container.style.cursor = previousCursor;
        if (drag.moved) window.setTimeout(() => { suppressClick = false; }, 0);
    };
    const elementDragCancel = (event: PointerEvent): void => {
        if (!elementDrag) return;
        const current = localPoint(event);
        void dispatchElementDrag('cancel', event, current);
        elementDrag = undefined;
        regionDragging = false;
        container.style.cursor = previousCursor;
    };
    if (elementDragInteraction) {
        container.style.userSelect = 'none';
        container.addEventListener('pointerdown', elementDragStart, true);
        container.addEventListener('pointermove', elementDragMove, true);
        container.addEventListener('pointerup', elementDragEnd, true);
        container.addEventListener('pointercancel', elementDragCancel, true);
    }
    const mountedRegionInteraction = regionInteraction
        && plan.angularXBrush
        && regionInteraction.eventSource.type === 'region'
        && regionInteraction.eventSource.axis === 'x'
        && regionInteraction.eventSource.regionGeometry === undefined
        ? {
            ...regionInteraction,
            eventSource: { ...regionInteraction.eventSource, regionGeometry: 'angular' as const },
        }
        : regionInteraction;
    const regionGesture = mountedRegionInteraction ? mountVegaRegionGesture({
        view,
        container,
        interaction: mountedRegionInteraction,
        getSelected: selectedKeys,
        setSelected: (next) => {
            if (mountedRegionInteraction.eventSource.viewport) return;
            previewUpdates.set(mountedRegionInteraction.id, {
                id: mountedRegionInteraction.id,
                ops: [{
                    op: 'set-style',
                    targets: next.size > 0 ? [{
                        visual: { kind: 'region', role: 'selection' },
                        elements: [...next].map((key) => associateSemanticElementRenderKeys({ value: {} }, [key])),
                    }] : [],
                    value: { state: next.size > 0 ? 'emphasized' : 'normal' },
                }],
            });
        },
        coordinateSpace,
        containerLayoutSize,
        resolveTarget: (gesture, role, hits) => resolveTarget(gesture, role, hits),
        dispatch: (event) => dispatch(mountedRegionInteraction, event),
        clearHover,
        clearAnnotation: clearAnnotations,
        sync: renderUpdates,
        setSuppressClick: (suppress) => { suppressClick = suppress; },
        setDragging: (dragging) => { regionDragging = dragging; },
        navigableScale: (axis) => {
            const navigable = plan.navigationAxes?.[axis];
            return navigable && navigable.type !== 'geo' ? view.scale(navigable.scale) : undefined;
        },
    }) : undefined;
    // A pan or zoom moves the domain under a retained brush; it follows on every viewport frame.
    const viewportSignals = regionGesture
        ? Object.values(plan.navigationAxes ?? {}).filter((axis) => axis.type !== 'geo').map((axis) => axis.signal)
        : [];
    // Every render re-sets the viewport signals; only a domain that moved re-projects the brush.
    let followedDomains = '';
    const projectRegion = (): void => {
        const domains = JSON.stringify(Object.values(plan.navigationAxes ?? {})
            .filter((axis) => axis.type !== 'geo')
            .map((axis) => view.scale(axis.scale)?.domain()));
        if (domains === followedDomains) return;
        followedDomains = domains;
        regionGesture?.sync();
    };
    // A signal listener runs mid-evaluation, before the scale takes the new domain; project once the run ends.
    const followViewport = (): void => { view.runAfter(projectRegion); };
    for (const signal of viewportSignals) view.addSignalListener(signal, followViewport);
    const navigationGesture = navigationInteraction ? mountVegaNavigationGesture({
        container,
        interaction: navigationInteraction,
        availableAxes: Object.keys(plan.navigationAxes ?? {}) as ('x' | 'y')[],
        coordinateSpace,
        dispatch: (event) => dispatchNavigation(navigationInteraction, event),
        setSuppressClick: (suppress) => { suppressClick = suppress; },
        setDragging: (dragging) => { regionDragging = dragging; },
    }) : undefined;
    setAffordanceCursor('plot', false);
    // Escape resets the interactions that list it, on the chart that has focus. Such a chart
    // must be focusable, and a pointer press inside it takes the focus, so a click then Escape works.
    const resetKeyDown = (event: KeyboardEvent): void => {
        if (event.key !== 'Escape') return;
        runReset('escape');
    };
    let pointerFocusOutline: string | undefined;
    const focusOnPointer = (): void => {
        if (container.contains(document.activeElement)) return;
        // Focus taken by a press draws no ring, as a clicked button draws none; Tab still shows it.
        pointerFocusOutline ??= container.style.outline;
        container.style.outline = 'none';
        container.focus({ preventScroll: true });
    };
    const restoreFocusOutline = (): void => {
        if (pointerFocusOutline === undefined) return;
        container.style.outline = pointerFocusOutline;
        pointerFocusOutline = undefined;
    };
    // Accessible navigation brings its own tab stop into the chart, and owns the arrow keys there.
    const accessibleNavigationRequested = !!resolve
        && canvasInteractions.some((interaction) => interaction.eventSource.accessibleNavigation);
    if (escapeResets) {
        // With accessible navigation the container stays focusable for a pointer press, but out of
        // the tab order, so the chart is one tab stop rather than an unlabeled one and then the walk.
        if (container.tabIndex < 0) container.tabIndex = accessibleNavigationRequested ? -1 : 0;
        container.addEventListener('pointerdown', focusOnPointer, true);
        container.addEventListener('blur', restoreFocusOutline);
        container.addEventListener('keydown', resetKeyDown);
    }

    let activeKeyboardKey: string | undefined;
    const keyboardTargets = (): any[] => keyboardTargetItems(sceneItems(view));
    const keyboardFocus = (item: any) => {
        const hit = renderHit(item);
        if (!hit) return undefined;
        return {
            point: {
                x: (item.bounds.x1 + item.bounds.x2) / 2,
                y: (item.bounds.y1 + item.bounds.y2) / 2,
            },
            target: resolveTarget('click', 'mark', [hit]),
            key: hit.datum[INTERACTION_KEY],
        };
    };
    const keyboardInteraction: CanvasInteractionDef = {
        id: 'keyboard-targeting',
        eventSource: keyboardTrigger,
        affordances: { mark: {} },
    };
    const moveKeyboardTarget = (direction: SpatialDirection): void => {
        const next = nextKeyboardTarget(sceneItems(view), activeKeyboardKey, direction);
        if (!next) return;
        const active = keyboardFocus(next);
        if (!active) return;
        activeKeyboardKey = typeof active.key === 'string' ? active.key : undefined;
        if (targetFeedback?.keyboard) targetFeedbackOverlay.render(next, active.target, 'keyboard');
        emitCanvasInteractionEvent(keyboardInteraction, toCanvasInteractionEvent({
            type: 'semantic', source: 'element', phase: 'preview',
            target: active.target, point: active.point,
        }, keyboardTrigger));
        void setHover(activeKeyboardKey ? [activeKeyboardKey] : []);
    };
    const activateKeyboardTarget = (): void => {
        if (activeKeyboardKey === undefined) return;
        const item = keyboardTargets()
            .find((candidate) => renderHit(candidate)?.datum[INTERACTION_KEY] === activeKeyboardKey);
        const active = item ? keyboardFocus(item) : undefined;
        if (!active) return;
        for (const interaction of markClickInteractions) {
            void dispatch(interaction, {
                type: 'semantic', source: 'element', phase: 'commit',
                target: active.target, point: active.point,
            }, null, 'activate-element');
        }
    };
    const keyboardKeyDown = (event: KeyboardEvent): void => {
        switch (event.key) {
            case 'ArrowRight':
                event.preventDefault();
                moveKeyboardTarget('right');
                return;
            case 'ArrowLeft':
                event.preventDefault();
                moveKeyboardTarget('left');
                return;
            case 'ArrowDown':
                event.preventDefault();
                moveKeyboardTarget('down');
                return;
            case 'ArrowUp':
                event.preventDefault();
                moveKeyboardTarget('up');
                return;
            case 'Enter':
            case ' ':
                event.preventDefault();
                activateKeyboardTarget();
                return;
            case 'Escape':
                activeKeyboardKey = undefined;
                targetFeedbackOverlay.clear();
                void setHover([]);
                return;
            default:
        }
    };
    const keyboardEnabled = keyboardTargeting && !!resolve && !accessibleNavigationRequested;
    const keyboardFocusOut = (event: FocusEvent): void => {
        if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return;
        activeKeyboardKey = undefined;
        targetFeedbackOverlay.clear();
        void setHover([]);
    };
    if (keyboardEnabled) {
        container.tabIndex = container.tabIndex >= 0 ? container.tabIndex : 0;
        container.addEventListener('keydown', keyboardKeyDown);
        container.addEventListener('focusout', keyboardFocusOut);
    }

    // Accessible navigation: a semantic keyboard walk of titles, axes, legends, headers, and marks.
    const accessibleInteraction = resolve
        ? canvasInteractions.find((interaction) => interaction.eventSource.accessibleNavigation)
        : undefined;
    const accessibleTarget = (node: AccessibleNode): SemanticTarget => {
        const hits = node.members.map((member) => member.hit);
        const regionTarget = (visual: SemanticTarget['visual']): SemanticTarget => {
            const resolved = hits.length > 0 ? resolveTarget('rectangle', 'region', hits) : null;
            return { visual, elements: resolved?.elements ?? [] };
        };
        const itemText = (value: Record<string, unknown>): SemanticTarget['elements'] => [{ value }];
        switch (node.kind) {
            case 'mark': {
                const member = node.members[0];
                const resolved = member ? resolveTarget('click', 'mark', [member.hit]) : null;
                return resolved ?? {
                    visual: { kind: 'mark', role: 'mark' },
                    elements: member
                        ? [associateSemanticElementRenderKeys({ value: member.hit.datum }, [member.hit.datum[INTERACTION_KEY] as string])]
                        : [],
                };
            }
            case 'legend-item': {
                if (!node.legend) return regionTarget({ kind: 'legend', role: 'legend-item' });
                const value: LegendTargetValue = {
                    ...(node.legend.channel ? { channel: node.legend.channel } : {}),
                    ...(node.legend.field ? { field: node.legend.field } : {}),
                    domain: node.legend.domain,
                };
                return resolvedLegendInteractionTarget(value, resolveTarget('click', 'legend-item', [], value));
            }
            case 'axis-label': {
                const axisTarget = node.axis?.discrete && node.item ? resolveAxisTarget(node.item) : null;
                if (axisTarget) return axisTarget;
                if (node.members.length > 0) return regionTarget({ kind: 'axis', role: 'axis-label' });
                return {
                    visual: { kind: 'axis', role: 'axis-label' },
                    elements: itemText({ axis: node.axis?.channel, field: node.axis?.field, value: node.axis?.value, label: node.content }),
                };
            }
            case 'series': return regionTarget({ kind: 'path', role: 'series' });
            case 'panel': return regionTarget({ kind: 'region', role: 'panel' });
            case 'header':
                return node.members.length > 0
                    ? regionTarget({ kind: 'header', role: 'facet-header' })
                    : { visual: { kind: 'header', role: 'view-title' }, elements: itemText({ text: node.content }) };
            case 'axis':
            case 'axis-title':
                return {
                    visual: { kind: 'axis', role: node.kind },
                    elements: itemText({ axis: node.axis?.channel, field: node.axis?.field, text: node.content }),
                };
            case 'legend':
            case 'legend-title':
                return { visual: { kind: 'legend', role: node.kind }, elements: itemText({ text: node.content }) };
            case 'title':
            case 'subtitle':
                return { visual: { kind: 'title', role: node.kind }, elements: itemText({ text: node.content }) };
            case 'headers':
                return { visual: { kind: 'header', role: 'headers' }, elements: itemText({ text: node.content }) };
            case 'chart':
                return { visual: { kind: 'chart', role: 'chart' }, elements: itemText({ chartType, text: node.content }) };
            default:
                return { visual: { kind: 'region', role: node.kind }, elements: itemText({ text: node.content }) };
        }
    };
    const accessiblePoint = (node: AccessibleNode) => node.bounds
        ? { x: (node.bounds.x1 + node.bounds.x2) / 2, y: (node.bounds.y1 + node.bounds.y2) / 2 }
        : undefined;
    const accessibleNavigation = accessibleInteraction?.eventSource.accessibleNavigation
        ? mountAccessibleNavigation({
            container,
            settings: accessibleInteraction.eventSource.accessibleNavigation,
            buildTree: () => buildAccessibleTree({
                root: view.scenegraph()?.root,
                chartType,
                axisFields: plan.axisFields,
                legendFields: plan.legendFields,
                rangeLegendChannels: plan.rangeLegendChannels,
                seriesField: plan.seriesField,
                fields: plan.fields,
                columns: chartColumns(plan.sourceRecords, plan.value),
                temporalFields: plan.temporalProvenanceFields,
                scaleType: (name) => {
                    try {
                        return view.scale(name)?.type;
                    } catch {
                        return undefined;
                    }
                },
                settings: accessibleInteraction.eventSource.accessibleNavigation,
            }),
            coordinateSpace,
            containerLayoutSize,
            present(node, description) {
                const target = accessibleTarget(node);
                void dispatch(accessibleInteraction, {
                    type: 'semantic', source: 'element', phase: 'preview', target,
                    point: accessiblePoint(node), description,
                });
                const keys = target.elements.flatMap(semanticElementRenderKeys);
                if (node.kind === 'legend-item' && node.legend) void setHover(keys, node.legend);
                else if (node.kind === 'axis-label' && node.axis?.discrete) {
                    void setHover(keys, null, { scale: node.axis.scale, value: node.axis.value });
                } else if (node.kind === 'mark' && (node.item?.mark?.marktype === 'line' || node.item?.mark?.marktype === 'area')) {
                    // A point on a line shows the whole line it belongs to, not just the segment it starts.
                    const pathKeys = (node.item.mark.items ?? [])
                        .map((item: any) => item?.datum?.[INTERACTION_KEY])
                        .filter((key: unknown): key is string => typeof key === 'string')
                        .map((key: string) => `${key}${PATH_KEY_SUFFIX}`);
                    void setHover([...keys, ...pathKeys]);
                } else void setHover(keys);
            },
            clear() {
                void dispatch(accessibleInteraction, { type: 'semantic', source: 'element', phase: 'cancel', target: null });
                void setHover([]);
            },
            activate(node) {
                const target = accessibleTarget(node);
                const point = accessiblePoint(node);
                const event = { type: 'semantic', source: 'element', phase: 'commit', target, point } as const;
                const legend = node.kind === 'legend-item' ? node.legend ?? null : null;
                const receivers = legend ? legendClickInteractions
                    : node.kind === 'axis-label' ? node.axis?.discrete ? axisClickInteractions : []
                    : markClickInteractions;
                if (receivers.length === 0) return false;
                return Promise.all(receivers.map((interaction) => dispatch(interaction, event, legend, 'activate-element')))
                    .then(() => true);
            },
        })
        : undefined;

    // Overlays project scenegraph geometry into screen pixels, so every one of
    // them is re-projected whenever the rendered size changes.
    const projectOverlays = (): void => {
        renderPathFocus();
        renderLegendRange();
        // The data overlay first: captions keep off its words where they now stand.
        dataOverlay.sync();
        markupOverlay.sync();
        for (const overlay of annotationOverlays.values()) overlay.sync();
        regionGesture?.sync();
        reorderResetControls.layout();
    };
    const syncOverlays = (): void => {
        projectOverlays();
        accessibleNavigation?.refresh();
    };
    let observedRenderer: Element | undefined;
    // A drag-resize fires per frame, so repeated observations collapse into one pass.
    let syncFrame: number | undefined;
    const scheduleSync = (): void => {
        if (typeof requestAnimationFrame === 'undefined') {
            syncOverlays();
            return;
        }
        if (syncFrame !== undefined) return;
        syncFrame = requestAnimationFrame(() => {
            syncFrame = undefined;
            syncOverlays();
        });
    };
    const resizeObserver = typeof ResizeObserver === 'undefined'
        ? undefined
        : new ResizeObserver(() => scheduleSync());
    // The container catches responsive layout; the renderer catches the chart
    // itself being sized independently of it.
    resizeObserver?.observe(container);
    const observeRenderer = (): void => {
        const renderer = rendererElement(container);
        if (!renderer || renderer === observedRenderer) return;
        if (observedRenderer) resizeObserver?.unobserve(observedRenderer);
        resizeObserver?.observe(renderer);
        observedRenderer = renderer;
    };
    observeRenderer();

    const destroy = (): void => {
        if (clickInteractions.length > 0 || singleSeriesInspectInteractions.length > 0) {
            view.removeEventListener('click', clickHandler);
        }
        if (hoverPresentationInteractions.length > 0) {
            view.removeEventListener('mousemove', hoverHandler);
            view.removeEventListener('mouseout', scheduleHoverClear);
        }
        if (cursorInteractions.length > 0) view.removeEventListener('mousemove', affordanceHandler);
        if (hoverClearTimer !== undefined) clearTimeout(hoverClearTimer);
        if (escapeResets) {
            container.removeEventListener('pointerdown', focusOnPointer, true);
            container.removeEventListener('blur', restoreFocusOutline);
            restoreFocusOutline();
            container.removeEventListener('keydown', resetKeyDown);
        }
        if (keyboardEnabled) {
            container.removeEventListener('keydown', keyboardKeyDown);
            container.removeEventListener('focusout', keyboardFocusOut);
        }
        if (contextInteractions.length > 0) container.removeEventListener('contextmenu', contextHandler);
        if (longPressInteractions.length > 0) {
            cancelLongPress();
            container.removeEventListener('pointerdown', longPressStart, true);
            container.removeEventListener('pointerup', cancelLongPress, true);
            container.removeEventListener('pointermove', longPressMove, true);
            container.removeEventListener('pointercancel', cancelLongPress, true);
        }
        if (doubleInteractions.length > 0) container.removeEventListener('dblclick', doubleHandler);
        cancelPendingDismiss();
        if (clickNoneResets) view.removeEventListener('click', resetOnClick);
        if (doubleClickResets) container.removeEventListener('dblclick', resetOnDoubleClick);
        if (readout) {
            container.removeEventListener('pointermove', readoutMove);
            container.removeEventListener('pointerleave', readoutLeave);
            container.removeEventListener('pointerdown', readoutDown);
            hoverDot.destroy();
            readout.hide();
        }
        if (inspectInteractions.length > 0) {
            container.removeEventListener('pointermove', inspectHandler);
            container.removeEventListener('pointerleave', inspectLeave);
            container.removeEventListener('wheel', inspectWheel);
            container.removeEventListener('contextmenu', inspectContext);
        }
        for (const signal of viewportSignals) view.removeSignalListener(signal, followViewport);
        regionGesture?.destroy();
        navigationGesture?.destroy();
        if (elementDragInteraction) {
            container.removeEventListener('pointerdown', elementDragStart, true);
            container.removeEventListener('pointermove', elementDragMove, true);
            container.removeEventListener('pointerup', elementDragEnd, true);
            container.removeEventListener('pointercancel', elementDragCancel, true);
        }
        focusOverlay.destroy();
        targetFeedbackOverlay.destroy();
        accessibleNavigation?.destroy();
        legendRangeOverlay.destroy();
        for (const overlay of annotationOverlays.values()) overlay.destroy();
        annotationOverlays.clear();
        markupOverlay.destroy();
        inspectGuideOverlay.destroy();
        dragPreviewOverlay.destroy();
        freeformOverlay.destroy();
        restoreAxisStyles();
        dataOverlay.destroy();
        reorderResetControls.destroy();
        viewportResetControl.destroy();
        resizeObserver?.disconnect();
        sceneMotion?.cancel();
        sceneMotion = undefined;
        settleRunning = undefined;
        observedRenderer = undefined;
        if (syncFrame !== undefined && typeof cancelAnimationFrame !== 'undefined') {
            cancelAnimationFrame(syncFrame);
            syncFrame = undefined;
        }
        if (elementDragInteraction || suppressTextSelection) container.style.userSelect = previousUserSelect;
        if (longPressInteractions.length > 0) container.style.touchAction = previousTouchAction;
        if (!regionInteraction && !navigationInteraction) container.style.cursor = previousCursor;
    };
    const mainRows = (updates: Iterable<ChartUpdate>): readonly Record<string, unknown>[] | undefined => {
        let rows: readonly Record<string, unknown>[] | undefined;
        for (const update of updates) {
            for (const op of update.ops) if (op.op === 'set-data' && op.source === 'main') rows = op.value.rows;
        }
        return rows;
    };
    /** Where holding `next` leaves the chart rows it is not built for, hands them on and reports true: the chart keeps what it holds. */
    const outgrown = (next: readonly ChartUpdate[]): boolean => {
        if (!plan.onRebuild || !plan.rebuildsFor) return false;
        const rows = mainRows(next);
        if (rows === mainRows(retainedUpdates.values()) || !plan.rebuildsFor(rows)) return false;
        plan.onRebuild(rows);
        return true;
    };
    const heldWithout = (id: string): ChartUpdate[] =>
        [...retainedUpdates].filter(([held]) => held !== id).map(([, update]) => update);
    const heldWith = (update: ChartUpdate): ChartUpdate[] => (retainedUpdates.has(update.id)
        ? [...retainedUpdates].map(([id, held]) => (id === update.id ? update : held))
        : [...retainedUpdates.values(), update]);
    const clearUpdate = async (id: string, options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<void> => {
        if (outgrown(heldWithout(id))) return;
        if (id === regionInteraction?.id) regionGesture?.reset();
        const previewed = previewUpdates.delete(id);
        if (!retainedUpdates.delete(id) && !previewed) return;
        const transition = commitTransition(options?.transition);
        const { settled } = await renderTransition(transition?.duration ?? 0, transition?.easing);
        await settled;
        notifyChange({ phase: 'commit', source: 'host' });
    };
    const replaceUpdates = async (
        nextUpdates: readonly ChartUpdate[],
        options?: Pick<ChartUpdateApplyOptions, 'transition'>,
    ): Promise<readonly ChartUpdateResult[]> => {
        if (outgrown(nextUpdates)) return nextUpdates.map((update) => resolveUpdate(update, true).result);
        return holdUpdates(nextUpdates, options);
    };
    const holdUpdates = async (
        nextUpdates: readonly ChartUpdate[],
        options?: Pick<ChartUpdateApplyOptions, 'transition'>,
    ): Promise<readonly ChartUpdateResult[]> => {
        retainedUpdates.clear();
        const results: ChartUpdateResult[] = [];
        for (const update of nextUpdates) {
            const resolved = resolveUpdate(update, true);
            const presented = presentUpdate(resolved.update, context());
            retainedUpdates.set(update.id, presented);
            givenRetained.set(update.id, update);
            results.push(resolved.result);
        }
        const transition = commitTransition(options?.transition);
        const { settled } = await renderTransition(transition?.duration ?? 0, transition?.easing);
        await settled;
        notifyChange({ phase: 'commit', source: 'host' });
        return results;
    };
    // From the first frame the title stands at its resting layout, so a first preview cannot move it.
    void settleLayout();
    return {
        getInteractionContext: context,
        onChange: (listener) => {
            changeListeners.add(listener);
            return () => changeListeners.delete(listener);
        },
        reportChange: notifyChange,
        applyUpdate: async (update, options) => {
            const phase = options?.phase ?? 'commit';
            const source = options?.source ?? 'host';
            if (phase === 'cancel') {
                if (previewUpdates.delete(update.id)) await renderUpdates();
                notifyChange({ phase, source, interactionId: options?.interactionId });
                return { status: 'applied', resolvedTargets: 0, unresolvedTargets: [], unsupportedOps: [] };
            }
            if (phase === 'preview') {
                const result = await storeUpdate(update, previewUpdates, null, { ...options, transition: undefined });
                notifyChange({ phase, source, interactionId: options?.interactionId });
                return result;
            }
            // An update the chart already holds, as it holds it, changes nothing: no render, no motion.
            const key = updateKey(update);
            const held = heldHostUpdates.get(update.id);
            if (key !== undefined && held && held.key === key && retainedUpdates.get(update.id) === held.presented
                && !previewUpdates.has(update.id)) {
                return held.result;
            }
            if (outgrown(heldWith(update))) return resolveUpdate(update, true).result;
            previewUpdates.delete(update.id);
            const transition = commitTransition(options?.transition);
            const result = await storeUpdate(update, retainedUpdates, null, { ...options, transition });
            const presented = retainedUpdates.get(update.id);
            if (key !== undefined && presented) heldHostUpdates.set(update.id, { key, presented, result });
            notifyChange({ phase, source, interactionId: options?.interactionId });
            return result;
        },
        setUpdates: replaceUpdates,
        getHeldUpdates: () => [...retainedUpdates].map(([id, held]) => {
            const given = canvasInteractions.some((interaction) => interaction.id === id) ? givenRetained.get(id) : undefined;
            // A window the chart let go of since is not the reader's any more.
            const ops = given?.ops.filter((op) => op.op !== 'set-viewport' || hasViewportOp(held)) ?? [];
            return given && ops.length > 0 ? { id, reader: { ...given, ops } } : { id };
        }),
        getShownRows: () => renderedDataRows,
        takeHeldUpdates: (updates, from) => {
            windowsCarried = true;
            carriedRows = from;
            return holdUpdates(updates, { transition: { duration: 0 } });
        },
        clearUpdate,
        reveal,
        rerender: renderUpdates,
        refresh: () => {
            observeRenderer();
            syncOverlays();
            // A new room is a new resting layout.
            void settleLayout();
        },
        destroy,
    };
}

const orderKey = (value: unknown): string => (value instanceof Date ? String(value.getTime()) : String(value));

/**
 * A held order applied to the categories drawn now: those it lists that are still present, in its
 * order, then any it does not list, in the order the rows bring them. Without rows to read, the
 * order stands as given.
 */
export function orderWithin(order: readonly unknown[], present: readonly unknown[]): unknown[] {
    const drawn = new Map<string, unknown>();
    for (const value of present) if (value !== undefined && !drawn.has(orderKey(value))) drawn.set(orderKey(value), value);
    if (drawn.size === 0) return [...order];
    const listed = order.filter((value) => drawn.has(orderKey(value))).map((value) => drawn.get(orderKey(value)));
    const kept = new Set(listed.map(orderKey));
    return [...listed, ...[...drawn.values()].filter((value) => !kept.has(orderKey(value)))];
}

import type {
    ChartUpdate,
    InteractionContext,
    NavigationDomainGuard,
    SemanticElement,
    SemanticTargetSelector,
} from '../core/interaction-contracts';
import type { InteractionEventSource, NavigationResetGesture } from './triggers';
export type { NavigationResetGesture } from './triggers';
import { NAVIGATION_RESET, NO_RESET, SELECTION_RESET, normalizeResetGestures, type InteractionResetGesture } from './reset';
import type { InteractionPresetType } from '../core/interaction-spec';
import { validateTransition } from './transition';
import type { ChartUpdateTransition } from './types';
import type { AccessibleNavigationSection, InspectIndexShow, InspectMode } from './triggers';
import type { InspectGuideOptions, RegionGuideOptions } from './guides';
import type { InteractionAffordanceTarget, InteractionAffordances } from './affordances';
import type {
    NavigationAxes,
} from './language/events';
import {
    createBrushInteraction,
    createBrushZoomInteraction,
    createAngularBrushInteraction,
    createAxisHighlightInteraction,
    createClickAnnotateInteraction,
    createClickGroupFocusInteraction,
    createClickHighlightInteraction,
    CLICK_HIGHLIGHT_AFFORDANCE_TARGET,
    CLICK_HIGHLIGHT_DEFAULT_TARGETS,
    createContextActivateInteraction,
    createDoubleActivateInteraction,
    createInspectInteraction,
    createInspectIndexInteraction,
    createLongPressInteraction,
    createLassoSelectInteraction,
    createLegendToggleInteraction,
    createSelectInteraction,
    createNavigateInteraction,
    createDragReorderInteraction,
    createLinkedBrushInteraction,
    createHoverGroupFocusInteraction,
    createAccessibleNavigationInteraction,
} from './presets';
import type { CanvasInteractionEvent } from './language/events';
export type {
    ChartUpdatePresenter,
    ChartCategoryWindow,
    ChartHiddenValue,
    ChartState,
    ChartStateEntry,
    InteractionContext,
    NavigationDomainGuard,
    NavigationRequest,
    NavigationUpdate,
    RenderHit,
    SemanticElement,
    SemanticTarget,
} from '../core/interaction-contracts';

export interface FlintInteractionEventDetail {
    chartId: string;
    interactionId: string;
    timestamp: number;
    transactionId?: string;
    event: CanvasInteractionEvent;
}

export type {
    AxisProjection,
    CanvasInteractionAction,
    CanvasInteractionEvent,
    DomainCoordinate,
    DomainGeometry,
    PlotGeometry,
} from './language/events';

export type {
    ElementInteractionEvent,
    InteractionModifiers,
    InteractionPhase,
    NavigationAxes,
    NavigationInteractionEvent,
    NavigationOperation,
    PlotPoint,
    PlotAngularSector,
    PlotPolygon,
    PlotRect,
    RegionAxis,
    RegionOperation,
    RegionInteractionEvent,
    SemanticInteractionEvent,
} from './language/events';

export type {
    AnnotationCandidate,
    AnnotationConnection,
    AnnotationConnectorAnchor,
    AnnotationSpec,
    NoteTextStyle,
    HighlightStyle,
    ChartOverlaySpec,
    EnclosureAnnotationSpec,
    ReferenceAnnotationSpec,
    RegionAnnotationSpec,
    ChartUpdate,
    ChartUpdateOp,
    OverlayFieldEncoding,
    OverlayMark,
    OverlayStyleSpec,
    StyleSpec,
    SemanticTargetRef,
    SemanticTargetSelector,
    UpdateDomain,
    UpdateTarget,
} from './language/updates';

export interface CanvasInteractionDef {
    readonly id: string;
    /**
     * Set by the spec resolver (`'spec'`) or by the mount for a behaviour every chart has
     * (`'baseline'`, which gives way silently to anything the spec or the code asks for). A
     * definition made in code has no origin.
     */
    readonly origin?: 'spec' | 'baseline';
    /** The preset that made this definition; admission reads its requirements from the registry. */
    readonly preset?: InteractionPresetType;
    /** The options the preset was made with, so a host can tell two definitions with one id apart. */
    readonly presetOptions?: Readonly<object>;
    /** Gestures that return this interaction to its neutral state, normalised by the factory. Absent on presets that retain nothing. */
    readonly reset?: readonly InteractionResetGesture[];
    /** Drops state the preset keeps outside the chart's retained updates, when a reset gesture fires. */
    onReset?(): void;
    readonly eventSource: InteractionEventSource;
    /**
     * The kinds of hit this interaction affords the reader, each with the cursor and hover
     * that signal it. The runtime sends a hit only to the interactions that afford its kind.
     */
    readonly affordances: InteractionAffordances;
    /** A copy that affords fewer targets, or null when none remain. */
    withoutAffordances?(drop: readonly InteractionAffordanceTarget[]): CanvasInteractionDef | null;
    /** Retained updates from interactions in the same group replace one another. */
    readonly retainedStateGroup?: string;
    readonly navigationDomainGuard?: NavigationDomainGuard;
    /** How long this interaction's committed changes animate, its resets included; absent takes the chart's. */
    readonly transition?: ChartUpdateTransition;
    handle?(event: CanvasInteractionEvent, context: InteractionContext): ChartUpdate | null;
}

export interface ExternalInteractionDef<TPayload = unknown> {
    readonly id: string;
    readonly external: true;
    /** How long the changes this interaction commits animate; absent takes the chart's. */
    readonly transition?: ChartUpdateTransition;
    handle(payload: TPayload, context: InteractionContext): ChartUpdate | null;
}

export type InteractionDef = CanvasInteractionDef | ExternalInteractionDef<unknown>;

export function externalInteraction<TPayload>(definition: {
    id: string;
    transition?: ChartUpdateTransition | false;
    handle(payload: TPayload, context: InteractionContext): ChartUpdate | null;
}): ExternalInteractionDef<TPayload> {
    const { transition, ...rest } = definition;
    const validated = validateTransition(`externalInteraction "${definition.id}"`, transition);
    return { ...rest, ...(validated ? { transition: validated } : {}), external: true };
}

/** The option every preset takes: how long the changes it commits animate. */
export interface TransitionOption {
    /** How this interaction's committed changes animate, its reset included: how long, and with which easing. Defaults to the chart's transition; `false` or `{ duration: 0 }` jumps. */
    transition?: ChartUpdateTransition | false;
}

export function isCanvasInteraction(interaction: InteractionDef): interaction is CanvasInteractionDef {
    return !('external' in interaction);
}

export function isExternalInteraction(interaction: InteractionDef): interaction is ExternalInteractionDef<unknown> {
    return 'external' in interaction;
}

export type GroupBy =
    | string
    | readonly string[];

export interface AxisHighlightOptions extends TransitionOption {
    id?: string;
    /** Limits the preset to one axis; both discrete axes when unset. */
    axis?: 'x' | 'y';
    /** Defaults to 'click'. */
    event?: 'hover' | 'click';
    dimOpacity?: number;
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export type ClickHighlightTarget = 'mark' | 'legend' | 'discreteAxis';

export interface ClickHighlightOptions extends TransitionOption {
    id?: string;
    dimOpacity?: number;
    /** Semantic surfaces activated by this preset. Defaults to all three targets. */
    targets?: readonly ClickHighlightTarget[];
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export interface ClickGroupFocusOptions extends TransitionOption {
    id?: string;
    dimOpacity?: number;
    groupBy?: GroupBy;
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export interface ClickAnnotateOptions extends TransitionOption {
    id?: string;
    dimOpacity?: number;
    format?: (element: SemanticElement, context: InteractionContext) => string;
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export interface LinkedBrushOptions extends SelectOptions {
    groupBy: GroupBy;
    /** Defaults to 'rectangle'. A lasso has no stateful mode: its freehand region ends at the commit. */
    brush?: 'rectangle' | 'lasso';
}

export interface HoverGroupFocusOptions extends TransitionOption {
    id?: string;
    groupBy: string | readonly string[];
    /**
     * How the hovered group stands out. 'highlight' gives it its mark's hover cue and leaves the
     * other groups as drawn; 'spotlight' also dims the other groups to `dimOpacity`; 'auto'
     * highlights a group drawn as a line and spotlights points, bars, and slices.
     * Defaults to 'auto'.
     */
    emphasis?: 'auto' | 'highlight' | 'spotlight';
    /** The other groups' opacity under 'spotlight'. Defaults to 0.25. */
    dimOpacity?: number;
    /** Nearest-mark hover radius in renderer pixels. Defaults to 8. */
    tolerance?: number;
}

export interface SelectOptions extends TransitionOption {
    id?: string;
    /** The marks the region lists: those it touches, or only those it contains. Defaults to 'intersect'. */
    match?: 'intersect' | 'contain';
    dimOpacity?: number;
    /** Transient region shown during the gesture; false disables visual feedback. */
    guide?: RegionGuideOptions | false;
    /** 'stateful' keeps the region on screen and editable after the drag. Defaults to 'ephemeral'. */
    mode?: 'ephemeral' | 'stateful';
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export type BrushOptions = SelectOptions;

export type AngularBrushOptions = SelectOptions;

/** A lasso has no stateful mode: its freehand region ends at the commit. */
export type LassoSelectOptions = Omit<SelectOptions, 'mode'>;

export interface LegendToggleOptions extends TransitionOption {
    id?: string;
    mutedOpacity?: number;
    /** Hidden series are a setting, so nothing resets them unless this list says so. */
    reset?: readonly InteractionResetGesture[];
}

export interface ContextActivateOptions extends TransitionOption {
    id?: string;
}

export interface InspectOptions extends TransitionOption {
    id?: string;
    /** The axes the pointer reads, with an optional comparison per axis. Defaults to 'xy'. */
    mode?: InspectMode;
    /** Ordered modes cycled by wheel or context-menu gestures; mode is included automatically. */
    cycle?: readonly InspectMode[];
    /** Hit tolerance as a plot-size fraction. Defaults to 0.02 for XY and 0.01 otherwise. */
    tolerance?: number;
    /** Transient guide shown while inspecting; false disables visual feedback. */
    guide?: InspectGuideOptions | false;
    selector?: SemanticTargetSelector;
    dimOpacity?: number;
}

export interface InspectIndexOptions extends TransitionOption {
    id?: string;
    /** The axis an index slice is read along. Defaults to the chart's index axis: the temporal one, else the discrete one beside a measure, else x. */
    axis?: 'x' | 'y';
    /** Near-axis acquisition radius as a plot-size fraction. Defaults to 0.01. */
    tolerance?: number;
    /** Which series to present: all, the first series, or a preferred initial series. */
    show?: InspectIndexShow;
    /** Record field identifying a series; single-series policies switch through the legend. */
    seriesBy?: string;
    /** Show compact series-colored labels on value guides inside the plot. Defaults to true. */
    displayValue?: boolean;
    guide?: InspectGuideOptions | false;
    selector?: SemanticTargetSelector;
    /** Releases a locked series. Defaults to ['escape']. */
    reset?: readonly InteractionResetGesture[];
}

export interface BrushZoomOptions extends TransitionOption {
    id?: string;
    /** Defaults to 'xy'. */
    axes?: 'x' | 'y' | 'xy';
    guide?: RegionGuideOptions | false;
    /** Returns the viewport to the full frame. Defaults to ['double-click', 'escape']. */
    reset?: readonly InteractionResetGesture[];
}

export interface LongPressOptions extends TransitionOption {
    id?: string;
    /** Defaults to 500. */
    holdMs?: number;
    dimOpacity?: number;
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export interface DoubleActivateOptions extends TransitionOption {
    id?: string;
    dimOpacity?: number;
    /** Gestures that return this interaction to its neutral state. */
    reset?: readonly InteractionResetGesture[];
}

export interface NavigateOptions extends TransitionOption {
    id?: string;
    /** 'available' navigates every axis the chart confirms. Defaults to 'available'. */
    axes?: NavigationAxes | 'available';
    /** Defaults to true. */
    pan?: boolean;
    /** Defaults to true. */
    zoom?: boolean;
    /** Defaults to 0.002. */
    wheelSensitivity?: number;
    domainGuard?: Partial<NavigationDomainGuard>;
    /** Returns the viewport to the full frame. Defaults to ['double-click']. */
    reset?: readonly NavigationResetGesture[];
}

export interface AccessibleNavigationOptions extends TransitionOption {
    id?: string;
    /** Dim the marks outside the focused element, as a click highlight does. Defaults to true. */
    emphasis?: boolean;
    dimOpacity?: number;
    /** Show a visible caption naming the focused element and its content. Defaults to true. */
    caption?: boolean;
    /** The chart parts the walk reaches, in reading order. Defaults to every section. */
    sections?: readonly AccessibleNavigationSection[];
    /** The most data fields read out for one mark. Defaults to 8. */
    maxFields?: number;
}

export interface DragReorderOptions extends TransitionOption {
    id?: string;
    /** The order is a setting, so nothing resets it unless this list says so. */
    reset?: readonly InteractionResetGesture[];
}

function asPreset(type: InteractionPresetType, definition: CanvasInteractionDef, options: { id?: string } & TransitionOption): CanvasInteractionDef {
    const { id: _id, ...presetOptions } = options;
    const transition = validateTransition(`${type}()`, options.transition);
    return { ...definition, preset: type, presetOptions, ...(transition ? { transition } : {}) };
}

/** Attaches the normalised reset list; presets that retain nothing never pass through here. */
function withReset(
    definition: CanvasInteractionDef,
    reset: readonly InteractionResetGesture[] | undefined,
    fallback: readonly InteractionResetGesture[],
): CanvasInteractionDef {
    return { ...definition, reset: normalizeResetGestures(reset, fallback) };
}

export function clickHighlight(options: ClickHighlightOptions = {}): CanvasInteractionDef {
    return {
        ...asPreset('click-highlight', withReset(createClickHighlightInteraction(options), options.reset, SELECTION_RESET), options),
        withoutAffordances(drop) {
            const remaining = (options.targets ?? CLICK_HIGHLIGHT_DEFAULT_TARGETS)
                .filter((target) => !drop.includes(CLICK_HIGHLIGHT_AFFORDANCE_TARGET[target]));
            return remaining.length > 0 ? clickHighlight({ ...options, targets: remaining }) : null;
        },
    };
}

export function axisHighlight(options: AxisHighlightOptions = {}): CanvasInteractionDef {
    return asPreset('axis-highlight', withReset(createAxisHighlightInteraction(options), options.reset, SELECTION_RESET), options);
}

export function clickGroupFocus(options: ClickGroupFocusOptions = {}): CanvasInteractionDef {
    return asPreset('click-group-focus', withReset(createClickGroupFocusInteraction({
        id: options.id ?? 'click-group-focus',
        dimOpacity: options.dimOpacity,
        groupBy: options.groupBy,
    }), options.reset, SELECTION_RESET), options);
}

export function clickAnnotate(options: ClickAnnotateOptions = {}): CanvasInteractionDef {
    return asPreset('click-annotate', withReset(createClickAnnotateInteraction(options), options.reset, SELECTION_RESET), options);
}

export function linkedBrush(options: LinkedBrushOptions): CanvasInteractionDef {
    return asPreset('linked-brush', withReset(createLinkedBrushInteraction(options), options.reset, SELECTION_RESET), options);
}

export function hoverGroupFocus(options: HoverGroupFocusOptions): CanvasInteractionDef {
    return asPreset('hover-group-focus', createHoverGroupFocusInteraction({ ...options, id: options.id ?? 'hover-group-focus' }), options);
}

export function select(options: SelectOptions = {}): CanvasInteractionDef {
    return asPreset('select', withReset(createSelectInteraction(options), options.reset, SELECTION_RESET), options);
}

export function lassoSelect(options: LassoSelectOptions = {}): CanvasInteractionDef {
    return asPreset('lasso-select', withReset(createLassoSelectInteraction(options), options.reset, SELECTION_RESET), options);
}

export function legendToggle(options: LegendToggleOptions = {}): CanvasInteractionDef {
    return asPreset('legend-toggle', withReset(createLegendToggleInteraction(options), options.reset, NO_RESET), options);
}

export function contextActivate(options: ContextActivateOptions = {}): CanvasInteractionDef {
    return asPreset('context-activate', createContextActivateInteraction(options), options);
}

export function inspect(options: InspectOptions = {}): CanvasInteractionDef {
    return asPreset('inspect', createInspectInteraction(options), options);
}

export function inspectIndex(options: InspectIndexOptions = {}): CanvasInteractionDef {
    return asPreset('inspect-index', withReset(createInspectIndexInteraction(options), options.reset, ['escape']), options);
}

export function brushZoom(options: BrushZoomOptions = {}): CanvasInteractionDef {
    return asPreset('brush-zoom', withReset(createBrushZoomInteraction(options), options.reset, ['double-click', 'escape']), options);
}

export function longPress(options: LongPressOptions = {}): CanvasInteractionDef {
    return asPreset('long-press', withReset(createLongPressInteraction(options), options.reset, SELECTION_RESET), options);
}

export function doubleActivate(options: DoubleActivateOptions = {}): CanvasInteractionDef {
    return asPreset('double-activate', withReset(createDoubleActivateInteraction(options), options.reset, SELECTION_RESET), options);
}

export function brushX(options: BrushOptions = {}): CanvasInteractionDef {
    return asPreset('brush-x', withReset(createBrushInteraction('x', options), options.reset, SELECTION_RESET), options);
}

export function brushY(options: BrushOptions = {}): CanvasInteractionDef {
    return asPreset('brush-y', withReset(createBrushInteraction('y', options), options.reset, SELECTION_RESET), options);
}

/** Select an angular interval on a polar chart. */
export function brushAngle(options: AngularBrushOptions = {}): CanvasInteractionDef {
    return asPreset('brush-angle', withReset(createAngularBrushInteraction(options), options.reset, SELECTION_RESET), options);
}

export function navigate(options: NavigateOptions = {}): CanvasInteractionDef {
    const definition = createNavigateInteraction(options);
    // Mirrors the trigger's normalised list.
    return asPreset('navigate', { ...definition, reset: definition.eventSource.reset ?? NAVIGATION_RESET }, options);
}

export function dragReorder(options: DragReorderOptions = {}): CanvasInteractionDef {
    return asPreset('drag-reorder', withReset(createDragReorderInteraction(options), options.reset, NO_RESET), options);
}

/**
 * Walk the whole chart from the keyboard: titles, axes and their labels, legends
 * and their entries, facet headers, series, and every mark. Each step says what
 * the element is and what it represents, and emphasises the data behind it.
 */
export function accessibleNavigation(options: AccessibleNavigationOptions = {}): CanvasInteractionDef {
    return asPreset('accessible-navigation', createAccessibleNavigationInteraction(options), options);
}

export function normalizeInteractions(
    interactions: readonly InteractionDef[] | undefined,
): readonly InteractionDef[] {
    const normalized = [...(interactions ?? [])];
    const ids = new Set<string>();
    for (const interaction of normalized) {
        if (ids.has(interaction.id)) throw new Error(`Duplicate interaction id: "${interaction.id}".`);
        ids.add(interaction.id);
    }
    return normalized;
}
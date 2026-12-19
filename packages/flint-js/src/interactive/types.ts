import type { CategoryViewport, ChartAssemblyInput, ChartWarning } from '../core/types';
import type { ChartState, FlintInteractionEventDetail, InteractionContext, InteractionDef, SemanticTarget } from './interactions';
import type { CanvasInteractionAction, CanvasInteractionEvent } from './language/events';
import type { ChartUpdate, ChartUpdateResult } from './language/updates';
import type { AssistedTargetingOptions, ChartTransition, ChartUpdateTransition, InteractionDefaults } from '../core/interaction-spec';

export type { ChartTransition, ChartUpdateTransition, TransitionEasing } from '../core/interaction-spec';
import type { InteractionResetGesture } from './reset';
import type { VegaInteractiveRendererOptions } from '../vegalite/interactive';
import type { EChartsInteractiveRendererOptions } from '../echarts/interactive';
import type { FrameScene, MorphScene } from './morph';

export type {
    AssistedTargetingOptions,
    TargetDetailsOptions,
    TargetFeedbackOptions,
} from '../core/interaction-spec';

export type ViewportChannel = 'x' | 'y';
export type ViewportState = Partial<Record<ViewportChannel, number>>;

export interface ViewportGeometry {
    offset: number;
    extent: number;
    /**
     * Where the chart keeps room for a horizontal rail inside its own drawing, in px from its top:
     * under the axis, above a source line at the foot. Undefined: the rail goes below the chart.
     */
    railTop?: number;
}

export type ChartUpdateComposition = 'auto';

export interface ChartUpdateApplyOptions {
    composition?: ChartUpdateComposition;
    /** How this call's change animates, ahead of the interaction's and the chart's; `false` jumps. */
    transition?: ChartUpdateTransition | false;
    /** The external interaction behind the update, reported as the change's `interactionId`. */
    interactionId?: string;
    /** Who asked for the update, reported as the change's `source`. Defaults to `host`. */
    source?: ChartChangeSource;
    /**
     * Where the update stands, as a reader's gesture does. `preview` shows it at once and
     * replaces the last preview with its id; `commit` keeps it and animates; `cancel` drops the
     * preview with its id. Defaults to `commit`.
     */
    phase?: ChartChangePhase;
}

export type ChartChangePhase = 'preview' | 'commit' | 'cancel';

/** Who started a change: a reader's gesture on the chart, or the host's code. */
export type ChartChangeSource = 'reader' | 'host';

/** The parts of `ChartState` a change can move. */
export type ChartStateFacet = 'selected' | 'hidden' | 'viewport' | 'windows' | 'categoryOrder' | 'annotations' | 'filters';

/** One change to what the chart shows, reported after the render only when the state differs. */
export interface ChartChange {
    /** `preview` while a gesture runs, `commit` for a committed change, `cancel` when a gesture ends with none. */
    phase: ChartChangePhase;
    /** `host` for `updates`, `applyUpdate`, `clearUpdate` and `dispatch`. */
    source: ChartChangeSource;
    changed: readonly ChartStateFacet[];
    /** The interaction behind the change: a reader's gesture, or an external interaction run by `dispatch`. */
    interactionId?: string;
    action?: CanvasInteractionAction;
    /** The gesture's own hit: the hovered point, or the marks at an inspected index. */
    target?: SemanticTarget | null;
    /** The gesture's geometry: a brushed range, an index value, or the viewport after a move. */
    geometry?: CanvasInteractionEvent['geometry'];
    /**
     * The reset gesture a reader made: a click on nothing, Escape, or a double-click. Reported even
     * when the chart held nothing to reset, so a host that shows a selection of its own can let it go.
     */
    reset?: InteractionResetGesture;
    state: ChartState;
    previous: ChartState;
}

/** What a renderer reports before the state comparison fills in `changed` and `previous`. */
export type ChartChangeReport = Omit<ChartChange, 'changed' | 'previous'>;

/** What the chart's layout plan decided, as far as a host reads it. */
/** A box in pixels from the top left of the drawn chart. */
export interface LayoutBox {
    x: number;
    y: number;
    width: number;
    height: number;
}

export interface ChartLayout {
    /** The plot box in pixels: the data area, inside axes, legend and titles; only on a chart that draws one plot. */
    plot?: { width: number; height: number };
    /**
     * Each view the chart draws, as drawn: a plot, a column of text, a tile or a theme's rule, in
     * draw order (facet panels row by row). Read from the rendered chart, so it follows filters,
     * resizes and zoom.
     */
    views?: Array<{ role: 'plot' | 'text' | 'tile' | 'rule'; box: LayoutBox }>;
    /** The box the views take with their axes and headers, without the title and keys. */
    block?: LayoutBox;
}

/** An update a chart holds: its id, and where its reader made it on the chart, the update as it was given. */
export interface HeldUpdate {
    readonly id: string;
    readonly reader?: ChartUpdate;
}

/** The axes a chart holds across the rows it steps through, and those it lets follow each step because the steps differ too far. */
export interface HeldAxes {
    held: readonly ('x' | 'y')[];
    /** `version` names the chart's version field where its plan released the axis, not a control's steps. */
    released: readonly { channel: 'x' | 'y'; field?: string; ratio: number; version?: string }[];
    /** Whether the chart reads measures against scales of their own (a panel's, a table column's), which follow each step. */
    own: boolean;
}

export interface InteractiveRenderer {
    /** The layout the chart was drawn with, where the backend plans one. */
    readonly layout?: ChartLayout;
    viewports: CategoryViewport[];
    /** Admission warnings from the mount: spec interactions the chart could not honour. */
    readonly warnings?: readonly ChartWarning[];
    /** The windows over the rows now shown; a renderer that has it lets a filter narrow what the rail scrolls. */
    getViewports?(): CategoryViewport[];
    setViewports(starts: ViewportState): void | Promise<void>;
    getViewportGeometry?(channel: ViewportChannel): ViewportGeometry | undefined;
    getInteractionContext?(): InteractionContext;
    getState?(): ChartState;
    onChange?(listener: (change: ChartChange) => void): () => void;
    resize?(size: { width: number; height: number }): void | Promise<void>;
    /** Lays the chart out again for the room in place; false when the new layout needs a new mount. */
    relayout?(size: { width?: number; height?: number }): Promise<boolean>;
    /** Re-project overlays after the host rescales the chart in a way CSS cannot report. */
    refresh?(): void;
    applyUpdate?(update: ChartUpdate, options?: ChartUpdateApplyOptions): Promise<ChartUpdateResult>;
    setUpdates?(updates: readonly ChartUpdate[], options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<readonly ChartUpdateResult[]>;
    clearUpdate?(id: string, options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<void>;
    /** What the chart holds, in the order it applies: each update's id, and a reader's own update as it was given. */
    getHeldUpdates?(): readonly HeldUpdate[];
    /** The rows the chart shows now, which a chart built in its place compares its own with. */
    getShownRows?(): readonly Record<string, unknown>[] | undefined;
    /** Holds the updates of the chart this one is built to replace, in their order, for the rows it is built for; `from` is the rows that chart showed. */
    takeHeldUpdates?(updates: readonly ChartUpdate[], from?: readonly Record<string, unknown>[]): Promise<readonly ChartUpdateResult[]>;
    /**
     * Rules the measure axes for every set of rows the chart steps through, so they hold from one
     * step to the next; with none, each axis follows the rows it is sent again.
     */
    holdAxes?(frames: readonly (readonly Record<string, unknown>[])[] | undefined): HeldAxes;
    /** Shows the first paint of a chart that mounted in its empty state; resolves when it has. */
    reveal?(): Promise<void>;
    /**
     * True where the renderer plans its whole input for the rows it shows: rows it is built again
     * for are handed to `mount` as `rows`, and it asks through `onRebuild` for a chart built for
     * rows it is left with.
     */
    readonly plansRows?: boolean;
    /** What the chart draws, for a morph to another chart. */
    morphScene?(): MorphScene | undefined;
    /** Everything the chart draws, as parts another layer can draw, for a change of chart. */
    frameScene?(): FrameScene | undefined;
    /** Stops drawing while another layer draws the chart's parts. */
    setDrawnHidden?(hidden: boolean): void;
    destroy(): void;
}

export interface InteractiveRendererAdapter {
    /**
     * `reveal` mounts the chart in its empty state where its transition asks for a first paint; `renderer.reveal()` then shows it.
     * `rows` are the rows the chart first shows where a filter narrows the input's, so it is built for them.
     * `frames` are the sets of rows a playing field steps through, whose measure axes the chart holds (see `holdAxes`).
     * `onRebuild` takes the rows the chart holds (the input's where undefined) once a change leaves
     * it rows it is not built for; the chart keeps what it drew, and the caller mounts one for those rows.
     * `size` is the room the chart lays out for, in place of the one it was first given.
     */
    mount(
        container: HTMLElement,
        input: ChartAssemblyInput,
        options?: {
            reveal?: boolean;
            size?: { width?: number; height?: number };
            rows?: readonly Record<string, unknown>[];
            frames?: readonly (readonly Record<string, unknown>[])[];
            onRebuild?(rows: readonly Record<string, unknown>[] | undefined): void;
        },
    ): Promise<InteractiveRenderer>;
}

export interface InteractiveChartSurfaceOptions {
    className?: string;
    ariaLabel?: string;
    chartId?: string;
    updates?: readonly ChartUpdate[];
    interactions?: readonly InteractionDef[];
    /** Presets assist by default; false disables it and maxDistance overrides eligible presets. */
    assistedTargeting?: boolean | AssistedTargetingOptions;
    keyboardTargeting?: boolean;
    /** The baseline every chart has: a nearest-mark tooltip, a legend click that dims, a dense chart's zoom. Defaults to on. */
    defaults?: InteractionDefaults;
    /** Warnings known before the mount; the surface reports them with the mount's own. */
    warnings?: readonly ChartWarning[];
    /** How every committed change animates unless an interaction or a call names its own, and whether the first paint does. Defaults to 300 ms; `false` jumps. */
    transition?: ChartTransition | false;
    /** True where the chart takes the place of one already on screen (a remount), so its first paint does not play again. */
    replaces?: boolean;
}

export type InteractiveBackend = 'vegalite' | 'echarts' | 'chartjs' | 'plotly';

/**
 * Each backend's interactive renderer factory, as `flint-chart/<backend>/interactive` exports it
 * (`createVegaInteractiveRenderer`, `createEChartsInteractiveRenderer`,
 * `createChartjsInteractiveRenderer`, `createPlotlyInteractiveRenderer`). A factory given here is
 * used in place of the one the entry would load, so an app bundles only the backends it imports.
 */
export interface InteractiveRenderers {
    vegalite?: (options?: VegaInteractiveRendererOptions) => InteractiveRendererAdapter;
    echarts?: (options?: EChartsInteractiveRendererOptions) => InteractiveRendererAdapter;
    chartjs?: () => InteractiveRendererAdapter;
    plotly?: () => InteractiveRendererAdapter;
}

/** How an entry loads each backend's renderer factory when the host passes none. */
export type InteractiveRendererLoaders = {
    [B in InteractiveBackend]?: () => Promise<NonNullable<InteractiveRenderers[B]>>;
};

export interface BuildInteractiveChartOptions extends InteractiveChartSurfaceOptions {
    backend: InteractiveBackend;
    renderer?: 'canvas' | 'svg';
    expressionInterpreter?: unknown;
    background?: string;
    /**
     * Whether a chart with no interactions and no updates still mounts the update runtime,
     * so `applyUpdate` and `setUpdates` work later. Default `true`. With `false` such a chart
     * renders static and its updates resolve as `unsupported`. Any interaction or update mounts it.
     */
    semanticUpdates?: boolean;
    /**
     * The room the host gives the chart, in pixels. It becomes the spec's `canvasSize`
     * ceiling on the sides given, so the chart lays out for that room.
     */
    availableSize?: { width?: number; height?: number };
    /**
     * Renderer factories to draw with, by backend, in place of the ones the entry loads. With
     * `flint-chart/react/<backend>` (or `flint-chart/interactive/<backend>`) only that backend is
     * loaded; pass another here to draw with it too.
     */
    renderers?: InteractiveRenderers;
}

export interface InteractiveChartSurface {
    readonly element: HTMLElement;
    readonly chartId: string;
    readonly ready: Promise<void>;
    /** The interactions mounted on the chart: those of its `interaction_spec`, then those passed in code. */
    readonly interactions?: readonly InteractionDef[];
    /** Every warning about this chart's interactions, once the mount has settled. Never rejects. */
    readonly warnings: Promise<readonly ChartWarning[]>;
    /**
     * The layout the chart is drawn with now, following filters and resizes. `plot` is the planned
     * plot on a chart that draws one plot at that size; `views` and `block` are read from what the
     * chart drew. Undefined before the mount, on a chart with a category rail, and on backends that
     * do not report one; a static compile reports sizes only, in its plan.
     */
    readonly layout: ChartLayout | undefined;
    getViewportState(): ViewportState;
    setViewport(channel: ViewportChannel, start: number): void;
    /**
     * Runs an external interaction; `options.phase` marks a change still in progress, as `applyUpdate`
     * does, and `options.transition` animates this call, ahead of the interaction's own.
     */
    dispatch(
        interactionId: string,
        payload: unknown,
        options?: Pick<ChartUpdateApplyOptions, 'phase' | 'transition'>,
    ): Promise<ChartUpdateResult | null>;
    applyUpdate(update: ChartUpdate, options?: ChartUpdateApplyOptions): Promise<ChartUpdateResult>;
    setUpdates(updates: readonly ChartUpdate[], options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<readonly ChartUpdateResult[]>;
    clearUpdate(id: string, options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<void>;
    /**
     * Draws a new input in place, keeping this surface and its element. The host's updates and
     * the filters carry over; a reader's selections, hidden series and zoom start afresh. Marks
     * that name the same elements in both charts morph into each other and the rest cross-fades,
     * over `transition` (the chart's by default). `interaction_spec` must not change.
     */
    setInput(input: ChartAssemblyInput, options?: Pick<ChartUpdateApplyOptions, 'transition'>): Promise<void>;
    /** What the chart shows now, previews included; undefined before the mount or after destroy. */
    getState(): ChartState | undefined;
    /** Hears every change to what the chart shows, after the render; returns the unsubscribe. */
    onChange(callback: (change: ChartChange) => void): () => void;
    /** Hears every gesture event, whether or not it changes the chart; returns the unsubscribe. */
    onInteraction(callback: (detail: FlintInteractionEventDetail) => void): () => void;
    refresh(): void;
    /**
     * Lays the chart out again for the room it is given, keeping what it shows: selections,
     * filters, zoom and updates. Where the layout for that room is built differently (more or
     * fewer marks, axes or keys), the chart is built again for it and takes what the one on screen
     * held. Resolves false when it cannot be (a chart that scrolls its categories); the host then
     * mounts the chart again with `availableSize`.
     */
    relayout(size: { width?: number; height?: number }): Promise<boolean>;
    destroy(): void;
}
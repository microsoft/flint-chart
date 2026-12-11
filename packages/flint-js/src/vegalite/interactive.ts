import type { ViewNode } from '../core/views';
import { applyCategoryViewports, resolveCategoryViewport } from '../core/filter-overflow';
import type { CategoryViewport, ChartAssemblyInput } from '../core/types';
import { temporalFieldValue } from '../core/resolve-semantics';
import { createChangeFilter } from '../interactive/chart-state';
import { currentFilters, isFilterControls } from '../interactive/filter-controls';
import { createFloatingPanel } from '../interactive/floating-panel';
import { isCanvasInteraction, type ChartState, type InteractionContext, type InteractionDef } from '../interactive/interactions';
import type { ChartTransition, InteractiveRendererAdapter, TargetFeedbackOptions, ViewportState } from '../interactive/types';
import { revealOf, transitionDuration } from '../interactive/transition';
import { openVegaLiteSession, type Replanned, type VegaLiteSession } from './assemble';
import { canvasFurnitureMarkup, readCanvasFurniture, readCanvasPatterns, type CanvasPattern } from './canvas-furniture';
import { enableGuideLabelTooltips, planTemporalTickValues } from './instantiate-spec';
import {
    addVegaLiteInteractions,
    collectVegaAxisTargets,
    injectVegaInteractionStore,
    injectVegaGeoLevelFit,
    injectVegaGeoNavigationSignals,
    vegaGeoFocusSource,
    injectVegaNavigationSignals,
    injectVegaReorderSignal,
    findVegaAxisScale,
    withoutSemanticInteractionField,
} from './interactions/compile';
import {
    bindLiveLayout,
    LIVE_LAYOUT_SIGNAL,
    liveLayoutOf,
    liveLayoutPlanner,
    navigationDomainSignal,
    TEMPORAL_TICKS_FUNCTION,
    vegaLiteTemporalAxisPlans,
    vegaLitePlannedTemporalTicks,
    holdTemporalAxisTicks,
    type LiveLayoutPlanner,
} from './interactions/live-layout';
import { mountVegaInteractions } from './interactions/runtime';
import { bindLegendDomains, captureMorphScene, scaleFields, hasSceneMotion, seedReveal, morphValueChannels, injectAxisExtentMotion, injectAxisMotion, injectAxisTickMotion, injectTitleMotion, injectScaleMotion, injectSizeMotion } from './interactions/scene-motion';
import { captureFrameScene } from './interactions/frame-scene';
import { advanceLiveValues, bindExpressionLists, bindLiveValues, LIVE_VALUES_SIGNAL, liveValuesChange } from './live-values';
import { readDrawnLayout } from './drawn-layout';
import { vegaRendererOrigin } from './interactions/hit-adapter';

/**
 * The runtime mounts what admission kept, in the author's order. Admission may replace a
 * definition with a copy that affords less, so a canvas definition is matched by id, not
 * by identity; external definitions pass through untouched.
 */
export function mountedInteractionList(
    interactions: readonly InteractionDef[],
    admitted: readonly InteractionDef[],
): InteractionDef[] {
    const byId = new Map(admitted.map((interaction) => [interaction.id, interaction]));
    return interactions.flatMap((interaction) => {
        if (!isCanvasInteraction(interaction)) return [interaction];
        const kept = byId.get(interaction.id);
        return kept ? [kept] : [];
    });
}
import { INTERACTION_STORES } from './interactions/stores';
import { compile } from 'vega-lite';
import { Error as VegaError, expressionFunction, parse, View, changeset } from 'vega';
import { createDefaultStyle, DEFAULT_OPTIONS, Handler } from 'vega-tooltip';

let tooltipSerial = 0;

function createTooltip(container: HTMLElement) {
    if (container.ownerDocument === document) {
        const handler = new Handler();
        return { call: handler.call, destroy: () => undefined };
    }
    const owner = container.ownerDocument;
    const element = owner.createElement('div');
    element.id = `flint-vega-tooltip-${++tooltipSerial}`;
    element.classList.add('vg-tooltip', 'light-theme');
    const style = owner.createElement('style');
    style.textContent = createDefaultStyle(element.id);
    owner.head.append(style);
    let cursor = { x: 0, y: 0 };
    const panel = createFloatingPanel({
        element, container, gap: DEFAULT_OPTIONS.offsetY,
        anchor: () => new DOMRect(cursor.x + DEFAULT_OPTIONS.offsetX, cursor.y, 0, 0),
    });
    const call: Handler['call'] = (_handler, event, _item, value) => {
        if (value == null || value === '') {
            element.classList.remove('visible');
            panel.hide();
            return;
        }
        element.innerHTML = DEFAULT_OPTIONS.formatTooltip(
            value, DEFAULT_OPTIONS.sanitize, DEFAULT_OPTIONS.maxDepth, DEFAULT_OPTIONS.baseURL,
        );
        cursor = { x: event.clientX, y: event.clientY };
        element.classList.add('visible');
        panel.show();
    };
    return { call, destroy() { panel.destroy(); style.remove(); } };
}

/** Whether two lists hold the same records, row by row and field by field. */
function sameRecords(a: readonly Record<string, unknown>[], b: readonly Record<string, unknown>[]): boolean {
    return a.length === b.length && a.every((row, index) => {
        const other = b[index]!;
        const keys = Object.keys(row);
        return keys.length === Object.keys(other).length && keys.every((key) => Object.is(row[key], other[key]));
    });
}

export interface VegaInteractiveRendererOptions {
    renderer?: 'canvas' | 'svg';
    interactions?: readonly InteractionDef[];
    enableSemanticUpdates?: boolean;
    expressionInterpreter?: unknown;
    background?: string;
    assistDistance?: number;
    hoverTolerance?: number;
    keyboardTargeting?: boolean;
    targetFeedback?: { assisted: TargetFeedbackOptions | false; keyboard: TargetFeedbackOptions | false };
    /** How committed changes animate unless an interaction or a call names its own, and whether the first paint does. */
    transition?: ChartTransition | false;
}

/**
 * Filtering swaps the rows, and a data-driven color domain would then recolor every
 * series after a removed one. Pin each discrete color domain to the full data, in the
 * order the chart would draw it, so a series keeps its color while others come and go.
 */
function pinColorDomains(spec: any, rows: readonly Record<string, unknown>[]): void {
    if (rows.length === 0) return;
    const visit = (node: any): void => {
        if (!node || typeof node !== 'object') return;
        const color = node.encoding?.color;
        if (color && typeof color.field === 'string' && (color.type === 'nominal' || color.type === 'ordinal')
            && color.scale?.domain === undefined && !color.aggregate) {
            const seen = [...new Set(rows.map((row) => row[color.field]).filter((value) => value != null))];
            let domain: unknown[] | undefined;
            if (color.sort === null) domain = seen;
            else if (Array.isArray(color.sort)) domain = [...color.sort, ...seen.filter((value) => !color.sort.includes(value))];
            else if (color.sort === undefined || color.sort === 'ascending') {
                domain = [...seen].sort((left, right) => String(left).localeCompare(String(right), undefined, { numeric: true }));
            } else if (color.sort === 'descending') {
                domain = [...seen].sort((left, right) => String(right).localeCompare(String(left), undefined, { numeric: true }));
            }
            if (domain) color.scale = { ...(color.scale ?? {}), domain };
        }
        for (const child of [...(node.layer ?? []), ...(node.concat ?? []), ...(node.hconcat ?? []), ...(node.vconcat ?? [])]) visit(child);
        if (node.spec) visit(node.spec);
    };
    visit(spec);
}

function windowedInput(
    input: ChartAssemblyInput,
    viewports: CategoryViewport[],
    starts: ViewportState,
): ChartAssemblyInput {
    return {
        ...input,
        data: {
            values: applyCategoryViewports(input.data.values ?? [], viewports, starts),
        },
    };
}

/**
 * Canvas furniture (such as a masthead tab) sits at absolute canvas pixels that Vega cannot
 * express. A layer over the rendered chart draws it for either renderer and survives re-renders.
 */
function mountCanvasFurniture(container: HTMLElement, items: ReturnType<typeof readCanvasFurniture>, patterns: CanvasPattern[] = []): void {
    container.querySelector(':scope > .flint-canvas-furniture')?.remove();
    const rendered = container.querySelector(':scope > canvas, :scope > svg');
    if ((items.length === 0 && patterns.length === 0) || !rendered) return;
    if (getComputedStyle(container).position === 'static') container.style.position = 'relative';
    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('class', 'flint-canvas-furniture');
    layer.style.cssText = 'position:absolute;width:1px;height:1px;overflow:visible;pointer-events:none;';
    // Laid out on the chart's own width: a rule along the top edge runs the canvas whatever it renders at.
    const width = (rendered as HTMLElement).offsetWidth || Number(rendered.getAttribute('width')) || rendered.getBoundingClientRect().width;
    // Fill patterns are defined here too: ids are the document's, so the chart's marks resolve them.
    const height = (rendered as HTMLElement).offsetHeight || Number(rendered.getAttribute('height')) || rendered.getBoundingClientRect().height;
    layer.innerHTML = canvasFurnitureMarkup(items, width, patterns, height);
    rendered.after(layer);
    // SVG elements have no offsetLeft, so measure rects and undo any CSS scale on an ancestor.
    const place = (): void => {
        if (!layer.isConnected) {
            observer?.disconnect();
            return;
        }
        const box = container.getBoundingClientRect();
        const at = rendered.getBoundingClientRect();
        const scale = container.offsetWidth > 0 ? box.width / container.offsetWidth : 1;
        layer.style.left = `${(at.left - box.left) / (scale || 1) - container.clientLeft}px`;
        layer.style.top = `${(at.top - box.top) / (scale || 1) - container.clientTop}px`;
    };
    // The chart can move inside its host after mount, as when the host is resized and centres it.
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(place);
    observer?.observe(container);
    place();
}

/**
 * Vega's canvas handler picks from raw client pixels, so under an ancestor CSS scale the picked
 * item drifts from the pointer. Undo the scale before picking; the SVG handler picks from the
 * event target and needs no change.
 */
export function scaleAwareCanvasPicking(handler: any): void {
    if (typeof handler?.canvas !== 'function' || typeof handler.context !== 'function') return;
    handler.pickEvent = (event: { clientX: number; clientY: number }) => {
        const canvas: HTMLCanvasElement | null = handler.canvas();
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.offsetWidth > 0 ? rect.width / canvas.offsetWidth : 1;
        const scaleY = canvas.offsetHeight > 0 ? rect.height / canvas.offsetHeight : 1;
        const x = (event.clientX - rect.left) / (scaleX || 1) - (canvas.clientLeft || 0);
        const y = (event.clientY - rect.top) / (scaleY || 1) - (canvas.clientTop || 0);
        const [originX, originY] = handler._origin ?? [0, 0];
        return handler.pick(handler._scene, x, y, x - originX, y - originY);
    };
}

/**
 * The size signals a filter re-lays out: a banded axis's step (its size follows the band count)
 * and a plain width or height. Flint's layout for the remaining rows sets them on each filter.
 */
type LayoutSignal = { dimension: 'width' | 'height'; signal: string; kind: 'step' | 'size' };

/** The panel count of the first facet in a tree of views. */
function facetPanels(node: ViewNode | undefined): number | undefined {
    if (!node || node.kind === 'view') return undefined;
    if (node.kind === 'facet') return node.panels;
    for (const child of node.children) {
        const panels = facetPanels(child);
        if (panels !== undefined) return panels;
    }
    return undefined;
}

/** The wrap count of the first facet in a tree of views. */
function facetColumns(node: ViewNode | undefined): number | undefined {
    if (!node || node.kind === 'view') return undefined;
    if (node.kind === 'facet') return node.columns;
    for (const child of node.children) {
        const columns = facetColumns(child);
        if (columns !== undefined) return columns;
    }
    return undefined;
}

/** The signals of a compiled Vega spec that hold a plain number: the sizes and steps of its views. */
const PLANNED_ENDS = '__flint_ends_';
const CONTINUOUS_TYPES = new Set(['linear', 'log', 'pow', 'sqrt', 'symlog', 'time', 'utc']);
const numbers = (value: unknown): value is number[] => Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'number');

/**
 * The axis ends and ticks a plan decided from the rows (a ruler's rounded domain, a dot axis's
 * padded one, and that padding), held in root signals rather than written as constants, so rows the chart is sent
 * later re-plan them and the scale moves to them. Scales of their own in a nested scope keep theirs.
 */
export function bindPlannedEnds(vegaSpec: any): void {
    const signals: any[] = vegaSpec.signals ?? (vegaSpec.signals = []);
    const bind = (name: string, value: unknown): { signal: string } => {
        signals.push({ name, value });
        return { signal: name };
    };
    // Only scales an axis reads: a colour or size key's domain follows the rows through its legend binding.
    const axisScales = new Set<string>();
    const collect = (scope: any): void => {
        for (const axis of scope.axes ?? []) axisScales.add(axis.scale);
        for (const mark of scope.marks ?? []) if (mark.type === 'group') collect(mark);
    };
    collect(vegaSpec);
    // A margin's density or binning runs over the domain of the scale that places its field.
    const fieldsOf = scaleFields(vegaSpec);
    const planned = new Set<string>();
    const domains: { value: string; fields: ReadonlySet<string>; signal: { signal: string } }[] = [];
    for (const scale of vegaSpec.scales ?? []) {
        if (!CONTINUOUS_TYPES.has(scale.type ?? 'linear') || !axisScales.has(scale.name)) continue;
        const key = String(scale.name).replace(/\W/g, '_');
        if (numbers(scale.domain)) {
            const value = JSON.stringify(scale.domain);
            scale.domain = bind(`${PLANNED_ENDS}${key}_domain`, scale.domain);
            domains.push({ value, fields: fieldsOf.get(scale.name) ?? new Set(), signal: scale.domain });
        }
        // Every end is bound, planned or not (null leaves it to the backend), so a plan for another
        // room or other rows that plans it differently sets the same signals in place.
        const plain = (value: unknown): value is number | undefined => value === undefined || typeof value === 'number';
        if (!numbers(scale.domain)) {
            if (plain(scale.domainMin)) scale.domainMin = bind(`${PLANNED_ENDS}${key}_min`, scale.domainMin ?? null);
            if (plain(scale.domainMax)) scale.domainMax = bind(`${PLANNED_ENDS}${key}_max`, scale.domainMax ?? null);
        }
        if (plain(scale.padding)) scale.padding = bind(`${PLANNED_ENDS}${key}_padding`, scale.padding ?? null);
        planned.add(scale.name);
    }
    const ticks = new Map<string, number[] | null>();
    const visit = (scope: any): void => {
        for (const axis of scope.axes ?? []) {
            if (!planned.has(axis.scale) || (axis.values !== undefined && !numbers(axis.values))) continue;
            const name = `${PLANNED_ENDS}${String(axis.scale).replace(/\W/g, '_')}_ticks`;
            if (!ticks.has(name)) {
                ticks.set(name, axis.values ?? null);
                signals.push({ name, value: axis.values ?? null });
            }
            axis.values = { signal: name };
        }
        for (const mark of scope.marks ?? []) if (mark.type === 'group') visit(mark);
    };
    visit(vegaSpec);
    // A density or a binning drawn over the whole axis (a margin's) runs over the axis's planned domain.
    for (const data of vegaSpec.data ?? []) {
        for (const step of data.transform ?? []) {
            if ((step.type === 'kde' || step.type === 'bin') && numbers(step.extent)) {
                const value = JSON.stringify(step.extent);
                const field = typeof step.field === 'string' ? step.field : step.field?.field;
                step.extent = domains.find((entry) => entry.value === value && entry.fields.has(field))?.signal ?? step.extent;
            }
        }
    }
}

/** The planned ends a spec holds, by signal name. */
function plannedEnds(vegaSpec: any): Record<string, unknown> {
    return Object.fromEntries((vegaSpec.signals ?? [])
        .filter((signal: any) => typeof signal.name === 'string' && signal.name.startsWith(PLANNED_ENDS))
        .map((signal: any) => [signal.name, signal.value]));
}

function plainSignals(vegaSpec: any): Map<string, number> {
    return new Map((vegaSpec.signals ?? [])
        .filter((signal: any) => typeof signal.value === 'number' && signal.update === undefined && signal.on === undefined)
        .map((signal: any) => [signal.name, signal.value]));
}

export function layoutSignals(vegaSpec: any): LayoutSignal[] {
    const signals: any[] = vegaSpec.signals ?? [];
    return (['width', 'height'] as const).flatMap((dimension): LayoutSignal[] => {
        const stepSignal = dimension === 'width' ? 'x_step' : 'y_step';
        const size = signals.find((signal) => signal.name === dimension);
        if (!size) return [];
        if (typeof size.update === 'string') {
            return size.update.includes(stepSignal) && signals.some((signal) => signal.name === stepSignal)
                ? [{ dimension, signal: stepSignal, kind: 'step' }]
                : [];
        }
        return typeof size.value === 'number' ? [{ dimension, signal: dimension, kind: 'size' }] : [];
    });
}

/** What a chart mounts with, beyond the plan it is shaped from. */
export interface InteractiveShapeSetup {
    readonly input: ChartAssemblyInput;
    readonly interactions: readonly InteractionDef[];
    readonly enableSemanticUpdates?: boolean;
    readonly viewports: readonly CategoryViewport[];
    readonly filtersRows: boolean;
    /** Every row of the chart, shaped as it draws them: what a colour keeps its place among, whichever rows are shown. */
    readonly allRows?: readonly Record<string, unknown>[];
    readonly replan: VegaLiteSession['replan'];
    /** Whether the chart may animate its first paint, so its lines and areas take a clip that reveals them. */
    readonly reveals?: boolean;
}

/**
 * What a chart is built of: its datasets by name and its marks, read before live values bind them.
 * Rows whose chart is built of anything else cannot be swapped into this one.
 */
export function builtOf(vegaSpec: any): string {
    return `${((vegaSpec.data ?? []) as any[])
        .filter((entry) => Array.isArray(entry.values) && !INTERACTION_STORES.includes(entry.name))
        .map((entry) => entry.name as string).sort().join('\u0000')}\u0001${JSON.stringify(vegaSpec.marks ?? [])}`;
}

/**
 * What a chart is built of apart from the layout values its plan decides (a size, an offset, a
 * limit): two plans of one chart that differ only in those are the same chart laid out again.
 */
export function structureOf(vegaSpec: any): string {
    const apart = structuredClone({ marks: vegaSpec.marks ?? [] });
    bindLiveValues(apart);
    return builtOf({ data: vegaSpec.data, marks: apart.marks });
}

/** The Vega spec a plan of a chart mounts as, with the interactions compiled in. */
export function shapeInteractiveVega(planned: Pick<Replanned, 'spec' | 'axisLabels' | 'dataLabels'>, setup: InteractiveShapeSetup) {
    const shapedSpec = planned.spec;
    // What each mark is about and which way it draws its value, from the compile itself: a chart
    // without interactions still morphs into its next spec by them.
    const morphIdentity = {
        fields: (shapedSpec._interactionSemantics?.identityFields ?? []) as readonly string[],
        candidates: (shapedSpec._interactionSemantics?.identityCandidates ?? []) as readonly string[],
    };
    const polarOrigin: { x: number; y: number } | undefined = shapedSpec._interactionSemantics?.polarOrigin;
    const valueChannels = morphValueChannels(shapedSpec);
    const interactionPlan = addVegaLiteInteractions(
        shapedSpec,
        setup.interactions,
        setup.enableSemanticUpdates,
    );
    if (setup.viewports.length === 0 && setup.filtersRows) {
        pinColorDomains(shapedSpec, setup.allRows ?? (Array.isArray(shapedSpec.data?.values) ? shapedSpec.data.values : []));
    }
    const vegaSpec = enableGuideLabelTooltips(compile(shapedSpec).spec as any);
    bindPlannedEnds(vegaSpec);
    const relaidSignals = layoutSignals(vegaSpec);
    let livePlanner: LiveLayoutPlanner | undefined;
    if (interactionPlan) {
        interactionPlan.axisTargets = collectVegaAxisTargets(
            vegaSpec,
            interactionPlan.axisFields,
            interactionPlan.reorderAxes,
            (interactionPlan.interactions ?? setup.interactions.filter(isCanvasInteraction)).some((interaction) =>
                interaction.affordances['axis-label']?.hover)
                ? interactionPlan.selectionBoundary?.color ?? '#20262c'
                : undefined,
        );
        if (interactionPlan.semanticStores) {
            interactionPlan.valueChannels = valueChannels;
            interactionPlan.revealPaths = setup.reveals;
            injectVegaInteractionStore(vegaSpec, interactionPlan);
        }
        // A bar on a navigated x axis follows the rows in view: Flint plans its layout again for them.
        const liveField = interactionPlan.axisFields?.x?.field;
        const xScale = findVegaAxisScale(vegaSpec, 'x')?.name;
        if (!interactionPlan.geoNavigation && interactionPlan.navigationChannels?.includes('x')
            && setup.viewports.length === 0 && liveField && xScale) {
            const planner = liveLayoutPlanner(
                setup.input, liveField,
                liveLayoutOf(shapedSpec, liveField, planned.axisLabels, planned.dataLabels), setup.replan,
            );
            if (bindLiveLayout(vegaSpec, xScale, findVegaAxisScale(vegaSpec, 'y')?.name, planner)) {
                livePlanner = planner;
            }
        }
        interactionPlan.navigationAxes = interactionPlan.geoNavigation
            ? injectVegaGeoNavigationSignals(vegaSpec, interactionPlan.navigationChannels)
            : injectVegaNavigationSignals(
                vegaSpec, interactionPlan.navigationChannels, vegaLiteTemporalAxisPlans(shapedSpec),
            );
        // A calendar axis that draws its plan holds the planned ticks in a signal, so the plan for a
        // new room sets them in place; a navigated one plans them from its window instead.
        if (!interactionPlan.geoNavigation) {
            for (const [channel, ticks] of Object.entries(vegaLitePlannedTemporalTicks(shapedSpec)) as ['x' | 'y', { values: number[]; labels: Record<string, string> }][]) {
                const scale = findVegaAxisScale(vegaSpec, channel);
                if (interactionPlan.navigationChannels?.includes(channel) || !scale || (scale.type !== 'time' && scale.type !== 'utc')) continue;
                holdTemporalAxisTicks(vegaSpec, channel, scale, ticks);
            }
        }
        if (interactionPlan.geoNavigation && interactionPlan.geoLevels) {
            injectVegaGeoLevelFit(vegaSpec, interactionPlan.geoLevels);
        } else if (interactionPlan.geoNavigation) {
            interactionPlan.geoFocusSource = vegaGeoFocusSource(vegaSpec);
        }
        interactionPlan.reorderAxes = (interactionPlan.reorderAxes ?? [])
            .map((axis) => injectVegaReorderSignal(vegaSpec, axis))
            .filter((axis): axis is NonNullable<typeof axis> => !!axis);
        interactionPlan.reorderAxis = interactionPlan.reorderAxes[0];
        injectAxisMotion(vegaSpec);
        interactionPlan.titleMotion = injectTitleMotion(vegaSpec);
        interactionPlan.plotRoom = !vegaSpec.layout;
        interactionPlan.axisExtents = injectAxisExtentMotion(vegaSpec);
        interactionPlan.tickAxes = injectAxisTickMotion(vegaSpec);
        interactionPlan.legendDomains = bindLegendDomains(vegaSpec, interactionPlan.legendDomains);
        interactionPlan.movingScales = injectScaleMotion(vegaSpec);
        interactionPlan.movingSizes = injectSizeMotion(vegaSpec);
    }
    bindExpressionLists(vegaSpec);
    return { interactionPlan, vegaSpec, relaidSignals, livePlanner, morphIdentity, valueChannels, polarOrigin };
}

/** The windows over a subset of the rows: their categories in the same order, the window no larger than they are. */
function viewportsOver(viewports: CategoryViewport[], rows: readonly Record<string, unknown>[]): CategoryViewport[] {
return viewports.map((viewport) => {
    const present = new Set(rows.map((row) => row[viewport.field]));
    const orderedValues = viewport.orderedValues.filter((value) => present.has(value));
    return {
        ...viewport,
        orderedValues,
        totalCount: orderedValues.length,
        visibleCount: Math.min(viewport.visibleCount, orderedValues.length),
    };
});
}

function applyViewportSorts(node: unknown, viewports: CategoryViewport[]): void {
    if (!node || typeof node !== 'object') return;
    const record = node as Record<string, any>;
    for (const viewport of viewports) {
        const encoding = record.encoding?.[viewport.channel];
        if (encoding?.field === viewport.field) encoding.sort = viewport.orderedValues;
    }
    for (const value of Object.values(record)) applyViewportSorts(value, viewports);
}

expressionFunction(TEMPORAL_TICKS_FUNCTION, planTemporalTickValues);

export function createVegaInteractiveRenderer(
    options: VegaInteractiveRendererOptions = {},
): InteractiveRendererAdapter {
    return {
        async mount(container, input, mountOptions) {
            // Tooltips are presentation, so the spec decides: off unless `options.addTooltips` is set.
            const interactiveInput: ChartAssemblyInput = input;
            // A viewport on x changes the rows in view, so the compile leaves room for a live layout.
            const navigatesX = (options.interactions ?? []).some((interaction) => isCanvasInteraction(interaction)
                && interaction.eventSource.type === 'navigation' && interaction.eventSource.axes !== 'y');
            const mountedInput: ChartAssemblyInput = navigatesX
                ? { ...interactiveInput, options: { ...interactiveInput.options, liveLayoutSignal: LIVE_LAYOUT_SIGNAL } }
                : interactiveInput;
            const session = openVegaLiteSession(mountedInput);
            const assembled = session.spec;
            const viewports = (assembled._viewports ?? []) as CategoryViewport[];
            // A windowed chart is assembled again for its first window; a filtered one is planned for the rows its filter first leaves.
            const firstInput = viewports.length > 0 ? windowedInput(mountedInput, viewports, {}) : mountedInput;
            const windowedSession = viewports.length > 0 ? openVegaLiteSession(firstInput) : undefined;
            const firstRows = windowedSession ? undefined : mountOptions?.rows;
            const drawn: Replanned = windowedSession ?? (firstRows ? session.replan({ rows: firstRows }) : session);
            const shapeRows = (windowedSession ?? session).shapeRows;
            const vlSpec = drawn.spec;
            // The plot the chart draws now; a filter that re-lays the chart out replaces it. A
            // category rail draws a window of the rows, which the plan does not own, so it reports none.
            let currentPlot = viewports.length > 0 ? undefined : drawn.plot;
            // The plot the mounted chart draws, and what a filter's re-planned rows set, by those rows.
            let framePlot = drawn.plot;
            let stepsFor = new WeakMap<readonly Record<string, unknown>[], Record<string, number>>();
            let plotFor = new WeakMap<readonly Record<string, unknown>[], { width: number; height: number } | undefined>();
            let filteredRows: readonly Record<string, unknown>[] | undefined = firstRows;
            /** The rows the axis ends were last planned for, so a new room plans them again. */
            let endsRows: readonly Record<string, unknown>[] | undefined;
            // The plain signals a re-plan or a new size has set apart from the mounted chart, such as a
            // view's width or a rule's; a filter sets each of them on every later change of rows.
            const relaidNames = new Set<string>();
            const inputRows: readonly Record<string, unknown>[] = interactiveInput.data.values ?? [];
            // The windows over the rows now current: a filter leaves fewer categories to scroll through.
            let currentViewports = viewports;
            let latestStarts: ViewportState = {};
            let windowed = { rows: inputRows, starts: '{}', shown: (firstInput.data.values ?? []) as readonly Record<string, unknown>[] };
            const windowRows = (rows: readonly Record<string, unknown>[]): readonly Record<string, unknown>[] => {
                if (rows !== windowed.rows) {
                    currentViewports = viewportsOver(viewports, rows);
                    latestStarts = Object.fromEntries(currentViewports.map((viewport) => [
                        viewport.channel,
                        resolveCategoryViewport(viewport, latestStarts[viewport.channel]).start,
                    ]));
                }
                const starts = JSON.stringify(latestStarts);
                if (rows === windowed.rows && starts === windowed.starts) return windowed.shown;
                windowed = { rows, starts, shown: applyCategoryViewports([...rows], currentViewports, latestStarts) };
                return windowed.shown;
            };
            applyViewportSorts(vlSpec, viewports);
            const interactions = options.interactions ?? [];
            const canvasInteractions = interactions.filter(isCanvasInteraction);
            const filtersRows = interactions.some((interaction) =>
                isFilterControls(interaction) && (interaction.filterControls.options.mode ?? 'filter') === 'filter');
            const shapeSetup: InteractiveShapeSetup = {
                input: interactiveInput, interactions, enableSemanticUpdates: options.enableSemanticUpdates, viewports, filtersRows, replan: session.replan,
                ...(firstRows && Array.isArray(session.spec.data?.values) ? { allRows: session.spec.data.values } : {}),
                reveals: revealOf(options.transition) !== undefined,
            };
            const shape = (planned: Pick<Replanned, 'spec' | 'axisLabels' | 'dataLabels'>) => shapeInteractiveVega(planned, shapeSetup);
            const shaped = shape(drawn);
            type Replan = { readonly replanned: ReturnType<typeof session.replan>; readonly vegaSpec: any };
            // Rows the chart is sent are planned and compiled once, and every part that follows them reads that plan.
            let replans = new WeakMap<readonly Record<string, unknown>[], Replan>();
            const replanFor = (rows: readonly Record<string, unknown>[]): Replan => {
                let entry = replans.get(rows);
                if (!entry) {
                    const replanned = session.replan({ rows });
                    let compiled: any;
                    entry = { replanned, get vegaSpec() { return compiled ??= shape(replanned).vegaSpec; } };
                    replans.set(rows, entry);
                }
                return entry;
            };
            const { interactionPlan, vegaSpec, relaidSignals, morphIdentity, valueChannels, polarOrigin } = shaped;
            let livePlanner = shaped.livePlanner;
            const drawnShape = builtOf(vegaSpec);
            const drawnStructure = structureOf(vegaSpec);
            // The chart binds its layout values, so the plan for other rows or another room is set in place.
            let liveValues = viewports.length === 0 && !interactionPlan?.geoNavigation ? bindLiveValues(vegaSpec) : undefined;
            const inlineData = ((vegaSpec.data ?? []) as any[])
                .filter((entry) => Array.isArray(entry.values) && !INTERACTION_STORES.includes(entry.name));
            // The dataset the input's own rows land in; a template that shapes its rows at assembly has none.
            const rowsSource = interactionPlan?.rowIndexed
                ? inlineData.find((entry) => sameRecords(entry.values, interactionPlan.sourceRecords))?.name as string | undefined
                : undefined;
            const source = rowsSource ?? (viewports.length > 0 ? inlineData[0]?.name as string | undefined : undefined);
            if (viewports.length > 0 && !source) {
                throw new Error('Compiled chart has no mutable inline data source.');
            }
            if (interactionPlan) {
                interactionPlan.overlayScales = {
                    x: findVegaAxisScale(vegaSpec, 'x')?.name,
                    y: findVegaAxisScale(vegaSpec, 'y')?.name,
                    color: vegaSpec.scales?.find((scale: any) => scale.name === 'color')?.name
                        ?? (() => {
                            const matches = (vegaSpec.scales ?? []).filter((scale: any) =>
                                typeof scale.name === 'string' && scale.name.endsWith('_color'));
                            return matches.length === 1 ? matches[0].name : undefined;
                        })(),
                };
                interactionPlan.mutableDataSource = source;
                if (!source) {
                    const reshaped = new WeakMap<readonly Record<string, unknown>[], Record<string, readonly Record<string, unknown>[]> | null>();
                    interactionPlan.reshapeRows = (rows) => {
                        const current = rows ?? inputRows;
                        const cached = reshaped.get(current);
                        if (cached !== undefined) return cached;
                        const next = replanFor(current).vegaSpec;
                        const datasets = builtOf(next) === drawnShape
                            ? Object.fromEntries(((next.data ?? []) as any[])
                                .filter((entry) => Array.isArray(entry.values) && !INTERACTION_STORES.includes(entry.name))
                                .map((entry) => [entry.name, entry.values]))
                            : null;
                        reshaped.set(current, datasets);
                        return datasets;
                    };
                }
                if (viewports.length === 0) {
                    const rebuilt = new WeakMap<readonly Record<string, unknown>[], boolean>();
                    interactionPlan.rebuildsFor = (given) => {
                        const rows = given ?? inputRows;
                        if (liveValues) return liveValuesChange(liveValues, replanFor(rows).vegaSpec) === null;
                        let differs = rebuilt.get(rows);
                        if (differs === undefined && sameRecords(rows, firstRows ?? inputRows)) rebuilt.set(rows, differs = false);
                        if (differs === undefined) rebuilt.set(rows, differs = structureOf(replanFor(rows).vegaSpec) !== drawnStructure);
                        return differs;
                    };
                    if (mountOptions?.onRebuild) interactionPlan.onRebuild = mountOptions.onRebuild;
                }
                interactionPlan.prepareDataRows = (rows) => shapeRows(rows);
                // Axis ends planned from the rows are planned again for rows the chart is sent.
                const mountedEnds = plannedEnds(vegaSpec);
                const endsFor = (rows: readonly Record<string, unknown>[]): Record<string, unknown> => {
                    if (Object.keys(mountedEnds).length === 0) return {};
                    endsRows = rows;
                    // An end the new rows plan no value for is cleared, so the backend reads it from the rows.
                    const next = plannedEnds(replanFor(endsRows).vegaSpec);
                    return Object.fromEntries(Object.keys(mountedEnds).map((name) => [name, next[name] ?? null]));
                };
                interactionPlan.initialDataRows = interactionPlan.prepareDataRows(firstInput.data.values ?? []);
                if (firstRows) interactionPlan.drawnDataRows = interactionPlan.prepareDataRows(firstRows);
                interactionPlan.temporalValue = (field, value) => temporalFieldValue(field, value, firstInput.semantic_types ?? {});
                if (viewports.length > 0) interactionPlan.windowDataRows = (rows) => windowRows(rows ?? inputRows);
                const mountedSignals = plainSignals(vegaSpec);
                // A chart that binds no layout values takes the steps and sizes its rows are planned.
                const stepsOf = (current: readonly Record<string, unknown>[]): Record<string, number> => {
                    filteredRows = current;
                    let signals = stepsFor.get(current);
                    if (!signals) {
                        const { replanned } = replanFor(current);
                        const relaid = replanned.spec;
                        // A step comes from the spec; a plain size is the planned plot's, which the
                        // spec states in its view config rather than as a top-level size.
                        signals = Object.fromEntries(relaidSignals.flatMap((entry) => {
                            const size = relaid[entry.dimension];
                            const value = entry.kind === 'step' ? size?.step : replanned.plot?.[entry.dimension] ?? size;
                            return typeof value === 'number' ? [[entry.signal, value]] : [];
                        }));
                        // A mounted facet keeps its wrap count: panels sized for another count would overrun the chart.
                        const panels = facetPanels(replanned.plan.views);
                        const mountedColumns = facetColumns(drawn.plan.views);
                        const sameGrid = panels === undefined || mountedColumns === undefined
                            || Math.min(panels, mountedColumns) === Math.min(panels, facetColumns(replanned.plan.views) ?? mountedColumns);
                        if (sameGrid) for (const [name, value] of plainSignals(replanFor(current).vegaSpec)) {
                            if (!mountedSignals.has(name) || relaidSignals.some((entry) => entry.signal === name)) continue;
                            if (mountedSignals.get(name) !== value) relaidNames.add(name);
                            signals[name] = value;
                        }
                        stepsFor.set(current, signals);
                        // The chart now draws the re-planned size on each dimension a signal sets, and
                        // keeps the mounted size on the others.
                        const applied = new Set(relaidSignals.filter((entry) => entry.signal in signals!).map((entry) => entry.dimension));
                        plotFor.set(current, replanned.plot && framePlot ? {
                            width: applied.has('width') ? replanned.plot.width : framePlot.width,
                            height: applied.has('height') ? replanned.plot.height : framePlot.height,
                        } : undefined);
                    }
                    if (viewports.length === 0) currentPlot = plotFor.get(current);
                    const relaidEntries = new Set(relaidSignals.map((entry) => entry.signal));
                    return Object.fromEntries(Object.entries(signals).filter(([name]) => relaidEntries.has(name) || relaidNames.has(name)));
                };
                interactionPlan.layoutFor = (rows) => {
                    const current = rows ?? inputRows;
                    if (!liveValues) return { signals: { ...stepsOf(current), ...endsFor(current) } };
                    const next = replanFor(current);
                    const change = liveValuesChange(liveValues, next.vegaSpec);
                    if (!change) return { signals: {} };
                    liveValues = advanceLiveValues(liveValues, next.vegaSpec, change);
                    filteredRows = current;
                    currentPlot = next.replanned.plot;
                    const bound = Object.keys(change.values).length > 0;
                    return {
                        signals: {
                            ...Object.fromEntries(Object.entries(change.signals).map(([name, value]) => [name, value ?? null])),
                            ...(bound ? { [LIVE_VALUES_SIGNAL]: liveValues.values } : {}),
                        },
                        width: change.width, height: change.height, padding: change.padding, enter: bound,
                    };
                };
            }
            const view = new View(
                parse(vegaSpec, { background: options.background } as any, { ast: true } as any),
                {
                    // A pattern fill is an SVG reference a canvas cannot draw.
                    renderer: readCanvasPatterns(vlSpec).length ? 'svg' : options.renderer ?? 'canvas',
                    container,
                    ...(options.expressionInterpreter ? { expr: options.expressionInterpreter } : {}),
                } as any,
            );
            view.logLevel(VegaError);
            const firstPaint = mountOptions?.reveal ? revealOf(options.transition) : undefined;
            if (interactionPlan && firstPaint && transitionDuration(options.transition) > 0 && seedReveal(view)) {
                interactionPlan.reveal = firstPaint;
            }
            const tooltip = createTooltip(container);
            view.tooltip((handler, event, item, value) => {
                tooltip.call(handler, event, item, withoutSemanticInteractionField(value));
            });
            // After the tooltip: setting it re-initializes the view's event handler.
            scaleAwareCanvasPicking((view as any)._handler);
            await view.runAsync();
            mountCanvasFurniture(container, readCanvasFurniture(vlSpec), readCanvasPatterns(vlSpec));
            const mountedInteractions = mountedInteractionList(interactions, interactionPlan?.interactions ?? canvasInteractions);
            const interactionController = interactionPlan
                ? mountVegaInteractions(
                    view,
                    container,
                    input.chart_spec.chartType,
                    interactionPlan,
                    mountedInteractions,
                    interactionPlan.resolve,
                    interactionPlan.presentUpdate ?? ((update) => update),
                    options.assistDistance,
                    options.hoverTolerance ?? 0,
                    options.keyboardTargeting ?? false,
                    options.targetFeedback,
                    options.transition,
                )
                : undefined;

            let destroyed = false;
            let shownLayout = livePlanner?.initial;
            if (livePlanner) {
                view.addSignalListener(navigationDomainSignal('x'), (_name, domain) => {
                    const next = livePlanner?.layoutFor(domain);
                    if (!next || next === shownLayout) return;
                    shownLayout = next;
                    queueMicrotask(() => {
                        if (destroyed) return;
                        view.signal(LIVE_LAYOUT_SIGNAL, next);
                        void view.runAsync();
                    });
                });
            }
            let running = false;
            let updateTimer: number | undefined;
            let requestedVersion = 0;
            let appliedVersion = 0;

            const schedule = (): void => {
                if (destroyed || running || updateTimer !== undefined || !source) return;
                updateTimer = window.setTimeout(() => {
                    updateTimer = undefined;
                    if (destroyed) return;
                    const version = requestedVersion;
                    const rows = applyCategoryViewports(interactiveInput.data.values ?? [], viewports, latestStarts);
                    running = true;
                    view.data(source, []);
                    void view
                        .runAsync()
                        .then(() => view.data(source, rows).runAsync())
                        .finally(() => {
                            running = false;
                            appliedVersion = version;
                            if (requestedVersion !== appliedVersion) schedule();
                            else interactionController?.reportChange({ phase: 'commit', source: 'reader' });
                        });
                }, 0);
            };

            const currentWindows = (): ChartState['windows'] => currentViewports.length === 0
                ? undefined
                : Object.fromEntries(currentViewports.map((viewport) => [viewport.channel, {
                    start: latestStarts[viewport.channel] ?? 0,
                    count: viewport.visibleCount,
                    total: viewport.totalCount,
                }]));
            // The state is the controller's own object; the rail windows and filters join it as more fields.
            const withWindows = <T extends ChartState>(state: T): T => {
                const windows = currentWindows();
                if (windows) Object.defineProperty(state, 'windows', { value: windows, enumerable: true, configurable: true });
                const filters = currentFilters(interactions);
                if (filters) Object.defineProperty(state, 'filters', { value: filters, enumerable: true, configurable: true });
                return state;
            };
            const fallbackContext = (): InteractionContext => ({
                chartType: input.chart_spec.chartType,
                selected: [],
            });

            // Where the drawn canvas or svg sits in the container, and how far it reaches.
            const drawnBox = (): { left: number; top: number; right: number; bottom: number } => {
                const drawnElement = container.querySelector<Element>('canvas, svg');
                if (!drawnElement) return { left: 0, top: 0, right: 0, bottom: 0 };
                const box = drawnElement.getBoundingClientRect();
                const frame = container.getBoundingClientRect();
                const scale = container.offsetWidth > 0 ? frame.width / container.offsetWidth : 1;
                return {
                    left: (box.left - frame.left) / scale,
                    top: (box.top - frame.top) / scale,
                    right: (box.right - frame.left) / scale,
                    bottom: (box.bottom - frame.top) / scale,
                };
            };
            const drawnOrigin = (): { x: number; y: number } => {
                const { left, top } = drawnBox();
                const [originX, originY] = view.origin();
                const padding = view.padding() as { left?: number; top?: number };
                return { x: left + originX + (padding.left ?? 0), y: top + originY + (padding.top ?? 0) };
            };
            return {
                viewports,
                warnings: interactionPlan?.warnings ?? [],
                get layout() {
                    if (destroyed || viewports.length > 0) return undefined;
                    const drawnLayout = readDrawnLayout(view, drawn.plan.views);
                    if (!currentPlot && !drawnLayout) return undefined;
                    return { ...(currentPlot ? { plot: currentPlot } : {}), ...drawnLayout };
                },
                getInteractionContext() {
                    return interactionController?.getInteractionContext() ?? fallbackContext();
                },
                ...(interactionPlan?.rebuildsFor ? { plansRows: true as const } : {}),
                reveal() {
                    return interactionController?.reveal() ?? Promise.resolve();
                },
                morphScene() {
                    if (destroyed || (interactionPlan && !hasSceneMotion(view))) return undefined;
                    const identity = interactionPlan
                        ? { fields: interactionPlan.identityFields ?? [], candidates: interactionPlan.identityCandidates }
                        : morphIdentity;
                    return captureMorphScene(view, identity, drawnOrigin(), valueChannels, polarOrigin);
                },
                frameScene() {
                    if (destroyed) return undefined;
                    const { right, bottom } = drawnBox();
                    return captureFrameScene(view, drawnOrigin(), { width: right, height: bottom });
                },
                setDrawnHidden(hidden) {
                    const drawnElement = container.querySelector<HTMLElement | SVGElement>('canvas, svg');
                    if (drawnElement) drawnElement.style.visibility = hidden ? 'hidden' : '';
                },
                getState() {
                    return withWindows(interactionController?.getInteractionContext() ?? fallbackContext());
                },
                onChange(listener) {
                    if (!interactionController) return () => {};
                    const filter = createChangeFilter(withWindows(interactionController.getInteractionContext()));
                    return interactionController.onChange((report) => {
                        const change = filter({ ...report, state: withWindows(report.state) });
                        if (change) listener(change);
                    });
                },
                async applyUpdate(update, options) {
                    if (interactionController) return interactionController.applyUpdate(update, options);
                    return {
                        status: 'unsupported',
                        resolvedTargets: 0,
                        unresolvedTargets: [],
                        unsupportedOps: [...new Set(update.ops.map((op) => op.op))],
                    };
                },
                async setUpdates(updates, options) {
                    if (interactionController) return interactionController.setUpdates(updates, options);
                    return updates.map((update) => ({
                        status: 'unsupported' as const,
                        resolvedTargets: 0,
                        unresolvedTargets: [],
                        unsupportedOps: [...new Set(update.ops.map((op) => op.op))],
                    }));
                },
                getHeldUpdates() {
                    return interactionController?.getHeldUpdates() ?? [];
                },
                async takeHeldUpdates(updates) {
                    return interactionController ? interactionController.takeHeldUpdates(updates) : [];
                },
                async clearUpdate(id, options) {
                    await interactionController?.clearUpdate(id, options);
                },
                refresh() {
                    interactionController?.refresh();
                },
                getViewportGeometry(channel) {
                    const { x: left, y: top } = vegaRendererOrigin(view);
                    return channel === 'x'
                        ? { offset: left, extent: view.width() }
                        : { offset: top, extent: view.height() };
                },
                getViewports: () => currentViewports,
                setViewports(starts) {
                    latestStarts = { ...starts };
                    if (interactionPlan?.windowDataRows && interactionController) {
                        // The controller owns the rows, so a scroll keeps any filter and selection it holds.
                        return interactionController.rerender()
                            .then(() => interactionController.reportChange({ phase: 'commit', source: 'reader' }));
                    }
                    requestedVersion += 1;
                    schedule();
                },
                resize(size) {
                    view.width(size.width).height(size.height);
                    void view.runAsync();
                },
                async relayout(size) {
                    if (destroyed || !liveValues) return false;
                    const replanned = session.replan({ size });
                    // The rows on screen (a filter's or a host's), planned for the new room.
                    const shown = filteredRows ?? endsRows;
                    const shownPlan = shown ? session.replan({ rows: shown }) : replanned;
                    const next = shape(shownPlan);
                    const change = liveValuesChange(liveValues, next.vegaSpec);
                    if (!change || !next.livePlanner !== !livePlanner) return false;
                    liveValues = advanceLiveValues(liveValues, next.vegaSpec, change);
                    view.signal(LIVE_VALUES_SIGNAL, liveValues.values);
                    for (const [name, value] of Object.entries(change.signals)) {
                        view.signal(name, value);
                        relaidNames.add(name);
                    }
                    for (const [name, rows] of Object.entries(change.datasets)) {
                        view.change(name, changeset().remove(() => true).insert([...rows]));
                    }
                    if (change.width !== undefined) view.width(change.width);
                    if (change.height !== undefined) view.height(change.height);
                    if (change.padding !== undefined) view.padding(change.padding as any);
                    framePlot = replanned.plot;
                    currentPlot = shownPlan.plot;
                    replans = new WeakMap();
                    if (next.livePlanner) {
                        livePlanner = next.livePlanner;
                        shownLayout = livePlanner.layoutFor(view.signal(navigationDomainSignal('x'))) ?? livePlanner.initial;
                        view.signal(LIVE_LAYOUT_SIGNAL, shownLayout);
                    }
                    view.resize();
                    // Vega encodes some guide parts on enter only; running the enter set lets them read the pushed values.
                    await (view as unknown as { runAsync(encode: string): Promise<unknown> }).runAsync('enter');
                    if (change.furniture) mountCanvasFurniture(container, readCanvasFurniture(replanned.spec), readCanvasPatterns(replanned.spec));
                    interactionController?.refresh();
                    return true;
                },
                destroy() {
                    if (destroyed) return;
                    destroyed = true;
                    if (updateTimer !== undefined) window.clearTimeout(updateTimer);
                    interactionController?.destroy();
                    view.finalize();
                    tooltip.destroy();
                    container.replaceChildren();
                },
            };
        },
    };
}
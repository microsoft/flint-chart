import type { CategoryViewport, ChartAssemblyInput, ChartWarning } from '../core/types';
import { RAIL_ROW_GAP, RAIL_THICKNESS } from './viewport-rail';
import { versionEncoding } from '../core/versions';
import type {
    ChartChange,
    ChartChangePhase,
    ChartChangeSource,
    ChartUpdateApplyOptions,
    ChartUpdateTransition,
    InteractiveChartSurface,
    InteractiveChartSurfaceOptions,
    InteractiveRenderer,
    InteractiveRendererAdapter,
    ViewportChannel,
    ViewportState,
} from './types';
import { isExternalInteraction, type FlintInteractionEventDetail } from './interactions';
import { describeControls, isFilterControls, requiredDefaults, rowMatchesFilters, sameFilterValue, versionFieldsOf, type FilterControlsDef, type FilterControlsPayload } from './filter-controls';
import { HELD_AXIS_PEAK_RATIO } from '../core/held-axes';
import type { ChartState, FilterValue } from '../core/interaction-contracts';
import { isContextMenu, mountContextMenu } from './context-menu';
import { createChangeFilter, snapshotChartState } from './chart-state';
import { transitionBetween } from './morph';
import { transitionDuration, transitionEasing } from './transition';
import { mountFilterEmptyNotice, mountFilterStrip, resolveFilterPlacement, type MountedFilterStrip } from './filter-controls-dom';
import type { ChartUpdate, ChartUpdateResult } from './language/updates';

let generatedChartId = 0;

function nextChartId(): string {
    generatedChartId += 1;
    return `flint-chart-${generatedChartId}`;
}

type Rows = readonly Record<string, unknown>[];
/** Who made a change, as its report names them. */
type ChangeOrigin = { source: ChartChangeSource; interactionId?: string };

const RAIL_GAP = 9;
const RAIL_TRACK_COLOR = 'rgba(31, 41, 55, 0.035)';
const RAIL_THUMB_COLOR = 'rgba(31, 41, 55, 0.16)';
const RAIL_THUMB_ACTIVE_COLOR = 'rgba(31, 41, 55, 0.3)';
const MIN_HORIZONTAL_RAIL_INSET = 8;
const MAX_HORIZONTAL_RAIL_INSET = 16;
const HORIZONTAL_RAIL_INSET_RATIO = 0.025;

export function clampViewportStart(viewport: CategoryViewport, requestedStart: number): number {
    const max = Math.max(0, viewport.totalCount - viewport.visibleCount);
    return Math.min(max, Math.max(0, Math.floor(requestedStart)));
}

function applyStyles(element: HTMLElement, styles: Partial<CSSStyleDeclaration>): void {
    Object.assign(element.style, styles);
}

function createViewportRail(
    initialViewport: CategoryViewport,
    initialStart: number,
    onChange: (start: number) => void,
): {
    element: HTMLElement;
    update(start: number): void;
    setViewport(viewport: CategoryViewport, start: number): void;
    setGeometry(offset: number, extent: number): void;
} {
    let viewport = initialViewport;
    const vertical = viewport.channel === 'y';
    const rail = document.createElement('div');
    const track = document.createElement('span');
    const thumb = document.createElement('span');
    let start = clampViewportStart(viewport, initialStart);
    let dragOffset = 0;

    rail.dataset.flintViewport = viewport.channel;
    applyStyles(rail, vertical ? {
        display: 'flex', flexDirection: 'column', alignItems: 'center', alignSelf: 'start', minHeight: '0',
    } : {
        display: 'block', justifySelf: 'start', width: '100%', maxWidth: '100%', minWidth: '0',
    });
    track.tabIndex = 0;
    track.setAttribute('role', 'scrollbar');
    track.setAttribute('aria-label', `Visible ${viewport.field} range`);
    track.setAttribute('aria-orientation', vertical ? 'vertical' : 'horizontal');
    applyStyles(track, vertical ? {
        position: 'relative', display: 'block', width: `${RAIL_THICKNESS}px`, flex: '1 1 auto', minHeight: '96px', overflow: 'hidden',
        borderRadius: '3px', background: RAIL_TRACK_COLOR, cursor: 'pointer', touchAction: 'none', outline: 'none',
    } : {
        position: 'relative', display: 'block', width: '100%', height: `${RAIL_THICKNESS}px`, overflow: 'hidden',
        borderRadius: '3px', background: RAIL_TRACK_COLOR, cursor: 'pointer', touchAction: 'none', outline: 'none',
    });
    applyStyles(thumb, vertical ? {
        position: 'absolute', left: '0', right: '0', borderRadius: '3px', background: RAIL_THUMB_COLOR, cursor: 'grab', transition: 'background-color 100ms',
    } : {
        position: 'absolute', top: '0', bottom: '0', borderRadius: '3px', background: RAIL_THUMB_COLOR, cursor: 'grab', transition: 'background-color 100ms',
    });
    track.append(thumb);
    rail.append(track);

    const update = (requestedStart: number): void => {
        start = clampViewportStart(viewport, requestedStart);
        const end = Math.min(viewport.totalCount, start + viewport.visibleCount);
        const max = Math.max(0, viewport.totalCount - viewport.visibleCount);
        const leading = viewport.totalCount > 0 ? start / viewport.totalCount * 100 : 0;
        const size = viewport.totalCount > 0 ? viewport.visibleCount / viewport.totalCount * 100 : 100;
        track.setAttribute('aria-valuemin', '0');
        track.setAttribute('aria-valuemax', String(max));
        track.setAttribute('aria-valuenow', String(start));
        track.setAttribute('aria-valuetext', `${start + 1} through ${end} of ${viewport.totalCount}`);
        if (vertical) {
            thumb.style.top = `${leading}%`;
            thumb.style.height = `${size}%`;
        } else {
            thumb.style.left = `${leading}%`;
            thumb.style.width = `${size}%`;
        }
    };

    const updateFromPointer = (event: PointerEvent): void => {
        const rect = track.getBoundingClientRect();
        const length = vertical ? rect.height : rect.width;
        const thumbLength = length * viewport.visibleCount / viewport.totalCount;
        const available = Math.max(1, length - thumbLength);
        const pointer = vertical ? event.clientY - rect.top : event.clientX - rect.left;
        const max = Math.max(0, viewport.totalCount - viewport.visibleCount);
        const next = Math.round(Math.min(1, Math.max(0, (pointer - dragOffset) / available)) * max);
        update(next);
        onChange(next);
    };

    track.addEventListener('pointerdown', (event) => {
        const rect = track.getBoundingClientRect();
        const length = vertical ? rect.height : rect.width;
        const pointer = vertical ? event.clientY - rect.top : event.clientX - rect.left;
        const thumbLeading = length * start / viewport.totalCount;
        const thumbLength = length * viewport.visibleCount / viewport.totalCount;
        // A grab on the thumb keeps the point held under the pointer; a click on the track centers the thumb there.
        dragOffset = event.target === thumb ? pointer - thumbLeading : thumbLength / 2;
        track.setPointerCapture(event.pointerId);
        thumb.style.cursor = 'grabbing';
        track.style.cursor = 'grabbing';
        paintThumb();
        updateFromPointer(event);
    });
    track.addEventListener('pointermove', (event) => {
        if (track.hasPointerCapture(event.pointerId)) updateFromPointer(event);
    });
    const release = (event: PointerEvent): void => {
        if (track.hasPointerCapture(event.pointerId)) track.releasePointerCapture(event.pointerId);
        thumb.style.cursor = 'grab';
        track.style.cursor = 'pointer';
        paintThumb();
    };
    let hovered = false;
    // The thumb darkens while the pointer is on the rail or dragging, like an overlay scrollbar.
    const paintThumb = (): void => {
        thumb.style.background = hovered || track.style.cursor === 'grabbing' || document.activeElement === track
            ? RAIL_THUMB_ACTIVE_COLOR : RAIL_THUMB_COLOR;
    };
    track.addEventListener('pointerenter', () => { hovered = true; paintThumb(); });
    track.addEventListener('pointerleave', () => { hovered = false; paintThumb(); });
    track.addEventListener('focus', paintThumb);
    track.addEventListener('blur', paintThumb);
    track.addEventListener('pointerup', release);
    track.addEventListener('pointercancel', release);
    track.addEventListener('keydown', (event) => {
        const previous = vertical ? 'ArrowUp' : 'ArrowLeft';
        const next = vertical ? 'ArrowDown' : 'ArrowRight';
        const max = Math.max(0, viewport.totalCount - viewport.visibleCount);
        let requested: number | undefined;
        if (event.key === previous) requested = start - 1;
        else if (event.key === next) requested = start + 1;
        else if (event.key === 'PageUp') requested = start - viewport.visibleCount;
        else if (event.key === 'PageDown') requested = start + viewport.visibleCount;
        else if (event.key === 'Home') requested = 0;
        else if (event.key === 'End') requested = max;
        if (requested === undefined) return;
        event.preventDefault();
        const clamped = Math.min(max, Math.max(0, requested));
        update(clamped);
        onChange(clamped);
    });
    update(start);
    const setViewport = (next: CategoryViewport, requestedStart: number): void => {
        viewport = next;
        // Nothing to scroll once a filter leaves no more categories than fit; the space stays so the chart does not shift.
        rail.style.visibility = next.totalCount > next.visibleCount ? '' : 'hidden';
        update(requestedStart);
    };
    const setGeometry = (offset: number, extent: number): void => {
        if (!Number.isFinite(offset) || !Number.isFinite(extent) || extent <= 0) return;
        if (vertical) {
            rail.style.marginTop = `${Math.max(0, Math.floor(offset))}px`;
            rail.style.height = `${Math.floor(extent)}px`;
            rail.style.maxHeight = '100%';
        } else {
            const inset = Math.min(
                MAX_HORIZONTAL_RAIL_INSET,
                Math.max(MIN_HORIZONTAL_RAIL_INSET, Math.round(extent * HORIZONTAL_RAIL_INSET_RATIO)),
            );
            rail.style.marginLeft = `${Math.max(0, Math.floor(offset + inset))}px`;
            rail.style.width = `${Math.max(1, Math.floor(extent - inset * 2))}px`;
        }
    };
    return { element: rail, update, setViewport, setGeometry };
}

function renderedChartExtent(chart: HTMLElement): { width: number; height: number } {
    const bounds = Array.from(chart.children)
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
    if (bounds.length === 0) {
        const rect = chart.getBoundingClientRect();
        return { width: rect.width, height: rect.height };
    }
    return {
        width: Math.max(...bounds.map((rect) => rect.width)),
        height: Math.max(...bounds.map((rect) => rect.height)),
    };
}

export function mountInteractiveChartSurface(
    container: HTMLElement,
    input: ChartAssemblyInput,
    adapter: InteractiveRendererAdapter,
    options: InteractiveChartSurfaceOptions = {},
): InteractiveChartSurface {
    const chartId = options.chartId ?? nextChartId();
    const root = document.createElement('div');
    let chart = document.createElement('div');
    let currentInput = input;
    // The host's committed layers, carried onto the chart a new input mounts.
    const hostLayers = new Map<string, ChartUpdate>((options.updates ?? []).map((update) => [update.id, update]));
    const changeListeners = new Set<(change: ChartChange) => void>();
    /** The state last reported, which the change a chart built for other rows stands for is compared with. */
    let reported: ChartState | undefined;
    const report = (change: ChartChange): void => {
        reported = change.state;
        for (const listener of changeListeners) listener(change);
    };
    const stateOf = (of: InteractiveRenderer): ChartState | undefined => {
        const state = of.getState?.();
        return state && snapshotChartState(state);
    };
    let unsubscribeRenderer: (() => void) | undefined;
    const listenTo = (next: InteractiveRenderer): void => {
        unsubscribeRenderer?.();
        unsubscribeRenderer = next.onChange?.(report);
    };
    const state: ViewportState = {};
    const rails = new Map<ViewportChannel, ReturnType<typeof createViewportRail>>();
    const interactions = options.interactions ?? [];
    const externalInteractions = new Map(
        interactions.filter(isExternalInteraction).map((interaction) => [interaction.id, interaction]),
    );
    const filterDefs = interactions.filter(isFilterControls);
    const drawnFilters = filterDefs.filter((definition) => definition.filterControls.options.render !== false);
    // Drawn controls sit around the chart, so the chart and its rails move into a body of their own.
    const body = drawnFilters.length > 0 ? document.createElement('div') : root;
    const strips: { destroy(): void }[] = [];
    for (const definition of filterDefs) definition.filterControls.bindRows(input.data.values ?? []);
    const descriptorsFor = new Map(filterDefs.map((definition) => [definition, describeControls(input, definition, interactions)]));
    const startingFilters = (definition: FilterControlsDef) => {
        const authored = definition.filterControls.getFilters();
        return { ...requiredDefaults(descriptorsFor.get(definition) ?? [], authored), ...authored };
    };
    /** The input as the chart compiles it: told which fields a control shows one version of at a time. */
    const versioned = (next: ChartAssemblyInput): ChartAssemblyInput => {
        const versionFields = versionFieldsOf(next, interactions);
        if (versionFields.length === 0) return next;
        return { ...next, options: { ...next.options, versionFields } };
    };
    let renderer: InteractiveRenderer | undefined;
    let updateTimer: number | undefined;
    let destroyed = false;
    const warnings: ChartWarning[] = [...(options.warnings ?? [])];

    root.className = options.className ?? 'flint-interactive-surface';
    root.setAttribute('role', 'figure');
    root.setAttribute('aria-label', options.ariaLabel ?? input.chart_spec.title ?? 'Interactive chart');
    root.dataset.flintChartId = chartId;
    applyStyles(body, {
        display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gridTemplateRows: 'minmax(0, auto) auto',
        alignItems: 'stretch', minWidth: '0',
    });
    if (body !== root) {
        body.dataset.flintChartBody = '';
        // Rows: controls above, the chart, controls below.
        applyStyles(root, {
            display: 'grid', gridTemplateColumns: 'max-content', gridTemplateRows: 'auto auto auto',
            alignItems: 'start', columnGap: '12px', rowGap: '8px', minWidth: '0',
        });
        applyStyles(body, { gridColumn: '1', gridRow: '2' });
        root.append(body);
    }
    chart.dataset.flintChart = '';
    // The chart keeps its compiled width; handling any overflow is the host's decision.
    applyStyles(chart, { gridColumn: '1', gridRow: '1', minWidth: '0', position: 'relative' });
    body.append(chart);
    container.replaceChildren(root);
    for (const definition of interactions.filter(isContextMenu)) {
        if (definition.contextMenu.options.render !== false) strips.push(mountContextMenu(root, definition));
    }

    const scheduleRender = (): void => {
        if (!renderer || updateTimer !== undefined || destroyed) return;
        updateTimer = window.setTimeout(() => {
            updateTimer = undefined;
            void renderer?.setViewports({ ...state });
        }, 0);
    };
    const currentViewports = (): CategoryViewport[] => renderer?.getViewports?.() ?? renderer?.viewports ?? [];
    const syncRails = (): void => {
        for (const viewport of currentViewports()) {
            state[viewport.channel] = clampViewportStart(viewport, state[viewport.channel] ?? 0);
            rails.get(viewport.channel)?.setViewport(viewport, state[viewport.channel] ?? 0);
        }
    };
    const setViewport = (channel: ViewportChannel, requestedStart: number): void => {
        const viewport = currentViewports().find((candidate) => candidate.channel === channel);
        if (!viewport) return;
        state[channel] = clampViewportStart(viewport, requestedStart);
        rails.get(channel)?.update(state[channel] ?? 0);
        scheduleRender();
    };
    const unsupportedUpdate = (update: ChartUpdate): ChartUpdateResult => ({
        status: 'unsupported',
        resolvedTargets: 0,
        unresolvedTargets: [],
        unsupportedOps: [...new Set(update.ops.map((op) => op.op))],
    });

    /** The rows the filters leave the chart showing, each under the filters `held` gives it: the last control that narrows them decides. */
    const filterStrips = new Map<FilterControlsDef, MountedFilterStrip>();
    /** The filters a control holds once its options follow other rows, until the chart takes them. */
    const followedFilters = new Map<FilterControlsDef, Record<string, FilterValue>>();
    const heldFilters = (definition: FilterControlsDef): Readonly<Record<string, FilterValue>> => {
        const followed = followedFilters.get(definition);
        return followed ? { ...definition.filterControls.getDefaults(), ...followed } : definition.filterControls.getFilters();
    };
    const filteredRows = (of: Rows, held = heldFilters): Rows | undefined =>
        filterDefs.reduce<Rows | undefined>((shown, definition) => definition.filterControls.shownRows(held(definition), of) ?? shown, undefined);
    const firstRows = filteredRows(input.data.values ?? [], startingFilters);
    let framesMemo: { of: Rows; key: string; frames: Rows[] | undefined } | undefined;
    /** The rows each value of a playing field shows, under the other filters `held` gives; undefined where no field plays with shared axes. */
    const playFrames = (of: Rows, held = heldFilters): Rows[] | undefined => {
        const narrowing = filterDefs.filter((definition) => (definition.filterControls.options.mode ?? 'filter') === 'filter');
        // A field the chart's `version` channel names is held by the plan, as `chart_spec` asks.
        const planned = versionEncoding(currentInput.chart_spec.encodings)?.field;
        const playing = narrowing.flatMap((definition) => definition.playback?.axes === 'shared'
            ? (descriptorsFor.get(definition) ?? []).filter((descriptor) => descriptor.play && descriptor.required && descriptor.field !== planned)
            : []);
        if (playing.length === 0) return undefined;
        const filters: Record<string, FilterValue> = Object.assign({}, ...narrowing.map(held));
        for (const descriptor of playing) delete filters[descriptor.field];
        const key = JSON.stringify([filters, playing.map((descriptor) => [descriptor.field, descriptor.values])]);
        if (framesMemo?.of === of && framesMemo.key === key) return framesMemo.frames;
        const passing = of.filter((row) => rowMatchesFilters(row, filters));
        const frames = playing.flatMap((descriptor) => descriptor.values
            .map((value) => passing.filter((row) => sameFilterValue(row[descriptor.field], value))))
            .filter((frame) => frame.length > 0);
        framesMemo = { of, key, frames: frames.length > 1 ? frames : undefined };
        return framesMemo.frames;
    };
    const reportedAxes = new Set<string>();
    /** Holds the chart's measure axes over the frames a playing field steps through, and reports what it could not hold. */
    const holdAxes = (target: InteractiveRenderer, frames: Rows[] | undefined): void => {
        const outcome = target.holdAxes?.(frames);
        if (!outcome) return;
        const found: ChartWarning[] = [
            ...outcome.released.map((axis): ChartWarning => ({
                severity: 'info',
                code: axis.version ? 'version_axis_follows' : 'playback_axis_follows_steps',
                message: axis.version
                    ? `The ${axis.channel} axis${axis.field ? ` (${axis.field})` : ''} follows each version of ${axis.version}: its largest value differs ${Math.round(axis.ratio)}× between versions, past the ${HELD_AXIS_PEAK_RATIO}× one shared axis can show.`
                    : `The ${axis.channel} axis${axis.field ? ` (${axis.field})` : ''} follows each step of the playback: its largest value differs ${Math.round(axis.ratio)}× between steps, past the ${HELD_AXIS_PEAK_RATIO}× one shared axis can show.`,
                channel: axis.channel,
                ...(axis.field ? { field: axis.field } : {}),
            })),
            ...(outcome.own ? [{
                severity: 'warning',
                code: 'playback_axes_not_held',
                message: 'This chart reads its measures against scales of their own (a panel\'s, a table column\'s), so its axes follow each step of the playback instead of holding across them.',
            } satisfies ChartWarning] : []),
        ];
        for (const warning of found) {
            const key = `${warning.code}:${warning.channel ?? ''}`;
            if (reportedAxes.has(key)) continue;
            reportedAxes.add(key);
            warnings.push(warning);
            console.warn(`[flint-chart] ${chartId}: ${warning.code}: ${warning.message}`);
        }
    };
    const namesRows = (op: ChartUpdate['ops'][number]): boolean => op.op === 'set-data' && op.source === 'main';
    const rowsOf = (update: ChartUpdate): Rows | undefined => {
        const op = update.ops.find(namesRows);
        return op?.op === 'set-data' ? op.value.rows : undefined;
    };
    /** The rows the host's layers name for the chart, the last layer's where several do. */
    const hostRows = (): Rows | undefined => [...hostLayers.values()].reduce<Rows | undefined>((rows, update) => rowsOf(update) ?? rows, undefined);
    /** A host's layer as the chart takes it: the rows it names are the data, which the filters narrow. */
    const narrowedLayer = (update: ChartUpdate): ChartUpdate => {
        const rows = rowsOf(update);
        const shown = rows && filteredRows(rows);
        return shown
            ? { ...update, ops: update.ops.map((op) => (op.op === 'set-data' && namesRows(op) ? { ...op, value: { ...op.value, rows: shown } } : op)) }
            : update;
    };
    /** A filter's update as the chart takes it: under rows the host names, the host's layer carries the rows the filter leaves. */
    const filterLayer = (update: ChartUpdate): ChartUpdate => (hostRows() ? { ...update, ops: update.ops.filter((op) => !namesRows(op)) } : update);
    const optionsOf = (descriptors: readonly { field: string; values: readonly unknown[] }[]): string =>
        JSON.stringify(descriptors.map((descriptor) => [descriptor.field, descriptor.values]));
    /**
     * Binds the filters to the data they narrow: the rows the host names, or else the input's. Each
     * control then offers the values of those rows, and lets go of a held value they no longer have;
     * a field that always shows one value moves to the first.
     */
    const boundRows = (base: ChartAssemblyInput = currentInput): Rows => hostRows() ?? base.data.values ?? [];
    const bindFilters = (base: ChartAssemblyInput = currentInput): void => {
        const rows = boundRows(base);
        for (const definition of filterDefs) {
            definition.filterControls.bindRows(rows);
            const descriptors = describeControls({ ...base, data: { values: [...rows] } }, definition, interactions);
            if (optionsOf(descriptors) === optionsOf(descriptorsFor.get(definition) ?? [])) continue;
            descriptorsFor.set(definition, descriptors);
            const kept = Object.fromEntries(Object.entries(definition.filterControls.getFilters()).flatMap(([field, value]) => {
                const offered = descriptors.find((descriptor) => descriptor.field === field)?.values;
                if (!offered || !('in' in value)) return [[field, value]];
                const present = value.in.filter((held) => offered.some((candidate) => sameFilterValue(candidate, held)));
                return present.length > 0 ? [[field, { in: present }]] : [];
            }));
            definition.filterControls.setDefaults(requiredDefaults(descriptors, kept));
            followedFilters.set(definition, kept);
            if (filterStrips.has(definition)) mountStrip(definition);
        }
    };
    /** The rows the chart on screen asked a new chart for, until that chart is drawn. */
    let asking: { rows?: Rows | undefined; made?: true } = {};
    const asksThrough = (ask: typeof asking) => (rows: Rows | undefined): void => {
        ask.rows = rows;
        ask.made = true;
    };
    const firstFrames = playFrames(input.data.values ?? [], startingFilters);
    const ready = adapter.mount(chart, versioned(input), {
        reveal: !options.replaces, onRebuild: asksThrough(asking), ...(firstRows ? { rows: firstRows } : {}), ...(firstFrames ? { frames: firstFrames } : {}),
    }).then(async (mounted) => {
        if (destroyed) {
            mounted.destroy();
            return;
        }
        renderer = mounted;
        listenTo(mounted);
        reported = stateOf(mounted);
        warnings.push(...(mounted.warnings ?? []));
        if (warnings.length > 0) {
            // A host that never reads `surface.warnings` still learns what the chart dropped.
            console.warn([
                `[flint-chart] ${chartId}: ${warnings.length} interaction warning${warnings.length === 1 ? '' : 's'}`,
                ...warnings.map((warning) => `  - ${warning.code}: ${warning.message}`),
            ].join('\n'));
        }
        const initialUpdates = options.updates ?? [];
        if (initialUpdates.length > 0) {
            if (!mounted.setUpdates) throw new Error('This interactive backend does not support chart updates.');
            const results = await mounted.setUpdates(initialUpdates, { transition: { duration: 0 } });
            results.forEach((result, index) => {
                if (result.status === 'applied') return;
                const parts = [
                    result.unresolvedTargets.length > 0
                        ? `${result.unresolvedTargets.length} target${result.unresolvedTargets.length === 1 ? '' : 's'} matched nothing`
                        : '',
                    result.unsupportedOps.length > 0 ? `unsupported: ${result.unsupportedOps.join(', ')}` : '',
                ].filter(Boolean);
                const warning: ChartWarning = {
                    severity: 'warning',
                    code: result.status === 'unsupported' ? 'unsupported_update' : 'partially_applied_update',
                    message: `Update "${initialUpdates[index]?.id}" was ${result.status.replace('-', ' ')}: ${parts.join('; ')}.`,
                    update: {
                        id: initialUpdates[index]?.id ?? '',
                        unsupportedOps: result.unsupportedOps,
                        unresolvedTargets: result.unresolvedTargets,
                    },
                };
                warnings.push(warning);
                console.warn(`[flint-chart] ${chartId}: ${warning.code}: ${warning.message}`);
            });
        }
        for (const viewport of mounted.viewports) {
            state[viewport.channel] = 0;
            const rail = createViewportRail(viewport, 0, (start) => setViewport(viewport.channel, start));
            rails.set(viewport.channel, rail);
            const railTop = viewport.channel === 'x' ? mounted.getViewportGeometry?.('x')?.railTop : undefined;
            if (railTop !== undefined) {
                // The chart keeps room for the rail under its axis, above the source line at its foot.
                if (getComputedStyle(chart).position === 'static') chart.style.position = 'relative';
                applyStyles(rail.element, { position: 'absolute', left: '0', top: `${railTop}px` });
                chart.append(rail.element);
                continue;
            }
            if (viewport.channel === 'x') {
                rail.element.style.gridColumn = '1';
                rail.element.style.gridRow = '2';
                body.style.rowGap = `${RAIL_ROW_GAP}px`;
            } else {
                rail.element.style.gridColumn = '2';
                rail.element.style.gridRow = '1';
                body.style.gridTemplateColumns = `minmax(0, 1fr) ${RAIL_THICKNESS}px`;
                body.style.columnGap = `${RAIL_GAP}px`;
            }
            body.append(rail.element);
        }
        const syncRailExtents = (): void => {
            const extent = renderedChartExtent(chart);
            const xGeometry = renderer?.getViewportGeometry?.('x');
            const yGeometry = renderer?.getViewportGeometry?.('y');
            rails.get('x')?.setGeometry(xGeometry?.offset ?? 0, xGeometry?.extent ?? extent.width);
            if (xGeometry?.railTop !== undefined && rails.get('x')?.element.parentElement === chart) {
                rails.get('x')!.element.style.top = `${xGeometry.railTop}px`;
            }
            rails.get('y')?.setGeometry(yGeometry?.offset ?? 0, yGeometry?.extent ?? extent.height);
            // Sizing to content keeps the surface honest when the chart is wider than its host.
            root.style.width = 'max-content';
        };
        syncRailExtents();
        window.setTimeout(syncRailExtents, 0);
        await mountFilters(mounted);
    }).finally(() => {
        // A mount that fails part-way still shows the chart it seeded empty.
        if (!destroyed) void renderer?.reveal?.();
    });

    const applyFilter = async (
        definition: FilterControlsDef,
        payload: FilterControlsPayload,
        source: 'reader' | 'host',
        target: InteractiveRenderer | undefined = renderer,
        transition: ChartUpdateTransition | false | undefined = definition.transition,
        changed = true,
    ): Promise<ChartUpdateResult | null> => {
        if (destroyed || !target?.getInteractionContext) return null;
        const handled = definition.handle(payload, target.getInteractionContext());
        if (!handled) return null;
        followedFilters.delete(definition);
        if (!target.applyUpdate) return unsupportedUpdate(handled);
        holdAxes(target, playFrames(boundRows()));
        const narrowed = filterLayer(handled);
        const moved = transition !== undefined ? { transition } : {};
        // Where the host's layers carry the rows, they are what moves: the filter's own update lands at once.
        const carried = changed ? [...hostLayers.values()].filter((layer) => rowsOf(layer)) : [];
        const result = await target.applyUpdate(narrowed, {
            interactionId: definition.id,
            source,
            ...(carried.length > 0 ? { transition: { duration: 0 } } : moved),
        });
        const by: ChangeOrigin = { source, interactionId: definition.id };
        for (const layer of carried) await target.applyUpdate(narrowedLayer(layer), { ...moved, ...by });
        syncRails();
        return target === renderer ? redrawForRows(narrowed, result, transition, changed ? by : undefined) : result;
    };
    /** Sends each control's filters to the chart again, after the data they narrow changed. */
    const refilter = async (target: InteractiveRenderer | undefined = renderer, transition?: ChartUpdateTransition | false): Promise<void> => {
        for (const definition of filterDefs) {
            const filters = heldFilters(definition);
            if (Object.keys(filters).length === 0 && !followedFilters.has(definition)) continue;
            await applyFilter(definition, { filters }, 'host', target, transition, false);
        }
    };
    function mountStrip(definition: FilterControlsDef): void {
        filterStrips.get(definition)?.destroy();
        filterStrips.delete(definition);
        const descriptors = descriptorsFor.get(definition) ?? [];
        if (descriptors.length === 0) return;
        filterStrips.set(definition, mountFilterStrip({
            root,
            descriptors,
            runtime: definition.filterControls,
            placement: resolveFilterPlacement(definition.filterControls.options.placement),
            ...(definition.playback ? { label: 'Playback' } : {}),
            // A step the control times itself (a field that plays) still jumps where the chart's motion is off.
            dispatch: (payload, shown) => applyFilter(definition, payload, 'reader', undefined,
                transitionDuration(definition.transition, options.transition) > 0 ? shown?.transition ?? definition.transition : false),
        }));
    }
    async function mountFilters(mounted: InteractiveRenderer): Promise<void> {
        if (filterDefs.length === 0) return;
        if (mounted.viewports.length > 0 && !mounted.getViewports
            && filterDefs.some((definition) => (definition.filterControls.options.mode ?? 'filter') === 'filter')) {
            // This backend swaps its rows on every scroll, which would undo a filter.
            const warning: ChartWarning = {
                severity: 'warning',
                code: 'filter_controls_windowed',
                message: 'Filter controls are not drawn on a chart that scrolls its categories; narrow the data before mounting instead.',
            };
            warnings.push(warning);
            console.warn(`[flint-chart] ${chartId}: ${warning.code}: ${warning.message}`);
            return;
        }
        if (hostRows()) bindFilters();
        for (const definition of filterDefs) {
            // A required field holds its `initial` value, or else its first, and Clear returns to it.
            definition.filterControls.setDefaults(requiredDefaults(descriptorsFor.get(definition) ?? [], definition.filterControls.getFilters()));
            const initial = definition.filterControls.getFilters();
            // The rows a filter starts with are how the chart first shows, so they draw at once.
            if (Object.keys(initial).length > 0) await applyFilter(definition, { filters: initial }, 'host', mounted, { duration: 0 });
        }
        const plotBox = (): { left: number; top: number; width: number; height: number } | undefined => {
            const x = renderer?.getViewportGeometry?.('x');
            const y = renderer?.getViewportGeometry?.('y');
            if (!x || !y) return undefined;
            const bodyRect = body.getBoundingClientRect();
            const chartRect = chart.getBoundingClientRect();
            const scale = body.offsetWidth > 0 ? bodyRect.width / body.offsetWidth : 1;
            return {
                left: (chartRect.left - bodyRect.left) / scale + x.offset,
                top: (chartRect.top - bodyRect.top) / scale + y.offset,
                width: x.extent,
                height: y.extent,
            };
        };
        strips.push(mountFilterEmptyNotice({
            body,
            runtimes: filterDefs.map((definition) => definition.filterControls),
            plotBox,
            onClear: () => { for (const definition of filterDefs) void applyFilter(definition, { reset: true }, 'reader'); },
        }));
        for (const definition of drawnFilters) {
            mountStrip(definition);
            strips.push({ destroy: () => filterStrips.get(definition)?.destroy() });
        }
    }

    /** What a chart's reader committed on it (a selection, hidden series, a zoom), each as it was given. */
    const readerLayers = (of: InteractiveRenderer): ChartUpdate[] =>
        (of.getHeldUpdates?.() ?? []).flatMap((entry) => (entry.reader ? [entry.reader] : []));
    const trackHostLayer = (update: ChartUpdate, phase: ChartChangePhase | undefined): void => {
        if (phase === undefined || phase === 'commit') hostLayers.set(update.id, update);
    };

    let latestInput = 0;
    let latestRows = 0;
    let latestRoom = 0;
    /** The room the host last gave the chart; a chart mounted later lays out for it. */
    let room: { width?: number; height?: number } | undefined;
    let inputQueue: Promise<unknown> = Promise.resolve();
    let settled = false;
    void ready.then(() => { settled = true; }, () => undefined);
    /**
     * Rows the chart cannot draw as it is built (a KPI card per row, labels that fit only these
     * bars) draw it again for them: rows an update named and the chart refused, or rows a change
     * left it with and it asked a new chart for. The input and its filters stay as they were.
     * Waits for the redraw, except while the chart is still mounting.
     */
    async function redrawForRows<Result extends ChartUpdateResult | undefined>(
        update: ChartUpdate | undefined,
        result: Result,
        transition?: ChartUpdateTransition | false,
        by: ChangeOrigin = { source: 'host' },
    ): Promise<Result> {
        const named = update?.ops.find((entry) => entry.op === 'set-data' && entry.source === 'main');
        const refused = named?.op === 'set-data' && result?.unsupportedOps.includes('set-data') ? named.value.rows : undefined;
        if (!asking.made && !refused) return result;
        const rows = asking.made ? asking.rows : refused;
        asking.made = undefined;
        const ticket = ++latestRows;
        // While the chart is still mounting, the rows are how it first shows, so they draw at once.
        const swap = settled ? transition : { duration: 0 };
        const run = inputQueue.then(() => (ticket === latestRows
            ? drawInput({ rows, by }, swap !== undefined ? { transition: swap } : {}, () => ticket !== latestRows)
            : undefined));
        inputQueue = run.catch(() => undefined);
        if (settled) await run;
        return result && drawnRowsResult(result) as Result;
    }
    /** A result as it reads once the rows it refused are drawn. */
    const drawnRowsResult = (result: ChartUpdateResult): ChartUpdateResult => {
        const unsupportedOps = result.unsupportedOps.filter((entry) => entry !== 'set-data');
        const missing = unsupportedOps.length > 0 || result.unresolvedTargets.length > 0;
        return { ...result, unsupportedOps, status: missing ? 'partially-applied' : 'applied' };
    };
    /**
     * Draws a new input in place. The chart mounts beside the one on screen, takes the host's
     * layers and the filters, and the two trade places through `transitionBetween`: marks naming the
     * same elements morph, the rest cross-fades. A reader's own state starts afresh. One input
     * draws at a time; a call that a newer one overtakes while it waits is dropped.
     */
    function setInput(next: ChartAssemblyInput, setOptions: Pick<ChartUpdateApplyOptions, 'transition'> = {}): Promise<void> {
        const ticket = ++latestInput;
        const run = inputQueue.then(() => (ticket === latestInput ? drawInput({ input: next }, setOptions, () => ticket !== latestInput) : undefined));
        inputQueue = run.catch(() => undefined);
        return run.then(() => undefined);
    }

    /**
     * `redraw` is a new input, the input on screen built again for other rows (every row of it
     * where none is named), or built again for the room it now has. A renderer that plans for its
     * rows mounts that input for them and keeps its filters and its reader's state; any other draws
     * the rows as its input. A chart built again for its room keeps them too. Resolves false where
     * the chart for its room scrolls its categories, which only a new mount draws.
     */
    async function drawInput(
        redraw: { input: ChartAssemblyInput } | { rows: Rows | undefined; by: ChangeOrigin } | { room: true },
        setOptions: Pick<ChartUpdateApplyOptions, 'transition'>,
        superseded: () => boolean,
    ): Promise<boolean> {
        await ready;
        if (destroyed || !renderer) return true;
        const rowsOnly = 'rows' in redraw;
        const planned = rowsOnly && renderer.plansRows === true;
        const next: ChartAssemblyInput = 'input' in redraw ? redraw.input
            : !rowsOnly || planned || !redraw.rows ? currentInput
            : { ...currentInput, data: { values: [...redraw.rows] } };
        const nextAsking: typeof asking = {};
        if ('input' in redraw && (next === currentInput || JSON.stringify(next) === JSON.stringify(currentInput))) return true;
        if (JSON.stringify(next.interaction_spec ?? null) !== JSON.stringify(currentInput.interaction_spec ?? null)) {
            throw new Error('setInput keeps the interactions the chart mounted with; mount the chart again to change interaction_spec.');
        }
        if (rails.size > 0) {
            if ('room' in redraw) return false;
            throw new Error('setInput cannot replace a chart that scrolls its categories; mount it again instead.');
        }
        const stage = document.createElement('div');
        stage.dataset.flintChart = '';
        applyStyles(stage, { gridColumn: '1', gridRow: '1', minWidth: '0', position: 'relative', opacity: '0' });
        // The body keeps the size it has until the swap moves it to the size it has around the next chart.
        const held = { width: body.style.width, height: body.style.height };
        const release = (): void => { applyStyles(body, held); };
        const hold = (width: number, height: number): void => { applyStyles(body, { width: `${width}px`, height: `${height}px` }); };
        const measure = (): { width: number; height: number } => {
            const box = body.getBoundingClientRect();
            const scale = body.offsetWidth > 0 ? box.width / body.offsetWidth : 1;
            return { width: box.width / scale, height: box.height / scale };
        };
        const fromSize = measure();
        hold(fromSize.width, fromSize.height);
        body.append(stage);
        let mounted: InteractiveRenderer;
        try {
            // A new input is built for the rows it will show: those the host's layers name, or else its own, as the filters narrow them.
            const named = hostRows();
            const shown = 'rows' in redraw ? (planned ? redraw.rows : undefined) : filteredRows(named ?? next.data.values ?? []) ?? named;
            const frames = playFrames(boundRows(next));
            mounted = await adapter.mount(stage, versioned(next), {
                onRebuild: asksThrough(nextAsking),
                ...(shown ? { rows: shown } : {}),
                ...(frames ? { frames } : {}),
                ...(room ? { size: room } : {}),
            });
        } catch (error) {
            stage.remove();
            release();
            throw error;
        }
        if (destroyed || superseded() || mounted.viewports.length > 0) {
            mounted.destroy();
            stage.remove();
            release();
            if (destroyed || superseded()) return true;
            if ('room' in redraw) return false;
            throw new Error('setInput cannot draw a chart that scrolls its categories; mount it again instead.');
        }
        const keeps = planned || ('room' in redraw && !!mounted.takeHeldUpdates);
        if (!keeps) for (const interaction of interactions) if (!isExternalInteraction(interaction)) interaction.onReset?.();
        const jump: ChartUpdateTransition = { duration: 0 };
        const carried = new Map(hostLayers);
        const layer = document.createElement('div');
        applyStyles(layer, { gridColumn: '1', gridRow: '1', position: 'relative', pointerEvents: 'none', zIndex: '5' });
        const previous = renderer;
        const before = rowsOnly ? reported : undefined;
        // A chart unmounted mid-swap, or a swap that fails, takes the chart it was mounting with it.
        const discard = (): void => {
            mounted.destroy();
            stage.remove();
            layer.remove();
            release();
        };
        try {
            if (keeps) {
                // The same chart built again for other rows holds what the one it replaces held, in
                // that order: the host's layers, the filters, and what its reader selected, hid and zoomed to.
                const held = renderer.getHeldUpdates?.() ?? [];
                const place = new Map(held.map((entry, index) => [entry.id, index]));
                const placeOf = (update: ChartUpdate): number => place.get(update.id) ?? held.length;
                const context = mounted.getInteractionContext?.();
                const filtered = filterDefs.flatMap((definition) => {
                    const filters = definition.filterControls.getFilters();
                    const update = context && Object.keys(filters).length > 0 ? definition.handle({ filters }, context) : null;
                    const layer = update && filterLayer(update);
                    return layer && layer.ops.length > 0 ? [layer] : [];
                });
                const layers = [...[...carried.values()].map(narrowedLayer), ...filtered, ...readerLayers(renderer)];
                await mounted.takeHeldUpdates?.(layers.sort((a, b) => placeOf(a) - placeOf(b)), renderer.getShownRows?.());
            } else {
                if (!rowsOnly) bindFilters(next);
                if (carried.size > 0) await mounted.setUpdates?.([...carried.values()].map(narrowedLayer), { transition: jump });
                if (!rowsOnly) await refilter(mounted, jump);
            }
            if (destroyed) {
                discard();
                return true;
            }
            body.append(layer);
            release();
            chart.style.display = 'none';
            const toSize = measure();
            chart.style.display = '';
            hold(fromSize.width, fromSize.height);
            await transitionBetween({
                from: { element: chart, source: previous },
                to: { element: stage, source: mounted },
                stage: layer,
                duration: transitionDuration(setOptions.transition, options.transition),
                easing: transitionEasing(setOptions.transition, options.transition),
                onFrame: (t) => hold(
                    fromSize.width + (toSize.width - fromSize.width) * t,
                    fromSize.height + (toSize.height - fromSize.height) * t,
                ),
            });
        } catch (error) {
            discard();
            throw error;
        }
        if (destroyed) {
            discard();
            return true;
        }
        layer.remove();
        release();
        stage.style.opacity = '';
        previous.destroy();
        chart.remove();
        chart = stage;
        renderer = mounted;
        // What the new chart asked while it took its layers is settled by the rows it was built for.
        nextAsking.made = undefined;
        asking = nextAsking;
        if (!rowsOnly) currentInput = next;
        listenTo(mounted);
        // The chart that asked for this one reported nothing: the change is reported here, as whoever made it.
        const state = stateOf(mounted);
        const change = before && state && 'by' in redraw ? createChangeFilter(before)({ phase: 'commit', ...redraw.by, state }) : null;
        if (change) report(change);
        else reported = state;
        // The warnings are the drawn chart's: a new chart type may admit other interactions.
        warnings.splice(0, warnings.length, ...(options.warnings ?? []), ...(mounted.warnings ?? []));
        root.setAttribute('aria-label', options.ariaLabel ?? next.chart_spec.title ?? 'Interactive chart');
        // Host calls made while the two charts traded places reached the chart that left.
        for (const [id, update] of hostLayers) if (carried.get(id) !== update) await mounted.applyUpdate?.(narrowedLayer(update), { transition: jump });
        for (const id of carried.keys()) if (!hostLayers.has(id)) await mounted.clearUpdate?.(id);
        return true;
    }

    return {
        element: root,
        chartId,
        ready,
        interactions,
        warnings: ready.then(() => warnings as readonly ChartWarning[], () => warnings as readonly ChartWarning[]),
        get layout() {
            return renderer?.layout;
        },
        getViewportState: () => ({ ...state }),
        setViewport,
        dispatch: async (interactionId, payload, dispatchOptions) => {
            await ready;
            if (destroyed) return null;
            const interaction = externalInteractions.get(interactionId);
            if (!interaction) {
                const definition = interactions.find((candidate) => candidate.id === interactionId);
                throw new Error(definition
                    ? `Interaction "${interactionId}" is a canvas interaction and cannot receive external payloads.`
                    : `External interaction "${interactionId}" is not defined.`);
            }
            if (!renderer?.getInteractionContext) {
                throw new Error('This interactive backend does not provide interaction context.');
            }
            if (isFilterControls(interaction)) {
                return applyFilter(interaction, payload as FilterControlsPayload, 'host', undefined,
                    dispatchOptions?.transition ?? interaction.transition);
            }
            const update = interaction.handle(payload, renderer.getInteractionContext());
            if (!update) return null;
            if (!renderer.applyUpdate) return unsupportedUpdate(update);
            trackHostLayer(update, dispatchOptions?.phase);
            return renderer.applyUpdate(update, {
                interactionId,
                ...(dispatchOptions?.phase ? { phase: dispatchOptions.phase } : {}),
                ...((dispatchOptions?.transition ?? interaction.transition) !== undefined
                    ? { transition: dispatchOptions?.transition ?? interaction.transition }
                    : {}),
            });
        },
        applyUpdate: async (update, applyOptions) => {
            await ready;
            if (destroyed || !renderer?.applyUpdate) return unsupportedUpdate(update);
            trackHostLayer(update, applyOptions?.phase);
            const preview = applyOptions?.phase === 'preview';
            const data = !preview && rowsOf(update) !== undefined;
            if (data) bindFilters();
            const result = await renderer.applyUpdate(narrowedLayer(update), applyOptions);
            if (data) await refilter(renderer, { duration: 0 });
            return preview ? result : redrawForRows(update, result, applyOptions?.transition, {
                source: applyOptions?.source ?? 'host',
                ...(applyOptions?.interactionId !== undefined ? { interactionId: applyOptions.interactionId } : {}),
            });
        },
        setUpdates: async (updates, options) => {
            await ready;
            if (destroyed || !renderer?.setUpdates) {
                return updates.map(unsupportedUpdate);
            }
            hostLayers.clear();
            for (const update of updates) hostLayers.set(update.id, update);
            bindFilters();
            // The host's updates are replaced; what the reader committed stays, less a window a new update frames over.
            const framed = updates.some((update) => update.ops.some((op) => op.op === 'set-viewport'));
            const kept = readerLayers(renderer)
                .map((update) => (framed ? { ...update, ops: update.ops.filter((op) => op.op !== 'set-viewport') } : update))
                .filter((update) => update.ops.length > 0);
            const results = (await renderer.setUpdates([...updates.map(narrowedLayer), ...kept], options)).slice(0, updates.length);
            await refilter(renderer, { duration: 0 });
            if (!asking.made) return results;
            await redrawForRows(undefined, undefined, options?.transition);
            return results.map(drawnRowsResult);
        },
        clearUpdate: async (id, options) => {
            await ready;
            const cleared = hostLayers.get(id);
            hostLayers.delete(id);
            if (destroyed) return;
            if (cleared && rowsOf(cleared)) {
                bindFilters();
                await refilter(renderer, options?.transition);
            }
            await renderer?.clearUpdate?.(id, options);
            await redrawForRows(undefined, undefined, options?.transition);
        },
        setInput,
        getState: () => (destroyed ? undefined : renderer?.getState?.()),
        onChange: (callback) => {
            changeListeners.add(callback);
            return () => { changeListeners.delete(callback); };
        },
        onInteraction: (callback) => {
            const listener = (event: Event): void => {
                callback((event as CustomEvent<FlintInteractionEventDetail>).detail);
            };
            root.addEventListener('flint-interaction', listener);
            return () => root.removeEventListener('flint-interaction', listener);
        },
        refresh: () => {
            if (!destroyed) renderer?.refresh?.();
        },
        relayout: async (size) => {
            await ready;
            if (destroyed || !renderer) return false;
            room = size;
            if (await renderer.relayout?.(size)) return true;
            const ticket = ++latestRoom;
            const run = inputQueue.then(() => (ticket === latestRoom
                ? drawInput({ room: true }, { transition: { duration: 0 } }, () => ticket !== latestRoom)
                : undefined));
            inputQueue = run.catch(() => undefined);
            return (await run) ?? true;
        },
        destroy: () => {
            if (destroyed) return;
            destroyed = true;
            if (updateTimer !== undefined) window.clearTimeout(updateTimer);
            for (const strip of strips) strip.destroy();
            unsubscribeRenderer?.();
            renderer?.destroy();
            container.replaceChildren();
        },
    };
}
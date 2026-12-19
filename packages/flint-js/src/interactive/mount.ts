import type { ChartAssemblyInput } from '../core/types';
import { isCanvasInteraction } from './interactions';
import { enclosuresOfUpdates, notesOfUpdates, referenceLabelsOfUpdates, referencesOfUpdates, regionsOfUpdates } from './presentation/annotation';
import { composeInteractiveOptions } from './spec/compose';
import { admitVersionControl } from './version-control';
import { mountInteractiveChartSurface } from './surface';
import type {
    BuildInteractiveChartOptions,
    InteractiveBackend,
    InteractiveChartSurface,
    InteractiveRendererLoaders,
    InteractiveRenderers,
} from './types';

const FACTORY_NAMES: Record<InteractiveBackend, string> = {
    vegalite: 'createVegaInteractiveRenderer',
    echarts: 'createEChartsInteractiveRenderer',
    chartjs: 'createChartjsInteractiveRenderer',
    plotly: 'createPlotlyInteractiveRenderer',
};

function missingRenderer(backend: InteractiveBackend): string {
    return `Flint: this entry does not load the ${backend} renderer. Import { ${FACTORY_NAMES[backend]} } from `
        + `'flint-chart/${backend}/interactive' and pass it as renderers.${backend}, or import from `
        + `'flint-chart/react/${backend}' (or 'flint-chart/interactive/${backend}').`;
}

/** A backend's renderer factory: the host's first, then the entry's own loader; an error names the fix. */
export async function rendererFactory<B extends InteractiveBackend>(
    loaders: InteractiveRendererLoaders, given: InteractiveRenderers | undefined, backend: B,
): Promise<NonNullable<InteractiveRenderers[B]>> {
    const own = given?.[backend];
    if (own) return own as NonNullable<InteractiveRenderers[B]>;
    const load = loaders[backend];
    if (load) return load() as Promise<NonNullable<InteractiveRenderers[B]>>;
    throw new Error(missingRenderer(backend));
}

/**
 * Mounts a chart with the renderer factories `loaders` reach, and those `options.renderers` gives.
 * No backend is imported here: an entry names the backends it loads, so a bundler resolves only those.
 */
export function mountChartWith(
    loaders: InteractiveRendererLoaders,
    container: HTMLElement,
    input: ChartAssemblyInput,
    options: BuildInteractiveChartOptions,
): InteractiveChartSurface {
    const { backend, renderer, expressionInterpreter, background, className, ariaLabel, chartId, availableSize, replaces } = options;
    const factory = <B extends InteractiveBackend>(name: B) => rendererFactory(loaders, options.renderers, name);
    // Loaded with the renderer: it reads the theme, which the mount entry does not bundle.
    const sized = async (chartInput: ChartAssemblyInput, room = availableSize): Promise<ChartAssemblyInput> => {
        if (!room) return chartInput;
        const { withCanvasSize } = await import('../core/compute-layout');
        return withCanvasSize(chartInput, room);
    };
    // The spec and the code are two sources of one configuration; the spec comes first.
    const { updates, assistedTargeting, keyboardTargeting, transition, defaults, ...composed } =
        composeInteractiveOptions(input, options);
    const played = backend === 'vegalite' ? admitVersionControl(input, composed.interactions, defaults) : { admitted: composed.interactions, warnings: [] };
    const interactions = played.admitted;
    const warnings = [...composed.warnings, ...played.warnings];
    // The spec's updates are applied here, after the chart is drawn: the chart is drawn without them.
    const { updates: _specUpdates, ...chart } = input;
    const canvasInteractions = interactions.filter(isCanvasInteraction);
    const hoverTolerance = Math.max(0, ...canvasInteractions
        .filter((interaction) => interaction.eventSource.gesture === 'hover')
        .map((interaction) => interaction.eventSource.targetTolerance ?? 0));
    switch (backend) {
        case 'vegalite':
            return mountInteractiveChartSurface(
                container,
                chart,
                {
                    async mount(chartContainer, chartInput, mountOptions) {
                        const createVegaInteractiveRenderer = await factory('vegalite');
                        return createVegaInteractiveRenderer({
                            renderer,
                            // External definitions too: the renderer reports their state (filters).
                            interactions,
                            enableSemanticUpdates: (options.semanticUpdates ?? true)
                                || interactions.length > 0
                                || (updates?.length ?? 0) > 0,
                            expressionInterpreter,
                            background,
                            notes: notesOfUpdates(updates),
                            regions: regionsOfUpdates(updates),
                            references: referencesOfUpdates(updates),
                            referenceLabels: referenceLabelsOfUpdates(updates),
                            defaults,
                            enclosures: enclosuresOfUpdates(updates),
                            assistDistance: assistedTargeting === false
                                ? 0
                                : typeof assistedTargeting === 'object'
                                    && assistedTargeting.maxDistance !== undefined
                                    ? Math.max(0, assistedTargeting.maxDistance)
                                    : undefined,
                            hoverTolerance,
                            targetFeedback: {
                                assisted: typeof assistedTargeting === 'object' ? assistedTargeting : assistedTargeting ? {} : false,
                                keyboard: keyboardTargeting ? {} : false,
                            },
                            keyboardTargeting,
                            transition,
                        }).mount(chartContainer, await sized(chartInput, mountOptions?.size), mountOptions);
                    },
                },
                { className, ariaLabel, chartId, updates, interactions, warnings, transition, replaces },
            );
        case 'echarts':
            return mountInteractiveChartSurface(
                container,
                chart,
                {
                    async mount(chartContainer, chartInput, mountOptions) {
                        const createEChartsInteractiveRenderer = await factory('echarts');
                        return createEChartsInteractiveRenderer({ renderer }).mount(chartContainer, await sized(chartInput, mountOptions?.size));
                    },
                },
                { className, ariaLabel, chartId, updates, interactions, warnings, transition },
            );
        case 'chartjs':
            return mountInteractiveChartSurface(
                container,
                chart,
                {
                    async mount(chartContainer, chartInput, mountOptions) {
                        const createChartjsInteractiveRenderer = await factory('chartjs');
                        return createChartjsInteractiveRenderer().mount(chartContainer, await sized(chartInput, mountOptions?.size));
                    },
                },
                { className, ariaLabel, chartId, updates, interactions, warnings, transition },
            );
        case 'plotly':
            return mountInteractiveChartSurface(
                container,
                chart,
                {
                    async mount(chartContainer, chartInput, mountOptions) {
                        const createPlotlyInteractiveRenderer = await factory('plotly');
                        return createPlotlyInteractiveRenderer().mount(chartContainer, await sized(chartInput, mountOptions?.size));
                    },
                },
                { className, ariaLabel, chartId, updates, interactions, warnings, transition },
            );
    }
}


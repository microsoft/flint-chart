import { createFlintChart } from './chart';

export * from './chart';

/**
 * `FlintChart` with CanvasXpress only, so a bundler resolves no other backend: the app installs
 * canvasxpress and nothing else. Another backend draws where the `renderers` prop gives its factory.
 */
export const FlintChart = createFlintChart({
    canvasxpress: () => import('../canvasxpress/interactive').then((m) => m.createCanvasXpressInteractiveRenderer),
});

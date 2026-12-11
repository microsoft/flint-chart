// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Regression template.
 *
 * A Scatter2D (vars = point ids, smps = [x, y]) with a fitted curve. The fit is
 * NOT always linear:
 *   - the default (and any colour-grouped) fit is CanvasXpress's own least-squares
 *     line via `showRegressionFit` (`true` → one global line + equation + band;
 *     an annotation name → one line PER colour group);
 *   - a non-linear method (log / quadratic / polynomial / exponential / power,
 *     from `chartProperties.regressionMethod`) is drawn with a `decorations`
 *     fit layer, since `showRegressionFit` only ever fits a straight line.
 * A column/row facet puts each subset in its own panel; a `size` channel scales
 * the points.
 */

import { ChartTemplateDef } from '../../core/types';
import { facetBinding, facetConfig } from './channel-kind';

/**
 * Map a flint `regressionMethod` to the CanvasXpress `decorations` fit key (and,
 * for polynomials, the degree). `linear` / undefined return null — the linear path
 * uses `showRegressionFit`, which also carries the equation and confidence band.
 * @private
 */
function resolveFitMethod(method: string | undefined, polyOrder: number | undefined):
    { key: string; order?: number } | null {
    switch (method) {
        case 'log': return { key: 'logarithmic' };
        case 'exp': return { key: 'exponential' };
        case 'pow': return { key: 'power' };
        case 'quad': return { key: 'polynomial', order: 2 };
        case 'poly': return { key: 'polynomial', order: polyOrder || 2 };
        default: return null; // linear / unknown → showRegressionFit
    }
}

const toNum = (raw: any): number | null => {
    const n = raw == null || raw === '' ? null : Number(raw);
    return Number.isNaN(n as number) ? null : n;
};

export const cxRegressionDef: ChartTemplateDef = {
    chart: 'Regression',
    template: { graphType: 'Scatter2D', data: { y: { vars: [], smps: [], data: [] } }, config: {} },
    channels: ['x', 'y', 'color', 'column', 'row', 'size'],
    markCognitiveChannel: 'position',
    declareLayoutMode: () => ({ axisFlags: {} }),

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;
        const xField = channelSemantics.x?.field;
        const yField = channelSemantics.y?.field;
        if (!xField || !yField) return;

        const colorField = channelSemantics.color?.field;
        const sizeField = channelSemantics.size?.field;
        const facet = facetBinding(ctx);

        // Points: [x, y] per observation, with colour/facet (string) and size (numeric)
        // carried as per-variable `z` annotations.
        const vars: string[] = [];
        const data: (number | null)[][] = [];
        const z: Record<string, (string | number | null)[]> = {};
        // Colour/facet are string annotations; the size field is numeric and handled
        // separately below. Exclude size here (and dedupe) so a field shared between
        // size and colour/facet is populated exactly once — as a number — rather than
        // appended twice (which doubled the annotation length and broke alignment).
        const strAnno = [colorField, ...(facet?.fields ?? [])].filter(
            (f, i, a) => f && a.indexOf(f) === i && f !== sizeField,
        ) as string[];
        for (const f of strAnno) z[f] = [];
        if (sizeField) z[sizeField] = [];
        for (let i = 0; i < table.length; i++) {
            vars.push('p' + (i + 1));
            data.push([toNum(table[i][xField]), toNum(table[i][yField])]);
            for (const f of strAnno) z[f].push(String(table[i][f]));
            if (sizeField) z[sizeField].push(toNum(table[i][sizeField]));
        }

        const y = { vars, smps: [xField, yField], data };
        spec.graphType = 'Scatter2D';
        spec.data = Object.keys(z).length ? { y, z } : { y };

        const config: Record<string, any> = {
            ...spec.config,
            graphType: 'Scatter2D',
            xAxis: [xField],
            yAxis: [yField],
            xAxisTitle: xField,
            yAxisTitle: yField,
            showLegend: !!colorField,
            // The fit line alone: no confidence band, no equation text over the points.
            showConfidenceIntervals: false,
            showRegressionFitEquation: false,
        };
        if (colorField) config.colorBy = colorField;
        if (sizeField) config.sizeBy = sizeField;

        const fit = resolveFitMethod(
            (chartProperties as any)?.regressionMethod,
            (chartProperties as any)?.polyOrder,
        );
        if (fit) {
            // Non-linear fit: a decorations layer draws one curve over all points
            // (the engine fits per colour group only for a straight line).
            config.decorations = { [fit.key]: [{ color: 'rgb(220,40,30)' }] };
            config.showDecorations = true;
            if (fit.order != null) config.regressionOrder = fit.order;
        } else {
            // Linear: one line per colour group (annotation name) or one global line.
            config.showRegressionFit = colorField || true;
        }

        if (facet) Object.assign(config, facetConfig(facet, 'variables'));

        spec.config = config;
    },
    properties: [
        {
            key: 'regressionMethod', label: 'Method', type: 'discrete',
            options: [
                { value: 'linear', label: 'Linear' },
                { value: 'log', label: 'Logarithmic' },
                { value: 'exp', label: 'Exponential' },
                { value: 'pow', label: 'Power' },
                { value: 'quad', label: 'Quadratic' },
                { value: 'poly', label: 'Polynomial' },
            ],
            defaultValue: 'linear',
        },
        { key: 'polyOrder', label: 'Poly Order', type: 'continuous', min: 2, max: 10, step: 1, defaultValue: 3 },
    ],
};

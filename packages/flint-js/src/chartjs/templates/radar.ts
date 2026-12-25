// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * Chart.js Radar Chart template.
 *
 * Chart.js has native radar chart support via type: 'radar'.
 *
 * Data model (long format):
 *   x (nominal): metric / axis name
 *   y (quantitative): value for that metric
 *   color (nominal): entity / group
 */

import { ChartTemplateDef, ChartPropertyDef } from '../../core/types';
import { measuredNumber } from '../../core/aggregate';
import {
    extractCategories,
    groupBy,
    getChartJsPalette,
    getSeriesBorderColor,
    getSeriesBackgroundColor,
} from './utils';

/** The mean of a polygon's rows on one axis, null where they hold no value. */
function meanOrNull({ sum, count }: { sum: number; count: number }): number | null {
    return count > 0 ? Math.round((sum / count) * 100) / 100 : null;
}

export const cjsRadarChartDef: ChartTemplateDef = {
    chart: 'Radar Chart',
    template: { mark: 'point', encoding: {} },
    channels: ['x', 'y', 'color', 'column', 'row'],
    markCognitiveChannel: 'position',
    instantiate: (spec, ctx) => {
        const { channelSemantics, table, chartProperties } = ctx;
        const axisField = channelSemantics.x?.field;   // metric names
        const valueField = channelSemantics.y?.field;   // metric values
        const groupField = channelSemantics.color?.field; // entities

        if (!axisField || !valueField) return;

        // Extract unique metrics (radar axes)
        const metrics = extractCategories(table, axisField, channelSemantics.x?.ordinalSortOrder);
        if (metrics.length < 2) return;

        const filled = chartProperties?.filled !== false;
        const fillOpacity = chartProperties?.fillOpacity ?? 0.3;

        const palette = getChartJsPalette(ctx, 'color');

        const config: any = {
            type: 'radar',
            data: {
                labels: metrics,
                datasets: [],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                scales: {
                    r: {
                        beginAtZero: true,
                        ticks: { display: true },
                        pointLabels: { display: true },
                    },
                },
                plugins: {
                    tooltip: { enabled: true },
                },
            },
            // Canvas size from context (no axes)
            _width: Math.max(ctx.canvasSize.width, 350),
            _height: Math.max(ctx.canvasSize.height, 300),
        };

        if (groupField) {
            const groups = groupBy(table, groupField);
            config.options.plugins.legend = { display: true };

            let colorIdx = 0;
            for (const [name, rows] of groups) {
                // Aggregate: mean per metric
                const metricVals = new Map<string, { sum: number; count: number }>();
                for (const row of rows) {
                    const m = String(row[axisField]);
                    const v = measuredNumber(row[valueField]);
                    if (!metricVals.has(m)) metricVals.set(m, { sum: 0, count: 0 });
                    if (!Number.isFinite(v)) continue;
                    const entry = metricVals.get(m)!;
                    entry.sum += v;
                    entry.count++;
                }

                const values = metrics.map(m => {
                    const entry = metricVals.get(m);
                    return entry ? meanOrNull(entry) : 0;
                });

                const borderColor = getSeriesBorderColor(palette, colorIdx);
                const bgColor = getSeriesBackgroundColor(palette, colorIdx, fillOpacity);

                config.data.datasets.push({
                    label: name,
                    data: values,
                    borderColor,
                    backgroundColor: filled ? bgColor : 'transparent',
                    pointBackgroundColor: borderColor,
                    fill: filled,
                    // No point on an axis without a value; the polygon runs on to the next one.
                    ...(values.includes(null) ? { spanGaps: true } : {}),
                });
                colorIdx++;
            }
        } else {
            // Single group
            const metricVals = new Map<string, { sum: number; count: number }>();
            for (const row of table) {
                const m = String(row[axisField]);
                const v = measuredNumber(row[valueField]);
                if (!metricVals.has(m)) metricVals.set(m, { sum: 0, count: 0 });
                if (!Number.isFinite(v)) continue;
                const entry = metricVals.get(m)!;
                entry.sum += v;
                entry.count++;
            }

            const values = metrics.map(m => {
                const entry = metricVals.get(m);
                return entry ? meanOrNull(entry) : 0;
            });

            config.data.datasets.push({
                label: valueField,
                data: values,
                borderColor: getSeriesBorderColor(palette, 0),
                backgroundColor: filled
                    ? getSeriesBackgroundColor(palette, 0, fillOpacity)
                    : 'transparent',
                pointBackgroundColor: getSeriesBorderColor(palette, 0),
                fill: filled,
                // No point on an axis without a value; the polygon runs on to the next one.
                ...(values.includes(null) ? { spanGaps: true } : {}),
            });
            config.options.plugins.legend = { display: false };
        }

        Object.assign(spec, config);
        delete spec.mark;
        delete spec.encoding;
    },
    properties: [
        {
            key: 'filled', label: 'Fill', type: 'discrete', options: [
                { value: true, label: 'Filled (default)' },
                { value: false, label: 'Outline only' },
            ],
        } as ChartPropertyDef,
        { key: 'fillOpacity', label: 'Opacity', type: 'continuous', min: 0.05, max: 0.8, step: 0.05, defaultValue: 0.3 } as ChartPropertyDef,
    ],
};

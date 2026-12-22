// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * CanvasXpress Genome Browser template (graphType 'Genome'). CanvasXpress-
 * exclusive: a track-based genomic layout.
 *
 * Features are drawn as boxes along a genomic coordinate axis. CanvasXpress uses
 * its own `data.tracks` form (NOT a y-matrix): a box track whose features each
 * carry an id, a colour, and one or more `[start, end]` segments:
 *   data.tracks = [{ type: 'box', name, data: [{ id, fill, outline, data: [[start,end]] }] }]
 *
 * Encodings, as a Gantt chart's: `y` = feature id, `x` = start, `x2` = end, `color` = the category
 * that picks each feature's fill from the palette.
 */

import { ChartTemplateDef } from '../../core/types';
import { encodingField, engineLayout } from './channel-kind';

const PALETTE = ['rgb(31,119,180)', 'rgb(214,39,40)', 'rgb(44,160,44)', 'rgb(255,127,14)', 'rgb(148,103,189)', 'rgb(23,190,207)'];

export const cxGenomeDef: ChartTemplateDef = {
    chart: 'Genome Browser',
    template: { graphType: 'Genome', data: { tracks: [] }, config: {} },
    channels: ['y', 'x', 'x2', 'color'],
    markCognitiveChannel: 'position',
    declareLayoutMode: engineLayout,

    instantiate: (spec: any, ctx) => {
        const { channelSemantics, table, encodings } = ctx;

        const labelField = channelSemantics.y?.field ?? encodingField((encodings as any)?.y);
        const startField = channelSemantics.x?.field ?? encodingField((encodings as any)?.x);
        const endField = channelSemantics.x2?.field ?? encodingField((encodings as any)?.x2);
        const colorField = channelSemantics.color?.field ?? encodingField((encodings as any)?.color);
        if (!labelField || !startField || !endField) return;

        let min = Infinity;
        let max = -Infinity;
        const categories: string[] = [];
        const fillOf = (row: any) => {
            if (!colorField) return PALETTE[0];
            const category = String(row[colorField]);
            if (!categories.includes(category)) categories.push(category);
            return PALETTE[categories.indexOf(category) % PALETTE.length];
        };
        const features = table.map((row: any) => {
            const start = Number(row[startField]);
            const end = Number(row[endField]);
            if (start < min) min = start;
            if (end > max) max = end;
            return {
                id: String(row[labelField]),
                fill: fillOf(row),
                outline: 'rgb(0,0,0)',
                data: [[start, end]],
            };
        });

        spec.graphType = 'Genome';
        spec.data = { tracks: [{ type: 'box', name: labelField, data: features }] };
        spec.config = {
            ...spec.config,
            graphType: 'Genome',
            ...(isFinite(min) ? { setMinX: Math.floor(min - (max - min) * 0.05) } : {}),
            ...(isFinite(max) ? { setMaxX: Math.ceil(max + (max - min) * 0.05) } : {}),
            showLegend: false,
        };
    },
};

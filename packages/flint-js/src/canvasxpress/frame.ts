// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * The plot rectangle the layout planned, pinned on the canvas with the room its
 * furniture takes measured around it, as the other canvas backends do.
 */

import type { ChannelSemantics, InstantiateContext } from '../core/types';
import { cutToWidth, valueTickLabels } from '../core/backend-frame';
import type { ReservePart } from '../core/furniture-reserve';
import { printFormatted } from '../core/sample-format';
import { tableTextMeasurer } from '../core/text-width';
import type { CanvasXpressSpec } from './spec';
import { CX_FONT, ONE_D, valueChannelOf } from './planned';

/** The gaps the engine draws around text, in px. */
const CX_GAPS = { edge: 8, valueAxis: 8, bandAxis: 14, title: 6, plotEnd: 4 };

const TWO_D = new Set(['Scatter2D', 'Streamgraph', 'Density', 'Contour']);

/** Tick labels of an axis whose values the engine computes or prints as dates. */
const COMPUTED_TICKS = ['0.000'];
const DATE_TICKS = ['Sep 2024'];

export interface Frame {
    width: number;
    height: number;
    plot: { width: number; height: number };
    /** The room each part takes, as the canvas fit reads it. */
    parts: Partial<Record<ReservePart, number>>;
}

export interface FrameRoom {
    /** Breaks the title block to a width; returns the height and width it takes. */
    title: (width: number) => { height: number; width: number };
    /** The width a title may run to: the box the chart is drawn in. */
    titleWidth: number;
    key: { right: number; bottom: number };
}

interface Side {
    /** The room the tick labels take across the axis. */
    labels: number;
    /** The half-width a last label runs past the axis end. */
    overhang: number;
    titleKey?: string;
    titleSize: number;
    gap: number;
}

const widthAt = (fontSize: number) => tableTextMeasurer(fontSize, CX_FONT, 'normal', 'normal');
const widest = (texts: string[], widthOf: (text: string) => number) => texts.reduce((most, text) => Math.max(most, widthOf(text)), 0);
const sizeOf = (config: Record<string, unknown>, key: string) => (typeof config[key] === 'number' ? (config[key] as number) : 12);

function valueSide(
    config: Record<string, unknown>, axis: 'x' | 'y', rows: any[], cs: ChannelSemantics | undefined, upright: boolean, domain?: [number, number],
): Side {
    const fontSize = sizeOf(config, `${axis}AxisTextFontSize`);
    const bound = (end: 'Min' | 'Max', value: number) => {
        const set = config[`set${end}${axis.toUpperCase()}`];
        return typeof set === 'number' ? set : value;
    };
    const extent = domain ?? (cs?.type === 'quantitative' ? extentOf(rows.map((row) => row[cs.field])) : undefined);
    const labels = config[`${axis}AxisTime`] || cs?.type === 'temporal' ? DATE_TICKS
        : extent ? valueTickLabels([bound('Min', extent[0]), bound('Max', extent[1])], 5, (value) => printFormatted(value, cs?.format))
        : COMPUTED_TICKS;
    const width = widest(labels, widthAt(fontSize));
    return {
        labels: upright ? width : fontSize,
        overhang: upright ? fontSize / 2 : width / 2,
        titleKey: `${axis}AxisTitle`,
        titleSize: sizeOf(config, `${axis}AxisTitleFontSize`),
        gap: CX_GAPS.valueAxis,
    };
}

function bandSide(spec: CanvasXpressSpec, alongWidth: boolean): Side {
    const config = spec.config;
    const fontSize = sizeOf(config, 'smpTextFontSize');
    const limit = typeof config.maxSmpStringLen === 'number' ? config.maxSmpStringLen : Infinity;
    const names = (((spec.data as any)?.y?.smps ?? []) as unknown[]).map((name) => String(name).slice(0, limit));
    const width = widest(names, widthAt(fontSize));
    const turn = typeof config.smpTextRotate === 'number' ? config.smpTextRotate : alongWidth ? 90 : 0;
    const radians = ((alongWidth ? 90 - turn : turn) * Math.PI) / 180;
    const across = alongWidth
        ? Math.abs(width * Math.sin(radians)) + Math.abs(fontSize * Math.cos(radians))
        : Math.abs(width * Math.cos(radians)) + Math.abs(fontSize * Math.sin(radians));
    return {
        labels: Math.ceil(across),
        overhang: 0,
        titleKey: 'smpTitle',
        titleSize: sizeOf(config, 'smpTitleFontSize'),
        gap: CX_GAPS.bandAxis,
    };
}

function extentOf(values: unknown[]): [number, number] {
    const nums = values.map(Number).filter(Number.isFinite);
    return nums.length ? [Math.min(...nums), Math.max(...nums)] : [0, 1];
}

function stackedExtent(spec: CanvasXpressSpec): [number, number] {
    const rows = (((spec.data as any)?.y?.data ?? []) as unknown[][]);
    if (spec.config.graphType !== 'Stacked' && spec.config.areaType !== 'stacked') return extentOf(rows.flat());
    const sums = (rows[0] ?? []).map((_, column) => rows.reduce((sum, row) => sum + (Number(row[column]) || 0), 0));
    return extentOf([0, ...sums]);
}

/**
 * Pin the plot at the planned size and return the canvas that holds it. Returns
 * undefined where the engine keeps its own frame.
 */
export function plannedFrame(
    spec: CanvasXpressSpec, ctx: InstantiateContext, plot: { width: number; height: number }, room: FrameRoom,
): Frame | undefined {
    const config = spec.config;
    const graphType = String(config.graphType ?? spec.graphType ?? '');
    const oneD = ONE_D.has(graphType);
    if (!(oneD || TWO_D.has(graphType)) || config.segregateSamplesBy || config.segregateVariablesBy || config.decorations) return undefined;
    if (!oneD && ([] as unknown[]).concat(config.xAxis ?? []).length > 1 && graphType === 'Scatter2D') return undefined;

    let left: Side;
    let foot: Side | undefined;
    let head: Side | undefined;
    if (oneD) {
        const horizontal = config.graphOrientation === 'horizontal';
        const valueChannel = valueChannelOf(ctx);
        const stacked = graphType === 'Bar' || graphType === 'Stacked' || graphType === 'Line' || graphType === 'Area';
        const value = valueSide(config, 'x', ctx.table, valueChannel, !horizontal, stacked ? stackedExtent(spec) : undefined);
        const band = bandSide(spec, !horizontal);
        left = horizontal ? band : value;
        if (horizontal) head = value;
        else foot = band;
    } else {
        const { x, y } = ctx.channelSemantics;
        const named = (axis: 'x' | 'y', cs: ChannelSemantics | undefined) =>
            (cs && ([] as unknown[]).concat(config[`${axis}Axis`] ?? []).includes(cs.field) ? cs : undefined);
        left = valueSide(config, 'y', ctx.table, named('y', y), true);
        foot = valueSide(config, 'x', ctx.table, named('x', x), false);
    }

    const titleOf = (side: Side | undefined) =>
        (side?.titleKey && typeof config[side.titleKey] === 'string' && config[side.titleKey] ? side.titleSize + CX_GAPS.title : 0);
    const labelsOf = (side: Side | undefined) => (side ? Math.ceil(side.labels + side.gap) : 0);
    // The engine keeps one line of room for an axis title, so a title is cut to its axis on one line.
    const fit = (side: Side | undefined, length: number) => {
        const key = side?.titleKey;
        if (!key || typeof config[key] !== 'string') return;
        config[key] = cutToWidth(config[key] as string, length, widthAt(side.titleSize));
    };
    const across = foot ?? head;
    const overhang = across?.overhang ?? 0;
    const end = 2 * overhang + CX_GAPS.edge;
    const plotLeft = CX_GAPS.edge + labelsOf(left) + titleOf(left);
    // A narrow chart's title may run as wide as its box allows rather than stack into many lines;
    // the plot takes the width the title needs, so the drawing grows wider rather than taller.
    const drawn = plotLeft + plot.width + end + room.key.right;
    const title = room.title(Math.max(drawn, room.titleWidth));
    plot = title.width > drawn ? { ...plot, width: plot.width + Math.ceil(title.width - drawn) } : plot;

    fit(left, plot.height);
    fit(foot, plot.width);
    fit(head, plot.width);

    const top = Math.max(title.height, CX_GAPS.edge) + (head ? 0 : left.overhang);
    const plotTop = top + labelsOf(head) + titleOf(head);
    const bottom = (foot ? labelsOf(foot) + titleOf(foot) : CX_GAPS.plotEnd) + CX_GAPS.edge;

    config.setPlotLeft = Math.round(plotLeft);
    config.setPlotTop = Math.round(plotTop);
    config.setPlotX = Math.round(plot.width);
    config.setPlotY = Math.round(plot.height);
    const parts: Partial<Record<ReservePart, number>> = {
        yLabels: CX_GAPS.edge + labelsOf(left) + end,
        xLabels: labelsOf(across) + CX_GAPS.edge + (foot ? 0 : CX_GAPS.plotEnd),
        title: top,
    };
    if (titleOf(left)) parts.yTitle = titleOf(left);
    if (titleOf(across)) parts.xTitle = titleOf(across);
    if (room.key.right) parts.sideKeys = room.key.right;
    if (room.key.bottom) parts.stackedKeys = room.key.bottom;
    return {
        width: Math.round(plotLeft + plot.width + end + room.key.right),
        height: Math.round(plotTop + plot.height + bottom + room.key.bottom),
        plot,
        parts,
    };
}

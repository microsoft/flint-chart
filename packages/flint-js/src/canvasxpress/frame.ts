// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * The plot rectangle the layout planned, pinned on the canvas with the room its
 * furniture takes measured around it, as the other canvas backends do.
 */

import type { ChannelSemantics, InstantiateContext } from '../core/types';
import { cutToWidth, valueTickLabels } from '../core/backend-frame';
import { printFormatted } from '../core/sample-format';
import { tableTextMeasurer } from '../core/text-width';
import type { CanvasXpressSpec } from './spec';
import { CX_FONT } from './planned';

/** The gaps the engine draws around text, in px. */
const CX_GAPS = { edge: 8, valueAxis: 8, bandAxis: 14, title: 6, plotEnd: 4 };

const ONE_D = new Set(['Bar', 'Stacked', 'Line', 'Area']);
const FRAMED = new Set([...ONE_D, 'Scatter2D']);

export interface FrameRoom {
    title: number;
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
    config: Record<string, unknown>, axis: 'x' | 'y', domain: [number, number], cs: ChannelSemantics | undefined, upright: boolean,
): Side {
    const fontSize = sizeOf(config, `${axis}AxisTextFontSize`);
    const lo = typeof config[`setMin${axis.toUpperCase()}`] === 'number' ? (config[`setMin${axis.toUpperCase()}`] as number) : domain[0];
    const hi = typeof config[`setMax${axis.toUpperCase()}`] === 'number' ? (config[`setMax${axis.toUpperCase()}`] as number) : domain[1];
    const width = widest(valueTickLabels([lo, hi], 5, (value) => printFormatted(value, cs?.format)), widthAt(fontSize));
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
): { width: number; height: number } | undefined {
    const config = spec.config;
    const graphType = String(config.graphType ?? spec.graphType ?? '');
    if (!FRAMED.has(graphType) || config.segregateSamplesBy || config.segregateVariablesBy) return undefined;

    let left: Side;
    let foot: Side | undefined;
    let head: Side | undefined;
    if (ONE_D.has(graphType)) {
        const horizontal = config.graphOrientation === 'horizontal';
        const valueChannel = Object.values(ctx.channelSemantics).find((cs) => cs.field === config.xAxisTitle);
        const value = valueSide(config, 'x', stackedExtent(spec), valueChannel, !horizontal);
        const band = bandSide(spec, !horizontal);
        left = horizontal ? band : value;
        if (horizontal) head = value;
        else foot = band;
    } else {
        const { x, y } = ctx.channelSemantics;
        if (x?.type !== 'quantitative' || y?.type !== 'quantitative') return undefined;
        left = valueSide(config, 'y', extentOf(ctx.table.map((row) => row[y.field])), y, true);
        foot = valueSide(config, 'x', extentOf(ctx.table.map((row) => row[x.field])), x, false);
    }

    const depth = (side: Side | undefined) => {
        if (!side) return 0;
        const title = side.titleKey && typeof config[side.titleKey] === 'string' && config[side.titleKey] ? side.titleSize + CX_GAPS.title : 0;
        return Math.ceil(side.labels + side.gap + title);
    };
    const fit = (side: Side | undefined, length: number) => {
        const key = side?.titleKey;
        if (!key || typeof config[key] !== 'string') return;
        config[key] = cutToWidth(config[key] as string, length, widthAt(side.titleSize));
    };
    fit(left, plot.height);
    fit(foot, plot.width);
    fit(head, plot.width);

    const plotLeft = CX_GAPS.edge + depth(left);
    const plotTop = Math.max(room.title, CX_GAPS.edge) + depth(head) + (head ? 0 : left.overhang);
    const overhang = Math.max(foot?.overhang ?? 0, head?.overhang ?? 0);
    const right = (overhang ? overhang + CX_GAPS.edge : CX_GAPS.plotEnd) + room.key.right;
    const bottom = (foot ? depth(foot) : CX_GAPS.plotEnd) + CX_GAPS.edge + room.key.bottom;

    config.setPlotLeft = Math.round(plotLeft);
    config.setPlotTop = Math.round(plotTop);
    config.setPlotX = Math.round(plot.width);
    config.setPlotY = Math.round(plot.height);
    return {
        width: Math.round(plotLeft + plot.width + right),
        height: Math.round(plotTop + plot.height + bottom),
    };
}

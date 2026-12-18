import type { MorphItem, MorphScene, MorphValueChannel } from '../../interactive/morph';
import { pathRings, type DrawnPath } from '../../interactive/drawn-path';
import type { LegendDomain } from './contracts';
import {
    drawnDataValue,
    identityKey,
    registerMotionTransform,
    trackedKey,
    drawnFieldValue,
    resetOutlineStarts,
    stackGroupMotion,
    stackKey,
    colourOf,
    EMPTY_SCENE,
    IDENTITY_FIELDS,
    WHOLE_IDENTITY,
    WHOLE_KEY_FLAG,
    type ArrivalAxis,
    type DataPosition,
    type MarkMotion,
    type StackExtent,
} from './motion-transform';
import * as vega from 'vega';
import { INTERACTION_KEY, MARK_IDENTITY } from './stores';

/** The drawn state a motion starts from: per mark name, per row key, each channel's value. */
export const SCENE_FROM_SIGNAL = '__flint_scene_from';
/** The move stage's eased progress, 0 to 1; 1 when no motion runs. */
export const SCENE_T_SIGNAL = '__flint_scene_t';
/** The arrive stage's progress: rows new to the chart fade in over it. */
export const SCENE_ENTER_SIGNAL = '__flint_scene_enter';
/** The leave stage's progress: rows gone from the chart fade out over it. */
export const SCENE_EXIT_SIGNAL = '__flint_scene_exit';

/** Whether lines clip to their plot: only while a change moves a scale or adds or drops rows, so a line's ends can slide through the edge. */
export const SCENE_CLIP_SIGNAL = '__flint_scene_clip';

/** Changes for each motion that placed outline starts on its items; null when none. */
export const SCENE_OUTLINE_SIGNAL = '__flint_scene_outline';
/** What an arriving item does: `fade` in a change, `build` on a first paint. */
export const SCENE_EFFECT_SIGNAL = '__flint_scene_effect';
/** The order arriving items start in, or null when they start together. */
export const SCENE_ORDER_SIGNAL = '__flint_scene_order';
/** How far a first paint has revealed the lines and areas along their index axis; null at any other time. */
export const SCENE_REVEAL_SIGNAL = '__flint_scene_reveal';
/** How the title is placed: Vega lays it out (`top`) at rest; a motion holds it where it is told (`none`). */
export const TITLE_ORIENT_SIGNAL = '__flint_title_orient';
/** Where a held title's group stands, in the root group's coordinates. */
export const TITLE_X_SIGNAL = '__flint_title_x';
export const TITLE_Y_SIGNAL = '__flint_title_y';
/** A held subtitle's offset below the title: Vega sets a subtitle at the group's origin when it does not lay the title out. */
export const SUBTITLE_DY_SIGNAL = '__flint_subtitle_dy';

/**
 * Lets a motion hold the title where the resting layouts put it. Vega places a top title against
 * everything drawn, labels included, so an in-between frame whose top label has left the plot's
 * edge would move it; while a change runs the title is placed by position instead.
 */
export function injectTitleMotion(vegaSpec: Record<string, any>): boolean {
    const stated = vegaSpec.title;
    if (!stated) return false;
    const title = typeof stated === 'string' || Array.isArray(stated) ? { text: stated } : stated;
    if ((title.orient ?? 'top') !== 'top' || typeof title.orient === 'object') return false;
    const encode = title.encode ?? {};
    // The older form of `encode` styles the title text itself.
    const parts = 'group' in encode || 'title' in encode || 'subtitle' in encode ? encode : (title.encode ? { title: encode } : {});
    vegaSpec.signals = [
        ...(vegaSpec.signals ?? []),
        { name: TITLE_ORIENT_SIGNAL, value: 'top' },
        { name: TITLE_X_SIGNAL, value: 0 },
        { name: TITLE_Y_SIGNAL, value: 0 },
        { name: SUBTITLE_DY_SIGNAL, value: 0 },
    ];
    vegaSpec.title = {
        ...title,
        orient: { signal: TITLE_ORIENT_SIGNAL },
        encode: {
            ...parts,
            group: { ...(parts.group ?? {}), update: { ...(parts.group?.update ?? {}), x: { signal: TITLE_X_SIGNAL }, y: { signal: TITLE_Y_SIGNAL } } },
            subtitle: { ...(parts.subtitle ?? {}), update: { ...(parts.subtitle?.update ?? {}), dy: { signal: SUBTITLE_DY_SIGNAL } } },
        },
    };
    return true;
}

/** An axis whose room a motion holds: the signals bounding its extent, and the bounds Vega lays it out within at rest. */
export interface AxisExtent {
    readonly key: string;
    readonly min: string;
    readonly max: string;
    readonly restMin: number;
    readonly restMax: number;
}

const AXIS_ORIENTS = new Set(['left', 'right', 'top', 'bottom']);
const axisExtentKey = (scale: string, orient: string): string => `${scale}|${orient}`;

/**
 * An axis property as Vega resolves it (vega-parser's `axis-config`): the axis's own, then the
 * band config for an axis on a band scale, its orient's config, its x or y config, the axis config.
 */
function axisConfigValue(vegaSpec: Record<string, any>, axis: Record<string, any>, property: string, fallback: unknown): any {
    if (axis[property] !== undefined) return axis[property];
    const config = vegaSpec.config ?? {};
    const orient = String(axis.orient);
    const band = scaleTypeOf(vegaSpec, axis.scale) === 'band' ? config.axisBand : undefined;
    const orientConfig = config[`axis${orient.charAt(0).toUpperCase()}${orient.slice(1)}`];
    const xy = orient === 'top' || orient === 'bottom' ? config.axisX : config.axisY;
    for (const source of [band, orientConfig, xy, config.axis]) {
        if (source && Object.prototype.hasOwnProperty.call(source, property)) return source[property];
    }
    return fallback;
}

/** The type of the scale a name refers to, in any scope. */
function scaleTypeOf(vegaSpec: Record<string, any>, name: unknown): string | undefined {
    let type: string | undefined;
    walkVegaScopes(vegaSpec, (scope) => {
        const scale = (scope.scales ?? []).find((entry: Record<string, any>) => entry.name === name);
        if (scale && type === undefined) type = scale.type ?? 'linear';
    });
    return type;
}

/**
 * Lets a motion hold the room each axis takes for its ticks and labels, which places its title.
 * At rest the extent is bounded as the axis or its config states (Vega's 0 to 200 when neither does), so Vega lays the axis out
 * as before; while a change runs both bounds are one held value. An axis whose extent is already
 * fixed keeps it.
 */
export function injectAxisExtentMotion(vegaSpec: Record<string, any>): AxisExtent[] {
    const extents = new Map<string, AxisExtent>();
    walkVegaScopes(vegaSpec, (scope) => {
        for (const axis of scope.axes ?? []) {
            if (typeof axis.scale !== 'string' || !AXIS_ORIENTS.has(axis.orient)) continue;
            const minExtent = axisConfigValue(vegaSpec, axis, 'minExtent', 0);
            const maxExtent = axisConfigValue(vegaSpec, axis, 'maxExtent', 200);
            if (typeof minExtent !== 'number' || typeof maxExtent !== 'number' || minExtent === maxExtent) continue;
            const key = axisExtentKey(axis.scale, axis.orient);
            let entry = extents.get(key);
            if (!entry) {
                const name = `__flint_axis_extent_${key.replace(/\W/g, '_')}`;
                entry = { key, min: `${name}_min`, max: `${name}_max`, restMin: minExtent, restMax: maxExtent };
                extents.set(key, entry);
            }
            axis.minExtent = { signal: entry.min };
            axis.maxExtent = { signal: entry.max };
        }
    });
    if (extents.size === 0) return [];
    vegaSpec.signals = [
        ...(vegaSpec.signals ?? []),
        ...[...extents.values()].flatMap((entry) => [{ name: entry.min, value: entry.restMin }, { name: entry.max, value: entry.restMax }]),
    ];
    return [...extents.values()];
}

/**
 * The extent each axis takes at rest for the ticks and labels drawn now, as Vega's axis layout
 * reads it (vega-view-transforms' `axisLayout`: the bounds of the tick and label groups, found by
 * the same child order).
 */
export function axisExtentsAtRest(view: any, extents: readonly AxisExtent[]): Map<string, number> {
    const byKey = new Map(extents.map((entry) => [entry.key, entry]));
    const found = new Map<string, number>();
    const visit = (node: any): void => {
        for (const mark of node?.items ?? []) {
            for (const item of mark.items ?? []) {
                if (mark.role === 'axis' && item.datum && typeof item.datum.scale === 'string') {
                    const entry = byKey.get(axisExtentKey(item.datum.scale, item.orient));
                    if (entry) {
                        let index = +item.datum.grid;
                        const ticks = item.datum.ticks ? index++ : -1;
                        const labels = item.datum.labels ? index++ : -1;
                        const parts = [ticks, labels].filter((at) => at > -1).map((at) => item.items?.[at]?.bounds).filter(Boolean);
                        const x1 = Math.min(0, ...parts.map((b: any) => b.x1));
                        const x2 = Math.max(0, ...parts.map((b: any) => b.x2));
                        const y1 = Math.min(0, ...parts.map((b: any) => b.y1));
                        const y2 = Math.max(0, ...parts.map((b: any) => b.y2));
                        const reach = item.orient === 'left' ? -x1 : item.orient === 'right' ? x2 : item.orient === 'top' ? -y1 : y2;
                        const extent = Math.max(entry.restMin, Math.min(entry.restMax, Number.isFinite(reach) ? reach : 0));
                        found.set(entry.key, Math.max(found.get(entry.key) ?? 0, extent));
                    }
                }
                if (mark.marktype === 'group') visit(item);
            }
        }
    };
    const root = view.scenegraph?.()?.root;
    if (root) visit({ items: [root] });
    return found;
}

/** Where the title's group stands and how far below it the subtitle is drawn, laid out by Vega or held; nothing for a chart without a top title. */
export function titlePosition(view: any): { x: number; y: number; subtitle: number } | undefined {
    const root = view.scenegraph?.()?.root?.items?.[0];
    const group = root?.items?.find((mark: any) => mark.role === 'title')?.items?.[0];
    if (!group || typeof group.x !== 'number' || typeof group.y !== 'number') return undefined;
    const subtitle = group.items?.find((mark: any) => mark.role === 'title-subtitle')?.items?.[0];
    return { x: group.x, y: group.y, subtitle: (Number(subtitle?.y) || 0) + (Number(subtitle?.dy) || 0) };
}

/** How far a scene reaches past its plot on each side, which pad autosize gives it as room. */
export interface ViewRoom {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

/** The room the scene drawn now takes around its plot, as Vega's pad autosize laid it out: the view's size less its plot and origin. */
export function viewRoom(view: any): ViewRoom | undefined {
    const viewWidth = view._viewWidth;
    const viewHeight = view._viewHeight;
    if (typeof viewWidth !== 'number' || typeof viewHeight !== 'number') return undefined;
    const [left, top] = view.origin();
    return {
        left,
        top,
        right: Math.max(0, viewWidth - Number(view.width()) - left),
        bottom: Math.max(0, viewHeight - Number(view.height()) - top),
    };
}

const outlineEntry = (name: string): string => `__outline:${name}`;

const POSITION_CHANNELS: Record<string, readonly string[]> = {
    rect: ['x', 'y', 'width', 'height'],
    symbol: ['x', 'y', 'size', 'angle'],
    arc: ['x', 'y', 'startAngle', 'endAngle', 'innerRadius', 'outerRadius', 'padAngle'],
    text: ['x', 'y', 'angle', 'radius', 'theta'],
    line: ['x', 'y'],
    area: ['x', 'y', 'x2', 'y2'],
    rule: ['x', 'y', 'x2', 'y2'],
    trail: ['x', 'y', 'size'],
    image: ['x', 'y', 'width', 'height'],
    group: ['x', 'y', 'width', 'height'],
};
const NUMERIC_STYLE_CHANNELS = ['opacity', 'fillOpacity', 'strokeOpacity', 'strokeWidth'] as const;
const COLOUR_CHANNELS = ['fill', 'stroke'] as const;

function channelsOf(marktype: string): readonly string[] {
    return [...(POSITION_CHANNELS[marktype] ?? []), ...NUMERIC_STYLE_CHANNELS];
}

const CONTINUOUS_SCALES = new Set(['linear', 'log', 'pow', 'sqrt', 'symlog', 'time', 'utc']);
/** Scales whose domain is numbers a change can move through: continuous ones, and the bins a quantize or threshold scale cuts. */
const MOVABLE_SCALES = new Set([...CONTINUOUS_SCALES, 'quantize', 'threshold']);
const SIMPLE_FIELD = /^[^.[\]\\]+$/;

/** The positions a mark draws as a continuous scale of a field or a constant: `scale(value) + offset`. */
function dataChannels(mark: Record<string, any>, continuous: ReadonlySet<string>): DataPosition[] {
    const encode = { ...(mark.encode?.enter ?? {}), ...(mark.encode?.update ?? {}) };
    return (['x', 'x2', 'y', 'y2'] as const).flatMap((channel): DataPosition[] => {
        const entry = encode[channel];
        if (!entry || Array.isArray(entry) || typeof entry !== 'object' || !continuous.has(entry.scale)) return [];
        if (Object.keys(entry).some((key) => !['scale', 'field', 'value', 'offset'].includes(key))) return [];
        if (entry.offset !== undefined && typeof entry.offset !== 'number') return [];
        const offset = entry.offset ?? 0;
        if (typeof entry.field === 'string' && SIMPLE_FIELD.test(entry.field)) return [{ channel, scale: entry.scale, field: entry.field, offset }];
        if (typeof entry.value === 'number' && entry.field === undefined) return [{ channel, scale: entry.scale, value: entry.value, offset }];
        return [];
    });
}

/** The axes an arriving item of a mark waits inside: each axis a position of the mark is placed on. */
function arrivalAxes(positions: readonly DataPosition[]): ArrivalAxis[] {
    return ([['x', 'x2', 'width'], ['y', 'y2', 'height']] as const).flatMap(([start, end, size]) => {
        const scale = positions.find((entry) => entry.channel === start || entry.channel === end)?.scale;
        return scale ? [{ start, end, size, scale }] : [];
    });
}

function walkMarks(marks: readonly Record<string, any>[] | undefined, visit: (mark: Record<string, any>) => void): void {
    for (const mark of marks ?? []) {
        visit(mark);
        if (Array.isArray(mark.marks)) walkMarks(mark.marks, visit);
    }
}

/**
 * Lets every mark drawn from data move what it draws. Each frame re-runs the mark's encoding (it reads
 * the motion signals), then a post-encoding transform mixes each item's channels from the state
 * captured before the change, matched by mark name and row key. No data transform re-runs, and at
 * rest the transform passes its items through untouched.
 */
/** What the compile knows of a chart's marks beyond their encoding. */
export interface SceneMotionOptions {
    /** The channel each mark type draws its value along. */
    readonly valueChannels?: Partial<Record<string, MarkMotion['valueAxis']>>;
    /** Whether lines and areas take a clip a first paint can reveal them through. */
    readonly revealPaths?: boolean;
}

const EVERYWHERE = "'M-100000,-100000H100000V100000H-100000Z'";
const PLOT = "'M0,0H' + width + 'V' + height + 'H0Z'";

/**
 * The clip of a line or an area, as a path: while a first paint reveals it, the stretch of its
 * index scale's range revealed so far; otherwise the plot while a change moves it (always, inside
 * a group that draws one series), and nothing at rest.
 */
function revealClip(scale: string, across: boolean, always: boolean): string {
    const range = `range(${JSON.stringify(scale)})`;
    const end = `${range}[0] + (${range}[1] - ${range}[0]) * ${SCENE_REVEAL_SIGNAL}`;
    const low = `min(${range}[0], ${end})`;
    const high = `max(${range}[0], ${end})`;
    const revealed = across
        ? `'M-100000,' + ${low} + 'H100000V' + ${high} + 'H-100000Z'`
        : `'M' + ${low} + ',-100000H' + ${high} + 'V100000H' + ${low} + 'Z'`;
    return `isNumber(${SCENE_REVEAL_SIGNAL}) ? ${revealed} : ${always ? PLOT : `${SCENE_CLIP_SIGNAL} ? ${PLOT} : ${EVERYWHERE}`}`;
}

export function injectSceneMotion(vegaSpec: Record<string, any>, identityFields: readonly string[] = [], options: SceneMotionOptions = {}): void {
    registerMotionTransform();
    const continuous = new Set<string>((vegaSpec.scales ?? [])
        .filter((scale: Record<string, any>) => CONTINUOUS_SCALES.has(scale.type ?? 'linear'))
        .map((scale: Record<string, any>) => scale.name));
    let injected = false;
    let unnamed = 0;
    const ghostTypes = new Set<string>();
    const pathScales = new Set<string>();
    const faceted = new Set<Record<string, any>>();
    walkMarks(vegaSpec.marks, (mark) => {
        if (mark.type === 'group' && mark.from?.facet) walkMarks(mark.marks, (inner) => faceted.add(inner));
    });
    // A top-level group that fills the plot draws one series of a line or area chart, not a panel.
    const series = new Set<Record<string, any>>();
    for (const group of vegaSpec.marks ?? []) {
        const placed = group.encode?.update ?? {};
        if (group.type !== 'group' || !group.from?.facet || placed.x || placed.xc || placed.y || placed.yc) continue;
        for (const inner of group.marks ?? []) series.add(inner);
    }
    const scopes = new Map<Record<string, any>, string[]>();
    const scopeStacks = (marks: readonly Record<string, any>[] | undefined, fields: readonly string[]): void => {
        for (const mark of marks ?? []) {
            if (isStackGroup(mark)) scopes.set(mark, [...fields]);
            else if (mark.type === 'group') scopeStacks(mark.marks, [...fields, ...(mark.from?.facet?.groupby ?? [])]);
        }
    };
    scopeStacks(vegaSpec.marks, []);
    walkMarks(vegaSpec.marks, (mark) => {
        if (isStackGroup(mark)) {
            injectStackGroupMotion(mark, `__flint_stack_${unnamed++}`, continuous, scopes.get(mark) ?? []);
            return;
        }
        if (mark.type === 'group' || !mark.from || !mark.encode) return;
        if (!mark.name) mark.name = `__flint_moving_${unnamed++}`;
        const outline = Boolean(PATH_CHANNELS[mark.type]);
        const positions = dataChannels(mark, continuous);
        let reveals = false;
        if (outline) {
            // While a change moves a scale or rows, a line's ends slide in and out through the plot's edges.
            // In a facet cell a clip changes the bounds the panels are laid out by, so it clips always.
            const encoded = { ...(mark.encode?.enter ?? {}), ...(mark.encode?.update ?? {}) };
            const across = mark.type === 'area' && encoded.orient?.value === 'horizontal';
            const indexScale = encoded[across ? 'y' : 'x']?.scale;
            if (!mark.clip && options.revealPaths && typeof indexScale === 'string' && (series.has(mark) || !faceted.has(mark))) {
                mark.clip = { path: { signal: revealClip(indexScale, across, series.has(mark)) } };
                reveals = true;
            }
            if (!mark.clip) mark.clip = faceted.has(mark) ? true : { signal: SCENE_CLIP_SIGNAL };
            const scaleOf = (axis: 'x' | 'y') => positions.find((entry) => entry.channel === axis)?.scale ?? '';
            pathScales.add(`${scaleOf('x')}|${scaleOf('y')}`);
        }
        const channels = channelsOf(mark.type);
        const arrival = arrivalAxes(positions);
        const angleScale = mark.type === 'arc' ? (mark.encode?.update?.endAngle ?? mark.encode?.enter?.endAngle)?.scale : undefined;
        const motion: MarkMotion = {
            mark: mark.name,
            marktype: mark.type,
            ...(options.valueChannels?.[mark.type] ? { valueAxis: options.valueChannels[mark.type] } : {}),
            ...(typeof angleScale === 'string' ? { angleScale } : {}),
            ...(reveals ? { reveals } : {}),
            channels,
            colours: COLOUR_CHANNELS,
            data: positions,
            box: mark.type === 'rect' || mark.type === 'image',
            area: mark.type === 'area',
            arrival,
            identity: identityFields,
            outline,
            written: [...new Set([
                ...channels,
                ...COLOUR_CHANNELS,
                ...positions.map((entry) => entry.channel),
                ...arrival.flatMap((axis) => [axis.start, axis.end, axis.size]),
                ...(mark.type === 'rect' || mark.type === 'image' || mark.type === 'area' ? ['width', 'height'] : []),
                ...(mark.type === 'text' ? ['text'] : []),
                'opacity',
            ])],
        };
        // One field that reads every motion signal, so a change of any of them re-encodes the mark
        // and the transform mixes from what the encoding draws now. The opacity an arriving item
        // fades by is stated, so each frame fades from it and not from the frame before.
        mark.encode = {
            ...mark.encode,
            update: {
                ...(mark.encode.update ?? {}),
                ...(mark.encode.update?.opacity === undefined ? { opacity: mark.encode.enter?.opacity ?? { value: 1 } } : {}),
                __flint_scene_t: { signal: `${SCENE_T_SIGNAL} + ${SCENE_ENTER_SIGNAL} + (${SCENE_OUTLINE_SIGNAL} ? 0 : 0)` },
            },
        };
        mark.transform = [
            ...(Array.isArray(mark.transform) ? mark.transform : []),
            {
                type: 'flintmotion',
                motion,
                from: { signal: SCENE_FROM_SIGNAL },
                t: { signal: SCENE_T_SIGNAL },
                enter: { signal: SCENE_ENTER_SIGNAL },
                outline: { signal: SCENE_OUTLINE_SIGNAL },
                effect: { signal: SCENE_EFFECT_SIGNAL },
                order: { signal: SCENE_ORDER_SIGNAL },
            },
        ];
        if (GHOST_CHANNELS[mark.type] || PATH_CHANNELS[mark.type]) ghostTypes.add(mark.type);
        injected = true;
    });
    if (!injected) return;
    vegaSpec.signals = [
        ...(Array.isArray(vegaSpec.signals) ? vegaSpec.signals : []),
        { name: SCENE_FROM_SIGNAL, value: null },
        { name: SCENE_T_SIGNAL, value: 1 },
        { name: SCENE_ENTER_SIGNAL, value: 1 },
        { name: SCENE_EXIT_SIGNAL, value: 1 },
        { name: SCENE_OUTLINE_SIGNAL, value: null },
        { name: SCENE_CLIP_SIGNAL, value: false },
        { name: SCENE_EFFECT_SIGNAL, value: 'fade' },
        { name: SCENE_ORDER_SIGNAL, value: null },
        { name: SCENE_REVEAL_SIGNAL, value: null },
    ];
    injectLegendMotion(vegaSpec);
    const fading = { signal: `(isNumber(datum.opacity) ? datum.opacity : 1) * (1 - ${SCENE_EXIT_SIGNAL})` };
    for (const type of ghostTypes) {
        vegaSpec.data = [...(Array.isArray(vegaSpec.data) ? vegaSpec.data : []), { name: exitData(type), values: [] }];
        const pathChannels = PATH_CHANNELS[type];
        if (pathChannels) {
            const [xScale, yScale] = pathScales.size === 1 ? [...pathScales][0]!.split('|') : ['', ''];
            const placed = (channel: string, scale: string) => (scale
                ? { signal: `isNumber(datum.__d_${channel}) ? scale(${JSON.stringify(scale)}, datum.__d_${channel}) : datum.${channel}` }
                : { field: channel });
            // A leaving series is one path drawn through its rows: one group per series draws it. A
            // segment a staying line lost slides out with the scale, at full strength, through the plot's edge.
            vegaSpec.marks = [...(vegaSpec.marks ?? []), {
                type: 'group',
                name: `${exitData(type)}_series`,
                role: 'scene-exit',
                from: { facet: { data: exitData(type), name: `${exitData(type)}_rows`, groupby: '__series' } },
                encode: { update: { width: { signal: 'width' }, height: { signal: 'height' } } },
                marks: [{
                    type,
                    name: `${exitData(type)}_marks`,
                    role: 'scene-exit',
                    from: { data: `${exitData(type)}_rows` },
                    sort: { field: 'datum.__order' },
                    clip: true,
                    interactive: false,
                    encode: {
                        update: {
                            ...Object.fromEntries(pathChannels.map((channel) => [channel, { field: channel }])),
                            x: placed('x', xScale!),
                            y: placed('y', yScale!),
                            ...(pathChannels.includes('y2') ? { y2: placed('y2', yScale!) } : {}),
                            __flint_scene_t: { signal: SCENE_T_SIGNAL },
                            opacity: { signal: `datum.__slides ? (isNumber(datum.opacity) ? datum.opacity : 1) : ${fading.signal}` },
                        },
                    },
                }],
            }];
            continue;
        }
        vegaSpec.marks = [...(vegaSpec.marks ?? []), exitMark(type)];
    }
}

/** The mark that draws the leaving items of one type from their copies, fading with the leave stage. */
function exitMark(type: string): Record<string, any> {
    return {
        type,
        name: `${exitData(type)}_marks`,
        role: 'scene-exit',
        from: { data: exitData(type) },
        interactive: false,
        encode: {
            update: {
                ...Object.fromEntries((AXIS_GHOST_CHANNELS[type] ?? GHOST_CHANNELS[type]!).map((channel) => [channel, { field: channel }])),
                opacity: { signal: `(isNumber(datum.opacity) ? datum.opacity : 1) * (1 - ${SCENE_EXIT_SIGNAL})` },
            },
        },
    };
}

/** What a leaving item draws, so a copy of it can fade out where it stood. */
const GHOST_CHANNELS: Record<string, readonly string[]> = {
    rect: ['x', 'y', 'width', 'height', 'fill', 'stroke', 'strokeWidth', 'fillOpacity', 'strokeOpacity', 'cornerRadius'],
    symbol: ['x', 'y', 'size', 'shape', 'angle', 'fill', 'stroke', 'strokeWidth', 'fillOpacity', 'strokeOpacity'],
    arc: ['x', 'y', 'startAngle', 'endAngle', 'innerRadius', 'outerRadius', 'padAngle', 'cornerRadius', 'fill', 'stroke', 'strokeWidth', 'fillOpacity'],
    text: ['x', 'y', 'text', 'font', 'fontSize', 'fontWeight', 'fontStyle', 'align', 'baseline', 'angle', 'dx', 'dy', 'limit', 'lineHeight', 'fill', 'fillOpacity'],
};
/** What a leaving axis label or tick draws; a tick is a rule, which as a data mark keeps no copy. */
const AXIS_GHOST_CHANNELS: Record<string, readonly string[]> = {
    text: GHOST_CHANNELS.text!,
    rule: ['x', 'y', 'x2', 'y2', 'stroke', 'strokeWidth', 'strokeOpacity', 'strokeDash'],
};
/** What a leaving series' path draws, vertex by vertex. */
const PATH_CHANNELS: Record<string, readonly string[]> = {
    line: ['x', 'y', 'stroke', 'strokeWidth', 'strokeDash', 'strokeOpacity', 'interpolate'],
    area: ['x', 'y', 'y2', 'fill', 'fillOpacity', 'stroke', 'strokeWidth', 'interpolate'],
};
/**
 * A group drawn once per stack (Vega-Lite's around rounded bars), which clips the stack to its
 * rounded ends and draws its outline: faceted into aggregated stacks, with a group inside that
 * cancels the outer group's place so the bars are drawn through the chart's own scales.
 */
function isStackGroup(mark: Record<string, any>): boolean {
    const facet = mark.type === 'group' ? mark.from?.facet : undefined;
    if (!facet || !Array.isArray(facet.groupby) || facet.groupby.length === 0 || !facet.aggregate) return false;
    return (mark.marks ?? []).some((inner: Record<string, any>) => inner.type === 'group'
        && (['x', 'y'] as const).some((channel) => {
            const place = inner.encode?.update?.[channel];
            return place?.field?.group === channel && place.mult === -1;
        }));
}

/**
 * Moves a stack's group with its bars: the group mixes its box in screen units, keyed by its stack's
 * fields, and the groups inside it, which offset the bars back by the group's place, encode again each frame.
 */
function injectStackGroupMotion(mark: Record<string, any>, name: string, continuous: ReadonlySet<string>, scope: readonly string[]): void {
    mark.name ??= name;
    const groupby = mark.from.facet.groupby as string[];
    const channels = channelsOf('group');
    // The group spans the least to the greatest of its bars' stacked ends, which its aggregate names.
    const aggregate = mark.from.facet.aggregate as { fields?: string[]; ops?: string[]; as?: string[] };
    const outputs = (aggregate.fields ?? []).map((field, at) => ({ field, name: aggregate.as?.[at] ?? `${aggregate.ops?.[at]}_${field}` }));
    const bars: Record<string, any>[] = [];
    walkMarks(mark.marks, (inner) => { if (inner.type === 'rect') bars.push(inner); });
    const positions = bars.flatMap((bar) => dataChannels(bar, continuous));
    const extents = (([['y', 'y2', 'height'], ['x', 'x2', 'width']]) as const).flatMap(([start, end, size]): StackExtent[] => {
        const ends = positions.filter((entry) => entry.channel === start || entry.channel === end);
        const fields = outputs.filter((output) => ends.some((entry) => entry.field === output.field)).map((output) => output.name);
        const scales = new Set(ends.map((entry) => entry.scale));
        return fields.length > 0 && scales.size === 1 ? [{ start, size, scale: [...scales][0]!, fields }] : [];
    });
    const motion: MarkMotion = {
        mark: mark.name,
        channels,
        colours: COLOUR_CHANNELS,
        data: [],
        box: false,
        area: false,
        arrival: [],
        identity: groupby,
        outline: false,
        groupby,
        ...(scope.length > 0 ? { scope } : {}),
        extents,
        written: [...new Set([...channels, ...COLOUR_CHANNELS])],
    };
    const frameSignal = { signal: `${SCENE_T_SIGNAL} + ${SCENE_ENTER_SIGNAL}` };
    mark.encode = { ...(mark.encode ?? {}), update: { ...(mark.encode?.update ?? {}), __flint_scene_t: frameSignal } };
    mark.transform = [
        ...(Array.isArray(mark.transform) ? mark.transform : []),
        {
            type: 'flintmotion',
            motion,
            from: { signal: SCENE_FROM_SIGNAL },
            t: { signal: SCENE_T_SIGNAL },
            enter: { signal: SCENE_ENTER_SIGNAL },
            outline: { signal: SCENE_OUTLINE_SIGNAL },
        },
    ];
    for (const inner of mark.marks ?? []) {
        if (inner.type !== 'group') continue;
        inner.encode = { ...(inner.encode ?? {}), update: { ...(inner.encode?.update ?? {}), __flint_scene_t: frameSignal } };
    }
}

const exitData = (type: string): string => `__flint_scene_exit_${type}`;

export interface SceneGhosts {
    /** Per mark name and row key, the item's type and channels in the root group's coordinates. */
    readonly items: ReadonlyMap<string, { type: string; values: Record<string, unknown> }>;
    /** Every path drawn: its mark, its rows' keys, and its vertices in the root group's coordinates. */
    readonly paths: readonly { name: string; type: string; keys: readonly string[]; vertices: readonly Record<string, unknown>[] }[];
}

const DISCRETE_SCALES: ReadonlySet<unknown> = new Set(['band', 'point']);
const AXIS_GHOST = '__axis\u0000';

/** The type of a top-scope scale; undefined for a scale a nested scope defines, which the view does not resolve. */
function topScaleType(view: any, name: string): unknown {
    try {
        return view.scale?.(name)?.type;
    } catch {
        return undefined;
    }
}

/** Every keyed item the chart draws now, and each label and tick of its discrete axes, placed in the root group's coordinates. */
export function captureGhosts(view: any, identityFields: readonly string[] = []): SceneGhosts {
    const byMark = new Map<string, { marktype: string; items: KeyedItem[] }>();
    const offsets = new Map<any, [number, number]>();
    const pathOf = new Map<any, { name: string; type: string; keys: string[]; vertices: Record<string, unknown>[] }>();
    // `top` is whether the mark sits in the chart's top scope, whose scales a change moves.
    const axisItems = new Map<string, { type: string; values: Record<string, unknown> }>();
    let axes = 0;
    const visit = (node: any, offsetX: number, offsetY: number, top: boolean, axis?: string): void => {
        for (const item of node?.items ?? []) {
            const mark = item.mark;
            if (mark?.marktype === 'group') {
                const scale = mark.role === 'axis' && typeof item.datum?.scale === 'string' ? item.datum.scale : undefined;
                const discrete = scale !== undefined && DISCRETE_SCALES.has(topScaleType(view, scale));
                const within = discrete ? `${AXIS_GHOST}${scale}\u0000${item.datum.orient}\u0000${axes++}` : axis;
                for (const child of item.items ?? []) visit(child, offsetX + (item.x ?? 0), offsetY + (item.y ?? 0), false, within);
                continue;
            }
            if (axis && AXIS_ROLES.includes(mark?.role) && item.datum && item.datum.value !== undefined && AXIS_GHOST_CHANNELS[mark.marktype]) {
                const values: Record<string, unknown> = { opacity: item.opacity };
                for (const channel of AXIS_GHOST_CHANNELS[mark.marktype]!) if (item[channel] !== undefined) values[channel] = item[channel];
                for (const channel of ['x', 'x2'] as const) if (typeof values[channel] === 'number') values[channel] = (values[channel] as number) + offsetX;
                for (const channel of ['y', 'y2'] as const) if (typeof values[channel] === 'number') values[channel] = (values[channel] as number) + offsetY;
                axisItems.set(`${axis}\u0000${mark.role}\u0000${String(item.datum.value)}`, { type: mark.marktype, values });
                continue;
            }
            const pathChannels = PATH_CHANNELS[mark?.marktype];
            if (pathChannels && mark?.name) {
                const key = keyedItem(item, identityFields)?.identity;
                if (key === undefined) continue;
                const values: Record<string, unknown> = { opacity: item.opacity };
                for (const channel of pathChannels) if (item[channel] !== undefined) values[channel] = item[channel];
                if (typeof values.x === 'number') values.x += offsetX;
                if (typeof values.y === 'number') values.y += offsetY;
                if (typeof values.y2 === 'number') values.y2 += offsetY;
                if (top) {
                    for (const channel of ['x', 'y', 'y2'] as const) {
                        const value = drawnDataValue(view, item, channel);
                        if (typeof value === 'number' && Number.isFinite(value)) values[`__d_${channel}`] = value;
                    }
                }
                const path = pathOf.get(mark) ?? { name: mark.name as string, type: mark.marktype as string, keys: [] as string[], vertices: [] as Record<string, unknown>[] };
                path.keys.push(key);
                path.vertices.push(values);
                pathOf.set(mark, path);
                continue;
            }
            if (!GHOST_CHANNELS[mark?.marktype] || !mark?.name) continue;
            const keyed = keyedItem(item, identityFields);
            if (!keyed) continue;
            offsets.set(item, [offsetX, offsetY]);
            const entry = byMark.get(mark.name) ?? { marktype: mark.marktype as string, items: [] as KeyedItem[] };
            entry.items.push(keyed);
            byMark.set(mark.name, entry);
        }
    };
    const rootGroup = view.scenegraph?.()?.root?.items?.[0];
    for (const child of rootGroup?.items ?? []) visit(child, 0, 0, true);
    const items = new Map<string, { type: string; values: Record<string, unknown> }>();
    for (const [name, { marktype, items: keyed }] of byMark) {
        for (const [key, item] of keyItems(keyed, identityFields).byKey) {
            const [offsetX, offsetY] = offsets.get(item) ?? [0, 0];
            const values: Record<string, unknown> = { opacity: item.opacity };
            for (const channel of GHOST_CHANNELS[marktype]!) if (item[channel] !== undefined) values[channel] = item[channel];
            if (typeof values.x === 'number') values.x += offsetX;
            if (typeof values.y === 'number') values.y += offsetY;
            items.set(`${name}\u0000${key}`, { type: marktype, values });
        }
    }
    for (const [id, item] of axisItems) items.set(id, item);
    return { items, paths: [...pathOf.values()] };
}

/** A domain's path from one end to the other: geometric on a log scale, linear otherwise; dates stay dates. */
export function domainPath(type: string, from: readonly unknown[], to: readonly unknown[]): (t: number) => unknown[] {
    const dates = from[0] instanceof Date || to[0] instanceof Date;
    const geometric = type === 'log' && [...from, ...to].every((value) => Number(value) > 0);
    return (t) => from.map((value, index) => {
        const a = Number(value);
        const b = Number(to[index] ?? value);
        const mixed = geometric ? a * (b / a) ** t : a + (b - a) * t;
        return dates ? new Date(mixed) : mixed;
    });
}

/** Draws the items of `before` that `after` no longer has, to fade out over the leave stage; null clears them. Returns how many leave. */
export function setSceneExits(view: any, before: SceneGhosts | null, after?: SceneGhosts): number {
    let leaving = 0;
    const drawnAfter = new Map<string, Set<string>>();
    for (const path of after?.paths ?? []) {
        const keys = drawnAfter.get(path.name) ?? new Set<string>();
        for (const key of path.keys) keys.add(key);
        drawnAfter.set(path.name, keys);
    }
    for (const type of Object.keys(PATH_CHANNELS)) {
        // A series leaves when none of its rows is drawn by its mark any more.
        const gone = before && after
            ? before.paths.filter((path) => path.type === type && !path.keys.some((key) => drawnAfter.get(path.name)?.has(key)))
            : [];
        const segments = before && after
            ? before.paths.filter((path) => path.type === type && !gone.includes(path)).flatMap((path) => lostSegments(path, drawnAfter.get(path.name)))
            : [];
        const rows = [
            ...gone.map((path) => path.vertices),
            ...segments.map((segment) => segment.map((vertex) => ({ ...vertex, __slides: true }))),
        ].flatMap((vertices, series) => vertices.map((vertex, order) => ({ ...vertex, __series: series, __order: order })));
        try {
            view.data(exitData(type), rows);
            leaving += gone.length;
        } catch {
            // This chart draws no mark of this type.
        }
    }
    for (const type of Object.keys({ ...GHOST_CHANNELS, ...AXIS_GHOST_CHANNELS })) {
        let rows: Record<string, unknown>[] = [];
        if (before && after) {
            rows = [...before.items].filter(([id, item]) => item.type === type && !after.items.has(id)).map(([, item]) => item.values);
        }
        try {
            view.data(exitData(type), rows);
            leaving += rows.length;
        } catch {
            // This chart draws no mark of this type.
        }
    }
    return leaving;
}

/**
 * The stretches of a path whose vertices the chart no longer draws, each with the staying vertex
 * beside it, so the stretch stays joined to the line while it slides out.
 */
function lostSegments(
    path: { keys: readonly string[]; vertices: readonly Record<string, unknown>[] },
    drawn: ReadonlySet<string> | undefined,
): Record<string, unknown>[][] {
    if (!drawn) return [];
    const segments: Record<string, unknown>[][] = [];
    let run: number[] = [];
    const close = (next: number) => {
        if (run.length === 0) return;
        const first = run[0]! - 1;
        const indices = [...(first >= 0 ? [first] : []), ...run, ...(next < path.keys.length ? [next] : [])];
        segments.push(indices.map((index) => path.vertices[index]!));
        run = [];
    };
    path.keys.forEach((key, index) => {
        if (drawn.has(key)) close(index);
        else run.push(index);
    });
    close(path.keys.length);
    return segments;
}

const LEGEND_ROLES = ['legend-symbol', 'legend-label'] as const;
const legendEntry = (role: string): string => `__legend:${role}`;

/** An encoding's production rules as one expression, or undefined when one reads a field or a scale. */
function ruleExpression(entry: unknown): string | undefined {
    const rules = Array.isArray(entry) ? entry : [entry];
    let expression = 'null';
    for (const rule of [...rules].reverse()) {
        if (!rule || typeof rule !== 'object' || Object.keys(rule).some((key) => !['test', 'value', 'signal'].includes(key))) return undefined;
        const value = 'signal' in rule ? `(${rule.signal})` : JSON.stringify(rule.value ?? null);
        expression = 'test' in rule ? `((${rule.test}) ? ${value} : ${expression})` : value;
    }
    return expression;
}

/** Lets a legend entry's symbol and label fade between states, shown, dimmed or hidden, with the marks. */
function injectLegendMotion(vegaSpec: Record<string, any>): void {
    walkVegaScopes(vegaSpec, (scope) => {
        for (const legend of scope.legends ?? []) {
            for (const [part, role] of [['symbols', 'legend-symbol'], ['labels', 'legend-label']] as const) {
                const update = legend.encode?.[part]?.update;
                if (!update || !Array.isArray(update.opacity)) continue;
                const target = ruleExpression(update.opacity);
                if (!target) continue;
                const entry = `${SCENE_FROM_SIGNAL}[${JSON.stringify(legendEntry(role))}]`;
                const from = `(${SCENE_FROM_SIGNAL} && ${entry} ? ${entry}[datum.value] : null)`;
                update.opacity = { signal: `isNumber(${from}) ? ${from} + (${target} - ${from}) * ${SCENE_T_SIGNAL} : ${target}` };
            }
        }
    });
}

const AXIS_ROLES = ['axis-label', 'axis-tick'] as const;
const axisEntry = (scale: string, role: string): string => `__axis:${scale}:${role}`;

/** Where Vega places a discrete axis's ticks along a band: its band position, extra tick and offset, as Vega's `tickBand` reads them. */
function axisBand(vegaSpec: Record<string, any>, axis: Record<string, any>): { band: number; extra: boolean; offset: number } | undefined {
    const tickBand = axisConfigValue(vegaSpec, axis, 'tickBand', undefined);
    const offset = axisConfigValue(vegaSpec, axis, 'tickOffset', 0);
    if (tickBand === 'extent') return { band: 1, extra: true, offset: 0 };
    if (tickBand === 'center') return typeof offset === 'number' ? { band: 0.5, extra: false, offset } : undefined;
    if (tickBand !== undefined) return undefined;
    const band = axisConfigValue(vegaSpec, axis, 'bandPosition', 0.5);
    const extra = axisConfigValue(vegaSpec, axis, 'tickExtra', false);
    return typeof band === 'number' && typeof extra === 'boolean' && typeof offset === 'number' ? { band, extra, offset } : undefined;
}

/**
 * Lets the labels and ticks of every discrete axis glide with their marks when the order or the
 * categories change. Each keeps Vega's own placement and only offsets it: by where the captured
 * frame drew it, less its new place, shrinking to nothing as the change runs, so at rest the axis
 * draws as Vega does. One the captured frame did not draw fades in with the arriving marks, and a
 * copy of one the new frame no longer draws fades out with the leaving ones. An axis whose placement is stated by a signal keeps Vega's and does not glide.
 */
export function injectAxisMotion(vegaSpec: Record<string, any>): void {
    if (!compiledWithMotion(vegaSpec)) return;
    const discrete = new Set<string>((vegaSpec.scales ?? [])
        .filter((scale: Record<string, any>) => scale.type === 'band' || scale.type === 'point')
        .map((scale: Record<string, any>) => scale.name));
    let hasDiscreteAxis = false;
    walkVegaScopes(vegaSpec, (scope) => {
        for (const axis of scope.axes ?? []) {
            if (!discrete.has(axis.scale)) continue;
            hasDiscreteAxis = true;
            const ticks = axisBand(vegaSpec, axis);
            const labelOffset = axisConfigValue(vegaSpec, axis, 'labelOffset', 0);
            const round = axisConfigValue(vegaSpec, axis, 'tickRound', undefined);
            if (!ticks || typeof labelOffset !== 'number') continue;
            const channel = axis.orient === 'left' || axis.orient === 'right' ? 'y' : 'x';
            const scale = JSON.stringify(axis.scale);
            const encode: Record<string, any> = { ...(axis.encode ?? {}) };
            for (const role of AXIS_ROLES) {
                const part = role === 'axis-label' ? 'labels' : 'ticks';
                const place = role === 'axis-label'
                    ? { band: 0.5, offset: ticks.offset + labelOffset }
                    : { band: ticks.band, offset: ticks.offset, extra: ticks.extra, ...(round !== undefined ? { round } : {}) };
                const entry = `${SCENE_FROM_SIGNAL}[${JSON.stringify(axisEntry(axis.scale, role))}]`;
                const from = `(${SCENE_FROM_SIGNAL} && ${entry} && ${entry}[datum.value] ? ${entry}[datum.value].${channel} : null)`;
                const restAt = `scale(${scale}, datum.value) + bandwidth(${scale}) * ${place.band} + ${place.offset}`;
                const { offset, ...rest } = place;
                const fade = role === 'axis-label' ? 'fillOpacity' : 'strokeOpacity';
                const stated = encode[part]?.update?.[fade];
                const base = stated === undefined ? '1' : ruleExpression(stated);
                const arrived = `(${SCENE_FROM_SIGNAL} && ${entry} && !${entry}[datum.value] ? ${SCENE_ENTER_SIGNAL} : 1)`;
                encode[part] = {
                    ...(encode[part] ?? {}),
                    update: {
                        ...(encode[part]?.update ?? {}),
                        ...(base !== undefined ? { [fade]: { signal: `(${base}) * ${arrived}` } } : {}),
                        [channel]: {
                            scale: axis.scale,
                            field: 'value',
                            ...rest,
                            offset: { signal: `${offset} + (isNumber(${from}) ? (${from} - (${restAt})) * (1 - ${SCENE_T_SIGNAL}) : 0)` },
                        },
                    },
                };
            }
            turnLabels(vegaSpec, axis, encode);
            axis.encode = encode;
        }
    });
    if (!hasDiscreteAxis) return;
    for (const type of ['text', 'rule']) {
        if ((vegaSpec.data ?? []).some((entry: Record<string, any>) => entry.name === exitData(type))) continue;
        vegaSpec.data = [...(Array.isArray(vegaSpec.data) ? vegaSpec.data : []), { name: exitData(type), values: [] }];
        vegaSpec.marks = [...(vegaSpec.marks ?? []), exitMark(type)];
    }
}

/** The signal that holds how an axis's labels are set at rest: their angle, or the side or line they hang from. */
const labelRestSignal = (axis: Record<string, any>, property: string): string =>
    `__flint_label_${property}_${String(axis.scale).replace(/\W/g, '_')}_${axis.orient}`;

/** A drawn label's angle, the side and line it hangs from, and its text's length and height. */
function labelTurn(item: any): Record<string, unknown> {
    const angle = typeof item.angle === 'number' ? item.angle : 0;
    const height = typeof item.fontSize === 'number' ? item.fontSize : 0;
    const bounds = item.bounds;
    if (!bounds || !Number.isFinite(bounds.x1)) return { angle };
    const cos = Math.abs(Math.cos(angle * Math.PI / 180));
    const sin = Math.abs(Math.sin(angle * Math.PI / 180));
    const length = cos >= sin ? (bounds.x2 - bounds.x1 - height * sin) / cos : (bounds.y2 - bounds.y1 - height * cos) / sin;
    return { angle, align: item.align ?? 'left', baseline: item.baseline ?? 'alphabetic', length: Math.max(0, length), height };
}

/**
 * Lets the labels of an axis turn with a change: a label drawn on both sides goes from the angle
 * it stood at to the one it rests at. The side and the line it hangs from have no in-between, so
 * it takes the new ones at once and is set back by what they moved it, less as the change runs.
 */
function turnLabels(vegaSpec: Record<string, any>, axis: Record<string, any>, encode: Record<string, any>): void {
    const rest = {
        angle: axisConfigValue(vegaSpec, axis, 'labelAngle', 0),
        align: axisConfigValue(vegaSpec, axis, 'labelAlign', undefined),
        baseline: axisConfigValue(vegaSpec, axis, 'labelBaseline', undefined),
    };
    if (typeof rest.angle !== 'number' || typeof rest.align !== 'string' || typeof rest.baseline !== 'string') return;
    const update = encode.labels?.update ?? {};
    if (update.angle !== undefined || update.dx !== undefined || update.dy !== undefined) return;
    const signals: Record<string, any>[] = vegaSpec.signals ?? (vegaSpec.signals = []);
    const name = Object.fromEntries((['angle', 'align', 'baseline'] as const).map((property) => {
        const signal = labelRestSignal(axis, property);
        if (!signals.some((entry) => entry.name === signal)) signals.push({ name: signal, value: rest[property] });
        return [property, signal];
    }));
    const entry = `${SCENE_FROM_SIGNAL}[${JSON.stringify(axisEntry(axis.scale, 'axis-label'))}]`;
    const from = `(${SCENE_FROM_SIGNAL} && ${entry} && ${entry}[datum.value] && isNumber(${entry}[datum.value].length) ? ${entry}[datum.value] : null)`;
    const angle = `(${from} ? ${from}.angle + (${name.angle} - ${from}.angle) * ${SCENE_T_SIGNAL} : ${name.angle})`;
    const across = (word: string): string => `(${word} === 'left' ? 0.5 : ${word} === 'right' ? -0.5 : 0)`;
    const down = (word: string): string => `(${word} === 'top' ? 0.5 : ${word} === 'middle' ? 0 : -0.5)`;
    const shiftX = `(${across(`${from}.align`)} - ${across(name.align)}) * ${from}.length`;
    const shiftY = `(${down(`${from}.baseline`)} - ${down(name.baseline)}) * ${from}.height`;
    const turned = `((${from}.angle - ${angle}) * PI / 180)`;
    encode.labels = {
        ...(encode.labels ?? {}),
        update: {
            ...update,
            angle: { signal: angle },
            dx: { signal: `${from} ? (1 - ${SCENE_T_SIGNAL}) * (cos(${turned}) * ${shiftX} - sin(${turned}) * ${shiftY}) : 0` },
            dy: { signal: `${from} ? (1 - ${SCENE_T_SIGNAL}) * (sin(${turned}) * ${shiftX} + cos(${turned}) * ${shiftY}) : 0` },
        },
    };
}

/**
 * The tick values a motion holds a continuous axis at: both sides' values, which side each tick is
 * on, and the text each label shows on each side. A label with no text on a side is not shown there.
 */
export interface HeldTicks {
    readonly values: readonly unknown[];
    readonly from: Readonly<Record<string, true>>;
    readonly to: Readonly<Record<string, true>>;
    readonly fromText: Readonly<Record<string, string>>;
    readonly toText: Readonly<Record<string, string>>;
}

export const axisTicksSignal = (scale: string): string => `__flint_ticks_${scale.replace(/\W/g, '_')}`;

/**
 * Lets a committed change carry each continuous axis's ticks across: while it runs, an axis draws
 * the values on both sides, placed by the moving scale. A value on both sides moves; one on a
 * single side fades with the move, out or in. A label fades by the sides it shows on, apart from
 * its tick, and a label whose text differs between the sides says the old text until the middle
 * of the move, then the new. At rest the hold is null and the axis draws its own ticks.
 */
export function injectAxisTickMotion(vegaSpec: Record<string, any>): string[] {
    if (!compiledWithMotion(vegaSpec)) return [];
    const continuous = new Set<string>((vegaSpec.scales ?? [])
        .filter((scale: Record<string, any>) => CONTINUOUS_SCALES.has(scale.type ?? 'linear'))
        .map((scale: Record<string, any>) => scale.name));
    const held = new Set<string>();
    const rests = new Map<string, unknown>();
    walkVegaScopes(vegaSpec, (scope) => {
        for (const axis of scope.axes ?? []) {
            if (!continuous.has(axis.scale)) continue;
            const hold = axisTicksSignal(axis.scale);
            const place = `${hold}_${String(axis.orient).replace(/\W/g, '_')}`;
            // Stated values and counts stand in signals of their own, so a new room sets them in place.
            const restOf = (stated: any, name: string): string => {
                if (typeof stated?.signal === 'string') return `(${stated.signal})`;
                // Values stated as expressions (Vega-Lite writes dates as `datetime(…)`) are evaluated where they stand.
                if (Array.isArray(stated) && stated.some((value) => typeof value?.signal === 'string')) {
                    return `[${stated.map((value) => (typeof value?.signal === 'string' ? `(${value.signal})` : JSON.stringify(value))).join(', ')}]`;
                }
                rests.set(name, stated ?? null);
                return name;
            };
            const own = restOf(axis.values, `${place}_values`);
            axis.values = { signal: `${hold} ? ${hold}.values : ${own}` };
            const key = 'toString(toNumber(datum.value))';
            const sides = (from: string, to: string, neither: string): string =>
                `(${from} && ${to} ? 1 : ${to} ? ${SCENE_T_SIGNAL} : ${from} ? 1 - ${SCENE_T_SIGNAL} : ${neither})`;
            const tickSide = sides(`${hold}.from[${key}]`, `${hold}.to[${key}]`, '1');
            const fromText = `${hold}.fromText[${key}]`;
            const toText = `${hold}.toText[${key}]`;
            const labelSide = sides(`isString(${fromText})`, `isString(${toText})`, '0');
            const said = `(isString(${fromText}) && (${SCENE_T_SIGNAL} < 0.5 || !isString(${toText})) ? ${fromText} : ${toText})`;
            const encode: Record<string, any> = { ...(axis.encode ?? {}) };
            // The fade is laid on the fill or stroke opacity, which Vega's overlap removal leaves alone.
            for (const part of ['labels', 'ticks', 'grid'] as const) {
                const update = { ...(encode[part]?.update ?? {}) };
                const channel = part === 'labels' ? 'fillOpacity' : 'strokeOpacity';
                const base = update[channel] === undefined ? '1' : ruleExpression(update[channel]);
                if (base === undefined) continue;
                update[channel] = { signal: `(${base}) * (${hold} ? ${part === 'labels' ? labelSide : tickSide} : 1)` };
                if (part === 'labels') {
                    const text = update.text === undefined ? 'datum.label' : ruleExpression(update.text);
                    if (text !== undefined) update.text = { signal: `${hold} && isString(${said}) ? ${said} : (${text})` };
                }
                encode[part] = { ...(encode[part] ?? {}), update };
            }
            axis.encode = encode;
            // While the hold fades both sides, overlap removal stands down, so it hides no label mid-motion.
            const overlap = axisConfigValue(vegaSpec, axis, 'labelOverlap', false);
            const restOverlap = typeof overlap?.signal === 'string' ? `(${overlap.signal})` : JSON.stringify(overlap);
            axis.labelOverlap = { signal: `${hold} ? false : ${restOverlap}` };
            // A tick count thins the values it is given, so it gives way to the held ones.
            const restCount = restOf(axis.tickCount, `${place}_count`);
            axis.tickCount = { signal: `${hold} ? length(${hold}.values) : ${restCount}` };
            held.add(axis.scale);
        }
    });
    vegaSpec.signals = [...(vegaSpec.signals ?? []), ...[...held].map((scale) => ({ name: axisTicksSignal(scale), value: null })),
        ...[...rests].map(([name, value]) => ({ name, value }))];
    return [...held];
}

/** The tick values each held axis shows at rest, with each label's text, read from the scene; a label overlap removal hid is not shown. */
export function axisTicksShown(view: any, scales: readonly string[]): Map<string, { values: Map<string, unknown>; text: Record<string, string> }> {
    const wanted = new Set(scales);
    const shown = new Map<string, { values: Map<string, unknown>; text: Record<string, string> }>();
    const visit = (item: any, scale?: string): void => {
        for (const mark of item?.items ?? []) {
            for (const child of mark.items ?? []) {
                const axisScale = mark.role === 'axis' && typeof child.datum?.scale === 'string' ? child.datum.scale : scale;
                if (axisScale && wanted.has(axisScale) && ['axis-label', 'axis-tick', 'axis-grid'].includes(mark.role) && child.datum?.value !== undefined) {
                    const opacity = typeof child.opacity === 'number' ? child.opacity : 1;
                    const text = mark.role === 'axis-label' ? (Array.isArray(child.text) ? child.text.join(' ') : String(child.text ?? '')) : undefined;
                    if (opacity > 0 && text !== '') {
                        const entry = shown.get(axisScale) ?? { values: new Map<string, unknown>(), text: {} };
                        const key = String(+child.datum.value);
                        entry.values.set(key, child.datum.value);
                        if (text !== undefined) entry.text[key] = text;
                        shown.set(axisScale, entry);
                    }
                }
                if (mark.marktype === 'group') visit(child, axisScale);
            }
        }
    };
    visit(view.scenegraph?.()?.root?.items?.[0]);
    return shown;
}

/** The signal that, while set, holds a continuous scale's domain during a transition. */
export const scaleMotionSignal = (scale: string): string => `__flint_domain_${scale.replace(/\W/g, '_')}`;

export interface MovingScale {
    readonly name: string;
    readonly signal: string;
    readonly type: string;
}

const LEGEND_SCALE_CHANNELS = ['fill', 'stroke', 'size', 'opacity', 'shape', 'strokeDash'] as const;

/**
 * Holds each continuous legend's domain in a signal, so the runtime can move it to the rows the
 * chart is given. Returns the pins with their signals; a pin whose scale is not found keeps its domain.
 */
export function bindLegendDomains(vegaSpec: Record<string, any>, pins: readonly LegendDomain[] = []): LegendDomain[] {
    const bound: LegendDomain[] = [];
    const fields = scaleFields(vegaSpec);
    const legends: Record<string, any>[] = [];
    walkVegaScopes(vegaSpec, (scope) => legends.push(...(scope.legends ?? [])));
    for (const pin of pins) {
        // The scale the channel's legend draws, found by the legend's own reference to it.
        const properties = pin.channel === 'color' ? ['fill', 'stroke'] : [pin.channel];
        const keyed = legends.flatMap((legend) => properties.map((property) => legend[property])).find((name) => typeof name === 'string');
        const scale = (vegaSpec.scales ?? []).find((entry: Record<string, any>) => entry.name === keyed);
        if (!scale || !Array.isArray(scale.domain)) continue;
        // A layer may read the same field through a scale of its own (cell labels choosing their ink
        // by the colour behind them): every scale that places one of its fields with the same pinned domain follows the rows together.
        const domain = JSON.stringify(scale.domain);
        const read = fields.get(scale.name) ?? new Set<string>();
        const shared = (vegaSpec.scales ?? []).filter((entry: Record<string, any>) => entry === scale
            || (Array.isArray(entry.domain) && JSON.stringify(entry.domain) === domain && [...(fields.get(entry.name) ?? [])].some((field) => read.has(field))));
        const signal = `__flint_legend_domain_${String(scale.name).replace(/\W/g, '_')}`;
        vegaSpec.signals = [...(vegaSpec.signals ?? []), { name: signal, value: scale.domain }];
        for (const entry of shared) entry.domain = { signal };
        bound.push({ ...pin, signal });
    }
    return bound;
}

/** The fields each scale places, read from every mark's encodings: `{ scale, field }` value references. */
export function scaleFields(vegaSpec: Record<string, any>): Map<string, Set<string>> {
    const fields = new Map<string, Set<string>>();
    const place = (entry: any): void => {
        if (!entry || typeof entry !== 'object') return;
        if (Array.isArray(entry)) {
            entry.forEach(place);
            return;
        }
        const field = typeof entry.field === 'string' ? entry.field : typeof entry.field?.field === 'string' ? entry.field.field : undefined;
        if (typeof entry.scale === 'string' && field !== undefined) {
            const set = fields.get(entry.scale) ?? new Set<string>();
            set.add(field);
            fields.set(entry.scale, set);
        }
        for (const value of Object.values(entry)) place(value);
    };
    const visit = (scope: any): void => {
        for (const mark of scope.marks ?? []) {
            place(mark.encode);
            if (mark.type === 'group') visit(mark);
        }
    };
    visit(vegaSpec);
    return fields;
}

/** A legend domain over `rows`: the field's smallest and largest values, in the scale's direction. */
export function legendDomainOf(pin: LegendDomain, rows: readonly Record<string, unknown>[]): [number, number] | undefined {
    let low = Infinity;
    let high = -Infinity;
    for (const row of rows) {
        const value = Number(row[pin.field]);
        if (row[pin.field] === null || row[pin.field] === undefined || !Number.isFinite(value)) continue;
        if (value < low) low = value;
        if (value > high) high = value;
    }
    if (!(high > low)) return undefined;
    return pin.descending ? [high, low] : [low, high];
}

/**
 * Gives every continuous scale an axis or a legend reads, or a mark is placed by, a domain the
 * runtime can hold: while its signal is set, the scale draws that domain; unset, it falls back to
 * what it drew before (a navigated viewport, else its data). A transition moves the domain from the
 * one drawn to the new one, so axes, legends, gridlines and marks read one scale on every frame.
 */
export function injectScaleMotion(vegaSpec: Record<string, any>): MovingScale[] {
    if (!compiledWithMotion(vegaSpec)) return [];
    const placing = new Set<string>();
    walkVegaScopes(vegaSpec, (scope) => { for (const axis of scope.axes ?? []) placing.add(axis.scale); });
    walkVegaScopes(vegaSpec, (scope) => {
        for (const legend of scope.legends ?? []) {
            for (const channel of LEGEND_SCALE_CHANNELS) if (typeof legend[channel] === 'string') placing.add(legend[channel]);
        }
    });
    walkMarks(vegaSpec.marks, (mark) => {
        const encode = { ...(mark.encode?.enter ?? {}), ...(mark.encode?.update ?? {}) };
        for (const channel of ['x', 'x2', 'y', 'y2']) {
            const scale = encode[channel]?.scale;
            if (typeof scale === 'string') placing.add(scale);
        }
    });
    const moving: MovingScale[] = [];
    for (const scale of vegaSpec.scales ?? []) {
        const type = scale.type ?? 'linear';
        if (!placing.has(scale.name) || !MOVABLE_SCALES.has(type)) continue;
        const signal = scaleMotionSignal(scale.name);
        vegaSpec.signals.push({ name: signal, value: null });
        const held = scale.domainRaw?.signal;
        scale.domainRaw = { signal: held ? `${signal} || ${held}` : signal };
        moving.push({ name: scale.name, signal, type });
    }
    return moving;
}

export interface MovingSize {
    readonly dimension: 'width' | 'height';
    /** The share of the size a change leads to that is drawn now; null draws it whole. */
    readonly signal: string;
}

/**
 * Lets a transition move the chart's size when its data changes it, as with a bar per category.
 * Such a size is made of a scale's steps, so the motion scales the steps and the bands, the axis
 * and the frame grow as one. A size the host's room sets changes outside transitions and jumps.
 */
export function injectSizeMotion(vegaSpec: Record<string, any>): MovingSize[] {
    const signals: Record<string, any>[] = vegaSpec.signals ?? [];
    if (!compiledWithMotion(vegaSpec)) return [];
    const sizes: MovingSize[] = [];
    for (const dimension of ['width', 'height'] as const) {
        const signal = signals.find((candidate) => candidate.name === dimension);
        if (!signal || signal.on || typeof signal.update !== 'string') continue;
        const update: string = signal.update;
        const read = signalsRead(update);
        const stepped = (vegaSpec.scales ?? []).filter((scale: Record<string, any>) => {
            const step = scale.range?.step?.signal;
            return typeof step === 'string' && read.has(step);
        });
        if (stepped.length === 0) continue;
        const share = `__flint_size_${dimension}_share`;
        const factor = `(isNumber(${share}) ? ${share} : 1)`;
        signals.push({ name: share, value: null });
        // A size laid out by its band steps is a whole number of steps, so it scales with them.
        for (const scale of stepped) scale.range = { ...scale.range, step: { signal: `${scale.range.step.signal} * ${factor}` } };
        signal.update = `(${update}) * ${factor}`;
        sizes.push({ dimension, signal: share });
    }
    return sizes;
}

/** Whether `injectSceneMotion` ran on the spec, so the motion signals the other parts read exist. */
function compiledWithMotion(vegaSpec: Record<string, any>): boolean {
    return (vegaSpec.signals ?? []).some((signal: { name?: string }) => signal.name === SCENE_T_SIGNAL);
}

/** The names an expression reads: the signals it depends on. */
function signalsRead(expression: string): Set<string> {
    const names = new Set<string>();
    const walk = (node: any): void => {
        if (!node || typeof node !== 'object') return;
        if (node.type === 'Identifier' && !node.member) names.add(node.name);
        for (const value of Object.values(node)) {
            if (Array.isArray(value)) value.forEach(walk);
            else if (value && typeof value === 'object') walk(value);
        }
    };
    try {
        walk(vega.parseExpression(expression));
    } catch {
        // An expression Vega cannot parse reads nothing the motion can follow.
    }
    return names;
}

function walkVegaScopes(scope: Record<string, any>, visit: (scope: Record<string, any>) => void): void {
    visit(scope);
    for (const mark of scope.marks ?? []) if (mark.type === 'group') walkVegaScopes(mark, visit);
}

export type SceneSnapshot = Record<string, Record<string, any>>;

/** The scene before a first paint: it holds no mark, so every item arrives. */
export const EMPTY_SNAPSHOT = { [EMPTY_SCENE]: true } as unknown as SceneSnapshot;

interface KeyedItem {
    readonly identity: string;
    readonly whole: string;
    readonly item: any;
}

/**
 * Whether the identity names two drawn rows within one mark (points sharing a colour). It then
 * names no single element, and each row is its own.
 */
export function identityRepeats(
    items: readonly { readonly mark?: string; readonly datum: Record<string, unknown> }[],
    identityFields: readonly string[],
): boolean {
    if (identityFields.length === 0) return false;
    const seen = new Set<string>();
    for (const { mark, datum } of items) {
        const key = `${mark ?? ''}\u0000${String(identityKey(datum, identityFields))}`;
        if (seen.has(key)) return true;
        seen.add(key);
    }
    return false;
}

/**
 * Each mark's items under the keys the motion matches them by: the identity key, unless two of the
 * mark's items share one (a scatter coloured by group), and then the whole row key. A mark whose
 * items one identity field tells apart on its own (a dot at each series' end) is about that field,
 * so its items are keyed by it: the series' end moves with its new value.
 */
function keyItems(items: readonly KeyedItem[], identityFields: readonly string[]): { whole: boolean; fields: readonly string[]; byKey: Map<string, any>; byIdentity?: Map<string, any> } {
    // A mark that states what its items are is keyed by that.
    if (items.length > 0 && items.every((entry) => typeof entry.item.datum?.[MARK_IDENTITY] === 'string')) {
        return { whole: false, fields: identityFields, byKey: new Map(items.map((entry) => [entry.item.datum[MARK_IDENTITY] as string, entry.item])) };
    }
    const rows = items.map((entry) => ({ datum: entry.item.datum }));
    const whole = identityRepeats(rows, identityFields);
    const own = !whole && identityFields.length > 1 && items.length > 1
        ? identityFields.find((field) => rows.every((row) => row.datum?.[field] !== null && row.datum?.[field] !== undefined)
            && !identityRepeats(rows, [field]))
        : undefined;
    const fields = own ? [own] : identityFields;
    const keyOf = (entry: KeyedItem): string => {
        if (whole) return entry.whole;
        if (!own) return entry.identity;
        const key = identityKey(entry.item.datum, fields);
        return typeof key === 'string' ? key : entry.whole;
    };
    return {
        whole,
        fields,
        byKey: new Map(items.map((entry) => [keyOf(entry), entry.item])),
        ...(own ? { byIdentity: new Map(items.map((entry) => [entry.identity, entry.item])) } : {}),
    };
}

function keyedItem(item: any, identityFields: readonly string[]): KeyedItem | undefined {
    const whole = trackedKey(item.datum, identityFields);
    if (whole === undefined) return undefined;
    const stated = item.datum?.[MARK_IDENTITY];
    const identity = typeof stated === 'string' ? stated : identityKey(item.datum, identityFields);
    return { identity: typeof identity === 'string' ? identity : whole, whole, item };
}

/** The channels every keyed item draws now, as `injectSceneMotion` reads them back. */
export function captureScene(view: any, identityFields: readonly string[] = []): SceneSnapshot {
    const snapshot: SceneSnapshot = {};
    const outlined = new Set<any>();
    eachOutline(view, identityFields, (name, series, items) => {
        const entries = snapshot[outlineEntry(name)] ?? (snapshot[outlineEntry(name)] = {});
        entries[series] = items.map((item) => drawnValues(item, item.mark.marktype));
        for (const item of items) outlined.add(item);
    });
    const byMark = new Map<string, { marktype: string; items: KeyedItem[] }>();
    const visit = (node: any, axisScale?: string): void => {
        if (!node) return;
        const mark = node.mark;
        if (LEGEND_ROLES.includes(mark?.role) && node.datum && node.datum.value !== undefined && typeof node.opacity === 'number') {
            const byValue = snapshot[legendEntry(mark.role)] ?? (snapshot[legendEntry(mark.role)] = {});
            byValue[String(node.datum.value)] = node.opacity;
        }
        if (axisScale && AXIS_ROLES.includes(mark?.role) && node.datum && node.datum.value !== undefined) {
            const byValue = snapshot[axisEntry(axisScale, mark.role)] ?? (snapshot[axisEntry(axisScale, mark.role)] = {});
            byValue[String(node.datum.value)] = mark.role === 'axis-label' ? { x: node.x, y: node.y, ...labelTurn(node) } : { x: node.x, y: node.y };
        }
        const stack = mark?.marktype === 'group' && mark.name ? stackGroupMotion(view, mark.name) : undefined;
        const key = stack ? stackKey(node, stack) : undefined;
        if (stack && key !== undefined) {
            const entries = snapshot[mark.name] ?? (snapshot[mark.name] = { [IDENTITY_FIELDS]: stack.groupby });
            const values = drawnValues(node, 'group');
            for (const field of (stack.extents ?? []).flatMap((extent) => extent.fields)) {
                const value = drawnFieldValue(view, node, field);
                if (value !== undefined) values[`__d_${field}`] = value;
            }
            entries[key] = values;
        }
        const keyed = mark?.name && mark.marktype !== 'group' && !outlined.has(node) ? keyedItem(node, identityFields) : undefined;
        if (keyed) {
            const entry = byMark.get(mark.name) ?? { marktype: mark.marktype as string, items: [] as KeyedItem[] };
            entry.items.push(keyed);
            byMark.set(mark.name, entry);
        }
        const scale = mark?.role === 'axis' && typeof node.datum?.scale === 'string' ? node.datum.scale : axisScale;
        for (const child of node.items ?? []) visit(child, scale);
    };
    visit(view.scenegraph?.()?.root);
    for (const [name, { marktype, items }] of byMark) {
        const { whole, fields, byKey, byIdentity } = keyItems(items, identityFields);
        const entries: Record<string, unknown> = whole ? { [WHOLE_KEY_FLAG]: true } : { [IDENTITY_FIELDS]: fields };
        const valuesOf = new Map<any, Record<string, unknown>>();
        const drawn = (item: any): Record<string, unknown> => {
            let values = valuesOf.get(item);
            if (!values) {
                values = drawnValues(item, marktype);
                for (const channel of ['x', 'x2', 'y', 'y2'] as const) {
                    const value = drawnDataValue(view, item, channel);
                    if (typeof value === 'number' && Number.isFinite(value)) values[`__d_${channel}`] = value;
                }
                valuesOf.set(item, values);
            }
            return values;
        };
        for (const [key, item] of byKey) entries[key] = drawn(item);
        if (byIdentity) {
            entries[WHOLE_IDENTITY] = { fields: identityFields, entries: Object.fromEntries([...byIdentity].map(([key, item]) => [key, drawn(item)])) };
        }
        snapshot[name] = entries;
    }
    return snapshot;
}

/** The channels an item draws that the motion mixes. */
function drawnValues(item: any, marktype: string): Record<string, unknown> {
    const values: Record<string, unknown> = {};
    for (const channel of [...channelsOf(marktype), ...COLOUR_CHANNELS]) {
        const value = item[channel];
        if (typeof value === 'number' || typeof value === 'string') values[channel] = value;
    }
    if (marktype === 'text' && typeof item.text === 'string') values.text = item.text;
    return values;
}

/**
 * Visits every path drawn through rows that do not tell its vertices apart: a violin's or a density's
 * curve, a regression line. Its vertices all carry one key, or none, so the path is one element and
 * its outline is its value. `series` names it by that key, or by its place among its mark's paths.
 */
function eachOutline(view: any, identityFields: readonly string[], visit: (name: string, series: string, items: readonly any[]) => void): void {
    const paths: { name: string; key: string | undefined; items: any[] }[] = [];
    const walk = (mark: any): void => {
        if (!mark) return;
        if (mark.marktype === 'group') {
            for (const item of mark.items ?? []) for (const child of item.items ?? []) walk(child);
            return;
        }
        if (!PATH_CHANNELS[mark.marktype] || !mark.name || mark.role === 'scene-exit') return;
        const items: any[] = mark.items ?? [];
        if (items.length < 2) return;
        const keys = new Set(items.map((item) => keyedItem(item, identityFields)?.identity));
        if (keys.size !== 1) return;
        const [key] = keys;
        paths.push({ name: mark.name, key, items });
    };
    walk(view.scenegraph?.()?.root);
    // A path no key names is matched only when it is its mark's one path (a regression line);
    // among several, it is no element and starts afresh.
    const counts = new Map<string, number>();
    for (const path of paths) counts.set(path.name, (counts.get(path.name) ?? 0) + 1);
    for (const path of paths) {
        if (path.key !== undefined) visit(path.name, path.key, path.items);
        else if (counts.get(path.name) === 1) visit(path.name, '#0', path.items);
    }
}

/**
 * Gives each vertex of an outline drawn now the point at the same place along the outline drawn
 * before, so the shape bends from one to the other whatever number of vertices each has. Returns
 * whether any outline has a start.
 */
export function placeOutlineStarts(view: any, snapshot: SceneSnapshot, identityFields: readonly string[] = []): boolean {
    const starts = resetOutlineStarts(view);
    let placed = false;
    eachOutline(view, identityFields, (name, series, items) => {
        const before = snapshot[outlineEntry(name)]?.[series] as Record<string, unknown>[] | undefined;
        if (!before || before.length === 0) return;
        const last = items.length - 1;
        items.forEach((item, index) => {
            const at = (last > 0 ? index / last : 0) * (before.length - 1);
            const low = Math.floor(at);
            const high = Math.min(low + 1, before.length - 1);
            const share = at - low;
            const values: Record<string, unknown> = {};
            for (const [channel, a] of Object.entries(before[low]!)) {
                const b = before[high]![channel];
                values[channel] = typeof a === 'number' && typeof b === 'number' ? a + (b - a) * share : share < 0.5 ? a : b;
            }
            starts.set(item, values);
        });
        placed = true;
    });
    return placed;
}

/** How many keyed items the chart draws, the items a capture would hold, counted without capturing them. */
export function drawnItemCount(view: any, identityFields: readonly string[] = []): number {
    let count = 0;
    const visit = (node: any): void => {
        if (!node) return;
        if (node.mark?.name && node.mark.marktype !== 'group' && trackedKey(node.datum, identityFields) !== undefined) count += 1;
        for (const child of node.items ?? []) visit(child);
    };
    visit(view.scenegraph?.()?.root);
    return count;
}

/** Whether the view was compiled with the motion signals. */
export function hasSceneMotion(view: any): boolean {
    try {
        view.signal(SCENE_T_SIGNAL);
        return true;
    } catch {
        return false;
    }
}

/**
 * Puts a view that has not drawn yet into the state before its first paint: every item arrives
 * and is built, and nothing of it shows. False when the view has no motion to show it with.
 */
export function seedReveal(view: any): boolean {
    if (!hasSceneMotion(view)) return false;
    view.signal(SCENE_FROM_SIGNAL, EMPTY_SNAPSHOT)
        .signal(SCENE_ENTER_SIGNAL, 0)
        .signal(SCENE_EFFECT_SIGNAL, 'build')
        .signal(SCENE_REVEAL_SIGNAL, 0);
    return true;
}

export const MORPH_TYPES: Record<string, readonly string[]> = {
    ...GHOST_CHANNELS,
    line: ['x', 'y', 'stroke', 'strokeWidth'],
};

const num = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** A colour written as red, green and blue, so a name (`lightgray`) mixes as any other colour does. */
function plainColour(value: unknown): unknown {
    if (typeof value !== 'string' || /^(#|rgb)/i.test(value)) return value;
    const colour = colourOf(value);
    return colour ? `rgb(${colour.r},${colour.g},${colour.b})` : value;
}

/** The SVG path a shape item draws, from the generator its geoshape transform gave it. */
function shapePath(item: any): string | undefined {
    const generator = item.mark?.shape ?? item.shape;
    if (typeof generator !== 'function' || typeof generator.context !== 'function') return undefined;
    const path = generator.context(null)(item);
    return typeof path === 'string' ? path : undefined;
}

/** A path's rings, the one enclosing the most area first. */
function ringsOf(path: string | undefined): (readonly [number, number])[][] {
    const area = (points: readonly (readonly [number, number])[]) => Math.abs(points.reduce((sum, [px, py], index) => {
        const [nx, ny] = points[(index + 1) % points.length]!;
        return sum + (px * ny - nx * py);
    }, 0));
    return pathRings(path).filter((ring) => ring.length > 2).sort((a, b) => area(b) - area(a));
}

type PathMark = { attr?(emit: (name: string, value: unknown) => void, item: unknown): void };

/** The SVG path Vega draws for a mark that draws all its items as one path (an area), in its group's coordinates. */
function markPath(mark: any): string | undefined {
    const marks = (vega as unknown as { Marks?: Record<string, PathMark> }).Marks;
    let path: unknown;
    if (mark.items?.length) marks?.[mark.marktype]?.attr?.((name, value) => { if (name === 'd') path = value; }, mark.items[0]);
    return typeof path === 'string' ? path : undefined;
}

/** Each area point's span along the axis the area runs: from the midpoint with the point before to the one with the point after. */
function areaSlices(points: readonly any[], axis: 'x' | 'y'): Map<any, readonly [number, number]> {
    const sorted = [...points].sort((a, b) => num(a[axis]) - num(b[axis]));
    return new Map(sorted.map((point, index) => {
        const at = num(point[axis]);
        const before = index > 0 ? (num(sorted[index - 1][axis]) + at) / 2 : at;
        const after = index < sorted.length - 1 ? (num(sorted[index + 1][axis]) + at) / 2 : at;
        return [point, [before, after] as const];
    }));
}

/** Vega-Lite marks by the scene mark type that draws them, for the channel each draws its value along. */
const VALUE_MARKS: Record<string, 'rect' | 'arc'> = { bar: 'rect', rect: 'rect', arc: 'arc' };

/**
 * The field each position scale draws, from the encodings of the Vega-Lite spec, keyed by the scale
 * an axis names: `x` and `y`. A scale whose layers draw different fields names none; so does a
 * chart of several views, whose scales are its own.
 */
export function morphAxisFields(vlSpec: Record<string, any>): Partial<Record<'x' | 'y', string>> {
    const found: Partial<Record<'x' | 'y', string | null>> = {};
    const visit = (spec: any): void => {
        if (!spec || typeof spec !== 'object') return;
        for (const channel of ['x', 'y'] as const) {
            const field = spec.encoding?.[channel]?.field;
            if (typeof field !== 'string') continue;
            found[channel] = found[channel] === undefined || found[channel] === field ? field : null;
        }
        for (const layer of spec.layer ?? []) visit(layer);
        if (spec.spec) visit(spec.spec);
    };
    if (!vlSpec.hconcat && !vlSpec.vconcat && !vlSpec.concat) visit(vlSpec);
    return Object.fromEntries(Object.entries(found).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

/**
 * The channel each kind of drawn mark lays its value along, from the encodings of the Vega-Lite
 * spec: a bar's or a range's along its measure (a quantity before a time or a bin), a wedge's
 * along its sweep or, when the radius carries the quantity, along its reach.
 */
/** How strongly an encoding reads as a measure: a quantity, then a time or a bin, then anything else. */
const measureRank = (encoding: any): number => {
    if (!encoding || typeof encoding !== 'object') return 0;
    if (encoding.type === 'quantitative' && !encoding.bin) return 2;
    return encoding.type === 'temporal' || encoding.type === 'quantitative' ? 1 : 0;
};

export function morphValueChannels(vlSpec: Record<string, any>): Partial<Record<string, MorphValueChannel>> {
    const rank = measureRank;
    const channels: Partial<Record<string, MorphValueChannel>> = {};
    const visit = (spec: any, inherited: Record<string, any>): void => {
        if (!spec || typeof spec !== 'object') return;
        const encoding = { ...inherited, ...(spec.encoding ?? {}) };
        const markType = typeof spec.mark === 'string' ? spec.mark : spec.mark?.type;
        const drawn = VALUE_MARKS[markType];
        if (drawn === 'rect') channels.rect ??= rank(encoding.x) > rank(encoding.y) ? 'x' : 'y';
        if (drawn === 'arc') channels.arc ??= rank(encoding.radius) > rank(encoding.theta) ? 'radius' : 'theta';
        for (const layer of spec.layer ?? []) visit(layer, encoding);
        if (spec.spec) visit(spec.spec, encoding);
        for (const part of [...(spec.hconcat ?? []), ...(spec.vconcat ?? []), ...(spec.concat ?? [])]) visit(part, {});
    };
    visit(vlSpec, {});
    return channels;
}

/** Vega-Lite marks drawn as dots, by the scene mark type that draws them. */
const DOT_MARKS = new Set(['point', 'circle', 'square']);

/**
 * The field of its row each kind of drawn mark shows its value from, as the row reaches the scene: a
 * bar's and a wedge's from the measure along their value channel, a dot's from the one quantity it
 * stands at. An aggregated measure is read under the name Vega-Lite gives it; a binned one names none.
 */
export function morphValueFields(vlSpec: Record<string, any>): Partial<Record<string, string>> {
    const channels = morphValueChannels(vlSpec);
    const fieldOf = (encoding: any): string | undefined => {
        if (!encoding || typeof encoding !== 'object' || encoding.bin || measureRank(encoding) !== 2) return undefined;
        if (encoding.aggregate === 'count') return '__count';
        if (typeof encoding.field !== 'string') return undefined;
        return typeof encoding.aggregate === 'string' ? `${encoding.aggregate}_${encoding.field}` : encoding.field;
    };
    const fields: Partial<Record<string, string>> = {};
    const visit = (spec: any, inherited: Record<string, any>): void => {
        if (!spec || typeof spec !== 'object') return;
        const encoding = { ...inherited, ...(spec.encoding ?? {}) };
        const markType = typeof spec.mark === 'string' ? spec.mark : spec.mark?.type;
        const drawn = VALUE_MARKS[markType];
        if (drawn && channels[drawn]) {
            const field = fieldOf(encoding[channels[drawn]!]);
            if (field) fields[drawn] ??= field;
        }
        if (DOT_MARKS.has(markType)) {
            const measures = (['x', 'y'] as const).filter((channel) => measureRank(encoding[channel]) === 2);
            const field = measures.length === 1 ? fieldOf(encoding[measures[0]!]) : undefined;
            if (field) fields.symbol ??= field;
        }
        for (const layer of spec.layer ?? []) visit(layer, encoding);
        if (spec.spec) visit(spec.spec, encoding);
    };
    if (!vlSpec.hconcat && !vlSpec.vconcat && !vlSpec.concat) visit(vlSpec, {});
    return fields;
}

/**
 * Every item of `view` that draws a data row and names its element, offset by where its root group sits in
 * the rendered element. The element is named by the identity the chart declares, joined by each
 * field typed as a name of things that every item carries and that tells each mark's items apart:
 * the same rule a chart's own changes follow.
 */
export function captureMorphScene(
    view: any,
    identity: { fields: readonly string[]; candidates?: readonly string[] },
    origin: { x: number; y: number },
    valueChannels: Partial<Record<string, MorphValueChannel>> = {},
    polarOrigin?: { x: number; y: number },
    valueFields: Partial<Record<string, string>> = {},
): MorphScene {
    // A template that lays its points out about a centre of its own states it in data; its scales place it.
    const scaled = (name: string, value: number): number | undefined => {
        try {
            const at = view.scale(name)?.(value);
            return typeof at === 'number' && Number.isFinite(at) ? at : undefined;
        } catch {
            return undefined;
        }
    };
    const polarCentre = polarOrigin && scaled('x', polarOrigin.x) !== undefined && scaled('y', polarOrigin.y) !== undefined
        ? [scaled('x', polarOrigin.x)!, scaled('y', polarOrigin.y)!] as const
        : undefined;
    const drawn: { item: any; mark: any; x: number; y: number }[] = [];
    const visit = (node: any, offsetX: number, offsetY: number): void => {
        for (const item of node?.items ?? []) {
            const mark = item.mark;
            if (mark?.marktype === 'group') {
                for (const child of item.items ?? []) visit(child, offsetX + (item.x ?? 0), offsetY + (item.y ?? 0));
                continue;
            }
            // A data row is drawn by an item keyed by the interactions, or, without them, carrying the declared identity.
            const row = typeof item.datum?.[INTERACTION_KEY] === 'string'
                || (identity.fields.length > 0 && identity.fields.every((field) => item.datum?.[field] !== undefined && item.datum?.[field] !== null));
            if (mark?.marktype === 'shape' && !row && mark?.role !== 'scene-exit') {
                // A region the map draws for no row, as its ground; another map may draw the same region.
                const region = shapeItem(item, offsetX, offsetY);
                if (region?.region) ground.push(region);
                continue;
            }
            if ((!MORPH_TYPES[mark?.marktype] && mark?.marktype !== 'area' && mark?.marktype !== 'shape') || mark?.role === 'scene-exit' || !row) continue;
            drawn.push({ item, mark, x: offsetX, y: offsetY });
        }
    };
    const shapeItem = (item: any, x: number, y: number): MorphItem | undefined => {
        const rings = ringsOf(shapePath(item));
        if (rings.length === 0) return undefined;
        const dx = num(item.x) + x + origin.x;
        const dy = num(item.y) + y + origin.y;
        const placed = rings.map((ring) => ring.map(([px, py]) => [px + dx, py + dy] as const));
        const region = item.datum?.type === 'Feature' && item.datum.id !== undefined && item.datum.id !== null ? String(item.datum.id) : undefined;
        return {
            type: 'shape',
            datum: item.datum,
            values: { opacity: item.opacity, fill: item.fill, fillOpacity: item.fillOpacity, stroke: item.stroke, strokeWidth: item.strokeWidth },
            outline: placed[0]!,
            rings: placed,
            source: item,
            ...(region ? { region } : {}),
        };
    };
    const ground: MorphItem[] = [];
    const rootGroup = view.scenegraph?.()?.root?.items?.[0];
    for (const child of rootGroup?.items ?? []) visit(child, rootGroup?.x ?? 0, rootGroup?.y ?? 0);
    const carries = (field: string): boolean => drawn.every(({ item }) => item.datum[field] !== undefined && item.datum[field] !== null);
    const keyed = drawn.map(({ item, mark }) => ({ mark: mark.name, datum: item.datum }));
    const carried = (identity.candidates ?? []).filter((field) => !identity.fields.includes(field) && drawn.length > 0 && carries(field));
    const named = carried.filter((field) => !identityRepeats(keyed, [field]));
    const fields = [...identity.fields, ...named];
    // A name several rows share (the state each of its voters lives in) joins once the rest tell the rows apart.
    if (fields.length > 0 && !identityRepeats(keyed, fields)) fields.push(...carried.filter((field) => !named.includes(field)));
    const items: MorphItem[] = [];
    const slices = new Map<any, Map<any, readonly [number, number]>>();
    const paths = new Map<any, DrawnPath | undefined>();
    for (const { item, mark, x, y } of drawn) {
        if (fields.length === 0 || !fields.every((field) => item.datum[field] !== undefined && item.datum[field] !== null)) continue;
        if (mark.marktype === 'area') {
            // An area keeps a point per row; each row's share is the slice between its neighbours' midpoints, edged by the drawn area.
            const across = item.orient === 'horizontal';
            if (!slices.has(mark)) slices.set(mark, areaSlices(mark.items ?? [], across ? 'y' : 'x'));
            if (!paths.has(mark)) {
                const path = markPath(mark);
                paths.set(mark, path ? { path, x: x + origin.x, y: y + origin.y } : undefined);
            }
            const drawnPath = paths.get(mark);
            const [start, end] = slices.get(mark)!.get(item) ?? [0, 0];
            const low = Math.min(num(item[across ? 'x' : 'y']), num(item[across ? 'x2' : 'y2']));
            const high = Math.max(num(item[across ? 'x' : 'y']), num(item[across ? 'x2' : 'y2']));
            const box = across
                ? { x: low + x + origin.x, width: high - low, y: start + y + origin.y, height: end - start }
                : { x: start + x + origin.x, width: end - start, y: low + y + origin.y, height: high - low };
            items.push({
                type: 'rect',
                datum: item.datum,
                values: { ...box, opacity: item.opacity, fill: item.fill ?? mark.items?.[0]?.fill, fillOpacity: item.fillOpacity },
                valueChannel: across ? 'x' : 'y',
                source: item,
                covers: mark,
                ...(drawnPath ? { drawnPath } : {}),
            });
            continue;
        }
        if (mark.marktype === 'shape') {
            const shape = shapeItem(item, x, y);
            if (shape) items.push(shape);
            continue;
        }
        const values: Record<string, unknown> = { opacity: item.opacity };
        for (const channel of MORPH_TYPES[mark.marktype]!) if (item[channel] !== undefined) values[channel] = item[channel];
        if (typeof values.x === 'number') values.x += x + origin.x;
        if (typeof values.y === 'number') values.y += y + origin.y;
        if (polarCentre && (mark.marktype === 'symbol' || mark.marktype === 'line')) {
            const centre = [polarCentre[0] + x + origin.x, polarCentre[1] + y + origin.y] as const;
            items.push({ type: mark.marktype, datum: item.datum, values, source: item, valueChannel: 'radius', centre });
            continue;
        }
        const valueChannel = valueChannels[mark.marktype];
        const valueField = valueFields[mark.marktype];
        const value = valueField !== undefined ? Number(item.datum?.[valueField]) : Number.NaN;
        items.push({
            type: mark.marktype,
            datum: item.datum,
            values,
            source: item,
            ...(valueChannel ? { valueChannel } : {}),
            ...(Number.isFinite(value) ? { value } : {}),
        });
    }
    for (const { values } of [...items, ...ground]) {
        for (const channel of ['fill', 'stroke']) if (channel in values) (values as Record<string, unknown>)[channel] = plainColour(values[channel]);
    }
    return { items, fields, ...(ground.length ? { ground } : {}) };
}

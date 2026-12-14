import { Bounds, renderModule } from 'vega';
import type { FrameAxis, FramePart, FramePose, FrameScene } from '../../interactive/morph';
import { colourOf } from './motion-transform';

/** Item fields a renderer keeps on an item it drew; a copy drawn by another renderer starts without them. */
const RENDERER_FIELDS = ['_svg', 'dirty', 'mark', 'items'] as const;
const EVERYWHERE = (): any => new Bounds().set(-1e5, -1e5, 1e5, 1e5);

const AXIS_VALUE_ROLES = new Set(['axis-tick', 'axis-grid']);
const TEXT_ROLES = new Set(['axis-label', 'axis-title', 'title-text', 'title-subtitle', 'legend-label', 'legend-title']);

/** A text's words, however its lines break: a label wrapped in one chart and not the other is the same label. */
const textOf = (item: any): string => (Array.isArray(item.text) ? item.text.join(' ') : String(item.text ?? '')).replace(/\s+/g, ' ').trim();
const valueOf = (value: unknown): string => (value instanceof Date ? String(value.getTime()) : String(value));

/** A plain colour as `rgb(…)`, so two parts' colours mix; none for a gradient or no paint. */
function plainColour(value: unknown): string | undefined {
    if (typeof value !== 'string' || value === 'transparent' || value === 'none') return undefined;
    const colour = colourOf(value);
    return colour ? `rgb(${colour.r},${colour.g},${colour.b})` : undefined;
}

/** The colours a part paints, as `FramePart` holds them. */
function coloursOf(item: any): Pick<FramePart, 'fill' | 'stroke'> {
    const fill = plainColour(item.fill);
    const stroke = plainColour(item.stroke);
    return { ...(fill ? { fill } : {}), ...(stroke ? { stroke } : {}) };
}

const visible = (colour: unknown, opacity: unknown): boolean =>
    Boolean(colour) && colour !== 'transparent' && colour !== 'none' && opacity !== 0;
/** Whether a group's box shows on screen: a fill or a stroke that is not transparent. */
const paints = (item: any): boolean =>
    item.opacity !== 0 && (visible(item.fill, item.fillOpacity) || (visible(item.stroke, item.strokeOpacity) && item.strokeWidth !== 0));

/** The field an axis draws and the scale it draws it on. */
interface AxisOf {
    readonly field: string;
    readonly scale: string;
}

/**
 * What a frame item shows, by meaning. An axis's title and labels name the field the axis draws, so
 * they follow it to another side; its ticks and gridlines stand across the scale's direction, so they
 * pair only on the same scale. An axis whose field is unknown, its line, and every other part are
 * keyed by where they sit: a label by its text, a gridline by its value, a title by its text.
 */
function partKey(role: string, item: any, orient: string, axis?: AxisOf): string | undefined {
    if (AXIS_VALUE_ROLES.has(role)) return `${role}|${axis ? `${axis.field}@${axis.scale}` : orient}|${valueOf(item.datum?.value)}`;
    if (role === 'axis-domain') return `${role}|${orient}`;
    if (role === 'legend-symbol') return `${role}|${valueOf(item.datum?.value)}`;
    if (role === 'axis-label' || role === 'axis-title') return `${role}|${axis?.field ?? orient}|${textOf(item)}`;
    if (TEXT_ROLES.has(role)) return `${role}|${orient}|${textOf(item)}`;
    return undefined;
}

const LINEAR_SCALES = new Set(['linear', 'time', 'utc']);
const AXIS_PLACED_ROLES = new Set(['axis-tick', 'axis-grid', 'axis-label']);
const numberOf = (value: unknown): number | undefined => {
    const number = value instanceof Date ? value.getTime() : value;
    return typeof number === 'number' && Number.isFinite(number) ? number : undefined;
};

/** The axis an axis group draws, when its scale is linear or a time scale. */
function frameAxisOf(view: any, item: any, field: string | undefined): Omit<FrameAxis, 'value'> | undefined {
    const name = item.datum?.scale;
    const orient = String(item.orient ?? '');
    if (typeof name !== 'string' || !['left', 'right', 'top', 'bottom'].includes(orient)) return undefined;
    const scale = view.scale?.(name);
    if (!scale || !LINEAR_SCALES.has(scale.type)) return undefined;
    const ends = (scale.domain?.() ?? []).map(numberOf);
    const domain = ends.length >= 2 && ends[0] !== undefined && ends[ends.length - 1] !== undefined
        ? [ends[0], ends[ends.length - 1]] as const
        : undefined;
    return {
        key: field ? `${field}@${name}` : `@${name}`,
        direction: orient === 'left' || orient === 'right' ? 'y' : 'x',
        ...(domain ? { domain } : {}),
    };
}

interface SourcePart extends FramePart {
    /** The scene node the part's items belong to. */
    readonly mark: any;
    /** The items drawn: one, or every item of a mark drawn as one shape. */
    readonly items: readonly any[];
    /** Where the part's group sits, in the coordinates of the element the chart renders into. */
    readonly gx: number;
    readonly gy: number;
}

// A part is placed by its top-left corner, so a gridline or a plot frame that grows stays on its axis.
function box(bounds: any, fallbackX: number, fallbackY: number): { x: number; y: number; width: number; height: number } {
    return bounds && Number.isFinite(bounds.x1) && bounds.x2 >= bounds.x1
        ? { x: bounds.x1, y: bounds.y1, width: bounds.x2 - bounds.x1, height: bounds.y2 - bounds.y1 }
        : { x: fallbackX, y: fallbackY, width: 0, height: 0 };
}

/**
 * Every item `view` draws, as parts placed in the element it renders into: group backgrounds,
 * axes, titles, legends and marks. A part drawing one item names it, so the mark morph can take it over.
 * `axisFields` names the field each position scale draws, so an axis's parts are known by it.
 */
export function captureFrameScene(
    view: any,
    origin: { x: number; y: number },
    extent: { width: number; height: number },
    axisFields: Readonly<Partial<Record<string, string>>> = {},
): FrameScene | undefined {
    const root = view.scenegraph?.()?.root;
    if (!root) return undefined;
    const parts: SourcePart[] = [];
    const visit = (mark: any, gx: number, gy: number, orient: string, path: string, axis?: AxisOf, placed?: Omit<FrameAxis, 'value'>): void => {
        const nested = mark.marktype === 'line' || mark.marktype === 'area' || mark.marktype === 'trail';
        const items: any[] = mark.items ?? [];
        if (mark.marktype === 'group') {
            items.forEach((item, index) => {
                const itemOrient = mark.role === 'axis' ? String(item.orient ?? '') : orient;
                const scale = mark.role === 'axis' ? item.datum?.scale : undefined;
                const field = typeof scale === 'string' ? axisFields[scale] : undefined;
                const itemAxis = mark.role === 'axis' ? (field ? { field, scale } : undefined) : axis;
                const itemPlaced = mark.role === 'axis' ? frameAxisOf(view, item, field) : placed;
                const groupPath = `${path}/${mark.role}:${itemOrient || index}`;
                // A group's bounds reach over its axes and legends; its own box is what it draws, and a
                // box that paints nothing is no part.
                if (paints(item)) parts.push({
                    key: `group|${groupPath}`,
                    x: gx + (item.x ?? 0),
                    y: gy + (item.y ?? 0),
                    width: item.width ?? 0,
                    height: item.height ?? 0,
                    mark,
                    items: [item],
                    gx,
                    gy,
                    ...coloursOf(item),
                });
                for (const child of item.items ?? []) visit(child, gx + (item.x ?? 0), gy + (item.y ?? 0), itemOrient, groupPath, itemAxis, itemPlaced);
            });
            return;
        }
        if (items.length === 0 || mark.role === 'scene-exit') return;
        if (nested) {
            // The morph draws a line's vertices, not its path, so the path leaves or arrives; an area's
            // slices tile it, so the morph may take the whole area over.
            const drawn = box(mark.bounds, 0, 0);
            parts.push({ ...drawn, x: gx + drawn.x, y: gy + drawn.y, mark, items, gx, gy, ...(mark.marktype === 'area' ? { item: mark } : {}) });
            return;
        }
        items.forEach((item) => {
            const drawn = box(item.bounds, item.x ?? 0, item.y ?? 0);
            const text = mark.marktype === 'text'
                ? {
                    x: gx + (item.x ?? 0),
                    y: gy + (item.y ?? 0),
                    angle: item.angle ?? 0,
                    fontSize: item.fontSize ?? 11,
                    content: textOf(item),
                    ...(item.font !== undefined ? { font: String(item.font) } : {}),
                    ...(item.fontWeight !== undefined ? { fontWeight: item.fontWeight } : {}),
                    ...(item.fontStyle !== undefined ? { fontStyle: String(item.fontStyle) } : {}),
                }
                : undefined;
            const key = partKey(mark.role, item, orient, axis);
            const value = placed && AXIS_PLACED_ROLES.has(mark.role) ? numberOf(item.datum?.value) : undefined;
            const onAxis = placed && value !== undefined ? { axis: { ...placed, value } } : placed && mark.role === 'axis-domain' ? { axis: placed } : {};
            parts.push({ key, item, ...drawn, x: gx + drawn.x, y: gy + drawn.y, ...(text ? { text } : {}), ...coloursOf(item), ...onAxis, mark, items: [item], gx, gy });
        });
    };
    visit(root, origin.x, origin.y, '', '');
    return {
        parts,
        ...extent,
        draw: (layer, size, withBackground) => drawParts(layer, size, view.renderer(), withBackground ? view.background() : undefined, parts),
    };
}

const ratio = (size: number, own: number): number => (own > 0 ? size / own : 1);

/** A copy of `item` that another renderer can draw, without the fields the chart's renderer keeps on it. */
function copyItem(item: any, mark: any): any {
    const copy: Record<string, any> = { ...item, mark };
    for (const field of RENDERER_FIELDS) if (field !== 'mark') delete copy[field];
    if (mark.marktype === 'group') copy.items = [];
    return copy;
}

/** Poses a copy: faded, recoloured, and a rule or a box stretched to the pose's size. */
function poseItem(copy: any, item: any, part: SourcePart, pose: FramePose): void {
    copy.opacity = (typeof item.opacity === 'number' ? item.opacity : 1) * pose.opacity;
    if (pose.fill !== undefined) copy.fill = pose.fill;
    if (pose.stroke !== undefined) copy.stroke = pose.stroke;
    const sx = ratio(pose.width, part.width);
    const sy = ratio(pose.height, part.height);
    if (copy.mark.marktype === 'group') {
        copy.width = (item.width ?? 0) * sx;
        copy.height = (item.height ?? 0) * sy;
    } else if (copy.mark.marktype === 'text' && pose.text) {
        // The copy is drawn inside a wrapper moved by the pose, so its anchor is set back by that move.
        copy.x = pose.text.x - part.gx - pose.dx;
        copy.y = pose.text.y - part.gy - pose.dy;
        copy.angle = pose.text.angle;
        copy.fontSize = pose.text.fontSize;
        if (pose.text.content !== undefined) copy.text = pose.text.content;
    } else if (copy.mark.marktype === 'rect') {
        copy.width = (item.width ?? 0) * sx;
        copy.height = (item.height ?? 0) * sy;
    } else if (copy.mark.marktype === 'rule') {
        const left = part.x - part.gx;
        const top = part.y - part.gy;
        copy.x = left + ((item.x ?? 0) - left) * sx;
        copy.y = top + ((item.y ?? 0) - top) * sy;
        if (typeof item.x2 === 'number') copy.x2 = left + (item.x2 - left) * sx;
        if (typeof item.y2 === 'number') copy.y2 = top + (item.y2 - top) * sy;
    }
}

/**
 * Draws `parts` with Vega's own renderer, so a part looks exactly as the chart drew it. The scene
 * is built once and posed in place each frame, so the renderer updates what it drew.
 */
function drawParts(
    layer: HTMLElement,
    size: { width: number; height: number },
    type: string,
    background: string | undefined,
    parts: readonly SourcePart[],
): { render(poses: readonly FramePose[]): void; destroy(): void } {
    const element = document.createElement('div');
    Object.assign(element.style, { position: 'absolute', left: '0', top: '0', pointerEvents: 'none' });
    layer.append(element);
    const Renderer = (renderModule as any)(type === 'svg' ? 'svg' : 'canvas').renderer;
    const renderer = new Renderer().initialize(element, size.width, size.height, [0, 0], 1);
    if (background) renderer.background(background);
    const rootMark: any = { marktype: 'group', role: 'frame', items: [] };
    const rootItem: any = { mark: rootMark, x: 0, y: 0, width: size.width, height: size.height, bounds: EVERYWHERE(), items: [] };
    rootMark.items.push(rootItem);
    const posed = parts.map((part) => {
        const wrapper: any = { marktype: 'group', role: 'frame-part', group: rootItem, items: [] };
        // A mark clips to its group's box, so the wrapper takes the size of the group it stands for.
        const wrapperItem: any = {
            mark: wrapper,
            width: part.mark.group?.width,
            height: part.mark.group?.height,
            bounds: EVERYWHERE(),
            items: [],
        };
        wrapper.items.push(wrapperItem);
        const mark: any = { ...part.mark, group: wrapperItem, zdirty: false, zitems: undefined };
        delete mark._svg;
        mark.items = part.items.map((item) => copyItem(item, mark));
        wrapperItem.items.push(mark);
        return { part, wrapper, wrapperItem, copies: mark.items as any[] };
    });
    // Every part stays in the scene, a hidden one at no opacity: Vega's renderer clears a group's
    // children by count, so a part taken out of the list could stay drawn.
    rootItem.items = posed.map(({ wrapper }) => wrapper);
    return {
        render(poses) {
            posed.forEach(({ part, wrapperItem, copies }, index) => {
                const pose = poses[index] ?? { dx: 0, dy: 0, width: part.width, height: part.height, opacity: 0 };
                wrapperItem.x = part.gx + pose.dx;
                wrapperItem.y = part.gy + pose.dy;
                copies.forEach((copy, at) => poseItem(copy, part.items[at], part, pose));
            });
            renderer.render(rootMark);
        },
        destroy: () => element.remove(),
    };
}

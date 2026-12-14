import { easingCurve, mixNumbersInText, runMotion } from './transition';
import { CROSS_FADE, identityOf, MAX_MORPHED_ITEMS, mixRgb, ONE_STAGE, stageAt, through, type ChangeWindows } from './motion-plan';
import type { TransitionEasing } from './types';
import { drawnRings, edgesAt, type DrawnPath } from './drawn-path';

/** One drawn item of a chart, in the coordinates of the element the chart renders into. */
export interface MorphItem {
    readonly type: string;
    readonly datum: Record<string, unknown>;
    readonly values: Record<string, unknown>;
    /** The channel the item draws its value along: a bar's length on `x` or `y`, a wedge's sweep (`theta`) or reach (`radius`). */
    readonly valueChannel?: MorphValueChannel;
    /** The scene item it was read from, so the frame leaves to the morph what the morph draws. */
    readonly source?: unknown;
    /** A scene node the item draws a share of (an area its slice belongs to), left to the morph with it. */
    readonly covers?: unknown;
    /** For a point laid out in polar coordinates (a radar's), the centre its angle and reach are read about. */
    readonly centre?: Point;
    /** For a shape drawn from a path (a map's region), its largest ring, in the same coordinates. */
    readonly outline?: readonly Point[];
    /** Every ring the shape draws (an island, a peninsula), the largest first. */
    readonly rings?: readonly (readonly Point[])[];
    /** For a map's region, the geography it draws, so a map that draws the same region keeps it in place. */
    readonly region?: string;
    /**
     * The path the engine drew for the item, or for the mark the item draws a share of (an area its
     * slice belongs to). A box with one follows the path's edges across its band.
     */
    readonly drawnPath?: DrawnPath;
    /** The value of its row the item shows, when the chart states which field that is. */
    readonly value?: number;
}

export type MorphValueChannel = 'x' | 'y' | 'theta' | 'radius';

export interface MorphScene {
    readonly items: readonly MorphItem[];
    /** The fields that name a row across charts. */
    readonly fields: readonly string[];
    /** Regions a map draws for no row, beneath its marks. */
    readonly ground?: readonly MorphItem[];
}

/** One drawn piece of a chart: a mark item, an axis label, a gridline, a title, a group's background. */
export interface FramePart {
    /** What the part shows, matched across charts by meaning; none when it has no counterpart. */
    readonly key?: string;
    /** The part's top-left corner, in the coordinates of the element the chart renders into. */
    readonly x: number;
    readonly y: number;
    /** The part's size; a rule or a box with a counterpart grows to the counterpart's. */
    readonly width: number;
    readonly height: number;
    /** The scene item it draws, when it draws one. */
    readonly item?: unknown;
    /** A text part's anchor, in the same coordinates as `x` and `y`, its angle in degrees, and its font size. */
    readonly text?: FrameText;
    /** The part's colours, as `rgb(…)`, when it paints a plain one. */
    readonly fill?: string;
    readonly stroke?: string;
    /** The axis a part belongs to, when it draws a linear or a time scale. */
    readonly axis?: FrameAxis;
}

/** A part of an axis on a linear or a time scale, and the value it stands at. */
export interface FrameAxis {
    /** The axis, by the field it draws on its scale, or by its scale alone. */
    readonly key: string;
    /** The direction the axis's values run in. */
    readonly direction: 'x' | 'y';
    /** The value a tick, a gridline or a label stands at, a time as milliseconds. */
    readonly value?: number;
    /** The scale's domain, a time as milliseconds. */
    readonly domain?: readonly [number, number];
}

/**
 * How the marks move along x and y, so an axis moves on the scale they are drawn on. `weight` is how
 * far they have moved at `t` from where the last chart draws them to where the next one does. In a
 * turn, each side's bars squash about their baseline in `direction` by `scale(t)`.
 */
export interface AxisMotion {
    readonly weight: (t: number, direction: 'x' | 'y') => number;
    readonly squash?: { readonly from: AxisSquash; readonly to: AxisSquash };
}

export interface AxisSquash {
    readonly direction: 'x' | 'y';
    readonly base: number;
    readonly scale: (t: number) => number;
}

export interface FrameText {
    readonly x: number;
    readonly y: number;
    readonly angle: number;
    readonly fontSize: number;
    /** What the text says. */
    readonly content?: string;
    /** The typeface the text is set in. */
    readonly font?: string;
    readonly fontWeight?: string | number;
    readonly fontStyle?: string;
}

/** Where a part is drawn in one frame: moved by `dx`, `dy`, sized `width` by `height`, and faded by `opacity`. */
export interface FramePose {
    readonly dx: number;
    readonly dy: number;
    readonly width: number;
    readonly height: number;
    readonly opacity: number;
    /** Where a text part's anchor stands, how far it has turned, and how large it is drawn. */
    readonly text?: FrameText;
    /** The colours a part is drawn in, when both charts paint it a plain one. */
    readonly fill?: string;
    readonly stroke?: string;
}

/** Everything a chart draws, as parts, and a way to draw them posed on another layer. */
export interface FrameScene {
    readonly parts: readonly FramePart[];
    /** The extent the chart draws over, from the element's top-left. */
    readonly width: number;
    readonly height: number;
    draw(
        layer: HTMLElement,
        size: { width: number; height: number },
        withBackground: boolean,
    ): { render(poses: readonly FramePose[]): void; destroy(): void };
}

/** What a renderer offers a morph: its drawn items and parts, and a way to stop drawing them while a layer does. */
export interface MorphSource {
    morphScene?(): MorphScene | undefined;
    frameScene?(): FrameScene | undefined;
    setDrawnHidden?(hidden: boolean): void;
}

/** Points every outline is sampled at, a quarter per side of its band-by-value square. */
const OUTLINE_POINTS = 96;
const QUARTER = OUTLINE_POINTS / 4;
const SVG_NS = 'http://www.w3.org/2000/svg';

export type Point = readonly [number, number];
/** A point of a wedge, by its angle (clockwise from twelve o'clock) and its distance from the centre. */
type Polar = readonly [angle: number, radius: number];

const num = (value: unknown, fallback = 0): number => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixPoint = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t)];

/**
 * The outline of a band-by-value square: up the side where the band starts, across the value's
 * end, down the far side, back along the base. `place(u, v)` puts a point of the square on the
 * mark, `u` across its band and `v` along its value, so two marks walked this way meet edge to
 * edge by role: a bar's length becomes a wedge's sweep, its base the wedge's starting edge.
 */
function walk<P>(place: (u: number, v: number) => P): P[] {
    const out: P[] = [];
    for (let step = 0; step < QUARTER; step += 1) out.push(place(0, step / QUARTER));
    for (let step = 0; step < QUARTER; step += 1) out.push(place(step / QUARTER, 1));
    for (let step = 0; step < QUARTER; step += 1) out.push(place(1, 1 - step / QUARTER));
    for (let step = 0; step < QUARTER; step += 1) out.push(place(1 - step / QUARTER, 0));
    return out;
}

/** How far a dot reaches from its centre: half the width Vega draws a symbol of its size at, a line vertex's stroke. */
const dotRadius = (item: MorphItem): number =>
    (item.type === 'line' ? Math.max(1.5, num(item.values.strokeWidth, 2)) : Math.sqrt(num(item.values.size, 64)) / 2);

/** The centre a polar item stands about: a wedge's own, or the one a point states. */
const centreOfItem = (item: MorphItem): Point => item.centre ?? [num(item.values.x), num(item.values.y)];

/** A wedge's point on screen. */
const onScreen = (cx: number, cy: number, [angle, radius]: Polar): Point => [cx + radius * Math.sin(angle), cy - radius * Math.cos(angle)];

/**
 * Where a wedge's band-by-value square lies, in angle and radius. Every mark's square is laid
 * with the same turn (band, then value, clockwise on screen), so no outline flips inside out.
 */
function polarPlace(item: MorphItem): ((u: number, v: number) => Polar) | undefined {
    if (item.centre && (item.type === 'symbol' || item.type === 'line')) {
        // A point is a small wedge about its own angle and reach, as wide as the dot drawn there.
        const x = num(item.values.x) - item.centre[0];
        const y = num(item.values.y) - item.centre[1];
        const reach = Math.hypot(x, y);
        const angle = (Math.atan2(x, -y) + 2 * Math.PI) % (2 * Math.PI);
        const dot = dotRadius(item);
        const half = dot / Math.max(reach, dot);
        return (across, along) => [mix(angle + half, angle - half, across), Math.max(0, mix(reach - dot, reach + dot, along))];
    }
    if (item.type !== 'arc') return undefined;
    const at = wedgeAt(item);
    return item.valueChannel === 'radius'
        ? (across, along) => at(1 - across, along)
        : (across, along) => at(along, across);
}

/**
 * A wedge's point `sweep` of the way from its start angle to its end and `out` of the way from its
 * inner radius to its outer, as Vega draws it: a pad angle takes off each side the width it gives
 * at the pad radius, so a padded side is a straight line between the arcs, not a ray.
 */
function wedgeAt(item: MorphItem): (sweep: number, out: number) => Polar {
    const v = item.values;
    const start = num(v.startAngle);
    const end = num(v.endAngle);
    const inner = num(v.innerRadius);
    const outer = num(v.outerRadius);
    const pad = num(v.padAngle);
    if (!(pad > 1e-9)) return (sweep, out) => [mix(start, end, sweep), mix(inner, outer, out)];
    const turn = Math.sign(end - start) || 1;
    const middle = (start + end) / 2;
    const padRadius = Math.hypot(inner, outer);
    // The angles an arc of `radius` keeps once each side gives up the pad's width; none left, it meets in the middle.
    const kept = (radius: number): readonly [number, number] => {
        const inset = radius > 1e-9 ? Math.asin((padRadius / radius) * Math.sin(pad / 2)) : NaN;
        return Math.abs(end - start) - 2 * inset > 1e-9 ? [start + turn * inset, end - turn * inset] : [middle, middle];
    };
    const [innerStart, innerEnd] = kept(inner);
    const [outerStart, outerEnd] = kept(outer);
    return (sweep, out) => {
        const a = mix(innerStart, innerEnd, sweep);
        const b = mix(outerStart, outerEnd, sweep);
        const x = mix(inner * Math.sin(a), outer * Math.sin(b), out);
        const y = mix(inner * Math.cos(a), outer * Math.cos(b), out);
        const radius = Math.hypot(x, y);
        const near = mix(a, b, out);
        if (radius < 1e-9) return [near, 0];
        const angle = Math.atan2(x, y);
        return [angle + 2 * Math.PI * Math.round((near - angle) / (2 * Math.PI)), radius];
    };
}

/**
 * Where a polar item's square lies by geometry alone: across it along the angle, along it out
 * from the centre, whichever channel carries the value. Two polar charts are walked this way, so a
 * wedge narrows or widens its sweep and grows or shrinks its reach while its centre moves to the new one.
 * Every wedge runs from its smaller angle to its larger, whichever way its chart drew it.
 */
function polarGeometry(item: MorphItem): ((u: number, v: number) => Polar) | undefined {
    if (item.type !== 'arc') return polarPlace(item);
    const start = num(item.values.startAngle);
    const end = num(item.values.endAngle);
    const values = start > end ? { ...item.values, startAngle: end, endAngle: start } : item.values;
    return polarPlace({ ...item, values, valueChannel: 'radius' });
}

/**
 * A box laid on the path it was drawn from: across its band, its value runs between the path's
 * edges there (an area's slice, from the area's baseline to its curve). Undefined when the path
 * does not cross the box's band.
 */
function drawnEdges(item: MorphItem, x: number, y: number, width: number, height: number): ((u: number, v: number) => Point) | undefined {
    const rings = drawnRings(item.drawnPath!);
    const across = item.valueChannel === 'x';
    const [bandStart, bandSize] = across ? [y, height] : [x, width];
    const edgeAt = (u: number): readonly [number, number] | undefined => edgesAt(rings, across ? 'y' : 'x', bandStart + bandSize - u * bandSize);
    if (!edgeAt(0) || !edgeAt(1) || !edgeAt(0.5)) return undefined;
    return across
        ? (u, along) => {
            const [left, right] = edgeAt(u) ?? [x, x + width];
            return [left + along * (right - left), y + height - u * height];
        }
        : (u, along) => {
            const [top, bottom] = edgeAt(u) ?? [y, y + height];
            return [x + width - u * width, bottom - along * (bottom - top)];
        };
}

/** Where a mark's band-by-value square lies on screen: a bar's box, a wedge, a dot's disc. */
function place(item: MorphItem): ((u: number, v: number) => Point) | undefined {
    const v = item.values;
    const x = num(v.x);
    const y = num(v.y);
    if (item.type === 'rect') {
        const width = num(v.width);
        const height = num(v.height);
        const edges = item.drawnPath && drawnEdges(item, x, y, width, height);
        if (edges) return edges;
        return item.valueChannel === 'x'
            ? (across, along) => [x + along * width, y + height - across * height]
            : (across, along) => [x + width - across * width, y + height - along * height];
    }
    if (item.type === 'symbol' || item.type === 'line') {
        const radius = dotRadius(item);
        return (across, along) => {
            const dx = 1 - 2 * across;
            const dy = 1 - 2 * along;
            const length = Math.hypot(dx, dy) || 1;
            return [x + (radius * dx) / length, y + (radius * dy) / length];
        };
    }
    const polar = polarPlace(item);
    return polar && ((across, along) => onScreen(x, y, polar(across, along)));
}

const signedArea = (points: readonly Point[]): number =>
    points.reduce((sum, [x, y], index) => {
        const [nx, ny] = points[(index + 1) % points.length]!;
        return sum + (x * ny - nx * y);
    }, 0) / 2;

/** The turn every walked outline takes, so a ring read from a path runs the same way round. */
const WALKED_TURN = Math.sign(signedArea(walk((u, v): Point => [1 - u, 1 - v])));

/**
 * A ring resampled to the outline's points by length along it, turning as walked outlines turn and
 * starting from its point farthest toward the bottom right, where a walked dot's outline starts.
 */
function resampleRing(ring: readonly Point[]): Point[] {
    const turned = Math.sign(signedArea(ring)) === WALKED_TURN ? [...ring] : [...ring].reverse();
    const start = turned.reduce((best, [x, y], index) => (x + y > turned[best]![0] + turned[best]![1] ? index : best), 0);
    const points = [...turned.slice(start), ...turned.slice(0, start)];
    const lengths = [0];
    for (let index = 1; index <= points.length; index += 1) {
        const [ax, ay] = points[index - 1]!;
        const [bx, by] = points[index % points.length]!;
        lengths.push(lengths[index - 1]! + Math.hypot(bx - ax, by - ay));
    }
    const total = lengths[points.length]!;
    if (!(total > 0)) return Array.from({ length: OUTLINE_POINTS }, () => points[0]!);
    const out: Point[] = [];
    let segment = 0;
    for (let step = 0; step < OUTLINE_POINTS; step += 1) {
        const at = (step / OUTLINE_POINTS) * total;
        while (lengths[segment + 1]! < at) segment += 1;
        const span = lengths[segment + 1]! - lengths[segment]!;
        out.push(mixPoint(points[segment]!, points[(segment + 1) % points.length]!, span > 0 ? (at - lengths[segment]!) / span : 0));
    }
    return out;
}

/** Whether a morph can draw an item's outline. */
const outlined = (item: MorphItem): boolean => Boolean(item.outline?.length) || place(item) !== undefined;

/** An item's outline: a shape's own ring, or its band-by-value square walked. */
const outlineOf = (item: MorphItem): Point[] => (item.outline?.length ? resampleRing(item.outline) : walk(place(item)!));

function parseColour(value: unknown): [number, number, number] | undefined {
    if (typeof value !== 'string') return undefined;
    const hex = value.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1];
    if (hex) {
        const full = hex.length === 3 ? hex.split('').map((digit) => digit + digit).join('') : hex;
        return [0, 2, 4].map((offset) => parseInt(full.slice(offset, offset + 2), 16)) as [number, number, number];
    }
    const rgb = value.match(/^rgba?\(([^)]+)\)$/i)?.[1]?.split(',').map((part) => Number(part.trim()));
    return rgb && rgb.length >= 3 && rgb.slice(0, 3).every(Number.isFinite) ? [rgb[0]!, rgb[1]!, rgb[2]!] : undefined;
}

function mixColour(from: unknown, to: unknown, t: number): string | undefined {
    const a = parseColour(from);
    const b = parseColour(to);
    if (!a || !b) return (t < 0.5 ? from : to) as string | undefined;
    return mixRgb(a, b, t);
}

const keyOf = (item: MorphItem, fields: readonly string[]): string =>
    identityOf(item.datum, fields) ?? fields.map((field) => String(item.datum[field])).join('|');

interface Pair {
    readonly from?: MorphItem;
    readonly to?: MorphItem;
    /**
     * A copy of the one item a key names on one side, made for each further item the key names on
     * the other, so several items merge into it or it splits into them.
     */
    readonly copy?: 'merge' | 'split';
}

/**
 * Items paired by the identity both charts share. A key one item holds on each side pairs those
 * two. A key one item holds on one side and several on the other pairs that item with each of
 * them: the several merge into it, or it splits into them. A key several hold on both sides names
 * no element, so those items leave and arrive.
 */
function pairItems(from: MorphScene, to: MorphScene): Pair[] | undefined {
    const fields = from.fields.filter((field) => to.fields.includes(field));
    if (fields.length === 0) return undefined;
    const byKey = (scene: MorphScene): Map<string, MorphItem[]> => {
        const keyed = new Map<string, MorphItem[]>();
        for (const item of scene.items) {
            if (!outlined(item)) continue;
            const key = keyOf(item, fields);
            keyed.set(key, [...(keyed.get(key) ?? []), item]);
        }
        return keyed;
    };
    const fromKeys = byKey(from);
    const toKeys = byKey(to);
    const pairs: Pair[] = [];
    for (const [key, items] of toKeys) {
        const others = fromKeys.get(key) ?? [];
        fromKeys.delete(key);
        if (others.length === 1) {
            items.forEach((item, index) => pairs.push({ from: others[0], to: item, ...(index > 0 ? { copy: 'split' as const } : {}) }));
        } else if (items.length === 1 && others.length > 1) {
            others.forEach((item, index) => pairs.push({ from: item, to: items[0], ...(index > 0 ? { copy: 'merge' as const } : {}) }));
        } else {
            items.forEach((item) => pairs.push({ to: item }));
            others.forEach((item) => pairs.push({ from: item }));
        }
    }
    for (const items of fromKeys.values()) for (const item of items) pairs.push({ from: item });
    return pairs.some((pair) => pair.from && pair.to) ? pairs : undefined;
}

/**
 * How the items of a cartesian chart bend into those of a polar one, or back. The polar side is
 * unrolled into a straight strip where the cartesian items stand, its angle laid along the
 * cartesian axis that plays the same role (a pie's sweep along the bars' values, a rose's along
 * their bands); the strip then curls about the polar centre until it closes into the wedges.
 */
interface Bend {
    /** A polar item's outline, its angles laid out from where the ring opens. */
    place(item: MorphItem): (u: number, v: number) => Polar;
    /** Where a point of a placed outline stands at bend `k`: 0 the straight strip, 1 the polar chart. */
    at(point: Polar, k: number): Point;
}

function planBend(partners: readonly { cartesian: MorphItem; polar: MorphItem }[], polar: readonly MorphItem[]): Bend | undefined {
    const wedges = polar.filter((item) => polarPlace(item));
    if (wedges.length === 0 || wedges.length !== polar.length || partners.length === 0) return undefined;
    const cartesian = partners.map((pair) => pair.cartesian);
    const [cx, cy] = centreOfItem(wedges[0]!);
    // The angle runs along the cartesian axis that plays its role: with the values, or across the bands.
    const valueAxis = cartesian.find((item) => item.valueChannel === 'x' || item.valueChannel === 'y')?.valueChannel ?? 'y';
    const angleIsValue = wedges[0]!.valueChannel !== 'radius';
    const along: Point = angleIsValue
        ? (valueAxis === 'x' ? [1, 0] : [0, -1])
        : (valueAxis === 'x' ? [0, 1] : [1, 0]);
    const outward: Point = [along[1], -along[0]];
    const outlines = cartesian.map(outlineOf);
    const cornersOf = (item: MorphItem): Polar[] => {
        const at = polarPlace(item)!;
        return [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
    };
    // The ring opens before the wedge paired with the first cartesian item along the strip, so the
    // items keep their order as they gather; it opens midway through the gap before that wedge, so
    // no point drawn at its angle straddles the opening.
    const position = (outline: Point[]) => Math.min(...outline.map(([x, y]) => x * along[0] + y * along[1]));
    const first = partners[outlines.reduce((best, outline, index) => (position(outline) < position(outlines[best]!) ? index : best), 0)]!;
    const opening = Math.min(...cornersOf(first.polar).map(([angle]) => angle));
    const turnOf = (angle: number) => ((angle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const gap = Math.min(...wedges.map((item) => turnOf(opening - Math.max(...cornersOf(item).map(([angle]) => angle)))));
    const a0 = opening - gap / 2;
    const unwrap = (angle: number): number => {
        let at = angle;
        while (at < a0 - 1e-6) at += 2 * Math.PI;
        while (at > a0 + 2 * Math.PI + 1e-6) at -= 2 * Math.PI;
        return at;
    };
    // A wedge is laid out about its middle, which never lies on the opening, so a wedge that ends
    // where the ring opens ends at the far end of the strip, not the near one.
    const place = (item: MorphItem): ((u: number, v: number) => Polar) => {
        const at = polarPlace(item)!;
        const middle = at(0.5, 0.5)[0];
        const shift = unwrap(middle) - middle;
        return (u, v) => {
            const [angle, radius] = at(u, v);
            return [angle + shift, radius];
        };
    };
    const corners = wedges.flatMap((item) => {
        const at = place(item);
        return [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
    });
    const a1 = Math.max(...corners.map(([angle]) => angle));
    const outer = Math.max(...corners.map(([, radius]) => radius));
    const inner = Math.min(...corners.map(([, radius]) => radius));
    const sweep = a1 - a0;
    if (!(sweep > 0) || !(outer > 0)) return undefined;
    const xs = outlines.flat().map((point) => point[0]);
    const ys = outlines.flat().map((point) => point[1]);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    const extentAlong = (direction: Point) => (direction[0] !== 0 ? Math.max(...xs) - left : Math.max(...ys) - top);
    // Dots span little along their values; the strip is at least as long as the ring is wide.
    const span = Math.max(extentAlong(along), 2 * outer);
    // The strip stands on the cartesian items, slid along its length to stay within what the two charts cover.
    const axis = along[0] !== 0 ? 0 : 1;
    const low = Math.min(axis === 0 ? left : top, (axis === 0 ? cx : cy) - outer);
    const high = Math.max(axis === 0 ? Math.max(...xs) : Math.max(...ys), (axis === 0 ? cx : cy) + outer);
    const centre: [number, number] = [(left + Math.max(...xs)) / 2, (top + Math.max(...ys)) / 2];
    if (high - low >= span) centre[axis] = Math.min(Math.max(centre[axis]!, low + span / 2), high - span / 2);
    const length = outer * sweep;
    // The strip is the unrolled ring scaled to the length the cartesian items span. Where the reach
    // carries the value (a rose, a radar), it is scaled apart, to the reach the cartesian values take.
    const scale0 = span > 0 ? span / length : 1;
    const reach0 = angleIsValue ? scale0 : Math.max(extentAlong(outward), 1) / outer;
    const depth0 = reach0 * (outer - inner);
    // The strip curls about the point of its outer edge that lands where the ring faces the way the
    // strip does, so it never turns; that point moves from the strip to the ring.
    const facing = Math.atan2(outward[0], -outward[1]);
    const anchor = clamp((unwrap(facing) - a0) / sweep);
    const anchor0: Point = [
        centre[0] + along[0] * (anchor - 0.5) * span + (outward[0] * depth0) / 2,
        centre[1] + along[1] * (anchor - 0.5) * span + (outward[1] * depth0) / 2,
    ];
    const anchor1 = onScreen(cx, cy, [a0 + anchor * sweep, outer]);
    const turn0 = Math.atan2(along[0], -along[1]);
    const turn1 = a0 + anchor * sweep + Math.PI / 2;
    const turn = ((((turn1 - turn0) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    // Along the strip, the curl stays within what the two charts cover, or the straight strip where it is longer.
    const alongOf = (point: Point): number => point[0] * along[0] + point[1] * along[1];
    const covered = along[axis]! > 0 ? [low, high] : [-high, -low];
    const ahead = Math.max(covered[1]!, alongOf(anchor0) + (1 - anchor) * span);
    const behind = Math.min(covered[0]!, alongOf(anchor0) - anchor * span);
    // An arc of radius 1 leaving along its tangent and curling through `angle` reaches this far ahead,
    // and, once it curls past a half turn, this far back.
    const forth = (angle: number): number => Math.sin(Math.min(angle, Math.PI / 2));
    const back = (angle: number): number => (angle > Math.PI ? Math.sin(Math.min(angle, 1.5 * Math.PI) - Math.PI) : 0);
    // The longest scale at which a side holding `arm` of the strip, curled through `arm` of the bend,
    // reaches no farther than `room` ahead of it and `behindRoom` behind.
    const longest = (arm: number, bent: number, room: number, behindRoom: number): number => {
        const curled = arm * bent;
        if (curled < 1e-6) return Infinity;
        const radius = length / bent;
        const backward = back(curled);
        return Math.min(
            Math.max(room, 0) / (radius * forth(curled)),
            backward > 0 ? Math.max(behindRoom, 0) / (radius * backward) : Infinity,
        );
    };
    // Across the strip, the curl turns toward the ring's centre, and stays within what the two charts
    // cover that way, or the straight strip's own depth where it reaches farther.
    const side: Point = [-along[1], along[0]];
    const sideOf = (point: Point): number => point[0] * side[0] + point[1] * side[1];
    const across = Math.max(
        sideOf([cx, cy]) + outer,
        ...outlines.flat().map(sideOf),
        sideOf(anchor0) + depth0,
    );
    // The longest scale at which a side holding `arm` of the strip, curled through `arm` of the bend,
    // reaches no farther than `room` across: an arc of radius 1 curled through `angle` reaches
    // `1 - cos(angle)` across, a whole diameter once it passes a half turn.
    const narrowest = (arm: number, bent: number, room: number): number => {
        const curled = arm * bent;
        if (curled < 1e-6) return Infinity;
        const reach = (length / bent) * (1 - Math.cos(Math.min(curled, Math.PI)));
        return reach > 1e-9 ? Math.max(room, 0) / reach : Infinity;
    };
    // The strip grows from its own length to the ring's as it curls, no faster than either side may.
    const scaleAt = (k: number): number => {
        const at = mix(alongOf(anchor0), alongOf(anchor1), k);
        const room = across - mix(sideOf(anchor0), sideOf(anchor1), k) + 1e-6;
        return Math.min(
            mix(scale0, 1, k),
            longest(1 - anchor, sweep * k, ahead - at, at - behind),
            longest(anchor, sweep * k, at - behind, ahead - at),
            narrowest(1 - anchor, sweep * k, room),
            narrowest(anchor, sweep * k, room),
        );
    };
    return {
        place,
        at([angle, radius], k) {
            const scale = scaleAt(k);
            const reach = mix(reach0, 1, k);
            const share = (angle - a0) / sweep - anchor;
            const depth = outer - radius;
            // In the strip's own frame the anchor on its outer edge sits at the origin, its angle runs
            // up and its centre of curvature lies to the right, `outer / k` away at this bend.
            let lx: number;
            let ly: number;
            if (k < 1e-6) {
                lx = reach * depth;
                ly = -scale * share * length;
            } else {
                const curve = (scale * outer) / k;
                const r = Math.max(0, curve - reach * depth);
                const theta = -Math.PI / 2 + share * sweep * k;
                lx = curve + r * Math.sin(theta);
                ly = -r * Math.cos(theta);
            }
            const phi = turn0 + turn * k;
            return [
                lx * Math.cos(phi) - ly * Math.sin(phi) + mix(anchor0[0], anchor1[0], k),
                lx * Math.sin(phi) + ly * Math.cos(phi) + mix(anchor0[1], anchor1[1], k),
            ];
        },
    };
}

/** A bar's extents across its band and along its value, in screen coordinates. */
interface Extents {
    readonly band: readonly [number, number];
    readonly value: readonly [number, number];
}

function extentsOf(item: MorphItem): Extents {
    const x = num(item.values.x);
    const y = num(item.values.y);
    const width = num(item.values.width);
    const height = num(item.values.height);
    return item.valueChannel === 'x'
        ? { band: [y, y + height], value: [x, x + width] }
        : { band: [x, x + width], value: [y, y + height] };
}

/** A bar drawn at the given extents, oriented as `like`. */
function barAt(like: MorphItem, { band, value }: Extents): MorphItem {
    const values = like.valueChannel === 'x'
        ? { x: value[0], y: band[0], width: value[1] - value[0], height: band[1] - band[0] }
        : { x: band[0], y: value[0], width: band[1] - band[0], height: value[1] - value[0] };
    const { drawnPath: _drawn, ...plain } = like;
    return { ...plain, values: { ...like.values, ...values } };
}

const overlaps = (a: readonly [number, number], b: readonly [number, number]): boolean =>
    Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.5;

/** Pairs of bars (by index) that share their band, one above the other. */
function stackedPairs(bars: readonly MorphItem[]): Set<string> {
    const extents = bars.map(extentsOf);
    const pairs = new Set<string>();
    extents.forEach((a, i) => extents.forEach((b, j) => {
        if (j > i && overlaps(a.band, b.band) && !overlaps(a.value, b.value)) pairs.add(`${i}|${j}`);
    }));
    return pairs;
}

/**
 * Between bars side by side and the same bars stacked, a bar moves one axis at a time, so none
 * sweeps through another. Bars that come to share a band rise to their places first, then slide
 * together; bars that stop sharing one slide apart first, then drop to their places. Between
 * columns and rows, the bars `turn`: the chart squashes onto its baseline, travels to the new one,
 * and grows along the new axis. Undefined when no bars join or leave a stack, or when some do each.
 */
function planAxisStages(fromBars: readonly MorphItem[], toBars: readonly MorphItem[]): 'band-first' | 'value-first' | 'turn' | undefined {
    const direction = (item: MorphItem) => (item.valueChannel === 'x' ? 'x' : 'y');
    const directions = new Set([...fromBars, ...toBars].map(direction));
    const uniform = (bars: readonly MorphItem[]) => bars.every((bar) => direction(bar) === direction(bars[0]!));
    if (directions.size > 1) return uniform(fromBars) && uniform(toBars) ? 'turn' : undefined;
    const before = stackedPairs(fromBars);
    const after = stackedPairs(toBars);
    const joining = [...after].some((pair) => !before.has(pair));
    const leaving = [...before].some((pair) => !after.has(pair));
    if (joining === leaving) return undefined;
    return joining ? 'value-first' : 'band-first';
}

const centreOf = (item: MorphItem): string => centreOfItem(item).map(Math.round).join('|');

/**
 * A bend for each ring the polar side draws (a pie per panel has one per panel), planned with the
 * cartesian items paired to that ring's wedges, keyed by the polar items it moves.
 */
function planBends(pairs: readonly Pair[], polarSide: 'from' | 'to'): Map<MorphItem, Bend> | undefined {
    const cartesianSide = polarSide === 'from' ? 'to' : 'from';
    const rings = new Map<string, { polar: MorphItem[]; partners: { cartesian: MorphItem; polar: MorphItem }[] }>();
    for (const pair of pairs) {
        const polar = pair[polarSide];
        if (!polar) continue;
        const ring = rings.get(centreOf(polar)) ?? { polar: [], partners: [] };
        ring.polar.push(polar);
        const partner = pair[cartesianSide];
        if (partner) ring.partners.push({ cartesian: partner, polar });
        rings.set(centreOf(polar), ring);
    }
    const bends = new Map<MorphItem, Bend>();
    for (const { polar, partners } of rings.values()) {
        const bend = planBend(partners, polar);
        if (bend) for (const item of polar) bends.set(item, bend);
    }
    return bends.size > 0 ? bends : undefined;
}

/** How thick a chart squashed onto its baseline is drawn, so its bars stay in sight while they travel. */
const FLAT = 2;

/**
 * A chart's bars squashed onto the baseline they share (the value-span end most bars meet at; on a
 * tie, the bottom of a column or the left of a row), scaled about it until the farthest end is
 * `FLAT` away, so each frame on the way down is the same chart on a shrinking scale; with the
 * baseline, the scale and the direction the bars' value runs in, which the value axis shares.
 */
function squash(bars: readonly MorphItem[]): { items: Map<MorphItem, MorphItem>; base: number; scale: number; direction: 'x' | 'y' } {
    const counts = new Map<number, number>();
    for (const bar of bars) for (const end of extentsOf(bar).value) counts.set(Math.round(end), (counts.get(Math.round(end)) ?? 0) + 1);
    const across = bars[0]?.valueChannel === 'x';
    const base = [...counts.entries()].sort(([a, ca], [b, cb]) => cb - ca || (across ? a - b : b - a))[0]?.[0] ?? 0;
    const reach = Math.max(FLAT, ...bars.flatMap((bar) => extentsOf(bar).value.map((end) => Math.abs(end - base))));
    const scale = FLAT / reach;
    const items = new Map(bars.map((bar) => {
        const { band, value } = extentsOf(bar);
        const squashed = value.map((end) => base + (end - base) * scale) as [number, number];
        return [bar, barAt(bar, { band, value: [Math.min(...squashed), Math.max(...squashed)] })];
    }));
    return { items, base, scale, direction: across ? 'x' : 'y' };
}

/**
 * Once more items than this share one item's key, every item several items share dissolves out of
 * it or gathers into it, rather than morphing one by one; a shape drawn from a path always does.
 */
const FAN_MIN = 8;
/** The share of a fan's many items that must lie inside the one for them to appear where they end. */
const IN_PLACE = 0.8;
/** The share of the change a dissolve or a gathering takes; the rest is the travel. */
const FAN_STAGE = 0.45;
/** The size a dissolved item is drawn at while it travels. */
const FAN_DOT = 6;

const centroidOf = (points: readonly Point[]): Point => [
    points.reduce((sum, [x]) => sum + x, 0) / points.length,
    points.reduce((sum, [, y]) => sum + y, 0) / points.length,
];

function inside(points: readonly Point[], [x, y]: Point): boolean {
    let within = false;
    for (let index = 0, last = points.length - 1; index < points.length; last = index, index += 1) {
        const [xi, yi] = points[index]!;
        const [xj, yj] = points[last]!;
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
    }
    return within;
}

/** Points spread through an outline, in a fixed order: each many-side item takes one when its own centre lies outside. */
function spreadWithin(points: readonly Point[]): () => Point {
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const [left, top, right, bottom] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const halton = (index: number, base: number): number => {
        let result = 0;
        for (let fraction = 1 / base, at = index; at > 0; at = Math.floor(at / base), fraction /= base) result += fraction * (at % base);
        return result;
    };
    let index = 0;
    return () => {
        for (let tries = 0; tries < 200; tries += 1) {
            index += 1;
            const point: Point = [mix(left, right, halton(index, 2)), mix(top, bottom, halton(index, 3))];
            if (inside(points, point)) return point;
        }
        return centroidOf(points);
    };
}

/** An outline scaled about its centre to at most `size` across and moved to `at`, then scaled by `k`. */
function dotAt(outline: readonly Point[], at: Point, size: number, k: number): Point[] {
    const [cx, cy] = centroidOf(outline);
    const reach = Math.max(1, ...outline.map(([x, y]) => Math.max(Math.abs(x - cx), Math.abs(y - cy))) ) * 2;
    const scale = (Math.min(size, reach) / reach) * k;
    return outline.map(([x, y]) => [at[0] + (x - cx) * scale, at[1] + (y - cy) * scale]);
}

/**
 * The items many items share a key with: the one dissolves where it stands while the many appear
 * inside it as dots, which then travel and take their own shape; gathering runs the other way.
 */
/** The other map's ground region an item's region has, taken once. */
function groundMatcher(ground: readonly MorphItem[] | undefined): { take(item: MorphItem): MorphItem | undefined; taken: MorphItem[] } {
    const byRegion = new Map((ground ?? []).filter((item) => item.region).map((item) => [item.region!, item]));
    const taken: MorphItem[] = [];
    return {
        take(item) {
            const match = item.region ? byRegion.get(item.region) : undefined;
            if (!match) return undefined;
            byRegion.delete(item.region!);
            taken.push(match);
            return match;
        },
        taken,
    };
}

/** A region both maps draw, held in place while its look turns from one map's to the other's over `k`. */
function recolour(from: MorphItem, to: MorphItem, k: (t: number) => number): MorphShape {
    const a = outlineOf(from);
    const b = outlineOf(to);
    const fillOf = (item: MorphItem) => item.values.fill ?? item.values.stroke;
    const opacityOf = (item: MorphItem) => num(item.values.opacity, 1) * num(item.values.fillOpacity, 1);
    const width = Math.max(num(from.values.strokeWidth, from.values.stroke ? 1 : 0), num(to.values.strokeWidth, to.values.stroke ? 1 : 0));
    return {
        points: (t) => a.map((point, index) => mixPoint(point, b[index]!, k(t))),
        fill: (t) => mixColour(fillOf(from), fillOf(to), k(t)),
        opacity: (t) => mix(opacityOf(from), opacityOf(to), k(t)),
        ...(width > 0 && (from.values.stroke || to.values.stroke)
            ? { stroke: { colour: (t: number) => mixColour(from.values.stroke ?? to.values.stroke, to.values.stroke ?? from.values.stroke, k(t)), width } }
            : {}),
    };
}

function planFans(
    pairs: readonly Pair[],
    ease: (t: number) => number,
    grounds: { from: ReturnType<typeof groundMatcher>; to: ReturnType<typeof groundMatcher> } = { from: groundMatcher(undefined), to: groundMatcher(undefined) },
): { one: MorphShape[]; many: Map<Pair, MorphShape> } {
    const count = (side: 'from' | 'to') => {
        const counts = new Map<MorphItem, Pair[]>();
        for (const pair of pairs) if (pair.from && pair.to) counts.set(pair[side]!, [...(counts.get(pair[side]!) ?? []), pair]);
        return counts;
    };
    const all = [
        ...[...count('from')].map(([one, group]) => ({ one, group, splitting: true })),
        ...[...count('to')].map(([one, group]) => ({ one, group, splitting: false })),
    ].filter(({ group }) => group.length > 1);
    const large = all.some(({ group }) => group.length > FAN_MIN);
    const fans = all.filter(({ one }) => large || Boolean(one.outline?.length));
    const fillOf = (item: MorphItem) => item.values.fill ?? item.values.stroke;
    const opacityOf = (item: MorphItem) => num(item.values.opacity, 1) * num(item.values.fillOpacity, 1);
    const one: MorphShape[] = [];
    const many = new Map<Pair, MorphShape>();
    for (const fan of fans) {
        const shape = outlineOf(fan.one);
        const next = spreadWithin(shape);
        // Splitting runs forward; gathering is the same change seen backwards.
        const clock = (t: number) => (fan.splitting ? t : 1 - t);
        const held = (fan.splitting ? grounds.to : grounds.from).take(fan.one);
        one.push(held
            ? (fan.splitting
                ? recolour(fan.one, held, (t) => ease(clamp(t / FAN_STAGE)))
                : recolour(held, fan.one, (t) => ease(clamp((t - (1 - FAN_STAGE)) / FAN_STAGE))))
            : {
                points: () => shape,
                fill: () => fillOf(fan.one),
                opacity: (t) => opacityOf(fan.one) * (1 - ease(clamp(clock(t) / FAN_STAGE))),
            });
        const items = fan.group.map((pair) => (fan.splitting ? pair.to! : pair.from!));
        const centres = items.map((item) => centroidOf(outlineOf(item)));
        const rings = fan.one.rings?.length ? fan.one.rings : [shape];
        const within = (point: Point) => rings.some((ring) => inside(ring, point));
        // When the many end inside the one, every one of them appears where it ends; otherwise each takes a place spread through it.
        const inPlace = centres.filter(within).length >= IN_PLACE * centres.length;
        for (const [index, pair] of fan.group.entries()) {
            if (many.has(pair)) continue;
            const item = items[index]!;
            const own = outlineOf(item);
            const centre = centres[index]!;
            const at = inPlace ? centre : next();
            const dot = dotAt(own, at, FAN_DOT, 1);
            many.set(pair, {
                points: (t) => {
                    const k = clock(t);
                    if (k <= FAN_STAGE) return dotAt(own, at, FAN_DOT, 0.2 + 0.8 * ease(k / FAN_STAGE));
                    const travel = ease((k - FAN_STAGE) / (1 - FAN_STAGE));
                    return dot.map((point, index) => mixPoint(point, own[index]!, travel));
                },
                fill: () => fillOf(item),
                opacity: (t) => opacityOf(item) * clamp(clock(t) / (FAN_STAGE * 0.6)),
            });
        }
    }
    return { one, many };
}

/** Several items and the one they merge into, or the one that splits into them. */
interface Gathering {
    readonly one: MorphItem;
    readonly many: readonly Pair[];
    readonly merging: boolean;
}

/** Each item several matched pairs share, with those pairs, except the ones a fan draws. */
function gatheringsOf(pairs: readonly Pair[], fanned: ReadonlyMap<Pair, unknown>): Gathering[] {
    const bySide = (side: 'from' | 'to'): Map<MorphItem, Pair[]> => {
        const groups = new Map<MorphItem, Pair[]>();
        for (const pair of pairs) {
            if (!pair.from || !pair.to || fanned.has(pair)) continue;
            groups.set(pair[side]!, [...(groups.get(pair[side]!) ?? []), pair]);
        }
        return groups;
    };
    return [
        ...[...bySide('to')].map(([one, many]) => ({ one, many, merging: true })),
        ...[...bySide('from')].map(([one, many]) => ({ one, many, merging: false })),
    ].filter(({ many }) => many.length > 1);
}

/** How near the parts' values must sum to the whole's for them to be its shares, as a share of the whole. */
const SUM_TOLERANCE = 0.005;

/**
 * Where each of `many` lies within the bar `one` when they are its shares: a stretch of its value,
 * from the end where its walk starts outward, in the order the items stand from that end and as
 * long as their values. None unless every item states its value, each has the one's sign and they
 * sum to the one's, so a share never shows a value the data does not hold: a mean or a maximum is
 * no sum of its parts.
 */
function sharesOf(one: MorphItem, many: readonly MorphItem[]): (readonly [number, number])[] | undefined {
    const at = one.type === 'rect' ? place(one) : undefined;
    const total = one.value;
    if (!at || total === undefined || total === 0) return undefined;
    const values = many.map((item) => item.value);
    if (values.some((value) => value === undefined || Math.sign(value) !== Math.sign(total))) return undefined;
    const sum = values.reduce<number>((acc, value) => acc + value!, 0);
    if (Math.abs(sum - total) > SUM_TOLERANCE * Math.abs(total)) return undefined;
    const base = at(0.5, 0);
    const end = at(0.5, 1);
    const length = Math.hypot(end[0] - base[0], end[1] - base[1]) || 1;
    const direction: Point = [(end[0] - base[0]) / length, (end[1] - base[1]) / length];
    const nearest = (item: MorphItem): number =>
        Math.min(...outlineOf(item).map(([x, y]) => (x - base[0]) * direction[0] + (y - base[1]) * direction[1]));
    const order = many.map((item, index) => ({ index, from: nearest(item) }))
        .sort((a, b) => (Math.abs(a.from - b.from) > 0.5 ? a.from - b.from : a.index - b.index));
    const shares: (readonly [number, number])[] = [];
    let reached = 0;
    for (const { index } of order) {
        const share = values[index]! / sum;
        shares[index] = [reached, reached + share];
        reached += share;
    }
    return shares;
}

/** One paired or lone item's outline and look at progress `t`. */
interface MorphShape {
    readonly points: (t: number) => Point[];
    readonly fill: (t: number) => unknown;
    readonly opacity: (t: number) => number;
    /** A map region's border, which it keeps while it holds its place. */
    readonly stroke?: { readonly colour: (t: number) => unknown; readonly width: number };
}

/**
 * Each item's outline over a change of chart. Items in one coordinate system move point by point
 * between outlines matched by role. Between a cartesian and a polar chart the change runs in two
 * stages, each as long as the duration: the cartesian items gather into the unrolled strip of the polar
 * chart, then the strip bends into it; going back, the stages run the other way. Between two
 * polar charts the outlines are matched by angle and radius, not by role, and move in angle and
 * radius about a centre that moves from one chart's to the other's. `ease` shapes each stage.
 */
export function planMorph(
    from: MorphScene,
    to: MorphScene,
    ease: (t: number) => number = (t) => t,
): { shapes: MorphShape[]; drawn: ReadonlySet<unknown>; stages: number; windows: ChangeWindows; axes?: AxisMotion } | undefined {
    if (from.items.length > MAX_MORPHED_ITEMS || to.items.length > MAX_MORPHED_ITEMS) return undefined;
    const pairs = pairItems(from, to);
    if (!pairs) return undefined;
    const isPolar = (item: MorphItem): boolean => polarPlace(item) !== undefined;
    const fromItems = pairs.flatMap((pair) => (pair.from ? [pair.from] : []));
    const toItems = pairs.flatMap((pair) => (pair.to ? [pair.to] : []));
    const fromPolar = fromItems.every(isPolar);
    const toPolar = toItems.every(isPolar);
    const fromCartesian = !fromItems.some(isPolar);
    const toCartesian = !toItems.some(isPolar);
    const backwards = fromPolar && toCartesian;
    const bends = fromCartesian && toPolar ? planBends(pairs, 'to') : backwards ? planBends(pairs, 'from') : undefined;
    const matched = pairs.filter((pair): pair is Required<Pair> => Boolean(pair.from && pair.to));
    const grounds = { from: groundMatcher(from.ground), to: groundMatcher(to.ground) };
    const fans = planFans(pairs, ease, grounds);
    const gatherings = gatheringsOf(pairs, fans.many);
    const gathered = new Set(gatherings.flatMap(({ many }) => many));
    // Items that merge or split change how the data is summed, not how bars stack, so they plan no stack's stages.
    const kept = matched.filter((pair) => !gathered.has(pair));
    const axisStages = !bends && kept.length > 0 && matched.every((pair) => pair.from.type === 'rect' && pair.to.type === 'rect')
        ? planAxisStages(kept.map((pair) => pair.from), kept.map((pair) => pair.to))
        : undefined;
    // Parts that are shares of their whole stack into their stretches of it, then fuse; splitting runs the other way.
    const fusing = new Map<Pair, { share: Point[]; merging: boolean }>();
    for (const { one, many, merging } of gatherings) {
        const shares = sharesOf(one, many.map((pair) => (merging ? pair.from! : pair.to!)));
        if (!shares) continue;
        const at = place(one)!;
        many.forEach((pair, index) => {
            const [a, b] = shares[index]!;
            fusing.set(pair, { share: walk((u, v) => at(u, mix(a, b, v))), merging });
        });
    }
    const stacks = [...fusing].some(([pair, { share, merging }]) => outlineOf((merging ? pair.from : pair.to)!)
        .some((point, index) => Math.hypot(point[0] - share[index]![0], point[1] - share[index]![1]) > 0.5));
    const fromSquashed = squash(matched.map((pair) => pair.from));
    const toSquashed = squash(matched.map((pair) => pair.to));
    const bothPolar = fromPolar && toPolar && fromItems.length > 0 && toItems.length > 0;
    const fillOf = (item: MorphItem | undefined) => item?.values.fill ?? item?.values.stroke;
    const opacityOf = (item: MorphItem | undefined) => num(item?.values.opacity, 1) * num(item?.values.fillOpacity, 1);
    const staged = bends || axisStages || fans.many.size > 0;
    const stages = bends ? 2 : axisStages === 'turn' ? 3 : staged || stacks ? 2 : 1;
    const fusings = [...fusing.values()];
    // What has no counterpart leaves while parts fuse into one, and arrives while one divides into parts.
    const windows: ChangeWindows = !staged && stacks && fusings.every(({ merging }) => merging)
        ? { leave: [1 / 2, 1], move: [0, 1], arrive: [1 / 2, 1] }
        : !staged && stacks && fusings.every(({ merging }) => !merging)
            ? { leave: [0, 1 / 2], move: [0, 1], arrive: [0, 1 / 2] }
            : stageWindows(stages);
    const fused = (pair: Pair, { share, merging }: { share: Point[]; merging: boolean }): MorphShape => {
        const own = (merging ? pair.from : pair.to)!;
        const one = (merging ? pair.to : pair.from)!;
        const outline = outlineOf(own);
        // On the merge's own clock: stack into the share, then fuse; a split runs the clock backwards.
        const clock = (t: number): number => (merging ? t : 1 - t);
        const fusion = (m: number): number => (!stacks ? ease(m) : m <= 0.5 ? 0 : ease(stageAt(m, 2).local));
        return {
            points: (t) => {
                const m = clock(t);
                if (!stacks || m >= 0.5) return share;
                return outline.map((point, index) => mixPoint(point, share[index]!, ease(stageAt(m, 2).local)));
            },
            fill: (t) => mixColour(fillOf(own), fillOf(one), fusion(clock(t))),
            opacity: (t) => mix(opacityOf(own), opacityOf(one), fusion(clock(t))),
        };
    };
    const shapes = pairs.map((pair): MorphShape => {
        const fanned = fans.many.get(pair);
        if (fanned) return fanned;
        const fusion = fusing.get(pair);
        if (fusion) return fused(pair, fusion);
        // A region drawn for a row on one map and as ground on the other stays where it is.
        const ground = !pair.to && pair.from ? grounds.to.take(pair.from) : !pair.from && pair.to ? grounds.from.take(pair.to) : undefined;
        if (ground) return pair.from ? recolour(pair.from, ground, ease) : recolour(ground, pair.to!, ease);
        const start = pair.from ? outlineOf(pair.from) : undefined;
        const end = pair.to ? outlineOf(pair.to) : undefined;
        let points: (t: number) => Point[];
        const polarItem = backwards ? pair.from : pair.to;
        const bend = polarItem && bends?.get(polarItem);
        if (bend && pair.from && pair.to) {
            const cartesian = backwards ? end! : start!;
            const wedge = walk(bend.place(polarItem));
            const strip = wedge.map((point) => bend.at(point, 0));
            // Forward: gather into the strip over the first half, bend over the second.
            const forward = (t: number): Point[] => {
                const { index: stage, local } = stageAt(t, 2);
                return stage === 0
                    ? cartesian.map((point, index) => mixPoint(point, strip[index]!, ease(local)))
                    : wedge.map((point) => bend.at(point, ease(local)));
            };
            points = backwards ? (t) => forward(1 - t) : forward;
        } else if (axisStages === 'turn' && pair.from && pair.to) {
            const low = walk(place(fromSquashed.items.get(pair.from)!)!);
            const high = walk(place(toSquashed.items.get(pair.to)!)!);
            const between = (a: Point[], b: Point[], t: number) => a.map((point, index) => mixPoint(point, b[index]!, ease(t)));
            points = (t) => {
                const { index: stage, local } = stageAt(t, 3);
                return stage === 0 ? between(start!, low, local) : stage === 1 ? between(low, high, local) : between(high, end!, local);
            };
        } else if (axisStages && pair.from && pair.to) {
            const a = extentsOf(pair.from);
            const b = extentsOf(pair.to);
            const middle = walk(place(barAt(pair.from, axisStages === 'band-first'
                ? { band: b.band, value: a.value }
                : { band: a.band, value: b.value }))!);
            points = (t) => {
                const { index: stage, local } = stageAt(t, 2);
                return stage === 0
                    ? start!.map((point, index) => mixPoint(point, middle[index]!, ease(local)))
                    : middle.map((point, index) => mixPoint(point, end![index]!, ease(local)));
            };
        } else if (bothPolar && pair.from && pair.to) {
            // Between two polar charts a wedge moves in angle and radius about a centre that moves too.
            const a = walk(polarGeometry(pair.from)!);
            const b = walk(polarGeometry(pair.to)!);
            const [ax, ay] = centreOfItem(pair.from);
            const [bx, by] = centreOfItem(pair.to);
            points = (t) => {
                const k = ease(t);
                return a.map(([angle, radius], index) =>
                    onScreen(mix(ax, bx, k), mix(ay, by, k), [mix(angle, b[index]![0], k), mix(radius, b[index]![1], k)]));
            };
        } else if (start && end) {
            points = (t) => start.map((point, index) => mixPoint(point, end[index]!, ease(t)));
        } else {
            const lone = (start ?? end)!;
            points = () => lone;
        }
        const both = Boolean(pair.from && pair.to);
        return {
            points,
            fill: (t) => (both ? mixColour(fillOf(pair.from), fillOf(pair.to), ease(t)) : fillOf(pair.from ?? pair.to)),
            // A lone item leaves while the change leaves and arrives while it arrives, as the frame's parts do.
            opacity: (t) => {
                if (!both) return pair.from ? opacityOf(pair.from) * (1 - ease(through(windows.leave, t))) : opacityOf(pair.to) * ease(through(windows.arrive, t));
                // Parts that are no shares of their whole grow into it whole, the copies fading as they move.
                const moved = ease(through(windows.move, t));
                const share = pair.copy === 'merge' ? 1 - moved : pair.copy === 'split' ? moved : 1;
                return mix(opacityOf(pair.from), opacityOf(pair.to), ease(t)) * share;
            },
        };
    });
    const drawn = new Set([
        ...pairs.flatMap((pair) => [pair.from?.source, pair.to?.source, pair.from?.covers, pair.to?.covers]),
        ...grounds.from.taken.map((item) => item.source),
        ...grounds.to.taken.map((item) => item.source),
    ].filter((item) => item !== undefined));
    return { shapes: [...fans.one, ...shapes], drawn, stages, windows, axes: axisMotion() };

    /** How the axes move with the marks, for the changes whose marks move on one scale per axis. */
    function axisMotion(): AxisMotion | undefined {
        if (bends || fans.many.size > 0 || stacks) return undefined;
        if (axisStages === 'turn') {
            const stageOf = (t: number) => stageAt(t, 3);
            return {
                weight: (t) => ease(t),
                squash: {
                    from: {
                        direction: fromSquashed.direction,
                        base: fromSquashed.base,
                        scale: (t) => {
                            const { index, local } = stageOf(t);
                            return index === 0 ? mix(1, fromSquashed.scale, ease(local)) : fromSquashed.scale;
                        },
                    },
                    to: {
                        direction: toSquashed.direction,
                        base: toSquashed.base,
                        scale: (t) => {
                            const { index, local } = stageOf(t);
                            return index === 2 ? mix(toSquashed.scale, 1, ease(local)) : toSquashed.scale;
                        },
                    },
                },
            };
        }
        if (axisStages) {
            const valueDirection = kept[0]!.from.valueChannel === 'x' ? 'x' : 'y';
            const valueFirst = axisStages === 'value-first';
            return {
                weight: (t, direction) => {
                    const { index, local } = stageAt(t, 2);
                    const first = (direction === valueDirection) === valueFirst;
                    return first ? (index === 0 ? ease(local) : 1) : (index === 0 ? 0 : ease(local));
                },
            };
        }
        return stages === 1 ? { weight: (t) => ease(t) } : undefined;
    }
}

/**
 * When a change of `stages` leaves, moves and arrives. In one stage, what has no counterpart leaves
 * over its first quarter and arrives over its last. In two, it leaves in the first and arrives in the
 * second, while what both charts draw moves through both. In three (bars that turn: they squash,
 * travel, and grow), it leaves while the bars squash, moves while they travel, and arrives while they grow.
 */
function stageWindows(stages: number): ChangeWindows {
    if (stages === 3) return { leave: [0, 1 / 3], move: [1 / 3, 2 / 3], arrive: [2 / 3, 1] };
    if (stages === 2) return { leave: [0, 1 / 2], move: [0, 1], arrive: [1 / 2, 1] };
    return ONE_STAGE;
}

/** An SVG layer that draws `from` turning into `to`; `render(t)` draws the frame at t in [0, 1]. */
export function buildMorph(
    from: MorphScene,
    to: MorphScene,
    ease?: (t: number) => number,
): { element: SVGSVGElement; render(t: number): void; drawn: ReadonlySet<unknown>; stages: number; windows: ChangeWindows; axes?: AxisMotion } | undefined {
    const plan = planMorph(from, to, ease);
    if (!plan) return undefined;
    const element = document.createElementNS(SVG_NS, 'svg');
    Object.assign(element.style, {
        position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none',
    });
    const drawers = plan.shapes.map((shape) => {
        const path = document.createElementNS(SVG_NS, 'path');
        element.append(path);
        return (t: number): void => {
            path.setAttribute('d', `M${shape.points(t).map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join('L')}Z`);
            const fill = shape.fill(t);
            path.setAttribute('fill', typeof fill === 'string' ? fill : 'currentColor');
            const stroke = shape.stroke?.colour(t);
            if (typeof stroke === 'string') {
                path.setAttribute('stroke', stroke);
                path.setAttribute('stroke-width', String(shape.stroke!.width));
            }
            path.setAttribute('opacity', String(shape.opacity(t)));
        };
    });
    const render = (t: number): void => { for (const draw of drawers) draw(t); };
    render(0);
    return { element, render, drawn: plan.drawn, stages: plan.stages, windows: plan.windows, axes: plan.axes };
}


/** Whether a text pair turns or resizes; it is drawn by both copies, trading places over the whole move. */
const turns = (a: FramePart, b: FramePart): boolean =>
    Boolean(a.text && b.text && (a.text.angle !== b.text.angle || a.text.fontSize !== b.text.fontSize));

/** Whether a text pair is set in another typeface; its copies trade places over the middle third. */
const retypes = (a: FramePart, b: FramePart): boolean =>
    Boolean(a.text && b.text && (
        (a.text.font ?? '') !== (b.text.font ?? '')
        || String(a.text.fontWeight ?? '') !== String(b.text.fontWeight ?? '')
        || (a.text.fontStyle ?? '') !== (b.text.fontStyle ?? '')
    ));

/** How far over the middle third of a move `t` has come. */
const middleThird = (t: number): number => clamp((t - 1 / 3) * 3);

/** A text's angle and size part-way between two, its angle turned the shorter way. */
function textBetween(a: FrameText, b: FrameText, t: number): Pick<FrameText, 'angle' | 'fontSize' | 'content'> {
    const turn = ((((b.angle - a.angle) % 360) + 540) % 360) - 180;
    return {
        angle: a.angle + turn * t,
        fontSize: a.fontSize + (b.fontSize - a.fontSize) * t,
        // Text that says the same but for its numbers counts from one to the other.
        ...(a.content !== undefined && b.content !== undefined ? { content: mixNumbersInText(a.content, b.content, t) ?? (t < 0.5 ? a.content : b.content) } : {}),
    };
}

/**
 * Where `origin`'s copy of a text pair stands at `t`: its box centred on the pair's centres mixed,
 * turned and sized about that centre. Each copy keeps where its anchor sits in its own box, so two
 * copies aligned differently draw over each other.
 */
function textPose(a: FramePart, b: FramePart, t: number, origin: FramePart): FrameText {
    const own = origin.text!;
    const between = textBetween(a.text!, b.text!, t);
    const pivot: Point = [mix(a.x + a.width / 2, b.x + b.width / 2, t), mix(a.y + a.height / 2, b.y + b.height / 2, t)];
    const ox = own.x - (origin.x + origin.width / 2);
    const oy = own.y - (origin.y + origin.height / 2);
    const turn = ((between.angle - own.angle) * Math.PI) / 180;
    const scale = own.fontSize > 0 ? between.fontSize / own.fontSize : 1;
    return {
        ...between,
        x: pivot[0] + scale * (ox * Math.cos(turn) - oy * Math.sin(turn)),
        y: pivot[1] + scale * (ox * Math.sin(turn) + oy * Math.cos(turn)),
    };
}

/** A colour two parts both paint, mixed at `t`; none when either is not a plain colour. */
function colourBetween(from: string | undefined, to: string | undefined, t: number): string | undefined {
    return parseColour(from) && parseColour(to) ? mixColour(from, to, t) : undefined;
}

/**
 * Each part's pose at `t`, on both sides. A part with a counterpart moves from where the last
 * chart drew it to where the next one draws it over the marks' move, drawn by the last chart
 * until halfway through it and by the next after. A part showing an item in `morphDraws` is left
 * to the mark morph. One without a counterpart leaves while the marks leave and arrives while
 * they arrive, in the `windows` the mark morph plays its stages in; when no marks morph, the
 * marks are such parts too, and everything cross-fades over the whole duration so the plot never
 * stands empty. `ease` shapes each window.
 */
export function planFrames(
    from: readonly FramePart[],
    to: readonly FramePart[],
    morphDraws?: ReadonlySet<unknown>,
    windows: ChangeWindows = morphDraws !== undefined ? ONE_STAGE : CROSS_FADE,
    ease: (t: number) => number = (t) => t,
    axes?: AxisMotion,
): (t: number) => { from: FramePose[]; to: FramePose[] } {
    const plain = planPartPoses(from, to, morphDraws, windows, ease);
    if (!axes) return plain;
    return onAxisScales(from, to, plain, axes, morphDraws, ease, windows);
}

function planPartPoses(
    from: readonly FramePart[],
    to: readonly FramePart[],
    morphDraws: ReadonlySet<unknown> | undefined,
    windows: ChangeWindows,
    ease: (t: number) => number,
): (t: number) => { from: FramePose[]; to: FramePose[] } {
    const drawn = (part: FramePart): boolean => part.item === undefined || !morphDraws?.has(part.item);
    const waiting = new Map<string, number[]>();
    from.forEach((part, index) => {
        if (part.key === undefined || !drawn(part)) return;
        waiting.set(part.key, [...(waiting.get(part.key) ?? []), index]);
    });
    const fromMatch = new Map<number, number>();
    const toMatch = new Map<number, number>();
    to.forEach((part, index) => {
        if (part.key === undefined || !drawn(part)) return;
        const match = waiting.get(part.key)?.shift();
        if (match === undefined) return;
        fromMatch.set(match, index);
        toMatch.set(index, match);
    });
    const leave = (t: number): number => 1 - ease(through(windows.leave, t));
    const arrive = (t: number): number => ease(through(windows.arrive, t));
    const moved = (t: number): number => ease(through(windows.move, t));
    const still = (part: FramePart, opacity: number): FramePose => ({ dx: 0, dy: 0, width: part.width, height: part.height, opacity });
    // A matched pair shares one pose, from the last chart's part at 0 to the next one's at 1, its
    // colours mixed. A text pair also turns and resizes about its centre; its two copies trade
    // places over the move when it turns, and over the middle third when its typeface changes.
    const between = (a: FramePart, b: FramePart, t: number, origin: FramePart, opacity: number): FramePose => {
        const fill = colourBetween(a.fill, b.fill, t);
        const stroke = colourBetween(a.stroke, b.stroke, t);
        const share = turns(a, b) ? t : retypes(a, b) ? middleThird(t) : undefined;
        return {
            dx: a.x + (b.x - a.x) * t - origin.x,
            dy: a.y + (b.y - a.y) * t - origin.y,
            width: a.width + (b.width - a.width) * t,
            height: a.height + (b.height - a.height) * t,
            opacity: share === undefined ? opacity : origin === a ? 1 - share : share,
            ...(a.text && b.text ? { text: textPose(a, b, t, origin) } : {}),
            ...(fill ? { fill } : {}),
            ...(stroke ? { stroke } : {}),
        };
    };
    return (t) => {
        const m = moved(t);
        return {
            from: from.map((part, index) => {
                if (!drawn(part)) return still(part, 0);
                const match = fromMatch.get(index);
                if (match === undefined) return still(part, leave(t));
                return between(part, to[match]!, m, part, m < 0.5 ? 1 : 0);
            }),
            to: to.map((part, index) => {
                if (!drawn(part)) return still(part, 0);
                const match = toMatch.get(index);
                if (match === undefined) return still(part, arrive(t));
                return between(from[match]!, part, m, part, m < 0.5 ? 0 : 1);
            }),
        };
    };
}

type Side = 'from' | 'to';
const other = (side: Side): Side => (side === 'from' ? 'to' : 'from');
const isLabel = (part: FramePart): boolean => part.key?.startsWith('axis-label|') ?? false;
const isRule = (part: FramePart): boolean => (part.key?.startsWith('axis-tick|') || part.key?.startsWith('axis-grid|')) ?? false;
const isDomain = (part: FramePart): boolean => part.key?.startsWith('axis-domain|') ?? false;

/** Where a part stands along `direction` at rest: a text by its anchor, any other part by its centre. */
function restAlong(part: FramePart, direction: 'x' | 'y'): number {
    if (part.text) return part.text[direction];
    return direction === 'x' ? part.x + part.width / 2 : part.y + part.height / 2;
}

/** Where an axis draws each value, fitted to its ticks (else its labels); none unless they lie on one line. */
function axisMapping(parts: readonly FramePart[]): ((value: number) => number) | undefined {
    const fit = (chosen: readonly FramePart[]) => {
        const points = chosen.map((part) => [part.axis!.value!, restAlong(part, part.axis!.direction)] as const);
        if (new Set(points.map(([value]) => value)).size < 2) return undefined;
        const meanV = points.reduce((sum, [value]) => sum + value, 0) / points.length;
        const meanP = points.reduce((sum, [, at]) => sum + at, 0) / points.length;
        const spread = points.reduce((sum, [value]) => sum + (value - meanV) ** 2, 0);
        const slope = points.reduce((sum, [value, at]) => sum + (value - meanV) * (at - meanP), 0) / spread;
        const map = (value: number): number => meanP + (value - meanV) * slope;
        return points.every(([value, at]) => Math.abs(map(value) - at) <= 1) ? map : undefined;
    };
    const valued = parts.filter((part) => part.axis?.value !== undefined);
    return fit(valued.filter(isRule)) ?? fit(valued.filter(isLabel));
}

/**
 * Moves each axis on the scale the marks are drawn on at `t`. An axis both charts draw in one
 * direction stands, for each value, between where the two charts draw it, as far as the marks have
 * moved; a tick only one chart draws moves along with it, fading as the other's arrive, and is hidden
 * outside the plot. In a turn each chart's value axis squashes about its bars' baseline as they do,
 * drawn while its bars stand on it and hidden while they lie flat; its line squashes with it. A label fades as a neighbour comes
 * nearer than it stood, or than its own extent.
 */
function onAxisScales(
    from: readonly FramePart[],
    to: readonly FramePart[],
    plain: (t: number) => { from: FramePose[]; to: FramePose[] },
    axes: AxisMotion,
    morphDraws: ReadonlySet<unknown> | undefined,
    ease: (t: number) => number,
    windows: ChangeWindows,
): (t: number) => { from: FramePose[]; to: FramePose[] } {
    const sides = { from, to };
    const mappings = { from: new Map<string, (value: number) => number>(), to: new Map<string, (value: number) => number>() };
    for (const side of ['from', 'to'] as const) {
        const byAxis = new Map<string, FramePart[]>();
        for (const part of sides[side]) if (part.axis) byAxis.set(part.axis.key, [...(byAxis.get(part.axis.key) ?? []), part]);
        for (const [key, parts] of byAxis) {
            const map = axisMapping(parts);
            if (map) mappings[side].set(key, map);
        }
    }
    const directions = { from: new Map<string, 'x' | 'y'>(), to: new Map<string, 'x' | 'y'>() };
    for (const side of ['from', 'to'] as const) for (const part of sides[side]) if (part.axis) directions[side].set(part.axis.key, part.axis.direction);
    // An axis both charts draw in one direction, with each chart's place for every value.
    const shared = (part: FramePart, side: Side) => {
        const axis = part.axis!;
        const own = mappings[side].get(axis.key);
        const theirs = mappings[other(side)].get(axis.key);
        return own && theirs && directions[other(side)].get(axis.key) === axis.direction
            ? { from: side === 'from' ? own : theirs, to: side === 'to' ? own : theirs }
            : undefined;
    };
    const squashOf = (part: FramePart, side: Side) => {
        const squash = axes.squash?.[side];
        const map = part.axis && mappings[side].get(part.axis.key);
        return squash && map && part.axis!.value !== undefined && part.axis!.direction === squash.direction ? { squash, map } : undefined;
    };
    const rangeOf = (side: Side, key: string): [number, number] | undefined => {
        const domain = sides[side].find((part) => part.axis?.key === key && part.axis.domain)?.axis?.domain;
        const map = mappings[side].get(key);
        return domain && map ? [map(domain[0]), map(domain[1])] : undefined;
    };
    const drawn = (part: FramePart): boolean => part.item === undefined || !morphDraws?.has(part.item);
    // The pairs `planPartPoses` matches, found the same way.
    const partners = { from: new Map<number, number>(), to: new Map<number, number>() };
    const waiting = new Map<string, number[]>();
    from.forEach((part, index) => {
        if (part.key !== undefined && drawn(part)) waiting.set(part.key, [...(waiting.get(part.key) ?? []), index]);
    });
    to.forEach((part, index) => {
        if (part.key === undefined || !drawn(part)) return;
        const match = waiting.get(part.key)?.shift();
        if (match === undefined) return;
        partners.from.set(match, index);
        partners.to.set(index, match);
    });
    const moved = (t: number): number => ease(through(windows.move, t));
    const shift = (pose: FramePose, dx: number, dy: number): FramePose => ({
        ...pose,
        dx: pose.dx + dx,
        dy: pose.dy + dy,
        ...(pose.text ? { text: { ...pose.text, x: pose.text.x + dx, y: pose.text.y + dy } } : {}),
    });
    const along = (direction: 'x' | 'y', amount: number): [number, number] => (direction === 'x' ? [amount, 0] : [0, amount]);
    /** How far a squashed part has moved from its rest at `t`, along its own axis. */
    const squashed = (part: FramePart, side: Side, t: number): [number, number] => {
        const found = squashOf(part, side);
        if (!found) return [0, 0];
        const at = found.map(part.axis!.value!);
        return along(found.squash.direction, (at - found.squash.base) * (found.squash.scale(t) - 1));
    };
    /** Where an axis part's value stands along its own axis at `t`, for spacing its labels. */
    const placeAt = (part: FramePart, side: Side, t: number): number | undefined => {
        const axis = part.axis;
        if (axis?.value === undefined) return undefined;
        const both = shared(part, side);
        if (both) return mix(both.from(axis.value), both.to(axis.value), axes.weight(t, axis.direction));
        const found = squashOf(part, side);
        if (found) {
            const at = found.map(axis.value);
            return found.squash.base + (at - found.squash.base) * found.squash.scale(t);
        }
        return mappings[side].get(axis.key)?.(axis.value);
    };
    /** Whether an axis line runs along the scale its side's bars squash on. */
    const squashesLine = (part: FramePart, side: Side): boolean => isDomain(part) && part.axis?.direction === axes.squash?.[side].direction;
    /** Where an axis line stands at `t`, squashed about its bars' baseline when it runs along their value. */
    const lineAt = (part: FramePart, side: Side, t: number): { x: number; y: number; width: number; height: number } => {
        const box = { x: part.x, y: part.y, width: part.width, height: part.height };
        const squash = axes.squash?.[side];
        if (!squash || !squashesLine(part, side)) return box;
        const scale = squash.scale(t);
        const [start, size] = squash.direction === 'x' ? [part.x, part.width] : [part.y, part.height];
        const ends = [start, start + size].map((end) => squash.base + (end - squash.base) * scale);
        const [low, length] = [Math.min(...ends), Math.abs(ends[1]! - ends[0]!)];
        return squash.direction === 'x' ? { ...box, x: low, width: length } : { ...box, y: low, height: length };
    };
    const restGap = new Map<FramePart, number>();
    const labelsOf = (side: Side) => {
        const byAxis = new Map<string, FramePart[]>();
        for (const part of sides[side]) {
            if (isLabel(part) && part.axis?.value !== undefined && drawn(part)) byAxis.set(part.axis.key, [...(byAxis.get(part.axis.key) ?? []), part]);
        }
        return [...byAxis.values()];
    };
    const labelGroups = { from: labelsOf('from'), to: labelsOf('to') };
    for (const side of ['from', 'to'] as const) {
        for (const group of labelGroups[side]) {
            for (const part of group) {
                const at = placeAt(part, side, side === 'from' ? 0 : 1)!;
                const gaps = group.filter((otherPart) => otherPart !== part).map((otherPart) => Math.abs(placeAt(otherPart, side, side === 'from' ? 0 : 1)! - at));
                restGap.set(part, gaps.length > 0 ? Math.min(...gaps) : Infinity);
            }
        }
    }
    return (t) => {
        const base = plain(t);
        const m = moved(t);
        const poses = { from: [...base.from], to: [...base.to] };
        for (const side of ['from', 'to'] as const) {
            sides[side].forEach((part, index) => {
                const axis = part.axis;
                if (axes.squash && isDomain(part) && drawn(part)) {
                    const partner = partners[side].get(index);
                    const theirs = partner === undefined ? undefined : sides[other(side)][partner]!;
                    if (!squashesLine(part, side) && !(theirs && squashesLine(theirs, other(side)))) return;
                    const mine = lineAt(part, side, t);
                    const [a, b] = theirs ? (side === 'from' ? [mine, lineAt(theirs, 'to', t)] : [lineAt(theirs, 'from', t), mine]) : [mine, mine];
                    const pose = poses[side][index]!;
                    const shown = side === 'from' ? t < windows.leave[1] : t >= windows.arrive[0];
                    poses[side][index] = {
                        ...pose,
                        dx: mix(a.x, b.x, m) - part.x,
                        dy: mix(a.y, b.y, m) - part.y,
                        width: mix(a.width, b.width, m),
                        height: mix(a.height, b.height, m),
                        ...(theirs ? {} : { opacity: shown ? 1 : 0 }),
                    };
                    return;
                }
                if (axis?.value === undefined || !drawn(part)) return;
                let pose = poses[side][index]!;
                const both = shared(part, side);
                if (both) {
                    const target = mix(both.from(axis.value), both.to(axis.value), axes.weight(t, axis.direction));
                    const own = side === 'from' ? both.from(axis.value) : both.to(axis.value);
                    const now = pose.text && part.text ? pose.text[axis.direction] - part.text[axis.direction] : axis.direction === 'x' ? pose.dx : pose.dy;
                    pose = shift(pose, ...along(axis.direction, target - own - now));
                    if (!partners[side].has(index)) {
                        const w = axes.weight(t, axis.direction);
                        const range = [rangeOf('from', axis.key), rangeOf('to', axis.key)];
                        let inside = 1;
                        if (range[0] && range[1]) {
                            const ends = [mix(range[0][0], range[1][0], w), mix(range[0][1], range[1][1], w)];
                            const outside = Math.max(0, Math.min(...ends) - target, target - Math.max(...ends));
                            inside = clamp(1 - outside / 3);
                        }
                        pose = { ...pose, opacity: (side === 'from' ? 1 - w : w) * inside };
                    }
                } else if (axes.squash) {
                    const partner = partners[side].get(index);
                    const mine = squashed(part, side, t);
                    if (partner === undefined) {
                        pose = shift(pose, ...mine);
                        if (squashOf(part, side)) {
                            const shown = side === 'from' ? t < windows.leave[1] : t >= windows.arrive[0];
                            pose = { ...pose, opacity: shown ? 1 : 0 };
                        }
                    } else {
                        const theirs = squashed(sides[other(side)][partner]!, other(side), t);
                        const [fromMove, toMove] = side === 'from' ? [mine, theirs] : [theirs, mine];
                        pose = shift(pose, mix(fromMove[0], toMove[0], m), mix(fromMove[1], toMove[1], m));
                    }
                }
                poses[side][index] = pose;
            });
            for (const group of labelGroups[side]) {
                const places = group.map((part) => placeAt(part, side, t)!);
                const squash = axes.squash?.[side];
                const nearestBase = squash && squash.direction === group[0]!.axis!.direction
                    ? group.reduce((best, part, index) => (Math.abs(places[index]! - squash.base) < Math.abs(places[best]! - squash.base) ? index : best), 0)
                    : -1;
                group.forEach((part, index) => {
                    if (index === nearestBase) return;
                    const gaps = places.filter((_, at) => at !== index).map((place) => Math.abs(place - places[index]!));
                    if (gaps.length === 0) return;
                    const extent = part.axis!.direction === 'x' ? part.width : part.height;
                    const room = Math.min(extent, restGap.get(part) ?? Infinity);
                    if (!(room > 0)) return;
                    const at = sides[side].indexOf(part);
                    const pose = poses[side][at]!;
                    poses[side][at] = { ...pose, opacity: pose.opacity * clamp(Math.min(...gaps) / room + 1e-6) };
                });
            }
        }
        return poses;
    };
}

export interface ChartSwap {
    /** The element the outgoing chart renders into, and its renderer. */
    readonly from: { element: HTMLElement; source?: MorphSource };
    readonly to: { element: HTMLElement; source?: MorphSource };
    /** The element both sit in; the morph layer is drawn over it. */
    readonly stage: HTMLElement;
    readonly duration: number;
    /** How the swap moves over its duration; defaults to `ease-in-out`. */
    readonly easing?: TransitionEasing;
    /** Runs with each frame's progress, from 0 to 1. */
    readonly onFrame?: (t: number) => void;
}

/**
 * Moves from one mounted chart to the next, both already in place over each other. Both charts
 * stop drawing while a layer draws their parts: what the two share (an axis label, a gridline, a
 * title) moves from one place to the other, and the rest leaves or arrives. Marks that name the
 * same elements in both charts, by the identity both share, morph into each other. A chart that
 * cannot hand over its parts, or has too many, cross-fades. Resolves once the next chart shows alone.
 */
export async function transitionBetween({ from, to, stage, duration, easing, onFrame }: ChartSwap): Promise<void> {
    const show = (element: HTMLElement, opacity: number) => { element.style.opacity = String(opacity); };
    if (duration <= 0) {
        to.element.style.opacity = '';
        return;
    }
    const fromFrame = from.source?.frameScene?.();
    const toFrame = to.source?.frameScene?.();
    if (!fromFrame || !toFrame || fromFrame.parts.length > MAX_MORPHED_ITEMS || toFrame.parts.length > MAX_MORPHED_ITEMS) {
        await runMotion(duration, (t) => {
            onFrame?.(t);
            show(to.element, Math.min(1, t * 2));
            show(from.element, Math.min(1, 2 - t * 2));
        }, easingCurve(easing)).done;
        to.element.style.opacity = '';
        return;
    }
    const fromScene = from.source?.morphScene?.();
    const toScene = to.source?.morphScene?.();
    const ease = easingCurve(easing);
    const morph = fromScene && toScene ? buildMorph(fromScene, toScene, ease) : undefined;
    const poses = planFrames(fromFrame.parts, toFrame.parts, morph?.drawn, morph?.windows, ease, morph?.axes);
    const size = { width: Math.max(fromFrame.width, toFrame.width), height: Math.max(fromFrame.height, toFrame.height) };
    const fromLayer = fromFrame.draw(stage, size, true);
    const toLayer = toFrame.draw(stage, size, false);
    // The morph eases each of its stages itself, so it takes the clock's own progress.
    const drawFrame = (t: number): void => {
        const pose = poses(t);
        fromLayer.render(pose.from);
        toLayer.render(pose.to);
        morph?.render(t);
    };
    drawFrame(0);
    if (morph) stage.append(morph.element);
    from.source?.setDrawnHidden?.(true);
    try {
        await runMotion(duration * (morph?.stages ?? 1), (t) => {
            onFrame?.(ease(t));
            drawFrame(t);
        }, (t) => t).done;
        to.element.style.opacity = '';
    } finally {
        from.source?.setDrawnHidden?.(false);
        fromLayer.destroy();
        toLayer.destroy();
        morph?.element.remove();
    }
}

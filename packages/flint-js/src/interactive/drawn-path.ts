import type { Point } from './morph';

/** Straight pieces each curve or arc of a path is read as. */
const CURVE_STEPS = 12;

/** The path an engine drew, and where the path's origin lies in the coordinates of the item that carries it. */
export interface DrawnPath {
    readonly path: string;
    readonly x: number;
    readonly y: number;
}

const TOKEN = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?)/gi;
const ARGUMENTS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };

const cubic = (a: Point, b: Point, c: Point, d: Point, t: number): Point => {
    const s = 1 - t;
    return [
        s * s * s * a[0] + 3 * s * s * t * b[0] + 3 * s * t * t * c[0] + t * t * t * d[0],
        s * s * s * a[1] + 3 * s * s * t * b[1] + 3 * s * t * t * c[1] + t * t * t * d[1],
    ];
};

const quadratic = (a: Point, b: Point, c: Point, t: number): Point => {
    const s = 1 - t;
    return [s * s * a[0] + 2 * s * t * b[0] + t * t * c[0], s * s * a[1] + 2 * s * t * b[1] + t * t * c[1]];
};

/** The points along an SVG elliptical arc from `from` to `to`, `to` last, by the centre the spec's endpoint form implies. */
function arcPoints(from: Point, [rx, ry, rotation, large, sweep]: readonly number[], to: Point): Point[] {
    let a = Math.abs(rx!);
    let b = Math.abs(ry!);
    if (a === 0 || b === 0 || (from[0] === to[0] && from[1] === to[1])) return [to];
    const phi = (rotation! * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (from[0] - to[0]) / 2;
    const dy = (from[1] - to[1]) / 2;
    const x1 = cos * dx + sin * dy;
    const y1 = -sin * dx + cos * dy;
    const grow = (x1 * x1) / (a * a) + (y1 * y1) / (b * b);
    if (grow > 1) {
        a *= Math.sqrt(grow);
        b *= Math.sqrt(grow);
    }
    const numerator = a * a * b * b - a * a * y1 * y1 - b * b * x1 * x1;
    const factor = (large !== sweep ? 1 : -1) * Math.sqrt(Math.max(0, numerator / (a * a * y1 * y1 + b * b * x1 * x1)));
    const cx1 = (factor * a * y1) / b;
    const cy1 = (-factor * b * x1) / a;
    const cx = cos * cx1 - sin * cy1 + (from[0] + to[0]) / 2;
    const cy = sin * cx1 + cos * cy1 + (from[1] + to[1]) / 2;
    const angle = (ux: number, uy: number): number => Math.atan2(uy, ux);
    const start = angle((x1 - cx1) / a, (y1 - cy1) / b);
    let delta = angle((-x1 - cx1) / a, (-y1 - cy1) / b) - start;
    if (sweep && delta < 0) delta += 2 * Math.PI;
    if (!sweep && delta > 0) delta -= 2 * Math.PI;
    const steps = Math.max(1, Math.ceil((CURVE_STEPS * Math.abs(delta)) / (Math.PI / 2)));
    const points: Point[] = [];
    for (let step = 1; step < steps; step += 1) {
        const theta = start + (delta * step) / steps;
        const ex = a * Math.cos(theta);
        const ey = b * Math.sin(theta);
        points.push([cos * ex - sin * ey + cx, sin * ex + cos * ey + cy]);
    }
    points.push(to);
    return points;
}

/** The rings an SVG path draws, each as the points along it, curves and arcs read as short straight pieces. */
export function pathRings(path: string | undefined): Point[][] {
    if (!path) return [];
    const rings: Point[][] = [];
    let ring: Point[] = [];
    let at: Point = [0, 0];
    let start: Point = [0, 0];
    let control: Point | undefined;
    let quadControl: Point | undefined;
    let command = '';
    const numbers: number[] = [];
    const close = (): void => {
        if (ring.length > 1) rings.push(ring);
        ring = [];
    };
    const run = (name: string, args: readonly number[]): void => {
        const lower = name.toLowerCase();
        const relative = name === lower;
        const point = (x: number, y: number): Point => (relative ? [at[0] + x, at[1] + y] : [x, y]);
        let nextControl: Point | undefined;
        let nextQuad: Point | undefined;
        if (lower !== 'm' && lower !== 'z' && ring.length === 0) ring.push(at);
        if (lower === 'm') {
            close();
            at = point(args[0]!, args[1]!);
            start = at;
            ring.push(at);
        } else if (lower === 'l') {
            at = point(args[0]!, args[1]!);
            ring.push(at);
        } else if (lower === 'h') {
            at = [relative ? at[0] + args[0]! : args[0]!, at[1]];
            ring.push(at);
        } else if (lower === 'v') {
            at = [at[0], relative ? at[1] + args[0]! : args[0]!];
            ring.push(at);
        } else if (lower === 'c' || lower === 's') {
            const first = lower === 'c' ? point(args[0]!, args[1]!) : control ? [2 * at[0] - control[0], 2 * at[1] - control[1]] as const : at;
            const rest = lower === 'c' ? args.slice(2) : args;
            const second = point(rest[0]!, rest[1]!);
            const end = point(rest[2]!, rest[3]!);
            for (let step = 1; step <= CURVE_STEPS; step += 1) ring.push(cubic(at, first, second, end, step / CURVE_STEPS));
            nextControl = second;
            at = end;
        } else if (lower === 'q' || lower === 't') {
            const handle = lower === 'q' ? point(args[0]!, args[1]!) : quadControl ? [2 * at[0] - quadControl[0], 2 * at[1] - quadControl[1]] as const : at;
            const end = lower === 'q' ? point(args[2]!, args[3]!) : point(args[0]!, args[1]!);
            for (let step = 1; step <= CURVE_STEPS; step += 1) ring.push(quadratic(at, handle, end, step / CURVE_STEPS));
            nextQuad = handle;
            at = end;
        } else if (lower === 'a') {
            const end = point(args[5]!, args[6]!);
            ring.push(...arcPoints(at, args, end));
            at = end;
        } else if (lower === 'z') {
            close();
            at = start;
        }
        control = nextControl;
        quadControl = nextQuad;
    };
    for (const [, name, value] of path.matchAll(TOKEN)) {
        if (name) {
            command = name;
            numbers.length = 0;
            if (name === 'z' || name === 'Z') run(name, []);
            continue;
        }
        if (!command) continue;
        numbers.push(Number(value));
        const count = ARGUMENTS[command.toLowerCase()]!;
        if (count > 0 && numbers.length === count) {
            run(command, numbers);
            numbers.length = 0;
            if (command === 'M') command = 'L';
            if (command === 'm') command = 'l';
        }
    }
    close();
    return rings;
}

/**
 * Where a straight line across the axis `axis` at `at` meets the rings' edges: the nearest and the
 * farthest crossing along the other axis. A line at a ring's far end is read just inside it.
 */
export function edgesAt(rings: readonly (readonly Point[])[], axis: 'x' | 'y', at: number): readonly [number, number] | undefined {
    const along = axis === 'x' ? 0 : 1;
    const other = 1 - along;
    let low = Infinity;
    let high = -Infinity;
    let first = Infinity;
    let last = -Infinity;
    for (const ring of rings) for (const point of ring) {
        first = Math.min(first, point[along]);
        last = Math.max(last, point[along]);
    }
    if (!(last > first)) return undefined;
    const line = Math.min(Math.max(at, first), last - (last - first) * 1e-9);
    for (const ring of rings) {
        for (let index = 0; index < ring.length; index += 1) {
            const a = ring[index]!;
            const b = ring[(index + 1) % ring.length]!;
            if (!((a[along] <= line && line < b[along]) || (b[along] <= line && line < a[along]))) continue;
            const crossing = a[other] + ((line - a[along]) / (b[along] - a[along])) * (b[other] - a[other]);
            low = Math.min(low, crossing);
            high = Math.max(high, crossing);
        }
    }
    return high >= low ? [low, high] : undefined;
}

const rings = new WeakMap<DrawnPath, Point[][]>();

/** A drawn path's rings in the coordinates of the item that carries it, read once per path. */
export function drawnRings(drawn: DrawnPath): Point[][] {
    let found = rings.get(drawn);
    if (!found) {
        found = pathRings(drawn.path).map((ring) => ring.map(([x, y]): Point => [x + drawn.x, y + drawn.y]));
        rings.set(drawn, found);
    }
    return found;
}

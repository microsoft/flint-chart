import { describe, expect, it } from 'vitest';
import * as vega from 'vega';
import { compile } from 'vega-lite';
import { drawnRings, pathRings } from '../src/interactive/drawn-path';
import { planMorph, type MorphItem, type MorphScene, type Point } from '../src/interactive/morph';
import { vegaLiteStages } from '../src/vegalite/assemble';
import { captureMorphScene, morphValueChannels } from '../src/vegalite/interactions/scene-motion';

type Rows = Record<string, unknown>[];
type Marks = Record<string, { attr?(emit: (name: string, value: unknown) => void, item: unknown): void }>;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug'];
const ORDERS = MONTHS.map((Month, index) => ({ Month, Orders: Math.round(120 + index * 11 + Math.sin(index / 1.4) * 30) }));
const ORDER_TYPES = { Month: 'Category', Orders: 'Count' };
const TEAMS = [
    { Team: 'England', Goals: 20 }, { Team: 'France', Goals: 17 }, { Team: 'Argentina', Goals: 15 },
    { Team: 'Spain', Goals: 12 }, { Team: 'Brazil', Goals: 10 }, { Team: 'Japan', Goals: 7 },
];
const TEAM_TYPES = { Team: 'Country', Goals: 'Count' };
const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const SALES = QUARTERS.flatMap((Quarter, index) => [
    { Quarter, Region: 'North', Sales: [42, 51, 47, 60][index] },
    { Quarter, Region: 'South', Sales: [38, 35, 44, 41][index] },
    { Quarter, Region: 'East', Sales: [25, 31, 28, 33][index] },
]);
const SALES_TYPES = { Quarter: 'Category', Region: 'Category', Sales: 'Amount' };
const TOTALS = QUARTERS.map((Quarter) => ({ Quarter, Sales: SALES.filter((row) => row.Quarter === Quarter).reduce((sum, row) => sum + row.Sales!, 0) }));

const chart = (chartType: string, values: Rows, types: Record<string, string>, encodings: Record<string, string>) => ({
    data: { values },
    semantic_types: types,
    chart_spec: {
        chartType,
        title: 'Chart',
        encodings: Object.fromEntries(Object.entries(encodings).map(([channel, field]) => [channel, { field }])),
        baseSize: { width: 280, height: 200 },
    },
});

/** Every chart change the animation lab steps through, as its stops in order. */
const TOURS: Record<string, Record<string, ReturnType<typeof chart>>> = {
    months: {
        Line: chart('Line Chart', ORDERS, ORDER_TYPES, { x: 'Month', y: 'Orders' }),
        Bars: chart('Bar Chart', ORDERS, ORDER_TYPES, { x: 'Month', y: 'Orders' }),
        Lollipop: chart('Lollipop Chart', ORDERS, ORDER_TYPES, { x: 'Month', y: 'Orders' }),
        Area: chart('Area Chart', ORDERS, ORDER_TYPES, { x: 'Month', y: 'Orders' }),
        Rose: chart('Rose Chart', ORDERS, ORDER_TYPES, { x: 'Month', y: 'Orders', color: 'Month' }),
    },
    teams: {
        Bars: chart('Bar Chart', TEAMS, TEAM_TYPES, { x: 'Team', y: 'Goals' }),
        Pie: chart('Pie Chart', TEAMS, TEAM_TYPES, { color: 'Team', size: 'Goals' }),
        Donut: chart('Donut Chart', TEAMS, TEAM_TYPES, { color: 'Team', size: 'Goals' }),
        Rose: chart('Rose Chart', TEAMS, TEAM_TYPES, { x: 'Team', y: 'Goals', color: 'Team' }),
        'Bars across': chart('Bar Chart', TEAMS, TEAM_TYPES, { x: 'Goals', y: 'Team' }),
    },
    sales: {
        'Side by side': chart('Grouped Bar Chart', SALES, SALES_TYPES, { x: 'Quarter', y: 'Sales', group: 'Region' }),
        Stacked: chart('Stacked Bar Chart', SALES, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Region' }),
        'Stacked across': chart('Stacked Bar Chart', SALES, SALES_TYPES, { y: 'Quarter', x: 'Sales', color: 'Region' }),
        'Stacked area': chart('Area Chart', SALES, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Region' }),
    },
    totals: {
        'By region': chart('Stacked Bar Chart', SALES, SALES_TYPES, { x: 'Quarter', y: 'Sales', color: 'Region' }),
        Totals: chart('Bar Chart', TOTALS, SALES_TYPES, { x: 'Quarter', y: 'Sales' }),
        'Pie of totals': chart('Pie Chart', TOTALS, SALES_TYPES, { color: 'Quarter', size: 'Sales' }),
    },
};

const scenes = new Map<object, Promise<MorphScene>>();

function sceneOf(input: object): Promise<MorphScene> {
    let scene = scenes.get(input);
    if (!scene) {
        scene = (async () => {
            const { spec } = vegaLiteStages(input as never);
            const identity = { fields: spec._interactionSemantics?.identityFields ?? [], candidates: spec._interactionSemantics?.identityCandidates ?? [] };
            const view = new vega.View(vega.parse(compile(spec).spec), { renderer: 'none' });
            await view.runAsync();
            return captureMorphScene(view, identity, { x: 0, y: 0 }, morphValueChannels(spec));
        })();
        scenes.set(input, scene);
    }
    return scene;
}

const MARKS = (vega as unknown as { Marks: Marks }).Marks;

/** The outline Vega draws for a captured item, in the scene's coordinates: an area's whole path, a bar's box, a wedge, a dot. */
function drawnOutline(item: MorphItem): Point[][] {
    if (item.drawnPath) return drawnRings(item.drawnPath);
    const source = item.source as any;
    const marktype = source?.mark?.marktype;
    if (!MARKS[marktype]?.attr || item.type === 'line') return [];
    let path = '';
    MARKS[marktype].attr!((name, value) => { if (name === 'd') path = String(value); }, source);
    // A bar's path is in its group's coordinates; a wedge's and a dot's about the item's own point.
    const [dx, dy] = marktype === 'rect'
        ? [Number(item.values.x) - Number(source.x ?? 0), Number(item.values.y) - Number(source.y ?? 0)]
        : [Number(item.values.x), Number(item.values.y)];
    return pathRings(path).map((ring) => ring.map(([x, y]): Point => [x + dx, y + dy]));
}

const ringArea = (ring: readonly Point[]): number => Math.abs(ring.reduce((sum, [x, y], index) => {
    const [nx, ny] = ring[(index + 1) % ring.length]!;
    return sum + (x * ny - nx * y);
}, 0)) / 2;

function inside(ring: readonly Point[], [x, y]: Point): boolean {
    let within = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
        const [xi, yi] = ring[i]!;
        const [xj, yj] = ring[j]!;
        if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) within = !within;
    }
    return within;
}

function distanceToRing(ring: readonly Point[], [x, y]: Point): number {
    let best = Infinity;
    for (let index = 0; index < ring.length; index += 1) {
        const [ax, ay] = ring[index]!;
        const [bx, by] = ring[(index + 1) % ring.length]!;
        const length = (bx - ax) ** 2 + (by - ay) ** 2;
        const t = length > 0 ? Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length)) : 0;
        best = Math.min(best, Math.hypot(x - (ax + t * (bx - ax)), y - (ay + t * (by - ay))));
    }
    return best;
}

/**
 * How far a frame drawn of `scene` strays from what Vega draws for it: the farthest any shape's
 * point lies outside every drawn outline, and the gap between the shapes' area and the drawn area.
 */
function stray(shapes: readonly Point[][], scene: MorphScene): { outside: number; areaGap: number } {
    const outlines = new Map<object, Point[][]>();
    for (const item of scene.items) outlines.set((item.drawnPath ?? item) as object, drawnOutline(item));
    const rings = [...outlines.values()].flat().filter((ring) => ring.length > 2);
    let outside = 0;
    for (const shape of shapes) for (const point of shape) {
        if (rings.some((ring) => inside(ring, point))) continue;
        outside = Math.max(outside, Math.min(...rings.map((ring) => distanceToRing(ring, point))));
    }
    const drawnArea = rings.reduce((sum, ring) => sum + ringArea(ring), 0);
    const shapeArea = shapes.reduce((sum, shape) => sum + ringArea(shape), 0);
    return { outside, areaGap: drawnArea > 0 ? Math.abs(shapeArea - drawnArea) / drawnArea : 0 };
}

/**
 * Charts a morph is known to start or end off what Vega draws, with the reason, so the other end
 * of a change with them is still compared. Each has a change below that fails until it is fixed.
 */
const KNOWN: Record<string, { reason: string; change: readonly [string, string, string] }> = {
    'months/Lollipop': { reason: 'a dot is read at the radius of a disc of its size; Vega draws a circle of that size as its width', change: ['months', 'Bars', 'Lollipop'] },
    'teams/Rose': { reason: 'a wedge is read without the pad angle Vega leaves between wedges', change: ['teams', 'Bars', 'Rose'] },
    'months/Rose': { reason: 'a wedge is read without the pad angle Vega leaves between wedges', change: ['months', 'Bars', 'Rose'] },
};

const changes = Object.entries(TOURS).flatMap(([tour, stops]) => {
    const names = Object.keys(stops);
    return names.flatMap((from) => names.filter((to) => to !== from).map((to) => [tour, from, to] as const));
});

async function compare(tour: string, fromName: string, toName: string, skipKnown: boolean): Promise<void> {
    const from = await sceneOf(TOURS[tour]![fromName]!);
    const to = await sceneOf(TOURS[tour]![toName]!);
    const plan = planMorph(from, to);
    if (!plan) return;
    const shown = (t: number) => plan.shapes.filter((shape) => shape.opacity(t) > 0.01).map((shape) => shape.points(t));
    const sides = [['start', fromName, from, 0], ['end', toName, to, 1]] as const;
    for (const [side, name, scene, t] of sides) {
        // A line is drawn as a stroke and morphs as dots at its points, so only the other end is compared.
        if (scene.items.some((item) => item.type === 'line')) continue;
        if (skipKnown && KNOWN[`${tour}/${name}`]) continue;
        const report = stray(shown(t), scene);
        expect(report.outside, `${side}: ${JSON.stringify(report)}`).toBeLessThan(1);
        expect(report.areaGap, `${side}: ${JSON.stringify(report)}`).toBeLessThan(0.02);
    }
}

describe('a morph\'s first and last frames are the charts Vega draws', () => {
    it.each(changes)('%s: %s → %s', (tour, fromName, toName) => compare(tour, fromName, toName, true), 30_000);

    it.fails.each(Object.entries(KNOWN).map(([chart, { reason, change }]) => [chart, reason, ...change] as const))(
        'known: %s, %s',
        (_chart, _reason, tour, fromName, toName) => compare(tour, fromName, toName, false),
        30_000,
    );
});

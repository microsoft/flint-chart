import { describe, expect, it } from 'vitest';
import { parse, View } from 'vega';
import { compile } from 'vega-lite';
import { planMorph, type MorphItem, type MorphScene, type Point } from '../src/interactive/morph';
import { vegaLiteStages } from '../src/vegalite/assemble';
import { captureMorphScene, morphValueChannels } from '../src/vegalite/interactions/scene-motion';

const square = (x: number, y: number, size: number): Point[] => [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
const centre = (points: readonly Point[]): Point => [
    points.reduce((sum, [x]) => sum + x, 0) / points.length,
    points.reduce((sum, [, y]) => sum + y, 0) / points.length,
];

const state = (State: string, x: number, fill: string): MorphItem => ({
    type: 'shape',
    datum: { State },
    values: { fill },
    outline: square(x, 100, 100),
});
const map = (): MorphScene => ({ fields: ['State'], items: [state('Ohio', 0, '#2563d1'), state('Iowa', 200, '#c2362f')] });
const bars = (): MorphScene => ({
    fields: ['State'],
    items: ['Ohio', 'Iowa'].map((State, index): MorphItem => ({
        type: 'rect',
        datum: { State },
        valueChannel: 'y',
        values: { x: 400 + index * 40, y: 50, width: 30, height: 150, fill: '#888' },
    })),
});
const dots = (count: number): MorphScene => ({
    fields: ['State', 'Dot'],
    items: Array.from({ length: count }, (_, index): MorphItem => ({
        type: 'symbol',
        datum: { State: 'Ohio', Dot: `OH-${index}` },
        values: { x: 20 + (index % 4) * 20, y: 120 + Math.floor(index / 4) * 20, size: 16, fill: '#2563d1' },
    })),
});

describe('a shape drawn from a path', () => {
    it('pairs with a bar by the identity both share, starting on its own outline', () => {
        const plan = planMorph(map(), bars())!;
        expect(plan.shapes).toHaveLength(2);
        const start = plan.shapes[0]!.points(0);
        const xs = start.map(([x]) => x);
        expect(Math.min(...xs)).toBeCloseTo(0, 0);
        expect(Math.max(...xs)).toBeCloseTo(100, 0);
        const end = plan.shapes[0]!.points(1);
        expect(Math.min(...end.map(([x]) => x))).toBeCloseTo(400, 0);
        expect(Math.max(...end.map(([x]) => x))).toBeCloseTo(430, 0);
    });
});

describe('one item and the many that share its key', () => {
    it('dissolves the one where it stands while the many appear inside it', () => {
        const plan = planMorph(map(), dots(8))!;
        const [one, ...many] = plan.shapes;
        expect(one!.opacity(0)).toBe(1);
        expect(one!.opacity(0.5)).toBe(0);
        const appearing = many.filter((shape) => shape.opacity(0.5) > 0);
        expect(appearing).toHaveLength(8);
        for (const shape of appearing) {
            const [x, y] = centre(shape.points(0.3));
            expect(x).toBeGreaterThan(0);
            expect(x).toBeLessThan(100);
            expect(y).toBeGreaterThan(100);
            expect(y).toBeLessThan(200);
        }
    });

    it('gathers the many into the one, the same change run backwards', () => {
        const forward = planMorph(map(), dots(8))!;
        const backward = planMorph(dots(8), map())!;
        expect(backward.shapes[0]!.opacity(1)).toBe(1);
        expect(backward.shapes[0]!.opacity(0.5)).toBe(0);
        expect(centre(backward.shapes[1]!.points(0.7))).toEqual(centre(forward.shapes[1]!.points(0.3)));
    });

    const few = (): MorphScene => ({ fields: ['State'], items: dots(3).items.map((item) => ({ ...item, datum: { State: 'Ohio' } })) });

    it('keeps a few items sharing a bar\'s key morphing one by one', () => {
        const plan = planMorph(bars(), few())!;
        expect(plan.shapes).toHaveLength(4);
        expect(plan.shapes.filter((shape) => shape.opacity(0.5) > 0)).toHaveLength(3);
    });

    it('dissolves a map\'s region into however few items share its key', () => {
        const plan = planMorph(map(), few())!;
        const ohio = plan.shapes[0]!;
        expect(ohio.opacity(0)).toBe(1);
        expect(ohio.opacity(0.5)).toBe(0);
        expect(plan.shapes).toHaveLength(5);
    });
});

describe('a map captured for a morph', () => {
    const rows = [{ State: 'Ohio', Winner: 'Democratic' }, { State: 'Iowa', Winner: 'Democratic' }, { State: 'Idaho', Winner: 'Republican' }];
    const dotRows = [
        { Dot: 'OH-1', State: 'Ohio', Party: 'Democratic', lon: -82.9, lat: 40.2 },
        { Dot: 'OH-2', State: 'Ohio', Party: 'Republican', lon: -83.4, lat: 40.6 },
        { Dot: 'IA-1', State: 'Iowa', Party: 'Democratic', lon: -93.5, lat: 42.0 },
    ];

    async function sceneOf(input: any): Promise<MorphScene> {
        const { spec } = vegaLiteStages(input);
        const identity = { fields: spec._interactionSemantics?.identityFields ?? [], candidates: spec._interactionSemantics?.identityCandidates ?? [] };
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        await view.runAsync();
        return captureMorphScene(view, identity, { x: 0, y: 0 }, morphValueChannels(spec));
    }

    it('hands each region it draws for a row over as an outline', async () => {
        const scene = await sceneOf({
            data: { values: rows },
            semantic_types: { State: 'State', Winner: 'Category' },
            chart_spec: { chartType: 'Choropleth', encodings: { id: { field: 'State' }, color: { field: 'Winner' } }, chartProperties: { region: 'us' } },
        });
        expect(scene.items.map((item) => item.datum.State).sort()).toEqual(['Idaho', 'Iowa', 'Ohio']);
        expect(scene.items.every((item) => item.type === 'shape' && (item.outline?.length ?? 0) > 10)).toBe(true);
    }, 30_000);

    it('keys points by a name their rows share once the rest of the identity tells them apart', async () => {
        const scene = await sceneOf({
            data: { values: dotRows },
            semantic_types: { Dot: 'ID', State: 'State', Party: 'Category', lon: 'Longitude', lat: 'Latitude' },
            chart_spec: { chartType: 'Map', encodings: { longitude: { field: 'lon' }, latitude: { field: 'lat' }, color: { field: 'Party' } }, chartProperties: { region: 'us' } },
        });
        expect(scene.fields).toEqual(expect.arrayContaining(['Dot', 'State']));
        expect(scene.items).toHaveLength(3);
    }, 30_000);
});

import { describe, expect, it } from 'vitest';
import { edgesAt, pathRings } from '../src/interactive/drawn-path';
import { planMorph, type MorphItem } from '../src/interactive/morph';

describe('the rings a drawn path makes', () => {
    it('reads straight commands, absolute and relative, one ring per subpath', () => {
        const rings = pathRings('M0,0L10,0l0,10H0zM20,20h5v5h-5Z');
        expect(rings).toEqual([
            [[0, 0], [10, 0], [10, 10], [0, 10]],
            [[20, 20], [25, 20], [25, 25], [20, 25]],
        ]);
    });

    it('reads a cubic curve as points along it, ending on its end', () => {
        const [ring] = pathRings('M0,0C0,10,10,10,10,0Z');
        expect(ring!.length).toBeGreaterThan(8);
        expect(ring![ring!.length - 1]).toEqual([10, 0]);
        const top = Math.max(...ring!.map(([, y]) => y));
        expect(top).toBeCloseTo(7.5, 5);
    });

    it('reads a quadratic curve and an arc', () => {
        const [curve] = pathRings('M0,0Q5,10,10,0Z');
        expect(Math.max(...curve!.map(([, y]) => y))).toBeCloseTo(5, 5);
        const [circle] = pathRings('M10,0A10,10,0,1,1,-10,0A10,10,0,1,1,10,0Z');
        for (const [x, y] of circle!) expect(Math.hypot(x, y)).toBeCloseTo(10, 5);
        expect(Math.min(...circle!.map(([, y]) => y))).toBeCloseTo(-10, 1);
    });

    it('reads numbers written without separators and repeated pairs after a move', () => {
        expect(pathRings('M0 0 10 0 10 10z')).toEqual([[[0, 0], [10, 0], [10, 10]]]);
        expect(pathRings('M.5.5L1e1,0')).toEqual([[[0.5, 0.5], [10, 0]]]);
    });
});

describe('the edges a path has across a band', () => {
    // An area from x 0 to 100: its top rises in a straight line from y 80 to y 20, its base at y 100.
    const area = pathRings('M0,80L100,20L100,100L0,100Z');

    it('meets the path at its top and its base', () => {
        expect(edgesAt(area, 'x', 50)).toEqual([50, 100]);
    });

    it('reads a line at either end just inside the path', () => {
        expect(edgesAt(area, 'x', 0)![0]).toBeCloseTo(80, 5);
        expect(edgesAt(area, 'x', 100)![0]).toBeCloseTo(20, 5);
        expect(edgesAt(area, 'x', 140)![0]).toBeCloseTo(20, 5);
    });

    it('reads a horizontal area across y', () => {
        const across = pathRings('M20,0L80,100L0,100L0,0Z');
        expect(edgesAt(across, 'y', 50)).toEqual([0, 50]);
    });

    it('meets nothing in a path with no extent', () => {
        expect(edgesAt([], 'x', 0)).toBeUndefined();
    });
});

describe('a slice of an area drawn by its path', () => {
    const slice = (drawn: boolean): MorphItem => ({
        type: 'rect',
        datum: { Month: 'Feb' },
        valueChannel: 'y',
        values: { x: 25, y: 50, width: 50, height: 50, fill: '#4c78a8' },
        ...(drawn ? { drawnPath: { path: 'M0,80L100,20L100,100L0,100Z', x: 0, y: 0 } } : {}),
    });
    const bar: MorphItem = { type: 'rect', datum: { Month: 'Feb' }, valueChannel: 'y', values: { x: 40, y: 50, width: 20, height: 50, fill: '#4c78a8' } };

    it('ends on the drawn edge across its band, not on a flat top', () => {
        const end = planMorph({ fields: ['Month'], items: [bar] }, { fields: ['Month'], items: [slice(true)] })!.shapes[0]!.points(1);
        const topAt = (x: number) => Math.min(...end.filter(([px]) => Math.abs(px - x) < 1e-6).map(([, y]) => y));
        expect(topAt(25)).toBeCloseTo(65, 5);
        expect(topAt(75)).toBeCloseTo(35, 5);
        expect(Math.max(...end.map(([, y]) => y))).toBeCloseTo(100, 5);
    });

    it('stays a box without a path', () => {
        const end = planMorph({ fields: ['Month'], items: [bar] }, { fields: ['Month'], items: [slice(false)] })!.shapes[0]!.points(1);
        expect(Math.min(...end.map(([, y]) => y))).toBeCloseTo(50, 5);
        expect(Math.max(...end.map(([, y]) => y))).toBeCloseTo(100, 5);
    });
});

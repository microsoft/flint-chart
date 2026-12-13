import { describe, expect, it } from 'vitest';
import { planFrames, type FramePart } from '../src/interactive/morph';
import { captureFrameScene } from '../src/vegalite/interactions/frame-scene';

const part = (key: string | undefined, x: number, y: number, size = 10, item?: object): FramePart =>
    ({ key, x, y, width: size, height: size, ...(item ? { item } : {}) });
const NO_MORPH = undefined;

describe('frame parts across a change of chart', () => {
    it('moves and resizes a shared part, drawn by the last chart until halfway and the next after', () => {
        const poses = planFrames([part('title', 0, 0, 10)], [part('title', 20, 10, 30)], NO_MORPH);
        expect(poses(0).from[0]).toEqual({ dx: 0, dy: 0, width: 10, height: 10, opacity: 1 });
        expect(poses(0).to[0]!.opacity).toBe(0);
        const half = poses(0.5);
        expect(half.from[0]!.opacity).toBe(0);
        expect(half.to[0]).toEqual({ dx: -10, dy: -5, width: 20, height: 20, opacity: 1 });
        expect(poses(1).to[0]).toEqual({ dx: 0, dy: 0, width: 30, height: 30, opacity: 1 });
    });

    it('lets parts without a counterpart leave and arrive in the quarters while marks morph', () => {
        const poses = planFrames([part('old', 0, 0)], [part('new', 0, 0)], new Set());
        expect(poses(0.25).from[0]!.opacity).toBe(0);
        expect(poses(0.5).to[0]!.opacity).toBe(0);
        expect(poses(1).to[0]!.opacity).toBe(1);
    });

    it('lets parts leave, move and arrive in the windows the marks play their stages in', () => {
        // Bars that turn: they squash, travel, and grow.
        const turn = { leave: [0, 1 / 3], move: [1 / 3, 2 / 3], arrive: [2 / 3, 1] } as const;
        const poses = planFrames([part('old', 0, 0), part('title', 0, 0)], [part('new', 0, 0), part('title', 30, 0)], new Set(), turn);
        expect(poses(1 / 6).from[0]!.opacity).toBeCloseTo(0.5);
        expect(poses(1 / 3).from[0]!.opacity).toBe(0);
        expect(poses(1 / 3).from[1]!.dx).toBe(0);
        expect(poses(0.5).to[1]!.dx).toBeCloseTo(-15);
        expect(poses(2 / 3).to[1]!.dx).toBeCloseTo(0);
        expect(poses(2 / 3).to[0]!.opacity).toBe(0);
        expect(poses(5 / 6).to[0]!.opacity).toBeCloseTo(0.5);
        expect(poses(1).to[0]!.opacity).toBe(1);
    });

    it('cross-fades parts without a counterpart over the whole change when no marks morph', () => {
        const half = planFrames([part(undefined, 0, 0)], [part(undefined, 0, 0)], NO_MORPH)(0.5);
        expect(half.from[0]!.opacity).toBe(0.5);
        expect(half.to[0]!.opacity).toBe(0.5);
    });

    it('leaves the items a morph draws to the morph, and draws the rest', () => {
        const bar = {};
        const wedge = {};
        const stem = {};
        const poses = planFrames([part(undefined, 0, 0, 10, bar)], [part(undefined, 5, 5, 10, wedge), part(undefined, 5, 5, 10, stem)], new Set([bar, wedge]));
        expect(poses(0).from[0]!.opacity).toBe(0);
        expect(poses(1).to[0]!.opacity).toBe(0);
        expect(poses(1).to[1]!.opacity).toBe(1);
    });

    it('turns and resizes a label about its centre the shorter way, its two copies trading places', () => {
        const label = (angle: number, fontSize: number, x: number): FramePart =>
            ({ ...part('axis-label|bottom|Cat 01', x, 95), text: { x: x + 5, y: 100, angle, fontSize } });
        const poses = planFrames([label(0, 10, 50)], [label(270, 8, 40)], NO_MORPH);
        const half = poses(0.5);
        expect(half.from[0]!.text).toMatchObject({ angle: -45, fontSize: 9 });
        expect(half.from[0]!.text!.x).toBeCloseTo(50);
        expect(half.from[0]!.text!.y).toBeCloseTo(100);
        expect(half.to[0]!.text!.x).toBeCloseTo(50);
        expect(half.to[0]!.text!.y).toBeCloseTo(100);
        expect(poses(0.25).from[0]!.opacity).toBe(0.75);
        expect(poses(0.25).to[0]!.opacity).toBe(0.25);
    });

    it('moves a title that changes its alignment as one box, both copies centred where the box is', () => {
        // A 200-wide title centred on 150, then set flush left at 10 in the next chart.
        const centred: FramePart = { key: 'title-text||Electricity', x: 50, y: 0, width: 200, height: 16, text: { x: 150, y: 12, angle: 0, fontSize: 14 } };
        const flush: FramePart = { key: 'title-text||Electricity', x: 10, y: 0, width: 200, height: 16, text: { x: 10, y: 12, angle: 0, fontSize: 14 } };
        const poses = planFrames([centred], [flush], NO_MORPH);
        let last: number | undefined;
        for (let step = 0; step <= 20; step += 1) {
            const t = step / 20;
            const { from, to } = poses(t);
            const shown = t < 0.5 ? from[0]!.text!.x - 100 : to[0]!.text!.x;
            // The drawn box's left edge stays within both boxes and moves without a jump.
            expect(shown).toBeGreaterThanOrEqual(10 - 1e-9);
            expect(shown).toBeLessThanOrEqual(50 + 1e-9);
            if (last !== undefined) expect(Math.abs(shown - last)).toBeLessThanOrEqual(2 + 1e-9);
            last = shown;
            // The two copies' boxes coincide at every step.
            expect(from[0]!.text!.x - 100).toBeCloseTo(to[0]!.text!.x);
        }
    });

    it('mixes the colours a pair paints, and leaves a gradient or no paint alone', () => {
        const ink = (fill?: string, stroke?: string): FramePart => ({ ...part('legend-symbol|England', 0, 0), ...(fill ? { fill } : {}), ...(stroke ? { stroke } : {}) });
        const half = planFrames([ink('rgb(200,0,0)', 'rgb(0,0,0)')], [ink('rgb(0,0,200)')], NO_MORPH)(0.5);
        expect(half.to[0]!.fill).toBe(planFrames([ink('rgb(200,0,0)')], [ink('rgb(0,0,200)')], NO_MORPH)(0.5).to[0]!.fill);
        expect(half.to[0]!.fill).not.toBe('rgb(0,0,200)');
        expect(half.to[0]!.stroke).toBeUndefined();
    });

    it('trades a label set in another typeface between its copies over the middle third', () => {
        const label = (font: string): FramePart => ({ ...part('title-text||Six countries', 0, 0), text: { x: 0, y: 10, angle: 0, fontSize: 14, font } });
        const poses = planFrames([label('Helvetica')], [label('Georgia')], NO_MORPH);
        expect(poses(0.3).from[0]!.opacity).toBe(1);
        expect(poses(0.3).to[0]!.opacity).toBe(0);
        expect(poses(0.5).from[0]!.opacity).toBeCloseTo(0.5);
        expect(poses(0.5).to[0]!.opacity).toBeCloseTo(0.5);
        expect(poses(0.7).from[0]!.opacity).toBe(0);
        expect(poses(0.7).to[0]!.opacity).toBe(1);
    });

    it('draws a label that only moves with one copy at a time', () => {
        const label = (x: number): FramePart => ({ ...part('axis-label|bottom|Cat 01', x, 0), text: { x, y: 100, angle: 0, fontSize: 10 } });
        const poses = planFrames([label(50)], [label(40)], NO_MORPH);
        expect(poses(0.25).from[0]!.opacity).toBe(1);
        expect(poses(0.25).to[0]!.opacity).toBe(0);
    });

    it('pairs repeated keys in order', () => {
        const poses = planFrames([part('tick', 0, 0), part('tick', 0, 10)], [part('tick', 0, 20), part('tick', 0, 30)], NO_MORPH);
        expect(poses(0.4).from.map((pose) => pose.dy)).toEqual([8, 8]);
    });
});

describe('frame parts a chart draws', () => {
    const chart = (frame: object) => {
        const label = { marktype: 'text', role: 'title-text', items: [{ text: 'Six countries', x: 10, y: 5 }] };
        const cell = { marktype: 'group', role: 'cell', items: [{ x: 20, y: 30, width: 200, height: 150, ...frame, items: [label] }] };
        const root = { marktype: 'group', role: 'root', items: [{ x: 0, y: 0, width: 260, height: 220, items: [cell] }] };
        return captureFrameScene({ scenegraph: () => ({ root }) }, { x: 0, y: 0 }, { width: 260, height: 220 })!;
    };

    it('keeps a box only when it paints a fill or a stroke, and keeps what the box holds either way', () => {
        const keys = (frame: object) => chart(frame).parts.map((part) => part.key);
        expect(keys({ fill: 'transparent', stroke: '#ddd' })).toEqual(['group|/root:0/cell:0', 'title-text||Six countries']);
        expect(keys({ fill: '#f4f1ea' })).toEqual(['group|/root:0/cell:0', 'title-text||Six countries']);
        for (const bare of [{}, { fill: 'transparent' }, { stroke: '#ddd', strokeOpacity: 0 }, { fill: '#f4f1ea', opacity: 0 }]) {
            expect(keys(bare)).toEqual(['title-text||Six countries']);
        }
    });

    it('knows an axis\'s title and labels by the field it draws, so they follow it to another side', () => {
        // Stacked columns draw Sales on the left; stacked rows draw it along the bottom.
        const axisOf = (orient: string, scale: string, title: string, labels: string[], ticks: number[]) => ({
            marktype: 'group',
            role: 'axis',
            items: [{
                orient,
                datum: { scale },
                x: 0,
                y: 0,
                items: [
                    { marktype: 'text', role: 'axis-title', items: [{ text: title, x: 0, y: 0 }] },
                    { marktype: 'text', role: 'axis-label', items: labels.map((text) => ({ text, x: 0, y: 0, datum: { value: text } })) },
                    { marktype: 'rule', role: 'axis-tick', items: ticks.map((value) => ({ x: 0, y: 0, datum: { value } })) },
                    { marktype: 'rule', role: 'axis-domain', items: [{ x: 0, y: 0 }] },
                ],
            }],
        });
        const sceneOf = (axes: object[], fields: Record<string, string>) => {
            const root = { marktype: 'group', role: 'root', items: [{ x: 0, y: 0, width: 260, height: 220, items: axes }] };
            return captureFrameScene({ scenegraph: () => ({ root }) }, { x: 0, y: 0 }, { width: 260, height: 220 }, fields)!.parts.map((part) => part.key);
        };
        const columns = sceneOf([axisOf('left', 'y', 'Sales', ['0', '50'], [0, 50]), axisOf('bottom', 'x', 'Quarter', ['Q1'], [])], { x: 'Quarter', y: 'Sales' });
        const rows = sceneOf([axisOf('bottom', 'x', 'Sales', ['0', '20'], [0, 20]), axisOf('left', 'y', 'Quarter', ['Q1'], [])], { x: 'Sales', y: 'Quarter' });
        const shared = columns.filter((key) => rows.includes(key));
        expect(shared).toEqual(expect.arrayContaining(['axis-title|Sales|Sales', 'axis-label|Sales|0', 'axis-title|Quarter|Quarter', 'axis-label|Quarter|Q1']));
        // A tick stands across its scale's direction, so it pairs only on the same scale.
        expect(shared.filter((key) => key?.startsWith('axis-tick'))).toEqual([]);
        // An axis line is known by its side.
        expect(shared).toEqual(expect.arrayContaining(['axis-domain|left', 'axis-domain|bottom']));
        // Without the fields, an axis's parts are known by their side.
        expect(sceneOf([axisOf('left', 'y', 'Sales', ['0'], [])], {})).toContain('axis-title|left|Sales');
    });

    it('lets a frame drawn by one chart only leave while marks morph', () => {
        const poses = planFrames(chart({ fill: 'transparent', stroke: '#ddd' }).parts, chart({ fill: 'transparent' }).parts, new Set());
        expect(poses(0.5).from[0]!.opacity).toBe(0);
        expect(poses(0.1).from[0]!.opacity).toBeLessThan(1);
    });
});

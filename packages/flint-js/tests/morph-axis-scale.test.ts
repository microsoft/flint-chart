import { describe, expect, it } from 'vitest';
import * as vega from 'vega';
import { compile } from 'vega-lite';
import { planFrames, planMorph, type FramePart, type FramePose, type MorphScene } from '../src/interactive/morph';
import { vegaLiteStages } from '../src/vegalite/assemble';
import { captureFrameScene } from '../src/vegalite/interactions/frame-scene';
import { captureMorphScene, morphAxisFields, morphValueChannels, morphValueFields } from '../src/vegalite/interactions/scene-motion';

const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4'];
const SALES = QUARTERS.flatMap((Quarter, index) => [
    { Quarter, Region: 'North', Sales: [42, 51, 47, 60][index] },
    { Quarter, Region: 'South', Sales: [38, 35, 44, 41][index] },
    { Quarter, Region: 'East', Sales: [25, 31, 28, 33][index] },
]);
const SALES_TYPES = { Quarter: 'Category', Region: 'Category', Sales: 'Amount' };

const chart = (chartType: string, encodings: Record<string, string>) => ({
    data: { values: SALES },
    semantic_types: SALES_TYPES,
    chart_spec: {
        chartType,
        title: 'Chart',
        encodings: Object.fromEntries(Object.entries(encodings).map(([channel, field]) => [channel, { field }])),
        baseSize: { width: 280, height: 200 },
    },
});

const GROUPED = chart('Grouped Bar Chart', { x: 'Quarter', y: 'Sales', group: 'Region' });
const STACKED = chart('Stacked Bar Chart', { x: 'Quarter', y: 'Sales', color: 'Region' });
const ACROSS = chart('Stacked Bar Chart', { y: 'Quarter', x: 'Sales', color: 'Region' });

async function scenesOf(input: object): Promise<{ morph: MorphScene; parts: readonly FramePart[] }> {
    const { spec } = vegaLiteStages(input as never);
    const identity = { fields: spec._interactionSemantics?.identityFields ?? [], candidates: spec._interactionSemantics?.identityCandidates ?? [] };
    const view = new vega.View(vega.parse(compile(spec).spec), { renderer: 'none' });
    await view.runAsync();
    return {
        morph: captureMorphScene(view, identity, { x: 0, y: 0 }, morphValueChannels(spec), undefined, morphValueFields(spec)),
        parts: captureFrameScene(view, { x: 0, y: 0 }, { width: 400, height: 300 }, morphAxisFields(spec))!.parts,
    };
}

const linear = (t: number) => t;
const tickOf = (parts: readonly FramePart[], value: number) =>
    parts.findIndex((part) => part.key?.startsWith('axis-tick|Sales') && part.axis?.value === value);
const centreY = (part: FramePart, pose: FramePose) => part.y + part.height / 2 + pose.dy;

describe('a value axis on the scale its bars are drawn on', () => {
    it('squashes with the bars when they turn', async () => {
        const from = await scenesOf(STACKED);
        const to = await scenesOf(ACROSS);
        const plan = planMorph(from.morph, to.morph, linear)!;
        expect(plan.axes?.squash).toBeDefined();
        const poses = planFrames(from.parts, to.parts, plan.drawn, plan.windows, linear, plan.axes);
        const { base } = plan.axes!.squash!.from;
        // Halfway through the squash, the first of three stages.
        const t = 1 / 6;
        const scale = plan.axes!.squash!.from.scale(t);
        expect(scale).toBeGreaterThan(0.4);
        expect(scale).toBeLessThan(0.6);
        const index = tickOf(from.parts, 50);
        expect(index).toBeGreaterThanOrEqual(0);
        const tick = from.parts[index]!;
        const rest = tick.y + tick.height / 2 - base;
        expect(centreY(tick, poses(t).from[index]!) - base).toBeCloseTo(rest * scale, 0);
        // The tallest bar's top has come down by the same share as the tick.
        const tops = plan.shapes.map((shape) => Math.min(...shape.points(t).map(([, y]) => y)));
        const restTops = plan.shapes.map((shape) => Math.min(...shape.points(0).map(([, y]) => y)));
        const tallest = restTops.indexOf(Math.min(...restTops));
        expect((tops[tallest]! - base) / (restTops[tallest]! - base)).toBeCloseTo(scale, 5);
    });

    it('stays drawn while its bars squash or grow, and hides while they lie flat', async () => {
        const from = await scenesOf(STACKED);
        const to = await scenesOf(ACROSS);
        const plan = planMorph(from.morph, to.morph, linear)!;
        const poses = planFrames(from.parts, to.parts, plan.drawn, plan.windows, linear, plan.axes);
        const ruleOf = (parts: readonly FramePart[], value: number) =>
            parts.findIndex((part) => (part.key?.startsWith('axis-tick|Sales') || part.key?.startsWith('axis-grid|Sales')) && part.axis?.value === value);
        const fromRule = ruleOf(from.parts, 100);
        const toRule = ruleOf(to.parts, 100);
        expect(fromRule).toBeGreaterThanOrEqual(0);
        expect(toRule).toBeGreaterThanOrEqual(0);
        for (const t of [0.05, 0.15, 0.3]) expect(poses(t).from[fromRule]!.opacity).toBe(1);
        for (const t of [0.4, 0.5, 0.6, 0.9]) expect(poses(t).from[fromRule]!.opacity).toBe(0);
        for (const t of [0.1, 0.4, 0.6]) expect(poses(t).to[toRule]!.opacity).toBe(0);
        for (const t of [0.7, 0.85, 0.95]) expect(poses(t).to[toRule]!.opacity).toBe(1);
    });

    it('squashes its line with the bars when they turn', async () => {
        const from = await scenesOf(STACKED);
        const to = await scenesOf(ACROSS);
        const plan = planMorph(from.morph, to.morph, linear)!;
        const poses = planFrames(from.parts, to.parts, plan.drawn, plan.windows, linear, plan.axes);
        const squash = plan.axes!.squash!;
        const fromLine = from.parts.findIndex((part) => part.key?.startsWith('axis-domain|') && part.axis?.direction === 'y');
        const toLine = to.parts.findIndex((part) => part.key?.startsWith('axis-domain|') && part.axis?.direction === 'x');
        expect(fromLine).toBeGreaterThanOrEqual(0);
        expect(toLine).toBeGreaterThanOrEqual(0);
        const y = from.parts[fromLine]!;
        const t = 1 / 6;
        const pose = poses(t).from[fromLine]!;
        expect(pose.height).toBeCloseTo(y.height * squash.from.scale(t), 5);
        expect(y.y + pose.dy + pose.height).toBeCloseTo(squash.from.base + (y.y + y.height - squash.from.base) * squash.from.scale(t), 5);
        expect(pose.opacity).toBe(1);
        const x = to.parts[toLine]!;
        const grow = 5 / 6;
        const grown = poses(grow).to[toLine]!;
        expect(grown.width).toBeCloseTo(x.width * squash.to.scale(grow), 5);
        expect(x.x + grown.dx).toBeCloseTo(squash.to.base + (x.x - squash.to.base) * squash.to.scale(grow), 5);
        expect(grown.opacity).toBe(1);
        expect(poses(2 / 3).to[toLine]!.width).toBeLessThan(x.width * 0.1);
        expect(poses(1).to[toLine]!.width).toBeCloseTo(x.width, 5);
    });

    it('stands each value between where the two charts draw it, as far as the bars have moved', async () => {
        const from = await scenesOf(GROUPED);
        const to = await scenesOf(STACKED);
        const plan = planMorph(from.morph, to.morph, linear)!;
        const poses = planFrames(from.parts, to.parts, plan.drawn, plan.windows, linear, plan.axes);
        // A value the stacked chart ticks and the grouped one does not.
        const value = to.parts.filter((part) => part.key?.startsWith('axis-tick|Sales')).map((part) => part.axis!.value!)
            .find((candidate) => tickOf(from.parts, candidate) < 0 && candidate > 0)!;
        expect(value).toBeDefined();
        const index = tickOf(to.parts, value);
        const tick = to.parts[index]!;
        const fromTicks = from.parts.filter((part) => part.key?.startsWith('axis-tick|Sales'));
        const [a, b] = [fromTicks[0], fromTicks[fromTicks.length - 1]];
        const fromAt = (v: number) => {
            const ya = a!.y + a!.height / 2;
            const yb = b!.y + b!.height / 2;
            return ya + ((v - a!.axis!.value!) * (yb - ya)) / (b!.axis!.value! - a!.axis!.value!);
        };
        const t = 0.25;
        const weight = plan.axes!.weight(t, 'y');
        expect(weight).toBeGreaterThan(0);
        expect(weight).toBeLessThan(1);
        const expected = fromAt(value) + (tick.y + tick.height / 2 - fromAt(value)) * weight;
        expect(centreY(tick, poses(t).to[index]!)).toBeCloseTo(expected, 0);
        expect(centreY(tick, poses(1).to[index]!)).toBeCloseTo(tick.y + tick.height / 2, 5);
        expect(poses(1).to[index]!.opacity).toBe(1);
        expect(poses(0).to[index]!.opacity).toBe(0);
    });

    it('stands every axis part where the chart draws it at either end', async () => {
        const pairs = [[STACKED, ACROSS], [ACROSS, STACKED], [GROUPED, STACKED], [STACKED, GROUPED]] as const;
        for (const [a, b] of pairs) {
            const from = await scenesOf(a);
            const to = await scenesOf(b);
            const plan = planMorph(from.morph, to.morph, linear)!;
            const poses = planFrames(from.parts, to.parts, plan.drawn, plan.windows, linear, plan.axes);
            for (const [pose, part] of poses(0).from.map((p, i) => [p, from.parts[i]!] as const)) {
                if (!part.axis) continue;
                expect(Math.abs(pose.dx) + Math.abs(pose.dy)).toBeLessThan(1e-6);
                if (part.key?.startsWith('axis-label|')) expect(pose.opacity).toBeCloseTo(1, 9);
            }
            for (const [pose, part] of poses(1).to.map((p, i) => [p, to.parts[i]!] as const)) {
                if (!part.axis) continue;
                expect(Math.abs(pose.dx) + Math.abs(pose.dy)).toBeLessThan(1e-6);
                if (part.key?.startsWith('axis-label|')) expect(pose.opacity).toBeCloseTo(1, 9);
            }
        }
    });
});

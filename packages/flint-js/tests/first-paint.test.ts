import { describe, expect, it } from 'vitest';
import { parse, View } from 'vega';
import {
    captureScene,
    injectSceneMotion,
    SCENE_ENTER_SIGNAL,
    SCENE_FROM_SIGNAL,
    SCENE_ORDER_SIGNAL,
    SCENE_REVEAL_SIGNAL,
    SCENE_T_SIGNAL,
    seedReveal,
} from '../src/vegalite/interactions/scene-motion';
import { INTERACTION_KEY } from '../src/vegalite/interactions/stores';
import { resetSceneMoves, sceneMoves } from '../src/vegalite/interactions/motion-transform';
import { itemProgress, planOrder } from '../src/interactive/motion-plan';
import { givesOrder } from '../src/core/type-registry';
import { revealOf, validateTransition } from '../src/interactive/transition';

const rows = [{ k: 'a', v: 10, s: 0, e: 10 }, { k: 'b', v: 30, s: 10, e: 40 }, { k: 'c', v: 20, s: 0, e: 20 }];

function chart(mark: Record<string, any>, scales: Record<string, any>[] = []): Record<string, any> {
    return {
        width: 300,
        height: 100,
        data: [{ name: 'rows', values: rows, transform: [{ type: 'formula', as: INTERACTION_KEY, expr: 'datum.k' }] }],
        scales: [
            { name: 'x', type: 'band', domain: ['a', 'b', 'c'], range: 'width' },
            { name: 'y', type: 'linear', domain: [0, 40], range: 'height' },
            ...scales,
        ],
        marks: [{ name: 'marks', from: { data: 'rows' }, ...mark }],
    };
}

const bars = chart({
    type: 'rect',
    encode: { update: { x: { scale: 'x', field: 'k' }, width: { scale: 'x', band: 1 }, y: { scale: 'y', field: 'e' }, y2: { scale: 'y', field: 's' } } },
});

const items = (view: View): Record<string, any> => Object.fromEntries(
    (view.scenegraph() as any).root.items[0].items[0].items.map((item: any) => [item.datum.k, item]),
);

async function mounted(spec: Record<string, any>, options: Parameters<typeof injectSceneMotion>[2] = {}): Promise<View> {
    const copy = JSON.parse(JSON.stringify(spec));
    injectSceneMotion(copy, [], options);
    const view = new View(parse(copy), { renderer: 'none' });
    expect(seedReveal(view)).toBe(true);
    await view.runAsync();
    return view;
}

describe('a first paint', () => {
    it('starts every bar with no extent and grows a stack as one, toward zero', async () => {
        const view = await mounted(bars, { valueChannels: { rect: 'y' } });
        expect(items(view).b).toMatchObject({ y: 100, height: 0 });

        view.signal(SCENE_ENTER_SIGNAL, 0.5);
        await view.runAsync();
        expect(items(view).a).toMatchObject({ y: 87.5, height: 12.5 });
        expect(items(view).b).toMatchObject({ y: 50, height: 37.5 });

        view.signal(SCENE_FROM_SIGNAL, null).signal(SCENE_ENTER_SIGNAL, 1);
        await view.runAsync();
        expect(items(view).b).toMatchObject({ y: 0, height: 75 });
        expect(items(view).b.opacity ?? 1).toBe(1);
    });

    it('grows a bar on a scale without zero from its lower end', async () => {
        const spec = chart({
            type: 'rect',
            encode: { update: { y: { scale: 'x', field: 'k' }, height: { scale: 'x', band: 1 }, x: { scale: 'span', field: 's' }, x2: { scale: 'span', field: 'e' } } },
        }, [{ name: 'span', type: 'linear', domain: [100, 140], zero: false, range: 'width' }]);
        spec.data[0].values = rows.map((row) => ({ ...row, s: row.s + 100, e: row.e + 100 }));
        const view = await mounted(spec);
        expect(items(view).b).toMatchObject({ x: 75, width: 0 });
        view.signal(SCENE_ENTER_SIGNAL, 0.5);
        await view.runAsync();
        expect(items(view).b).toMatchObject({ x: 75, width: 112.5 });
    });

    it('grows a dot from no size where it stands, and fades a mark with nothing to grow', async () => {
        const dots = await mounted(chart({
            type: 'symbol',
            encode: { update: { x: { scale: 'x', field: 'k', band: 0.5 }, y: { scale: 'y', field: 'v' }, size: { value: 100 } } },
        }));
        expect(items(dots).a).toMatchObject({ x: 50, y: 75, size: 0 });
        dots.signal(SCENE_ENTER_SIGNAL, 0.5);
        await dots.runAsync();
        expect(items(dots).a).toMatchObject({ x: 50, y: 75, size: 50 });
        expect(items(dots).a.opacity ?? 1).toBe(1);

        const labels = await mounted(chart({
            type: 'text',
            encode: { update: { x: { scale: 'x', field: 'k', band: 0.5 }, y: { scale: 'y', field: 'v' }, text: { field: 'v' }, opacity: { value: 1 } } },
        }));
        expect(items(labels).a.opacity).toBe(0);
        labels.signal(SCENE_ENTER_SIGNAL, 0.5);
        await labels.runAsync();
        expect(items(labels).a).toMatchObject({ y: 75, opacity: 0.5 });
    });

    it('fades in a mark that states no opacity of its own', async () => {
        const labels = await mounted(chart({
            type: 'text',
            encode: { update: { x: { scale: 'x', field: 'k', band: 0.5 }, y: { scale: 'y', field: 'v' }, text: { field: 'v' } } },
        }));
        expect(items(labels).a.opacity).toBe(0);
        labels.signal(SCENE_ENTER_SIGNAL, 0.5);
        await labels.runAsync();
        expect(items(labels).a.opacity).toBe(0.5);
        labels.signal(SCENE_ENTER_SIGNAL, 1);
        await labels.runAsync();
        expect(items(labels).a.opacity).toBe(1);
    });

    it('sweeps a wedge open from the start of its scale', async () => {
        const view = await mounted(chart({
            type: 'arc',
            encode: {
                update: {
                    x: { value: 50 }, y: { value: 50 }, outerRadius: { value: 40 },
                    startAngle: { scale: 'theta', field: 's' }, endAngle: { scale: 'theta', field: 'e' },
                },
            },
        }, [{ name: 'theta', type: 'linear', domain: [0, 40], range: [0, 4] }]), { valueChannels: { arc: 'theta' } });
        expect(items(view).b).toMatchObject({ startAngle: 0, endAngle: 0 });
        view.signal(SCENE_ENTER_SIGNAL, 0.5);
        await view.runAsync();
        expect(items(view).b).toMatchObject({ startAngle: 0.5, endAngle: 2 });
    });

    it('reveals a line along its index axis through its clip, and leaves the line itself alone', async () => {
        const spec = chart({
            type: 'line',
            encode: { update: { x: { scale: 'x', field: 'k', band: 0.5 }, y: { scale: 'y', field: 'v' } } },
        });
        const copy = JSON.parse(JSON.stringify(spec));
        injectSceneMotion(copy, [], { revealPaths: true });
        expect(copy.marks[0].clip.path.signal).toContain(SCENE_REVEAL_SIGNAL);
        const view = new View(parse(copy), { renderer: 'none' });
        seedReveal(view);
        await view.runAsync();
        expect(items(view).a.opacity ?? 1).toBe(1);
        const clip = async (): Promise<string> => (await view.toSVG()).match(/<clipPath[^>]*><path d="([^"]+)"/)?.[1] ?? '';
        expect(await clip()).toBe('M0,-100000H0V100000H0Z');
        view.signal(SCENE_ENTER_SIGNAL, 0.5).signal(SCENE_REVEAL_SIGNAL, 0.5);
        await view.runAsync();
        expect(await clip()).toBe('M0,-100000H150V100000H0Z');
        view.signal(SCENE_FROM_SIGNAL, null).signal(SCENE_REVEAL_SIGNAL, null);
        await view.runAsync();
        expect(await clip()).toBe('M-100000,-100000H100000V100000H-100000Z');
    });

    it('keeps the boolean clip of a line when the chart does not reveal', () => {
        const copy = JSON.parse(JSON.stringify(chart({
            type: 'line',
            encode: { update: { x: { scale: 'x', field: 'k', band: 0.5 }, y: { scale: 'y', field: 'v' } } },
        })));
        injectSceneMotion(copy);
        expect(copy.marks[0].clip.path).toBeUndefined();
    });

    it('starts each item at its place in the order', async () => {
        const view = await mounted(bars, { valueChannels: { rect: 'y' } });
        view.signal(SCENE_ORDER_SIGNAL, planOrder('k', ['a', 'b', 'c'], true)).signal(SCENE_ENTER_SIGNAL, 0.5);
        await view.runAsync();
        expect(items(view).a.height).toBeCloseTo(25);
        expect(items(view).b.height).toBeCloseTo(37.5);
        expect(items(view).c.height).toBe(0);
    });
});

describe('the order of arrival', () => {
    it('gives each group the next part of the stage', () => {
        const order = planOrder('region', ['Asia', 'Europe', 'Asia', 'Africa'], true)!;
        expect(order.starts).toEqual({ Asia: 0, Europe: 1 / 3, Africa: 2 / 3 });
        expect(itemProgress(0.5, order, { region: 'Asia' })).toBe(1);
        expect(itemProgress(0.5, order, { region: 'Europe' })).toBeCloseTo(0.5);
        expect(itemProgress(0.5, order, { region: 'Africa' })).toBe(0);
    });

    it('spreads a wave so the last item ends with the stage', () => {
        const order = planOrder('year', [2000, 2001, 2002, 2003, 2004], false)!;
        expect(order.starts['2000']).toBe(0);
        expect(order.starts['2004'] + order.span).toBeCloseTo(1);
        expect(itemProgress(1, order, { year: 2004 })).toBe(1);
        expect(itemProgress(0.2, order, { year: 2004 })).toBe(0);
    });

    it('is nothing for fewer than two values, and an item off the order follows the stage', () => {
        expect(planOrder('k', ['a', 'a'], true)).toBeUndefined();
        expect(itemProgress(0.4, null, { k: 'a' })).toBe(0.4);
        expect(itemProgress(0.4, planOrder('k', ['a', 'b'], true), { k: 'z' })).toBe(0.4);
    });

    it('reads an order from dates, ranks and bins, and from nothing else', () => {
        expect(['Date', 'Year', 'YearMonth', 'Rank', 'Range'].every(givesOrder)).toBe(true);
        expect(['Country', 'Category', 'Amount', 'Duration', 'Unknown'].some(givesOrder)).toBe(false);
    });
});

describe('the reveal option', () => {
    it('belongs to the chart and reads as how the first paint shows', () => {
        expect(validateTransition('chart', { reveal: true }, true)).toEqual({ reveal: true });
        expect(validateTransition('chart', { reveal: { by: 'Region' }, duration: 500 }, true)).toEqual({ reveal: { by: 'Region' }, duration: 500 });
        expect(() => validateTransition('preset', { reveal: true })).toThrow(/reveal/);
        expect(() => validateTransition('chart', { reveal: 'yes' as never }, true)).toThrow(/reveal/);
        expect(revealOf({ reveal: true })).toEqual({});
        expect(revealOf({ reveal: { by: 'Region' } })).toEqual({ by: 'Region' });
        expect(revealOf({ reveal: false })).toBeUndefined();
        expect(revealOf(false)).toBeUndefined();
        expect(revealOf({ duration: 300 })).toBeUndefined();
    });
});

describe('what a change moves', () => {
    it('says whether an item that stays is drawn differently', async () => {
        const staying = (raised = 0) => [{ k: 'a', v: 10, s: 0, e: 10 + raised }, { k: 'c', v: 20, s: 0, e: 20 + raised }];
        const copy = JSON.parse(JSON.stringify(bars));
        injectSceneMotion(copy, []);
        const view = new View(parse(copy), { renderer: 'none' });
        await view.runAsync();

        resetSceneMoves(view);
        view.signal(SCENE_FROM_SIGNAL, captureScene(view)).signal(SCENE_T_SIGNAL, 0);
        view.data('rows', staying());
        await view.runAsync();
        expect(sceneMoves(view)).toBe(false);

        resetSceneMoves(view);
        view.signal(SCENE_FROM_SIGNAL, captureScene(view)).signal(SCENE_T_SIGNAL, 0);
        view.data('rows', staying(5));
        await view.runAsync();
        expect(sceneMoves(view)).toBe(true);
    });
});

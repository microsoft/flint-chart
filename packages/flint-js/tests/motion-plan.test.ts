import { describe, expect, it } from 'vitest';
import { rgbToOklab } from '../src/core/value-colors';
import { CROSS_FADE, identityOf, mixRgb, ONE_STAGE, planStages, stageAt, through, valueOrder } from '../src/interactive/motion-plan';
import { transitionDuration, transitionEasing, validateTransition } from '../src/interactive/transition';

describe('valueOrder', () => {
    it('puts numbers and dates in their order and leaves anything else as the data brings it', () => {
        expect(valueOrder([2010, 2000, 2005])).toEqual([2000, 2005, 2010]);
        expect(valueOrder(['2024-03-01', '2024-01-01'])).toEqual(['2024-01-01', '2024-03-01']);
        expect(valueOrder([new Date(2020, 0, 1), new Date(2019, 0, 1)])).toEqual([new Date(2019, 0, 1), new Date(2020, 0, 1)]);
        expect(valueOrder(['Q2', 'Q1', 'Q4'])).toEqual(['Q2', 'Q1', 'Q4']);
    });
});

describe('identityOf', () => {
    it('joins the identity fields of a row', () => {
        expect(identityOf({ country: 'Chile', year: 2020, value: 3 }, ['country', 'year'])).toBe('Chile|2020');
    });

    it('names nothing when a field is missing or there are no fields', () => {
        expect(identityOf({ country: 'Chile' }, ['country', 'year'])).toBeUndefined();
        expect(identityOf({ country: null }, ['country'])).toBeUndefined();
        expect(identityOf({ value: Number.NaN }, ['value'])).toBeUndefined();
        expect(identityOf({ country: 'Chile' }, [])).toBeUndefined();
    });
});

describe('mixRgb', () => {
    it('mixes in OKLab and rounds each channel', () => {
        expect(mixRgb([0, 0, 0], [255, 255, 255], 0.5)).toBe('rgb(99,99,99)');
        expect(mixRgb([10, 20, 30], [10, 20, 30], 0.3)).toBe('rgb(10,20,30)');
        expect(mixRgb([0, 0, 0], [255, 100, 51], 0)).toBe('rgb(0,0,0)');
        expect(mixRgb([0, 0, 0], [255, 100, 51], 1)).toBe('rgb(255,100,51)');
    });

    it('keeps the way from red to blue as light as its ends', () => {
        const lightness = (rgb: string) => rgbToOklab(Object.fromEntries(['r', 'g', 'b'].map((key, index) => [key, Number(rgb.match(/\d+/g)![index])])) as { r: number; g: number; b: number; a: number })[0];
        const red = lightness('rgb(214,39,40)');
        const blue = lightness('rgb(31,119,180)');
        for (const t of [0.25, 0.5, 0.75]) {
            expect(lightness(mixRgb([214, 39, 40], [31, 119, 180], t))).toBeGreaterThanOrEqual(Math.min(red, blue) - 0.005);
        }
    });
});

describe('stageAt', () => {
    it('splits the clock into equal stages, each ending at its boundary', () => {
        expect(stageAt(0, 2)).toEqual({ index: 0, local: 0 });
        expect(stageAt(0.25, 2)).toEqual({ index: 0, local: 0.5 });
        expect(stageAt(0.5, 2)).toEqual({ index: 0, local: 1 });
        expect(stageAt(0.75, 2)).toEqual({ index: 1, local: 0.5 });
        expect(stageAt(1, 2)).toEqual({ index: 1, local: 1 });
        expect(stageAt(1 / 3, 3)).toEqual({ index: 0, local: 1 });
        expect(stageAt(0.5, 3).index).toBe(1);
        expect(stageAt(1, 3)).toEqual({ index: 2, local: 1 });
    });
});

describe('the windows of a change of chart', () => {
    it('leave over the first quarter and arrive over the last in one stage', () => {
        expect(through(ONE_STAGE.leave, 0)).toBe(0);
        expect(through(ONE_STAGE.leave, 0.125)).toBe(0.5);
        expect(through(ONE_STAGE.leave, 0.9)).toBe(1);
        expect(through(ONE_STAGE.arrive, 0.5)).toBe(0);
        expect(through(ONE_STAGE.arrive, 0.875)).toBe(0.5);
        expect(through(ONE_STAGE.arrive, 1)).toBe(1);
    });

    it('run over the whole change in a cross-fade, and a window of no length is a step', () => {
        expect(through(CROSS_FADE.leave, 0.3)).toBeCloseTo(0.3);
        expect(through([0.5, 0.5], 0.4)).toBe(0);
        expect(through([0.5, 0.5], 0.5)).toBe(1);
    });
});

describe('planStages', () => {
    const all = { leaving: true, moving: true, arriving: true };

    it('gives the move the duration and each fade half of it', () => {
        expect(planStages(300, { leaving: false, moving: true, arriving: false }).duration).toBe(300);
        expect(planStages(300, all).duration).toBe(600);
        expect(planStages(300, { leaving: true, moving: true, arriving: false }).duration).toBe(450);
        expect(planStages(300, { leaving: true, moving: false, arriving: true }).duration).toBe(300);
        expect(planStages(300, { leaving: false, moving: false, arriving: true }).duration).toBe(150);
    });

    it('runs leave, move and arrive in order, each in its own time', () => {
        const stages = planStages(300, all, undefined);
        expect(stages.at(0)).toEqual({ leave: 0, move: 0, arrive: 0 });
        expect(stages.at(0.25)).toEqual({ leave: 1, move: 0, arrive: 0 });
        expect(stages.at(0.5).move).toBeCloseTo(0.5);
        expect(stages.at(0.75)).toEqual({ leave: 1, move: 1, arrive: 0 });
        expect(stages.at(1)).toEqual({ leave: 1, move: 1, arrive: 1 });
    });

    it('holds a stage a change does not have at its end', () => {
        const stages = planStages(300, { leaving: false, moving: true, arriving: false });
        expect(stages.at(0)).toEqual({ leave: 1, move: 0, arrive: 1 });
        expect(stages.at(1)).toEqual({ leave: 1, move: 1, arrive: 1 });
    });

    it('never leaves the plot idle when rows only arrive', () => {
        const stages = planStages(300, { leaving: false, moving: false, arriving: true });
        expect(stages.at(0.5).arrive).toBeCloseTo(0.5);
    });

    it('runs the stages together over exactly the duration when linear', () => {
        const stages = planStages(1000, all, 'linear');
        expect(stages.duration).toBe(1000);
        expect(stages.at(0.5)).toEqual({ leave: 0.5, move: 0.5, arrive: 0.5 });
    });

    it('squeezes the stages into the duration when asked to fit', () => {
        const stages = planStages(120, all, undefined, true);
        expect(stages.duration).toBe(120);
        expect(stages.at(0.25)).toEqual({ leave: 1, move: 0, arrive: 0 });
    });
});

describe('transition options', () => {
    it('reads false as a jump and lets a transition leave its duration out', () => {
        expect(validateTransition('test', false)).toEqual({ duration: 0 });
        expect(validateTransition('test', { easing: 'linear' })).toEqual({ easing: 'linear' });
        expect(validateTransition('test', {})).toEqual({});
        expect(() => validateTransition('test', { duration: -1 })).toThrow(/duration/);
        expect(() => validateTransition('test', 300 as never)).toThrow(/duration/);
    });

    it('takes the first transition named, false included', () => {
        expect(transitionDuration(undefined, false, { duration: 800 })).toBe(0);
        expect(transitionDuration({ duration: 120 }, false)).toBe(120);
        expect(transitionEasing(false, { duration: 800, easing: 'linear' })).toBe('ease-in-out');
    });
});

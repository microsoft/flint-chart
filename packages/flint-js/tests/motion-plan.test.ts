import { describe, expect, it } from 'vitest';
import { arrivingShown, identityOf, leavingShown, mixRgb, planStages, stageAt } from '../src/interactive/motion-plan';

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
    it('mixes each channel and rounds it', () => {
        expect(mixRgb([0, 0, 0], [255, 100, 51], 0.5)).toBe('rgb(128,50,26)');
        expect(mixRgb([10, 20, 30], [10, 20, 30], 0.3)).toBe('rgb(10,20,30)');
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

describe('parts with no counterpart in a change of chart', () => {
    it('leave over the first quarter and arrive over the last', () => {
        expect(leavingShown(0)).toBe(1);
        expect(leavingShown(0.125)).toBe(0.5);
        expect(leavingShown(0.25)).toBe(0);
        expect(leavingShown(0.9)).toBe(0);
        expect(arrivingShown(0.5)).toBe(0);
        expect(arrivingShown(0.875)).toBe(0.5);
        expect(arrivingShown(1)).toBe(1);
    });
});

describe('planStages', () => {
    const all = { leaving: true, moving: true, arriving: true };

    it('runs leave, move and arrive in order', () => {
        const stages = planStages(300, all, 'linear');
        expect(stages.at(0)).toEqual({ leave: 0, move: 0, arrive: 0 });
        expect(stages.at(1)).toEqual({ leave: 1, move: 1, arrive: 1 });
    });

    it('holds a stage a change does not have at its end', () => {
        const stages = planStages(300, { leaving: false, moving: true, arriving: false });
        expect(stages.at(0)).toEqual({ leave: 1, move: 0, arrive: 1 });
        expect(stages.at(1)).toEqual({ leave: 1, move: 1, arrive: 1 });
    });

    it('finishes leaving before the move starts and the move before arriving starts', () => {
        const stages = planStages(300, all);
        const samples = Array.from({ length: 101 }, (_, index) => stages.at(index / 100));
        for (const { leave, move, arrive } of samples) {
            if (move > 0) expect(leave).toBe(1);
            if (arrive > 0) expect(move).toBe(1);
        }
    });
});

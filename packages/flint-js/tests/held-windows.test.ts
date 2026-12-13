import { describe, expect, it } from 'vitest';
import { keepsWindow, rowsContinue, windowAxisRole } from '../src/interactive/held-windows';

const IDENTITY = ['Country'];
const FIELDS = ['Country', 'Output', 'Region'];
const rows2024 = [
    { Country: 'Japan', Output: 42, Region: 'Asia' },
    { Country: 'India', Output: 61, Region: 'Asia' },
    { Country: 'Poland', Output: 52, Region: 'Europe' },
];

describe('rowsContinue', () => {
    it('continues when every element keeps its values', () => {
        expect(rowsContinue(rows2024, rows2024.map((row) => ({ ...row })), IDENTITY, FIELDS)).toBe(true);
    });

    it('replaces when an element present on both sides changes a value', () => {
        const rows2016 = rows2024.map((row) => row.Country === 'Japan' ? { ...row, Output: 41 } : row);
        expect(rowsContinue(rows2024, rows2016, IDENTITY, FIELDS)).toBe(false);
    });

    it('continues when rows are appended', () => {
        expect(rowsContinue(rows2024, [...rows2024, { Country: 'Chile', Output: 20, Region: 'Americas' }], IDENTITY, FIELDS)).toBe(true);
    });

    it('continues when rows are dropped', () => {
        expect(rowsContinue(rows2024, rows2024.slice(0, 2), IDENTITY, FIELDS)).toBe(true);
    });

    it('reads an element with several rows by all of them, so a row added to it changes it', () => {
        const before = [{ Country: 'Japan', Output: 20 }, { Country: 'Japan', Output: 22 }];
        expect(rowsContinue(before, [...before].reverse(), IDENTITY, ['Output'])).toBe(true);
        expect(rowsContinue(before, [...before, { Country: 'Japan', Output: 5 }], IDENTITY, ['Output'])).toBe(false);
    });

    it('compares dates by their time', () => {
        const before = [{ Day: new Date(Date.UTC(2024, 0, 1)), Price: 3 }];
        const after = [{ Day: new Date(Date.UTC(2024, 0, 1)), Price: 3 }, { Day: new Date(Date.UTC(2024, 0, 2)), Price: 4 }];
        expect(rowsContinue(before, after, ['Day'], ['Day', 'Price'])).toBe(true);
    });

    it('without an identity, continues only when every earlier row is among the later ones', () => {
        const before = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
        expect(rowsContinue(before, [...before, { x: 5, y: 6 }], [], ['x', 'y'])).toBe(true);
        expect(rowsContinue(before, [{ x: 1, y: 2 }, { x: 3, y: 5 }], [], ['x', 'y'])).toBe(false);
    });
});

describe('keepsWindow', () => {
    it('reads a time or place axis as an index and a linear or log axis as a value axis', () => {
        expect(windowAxisRole('time')).toBe('index');
        expect(windowAxisRole('utc')).toBe('index');
        expect(windowAxisRole('geo')).toBe('index');
        expect(windowAxisRole('linear')).toBe('value');
        expect(windowAxisRole('log')).toBe('value');
    });

    it('keeps a window on an index axis while it lies inside the new range, whatever the rows', () => {
        expect(keepsWindow(['index'], { inside: true, continues: false })).toBe(true);
        expect(keepsWindow(['index'], { inside: false, continues: true })).toBe(false);
    });

    it('keeps a window on a value axis only while the rows continue', () => {
        expect(keepsWindow(['value'], { inside: true, continues: true })).toBe(true);
        expect(keepsWindow(['value'], { inside: true, continues: false })).toBe(false);
        expect(keepsWindow(['index', 'value'], { inside: true, continues: false })).toBe(false);
    });
});

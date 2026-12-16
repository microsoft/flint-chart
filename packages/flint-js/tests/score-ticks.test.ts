// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

// Ticks on Score and integer axes come from the planned ruler at the house's density, never from a
// fixed list of every point, and every list of ticks Flint states carries its count, so a house's
// axis tickCount cannot thin it (a 1–4 scale under nyt read `1 · 4`).

import { describe, expect, it } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';
import { resolveTickConstraint } from '../src/core/field-semantics';

/** The axis labels as drawn, by axis. */
async function drawnLabels(spec: any): Promise<{ x: string[]; y: string[] }> {
    const svg = await new View(parse(compile(spec).spec), { renderer: 'none' }).toSVG();
    const out = { x: [] as string[], y: [] as string[] };
    for (const part of svg.split(/<g class="mark-group role-axis"/).slice(1)) {
        const which = part.match(/aria-label="([XY])-axis/)?.[1];
        if (!which) continue;
        const block = part.match(/role-axis-label"[^>]*>([^]*?)<\/g>/)?.[1] ?? '';
        const texts = [...block.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)]
            .filter((match) => !/opacity="0"/.test(match[1]) && match[2] !== '').map((match) => match[2]);
        out[which === 'X' ? 'x' : 'y'].push(...texts);
    }
    return out;
}

const OUTCOMES = ['Accept', 'Borderline', 'Reject'];

/** A review table: per-paper means of 1–4 and 1–3 scores, or the scores themselves. */
function reviews(round: boolean) {
    return Array.from({ length: 120 }, (_, index) => {
        const rating = 1 + ((index * 7) % 10) / 3;
        const soundness = 1 + ((index * 5) % 7) / 3;
        return {
            rating: round ? Math.round(rating) : rating,
            soundness: round ? Math.round(soundness) : soundness,
            outcome: OUTCOMES[index % 3],
        };
    });
}

function scatter(rows: any[], x: [number, number], y: [number, number], theme: string | undefined, canvas = { width: 600, height: 400 }) {
    return assembleVegaLite({
        data: { values: rows },
        semantic_types: {
            rating: { semanticType: 'Score', intrinsicDomain: x },
            soundness: { semanticType: 'Score', intrinsicDomain: y },
            outcome: 'Category',
        },
        chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'rating', y: 'soundness', color: 'outcome' }, canvasSize: canvas },
        ...(theme ? { theme_spec: theme } : {}),
    } as any);
}

const whole = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));

describe('Score axis ticks', () => {
    it.each([undefined, 'nyt', 'powerbi-light'])('names every point of a 1–4 and a 1–3 scale of means (%s)', async (theme) => {
        const labels = await drawnLabels(scatter(reviews(false), [1, 4], [1, 3], theme));
        for (const point of whole(1, 4)) expect(labels.x, labels.x.join(' ')).toContain(point);
        for (const point of whole(1, 3)) expect(labels.y, labels.y.join(' ')).toContain(point);
    });

    it.each([undefined, 'nyt', 'powerbi-light'])('names every point of a 1–5 rating on an axis with room (%s)', async (theme) => {
        const labels = await drawnLabels(scatter(reviews(true).map((row, i) => ({ ...row, rating: 1 + (i % 5) })), [1, 5], [1, 3], theme));
        expect(labels.x).toEqual(whole(1, 5));
    });

    it('steps a 0–20 score on a small chart in whole numbers sparser than one, both ends named', async () => {
        const rows = reviews(true).map((row, i) => ({ ...row, rating: (i * 3) % 21 }));
        for (const theme of [undefined, 'nyt']) {
            const { x } = await drawnLabels(scatter(rows, [0, 20], [1, 3], theme, { width: 260, height: 200 }));
            const ticks = x.map(Number);
            expect(ticks.every(Number.isInteger), x.join(' ')).toBe(true);
            expect(ticks.length).toBeLessThan(21);
            expect(ticks[1] - ticks[0]).toBeGreaterThan(1);
            expect([ticks[0], ticks[ticks.length - 1]]).toEqual([0, 20]);
        }
    });

    it('holds a Score to whole steps only where it takes whole points of a whole scale', () => {
        expect(resolveTickConstraint('Score', [1, 5], [1, 2, 5])).toEqual({ integersOnly: true, minStep: 1 });
        // Means of ratings, a fractional scale, a 0–1 score: any value in range, so no whole-step floor.
        expect(resolveTickConstraint('Score', [1, 5], [1, 2.5, 4])).toBeUndefined();
        expect(resolveTickConstraint('Score', [0.5, 4.5], [1, 2])).toBeUndefined();
        expect(resolveTickConstraint('Score', [0, 1], [0, 1])).toBeUndefined();
        // Integer types always step in whole units, and no type fixes the ticks themselves.
        expect(resolveTickConstraint('Count', [0, 10], [0.5, 3])).toEqual({ integersOnly: true, minStep: 1 });
    });

    it('never prints a fractional tick on a short-ranged Count axis', async () => {
        const rows = Array.from({ length: 12 }, (_, i) => ({ k: i * 1.7, n: 1 + (i % 3) }));
        for (const theme of [undefined, 'nyt']) {
            const spec = assembleVegaLite({
                data: { values: rows }, semantic_types: { k: 'Number', n: 'Count' },
                chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'k', y: 'n' }, canvasSize: { width: 300, height: 400 } },
                ...(theme ? { theme_spec: theme } : {}),
            } as any);
            const { y } = await drawnLabels(spec);
            expect(y.length).toBeGreaterThanOrEqual(2);
            expect(y.every((label) => Number.isInteger(Number(label))), y.join(' ')).toBe(true);
        }
    });

    it('names an evenly observed axis at the house density, first and last observation kept', async () => {
        const rows = Array.from({ length: 13 }, (_, step) => ({ step, low: 100 - step, high: 100 + step * 3 }));
        const spec = assembleVegaLite({
            data: { values: rows }, semantic_types: { step: 'Number', low: 'Number', high: 'Number' },
            chart_spec: { chartType: 'Range Area Chart', encodings: { x: 'step', y: 'low', y2: 'high' }, canvasSize: { width: 400, height: 300 } },
            theme_spec: 'nyt',
        } as any) as any;
        const { x } = await drawnLabels(spec);
        expect(x[0]).toBe('0');
        expect(x[x.length - 1]).toBe('12');
        // A sparse house: about three intervals, not every one of the thirteen observations.
        expect(x.length).toBeLessThanOrEqual(5);
    });
});

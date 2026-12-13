import { describe, expect, it } from 'vitest';
import { canonicalUpdateOp, type ChartUpdateOp, type UpdateTarget } from '../src/core/interaction-contracts';
import { mapOpTargets, type OpTargetResolver } from '../src/vegalite/interactions/runtime';

const mark = (country: string, output: number): UpdateTarget => ({
    visual: { kind: 'mark', role: 'external-selection' },
    elements: [{ value: { Country: country, Output: output } }],
} as unknown as UpdateTarget);
const twoMarks: UpdateTarget = {
    visual: { kind: 'mark', role: 'external-selection' },
    elements: [{ value: { Country: 'Japan' } }, { value: { Country: 'India' } }],
} as unknown as UpdateTarget;
const japan = { select: { key: { Country: 'Japan' } } } as unknown as UpdateTarget;

/** Resolves a target to Japan's mark as the new rows draw it, and records how it was asked. */
function newRows(output = 42): { resolve: OpTargetResolver; asked: { oneMark: boolean }[] } {
    const asked: { oneMark: boolean }[] = [];
    return {
        asked,
        resolve: (target, how) => {
            asked.push(how);
            return 'select' in target || ('elements' in target && (target.elements[0]!.value as any).Country === 'Japan') ? mark('Japan', output) : null;
        },
    };
}

const note = canonicalUpdateOp({ op: 'set-annotation', target: mark('Japan', 41), value: { text: 'Japan' } } as unknown as ChartUpdateOp);
const enclosure = { op: 'annotate-enclosure', name: 'asia', value: { targets: [mark('Japan', 41), mark('Peru', 12)] } } as unknown as ChartUpdateOp;
const style = { op: 'set-style', targets: [mark('Japan', 41)], value: { state: 'emphasized' } } as unknown as ChartUpdateOp;
const freeform = {
    op: 'set-freeform-overlay',
    name: 'ghost',
    value: { body: [{ type: 'svg', content: '<g/>' }, { type: 'clone', targets: [mark('Japan', 41)] }] },
} as unknown as ChartUpdateOp;

describe('the targets an op carries', () => {
    it('are each resolved again, a note as its one mark, so a held note follows its element to new rows', () => {
        const { resolve, asked } = newRows();
        const walked = mapOpTargets(note, resolve) as any;
        expect(note.op).toBe('annotate-text');
        expect(walked.target.elements[0].value).toEqual({ Country: 'Japan', Output: 42 });
        expect(asked).toEqual([{ oneMark: true }]);
    });

    it('cover a style, an enclosure and a freeform overlay, each target asked for as a set of marks', () => {
        const { resolve, asked } = newRows();
        expect((mapOpTargets(style, resolve) as any).targets[0].elements[0].value.Output).toBe(42);
        expect((mapOpTargets(enclosure, resolve) as any).value.targets.map((target: any) => target.elements[0].value.Output)).toEqual([42]);
        const body = (mapOpTargets(freeform, resolve) as any).value.body;
        expect(body[0]).toEqual({ type: 'svg', content: '<g/>' });
        expect(body[1].targets[0].elements[0].value.Output).toBe(42);
        expect(asked.every((how) => !how.oneMark)).toBe(true);
    });

    it('report each target with what it found, and leave out an op with nothing left to draw', () => {
        const reports: [unknown, unknown][] = [];
        const nothing: OpTargetResolver = () => null;
        expect(mapOpTargets(note, nothing, (given, found) => reports.push([given, found]))).toBeNull();
        expect(mapOpTargets(enclosure, nothing)).toBeNull();
        expect(mapOpTargets(style, nothing)).toBeNull();
        expect(mapOpTargets({ ...(style as any), targets: [] }, nothing)).toEqual({ ...(style as any), targets: [] });
        expect(reports).toEqual([[(note as any).target, null]]);
    });

    it('keep a held target that finds nothing when the resolver hands it back, so it lights again when it returns', () => {
        const keep: OpTargetResolver = (target) => target;
        expect(mapOpTargets(note, keep)).toEqual(note);
        expect(mapOpTargets(enclosure, keep)).toEqual(enclosure);
    });

    it('never anchor a note to a set, nor to a target that resolves to several marks', () => {
        const where = canonicalUpdateOp({ op: 'annotate-text', target: { select: { where: { field: 'Country', oneOf: ['Japan'] } } }, value: { text: 'x' } } as unknown as ChartUpdateOp);
        const { resolve, asked } = newRows();
        expect(mapOpTargets(where, resolve)).toBeNull();
        expect(asked).toEqual([]);
        expect(mapOpTargets({ ...(note as any), target: japan }, () => twoMarks)).toBeNull();
    });

    it('pass every other op through as it is', () => {
        const viewport = { op: 'set-viewport', value: { x: [0, 1] } } as unknown as ChartUpdateOp;
        const cleared = { op: 'annotate-text', target: japan, value: null } as unknown as ChartUpdateOp;
        expect(mapOpTargets(viewport, () => null)).toBe(viewport);
        expect(mapOpTargets(cleared, () => null)).toBe(cleared);
    });
});

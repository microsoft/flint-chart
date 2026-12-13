import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { TEST_GENERATORS } from '../src/test-data';
import { vlGetTemplateDef } from '../src/vegalite/templates';
import { openVegaLiteSession } from '../src/vegalite/assemble';
import { shapeInteractiveVega, structureOf } from '../src/vegalite/interactive';
import { describeFilterFields, sameFilterValue } from '../src/interactive/filter-controls';
import { generatedInput } from './generated-inputs';

/** The filter steps whose rows a chart draws only when built again; the list may only shrink. */
const KNOWN = new URL('./fixtures/filter-rebuilds.json', import.meta.url);
const CASES_PER_TYPE = 2;
const THEMES = [undefined, 'economist', 'nyt'];
const STEPS = 2;

/**
 * Every sampled chart, filtered by the first field its control would offer, where some step
 * between that field's values draws a chart built differently from the one mounted. A field that
 * holds one value mounts on its first; any other mounts on every row.
 */
function rebuilds(): string[] {
    const found: string[] = [];
    const taken = new Map<string, number>();
    for (const [section, generate] of Object.entries(TEST_GENERATORS as Record<string, () => any[]>)) {
        let cases: any[] = [];
        try {
            cases = generate();
        } catch {
            continue;
        }
        for (const testCase of cases) {
            if (!vlGetTemplateDef(testCase.chartType) || (taken.get(testCase.chartType) ?? 0) >= CASES_PER_TYPE) continue;
            taken.set(testCase.chartType, (taken.get(testCase.chartType) ?? 0) + 1);
            for (const theme of THEMES) {
                const plain = generatedInput(testCase, theme);
                const field = describeFilterFields(plain, {}).find((descriptor) => descriptor.widget !== 'range' && descriptor.values.length > STEPS);
                if (!field) continue;
                const input = field.required ? { ...plain, options: { ...plain.options, versionFields: [field.field] } } : plain;
                const session = openVegaLiteSession(input);
                if ((session.spec._viewports ?? []).length > 0) continue;
                const setup = {
                    input, interactions: [], enableSemanticUpdates: true, viewports: [], filtersRows: true, replan: session.replan,
                    allRows: session.spec.data?.values ?? [],
                };
                const rows = (plain.data.values ?? []) as Record<string, unknown>[];
                const built = (shown: readonly Record<string, unknown>[]): string =>
                    structureOf(shapeInteractiveVega(session.replan({ rows: shown }), setup).vegaSpec);
                const holding = (value: unknown): string => built(rows.filter((row) => sameFilterValue(row[field.field], value)));
                const name = `${section} | ${testCase.title} | ${theme ?? 'none'} | ${field.field}${field.required ? ' (one value)' : ''}`;
                try {
                    const mounted = field.required ? holding(field.values[0]) : structureOf(shapeInteractiveVega(session, setup).vegaSpec);
                    const steps = field.values.slice(field.required ? 1 : 0, (field.required ? 1 : 0) + STEPS);
                    if (steps.some((value) => holding(value) !== mounted)) found.push(name);
                    // A filter that is cleared comes back to the chart every row mounts.
                    if (!field.required && built(rows) !== mounted) found.push(`${name} | every row again`);
                } catch (error) {
                    found.push(`${name} | fails: ${(error as Error).message}`);
                }
            }
        }
    }
    return found.sort();
}

describe('a filtered chart', () => {
    // A filter changes the values a chart is drawn with far more often than what it is built of,
    // so most steps swap the rows in place. The steps known to build the chart again are listed;
    // set UPDATE_FILTER_REBUILDS=1 to write the list again once a fix shortens it.
    it('swaps its rows in place, apart from the steps known to build it again', () => {
        const found = rebuilds();
        if (process.env.UPDATE_FILTER_REBUILDS) writeFileSync(KNOWN, `${JSON.stringify(found, null, 2)}\n`);
        const known: string[] = existsSync(KNOWN) ? JSON.parse(readFileSync(KNOWN, 'utf8')) : [];
        expect({ newRebuilds: found.filter((entry) => !known.includes(entry)), nowInPlace: known.filter((entry) => !found.includes(entry)) })
            .toEqual({ newRebuilds: [], nowInPlace: [] });
    }, 300_000);
});

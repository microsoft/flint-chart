// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it, vi } from 'vitest';
import { assembleVegaLite } from '../src/vegalite/assemble';
import { validateChart } from '../src/validate';
import { CHART_UPDATE_OPS, type ChartAssemblyInput, type ChartUpdateOp } from '../src';

vi.mock('../src/vegalite/assemble', async (original) => {
    const actual = await original<typeof import('../src/vegalite/assemble')>();
    return { ...actual, assembleVegaLite: vi.fn(actual.assembleVegaLite) };
});

const anyChart = {
    data: { values: [{ a: 1, b: 2 }] },
    chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b' } },
} as ChartAssemblyInput;
const errorsOf = (value: unknown) => validateChart(anyChart, 'vegalite', { updates: value }).errors;
const message = (value: unknown): string | undefined => errorsOf(value)[0]?.message;

describe('validateChart updates: shape', () => {
    it('accepts an empty list and a list of well-formed layers', () => {
        expect(errorsOf([])).toEqual([]);
        expect(errorsOf([
            { id: 'agent', ops: [{ op: 'set-style', targets: [], value: { state: 'normal' } }] },
            { id: 'note', ops: [{ op: 'annotate-text', target: { select: { key: { a: 1 } } }, value: { text: 'x' } }] },
        ])).toEqual([]);
    });

    it('still reads the deprecated set-annotation, with a warning to write annotate-text', () => {
        const op = { op: 'set-annotation', target: { select: { key: { a: 1 } } }, value: { text: 'x' } };
        const result = validateChart(anyChart, 'vegalite', { updates: [{ id: 'note', ops: [op] }] });
        expect(result.errors).toEqual([]);
        expect(result.updates![0].ops[0]).toMatchObject({ op: 'set-annotation', deprecated: 'annotate-text' });
        expect(result.warnings).toContainEqual(expect.objectContaining({ severity: 'warning', code: 'deprecated_op' }));
        expect(CHART_UPDATE_OPS).not.toContain('set-annotation');
    });

    it('accepts a well-formed op of every name the contract lists', () => {
        const target = { select: { key: { a: 1 } } };
        const ops = [
            { op: 'set-style', targets: [target], value: { state: 'emphasized' } },
            { op: 'annotate-text', target, value: null },
            { op: 'annotate-region', name: 'r', value: { x: [0, 1], text: 'Recovery' } },
            { op: 'annotate-reference', name: 'avg', value: { y: 1, text: 'Average' } },
            { op: 'annotate-enclosure', name: 'e', value: { targets: [target], shape: 'hull' } },
            { op: 'set-viewport', axes: 'x', value: { x: [0, 1] } },
            { op: 'set-order', scope: 'category', field: 'a', values: [2, 1] },
            { op: 'set-overlay', name: 'line', value: null },
            { op: 'set-freeform-overlay', name: 'shape', value: { coordinateSpace: 'plot', body: [] } },
            { op: 'set-data', source: 'main', value: { rows: [] } },
        ];
        expect(ops.map((op) => op.op)).toEqual([...CHART_UPDATE_OPS]);
        expect(errorsOf([{ id: 'all', ops }])).toEqual([]);
    });

    it('names the first missing or malformed field of an op, with its shape', () => {
        expect(message([{ id: 'a', ops: [{ op: 'annotate-text', foo: 1 }] }])).toBe(
            'updates[0] (a).ops[0]: annotate-text has a missing or malformed "target". Shape: { op, target: UpdateTarget, value: { text, anchor?: \'segment\' | \'point\', highlight?: \'none\' | \'light\' | \'strong\' | \'exclusive\', style?: { fontSize?, fontWeight?, color? }, highlightStyle?: { color?, width? } } | null }. A target is { select: { key: { field: value } } }: this op acts on one mark, so it takes a key, not a where.',
        );
        expect(message([{ id: 'a', ops: [{ op: 'annotate-text', annotations: [{ kind: 'rule', x: '2022-12-01' }] }] }]))
            .toContain('missing or malformed "target"');
        expect(message([{ id: 'a', ops: [{ op: 'set-style', targets: [{ region: 'East' }], value: {} }] }]))
            .toContain('set-style has a missing or malformed "targets"');
        expect(message([{ id: 'a', ops: [{ op: 'set-viewport', axes: 'time', value: {} }] }]))
            .toContain('set-viewport has a missing or malformed "axes"');
    });

    it('returns one invalid_updates error that names the first bad entry', () => {
        expect(errorsOf({})[0]).toMatchObject({ severity: 'error', code: 'invalid_updates' });
        expect(message({})).toBe('updates must be an array of { id, ops }.');
        expect(message([null])).toBe('updates[0]: expected an object with "id" and "ops".');
        expect(message([{ ops: [] }])).toBe('updates[0]: "id" must be a non-empty string.');
        expect(message([{ id: 'a' }])).toBe('updates[0] (a): "ops" must be an array.');
        expect(message([{ id: 'a', ops: [{ op: 'highlight' }] }]))
            .toMatch(/^updates\[0\] \(a\)\.ops\[0\]: unknown op "highlight"\. Known ops: set-style, .*set-data\.$/);
        expect(message([{ id: 'a', ops: [] }, { id: 'a', ops: [] }]))
            .toBe('updates[1]: duplicate id "a" (also used by updates[0]). One id holds one layer.');
    });

    it('makes the result invalid and checks no op of a malformed list', () => {
        const result = validateChart(anyChart, 'vegalite', { updates: [{ id: 'a', ops: [] }, { id: 'a', ops: [] }] });
        expect(result.valid).toBe(false);
        expect(result.updates).toBeUndefined();
    });

    it('assembles the chart once for the spec and its updates', () => {
        vi.mocked(assembleVegaLite).mockClear();
        validateChart(anyChart, 'vegalite', { updates: [{ id: 'a', ops: [{ op: 'set-style', targets: [], value: { state: 'normal' } }] }] });
        expect(assembleVegaLite).toHaveBeenCalledTimes(1);
    });

    it('ignores updates on a backend that does not run them', () => {
        const result = validateChart(anyChart, 'echarts', { updates: [{ id: 'a', ops: [] }] });
        expect(result.valid).toBe(true);
        expect(result.updates).toBeUndefined();
        expect(result.warnings).toContainEqual(expect.objectContaining({ severity: 'info', code: 'updates_ignored' }));
    });
});

describe('validateChart updates: each op on the chart', () => {
    const rows = [
        { month: '2022-10-01', spend: 0.81 },
        { month: '2022-11-01', spend: 0.85 },
        { month: '2022-12-01', spend: 0.87 },
        { month: '2023-01-01', spend: 0.95 },
    ];
    const line = (interactions: { type: string }[] = []): ChartAssemblyInput => ({
        data: { values: rows },
        semantic_types: { month: 'YearMonth', spend: 'Amount' },
        chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'month' }, y: { field: 'spend' } } },
        ...(interactions.length > 0 ? { interaction_spec: { interactions } } : {}),
    } as ChartAssemblyInput);
    const band = (encodings: unknown) => ({
        op: 'set-overlay', name: 'band',
        value: { mark: 'rect', role: 'band', data: { values: [{ start: '2022-11-30', end: '2023-01-01' }] }, encodings },
    }) as ChartUpdateOp;
    const only = (input: ChartAssemblyInput, op: ChartUpdateOp) => validateChart(input, 'vegalite', { updates: [{ id: 'u', ops: [op] }] }).updates![0].ops[0];

    it('reports an op that will not apply as a warning, and the spec stays valid', () => {
        const result = validateChart(line(), 'vegalite', { updates: [{ id: 'u', ops: [band({ x: 'start', x2: 'end' })] }] });
        expect(result.valid).toBe(true);
        expect(result.warnings).toContainEqual({
            severity: 'warning',
            code: 'update_not_applied',
            message: 'Update "u" will not apply overlay "band" (rect, 1 row): encodings.x must be { "field": "start" }, not "start".',
        });
    });

    it('rejects a shorthand overlay encoding and accepts the field form', () => {
        const shorthand = only(line(), band({ x: 'start', x2: 'end' }));
        expect(shorthand.ok).toBe(false);
        expect(shorthand.reason).toContain('{ "field": "start" }');
        expect(only(line(), band({ x: { field: 'start' }, x2: { field: 'end' } })).ok).toBe(true);
    });

    it('rejects an overlay value off the axis and a rule with x2', () => {
        const off = only(line(), {
            op: 'set-overlay', name: 'r',
            value: { mark: 'rule', role: 'reference', data: { values: [{ d: 'soon' }] }, encodings: { x: { field: 'd' } } },
        } as ChartUpdateOp);
        expect(off.reason).toContain('d = soon is not a value of the x axis');
        const rule = only(line(), {
            op: 'set-overlay', name: 'r',
            value: { mark: 'rule', role: 'reference', data: { values: [{ a: '2022-11-30', b: '2023-01-01' }] }, encodings: { x: { field: 'a' }, x2: { field: 'b' } } },
        } as ChartUpdateOp);
        expect(rule.reason).toContain('a rule overlay needs');
    });

    it('matches a note key against the rows, temporal values as dates', () => {
        const note = (key: Record<string, unknown>) => only(line(), {
            op: 'annotate-text', target: { select: { key } }, value: { text: 'Launch' },
        } as ChartUpdateOp);
        expect(note({ month: '2022-12-01' })).toMatchObject({ ok: true, text: 'note "Launch" at month = 2022-12-01' });
        expect(note({ month: '2022-12' }).ok).toBe(true);
        expect(note({ month: '2022-12-15' }).reason).toBe('no row has month = 2022-12-15.');
        expect(note({ region: 'East' }).reason).toContain('region is not a field the marks carry');
    });

    it('names a mark by the name the chart states for a computed column', () => {
        const calendar = {
            data: { values: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((day) => ({ Day: `2024-01-0${day}`, Commits: day })) },
            semantic_types: { Day: 'Date', Commits: 'Quantity' },
            chart_spec: { chartType: 'Calendar Heatmap', encodings: { x: 'Day', color: 'Commits' } },
        } as ChartAssemblyInput;
        const note = (key: Record<string, unknown>) => only(calendar, {
            op: 'annotate-text', target: { select: { key } }, value: { text: 'Release' },
        } as ChartUpdateOp);
        expect(note({ Day: '2024-01-05' }).ok).toBe(true);
        expect(note({ Day: '2024-02-05' }).reason).toBe('no row has Day = 2024-02-05.');
        expect(note({ Weekday: 'Fri' }).reason).toContain('key on week, weekday, Day, Commits.');
        expect(note({ Commits: 45 }).ok).toBe(true);
        expect(note({ weekday: 'Fri' }).ok).toBe(true);
    });

    it('names a folded chart\'s marks by the field its palette folds, under any theme', () => {
        const regions = Array.from({ length: 16 }, (_, index) => `Region ${String(index + 1).padStart(2, '0')}`);
        const bars = (theme?: string) => ({
            data: { values: ['Q1', 'Q2'].flatMap((quarter) => regions.map((region, index) => ({ Quarter: quarter, Region: region, Revenue: 100 - index * 5 }))) },
            semantic_types: { Quarter: 'Category', Region: 'Category', Revenue: 'Quantity' },
            chart_spec: { chartType: 'Grouped Bar Chart', encodings: { x: 'Quarter', y: 'Revenue', group: 'Region' } },
            ...(theme ? { theme_spec: theme } : {}),
        } as ChartAssemblyInput);
        const pie = {
            data: { values: regions.map((region, index) => ({ Region: region, Revenue: 100 - index * 5 })) },
            semantic_types: { Region: 'Category', Revenue: 'Quantity' },
            chart_spec: { chartType: 'Pie Chart', encodings: { color: 'Region', size: 'Revenue' } },
            theme_spec: 'economist',
        } as ChartAssemblyInput;
        const note = (input: ChartAssemblyInput, key: Record<string, unknown>) => only(input, {
            op: 'annotate-text', target: { select: { key } }, value: { text: 'Here' },
        } as ChartUpdateOp);
        for (const theme of [undefined, 'economist']) {
            expect(note(bars(theme), { Region: 'Region 16' }).ok).toBe(true);
            expect(note(bars(theme), { Region: 'Nowhere' }).reason).toBe('no row has Region = Nowhere.');
        }
        expect(note(bars('economist'), { __flintColorKey: 'Region 01' }).reason).toContain('key on Quarter, Revenue, Region.');
        expect(note(pie, { Region: 'Region 01' }).ok).toBe(true);
        expect(note(pie, { Region: 'Others (10)' }).ok).toBe(true);
        expect(note(pie, { Region: 'Region 16' }).reason)
            .toBe('Region = Region 16 has no mark of its own: the chart sums it into "Others (10)". Select Region = Others (10).');
        expect(note(bars('economist'), { Region: 'Others (10)' }).reason)
            .toBe('"Others (10)" is the key\'s name for the Region values past the palette, not a mark: each keeps its own Region. Select them by Region.');
    });

    it('reads a selector against the rows a chart draws from where its template builds them', () => {
        const ridgeline = {
            data: { values: Array.from({ length: 60 }, (_, index) => ({ Score: (index * 37) % 100, Group: index % 2 ? 'A' : 'B' })) },
            semantic_types: { Score: 'Quantity', Group: 'Category' },
            chart_spec: { chartType: 'Ridgeline Plot', encodings: { x: 'Score', y: 'Group' } },
        } as ChartAssemblyInput;
        const table = {
            data: { values: Array.from({ length: 50 }, (_, index) => ({ Employee: `Employee ${index + 1}`, Sales: 500 - index * 7 })) },
            semantic_types: { Employee: 'Category', Sales: 'Quantity' },
            chart_spec: { chartType: 'Bar Table', encodings: { y: 'Employee', x: 'Sales' } },
        } as ChartAssemblyInput;
        const note = (input: ChartAssemblyInput, key: Record<string, unknown>) => only(input, {
            op: 'annotate-text', target: { select: { key } }, value: { text: 'Here' },
        } as ChartUpdateOp);
        const drawn = (assembleVegaLite(ridgeline) as { data: { values: { Score: number }[] } }).data.values;
        const sample = drawn.find((row) => !Number.isInteger(row.Score))!.Score;
        expect(note(ridgeline, { Score: sample }).ok).toBe(true);
        expect(note(ridgeline, { Score: 123456 }).reason).toBe('no row has Score = 123456.');
        expect(note(table, { Employee: 'Employee 1' }).ok).toBe(true);
        expect(note(table, { Employee: 'Others (+31)' }).ok).toBe(true);
        expect(note(table, { Employee: 'Employee 50' }).reason).toBe('no row has Employee = Employee 50.');
    });

    it('names a histogram\'s bar by the field it bins, and a density curve\'s point by its measure', () => {
        const histogram = {
            data: { values: Array.from({ length: 60 }, (_, index) => ({ Score: (index * 37) % 100 })) },
            semantic_types: { Score: 'Quantity' },
            chart_spec: { chartType: 'Histogram', encodings: { x: 'Score' } },
        } as ChartAssemblyInput;
        const density = {
            data: { values: Array.from({ length: 60 }, (_, index) => ({ Score: (index * 37) % 100 })) },
            semantic_types: { Score: 'Quantity' },
            chart_spec: { chartType: 'Density Plot', encodings: { x: 'Score' } },
        } as ChartAssemblyInput;
        const note = (input: ChartAssemblyInput, key: Record<string, unknown>) => only(input, {
            op: 'annotate-text', target: { select: { key } }, value: { text: 'Here' },
        } as ChartUpdateOp);
        expect(note(histogram, { Score: 25 }).ok).toBe(true);
        expect(note(histogram, { Score: 5000 }).reason).toBe('no row has Score = 5000: Score runs from 0 to 99.');
        const enclose = (range: [number, number]) => only(histogram, {
            op: 'annotate-enclosure', name: 'e', value: { targets: [{ select: { where: { Score: { range } } } }], text: 'Here' },
        } as ChartUpdateOp);
        expect(enclose([20, 40]).ok).toBe(true);
        expect(enclose([200, 300]).reason).toContain('Score runs from 0 to 99.');
        expect(note(histogram, { __bin_start: 20 }).reason).toContain('key on Score.');
        expect(note(density, { Score: 21.5 }).ok).toBe(true);
        expect(note(density, { value: 21.5 }).reason).toContain('key on Score, density.');
    });

    it('needs a navigation interaction for a viewport', () => {
        const viewport = { op: 'set-viewport', axes: 'x', value: { x: ['2022-11-01', '2022-12-01'] } } as ChartUpdateOp;
        expect(only(line(), viewport).reason).toContain('add a navigate or brush-zoom interaction');
        expect(only(line([{ type: 'navigate' }]), viewport).ok).toBe(true);
    });

    it('checks a region\'s bounds and a reference line\'s value against the chart\'s axes, and an enclosure\'s targets against its rows', () => {
        const region = (value: unknown) => only(line(), { op: 'annotate-region', name: 'r', value } as ChartUpdateOp);
        expect(region({ x: ['2022-11-01', '2022-12-01'], text: 'Holidays' })).toMatchObject({ ok: true, text: 'region "r" over x 2022-11-01 to 2022-12-01, captioned "Holidays"' });
        expect(region({ x: ['2022-11-01', null] }).ok).toBe(true);
        expect(region({ x: ['2022-11-01'] }).reason).toContain('exactly two bounds');
        expect(region({ y: [0.8, 'high'] }).reason).toContain('is not a value of the y axis');
        const reference = (value: unknown) => only(line(), { op: 'annotate-reference', name: 'avg', value } as ChartUpdateOp);
        expect(reference({ y: 0.9, text: 'Average' })).toMatchObject({ ok: true, text: 'reference line "avg" at y 0.9, labelled "Average"' });
        expect(reference({ x: '2022-12-01' }).ok).toBe(true);
        expect(reference({ y: 'high' }).reason).toContain('is not a value of the y axis');
        expect(validateChart(line(), 'vegalite', { updates: [{ id: 'u', ops: [{ op: 'annotate-reference', name: 'avg', value: { x: '2022-12-01', y: 0.9 } }] }] }).errors[0]?.message)
            .toContain('annotate-reference has a missing or malformed "value"');
        const enclosure = (targets: unknown[]) => only(line(), { op: 'annotate-enclosure', name: 'e', value: { targets, text: 'Late year' } } as ChartUpdateOp);
        expect(enclosure([{ select: { where: { month: { in: ['2022-11-01', '2022-12-01'] } } } }]).ok).toBe(true);
        expect(enclosure([{ select: { key: { month: '2021-01-01' } } }]).reason).toContain('no row has');
        expect(enclosure([]).reason).toContain('names no targets');
        // set-annotation, the deprecated name of annotate-text, is checked alike.
        const note = (op: string) => only(line(), { op, target: { select: { key: { month: '2022-12-01' } } }, value: { text: 'Launch' } } as ChartUpdateOp);
        expect(note('annotate-text')).toMatchObject({ ok: true, text: note('set-annotation').text });
        expect(note('annotate-text').deprecated).toBeUndefined();
    });

    it('advises against a note that repeats a value the chart prints on its mark', () => {
        const bars = (theme?: string): ChartAssemblyInput => ({
            data: { values: [{ region: 'East', revenue: 55 }, { region: 'Online', revenue: 61 }] },
            semantic_types: { region: 'Category', revenue: 'Quantity' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'region' }, y: { field: 'revenue' } } },
            ...(theme ? { theme_spec: theme } : {}),
        } as ChartAssemblyInput);
        const note = (text: string, theme?: string) => validateChart(bars(theme), 'vegalite', {
            updates: [{ id: 'n', ops: [{ op: 'annotate-text', target: { select: { key: { region: 'Online' } } }, value: { text } }] }],
        });
        const repeated = note('Online leads: 61', 'nyt');
        expect(repeated.updates![0].ops[0]).toMatchObject({ ok: true });
        expect(repeated.updates![0].ops[0].advice).toContain('repeats revenue 61');
        expect(repeated.warnings).toContainEqual(expect.objectContaining({ severity: 'info', code: 'note_repeats_chart' }));
        expect(note('Overtook East in March', 'nyt').updates![0].ops[0].advice).toBeUndefined();
        // Without value labels the value is read off the axis, not printed.
        expect(note('Online leads: 61').updates![0].ops[0].advice).toBeUndefined();
    });

    it('reads a label printed with its unit (+61%) as printing the field it is computed from', () => {
        const input = {
            data: { values: [{ region: 'East', rise: 55 }, { region: 'Online', rise: 61 }] },
            semantic_types: { region: 'Category', rise: { semanticType: 'Percentage', unit: '%' } },
            theme_spec: { extends: 'nyt', annotation: { numberFormat: { signed: true } } },
            chart_spec: { chartType: 'Bar Chart', encodings: { y: { field: 'region' }, x: { field: 'rise' } }, chartProperties: { showValueLabels: true } },
        } as ChartAssemblyInput;
        const checked = validateChart(input, 'vegalite', {
            updates: [{ id: 'n', ops: [{ op: 'annotate-text', target: { select: { key: { region: 'Online' } } }, value: { text: '61' } }] }],
        });
        expect(checked.updates![0].ops[0].advice).toContain('repeats rise 61');
    });
});

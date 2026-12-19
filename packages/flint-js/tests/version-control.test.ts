// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { describeControls, fieldPlayer, filterControls, type FilterControlsDef } from '../src/interactive/filter-controls';
import { admitVersionControl } from '../src/interactive/version-control';
import { resolveInteractionSpec } from '../src/interactive/spec/resolve';
import { validateChart } from '../src/validate';
import type { ChartAssemblyInput } from '../src/core/types';
import type { InteractionContext } from '../src/core/interaction-contracts';

const YEARS = [2000, 2008, 2016, 2024];
const rows = YEARS.flatMap((Year, step) => ['India', 'Japan', 'Chile'].map((Country, at) => ({
    Year, Country, Region: at === 2 ? 'Americas' : 'Asia', Output: 10 * (at + 1) + 5 * step,
})));

const chart = (version: unknown = 'Year', values: Record<string, unknown>[] = rows): ChartAssemblyInput => ({
    data: { values },
    semantic_types: { Year: 'Year', Country: 'Country', Region: 'Category', Output: 'Amount' },
    chart_spec: {
        chartType: 'Bar Chart',
        encodings: { x: 'Country', y: 'Output', ...(version === null ? {} : { version }) },
        baseSize: { width: 300, height: 200 },
    },
}) as ChartAssemblyInput;

const context: InteractionContext = { chartType: 'Bar Chart', selected: [], available: [] };
const fromSpec = (options: Record<string, unknown>, id?: string) =>
    resolveInteractionSpec({ interactions: [{ type: 'filter-controls', ...(id ? { id } : {}), options }] } as never).interactions[0]!;
const admit = (input: ChartAssemblyInput, ...interactions: Parameters<typeof admitVersionControl>[1][number][]) =>
    admitVersionControl(input, interactions);
const rowsOf = (input: ChartAssemblyInput, definition: FilterControlsDef) => describeControls(input, definition, [definition]);

describe('the control a chart with a version field has without an entry', () => {
    it('is one filter-controls row that holds one version, plays and scrubs', () => {
        const { admitted, warnings } = admit(chart());
        expect(warnings).toEqual([]);
        expect(admitted).toHaveLength(1);
        const [definition] = admitted as FilterControlsDef[];
        expect(definition).toMatchObject({ id: 'filter-controls', preset: 'filter-controls', origin: 'baseline' });
        expect(rowsOf(chart(), definition!)).toMatchObject([{
            field: 'Year', widget: 'select', required: true, values: YEARS,
            play: { interval: 1000, loop: false }, scrub: true,
        }]);
    });

    it('starts on the version the chart draws', () => {
        const held = (input: ChartAssemblyInput) => (admit(input).admitted[0] as FilterControlsDef).filterControls.getFilters();
        expect(held(chart())).toEqual({ Year: { in: [2000] } });
        expect(held(chart({ field: 'Year', initial: 2016 }))).toEqual({ Year: { in: [2016] } });
    });

    it('lists the versions in their own order, not the data\'s', () => {
        const shuffled = chart('Year', [...rows].reverse());
        expect(rowsOf(shuffled, admit(shuffled).admitted[0] as FilterControlsDef)[0]!.values).toEqual(YEARS);
    });

    it('shows the rows of the version it is sent', () => {
        const [definition] = admit(chart()).admitted as FilterControlsDef[];
        definition!.filterControls.bindRows(rows);
        const update = definition!.handle({ field: 'Year', value: { in: [2016] } }, context);
        expect(update?.ops).toEqual([{ op: 'set-data', source: 'main', value: { rows: rows.filter((row) => row.Year === 2016) } }]);
    });

    it('is turned off by the defaults, whole or by name', () => {
        expect(admitVersionControl(chart(), [], false).admitted).toEqual([]);
        expect(admitVersionControl(chart(), [], { version: false }).admitted).toEqual([]);
        expect(admitVersionControl(chart(), [], { legend: false }).admitted).toHaveLength(1);
    });

    it('is absent where the chart states no version field, or one with a single value', () => {
        expect(admit(chart(null)).admitted).toEqual([]);
        expect(admit(chart('Year', rows.filter((row) => row.Year === 2000))).admitted).toEqual([]);
    });
});

describe('a filter-controls entry on a chart with a version field', () => {
    it('gains the version row after the fields it lists', () => {
        const { admitted, warnings } = admit(chart(), fromSpec({ fields: ['Region'] }));
        expect(warnings).toEqual([]);
        expect(admitted).toHaveLength(1);
        const [definition] = admitted as FilterControlsDef[];
        expect((definition as { origin?: string }).origin).toBe('spec');
        expect(rowsOf(chart(), definition!).map((row) => [row.field, row.required ?? false, !!row.play]))
            .toEqual([['Region', false, false], ['Year', true, true]]);
        expect(definition!.filterControls.getFilters()).toEqual({ Year: { in: [2000] } });
    });

    it('sets how the version row plays by listing the field', () => {
        const entry = fromSpec({ fields: [{ field: 'Year', label: 'Fiscal year', play: { interval: 400, loop: true } }, 'Region'] });
        const [definition] = admit(chart(), entry).admitted as FilterControlsDef[];
        expect(rowsOf(chart(), definition!)).toMatchObject([
            { field: 'Year', label: 'Fiscal year', required: true, play: { interval: 400, loop: true } },
            { field: 'Region' },
        ]);
    });

    it('keeps the row without a play button where play is false', () => {
        const [definition] = admit(chart(), fromSpec({ fields: [{ field: 'Year', play: false }] })).admitted as FilterControlsDef[];
        const [row] = rowsOf(chart(), definition!);
        expect(row).toMatchObject({ field: 'Year', required: true });
        expect(row).not.toHaveProperty('play');
    });

    it('starts on the chart\'s version, whatever the entry\'s initial says', () => {
        const entry = fromSpec({ fields: ['Year'], initial: { Year: { in: [2016] } } });
        const [definition] = admit(chart({ field: 'Year', initial: 2008 }), entry).admitted as FilterControlsDef[];
        expect(definition!.filterControls.getFilters()).toEqual({ Year: { in: [2008] } });
    });

    it('keeps a listed version row where the defaults turn the control off', () => {
        const listed = admitVersionControl(chart(), [fromSpec({ fields: ['Year'] })], { version: false });
        expect(rowsOf(chart(), listed.admitted[0] as FilterControlsDef).map((row) => row.field)).toEqual(['Year']);
        const other = admitVersionControl(chart(), [fromSpec({ fields: ['Region'] })], { version: false });
        expect(rowsOf(chart(), other.admitted[0] as FilterControlsDef).map((row) => row.field)).toEqual(['Region']);
    });

    it('joins the fields a filter picks for itself', () => {
        const [definition] = admit(chart(), filterControls()).admitted as FilterControlsDef[];
        const fields = rowsOf(chart(), definition!).map((row) => row.field);
        expect(fields[fields.length - 1]).toBe('Year');
        expect(fields.filter((field) => field === 'Year')).toHaveLength(1);
    });

    it('takes the field out of a highlight entry, which gets a row of its own', () => {
        const { admitted, warnings } = admit(chart(), fromSpec({ mode: 'highlight', fields: ['Year', 'Region'] }));
        expect(warnings).toEqual([{
            severity: 'warning', code: 'conflicting_interactions', field: 'Year',
            message: 'Interaction "filter-controls" highlights by "Year", the chart\'s version field, and the chart draws one version at a time. The field was left out of it.',
        }]);
        expect(admitted.map((definition) => definition.id)).toEqual(['filter-controls', 'version']);
        expect((admitted[0] as FilterControlsDef).filterControls.options.fields).toEqual(['Region']);
    });

    it('throws for a highlight definition made in code', () => {
        expect(() => admit(chart(), filterControls({ mode: 'highlight', fields: ['Year'] }))).toThrow('the chart\'s version field');
    });

    it('reports the conflict when the spec is validated', () => {
        const spec = { interactions: [{ type: 'filter-controls', options: { mode: 'highlight', fields: ['Year'] } }] } as never;
        const { warnings } = validateChart({ ...chart(), interaction_spec: spec }, 'vegalite');
        expect(warnings.filter((warning) => warning.code === 'conflicting_interactions')).toHaveLength(1);
    });

    it('leaves a chart with no version field as it was', () => {
        const filters = filterControls({ fields: ['Region'] });
        expect(admit(chart(null), filters).admitted).toEqual([filters]);
    });
});

describe('a field that plays', () => {
    it('is any field that holds one value', () => {
        const [scenario] = describeControls(chart(null), filterControls({ fields: [{ field: 'Year', all: false, play: true }] }));
        expect(scenario).toMatchObject({ field: 'Year', required: true, play: { interval: 1000, loop: false }, scrub: true });
    });

    it('names what is wrong with play', () => {
        expect(() => filterControls({ fields: [{ field: 'Year', play: { interval: 0 } }] })).toThrow('"play.interval" must be a positive number of milliseconds');
        expect(() => filterControls({ fields: [{ field: 'Year', play: { loop: 'yes' as never } }] })).toThrow('"play.loop" must be true or false');
        expect(() => filterControls({ fields: [{ field: 'Year', play: 'fast' as never }] })).toThrow('"play" must be true, false, or { interval?, loop? }');
    });

    it('waits the interval it is given between values', async () => {
        const waits: number[] = [];
        let held: unknown = 2000;
        const player = fieldPlayer({
            values: YEARS, current: () => held, step: (value) => { held = value; }, interval: 250,
            wait: (ms) => { waits.push(ms); return Promise.resolve(); },
        });
        await player.start();
        expect(waits).toEqual([250, 250, 250]);
    });

    it('holds the last value, jumps to the first and goes on until it is paused', async () => {
        const shown: [unknown, boolean][] = [];
        let held: unknown = 2016;
        const player = fieldPlayer({
            values: YEARS, current: () => held, loop: true, wait: () => Promise.resolve(),
            step: (value, jump) => {
                held = value;
                shown.push([value, jump]);
                if (shown.length === 5) player.stop();
            },
        });
        await player.start();
        expect(shown).toEqual([[2024, false], [2000, true], [2008, false], [2016, false], [2024, false]]);
        expect(player.playing).toBe(false);
    });
});

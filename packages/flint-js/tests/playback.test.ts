import { describe, expect, it } from 'vitest';
import { describeControls, fieldPlayer, filterControls, versionFieldsOf } from '../src/interactive/filter-controls';
import { admitPlayback, isPlayback, playback, playedFields } from '../src/interactive/playback';
import { composeInteractiveOptions } from '../src/interactive/spec/compose';
import { resolveInteractionSpec } from '../src/interactive/spec/resolve';
import { validateChart } from '../src/validate';
import type { ChartAssemblyInput } from '../src/core/types';
import type { InteractionContext } from '../src/core/interaction-contracts';

const YEARS = [2000, 2008, 2016, 2024];
const rows = YEARS.flatMap((Year, step) => ['India', 'Japan', 'Chile'].map((Country, at) => ({
    Year, Country, Output: 10 * (at + 1) + 5 * step,
})));

const chart = (chartType = 'Bar Chart', encodings: Record<string, string> = { x: 'Country', y: 'Output' }): ChartAssemblyInput => ({
    data: { values: rows },
    semantic_types: { Year: 'Year', Country: 'Country', Output: 'Amount' },
    chart_spec: { chartType, encodings, baseSize: { width: 300, height: 200 } },
}) as ChartAssemblyInput;

const context: InteractionContext = { chartType: 'Bar Chart', selected: [], available: [] };
const fromSpec = (options: Record<string, unknown>, id?: string) =>
    resolveInteractionSpec({ interactions: [{ type: 'playback', ...(id ? { id } : {}), options }] } as never).interactions[0]!;

describe('the playback entry', () => {
    it('resolves from the spec alone, with its defaults filled in', () => {
        const definition = fromSpec({ field: 'Year' });
        expect(definition.id).toBe('playback');
        expect(isPlayback(definition)).toBe(true);
        expect(playedFields([definition])).toEqual([{ field: 'Year', interval: 1000, loop: false, axes: 'shared' }]);
    });

    it('carries the interval, the loop and the axes it states', () => {
        const definition = fromSpec({ field: 'Year', interval: 400, loop: true, axes: 'independent' });
        expect(playedFields([definition])).toEqual([{ field: 'Year', interval: 400, loop: true, axes: 'independent' }]);
    });

    it('names the entry when an option is missing or wrong', () => {
        expect(() => resolveInteractionSpec({ interactions: [{ type: 'playback' }] } as never))
            .toThrow('interaction_spec.interactions[0] (playback): option "field" is required.');
        expect(() => fromSpec({ field: 'Year', interval: 0 })).toThrow('"interval" must be a positive number of milliseconds');
        expect(() => fromSpec({ field: 'Year', axes: 'free' })).toThrow('"axes" must be "shared" or "independent"');
        expect(() => fromSpec({ field: 'Year', loop: 'yes' })).toThrow('"loop" must be true or false');
        expect(() => fromSpec({ field: 'Year', reset: ['escape'] })).toThrow('retains no state');
    });

    it('holds one value of its field, which plays and scrubs', () => {
        const definition = playback({ field: 'Year', interval: 400, loop: true });
        const [descriptor, ...rest] = describeControls(chart(), definition, [definition]);
        expect(rest).toEqual([]);
        expect(descriptor).toMatchObject({
            field: 'Year', widget: 'select', required: true, values: YEARS,
            play: { interval: 400, loop: true }, scrub: true,
        });
    });

    it('tells the assembler its field holds versions of the same marks', () => {
        expect(versionFieldsOf(chart(), [playback({ field: 'Year' })])).toEqual(['Year']);
    });

    it('shows the rows of the value it is sent', () => {
        const definition = playback({ field: 'Year' });
        definition.filterControls.bindRows(rows);
        const update = definition.handle({ value: 2016 }, context);
        expect(definition.filterControls.getFilters()).toEqual({ Year: { in: [2016] } });
        expect(update?.ops).toEqual([{ op: 'set-data', source: 'main', value: { rows: rows.filter((row) => row.Year === 2016) } }]);
        expect(() => definition.handle({ year: 2016 } as never, context)).toThrow('expected { value } or { reset: true }');
    });

    it('starts on the value it is given', () => {
        expect(playback({ field: 'Year', initial: 2008 }).filterControls.getFilters()).toEqual({ Year: { in: [2008] } });
    });
});

describe('playing with an interval and a loop', () => {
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

describe('admitting playback', () => {
    const admit = (input: ChartAssemblyInput, ...options: Record<string, unknown>[]) =>
        admitPlayback(input, options.map((entry, at) => fromSpec(entry, `play-${at}`)));

    it('keeps an entry whose field has values to step through', () => {
        const { admitted, warnings } = admit(chart(), { field: 'Year' });
        expect(admitted).toHaveLength(1);
        expect(warnings).toEqual([]);
    });

    it('drops an entry for a field the data lacks, or one with a single value', () => {
        const missing = admit(chart(), { field: 'Month' });
        expect(missing.admitted).toEqual([]);
        expect(missing.warnings).toEqual([{
            severity: 'warning', code: 'unsupported_interaction', field: 'Month',
            message: 'Interaction "play-0" plays "Month", which the data does not have. The interaction was dropped.',
        }]);
        const single = admit({ ...chart(), data: { values: rows.filter((row) => row.Year === 2000) } }, { field: 'Year' });
        expect(single.warnings[0]?.message).toBe(
            'Interaction "play-0" plays "Year", which has one value, so there is nothing to step through. The interaction was dropped.');
    });

    it('drops an entry that plays the x field of a line', () => {
        const { admitted, warnings } = admit(chart('Line Chart', { x: 'Year', y: 'Output', color: 'Country' }), { field: 'Year' });
        expect(admitted).toEqual([]);
        expect(warnings[0]?.message).toBe(
            'Interaction "play-0" plays "Year", the x field of Line Chart: one value at a time leaves each series one point, which draws no line. The interaction was dropped.');
    });

    it('drops an entry whose field an earlier control holds', () => {
        const twice = admit(chart(), { field: 'Year' }, { field: 'Year' });
        expect(twice.admitted.map((definition) => definition.id)).toEqual(['play-0']);
        expect(twice.warnings).toEqual([{
            severity: 'warning', code: 'conflicting_interactions', field: 'Year',
            message: 'Interaction "play-1" plays "Year", which "play-0" already holds. The interaction was dropped.',
        }]);
        const filtered = admitPlayback(chart(), [filterControls({ fields: ['Year'] }), fromSpec({ field: 'Year' })]);
        expect(filtered.admitted.map((definition) => definition.id)).toEqual(['filter-controls']);
    });

    it('throws for a definition made in code', () => {
        expect(() => admitPlayback(chart(), [playback({ field: 'Month' })])).toThrow('which the data does not have');
    });

    it('leaves every other interaction as it was', () => {
        const filters = filterControls({ fields: ['Country'] });
        expect(admitPlayback(chart(), [filters]).admitted).toEqual([filters]);
    });
});

describe('playback where no interaction runs', () => {
    const spec = { interactions: [{ type: 'playback', options: { field: 'Year' } }] } as never;
    const message = 'Interactions are ignored: backend "echarts" does not run interactions, so the chart renders static. '
        + 'Playback of "Year" is dropped with them, so the chart draws every value of "Year" at once.';

    it('says at mount that the chart draws every value at once', () => {
        const composed = composeInteractiveOptions({ interaction_spec: spec }, { backend: 'echarts' });
        expect(composed.interactions).toEqual([]);
        expect(composed.warnings).toEqual([{ severity: 'info', code: 'interactions_ignored', message }]);
    });

    it('says so when the spec is validated', () => {
        const { warnings } = validateChart({ ...chart(), interaction_spec: spec }, 'echarts');
        expect(warnings.filter((warning) => warning.code === 'interactions_ignored')).toEqual([
            { severity: 'info', code: 'interactions_ignored', message },
        ]);
    });

    it('reports an entry the chart cannot honour when the spec is validated for Vega-Lite', () => {
        const dropped = { interactions: [{ type: 'playback', options: { field: 'Month' } }] } as never;
        const { warnings } = validateChart({ ...chart(), interaction_spec: dropped }, 'vegalite');
        expect(warnings.filter((warning) => warning.code === 'unsupported_interaction').map((warning) => warning.message)).toEqual([
            'Interaction "playback" plays "Month", which the data does not have. The interaction was dropped.',
        ]);
        expect(validateChart({ ...chart(), interaction_spec: spec }, 'vegalite').warnings
            .filter((warning) => /interaction/.test(warning.code))).toEqual([]);
    });
});

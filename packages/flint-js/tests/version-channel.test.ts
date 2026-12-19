import { describe, expect, it } from 'vitest';
import { assembleChartjs } from '../src/chartjs/assemble';
import { assembleECharts } from '../src/echarts/assemble';
import { assemblePlotly } from '../src/plotly/assemble';
import { chartVersions, drawnVersionInput } from '../src/core/versions';
import { describeControls, versionFieldsOf } from '../src/interactive/filter-controls';
import { playback } from '../src/interactive/playback';
import { validateChartInput } from '../src/validate';
import { assembleVegaLite, openVegaLiteSession, vegaLiteStages } from '../src/vegalite/assemble';
import type { ChartAssemblyInput } from '../src/core/types';

const YEARS = [2000, 2008, 2016, 2024];
const COUNTRIES = ['India', 'Japan', 'Chile'];
const rows = [...YEARS].reverse().flatMap((Year) => COUNTRIES.map((Country, at) => ({
    Year, Country, Output: 10 * (at + 1) + 5 * YEARS.indexOf(Year),
})));

const chart = (
    version: unknown = 'Year',
    encodings: Record<string, unknown> = { x: 'Country', y: 'Output' },
    values: readonly Record<string, unknown>[] = rows,
    chartType = 'Bar Chart',
): ChartAssemblyInput => ({
    data: { values },
    semantic_types: { Year: 'Year', Country: 'Country', Output: 'Amount', Scenario: 'Category' },
    chart_spec: { chartType, encodings: { ...encodings, ...(version === undefined ? {} : { version }) }, baseSize: { width: 300, height: 200 } },
}) as ChartAssemblyInput;

const drawnRows = (spec: any): Record<string, unknown>[] =>
    ([spec.data?.values, ...Object.values(spec.datasets ?? {})].filter(Array.isArray) as Record<string, unknown>[][])
        .sort((a, b) => b.length - a.length)[0] ?? [];
const yTop = (spec: any): number => spec.encoding.y.scale.domainMax;
const outputs = (spec: any): unknown[] => drawnRows(spec).map((row) => row.Output);

describe('the versions a chart states', () => {
    it('steps numbers and dates in their own order, and anything else as the data brings it', () => {
        expect(chartVersions({ version: 'Year' }, rows)?.values).toEqual(YEARS);
        const scenarios = ['Base', 'High', 'Low'].map((Scenario) => ({ Scenario, Output: 1 }));
        expect(chartVersions({ version: { field: 'Scenario' } }, scenarios)?.values).toEqual(['Base', 'High', 'Low']);
    });

    it('draws the first value unless the encoding names another', () => {
        expect(chartVersions({ version: 'Year' }, rows)).toMatchObject({ field: 'Year', drawn: 2000, axes: 'shared' });
        expect(chartVersions({ version: { field: 'Year', initial: 2016, axes: 'independent' } }, rows))
            .toMatchObject({ drawn: 2016, axes: 'independent' });
    });

    it('states nothing without the channel, or for a field the rows lack', () => {
        expect(chartVersions({ x: 'Country' }, rows)).toBeUndefined();
        expect(chartVersions({ version: 'Month' }, rows)).toBeUndefined();
    });
});

describe('a chart with a version field, drawn by Vega-Lite', () => {
    it('draws the rows of one version, the first by default', () => {
        expect(outputs(assembleVegaLite(chart()))).toEqual([10, 20, 30]);
        expect(outputs(assembleVegaLite(chart({ field: 'Year', initial: 2024 })))).toEqual([25, 35, 45]);
    });

    it('draws what the same chart draws for that version alone', () => {
        const alone = assembleVegaLite(chart(undefined, undefined, rows.filter((row) => row.Year === 2000)));
        expect(outputs(assembleVegaLite(chart()))).toEqual(outputs(alone));
        expect(assembleVegaLite(chart()).encoding.version).toBeUndefined();
    });

    it('holds the measure axis over every version, whichever is drawn', () => {
        const widest = yTop(assembleVegaLite(chart(undefined, undefined, rows.filter((row) => row.Year === 2024))));
        expect(yTop(assembleVegaLite(chart()))).toBe(widest);
        expect(yTop(assembleVegaLite(chart({ field: 'Year', initial: 2016 })))).toBe(widest);
    });

    it('lets the axis follow the version drawn when the encoding asks for independent axes', () => {
        const first = yTop(assembleVegaLite(chart(undefined, undefined, rows.filter((row) => row.Year === 2000))));
        const widest = yTop(assembleVegaLite(chart(undefined, undefined, rows.filter((row) => row.Year === 2024))));
        expect(first).toBeLessThan(widest);
        expect(yTop(assembleVegaLite(chart({ field: 'Year', axes: 'independent' })))).toBe(first);
    });

    it('releases an axis whose versions differ past what one axis can show, and says so', () => {
        const surge = rows.map((row) => (row.Year === 2024 ? { ...row, Output: row.Output * 1000 } : row));
        const spec = assembleVegaLite(chart('Year', undefined, surge));
        expect(yTop(spec)).toBe(yTop(assembleVegaLite(chart(undefined, undefined, surge.filter((row) => row.Year === 2000)))));
        expect(spec._warnings).toEqual(expect.arrayContaining([
            expect.objectContaining({ code: 'version_axis_follows', severity: 'info', channel: 'y', field: 'Output' }),
        ]));
    });

    it('aggregates each version on its own', () => {
        const doubled = [...rows, ...rows];
        const spec = assembleVegaLite(chart('Year', { x: 'Country', y: { field: 'Output', aggregate: 'sum' } }, doubled));
        expect(drawnRows(spec).map((row) => row.Output_sum)).toEqual([20, 40, 60]);
    });

    it('draws one version in each panel of a facet', () => {
        const kinds = rows.flatMap((row) => ['A', 'B'].map((Kind) => ({ ...row, Kind })));
        const spec = assembleVegaLite(chart('Year', { x: 'Country', y: 'Output', column: 'Kind' }, kinds));
        expect(drawnRows(spec)).toHaveLength(6);
        expect(new Set(drawnRows(spec).map((row) => String(row.Year)))).toEqual(new Set(['2000']));
    });

    it('keeps an unordered field in the order of the data', () => {
        const scenarios = ['Low', 'Base', 'High'].flatMap((Scenario, step) => COUNTRIES.map((Country, at) => ({
            Scenario, Country, Output: 10 * (at + 1) + 5 * step,
        })));
        expect(outputs(assembleVegaLite(chart('Scenario', undefined, scenarios)))).toEqual([10, 20, 30]);
    });

    it('plans a chart of one version as it plans the chart without the channel', () => {
        const alone = rows.filter((row) => row.Year === 2008);
        expect(vegaLiteStages(chart('Year', undefined, alone)).plan.versionAxes).toBeUndefined();
        expect(yTop(assembleVegaLite(chart('Year', undefined, alone)))).toBe(yTop(assembleVegaLite(chart(undefined, undefined, alone))));
    });
});

describe('a session over a chart with a version field', () => {
    it('measures the held spans once, and keeps them for other rows and another size', () => {
        const session = openVegaLiteSession(chart());
        expect(session.plan.versionAxes?.extents.y?.extent[1]).toBeGreaterThanOrEqual(45);
        const top = yTop(session.spec);
        const later = session.replan({ rows: rows.filter((row) => row.Year === 2024) });
        expect(outputs(later.spec)).toEqual([25, 35, 45]);
        expect(yTop(later.spec)).toBe(top);
        expect(later.plan.layoutsPlanned).toBeLessThanOrEqual(2);
        expect(session.replan({ size: { width: 420 } }).plan.versionAxes).toEqual(session.plan.versionAxes);
    });

    it('draws the version the chart states when the rows hold several', () => {
        const session = openVegaLiteSession(chart({ field: 'Year', initial: 2008 }));
        expect(outputs(session.replan({ rows }).spec)).toEqual([15, 25, 35]);
    });
});

describe('a chart with a version field, drawn by the other backends', () => {
    it('draws one version in ECharts, Chart.js and Plotly', () => {
        expect(assembleECharts(chart()).series.map((series: any) => series.data)).toEqual([[10, 20, 30]]);
        expect(assembleChartjs(chart()).data.datasets.map((set: any) => set.data)).toEqual([[10, 20, 30]]);
        expect(assemblePlotly(chart({ field: 'Year', initial: 2024 })).data.map((trace: any) => [...trace.y])).toEqual([[25, 35, 45]]);
    });

    it('hands a backend the rows of the version drawn, without the channel', () => {
        const input = drawnVersionInput(chart());
        expect(input.chart_spec.encodings).toEqual({ x: 'Country', y: 'Output' });
        expect(input.data.values).toHaveLength(3);
        expect(input.options?.versionFields).toEqual(['Year']);
    });
});

describe('checking a version encoding', () => {
    const check = (version: unknown, encodings?: Record<string, unknown>, chartType?: string) =>
        () => validateChartInput(chart(version, encodings, rows, chartType), 'vegalite');

    it('accepts the channel on any chart type that takes encodings', () => {
        expect(check('Year')).not.toThrow();
        expect(check({ field: 'Year', initial: 2016, axes: 'independent' })).not.toThrow();
        expect(check('Year', { x: 'Country', y: 'Output' }, 'Lollipop Chart')).not.toThrow();
    });

    it('refuses a field a channel draws', () => {
        expect(check('Country')).toThrow('chart_spec.encodings.version.field "Country" is also on encodings.x');
    });

    it('names what is wrong with the encoding', () => {
        expect(check(['Year', 'Country'])).toThrow('chart_spec.encodings.version must name one field');
        expect(check({ field: 'Year', axes: 'free' })).toThrow('chart_spec.encodings.version.axes must be "shared" or "independent"');
        expect(check({ field: 'Year', initial: 1999 })).toThrow('chart_spec.encodings.version.initial 1999 is not a value of "Year"');
        expect(check('Month')).toThrow('chart_spec.encodings.version.field "Month" does not exist in data.values');
    });
});

describe('a control on the field the channel names', () => {
    it('holds one value of it, as a field the chart needs to tell its rows apart', () => {
        const definition = playback({ field: 'Year' });
        const [descriptor] = describeControls(chart(), definition, [definition]);
        expect(descriptor).toMatchObject({ field: 'Year', required: true });
        expect(versionFieldsOf(chart(), [definition])).toEqual(['Year']);
    });
});

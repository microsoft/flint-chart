// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, expect, it } from 'vitest';
import { assembleVegaLite as assembleWithoutDecisions } from '../src';

/** Compiles with the theme's full decisions attached, which these tests read. */
const assembleVegaLite = (input: any): any => assembleWithoutDecisions({ ...input, options: { ...input.options, themeDecisions: true } });
import { resolveDisplayUnit, titleNamesUnit } from '../src/core/field-semantics';
import { validateChart } from '../src/validate';

const values = [
    { country: 'Peru', gain: 33.49 },
    { country: 'Iran', gain: 32.34 },
];

function bars(unit?: string, themed: boolean | Record<string, unknown> = true, semanticType = 'Duration'): any {
    return assembleVegaLite({
        data: { values },
        semantic_types: {
            country: 'Country',
            gain: unit ? { semanticType, unit } : semanticType,
        },
        chart_spec: {
            chartType: 'Bar Chart',
            encodings: { x: 'country', y: 'gain' },
            baseSize: { width: 400, height: 300 },
        },
        ...(themed ? { theme_spec: themed === true ? 'economist' : themed } : {}),
    } as any) as any;
}

describe('explicit unit display policy', () => {
    it('does not infer a visible unit from the semantic type', () => {
        const axis = bars()._theme.decisions.axes.y;
        expect(axis.unit).toBeUndefined();
        expect(axis.title.unit).toBeUndefined();
    });

    it('says a measurement unit once, in the title (here flat above the ruler), and leaves the ticks bare', () => {
        const spec = bars('kg', true, 'Quantity');
        const axis = spec._theme.decisions.axes.y;
        expect(axis.unit).toMatchObject({ text: 'kg', unlessTitled: true });
        // No headline: the title the house would set in the deck lies flat above its ruler instead.
        expect(axis.title).toMatchObject({ placement: 'flatAboveAxis', unit: 'kg' });
        const encoding = spec.encoding ?? spec.layer.find((layer: any) => layer.encoding?.y)?.encoding;
        expect(encoding.y.axis.labelExpr ?? '').not.toContain('kg');
        expect(encoding.y.axis.title ?? encoding.y.title).toBe('gain (kg)');
        expect(spec.title).toBeUndefined();
    });

    it('writes any declared unit in the title by default: a sign, a scale by its word, a time unit', () => {
        const house = { id: 'h', label: 'H' };
        const yOf = (spec: any) => (spec.encoding ?? spec.layer.find((layer: any) => layer.encoding?.y)?.encoding).y;
        const share = bars('%', house, 'Number');
        expect(yOf(share).title).toBe('gain (%)');
        expect(yOf(share).axis?.labelExpr ?? '').not.toContain('%');
        // A scale is the numbers' own where a theme draws them (1.4B), and the title's where none does.
        const millions = bars('m', house, 'Count');
        expect(yOf(millions).title ?? 'gain').toBe('gain');
        expect(millions._theme.decisions.axes.y.compact).toMatchObject({ multiplier: 1e6 });
        expect(yOf(bars('m', false, 'Count')).title).toBe('gain (millions)');
        expect(yOf(bars('ms', house, 'Duration')).title).toBe('gain (ms)');
    });

    it('moves the unit onto the ticks where no title is drawn: every tick for a sign, the last for a word', () => {
        const blank = (unit: string, type: string) => assembleVegaLite({
            data: { values }, semantic_types: { country: 'Country', gain: { semanticType: type, unit } },
            field_display_names: { gain: ' ' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'country', y: 'gain' }, baseSize: { width: 400, height: 300 } },
            theme_spec: { id: 'h', label: 'H' },
        } as any);
        const yOf = (spec: any) => (spec.encoding ?? spec.layer.find((layer: any) => layer.encoding?.y)?.encoding).y;
        const percent = yOf(blank('%', 'Number'));
        expect(percent.axis.labelExpr).toContain('"%"');
        expect(percent.axis.labelExpr).not.toContain('datum.index');
        // Zero carries no unit.
        expect(percent.axis.labelExpr).toContain('datum.value === 0');
        expect(yOf(blank('years', 'Number')).axis.labelExpr).toContain('datum.index === 1');
    });

    it('lets a house or a field place the unit on the ticks, or nowhere', () => {
        const ticks = bars('kg', { id: 'h', label: 'H', annotation: { unitPlacement: 'ticks' } }, 'Quantity')._theme.decisions.axes.y;
        expect(ticks.unit).toMatchObject({ text: 'kg' });
        expect(ticks.unit.unlessTitled).toBeUndefined();
        expect(ticks.title.unit).toBeUndefined();
        const none = assembleVegaLite({
            data: { values }, semantic_types: { country: 'Country', gain: { semanticType: 'Quantity', unit: 'kg', unitPlacement: 'none' } },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'country', y: 'gain' }, baseSize: { width: 400, height: 300 } },
            theme_spec: { id: 'h', label: 'H' },
        } as any);
        expect(none._theme.decisions.axes.y.unit).toBeUndefined();
        expect(JSON.stringify(none)).not.toContain('(kg)');
    });

    it('trusts a title that already says the unit, in any spelling', () => {
        expect(titleNamesUnit('Days', 'days')).toBe(true);
        expect(titleNamesUnit('Time in hours', 'hr')).toBe(true);
        expect(titleNamesUnit('Visits (in millions)', resolveDisplayUnit({ semanticType: 'Count', unit: 'm' })!)).toBe(true);
        expect(titleNamesUnit('Revenue ($)', '$')).toBe(true);
        expect(titleNamesUnit('Life expectancy', 'years')).toBe(false);
        expect(titleNamesUnit('Model', 'M')).toBe(false);
    });

    it('normalizes conventional compact unit names', () => {
        expect(resolveDisplayUnit({ semanticType: 'Duration', unit: 'hours' }))
            .toEqual({ text: 'hr', placement: 'value', position: 'suffix' });
        expect(resolveDisplayUnit({ semanticType: 'Amount', unit: 'USD' }))
            .toEqual({ text: '$', placement: 'value', position: 'prefix' });
    });

    it('reads `m` as millions on a count or amount, and as metres on a length', () => {
        const millions = { text: 'M', placement: 'value', position: 'suffix', scale: { power: 2, word: 'millions' } };
        expect(resolveDisplayUnit({ semanticType: 'Count', unit: 'M' })).toEqual(millions);
        expect(resolveDisplayUnit({ semanticType: 'Quantity', unit: 'm' }, 'Population')).toEqual(millions);
        expect(resolveDisplayUnit({ semanticType: 'Quantity', unit: 'm' }, 'Height')?.text).toBe('m');
        expect(resolveDisplayUnit({ semanticType: 'Amount', unit: 'bn' })?.scale?.word).toBe('billions');
        expect(resolveDisplayUnit({ semanticType: 'Distance', unit: 'KM' })?.text).toBe('km');
    });

    it('places a declared lexical unit beside the field name, the ticks carrying it only untitled', () => {
        const axis = bars('years')._theme.decisions.axes.y;
        expect(axis.unit).toMatchObject({ text: 'years', where: 'everyTick', unlessTitled: true });
        expect(axis.title.unit).toBe('years');

        const unthemed = bars('years', false);
        expect(unthemed.encoding.y.title).toBe('gain (years)');
    });

    it('does not display prose as a unit', () => {
        expect(resolveDisplayUnit({
            semanticType: 'Quantity',
            unit: 'per working-age resident in constant prices',
        })).toBeUndefined();
    });
});

describe('an axis the agent turns off', () => {
    const people = [{ country: 'Peru', age: 33 }, { country: 'Iran', age: 32 }];
    const chart = (y: Record<string, unknown>, extra: Record<string, unknown> = {}, unit = 'years', themed = true) => ({
        data: { values: people },
        semantic_types: { country: 'Country', age: { semanticType: 'Number', unit } },
        chart_spec: { chartType: 'Bar Chart', encodings: { x: 'country', y: { field: 'age', ...y } }, baseSize: { width: 400, height: 300 }, ...extra },
        ...(themed ? { theme_spec: { id: 'h', label: 'H' } } : {}),
    }) as any;
    const yOf = (spec: any) => (spec.encoding ?? spec.layer.find((layer: any) => layer.encoding?.y)?.encoding).y;

    it('hides the whole axis with `axis: false`, or only its labels with `labels: false`, themed or not', () => {
        for (const themed of [true, false]) {
            const spec = assembleWithoutDecisions(chart({ axis: false }, {}, 'years', themed));
            const off = yOf(spec);
            expect(off.axis).toMatchObject({ labels: false, title: null });
            // A theme draws ticks and the line through its config; with no theme the encoding says it.
            expect(off.axis.ticks ?? spec.config?.axisY?.ticks).toBe(false);
            expect(off.axis.domain ?? spec.config?.axisY?.domain).toBe(false);
            const bare = yOf(assembleWithoutDecisions(chart({ labels: false }, {}, 'years', themed)));
            expect(bare.axis.labels).toBe(false);
            expect(bare.axis.title).not.toBeNull();
        }
    });

    it('keeps the unit in the title when only the labels are off', () => {
        expect(yOf(assembleWithoutDecisions(chart({ labels: false }))).title).toBe('age (years)');
    });

    it('moves a unit with no title and no ticks to the value labels, else after the deck, else reports it', () => {
        const labelled = assembleWithoutDecisions(chart({ axis: false }, { chartProperties: { showValueLabels: true } }, 'kg'));
        expect(JSON.stringify(labelled)).toContain(' kg');
        expect(validateChart(chart({ axis: false }, { chartProperties: { showValueLabels: true } }, 'kg'), 'vegalite').warnings
            .some((warning) => warning.code === 'unit-not-drawn')).toBe(false);

        const decked = assembleWithoutDecisions(chart({ axis: false }, { title: 'Ages', subtitle: 'Median age by country' }));
        expect([decked.title.subtitle].flat().join(' ')).toBe('Median age by country (years)');

        const lost = validateChart(chart({ axis: false }), 'vegalite').warnings.find((warning) => warning.code === 'unit-not-drawn');
        expect(lost?.message).toContain('"years"');
    });
});

describe('a sign the axis title already shows', () => {
    const earnings = [{ q: 'Level 6', pay: 15200 }, { q: 'Level 3', pay: 4100 }];
    const ticksOf = async (field: string, extra: Record<string, unknown> = {}) => {
        const vl = await import('vega-lite');
        const vega = await import('vega');
        const spec = assembleWithoutDecisions({
            data: { values: earnings.map((row) => ({ q: row.q, [field]: row.pay })) },
            semantic_types: { q: 'Category', [field]: { semanticType: 'Amount', unit: 'GBP' } },
            chart_spec: { chartType: 'Bar Chart', encodings: { y: 'q', x: field }, baseSize: { width: 400, height: 200 }, ...extra },
            theme_spec: { id: 'h', label: 'H' },
        } as any);
        const view = new vega.View(vega.parse(vl.compile(spec as any).spec), { renderer: 'none' });
        await view.runAsync();
        const texts: { role: string; text: string }[] = [];
        const visit = (item: any) => {
            if (item.mark?.marktype === 'text' && item.text != null) texts.push({ role: item.mark.role, text: [item.text].flat().join(' ') });
            (item.items ?? []).forEach(visit);
        };
        visit((view.scenegraph() as any).root);
        view.finalize();
        return texts;
    };
    const ticks = (texts: { role: string; text: string }[]) => texts.filter((t) => t.role === 'axis-label' && /\d/.test(t.text)).map((t) => t.text);

    it('leaves the ticks bare under "(£)", but not under a word or a figure that holds the sign', async () => {
        expect(ticks(await ticksOf('Earnings premium (£)')).join(' ')).not.toContain('£');
        expect(ticks(await ticksOf('Earnings premium in pounds')).join(' ')).toContain('£');
        expect(ticks(await ticksOf('Top 1£ premium')).join(' ')).toContain('£');
    });

    it('keeps the sign on the value labels, which are read on their own', async () => {
        const texts = await ticksOf('Earnings premium (£)', { chartProperties: { showValueLabels: true } });
        expect(texts.filter((t) => t.role === 'mark' && /\d/.test(t.text)).every((t) => t.text.includes('£'))).toBe(true);
    });
});

describe('a field counted in millions', () => {
    const population = [{ country: 'India', pop: 1429 }, { country: 'China', pop: 1426 }, { country: 'USA', pop: 340 }];
    const bars = (theme: Record<string, unknown>) => assembleWithoutDecisions({
        data: { values: population },
        semantic_types: { country: 'Country', pop: { semanticType: 'Count', unit: 'm' } },
        chart_spec: { chartType: 'Bar Chart', encodings: { x: 'country', y: 'pop' }, chartProperties: { showValueLabels: true }, baseSize: { width: 400, height: 300 } },
        theme_spec: { id: 'h', label: 'H', ...theme },
    } as any) as any;

    it('says millions once, on the numbers, even where the house asks for units in titles', () => {
        const spec = bars({ annotation: { unitsInAxisTitle: true } });
        expect(JSON.stringify(spec)).not.toContain('(millions)');
        expect(JSON.stringify(spec)).toContain('* 1000000');
    });

    it('reads the scale off the axis title alone: a subtitle saying millions leaves the numbers at real size', () => {
        const said = (theme: Record<string, unknown>) => JSON.stringify(assembleWithoutDecisions({
            data: { values: population },
            semantic_types: { country: 'Country', pop: { semanticType: 'Count', unit: 'm' } },
            chart_spec: { chartType: 'Bar Chart', title: 'Most populous', subtitle: 'Population, millions, 2023', encodings: { x: 'country', y: 'pop' }, baseSize: { width: 400, height: 300 } },
            theme_spec: { id: 'h', label: 'H', ...theme },
        } as any));
        expect(said({})).toContain('* 1000000');
        const titled = JSON.stringify(assembleWithoutDecisions({
            data: { values: population },
            semantic_types: { country: 'Country', pop: { semanticType: 'Count', unit: 'm' } },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'country', y: { field: 'pop', title: 'Population (m)' } }, baseSize: { width: 400, height: 300 } },
            theme_spec: { id: 'h', label: 'H' },
        } as any));
        expect(titled).not.toContain('* 1000000');
    });

    it('tags each label with the scale where its real size would print two values alike', () => {
        const text = JSON.stringify(bars({}));
        // The label expression appends the tag: `… + "M"`, escaped inside the spec's JSON.
        expect(text).toContain('\\"M\\"');
        expect(text).not.toContain('1.43');
    });
});

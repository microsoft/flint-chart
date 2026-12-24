import { describe, expect, it } from 'vitest';
import { format } from 'd3-format';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';
import { COMPACT_SUFFIXES, DEFAULT_COMPACT_TYPES, compactApplies, compactPrint, formatCompact, compactExpr, type CompactRule } from '../src/core/number-compact';

/** The text Vega draws, by mark role. */
async function drawn(spec: any): Promise<{ ticks: string[]; labels: string[] }> {
    const view = new View(parse(compile(spec).spec), { renderer: 'none' });
    await view.runAsync();
    const ticks: string[] = [];
    const labels: string[] = [];
    const visit = (item: any) => {
        if (item.mark?.marktype === 'text' && item.text != null) {
            const text = [item.text].flat().join(' ');
            if (item.mark.role === 'axis-label') ticks.push(text);
            else if (!String(item.mark.role ?? '').includes('title')) labels.push(text);
        }
        for (const child of item.items ?? []) visit(child);
    };
    visit((view.scenegraph() as any).root);
    view.finalize();
    return { ticks, labels };
}

const ROWS = ['A', 'B', 'C', 'D'].map((K, i) => ({ K, Sales: 120000 * (i + 1) ** 2, People: 1.2e9 / (i + 1), Share: 20 + i, 'Population (m)': 1429 / (i + 1) }));
const house = (compact?: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
    ({ id: 'h', label: 'H', annotation: { numberFormat: { ...(compact ? { compact } : {}), ...extra } } }) as any;
const bars = (field: string, semantic: unknown, theme?: unknown) => assembleVegaLite({
    data: { values: ROWS },
    semantic_types: { K: 'Category', [field]: semantic },
    chart_spec: { chartType: 'Bar Chart', encodings: { x: 'K', y: field }, chartProperties: { showValueLabels: true } },
    ...(theme ? { theme_spec: theme } : {}),
} as any) as any;
const numeric = (ticks: string[]) => ticks.filter((t) => /\d/.test(t));

describe('number compaction: the rule', () => {
    const rule: CompactRule = { suffixes: COMPACT_SUFFIXES.short, per: 'scale', threshold: 10000, on: ['axis', 'labels'], types: DEFAULT_COMPACT_TYPES };

    it('prints each tick in its own unit, or one unit from the step where the house says, never a fraction of one', () => {
        const ticks = [0, 500000, 1000000, 1500000];
        const each = compactPrint(ticks, { ...rule, per: 'value' }, 'exact')!;
        expect(ticks.map((v) => formatCompact(v, each, format))).toEqual(['0', '500k', '1M', '1.5M']);
        const one = compactPrint(ticks, rule, 'exact')!;
        expect(ticks.map((v) => formatCompact(v, one, format))).toEqual(['0', '500k', '1,000k', '1,500k']);
        // Ticks too close for three figures share one unit, with the digits that tell them apart.
        const close = [1002000000, 1004000000, 1006000000];
        const fine = compactPrint(close, { ...rule, per: 'value' }, 'exact')!;
        expect(close.map((v) => formatCompact(v, fine, format))).toEqual(['1,002M', '1,004M', '1,006M']);
    });

    it('prints a field counted in millions at its real size', () => {
        const print = compactPrint([1429, 340], { ...rule, per: 'value', multiplier: 1e6 }, 'significant')!;
        expect([1429, 340].map((v) => formatCompact(v, print, format))).toEqual(['1.4B', '340M']);
        expect(compactExpr('datum.v', print)).toContain('(datum.v * 1000000)');
    });

    it('leaves a set under the threshold as it is', () => {
        expect(compactPrint([1200, 9800], rule, 'exact')).toBeUndefined();
    });

    it('writes each style’s suffixes', () => {
        const at = (style: keyof typeof COMPACT_SUFFIXES, v: number) => formatCompact(v, compactPrint([v], { ...rule, suffixes: COMPACT_SUFFIXES[style] }, 'significant')!, format);
        expect(at('short', 2.5e9)).toBe('2.5B');
        expect(at('upper', 2.5e3 * 10)).toBe('25K');
        expect(at('editorial', 2.5e9)).toBe('2.5bn');
        expect(at('si', 2.5e9)).toBe('2.5G');
    });

    it('applies by semantic type and unit', () => {
        expect(compactApplies({ semanticType: 'Amount', unit: 'USD' }, DEFAULT_COMPACT_TYPES)).toBe(true);
        expect(compactApplies({ semanticType: 'Count' }, DEFAULT_COMPACT_TYPES)).toBe(true);
        expect(compactApplies({ semanticType: 'Percentage' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        expect(compactApplies({ semanticType: 'Year' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        expect(compactApplies({ semanticType: 'Rank' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        // Already counted in millions.
        expect(compactApplies({ semanticType: 'Count', unit: 'm' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        expect(compactApplies({ name: 'Population (m)', semanticType: 'Count' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        expect(compactApplies({ name: 'Debt ($bn)', semanticType: 'Amount' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        // A theme may name its own types, or a family.
        expect(compactApplies({ semanticType: 'Price' }, ['Amount'])).toBe(true);
        expect(compactApplies({ semanticType: 'Count' }, ['Amount'])).toBe(false);
    });
});

describe('number compaction: drawn', () => {
    it('compacts a currency ruler and keeps its sign', async () => {
        const { ticks } = await drawn(bars('Sales', { semanticType: 'Amount', unit: 'USD' }, house({})));
        expect(numeric(ticks)).toEqual(expect.arrayContaining(['$500k', '$1M', '$1.5M']));
        // Zero carries no unit.
        expect(numeric(ticks)[0]).toBe('0');
    });

    it('compacts the labels each in its own unit, or in one where the house says', async () => {
        const { labels } = await drawn(bars('Sales', 'Amount', house({ on: ['labels'] })));
        expect(labels).toEqual(expect.arrayContaining(['120k', '1.9M']));
        const one = await drawn(bars('Sales', 'Amount', house({ on: ['labels'], per: 'scale' })));
        expect(one.labels).toEqual(expect.arrayContaining(['0.12M', '1.92M']));
    });

    it('never prints a non-zero label as 0 or two labels alike in one unit', async () => {
        const chart = assembleVegaLite({
            data: { values: [1007301000, 124511000, 1649500].map((damage, i) => ({ type: 'ABC'[i], damage })) },
            semantic_types: { type: 'Category', damage: 'Amount' },
            theme_spec: house({ per: 'scale' }),
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'type' }, y: { field: 'damage' } }, chartProperties: { showValueLabels: true } },
        } as any) as any;
        const { labels } = await drawn(chart);
        expect(labels).toEqual(expect.arrayContaining(['1B', '125M', '1.6M']));
        expect(labels.join(' ')).not.toMatch(/\b0(\.0+)?B\b/);
    });

    it('writes the house’s style, each value its own unit when asked', async () => {
        const { ticks, labels } = await drawn(bars('Sales', 'Amount', house({ style: 'upper', per: 'value' })));
        expect(labels).toEqual(expect.arrayContaining(['120K', '1.9M']));
        // A tick under a million in thousands, beside ticks in millions.
        expect(numeric(ticks)).toEqual(expect.arrayContaining(['500K', '1M']));
    });

    it('never compacts a share, or a value already in millions', async () => {
        const share = await drawn(bars('Share', 'Percentage', house({ threshold: 1000 })));
        expect([...share.ticks, ...share.labels].join(' ')).not.toMatch(/\d[kKMB]\b/);
        const millions = await drawn(bars('Population (m)', 'Count', house({ threshold: 1000 })));
        expect([...millions.ticks, ...millions.labels].join(' ')).not.toMatch(/\d[kKMB]\b/);
    });

    it('compacts only where the theme says', async () => {
        const axisOnly = await drawn(bars('People', 'Count', house({ on: ['axis'], style: 'editorial' })));
        expect(numeric(axisOnly.ticks)).toContain('1bn');
        expect(axisOnly.labels.join(' ')).not.toContain('bn');
        const never = await drawn(bars('People', 'Count', house({ show: 'never' }, { thousands: 'suffix' })));
        expect(never.labels.join(' ')).not.toMatch(/\d[kMB]\b/);
    });

    it('compacts with `thousands: "suffix"` each label its own, and the ruler with them in one unit, with B for billions', async () => {
        const { ticks, labels } = await drawn(bars('People', 'Count', house(undefined, { thousands: 'suffix' })));
        expect(labels).toEqual(expect.arrayContaining(['1.2B', '600M']));
        expect(numeric(ticks).join(' ')).toMatch(/B\b/);
        expect(numeric(ticks).join(' ')).not.toMatch(/,\d{3}/);
    });

    it('plans a compacted ruler by the labels it prints, so a narrow one keeps a middle guide', async () => {
        const damage = [826e6, 158e6, 156e6, 85e6, 18e6, 8e6, 6.6e6, 6.3e6, 4.9e6, 4.2e6];
        const chart = assembleVegaLite({
            data: { values: damage.map((value, i) => ({ state: `S${i}`, value })) },
            semantic_types: { state: 'Category', value: { semanticType: 'Amount', unit: 'USD' } },
            theme_spec: { extends: 'powerbi-light', annotation: { numberFormat: { thousands: 'suffix' } } },
            chart_spec: { chartType: 'Bar Chart', encodings: { y: { field: 'state' }, x: { field: 'value' } }, canvasSize: { width: 534, height: 300 } },
        } as any) as any;
        const { ticks } = await drawn(chart);
        // Each tick in its own unit, a middle guide between the ends: 0 · $500M · $1B, never $0.5B.
        expect(ticks.filter((tick) => /^(\$|0$)/.test(tick))).toEqual(['0', '$500M', '$1B']);
    });

    it('never writes G for billions, theme or not', async () => {
        const { labels } = await drawn(bars('People', 'Count'));
        expect(labels.join(' ')).not.toContain('G');
        expect(labels).toContain('1.2B');
    });

    it('compacts sparingly without a theme: a ruler reaching a million, each tick from a thousand', async () => {
        const { ticks } = await drawn(bars('Sales', 'Amount'));
        expect(numeric(ticks)).toEqual(expect.arrayContaining(['500k', '1M', '1.5M']));
        // Short of a million, the numbers print whole.
        const small = await drawn(assembleVegaLite({
            data: { values: ROWS.map((row: any) => ({ ...row, Sales: row.Sales / 10 })) },
            semantic_types: { K: 'Category', Sales: 'Amount' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'K', y: 'Sales' }, chartProperties: { showValueLabels: true } },
        } as any) as any);
        expect([...small.ticks, ...small.labels].join(' ')).not.toMatch(/\d[kMB]\b/);
    });

    it('compacts nothing, however long, where the house says never', async () => {
        const { ticks, labels } = await drawn(bars('Sales', 'Amount', house({ show: 'never' })));
        expect([...ticks, ...labels].join(' ')).not.toMatch(/\d[kMB]\b/);
        expect(numeric(ticks)).toContain('1,000,000');
    });
});

describe('number compaction: precision and collisions', () => {
    const ROWS2 = ['India', 'China', 'US', 'Indonesia'].map((K, i) => ({ K, People: [1428.6e6, 1425.7e6, 339.9e6, 277.5e6][i] }));
    const draw = (theme: unknown) => drawn(assembleVegaLite({
        data: { values: ROWS2 },
        semantic_types: { K: 'Country', People: 'Quantity' },
        chart_spec: { chartType: 'Bar Chart', encodings: { y: 'K', x: 'People' }, chartProperties: { showValueLabels: true } },
        theme_spec: theme,
    } as any) as any);

    it('prints labels at the house’s stated precision, and leaves the ruler its own', async () => {
        const { ticks, labels } = await draw(house({ per: 'value' }, { precision: 'two' }));
        expect(labels).toEqual(expect.arrayContaining(['1.43B', '339.90M']));
        expect(numeric(ticks).some((t) => /\.00B/.test(t))).toBe(false);
    });

    it('compacts a stated rule even where two values print the same; the old suffix leaves them whole', async () => {
        expect((await draw(house({ style: 'lower', per: 'value' }))).labels).toEqual(expect.arrayContaining(['1.43b', '340m']));
        const legacy = await draw(house(undefined, { thousands: 'suffix' }));
        expect(legacy.labels).toEqual(expect.arrayContaining(['1,428,600,000']));
    });
});

describe('number compaction: a value that rounds up to the next unit (#172)', () => {
    const each: CompactRule = { suffixes: COMPACT_SUFFIXES.short, per: 'value', threshold: 1000, on: ['labels'], types: DEFAULT_COMPACT_TYPES };
    const one: CompactRule = { ...each, per: 'scale' };
    const printed = (values: number[], rule: CompactRule) => values.map((v) => formatCompact(v, compactPrint(values, rule, 'significant')!, format));

    it('rolls over to the next unit where rounding reaches a thousand', () => {
        expect(printed([999600, -999600, 999600000, 999499], each)).toEqual(['1M', '−1M', '1B', '999k']);
        expect(printed([999600, 420000, 150000], one)).toEqual(['1M', '0.42M', '0.15M']);
    });

    it('rolls over only where the stated precision rounds there', () => {
        expect(printed([999960], { ...each, decimals: 2 })).toEqual(['999.96k']);
        expect(printed([999960], { ...each, decimals: 0 })).toEqual(['1M']);
    });

    it('draws the same as it measures', async () => {
        const chart = (values: number[], extra: Record<string, unknown>) => drawn(assembleVegaLite({
            data: { values: values.map((revenue, i) => ({ region: 'NSEW'[i], revenue })) },
            semantic_types: { region: 'Category', revenue: 'Amount' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'region' }, y: { field: 'revenue' } }, chartProperties: { showValueLabels: true } },
            ...extra,
        } as any) as any);
        expect((await chart([999600, 420000, 150000], { theme_spec: 'nyt' })).labels).toEqual(expect.arrayContaining(['1M', '420k']));
        expect((await chart([1200000000, 999600000, 999600], {})).labels).toEqual(expect.arrayContaining(['1.2B', '1B', '1M']));
        expect((await chart([999600, 420000, 150000], { theme_spec: house({ show: 'readily' }) })).labels).toEqual(expect.arrayContaining(['1M', '420k', '150k']));
        // Labels in one unit share one precision: `1.00M` beside `0.42M`, not `1M`.
        expect((await chart([999600, 420000, 150000], { theme_spec: house({ show: 'readily', per: 'scale' }) })).labels).toEqual(expect.arrayContaining(['1.00M', '0.42M', '0.15M']));
        // Compacting sparingly, a set short of a million prints whole.
        expect((await chart([999600, 420000, 150000], { theme_spec: house({}) })).labels).toEqual(expect.arrayContaining(['999,600', '420,000', '150,000']));
    });
});

describe('number compaction: a scale the chart already states', () => {
    it('leaves values the headline says are in millions whole', () => {
        expect(compactApplies({ semanticType: 'Quantity', said: 'Most populous countries, 2023 (millions)' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        expect(compactApplies({ semanticType: 'Amount', said: 'Public debt, $bn' }, DEFAULT_COMPACT_TYPES)).toBe(false);
        expect(compactApplies({ semanticType: 'Count', said: 'Visitors to the park, 2024' }, DEFAULT_COMPACT_TYPES)).toBe(true);
    });

    it('prints a field counted in millions as stored, carrying its unit, where the house never compacts', async () => {
        const rows = ['India', 'China', 'US', 'Brazil'].map((K, i) => ({ K, P: [1429, 1426, 340, 216][i] }));
        const spec = (show: string | undefined, title?: null): any => assembleVegaLite({
            data: { values: rows }, semantic_types: { K: 'Country', P: { semanticType: 'Quantity', unit: 'm' } },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'K', y: title === null ? { field: 'P', title: null } : 'P' } },
            theme_spec: { extends: 'economist', ...(show ? { annotation: { numberFormat: { compact: { show } } } } : {}) },
        } as any);
        const chart = (show: string | undefined, title?: null) => drawn(spec(show, title));
        expect(numeric((await chart(undefined)).ticks)).toEqual(expect.arrayContaining(['500M', '1B']));
        expect(numeric((await chart('never')).ticks)).toEqual(expect.arrayContaining(['500', '1,000']));
        expect(JSON.stringify(spec('never').encoding.y)).toContain('P (millions)');
        // With no title to say it, the ticks carry the scale.
        expect(numeric((await chart('never', null)).ticks)).toEqual(expect.arrayContaining(['500M', '1,000M']));
    });
});

describe('number compaction: the tooltip', () => {
    /** The y value each mark's tooltip prints. */
    async function tipped(numberFormat: Record<string, unknown> | undefined, field = 'value', chartType = 'Line Chart'): Promise<string[]> {
        const spec = assembleVegaLite({
            data: { values: [2141319, 2512806.5, 2987450].map((value, i) => ({ date: `2026-0${i + 1}-01`, value, share: 0.1 * (i + 1) })) },
            semantic_types: { date: 'Date', value: 'Quantity', share: 'Percentage' },
            chart_spec: { chartType, encodings: { x: 'date', y: field } },
            options: { addTooltips: true },
            ...(numberFormat ? { theme_spec: { annotation: { numberFormat } } } : {}),
        } as any) as any;
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        await view.runAsync();
        const values = new Set<string>();
        const visit = (item: any) => {
            if (item.tooltip) values.add(item.tooltip[field]);
            for (const child of item.items ?? []) visit(child);
        };
        visit((view.scenegraph() as any).root);
        view.finalize();
        return [...values];
    }
    const FULL = ['2,141,319', '2,512,806.5', '2,987,450'];

    it.each([
        ['upper', { compact: { style: 'upper', on: ['axis'] } }],
        ['si', { compact: { style: 'si' } }],
        ['editorial, one unit', { compact: { style: 'editorial', per: 'scale' } }],
        ['thousands: suffix', { thousands: 'suffix' }],
        ['no theme', undefined],
        ['never', { compact: { show: 'never' } }],
    ])('prints the full value with separators beside a compacted ruler (%s)', async (_name, numberFormat) => {
        expect(await tipped(numberFormat)).toEqual(FULL);
        expect(await tipped(numberFormat, 'value', 'Bar Chart')).toEqual(FULL);
    });

    it('leaves a share’s tooltip as it is', async () => {
        const compact = await tipped({ compact: { threshold: 0 } }, 'share');
        expect(compact).toEqual(['10%', '20%', '30%']);
        expect(compact).toEqual(await tipped({ compact: { show: 'never' } }, 'share'));
    });
});

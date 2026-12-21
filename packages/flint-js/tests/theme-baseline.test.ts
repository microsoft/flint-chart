import { describe, expect, it } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';

/** The rules Vega draws as marks (not axis lines or gridlines), and the plot's height. */
async function rules(spec: any): Promise<{ rules: Array<{ x?: number; y?: number; stroke: string; width: number }>; height: number; width: number }> {
    const view = new View(parse(compile(spec).spec), { renderer: 'none' });
    await view.runAsync();
    const out: Array<{ x?: number; y?: number; stroke: string; width: number }> = [];
    const visit = (item: any) => {
        if (item.mark?.marktype === 'rule' && item.mark.role === 'mark') out.push({ x: item.x, y: item.y, stroke: item.stroke, width: item.strokeWidth });
        for (const child of item.items ?? []) visit(child);
    };
    visit((view.scenegraph() as any).root);
    const size = { height: view.height(), width: view.width() };
    view.finalize();
    return { rules: out, ...size };
}

const INK = '#333333';
const house = (structure: Record<string, unknown>) => ({
    id: 'h', label: 'H',
    ink: { surface: { canvas: '#ffffff' }, structure: { axis: INK, grid: '#cbcbcb' }, series: { single: '#1380a1' } },
    structure: { grid: { measure: 'quiet' }, axis: { categorical: { line: 'omit' } }, ...structure },
}) as any;
const UNEMPLOYMENT = Array.from({ length: 24 }, (_, i) => ({ Year: 2000 + i, Rate: 3.6 + Math.abs(Math.sin(i / 3)) * 6 }));
const line = (theme: unknown, zero?: boolean) => assembleVegaLite({
    data: { values: UNEMPLOYMENT },
    semantic_types: { Year: 'Year', Rate: 'Percentage' },
    chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'Rate' }, baseSize: { width: 480, height: 300 }, ...(zero === undefined ? {} : { chartProperties: { includeZero: zero } }) },
    theme_spec: theme,
} as any) as any;

describe('B1: the baseline the theme states', () => {
    it('is not drawn along the floor of an axis the chart did not start at zero, however strongly stated', async () => {
        const spec = line(house({ baseline: 'emphasised' }));
        // The chart, not the theme, chose not to start at zero: a dark rule at 3% would read as zero.
        expect((spec.layer?.[0] ?? spec).encoding.y.scale.zero).toBe(false);
        expect((await rules(spec)).rules).toHaveLength(0);
        // A house that keeps its frame wherever the values float draws it there.
        const { rules: kept, height } = await rules(line(house({ baseline: 'emphasised', axis: { categorical: { line: 'omit' }, floating: 'keep' } })));
        expect(kept).toHaveLength(1);
        expect(kept[0].y).toBeCloseTo(height, 0);
        expect(kept[0].width).toBeGreaterThan(1);
    });

    it('is drawn at zero where zero is inside the domain', async () => {
        const bars = assembleVegaLite({
            data: { values: [{ D: '1880s', A: -0.17 }, { D: '1920s', A: -0.27 }, { D: '2000s', A: 0.4 }, { D: '2020s', A: 1.02 }] },
            semantic_types: { D: 'Category', A: 'Quantity' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'D', y: 'A' }, baseSize: { width: 400, height: 300 } },
            theme_spec: house({ baseline: 'full' }),
        } as any) as any;
        const { rules: drawn, height } = await rules(bars);
        expect(drawn).toHaveLength(1);
        expect(drawn[0].y).toBeGreaterThan(0);
        expect(drawn[0].y).toBeLessThan(height);
    });

    it('gives way to the house’s own zero rule where the data crosses zero', async () => {
        const bars = assembleVegaLite({
            data: { values: [{ D: 'a', A: -2 }, { D: 'b', A: 3 }] },
            semantic_types: { D: 'Category', A: 'Quantity' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'D', y: 'A' } },
            theme_spec: house({ baseline: 'full', grid: { measure: 'quiet', zero: 'emphasised' } }),
        } as any) as any;
        const { rules: drawn } = await rules(bars);
        expect(drawn).toHaveLength(1);
    });

    it('is not drawn twice over the index axis line in the same ink', async () => {
        const spec = line(house({ baseline: 'full', axis: { categorical: { line: 'full' } } }));
        const { rules: drawn } = await rules(spec);
        expect(drawn).toHaveLength(0);
    });

    it('is not drawn where the theme states none, nor without a theme', async () => {
        expect((await rules(line(house({})))).rules).toHaveLength(0);
        expect((await rules(line(house({ baseline: 'omit' })))).rules).toHaveLength(0);
        expect((await rules(line(undefined))).rules).toHaveLength(0);
    });

    it('runs down a pyramid’s spine, on both halves, without widening the ruler', async () => {
        const rows = ['0–14', '15–29', '30–44', '75+'].flatMap((Age, i) => [
            { Age, Sex: 'Male', Population: [31, 34, 33, 10][i] }, { Age, Sex: 'Female', Population: [30, 32, 33, 15][i] }]);
        const input = (theme: unknown) => ({
            data: { values: rows }, semantic_types: { Age: 'Category', Sex: 'Category', Population: 'Count' },
            chart_spec: { chartType: 'Pyramid Chart', encodings: { y: 'Age', x: 'Population', color: 'Sex' }, baseSize: { width: 480, height: 300 } },
            theme_spec: theme,
        }) as any;
        const ticks = async (spec: any) => {
            const view = new View(parse(compile(spec).spec), { renderer: 'none' });
            await view.runAsync();
            const out: string[] = [];
            const visit = (item: any) => { if (item.mark?.role === 'axis-label') out.push(String(item.text)); for (const c of item.items ?? []) visit(c); };
            visit((view.scenegraph() as any).root);
            view.finalize();
            return out.filter((t) => /^\d+$/.test(t));
        };
        const themed = assembleVegaLite(input(house({ baseline: 'full' })));
        expect((await rules(themed)).rules).toHaveLength(2);
        expect(await ticks(themed)).toEqual(await ticks(assembleVegaLite(input(house({})))));
    });

    it.each(['Hour', 'Duration'])('keeps the bottom frame when only x includes zero (%s)', async semanticType => {
        const spec = assembleVegaLite({
            data: { values: [0, 12, 24, 36].map((hour, i) => ({ hour, visits: [10, 17, 13, 20][i] })) },
            semantic_types: { hour: semanticType, visits: 'Count' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'hour', y: 'visits' },
                baseSize: { width: 340, height: 180 }, canvasSize: { width: 440, height: 300 } },
            theme_spec: 'datawrapper',
        });
        expect(spec.config.axisX.domain).toBe(true);
        expect(spec.config.axisY.domain).toBe(false);
        expect((await rules(spec)).rules).toHaveLength(1);
    });

    it('draws zero baselines on a scatter whose axes include zero, without doubling bipolar spines', async () => {
        // Scatter whose axes include zero (0..4, 0..5) gets clean zero baselines on x and y.
        const atZeroSpec = assembleVegaLite({
            data: { values: [{ a: 0, b: 0 }, { a: 3, b: 5 }, { a: 4, b: 3 }] },
            semantic_types: { a: 'Quantity', b: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b' } },
            theme_spec: house({ baseline: 'emphasised' }),
        } as any) as any;
        expect((await rules(atZeroSpec)).rules).toHaveLength(2);

        // Floating scatter (50..100, neither axis includes zero) gets no false baseline.
        const floatingSpec = assembleVegaLite({
            data: { values: [{ a: 55, b: 60 }, { a: 75, b: 85 }, { a: 95, b: 70 }] },
            semantic_types: { a: 'Temperature', b: 'Temperature' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b' } },
            theme_spec: house({ baseline: 'emphasised' }),
        } as any) as any;
        expect((await rules(floatingSpec)).rules).toHaveLength(0);

        // Datawrapper crossMeasure draws an L-frame on non-zero scatters, and drops the outer floor
        // spine when an axis crosses zero so only the zero crosshair is drawn (no double line).
        const bipolar = assembleVegaLite({
            data: { values: [{ a: -10, b: -5 }, { a: 20, b: 30 }, { a: 40, b: 50 }] },
            semantic_types: { a: 'Profit', b: 'Profit' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b' } },
            theme_spec: 'datawrapper',
        } as any) as any;
        expect(bipolar.config.axisX.domain).toBe(false);
        expect(bipolar.config.axisY.domain).toBe(false);
        expect((await rules(bipolar)).rules).toHaveLength(2);

        const nonZero = assembleVegaLite({
            data: { values: [{ a: 55, b: 520 }, { a: 75, b: 750 }, { a: 95, b: 980 }] },
            semantic_types: { a: 'Temperature', b: 'Temperature' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b' } },
            theme_spec: 'datawrapper',
        } as any) as any;
        expect(nonZero.config.axisX.domain).toBe(true);
        expect(nonZero.config.axisY.domain).toBe(true);

        // Mixed case: x crosses zero (-10..40) while y starts at zero (0..100) — both axes include
        // zero, so both outer spines yield to the exact `0` baselines (no offset double lines).
        const mixed = assembleVegaLite({
            data: { values: [{ a: -10, b: 0 }, { a: 15, b: 50 }, { a: 40, b: 100 }] },
            semantic_types: { a: 'Profit', b: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b' } },
            theme_spec: 'datawrapper',
        } as any) as any;
        expect(mixed.config.axisX.domain).toBe(false);
        expect(mixed.config.axisY.domain).toBe(false);
        expect((await rules(mixed)).rules).toHaveLength(2);
    });
});

describe('the rule at a closed zero', () => {
    const keeling = Array.from({ length: 14 }, (_, i) => ({ year: 1960 + i * 5, ppm: 316 + i * 8 }));
    const chart = (theme: string) => assembleVegaLite({
        data: { values: keeling },
        semantic_types: { year: 'Year', ppm: 'Quantity' },
        chart_spec: { chartType: 'Line Chart', encodings: { x: 'year', y: 'ppm' }, chartProperties: { includeZero: true }, baseSize: { width: 360, height: 260 } },
        theme_spec: theme,
    } as any) as any;

    /** What Vega draws at 0 on the value axis: its gridline and stub, if they show, and the rules. */
    async function atZero(spec: any): Promise<string[]> {
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        await view.runAsync();
        const out: string[] = [];
        const visit = (item: any) => {
            const role = item.mark?.role;
            const shown = (item.opacity ?? 1) > 0 && (item.strokeOpacity ?? 1) > 0;
            if (item.mark?.marktype === 'rule' && (role === 'axis-grid' || role === 'axis-tick') && item.datum?.value === 0 && shown) out.push(role);
            if (item.mark?.marktype === 'rule' && role === 'mark') out.push(`rule ${item.stroke}`);
            for (const child of item.items ?? []) visit(child);
        };
        visit((view.scenegraph() as any).root);
        view.finalize();
        return out;
    }

    it('is never fainter than the grid it covers, on a dark ground too', async () => {
        const spec = chart('powerbi');
        const drawn = await atZero(spec);
        const rule = drawn.find((entry) => entry.startsWith('rule '))!.slice(5);
        const { contrastRatio } = await import('../src/core/theme/presence');
        expect(contrastRatio(rule, spec.config.background)).toBeGreaterThan(contrastRatio(spec.config.axisY.gridColor, spec.config.background));
    });

    it('leaves no gridline or grid stub under it, half a pixel off', async () => {
        for (const theme of ['powerbi', 'datawrapper', 'bbc']) {
            expect((await atZero(chart(theme))).filter((entry) => !entry.startsWith('rule '))).toEqual([]);
        }
    });
});

describe('one line along the floor', () => {
    it('lets the axis line yield to a stronger baseline drawn along the same floor', async () => {
        const theme = house({ baseline: 'emphasised', axis: { categorical: { line: 'full' } } });
        const spec = assembleVegaLite({
            data: { values: ['A', 'B', 'C', 'D'].map((k, i) => ({ k, v: 10 + i * 7 })) },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'k', y: 'v' }, baseSize: { width: 400, height: 300 } },
            theme_spec: theme,
        } as any) as any;
        // The baseline is a heavier rule at zero, the floor; the axis line would sit half a pixel beside it.
        expect(spec.config.axisX.domain).toBe(false);
        expect((await rules(spec)).rules).toHaveLength(1);
    });
});

describe('an arbitrary zero the chart crosses', () => {
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const MOSCOW = MONTHS.map((Month, i) => ({ Month, Mean: [-6.2, -5.9, -0.7, 6.7, 13.0, 16.9, 19.2, 17.0, 11.3, 5.6, -0.5, -4.4][i] }));
    const chart = (theme: unknown, type = 'Temperature', chartType = 'Line Chart') => assembleVegaLite({
        data: { values: MOSCOW },
        semantic_types: { Month: 'Month', Mean: type },
        chart_spec: { chartType, encodings: { x: 'Month', y: 'Mean' }, baseSize: { width: 400, height: 260 } },
        theme_spec: theme,
    } as any) as any;
    const ruledAtZero = (spec: any) => (spec.layer ?? []).some((unit: any) => (unit.mark?.type ?? unit.mark) === 'rule' && unit.encoding?.y?.datum === 0);

    it('is an ordinary gridline where the house rules no zero: nothing stands on it', () => {
        expect(ruledAtZero(chart(house({ baseline: 'emphasised' })))).toBe(false);
        // The same values with a zero that means something: the base.
        expect(ruledAtZero(chart(house({ baseline: 'emphasised' }), 'Profit'))).toBe(true);
        // Bars stand on zero whatever it is.
        expect(ruledAtZero(chart(house({ baseline: 'emphasised' }), 'Temperature', 'Bar Chart'))).toBe(true);
    });

    it('is not ruled by default, even where the house rules zero: freezing is the chart’s question to ask', () => {
        expect(ruledAtZero(chart(house({ baseline: 'emphasised', grid: { measure: 'quiet', zero: 'emphasised' } })))).toBe(false);
        expect(ruledAtZero(chart('datawrapper'))).toBe(false);
    });

    it('is ruled where the chart asks (`zeroLine_y`), in the house’s zero ink, Datawrapper’s dark line included', () => {
        const asked = (theme: unknown) => assembleVegaLite({
            data: { values: MOSCOW },
            semantic_types: { Month: 'Month', Mean: 'Temperature' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Month', y: 'Mean' }, baseSize: { width: 400, height: 260 }, chartProperties: { zeroLine_y: true } },
            theme_spec: theme,
        } as any) as any;
        expect(ruledAtZero(asked(house({ baseline: 'emphasised', grid: { measure: 'quiet', zero: 'emphasised' } })))).toBe(true);
        expect(ruledAtZero(asked('datawrapper'))).toBe(true);
        // A zero that means something is ruled as the house rules it; the chart may turn it off.
        const profit = (zeroLine?: boolean) => assembleVegaLite({
            data: { values: MOSCOW }, semantic_types: { Month: 'Month', Mean: 'Profit' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Month', y: 'Mean' }, baseSize: { width: 400, height: 260 }, ...(zeroLine !== undefined ? { chartProperties: { zeroLine_y: zeroLine } } : {}) },
            theme_spec: 'datawrapper',
        } as any) as any;
        expect(ruledAtZero(profit())).toBe(true);
        expect(ruledAtZero(profit(false))).toBe(false);
    });

    it('is ruled on a scatter’s horizontal axis only where the chart asks', () => {
        const values = Array.from({ length: 20 }, (_, i) => ({ Low: -12 + ((i * 29) % 27), Demand: 40 + ((i * 13) % 50) }));
        const scatter = (props?: Record<string, unknown>) => assembleVegaLite({
            data: { values }, semantic_types: { Low: 'Temperature', Demand: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'Low', y: 'Demand' }, baseSize: { width: 400, height: 260 }, ...(props ? { chartProperties: props } : {}) },
            theme_spec: 'economist',
        } as any) as any;
        const ruledX = (spec: any) => (spec.layer ?? []).some((unit: any) => (unit.mark?.type ?? unit.mark) === 'rule' && unit.encoding?.x?.datum === 0);
        expect(ruledX(scatter())).toBe(false);
        expect(ruledX(scatter({ zeroLine_x: true }))).toBe(true);
    });

    it('marks the scale’s own pivot where the chart asks: freezing at 32 on a °F axis, not 0', () => {
        const rules = (spec: any) => (spec.layer ?? []).filter((unit: any) => (unit.mark?.type ?? unit.mark) === 'rule').map((unit: any) => unit.encoding?.y?.datum);
        const fahrenheit = (lo: number) => assembleVegaLite({
            data: { values: MONTHS.map((Month, i) => ({ Month, Mean: lo + i * 3 })) },
            semantic_types: { Month: 'Month', Mean: { semanticType: 'Temperature', unit: '°F' } },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Month', y: 'Mean' }, baseSize: { width: 400, height: 260 }, chartProperties: { zeroLine_y: true } },
            theme_spec: 'nyt',
        } as any) as any;
        expect(rules(fahrenheit(20))).toEqual([32]);
        // A °F series that never reaches 32 crosses no landmark, whatever it does at 0.
        expect(rules(fahrenheit(-10))).not.toContain(0);
    });

    it('draws no spine through a ridgeline: its ridges stand on their own floors, not at 0°', () => {
        const values = ['Jan', 'Feb', 'Mar'].flatMap((Month, i) => Array.from({ length: 30 }, (_, j) => ({ Month, T: -4 + i * 3 + (j % 10) })));
        for (const theme of ['nyt', 'datawrapper', 'mckinsey']) {
            const spec = assembleVegaLite({
                data: { values }, semantic_types: { T: 'Temperature', Month: 'Month' },
                chart_spec: { chartType: 'Ridgeline Plot', encodings: { x: 'T', color: 'Month' } },
                theme_spec: theme,
            } as any) as any;
            const spines: any[] = [];
            JSON.stringify(spec, (key, value) => {
                if (value?.mark?.type === 'rule' && value.encoding?.x?.datum !== undefined) spines.push(value);
                return value;
            });
            expect(spines, theme).toEqual([]);
        }
    });
});

import { describe, expect, it } from 'vitest';
import { compile } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite, type ChartAssemblyInput } from '../src';
import { vegaLiteStages } from '../src/vegalite/assemble';
import { injectVegaNavigationSignals } from '../src/vegalite/interactions/compile';
import { navigationDomainSignal } from '../src/vegalite/interactions/live-layout';
import { spacingRuler, type SpacingRulerInputs } from '../src/core/ruler';

const values = Array.from({ length: 40 }, (_, index) => ({ x: index * 2.5 + 3, y: (index * 37) % 97 + 1 }));
const input = (theme?: string): any => ({
    data: { values },
    semantic_types: { x: 'Quantity', y: 'Quantity' },
    ...(theme ? { theme_spec: theme } : {}),
    chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'x', y: 'y' }, baseSize: { width: 480, height: 320 } },
});

function axisValues(view: View, scale: string, role: 'axis-label' | 'axis-grid' = 'axis-label'): number[] {
    const out: number[] = [];
    const walk = (node: any) => {
        if (!node) return;
        if (node.mark?.role === role && node.mark.group?.datum?.scale === scale && node.opacity !== 0) out.push(Number(node.datum.value));
        for (const child of node.items ?? []) walk(child);
    };
    walk((view.scenegraph() as any).root);
    return out;
}

describe('measure ruler', () => {
    const roundingInputs: SpacingRulerInputs = {
        extent: [-6.1, 209.5], fixed: { min: false, max: false }, grid: true,
        length: 74, spacing: 60, minSpacing: () => 20, minStep: 0,
    };

    it.each([0.001, 1, 1000])('ends each free end on the first guide at or past the data (scale %s)', (scale) => {
        const extent = roundingInputs.extent.map((value) => value * scale) as [number, number];
        const cases = [
            { length: 74, domain: [-200, 400], values: [-200, 0, 200, 400] },
            // The data passes 0 and 200 by a twentieth of a step, and guides every 50 would crowd: each end stops short.
            { length: 120, domain: [-50, 250], values: [-50, 0, 100, 200, 250] },
        ];
        for (const { length, domain, values } of cases) {
            const ruler = spacingRuler({ ...roundingInputs, extent, length })!;
            expect(ruler.domain).toEqual(domain.map((value) => value * scale));
            expect(ruler.values).toEqual(values.map((value) => value * scale));
            // Every end is a labelled guide.
            expect(ruler.values[0]).toBe(ruler.domain[0]);
            expect(ruler.values[ruler.values.length - 1]).toBe(ruler.domain[1]);
        }
    });

    it('lets data reach a guide, and clears only what is drawn past it', () => {
        const top = (clearance = { min: 0, max: 0 }) => spacingRuler({ ...roundingInputs, extent: [0, 200], fixed: { min: true, max: false }, length: 300, spacing: 30, clearance })!.domain[1];
        expect(top()).toBe(200);
        // A dot's radius past 200 takes the end to the next guide.
        expect(top({ min: 0, max: 4 })).toBe(220);
    });

    it('never takes a step much denser than the spacing where a sparser one holds', () => {
        // 0–200 over 300 px at 45 px: 20 is nearest (30 px apart) but under four fifths of it; 50 (75 px) is taken.
        const ruler = spacingRuler({ ...roundingInputs, extent: [0, 200], fixed: { min: true, max: false }, length: 300, spacing: 45 })!;
        expect(ruler.values).toEqual([0, 50, 100, 150, 200]);
    });

    it('graduates a sparse house at about three intervals and a normal one at about six, its date axis too', () => {
        const rows = Array.from({ length: 21 }, (_, i) => ({ Year: `${2000 + i}-01-01`, TWh: 7000 + i * 260 }));
        const axes = (density: string) => {
            const spec: any = assembleVegaLite({
                data: { values: rows }, semantic_types: { Year: 'Date', TWh: 'Quantity' },
                theme_spec: { extends: 'nyt', structure: { axis: { measure: { tickDensity: density } } } },
                chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'TWh' }, baseSize: { width: 640, height: 360 } },
            } as any);
            const of = (channel: 'x' | 'y', field: string) => (spec.encoding?.[channel] ?? spec.layer.find((unit: any) => unit.encoding?.[channel]?.field === field).encoding[channel]).axis.values;
            return { y: of('y', 'TWh'), years: of('x', 'Year').map((value: string) => new Date(value).getUTCFullYear()) };
        };
        const sparse = axes('sparse');
        const normal = axes('normal');
        expect(sparse.y.length - 1).toBeLessThanOrEqual(3);
        expect(normal.y.length).toBeGreaterThan(sparse.y.length);
        expect(sparse.years).toEqual([2000, 2010, 2020]);
        expect(normal.years).toEqual([2000, 2005, 2010, 2015, 2020]);
    });

    it('ends a very short axis on the first round step past its data, never one that dwarfs it', () => {
        // A spark 18 px tall: one interval, 0–20K for 19.4K, not 0–100K.
        const ruler = spacingRuler({ ...roundingInputs, extent: [0, 19400], fixed: { min: true, max: false }, length: 18, spacing: 72, minSpacing: () => 12 })!;
        expect(ruler.domain[1]).toBe(20000);
    });

    it('never draws a sparse date axis denser than a normal one, and steps years evenly', () => {
        const dated = (density: string, values: Record<string, unknown>[], field: string, width: number) => {
            const spec: any = assembleVegaLite({
                data: { values }, semantic_types: { [field]: 'Date', v: 'Quantity' },
                theme_spec: { extends: 'nyt', structure: { axis: { measure: { tickDensity: density } } } },
                chart_spec: { chartType: 'Line Chart', encodings: { x: field, y: 'v' }, baseSize: { width, height: 300 } },
            } as any);
            const x = spec.encoding?.x ?? spec.layer.find((unit: any) => unit.encoding?.x?.field === field).encoding.x;
            return x.axis.values.map((value: string) => new Date(value));
        };
        // Ten days of hourly readings on a wide card: sparse takes fewer ticks than normal, never more.
        const hours = Array.from({ length: 240 }, (_, i) => ({ t: new Date(Date.UTC(2024, 0, 3) + i * 36e5).toISOString(), v: i % 7 }));
        expect(dated('sparse', hours, 't', 900).length).toBeLessThanOrEqual(dated('normal', hours, 't', 900).length);
        // Yearly data from 1950: no off-step 1950 before 1960 · 1980 · …
        const years = Array.from({ length: 74 }, (_, i) => ({ Year: `${1950 + i}-01-01`, v: i }));
        const ticks = dated('sparse', years, 'Year', 640).map((date: Date) => date.getUTCFullYear());
        const steps = ticks.slice(1).map((year: number, index: number) => year - ticks[index]);
        expect(new Set(steps).size).toBe(1);
    });

    it('draws more guides only where the theme\'s few leave much of the plot empty', () => {
        const ruler = (length: number, maxIntervals = 9) => spacingRuler({ ...roundingInputs, length, maxIntervals })!;
        // Guides every 100 end at −100 and 300, nearly half the plot empty over four intervals: every 50 gives back a third of it.
        expect(ruler(180)).toEqual({ domain: [-50, 250], values: [-50, 0, 50, 100, 150, 200, 250] });
        // A sparse house allows five intervals at most: the step of 100 stands, each end stopping short of its next guide.
        expect(ruler(180, 5)).toEqual({ domain: [-50, 250], values: [-50, 0, 100, 200, 250] });
        // Guides every 50 would stand 20 px apart, under half the theme's spacing: the theme's step stands, and
        // as the data passes 0 and 200 by a sliver, its ends stop short, labelled.
        expect(ruler(120).values).toEqual([-50, 0, 100, 200, 250]);
        // Where the house keeps its step, it keeps its ends too.
        expect(spacingRuler({ ...roundingInputs, length: 120, restep: 'never' })!.values).toEqual([-100, 0, 100, 200, 300]);
        // Over more than five intervals one more step costs little: the theme's step stands, empty or not.
        const many = spacingRuler({ ...roundingInputs, extent: [47, 93], length: 260, spacing: 45 })!;
        expect(many).toEqual({ domain: [40, 100], values: [40, 50, 60, 70, 80, 90, 100] });
        // A sixth of the plot empty is not much: 0–422 ends at 500 on guides every 100.
        expect(spacingRuler({ ...roundingInputs, extent: [0, 422], fixed: { min: true, max: false }, length: 200 })!)
            .toEqual({ domain: [0, 500], values: [0, 100, 200, 300, 400, 500] });
    });

    it('takes a finer step on a small panel, where half the house\'s spacing would leave no room for one', () => {
        // A sparse house (72 px) over a 75 px facet; the data dips 5 below zero. Step 200 leaves half the panel empty
        // below zero; step 100 stands its guides 25 px apart: under half the spacing, but a quarter of the panel.
        const facet = { ...roundingInputs, extent: [-5.1, 195.1] as [number, number], length: 75, spacing: 72, minSpacing: () => 22 };
        expect(spacingRuler(facet)!.values).toEqual([-100, 0, 100, 200]);
        expect(spacingRuler({ ...facet, restep: 'never' })!.values).toEqual([-200, 0, 200]);
        // Labels still bound it: where 100 stands them closer than they can, the step stays.
        expect(spacingRuler({ ...facet, minSpacing: () => 26 })!.values).toEqual([-200, 0, 200]);
    });

    it('keeps a sparse house sparse: a finer step within its band, else a short labelled end', () => {
        const sparse = { ...roundingInputs, fixed: { min: false, max: false }, spacing: 72, maxIntervals: 5 };
        // An index at 76–175 on 50 · … · 200 leaves a third empty; every 20 would draw six intervals, every 25 draws five.
        expect(spacingRuler({ ...sparse, extent: [76.2, 175.3], length: 209, minSpacing: () => 24 })!.values)
            .toEqual([75, 100, 125, 150, 175, 200]);
        // A $6.23 peak on $0 … $8 by 2: every $1 would draw seven intervals, so the top stops at $7, labelled.
        expect(spacingRuler({ ...sparse, extent: [0, 6.227], length: 226, minSpacing: () => 32 })!)
            .toEqual({ domain: [0, 7], values: [0, 2, 4, 6, 7] });
        // A normal house counts in dollars.
        expect(spacingRuler({ ...sparse, spacing: 40, maxIntervals: 9, extent: [0, 6.227], length: 226, minSpacing: () => 32 })!.values)
            .toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });

    it('never carries room across zero', () => {
        expect(spacingRuler({ ...roundingInputs, extent: [0, 209.5], length: 208 })!.domain[0]).toBe(0);
    });

    it('keeps two legible guides on a very short axis', () => {
        const ruler = spacingRuler({ ...roundingInputs, length: 40 })!;
        expect(ruler.values.length).toBeGreaterThanOrEqual(2);
        const step = ruler.values[1] - ruler.values[0];
        expect(40 * step / (ruler.domain[1] - ruler.domain[0])).toBeGreaterThanOrEqual(20);
    });

    it('preserves semantic bounds and whole-unit ticks, and takes a coarser step where guides would crowd', () => {
        const bounded = spacingRuler({ ...roundingInputs, extent: [-1, 1], fixed: { min: true, max: true }, length: 74 })!;
        expect(bounded.domain).toEqual([-1, 1]);
        expect(bounded.values).toEqual([-1, 0, 1]);
        // Guides every 2 to 8 would stand 18.5 px apart, closer than labels can: 7 takes guides every 5.
        const count = spacingRuler({ ...roundingInputs, extent: [0, 7], fixed: { min: true, max: false }, minStep: 1 })!;
        expect(count).toEqual({ domain: [0, 10], values: [0, 5, 10] });
    });

    it('follows a house\'s count of guides, its steps, its ends and its restep', () => {
        const long = { ...roundingInputs, extent: [0, 422] as [number, number], fixed: { min: true, max: false }, length: 380, spacing: 30 };
        // Guides every 20 stand nearest 30 px; at most six guides takes every 100.
        expect(spacingRuler(long)!.values.length).toBeGreaterThan(6);
        expect(spacingRuler({ ...long, guides: { max: 6 } })!.values).toEqual([0, 100, 200, 300, 400, 500]);
        // At least five guides on a sparse axis takes a finer step than the spacing asks.
        const short = { ...long, spacing: 60, length: 200 };
        expect(spacingRuler(short)!.values).toEqual([0, 100, 200, 300, 400, 500]);
        expect(spacingRuler({ ...short, guides: { min: 7 } })!.values.length).toBeGreaterThanOrEqual(7);
        // Counting in 2.5s too: 25 stands nearest the spacing, where 1-2-5 takes 20.
        const quarter = { ...roundingInputs, extent: [0, 190] as [number, number], fixed: { min: true, max: false }, length: 300, spacing: 36 };
        expect(spacingRuler(quarter)!.values[1]).toBe(20);
        expect(spacingRuler({ ...quarter, steps: '1-2-2.5-5' })!.values[1]).toBe(25);
        // ... never where it would print 0.25M.
        const millions = spacingRuler({ ...quarter, extent: [0, 1.9e6], steps: '1-2-2.5-5' })!;
        expect(millions.values[1] - millions.values[0]).not.toBe(250000);
        // Ends at the data, unlabelled.
        expect(spacingRuler({ ...roundingInputs, length: 120, ends: 'data' })).toEqual({ domain: [-6.1, 209.5], values: [0, 100, 200] });
        // A house that keeps its step however empty the plot.
        expect(spacingRuler({ ...roundingInputs, length: 180, restep: 'never' })!.values).toEqual([-100, 0, 100, 200, 300]);
    });

    it('ends a Datawrapper line and its bars on a guide: nothing runs past the last labelled value', () => {
        const chart = (chartType: string, extra: Record<string, unknown> = {}): ChartAssemblyInput => ({
            data: { values: Array.from({ length: 12 }, (_, index) => ({ item: `Item ${index + 1}`, position: index, value: -6 + index * 19.6 })) },
            semantic_types: { item: 'Category', position: 'Number', value: 'Number' },
            theme_spec: 'datawrapper',
            chart_spec: { chartType, encodings: { x: chartType === 'Line Chart' ? 'position' : 'item', y: 'value' }, baseSize: { width: 360, height: 240 }, ...extra },
        } as any);
        const line = vegaLiteStages(chart('Line Chart', { chartProperties: { showPoints: false } })).plan.rulers.y!;
        expect(line.values).toContain(line.domain[0]);
        expect(line.values).toContain(line.domain[1]);
        expect(line.domain[1]).toBeGreaterThanOrEqual(209.6);
        const bars = vegaLiteStages(chart('Bar Chart', { chartProperties: { showValueLabels: false } })).plan.rulers.y!;
        expect(bars.values).toContain(bars.domain[0]);
        expect(bars.values).toContain(bars.domain[1]);
    });

    it('keeps format precision when only two ticks fit inside fixed bounds', () => {
        const ruler = spacingRuler({
            ...roundingInputs, extent: [0.01, 0.02], fixed: { min: true, max: true }, minStep: 0.01,
        })!;
        expect(ruler.domain).toEqual([0.01, 0.02]);
        expect(ruler.values).toEqual([0.01, 0.02]);
    });

    it('names a scale of points as densely as the house band holds, its ends named', () => {
        // A 1–5 rating at a sparse house's spacing: step 1 stands closer than the spacing asks, but
        // within the band (four intervals of five) and the least spacing, so every point is named.
        const rating: SpacingRulerInputs = {
            ...roundingInputs, extent: [1, 5], fixed: { min: true, max: true }, minStep: 1,
            length: 400, spacing: 133, maxIntervals: 5, points: true, leastSpacing: 72, origin: 1,
        };
        expect(spacingRuler(rating)!.values).toEqual([1, 2, 3, 4, 5]);
        expect(spacingRuler({ ...rating, points: false })!.values).not.toEqual([1, 2, 3, 4, 5]);
        // Too short for every point: every other, counted from the scale's start (not 2 · 4).
        expect(spacingRuler({ ...rating, length: 200 })!.values).toEqual([1, 3, 5]);
        // A scale across zero keeps its zero guide.
        const signed = spacingRuler({ ...rating, extent: [-3, 3], origin: -3, length: 120 })!;
        expect(signed.values).toContain(0);
    });

    it('draws sparse labels and grids against tight bounds in CPI-style facets', async () => {
        const chart: ChartAssemblyInput = {
            data: { values: Array.from({ length: 12 }, (_, panel) =>
                Array.from({ length: 241 }, (_, month) => ({
                    item: `Item ${panel}`,
                    date: new Date(Date.UTC(2005, 7 + month)).toISOString().slice(0, 10),
                    change: month * (0.15 + (12 - panel) * 0.06) + Math.sin(month / 6) * (panel + 1),
                }))).flat() },
            semantic_types: { item: 'Category', date: 'Date', change: { semanticType: 'Percentage', unit: '%' } },
            field_display_names: { item: ' ', date: ' ', change: ' ' },
            chart_spec: {
                chartType: 'Line Chart', encodings: { x: 'date', y: 'change', column: 'item' },
                baseSize: { width: 932, height: 553 }, canvasSize: { width: 932, height: 553 },
                chartProperties: { facetColumns: 4, showPoints: false },
            },
            theme_spec: { extends: 'nyt', type: { axisLabel: { size: 12 } }, legend: { show: 'never' } },
        };
        const { plan, spec } = vegaLiteStages(chart);
        const ruler = plan.rulers.y!;
        // Panels banked within themselves stand tall enough for a step of 100.
        expect(ruler.domain).toEqual([-100, 300]);
        expect(ruler.values).toEqual([-100, 0, 100, 200, 300]);
        const view = new View(parse(compile(spec).spec), { renderer: 'none' });
        try {
            await view.runAsync();
            expect(view.scale('y').domain()).toEqual(ruler.domain);
            expect([...new Set(axisValues(view, 'y'))]).toEqual(ruler.values);
            const grids = axisValues(view, 'y', 'axis-grid');
            expect(grids.every(value => ruler.values.includes(value))).toBe(true);
            expect([...new Set(grids.filter(value => value !== 0))]).toEqual([-100, 100, 200, 300]);
        } finally {
            view.finalize();
        }
    });

    it('draws every planned tick of a themed axis', async () => {
        const { plan, spec } = vegaLiteStages(input('nyt'));
        const ruler = plan.rulers.y!;
        expect(ruler.values.length).toBeGreaterThanOrEqual(3);
        const view = new View(parse(compile(spec as any).spec), { renderer: 'none' });
        await view.runAsync();
        expect(axisValues(view, 'y')).toEqual(ruler.values);
        view.finalize();
    });

    it('rules an unthemed axis too, at the default spacing, and draws every planned tick', async () => {
        const { plan, spec } = vegaLiteStages(input());
        const ruler = plan.rulers.y!;
        expect(ruler.values.length).toBeGreaterThanOrEqual(3);
        const view = new View(parse(compile(spec as any).spec), { renderer: 'none' });
        await view.runAsync();
        expect(view.scale('y').domain()).toEqual(ruler.domain);
        expect(axisValues(view, 'y')).toEqual(ruler.values);
        view.finalize();
    });

    // A zoomable axis shows the planned ticks until zoomed; a zoomed window needs ticks of its own.
    it('ticks a zoomable axis as planned, and a zoomed one at the planned density', async () => {
        const spec = assembleVegaLite(input('nyt')) as any;
        const vega = compile(spec).spec as any;
        injectVegaNavigationSignals(vega, ['y']);
        const view = new View(parse(vega), { renderer: 'none' });
        await view.runAsync();
        expect(axisValues(view, 'y')).toEqual(vegaLiteStages(input('nyt')).plan.rulers.y!.values);
        view.signal(navigationDomainSignal('y'), [20, 30]);
        await view.runAsync();
        const ticks = axisValues(view, 'y');
        expect(ticks.length).toBeGreaterThanOrEqual(3);
        expect(Math.min(...ticks)).toBeGreaterThanOrEqual(20);
        view.finalize();
    });
});

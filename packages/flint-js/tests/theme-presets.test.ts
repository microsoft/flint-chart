// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { describe, it, expect } from 'vitest';
import { compile as compileVegaLite } from 'vega-lite';
import { parse, View } from 'vega';
import { assembleVegaLite } from '../src';
import { openVegaLiteSession, vegaLiteStages } from '../src/vegalite/assemble';
import { TEST_GENERATORS } from '../src/test-data';
import { markTypeOf } from '../src/vegalite/theme';
import { THEME_PRESETS, DEFAULT_THEME_ICON, listThemePresets, resolveThemeSpec } from '../src/core/theme/presets';
import type { ThemeSpec } from '../src/core/theme/types';

/**
 * A house may hold preferences about how a chart is *built*, not only how it
 * looks: which options a chart type takes by default, and what the compiler
 * should assume about size and stretch.
 *
 * Both are the middle of three levels. What the caller wrote in the chart spec
 * wins; the house comes next; flint's own defaults come last.
 */

const DATA = [
    { Year: 2019, Sales: 12 },
    { Year: 2020, Sales: 18 },
    { Year: 2021, Sales: 15 },
    { Year: 2022, Sales: 24 },
];

function theme(extra: Partial<ThemeSpec>): ThemeSpec {
    return {
        id: 'house',
        label: 'House',
        ink: { surface: { canvas: '#ffffff' }, series: { single: '#333333' } },
        ...extra,
    } as ThemeSpec;
}

function build(themeSpec: ThemeSpec, chartProperties?: Record<string, unknown>) {
    return assembleVegaLite({
        data: { values: DATA },
        semantic_types: { Year: 'Year', Sales: 'Quantity' },
        chart_spec: {
            chartType: 'Line Chart',
            encodings: { x: 'Year', y: 'Sales' },
            ...(chartProperties ? { chartProperties } : {}),
        },
        theme_spec: themeSpec,
        options: { themeDecisions: true },
    } as any) as any;
}

function markOf(spec: any): any {
    const node = spec.layer?.find((l: any) => l.mark && !l.__themeSynthetic) ?? spec;
    return typeof node.mark === 'string' ? { type: node.mark } : node.mark;
}

/**
 * The size a dot is actually drawn at. A mark-level `size` beats the config
 * block, so reading the config alone can report a size nothing is drawn at.
 */
function dotSize(spec: any): number | undefined {
    const mark = markOf(spec);
    return mark?.size ?? spec.config?.[mark?.type]?.size;
}


/** A waterfall planned in the room its bar-chart counterpart keeps for furniture, where the bar fits its steps to the room. */
function waterfallInBarRoom(waterfall: any, bar: any): any {
    const { plan } = vegaLiteStages(structuredClone(bar));
    expect(plan.reserve).toBeDefined();
    return openVegaLiteSession(structuredClone(waterfall), { pins: { reserve: plan.reserve } }).spec;
}

describe('naming a house Flint ships', () => {
    it('reads the same as passing that house in full', () => {
        const named = build('economist' as any);
        const spelled = build(THEME_PRESETS.economist.spec);
        expect(named._theme?.id).toBe('economist');
        expect(JSON.stringify(named)).toBe(JSON.stringify(spelled));
    });

    it('says so when the name is not one of ours', () => {
        expect(() => build('the-guardian' as any)).toThrow(/economist/);
    });

    it('lists every house it can resolve', () => {
        for (const { id } of listThemePresets()) {
            expect(resolveThemeSpec(id)).toEqual(resolveThemeSpec(THEME_PRESETS[id].spec));
        }
    });

    it('resolves inheritance inside a shipped house', () => {
        const resolved = resolveThemeSpec('pop');

        expect(THEME_PRESETS.pop.spec.extends).toBe('swiss');
        expect(resolved?.id).toBe('pop');
        expect(resolved?.ink?.surface?.canvas).toBe('#fff200');
        expect(resolved?.labels).toEqual(THEME_PRESETS.swiss.spec.labels);
    });

    it('deep-merges overrides into a named house without changing the preset', () => {
        const original = THEME_PRESETS.economist.spec;
        const inherited = resolveThemeSpec({
            extends: 'economist',
            id: 'our-economist',
            ink: {
                series: { single: '#6b3fa0' },
            },
            structure: {
                grid: { measure: 'omit' },
            },
        });

        expect(inherited).not.toBe(original);
        expect(inherited?.id).toBe('our-economist');
        expect(inherited?.ink?.series?.single).toBe('#6b3fa0');
        expect(inherited?.ink?.surface).toEqual(original.ink?.surface);
        expect(inherited?.structure?.grid?.measure).toBe('omit');
        expect(inherited?.structure?.grid?.category).toBe(original.structure?.grid?.category);
        expect(original.ink?.series?.single).not.toBe('#6b3fa0');
    });

    it('replaces arrays rather than inventing a merged palette', () => {
        const categorical = ['#111111', '#eeeeee'];
        const inherited = resolveThemeSpec({
            extends: 'nyt',
            ink: { series: { categorical } },
        });
        expect(inherited?.ink?.series?.categorical).toEqual(categorical);
    });

    it('carries the type set in the house’s text ink over to the ink it is recoloured in', () => {
        const night = resolveThemeSpec({
            extends: 'nyt',
            ink: { surface: { source: 'house', canvas: '#141a24' }, text: { primary: '#f1e6cc', secondary: '#c9bc9c' } },
        });
        // The NYT states its headline in its primary ink and its deck in grey: both follow onto the dark page.
        expect(night?.type?.headline?.color).toBe('#f1e6cc');
        expect(night?.type?.deck?.color).not.toBe('#6b6b6b');
        // A colour the extension states itself is kept.
        const stated = resolveThemeSpec({ extends: 'nyt', ink: { text: { primary: '#222222' } }, type: { headline: { color: '#8a3b12' } } });
        expect(stated?.type?.headline?.color).toBe('#8a3b12');
        // An extension that leaves the ink alone leaves the type alone.
        expect(resolveThemeSpec({ extends: 'nyt', accent: '#000000' } as any)?.type).toEqual(resolveThemeSpec('nyt')?.type);
    });

    it('rejects an unknown inherited house', () => {
        expect(() => resolveThemeSpec({ extends: 'the-guardian' })).toThrow(/Unknown theme/);
    });

    it('assembles an inherited house through the public input', () => {
        const spec = build({
            extends: 'economist',
            id: 'our-economist',
            ink: { series: { single: '#6b3fa0' } },
        });
        expect(spec._theme?.id).toBe('our-economist');
        expect(spec._theme?.decisions?.series?.single).toBe('#6b3fa0');
    });

    /**
     * The guidance names a number of colours, and a number in prose drifts the
     * moment the palette beside it changes. It is the same number, so it has to
     * stay the same number — however the house chooses to word it.
     */
    it('states a colour count the house actually declares', () => {
        for (const preset of Object.values(THEME_PRESETS)) {
            const line = preset.guidance.split('\n')
                .find(l => /colour|key/i.test(l));
            const stated = line && /(\d+)/.exec(line);
            expect(stated, `${preset.id} says nothing about colour`).toBeTruthy();
            // A ThemeSpec may state no ink at all (the neutral house), but a
            // *shipped* house that names a colour count must declare it.
            const ink = preset.spec.ink;
            expect(ink, `${preset.id} declares no ink`).toBeDefined();
            const series = ink!.series as any;
            const declared = preset.spec.legend?.maxSwatches
                ?? (series.categorical as string[]).length;
            expect(Number(stated![1]), `${preset.id}`).toBe(declared);
        }
    });

    it('keeps the Economist zero rule structural rather than accent red', () => {
        const ink = THEME_PRESETS.economist.spec.ink!;
        expect(ink.structure?.zero).toBe(ink.structure?.axis);
        expect(ink.structure?.zero).not.toBe(ink.accent);
    });

    it('emphasizes McKinsey values with weight rather than a larger size', () => {
        const typography = THEME_PRESETS.mckinsey.spec.type!;
        expect(typography.valueLabel?.size).toBe(typography.axisLabel?.size);
        expect(typography.valueLabel?.weight).toBe('semibold');
    });
});

describe('cartoon mark character', () => {
    function scatter(count: number) {
        const values = Array.from({ length: count }, (_, i) => ({
            X: i % 100,
            Y: (i * 37) % 101,
        }));
        return assembleVegaLite({
            data: { values },
            semantic_types: { X: 'Quantity', Y: 'Quantity' },
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: 'X', y: 'Y' },
                baseSize: { width: 380, height: 320 },
            },
            theme_spec: THEME_PRESETS.cartoon.spec,
        } as any) as any;
    }

    function connected(themeSpec: ThemeSpec, count: number) {
        const values = Array.from({ length: count }, (_, i) => ({
            Step: i,
            X: 50 + Math.sin(i / 4) * 20,
            Y: 50 + Math.cos(i / 5) * 20,
        }));
        return assembleVegaLite({
            data: { values },
            semantic_types: { Step: 'Order', X: 'Quantity', Y: 'Quantity' },
            chart_spec: {
                chartType: 'Connected Scatter Plot',
                encodings: { x: 'X', y: 'Y', order: 'Step' },
            },
            theme_spec: themeSpec,
        } as any) as any;
    }

    it('puts the dark sticker edge around filled points', () => {
        const spec = scatter(12);
        expect(spec.config.point.stroke).toBe('#2e2b28');
        expect(spec.config.point.strokeWidth).toBe(2.5);
        expect(dotSize(spec)).toBe(170);

        const line = build(THEME_PRESETS.cartoon.spec);
        expect(line.config.line.point.stroke).toBe('#2e2b28');
        expect(line.config.line.point.strokeWidth).toBe(2.5);
    });

    it('uses the lab weight and breathing room for chart furniture', () => {
        const spec = scatter(12);
        for (const axis of [spec.config.axisX, spec.config.axisY]) {
            expect(axis.domainWidth).toBe(2.5);
            expect(axis.labelPadding).toBe(7);
        }
        expect(spec.config.axisX.gridWidth).toBe(0);
        expect(spec.config.axisY.gridWidth).toBe(1.5);
    });

    it('shrinks a dense point cloud without flattening sparse dots', () => {
        const dense = scatter(500);
        expect(dotSize(dense)).toBeLessThan(170);
        expect(dotSize(dense)).toBeGreaterThanOrEqual(20);
        expect(dense.config.point.strokeWidth).toBeLessThan(2.5);
        expect((dense._theme?.report ?? []).some((entry: any) => entry.code === 'dots-shrunk')).toBe(true);
    });

    it('leaves area axis geometry to Vega-Lite', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { Year: 2020, Region: 'A', Value: 10 },
                    { Year: 2021, Region: 'A', Value: 14 },
                    { Year: 2020, Region: 'B', Value: 5 },
                    { Year: 2021, Region: 'B', Value: 8 },
                ],
            },
            semantic_types: { Year: 'Year', Region: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: 'Year', y: 'Value', color: 'Region' },
                chartProperties: { stackMode: 'stack' },
            },
            theme_spec: THEME_PRESETS.cartoon.spec,
        } as any) as any;
        const spine = spec.layer?.find((layer: any) =>
            layer.__themeSynthetic && markTypeOf(layer.mark) === 'rule' && layer.encoding?.x?.value === 0);
        expect(spine).toBeUndefined();
        expect(JSON.stringify(spec._theme?.report ?? [])).not.toContain('closing edge');
    });

    it('lifts the band axis over surface-stroked bars instead of redrawing it', () => {
        const spec = assembleVegaLite({
            data: { values: [{ Group: 'A', Value: 10 }, { Group: 'B', Value: 14 }] },
            semantic_types: { Group: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: 'Value', y: 'Group' },
            },
            theme_spec: THEME_PRESETS.swiss.spec,
        } as any) as any;

        // No invented geometry: the old fix appended a rule at the measure's
        // zero, which sat a hair off the real domain and doubled it.
        const baseline = spec.layer?.find((layer: any) =>
            markTypeOf(layer.mark) === 'rule' &&
            layer.encoding?.x?.datum === 0 &&
            layer.encoding?.y === null);
        expect(baseline).toBeUndefined();

        // The band axis Vega already draws is simply drawn last.
        const bar = spec.layer?.find((l: any) => markTypeOf(l.mark) === 'bar') ?? spec;
        expect(bar.mark.stroke).toBe('#f4f1ea');
        expect(bar.encoding.y.axis.zindex).toBe(1);
        // The measure axis carries the grid, so it must stay behind the bars.
        expect(bar.encoding.x.axis?.zindex).toBeUndefined();
    });

    it('leaves the band axis alone for a house that does not stroke its bars', () => {
        const spec = assembleVegaLite({
            data: { values: [{ Group: 'A', Value: 10 }, { Group: 'B', Value: 14 }] },
            semantic_types: { Group: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: 'Value', y: 'Group' },
            },
            theme_spec: THEME_PRESETS.economist.spec,
        } as any) as any;
        const bar = spec.layer?.find((l: any) => markTypeOf(l.mark) === 'bar') ?? spec;
        expect(bar.encoding?.y?.axis?.zindex).toBeUndefined();
    });

    it('holds the sticker corner to a share of the bar it rounds', () => {
        const bars = (count: number) => assembleVegaLite({
            data: {
                values: Array.from({ length: count }, (_, i) => ({
                    G: `Cat${i}`, V: 100 + ((i * 37) % 400),
                })),
            },
            semantic_types: { G: 'Category', V: 'Quantity' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'G', y: 'V' } },
            theme_spec: THEME_PRESETS.cartoon.spec,
        } as any) as any;

        const barMark = (spec: any) =>
            (spec.layer ?? [spec]).find((l: any) => markTypeOf(l.mark) === 'bar')?.mark;

        // Wide bars have room for the house's full roundness.
        expect(bars(5).config.bar.cornerRadiusEnd).toBe(10);
        expect(barMark(bars(5))?.cornerRadiusEnd).toBeUndefined();

        // Thin bars keep the same *fraction* instead of being rounded away.
        const thin = bars(60);
        const radius = barMark(thin)?.cornerRadiusEnd;
        expect(radius).toBeLessThan(10);
        expect(radius).toBeGreaterThan(0);
        expect(JSON.stringify(thin._theme?.report ?? [])).toContain('round the bar away');
    });

    it('keeps ranged histogram bars square under Power BI', () => {
        const spec = assembleVegaLite({
            data: {
                values: [1.7, 1.9, 2.1, 2.4, 3.1, 3.4, 3.8, 4.2, 4.6].map((duration) => ({
                    'Duration (min)': duration,
                })),
            },
            semantic_types: { 'Duration (min)': 'Quantity' },
            chart_spec: { chartType: 'Histogram', encodings: { x: 'Duration (min)' } },
            theme_spec: THEME_PRESETS.powerbi.spec,
        } as any) as any;

        const barMark = (spec.layer ?? [spec]).find((l: any) => markTypeOf(l.mark) === 'bar')?.mark;
        expect(spec.config.bar.cornerRadiusEnd).toBe(3);
        expect(barMark?.cornerRadiusEnd).toBe(0);
    });

    it('keeps a crowded trajectory in the lab dot-to-line proportion', () => {
        const diameter = (size: number) => 2 * Math.sqrt(size / Math.PI);
        const ratioOf = (spec: any) => {
            const mark = markOf(spec);
            return diameter(mark.point.size) / (mark.strokeWidth ?? spec.config.line.strokeWidth);
        };

        const sparse = connected(THEME_PRESETS.cartoon.spec, 8);
        // Untouched, the house's own bead: 170px² on a 5px line.
        expect(markOf(sparse).point.size).toBe(170);
        expect(markOf(sparse).strokeWidth).toBeUndefined();

        // The dot and the line shrink together, so the proportion the house
        // authored survives the crowding rather than fattening with it.
        for (const count of [20, 35, 55]) {
            const spec = connected(THEME_PRESETS.cartoon.spec, count);
            expect(markOf(spec).point.size).toBeLessThan(170);
            expect(markOf(spec).strokeWidth).toBeLessThan(5);
            expect(ratioOf(spec)).toBeCloseTo(ratioOf(sparse), 1);
        }
    });

    it('keeps connected dots in the line ink and scales a crowded cartoon path', () => {
        const swiss = connected(THEME_PRESETS.swiss.spec, 55);
        const swissMark = markOf(swiss);
        expect(swissMark.point.color).toBe(swissMark.color);
        expect(swissMark.strokeWidth).toBeUndefined();
        expect(swiss.config.line.strokeWidth).toBe(3);

        const cartoon = connected(THEME_PRESETS.cartoon.spec, 55);
        const cartoonMark = markOf(cartoon);
        expect(cartoonMark.point.color).toBe(cartoonMark.color);
        expect(cartoonMark.point.size).toBeLessThan(170);
        expect(cartoonMark.point.strokeWidth).toBeLessThan(2.5);
        expect(cartoonMark.strokeWidth).toBeLessThan(5);
        expect(JSON.stringify(cartoon._theme?.report ?? [])).toContain('same bead on the same string');
    });
});

describe('theme chartDefaults', () => {
    it('applies a house option the caller did not state', () => {
        const spec = build(theme({ chartDefaults: { 'Line Chart': { showPoints: true } } }));
        expect(markOf(spec).point).toBeTruthy();
    });

    it('yields to the same option stated in the chart spec', () => {
        const spec = build(
            theme({ chartDefaults: { 'Line Chart': { showPoints: true } } }),
            { showPoints: false },
        );
        expect(markOf(spec).point).toBeFalsy();
        expect(JSON.stringify(spec._theme?.report ?? [])).toContain('showPoints');
    });

    it('drops an option the chart type does not declare, and says so', () => {
        const spec = build(theme({ chartDefaults: { '*': { notAnOption: 3 } } }));
        expect(JSON.stringify(spec._theme?.report ?? [])).toContain('notAnOption');
    });

    it('drops an option that changes how the data is read, and says so', () => {
        const usesLogScale = (spec: any) => JSON.stringify(spec).includes('"type":"log"');
        expect(usesLogScale(build(theme({}), { logScale_y: true }))).toBe(true);

        const spec = build(theme({ chartDefaults: { 'Line Chart': { logScale_y: true } } }));
        expect(usesLogScale(spec)).toBe(false);
        expect(JSON.stringify(spec._theme?.report ?? [])).toContain('changes how the data is read');
    });
});

describe('faceted rose theme labels', () => {
    it.each(['nyt', 'mckinsey', 'swiss'])('preserves data-driven radii and categorical angles (%s)', async (themeSpec) => {
        const fixture = TEST_GENERATORS['Rose Chart']()[6];
        const spec: any = assembleVegaLite({
            data: { values: fixture.data },
            semantic_types: { Direction: 'Category', Speed: 'Quantity', Year: 'Year' },
            chart_spec: {
                chartType: 'Rose Chart', chartProperties: fixture.chartProperties,
                encodings: { x: 'Direction', y: 'Speed', column: 'Year' },
            },
            theme_spec: themeSpec,
        });
        const view = new View(parse(compileVegaLite(spec).spec), { renderer: 'none' });
        try {
            await view.runAsync();
            const arcs: any[] = [];
            const texts: any[] = [];
            const visit = (item: any): void => {
                if (item.mark?.marktype === 'arc') arcs.push(item);
                if (item.mark?.marktype === 'text') texts.push(item.text);
                for (const child of item.items ?? []) visit(child);
            };
            visit((view.scenegraph() as any).root);
            expect(arcs).toHaveLength(fixture.data.length);
            for (const arc of arcs) {
                expect(Number.isFinite(arc.outerRadius)).toBe(true);
                expect(arc.outerRadius).toBeGreaterThan(0);
                expect(Number.isFinite(arc.startAngle)).toBe(true);
                expect(Number.isFinite(arc.endAngle)).toBe(true);
                expect(arc.endAngle - arc.startAngle).toBeCloseTo(Math.PI / 4);
            }
            expect(new Set(arcs.map(arc => arc.outerRadius)).size).toBeGreaterThan(1);
            expect(texts.map(String)).not.toContain('NaN');
        } finally {
            view.finalize();
        }
    });
});

describe('theme compileDefaults', () => {
    it('supplies a base size the chart spec left open', () => {
        const wide = build(theme({ compileDefaults: { baseSize: { width: 640, height: 400 } } }));
        const narrow = build(theme({ compileDefaults: { baseSize: { width: 300, height: 400 } } }));
        expect(wide._width).toBeGreaterThan(narrow._width);
    });

    it('yields to a base size the chart spec states', () => {
        const stated = (themeSpec: ThemeSpec) => assembleVegaLite({
            data: { values: DATA },
            semantic_types: { Year: 'Year', Sales: 'Quantity' },
            chart_spec: {
                chartType: 'Line Chart',
                encodings: { x: 'Year', y: 'Sales' },
                baseSize: { width: 300, height: 200 },
            },
            theme_spec: themeSpec,
        } as any) as any;
        const housePrefersWide = stated(theme({ compileDefaults: { baseSize: { width: 900, height: 700 } } }));
        const houseSaysNothing = stated(theme({}));
        expect(housePrefersWide._width).toBe(houseSaysNothing._width);
    });

    it('declares an explicit sparse band-fit preference for every house', () => {
        const expected = {
            apple: 1,
            cartoon: 0.75,
            datawrapper: 1,
            economist: 0.55,
            material: 1,
            mckinsey: 0.35,
            nature: 0.2,
            nyt: 0.7,
            pop: 0.85,
            powerbi: 1,
            'powerbi-light': 1,
            swiss: 0.5,
        };

        expect(Object.fromEntries(Object.keys(THEME_PRESETS).map((id) => [
            id,
            resolveThemeSpec(id)?.layout?.bandStepFit,
        ]))).toEqual(expected);
    });

    it('realizes McKinsey bars with substantial marks and airy category rhythm', () => {
        const values = Array.from({ length: 10 }, (_, index) => ({
            Category: `Item ${index + 1}`,
            Value: 100 - index,
        }));
        const spec = assembleVegaLite({
            data: { values },
            semantic_types: { Category: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { y: 'Category', x: 'Value' },
                canvasSize: { width: 720, height: 720 },
            },
            theme_spec: 'mckinsey',
        } as any) as any;
        const bar = (spec.layer ?? []).find((layer: any) => markTypeOf(layer.mark) === 'bar');
        const step = spec.height.step;
        expect(step).toBeGreaterThanOrEqual(31);
        expect(step).toBeLessThanOrEqual(33);
        expect(bar.encoding.y.scale.paddingInner).toBeCloseTo(0.3);
        const solidMark = step * (1 - bar.encoding.y.scale.paddingInner);
        expect(solidMark).toBeCloseTo(step * 0.7);
        expect(solidMark).toBeGreaterThan(24 * 0.7);
    });

    it('lets a caller tune theme band fit without losing theme occupancy', () => {
        const values = Array.from({ length: 12 }, (_, index) => ({
            Category: `P${index + 1}`,
            Value: index + 1,
        }));
        const compile = (bandStepFit: number) => assembleVegaLite({
            data: { values },
            semantic_types: { Category: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: 'Category', y: 'Value' },
                baseSize: { width: 440, height: 300 },
                canvasSize: { width: 720, height: 300 },
            },
            theme_spec: 'mckinsey',
            options: { bandStepFit },
        } as any) as any;

        const fixed = compile(0);
        const filled = compile(1);
        const bar = (filled.layer ?? []).find((layer: any) => markTypeOf(layer.mark) === 'bar');
        expect(filled.width.step).toBeGreaterThan(fixed.width.step);
        expect(bar.encoding.x.scale.paddingInner).toBeCloseTo(0.3);
    });

    it('applies McKinsey occupancy to a waterfall inherited category scale', () => {
        const values = Array.from({ length: 12 }, (_, index) => ({
            Month: `2025-${String(index + 1).padStart(2, '0')}`,
            Change: index === 0 ? 400 : index % 3 === 0 ? -120 : 180,
        }));
        const input = (chartType: string): any => ({
            data: { values },
            semantic_types: { Month: 'Category', Change: 'Quantity' },
            chart_spec: {
                chartType,
                encodings: { x: 'Month', y: 'Change' },
                canvasSize: { width: 720, height: 720 },
            },
            theme_spec: 'mckinsey',
        });
        const spec = assembleVegaLite(input('Waterfall Chart')) as any;
        const barSpec = assembleVegaLite(input('Bar Chart')) as any;
        expect(spec.encoding.x.scale.paddingInner).toBeCloseTo(0.3);
        // The waterfall's key and running totals take room the bar's do not; given the bar's room, it fits the bar's steps.
        const sameRoom = waterfallInBarRoom(input('Waterfall Chart'), input('Bar Chart'));
        expect([sameRoom._width, sameRoom._height]).toEqual([barSpec._width, barSpec._height]);
        expect(spec.encoding.x.axis?.labelAngle).toBeUndefined();
    });

    it('keeps bar-chart category labeling when waterfall rebuilds its x encoding', () => {
        const values = Array.from({ length: 12 }, (_, index) => ({
            Month: `2025-${String(index + 1).padStart(2, '0')}`,
            Change: index === 0 ? 400_000 : index % 3 === 0 ? -120_000 : 180_000,
        }));
        const input = (chartType: 'Bar Chart' | 'Waterfall Chart'): any => ({
            data: { values },
            semantic_types: { Month: 'Category', Change: 'Quantity' },
            chart_spec: {
                chartType,
                encodings: { x: 'Month', y: 'Change' },
                baseSize: { width: 440, height: 440 },
                canvasSize: { width: 720, height: 440 },
            },
            theme_spec: 'powerbi',
        });

        const bar = assembleVegaLite(input('Bar Chart')) as any;
        const waterfall = waterfallInBarRoom(input('Waterfall Chart'), input('Bar Chart'));
        const categoryX = (node: any): any => {
            if (!node || typeof node !== 'object') return undefined;
            if (node.encoding?.x?.field === 'Month') return node.encoding.x;
            for (const value of Object.values(node)) {
                const found = categoryX(value);
                if (found) return found;
            }
            return undefined;
        };
        expect(categoryX(waterfall)?.axis).toEqual(categoryX(bar)?.axis);
        expect(waterfall.config.axisX).toEqual(bar.config.axisX);
    });

    it('gives a waterfall a category step even where the steps are dates', () => {
        // The template draws its steps on a band scale whatever the column
        // holds. Sized as a temporal axis instead, the bands get no step at all
        // and the house's sparse fit has nothing to widen.
        const values = Array.from({ length: 12 }, (_, index) => ({
            period: `2025-${String(index + 1).padStart(2, '0')}`,
            newUsers: index === 0 ? 400_000 : index % 3 === 0 ? -120_000 : 180_000,
        }));
        const compile = (bandStepFit: number) => assembleVegaLite({
            data: { values },
            semantic_types: { period: 'YearMonth', newUsers: 'Profit' },
            chart_spec: {
                chartType: 'Waterfall Chart',
                encodings: { x: 'period', y: 'newUsers' },
                canvasSize: { width: 720, height: 720 },
            },
            theme_spec: 'powerbi',
            options: { bandStepFit },
        } as any) as any;

        const fixed = compile(0);
        const filled = compile(1);
        expect(typeof fixed.width?.step).toBe('number');
        expect(filled.width.step).toBeGreaterThan(fixed.width.step);
    });

    it('never prints a house label off a template\'s own working column', () => {
        // A waterfall binds its bars to where each step starts, so a house
        // label layer reaching for "the measure" finds `__wf_prev_sum` and
        // prints the running total under the bar — 0 on the opening step.
        const values = Array.from({ length: 12 }, (_, index) => ({
            period: `2025-${String(index + 1).padStart(2, '0')}`,
            newUsers: index === 0 ? 400_000 : index % 3 === 0 ? -120_000 : 180_000,
        }));
        const compile = (chartProperties?: Record<string, unknown>) => assembleVegaLite({
            data: { values },
            semantic_types: { period: 'YearMonth', newUsers: 'Profit' },
            chart_spec: {
                chartType: 'Waterfall Chart',
                encodings: { x: 'period', y: 'newUsers' },
                canvasSize: { width: 720, height: 720 },
                ...(chartProperties ? { chartProperties } : {}),
            },
            theme_spec: 'powerbi-light',
        } as any) as any;

        const textFields = (spec: any): string[] => {
            const found: string[] = [];
            const walk = (node: any): void => {
                if (!node || typeof node !== 'object') return;
                if (markTypeOf(node.mark) === 'text' && node.encoding?.text?.field) {
                    found.push(node.encoding.text.field);
                }
                Object.values(node).forEach(walk);
            };
            walk(spec);
            return found;
        };

        expect(textFields(compile())).toEqual([]);
        // Asked for, the template prints its own — the step and the total.
        expect(textFields(compile({ showValueLabels: true })).length).toBeGreaterThan(0);
    });

    it('keeps category names flat — widened, shrunk or as they are — before it turns them', () => {
        const compile = (prefix: string) => assembleVegaLite({
            data: {
                values: Array.from({ length: 12 }, (_, index) => ({
                    Month: `${prefix}${String(index + 1).padStart(2, '0')}`,
                    Change: index + 1,
                })),
            },
            semantic_types: { Month: 'Category', Change: 'Quantity' },
            chart_spec: {
                chartType: 'Waterfall Chart',
                encodings: { x: 'Month', y: 'Change' },
                baseSize: { width: 440, height: 440 },
                canvasSize: { width: 720, height: 440 },
            },
            theme_spec: 'powerbi',
        } as any) as any;

        // `FY2025-01` is wider than its band even at the house's least size: the first step
        // of the path, `wrap`, holds it whole on one line in bands widened within the stretch
        // budget, so it stays flat rather than turning.
        const long = compile('FY2025-');
        expect(long.config.axisX.labelAngle ?? 0).toBe(0);
        expect(long.width.step).toBeGreaterThan(compile('P').width.step);

        // `2025-01` fits once set a little smaller: it shrinks, not past the floor, and stays flat.
        const shrunk = compile('2025-');
        expect(shrunk.config.axisX.labelAngle).toBe(0);
        expect(shrunk.config.axisX.labelFontSize).toBeLessThan(compile('P').config.axisX.labelFontSize);
        expect(shrunk.config.axisX.labelFontSize).toBeGreaterThanOrEqual(compile('P').config.axisX.labelFontSize * 0.75);

        // `P01` fits, so the house keeps the straight labels it asked for.
        expect(compile('P').config.axisX.labelAngle).toBe(0);
    });
});

describe('theme annotation.unitsInAxisTitle', () => {
    const withUnit = (themeSpec: ThemeSpec) => assembleVegaLite({
        data: { values: DATA },
        semantic_types: {
            Year: 'Year',
            Sales: { semanticType: 'Amount', unit: 'kg' },
        },
        chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'Sales' } },
        theme_spec: themeSpec,
    } as any) as any;

    function yTitle(spec: any): unknown {
        const node = spec.layer?.find((l: any) => l.encoding?.y) ?? spec;
        return node.encoding?.y?.axis?.title ?? node.encoding?.y?.title;
    }

    it('states the unit in the title where the house keeps titles', () => {
        const spec = withUnit(theme({
            annotation: { axisTitles: 'always', unitsInAxisTitle: true },
        }));
        expect(yTitle(spec)).toBe('Sales (kg)');
    });

    it('states a measurement unit in the title the house keeps, asked or not, and leaves the ticks bare', () => {
        const spec = withUnit(theme({ annotation: { axisTitles: 'always', unit: 'everyTick' } }));
        expect(yTitle(spec)).toBe('Sales (kg)');
        const node = spec.layer?.find((l: any) => l.encoding?.y) ?? spec;
        expect(node.encoding?.y?.axis?.labelExpr ?? '').not.toContain('kg');
    });

    it.each(['lastTick', 'everyTick'] as const)('does not duplicate formatted currency with %s units', async (unit) => {
        const spec = assembleVegaLite({
            data: { values: DATA },
            semantic_types: { Year: 'Year', Sales: { semanticType: 'Price', unit: 'USD' } },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: 'Sales' } },
            theme_spec: { extends: 'datawrapper', annotation: { unit } },
        } as any) as any;
        const view = new View(parse(compileVegaLite(spec).spec), { renderer: 'none' });
        try {
            const svg = await view.toSVG();
            const labels = [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)]
                .map((match) => match[1]).filter((label) => label.includes('$') && /\d/.test(label));
            expect(labels.length).toBeGreaterThan(0);
            expect(labels.every((label) => /^\$\d/.test(label))).toBe(true);
        } finally {
            view.finalize();
        }
    });
});

describe('theme annotation.pointEmphasis', () => {
    const emphasised = (spec: any) => (spec.layer ?? []).filter(
        (l: any) => l.__themeSynthetic && markTypeOf(l.mark) === 'point',
    );

    it('dots the latest reading on a line', () => {
        const spec = build(theme({ annotation: { pointEmphasis: 'latest' } }));
        const dots = emphasised(spec);
        expect(dots).toHaveLength(1);
        expect(JSON.stringify(dots[0].transform)).toContain('row_number');
    });

    it('says nothing where the line already shows every point', () => {
        const spec = build(
            theme({ annotation: { pointEmphasis: 'latest' } }),
            { showPoints: true },
        );
        expect(emphasised(spec)).toHaveLength(0);
        expect(JSON.stringify(spec._theme?.report ?? [])).toContain('already shows every observation');
    });
});

describe('a printed value carries the unit no axis can', () => {
    const SHARES = [
        { Browser: 'Chrome', Share: 65 },
        { Browser: 'Safari', Share: 20 },
        { Browser: 'Edge', Share: 10 },
        { Browser: 'Other', Share: 5 },
    ];
    const pie = (extra: Partial<ThemeSpec>) => assembleVegaLite({
        data: { values: SHARES },
        semantic_types: { Browser: 'Category', Share: 'Quantity' },
        chart_spec: { chartType: 'Pie Chart', encodings: { size: 'Share', color: 'Browser' } },
        theme_spec: theme({
            dataLabels: { show: 'always', placement: 'atMark', inkMode: 'fixed' },
            ...extra,
        }),
    } as any) as any;

    function labelText(spec: any): any {
        const walk = (node: any, owner: any): any => {
            if (!node || typeof node !== 'object') return undefined;
            if (markTypeOf(node.mark) === 'text') return { text: node.encoding?.text, transform: owner?.transform };
            for (const key of ['layer', 'vconcat', 'hconcat', 'concat'] as const) {
                for (const child of node[key] ?? []) {
                    const found = walk(child, node);
                    if (found) return found;
                }
            }
            return node.spec ? walk(node.spec, node.spec) : undefined;
        };
        return walk(spec, spec) ?? {};
    }

    it('appends the unit to each slice value', () => {
        const spec = pie({ annotation: { unit: 'lastTick' } });
        const { text, transform } = labelText(spec);
        expect(text?.field).toBe('__flintValueWithUnit');
        expect(JSON.stringify(transform)).toContain('%');
    });

    it('carries the share % even where the house states no unit', () => {
        // A pie slice summing to 100 *is* a percentage — the % is the number's
        // meaning, not a house flourish, and the pie has no axis to hold it. So
        // it rides on the value whatever the house's axis-unit policy.
        const { text, transform } = labelText(pie({}));
        expect(text?.field).toBe('__flintValueWithUnit');
        expect(JSON.stringify(transform)).toContain('%');
    });

    it('leaves raw amounts bare — a pie that is not shares keeps its numbers', () => {
        const AMOUNTS = [
            { Browser: 'Chrome', Share: 650 },
            { Browser: 'Safari', Share: 200 },
            { Browser: 'Edge', Share: 100 },
            { Browser: 'Other', Share: 50 },
        ];
        const spec = assembleVegaLite({
            data: { values: AMOUNTS },
            semantic_types: { Browser: 'Category', Share: 'Quantity' },
            chart_spec: { chartType: 'Pie Chart', encodings: { size: 'Share', color: 'Browser' } },
            theme_spec: theme({
                dataLabels: { show: 'always', placement: 'atMark', inkMode: 'fixed' },
            }),
        } as any) as any;
        const { text } = labelText(spec);
        expect(text?.field).toBe('Share');
    });
});

describe('a cell in a grid is a position', () => {
    const GRID = [
        { City: 'Cairo', Month: 'Jan', Temp: 14 },
        { City: 'Cairo', Month: 'Feb', Temp: 16 },
        { City: 'Oslo', Month: 'Jan', Temp: -4 },
        { City: 'Oslo', Month: 'Feb', Temp: -2 },
    ];
    const heatmap = (themeSpec: ThemeSpec) => assembleVegaLite({
        data: { values: GRID },
        semantic_types: { City: 'Category', Month: 'Category', Temp: 'Quantity' },
        chart_spec: { chartType: 'Heatmap', encodings: { x: 'Month', y: 'City', color: 'Temp' } },
        theme_spec: themeSpec,
    } as any) as any;

    it('prints the value in the cell, in ink that follows the ramp', () => {
        const spec = heatmap(theme({
            dataLabels: { show: 'always', placement: 'atMark', inkMode: 'contrastWithMark' },
            ink: {
                surface: { canvas: '#ffffff' },
                series: { single: '#333333', sequential: { stops: ['#eef3f8', '#051c2c'] } },
            },
        } as Partial<ThemeSpec>));
        const label = (spec.layer ?? []).find(
            (l: any) => l.__themeSynthetic && markTypeOf(l.mark) === 'text',
        );
        expect(label).toBeTruthy();
        expect(label.encoding.text.field).toBe('Temp');
        expect(label.mark.baseline).toBe('middle');
        expect(label.encoding.color.field).toBe('Temp');
        expect(label.encoding.color.scale.type).toBe('quantize');
        expect(new Set(label.encoding.color.scale.range).size).toBeGreaterThan(1);
    });

    it('chooses the higher-contrast theme ink for each ramp interval', () => {
        const spec = heatmap(theme({
            dataLabels: { show: 'always', placement: 'atMark', inkMode: 'contrastWithMark' },
            ink: {
                surface: { canvas: '#ffffff' },
                text: { primary: '#111111', inverse: '#ffffff' },
                series: { single: '#333333', sequential: { stops: ['#f4a19a', '#f4a19a'] } },
            },
        } as Partial<ThemeSpec>));
        const label = (spec.layer ?? []).find(
            (layer: any) => layer.__themeSynthetic && markTypeOf(layer.mark) === 'text',
        );
        expect(new Set(label.encoding.color.scale.range)).toEqual(new Set(['#111111']));
    });

    it('honours a house that reads signed values with a sequential ramp', () => {
        const sequential = ['#eef3f8', '#9db8d2', '#051c2c'];
        const spec = heatmap(theme({
            ink: {
                surface: { canvas: '#ffffff' },
                series: {
                    single: '#051c2c',
                    sequential: { stops: sequential },
                    diverging: { stops: ['#2251ff', '#eef3f8', '#b4472e'] },
                    selection: { signed: 'sequential' },
                },
            },
        } as Partial<ThemeSpec>)) as any;
        expect(spec.encoding.color.scale.range).toEqual(sequential);
    });

    it('keeps sparse grid cells near the fixed readability target on a wide canvas', () => {
        const months = Array.from({ length: 12 }, (_, index) => `M${index + 1}`);
        const cities = ['Cairo', 'Oslo', 'Seattle', 'Singapore'];
        const spec = assembleVegaLite({
            data: {
                values: cities.flatMap((City, cityIndex) =>
                    months.map((Month, monthIndex) => ({ City, Month, Temp: cityIndex + monthIndex }))),
            },
            semantic_types: { City: 'Category', Month: 'Category', Temp: 'Quantity' },
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: 'Month', y: 'City', color: 'Temp' },
                baseSize: { width: 440, height: 300 },
            },
        } as any) as any;
        expect(spec.width.step).toBeGreaterThanOrEqual(28);
        expect(spec.width.step).toBeLessThanOrEqual(30);
        expect(spec.height.step).toBe(spec.width.step);
    });
});

/**
 * A wedge sits in no band, so the gap between two of them has to come out of
 * the shapes themselves. The house says how wide, and says it separately from
 * how it rules its bars — a half-pixel hairline that keeps two stacked
 * segments apart disappears entirely on a circle.
 */
describe('holding wedges apart', () => {
    const SHARE = [
        { Browser: 'Chrome', Share: 65 },
        { Browser: 'Safari', Share: 12 },
        { Browser: 'Edge', Share: 12 },
        { Browser: 'Firefox', Share: 6 },
        { Browser: 'Other', Share: 5 },
    ];
    const pie = (themeSpec: ThemeSpec, innerRadius = 0) => assembleVegaLite({
        data: { values: SHARE },
        semantic_types: { Browser: 'Category', Share: 'Percentage' },
        chart_spec: {
            chartType: innerRadius ? 'Donut Chart' : 'Pie Chart',
            encodings: { size: 'Share', color: 'Browser' },
            ...(innerRadius ? { chartProperties: { innerRadius } } : {}),
        },
        theme_spec: themeSpec,
    } as any) as any;

    const arcOf = (spec: any): any => {
        let found: any;
        JSON.stringify(spec, (_k, v) => {
            if (!found && v && (v.type === 'arc' || v === 'arc')) found = v;
            return v;
        });
        return found;
    };

    it('cuts the wedges with a rule in the surface', () => {
        const spec = pie(theme({
            marks: { slice: { gap: 1.5 } },
        } as Partial<ThemeSpec>));
        const arc = arcOf(spec);
        expect(arc.strokeWidth).toBe(1.5);
        expect(arc.stroke).toBe('#ffffff');
    });

    it('holds a donut apart the same way', () => {
        const arc = arcOf(pie(theme({ marks: { slice: { gap: 2 } } } as Partial<ThemeSpec>), 50));
        expect(arc.strokeWidth).toBe(2);
    });

    /**
     * A house that says nothing about wedges is not silent: it has already
     * said how it holds adjoining marks apart.
     */
    it('falls back to the way the house rules its bars', () => {
        const arc = arcOf(pie(theme({
            marks: { separator: { presence: 'hairline', source: 'surface', width: 1 } },
        } as Partial<ThemeSpec>)));
        expect(arc.strokeWidth).toBe(1);
    });

    it('leaves the wedges flush when the house holds nothing apart', () => {
        const arc = arcOf(pie(theme({})));
        expect(arc.strokeWidth).toBeUndefined();
    });

    it('swings the wedges apart when the house asks for an angle', () => {
        const spec = pie(theme({
            marks: { slice: { gap: 4, gapStyle: 'pad' } },
        } as Partial<ThemeSpec>));
        const arc = arcOf(spec);
        expect(arc.padAngle).toBeGreaterThan(0);
        expect(arc.stroke).toBeUndefined();
        // 5 wedges at 4px is well inside what the circumference can give.
        expect(arc.padAngle).toBeLessThan((2 * Math.PI * 0.15) / 5);
    });

    /**
     * Past a point the gaps are the chart. The house's width is honoured until
     * the pads would take a sixth of the circle between them.
     */
    it('holds the angle where the wedges would run out', () => {
        const many = Array.from({ length: 40 }, (_, i) => ({ Browser: `B${i}`, Share: 1 }));
        const spec = assembleVegaLite({
            data: { values: many },
            semantic_types: { Browser: 'Category', Share: 'Percentage' },
            chart_spec: { chartType: 'Pie Chart', encodings: { size: 'Share', color: 'Browser' } },
            theme_spec: theme({ marks: { slice: { gap: 8, gapStyle: 'pad' } } } as Partial<ThemeSpec>),
        } as any) as any;
        const arc = arcOf(spec);
        expect(arc.padAngle).toBeCloseTo((2 * Math.PI * 0.15) / 40, 6);
        expect(spec._theme.report.some((r: any) => /held at/.test(r.message))).toBe(true);
    });
});

/**
 * Two things a house says that nothing used to read: how much ink a connector
 * deserves, and how far a label sits from the mark it names.
 */
describe('stems and the labels above them', () => {
    const CO2 = [
        { Country: 'Qatar', Tonnes: 37 },
        { Country: 'UAE', Tonnes: 22 },
        { Country: 'India', Tonnes: 2 },
    ];
    const lollipop = (themeSpec: ThemeSpec) => assembleVegaLite({
        data: { values: CO2 },
        semantic_types: { Country: 'Country', Tonnes: 'Quantity' },
        chart_spec: { chartType: 'Lollipop Chart', encodings: { x: 'Country', y: 'Tonnes' }, chartProperties: { showValueLabels: true } },
        theme_spec: themeSpec,
    } as any) as any;

    const layerWith = (spec: any, type: string): any => {
        let found: any;
        walkSpec(spec, (n) => {
            if (!found && n.mark && (n.mark.type ?? n.mark) === type) found = n;
        });
        return found;
    };
    function walkSpec(node: any, visit: (n: any) => void): void {
        if (!node || typeof node !== 'object') return;
        visit(node);
        for (const key of ['layer', 'hconcat', 'vconcat', 'concat']) {
            for (const child of node[key] ?? []) walkSpec(child, visit);
        }
        if (node.spec) walkSpec(node.spec, visit);
    }

    /**
     * The stem states a distance whose two ends are already drawn, so it is
     * structure, not a series.
     */
    it('demotes the stem to the house\'s structural hairline', () => {
        const spec = lollipop(theme({
            marks: { connector: { presence: 'hairline', weight: 1 } },
            ink: {
                surface: { canvas: '#ffffff' },
                series: { single: '#18a1cd' },
                structure: { rule: '#333333' },
            },
        } as Partial<ThemeSpec>));
        const stem = layerWith(spec, 'rule');
        expect(stem.mark.strokeWidth).toBe(1);
        expect(stem.mark.color).toBeTruthy();
        expect(stem.mark.color).not.toBe('#18a1cd');
    });

    /**
     * The offset is measured from the anchor, and a dot's anchor is its
     * centre: the gap has to clear the radius before it is a gap at all.
     */
    it('clears the dot before it starts counting the gap', () => {
        const spec = lollipop(theme({
            dataLabels: { show: 'always', placement: 'outsideMark' },
        } as Partial<ThemeSpec>));
        const label = layerWith(spec, 'text');
        const dot = layerWith(spec, 'circle') ?? layerWith(spec, 'point');
        const radius = Math.round(Math.sqrt(dot.mark.size / Math.PI));
        expect(radius).toBeGreaterThan(0);
        expect(label.mark.dy).toBe(-(4 + radius));
    });
});

describe('what a connector and a fit are allowed to say', () => {
    /**
     * A gridline is read through and sits at the bottom of the ordinal. A
     * connector is read as part of the mark, so a house whose rules are
     * already pale needs somewhere else to scale from.
     */
    it('scales the connector from its own ink where the house states one', () => {
        const spec = assembleVegaLite({
            data: { values: [{ Country: 'Qatar', Tonnes: 37 }, { Country: 'India', Tonnes: 2 }] },
            semantic_types: { Country: 'Country', Tonnes: 'Quantity' },
            chart_spec: { chartType: 'Lollipop Chart', encodings: { x: 'Country', y: 'Tonnes' } },
            theme_spec: theme({
                marks: { connector: { presence: 'full', weight: 1, style: 'dashed' } },
                ink: {
                    surface: { canvas: '#ffffff' },
                    series: { single: '#18a1cd' },
                    structure: { rule: '#dcdcdc', connector: '#c8c8c8' },
                },
            } as Partial<ThemeSpec>),
        } as any) as any;
        let stem: any;
        JSON.stringify(spec, (_k, v) => {
            if (!stem && v?.type === 'rule') stem = v;
            return v;
        });
        expect(stem.color).toBe('#c8c8c8');
        expect(stem.strokeDash).toEqual([4, 3]);
    });

    /**
     * A point on a line marks a reading. A fitted line has none: its vertices
     * are where the fit was sampled.
     */
    it('keeps the house\'s vertex points off a fitted line', () => {
        const rows = Array.from({ length: 12 }, (_, i) => ({ HP: 40 + i * 15, MPG: 40 - i * 2 }));
        const spec = assembleVegaLite({
            data: { values: rows },
            semantic_types: { HP: 'Quantity', MPG: 'Quantity' },
            chart_spec: {
                chartType: 'Regression',
                encodings: { x: 'HP', y: 'MPG' },
                chartProperties: { regressionMethod: 'linear' },
            },
            theme_spec: theme({
                marks: { point: { presence: 'full', size: 26 } },
            } as Partial<ThemeSpec>),
        } as any) as any;
        const fit = (spec.layer ?? []).find(
            (l: any) => (l.transform ?? []).some((t: any) => t.regression || t.loess),
        );
        expect(fit).toBeTruthy();
        expect(fit.mark.point).toBe(false);
        expect(spec.config.line.point).toBeTruthy();
    });
});

/**
 * Two dots and two connectors that a single number would get wrong. A vertex
 * marker is found against a line the eye is already on; a scatter's dot is
 * alone on the plot. A stem repeats a position already plotted; a bridge draws
 * a distance plotted nowhere else.
 */
describe('what a connector joins, and what a dot has to carry alone', () => {
    const PAIRS = [
        { Country: 'Japan', Sex: 'Male', Years: 81.5 }, { Country: 'Japan', Sex: 'Female', Years: 87.6 },
        { Country: 'Brazil', Sex: 'Male', Years: 69.0 }, { Country: 'Brazil', Sex: 'Female', Years: 76.0 },
        { Country: 'Nigeria', Sex: 'Male', Years: 51.0 }, { Country: 'Nigeria', Sex: 'Female', Years: 54.0 },
    ];

    const marks = (spec: any): any[] => {
        const out: any[] = [];
        JSON.stringify(spec, (_k, v) => {
            if (v && typeof v === 'object' && typeof v.type === 'string' && v.type !== 'quantitative') out.push(v);
            return v;
        });
        return out;
    };

    const dumbbell = (themeExtra: Partial<ThemeSpec>): any => assembleVegaLite({
        data: { values: PAIRS },
        semantic_types: { Country: 'Category', Sex: 'Category', Years: 'Quantity' },
        chart_spec: { chartType: 'Ranged Dot Plot', encodings: { y: 'Country', x: 'Years', color: 'Sex' } },
        theme_spec: theme(themeExtra as any),
    } as any) as any;

    it('draws the bridge at a mark\'s weight, not the stem\'s', () => {
        const spec = dumbbell({
            marks: {
                strokeWeight: 2,
                connector: { presence: 'full', weight: 0.8, spanWeight: 3 },
            },
            ink: { surface: { canvas: '#ffffff' }, structure: { rule: '#d3dce1' } },
        } as Partial<ThemeSpec>);
        const bridge = marks(spec).find((m: any) => m.type === 'line');
        expect(bridge.strokeWidth).toBe(3);
        // …and in structure's ink, not the ink of either dot it joins.
        expect(bridge.color).toBe('#d3dce1');
    });

    it('gives a silent house a bridge of its own line weight', () => {
        const spec = dumbbell({
            marks: { strokeWeight: 1.6, connector: { presence: 'full', weight: 0.8 } },
            ink: { surface: { canvas: '#ffffff' }, structure: { rule: '#d3dce1' } },
        } as Partial<ThemeSpec>);
        expect(marks(spec).find((m: any) => m.type === 'line').strokeWidth).toBe(1.6);
    });

    it('sizes a dot the same wherever one is drawn', () => {
        const rows = Array.from({ length: 12 }, (_, i) => ({ HP: 40 + i * 15, MPG: 40 - i * 2, Kind: `K${i % 3}` }));
        const houseSpec = theme({
            marks: { point: { presence: 'full', size: 45 } },
        } as Partial<ThemeSpec>);
        const at = (encodings: Record<string, unknown>) => assembleVegaLite({
            data: { values: rows },
            semantic_types: { HP: 'Quantity', MPG: 'Quantity', Kind: 'Category' },
            chart_spec: { chartType: 'Scatter Plot', encodings },
            theme_spec: houseSpec,
        } as any) as any;

        // The plain scatter is drawn as `circle`, which has its own config
        // block — sizing `point` alone would have missed it entirely.
        const plain = at({ x: 'HP', y: 'MPG' });
        expect(markTypeOf(plain.mark)).toBe('circle');
        expect(dotSize(plain)).toBe(45);

        // A shape encoding promotes the same scatter to the `point` mark. It
        // takes the house's size too — but from the mark, because
        // `config.point` is shared with the symbol Vega-Lite draws for a
        // line's vertices, whose size is a question about spacing.
        const shaped = at({ x: 'HP', y: 'MPG', shape: { field: 'Kind' } });
        expect(markTypeOf(shaped.mark)).toBe('point');
        expect(dotSize(shaped)).toBe(45);

        expect(plain.config.line.point.size).toBe(45);
    });
});

describe('pop positional structure', () => {
    it('makes the indexing grid secondary to the measure grid', () => {
        const spec = assembleVegaLite({
            data: { values: [{ X: 1, Y: 3 }, { X: 2, Y: 5 }, { X: 3, Y: 4 }] },
            semantic_types: { X: 'Quantity', Y: 'Quantity' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'X', y: 'Y' } },
            theme_spec: 'pop',
        } as any) as any;

        expect(spec.config.axisX.grid).toBe(true);
        expect(spec.config.axisX.gridWidth).toBe(0.5);
        expect(spec.config.axisY.grid).toBe(true);
        expect(spec.config.axisY.gridWidth).toBe(1);
        for (const axis of [spec.config.axisX, spec.config.axisY]) {
            expect(axis.gridColor).not.toBe('#111111');
            expect(axis.gridColor).not.toBe('#fff200');
        }
    });

    it('uses readable 1/2/5 spacing on a wide log scale', () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Income: 1_000, Years: 55 },
                { Income: 5_000, Years: 68 },
                { Income: 20_000, Years: 76 },
                { Income: 100_000, Years: 82 },
            ] },
            semantic_types: { Income: 'Quantity', Years: 'Quantity' },
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: 'Income', y: 'Years' },
                baseSize: { width: 720, height: 520 },
                chartProperties: { logScale_x: true },
            },
            theme_spec: 'pop',
        } as any) as any;

        expect(spec.encoding.x.scale.type).toBe('log');
        expect(spec.encoding.x.axis.values).toEqual(expect.arrayContaining([
            1_000, 2_000, 5_000, 10_000, 20_000, 50_000, 100_000,
        ]));
    });

    it('hides both guides on a two-position slope axis', () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Country: 'A', Year: 2000, Life: 62 },
                { Country: 'A', Year: 2021, Life: 67 },
                { Country: 'B', Year: 2000, Life: 72 },
                { Country: 'B', Year: 2021, Life: 78 },
            ] },
            semantic_types: { Country: 'Category', Year: 'Year', Life: 'Quantity' },
            chart_spec: {
                chartType: 'Slope Chart',
                encodings: { x: 'Year', y: 'Life', color: 'Country' },
            },
            theme_spec: 'pop',
        } as any) as any;

        expect(spec.config.axisX.grid).toBe(false);
        expect(spec.config.axisX.gridWidth).toBe(0);
        expect(spec.config.axisY.grid).toBe(true);
    });

    it('outlines observed heatmap cells without restoring axis grids', () => {
        const spec = assembleVegaLite({
            data: { values: [
                { City: 'Cairo', Month: '2025-01', Temp: 14 },
                { City: 'Cairo', Month: '2025-02', Temp: 15 },
                { City: 'Moscow', Month: '2025-01', Temp: -9 },
                { City: 'Moscow', Month: '2025-02', Temp: -7 },
            ] },
            semantic_types: { City: 'Category', Month: 'YearMonth', Temp: 'Quantity' },
            chart_spec: { chartType: 'Heatmap', encodings: { x: 'Month', y: 'City', color: 'Temp' } },
            theme_spec: 'pop',
        } as any) as any;
        let cell: any;
        JSON.stringify(spec, (_key, value) => {
            if (!cell && value?.type === 'rect') cell = value;
            return value;
        });

        expect(cell.stroke).not.toBe('#fff200');
        expect(cell.stroke).not.toBe('#111111');
        expect(cell.strokeWidth).toBe(1);
        expect(spec.config.axisX.grid).toBe(false);
        expect(spec.config.axisY.grid).toBe(false);
    });
});

/**
 * A cell adjoins on both axes and its fill is the reading, so how far apart
 * cells stand is not the same question as how far apart bars stand — and it is
 * a real difference between houses: flush cells read as a continuous field,
 * cut cells as a table of separate readings.
 */
describe('holding cells apart', () => {
    const GRID = [
        { City: 'Cairo', Month: 'Jan', Temp: 14 }, { City: 'Cairo', Month: 'Feb', Temp: 15 },
        { City: 'Moscow', Month: 'Jan', Temp: -9 }, { City: 'Moscow', Month: 'Feb', Temp: -7 },
    ];

    const heatmap = (themeExtra: Partial<ThemeSpec>): any => assembleVegaLite({
        data: { values: GRID },
        semantic_types: { City: 'Category', Month: 'Category', Temp: 'Quantity' },
        chart_spec: { chartType: 'Heatmap', encodings: { x: 'Month', y: 'City', color: 'Temp' } },
        theme_spec: theme(themeExtra as any),
    } as any) as any;

    const cell = (spec: any): any => {
        let found: any;
        JSON.stringify(spec, (_k, v) => {
            if (!found && v?.type === 'rect') found = v;
            return v;
        });
        return found;
    };

    it('cuts the cells apart in the surface, not in an ink the scale never named', () => {
        const spec = heatmap({
            marks: { tile: { gap: 1 } },
            ink: { surface: { canvas: '#ffffff' } },
        } as Partial<ThemeSpec>);
        expect(cell(spec).strokeWidth).toBe(1);
        expect(cell(spec).stroke).toBe('#ffffff');
    });

    it('leaves the field continuous where the house cuts nothing', () => {
        const spec = heatmap({ ink: { surface: { canvas: '#ffffff' } } } as Partial<ThemeSpec>);
        // Untouched, the mark is still the bare string the template wrote.
        expect(cell(spec)?.strokeWidth).toBeUndefined();
    });

    it('holds cells apart the way it holds bars apart when it says nothing', () => {
        const spec = heatmap({
            marks: { separator: { presence: 'hairline', source: 'surface', width: 1.5 } },
            ink: { surface: { canvas: '#ffffff' } },
        } as Partial<ThemeSpec>);
        expect(cell(spec).strokeWidth).toBe(1.5);
    });
});

/**
 * A size or opacity encoding is a *value* key, not a series-name key. A bubble
 * map has no colour series — its whole legend is the size scale — so the
 * "no series legend" decision must not sweep the size key away with it.
 */
describe('keeping a value key when there is no series legend', () => {
    const CITIES = [
        { City: 'Tokyo', lon: 139, lat: 35, Pop: 37 },
        { City: 'Delhi', lon: 77, lat: 28, Pop: 32 },
        { City: 'Cairo', lon: 31, lat: 30, Pop: 22 },
    ];
    const bubble = (themeSpec: ThemeSpec) => assembleVegaLite({
        data: { values: CITIES },
        semantic_types: { City: 'Category', lon: 'Longitude', lat: 'Latitude', Pop: 'Quantity' },
        chart_spec: {
            chartType: 'Scatter Plot',
            encodings: { x: 'lon', y: 'lat', size: 'Pop' },
        },
        theme_spec: themeSpec,
    } as any) as any;

    function sizeEnc(spec: any): any {
        let found: any;
        walkSpec(spec, (n) => {
            const e = n.encoding?.size;
            if (e?.field === 'Pop') found = e;
        });
        return found;
    }
    function walkSpec(node: any, visit: (n: any) => void): void {
        if (!node || typeof node !== 'object') return;
        visit(node);
        for (const key of ['layer', 'concat', 'hconcat', 'vconcat', 'spec']) {
            const child = (node as any)[key];
            if (Array.isArray(child)) child.forEach((c) => walkSpec(c, visit));
            else if (child) walkSpec(child, visit);
        }
    }

    it('does not null the size legend when the chart names no series', () => {
        const spec = bubble(theme({ ink: { surface: { canvas: '#ffffff' } } } as Partial<ThemeSpec>));
        const size = sizeEnc(spec);
        expect(size).toBeTruthy();
        expect(size.legend).not.toBeNull();
    });
});

/**
 * A composed chart has no single plot. Anything that budgets a mark against
 * the room it has must ask the view the mark is drawn in, not the outermost
 * one, or a narrow panel is measured against a plot several times its size.
 */
describe('vertex dots are budgeted against the panel that holds them', () => {
    const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const SPARK = MONTHS.flatMap((Month, i) =>
        ['Revenue', 'Users'].map((Metric) => ({ Metric, Month, Value: 10 + i + (Metric === 'Users' ? 5 : 0) })),
    );

    function walkScoped(node: any, outerW: number | undefined, visit: (n: any, w?: number) => void): void {
        if (!node || typeof node !== 'object') return;
        const w = typeof node.width === 'number' ? node.width : outerW;
        visit(node, w);
        for (const key of ['layer', 'concat', 'hconcat', 'vconcat']) {
            if (Array.isArray(node[key])) node[key].forEach((c: any) => walkScoped(c, w, visit));
        }
        if (node.spec) walkScoped(node.spec, w, visit);
        if (node.facet?.spec) walkScoped(node.facet.spec, w, visit);
    }

    /** Edge-to-edge ink of a dot: `size` is an area, and the stroke straddles. */
    function outerDiameter(size: number, strokeWidth: number): number {
        return 2 * Math.sqrt(size / Math.PI) + strokeWidth;
    }

    function sparkline(themeId: string): any {
        return assembleVegaLite({
            data: { values: SPARK },
            semantic_types: { Metric: 'Category', Month: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Sparkline',
                encodings: { x: 'Month', y: 'Value', color: 'Metric' },
                baseSize: { width: 300, height: 300 },
            },
            theme_spec: THEME_PRESETS[themeId].spec,
        } as any) as any;
    }

    it('shrinks the cartoon dot so it fits the gap between two readings', () => {
        const spec = sparkline('cartoon');
        let checked = 0;
        walkScoped(spec, spec._width, (node, width) => {
            const mark = node.mark;
            if (markTypeOf(mark) !== 'line' || typeof mark !== 'object') return;
            const dot = mark.point ?? spec.config?.line?.point;
            if (!dot || typeof dot !== 'object') return;
            expect(typeof width).toBe('number');
            // One reading per month along this panel.
            const spacing = (width as number) / MONTHS.length;
            expect(outerDiameter(dot.size, dot.strokeWidth ?? 0)).toBeLessThanOrEqual(spacing);
            checked++;
        });
        expect(checked).toBeGreaterThan(0);
    });

    it('leaves the dot alone where the panel is wide enough to hold it', () => {
        // The same house and the same twelve readings across a full-width plot
        // keep the authored size — the rule reacts to room, not to count.
        const spec = assembleVegaLite({
            data: { values: MONTHS.map((Month, i) => ({ Month, Value: 10 + i })) },
            semantic_types: { Month: 'Month', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Line Chart',
                encodings: { x: 'Month', y: 'Value' },
                baseSize: { width: 600, height: 300 },
            },
            theme_spec: THEME_PRESETS['cartoon'].spec,
        } as any) as any;
        const authored = THEME_PRESETS['cartoon'].spec.marks?.point?.size;
        expect(spec.config.line.point.size).toBe(authored);
        let overridden = false;
        walkScoped(spec, spec._width, (node) => {
            const mark = node.mark;
            if (markTypeOf(mark) !== 'line' || typeof mark !== 'object') return;
            if (mark.point && typeof mark.point === 'object' && mark.point.size != null) overridden = true;
        });
        expect(overridden).toBe(false);
    });
});

/**
 * A KPI card is drawn entirely in pixels, so none of it reaches the theme
 * through an encoding. Its progress bar is nonetheless the one part of the
 * tile that states a measurement, and it has to carry the house's ink.
 */
describe('KPI card progress bar takes house ink', () => {
    const KPIS = [
        { metric: 'Behind', value: 20, goal: 100 },
        { metric: 'On track', value: 70, goal: 100 },
        { metric: 'Exceeded', value: 130, goal: 100 },
    ];

    function card(themeId: string): any {
        return assembleVegaLite({
            data: { values: KPIS },
            semantic_types: { metric: 'Category', value: 'Quantity', goal: 'Quantity' },
            chart_spec: {
                chartType: 'KPI Card',
                encodings: { metric: 'metric', value: 'value', goal: 'goal' },
                baseSize: { width: 600, height: 240 },
            },
            theme_spec: THEME_PRESETS[themeId].spec,
        } as any) as any;
    }

    function bars(spec: any): Record<string, string> {
        const out: Record<string, string> = {};
        const visit = (n: any): void => {
            if (!n || typeof n !== 'object') return;
            if (Array.isArray(n)) { n.forEach(visit); return; }
            if (n.__themeRole && n.mark?.type === 'rect') out[n.__themeRole] = n.mark.fill;
            for (const k of Object.keys(n)) visit(n[k]);
        };
        visit(spec);
        return out;
    }

    for (const id of Object.keys(THEME_PRESETS)) {
        it(`${id}: the in-progress bar is the house's own ink`, () => {
            const spec = card(id);
            const found = bars(spec);
            expect(found.accent).toBe(THEME_PRESETS[id].spec.ink?.series?.single);
        });

        it(`${id}: met and missed stay distinguishable from in-progress`, () => {
            const found = bars(card(id));
            expect(found.accent).toBeTruthy();
            expect(found.positive).toBeTruthy();
            expect(found.negative).toBeTruthy();
            // A verdict painted the same ink as "still going" says nothing.
            expect(found.positive).not.toBe(found.accent);
            expect(found.negative).not.toBe(found.accent);
            expect(found.positive).not.toBe(found.negative);
        });
    }
});

/**
 * A dumbbell's connector is not a third series. It joins one row's two dots,
 * so whichever dot's ink it borrows it credits that dot with the whole span —
 * and, worse, the line leaving that dot becomes indistinguishable from the dot
 * itself. The bridge has to be structural: quiet, and its own colour.
 */
describe('ranged dot connector', () => {
    const ROWS = ['USA', 'China', 'Japan', 'Germany'].flatMap((c, i) => [
        { Country: c, Value: 30 + i * 5, Metric: 'Min' },
        { Country: c, Value: 70 + i * 5, Metric: 'Max' },
    ]);

    function dumbbell(themeId: string): any {
        return assembleVegaLite({
            data: { values: ROWS },
            semantic_types: { Country: 'Country', Value: 'Quantity', Metric: 'Category' },
            chart_spec: {
                chartType: 'Ranged Dot Plot',
                encodings: { x: 'Value', y: 'Country', color: 'Metric' },
                baseSize: { width: 480, height: 320 },
            },
            theme_spec: THEME_PRESETS[themeId].spec,
        } as any) as any;
    }

    // A house may wrap the plot (datawrapper puts its key in a `vconcat`), so
    // neither the bridge nor the dots are reliably a top-level layer.
    function collect(spec: any): { bridge?: any; range: string[] } {
        let bridge: any;
        const range: string[] = [];
        const visit = (n: any): void => {
            if (!n || typeof n !== 'object') return;
            if (Array.isArray(n)) { n.forEach(visit); return; }
            if (n.mark && markTypeOf(n.mark) === 'line' && !bridge) bridge = n;
            const r = n.encoding?.color?.scale?.range;
            if (Array.isArray(r)) range.push(...r);
            for (const k of Object.keys(n)) if (k !== 'data') visit(n[k]);
        };
        visit(spec);
        return { bridge, range };
    }

    for (const id of Object.keys(THEME_PRESETS)) {
        it(`${id}: the bridge carries none of the dots' colour`, () => {
            const { bridge, range } = collect(dumbbell(id));
            expect(bridge).toBeTruthy();
            expect(range.length).toBeGreaterThan(1);

            const ink = bridge.mark?.color;
            expect(ink).toBeTruthy();
            for (const series of range) {
                expect(String(ink).toLowerCase()).not.toBe(String(series).toLowerCase());
            }
        });
    }
});

/**
 * Three rules about where a chart's walls are, and what may paint over them.
 */
describe('plot edges', () => {
    const STRIP = ['Control', 'Treatment A', 'Treatment B'].flatMap((g) =>
        [38, 55, 72, 88, 100].map((v) => ({ Group: g, Score: v + g.length })));

    function strip(themeId: string): any {
        return assembleVegaLite({
            data: { values: STRIP },
            semantic_types: { Group: 'Category', Score: 'Quantity' },
            chart_spec: {
                chartType: 'Strip Plot',
                encodings: { x: 'Group', y: 'Score' },
                baseSize: { width: 480, height: 320 },
            },
            theme_spec: THEME_PRESETS[themeId].spec,
        } as any) as any;
    }

    // A house that draws no domain at all is not making a point about zero.
    const RULES_A_DOMAIN = Object.keys(THEME_PRESETS).filter((id) => {
        const c = strip(id).config ?? {};
        return c.axisY?.domainColor && c.axisY.domainColor !== 'transparent';
    });

    it('some house draws a domain, so the rule is actually under test', () => {
        expect(RULES_A_DOMAIN.length).toBeGreaterThan(0);
    });

    for (const id of RULES_A_DOMAIN) {
        it(`${id}: a strip plot keeps the wall under its categories`, () => {
            // Nothing on a strip plot is measured from the bottom of the plot,
            // so the line there is a wall, not a false zero.
            expect(strip(id).config?.axisX?.domain).not.toBe(false);
        });
    }

    for (const id of Object.keys(THEME_PRESETS)) {
        it(`${id}: dots are given room to sit inside the axes`, () => {
            const spec = strip(id);
            const scores = STRIP.map((row) => row.Score);
            const [lo, hi] = [Math.min(...scores), Math.max(...scores)];
            const room: boolean[] = [];
            const visit = (n: any): void => {
                if (!n || typeof n !== 'object') return;
                if (Array.isArray(n)) { n.forEach(visit); return; }
                const scale = n.encoding?.y?.scale;
                if (scale) {
                    // Either padding for the radius of the dot the house draws, or a rounded domain
                    // whose ends already stand clear of the data (and then no padding moves them).
                    const padded = typeof scale.padding === 'number' && scale.padding > 0;
                    const [min, max] = Array.isArray(scale.domain) ? scale.domain : [scale.domainMin, scale.domainMax];
                    const clear = typeof min === 'number' && typeof max === 'number' && min < lo && max > hi;
                    room.push(padded || clear);
                }
                for (const k of Object.keys(n)) if (k !== 'data') visit(n[k]);
            };
            visit(spec);
            expect(room.length).toBeGreaterThan(0);
            expect(room.every(Boolean)).toBe(true);
        });

        it(`${id}: a grid never repaints the spine it lands on`, () => {
            const spec = strip(id);
            const cfg = spec.config ?? {};
            const gridded = (['x', 'y'] as const).filter((ch) => {
                const c = cfg[ch === 'x' ? 'axisX' : 'axisY'];
                return c?.grid && c.gridColor && c.gridColor !== 'transparent';
            });
            for (const ch of gridded) {
                const other = cfg[ch === 'x' ? 'axisY' : 'axisX'];
                const spine = other?.domain !== false && other?.domainColor
                    && other.domainColor !== 'transparent';
                if (!spine) continue;
                let conditional = false;
                const visit = (n: any): void => {
                    if (!n || typeof n !== 'object') return;
                    if (Array.isArray(n)) { n.forEach(visit); return; }
                    const g = n.encoding?.[ch]?.axis?.gridColor;
                    if (g && typeof g === 'object' && g.condition) conditional = true;
                    for (const k of Object.keys(n)) if (k !== 'data') visit(n[k]);
                };
                visit(spec);
                expect(conditional).toBe(true);
            }
        });
    }

    for (const id of RULES_A_DOMAIN) {
        it(`${id}: a dumbbell keeps the wall beside its rows`, () => {
            // Same narrowing, the other way round: the dumbbell's value scale
            // floats and its rows are bands, but the dots are read against the
            // ticks, not measured from the left-hand wall.
            const spec: any = assembleVegaLite({
                data: {
                    values: ['USA', 'China', 'Japan'].flatMap((c, i) => [
                        { Country: c, Value: 30 + i * 5, Metric: 'Min' },
                        { Country: c, Value: 70 + i * 5, Metric: 'Max' },
                    ]),
                },
                semantic_types: { Country: 'Country', Value: 'Quantity', Metric: 'Category' },
                chart_spec: {
                    chartType: 'Ranged Dot Plot',
                    encodings: { x: 'Value', y: 'Country', color: 'Metric' },
                    baseSize: { width: 480, height: 320 },
                },
                theme_spec: THEME_PRESETS[id].spec,
            } as any);
            expect(spec.config?.axisY?.domain).not.toBe(false);
        });
    }
});

describe('group dividers', () => {
    // A dashed rule between one group of boxes and the next is written as
    // `bandPosition: 1` — the end of the band, which is the middle of the gap
    // only while there is no gap. Every house opens one, so the divider has to
    // move with it or it reads as the left-hand group's own right edge.
    // Sparse on purpose: dividers are drawn only when the lanes are packed
    // locally, which is what a house does when not every group has every level.
    const rows = ['Eng', 'Sales', 'HR', 'Ops', 'Legal'].flatMap((dept, d) =>
        ['L1', 'L2', 'L3', 'L4', 'L5'].slice(d % 3, (d % 3) + 2).flatMap((level) =>
            [90, 100, 110, 120].map((v, i) => ({ Department: dept, Level: level, Comp: v * 1000 + i })),
        ),
    );
    let anyDrawn = false;

    for (const id of Object.keys(THEME_PRESETS)) {
        it(`${id}: centres group dividers in the gap between bands`, () => {
            const spec: any = assembleVegaLite({
                data: { values: rows },
                semantic_types: { Department: 'Category', Level: 'Category', Comp: 'Currency' },
                chart_spec: {
                    chartType: 'Boxplot',
                    encodings: { x: 'Department', y: 'Comp', color: 'Level' },
                    baseSize: { width: 480, height: 320 },
                },
                theme_spec: THEME_PRESETS[id].spec,
            } as any);

            let padding: number | undefined;
            const positions: number[] = [];
            const collect = (node: any): void => {
                if (!node || typeof node !== 'object') return;
                for (const channel of ['x', 'y'] as const) {
                    const e = node.encoding?.[channel];
                    if (e?.field !== 'Department') continue;
                    if (typeof e.scale?.paddingInner === 'number') padding = e.scale.paddingInner;
                    if (typeof e.bandPosition === 'number' && !node.encoding[`${channel}2`]) {
                        positions.push(e.bandPosition);
                    }
                }
                for (const key of ['layer', 'vconcat', 'hconcat', 'concat']) {
                    if (Array.isArray(node[key])) node[key].forEach(collect);
                }
                if (node.spec) collect(node.spec);
                if (node.facet?.spec) collect(node.facet.spec);
            };
            collect(spec);

            if (positions.length === 0) return; // this house's layout drew no dividers
            anyDrawn = true;
            const p = padding ?? 0;
            // Band start + this many band widths lands halfway across the gap.
            const expected = 1 + p / (2 * (1 - p));
            for (const got of positions) expect(got).toBeCloseTo(expected, 6);
        });
    }

    it('draws dividers at all', () => {
        expect(anyDrawn).toBe(true);
    });
});

describe('legibility on the house surface', () => {
    const luminance = (hex: string): number => {
        const h = hex.replace('#', '');
        const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
        const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
            .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string): number => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    };
    const surfaceOf = (spec: any): string =>
        spec.config?.view?.fill ?? spec.config?.background ?? spec.background ?? '#ffffff';

    it('keeps every Power BI dark data colour legible on its plot and panel', () => {
        const spec = THEME_PRESETS.powerbi.spec;
        const surfaces = [spec.ink?.surface?.plot, spec.ink?.surface?.panel];
        const palettes = [
            spec.ink?.series?.categorical ?? [],
            spec.ink?.series?.categoricalExtended ?? [],
        ];

        for (const palette of palettes) {
            for (const ink of palette) {
                for (const surface of surfaces) {
                    expect(contrast(ink, surface!)).toBeGreaterThanOrEqual(3);
                }
            }
        }
    });

    const boxRows = ['Eng', 'Sales', 'HR'].flatMap((dept) =>
        ['L1', 'L2'].flatMap((level) =>
            [90, 100, 110, 120].map((v, i) => ({ Department: dept, Level: level, Comp: v * 1000 + i })),
        ),
    );

    for (const id of Object.keys(THEME_PRESETS)) {
        it(`${id}: box plot whiskers stay legible when the box takes a colour channel`, () => {
            const spec: any = assembleVegaLite({
                data: { values: boxRows },
                semantic_types: { Department: 'Category', Level: 'Category', Comp: 'Currency' },
                chart_spec: {
                    chartType: 'Boxplot',
                    encodings: { x: 'Department', y: 'Comp', color: 'Level' },
                    baseSize: { width: 480, height: 320 },
                },
                theme_spec: THEME_PRESETS[id].spec,
            } as any);

            const inks: string[] = [];
            const collect = (node: any): void => {
                if (!node || typeof node !== 'object') return;
                const mark = typeof node.mark === 'string' ? { type: node.mark } : node.mark;
                if (mark?.type === 'boxplot' && (node.encoding?.color?.field || node.encoding?.fill?.field)) {
                    inks.push(mark.rule?.color ?? mark.color ?? '#000000');
                }
                for (const key of ['layer', 'vconcat', 'hconcat', 'concat']) {
                    if (Array.isArray(node[key])) node[key].forEach(collect);
                }
                if (node.spec) collect(node.spec);
                if (node.facet?.spec) collect(node.facet.spec);
            };
            collect(spec);

            expect(inks.length).toBeGreaterThan(0);
            const surface = surfaceOf(spec);
            for (const ink of inks) expect(contrast(ink, surface)).toBeGreaterThan(3);
        });

        it(`${id}: radar axis labels stay legible on the house surface`, () => {
            const spec: any = assembleVegaLite({
                data: {
                    values: ['A', 'B'].flatMap((team) =>
                        ['Speed', 'Attack', 'Tactics', 'Stamina'].map((axis, i) => ({
                            Team: team, Measure: axis, Score: 40 + i * 12,
                        })),
                    ),
                },
                semantic_types: { Team: 'Category', Measure: 'Category', Score: 'Quantity' },
                chart_spec: {
                    chartType: 'Radar Chart',
                    encodings: { x: 'Measure', y: 'Score', color: 'Team' },
                    baseSize: { width: 480, height: 360 },
                },
                theme_spec: THEME_PRESETS[id].spec,
            } as any);

            const inks: string[] = [];
            const collect = (node: any): void => {
                if (!node || typeof node !== 'object') return;
                const mark = typeof node.mark === 'string' ? { type: node.mark } : node.mark;
                if (mark?.type === 'text' && node.encoding?.text?.value !== undefined) {
                    const ink = mark.fill ?? mark.color;
                    if (typeof ink === 'string') inks.push(ink);
                }
                for (const key of ['layer', 'vconcat', 'hconcat', 'concat']) {
                    if (Array.isArray(node[key])) node[key].forEach(collect);
                }
                if (node.spec) collect(node.spec);
                if (node.facet?.spec) collect(node.facet.spec);
            };
            collect(spec);

            expect(inks.length).toBeGreaterThan(0);
            const surface = surfaceOf(spec);
            for (const ink of inks) expect(contrast(ink, surface)).toBeGreaterThan(3);
        });
    }
});

describe('house icons', () => {
    // A picker has to say what a house looks like before the reader has seen a
    // chart in it. The icons are how it does that, so they have to be present,
    // well-formed, and — the point of the set — distinguishable from each other.
    const icons = Object.entries(THEME_PRESETS).map(([id, preset]) => [id, preset.icon] as const);

    for (const [id, icon] of icons) {
        it(`${id}: ships a self-contained 16px SVG`, () => {
            expect(icon).toMatch(/^<svg\b/);
            expect(icon).toMatch(/<\/svg>$/);
            // Self-contained: a bare `<svg>` element without the namespace does
            // not render from an `<img src>` or a data URL.
            expect(icon).toContain('xmlns="http://www.w3.org/2000/svg"');
            expect(icon).toContain('viewBox="0 0 16 16"');
            // No external references — an icon that fetches is an icon that
            // fails offline, and these ship inside the package.
            expect(icon).not.toMatch(/\b(?:href|src|url\()/);
        });

        it(`${id}: is drawn in colours the house actually uses`, () => {
            const spec: any = THEME_PRESETS[id].spec;
            const declared = new Set<string>(
                JSON.stringify(spec)
                    .match(/#[0-9a-fA-F]{6}/g)
                    ?.map((hex) => hex.toLowerCase()) ?? [],
            );
            const series: string[] = spec.ink?.series?.categorical ?? [];
            // The three bars are the first three of the house's own set: an icon
            // that invents a palette is a promise the chart will not keep.
            for (const hex of series.slice(0, 3)) expect(icon.toLowerCase()).toContain(hex.toLowerCase());
            // The tile is the house's canvas where it states one.
            const canvas = spec.ink?.surface?.canvas;
            if (canvas) expect(icon.toLowerCase()).toContain(String(canvas).toLowerCase());
            expect(declared.size).toBeGreaterThan(0);
        });
    }

    it('gives every house a different picture', () => {
        const seen = new Map<string, string>();
        for (const [id, icon] of icons) {
            const clash = seen.get(icon);
            expect(clash, `${id} and ${clash} share an icon`).toBeUndefined();
            seen.set(icon, id);
        }
        expect(seen.size).toBe(icons.length);
    });

    it('offers "no house" its own picture too', () => {
        expect(DEFAULT_THEME_ICON).toMatch(/^<svg\b/);
        for (const [, icon] of icons) expect(icon).not.toBe(DEFAULT_THEME_ICON);
    });

    it('keeps the pictures out of the catalogue an agent reads', () => {
        // `listThemePresets` is what a model reads to choose a house. An SVG it
        // cannot see is context spent for nothing.
        for (const entry of listThemePresets()) {
            expect(entry).not.toHaveProperty('icon');
            expect(JSON.stringify(entry)).not.toContain('<svg');
        }
    });
});

describe('status ink needs categories that carry a sign', () => {
    it('gives cities on a scatter whose x runs below zero a colour each', () => {
        const rows = [['Chicago', -2.8, 1.7], ['Houston', 10.4, 3.3], ['Los Angeles', 11.8, 2.8], ['New York', 1.1, 3.3], ['Seattle', 4.2, 5.7]]
            .map(([City, Temperature, Precipitation]) => ({ City, Temperature, Precipitation }));
        const vl: any = assembleVegaLite({
            data: { values: rows },
            semantic_types: { City: 'City', Temperature: 'Quantity', Precipitation: 'Quantity' },
            theme_spec: 'nyt',
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'Temperature', y: 'Precipitation', color: 'City' } },
        } as any);
        const range: string[] = (vl.encoding ?? vl.layer.find((l: any) => l.encoding?.color)?.encoding).color.scale.range;
        expect(new Set(range.slice(0, rows.length)).size).toBe(rows.length);
    });
});

describe('a bar split by detail reads as one bar', () => {
    const rows = ['F0', 'F1', 'F2'].flatMap((magnitude, i) => ['TX', 'OK', 'KS', 'NE'].map((state, j) => ({ magnitude, state, count: (3 - i) * 400 + j * 50 })));
    const input = (theme_spec?: string) => ({
        data: { values: rows },
        semantic_types: { magnitude: 'Category', state: 'State', count: 'Count' },
        chart_spec: { chartType: 'Bar Chart', encodings: { y: { field: 'magnitude' }, x: { field: 'count' }, detail: { field: 'state' } } },
        ...(theme_spec ? { theme_spec } : {}),
    });
    const bars = (spec: any) => (spec.layer ?? [spec]).filter((unit: any) => markTypeOf(unit.mark) === 'bar');
    const texts = (spec: any) => (spec.layer ?? [spec]).filter((unit: any) => markTypeOf(unit.mark) === 'text');

    it('seals its segments in their own ink, with no house outline between them', () => {
        for (const house of [undefined, 'pop']) {
            const spec: any = assembleVegaLite(input(house) as any);
            const [bar] = bars(spec);
            expect(bar.encoding?.detail?.field ?? spec.encoding?.detail?.field).toBe('state');
            const mark = typeof bar.mark === 'string' ? { type: bar.mark } : bar.mark;
            expect(mark.stroke, house).toBe(mark.fill ?? mark.color ?? '#4c78a8');
        }
    });

    it('prints and makes room for each bar total, not a segment', () => {
        const spec: any = assembleVegaLite(input('mckinsey') as any);
        const labels = texts(spec);
        expect(labels.length).toBeGreaterThan(0);
        for (const label of labels) {
            expect(label.encoding.detail).toBeUndefined();
            expect(label.transform?.[0]).toEqual({ aggregate: [{ op: 'sum', field: 'count', as: 'count' }], groupby: ['magnitude'] });
        }
        const domainMax = bars(spec)[0].encoding.x.scale?.domainMax;
        if (domainMax !== undefined) expect(domainMax).toBeGreaterThan(1350);
    });
});

describe('a value-sorted bar chart keeps its order when the house prints the values', () => {
    it('orders the bars and their labels by value, with a printed unit', () => {
        const values = [
            { Category: 'Candy', Change: 7.3 }, { Category: 'Clothing', Change: 10.5 }, { Category: 'Flowers', Change: 4.4 },
            { Category: 'Jewelry', Change: 24.2 }, { Category: 'Greeting cards', Change: 1.6 },
        ];
        const spec: any = assembleVegaLite({
            data: { values },
            semantic_types: { Category: 'Category', Change: { semanticType: 'Amount', unit: 'USD' } },
            chart_spec: { chartType: 'Bar Chart', encodings: { y: { field: 'Category', sortBy: 'x', sortOrder: 'descending' }, x: { field: 'Change' } }, chartProperties: { showValueLabels: true } },
            theme_spec: 'economist',
        } as any);
        const layers = (spec.layer ?? [spec]).filter((unit: any) => unit.encoding?.y?.field === 'Category');
        expect(layers.length).toBeGreaterThan(1);
        for (const layer of layers) {
            expect(layer.encoding.y.sort).toEqual(['Jewelry', 'Clothing', 'Candy', 'Flowers', 'Greeting cards']);
        }
    });
});

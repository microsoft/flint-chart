import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { changeset, parse, View, type GroupMark } from 'vega';
import { expressionInterpreter } from 'vega-interpreter';
import { compile } from 'vega-lite';
import { scaleAwareCanvasPicking, tooltipType } from '../src/vegalite/interactive';
import { rendererElement, vegaRendererOrigin } from '../src/vegalite/interactions/hit-adapter';
import { assembleVegaLite, indexAxisOf } from '../src/vegalite/assemble';
import { axisHighlight, brushAngle, brushX, brushZoom, clickAnnotate, clickHighlight, dragReorder, externalInteraction, inspect, legendToggle, navigate, select } from '../src/interactive/interactions';
import type { CanvasInteractionDef, ClickHighlightOptions, RenderHit, SemanticElement, SemanticTarget } from '../src/interactive/interactions';
import { dragTrigger } from '../src/interactive/triggers';
import { markSelectorTest, selectableFields } from '../src/core/target-selector';
import type { SemanticTargetSelector } from '../src/core/interaction-contracts';
import { temporalFieldValue } from '../src/core/resolve-semantics';
import {
    associateSemanticElementRenderKeys,
    elementsFromHits,
    MUTED_HOVER_FILL,
    MUTED_HOVER_STROKE,
    legendMatchedHits,
    semanticElementRenderKeys,
    sourceRecordsForRenderedRecords,
    valueInColumns,
} from '../src/core/interaction-semantics';
import { areaChartDef, streamgraphDef } from '../src/vegalite/templates/area';
import {
    barChartDef,
    groupedBarChartDef,
    heatmapDef,
    histogramDef,
    pyramidChartDef,
    stackedBarChartDef,
} from '../src/vegalite/templates/bar';
import { barTableDef } from '../src/vegalite/templates/bar-table';
import { pieChartDef } from '../src/vegalite/templates/pie';
import { roseChartDef } from '../src/vegalite/templates/rose';
import { boxplotDef, rangedDotPlotDef, scatterPlotDef } from '../src/vegalite/templates/scatter';
import {
    addVegaLiteInteractions,
    collectVegaAxisTargets,
    injectVegaInteractionStore,
    injectVegaNavigationSignals,
    injectVegaReorderSignal,
} from '../src/vegalite/interactions/compile';
import { vegaLiteTemporalAxisPlans } from '../src/vegalite/interactions/live-layout';
import { angularSectorPath } from '../src/interactive/geometry/angular';
import {
    arcIntersectsAngularSector,
    axisTargetIdentity,
    arcIntersectsRect,
    boundsIntersectRect,
    clientRectToLayoutRect,
    clientToPlotPoint,
    clientToRendererPoint,
    clientToLayoutPoint,
    curvePieces,
    curveValueAt,
    facetPlotFrameAt,
    INTERACTION_KEY,
    INTERACTION_LEGEND_CHANNEL,
    INTERACTION_LEGEND_FIELD,
    INTERACTION_ROLE,
    indexInspectAcquisition,
    indexInspectHits,
    PATH_KEY_SUFFIX,
    pathIntersectsAngularSector,
    physicalItemAt,
    polarFrameFromRadarGrid,
    plotToClientPoint,
    legendEntryItemAtPoint,
    legendSemanticTarget,
    legendTarget,
    normalizeVegaElementEvent,
    nearestItemByBounds,
    nearestInteractiveSceneItem,
    rendererPlotOrigin,
    renderHit,
    sceneItems,
    nearestThinItem,
    tolerantInspectHits,
    continuousLegendSegmentCount,
    clippedBounds,
    isPickable,
    itemVisibility,
    nearestSceneItem,
    nextItemInDirection,
    pointInClip,
    polygonHits,
    regionHits,
} from '../src/vegalite/interactions/hit-adapter';
import {
    AXIS_HOVER_STORE,
    HIDDEN_STORE,
    HOVER_STORE,
    INTERACTION_STORE,
    LEGEND_HIDDEN_STORE,
    LEGEND_HOVER_STORE,
    LEGEND_SELECTION_STORE,
    STYLE_SIGNAL,
} from '../src/vegalite/interactions/stores';
import {
    mergeContiguousSelectionBounds,
    selectionBoundarySegments,
} from '../src/vegalite/interactions/presentation/focus-overlay';
import {
    annotationBounds,
    annotationConnectionPoint,
} from '../src/vegalite/interactions/presentation/annotation-overlay';
import { createVegaNavigationController } from '../src/vegalite/interactions/navigation-scale';
import { PROXIMITY_READOUT_DISTANCE, proximityTooltip } from '../src/vegalite/interactions/runtime';
import { INTERACTION_PROVENANCE } from '../src/vegalite/interaction-provenance';
import { THEME_PRESETS } from '../src/core/theme/presets';
import { INTERACTION_CAPABILITIES } from '../src/core/interaction-spec';
import { lineChartDef } from '../src/vegalite/templates/line';
import { bumpChartDef } from '../src/vegalite/templates/bump';
import { slopeChartDef } from '../src/vegalite/templates/slope';
import { enrichTargetWithSourceProvenance, keyboardTargetItems, nearestReorderHit, vegaResolveContext } from '../src/vegalite/interactions/runtime';
import { chartColumns, INTERACTION_ROW } from '../src/core/interaction-semantics';
import { regressionDef } from '../src/vegalite/templates/scatter';
import { mapDef, choroplethDef } from '../src/vegalite/templates/map';
import { densityPlotDef } from '../src/vegalite/templates/density';
import { ecdfPlotDef } from '../src/vegalite/templates/ecdf';
import { vlCalendarHeatmapDef } from '../src/vegalite/templates/calendar';
import { sparklineDef } from '../src/vegalite/templates/sparkline';
import { violinPlotDef } from '../src/vegalite/templates/violin';
import { waterfallChartDef } from '../src/vegalite/templates/waterfall';
import { bulletChartDef } from '../src/vegalite/templates/bullet';
import { kpiCardDef } from '../src/vegalite/templates/kpi-card';
import { radarChartDef } from '../src/vegalite/templates/radar';
import { createLegendToggleInteraction } from '../src/interactive/presets/legend-toggle';
import {
    resolveLegendPresentationTarget,
    resolveRetainedLegendPresentationTarget,
    resolveRetainedLegendPresentationTargets,
    resolvedLegendInteractionTarget,
} from '../src/vegalite/interactions/runtime';
import type { ChartTemplateDef } from '../src/core/types';

type SemanticInteractionContext = Parameters<NonNullable<ChartTemplateDef['semanticInteractions']>>[0];

/** These templates only read resolved encodings; Flint-level encodings and semantics stay empty. */
const semanticContext = (
    { resolvedEncodings }: Pick<SemanticInteractionContext, 'resolvedEncodings'>,
): SemanticInteractionContext => ({ resolvedEncodings, encodings: {}, channelSemantics: {} });

/** Hand-built semantics in this file offer every capability unless a test says otherwise. */
const ALL_CAPABILITIES = [...INTERACTION_CAPABILITIES];

const clickMark = (options: Omit<ClickHighlightOptions, 'targets'> = {}) =>
    clickHighlight({ ...options, targets: ['mark'] });

function annotationUpdate(
    element: SemanticElement,
    visual: SemanticTarget['visual'] = { kind: 'mark', role: 'test' },
) {
    return {
        id: 'test-annotation',
        ops: [{
            op: 'annotate-text' as const,
            target: { visual, elements: [element] },
            value: {},
        }],
    };
}

function instrument(spec: Record<string, any>, interactions = [clickMark()]) {
    const plan = addVegaLiteInteractions(spec, interactions);
    const compiled = compile(spec as any).spec as Record<string, any>;
    if (plan) injectVegaInteractionStore(compiled, plan);
    return { plan, compiled };
}

function allSceneItems(view: View): any[] {
    const items: any[] = [];
    const visit = (item: any): void => {
        if (!item) return;
        if (item.mark) items.push(item);
        if (Array.isArray(item.items)) item.items.forEach(visit);
    };
    visit((view.scenegraph() as any).root);
    return items;
}

function rootSceneBounds(view: View, target: any) {
    let result: { x1: number; y1: number; x2: number; y2: number } | undefined;
    const visit = (item: any, offsetX = 0, offsetY = 0): void => {
        if (!item || result) return;
        if (item === target && item.bounds) {
            result = {
                x1: item.bounds.x1 + offsetX, y1: item.bounds.y1 + offsetY,
                x2: item.bounds.x2 + offsetX, y2: item.bounds.y2 + offsetY,
            };
            return;
        }
        const isGroup = item.mark?.marktype === 'group';
        const nextX = offsetX + (isGroup && typeof item.x === 'number' ? item.x : 0);
        const nextY = offsetY + (isGroup && typeof item.y === 'number' ? item.y : 0);
        item.items?.forEach((child: any) => visit(child, nextX, nextY));
    };
    visit((view.scenegraph() as any).root);
    return result;
}

describe('Vega-Lite semantic interactions', () => {
    it('keeps transformed values separate from source-record provenance', () => {
        const sourceRecords = [
            { OS: 'Android', Share: 71 },
            { OS: 'iOS', Share: 29 },
        ];
        const rendered = [{ OS: 'Android', Share: 71, Share_start: 0, Share_end: 71 }];

        expect(sourceRecordsForRenderedRecords(rendered, sourceRecords, ['OS', 'Share']))
            .toEqual([{ OS: 'Android', Share: 71 }]);
        expect(sourceRecordsForRenderedRecords(
            [{ Region: 'West', Sales: 300 }],
            [
                { Region: 'West', Sales: 100 },
                { Region: 'West', Sales: 200 },
                { Region: 'East', Sales: 50 },
            ],
            ['Region'],
        )).toEqual([
            { Region: 'West', Sales: 100 },
            { Region: 'West', Sales: 200 },
        ]);
        expect(sourceRecordsForRenderedRecords(
            [{ Games: Date.UTC(2012, 0, 1), Country: 'China', Rank: 2 }],
            [
                { Games: 2012, Country: 'China', Rank: 2 },
                { Games: 2016, Country: 'China', Rank: 3 },
            ],
            ['Games', 'Country', 'Rank'],
            ['Games'],
        )).toEqual([{ Games: 2012, Country: 'China', Rank: 2 }]);
    });

    it('resolves a histogram bin to its range, count, and contributing records', () => {
        const semantics = histogramDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Duration', type: 'quantitative' } },
        }));
        const hit = {
            datum: {
                [INTERACTION_KEY]: '3|3.5',
                __bin_start: 3,
                __bin_end: 3.5,
            },
            source: 'mark' as const,
        };
        const sourceRecords = [{ Duration: 2.9 }, { Duration: 3.1 }, { Duration: 3.4 }, { Duration: 3.5 }, { Duration: 4 }];
        const target = semantics.resolve(
            { gesture: 'hover', role: 'mark', hits: [hit] },
            { allHits: [hit], keyField: INTERACTION_KEY, columns: chartColumns(sourceRecords, semantics.value), stated: semantics.value },
        );
        const enriched = enrichTargetWithSourceProvenance(target, {
            sourceRecords,
            provenanceFields: [],
            temporalProvenanceFields: [],
            rangeProvenance: [{ field: 'Duration', startField: '__bin_start', endField: '__bin_end' }],
        });

        expect(enriched?.elements[0]).toEqual({
            value: { field: 'Duration', range: { start: 3, end: 3.5 }, count: 2 },
            records: [{ Duration: 3.1 }, { Duration: 3.4 }],
        });
        expect(semanticElementRenderKeys(target!.elements[0])).toEqual(['3|3.5']);
        expect(semanticElementRenderKeys(enriched!.elements[0])).toEqual(['3|3.5']);
        const update = semantics.presentUpdate!(
            annotationUpdate(enriched!.elements[0], { kind: 'mark', role: 'mark' }),
            { chartType: 'Histogram', selected: [] },
        );
        expect(update.ops[0]).toMatchObject({
            value: { text: '2' },
        });
        expect((update.ops[0] as any).value.candidates[0]).toEqual({
            connection: 'value-end', valueAxis: 'y',
        });
    });

    it('holds the field\'s largest value in the histogram bar that ends there', () => {
        const semantics = histogramDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Score', type: 'quantitative' } },
        }));
        const bars = [[80, 90], [90, 100]].map(([start, end]) => ({
            datum: { [INTERACTION_KEY]: `${start}|${end}`, __bin_start: start, __bin_end: end },
            source: 'mark' as const,
        }));
        const sourceRecords = [{ Score: 85 }, { Score: 90 }, { Score: 95 }, { Score: 100 }, { Score: 100 }];
        const rangeProvenance = [{ field: 'Score', startField: '__bin_start', endField: '__bin_end' }];
        const reported = bars.map((hit) => enrichTargetWithSourceProvenance(
            semantics.resolve(
                { gesture: 'hover', role: 'mark', hits: [hit] },
                { allHits: bars, keyField: INTERACTION_KEY, columns: chartColumns(sourceRecords, semantics.value), stated: semantics.value },
            ),
            { sourceRecords, provenanceFields: [], temporalProvenanceFields: [], rangeProvenance },
        )!.elements[0].value);
        expect(reported).toEqual([
            { field: 'Score', range: { start: 80, end: 90 }, count: 1 },
            { field: 'Score', range: { start: 90, end: 100 }, count: 4 },
        ]);
        const chart = { fields: semantics.fields, value: semantics.value, rangeProvenance, sourceRecords };
        const matched = (select: Record<string, unknown>) => {
            const test = markSelectorTest({ select } as never, chart)!;
            return bars.filter((hit) => test(hit.datum)).map((hit) => hit.datum.__bin_start);
        };
        expect(matched({ key: { Score: 100 } })).toEqual([90]);
        expect(matched({ key: { Score: 90 } })).toEqual([90]);
        expect(matched({ where: { Score: { range: [100, 120] } } })).toEqual([90]);
        expect(matched({ where: { Score: { range: [90, 95] } } })).toEqual([90]);
    });

    it('combines color contrast and outlines for Boxplot hover', () => {
        const semantics = boxplotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Species', type: 'nominal' },
                y: { field: 'Body mass', type: 'quantitative' },
            },
        }));

        expect(semantics.renderHoverStyles).toEqual({
            rect: { opacity: 'contrast', stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
            rule: { opacity: 'contrast', stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
            symbol: { opacity: 'contrast', stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
        });
    });

    it('presents a Boxplot annotation from its computed summary', () => {
        const semantics = boxplotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Species', type: 'nominal' },
                y: { field: 'Body mass', type: 'quantitative' },
            },
        }));
        const element = {
            value: {
                Species: 'Gentoo',
                'Body mass': { q1: 4700, median: 5000, q3: 5400 },
            },
        };

        const update = semantics.presentUpdate!(
            annotationUpdate(element, { kind: 'mark', role: 'distribution' }),
            { chartType: 'Boxplot', selected: [] },
        );
        expect(update.ops[0]).toMatchObject({
            value: {
                text: 'Median: 5,000\nIQR: 4,700 → 5,400',
            },
        });
        expect((update.ops[0] as any).value.candidates[0]).toEqual({ connection: 'center' });
    });

    it('keeps a Regression\u2019s dots selectable when a house redraws its circles as squares', async () => {
        const values = [1, 2, 3, 4, 5].map((x) => ({ x, y: x * 2 + (x % 2) }));
        const spec = assembleVegaLite({
            data: { values },
            semantic_types: { x: 'Quantity', y: 'Quantity' },
            chart_spec: { chartType: 'Regression', encodings: { x: 'x', y: 'y' } },
            theme_spec: { id: 'squares', geometry: { point: { shape: 'square' } } },
        } as never) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const dots = sceneItems(view).filter((item) => item.mark.marktype === 'symbol' && item.datum?.[INTERACTION_KEY] != null);
        expect(dots.length).toBe(values.length);
        expect(dots.every((item) => item.shape === 'square')).toBe(true);
    });

    it('preserves source provenance through an assembled histogram plan', async () => {
        const sourceRecords = [1.7, 1.9, 2.1, 2.4, 3.1, 3.4].map((duration) => ({
            'Duration (min)': duration,
        }));
        const spec = assembleVegaLite({
            data: { values: sourceRecords },
            semantic_types: { 'Duration (min)': 'Quantity' },
            chart_spec: { chartType: 'Histogram', encodings: { x: 'Duration (min)' } },
        } as never) as any;
        const { plan, compiled } = instrument(spec, [inspect({ mode: 'x' })]);
        if (!plan?.resolve) throw new Error('Expected an instrumented histogram plan');
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const bar = sceneItems(view).find((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        const hit = renderHit(bar);
        if (!hit) throw new Error('Expected an interactive histogram bar');
        expect(plan.sourceRecords).toHaveLength(sourceRecords.length);
        expect(hit.datum).toMatchObject({
            __bin_start: expect.any(Number),
            __bin_end: expect.any(Number),
        });
        const target = plan.resolve(
            { gesture: 'hover', role: 'mark', hits: [hit] },
            vegaResolveContext(plan, [hit]),
        );
        expect(target?.elements[0].records?.[0]).toMatchObject({
            __bin_start: bar.datum.__bin_start,
            __bin_end: bar.datum.__bin_end,
        });
        const enriched = enrichTargetWithSourceProvenance(target, plan);
        const start = bar.datum.__bin_start as number;
        const end = bar.datum.__bin_end as number;
        const expectedRecords = sourceRecords
            .filter((record) => record['Duration (min)'] >= start && record['Duration (min)'] < end)
            .map((record) => ({ 'Duration (min)': record['Duration (min)'] }));

        expect(enriched?.elements[0].value).toEqual({
            field: 'Duration (min)', range: { start, end }, count: expectedRecords.length,
        });
        expect(enriched?.elements[0].records).toEqual(expectedRecords);
        view.finalize();
    });

    it('stamps each inline row with its position so provenance is a lookup', async () => {
        const sourceRecords = ['2008-06-02', '2008-06-09', '2008-07-07', '2008-07-14'].map((week, index) => ({
            Week: week, Price: 3.9 + index / 10,
        }));
        const spec = assembleVegaLite({
            data: { values: sourceRecords },
            semantic_types: { Week: 'Date', Price: 'Quantity' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Week', y: 'Price' } },
        } as never) as any;
        const { plan, compiled } = instrument(spec, [brushX()]);
        if (!plan?.resolve) throw new Error('Expected an instrumented line plan');
        expect(plan.rowIndexed).toBe(true);
        expect(spec.transform[0]).toEqual({ window: [{ op: 'row_number', as: INTERACTION_ROW }] });

        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const segments = sceneItems(view).filter((item) => item.mark.marktype === 'line');
        const hit = renderHit(segments[1]);
        if (!hit) throw new Error('Expected a line segment hit');
        expect(typeof hit.datum.Week).not.toBe('string');
        const target = plan.resolve(
            { gesture: 'click', role: 'mark', hits: [hit] },
            { allHits: [hit], keyField: INTERACTION_KEY },
        );
        const enriched = enrichTargetWithSourceProvenance(target, plan);
        expect(enriched?.elements[0].records).toEqual([plan.sourceRecords[1], plan.sourceRecords[2]]);
        expect(enriched?.elements[0].records?.[0]).toBe(plan.sourceRecords[1]);
        expect(enriched?.elements[0].records).toEqual(sourceRecordsForRenderedRecords(
            target!.elements[0].records!, plan.sourceRecords, plan.provenanceFields, plan.temporalProvenanceFields, plan.rangeProvenance,
        ));
        expect(Object.keys(enriched!.elements[0].value)).not.toContain(INTERACTION_ROW);

        const source = compiled.data.find((dataset: any) => dataset.values?.length === sourceRecords.length)?.name;
        const swapped = [{ Week: '2020-03-02', Price: 2.4 }, { Week: '2020-03-09', Price: 2.2 }];
        view.change(source, changeset().remove(() => true).insert(swapped));
        await view.runAsync();
        const renumbered = sceneItems(view).filter((item) => item.mark.marktype === 'line');
        expect(renumbered.map((item) => item.datum[INTERACTION_ROW])).toEqual([1]);
        view.finalize();
    });

    it('resolves a folded static series point to its one source row', async () => {
        const sourceRecords = [2019, 2020, 2021].map((year, index) => ({
            Year: String(year), Science: 500 + index, Reading: 480 - index,
        }));
        const spec = assembleVegaLite({
            data: { values: sourceRecords },
            semantic_types: { Year: 'Year', Science: 'Quantity', Reading: 'Quantity' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'Year', y: ['Science', 'Reading'] } },
        } as never) as any;
        const { plan, compiled } = instrument(spec, [clickHighlight()]);
        if (!plan?.resolve) throw new Error('Expected an instrumented static-series plan');
        expect(plan.rowIndexed).toBe(true);

        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const segments = sceneItems(view).filter((item) => item.mark.marktype === 'line');
        expect(segments).toHaveLength(4);
        const hit = renderHit(segments[0]);
        if (!hit) throw new Error('Expected a segment hit');
        const target = plan.resolve(
            { gesture: 'click', role: 'mark', hits: [hit] },
            { allHits: [hit], keyField: INTERACTION_KEY },
        );
        const enriched = enrichTargetWithSourceProvenance(target, plan);
        const records = enriched?.elements[0].records ?? [];
        expect(records).toHaveLength(2);
        expect(new Set(records.map((record) => plan.sourceRecords.indexOf(record))).size).toBe(2);
        expect(records.every((record) => plan.sourceRecords.includes(record))).toBe(true);
        expect(records).toEqual(sourceRecordsForRenderedRecords(
            target!.elements[0].records!, plan.sourceRecords, plan.provenanceFields, plan.temporalProvenanceFields, plan.rangeProvenance,
        ));
        view.finalize();
    });

    it('keeps interactive Power BI histogram bins non-zero in width', async () => {
        const spec = assembleVegaLite({
            data: {
                values: [1.7, 1.9, 2.1, 2.4, 3.1, 3.4, 3.8, 4.2, 4.6].map((duration) => ({
                    'Duration (min)': duration,
                })),
            },
            semantic_types: { 'Duration (min)': 'Quantity' },
            chart_spec: { chartType: 'Histogram', encodings: { x: 'Duration (min)' } },
            theme_spec: 'powerbi',
        } as never) as any;
        const { compiled } = instrument(spec, [clickMark()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const bars = sceneItems(view)
            .filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        expect(bars.length).toBeGreaterThan(1);
        for (const bar of bars) {
            expect(bar.bounds.x2).toBeGreaterThan(bar.bounds.x1);
        }
        view.finalize();
    });

    it('inspect-x chooses one stacked category and returns all of its segments', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Region: 'West', Segment: 'Consumer', Value: 10 },
                { Region: 'West', Segment: 'Corporate', Value: 12 },
                { Region: 'East', Segment: 'Consumer', Value: 8 },
                { Region: 'East', Segment: 'Corporate', Value: 9 },
            ] },
            semantic_types: { Region: 'Category', Segment: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Stacked Bar Chart',
                encodings: { x: 'Region', y: 'Value', color: 'Segment' },
            },
        } as never) as any;
        const { compiled } = instrument(spec, [inspect({ mode: 'x' })]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const bars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        const west = bars.filter((item) => item.datum.Region === 'West');
        const east = bars.filter((item) => item.datum.Region === 'East');
        const westEdge = Math.max(...west.map((item) => item.bounds.x2));
        const eastEdge = Math.min(...east.map((item) => item.bounds.x1));
        const gapPoint = { x: westEdge + (eastEdge - westEdge) / 3, y: 0 };
        const hits = tolerantInspectHits(
            bars, gapPoint, 'x', { x: '=' }, { x: Math.abs(eastEdge - westEdge), y: 0 },
        );

        expect(new Set(hits.map((hit) => hit.datum.Region))).toEqual(new Set(['West']));
        expect(new Set(hits.map((hit) => hit.datum.Segment))).toEqual(new Set(['Consumer', 'Corporate']));
        view.finalize();
    });

    it('index inspection can keep all or one named series', () => {
        const item = (key: string, series: string, y: number) => ({
            bounds: { x1: 48, x2: 52, y1: y - 2, y2: y + 2 },
            datum: { [INTERACTION_KEY]: key, Series: series },
            mark: { marktype: 'symbol', role: 'mark' },
        });
        const items = [item('alpha', 'Alpha', 20), item('beta', 'Beta', 80)];
        const point = { x: 50, y: 76 };
        expect(indexInspectHits(items, point, 'x', { show: 'all', seriesBy: 'Series' }))
            .toHaveLength(2);
        expect(indexInspectHits(items, point, 'x', {
            show: { series: 'Alpha' }, seriesBy: 'Series',
        })[0].datum.Series).toBe('Alpha');
    });

    it('interpolates a smooth continuous value-axis rule between line observations', () => {
        const segment = {
            stroke: '#e45756',
            bounds: { x1: 10, x2: 90, y1: 20, y2: 80 },
            datum: { [INTERACTION_KEY]: 'alpha', Index: 0, Series: 'Alpha' },
            endDatum: { [INTERACTION_KEY]: 'alpha', Index: 10, Series: 'Alpha' },
            interactionGeometry: {
                kind: 'segment',
                points: [{ x: 10, y: 80 }, { x: 90, y: 20 }],
            },
            mark: { marktype: 'line', role: 'mark', items: [] },
        };
        const acquisition = indexInspectAcquisition(
            [segment], { x: 50, y: 40 }, 'x', { show: 'all', seriesBy: 'Series' }, true,
        );

        expect(acquisition.coordinate).toBe(50);
        expect(acquisition.valueCoordinates).toEqual([50]);
        expect(acquisition.valueColors).toEqual(['#e45756']);
        expect(indexInspectAcquisition(
            [segment], { x: 90, y: 20 }, 'x', { show: 'all', seriesBy: 'Series' }, true,
        )).toMatchObject({ coordinate: 90, valueCoordinates: [20], hits: [expect.any(Object)] });
    });

    it('snaps a discrete index to supplied band-scale centers', () => {
        const segment = {
            bounds: { x1: 10, x2: 90, y1: 20, y2: 80 },
            datum: { [INTERACTION_KEY]: 'alpha', Series: 'Alpha' },
            endDatum: { [INTERACTION_KEY]: 'alpha', Series: 'Alpha' },
            interactionGeometry: {
                kind: 'segment',
                points: [{ x: 10, y: 80 }, { x: 90, y: 20 }],
            },
            mark: { marktype: 'line', role: 'mark', items: [] },
        };
        const acquisition = indexInspectAcquisition(
            [segment], { x: 38, y: 50 }, 'x', { show: 'all' }, false, [20, 60],
        );

        expect(acquisition.coordinate).toBe(20);
    });

    it('assists nearby continuous point indices without acquiring distant points', () => {
        const pointMark = {
            bounds: { x1: 48, x2: 52, y1: 28, y2: 32 },
            datum: { [INTERACTION_KEY]: 'alpha', Index: 50, Value: 30 },
            mark: { marktype: 'symbol', role: 'mark' },
        };
        const nearby = indexInspectAcquisition(
            [pointMark], { x: 57, y: 80 }, 'x', { show: 'all' }, true, undefined, 5,
        );
        const distant = indexInspectAcquisition(
            [pointMark], { x: 58, y: 80 }, 'x', { show: 'all' }, true, undefined, 5,
        );

        expect(nearby).toMatchObject({ coordinate: 50, valueCoordinates: [30], hits: [expect.any(Object)] });
        expect(distant).toEqual({ coordinate: 58, valueCoordinates: [], hits: [], snapped: false });
    });

    it('chooses the index axis the series run along', () => {
        expect(indexAxisOf({ x: { field: 'month', type: 'temporal' }, y: { field: 'sales', type: 'quantitative' } })).toBe('x');
        expect(indexAxisOf({ x: { field: 'sales', type: 'quantitative' }, y: { field: 'month', type: 'temporal' } })).toBe('y');
        expect(indexAxisOf({ x: { field: 'sales', type: 'quantitative' }, y: { field: 'team', type: 'nominal' } })).toBe('y');
        expect(indexAxisOf({ x: { field: 'a', type: 'quantitative' }, y: { field: 'b', type: 'quantitative' } })).toBe('x');
        const vertical = assembleVegaLite({
            data: { values: [{ month: '2026-01', sales: 3 }, { month: '2026-02', sales: 5 }] },
            semantic_types: { month: 'YearMonth', sales: 'Quantity' },
            chart_spec: { chartType: 'Line Chart', encodings: { x: 'sales', y: 'month' } },
        } as never) as any;
        expect(vertical._interactionSemantics.indexAxis).toBe('y');
        expect(vertical._interactionSemantics.capabilities).toContain('index');
    });

    it('reads a curved line where it is drawn, not on the chord between its points', () => {
        const points = [{ x: 0, y: 10 }, { x: 10, y: 20 }, { x: 20, y: 5 }];
        const step = curvePieces(points, 'step-after')!;
        expect(curveValueAt(step, 'x', 5)).toBe(10);
        expect(curveValueAt(step, 'x', 15)).toBe(20);
        const monotone = curvePieces(points, 'monotone')!;
        expect(curveValueAt(monotone, 'x', 10)).toBeCloseTo(20, 6);
        expect(curveValueAt(monotone, 'x', 20)).toBeCloseTo(5, 6);
        // A monotone curve flattens into the peak, so it reads above the straight chord near it.
        expect(curveValueAt(monotone, 'x', 8)!).toBeGreaterThan(18);
        expect(curveValueAt(monotone, 'x', 30)).toBeNull();
    });

    it('reads a curved segment of a line mark on its curve', () => {
        const siblings = [{ x: 0, y: 10 }, { x: 10, y: 20 }];
        const mark: any = { marktype: 'line', role: 'mark' };
        mark.items = siblings.map((point, index) => ({
            ...point,
            mark,
            interpolate: 'step-after',
            stroke: '#4c78a8',
            bounds: { x1: 0, x2: 10, y1: 10, y2: 20 },
            datum: { [INTERACTION_KEY]: `p${index}`, Series: 'A' },
            interactionGeometry: { kind: 'segment', points: [siblings[0], siblings[1]], offset: { x: 0, y: 0 } },
            endDatum: { [INTERACTION_KEY]: 'p1', Series: 'A' },
        }));
        const acquisition = indexInspectAcquisition(
            [mark.items[0]], { x: 5, y: 0 }, 'x', { show: 'all' }, true,
        );
        expect(acquisition).toMatchObject({ coordinate: 5, valueCoordinates: [10], snapped: false });
    });
    it('keeps path fallback connections anchored to the selected segment midpoint', () => {
        const item = {
            bounds: { x1: 56, y1: 52, x2: 196, y2: 220 },
            interactionGeometry: {
                kind: 'segment',
                points: [{ x: 56, y: 220 }, { x: 196, y: 52 }],
                annotationPoints: [{ x: 56, y: 220 }, { x: 196, y: 52 }],
            },
        };
        const plotCenter = { x: 126, y: 136 };

        const midpoint = annotationConnectionPoint(item, 'segment-midpoint', [item], plotCenter);
        const rightFallback = annotationConnectionPoint(item, 'right', [item], plotCenter);

        expect(midpoint.point).toEqual({ x: 126, y: 136 });
        expect(rightFallback.point).toEqual(midpoint.point);
        expect(rightFallback.preferredAngle).toBe(0);
    });

    it('uses a borderless spotlight for area hover', () => {
        const hoverStyle = (resolvedEncodings: Record<string, any>) =>
            areaChartDef.semanticInteractions!(semanticContext({ resolvedEncodings })).renderHoverStyles?.area;

        expect(hoverStyle({})).toEqual({ opacity: 'spotlight' });
        expect(hoverStyle({ opacity: { field: 'confidence', type: 'quantitative' } }))
            .toEqual({ opacity: 'spotlight' });
    });

    it('compiles navigation capabilities into resettable Vega domain signals', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
            },
            semantic_types: { x: 'Number', y: 'Number' },
            data: { values: [{ x: 1, y: 2 }, { x: 3, y: 4 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [navigate()]);
        expect(plan?.navigationChannels).toEqual(['x', 'y']);
        const compiled = compile(spec).spec as any;
        const axes = injectVegaNavigationSignals(compiled, plan?.navigationChannels);
        expect(axes).toMatchObject({
            x: { scale: 'x', signal: '__flint_navigation_x_domain', type: 'linear' },
            y: { scale: 'y', signal: '__flint_navigation_y_domain', type: 'linear' },
        });
        expect(compiled.scales.find((scale: any) => scale.name === 'x').domainRaw)
            .toEqual({ signal: '__flint_navigation_x_domain' });
        expect(compiled.signals).toEqual(expect.arrayContaining([
            { name: '__flint_navigation_x_domain', value: null },
            { name: '__flint_navigation_y_domain', value: null },
        ]));
        expect(compiled.marks.filter((mark: any) => mark.type === 'symbol'))
            .toEqual(expect.arrayContaining([expect.objectContaining({ clip: true })]));
    });

    it('clips navigated marks to the plot, whether or not they are drawn in faceted groups', () => {
        const groups = (spec: any): any[] => {
            const found: any[] = [];
            const walk = (group: any): void => {
                for (const mark of group.marks ?? []) {
                    found.push(mark);
                    if (mark.type === 'group') walk(mark);
                }
            };
            walk(spec);
            return found;
        };
        const navigated = (input: any): any => {
            const spec = assembleVegaLite(input) as any;
            const plan = addVegaLiteInteractions(spec, [navigate({ axes: 'x' })]);
            const compiled = compile(spec).spec as any;
            injectVegaNavigationSignals(compiled, plan!.navigationChannels);
            return compiled;
        };
        const lines = navigated({
            chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'Age' }, y: { field: 'Hours' }, color: { field: 'Who' } } },
            semantic_types: { Age: 'Number', Hours: 'Number', Who: 'Category' },
            data: { values: [15, 30, 60].flatMap((Age) => ['Family', 'Friends'].map((Who, index) => ({ Age, Who, Hours: index + Age / 20 }))) },
        });
        expect(groups(lines).find((mark) => mark.type === 'line').clip).toBe(true);

        const bars = navigated({
            chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: { field: 'Month', type: 'temporal' }, y: { field: 'Price' }, color: { field: 'Food' } } },
            semantic_types: { Month: 'YearMonth', Price: 'Number', Food: 'Category' },
            theme_spec: { extends: 'datawrapper', geometry: { band: { cornerRadius: 2 } } },
            data: { values: ['2020-01', '2020-02', '2020-03'].flatMap((Month) => ['A', 'B'].map((Food, index) => ({ Month, Food, Price: 1 + index }))) },
        });
        const stack = groups(bars).find((mark) => mark.type === 'group' && mark.from?.facet && mark.encode?.update?.xc);
        expect(stack.clip).toBe(true);
        expect(groups(stack).some((mark) => mark.clip === true)).toBe(false);
    });

    it('re-plans calendar ticks of a navigated time axis from the live domain', async () => {
        const rows = Array.from({ length: 1500 }, (_, index) => ({
            Week: new Date(Date.UTC(1990, 0, 1) + index * 7 * 864e5).toISOString().slice(0, 10),
            Price: 1 + Math.sin(index / 50),
        }));
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'Week' }, y: { field: 'Price' } } },
            semantic_types: { Week: 'Date', Price: 'Number' },
            data: { values: rows },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [navigate({ axes: 'x' })]);
        const compiled = compile(spec).spec as any;
        const axes = injectVegaNavigationSignals(compiled, plan!.navigationChannels, vegaLiteTemporalAxisPlans(spec));
        const labelAxis = compiled.axes.find((axis: any) => axis.scale === 'x' && axis.encode?.labels);
        expect(labelAxis.values).toEqual({ signal: '__flint_temporal_ticks_x.values' });
        expect(labelAxis.encode.labels.update.text.signal).toContain('__flint_temporal_ticks_x.labels');
        const xLabels = (view: View): string[] => {
            const found: string[] = [];
            const walk = (item: any): void => {
                if (!item) return;
                if (item.mark?.role === 'axis-label' && item.text && !(item.x < 0)) {
                    found.push(item.text);
                }
                for (const child of item.items ?? []) walk(child);
            };
            walk((view.scenegraph() as any).root);
            return found;
        };
        for (const expr of [undefined, expressionInterpreter]) {
            const view = new View(parse(compiled, undefined, { ast: true } as any), { renderer: 'none', expr } as any);
            await view.runAsync();
            const full = xLabels(view);
            expect(full).toEqual(['1990', '1995', '2000', '2005', '2010', '2015']);
            view.signal(axes.x!.signal, [Date.UTC(2005, 0, 1), Date.UTC(2007, 0, 1)]);
            await view.runAsync();
            const window = xLabels(view);
            // Re-planned for the two years in view: finer periods than the full axis's five-year steps.
            expect(window).not.toEqual(full);
            expect(window).toContain('2005');
            expect(window).toContain('July');
        }
    });

    it('leaves reorder unwired when no reorder interaction is configured', () => {
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Bar Chart', encodings: { x: { field: 'category' }, y: { field: 'value' } } },
            semantic_types: { category: 'Category', value: 'Number' },
            data: { values: [{ category: 'A', value: 1 }, { category: 'B', value: 2 }] },
        }) as any;

        const plan = addVegaLiteInteractions(spec, [clickMark()])!;

        expect(plan.reorderAxis).toBeUndefined();
        expect(plan.reorderAxes).toEqual([]);
    });

    it('resolves an axis scale renamed by a composed spec', () => {
        const composed = {
            scales: [{ name: 'concat_0_x', type: 'band' }, { name: 'concat_0_y', type: 'linear' }],
        } as any;

        expect(injectVegaReorderSignal(composed, { axis: 'x', field: 'category' })).toEqual({
            axis: 'x', field: 'category', scale: 'concat_0_x', signal: '__flint_reorder_x_domain',
        });
        expect(composed.scales[0].domainRaw).toEqual({ signal: '__flint_reorder_x_domain' });
        expect(injectVegaNavigationSignals(composed, ['y']).y)
            .toEqual({ scale: 'concat_0_y', signal: '__flint_navigation_y_domain', type: 'linear' });

        // An ambiguous multi-panel concat must not silently pick a panel.
        expect(() => injectVegaReorderSignal(
            { scales: [{ name: 'concat_0_x', type: 'band' }, { name: 'concat_1_x', type: 'band' }] } as any,
            { axis: 'x', field: 'category' },
        )).toThrow(/discrete "x" scale/);
    });

    it.each([
        ['vertical', { x: { field: 'category' }, y: { field: 'value' } }, 'x'],
        ['horizontal', { x: { field: 'value' }, y: { field: 'category' } }, 'y'],
    ] as const)('compiles %s bar category reorder into a discrete domain signal', (_name, encodings, axis) => {
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Bar Chart', encodings },
            semantic_types: { category: 'Category', value: 'Number' },
            data: { values: [{ category: 'A', value: 1 }, { category: 'B', value: 2 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [dragReorder()])!;
        expect(plan.reorderAxis).toMatchObject({ axis, field: 'category' });

        const compiled = compile(spec).spec as any;
        const reorderAxis = injectVegaReorderSignal(compiled, plan.reorderAxis);
        expect(reorderAxis).toEqual({
            axis, field: 'category', scale: axis, signal: `__flint_reorder_${axis}_domain`,
        });
        expect(compiled.scales.find((scale: any) => scale.name === axis).domainRaw)
            .toEqual({ signal: `__flint_reorder_${axis}_domain` });
    });

    it('refuses drag reorder without a template-declared category scale', () => {
        expect(() => addVegaLiteInteractions({ mark: 'bar' }, [dragReorder()]))
            .toThrow('requires chart interaction semantics');
        const scatter = assembleVegaLite({
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
            },
            semantic_types: { x: 'Number', y: 'Number' },
            data: { values: [{ x: 1, y: 2 }] },
        }) as any;
        expect(() => addVegaLiteInteractions(scatter, [dragReorder()]))
            .toThrow('Interaction "drag-reorder" requires a discrete axis whose order can change; Scatter Plot has none.');

        const facetedSemantics = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'category', type: 'nominal' },
                y: { field: 'value', type: 'quantitative' },
                column: { field: 'region', type: 'nominal' },
            },
        }));
        expect(facetedSemantics.reorderAxis).toBeUndefined();
    });

    it('admits generic freeform drag without requiring a reorderable category scale', () => {
        const scatter = assembleVegaLite({
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
            },
            semantic_types: { x: 'Number', y: 'Number' },
            data: { values: [{ x: 1, y: 2 }] },
        }) as any;
        const interaction: CanvasInteractionDef = {
            id: 'freeform-drag',
            eventSource: dragTrigger(),
            affordances: { mark: { cursor: 'drag' } },
            handle: () => null,
        };

        const plan = addVegaLiteInteractions(scatter, [interaction]);
        expect(plan).toBeTruthy();
        expect(plan?.reorderAxis).toBeUndefined();
    });

    it.each(['quantitative', 'temporal'] as const)('rejects %s Bar category reorder semantics', (type) => {
        const semantics = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'category', type },
                y: { field: 'value', type: 'quantitative' },
            },
        }));
        expect(semantics.reorderAxis).toBeUndefined();
        expect(semantics.reorderAxes).toBeUndefined();
    });

    it('declares and injects independent categorical Heatmap row and column reorder axes', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: { field: 'column' }, y: { field: 'row' }, color: { field: 'value' } },
            },
            semantic_types: { column: 'Category', row: 'Category', value: 'Number' },
            data: { values: [{ column: 'A', row: 'R1', value: 1 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [dragReorder()])!;
        expect(plan.reorderAxes).toEqual([
            { axis: 'x', field: 'column', scale: '', signal: '' },
            { axis: 'y', field: 'row', scale: '', signal: '' },
        ]);

        const compiled = compile(spec).spec as any;
        const axes = plan.reorderAxes!.map((axis) => injectVegaReorderSignal(compiled, axis));
        expect(axes).toEqual([
            { axis: 'x', field: 'column', scale: 'x', signal: '__flint_reorder_x_domain' },
            { axis: 'y', field: 'row', scale: 'y', signal: '__flint_reorder_y_domain' },
        ]);
        expect(compiled.scales.find((scale: any) => scale.name === 'x').domainRaw)
            .toEqual({ signal: '__flint_reorder_x_domain' });
        expect(compiled.scales.find((scale: any) => scale.name === 'y').domainRaw)
            .toEqual({ signal: '__flint_reorder_y_domain' });
    });

    it('keeps calendar month Heatmap columns fixed while allowing city row reordering', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: 'Month', y: 'City', color: 'Temperature' },
            },
            semantic_types: { Month: 'Month', City: 'Category', Temperature: 'Temperature' },
            data: { values: [
                { Month: 'Jan', City: 'Seattle', Temperature: 5 },
                { Month: 'Feb', City: 'Seattle', Temperature: 6 },
                { Month: 'Jan', City: 'Cairo', Temperature: 14 },
                { Month: 'Feb', City: 'Cairo', Temperature: 15 },
            ] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [dragReorder()])!;
        expect(plan.reorderAxes).toEqual([
            { axis: 'y', field: 'City', scale: '', signal: '' },
        ]);
    });

    it.each(['Boxplot', 'Line Chart'])('declares authored nominal axes as reorderable for %s', (chartType) => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType,
                encodings: { x: { field: 'category' }, y: { field: 'value' } },
            },
            semantic_types: { category: 'Category', value: 'Number' },
            data: { values: [
                { category: 'A', value: 1 },
                { category: 'B', value: 2 },
            ] },
        }) as any;
        expect(spec._interactionSemantics.reorderAxes).toEqual([{ axis: 'x', field: 'category' }]);
        const plan = addVegaLiteInteractions(spec, [dragReorder()])!;
        expect(plan.reorderAxes).toEqual([{ axis: 'x', field: 'category', scale: '', signal: '' }]);
    });

    it('does not declare reorder for a path-only Range Area category axis', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Range Area Chart',
                encodings: {
                    x: { field: 'month' },
                    y: { field: 'low' },
                    y2: { field: 'high' },
                },
            },
            semantic_types: { month: 'Category', low: 'Number', high: 'Number' },
            data: { values: [{ month: 'Jan', low: 1, high: 3 }, { month: 'Feb', low: 2, high: 4 }] },
        }) as any;
        expect(spec._interactionSemantics.reorderAxes).toEqual([]);
        expect(() => addVegaLiteInteractions(spec, [dragReorder()]))
            .toThrow('Interaction "drag-reorder" requires a discrete axis whose order can change; Range Area Chart has none.');
    });

    it('distinguishes dumbbell connectors from stationary Slope stems during reorder preview', () => {
        const input = (chartType: string) => assembleVegaLite({
            chart_spec: {
                chartType,
                encodings: {
                    x: { field: 'period' },
                    y: { field: 'value' },
                    color: { field: 'series' },
                },
            },
            semantic_types: { period: 'Category', value: 'Number', series: 'Category' },
            data: { values: [
                { period: 'A', value: 1, series: 'one' },
                { period: 'B', value: 2, series: 'one' },
            ] },
        }) as any;

        expect(input('Ranged Dot Plot')._interactionSemantics.reorderAxes)
            .toEqual([{ axis: 'x', field: 'period', includeConnectiveMarks: true }]);
        expect(input('Slope Chart')._interactionSemantics.reorderAxes)
            .toEqual([{ axis: 'x', field: 'period' }]);
    });

    it('moves only Waterfall bars during reorder preview', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Waterfall Chart',
                encodings: { x: { field: 'step' }, y: { field: 'amount' } },
            },
            semantic_types: { step: 'Category', amount: 'Number' },
            data: { values: [
                { step: 'Revenue', amount: 100 },
                { step: 'Costs', amount: -40 },
            ] },
        }) as any;

        expect(spec._interactionSemantics.reorderAxes).toEqual([
            { axis: 'x', field: 'step', markTypes: ['rect'] },
        ]);
    });

    it('rejects built-in interactions when a chart has no semantic contract', () => {
        expect(() => addVegaLiteInteractions({ mark: 'line' }, [clickMark()]))
            .toThrow('requires chart interaction semantics');
        expect(() => addVegaLiteInteractions({
            mark: 'line',
            _interactionSemantics: { fields: [], selectableMarks: [], navigationAxes: ['x'], capabilities: ['navigation'] },
        }, [clickMark()])).toThrow('requires marks that resolve to data');
    });

    it('instruments semantic targets for external interactions without adding canvas gestures', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: { field: 'category' }, y: { field: 'value' } },
            },
            semantic_types: { category: 'Category', value: 'Number' },
            data: { values: [{ category: 'A', value: 2 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [externalInteraction<{ category: string }>({
            id: 'category-picker',
            handle: ({ category }) => ({
                id: 'category-picker',
                ops: [{
                    op: 'set-style',
                    targets: [{ select: { key: { category } } }],
                    value: { state: 'emphasized' },
                }],
            }),
        })]);

        expect(plan).not.toBeNull();
        expect(spec.transform).toEqual(expect.arrayContaining([
            expect.objectContaining({ as: INTERACTION_KEY }),
        ]));
    });

    it('treats a Bump legend series as one target owning its line and points', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Games: 2012, Country: 'China', Rank: 2 },
                { Games: 2016, Country: 'China', Rank: 3 },
                { Games: 2020, Country: 'China', Rank: 2 },
                { Games: 2024, Country: 'China', Rank: 2 },
                { Games: 2012, Country: 'Japan', Rank: 6 },
                { Games: 2024, Country: 'Japan', Rank: 3 },
            ] },
            semantic_types: { Games: 'Year', Country: 'Country', Rank: 'Rank' },
            chart_spec: {
                chartType: 'Bump Chart',
                encodings: { x: 'Games', y: 'Rank', color: 'Country' },
            },
            theme_spec: 'nyt',
        } as never) as any;
        const { plan, compiled } = instrument(spec, [clickMark()]);
        if (!plan?.resolve) throw new Error('Expected an instrumented Bump plan');
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const hits = sceneItems(view).map(renderHit).filter((hit): hit is RenderHit => hit !== null);
        const legend = {
            channel: 'color', field: 'Country',
            domain: { kind: 'value' as const, value: 'China' },
        };
        const resolved = enrichTargetWithSourceProvenance(plan.resolve({
            gesture: 'click', role: 'legend-item', hits: [], legend,
        }, { allHits: hits, keyField: INTERACTION_KEY, seriesField: 'Country' }), plan);
        const target = resolvedLegendInteractionTarget(legend, resolved);
        const keys = semanticElementRenderKeys(target.elements[0]);

        expect(target.elements).toHaveLength(1);
        expect(target.elements[0].records).toHaveLength(4);
        const renderedLineKeys = hits
            .filter((hit) => hit.markType === 'line' && hit.datum.Country === 'China')
            .map((hit) => hit.datum[INTERACTION_KEY]);
        expect(keys.filter((key) => key.endsWith(PATH_KEY_SUFFIX))).toEqual(renderedLineKeys);
        expect(keys.filter((key) => !key.endsWith(PATH_KEY_SUFFIX))).toHaveLength(4);
        view.finalize();
    });

    it('instruments semantic updates without passing external definitions to the renderer', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: { field: 'category' }, y: { field: 'value' } },
            },
            semantic_types: { category: 'Category', value: 'Number' },
            data: { values: [{ category: 'A', value: 2 }] },
        }) as any;

        const plan = addVegaLiteInteractions(spec, [], true);
        expect(plan).not.toBeNull();
        expect(plan?.resolve).toBeTypeOf('function');
        expect(plan?.semanticStores).toBe(true);
        expect(spec.transform).toEqual(expect.arrayContaining([
            expect.objectContaining({ as: INTERACTION_KEY }),
        ]));
    });

    it('clips every generated layer when navigation is combined with semantic interaction', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Line Chart',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
                chartProperties: { showPoints: true },
            },
            semantic_types: { x: 'Date', y: 'Number' },
            data: { values: [{ x: '2025-01-01', y: 2 }, { x: '2025-02-01', y: 4 }] },
        }) as any;
        addVegaLiteInteractions(spec, [navigate({ pan: false }), clickMark()]);

        const marks = (compile(spec).spec as any).marks;
        const dataMarks = marks.filter((mark: any) => ['line', 'symbol'].includes(mark.type));
        expect(dataMarks)
            .toEqual(expect.arrayContaining([expect.objectContaining({ clip: true })]));
        expect(dataMarks.map((mark: any) => mark.type)).toEqual(expect.arrayContaining(['line', 'symbol']));
        expect(dataMarks).toSatisfy((compiledMarks: any[]) => (
            compiledMarks.every((mark) => mark.clip === true)
        ));
    });

    it('zooms and resets an actual Vega scale through its domain signal', async () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
            },
            semantic_types: { x: 'Number', y: 'Number' },
            data: { values: [{ x: 0, y: 0 }, { x: 100, y: 100 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [navigate()])!;
        const compiled = compile(spec).spec as any;
        const axes = injectVegaNavigationSignals(compiled, plan.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const initial = view.scale('x').domain().map(Number);
        const controller = createVegaNavigationController(view, axes);

        const guard = { minVisibleFraction: 0.02, maxVisibleFraction: 1, overscrollFraction: 0 };
        const zoom = controller.resolve({
            type: 'navigation', phase: 'commit', operation: 'zoom', axes: 'x',
            factor: 2, anchor: { x: 0.5, y: 0.5 },
        }, guard);
        expect(zoom).not.toBeNull();
        controller.apply(zoom!);
        await view.runAsync();
        const zoomed = view.scale('x').domain().map(Number);
        expect(zoomed[1] - zoomed[0]).toBeCloseTo((initial[1] - initial[0]) / 2);

        const reset = controller.resolve({
            type: 'navigation', phase: 'commit', operation: 'reset', axes: 'x',
        }, guard);
        controller.apply(reset!);
        await view.runAsync();
        expect(view.scale('x').domain().map(Number)).toEqual(initial);
        view.finalize();
    });

    it('holds the domain at the zoom limit instead of drifting toward the cursor', async () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
            },
            semantic_types: { x: 'Number', y: 'Number' },
            data: { values: [{ x: 0, y: 0 }, { x: 100, y: 100 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [navigate()])!;
        const compiled = compile(spec).spec as any;
        const axes = injectVegaNavigationSignals(compiled, plan.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const initial = view.scale('x').domain().map(Number);
        const controller = createVegaNavigationController(view, axes);
        const guard = { minVisibleFraction: 0.1, maxVisibleFraction: 1, overscrollFraction: 0 };
        const zoomIn = async (): Promise<number[]> => {
            const update = controller.resolve({
                type: 'navigation', phase: 'commit', operation: 'zoom', axes: 'x',
                factor: 1.25, anchor: { x: 0.2, y: 0.5 },
            }, guard);
            controller.apply(update!);
            await view.runAsync();
            return view.scale('x').domain().map(Number);
        };

        let domain = initial;
        for (let step = 0; step < 20; step += 1) domain = await zoomIn();
        expect(domain[1] - domain[0]).toBeCloseTo((initial[1] - initial[0]) * guard.minVisibleFraction);
        for (let step = 0; step < 20; step += 1) {
            const next = await zoomIn();
            next.forEach((value, index) => expect(value).toBeCloseTo(domain[index], 6));
        }
        view.finalize();
    });

    it('moves a Vega scale domain to its target and keeps the motion through a render', async () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: { field: 'x' }, y: { field: 'y' } },
            },
            semantic_types: { x: 'Number', y: 'Number' },
            data: { values: [{ x: 0, y: 0 }, { x: 100, y: 100 }] },
        }) as any;
        const plan = addVegaLiteInteractions(spec, [navigate()])!;
        const compiled = compile(spec).spec as any;
        const axes = injectVegaNavigationSignals(compiled, plan.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const initial = view.scale('x').domain().map(Number);
        const controller = createVegaNavigationController(view, axes);
        const guard = { minVisibleFraction: 0.02, maxVisibleFraction: 1, overscrollFraction: 0 };
        const zoom = controller.resolve({
            type: 'navigation', phase: 'commit', operation: 'zoom', axes: 'x',
            factor: 4, anchor: { x: 0.25, y: 0.5 },
        }, guard)!;

        // The tween's frames run on a fake clock, so how many it draws does not hang on the machine's load.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
        onTestFinished(() => { vi.useRealTimers(); });
        const settle = async () => {
            const done = controller.settled!();
            await vi.advanceTimersByTimeAsync(1_000);
            await done;
        };
        // The tween starts on the domain on screen; nothing lands before the first frame.
        const phases: string[] = [];
        expect(controller.apply(zoom, { transition: { duration: 60, onFrame: (phase) => phases.push(phase) } })).toBe(true);
        await view.runAsync();
        expect(view.scale('x').domain().map(Number)).toEqual(initial);
        // The runtime's baseline reset and the re-applied target keep the motion.
        expect(controller.apply({ op: 'set-viewport', axes: 'x', value: {} }, { baseline: true })).toBe(true);
        expect(controller.apply(zoom)).toBe(true);
        await view.runAsync();
        expect(view.scale('x').domain().map(Number)).toEqual(initial);
        await settle();
        const landed: number[] = view.scale('x').domain().map(Number);
        const target = zoom.value.x!.map(Number);
        landed.forEach((value, index) => expect(value).toBeCloseTo(target[index], 6));
        expect(phases.length).toBeGreaterThan(1);
        expect(phases.slice(0, -1).every((phase) => phase === 'preview')).toBe(true);
        expect(phases[phases.length - 1]).toBe('commit');

        // A move home reports as a reset, passes through the frames between, and lands on the initial domain.
        const operations: string[] = [];
        const spans: number[] = [];
        controller.apply({ op: 'set-viewport', axes: 'x', value: {} }, {
            transition: {
                duration: 60,
                onFrame: (_phase, operation) => {
                    operations.push(operation);
                    const [lo, hi] = view.scale('x').domain().map(Number);
                    spans.push(hi - lo);
                },
            },
        });
        await settle();
        expect(new Set(operations)).toEqual(new Set(['reset']));
        expect(view.scale('x').domain().map(Number)).toEqual(initial);
        expect(spans.some((span) => span > target[1] - target[0] && span < initial[1] - initial[0])).toBe(true);

        // A plain viewport change cancels a running motion.
        const cancelled: string[] = [];
        controller.apply(zoom, { transition: { duration: 500, onFrame: (phase) => cancelled.push(phase) } });
        controller.apply({ op: 'set-viewport', axes: 'x', value: {} });
        await settle();
        await view.runAsync();
        expect(view.scale('x').domain().map(Number)).toEqual(initial);
        expect(cancelled).not.toContain('commit');
        view.finalize();
    });

    it('declares proportional line focus and continuous-color region boundaries', () => {
        expect(lineChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Year', type: 'ordinal' }, y: { field: 'Value', type: 'quantitative' } },
        })).renderSelectionStyles).toEqual({ line: { strokeWidthMultiplier: 1.2 } });

        expect(heatmapDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Year', type: 'ordinal' }, y: { field: 'Country', type: 'nominal' }, color: { field: 'Value', type: 'quantitative' } },
        })).renderSelectionStyles).toEqual({ rect: { boundary: 'contiguous-region' } });
        expect(heatmapDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'X', type: 'ordinal' }, y: { field: 'Y', type: 'nominal' }, color: { field: 'Group', type: 'nominal' } },
        })).renderSelectionStyles).toBeUndefined();
    });

    it('resolves continuous-color selection boundaries from the active theme', () => {
        const makeSpec = (theme_spec: any) => assembleVegaLite({
            data: { values: [
                { Year: '2020', Country: 'A', Value: 10 },
                { Year: '2021', Country: 'A', Value: 14 },
            ] },
            semantic_types: { Year: 'Category', Country: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: 'Year', y: 'Country', color: 'Value' },
            },
            theme_spec,
        } as any) as any;

        expect(makeSpec('economist')._interactionSemantics.selectionBoundary).toEqual({
            color: '#e3120b',
            width: 1.25,
            opacity: 0.68,
            haloColor: '#ffffff',
            haloWidth: 2.5,
            haloOpacity: 0.35,
        });
        expect(makeSpec({
            extends: 'economist',
            interaction: {
                selectionBoundary: {
                    color: '#b54a20',
                    width: 2,
                    opacity: 0.9,
                    haloColor: '#fffaf2',
                    haloWidth: 0,
                    haloOpacity: 0.7,
                },
            },
        })._interactionSemantics.selectionBoundary).toEqual({
            color: '#b54a20',
            width: 2,
            opacity: 0.9,
            haloColor: '#fffaf2',
            haloWidth: 0,
            haloOpacity: 0.7,
        });
    });

    it('carries the theme\'s highlight paint to annotations, and leaves it unset by default', () => {
        const makeSpec = (theme_spec: any) => assembleVegaLite({
            data: { values: [{ Year: '2020', Value: 10 }, { Year: '2021', Value: 14 }] },
            semantic_types: { Year: 'Category', Value: 'Quantity' },
            chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Year', y: 'Value' } },
            theme_spec,
        } as any) as any;
        expect(makeSpec('economist')._interactionSemantics.annotationDesign.highlight).toBeUndefined();
        expect(makeSpec({ extends: 'economist', interaction: { highlight: { color: '#b54a20', width: 2 } } })
            ._interactionSemantics.annotationDesign.highlight).toEqual({ color: '#b54a20', width: 2 });
    });

    it('merges selected heatmap cells by contiguous region without bridging gaps', () => {
        expect(mergeContiguousSelectionBounds([
            { x1: 0, y1: 0, x2: 10, y2: 10 },
            { x1: 11, y1: 0, x2: 21, y2: 10 },
            { x1: 0, y1: 11, x2: 10, y2: 21 },
            { x1: 0, y1: 30, x2: 10, y2: 40 },
        ])).toEqual([
            { x1: 0, y1: 0, x2: 21, y2: 21 },
            { x1: 0, y1: 30, x2: 10, y2: 40 },
        ]);
    });

    it('traces an irregular heatmap selection without boxing in unselected cells', () => {
        const segments = selectionBoundarySegments([
            { x1: 0, y1: 0, x2: 10, y2: 10 },
            { x1: 10, y1: 0, x2: 20, y2: 10 },
            { x1: 0, y1: 10, x2: 10, y2: 20 },
        ]);

        expect(segments).toHaveLength(8);
        expect(segments).not.toContainEqual({ x1: 20, y1: 10, x2: 20, y2: 20 });
        expect(segments).toContainEqual({ x1: 10, y1: 10, x2: 10, y2: 20 });
        expect(segments).toContainEqual({ x1: 10, y1: 10, x2: 20, y2: 10 });
    });

    it('reads the clip of each scene item from its mark and its clipping groups', () => {
        const point = (x: number, y: number) => ({ mark: { marktype: 'symbol' }, datum: { [INTERACTION_KEY]: `${x}` }, x, y, bounds: { x1: x - 3, x2: x + 3, y1: y - 3, y2: y + 3 } });
        const clippedMark = { marktype: 'symbol', clip: true, items: [point(5, 5), point(150, 5)] } as any;
        const unclippedMark = { marktype: 'symbol', items: [point(150, 50)] } as any;
        const plot = { mark: { marktype: 'group' }, x: 10, y: 20, width: 100, height: 80, items: [clippedMark, unclippedMark] } as any;
        clippedMark.group = plot;
        unclippedMark.group = plot;
        const cell = { mark: { marktype: 'group' }, x: 0, y: 0, width: 60, height: 80, clip: true, items: [] as any[] } as any;
        const cellMark = { marktype: 'symbol', items: [point(70, 5)], group: cell } as any;
        cell.items.push(cellMark);
        const root = { marktype: 'group', items: [{ mark: { marktype: 'group' }, x: 0, y: 0, items: [{ marktype: 'group', items: [plot, cell] }] }] };
        const items = sceneItems({ scenegraph: () => ({ root }) });

        const byX = (x: number) => items.find((item) => item.x === x)!;
        expect(byX(15).interactionClip).toEqual({ x1: 10, y1: 20, x2: 110, y2: 100 });
        expect(itemVisibility(byX(15))).toBe('full');
        expect(itemVisibility(byX(160))).toBe('none');
        expect(byX(160).interactionClip).toEqual({ x1: 10, y1: 20, x2: 110, y2: 100 });
        expect(items.find((item) => item.y === 70)!.interactionClip).toBeUndefined();
        expect(byX(70).interactionClip).toEqual({ x1: 0, y1: 0, x2: 60, y2: 80 });
        expect(itemVisibility(byX(70))).toBe('none');
    });

    it('clips each line of a zoomed multi-series chart to the plot', async () => {
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Line Chart', encodings: { x: { field: 'x' }, y: { field: 'y' }, color: { field: 's' } }, baseSize: { width: 200, height: 100 } },
            semantic_types: { x: 'Number', y: 'Number', s: 'Category' },
            data: { values: [0, 1, 2, 3].flatMap((x) => ['a', 'b'].map((s) => ({ x, y: x * 2, s }))) },
        }) as any;
        const { plan, compiled } = instrument(spec, [navigate({ axes: 'x' }), clickMark()]);
        injectVegaNavigationSignals(compiled, plan!.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const lines = sceneItems(view).filter((item) => item.mark.marktype === 'line');

        expect(new Set(lines.map((line) => line.datum.s))).toEqual(new Set(['a', 'b']));
        for (const line of lines) {
            const clip = line.interactionClip;
            expect(clip).toBeDefined();
            expect(clip.x2 - clip.x1).toBe(view.width());
            expect(clip.y2 - clip.y1).toBe(view.height());
        }
        view.finalize();
    });

    it('keeps a point on the clip edge in view and a bar beside the clip out of it', () => {
        const clip = { x1: 0, y1: 0, x2: 100, y2: 50 };
        expect(pointInClip({ x: 100, y: 25 }, clip)).toBe(true);
        expect(pointInClip({ x: 100.3, y: 25 }, clip)).toBe(true);
        expect(pointInClip({ x: 101, y: 25 }, clip)).toBe(false);
        expect(pointInClip({ x: 500, y: 500 }, undefined)).toBe(true);

        const edgePoint = { mark: { marktype: 'symbol' }, x: 0, y: 10, bounds: { x1: -4, x2: 4, y1: 6, y2: 14 }, interactionClip: clip };
        expect(itemVisibility(edgePoint)).toBe('full');
        const bar = (x1: number, x2: number) => ({ mark: { marktype: 'rect' }, bounds: { x1, x2, y1: 10, y2: 50 }, interactionClip: clip });
        expect(itemVisibility(bar(100, 120))).toBe('none');
        expect(itemVisibility(bar(90, 120))).toBe('partial');
        expect(itemVisibility(bar(20, 40))).toBe('full');
        expect(clippedBounds(bar(90, 120).bounds, clip)).toEqual({ x1: 90, x2: 100.5, y1: 10, y2: 50 });
        const rule = { mark: { marktype: 'rule' }, bounds: { x1: 50, x2: 50, y1: 0, y2: 50 }, interactionClip: clip };
        expect(itemVisibility(rule)).toBe('full');
        const segment = (from: { x: number; y: number }, to: { x: number; y: number }) => ({
            mark: { marktype: 'line' },
            bounds: { x1: Math.min(from.x, to.x), x2: Math.max(from.x, to.x), y1: Math.min(from.y, to.y), y2: Math.max(from.y, to.y) },
            interactionGeometry: { kind: 'segment', points: [from, to], offset: { x: 0, y: 0 } },
            interactionClip: clip,
        });
        expect(itemVisibility(segment({ x: 80, y: 20 }, { x: 140, y: 20 }))).toBe('partial');
        expect(itemVisibility(segment({ x: 120, y: 20 }, { x: 140, y: 20 }))).toBe('none');
    });

    it('never picks a mark a navigated viewport has moved off the plot', async () => {
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: { field: 'Year' }, y: { field: 'Share' } }, baseSize: { width: 400, height: 300 } },
            semantic_types: { Year: 'Number', Share: 'Number' },
            data: { values: [2000, 2005, 2010, 2015, 2020].map((Year) => ({ Year, Share: 10 })) },
        }) as any;
        const { plan, compiled } = instrument(spec, [navigate({ axes: 'xy' }), clickMark()]);
        const axes = injectVegaNavigationSignals(compiled, plan!.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        // 2005 sits a few pixels left of the plot, 2010 well inside it.
        view.signal(axes.x!.signal, [2005.2, 2015]);
        await view.runAsync();
        const items = sceneItems(view).filter((item) => item.mark.marktype === 'symbol');
        const year = (item: any) => item?.datum?.Year;
        const offPlot = items.find((item) => year(item) === 2005)!;
        expect(offPlot.x).toBeLessThan(0);
        expect(isPickable(offPlot)).toBe(false);
        const edge = { x: 1, y: offPlot.y };
        const rect = { x1: -30, y1: offPlot.y - 30, x2: 30, y2: offPlot.y + 30 };
        const picks: Record<string, unknown[]> = {
            nearest: [year(nearestSceneItem(view, edge, 40))],
            nearestInteractive: [year(nearestInteractiveSceneItem(view, edge, 40))],
            brush: regionHits(view, { x: rect.x1, y: rect.y1 }, { x: rect.x2, y: rect.y2 }).map((hit) => hit.datum.Year),
            lasso: polygonHits(view, [{ x: rect.x1, y: rect.y1 }, { x: rect.x2, y: rect.y1 }, { x: rect.x2, y: rect.y2 }, { x: rect.x1, y: rect.y2 }]).map((hit) => hit.datum.Year),
            inspect: tolerantInspectHits(items, edge, 'xy', {}, { x: 40, y: 40 }).map((hit) => hit.datum.Year),
            index: indexInspectAcquisition(items, edge, 'x', { show: 'all' }, true, undefined, 40).hits.map((hit) => hit.datum.Year),
            arrowLeft: [year(nextItemInDirection(items, { x: 60, y: offPlot.y }, 'left'))],
            keyboard: keyboardTargetItems(items).map(year),
            reorder: [nearestReorderHit(items, 'x', 'Year', -5)?.datum.Year],
        };
        for (const [name, years] of Object.entries(picks)) {
            expect({ name, years }).toEqual({ name, years: expect.not.arrayContaining([2005]) });
        }
        expect(picks.keyboard).toEqual([2010, 2015]);
    });

    it('keeps an index readout at an x in view when the y range cuts the value off', async () => {
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: { field: 'Year' }, y: { field: 'Share' } }, baseSize: { width: 400, height: 300 } },
            semantic_types: { Year: 'Number', Share: 'Number' },
            data: { values: [{ Year: 2010, Share: 90 }, { Year: 2012, Share: 20 }] },
        }) as any;
        const { plan, compiled } = instrument(spec, [navigate({ axes: 'xy' }), clickMark()]);
        const axes = injectVegaNavigationSignals(compiled, plan!.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        view.signal(axes.y!.signal, [0, 50]);
        await view.runAsync();
        const items = sceneItems(view).filter((item) => item.mark.marktype === 'symbol');
        const high = items.find((item) => item.datum.Year === 2010)!;
        expect(isPickable(high)).toBe(false);
        expect(isPickable(high, 'x')).toBe(true);
        const readout = indexInspectAcquisition(items, { x: high.x, y: 100 }, 'x', { show: 'all' }, true);
        expect(readout.hits.map((hit) => hit.datum.Year)).toEqual([2010]);
    });

    it('marks the points a navigated viewport leaves behind as out of view', async () => {
        const spec = assembleVegaLite({
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: { field: 'Year' }, y: { field: 'Share' } } },
            semantic_types: { Year: 'Number', Share: 'Number' },
            data: { values: [2000, 2005, 2010, 2015, 2020].map((Year) => ({ Year, Share: Year - 1990 })) },
        }) as any;
        const { plan, compiled } = instrument(spec, [navigate({ axes: 'x' }), clickMark()]);
        const axes = injectVegaNavigationSignals(compiled, plan!.navigationChannels);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const visibility = () => Object.fromEntries(sceneItems(view)
            .filter((item) => item.mark.marktype === 'symbol')
            .map((item) => [item.datum.Year, itemVisibility(item)]));
        expect(Object.values(visibility()).every((value) => value === 'full')).toBe(true);

        view.signal(axes.x!.signal, [2005, 2015]);
        await view.runAsync();
        expect(visibility()).toEqual({ 2000: 'none', 2005: 'full', 2010: 'full', 2015: 'full', 2020: 'none' });
    });

    it('keeps themed line vertices filled when expanding them for interaction', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { Year: '2020', Country: 'A', Value: 10 },
                    { Year: '2021', Country: 'A', Value: 14 },
                    { Year: '2020', Country: 'B', Value: 13 },
                    { Year: '2021', Country: 'B', Value: 11 },
                ],
            },
            semantic_types: { Year: 'Category', Country: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Line Chart',
                encodings: { x: 'Year', y: 'Value', color: 'Country' },
                chartProperties: { showPoints: true },
            },
            theme_spec: THEME_PRESETS.economist.spec,
        } as any) as any;

        addVegaLiteInteractions(spec, [clickMark()]);
        const findPointMark = (node: any): any => {
            if (node.mark?.type === 'point') return node.mark;
            for (const property of ['layer', 'hconcat', 'vconcat', 'concat']) {
                for (const child of node[property] ?? []) {
                    const found = findPointMark(child);
                    if (found) return found;
                }
            }
            return undefined;
        };
        expect(findPointMark(spec)).toMatchObject({
            type: 'point',
            filled: true,
            stroke: '#ffffff',
        });
    });

    it('keeps concatenated-chart hover paint geometry invariant', () => {
        const renderHoverStyles = (definition: typeof pyramidChartDef) =>
            definition.semanticInteractions?.(semanticContext({ resolvedEncodings: {} })).renderHoverStyles;
        expect(renderHoverStyles(pyramidChartDef)).toEqual({ rect: { opacity: 'contrast' } });
        expect(renderHoverStyles(barTableDef)).toEqual({ rect: { opacity: 'contrast' } });
    });

    it('updates arc opacity in a composed Rose chart', async () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Direction'],
                categoryField: 'Direction',
                selectableMarks: ['arc'],
            },
            data: {
                values: [
                    { Direction: 'N', Speed: 12 },
                    { Direction: 'E', Speed: 20 },
                    { Direction: 'S', Speed: 8 },
                    { Direction: 'W', Speed: 16 },
                ],
            },
            encoding: {
                theta: { field: 'Direction', type: 'nominal', stack: true },
            },
            layer: [
                {
                    mark: { type: 'arc', stroke: 'white' },
                    encoding: {
                        radius: { field: 'Speed', type: 'quantitative', scale: { type: 'sqrt' } },
                        color: { field: 'Direction', type: 'nominal' },
                    },
                },
                {
                    mark: { type: 'text', radiusOffset: 15 },
                    encoding: { text: { field: 'Direction', type: 'nominal' } },
                },
            ],
        };
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const before = sceneItems(view).filter((item) => item.mark.marktype === 'arc');
        const selectedKey = before[0]?.datum[INTERACTION_KEY];
        expect(selectedKey).toBeTypeOf('string');

        view.change(INTERACTION_STORE, changeset().insert([{ key: selectedKey }]));
        await view.runAsync();
        const opacities = sceneItems(view)
            .filter((item) => item.mark.marktype === 'arc')
            .map((item) => ({ key: item.datum[INTERACTION_KEY], opacity: item.opacity }));

        expect(opacities.filter((item) => item.opacity === 1).map((item) => item.key)).toEqual([selectedKey]);
        expect(opacities.filter((item) => item.key !== selectedKey).every((item) => item.opacity === 0.25)).toBe(true);
    });

    it('maps a synthesized Rose color legend back to its category field', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { Direction: 'N', Speed: 12 },
                    { Direction: 'E', Speed: 20 },
                ],
            },
            semantic_types: { Direction: 'Category', Speed: 'Quantity' },
            chart_spec: {
                chartType: 'Rose Chart',
                encodings: { x: { field: 'Direction' }, y: { field: 'Speed' } },
            },
        } as any) as any;

        expect(spec._interactionSemantics).toMatchObject({
            fields: ['Direction'],
            categoryField: 'Direction',
            legendFields: { color: 'Direction' },
        });
    });

    it('resolves a Rose category label to its label and all related arc segments', () => {
        const resolve = roseChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Month', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Segment', type: 'nominal' },
            },
        })).resolve!;
        const label = {
            datum: { [INTERACTION_KEY]: 'Jan', Month: 'Jan', [INTERACTION_ROLE]: 'text-label' },
            source: 'mark' as const,
            markType: 'text',
            layerRole: 'text-label',
        };
        const janA = { datum: { [INTERACTION_KEY]: 'Jan|A', Month: 'Jan', Segment: 'A' }, source: 'mark' as const };
        const janB = { datum: { [INTERACTION_KEY]: 'Jan|B', Month: 'Jan', Segment: 'B' }, source: 'mark' as const };
        const febA = { datum: { [INTERACTION_KEY]: 'Feb|A', Month: 'Feb', Segment: 'A' }, source: 'mark' as const };

        const target = resolve(
            { gesture: 'click', role: 'text-label', hits: [label] },
            {
                allHits: [janA, janB, febA, label],
                keyField: INTERACTION_KEY,
                categoryField: 'Month',
                seriesField: 'Segment',
            },
        );

        expect(target?.visual).toEqual({ kind: 'mark', role: 'text-label' });
        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual([
            'Jan|A',
            'Jan|B',
            'Jan',
        ]);
    });

    it('resolves a stacked-area series-end label to the whole band', async () => {
        const rows = [1950, 1970, 1990, 2010, 2020].flatMap((Year, yearIndex) =>
            Object.entries({ Asia: 4641, Africa: 1361, Europe: 748, Americas: 1023, Oceania: 45 })
                .map(([Region, finalValue]) => ({
                    Year,
                    Region,
                    Population: Math.round(finalValue * (0.6 + yearIndex * 0.1)),
                })));
        const spec = assembleVegaLite({
            data: { values: rows },
            semantic_types: { Year: 'Year', Region: 'Category', Population: 'Quantity' },
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: 'Year', y: 'Population', color: 'Region' },
                chartProperties: { stackMode: 'stack' },
            },
            theme_spec: {
                id: 'series-end-test',
                label: 'Series end test',
                ink: {
                    surface: { canvas: '#fff', plot: '#fff' },
                    text: { primary: '#111' },
                    series: { single: '#111', categorical: ['#011827', '#2251ff', '#00a9f4', '#00c7b1', '#9ca8b3'] },
                },
                legend: { show: 'always', placement: ['seriesEnd', 'right'] },
            },
        } as any) as any;
        const resolve = spec._interactionSemantics.resolve;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const scene = allSceneItems(view);
        const labelItem = scene.find((item) =>
            item.mark?.marktype === 'text' && item.datum?.Region === 'Africa'
            && item.datum?.[INTERACTION_ROLE] === 'text-label');
        const labelHit = renderHit(labelItem)!;
        const allHits = sceneItems(view).map(renderHit).filter(Boolean);
        const target = resolve({
            gesture: 'click', role: 'text-label', hits: [labelHit],
        }, {
            allHits,
            keyField: INTERACTION_KEY,
            categoryField: 'Year',
            seriesField: 'Region',
        });

        expect(labelHit.datum[INTERACTION_KEY]).toBe('Africa');
        expect(target?.visual).toEqual({ kind: 'path', role: 'text-label' });
        expect(target?.elements).toHaveLength(4);
        expect(target?.elements.every((element: SemanticElement) => element.value.Region === 'Africa')).toBe(true);
    });

    it('formats a Rose sector from its encoded category and value fields', () => {
        const semantics = roseChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Month', type: 'nominal' },
                y: { field: 'Rainfall (mm)', type: 'quantitative' },
            },
        }));
        const element = {
            value: { [INTERACTION_KEY]: 'Jan' },
            records: [{
                Month: 'Jan',
                'Rainfall (mm)': 140,
                'Rainfall (mm)_start': 0,
                'Rainfall (mm)_end': 140,
            }],
        };
        const update = semantics.presentUpdate!(
            annotationUpdate(element, { kind: 'mark', role: 'polar-bar' }),
            { chartType: 'Rose Chart', selected: [], categoryField: 'Month' },
        );

        expect(update.ops[0]).toMatchObject({ value: { text: '140' } });
        expect((update.ops[0] as any).value.candidates).toEqual([
            { connection: 'outer-radial' },
        ]);
    });

    it('formats Bar Table and Bullet annotations from their authored measures', async () => {
        const barTable = barTableDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'GDP ($T)', type: 'quantitative' },
                y: { field: 'Country', type: 'nominal' },
            },
        }));
        const bullet = bulletChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Share', type: 'quantitative' },
                y: { field: 'Country', type: 'nominal' },
                goal: { field: 'Target', type: 'quantitative' },
            },
        }));
        const barTableElement = {
            value: { [INTERACTION_KEY]: 'China' },
            records: [{ Country: 'China', 'GDP ($T)': 17.8, period_end: 0 }],
        };
        const bulletElement = {
            value: { [INTERACTION_KEY]: 'Germany' },
            records: [{ Country: 'Germany', Share: 51.6, Target: 80 }],
        };

        expect(barTable.presentUpdate!(
            annotationUpdate(barTableElement),
            { chartType: 'Bar Table', selected: [], categoryField: 'Country' },
        ).ops[0]).toMatchObject({ value: { text: '17.8' } });
        const bulletUpdate = bullet.presentUpdate!(
            annotationUpdate(bulletElement),
            { chartType: 'Bullet Chart', selected: [], categoryField: 'Country' },
        );
        expect(bulletUpdate.ops[0]).toMatchObject({
            value: {
                text: 'Actual: 51.6\nExpected: 80',
                candidates: [{ connection: 'value-end', valueAxis: 'x' }],
            },
        });

        const bulletSpec = assembleVegaLite({
            data: { values: [{ Country: 'Germany', Share: 51.6, Target: 80 }] },
            semantic_types: { Country: 'Country', Share: 'Quantity', Target: 'Quantity' },
            chart_spec: {
                chartType: 'Bullet Chart',
                encodings: { y: 'Country', x: 'Share', goal: 'Target' },
            },
        } as never) as any;
        const { compiled } = instrument(bulletSpec, [clickAnnotate()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const roles = sceneItems(view)
            .filter((item) => item.datum.Country === 'Germany' && item.datum[INTERACTION_ROLE])
            .map((item) => item.datum[INTERACTION_ROLE]);

        expect(new Set(roles)).toEqual(new Set(['bullet-actual', 'bullet-expected']));
    });

    it('resolves Bullet Chart goal-attainment legend keys to their bars', () => {
        const semantics = bulletChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                y: { field: 'Country', type: 'nominal' },
                x: { field: 'Share', type: 'quantitative' },
                goal: { field: 'Target', type: 'quantitative' },
            },
        }) as any);
        const below = {
            datum: { Country: 'Norway', Share: 98, Target: 100, __status: 'Below target' },
            markType: 'bar',
            source: 'mark' as const,
        };
        const met = {
            datum: { Country: 'Brazil', Share: 90, Target: 80, __status: 'Meets target' },
            markType: 'bar',
            source: 'mark' as const,
        };

        expect(semantics.legendFields).toEqual({ color: '__status' });
        expect(semantics.resolve({
            gesture: 'click',
            role: 'legend-item',
            hits: [{ datum: { value: 'Below target' }, source: 'legend-item' }],
            legend: { field: '__status', domain: { kind: 'value', value: 'Below target' } },
        }, {
            keyField: 'Country',
            allHits: [below, met],
        } as any)?.elements).toHaveLength(1);

        const unmatched = semantics.resolve({
            gesture: 'click',
            role: 'legend-item',
            hits: [{ datum: { value: 'Meets target' }, source: 'legend-item' }],
            legend: { field: '__status', domain: { kind: 'value', value: 'Meets target' } },
        }, {
            keyField: 'Country',
            allHits: [below],
        } as any);
        expect(unmatched).toBeNull();
        expect(legendSemanticTarget({
            channel: 'color', field: '__status', value: 'Meets target',
            domain: { kind: 'value', value: 'Meets target' },
        })).toEqual({
            visual: { kind: 'legend', role: 'legend-item' },
            elements: [{
                value: {
                    channel: 'color',
                    field: '__status',
                    domain: { kind: 'value', value: 'Meets target' },
                },
            }],
        });
        expect(legendSemanticTarget({
            channel: 'color', field: '__status', value: 'Below target',
            domain: { kind: 'value', value: 'Below target' },
        })).toEqual({
            visual: { kind: 'legend', role: 'legend-item' },
            elements: [{
                value: {
                    channel: 'color', field: '__status',
                    domain: { kind: 'value', value: 'Below target' },
                },
            }],
        });
    });

    it('presents Choropleth regions and Density segments with semantic values', () => {
        const choropleth = choroplethDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                id: { field: 'State', type: 'nominal' },
                color: { field: 'Value', type: 'quantitative' },
            },
        }));
        const density = densityPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Score', type: 'quantitative' } },
        }));

        const regionUpdate = choropleth.presentUpdate!(
            annotationUpdate(
                { value: { [INTERACTION_KEY]: '35' }, records: [{ State: 'New Mexico', Value: 35 }] },
                { kind: 'region', role: 'geographic-region' },
            ),
            { chartType: 'Choropleth', selected: [], categoryField: 'State' },
        );
        const densityUpdate = density.presentUpdate!(
            annotationUpdate({
                    value: { [INTERACTION_KEY]: 'segment' },
                    records: [{ value: 72.5, density: 0.33 }, { value: 75, density: 0.32 }],
                }, { kind: 'path', role: 'area' }),
            { chartType: 'Density Plot', selected: [] },
        );

        expect(regionUpdate.ops[0]).toMatchObject({
            value: { text: 'New Mexico: 35', candidates: [{ connection: 'center' }] },
        });
        expect(densityUpdate.ops[0]).toMatchObject({
            value: { text: '72.5: 0.33', candidates: [{ connection: 'segment-midpoint' }] },
        });
    });

    it('presents transformed ECDF, Calendar, and Violin values', () => {
        const ecdf = ecdfPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Score', type: 'quantitative' } },
        }));
        const calendar = vlCalendarHeatmapDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Day', type: 'temporal' },
                color: { field: 'Commits', type: 'quantitative' },
            },
        }));
        const violin = violinPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Species', type: 'nominal' },
                y: { field: 'Length', type: 'quantitative' },
            },
        }));

        const ecdfUpdate = ecdf.presentUpdate!(
            annotationUpdate({ value: { [INTERACTION_KEY]: 'step' }, records: [{ Score: 42 }, { Score: 44 }] }),
            { chartType: 'ECDF Plot', selected: [] },
        );
        const calendarUpdate = calendar.presentUpdate!(
            annotationUpdate({
                    value: {
                        [INTERACTION_KEY]: 'day',
                        Day: Date.UTC(2026, 7, 27),
                        Commits: 12,
                    },
                }),
            { chartType: 'Calendar Heatmap', selected: [] },
        );
        const violinUpdate = violin.presentUpdate!(
            annotationUpdate({
                    value: { [INTERACTION_KEY]: 'curve' },
                    records: [{ Species: 'Setosa', Length: 5.1, density: 0.4 }],
                }),
            { chartType: 'Violin Plot', selected: [] },
        );

        expect(ecdfUpdate.ops[0]).toMatchObject({ value: { text: '42' } });
        const calendarDate = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC' })
            .format(new Date(Date.UTC(2026, 7, 27)));
        expect(calendarUpdate.ops[0]).toMatchObject({ value: { text: `${calendarDate}: 12` } });
        expect(violinUpdate.ops[0]).toMatchObject({ value: { text: 'Setosa: 5.1' } });
    });

    it('uses one local hover rule across color semantics', () => {
        const makeSpec = (colorSemanticType: 'Category' | 'Quantity') => assembleVegaLite({
            data: { values: [
                { Region: 'North', Sales: 10, Color: colorSemanticType === 'Category' ? 'Retail' : 0.2 },
                { Region: 'South', Sales: 14, Color: colorSemanticType === 'Category' ? 'Enterprise' : 0.8 },
            ] },
            semantic_types: { Region: 'Category', Sales: 'Quantity', Color: colorSemanticType },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: { field: 'Region' }, y: { field: 'Sales' }, color: { field: 'Color' } },
            },
        } as any) as any;

        expect(makeSpec('Category')._interactionSemantics.renderHoverStyles).toEqual({
            rect: { opacity: 'contrast' },
        });
        expect(makeSpec('Quantity')._interactionSemantics.renderHoverStyles).toEqual({
            rect: { opacity: 'contrast' },
        });
    });

    it('uses an outline when a bar opacity channel is data-encoded', () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Region: 'North', Sales: 10, Confidence: 0.4 },
                { Region: 'South', Sales: 14, Confidence: 0.8 },
            ] },
            semantic_types: { Region: 'Category', Sales: 'Quantity', Confidence: 'Quantity' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: 'Region', y: 'Sales', opacity: 'Confidence' },
            },
        } as any) as any;

        expect(spec._interactionSemantics.renderHoverStyles).toEqual({
            rect: { stroke: MUTED_HOVER_STROKE, strokeWidth: 1.5 },
        });
    });

    it('makes generated legend marks physical click targets', () => {
        const spec = {
            data: { values: [{ X: 1, Y: 2, Color: 'Blue' }] },
            mark: 'point',
            encoding: {
                x: { field: 'X', type: 'quantitative' },
                y: { field: 'Y', type: 'quantitative' },
                color: { field: 'Color', type: 'nominal' },
            },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['X', 'Y', 'Color'],
                seriesField: 'Color',
                legendFields: { color: 'Color' },
                selectableMarks: ['point'],
            },
        };
        const { compiled } = instrument(spec);
        expect(compiled.legends.length).toBeGreaterThan(0);
        for (const legend of compiled.legends) {
            expect(legend.encode.gradient.interactive).toBe(true);
            expect(legend.encode.gradient.update.cursor).toBeUndefined();
            expect(legend.encode.symbols.interactive).toBe(true);
            expect(legend.encode.symbols.update.cursor).toBeUndefined();
            expect(legend.encode.labels.interactive).toBe(true);
            expect(legend.encode.labels.update.cursor).toBeUndefined();
        }
    });

    it('leaves mark cursors to runtime affordance resolution', () => {
        const spec = {
            data: { values: [{ X: 1, Y: 2 }] },
            mark: 'point',
            encoding: {
                x: { field: 'X', type: 'quantitative' },
                y: { field: 'Y', type: 'quantitative' },
            },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['X', 'Y'],
                selectableMarks: ['point'],
            },
        };
        const clickable = instrument(structuredClone(spec)).compiled;
        const selectable = instrument(structuredClone(spec), [select()]).compiled;
        const symbolMark = (compiled: Record<string, any>) => compiled.marks
            .flatMap((mark: Record<string, any>) => mark.marks ?? [mark])
            .find((mark: Record<string, any>) => mark.type === 'symbol');

        expect(symbolMark(clickable).encode.update.cursor).toBeUndefined();
        expect(symbolMark(selectable).encode.update.cursor).toBeUndefined();
    });

    it('compiles template hover paint into native mark encodings', async () => {
        // A mark with an outline of its own is outlined at that width on hover — recoloured, never
        // wider — so the hover never reaches past the mark's bounds; a bar has none, and takes the paint's.
        for (const [mark, renderMark, width, drawn] of [['rect', 'rect', 1.5, 1.5], ['circle', 'symbol', 2, 1.5]] as const) {
            const spec: Record<string, any> = {
                data: { values: [{ X: 'A', Y: 2 }] },
                mark,
                encoding: {
                    x: { field: 'X', type: 'nominal' },
                    y: { field: 'Y', type: 'quantitative' },
                },
                _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                    fields: ['X', 'Y'],
                    selectableMarks: [mark],
                    renderHoverStyles: { [renderMark]: { stroke: '#59636d', strokeWidth: width } },
                },
            };

            const plan = addVegaLiteInteractions(spec, [clickMark()]);
            const compiled = compile(spec as any).spec as Record<string, any>;
            injectVegaInteractionStore(compiled, plan ?? undefined);
            const view = new View(parse(compiled), { renderer: 'none' });
            await view.runAsync();
            const item = sceneItems(view).find((candidate) => candidate.datum[INTERACTION_KEY]);
            const key = item?.datum[INTERACTION_KEY];
            const idleBounds = item && { x1: item.bounds.x1, x2: item.bounds.x2 };
            view.change(HOVER_STORE, changeset().insert([{ key }]));
            await view.runAsync();
            const hovered = sceneItems(view).find((candidate) => candidate.datum[INTERACTION_KEY] === key);

            expect(hovered?.stroke).toBe('#59636d');
            expect(hovered?.strokeWidth).toBe(drawn);
            if (mark === 'circle') expect({ x1: hovered?.bounds.x1, x2: hovered?.bounds.x2 }).toEqual(idleBounds);
        }
    });

    it('slightly dims the owning area path behind the hovered slice', async () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: { field: 'Year' }, y: { field: 'Value' } },
            },
            semantic_types: { Year: 'Date', Value: 'Number' },
            data: { values: [
                { Year: '2024-01-01', Value: 2 },
                { Year: '2024-02-01', Value: 4 },
            ] },
        }) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const area = sceneItems(view).find((candidate) => candidate.mark?.marktype === 'area');
        const key = area?.datum[INTERACTION_KEY];

        view.change(HOVER_STORE, changeset().insert([{ key: `${key}${PATH_KEY_SUFFIX}` }]));
        await view.runAsync();
        const hovered = sceneItems(view).find((candidate) => candidate.mark?.marktype === 'area');

        expect(hovered?.opacity).toBe(0.9);
        expect(hovered?.stroke).toBeUndefined();

        view.change(INTERACTION_STORE, changeset().insert([{ key }]));
        await view.runAsync();
        const hoveredWhileSelected = sceneItems(view).find((candidate) => candidate.mark?.marktype === 'area');

        expect(hoveredWhileSelected?.opacity).toBe(0.25);
    });

    it('uses one area segment for its highlight, endpoint text, and annotation boundary', async () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Area Chart',
                encodings: { x: { field: 'Year' }, y: { field: 'Users' } },
            },
            semantic_types: { Year: 'Date', Users: 'Number' },
            data: { values: [
                { Year: '2018-01-01', Users: 51 },
                { Year: '2020-01-01', Users: 60 },
                { Year: '2022-01-01', Users: 67 },
            ] },
        }) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const areaSegments = sceneItems(view).filter((candidate) => candidate.mark?.marktype === 'area');
        const finalSegment = areaSegments.find((candidate) =>
            candidate.interactionGeometry.endDatum?.Users === 67);
        const hit = renderHit(finalSegment)!;
        const semantics = areaChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Year', type: 'temporal' },
                y: { field: 'Users', type: 'quantitative' },
            },
        }));
        const target = semantics.resolve(
            { gesture: 'click', role: 'mark', hits: [hit] },
            { allHits: [hit], keyField: INTERACTION_KEY },
        )!;

        expect(areaSegments).toHaveLength(2);
        expect(finalSegment.interactionGeometry.annotationPoints).toEqual(
            finalSegment.interactionGeometry.points.slice(0, 2),
        );
        expect(annotationBounds(finalSegment).y2).toBeLessThan(finalSegment.bounds.y2);
        expect(target.elements[0].records?.map((record) => record.Users)).toEqual([60, 67]);
        expect(semantics.presentUpdate!(
            annotationUpdate(target.elements[0]),
            { chartType: 'Area Chart', selected: [] },
        ).ops[0]).toMatchObject({
            value: {
                text: '60 → 67',
                candidates: [{ connection: 'segment-midpoint' }],
            },
        });
    });

    it('adds a light hover fill only to shape-only scatter points', () => {
        const hoverStyle = (resolvedEncodings: Record<string, any>) =>
            scatterPlotDef.semanticInteractions!(semanticContext({ resolvedEncodings })).renderHoverStyles?.symbol;

        expect(hoverStyle({ shape: { field: 'Shape', type: 'nominal' } })).toMatchObject({
            fill: MUTED_HOVER_FILL,
        });
        expect(hoverStyle({
            shape: { field: 'Shape', type: 'nominal' },
            color: { field: 'Color', type: 'nominal' },
        })).not.toHaveProperty('fill');
    });

    it('declares scatter detail encodings as semantic selector fields', () => {
        const semantics = scatterPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'GDP', type: 'quantitative' },
                y: { field: 'Life', type: 'quantitative' },
                detail: { field: 'Country', type: 'nominal' },
            },
        }));

        expect(semantics.fields).toContain('Country');
    });

    it('applies one lollipop hover key to both stem and point layers', async () => {
        const spec: Record<string, any> = {
            data: { values: [{ Category: 'A', Value: 2 }] },
            layer: [
                { mark: { type: 'rule', strokeWidth: 1.5 }, encoding: {} },
                { mark: { type: 'circle', size: 80 }, encoding: {} },
            ],
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
            },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category', 'Value'],
                selectableMarks: ['rule', 'circle'],
                renderHoverStyles: {
                    rule: { stroke: '#59636d' },
                    symbol: { stroke: '#59636d', strokeWidth: 2 },
                },
            },
        };

        const plan = addVegaLiteInteractions(spec, [clickMark()]);

        expect(spec.layer[0].encoding.detail.field).toBe(INTERACTION_KEY);
        expect(spec.layer[1].encoding.detail.field).toBe(INTERACTION_KEY);

        const compiled = compile(spec as any).spec as Record<string, any>;
        injectVegaInteractionStore(compiled, plan ?? undefined);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const key = sceneItems(view).find((item) => item.mark.marktype === 'symbol')?.datum[INTERACTION_KEY];
        view.change(HOVER_STORE, changeset().insert([{ key }]));
        await view.runAsync();
        const unit = sceneItems(view).filter((item) => item.datum[INTERACTION_KEY] === key);

        expect(unit.find((item) => item.mark.marktype === 'rule')?.stroke).toBe('#59636d');
        expect(unit.find((item) => item.mark.marktype === 'symbol')?.stroke).toBe('#59636d');
    });

    it('preserves base strokes for line and composite charts before hover', async () => {
        const cases: Record<string, any>[] = [
            {
                data: { values: [{ X: 1, Y: 2, Group: 'A' }] },
                mark: 'point',
                encoding: {
                    x: { field: 'X', type: 'quantitative' },
                    y: { field: 'Y', type: 'quantitative' },
                    color: { field: 'Group', type: 'nominal' },
                },
                _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                    fields: ['X', 'Y', 'Group'], selectableMarks: ['point'],
                    renderHoverStyles: { symbol: { stroke: '#59636d', strokeWidth: 2 } },
                },
            },
            {
                data: { values: [{ X: 0, Y: 1 }, { X: 1, Y: 2 }] },
                mark: { type: 'line', strokeWidth: 2 },
                encoding: { x: { field: 'X', type: 'quantitative' }, y: { field: 'Y', type: 'quantitative' } },
                _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                    fields: ['X', 'Y'], selectableMarks: ['line'],
                    renderHoverStyles: { line: { strokeWidth: 3 } },
                },
            },
            {
                data: { values: [{ X: 'A', Low: 1, High: 4, Open: 2, Close: 3 }] },
                encoding: { x: { field: 'X', type: 'nominal' } },
                layer: [
                    { mark: 'rule', encoding: { y: { field: 'Low', type: 'quantitative' }, y2: { field: 'High' } } },
                    { mark: 'bar', encoding: { y: { field: 'Open', type: 'quantitative' }, y2: { field: 'Close' } } },
                ],
                _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                    fields: ['X'], selectableMarks: ['rule', 'bar'],
                    renderHoverStyles: { rule: { strokeWidth: 2.5 }, rect: { stroke: '#59636d', strokeWidth: 1.5 } },
                },
            },
            {
                data: { values: [
                    { Group: 'A', Value: 1 }, { Group: 'A', Value: 2 }, { Group: 'A', Value: 3 },
                ] },
                mark: 'boxplot',
                encoding: {
                    x: { field: 'Group', type: 'nominal' },
                    y: { field: 'Value', type: 'quantitative' },
                },
                _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                    fields: ['Group'], selectableMarks: ['boxplot'],
                    renderHoverStyles: {
                        rect: { opacity: 'contrast', stroke: '#59636d', strokeWidth: 2 },
                        rule: { opacity: 'contrast', stroke: '#59636d', strokeWidth: 2 },
                        symbol: { opacity: 'contrast', stroke: '#59636d', strokeWidth: 2 },
                    },
                },
            },
        ];

        for (const spec of cases) {
            const plan = addVegaLiteInteractions(spec, [clickMark()]);
            const compiled = compile(spec as any).spec as Record<string, any>;
            injectVegaInteractionStore(compiled, plan ?? undefined);
            const view = new View(parse(compiled), { renderer: 'none' });
            await view.runAsync();
            const strokes = sceneItems(view).filter((item) =>
                item.datum[INTERACTION_KEY]
                && (item.mark.marktype === 'line' || item.mark.marktype === 'rule' || item.mark.marktype === 'symbol'));

            expect(strokes.length).toBeGreaterThan(0);
            expect(strokes.every((item) => item.stroke !== 'transparent' && item.strokeWidth > 0)).toBe(true);
        }
    });

    it('compiles Boxplot color contrast and outlines for every composite submark', () => {
        const spec: Record<string, any> = {
            data: { values: [
                { Group: 'A', Value: 1 }, { Group: 'A', Value: 2 },
                { Group: 'A', Value: 3 }, { Group: 'A', Value: 20 },
            ] },
            mark: 'boxplot',
            encoding: {
                x: { field: 'Group', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
            },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Group'], selectableMarks: ['boxplot'],
                renderHoverStyles: {
                    rect: { opacity: 'contrast', stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
                    rule: { opacity: 'contrast', stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
                    symbol: { opacity: 'contrast', stroke: MUTED_HOVER_STROKE, strokeWidth: 2 },
                },
            },
        };
        const plan = addVegaLiteInteractions(spec, [clickMark()]);
        const compiled = compile(spec as any).spec as Record<string, any>;
        injectVegaInteractionStore(compiled, plan ?? undefined);
        const marks: Record<string, any>[] = [];
        const collect = (items: Record<string, any>[] = []) => {
            for (const item of items) {
                marks.push(item);
                collect(item.marks);
            }
        };
        collect(compiled.marks);

        for (const markType of ['rect', 'rule', 'symbol']) {
            const styled = marks.filter((mark) => mark.type === markType
                && JSON.stringify(mark.encode).includes(INTERACTION_KEY));
            expect(styled.length).toBeGreaterThan(0);
            for (const mark of styled) {
                expect(JSON.stringify(mark.encode.update.opacity)).toContain(HOVER_STORE);
                expect(JSON.stringify(mark.encode.update.strokeWidth)).toContain(HOVER_STORE);
                // An outlier is a hollow point: its outline keeps its colour and the hover fills it.
                if (markType === 'symbol') {
                    expect(JSON.stringify(mark.encode.update.stroke)).not.toContain(MUTED_HOVER_STROKE);
                    expect(JSON.stringify(mark.encode.update.fill)).toContain(HOVER_STORE);
                } else {
                    expect(JSON.stringify(mark.encode.update.stroke)).toContain(MUTED_HOVER_STROKE);
                }
            }
        }
    });

    it('leaves native line paint unchanged for segment-local hover', () => {
        const spec = assembleVegaLite({
            chart_spec: {
                chartType: 'Line Chart',
                encodings: { x: { field: 'Year' }, y: { field: 'Value' } },
            },
            semantic_types: { Year: 'Date', Value: 'Number' },
            data: { values: [
                { Year: '2024-01-01', Value: 2 },
                { Year: '2024-02-01', Value: 4 },
            ] },
        }) as any;
        const { compiled } = instrument(spec);
        const line = compiled.marks
            .flatMap((mark: Record<string, any>) => mark.marks ?? [mark])
            .find((mark: Record<string, any>) => mark.type === 'line');

        expect(JSON.stringify(line.encode.update.strokeWidth ?? {})).not.toContain(HOVER_STORE);
    });

    it('tests rectangle selection against an arc sector rather than its broad bounds', () => {
        const quarter = {
            mark: { marktype: 'arc' },
            x: 100,
            y: 100,
            innerRadius: 0,
            outerRadius: 80,
            endAngle: 0,
            startAngle: Math.PI / 2,
        };
        const donutQuarter = { ...quarter, innerRadius: 40 };
        const clockwiseQuarter = { ...quarter, startAngle: 0, endAngle: Math.PI / 2 };
        const roseWedge = { ...quarter, startAngle: 0, endAngle: Math.PI / 6 };

        expect(arcIntersectsRect(quarter, { x1: 130, y1: 40, x2: 160, y2: 70 })).toBe(true);
        expect(arcIntersectsRect(clockwiseQuarter, { x1: 130, y1: 40, x2: 160, y2: 70 })).toBe(true);
        expect(arcIntersectsRect(clockwiseQuarter, { x1: 40, y1: 130, x2: 70, y2: 160 })).toBe(false);
        expect(arcIntersectsRect(roseWedge, { x1: 110, y1: 20, x2: 140, y2: 50 })).toBe(true);
        expect(arcIntersectsRect(roseWedge, { x1: 40, y1: 130, x2: 70, y2: 160 })).toBe(false);
        expect(arcIntersectsRect(quarter, { x1: 40, y1: 130, x2: 70, y2: 160 })).toBe(false);
        expect(arcIntersectsRect(donutQuarter, { x1: 95, y1: 95, x2: 105, y2: 105 })).toBe(false);
        expect(arcIntersectsRect(quarter, { x1: 15, y1: 15, x2: 185, y2: 185 }, true)).toBe(true);
        expect(arcIntersectsRect(quarter, { x1: 90, y1: 90, x2: 180, y2: 180 }, true)).toBe(false);
    });

    it('assists to the nearest donut slice geometry, not the largest arc bounds', () => {
        const center = { x: 100, y: 100 };
        const large = {
            mark: { marktype: 'arc' }, ...center,
            innerRadius: 35, outerRadius: 80,
            startAngle: 0, endAngle: 3 * Math.PI / 2,
            bounds: { x1: 20, y1: 20, x2: 180, y2: 180 },
        };
        const small = {
            mark: { marktype: 'arc' }, ...center,
            innerRadius: 35, outerRadius: 80,
            startAngle: 3 * Math.PI / 2, endAngle: 17 * Math.PI / 10,
            bounds: { x1: 20, y1: 75, x2: 36, y2: 125 },
        };
        const angle = 8 * Math.PI / 5;
        const point = {
            x: center.x + 60 * Math.sin(angle),
            y: center.y - 60 * Math.cos(angle),
        };

        expect(nearestItemByBounds([large, small], point, 10)).toBe(small);
    });

    it('tests angular selection across the zero-angle seam and within one polar center', () => {
        const arc = {
            mark: { marktype: 'arc' }, x: 100, y: 100,
            innerRadius: 20, outerRadius: 80,
            startAngle: 11 * Math.PI / 6, endAngle: 13 * Math.PI / 6,
        };
        const sector = {
            center: { x: 100, y: 100 }, innerRadius: 0, outerRadius: 90,
            startAngle: 7 * Math.PI / 4, endAngle: 9 * Math.PI / 4,
        };

        expect(arcIntersectsAngularSector(arc, sector)).toBe(true);
        expect(arcIntersectsAngularSector(arc, sector, true)).toBe(true);
        expect(arcIntersectsAngularSector(arc, { ...sector, endAngle: 2 * Math.PI }, true)).toBe(false);
        expect(arcIntersectsAngularSector(arc, { ...sector, center: { x: 300, y: 100 } })).toBe(false);
        expect(arcIntersectsAngularSector(arc, { ...sector, innerRadius: 85 })).toBe(false);
    });

    it('tests Radar line content against angular sectors', () => {
        const sector = {
            center: { x: 100, y: 100 }, innerRadius: 0, outerRadius: 90,
            startAngle: -0.2, endAngle: 0.2,
        };
        const contained = [{ x: 95, y: 40 }, { x: 105, y: 40 }];
        const crossing = [{ x: 70, y: 40 }, { x: 130, y: 40 }];
        const outside = [{ x: 140, y: 90 }, { x: 150, y: 110 }];

        expect(pathIntersectsAngularSector(contained, sector)).toBe(true);
        expect(pathIntersectsAngularSector(contained, sector, true)).toBe(true);
        expect(pathIntersectsAngularSector(crossing, sector)).toBe(true);
        expect(pathIntersectsAngularSector(crossing, sector, true)).toBe(false);
        expect(pathIntersectsAngularSector(outside, sector)).toBe(false);
    });

    it('derives the Radar brush radius from grid spokes instead of legends', () => {
        const spokeMark = { marktype: 'rule' };
        const legendMark = { marktype: 'rule', name: 'legend-symbol' };
        const view = {
            scenegraph: () => ({
                root: {
                    items: [{
                        mark: { marktype: 'group' }, x: 20, y: 30,
                        items: [
                            { mark: spokeMark, datum: { __type: 'spoke' }, x: 100, y: 100, x2: 100, y2: 40 },
                            { mark: spokeMark, datum: { __type: 'spoke' }, x: 100, y: 100, x2: 160, y2: 100 },
                            { mark: legendMark, x: 220, y: 20, x2: 320, y2: 20 },
                        ],
                    }],
                },
            }),
        };

        expect(polarFrameFromRadarGrid(view)).toEqual({
            center: { x: 120, y: 130 }, innerRadius: 0, outerRadius: 60,
        });
    });

    it('draws annular angular-brush geometry and admits it only on polar ChartDefs', () => {
        expect(angularSectorPath({
            center: { x: 100, y: 100 }, innerRadius: 30, outerRadius: 80,
            startAngle: 0, endAngle: Math.PI / 2,
        })).toContain('A 80 80 0 0 1');
        const fullDisk = angularSectorPath({
            center: { x: 100, y: 100 }, innerRadius: 0, outerRadius: 80,
            startAngle: 0, endAngle: 2 * Math.PI,
        });
        const fullDonut = angularSectorPath({
            center: { x: 100, y: 100 }, innerRadius: 30, outerRadius: 80,
            startAngle: 0, endAngle: -2 * Math.PI,
        });
        expect(fullDisk.match(/ A /g)).toHaveLength(2);
        expect(fullDonut.match(/ A /g)).toHaveLength(4);
        expect(fullDisk).not.toContain('0.000001');

        const cartesian = {
            mark: 'bar',
            data: { values: [{ category: 'A', value: 1 }] },
            encoding: { x: { field: 'category', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
            _interactionSemantics: {
                ...barChartDef.semanticInteractions!(semanticContext({
                    resolvedEncodings: { x: { field: 'category', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
                })),
                capabilities: ['elements', 'cartesian-region'],
            },
        };
        expect(() => addVegaLiteInteractions(cartesian, [brushAngle()]))
            .toThrow('requires a polar chart with an angular region');

        const polar = {
            mark: 'arc',
            data: { values: [{ category: 'A', value: 1 }] },
            encoding: { theta: { field: 'value', type: 'quantitative' }, color: { field: 'category', type: 'nominal' } },
            _interactionSemantics: {
                ...roseChartDef.semanticInteractions!(semanticContext({
                    resolvedEncodings: { x: { field: 'category', type: 'nominal' }, y: { field: 'value', type: 'quantitative' } },
                })),
                capabilities: ['elements', 'cartesian-region', 'angular-region'],
            },
        };
        const polarPlan = addVegaLiteInteractions(polar, [brushX()]);
        expect(polarPlan?.angularXBrush).toBe(true);

        const radar = {
            mark: 'point',
            data: { values: [{ metric: 'Speed', value: 1, series: 'A' }] },
            encoding: {
                x: { field: 'metric', type: 'nominal' },
                y: { field: 'value', type: 'quantitative' },
                color: { field: 'series', type: 'nominal' },
            },
            _interactionSemantics: {
                ...radarChartDef.semanticInteractions!(semanticContext({
                    resolvedEncodings: {
                        x: { field: 'metric', type: 'nominal' },
                        y: { field: 'value', type: 'quantitative' },
                        color: { field: 'series', type: 'nominal' },
                    },
                })),
                capabilities: ['elements', 'cartesian-region', 'angular-region'],
            },
        };
        expect(addVegaLiteInteractions(radar, [brushAngle()])?.angularXBrush).toBe(true);
    });

    it('does not select adjacent cells that only touch the selection boundary', () => {
        const selection = { x1: 10, y1: 10, x2: 30, y2: 30 };

        expect(boundsIntersectRect({ x1: 10, y1: 10, x2: 30, y2: 30 }, selection)).toBe(true);
        expect(boundsIntersectRect({ x1: 30, y1: 10, x2: 50, y2: 30 }, selection)).toBe(false);
        expect(boundsIntersectRect({ x1: 10, y1: 30, x2: 30, y2: 50 }, selection)).toBe(false);
        expect(boundsIntersectRect({ x1: 29.75, y1: 10, x2: 50, y2: 30 }, selection)).toBe(false);
        expect(boundsIntersectRect({ x1: 29, y1: 10, x2: 50, y2: 30 }, selection)).toBe(true);
    });

    it('reports the plot origin in renderer units when the SVG is CSS-scaled', () => {
        // Vega renders a 370x305 chart that CSS shrinks to 326px wide.
        const cssScale = 326 / 370;
        const matrix = { a: cssScale, e: 39 * cssScale, f: 10 * cssScale };

        expect(rendererPlotOrigin(matrix, { x: 0, y: 0 })).toEqual({ x: 39, y: 10 });
        expect(rendererPlotOrigin({ a: 1, e: 39, f: 10 }, { x: 0, y: 0 }))
            .toEqual({ x: 39, y: 10 });
        expect(rendererPlotOrigin(undefined, { x: 5, y: 6 })).toEqual({ x: 5, y: 6 });

        const space = {
            rect: { left: 0, top: 0, width: 370 * cssScale, height: 305 * cssScale } as DOMRect,
            logicalWidth: 370,
            logicalHeight: 305,
            ...(({ x, y }) => ({ originX: x, originY: y }))(rendererPlotOrigin(matrix, { x: 0, y: 0 })),
            plotWidth: 320,
            plotHeight: 260,
        };

        // A plot-space point must land where the scaled mark actually renders.
        expect(plotToClientPoint({ x: 0, y: 0 }, space).x).toBeCloseTo(39 * cssScale, 6);
        const roundTrip = clientToPlotPoint({ x: 39 * cssScale, y: 10 * cssScale }, space);
        expect(roundTrip.x).toBeCloseTo(0, 6);
        expect(roundTrip.y).toBeCloseTo(0, 6);
    });

    it('reports the correct plot origin under nonuniform SVG scaling', () => {
        const matrix = { a: 0.8, d: 0.5, e: 32, f: 15 };

        expect(rendererPlotOrigin(matrix, { x: 0, y: 0 })).toEqual({ x: 40, y: 30 });

        const space = {
            rect: { left: 10, top: 20, width: 320, height: 150 } as DOMRect,
            logicalWidth: 400,
            logicalHeight: 300,
            originX: 40,
            originY: 30,
            plotWidth: 320,
            plotHeight: 240,
        };
        const plotOrigin = plotToClientPoint({ x: 0, y: 0 }, space);
        expect(plotOrigin).toEqual({ x: 42, y: 35 });
        expect(clientToPlotPoint(plotOrigin, space)).toEqual({ x: 0, y: 0 });
    });

    it('round-trips coordinates through SVG scaling and Vega plot padding', () => {
        const space = {
            rect: { left: 100, top: 50, width: 250, height: 150 } as DOMRect,
            logicalWidth: 500,
            logicalHeight: 300,
            originX: 60,
            originY: 30,
            plotWidth: 400,
            plotHeight: 240,
        };

        const plot = clientToPlotPoint({ x: 180, y: 100 }, space);
        expect(plot).toEqual({ x: 100, y: 70 });
        expect(plotToClientPoint(plot, space)).toEqual({ x: 180, y: 100 });
        expect(clientToPlotPoint({ x: 0, y: 0 }, space)).toEqual({ x: 0, y: 0 });
        expect(clientToPlotPoint({ x: 350, y: 100 }, space)).toEqual({ x: 400, y: 70 });
        expect(clientToRendererPoint({ x: 350, y: 100 }, space)).toEqual({ x: 500, y: 100 });
        expect(clientToLayoutPoint(
            { x: 180, y: 100 },
            { left: 20, top: 20, width: 320, height: 160 },
            { width: 400, height: 200 },
        )).toEqual({ x: 200, y: 100 });
        expect(clientRectToLayoutRect(
            { left: 60, top: 40, right: 260, bottom: 140 },
            { left: 20, top: 20, width: 320, height: 160 },
            { width: 400, height: 200 },
        )).toEqual({ left: 50, top: 25, width: 250, height: 125 });
    });

    it('picks canvas items in renderer pixels when the canvas is CSS-scaled', () => {
        const picks: number[][] = [];
        const canvas = {
            getBoundingClientRect: () => ({ left: 100, top: 50, width: 200, height: 100 }),
            offsetWidth: 400,
            offsetHeight: 200,
            clientLeft: 0,
            clientTop: 0,
        };
        const handler: any = {
            _origin: [10, 5],
            _scene: {},
            canvas: () => canvas,
            context: () => ({}),
            pick: (_scene: unknown, x: number, y: number, gx: number, gy: number) => picks.push([x, y, gx, gy]),
        };
        scaleAwareCanvasPicking(handler);
        handler.pickEvent({ clientX: 200, clientY: 100 });
        expect(picks).toEqual([[200, 100, 190, 95]]);

        const svgHandler: any = { svg: () => ({}), pickEvent: () => 'unchanged' };
        scaleAwareCanvasPicking(svgHandler);
        expect(svgHandler.pickEvent()).toBe('unchanged');
    });

    it('places the plot where the renderer draws it, padding included', () => {
        const view = { origin: () => [49, 48], padding: () => ({ top: 14, left: 14, right: 14, bottom: 14 }) };
        expect(vegaRendererOrigin(view)).toEqual({ x: 63, y: 62 });
    });

    it('measures the chart renderer, not an overlay layer appended before it', () => {
        const canvas = {};
        const container: any = {
            querySelector: (selector: string) => selector === 'canvas.marks, svg.marks' ? canvas : { overlay: true },
        };
        expect(rendererElement(container)).toBe(canvas);
    });

    it('translates concat marks by ancestor group offsets', () => {
        const view = {
            scenegraph: () => ({
                root: {
                    items: [{
                        mark: { marktype: 'group' },
                        x: 240,
                        y: 12,
                        items: [{
                            mark: { marktype: 'bar' },
                            datum: { [INTERACTION_KEY]: '20-29|F' },
                            x: 10,
                            y: 20,
                            bounds: { x1: 10, x2: 80, y1: 20, y2: 50 },
                        }],
                    }],
                },
            }),
        };

        expect(sceneItems(view)[0]).toMatchObject({
            x: 250,
            y: 32,
            bounds: { x1: 250, x2: 320, y1: 32, y2: 62 },
        });
    });

    it('keys a basic bar by its category and emits a valid retained store', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Region'], categoryField: 'Region', selectableMarks: ['bar'],
            },
            data: { values: [{ Region: 'West', Sales: 10 }] },
            mark: 'bar',
            encoding: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Sales', type: 'quantitative' },
            },
        };

        const { plan, compiled } = instrument(spec);

        expect(plan).toMatchObject({ fields: ['Region'], categoryField: 'Region' });
        expect(spec.transform).toContainEqual(expect.objectContaining({ as: INTERACTION_KEY }));
        expect(spec.encoding.opacity.condition.test).toContain(INTERACTION_STORE);
        expect(compiled.data).toContainEqual({ name: INTERACTION_STORE, values: [] });
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('uses category plus series for grouped-bar element identity', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Region', 'Segment'],
                categoryField: 'Region',
                seriesField: 'Segment',
                selectableMarks: ['bar'],
            },
            mark: 'bar',
            encoding: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Sales', type: 'quantitative' },
                color: { field: 'Segment', type: 'nominal' },
                xOffset: { field: 'Segment', type: 'nominal' },
            },
        };

        const { plan } = instrument(spec, [clickMark(), select()]);

        expect(plan).toMatchObject({
            fields: ['Region', 'Segment'],
            categoryField: 'Region',
            seriesField: 'Segment',
        });
    });

    it('uses both discrete axes for a heatmap cell', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Month', 'Product'], categoryField: 'Month', selectableMarks: ['rect'],
            },
            mark: 'rect',
            encoding: {
                x: { field: 'Month', type: 'ordinal' },
                y: { field: 'Product', type: 'nominal' },
                color: { field: 'Revenue', type: 'quantitative' },
            },
        };

        expect(instrument(spec).plan?.fields).toEqual(['Month', 'Product']);
    });

    it('instruments concatenated pyramid bars with constant opacity', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Age', 'Gender'],
                categoryField: 'Age',
                seriesField: 'Gender',
                selectableMarks: ['bar'],
            },
            data: { values: [{ Age: '20-29', Population: 10, Gender: 'F' }] },
            hconcat: [
                {
                    mark: 'bar',
                    transform: [{ filter: { field: 'Gender', equal: 'F' } }],
                    encoding: {
                        x: { field: 'Population', type: 'quantitative' },
                        y: { field: 'Age', type: 'ordinal' },
                        opacity: { value: 0.9 },
                    },
                },
                {
                    mark: 'bar',
                    transform: [{ filter: { field: 'Gender', equal: 'M' } }],
                    encoding: {
                        x: { field: 'Population', type: 'quantitative' },
                        y: { field: 'Age', type: 'ordinal' },
                        opacity: { value: 0.9 },
                    },
                },
            ],
        };

        const { plan, compiled } = instrument(spec, [select()]);

        expect(plan).toMatchObject({
            fields: ['Age', 'Gender'],
            categoryField: 'Age',
            seriesField: 'Gender',
        });
        expect(spec.hconcat[0].encoding.opacity.condition.value).toBe(0.9);
        expect(spec.hconcat[1].encoding.opacity.condition.value).toBe(0.9);
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('formats bar-family annotations from the primary metric', () => {
        const element = {
            value: { [INTERACTION_KEY]: 'India' },
            records: [{ Country: 'India', Population: 1428.6, Population_end: 1428.6 }],
        };
        const makeUpdate = (definition: typeof barChartDef, resolvedEncodings: Record<string, any>) => {
            const semantics = definition.semanticInteractions!(semanticContext({ resolvedEncodings }));
            return semantics.presentUpdate!(
                annotationUpdate(element, { kind: 'mark', role: 'bar' }),
                { chartType: definition.chart, selected: [] },
            );
        };

        const horizontalEncodings = {
            x: { field: 'Population', type: 'quantitative' },
            y: { field: 'Country', type: 'nominal' },
        };
        for (const definition of [barChartDef, groupedBarChartDef, stackedBarChartDef, pyramidChartDef]) {
            const update = makeUpdate(definition, horizontalEncodings);
            expect(update.ops[0]).toMatchObject({ value: { text: '1,428.6' } });
            expect((update.ops[0] as any).value.candidates[0]).toMatchObject({ valueAxis: 'x' });
        }

        const flipped = makeUpdate(pyramidChartDef, {
            x: { field: 'Country', type: 'nominal' },
            y: { field: 'Population', type: 'quantitative' },
        });

        expect(flipped.ops[0]).toMatchObject({ value: { text: '1,428.6' } });
        expect((flipped.ops[0] as any).value.candidates[0]).toMatchObject({ valueAxis: 'y' });
    });

    it('hovers Pyramid bars without changing their geometry or center gap', async () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Age', 'Gender'], categoryField: 'Age', seriesField: 'Gender',
                selectableMarks: ['bar'],
                renderHoverStyles: { rect: { stroke: MUTED_HOVER_STROKE, strokeWidth: 1.5 } },
            },
            data: { values: [
                { Age: '20-29', Population: 10, Gender: 'F' },
                { Age: '20-29', Population: 12, Gender: 'M' },
            ] },
            spacing: 0,
            hconcat: [
                {
                    mark: 'bar', transform: [{ filter: { field: 'Gender', equal: 'F' } }],
                    encoding: {
                        x: { field: 'Population', type: 'quantitative', scale: { reverse: true } },
                        y: { field: 'Age', type: 'ordinal' }, opacity: { value: 0.9 },
                    },
                },
                {
                    mark: 'bar', transform: [{ filter: { field: 'Gender', equal: 'M' } }],
                    encoding: {
                        x: { field: 'Population', type: 'quantitative' },
                        y: { field: 'Age', type: 'ordinal', axis: null }, opacity: { value: 0.9 },
                    },
                },
            ],
        };
        const { compiled } = instrument(spec, [clickMark()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const target = sceneItems(view).find((item) => item.mark.marktype === 'rect');
        const geometry = {
            x: target.x, x2: target.x2, y: target.y, y2: target.y2,
            width: target.width, height: target.height,
        };
        const opacity = target.opacity;

        view.change(HOVER_STORE, changeset().insert([{ key: target.datum[INTERACTION_KEY] }]));
        await view.runAsync();
        const hovered = sceneItems(view).find((item) => item.datum[INTERACTION_KEY] === target.datum[INTERACTION_KEY]);

        expect(hovered?.opacity).toBe(opacity);
        expect({
            x: hovered?.x, x2: hovered?.x2, y: hovered?.y, y2: hovered?.y2,
            width: hovered?.width, height: hovered?.height,
        }).toEqual(geometry);
        expect(hovered?.stroke).toBe(MUTED_HOVER_STROKE);
        expect(hovered?.strokeWidth).toBe(1.5);
    });

    it.each([
        { authoredOpacity: 1, hoveredOpacity: 0.9 },
        { authoredOpacity: 0.6, hoveredOpacity: 1 },
    ])('contrasts target opacity from $authoredOpacity without changing peers', async ({ authoredOpacity, hoveredOpacity }) => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category'], categoryField: 'Category', selectableMarks: ['bar'],
                renderHoverStyles: { rect: { opacity: 'contrast' } },
            },
            data: { values: [
                { Category: 'Alpha', Value: 10 },
                { Category: 'Beta', Value: 12 },
            ] },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                opacity: { value: authoredOpacity },
            },
        };
        const { compiled } = instrument(spec, [clickMark()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const bars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        const [target, peer] = bars;
        const targetKey = target.datum[INTERACTION_KEY];
        const peerKey = peer.datum[INTERACTION_KEY];

        view.change(HOVER_STORE, changeset().insert([{ key: targetKey }]));
        await view.runAsync();
        let renderedBars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        const hoveredTarget = renderedBars.find((item) => item.datum[INTERACTION_KEY] === targetKey);
        const hoverPeer = renderedBars.find((item) => item.datum[INTERACTION_KEY] === peerKey);
        expect(hoveredTarget?.opacity).toBe(hoveredOpacity);
        expect(hoverPeer?.opacity).toBe(authoredOpacity);

        view.change(INTERACTION_STORE, changeset().insert([{ key: targetKey }]));
        await view.runAsync();
        renderedBars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        expect(renderedBars.find((item) => item.datum[INTERACTION_KEY] === targetKey)?.opacity).toBe(hoveredOpacity);
        expect(renderedBars.find((item) => item.datum[INTERACTION_KEY] === peerKey)?.opacity).toBe(0.25);
    });

    it('preserves a data-encoded opacity channel and uses an outline on hover', async () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category'], categoryField: 'Category', selectableMarks: ['bar'],
                renderHoverStyles: { rect: { stroke: MUTED_HOVER_STROKE, strokeWidth: 1.5 } },
            },
            data: { values: [
                { Category: 'Alpha', Value: 10, Confidence: 0.4 },
                { Category: 'Beta', Value: 12, Confidence: 0.8 },
            ] },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                opacity: { field: 'Confidence', type: 'quantitative', scale: null },
            },
        };
        const { compiled } = instrument(spec, [clickMark()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const bars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        const [target, peer] = bars;

        view.change(HOVER_STORE, changeset().insert([{ key: target.datum[INTERACTION_KEY] }]));
        await view.runAsync();
        let renderedBars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        expect(renderedBars.find((item) => item.datum[INTERACTION_KEY] === target.datum[INTERACTION_KEY])?.opacity).toBe(0.4);
        expect(renderedBars.find((item) => item.datum[INTERACTION_KEY] === target.datum[INTERACTION_KEY])?.stroke).toBe(MUTED_HOVER_STROKE);
        expect(renderedBars.find((item) => item.datum[INTERACTION_KEY] === peer.datum[INTERACTION_KEY])?.opacity).toBe(0.8);

        view.change(INTERACTION_STORE, changeset().insert([{ key: target.datum[INTERACTION_KEY] }]));
        await view.runAsync();
        renderedBars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        expect(renderedBars.find((item) => item.datum[INTERACTION_KEY] === peer.datum[INTERACTION_KEY])?.opacity).toBe(0.25);
    });

    it('resolves a ranged-dot click to its connector and both endpoints', () => {
        const semantics = rangedDotPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Life expectancy', type: 'quantitative' },
                y: { field: 'Country', type: 'nominal' },
                color: { field: 'Sex', type: 'nominal' },
            },
        }));
        const male = {
            datum: { [INTERACTION_KEY]: 'Japan|81.5|Male', Country: 'Japan', Sex: 'Male' },
            source: 'mark' as const,
            markType: 'symbol',
        };
        const female = {
            datum: { [INTERACTION_KEY]: 'Japan|87.6|Female', Country: 'Japan', Sex: 'Female' },
            source: 'mark' as const,
            markType: 'symbol',
        };
        const connector = {
            datum: {
                [INTERACTION_KEY]: `Japan|connector${PATH_KEY_SUFFIX}`,
                Country: 'Japan', Sex: 'Male', 'Life expectancy': 81.5,
            },
            endDatum: { Country: 'Japan', Sex: 'Female', 'Life expectancy': 87.6 },
            source: 'mark' as const,
            markType: 'line',
        };
        const other = {
            datum: { [INTERACTION_KEY]: 'Brazil|76|Female', Country: 'Brazil', Sex: 'Female' },
            source: 'mark' as const,
        };

        const target = semantics.resolve(
            { gesture: 'click', role: 'mark', hits: [male] },
            {
                allHits: [male, female, connector, other],
                keyField: INTERACTION_KEY,
                categoryField: 'Country',
                seriesField: 'Sex',
            },
        );

        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual([
            `Japan|connector${PATH_KEY_SUFFIX}`,
            'Japan|81.5|Male',
            'Japan|87.6|Female',
        ]);
        expect(target?.visual).toEqual({ kind: 'path', role: 'line' });
        expect(target?.elements[0].records).toEqual([
            { Country: 'Japan', Sex: 'Male', 'Life expectancy': 81.5 },
            connector.endDatum,
        ]);
        expect(semantics.presentUpdate!(
            annotationUpdate(target!.elements[0], target!.visual),
            { chartType: 'Ranged Dot Plot', selected: [], categoryField: 'Country', seriesField: 'Sex' },
        ).ops[0]).toMatchObject({
            value: {
                text: 'Male: 81.5, Female: 87.6',
                candidates: [{ connection: 'segment-midpoint' }],
            },
        });
    });

    it('formats a pie slice from its encoded category and value fields', () => {
        const semantics = pieChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                color: { field: 'Browser', type: 'nominal' },
                size: { field: 'Share', type: 'quantitative' },
            },
        }));
        const element = {
            value: { [INTERACTION_KEY]: 'Chrome' },
            records: [{ Browser: 'Chrome', Share: 65, Share_start: 0, Share_end: 65 }],
        };

        const update = semantics.presentUpdate!(
            annotationUpdate(element, { kind: 'mark', role: 'slice' }),
            { chartType: 'Pie Chart', selected: [], seriesField: 'Browser' },
        );

        expect(update.ops[0]).toMatchObject({ value: { text: 'Chrome: 65' } });
        expect((update.ops[0] as any).value.candidates).toEqual([
            { connection: 'radial-midpoint' },
            { connection: 'outer-radial' },
        ]);
    });

    it('keeps ranged-dot hover on the physical endpoint', () => {
        const resolve = rangedDotPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Life expectancy', type: 'quantitative' },
                y: { field: 'Country', type: 'nominal' },
                color: { field: 'Sex', type: 'nominal' },
            },
        })).resolve;
        const male = {
            datum: { [INTERACTION_KEY]: 'Japan|81.5|Male', Country: 'Japan', Sex: 'Male' },
            source: 'mark' as const,
            markType: 'symbol',
        };

        const target = resolve(
            { gesture: 'hover', role: 'mark', hits: [male] },
            { allHits: [male], keyField: INTERACTION_KEY, categoryField: 'Country', seriesField: 'Sex' },
        );

        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual(['Japan|81.5|Male']);
        expect(target?.visual).toEqual({ kind: 'mark', role: 'point' });
    });

    it('highlights only the hovered legend item until it is clicked', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Region: 'West', Segment: 'Consumer', Value: 10 },
                { Region: 'West', Segment: 'Corporate', Value: 12 },
                { Region: 'East', Segment: 'Consumer', Value: 8 },
                { Region: 'East', Segment: 'Corporate', Value: 9 },
            ] },
            semantic_types: { Region: 'Category', Segment: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Stacked Bar Chart',
                encodings: { x: 'Region', y: 'Value', color: 'Segment' },
            },
        } as never) as any;
        const { compiled } = instrument(spec, [clickMark()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        view.change(LEGEND_HOVER_STORE, changeset().insert([{ channel: 'color', value: 'Consumer' }]));
        await view.runAsync();

        const bars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        expect(bars.every((item) => item.opacity === 1)).toBe(true);
        let legendItems = allSceneItems(view).filter((item) =>
            item.mark.role === 'legend-label' || item.mark.role === 'legend-symbol');
        expect(legendItems.filter((item) => item.datum.value === 'Corporate').every((item) => item.opacity === 1)).toBe(true);
        const legendLabels = legendItems.filter((item) => item.mark.role === 'legend-label');
        const consumerLabel = legendLabels.find((item) => item.datum.value === 'Consumer');
        const corporateLabel = legendLabels.find((item) => item.datum.value === 'Corporate');
        expect(consumerLabel?.opacity).toBe(1);
        expect(consumerLabel?.fontWeight).toBe(600);
        expect(corporateLabel?.fontWeight).not.toBe(600);
        const consumerSymbol = legendItems.find((item) =>
            item.mark.role === 'legend-symbol' && item.datum.value === 'Consumer');
        const corporateSymbol = legendItems.find((item) =>
            item.mark.role === 'legend-symbol' && item.datum.value === 'Corporate');
        expect(consumerSymbol?.opacity).toBe(0.72);
        expect(corporateSymbol?.opacity).toBe(1);

        view.change(LEGEND_HOVER_STORE, changeset().remove(() => true));
        view.change(LEGEND_SELECTION_STORE, changeset().insert([{ channel: 'color', value: 'Consumer' }]));
        const consumerKeys = bars
            .filter((item) => item.datum.Segment === 'Consumer')
            .map((item) => ({ key: item.datum[INTERACTION_KEY] }));
        view.change(INTERACTION_STORE, changeset().insert(consumerKeys));
        await view.runAsync();

        const selectedBars = sceneItems(view).filter((item) => item.mark.marktype === 'rect' && item.datum[INTERACTION_KEY]);
        expect(selectedBars.filter((item) => item.datum.Segment === 'Consumer').every((item) => item.opacity === 1)).toBe(true);
        expect(selectedBars.filter((item) => item.datum.Segment === 'Corporate').every((item) => item.opacity === 0.25)).toBe(true);
        legendItems = allSceneItems(view).filter((item) =>
            item.mark.role === 'legend-label' || item.mark.role === 'legend-symbol');
        expect(legendItems.filter((item) => item.datum.value === 'Consumer').every((item) => item.opacity === 1)).toBe(true);
        expect(legendItems.filter((item) => item.datum.value === 'Corporate').every((item) => item.opacity === 0.25)).toBe(true);

        view.change(LEGEND_SELECTION_STORE, changeset().remove(() => true));
        view.change(LEGEND_HIDDEN_STORE, changeset().insert([{ identity: 'color:Consumer', opacity: 0.25 }]));
        await view.runAsync();

        legendItems = allSceneItems(view).filter((item) =>
            item.mark.role === 'legend-label' || item.mark.role === 'legend-symbol');
        expect(legendItems.filter((item) => item.datum.value === 'Consumer').every((item) => item.opacity === 0.25)).toBe(true);
        expect(legendItems.filter((item) => item.datum.value === 'Corporate').every((item) => item.opacity === 1)).toBe(true);
    });

    it('acquires the whitespace between a legend symbol and its label as one entry', () => {
        const owner: any = {
            datum: { scales: { fill: 'color' } },
            mark: { marktype: 'group' },
            x: 100,
            y: 20,
            items: [],
        };
        const symbol = {
            datum: { value: 'Android' },
            mark: { marktype: 'symbol', role: 'legend-symbol', group: owner },
            bounds: { x1: 0, y1: 0, x2: 10, y2: 10 },
        };
        const label = {
            datum: { value: 'Android' },
            mark: { marktype: 'text', role: 'legend-label', group: owner },
            bounds: { x1: 20, y1: 0, x2: 70, y2: 10 },
        };
        owner.items = [symbol, label];
        const chartPoint = {
            datum: { [INTERACTION_KEY]: 'chart-point' },
            mark: { marktype: 'symbol' },
            bounds: { x1: 90, y1: 30, x2: 100, y2: 40 },
        };
        const view = { scenegraph: () => ({ root: { items: [owner] } }) };
        const viewWithChartPoint = {
            scenegraph: () => ({ root: { items: [owner, chartPoint] } }),
        };

        expect(legendEntryItemAtPoint(view, { x: 115, y: 25 })).toBe(symbol);
        expect(legendEntryItemAtPoint(view, { x: 90, y: 25 })).toBeNull();
        expect(nearestInteractiveSceneItem(view, { x: 90, y: 25 }, 12)).toBe(symbol);
        expect(nearestInteractiveSceneItem(
            view, { x: 0, y: 0 }, 12, { x: 90, y: 25 },
        )).toBe(symbol);
        expect(nearestInteractiveSceneItem(
            viewWithChartPoint, { x: 95, y: 35 }, 12, { x: 115, y: 35 }, false,
        )).toBe(symbol);
        expect(nearestInteractiveSceneItem(view, { x: 80, y: 25 }, 12)).toBeUndefined();
    });

    it('calculates keys inside a Bar Table panel with its own named data', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category'], categoryField: 'Category', selectableMarks: ['bar'],
            },
            datasets: { rows: [{ Category: 'Alpha', Value: 10 }] },
            hconcat: [
                {
                    data: { name: 'rows' },
                    mark: 'bar',
                    transform: [{ aggregate: [{ op: 'sum', field: 'Value', as: 'Value' }], groupby: ['Category'] }],
                    encoding: {
                        x: { field: 'Value', type: 'quantitative' },
                        y: { field: 'Category', type: 'nominal' },
                        color: { value: '#41a25f' },
                    },
                },
                {
                    data: { name: 'rows' },
                    mark: 'text',
                    encoding: {
                        y: { field: 'Category', type: 'nominal' },
                        text: { field: 'Value', type: 'quantitative' },
                    },
                },
            ],
        };

        const { plan, compiled } = instrument(spec, [select()]);

        expect(plan).toMatchObject({ fields: ['Category'], categoryField: 'Category' });
        expect(spec.hconcat[0].transform).toContainEqual(expect.objectContaining({ as: INTERACTION_KEY }));
        expect(spec.hconcat[1].transform).toBeUndefined();
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('uses template-owned quantitative fields for point identity', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Horsepower', 'Efficiency'],
                selectableMarks: ['circle'],
                markClick: 'element',
            },
            data: { values: [{ Horsepower: 120, Efficiency: 32 }] },
            mark: { type: 'circle', opacity: 0.7 },
            encoding: {
                x: { field: 'Horsepower', type: 'quantitative' },
                y: { field: 'Efficiency', type: 'quantitative' },
            },
        };

        const { plan, compiled } = instrument(spec, [clickMark(), select()]);

        expect(plan).toMatchObject({ fields: ['Horsepower', 'Efficiency'] });
        expect(spec).not.toHaveProperty('_interactionSemantics');
        expect(spec.encoding.opacity.condition.value).toBe(0.7);
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('coalesces lollipop rule and circle layers under one semantic key', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category', 'Value'],
                categoryField: 'Category',
                selectableMarks: ['rule', 'circle'],
                markClick: 'element',
            },
            data: { values: [{ Category: 'A', Value: 12 }] },
            layer: [
                {
                    mark: 'rule',
                    encoding: {
                        x: { field: 'Category', type: 'nominal' },
                        y: { field: 'Value', type: 'quantitative' },
                        y2: { datum: 0 },
                    },
                },
                {
                    mark: 'circle',
                    encoding: {
                        x: { field: 'Category', type: 'nominal' },
                        y: { field: 'Value', type: 'quantitative' },
                    },
                },
            ],
        };

        const { plan, compiled } = instrument(spec, [select()]);

        expect(plan).toMatchObject({ fields: ['Category', 'Value'], categoryField: 'Category' });
        expect(spec.layer[0].encoding.opacity.condition.test).toContain(INTERACTION_STORE);
        expect(spec.layer[1].encoding.opacity.condition.test).toContain(INTERACTION_STORE);
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('dims independent text labels without instrumenting unrelated annotations', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category', 'Value'],
                categoryField: 'Category',
                selectableMarks: ['bar'],
            },
            data: {
                values: [
                    { Category: 'A', Value: 12 },
                    { Category: 'B', Value: 8 },
                ],
            },
            layer: [
                {
                    mark: 'bar',
                    encoding: {
                        x: { field: 'Category', type: 'nominal' },
                        y: { field: 'Value', type: 'quantitative' },
                    },
                },
                {
                    [INTERACTION_PROVENANCE]: {
                        role: 'text-label',
                        identity: 'inherit',
                        presentation: 'independent',
                    },
                    mark: { type: 'text', dy: -6 },
                    encoding: {
                        x: { field: 'Category', type: 'nominal' },
                        y: { field: 'Value', type: 'quantitative' },
                        text: { field: 'Value', type: 'quantitative' },
                    },
                },
                {
                    mark: { type: 'text', dy: 12 },
                    encoding: {
                        x: { datum: 'A', type: 'nominal' },
                        y: { datum: 0, type: 'quantitative' },
                        text: { value: 'Reference' },
                    },
                },
            ],
        };

        const { plan, compiled } = instrument(spec, [clickMark()]);

        expect(plan).not.toBeNull();
        expect(spec.layer[0].encoding.opacity.condition.test).toContain(INTERACTION_STORE);
        expect(spec.layer[1].encoding.opacity.condition.test).toContain(INTERACTION_STORE);
        expect(spec.layer[0].mark.cursor).toBeUndefined();
        expect(spec.layer[1].mark.cursor).toBeUndefined();
        expect(spec.layer[2].encoding.opacity).toBeUndefined();
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('carries generated on-mark label provenance without double opacity', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { Category: 'A', Value: 12 },
                    { Category: 'B', Value: 8 },
                ],
            },
            semantic_types: { Category: 'Category', Value: 'Quantity' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: 'Category', y: 'Value' },
                chartProperties: { showValueLabels: true },
            },
            theme_spec: 'economist',
        } as never) as Record<string, any>;

        const generatedLabel = spec.layer.find((layer: Record<string, any>) => layer.mark?.type === 'text');
        expect(generatedLabel?.[INTERACTION_PROVENANCE]).toEqual({
            role: 'text-label',
            identity: 'inherit',
            presentation: 'on-mark',
        });

        const { compiled } = instrument(spec, [clickMark()]);

        expect(generatedLabel.encoding.opacity).toBeUndefined();
        expect(generatedLabel.transform).toContainEqual({
            calculate: "'text-label'",
            as: INTERACTION_ROLE,
        });
        expect(JSON.stringify(spec)).not.toContain(INTERACTION_PROVENANCE);
        expect(() => parse(compiled, undefined, { ast: true } as any)).not.toThrow();
    });

    it('resolves tagged label hits while leaving untagged text inert', () => {
        const datum = { [INTERACTION_KEY]: 'A|12' };
        const mark = { marktype: 'text', name: 'value-label' };

        expect(renderHit({ mark, datum })).toBeNull();
        expect(renderHit({
            mark,
            datum: { ...datum, [INTERACTION_ROLE]: 'text-label' },
        })).toMatchObject({
            datum: { [INTERACTION_KEY]: 'A|12', [INTERACTION_ROLE]: 'text-label' },
            source: 'mark',
            markType: 'text',
            layerRole: 'text-label',
        });
    });

    it('acquires a generated series-end label as an exact legend domain', () => {
        const item = {
            mark: { marktype: 'text', name: 'series-end-label' },
            datum: {
                [INTERACTION_KEY]: '2024|China|2',
                [INTERACTION_ROLE]: 'legend-label',
                [INTERACTION_LEGEND_CHANNEL]: 'color',
                [INTERACTION_LEGEND_FIELD]: 'Country',
                Country: 'China',
            },
        };
        const normalized = normalizeVegaElementEvent(
            {}, item, { x: 10, y: 10 }, 'commit',
            { shift: false, ctrl: false, meta: false }, { color: 'Country' },
        );

        expect(normalized.role).toBe('legend-item');
        expect(normalized.legend).toEqual({
            channel: 'color', field: 'Country', value: 'China',
            domain: { kind: 'value', value: 'China' },
        });
        expect(legendSemanticTarget(normalized.legend)?.elements[0]).toEqual({
            value: {
                channel: 'color', field: 'Country',
                domain: { kind: 'value', value: 'China' },
            },
        });
    });

    it('compiles Bump series-end labels as semantic legend labels', () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Games: 2012, Country: 'United States', Rank: 1 },
                { Games: 2024, Country: 'United States', Rank: 1 },
                { Games: 2012, Country: 'China', Rank: 2 },
                { Games: 2024, Country: 'China', Rank: 2 },
            ] },
            semantic_types: { Games: 'Year', Country: 'Country', Rank: 'Rank' },
            chart_spec: {
                chartType: 'Bump Chart',
                encodings: { x: 'Games', y: 'Rank', color: 'Country' },
            },
            theme_spec: 'nyt',
        } as never) as Record<string, any>;
        const label = spec.layer.find((layer: Record<string, any>) =>
            layer[INTERACTION_PROVENANCE]?.role === 'legend-label');

        expect(label?.[INTERACTION_PROVENANCE]).toMatchObject({
            role: 'legend-label',
            legend: { channel: 'color', field: 'Country' },
        });
        instrument(spec, [clickMark()]);
        expect(label.transform).toEqual(expect.arrayContaining([
            { calculate: "'legend-label'", as: INTERACTION_ROLE },
            { calculate: '"color"', as: INTERACTION_LEGEND_CHANNEL },
            { calculate: '"Country"', as: INTERACTION_LEGEND_FIELD },
        ]));
        expect(label.mark.cursor).toBeUndefined();
    });

    it('preserves the second datum of a clicked line segment', () => {
        const mark = { marktype: 'line', name: 'trend' };
        const start = { [INTERACTION_KEY]: 'A', Month: 'Jan', Sales: 10 };
        const end = { [INTERACTION_KEY]: 'B', Month: 'Feb', Sales: 14 };
        const hit = renderHit({
            mark,
            datum: start,
            interactionGeometry: { endDatum: end },
        })!;
        const resolve = lineChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Month', type: 'nominal' },
                y: { field: 'Sales', type: 'quantitative' },
            },
        })).resolve;

        const target = resolve(
            { gesture: 'click', role: 'mark', hits: [hit] },
            { allHits: [hit], keyField: INTERACTION_KEY, categoryField: 'Month' },
        );

        expect(target?.visual).toEqual({ kind: 'path', role: 'line' });
        expect(target?.elements[0].records).toEqual([
            { Month: 'Jan', Sales: 10 },
            { Month: 'Feb', Sales: 14 },
        ]);
    });

    it('keeps a mark click local without a declared series', () => {
        const resolve = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
            },
        })).resolve;
        const westConsumer = { datum: { [INTERACTION_KEY]: 'West|Consumer', Region: 'West' }, source: 'mark' as const };
        const westCorporate = { datum: { [INTERACTION_KEY]: 'West|Corporate', Region: 'West' }, source: 'mark' as const };
        const eastConsumer = { datum: { [INTERACTION_KEY]: 'East|Consumer', Region: 'East' }, source: 'mark' as const };

        const target = resolve(
            { gesture: 'click', role: 'mark', hits: [westConsumer] },
            {
                allHits: [westConsumer, westCorporate, eastConsumer],
                keyField: INTERACTION_KEY,
                categoryField: 'Region',
            },
        );

        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual(['West|Consumer']);
    });

    it('keeps a mark click local when a series field is declared', () => {
        const resolve = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Segment', type: 'nominal' },
            },
        })).resolve;
        const westConsumer = { datum: { [INTERACTION_KEY]: 'West|Consumer', Segment: 'Consumer' }, source: 'mark' as const };
        const westCorporate = { datum: { [INTERACTION_KEY]: 'West|Corporate', Segment: 'Corporate' }, source: 'mark' as const };
        const eastConsumer = { datum: { [INTERACTION_KEY]: 'East|Consumer', Segment: 'Consumer' }, source: 'mark' as const };

        const target = resolve(
            { gesture: 'click', role: 'mark', hits: [westConsumer] },
            {
                allHits: [westConsumer, westCorporate, eastConsumer],
                keyField: INTERACTION_KEY,
                seriesField: 'Segment',
            },
        );

        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual(['West|Consumer']);
    });

    it.each(['click', 'hover'] as const)('lets the template resolver expand a legend %s to its series cohort', (gesture) => {
        const resolve = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Segment', type: 'nominal' },
            },
        })).resolve;
        const westConsumer = { datum: { [INTERACTION_KEY]: 'West|Consumer', Segment: 'Consumer' }, source: 'mark' as const };
        const westCorporate = { datum: { [INTERACTION_KEY]: 'West|Corporate', Segment: 'Corporate' }, source: 'mark' as const };
        const eastConsumer = { datum: { [INTERACTION_KEY]: 'East|Consumer', Segment: 'Consumer' }, source: 'mark' as const };

        const target = resolve(
            { gesture, role: 'legend-item', hits: [], legend: { domain: { kind: 'value', value: 'Consumer' } } },
            {
                allHits: [westConsumer, westCorporate, eastConsumer],
                keyField: INTERACTION_KEY,
                seriesField: 'Segment',
            },
        );

        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual([
            'West|Consumer',
            'East|Consumer',
        ]);
    });

    it('retains domain-only legend identity for toggle processing', () => {
        const interaction = createLegendToggleInteraction();
        const target = legendSemanticTarget({
            channel: 'color', field: 'Segment', value: 'Consumer',
            domain: { kind: 'value', value: 'Consumer' },
        });
        const update = interaction.handle!({
            action: 'click-primary', phase: 'commit', target,
        } as any, { available: [], selected: [] } as any);

        expect(update?.ops[0]).toMatchObject({
            op: 'set-style',
            targets: [{
                visual: { kind: 'legend', role: 'legend-item' },
                elements: target?.elements,
            }],
            value: { visible: false },
        });

        const restored = interaction.handle!({
            action: 'click-primary', phase: 'commit',
            target: {
                ...target!,
                elements: target!.elements.map((element) => ({
                    ...element,
                    records: [{ Segment: 'Consumer' }],
                })),
            },
        } as any, { available: [], selected: [] } as any);
        expect(restored?.ops[0]).toMatchObject({
            op: 'set-style',
            targets: [],
            value: { visible: false },
        });
    });

    it('resolves an unmatched legend domain to an explicit empty presentation', () => {
        const legend = {
            channel: 'color', field: '__status',
            domain: { kind: 'value' as const, value: 'Meets target' },
        };
        const target = resolveLegendPresentationTarget(
            legend,
            () => null,
            { allHits: [], keyField: INTERACTION_KEY },
        );

        expect(target).toMatchObject({
            visual: { kind: 'legend', role: 'legend-item' },
            elements: [{ value: legend }],
        });
        expect(target.elements[0].records).toBeUndefined();
        expect(semanticElementRenderKeys(target.elements[0])).toHaveLength(1);
    });

    it('retains concrete keys for legend domains already hidden from the scene', () => {
        const resolve = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Segment', type: 'nominal' },
            },
        })).resolve;
        const consumer = {
            datum: { [INTERACTION_KEY]: 'West|Consumer', Segment: 'Consumer' },
            source: 'mark' as const,
        };
        const corporate = {
            datum: { [INTERACTION_KEY]: 'West|Corporate', Segment: 'Corporate' },
            source: 'mark' as const,
        };
        const legend = {
            channel: 'color', field: 'Segment',
            domain: { kind: 'value' as const, value: 'Consumer' },
        };
        const retained = new Map<string, SemanticTarget>();

        resolveRetainedLegendPresentationTarget(
            legend, resolve,
            { allHits: [consumer, corporate], keyField: INTERACTION_KEY, seriesField: 'Segment' },
            retained,
        );
        const afterConsumerIsHidden = resolveRetainedLegendPresentationTarget(
            legend, resolve,
            { allHits: [corporate], keyField: INTERACTION_KEY, seriesField: 'Segment' },
            retained,
        );

        expect(afterConsumerIsHidden.elements.flatMap(semanticElementRenderKeys)).toEqual(['West|Consumer']);
    });

    it('resolves every domain in a combined hidden legend target', () => {
        const resolve = barChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Region', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Segment', type: 'nominal' },
            },
        })).resolve;
        const hits = ['Consumer', 'Corporate'].map((Segment) => ({
            datum: { [INTERACTION_KEY]: `West|${Segment}`, Segment },
            source: 'mark' as const,
        }));
        const legends = ['Consumer', 'Corporate'].map((value) => ({
            channel: 'color', field: 'Segment',
            domain: { kind: 'value' as const, value },
        }));

        const target = resolveRetainedLegendPresentationTargets(
            legends, resolve,
            { allHits: hits, keyField: INTERACTION_KEY, seriesField: 'Segment' },
            new Map(),
        );

        expect(target.elements.flatMap(semanticElementRenderKeys)).toEqual([
            'West|Consumer',
            'West|Corporate',
        ]);
    });

    it('removes a Streamgraph ribbon with the keys resolved from its legend domain', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Year: 2000, Region: 'Asia', Population: 10 },
                { Year: 2010, Region: 'Asia', Population: 12 },
                { Year: 2020, Region: 'Asia', Population: 14 },
                { Year: 2000, Region: 'Africa', Population: 4 },
                { Year: 2010, Region: 'Africa', Population: 6 },
                { Year: 2020, Region: 'Africa', Population: 8 },
            ] },
            semantic_types: { Year: 'Year', Region: 'Category', Population: 'Quantity' },
            chart_spec: {
                chartType: 'Streamgraph',
                encodings: { x: 'Year', y: 'Population', color: 'Region' },
            },
        } as never) as any;
        const { plan, compiled } = instrument(spec, [legendToggle()]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const hits = sceneItems(view).map(renderHit).filter((hit): hit is RenderHit => hit !== null);
        const target = plan!.resolve!({
            gesture: 'click', role: 'legend-item', hits: [],
            legend: { channel: 'color', field: 'Region', domain: { kind: 'value', value: 'Asia' } },
        }, {
            allHits: hits,
            keyField: INTERACTION_KEY,
            seriesField: 'Region',
        });
        const keys = target!.elements.flatMap(semanticElementRenderKeys);
        const renderedAreaKeys = hits
            .filter((hit) => hit.markType === 'area' && hit.datum.Region === 'Asia')
            .map((hit) => hit.datum[INTERACTION_KEY]);

        view.change(HIDDEN_STORE, changeset().insert(keys.map((key) => ({ key }))));
        await view.runAsync();

        const remainingRegions = sceneItems(view)
            .filter((item) => item.mark.marktype === 'area')
            .map((item) => item.datum.Region);
        expect(keys.filter((key) => key.endsWith(PATH_KEY_SUFFIX))).toEqual(renderedAreaKeys);
        expect(keys.filter((key) => !key.endsWith(PATH_KEY_SUFFIX))).toHaveLength(3);
        expect(remainingRegions).not.toContain('Asia');
        expect(remainingRegions).toContain('Africa');
    });

    it('resolves color and shape legends by their own fields', () => {
        const resolve = scatterPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'X', type: 'quantitative' },
                y: { field: 'Y', type: 'quantitative' },
                color: { field: 'Color', type: 'nominal' },
                shape: { field: 'Shape', type: 'nominal' },
            },
        })).resolve;
        const hits = [
            { datum: { [INTERACTION_KEY]: 'a', Color: 'Blue', Shape: 'Circle' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'b', Color: 'Orange', Shape: 'Circle' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'c', Color: 'Blue', Shape: 'Square' }, source: 'mark' as const },
        ];
        const context = { allHits: hits, keyField: INTERACTION_KEY, seriesField: 'Color' };

        const color = resolve(
            { gesture: 'click', role: 'legend-item', hits: [], legend: { field: 'Color', domain: { kind: 'value', value: 'Blue' } } },
            context,
        );
        const shape = resolve(
            { gesture: 'click', role: 'legend-item', hits: [], legend: { field: 'Shape', domain: { kind: 'value', value: 'Circle' } } },
            context,
        );

        expect(color?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual(['a', 'c']);
        expect(shape?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual(['a', 'b']);
    });

    it('resolves a size legend independently from color', () => {
        const resolve = scatterPlotDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'X', type: 'quantitative' },
                y: { field: 'Y', type: 'quantitative' },
                color: { field: 'Color', type: 'nominal' },
                size: { field: 'Size', type: 'nominal' },
            },
        })).resolve;
        const hits = [
            { datum: { [INTERACTION_KEY]: 'a', Color: 'Blue', Size: 'Large' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'b', Color: 'Orange', Size: 'Large' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'c', Color: 'Blue', Size: 'Small' }, source: 'mark' as const },
        ];
        const target = resolve(
            { gesture: 'click', role: 'legend-item', hits: [], legend: { field: 'Size', domain: { kind: 'value', value: 'Large' } } },
            { allHits: hits, keyField: INTERACTION_KEY, seriesField: 'Color' },
        );

        expect(target?.elements.map((element) => semanticElementRenderKeys(element)[0])).toEqual(['a', 'b']);
    });

    it('keeps color exact while treating size as a range when both legends exist', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { gdp: 1000, life: 66, continent: 'Africa', population: 40 },
                    { gdp: 30000, life: 84, continent: 'Asia', population: 1200 },
                ],
            },
            semantic_types: {
                gdp: 'Quantity', life: 'Quantity', continent: 'Category', population: 'Quantity',
            },
            chart_spec: {
                chartType: 'Scatter Plot',
                encodings: { x: 'gdp', y: 'life', color: 'continent', size: 'population' },
            },
        } as any) as any;

        expect(spec._interactionSemantics.legendFields).toEqual({
            color: 'continent',
            size: 'population',
        });
        expect(spec._interactionSemantics.rangeLegendChannels).toEqual(['size']);
    });

    it('resolves a sampled quantitative legend anchor to its midpoint range', () => {
        const hits = [1, 3, 5, 7, 9].map((Size) => ({
            datum: { [INTERACTION_KEY]: String(Size), Size },
            source: 'mark' as const,
        }));
        const matched = legendMatchedHits(
            {
                gesture: 'click',
                role: 'legend-item',
                hits: [],
                legend: { field: 'Size', domain: { kind: 'interval', start: 2.5, end: 7.5 } },
            },
            { allHits: hits, keyField: INTERACTION_KEY },
            'Size',
        );

        expect(matched.map((hit) => hit.datum.Size)).toEqual([3, 5, 7]);
    });

    it('resolves a smooth legend ramp position to a sampled interval', () => {
        const legendEntry: any = {
            datum: { scales: { fill: 'color' }, type: 'gradient', vgrad: false },
            mark: { marktype: 'group' },
            x: 100,
            y: 20,
            items: [],
        };
        const gradient = {
            datum: legendEntry.datum,
            mark: { marktype: 'rect', role: 'legend-gradient', group: legendEntry },
            bounds: { x1: 0, y1: 0, x2: 100, y2: 12 },
        };
        legendEntry.items = [
            gradient,
            ...[0, 5, 10].map((value, index) => ({
                datum: { value, index, perc: index / 2 },
                mark: { marktype: 'text', role: 'legend-label', group: legendEntry },
            })),
        ];
        const root = { mark: { marktype: 'group' }, items: [legendEntry] };
        const scale = Object.assign((value: number) => value, {
            type: 'sequential-linear',
            domain: () => [0, 10],
        });
        const view = { scenegraph: () => ({ root }), scale: () => scale };

        const target = legendTarget(gradient, { color: 'Temperature' }, ['color'], view, { x: 190, y: 26 });
        expect(target).toMatchObject({
            channel: 'color', field: 'Temperature',
            domain: { kind: 'interval' },
            visualBounds: { x2: 200, y1: 20, y2: 32 },
        });
        expect(target?.value).toBeCloseTo(25 / 3);
        expect(target?.domain.kind === 'interval' ? target.domain.start : undefined).toBeCloseTo(20 / 3);
        expect(target?.visualBounds?.x1).toBeCloseTo(500 / 3);
    });

    it('adapts smooth legend segments to physical length and value cardinality', () => {
        expect(continuousLegendSegmentCount(80)).toBe(3);
        expect(continuousLegendSegmentCount(176)).toBe(4);
        expect(continuousLegendSegmentCount(220)).toBe(5);
        expect(continuousLegendSegmentCount(400)).toBe(7);
        expect(continuousLegendSegmentCount(220, 2)).toBe(2);
    });

    it('resolves each discrete legend band to its exact interval', () => {
        const legendEntry: any = {
            datum: { scales: { fill: 'color' }, type: 'discrete', vgrad: false },
            mark: { marktype: 'group' },
            items: [],
        };
        const bands = [-Infinity, 3, 6, 9].map((value, index) => ({
            datum: { value, index, perc: index / 4, perc2: (index + 1) / 4 },
            mark: { marktype: 'rect', role: 'legend-band', group: legendEntry },
        }));
        legendEntry.items = bands;

        expect(legendTarget(bands[2], { color: 'Temperature' }, ['color']))
            .toEqual({
                channel: 'color', field: 'Temperature', value: 6,
                domain: { kind: 'interval', start: 6, end: 9 },
            });
        expect(legendTarget(bands[0], { color: 'Temperature' }, ['color']))
            .toEqual({
                channel: 'color', field: 'Temperature', value: -Infinity,
                domain: { kind: 'interval', end: 3 },
            });
    });

    it.each([
        ['default', undefined, 'legend-gradient'],
        ['quantized theme', THEME_PRESETS.datawrapper.spec, 'legend-band'],
    ] as const)('targets the painted Heatmap legend under the %s', async (_name, theme, role) => {
        const spec = assembleVegaLite({
            data: { values: [
                { Month: 'Jan', City: 'A', Temperature: -10 },
                { Month: 'Feb', City: 'A', Temperature: 0 },
                { Month: 'Mar', City: 'A', Temperature: 10 },
            ] },
            semantic_types: { Month: 'Category', City: 'Category', Temperature: 'Quantity' },
            chart_spec: {
                chartType: 'Heatmap',
                encodings: { x: 'Month', y: 'City', color: 'Temperature' },
            },
            ...(theme ? { theme_spec: theme } : {}),
        } as any) as any;
        const { compiled, plan } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const item = allSceneItems(view).find((candidate) => candidate.mark?.role === role);
        const bounds = rootSceneBounds(view, item);
        const point = bounds ? {
            x: bounds.x1 + (bounds.x2 - bounds.x1) * 0.75,
            y: bounds.y1 + (bounds.y2 - bounds.y1) * 0.5,
        } : undefined;
        const target = legendTarget(item, { color: 'Temperature' }, ['color'], view, point);

        expect(item).toBeDefined();
        expect(item.mark.interactive).toBe(true);
        expect(target).toMatchObject({ channel: 'color', field: 'Temperature' });
        expect(target?.domain.kind).toBe('interval');
        if (role === 'legend-band') {
            view.change(LEGEND_SELECTION_STORE, changeset().insert([{
                channel: 'color',
                value: item.datum.value,
            }]));
            await view.runAsync();
            const bands = allSceneItems(view).filter((candidate) => candidate.mark?.role === role);
            const selectedBand = bands.find((candidate) => candidate.datum.value === item.datum.value);
            expect(selectedBand?.stroke).toBe(plan?.selectionBoundary?.color);
            expect(selectedBand?.strokeWidth).toBe(plan?.selectionBoundary?.width);
            expect(selectedBand?.strokeOpacity).toBe(plan?.selectionBoundary?.opacity);
            expect(bands.filter((candidate) => candidate.datum.value !== item.datum.value)
                .every((candidate) => !candidate.strokeWidth)).toBe(true);
        }
    });

    it('matches temporal values against numeric legend intervals', () => {
        const hits = ['2024-01-01', '2024-02-01', '2024-03-01'].map((date) => ({
            datum: { [INTERACTION_KEY]: date, Date: new Date(`${date}T00:00:00Z`) },
            source: 'mark' as const,
        }));
        const matched = legendMatchedHits({
            gesture: 'click', role: 'legend-item', hits: [],
            legend: {
                field: 'Date',
                domain: { kind: 'interval', start: Date.UTC(2024, 0, 15), end: Date.UTC(2024, 2, 1) },
            },
        }, { allHits: hits, keyField: INTERACTION_KEY }, 'Date');

        expect(matched.map((hit) => hit.datum.Date)).toEqual([new Date('2024-02-01T00:00:00Z')]);
    });

    it.each([
        ['Heatmap', heatmapDef, {
            x: { field: 'Month', type: 'nominal' },
            y: { field: 'City', type: 'nominal' },
            color: { field: 'Temperature', type: 'quantitative' },
        }],
        ['Calendar Heatmap', vlCalendarHeatmapDef, {
            x: { field: 'Date', type: 'temporal' },
            color: { field: 'Temperature', type: 'quantitative' },
        }],
        ['Choropleth', choroplethDef, {
            id: { field: 'State', type: 'nominal' },
            color: { field: 'Temperature', type: 'quantitative' },
        }],
    ] as const)('resolves a continuous %s legend interval to matching marks', (_name, chartDef, encodings) => {
        const semantics = chartDef.semanticInteractions!(semanticContext({ resolvedEncodings: encodings }));
        const hits = [-17, -6, 6, 17].map((Temperature, index) => ({
            datum: {
                [INTERACTION_KEY]: String(index), Temperature,
                sum_Temperature: Temperature,
                Month: `M${index}`, City: 'A', State: `S${index}`,
            },
            source: 'mark' as const,
        }));
        const target = semantics.resolve({
            gesture: 'click', role: 'legend-item', hits: [],
            legend: { field: 'Temperature', domain: { kind: 'interval', start: 0, end: 12 } },
        }, { allHits: hits, keyField: INTERACTION_KEY });

        expect(semantics.legendFields).toEqual({ color: 'Temperature' });
        expect(target?.elements.map((element) => element.value.Temperature)).toEqual([6]);
    });

    it('applies a Calendar legend range to the matching rendered cells', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Date: '2024-01-01', Temperature: 10 },
                { Date: '2024-01-02', Temperature: 50 },
                { Date: '2024-01-03', Temperature: 90 },
            ] },
            semantic_types: { Date: 'Date', Temperature: 'Quantity' },
            chart_spec: {
                chartType: 'Calendar Heatmap',
                encodings: { x: 'Date', color: 'Temperature' },
            },
        } as any) as any;
        expect(spec._interactionSemantics.neutralizeContinuousColor).toBe(false);
        expect(spec._interactionSemantics.continuousColorFocus.boundaryWidth).toBeLessThan(
            spec._interactionSemantics.selectionBoundary.width,
        );
        const { compiled, plan } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const hits = sceneItems(view).map(renderHit).filter((hit): hit is NonNullable<typeof hit> => !!hit);
        const semantics = vlCalendarHeatmapDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Date', type: 'temporal' },
                color: { field: 'Temperature', type: 'quantitative' },
            },
        }));
        const target = semantics.resolve({
            gesture: 'hover', role: 'legend-item', hits: [],
            legend: { field: 'Temperature', domain: { kind: 'interval', start: 70, end: 100 } },
        }, { allHits: hits, keyField: INTERACTION_KEY });
        const keys = target?.elements.flatMap(semanticElementRenderKeys) ?? [];
        const legendPayload = legendSemanticTarget({
            channel: 'color', field: 'Temperature', value: 90,
            domain: { kind: 'interval', start: 70, end: 100 },
        });

        expect(keys).toHaveLength(1);
        expect(legendPayload).toEqual({
            visual: { kind: 'legend', role: 'legend-item' },
            elements: [{ value: {
                channel: 'color', field: 'Temperature',
                domain: { kind: 'interval', start: 70, end: 100 },
            } }],
        });
        expect(semanticElementRenderKeys(legendPayload!.elements[0])).toEqual([]);
        view.change(INTERACTION_STORE, changeset().insert(keys.map((key) => ({ key }))));
        await view.runAsync();
        const cells = allSceneItems(view).filter((item) => item.mark?.marktype === 'rect'
            && item.datum?.sum_Temperature !== undefined);
        expect(cells.find((item) => item.datum.sum_Temperature === 90)?.opacity).toBe(1);
        expect(cells.filter((item) => item.datum.sum_Temperature !== 90)
            .every((item) => item.opacity === plan?.dimOpacity)).toBe(true);
    });

    it('pins a themed Calendar continuous legend to its full extent', async () => {
        const assembleCalendar = (): any => assembleVegaLite({
            data: { values: [
                { Date: '2024-01-01', Activity: 26 },
                { Date: '2024-01-02', Activity: 27 },
                { Date: '2024-01-03', Activity: 28 },
                { Date: '2024-01-04', Activity: 100 },
            ] },
            semantic_types: { Date: 'Date', Activity: 'Quantity' },
            chart_spec: {
                chartType: 'Calendar Heatmap',
                encodings: { x: 'Date', color: 'Activity' },
            },
            theme_spec: 'pop',
        } as any);
        expect(() => instrument(assembleCalendar(), [legendToggle()]))
            .toThrow('Interaction "legend-toggle" requires a discrete legend; Calendar Heatmap has none.');
        const legendClaimer = { ...legendToggle(), preset: undefined };
        const { compiled } = instrument(assembleCalendar(), [legendClaimer]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();

        const colorScale = compiled.scales.find((scale: any) =>
            scale.type === 'quantize' && Array.isArray(scale.domain));
        expect(colorScale).toBeDefined();
        expect(colorScale.domain).toEqual([26, 100]);
        expect(view.scale(colorScale.name).domain()).toEqual([26, 100]);
    });

    it.each([
        ['no theme', undefined, { opacity: 0.7 }],
        ['a fading theme', { extends: 'economist', geometry: { point: { opacity: 0.5 } } }, { opacity: 0.5 }],
        ['a halo theme', { extends: 'economist', geometry: { point: { halo: { presence: 'full', width: 1 } } } },
            { opacity: 1, stroke: '#ffffff', strokeWidth: 1 }],
    ])('draws idle dots as the static chart does under %s', async (_name, theme, idle) => {
        const assemble = () => assembleVegaLite({
            data: { values: Array.from({ length: 40 }, (_, i) => ({ a: i % 7, b: (i * 13) % 11, g: `G${i % 3}` })) },
            semantic_types: { a: 'Quantity', b: 'Quantity', g: 'Category' },
            chart_spec: { chartType: 'Scatter Plot', encodings: { x: 'a', y: 'b', color: 'g' } },
            ...(theme ? { theme_spec: theme } : {}),
        } as any) as any;
        const dot = async (compiled: Record<string, any>) => {
            const view = new View(parse(compiled), { renderer: 'none' });
            await view.runAsync();
            return allSceneItems(view).find((item) => item.mark.marktype === 'symbol' && item.datum?.a !== undefined);
        };
        const still = await dot(compile(assemble()).spec as Record<string, any>);
        const live = await dot(instrument(assemble()).compiled);

        expect(still).toMatchObject(idle);
        expect(live).toMatchObject(idle);
    });

    it('neutralizes muted continuous color only for geographic maps', () => {
        const spec = assembleVegaLite({
            data: { values: [
                { lon: -74, lat: 40.7, temperature: 20 },
                { lon: -118, lat: 34, temperature: 35 },
            ] },
            semantic_types: {
                lon: 'Longitude', lat: 'Latitude', temperature: 'Quantity',
            },
            chart_spec: {
                chartType: 'Map',
                encodings: { longitude: 'lon', latitude: 'lat', color: 'temperature' },
            },
        } as any) as any;
        const style = spec._interactionSemantics.continuousColorFocus;

        expect(spec._interactionSemantics.neutralizeContinuousColor).toBe(true);
        instrument(spec);
        const points = spec.layer.find((layer: Record<string, any>) =>
            layer.mark?.type === 'circle' || layer.mark === 'circle');
        expect(points.encoding.color).toMatchObject({
            condition: { field: 'temperature', type: 'quantitative' },
            value: style.mutedFill,
        });
        // Interaction keeps the circles at the 0.7 Vega-Lite draws them at without it.
        expect(points.encoding.opacity).toEqual({ value: 0.7 });
    });

    it('treats a Map quantitative size key as sampled ranges', () => {
        const assembled = assembleVegaLite({
            data: { values: [{ lon: -74, lat: 40.7, pop: 5 }] },
            semantic_types: { lon: 'Longitude', lat: 'Latitude', pop: 'Quantity' },
            chart_spec: {
                chartType: 'Map',
                encodings: { longitude: 'lon', latitude: 'lat', size: 'pop' },
            },
        } as any) as any;
        const semantics = mapDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                longitude: { field: 'lon', type: 'quantitative' },
                latitude: { field: 'lat', type: 'quantitative' },
                size: { field: 'pop', type: 'quantitative' },
            },
        }));
        const legendEntry = {
            datum: { scales: { size: 'size' } },
            items: [0, 5, 10, 15].map((value) => ({ datum: { value } })),
        };
        const item = {
            datum: { value: 5 },
            mark: {
                role: 'legend-label',
                group: { mark: { group: legendEntry } },
            },
        };
        const rangeLegendChannels = assembled._interactionSemantics.rangeLegendChannels;
        const legend = legendTarget(item, semantics.legendFields, rangeLegendChannels);

        expect(semantics.legendFields).toEqual({ size: 'pop' });
        expect(rangeLegendChannels).toEqual(['size']);
        expect(legend).toEqual({
            channel: 'size',
            field: 'pop',
            value: 5,
            domain: { kind: 'interval', start: 2.5, end: 7.5 },
        });
        const hits = [2.9, 4.9, 6.3, 7.6, 12.4].map((pop) => ({
            datum: { [INTERACTION_KEY]: String(pop), pop },
            source: 'mark' as const,
        }));
        const target = semantics.resolve({
            gesture: 'click',
            role: 'legend-item',
            hits: [],
            legend: legend ?? undefined,
        }, {
            allHits: hits,
            keyField: INTERACTION_KEY,
        });
        const semanticLegend = legendSemanticTarget(legend);

        expect(semanticLegend?.elements[0].value).toEqual({
            channel: 'size',
            field: 'pop',
            domain: { kind: 'interval', start: 2.5, end: 7.5 },
        });
        expect(target?.elements.flatMap((element) => element.records ?? []).map((record) => record.pop))
            .toEqual([2.9, 4.9, 6.3]);
    });

    it('resolves Waterfall synthesized legend entries to rendered bar cohorts', () => {
        const semantics = waterfallChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Step', type: 'ordinal' },
                y: { field: 'Population', type: 'quantitative' },
            },
        }));
        const hits = [
            { datum: { [INTERACTION_KEY]: '1950', Step: '1950', __wf_color: 'total' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'Asia', Step: 'Asia', __wf_color: 'increase' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'Africa', Step: 'Africa', __wf_color: 'increase' }, source: 'mark' as const },
            { datum: { [INTERACTION_KEY]: 'Oceania', Step: 'Oceania', __wf_color: 'total' }, source: 'mark' as const },
        ];

        expect(semantics.legendFields).toEqual({ color: '__wf_color' });
        const target = semantics.resolve({
            gesture: 'click',
            role: 'legend-item',
            hits: [],
            legend: { field: '__wf_color', domain: { kind: 'value', value: 'increase' } },
        }, {
            allHits: hits,
            keyField: INTERACTION_KEY,
        });
        expect(target?.elements.flatMap(semanticElementRenderKeys)).toEqual(['Asia', 'Africa']);
    });

    it('presents derived Waterfall ranges after source provenance enrichment', () => {
        const semantics = waterfallChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Step', type: 'ordinal' },
                y: { field: 'Population', type: 'quantitative' },
            },
        }));
        const element = {
            value: { Step: 'Asia', from: 2_537, to: 5_779 },
            records: [{ Step: 'Asia', Population: 3_242 }],
        };

        expect(semantics.presentUpdate!(
            annotationUpdate(element, { kind: 'mark', role: 'waterfall-step' }),
            { chartType: 'Waterfall Chart', selected: [] },
        ).ops[0]).toMatchObject({ value: { text: '2,537 → 5,779' } });
    });

    it('presents a Sparkline segment transition', () => {
        const semantics = sparklineDef.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'Month', type: 'temporal' },
                y: { field: 'Value', type: 'quantitative' },
                row: { field: 'Metric', type: 'nominal' },
            },
        }));
        const element = {
            value: { Month: 'Mar', Metric: 'Active users', Value: 42 },
            records: [
                { Month: 'Mar', Metric: 'Active users', Value: 42 },
                { Month: 'Apr', Metric: 'Active users', Value: 54 },
            ],
        };

        const update = semantics.presentUpdate!(
            annotationUpdate(element, { kind: 'path', role: 'line' }),
            { chartType: 'Sparkline', selected: [] },
        );
        expect(update.ops[0]).toMatchObject({
            value: {
                text: '42 → 54',
            },
        });
        expect((update.ops[0] as any).value.candidates[0]).toEqual({
            connection: 'segment-midpoint',
        });
    });

    it('compiles grouped-bar semantic fields from its template', () => {
        const spec = assembleVegaLite({
            data: {
                values: [
                    { Class: '1st', Sex: 'Female', Survival: 97 },
                    { Class: '1st', Sex: 'Male', Survival: 34 },
                ],
            },
            semantic_types: { Class: 'Category', Sex: 'Category', Survival: 'Quantity' },
            chart_spec: {
                chartType: 'Grouped Bar Chart',
                encodings: {
                    x: { field: 'Class' },
                    y: { field: 'Survival' },
                    group: { field: 'Sex' },
                },
            },
        } as any) as any;

        expect(spec._interactionSemantics).toMatchObject({
            fields: ['Class', 'Survival', 'Sex'],
            categoryField: 'Class',
            seriesField: 'Sex',
            selectableMarks: ['bar'],
        });
    });

    it('instruments path marks without splitting them by interaction detail', () => {
        const spec: Record<string, any> = {
            mark: 'line',
            encoding: {
                x: { field: 'Date', type: 'temporal' },
                y: { field: 'Value', type: 'quantitative' },
            },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Date', 'Value'],
                categoryField: 'Date',
                selectableMarks: ['line'],
            },
        };

        expect(addVegaLiteInteractions(spec, [clickMark()])).toMatchObject({
            fields: ['Date', 'Value'],
        });
        expect(spec.encoding).not.toHaveProperty('detail');
        expect(spec.encoding.opacity.condition.test).toContain("!length(data('__flint_interaction_store'))");
    });

    it.each([
        ['Bump Chart', bumpChartDef, ['line', 'point'], 'X'],
        ['Slope Chart', slopeChartDef, ['line', 'point'], 'X'],
        ['Regression', regressionDef, ['circle'], 'X'],
        ['Streamgraph', streamgraphDef, ['area'], 'X'],
        ['Map', mapDef, ['circle', 'geoshape'], 'Longitude'],
        ['Density Plot', densityPlotDef, ['area'], 'value'],
        ['ECDF Plot', ecdfPlotDef, ['line', 'point'], 'X'],
        ['Calendar Heatmap', vlCalendarHeatmapDef, ['rect'], '__flintCalendarWeek'],
        ['Sparkline', sparklineDef, ['line'], 'X'],
        ['Violin Plot', violinPlotDef, ['area'], 'X'],
        ['Bullet Chart', bulletChartDef, ['bar', 'tick'], 'Value'],
        ['KPI Card', kpiCardDef, ['rect'], 'Metric'],
        ['Radar Chart', radarChartDef, ['line', 'point'], 'X'],
        ['Choropleth', choroplethDef, ['geoshape'], 'Region'],
    ] as const)('declares semantic marks and identity for %s', (_name, definition, marks, identityField) => {
        const semantics = definition.semanticInteractions!(semanticContext({
            resolvedEncodings: {
                x: { field: 'X', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Series', type: 'nominal' },
                detail: { field: 'Detail', type: 'nominal' },
                row: { field: 'Row', type: 'nominal' },
                column: { field: 'Column', type: 'nominal' },
                longitude: { field: 'Longitude', type: 'quantitative' },
                latitude: { field: 'Latitude', type: 'quantitative' },
                size: { field: 'Size', type: 'quantitative' },
                goal: { field: 'Goal', type: 'quantitative' },
                metric: { field: 'Metric', type: 'nominal' },
                value: { field: 'Value', type: 'quantitative' },
                id: { field: 'Region', type: 'nominal' },
            },
        }));

        expect(semantics.selectableMarks).toEqual(marks);
        expect(semantics.fields).toContain(identityField);
        expect(semantics.resolve).toBeTypeOf('function');
    });

    it('keeps Radar legend semantics and tuples in authored field names', () => {
        const rows = [
            { Food: 'Oats', Nutrient: 'Protein', Amount: 17 },
            { Food: 'Oats', Nutrient: 'Fiber', Amount: 11 },
            { Food: 'Almonds', Nutrient: 'Protein', Amount: 21 },
            { Food: 'Almonds', Nutrient: 'Fiber', Amount: 12 },
        ];
        const spec = assembleVegaLite({
            data: { values: rows },
            semantic_types: { Food: 'Category', Nutrient: 'Category', Amount: 'Quantity' },
            chart_spec: {
                chartType: 'Radar Chart',
                encodings: { x: 'Nutrient', y: 'Amount', color: 'Food' },
            },
        } as any) as any;
        const lineValues = spec.layer.find((layer: any) => layer.mark?.type === 'line')?.data?.values;

        expect(spec._interactionSemantics).toMatchObject({
            fields: ['Nutrient', 'Amount', 'Food'],
            categoryField: 'Nutrient',
            seriesField: 'Food',
            legendFields: { color: 'Food' },
        });
        expect(lineValues[0]).toMatchObject({ Food: 'Oats', Nutrient: 'Protein', Amount: 17 });
        const oats = spec._interactionSemantics.resolve({
            gesture: 'click', role: 'legend-item', hits: [],
            legend: { field: 'Food', domain: { kind: 'value', value: 'Oats' } },
        }, {
            allHits: lineValues.map((datum: Record<string, unknown>, index: number) => ({
                datum: { ...datum, [INTERACTION_KEY]: String(index) },
                source: 'mark' as const,
            })),
            keyField: INTERACTION_KEY,
        });
        expect(oats?.elements.every((element: SemanticElement) => element.value.Food === 'Oats')).toBe(true);
        expect(sourceRecordsForRenderedRecords(
            lineValues.filter((datum: Record<string, unknown>) => datum.Food === 'Oats'),
            rows,
            ['Nutrient', 'Amount', 'Food'],
        )).toEqual(rows.slice(0, 2));
    });

    it('includes the closing edge in Radar path interaction geometry', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Food: 'Oats', Nutrient: 'Protein', Amount: 17 },
                { Food: 'Oats', Nutrient: 'Fat', Amount: 7 },
                { Food: 'Oats', Nutrient: 'Carbs', Amount: 66 },
                { Food: 'Oats', Nutrient: 'Fiber', Amount: 11 },
                { Food: 'Oats', Nutrient: 'Sugar', Amount: 1 },
            ] },
            semantic_types: { Food: 'Category', Nutrient: 'Category', Amount: 'Quantity' },
            chart_spec: {
                chartType: 'Radar Chart',
                encodings: { x: 'Nutrient', y: 'Amount', color: 'Food' },
            },
        } as any) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const segments = sceneItems(view).filter((item) =>
            item.mark?.marktype === 'line' && item.datum.Food === 'Oats');

        expect(segments).toHaveLength(5);
        expect(segments.every((segment) => segment.interactionGeometry.closed)).toBe(true);
        expect(segments.at(-1)?.datum.Nutrient).toBe('Sugar');
        expect(segments.at(-1)?.interactionGeometry.endDatum.Nutrient).toBe('Protein');
    });

    it('derives the angular brush frame from a rendered Radar grid with a legend', async () => {
        const values = [
            ['Oats', 17, 7, 66, 11, 1],
            ['Almonds', 21, 49, 22, 12, 4],
        ].flatMap(([Food, ...amounts]) => ['Protein', 'Fat', 'Carbs', 'Fiber', 'Sugar']
            .map((Nutrient, index) => ({ Food, Nutrient, Amount: amounts[index] })));
        const spec = assembleVegaLite({
            data: { values },
            semantic_types: { Food: 'Category', Nutrient: 'Category', Amount: 'Quantity' },
            chart_spec: {
                chartType: 'Radar Chart',
                encodings: { x: 'Nutrient', y: 'Amount', color: 'Food' },
            },
        } as any) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();

        const frame = polarFrameFromRadarGrid(view);
        const spokes = allSceneItems(view).filter((item) =>
            item.mark?.marktype === 'rule' && item.datum?.__type === 'spoke');

        expect(frame).toBeDefined();
        expect(spokes).toHaveLength(5);
        expect(frame!.outerRadius).toBeCloseTo(Math.hypot(
            spokes[0].x2 - spokes[0].x,
            spokes[0].y2 - spokes[0].y,
        ));
        expect(frame!.outerRadius).toBeLessThan(Math.min(view.width(), view.height()) / 2);
    });

    it('acquires the nearest Radar edge across overlapping filled series', async () => {
        const values = [
            ['Oats', 17, 7, 66, 11, 1],
            ['Almonds', 21, 49, 22, 12, 4],
        ].flatMap(([Food, ...amounts]) => ['Protein', 'Fat', 'Carbs', 'Fiber', 'Sugar']
            .map((Nutrient, index) => ({ Food, Nutrient, Amount: amounts[index] })));
        const spec = assembleVegaLite({
            data: { values },
            semantic_types: { Food: 'Category', Nutrient: 'Category', Amount: 'Quantity' },
            chart_spec: {
                chartType: 'Radar Chart',
                encodings: { x: 'Nutrient', y: 'Amount', color: 'Food' },
            },
        } as any) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const segments = sceneItems(view).filter((item) => item.mark?.marktype === 'line');
        const oats = segments.find((item) => item.datum.Food === 'Oats');
        const almond = segments.find((item) => item.datum.Food === 'Almonds');
        const [start, end] = almond.interactionGeometry.points;
        const point = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };

        const acquired = physicalItemAt(view, oats, point);

        expect(acquired.mark).toBe(almond.mark);
        expect(acquired.datum.Food).toBe('Almonds');
    });

    it('instruments marks inside a nested facet unit spec', () => {
        const spec: Record<string, any> = {
            data: { values: [{ Group: 'A', X: 1, Value: 2 }] },
            facet: { row: { field: 'Group', type: 'nominal' } },
            spec: {
                mark: 'line',
                encoding: {
                    x: { field: 'X', type: 'quantitative' },
                    y: { field: 'Value', type: 'quantitative' },
                },
            },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Group', 'X', 'Value'],
                categoryField: 'Group',
                selectableMarks: ['line'],
            },
        };

        const { plan, compiled } = instrument(spec);
        expect(plan?.fields).toEqual(['Group', 'X', 'Value']);
        expect(spec.spec.encoding.opacity.condition.test).toContain(INTERACTION_STORE);
        expect(() => parse(compiled)).not.toThrow();
    });

    it('resolves distinct plot frames for rendered row facets', async () => {
        const spec = assembleVegaLite({
            data: { values: [
                { Class: '1st', Survival: 90, Sex: 'Female' },
                { Class: '2nd', Survival: 80, Sex: 'Female' },
                { Class: '1st', Survival: 30, Sex: 'Male' },
                { Class: '2nd', Survival: 20, Sex: 'Male' },
            ] },
            semantic_types: { Class: 'Category', Survival: 'Number', Sex: 'Category' },
            chart_spec: {
                chartType: 'Bar Chart',
                encodings: { x: 'Class', y: 'Survival', row: 'Sex' },
                baseSize: { width: 350, height: 240 },
            },
        } as any) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const bars = sceneItems(view).filter((item) => item.mark?.marktype === 'rect');
        const female = bars.find((item) => item.datum.Sex === 'Female');
        const male = bars.find((item) => item.datum.Sex === 'Male');
        const fallback = { x: -1, y: -1, width: 1, height: 1 };
        const frameFor = (item: any) => facetPlotFrameAt(view, {
            x: (item.bounds.x1 + item.bounds.x2) / 2,
            y: (item.bounds.y1 + item.bounds.y2) / 2,
        }, fallback);

        const femaleFrame = frameFor(female);
        const maleFrame = frameFor(male);
        expect(femaleFrame).toBeDefined();
        expect(maleFrame).toBeDefined();
        expect(femaleFrame).not.toEqual(fallback);
        expect(maleFrame).not.toEqual(fallback);
        expect(femaleFrame!.y).not.toBe(maleFrame!.y);
        expect(femaleFrame!.height).toBe(maleFrame!.height);
        const broadFallback = { x: -10_000, y: -10_000, width: 20_000, height: 20_000 };
        const topFrame = femaleFrame!.y < maleFrame!.y ? femaleFrame! : maleFrame!;
        const bottomFrame = topFrame === femaleFrame ? maleFrame! : femaleFrame!;
        expect(facetPlotFrameAt(view, {
            x: topFrame.x + topFrame.width / 2,
            y: (topFrame.y + topFrame.height + bottomFrame.y) / 2,
        }, broadFallback)).toBeUndefined();
        expect(facetPlotFrameAt(view, {
            x: Math.max(femaleFrame!.x + femaleFrame!.width, maleFrame!.x + maleFrame!.width) + 20,
            y: femaleFrame!.y + femaleFrame!.height / 2,
        }, broadFallback)).toBeUndefined();
    });

    it('only resolves the fallback plot frame for points inside a unit chart', () => {
        const view = { scenegraph: () => ({ root: { items: [] } }) };
        const frame = { x: 0, y: 0, width: 200, height: 100 };
        expect(facetPlotFrameAt(view, { x: 100, y: 50 }, frame)).toEqual(frame);
        expect(facetPlotFrameAt(view, { x: 210, y: 50 }, frame)).toBeUndefined();
        expect(facetPlotFrameAt(view, { x: 100, y: -10 }, frame)).toBeUndefined();
    });

    it('does not instrument marks declared as decorative', () => {
        const spec: Record<string, any> = {
            layer: [
                {
                    mark: 'rect',
                    data: { values: [{ Category: 'frame' }] },
                    [INTERACTION_PROVENANCE]: {
                        role: 'decorative',
                        identity: 'inherit',
                        presentation: 'independent',
                    },
                },
                {
                    mark: 'rect',
                    data: { values: [{ Category: 'value' }] },
                },
            ],
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category'],
                selectableMarks: ['rect'],
            },
        };

        instrument(spec);
        expect(spec.layer[0].encoding).toBeUndefined();
        expect(spec.layer[1].encoding.opacity.condition.test).toContain(INTERACTION_STORE);
    });

    it('compiles geoshapes into renderable semantic shape hits', async () => {
        const spec: Record<string, any> = {
            data: {
                values: [{
                    type: 'Feature',
                    id: 'A',
                    Region: 'Alpha',
                    properties: {},
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
                    },
                }],
            },
            mark: 'geoshape',
            projection: { type: 'mercator' },
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Region'],
                categoryField: 'Region',
                selectableMarks: ['geoshape'],
            },
        };

        const { plan, compiled } = instrument(spec);
        expect(plan?.fields).toEqual(['Region']);
        expect(compiled.marks).toEqual(expect.arrayContaining([
            expect.objectContaining({ type: 'shape' }),
        ]));
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const shape = sceneItems(view).find((item) => item.mark.marktype === 'shape');
        expect(renderHit(shape)).toMatchObject({
            datum: { [INTERACTION_KEY]: expect.any(String) },
            markType: 'shape',
        });
        view.finalize();
    });
});
describe('set-style visibility', () => {
    it('injects absolute runtime style channels keyed by semantic identity', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: { capabilities: ALL_CAPABILITIES, fields: ['Category'], selectableMarks: ['bar'] },
            data: { values: [{ Category: 'A', Value: 1 }] },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { value: '#4472c4' },
            },
        };
        const { compiled } = instrument(spec);
        expect(compiled.signals).toContainEqual({ name: STYLE_SIGNAL, value: {} });
        expect(JSON.stringify(compiled.marks)).toContain(`${STYLE_SIGNAL}[datum.${INTERACTION_KEY}]`);
    });

    it('maps compiled axis scales to authored discrete fields and resolves native ticks', async () => {
        const compiled = compile({
            data: { values: [{ Category: 'A', Value: 1 }] },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
            },
        }).spec as Record<string, any>;
        const targets = collectVegaAxisTargets(compiled, {
            x: { field: 'Category', type: 'nominal' },
            y: { field: 'Value', type: 'quantitative' },
        }, [{ axis: 'x', field: 'Category' }]);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const labels = allSceneItems(view).filter((item) => item.mark?.role === 'axis-label');
        const categoryLabel = labels.find((item) => item.datum?.value === 'A');
        const quantityLabel = labels.find((item) => item.datum?.value === 1);
        expect(axisTargetIdentity(categoryLabel, targets)).toMatchObject({
            axis: 'x', field: 'Category', value: 'A', role: 'axis-label',
        });
        expect(axisTargetIdentity(quantityLabel, targets)).toBeNull();
        expect(JSON.stringify(compiled.axes)).toContain('"interactive":true');
        expect(compiled.axes.find((axis: any) => axis.orient === 'bottom')
            ?.encode?.labels?.update?.cursor).toBeUndefined();
        expect(compiled.axes.find((axis: any) => axis.orient === 'left')
            ?.encode?.labels?.update?.cursor).toBeUndefined();
        view.finalize();
    });

    it('highlights hovered discrete x and y axis labels', async () => {
        const compiled = compile({
            data: { values: [{ Column: 'A', Row: 'R', Value: 1 }] },
            mark: 'rect',
            encoding: {
                x: { field: 'Column', type: 'nominal' },
                y: { field: 'Row', type: 'nominal' },
                color: { field: 'Value', type: 'quantitative' },
            },
        }).spec as Record<string, any>;
        const targets = collectVegaAxisTargets(compiled, {
            x: { field: 'Column', type: 'nominal' },
            y: { field: 'Row', type: 'nominal' },
        }, [], '#123456');
        injectVegaInteractionStore(compiled);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const labels = () => allSceneItems(view).filter((item) => item.mark?.role === 'axis-label');
        const xLabel = () => labels().find((item) => item.datum?.value === 'A');
        const yLabel = () => labels().find((item) => item.datum?.value === 'R');
        const xIdentity = axisTargetIdentity(xLabel(), targets)!;
        const yIdentity = axisTargetIdentity(yLabel(), targets)!;

        view.change(AXIS_HOVER_STORE, changeset().remove(() => true).insert([{
            scale: xIdentity.scale, value: xIdentity.value,
        }]));
        await view.runAsync();
        expect(xLabel()).toMatchObject({ fill: '#123456', fontWeight: 600 });
        expect(yLabel()?.fontWeight).not.toBe(600);

        view.change(AXIS_HOVER_STORE, changeset().remove(() => true).insert([{
            scale: yIdentity.scale, value: yIdentity.value,
        }]));
        await view.runAsync();
        expect(yLabel()).toMatchObject({ fill: '#123456', fontWeight: 600 });
        expect(xLabel()?.fontWeight).not.toBe(600);
        view.finalize();
    });

    it('keeps a themed axis label colour outside the hover', async () => {
        const compiled = compile({
            data: { values: [{ Column: 'A', Value: 1 }] },
            mark: 'bar',
            encoding: {
                x: { field: 'Column', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
            },
            config: { axisX: { labelColor: '#c8c6c4' } },
        }).spec as Record<string, any>;
        collectVegaAxisTargets(compiled, {
            x: { field: 'Column', type: 'nominal' },
            y: { field: 'Value', type: 'quantitative' },
        }, [], '#123456');
        injectVegaInteractionStore(compiled);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        const label = allSceneItems(view).find((item) => item.mark?.role === 'axis-label' && item.datum?.value === 'A');
        expect(label?.fill).toBe('#c8c6c4');
        view.finalize();
    });

    it('turns an axis target into a style update without accepting mark targets', () => {
        const interaction = axisHighlight({ axis: 'x', dimOpacity: 0.2 });
        const context = { chartType: 'Bar Chart', selected: [] };
        const axisTarget = {
            visual: { kind: 'axis' as const, role: 'axis-label' },
            elements: [{ value: { axis: 'x', field: 'Category', value: 'A' } }],
        };
        const update = interaction.handle!({
            action: 'click-axis', phase: 'commit', geometry: {}, target: axisTarget,
        }, context);
        expect(update?.ops[0]).toMatchObject({
            op: 'set-style', targets: [axisTarget], value: { state: 'emphasized', mutedOpacity: 0.2 },
        });
        expect(interaction.handle!({
            action: 'click-element', phase: 'commit', geometry: {},
            target: { visual: { kind: 'mark', role: 'bar' }, elements: [] },
        }, context)).toBeNull();
    });

    it('pins the legend domain so a hidden series keeps a key to click', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category', 'Series'],
                categoryField: 'Category',
                legendFields: { color: 'Series' },
                selectableMarks: ['bar'],
            },
            data: {
                values: [
                    { Category: 'A', Series: 'Female', Value: 12 },
                    { Category: 'A', Series: 'Male', Value: 8 },
                ],
            },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Series', type: 'nominal', scale: { scheme: 'tableau10' } },
            },
        };

        addVegaLiteInteractions(spec, [legendToggle()]);

        expect(spec.encoding.color.scale.domain).toEqual(['Female', 'Male']);
    });

    it('pins a legend in the order of the rows when the colour is unsorted, and its edge in the same order', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Team', 'Gold'],
                legendFields: { color: 'Team' },
                selectableMarks: ['circle'],
            },
            data: {
                values: [
                    { Team: 'United States', Gold: 40, Silver: 44 },
                    { Team: 'China', Gold: 40, Silver: 27 },
                    { Team: 'Australia', Gold: 18, Silver: 19 },
                ],
            },
            mark: { type: 'circle', strokeWidth: 1 },
            encoding: {
                x: { field: 'Gold', type: 'quantitative' },
                y: { field: 'Silver', type: 'quantitative' },
                color: { field: 'Team', type: 'nominal', sort: null, scale: { range: ['#4e79a7', '#f28e2c', '#ffffb3'] } },
                // A faint ink's darker edge, as the theme draws it: the same field on a second scale.
                stroke: { field: 'Team', type: 'nominal', sort: null, scale: { range: ['#4e79a7', '#f28e2c', '#b3b37d'] }, legend: null },
            },
        };

        addVegaLiteInteractions(spec, [legendToggle()]);

        expect(spec.encoding.color.scale.domain).toEqual(['United States', 'China', 'Australia']);
        expect(spec.encoding.stroke.scale.domain).toEqual(spec.encoding.color.scale.domain);
    });

    it('pins an aggregate-sorted donut legend so hidden slices keep their keys', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['OS', 'Users'],
                legendFields: { color: 'OS' },
                selectableMarks: ['arc'],
            },
            data: {
                values: [
                    { OS: 'Android', Users: 70 },
                    { OS: 'iOS', Users: 28 },
                    { OS: 'Other', Users: 2 },
                ],
            },
            mark: { type: 'arc', innerRadius: 50 },
            encoding: {
                theta: { field: 'Users', type: 'quantitative', aggregate: 'sum' },
                color: {
                    field: 'OS', type: 'nominal',
                    sort: { field: 'Users', op: 'sum', order: 'descending' },
                },
            },
        };

        addVegaLiteInteractions(spec, [legendToggle()]);

        expect(spec.encoding.color.scale.domain).toEqual(['Android', 'iOS', 'Other']);
    });

    it('clips marks when a region interaction drives the viewport', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Year', 'Value'],
                selectableMarks: ['line'],
                navigationAxes: ['x', 'y'],
            },
            data: { values: [{ Year: 2020, Value: 1 }, { Year: 2021, Value: 2 }] },
            mark: { type: 'line', point: true },
            encoding: {
                x: { field: 'Year', type: 'quantitative' },
                y: { field: 'Value', type: 'quantitative' },
            },
        };

        const plan = addVegaLiteInteractions(spec, [brushZoom()]);

        expect(spec.mark).toMatchObject({ type: 'line', clip: true });
        expect(spec.mark.point).toBe(true);
        expect(spec.layer).toBeUndefined();
        expect(plan?.semanticStores).toBe(false);
        expect(plan?.navigationChannels).toEqual(['x', 'y']);
    });

    it('keeps a faceted line with points faceted when its points split into a layer', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Month', 'Users', 'Platform'],
                seriesField: 'Platform',
                legendFields: { color: 'Platform' },
                selectableMarks: ['line', 'point'],
            },
            data: { values: ['N', 'E', 'S', 'W'].flatMap((Region) => [1, 2].map((Month) => ({ Region, Month, Users: Month, Platform: 'PC' }))) },
            mark: { type: 'line', point: { filled: true } },
            encoding: {
                x: { field: 'Month', type: 'quantitative' },
                y: { field: 'Users', type: 'quantitative' },
                color: { field: 'Platform', type: 'nominal' },
                facet: { field: 'Region', type: 'nominal', columns: 2 },
            },
        };

        addVegaLiteInteractions(spec, [clickHighlight()]);

        expect(spec.facet).toEqual({ field: 'Region', type: 'nominal' });
        expect(spec.columns).toBe(2);
        expect(spec.spec.layer.map((layer: any) => layer.mark.type)).toEqual(['line', 'point']);
        expect(spec.spec.encoding.facet).toBeUndefined();
        const panels = (compile(spec as any).spec.marks ?? []).find(
            (mark: any): mark is GroupMark & { from: { facet: { groupby: string | string[] } } } => Boolean(mark.from?.facet),
        );
        expect(panels?.from.facet.groupby).toEqual(['Region']);
    });

    it('leaves the legend domain alone when nothing can hide a series', () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category', 'Series'],
                categoryField: 'Category',
                legendFields: { color: 'Series' },
                selectableMarks: ['bar'],
            },
            data: { values: [{ Category: 'A', Series: 'Female', Value: 12 }] },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
                color: { field: 'Series', type: 'nominal' },
            },
        };

        addVegaLiteInteractions(spec, [clickMark()]);

        expect(spec.encoding.color.scale?.domain).toBeUndefined();
    });

    it('filters a hidden key out of the data and rescales the remaining rows', async () => {
        const spec: Record<string, any> = {
            _interactionSemantics: {
                capabilities: ALL_CAPABILITIES,
                fields: ['Category'],
                categoryField: 'Category',
                selectableMarks: ['bar'],
            },
            data: { values: [{ Category: 'A', Value: 12 }, { Category: 'B', Value: 8 }] },
            mark: 'bar',
            encoding: {
                x: { field: 'Category', type: 'nominal' },
                y: { field: 'Value', type: 'quantitative' },
            },
        };

        const { compiled } = instrument(spec, [clickMark()]);
        expect(compiled.data).toContainEqual({ name: HIDDEN_STORE, values: [] });
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();

        // The transparent click-to-clear rect carries no key and is not a data mark.
        const bars = () => allSceneItems(view)
            .filter((item) => item.mark?.marktype === 'rect' && item.datum?.[INTERACTION_KEY])
            .map((item) => item.datum[INTERACTION_KEY]);
        const yDomain = () => view.scale('y').domain();

        expect(bars()).toHaveLength(2);
        const tallestKey = bars()[0];
        const fullMax = yDomain()[1];

        view.change(HIDDEN_STORE, changeset().insert([{ key: tallestKey }]));
        await view.runAsync();

        expect(bars()).toHaveLength(1);
        expect(bars()).not.toContain(tallestKey);
        expect(yDomain()[1]).toBeLessThan(fullMax);

        view.change(HIDDEN_STORE, changeset().remove(() => true));
        await view.runAsync();
        expect(bars()).toHaveLength(2);
        expect(yDomain()[1]).toBe(fullMax);
        view.finalize();
    });
});

describe('elementsFromHits', () => {
    const key = '__flint_interaction_key';
    const row = (year: number, id: string) => ({ Year: year, Share: year - 2000, Segment: 'Hidden', [key]: id });

    it('gives the terminal vertex of a path to the last segment', () => {
        const hits: RenderHit[] = [
            { datum: row(2012, 'a'), endDatum: row(2013, 'b'), source: 'mark', markType: 'line' },
            { datum: row(2013, 'b'), endDatum: row(2014, 'c'), source: 'mark', markType: 'line' },
        ];
        const elements = elementsFromHits(hits, { keyField: key });
        expect(elements).toHaveLength(2);
        expect(semanticElementRenderKeys(elements[0])).toEqual(['a']);
        expect(semanticElementRenderKeys(elements[1])).toEqual(['b', 'c']);
        expect(elements[1].value).toEqual({ Year: 2013, Share: 13, Segment: 'Hidden' });
    });

    it('reports the chart\'s own columns of a drawn row, whatever the renderer added to it', () => {
        const drawn = { ...row(2012, 'a'), rank_sort_index: 2, color_Segment_sort_index: 0, _vgsid_: 4, Share_start: 0, Share_end: 12, __flintStackOrder: 1 };
        const hits: RenderHit[] = [{ datum: drawn, source: 'mark', markType: 'symbol' }];
        const columns = new Set(['Year', 'Share', 'Segment', 'rank_sort_index']);
        expect(elementsFromHits(hits, { keyField: key, columns })[0].value)
            .toEqual({ Year: 2012, Share: 12, Segment: 'Hidden', rank_sort_index: 2 });
    });

    it('states a value under its name, in place of the column it is read from', () => {
        const hits: RenderHit[] = [{ datum: { [key]: 'd', __day: 20240105, sum_Commits: 12, __week: 1 }, source: 'mark', markType: 'rect' }];
        const stated = { Day: '__day', Commits: 'sum_Commits' };
        const columns = chartColumns([{ Day: '2024-01-05', Commits: 12 }], stated);
        expect(elementsFromHits(hits, { keyField: key, columns, stated })[0].value)
            .toEqual({ Day: 20240105, Commits: 12 });
    });

    it('reports a column the chart computes to tell its marks apart only under a stated name', () => {
        const rows = [{ Product: 'Laptop', Revenue: 2924 }];
        const hits: RenderHit[] = [{ datum: { [key]: 'k', Product: 'Laptop', Revenue: 2924, __colourKey: 'Laptop', __week: 1 }, source: 'mark', markType: 'arc' }];
        expect(elementsFromHits(hits, { keyField: key, columns: chartColumns(rows) })[0].value)
            .toEqual({ Product: 'Laptop', Revenue: 2924 });
        const stated = { week: '__week' };
        expect(elementsFromHits(hits, { keyField: key, columns: chartColumns(rows, stated), stated })[0].value)
            .toEqual({ Product: 'Laptop', Revenue: 2924, week: 1 });
    });

    it('states a group under one name, of the parts the row holds', () => {
        const stated = { Mass: { q1: 'lower_box_Mass', median: 'mid_box_Mass', q3: 'upper_box_Mass' } };
        const columns = new Set(['Species', 'Mass']);
        const box: RenderHit = { datum: { [key]: 'b', Species: 'Gentoo', lower_box_Mass: 4700, upper_box_Mass: 5400 }, source: 'mark', markType: 'rect' };
        const outlier: RenderHit = { datum: { [key]: 'o', Species: 'Gentoo', Mass: 6300, lower_box_Mass: 4700, upper_box_Mass: 5400 }, source: 'mark', markType: 'symbol' };
        const [boxElement, outlierElement] = elementsFromHits([box, outlier], { keyField: key, columns, stated });
        expect(boxElement.value).toEqual({ Species: 'Gentoo', Mass: { q1: 4700, q3: 5400 } });
        expect(outlierElement.value).toEqual({ Species: 'Gentoo', Mass: 6300 });
    });

    it('states a name in place of a column of the same name the user\'s rows hold', () => {
        const hits: RenderHit[] = [{ datum: { [key]: 's', Step: 'Sales', kind: 'actual', from: 'Oslo', __prev: 100, __type: 'increase' }, source: 'mark', markType: 'rect' }];
        const columns = new Set(['Step', 'kind', 'from']);
        expect(elementsFromHits(hits, { keyField: key, columns, stated: { from: '__prev', kind: '__type', to: '__sum' } })[0].value)
            .toEqual({ Step: 'Sales', from: 100, kind: 'increase' });
    });

    it('reads a stated value back in the columns of the drawn rows', () => {
        const stated = { Day: '__day', Mass: { median: 'mid_box_Mass' } };
        expect(valueInColumns({ Species: 'Gentoo', Day: 20240105, Mass: { median: 5000 } }, stated))
            .toEqual({ Species: 'Gentoo', __day: 20240105, mid_box_Mass: 5000 });
        expect(valueInColumns({ Species: 'Gentoo', Mass: 6300 }, stated)).toEqual({ Species: 'Gentoo', Mass: 6300 });
    });

    it('selects a drawn row by the names its value reports', () => {
        const chart = { fields: ['__week', '__day', 'Species'], value: { Day: '__day', Commits: 'sum_Commits', Mass: { median: 'mid_box_Mass' } } };
        expect(selectableFields(chart.fields, chart.value)).toEqual(['__week', 'Day', 'Species', 'Commits']);
        const drawn = { __week: 1, __day: 20240105, Species: 'Gentoo', sum_Commits: 12, Day: 'the user\'s own' };
        expect(markSelectorTest({ select: { key: { Day: 20240105, Species: 'Gentoo' } } }, chart)!(drawn)).toBe(true);
        expect(markSelectorTest({ select: { where: { Commits: { range: [10, 20] } } } }, chart)!(drawn)).toBe(true);
        expect(markSelectorTest({ select: { where: { Commits: { range: [13, 20] } } } }, chart)!(drawn)).toBe(false);
        expect(markSelectorTest({ select: { key: { Day: '5 Jan' } } }, chart, (field, value) => (field === 'Day' ? 20240105 : value))!(drawn)).toBe(true);
        expect(markSelectorTest({ select: { key: { __day: 20240105 } } }, chart)).toBeNull();
        expect(markSelectorTest({ select: { key: { Mass: 5000 } } }, chart)).toBeNull();
        const binned = { fields: ['__bin_start', '__bin_end'], rangeProvenance: [{ field: 'Score', startField: '__bin_start', endField: '__bin_end' }] };
        const bar = { __bin_start: 20, __bin_end: 30 };
        expect(selectableFields(binned.fields, undefined, binned.rangeProvenance)).toEqual(['Score']);
        expect(markSelectorTest({ select: { key: { Score: 25 } } }, binned)!(bar)).toBe(true);
        expect(markSelectorTest({ select: { key: { Score: 20 } } }, binned)!(bar)).toBe(true);
        expect(markSelectorTest({ select: { key: { Score: 30 } } }, binned)!(bar)).toBe(false);
        expect(markSelectorTest({ select: { where: { Score: { range: [25, 60] } } } }, binned)!(bar)).toBe(true);
        expect(markSelectorTest({ select: { where: { Score: { range: [30, 60] } } } }, binned)!(bar)).toBe(false);
        expect(markSelectorTest({ select: { where: { Score: { in: [5, 29] } } } }, binned)!(bar)).toBe(true);
        expect(markSelectorTest({ select: { key: { __bin_start: 20 } } }, binned)).toBeNull();
        const plain = markSelectorTest({ select: { key: { Species: 'Gentoo' } } }, { fields: ['Species'] })!;
        expect(plain(drawn)).toBe(true);
    });

    it('keeps one key per element when every vertex starts a segment', () => {
        const hits: RenderHit[] = [
            { datum: row(2012, 'a'), endDatum: row(2013, 'b'), source: 'mark', markType: 'line' },
            { datum: row(2013, 'b'), endDatum: row(2012, 'a'), source: 'mark', markType: 'line' },
            { datum: row(2020, 'z'), source: 'mark', markType: 'symbol' },
        ];
        const elements = elementsFromHits(hits, { keyField: key });
        expect(elements.map((element) => semanticElementRenderKeys(element))).toEqual([['a'], ['b'], ['z']]);
    });
});

describe('a mark\'s reported value', () => {
    async function reported(input: Record<string, unknown>, pick: (datum: Record<string, unknown>) => boolean = () => true) {
        const spec = assembleVegaLite(input as never) as any;
        const { plan, compiled } = instrument(spec);
        if (!plan?.resolve) throw new Error('Expected an instrumented plan');
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        onTestFinished(() => { view.finalize(); });
        const hits = sceneItems(view).map(renderHit)
            .filter((hit): hit is RenderHit => hit !== null && typeof hit.datum[INTERACTION_KEY] === 'string');
        const hit = hits.find((candidate) => pick(candidate.datum));
        if (!hit) throw new Error('Expected a mark');
        const target = enrichTargetWithSourceProvenance(
            plan.resolve({ gesture: 'click', role: hit.markType ?? 'mark', hits: [hit] }, vegaResolveContext(plan, hits)),
            plan,
        );
        return { value: target!.elements[0].value, plan, hits };
    }

    it('keeps a stacked bar to its own columns', async () => {
        const values = ['N', 'S'].flatMap((region) => ['Q1', 'Q2'].map((q, at) => ({ q, region, sales: 10 + at, rank_sort_index: at })));
        const { value } = await reported({
            data: { values },
            semantic_types: { q: 'Category', region: 'Category', sales: 'Quantity' },
            chart_spec: { chartType: 'Stacked Bar Chart', encodings: { x: 'q', y: 'sales', color: 'region' } },
        });
        expect(Object.keys(value).sort()).toEqual(['q', 'rank_sort_index', 'region', 'sales']);
    });

    it('states a box\'s statistics under its measure', async () => {
        const values = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ Species: n % 2 ? 'Adelie' : 'Gentoo', Mass: 3000 + n * 250 }));
        const { value } = await reported({
            data: { values },
            semantic_types: { Species: 'Category', Mass: 'Quantity' },
            chart_spec: { chartType: 'Boxplot', encodings: { x: 'Species', y: 'Mass' } },
        }, (datum) => datum.mid_box_Mass !== undefined);
        expect(value.Species).toBeDefined();
        expect(value.Mass).toMatchObject({ q1: expect.any(Number), median: expect.any(Number), q3: expect.any(Number) });
        expect(Object.keys(value).some((field) => field.includes('_box_'))).toBe(false);
    });

    it('states a calendar day and its value under the chart\'s own field names, and selects by them', async () => {
        const values = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((day) => ({ Day: `2024-01-0${day}`, Commits: day }));
        const { value, plan, hits } = await reported({
            data: { values },
            semantic_types: { Day: 'Date', Commits: 'Quantity' },
            chart_spec: { chartType: 'Calendar Heatmap', encodings: { x: 'Day', color: 'Commits' } },
        }, (datum) => datum.sum_Commits === 5);
        expect(value).toMatchObject({ Day: Date.UTC(2024, 0, 5), Commits: 5 });
        expect('__flintCalendarDate' in value || 'sum_Commits' in value).toBe(false);
        const asTime = (field: string, written: unknown) => (plan.temporalProvenanceFields.includes(field)
            ? temporalFieldValue(field, written, { Day: 'Date', Commits: 'Quantity' }) : written);
        const selected = (selector: SemanticTargetSelector) => {
            const selects = markSelectorTest(selector, plan, asTime)!;
            return hits.filter((hit) => selects(hit.datum)).map((hit) => hit.datum.sum_Commits);
        };
        expect(selected({ select: { key: { Day: value.Day } } })).toEqual([5]);
        expect(selected({ select: { key: { Day: '2024-01-05' } } })).toEqual([5]);
        expect(selected({ select: { where: { Commits: { range: [7, 9] } } } })).toEqual([7, 8, 9]);
    });

    it('states a waterfall step\'s running total and an ECDF point\'s share', async () => {
        const waterfall = await reported({
            data: { values: [{ Step: 'Start', Delta: 100 }, { Step: 'Sales', Delta: 40 }, { Step: 'Costs', Delta: -30 }] },
            semantic_types: { Step: 'Category', Delta: 'Quantity' },
            chart_spec: { chartType: 'Waterfall Chart', encodings: { x: 'Step', y: 'Delta' } },
        }, (datum) => datum.Step === 'Sales');
        expect(waterfall.value).toMatchObject({ Step: 'Sales', Delta: 40, from: 100, to: 140 });
        expect(Object.keys(waterfall.value).some((field) => field.startsWith('__wf'))).toBe(false);
        const reaches = markSelectorTest({ select: { where: { to: { range: [120, 200] } } } }, waterfall.plan)!;
        expect([...new Set(waterfall.hits.filter((hit) => reaches(hit.datum)).map((hit) => hit.datum.Step))]).toEqual(['Sales']);

        const named = await reported({
            data: { values: [{ Step: 'Start', Delta: 100, from: 'Paris', kind: 'plan' }, { Step: 'Sales', Delta: 40, from: 'Oslo', kind: 'actual' }] },
            semantic_types: { Step: 'Category', Delta: 'Quantity' },
            chart_spec: { chartType: 'Waterfall Chart', encodings: { x: 'Step', y: 'Delta' } },
        }, (datum) => datum.Step === 'Sales');
        expect(named.value).toMatchObject({ Step: 'Sales', from: 100, to: 140 });
        expect(named.value.kind).not.toBe('actual');

        const ecdf = await reported({
            data: { values: [10, 20, 30, 40].map((Score) => ({ Score })) },
            semantic_types: { Score: 'Quantity' },
            chart_spec: { chartType: 'ECDF Plot', encodings: { x: 'Score' } },
        }, (datum) => datum.Score === 20);
        expect(ecdf.value).toMatchObject({ Score: 20, share: 0.5 });
    });
});

describe('baseline tooltip reach', () => {
    const series = ['a', 'b'].flatMap((g, s) => [0, 1, 2, 3].map((x) => ({ x, y: x * 10 + s * 40, g })));
    async function viewOf(chartType: string) {
        const spec = assembleVegaLite({
            data: { values: series },
            semantic_types: { x: 'Quantity', y: 'Quantity', g: 'Category' },
            chart_spec: { chartType, encodings: { x: 'x', y: 'y', color: 'g' } },
            options: { addTooltips: true },
        } as never) as any;
        const { compiled } = instrument(spec);
        const view = new View(parse(compiled), { renderer: 'none' });
        await view.runAsync();
        return view;
    }

    it('reads a line a few px off its stroke, at the vertex nearer along it, and nothing farther off', async () => {
        const view = await viewOf('Line Chart');
        const segment = sceneItems(view).find((item) => item.mark.marktype === 'line' && item.interactionGeometry?.points?.length >= 2);
        const [start, end] = segment.interactionGeometry.points;
        const nearEnd = { x: start.x + (end.x - start.x) * 0.8, y: start.y + (end.y - start.y) * 0.8 - 4 };
        const read = nearestThinItem(view, nearEnd, PROXIMITY_READOUT_DISTANCE);
        expect(read?.datum?.g).toBe(segment.datum.g);
        const { value, dot } = proximityTooltip(read, nearEnd);
        expect(dot).toMatchObject({ x: end.x, y: end.y });
        expect(value).toMatchObject({ x: '1' });
        expect(nearestThinItem(view, { x: nearEnd.x, y: nearEnd.y - 20 }, PROXIMITY_READOUT_DISTANCE)).toBeUndefined();
    });

    it('leaves a bar to the exact hit: no reach from beside it, none from inside it', async () => {
        const view = await viewOf('Stacked Bar Chart');
        const bar = sceneItems(view).find((item) => item.mark.marktype === 'rect');
        const inside = { x: (bar.bounds.x1 + bar.bounds.x2) / 2, y: (bar.bounds.y1 + bar.bounds.y2) / 2 };
        expect(nearestThinItem(view, inside, PROXIMITY_READOUT_DISTANCE)).toBeUndefined();
    });
});

describe('waterfall legend', () => {
    it('reads legend values from the derived step kind the legend shows, not the author\'s Type column', () => {
        const semantics = waterfallChartDef.semanticInteractions!(semanticContext({
            resolvedEncodings: { x: { field: 'Step', type: 'nominal' }, y: { field: 'Value', type: 'quantitative' }, color: { field: 'Type', type: 'nominal' } } as never,
        }));
        expect(semantics.legendFields).toEqual({ color: '__wf_color' });
    });
});

describe('tooltip type', () => {
    it('takes the house\'s label face at its largest label size, kept to 11–13 px, and nothing with no house', () => {
        expect(tooltipType({ config: { legend: { labelFont: 'Reith', labelFontSize: 9 }, axisX: { labelFontSize: 16 } } })).toEqual({ family: 'Reith', size: 13 });
        expect(tooltipType({ config: { font: 'Futura', axisY: { labelFontSize: 8 } } })).toEqual({ family: 'Futura', size: 11 });
        expect(tooltipType({ config: { axis: { labelFontSize: 12 } } })).toBeUndefined();
    });
});

import { describe, expect, it } from 'vitest';
import { planKeyLayout, type KeyToLayout } from '../src/core/legend-layout';
import { tableTextMeasurer } from '../src/core/text-width';
import { assembleVegaLite } from '../src/vegalite/assemble';

const style = {
    labelFont: 'Helvetica', labelFontSize: 10, labelFontWeight: 'normal', labelFontStyle: 'normal',
    titleFont: 'Helvetica', titleFontSize: 10, titleFontWeight: 'bold', titleFontStyle: 'normal', padding: 0,
} as const;
const key = (title: string | null, labels: string[]): KeyToLayout => ({
    gradient: false, labels, count: labels.length, title, style: { ...style }, orient: 'top', edges: ['top'], fixed: false, fixedTitle: false,
});
const keys = () => [key(null, ['North', 'South']), key('Tier', ['Gold', 'Silver'])];
const plot = { width: 600, height: 300 };

describe('how several keys stand, as a theme prefers', () => {
    it('stands keys in a row or a stack as asked', () => {
        expect(planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'row' }).edges[0].direction).toBe('horizontal');
        expect(planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'stack' }).edges[0].direction).toBe('vertical');
    });

    it('sets a titled key\'s title as asked', () => {
        const inline = planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'stack', titlePosition: 'inline' });
        const above = planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'stack', titlePosition: 'above' });
        expect(inline.keys[1]?.inlineTitle).toBe(true);
        expect(above.keys[1]?.inlineTitle).toBe(false);
    });

    it('anchors the keys along their edge, and spreads them across the room they leave', () => {
        expect(planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'row', align: 'end' }).edges[0].anchor).toBe('end');
        const together = planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'row' }).edges[0];
        const spread = planKeyLayout(keys(), plot, tableTextMeasurer, { arrangement: 'row', align: 'spread' });
        expect(spread.edges[0].anchor).toBe('start');
        expect(spread.edges[0].gap).toBeGreaterThan(together.gap);
        expect(spread.notes).toEqual([]);
    });

    it('gives way and says why where the keys would overflow', () => {
        const pinned = (index: number) => ({ ...key(null, Array.from({ length: 3 }, (_, entry) => `Long category ${index}-${entry}`)), fixed: true });
        // Too narrow for three keys side by side even with their names wrapped.
        const narrow = planKeyLayout([pinned(0), pinned(1), pinned(2)], { width: 160, height: 600 }, tableTextMeasurer, { arrangement: 'row' });
        expect(narrow.edges.find((edge) => edge.orient === 'top')?.direction).toBe('vertical');
        expect(narrow.notes.some((note) => note.code === 'keys-arrangement-gave-way')).toBe(true);
    });
});

describe('keys sharing an edge, counted in the room they take', () => {
    it('counts a row of large bubbles as the lines it stands, and moves it beside the plot', () => {
        const plain = key('Tier', ['Gold', 'Silver', 'Bronze']);
        const bubbles = (largestSymbol?: number): KeyToLayout => ({ ...key('Size', ['10', '40', '80']), ...(largestSymbol ? { largestSymbol } : {}), edges: ['top', 'right'] });
        const square = { width: 400, height: 400 };
        const small = planKeyLayout([plain, bubbles()], square, tableTextMeasurer, { arrangement: 'stack' });
        const large = planKeyLayout([plain, bubbles(3600)], square, tableTextMeasurer, { arrangement: 'stack' });
        expect(small.keys[1]?.orient).toBe('top');
        expect(large.keys[1]?.orient).toBe('right');
    });
});

describe('a key beside a short plot', () => {
    // Two bars, 96 px: four entries and a title run a little past the plot's foot.
    const assets = (): KeyToLayout => ({
        ...key('Asset class', ['Fixed Income', 'Cash', 'Equities', 'Real Estate']), orient: 'right', edges: ['right'],
        style: { ...style, labelFontSize: 13.5, titleFontSize: 13.5, rowPadding: 6 },
    });
    const short = { width: 266, height: 96 };

    it('runs down beside the x axis in one column rather than folding into a grid', () => {
        expect(planKeyLayout([assets()], short, tableTextMeasurer).keys[0]?.columns).toBe(2);
        const laid = planKeyLayout([assets()], short, tableTextMeasurer, { belowPlot: 40 }).keys[0]!;
        expect(laid.orient).toBe('right');
        expect(laid.columns ?? 1).toBe(1);
        expect(laid.height).toBeGreaterThan(short.height);
    });

    it('stays within the plot where the house centres it, and for a ramp', () => {
        expect(planKeyLayout([assets()], short, tableTextMeasurer, { belowPlot: 40, align: 'center' }).keys[0]?.columns).toBe(2);
        const ramp: KeyToLayout = { ...assets(), gradient: true, labels: undefined, count: 5 };
        expect(planKeyLayout([ramp], short, tableTextMeasurer, { belowPlot: 40 }).keys[0]!.height)
            .toBe(planKeyLayout([ramp], short, tableTextMeasurer).keys[0]!.height);
    });
});

describe('a key its author pins to an edge', () => {
    it('stands on that edge in the Vega-Lite it compiles to, not on the right', () => {
        const rows = [600, 528, 46, 45, 1].map((Crew, i) => ({ Stop: i + 1, Crew, Leg: ['A', 'A', 'B', 'C', 'C'][i], longitude: 10 + i * 3, latitude: 35 + i }));
        const spec: any = assembleVegaLite({
            data: { values: rows },
            semantic_types: { Stop: 'Rank', Crew: 'Count', Leg: 'Category', longitude: 'Longitude', latitude: 'Latitude' },
            chart_spec: {
                chartType: 'Map',
                encodings: { longitude: 'longitude', latitude: 'latitude', order: 'Stop',
                    color: { field: 'Leg', legend: { orient: 'bottom' } }, size: { field: 'Crew', legend: { orient: 'bottom' } } },
                canvasSize: { width: 600, height: 540 },
            },
        } as any);
        const orients: string[] = [];
        const walk = (node: any) => {
            for (const channel of ['color', 'size', 'strokeWidth']) {
                const legend = node?.encoding?.[channel]?.legend;
                if (legend && node.encoding[channel].field) orients.push(legend.orient);
            }
            (node?.layer ?? []).forEach(walk);
        };
        walk(spec);
        expect(orients.length).toBeGreaterThan(0);
        expect(new Set(orients)).toEqual(new Set(['bottom']));
    });

    it('uses spare left gutter for a top legend without ever breaking the left margin', () => {
        const topKey = (labels: string[]): KeyToLayout => ({
            ...key('Source', labels),
            fixed: true,
            style: { ...style, labelFontSize: 11, titleFontSize: 11, padding: 2, symbolSize: 64, labelOffset: 4, columns: labels.length },
        });
        // 1. Fits within plot (167) + left gutter (46) = 213: slides to 'end' (uses left gutter, stays flush).
        const snug = planKeyLayout([topKey(['Fossil fuels', 'Renewables', 'Nuclear'])], { width: 167, height: 100 }, tableTextMeasurer, {
            align: 'start', besidePlot: { start: 46, end: 0 },
        });
        expect(snug.edges[0]?.anchor).toBe('end');

        // 2. When 'end' would stick past the left margin (plot 100 + start 50 = 150 < 3-col min ~188),
        // 'middle' uses the left gutter safely and lets the remaining excess overflow to the right.
        const wider = planKeyLayout([topKey(['FossilFuels', 'Renewables', 'NuclearPower'])], { width: 100, height: 100 }, tableTextMeasurer, {
            align: 'start', besidePlot: { start: 50, end: 0 },
        });
        expect(wider.edges[0]?.anchor).toBe('middle');
    });

    it('uses the full facet width for a single row even when a tall box gives generous vertical spare room', () => {
        const labels = ['Console', 'Cross-platform', 'Mobile Casual', 'Mobile Midcore', 'PC / Client', 'Web / Mini-game'];
        const facetKey: KeyToLayout = {
            ...key('gameType', labels),
            style: { ...style, labelFontSize: 8.5, titleFontSize: 8.5, padding: 0 },
        };
        // Wide 4-facet span (656 px) inside a tall 720 × 720 box: outgrowsSide expands the overflow
        // ceiling to ~440 px, but the row-height preference stays scaled to plot height so all 6
        // entries stay on 1 row instead of folding into 3 × 2.
        const layout = planKeyLayout([facetKey], { width: 656, height: 217 }, tableTextMeasurer, {
            arrangement: 'row', titlePosition: 'inline',
            besidePlot: { start: 41, end: 0 },
            room: { box: { width: 720, height: 720 }, around: { width: 57, height: 46 } },
        });
        expect(layout.keys[0]?.orient).toBe('top');
        expect(layout.keys[0]?.columns).toBeUndefined();
        expect(layout.keys[0]?.width).toBeGreaterThan(400);
    });
});

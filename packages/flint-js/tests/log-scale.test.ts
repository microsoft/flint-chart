import { describe, expect, it } from 'vitest';
import { assembleVegaLite } from '../src/vegalite/assemble';

describe('a log axis', () => {
    // Daily token volumes in millions: busy days near 50, a near-empty day at
    // 15 tokens, and idle days at 0 — over 10⁶× between the extremes.
    const values = [31, 19, 10.9, 5.7, 0.07, 0, 0, 0.000015, 0, 7.2, 55.3, 0.12, 0.014, 0, 0.011, 0]
        .map((tokens, i) => ({ date: `2026-11-${String(i + 10).padStart(2, '0')}`, tokens }));
    const yScale = (chartProperties?: Record<string, boolean>) => assembleVegaLite({
        data: { values },
        semantic_types: { date: 'Date', tokens: { semanticType: 'Quantity', unit: 'millions of tokens' } },
        chart_spec: { chartType: 'Line Chart', encodings: { x: 'date', y: 'tokens' }, chartProperties },
    } as any).encoding.y.scale;

    it('is never chosen from the data, however wide its range', () => {
        expect(yScale()?.type).toBeUndefined();
    });

    it('is drawn when the chart asks, as symlog over zeros', () => {
        expect(yScale({ logScale_y: true }).type).toBe('symlog');
    });
});

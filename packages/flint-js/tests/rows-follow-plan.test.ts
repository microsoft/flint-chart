import { describe, expect, it } from 'vitest';
import { openVegaLiteSession } from '../src/vegalite/assemble';
import { shapeInteractiveVega } from '../src/vegalite/interactive';
import { bindLiveValues, liveValuesChange } from '../src/vegalite/live-values';
import { clickHighlight } from '../src/interactive/interactions';
import type { ChartAssemblyInput } from '../src/core/types';

const REGIONS = ['Asia', 'Europe', 'Africa', 'Americas'];
const rows = (count: number) => Array.from({ length: count }, (_, at) => ({ Product: `SKU-${101 + at}`, Region: REGIONS[at % 4], Units: 10 + at }));
const input = (values: Record<string, unknown>[], color: boolean): ChartAssemblyInput => ({
    data: { values },
    semantic_types: { Product: 'Category', Region: 'Category', Units: 'Count' },
    chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Product', y: 'Units', ...(color ? { color: 'Region' } : {}) }, baseSize: { width: 300, height: 200 } },
} as ChartAssemblyInput);

/** What the plan for `to` rows sets on a chart mounted with `from` rows. */
function change(from: number, to: number, color: boolean) {
    const session = openVegaLiteSession(input(rows(from), color));
    const setup = {
        input: input(rows(from), color), interactions: [clickHighlight()], enableSemanticUpdates: true, viewports: [], filtersRows: false, replan: session.replan,
    };
    const live = bindLiveValues(shapeInteractiveVega(session, setup).vegaSpec);
    const next = liveValuesChange(live, shapeInteractiveVega(session.replan({ rows: rows(to) }), setup).vegaSpec);
    return { live, next };
}

describe('rows a chart is sent', () => {
    it('sets the band step and the label angle their plan decides', () => {
        const { live, next } = change(4, 12, false);
        expect(next?.signals.x_step).toBeLessThan(30);
        const angle = [...live.keys.values()].find((leaf) => leaf.key === 'labelAngle');
        expect(angle && next?.values[angle.name]).toBe(-90);
    });

    it('sets the angle and anchor its labels turn to through the change', () => {
        const { next } = change(4, 12, false);
        expect(next?.signals).toMatchObject({ __flint_label_angle_x_bottom: -90, __flint_label_align_x_bottom: 'right', __flint_label_baseline_x_bottom: 'middle' });
    });

    it('sets the colours their plan draws and the order it stacks them in', () => {
        const { next } = change(2, 4, true);
        const colours = ['Asia', 'Europe', 'Africa', 'Americas'];
        expect(Object.values(next?.values ?? {})).toContainEqual(colours);
        expect(Object.values(next?.signals ?? {})).toContainEqual(colours);
    });
});

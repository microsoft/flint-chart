// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * The first-layout search (see `planLayout`). A chart is first laid out with a fixed allowance for
 * what stands around its plot; the search lays it out again with that furniture measured, and only
 * where that layout does not read well does it try more: the canvas fit on it, a second round
 * following the fit's layout where the fit changed it outright, and today's layout (the fixed
 * allowance and the fit), so the chart is never worse than it was. Each layout is scored by how well
 * it reads as shown, and the best is kept.
 */

import type { CanvasFitEstimate } from './canvas-fit';
import { LAYOUT_COSTS } from './layout-costs';
import { pastBounds, type AspectBounds } from './plot-shape';
import type { CanvasTreatment } from './types';

const S = LAYOUT_COSTS.search;

type Size = { width: number; height: number };

/** The layouts the search tries: see {@link LayoutSearch}. */
export type LayoutTryName = 'warm' | 'P1' | 'F1' | 'T' | 'P2' | 'F2' | 'W' | 'K';

/** What a layout costs the reader, part by part, on the share-of-canvas scale; `score` is `fill` less the rest. */
export interface LayoutTryScore {
    fill: number;
    small: number;
    shrink: number;
    cut: number;
    edits: number;
    turned: number;
    shape: number;
    /** Small multiples: the grid's shape off its range, and the empty cells in its last row. */
    grid: number;
    /**
     * How far the plot's shape moved from the first layout's, past `shapeTolerance`, in log units: not
     * scored where a range is stated, but a plot its furniture squeezed reads as another chart, so the
     * search does not stop at it.
     */
    drift: number;
    /** How far the plot's shape moved from the first layout's, in log units, all of it: the search stops only within `shapeStop`. */
    moved: number;
    score: number;
}

/** One layout the search tried. */
export interface LayoutTry {
    name: LayoutTryName;
    score: LayoutTryScore;
    plot: Size;
    drawing: Size;
    /** Small multiples: how many columns the panels wrap into. */
    columns?: number;
    /** The layouts planned to reach it: the fit's and the containment's rounds. */
    planned: number;
    /** The allowance it was laid out with, where the search measured one; and the edits it carries. */
    budget?: Size;
    treatment?: CanvasTreatment;
}

/**
 * What the first-layout search did. `warm`: the layout on screen, tried first on a resize. `P1`: laid
 * out with its furniture measured; `F1`: the canvas fit on P1; `T`: today's (the fixed allowance and
 * the fit); `P2`/`F2`: a second round following F1's layout, where the fit changed it outright;
 * `W`: small multiples laid out with their furniture measured at another wrap; `K`: with their keys
 * above them, measured from their own first layout.
 */
export interface LayoutSearch {
    tries: LayoutTry[];
    /** The first layout's plot, laid out with the fixed allowance. */
    first: Size;
    chosen: LayoutTryName;
    /** The layouts tried, the first (fixed-allowance) one included: what {@link MOST_LAYOUTS} caps. */
    layouts: number;
    /** Every layout planned, the fit's and the containment's rounds included. */
    planned: number;
    /** Whether it started from the layout on screen (a resize). */
    warm: boolean;
    /** What a resize starts from: the allowance and edits the chosen layout was laid out with. */
    choice: { budget: Size; treatment?: CanvasTreatment };
}

/** The most layouts the search tries for one chart, the first included; the fit's own rounds are counted in `planned`. */
export const MOST_LAYOUTS = 6;

/** The canvas fit's edits that change what is drawn, priced in {@link LAYOUT_COSTS}.search. */
const PRICED_EDITS = ['names', 'rowNames', 'titleScale', 'labelScale'] as const;

export interface ScoreInputs {
    estimate: CanvasFitEstimate;
    box: Size;
    /** Key names the layout cuts short, and how many the keys name. */
    cut: number;
    names: number;
    treatment?: CanvasTreatment;
    /** Whether the keys stand off the edge the house set them on. */
    keyMoved: boolean;
    /** Axes whose labels the layout turns where the first layout kept them flat. */
    turned: number;
    /** Today's plot, whose shape the layout is held near where no range is stated. */
    shapeOf?: Size;
    /** The range the author or house states (`plotAspect`): read against it, the plot is not held near today's shape. */
    shape?: AspectBounds;
    /** Small multiples: the grid, and how many panels fill it. */
    grid?: { columns: number; rows: number; panels: number };
}

/** How well a layout reads as shown: see {@link LAYOUT_COSTS}.search. */
export function scoreLayout(inputs: ScoreInputs): LayoutTryScore {
    const { estimate, box } = inputs;
    const shown = Math.min(1, estimate.scale);
    const panel = estimate.panel;
    const grid = inputs.grid;
    // Only the panels the grid draws fill the canvas; those it leaves out cost below.
    const drawn = grid ? Math.min(grid.panels, grid.columns * grid.rows) : 1;
    const fill = (drawn * panel.width * panel.height * shown ** 2) / Math.max(1, box.width * box.height);
    const side = Math.min(panel.width, panel.height) * shown;
    const floor = grid ? S.panelFloor : S.plotFloor;
    const small = side >= floor ? 0 : S.small * ((floor - side) / floor) ** (grid ? 1 : 1.5);
    const shrink = S.shrink * (1 - shown) + (shown >= S.legible - 0.005 ? 0 : S.belowLegible * ((S.legible - shown) / S.legible));
    const cut = inputs.cut ? S.cutName * inputs.cut + (inputs.names > 1 && inputs.cut >= inputs.names ? S.allCut : 0) : 0;
    const edits = PRICED_EDITS.reduce((sum, edit) => sum + (inputs.treatment?.[edit] !== undefined ? S[edit] : 0), 0)
        + (inputs.keyMoved ? S.keyMoved : 0);
    const ratio = panel.width / Math.max(1, panel.height);
    const today = inputs.shapeOf ? inputs.shapeOf.width / Math.max(1, inputs.shapeOf.height) : ratio;
    const shift = Math.abs(Math.log(ratio / today));
    const drift = Math.max(0, shift - Math.log(S.shapeTolerance));
    // Small multiples are held near the base's shape, past the first wrap's, and stop by their grid.
    const moved = inputs.grid ? 0 : shift;
    const shape = S.shape * (inputs.shape ? pastBounds(ratio, inputs.shape) : drift);
    const turned = S.turned * inputs.turned;
    let gridCost = 0;
    if (grid) {
        const [lo, hi] = S.gridShape;
        const gridRatio = (grid.columns * panel.width) / Math.max(1, grid.rows * panel.height);
        gridCost = S.grid * Math.abs(Math.log(gridRatio / Math.min(hi, Math.max(lo, gridRatio))))
            + S.empty * Math.max(0, grid.columns * grid.rows - grid.panels) / Math.max(1, grid.panels)
            + S.dropped * (grid.panels - drawn) / Math.max(1, grid.panels);
    }
    return { fill, small, shrink, cut, edits, turned, shape, grid: gridCost, drift, moved, score: fill - small - shrink - cut - edits - turned - shape - gridCost };
}

/**
 * A layout that reads well as it stands: no flag raised, within its canvas (or nearly), its plot
 * readable, within its stated range and not squeezed far from the first layout's shape, no name cut
 * and no label turned that stood flat.
 */
export function readsClean(estimate: CanvasFitEstimate, score: LayoutTryScore, softFit: number): boolean {
    return !estimate.flags.length && estimate.scale >= softFit && score.small === 0 && score.cut === 0
        && score.turned === 0 && score.drift === 0 && score.moved <= Math.log(S.shapeStop) + 1e-9
        && score.shape <= S.shape * Math.log(S.shapeClean) && score.grid === 0;
}

/**
 * The allowance a layout's furniture asks for, read off its estimate, less the gap the layout sets
 * after each panel, which it gives up as well: the layout's panels are what the allowance leaves of
 * its room, shared out with their gaps. Across: what stands beside the panels — the y labels, the
 * keys, the padding, and a grid's headers and what its columns hold past their panels — not a
 * headline or a row of keys wider than the chart, which narrower panels would not make room for.
 * Down: all the drawing holds past its panels as designed.
 */
export function measuredAllowance(
    estimate: CanvasFitEstimate, gap: number | { x: number; y: number }, margin = 0, grid: { columns: number; rows: number } = { columns: 1, rows: 1 },
): Size | undefined {
    const parts = estimate.parts;
    if (!parts) return undefined;
    const gaps = typeof gap === 'number' ? { x: gap, y: gap } : gap;
    const p = (name: string) => (parts.reserve as Record<string, number | undefined>)[name] ?? 0;
    const across = estimate.area.width + p('sideKeys') + p('seriesEnd') + 2 * (parts.padding ?? 0) - grid.columns * estimate.designed.width;
    const down = estimate.drawing.height - grid.rows * estimate.designed.height;
    return {
        width: Math.max(0, Math.round(across - grid.columns * gaps.x + margin)),
        height: Math.max(0, Math.round(down - grid.rows * gaps.y + margin)),
    };
}

/**
 * The fit's edits a later layout carries over: the layout it settled on (names shortened, the headline
 * a size down, labels set smaller, keys moved), its room apart — the room is the measured allowance's
 * to give. A second round also keeps the keys at the edge a smaller room held them on (`heldKeys`); a
 * resize does not, as that edge was the room's, not a choice.
 */
export function carriedTreatment(treatment: CanvasTreatment | undefined, heldKeys = true): CanvasTreatment | undefined {
    if (!treatment) return undefined;
    const { contain, plotScale: _plotScale, plotSpace: _plotSpace, ...edits } = treatment;
    void _plotScale; void _plotSpace;
    const carried: CanvasTreatment = { ...edits, ...(heldKeys && contain?.keys && !edits.keys ? { keys: contain.keys } : {}) };
    return Object.keys(carried).length ? carried : undefined;
}

/** A plot whose shape moves by more than this ratio reads as another chart. */
const SHAPE_JUMP = 1.3;

/** A fix changed the layout outright: the keys moved, the fit edited what is drawn, or the plot lost a fifth of its area or its shape. */
export function changedOutright(
    before: { plot: Size; keyEdge?: string },
    after: { plot: Size; keyEdge?: string; treatment?: CanvasTreatment },
): boolean {
    if ((before.keyEdge ?? '') !== (after.keyEdge ?? '')) return true;
    if (PRICED_EDITS.some((edit) => after.treatment?.[edit] !== undefined) || after.treatment?.keys || after.treatment?.oneKey) return true;
    const area = (size: Size) => size.width * size.height;
    const ratio = (size: Size) => size.width / Math.max(1, size.height);
    return area(after.plot) < 0.8 * area(before.plot) || Math.abs(Math.log(ratio(after.plot) / ratio(before.plot))) > Math.log(SHAPE_JUMP);
}

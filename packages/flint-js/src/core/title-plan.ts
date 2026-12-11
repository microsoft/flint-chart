import type { AxisLabelPlan } from './axis-labels';
import type { ChartStructure } from './structure';
import type { DesignDecisions } from './theme/types';
import { applyTextCase } from './text-case';
import { trailingParenthetical } from './trailing-parenthetical';
import { titleNamesUnit } from './field-semantics';
import { tableTextMeasurer } from './text-width';
import { canvasContentWidth, fitDeckText, fitHeadlineText, plotHeightAfter, textPx, titleMeasures } from './title-fit';
import type { LayoutResult } from './types';

/** How a single-view chart's title is fitted to the block it sits over. */
export interface TitlePlan {
    /** The width the title is fitted to: the plot, the category labels beside it, or the canvas. */
    block: number;
    /** The headline, set down a size or broken over lines. */
    headline?: ReturnType<typeof fitHeadlineText>;
    /** The deck the theme writes: the author's, then the axis titles it moves there. */
    deck?: string;
    /** The deck broken over lines. */
    deckFit?: ReturnType<typeof fitDeckText>;
    /**
     * How far, in px, a title centred over the plot is moved along it so it stays within the drawing:
     * the nearest place to centred where it adds no width to the drawing. Unset where it is centred.
     */
    shift?: number;
}

export interface TitlePlanInputs {
    structure: ChartStructure;
    design: DesignDecisions;
    layout: LayoutResult;
    axisLabels: Record<'x' | 'y', AxisLabelPlan>;
    /** The title each axis prints. */
    axisTitles: Record<'x' | 'y', string | null | undefined>;
    plot: { width: number; height: number };
    rows: any[];
    /** The author's headline and deck. */
    title?: { text: string; subtitle?: string[] };
    /** The field the rows are faceted by, if any. */
    rowFacet?: string;
    /** Whether a theme is applied, so it moves axis titles to the deck where it keeps them there. */
    themed: boolean;
    /** The width the views of a chart of several views span, which its title sits over in place of one plot. */
    viewsWidth?: number;
    /** The width header pieces take beside the headline, at its start and end. */
    beside?: { start: number; end: number };
    /**
     * The width keys beside the plot take, with their offset: the title spans the whole drawing, so
     * it may run over them. Rules and the source close only the chart block, and do not.
     */
    keysBeside?: number;
    /**
     * Where set, the title spans the drawing rather than the canvas, overhanging it by at most
     * `overhang` (a ratio): never narrower than `floor` of the canvas nor `minWidth` px, never wider
     * than the canvas unless the drawing is.
     */
    wrap?: { floor: number; minWidth: number; overhang: number };
}

/**
 * The titles each axis prints once the chart is laid out and themed: a row-faceted chart folds its
 * y title into the row header (a band of names needs none), and a theme hides titles it does not
 * show and adds a unit once.
 */
function printedAxisTitles(inputs: TitlePlanInputs): Record<'x' | 'y', string[]> {
    const { structure, design, layout, rowFacet, themed } = inputs;
    const facetRows = layout.facet?.rows ?? 1;
    const titled = (title: string | null | undefined) => (typeof title === 'string' && title ? [title] : []);
    const out = { x: titled(inputs.axisTitles.x), y: titled(inputs.axisTitles.y) };
    if (structure.y && (rowFacet || facetRows > 1)) {
        if (structure.y.type === 'nominal' || (rowFacet && out.y.length)) out.y = [];
    }
    if (!themed) return out;
    for (const channel of ['x', 'y'] as const) {
        const axis = design.axes[channel];
        if (!axis) continue;
        if (!axis.title.show) out[channel] = [];
        else if (axis.title.unit) {
            const unit = axis.title.unit;
            // A blank title stays blank: a lone `($)` names nothing.
            out[channel] = out[channel].map((title) => (titleNamesUnit(title, unit) || !title.trim() ? title : `${title} (${unit})`));
        }
    }
    return out;
}

/**
 * Whether a headline or deck already names an axis title: its words appear in it, and so does its
 * unit in brackets, as a word that starts with it (“Population (m)” in “Population, millions, 2023”;
 * not “People (million)” in “People displaced across borders”).
 */
export function alreadyNamed(title: string, said: string, tickUnit?: string): boolean {
    const parenthetical = trailingParenthetical(title);
    const unit = parenthetical?.inner.trim().toLowerCase();
    const bare = (parenthetical ? parenthetical.before : title).trim().toLowerCase();
    const text = said.toLowerCase();
    if (!bare || !text.includes(bare)) return false;
    // A unit the ruler prints on its ticks is named there.
    if (unit && tickUnit && tickUnit.trim().toLowerCase() === unit) return true;
    return !unit || text.split(/[^\p{L}\p{N}%$€£]+/u).some((word) => word.startsWith(unit));
}

/** The unit an axis prints on its ticks, if it prints one. */
export function tickUnitOf(axis: { unit?: { text: string; where: string; unlessTitled?: boolean } } | undefined): string | undefined {
    // A unit the ticks carry only when untitled is the title's to say.
    return axis?.unit && axis.unit.where !== 'never' && !axis.unit.unlessTitled ? axis.unit.text : undefined;
}

/** Whether an axis draws anything at all: its labels, its rule, its ticks or its grid. */
function axisDrawn(axis: DesignDecisions['axes']['x']): boolean {
    return !axis || axis.label.show !== false || axis.domain.show || axis.ticks.show || axis.grid.show;
}

/** A title written as a column name (`yoy_change`, `unitPrice`), which reads as code in a deck. */
function codeLike(title: string): boolean {
    const bare = trailingParenthetical(title)?.before ?? title;
    return /_/.test(bare) || /[a-z][A-Z]/.test(bare);
}

/**
 * Where each axis title the house moves into the deck goes, once its text is known. A fixed rule:
 *
 * - The author wrote a deck: it is the author's, and nothing is appended to it. A drawn axis keeps
 *   its title; an axis that is not drawn (its values printed on the marks) drops it, and only its
 *   unit goes after the deck where nothing else on the chart states it (`deckUnitOnly`).
 * - No deck: one title becomes it — the measure's, y where both axes measure. It stays on a drawn
 *   axis where it reads as a column name or runs past one line of `room`. Other titles stay on their
 *   axes where these are drawn, and are dropped where not: only one axis is ever named in the deck,
 *   so a deck never names axes by letter ("X: …; Y: …").
 *
 * The author decides the rest: a title they do not want is hidden on its encoding, and one they
 * want in the deck they write there.
 */
export function settleDeckTitles(
    axes: DesignDecisions['axes'],
    titles: Record<'x' | 'y', string | null | undefined>,
    context: { authored?: string; room: number; fits?: (title: string) => number },
): DesignDecisions['axes'] {
    const moving = (['x', 'y'] as const).filter((channel) => {
        const title = axes[channel]?.title;
        return title?.show && title.placement === 'subtitle' && typeof titles[channel] === 'string' && titles[channel]!.trim();
    });
    if (!moving.length) return axes;
    const authored = Boolean(context.authored?.trim());
    const measures = moving.filter((channel) => axes[channel]!.role === 'measure');
    const chosen = measures.includes('y') ? 'y' : measures[0] ?? (moving.includes('y') ? 'y' : moving[0]);
    const out = { ...axes };
    for (const channel of moving) {
        const axis = axes[channel]!;
        const title = titles[channel]!;
        const drawn = axisDrawn(axis);
        const onAxis = authored ? drawn
            : channel !== chosen ? drawn
                : drawn && (codeLike(title) || (context.fits ? context.fits(title) > context.room : false));
        if (onAxis) {
            const { placement: _placement, unlessNamed: _unlessNamed, axisPlacement, ...rest } = axis.title;
            out[channel] = { ...axis, title: { ...rest, ...(axisPlacement ? { placement: axisPlacement } : {}) } };
        } else if (authored) {
            out[channel] = { ...axis, title: { ...axis.title, deckUnitOnly: true } };
        } else if (channel !== chosen) {
            out[channel] = { ...axis, title: { ...axis.title, show: false } };
        }
    }
    return out;
}

/**
 * What an axis title the house moves into the deck adds to it: the whole title, its unit alone, or
 * nothing. Nothing where the headline or deck already says it word for word (where the house asks
 * that be checked); a unit alone where the axis was settled to carry only its unit, and nothing
 * else on the chart — its ticks, its printed values, the author's deck — states it.
 */
export function deckShare(
    title: string, channel: 'x' | 'y', design: DesignDecisions, said: { headline?: string; authored?: string },
): { title: string } | { unit: string } | undefined {
    const axis = design.axes[channel];
    if (axis?.title.placement !== 'subtitle') return undefined;
    if (axis.title.deckUnitOnly) {
        const unit = (trailingParenthetical(title)?.inner ?? axis.title.unit)?.trim();
        if (!unit) return undefined;
        const lower = unit.toLowerCase();
        const labels = design.dataLabels;
        const shown = [tickUnitOf(axis), labels.show ? labels.unit : undefined,
            labels.show && unit === '%' && /%$/.test(labels.format ?? '') ? '%' : undefined];
        if (shown.some((u) => u?.trim().toLowerCase() === lower)) return undefined;
        const words = (said.authored ?? '').toLowerCase().split(/[^\p{L}\p{N}%$€£°]+/u);
        return words.includes(lower) ? undefined : { unit };
    }
    const unlessNamed = axis.title.unlessNamed;
    const named = [unlessNamed === 'deck' ? undefined : said.headline, said.authored].filter(Boolean).join(' ');
    if (unlessNamed && alreadyNamed(title, named, tickUnitOf(axis))) return undefined;
    return { title };
}

/**
 * The deck the theme writes from the author's and what each axis adds: a unit alone goes after the
 * author's deck in brackets; whole titles follow it, named by axis when both axes add one.
 */
export function composeDeck(
    authored: string | undefined, shares: Partial<Record<'x' | 'y', Array<ReturnType<typeof deckShare>>>>,
): string | undefined {
    const units = new Set<string>();
    const titles: Array<['x' | 'y', string[]]> = [];
    for (const channel of ['x', 'y'] as const) {
        const own = new Set<string>();
        for (const share of shares[channel] ?? []) {
            if (share && 'unit' in share) units.add(share.unit);
            else if (share) own.add(share.title);
        }
        if (own.size) titles.push([channel, [...own]]);
    }
    if (!titles.length && !units.size) return authored;
    const base = authored && units.size ? `${authored} (${[...units].join(', ')})` : authored;
    const labels = titles.map(([channel, names]) => `${titles.length > 1 ? `${channel.toUpperCase()}: ` : ''}${names.join(', ')}`);
    return [base ?? '', ...labels].filter(Boolean).join('; ');
}

/** The deck the theme writes: the author's, then what each axis title it keeps in the deck adds to it. */
function deckText(inputs: TitlePlanInputs): string | undefined {
    const authored = inputs.title?.subtitle?.join(' ');
    if (!inputs.themed) return authored;
    const printed = printedAxisTitles(inputs);
    const said = { headline: inputs.title?.text, authored };
    const shares: Partial<Record<'x' | 'y', Array<ReturnType<typeof deckShare>>>> = {};
    for (const channel of ['x', 'y'] as const) {
        // A unit nothing else on the chart carries goes after the author's deck.
        const unitInDeck = inputs.design.axes[channel]?.unitInDeck;
        if (unitInDeck) shares[channel] = [{ unit: unitInDeck }];
        if (inputs.design.axes[channel]?.title.placement !== 'subtitle') continue;
        shares[channel] = [...(shares[channel] ?? []), ...[...new Set(printed[channel])].map((title) => deckShare(title, channel, inputs.design, said))];
    }
    return composeDeck(authored, shares);
}

/** The category labels beside the plot: as wide as the longest name, its padding and its tick. */
function labelGutter(inputs: TitlePlanInputs): number {
    const { structure, design, axisLabels, layout, rows } = inputs;
    const y = structure.y;
    const field = y?.derived ? undefined : y?.fields[0];
    const axis = design.axes.y;
    if ((!field && !y?.categories) || (y!.type !== 'nominal' && y!.type !== 'ordinal')) return 0;
    if (axis?.label.show === false || (axisLabels.y.angle ?? 0) !== 0) return 0;
    const names = [
        ...(field ? rows.map((row) => row?.[field]) : y!.categories!),
        ...layout.truncations.filter((truncation) => truncation.channel === 'y').map((truncation) => truncation.placeholder),
    ];
    let width = 0;
    for (const name of names) {
        if (name == null) continue;
        for (const line of String(name).split('\n')) width = Math.max(width, textPx(line, axisLabels.y.fontSize));
    }
    const limit = axisLabels.y.limit ?? 180;
    if (limit > 0) width = Math.min(width, limit);
    const ticks = axis?.ticks.show === false ? 0 : Math.max(0, axis?.ticks.size ?? 5);
    return width + Math.max(0, axis?.label.padding ?? 2) + ticks;
}

/**
 * The width of the block a chart's title and rules span: the plot, or the views of a chart of
 * several, widened a little for their axes, plus the category labels beside them. A title spans
 * at least the canvas the theme sizes to (`toCanvas`); a rule closes only what is drawn.
 */
export function chartBlock(inputs: TitlePlanInputs, toCanvas = true): number | undefined {
    const { structure, design, layout, plot, rows } = inputs;
    const field = structure.x?.derived ? undefined : structure.x?.fields[0];
    const bands = layout.xNominalCount > 0 && field ? new Set(rows.map((row) => row?.[field]).filter((v) => v != null)).size : 0;
    const plotWidth = Math.round((inputs.viewsWidth ?? (bands ? layout.xStep * bands : plot.width)) * 1.07);
    const canvas = canvasContentWidth(design.layout);
    const drawn = plotWidth + labelGutter(inputs) + (inputs.keysBeside ?? 0);
    const wrap = toCanvas && canvas ? inputs.wrap : undefined;
    const floor = !toCanvas ? 0
        : wrap ? Math.min(canvas, Math.max(wrap.minWidth, wrap.floor * canvas, drawn * Math.max(1, wrap.overhang))) : canvas;
    const block = Math.max(drawn, floor);
    return block && Number.isFinite(block) ? block : undefined;
}

/** The width keys beside the plot take, each edge with its offset from the plot, which a title may run over. */
export function keysBesideWidth(footprint: Array<{ orient: string; width: number }> | undefined, keyOffset: number): number {
    return (footprint ?? []).filter((edge) => edge.orient === 'left' || edge.orient === 'right')
        .reduce((sum, edge) => sum + edge.width + keyOffset, 0);
}

/**
 * Fit a chart's title to the block it sits over: the plot, or the views of a chart of several,
 * widened a little for their axes, plus the category labels beside them, and never narrower than
 * the canvas the theme sizes to.
 */
export function planTitle(inputs: TitlePlanInputs): TitlePlan | undefined {
    const { structure, design } = inputs;
    const whole = chartBlock(inputs);
    if (!whole) return undefined;
    // What sits beside the headline is not the headline's to use.
    const block = Math.max(1, whole - (inputs.beside?.start ?? 0) - (inputs.beside?.end ?? 0));
    // Measured as the glyphs draw, in every environment: a title is drawn with real metrics even where
    // a chart is compiled without a canvas.
    const measure = titleMeasures(design.title, design.font, tableTextMeasurer);
    // Cased before it is fitted: an upper-case headline is wider, and is broken where it will be drawn.
    const headlineText = applyTextCase(inputs.title?.text ?? structure.title ?? '', design.title.headline.textCase) || undefined;
    const headline = headlineText && headlineText.trim()
        ? fitHeadlineText(headlineText, block, design.title.headline.fontSize ?? 14, design.title.deck.fontSize ?? 11, measure.headline)
        : undefined;
    const deckRaw = deckText(inputs);
    const deck = deckRaw ? applyTextCase(deckRaw, design.title.deck.textCase) : deckRaw;
    const deckFit = deck && deck.trim() ? fitDeckText(deck, block, design.title.deck.fontSize ?? 11, measure.deck) : undefined;
    return { block, ...(headline ? { headline } : {}), ...(deck !== undefined ? { deck } : {}), ...(deckFit ? { deckFit } : {}) };
}

/** The widest line of a fitted title, headline or deck, as drawn. */
export function fittedTitleWidth(
    title: TitlePlan, headline: string | undefined, design: DesignDecisions, drawn?: { headline: number; deck: number },
): number {
    const measure = titleMeasures(design.title, design.font, tableTextMeasurer);
    const headlineSize = title.headline?.fontSize ?? drawn?.headline ?? design.title.headline.fontSize ?? 14;
    const deckSize = drawn?.deck ?? design.title.deck.fontSize ?? 11;
    const headlines = title.headline?.lines ?? (headline ? [applyTextCase(headline, design.title.headline.textCase)] : []);
    const decks = title.deckFit?.lines ?? (title.deck ? [title.deck] : []);
    return Math.max(0, ...headlines.map((line) => measure.headline(line, headlineSize)), ...decks.map((line) => measure.deck(line, deckSize)));
}

/**
 * Where a title centred over the plot goes: centred, where that keeps it within the drawing; else
 * moved the least that does — to the drawing's edge on the side it would run past — so it adds no
 * width the drawing does not have. Wider than the drawing, it is centred on the drawing. The move,
 * in px from centred over the plot; positions run from the plot's left edge, with `left` px of the
 * drawing before it and `right` px after it.
 */
export function nearestCentredShift(width: number, span: { left: number; plot: number; right: number }): number {
    const centre = span.plot / 2;
    const low = -span.left;
    const high = span.plot + span.right;
    const half = width / 2;
    if (width >= high - low) return Math.round((low + high) / 2 - centre);
    if (centre + half > high) return Math.round(high - half - centre);
    if (centre - half < low) return Math.round(low + half - centre);
    return 0;
}

/** The plot's height once the fitted title's extra lines are taken out of it. */
export function heightAfterTitle(height: number, title: TitlePlan | undefined): number {
    let out = height;
    if (title?.headline?.lines) out = plotHeightAfter(out, title.headline.taken);
    if (title?.deckFit) out = plotHeightAfter(out, title.deckFit.taken);
    return out;
}

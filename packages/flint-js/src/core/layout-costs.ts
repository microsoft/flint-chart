// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * What layout decisions cost the reader, on one scale across the planner, so a choice in one part
 * can be weighed against one in another. One point is a change a reader notices and reads past with
 * a little effort — keys moved off the edge their house sets them on, a title two sizes down.
 *
 * The plot's own sizing — its bands, labels and stretch within the room it is given — prices its
 * choices on its own and is not read here: what is around the chart is weighed against the room
 * it leaves, not against how the plot fills it.
 */
export const LAYOUT_COSTS = {
    /**
     * The canvas fit's edits, gentlest first: what each costs the reader as a change to the chart
     * as planned. Their order is the order a reader would least notice them in.
     */
    edit: {
        /** Keys stay on the edge their house sets them on, in one row. */
        keysRowOnEdge: 0.3,
        /** Long key names wrap onto lines; the keys stay where they are. */
        names: 0.4,
        /** Long names down the y axis wrap onto a second line. */
        rowNames: 0.4,
        /** The axis labels a size down, and more the smaller they get, per share of their size given up. */
        labels: 0.3,
        labelsPerShare: 0.6,
        /** Key names held narrower still. */
        namesNarrow: 0.05,
        /** The headline and deck one size down. */
        title: 0.5,
        /** One key moved to another edge, the others where they stand. */
        keyMoved: 0.6,
        /** Keys moved to an edge their house does not set them on. */
        keysOtherEdge: 0.75,
        /** The headline and deck two sizes down. */
        titleDeep: 1,
        /** A smaller plot: this, and more the smaller it gets, per share of its size given up. */
        plot: 1,
        plotPerShare: 3,
    },
    /**
     * What a fit's result still costs in reading — how near its shape, its balance and its scale
     * stand to their limits, from 0 to 1 — weighed against its edit. No more than the smallest step
     * between two kinds of edit, so it chooses among edits alike, never a larger edit over a gentler one.
     */
    reading: 0.1,
    /** Where keys stand, and how several share an edge. */
    keys: {
        /** A key moved off its preferred edge, to the left, or to an edge its house did not rank. */
        otherEdge: 0.25,
        leftEdge: 0.45,
        unrankedEdge: 0.75,
        /**
         * A key's title set against the house's stated position. Where the house states none, either
         * seat costs nothing: the title stays on its entries' line where the row holds it, a line saved.
         */
        offSeat: 0.3,
        quietInlineTop: 0,
        /**
         * A row of keys where some titles stand above and others do not: one key reads as wrapped
         * and the other not, so a row seats its titles alike, or the keys stack.
         */
        mixedSeats: 1.2,
        /**
         * Several keys too wide to stand at the house's anchor, which moves them (`keys-anchor-moved`).
         * Less than a key moved to another edge: keys standing apart are worse than a moved anchor.
         */
        offAnchor: 0.2,
        /** Keys standing against the house's stated arrangement. */
        offArrangement: 0.6,
        /** Each extra row of keys above or below the plot, where the house did not ask for a stack. */
        stackedRow: 0.5,
        /** Each edge beyond the first that holds keys: keys split across edges are read in two places. */
        extraEdge: 0.3,
        /** Keys running past their edge's budget, per share past it: across the plot, beside it. */
        overflowAcross: 20,
        overflowBeside: 4,
        /** The share of its edge's budget the keys take. */
        edgeShare: 0.15,
    },
    /** How a key's entries are set: their columns, widths and line breaks. */
    keyEntries: {
        /** Entries running past their budget, per share past it: in height; in width across the plot, beside it. */
        overflowHeight: 10,
        overflowAcross: 10,
        overflowBeside: 2,
        /** The share of the room the entries' width takes: across the plot, beside it. */
        widthAcross: 0.12,
        widthBeside: 1,
        /** A name broken onto a second line, and each line past the second, on average over the names. */
        wrapped: 0.6,
        extraLine: 1.4,
        /** How unevenly the names fill their columns. */
        imbalance: 0.25,
        /** The share of a name cut, on average, and any cut at all. */
        cut: 4,
        anyCut: 0.25,
        /** The share of the height budget a row of entries takes above or below the plot. */
        rowHeight: 0.6,
        /** Each column, so the fewest that hold win a tie. */
        column: 0.005,
    },
    /**
     * The first-layout search (`planLayout`): each layout it tries is worth the share of its canvas the
     * plot fills as shown, less what it costs the reader. Each part of the chart has a floor it must
     * stay readable at — the plot, its text, its key — costing a little above it and steeply below, so
     * no part is kept whole by making another unreadable. On the share-of-canvas scale, not the edits'.
     */
    search: {
        /** A plot's shorter side, as shown, under this many px is too small to read; the cost rises to `small` below it. */
        plotFloor: 100,
        small: 0.6,
        /** The host shrinking the drawing, per unit of shrink, down to the legible limit; and per unit below it. */
        shrink: 0.3,
        legible: 0.7,
        belowLegible: 1.5,
        /** Each key name cut short, and every name cut. */
        cutName: 0.02,
        allCut: 0.06,
        /** The canvas fit's edits a layout is drawn with. */
        names: 0.03,
        rowNames: 0.03,
        titleScale: 0.02,
        labelScale: 0.02,
        keyMoved: 0.04,
        /** Each axis whose labels the layout turns where the first layout kept them flat. */
        turned: 0.05,
        /**
         * The plot's shape, per unit of log-distance: past the range the author or house states
         * (`plotAspect`), or, where none is stated, moved from the first layout's past `shapeTolerance`.
         */
        shape: 0.25,
        shapeTolerance: 1.3,
        /**
         * The search stops at a layout only where its plot stands within this ratio of the first layout's
         * shape, a fifth: one squeezed further may still be kept, but only against today's layout.
         */
        shapeStop: 1.2,
        /** A plot within this ratio of its range still reads well enough for the search to stop at it. */
        shapeClean: 1.1,
        /** How much better than the layout on screen another must score to replace it on a resize. */
        hysteresis: 0.03,
        /**
         * A small multiple's panel: its shorter side's floor, as shown. Below it the cost rises at once, in
         * proportion to the shortfall, not gently as a single plot's does: a panel is there to show its
         * pattern beside the others, and one too small to show it reads as nothing.
         */
        panelFloor: 60,
        /**
         * A grid of panels reads best from as wide as it is tall to twice as wide (width ÷ height); its
         * shape past that costs `grid` per unit of log-distance, and each empty cell in its last row
         * `empty` per panel.
         */
        gridShape: [1, 2] as readonly [number, number],
        grid: 0.1,
        empty: 0.05,
        /**
         * Panels a layout leaves out — its grid capped at the rows its room holds — as a share of all of
         * them: data the reader never sees, which no gain in panel size makes up for.
         */
        dropped: 1,
        /** The most columns and rows a wrap the search tries may take. */
        mostColumns: 6,
        mostRows: 4,
    },
} as const;

/** The width, in px, at or under which key names count as held narrower still. */
export const NARROW_KEY_NAMES = 120;

import type { ChartInteractionResolver, StatedValue } from '../../core/interaction-semantics';
import type { ChartWarning } from '../../core/types';
import type { AnnotationDesign } from '../../core/theme/types';
import type { CanvasInteractionDef, ChartUpdatePresenter, InteractionContext } from '../../interactive/interactions';
import type { GeoLevelConfig, GeoPreProjection } from './navigation-geo';

export interface HoverStyle {
    fill?: string;
    fillOpacity?: number;
    opacity?: 'contrast' | 'spotlight';
    stroke?: string;
    strokeWidth?: number;
}

export interface SelectionStyle {
    strokeWidthMultiplier?: number;
    boundary?: 'contiguous-region';
}

export interface SelectionBoundaryStyle {
    color: string;
    width: number;
    opacity: number;
    haloColor: string;
    haloWidth: number;
    haloOpacity: number;
}

export interface ContinuousColorFocusStyle {
    mutedFill: string;
    boundaryWidth: number;
    boundaryOpacity: number;
    haloWidth: number;
    haloOpacity: number;
}

export interface VegaNavigationAxis {
    scale: string;
    signal: string;
    /** `geo` axes share one projection-extent signal instead of a scale domain. */
    type: 'linear' | 'log' | 'time' | 'utc' | 'geo';
}

export interface VegaReorderAxis {
    axis: 'x' | 'y';
    field: string;
    includeConnectiveMarks?: boolean;
    markTypes?: readonly string[];
    scale: string;
    signal: string;
}

export interface VegaAxisTarget {
    axis: 'x' | 'y';
    field: string;
    type: string;
}

export interface VegaInteractionPlan {
    fields: readonly string[];
    /** The fields that say what an element is about, which hold across changes of data. Empty names rows by their whole key. */
    identityFields?: readonly string[];
    /** Fields typed as names of things, which join the identity where each tells the drawn rows apart. */
    identityCandidates?: readonly string[];
    /** The field on a position axis whose values come in an order, which a first paint follows. */
    orderField?: string;
    /** Set when the chart mounted in its empty state and its first paint is still to be shown: how it is revealed. */
    reveal?: { readonly by?: string };
    /** The channel each mark type draws its value along, which a first paint builds it along. */
    valueChannels?: Partial<Record<string, 'x' | 'y' | 'theta' | 'radius'>>;
    /** Whether lines and areas take a clip a first paint can reveal them through. */
    revealPaths?: boolean;
    /**
     * For a chart whose template shapes its rows at assembly (a radar's positions, spokes and rings):
     * every inline dataset the chart draws for these rows, by name, compiled again. Absent when the
     * input's rows land in a dataset of their own, which `set-data` replaces directly. Null when the
     * rows change which datasets the chart draws, so they cannot be swapped into the mounted chart.
     */
    reshapeRows?: (rows: readonly Record<string, unknown>[] | undefined) => Readonly<Record<string, readonly Record<string, unknown>[]>> | null;
    /** Whether the chart's title is held in place while a change moves. */
    titleMotion?: boolean;
    /** The continuous scales whose axes carry their ticks across a change. */
    tickAxes?: readonly string[];
    /** Whether the chart is one view whose plot the top-level size sets, so a change can hold the room around it; a facet or concatenation lays out its own. */
    plotRoom?: boolean;
    /** The axes whose room a change holds and moves between resting layouts. */
    axisExtents?: readonly import('./scene-motion').AxisExtent[];
    /** The continuous scales a transition moves the domain of. */
    movingScales?: readonly import('./scene-motion').MovingScale[];
    /** The chart's sizes a transition moves when its data changes them. */
    movingSizes?: readonly import('./scene-motion').MovingSize[];
    /** What a mark's value states beside the chart's own columns. */
    value?: StatedValue;
    sourceRecords: readonly Record<string, unknown>[];
    provenanceFields: readonly string[];
    temporalProvenanceFields: readonly string[];
    rangeProvenance: readonly { field: string; startField: string; endField: string }[];
    /** True when every rendered datum carries its source row's position, so provenance is a lookup. */
    rowIndexed?: boolean;
    categoryField?: string;
    seriesField?: string;
    groupHoverEmphasis?: InteractionContext['groupHoverEmphasis'];
    resolveGroupValue?: InteractionContext['resolveGroupValue'];
    legendFields?: Readonly<Record<string, string>>;
    /** Continuous legend scales held through hides; each follows the rows the chart is given. */
    legendDomains?: readonly LegendDomain[];
    axisFields?: Partial<Record<'x' | 'y', { field: string; type: string }>>;
    indexAxis?: 'x' | 'y';
    axisTargets?: Readonly<Record<string, VegaAxisTarget>>;
    rangeLegendChannels?: readonly string[];
    annotationMarkType?: string;
    /** The compiled spec carries the semantic selection stores. */
    semanticStores?: boolean;
    dimOpacity: number;
    renderHoverStyles?: Readonly<Record<string, HoverStyle>>;
    renderSelectionStyles?: Readonly<Record<string, SelectionStyle>>;
    selectionBoundary?: Readonly<SelectionBoundaryStyle>;
    continuousColorFocus?: Readonly<ContinuousColorFocusStyle>;
    /** The house's accent and note text, for the annotation overlays. */
    annotationDesign?: Readonly<AnnotationDesign>;
    navigationChannels?: readonly ('x' | 'y')[];
    /** Navigation moves a cartographic projection's extent rather than scale domains. */
    geoNavigation?: boolean;
    /** Runtime detail levels a projected chart swaps as the zoom crosses their thresholds. */
    geoLevels?: GeoLevelConfig;
    /** The projection a pre-projected base map was built with; the chart itself draws with identity. */
    geoPreProjection?: GeoPreProjection;
    /** The dataset a single-level map reads its focus and region viewports from (set once compiled). */
    geoFocusSource?: string;
    /** The map's World Bank boundaries follow the zoom from coarse to medium (set once compiled). */
    geoDetail?: boolean;
    /** Polar templates realize the primary X brush as an angular sector. */
    angularXBrush?: boolean;
    navigationAxes?: Partial<Record<'x' | 'y', VegaNavigationAxis>>;
    /** Unambiguous existing Cartesian scales available to external overlays. */
    overlayScales?: Partial<Record<'x' | 'y' | 'color', string>>;
    /** On a map, the signal holding its live projection, through which overlays and regions placed by longitude and latitude are drawn. */
    overlayProjectionSignal?: string;
    /** Mutable compiled inline source used by `set-data`. */
    mutableDataSource?: string;
    /** Whether the plan for these rows (the input's, where none are given) is a chart built differently from this one, so they cannot be swapped in. */
    rebuildsFor?: (rows: readonly Record<string, unknown>[] | undefined) => boolean;
    /** Takes the rows the chart holds once a change leaves it rows it is not built for; the chart then keeps what it drew. */
    onRebuild?: (rows: readonly Record<string, unknown>[] | undefined) => void;
    /** The rows the chart shows while no update sets others. */
    initialDataRows?: readonly Record<string, unknown>[];
    /** The rows the chart is built showing, where a filter's first rows are not `initialDataRows`. */
    drawnDataRows?: readonly Record<string, unknown>[];
    /** Brings host rows into the compiled data's form: folded and aggregated as the encodings ask, temporal values as the compiler writes them. */
    prepareDataRows?: (rows: readonly Record<string, unknown>[]) => readonly Record<string, unknown>[];
    /** A value of a temporal field as the compiled data holds it, read the way the input rows are. */
    temporalValue?: (field: string, value: unknown) => unknown;
    /**
     * Cuts the current rows (`set-data` rows, or the input rows when none) to the category window.
     * Returns the same array while neither the rows nor the window change.
     */
    windowDataRows?: (rows: readonly Record<string, unknown>[] | undefined) => readonly Record<string, unknown>[];
    /** What the plan for the current rows sets on the mounted chart; the chart then counts as drawing that plan. */
    layoutFor?: (rows: readonly Record<string, unknown>[] | undefined) => RowsLayout;
    reorderAxis?: VegaReorderAxis;
    reorderAxes?: readonly VegaReorderAxis[];
    resolve?: ChartInteractionResolver;
    presentUpdate?: ChartUpdatePresenter;
    /** The canvas interactions the chart admitted; the runtime mounts these, not the requested list. */
    interactions?: readonly CanvasInteractionDef[];
    /** One warning per spec interaction the chart could not honour and dropped. */
    warnings?: readonly ChartWarning[];
}

/**
 * A continuous legend's scale, held to the rows the chart is given so a hide does not shrink the
 * legend under the reader, and moved to new rows when the chart is given them.
 */
export interface LegendDomain {
    readonly channel: string;
    readonly field: string;
    /** The scale runs from the largest value to the smallest. */
    readonly descending: boolean;
    /** The signal that holds the domain, once the chart is compiled. */
    readonly signal?: string;
}

/** The values a plan sets on a mounted chart built the same way. */
export interface RowsLayout {
    readonly signals: Readonly<Record<string, unknown>>;
    readonly width?: number;
    readonly height?: number;
    readonly padding?: unknown;
    /** Whether a value changed that Vega reads on enter only. */
    readonly enter?: boolean;
}

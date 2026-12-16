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
    initialDataRows?: readonly Record<string, unknown>[];
    /** Brings host rows into the compiled data's form: folded and aggregated as the encodings ask, temporal values as the compiler writes them. */
    prepareDataRows?: (rows: readonly Record<string, unknown>[]) => readonly Record<string, unknown>[];
    /** A value of a temporal field as the compiled data holds it, read the way the input rows are. */
    temporalValue?: (field: string, value: unknown) => unknown;
    /**
     * Cuts the current rows (`set-data` rows, or the input rows when none) to the category window.
     * Returns the same array while neither the rows nor the window change.
     */
    windowDataRows?: (rows: readonly Record<string, unknown>[] | undefined) => readonly Record<string, unknown>[];
    /** Signal values the current rows call for, such as the band step the layout picks for them. */
    dataSignals?: (rows: readonly Record<string, unknown>[] | undefined) => Record<string, number>;
    reorderAxis?: VegaReorderAxis;
    reorderAxes?: readonly VegaReorderAxis[];
    resolve?: ChartInteractionResolver;
    presentUpdate?: ChartUpdatePresenter;
    /** The canvas interactions the chart admitted; the runtime mounts these, not the requested list. */
    interactions?: readonly CanvasInteractionDef[];
    /** One warning per spec interaction the chart could not honour and dropped. */
    warnings?: readonly ChartWarning[];
}
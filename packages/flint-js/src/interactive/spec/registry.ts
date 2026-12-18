import { INTERACTION_PRESET_REQUIREMENTS, INTERACTION_PRESET_TYPES, type InteractionCapability, type InteractionPresetType } from '../../core/interaction-spec';
import {
    accessibleNavigation,
    axisHighlight,
    brushAngle,
    brushX,
    brushY,
    brushZoom,
    clickAnnotate,
    clickGroupFocus,
    clickHighlight,
    contextActivate,
    doubleActivate,
    dragReorder,
    hoverGroupFocus,
    inspect,
    inspectIndex,
    lassoSelect,
    legendToggle,
    linkedBrush,
    longPress,
    navigate,
    select,
    type InteractionDef,
} from '../interactions';
import { filterControls } from '../filter-controls';
import { playback } from '../playback';
import { contextMenu } from '../context-menu';
import type { InteractionPresetOptions } from './types';
import { INTERACTION_PRESET_OPTIONS, type InteractionPresetOption } from './preset-options';
import { INTERACTION_RESET_GESTURES, NAVIGATION_RESET, NO_RESET, SELECTION_RESET, type InteractionResetGesture } from '../reset';

const ANY_RESET: readonly InteractionResetGesture[] = INTERACTION_RESET_GESTURES;
/** Presets that retain nothing have no reset to speak of. */
const NEVER: readonly InteractionResetGesture[] = [];

export type { InteractionCapability } from '../../core/interaction-spec';

/** The gesture a preset captures; `drag` presets conflict with `navigate` when pan is on. */
export type InteractionGestureFamily =
    | 'click'
    | 'hover'
    | 'drag'
    | 'navigate'
    | 'inspect'
    | 'context'
    | 'long-press'
    | 'double'
    | 'keyboard'
    | 'widget';

export interface InteractionPresetDefinition<T extends InteractionPresetType = InteractionPresetType> {
    readonly type: T;
    readonly label: string;
    readonly description: string;
    readonly gesture: InteractionGestureFamily;
    /** Options the factory needs but cannot default; the resolver reports a missing one by name. */
    readonly requiredOptions?: readonly (keyof InteractionPresetOptions[T] & string)[];
    /** Reset gestures this preset can honour; empty when it retains nothing. */
    readonly supportedReset: readonly InteractionResetGesture[];
    /** The list the factory applies when `reset` is absent; a test keeps it equal to the factory's. */
    readonly defaultReset: readonly InteractionResetGesture[];
    create(options: InteractionPresetOptions[T]): InteractionDef;
}

/**
 * The registry behind `interaction_spec.presets`: one entry per preset type,
 * mapping the JSON name to the factory that code calls today. The mapped type
 * makes a missing or extra name a compile error.
 */
export const INTERACTION_PRESETS: { readonly [T in InteractionPresetType]: InteractionPresetDefinition<T> } = {
    'click-highlight': {
        type: 'click-highlight',
        label: 'Click highlight',
        description: 'Click a mark, legend item, or discrete axis label to emphasise it and mute the rest.',
        gesture: 'click',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: clickHighlight,
    },
    'axis-highlight': {
        type: 'axis-highlight',
        label: 'Axis highlight',
        description: 'Hover or click a discrete axis label to emphasise its category.',
        gesture: 'click',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: axisHighlight,
    },
    'click-group-focus': {
        type: 'click-group-focus',
        label: 'Click group focus',
        description: 'Click a mark to emphasise every mark that shares its group.',
        gesture: 'click',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: clickGroupFocus,
    },
    'hover-group-focus': {
        type: 'hover-group-focus',
        label: 'Hover group focus',
        description: 'Hover a mark to preview its group; leaving the mark restores the chart.',
        gesture: 'hover',
        requiredOptions: ['groupBy'],
        supportedReset: NEVER,
        defaultReset: NEVER,
        create: hoverGroupFocus,
    },
    'click-annotate': {
        type: 'click-annotate',
        label: 'Click annotate',
        description: 'Click a mark to pin an annotation on it.',
        gesture: 'click',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: clickAnnotate,
    },
    'select': {
        type: 'select',
        label: 'Rectangle select',
        description: 'Drag a rectangle to emphasise the marks inside it.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: select,
    },
    'lasso-select': {
        type: 'lasso-select',
        label: 'Lasso select',
        description: 'Draw a freehand region to emphasise the marks inside it.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: lassoSelect,
    },
    'brush-x': {
        type: 'brush-x',
        label: 'Brush x',
        description: 'Drag an interval along x; a stateful brush stays editable after the drag.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: brushX,
    },
    'brush-y': {
        type: 'brush-y',
        label: 'Brush y',
        description: 'Drag an interval along y; a stateful brush stays editable after the drag.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: brushY,
    },
    'brush-angle': {
        type: 'brush-angle',
        label: 'Brush angle',
        description: 'Drag an angular sector on a polar chart such as a pie, donut, rose, or radar.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: brushAngle,
    },
    'brush-zoom': {
        type: 'brush-zoom',
        label: 'Brush zoom',
        description: 'Drag a rectangle to zoom the viewport to it.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: ['double-click', 'escape'],
        create: brushZoom,
    },
    'linked-brush': {
        type: 'linked-brush',
        label: 'Linked brush',
        description: 'Brush marks and emphasise every mark that shares their group, across views.',
        gesture: 'drag',
        requiredOptions: ['groupBy'],
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: linkedBrush,
    },
    'legend-toggle': {
        type: 'legend-toggle',
        label: 'Legend toggle',
        description: 'Click a legend item to hide or restore its series.',
        gesture: 'click',
        supportedReset: ANY_RESET,
        defaultReset: NO_RESET,
        create: legendToggle,
    },
    'context-activate': {
        type: 'context-activate',
        label: 'Context activate',
        description: 'Right-click a mark; emits the event for the host and applies no built-in update.',
        gesture: 'context',
        supportedReset: NEVER,
        defaultReset: NEVER,
        create: contextActivate,
    },
    'long-press': {
        type: 'long-press',
        label: 'Long press',
        description: 'Hold on a mark to emphasise it; the touch equivalent of a context request.',
        gesture: 'long-press',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: longPress,
    },
    'double-activate': {
        type: 'double-activate',
        label: 'Double activate',
        description: 'Double-click a mark to emphasise it.',
        gesture: 'double',
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: doubleActivate,
    },
    'inspect': {
        type: 'inspect',
        label: 'Inspect',
        description: 'Move the pointer to read values with x, y, or xy guides.',
        gesture: 'inspect',
        supportedReset: NEVER,
        defaultReset: NEVER,
        create: inspect,
    },
    'inspect-index': {
        type: 'inspect-index',
        label: 'Inspect index',
        description: 'Move along one axis to read every series at that position.',
        gesture: 'inspect',
        supportedReset: ANY_RESET,
        defaultReset: ['escape'],
        create: inspectIndex,
    },
    'navigate': {
        type: 'navigate',
        label: 'Navigate',
        description: 'Drag to pan, wheel or pinch to zoom, and a reset gesture to return to the full frame.',
        gesture: 'navigate',
        supportedReset: ANY_RESET,
        defaultReset: NAVIGATION_RESET,
        create: navigate,
    },
    'drag-reorder': {
        type: 'drag-reorder',
        label: 'Drag reorder',
        description: 'Drag a mark or an axis label to reorder the categories.',
        gesture: 'drag',
        supportedReset: ANY_RESET,
        defaultReset: NO_RESET,
        create: dragReorder,
    },
    'accessible-navigation': {
        type: 'accessible-navigation',
        label: 'Accessible navigation',
        description: 'Tab into the chart and walk its titles, axes, legends, headers, series, and marks with the keyboard; each step announces what the element is and what it represents.',
        gesture: 'keyboard',
        supportedReset: NEVER,
        defaultReset: NEVER,
        create: accessibleNavigation,
    },
    'filter-controls': {
        type: 'filter-controls',
        label: 'Filter controls',
        description: 'Checkboxes, a range, or a switch beside the chart narrow the rows it shows, or highlight them.',
        gesture: 'widget',
        supportedReset: NEVER,
        defaultReset: NEVER,
        create: filterControls,
    },
    'playback': {
        type: 'playback',
        label: 'Playback',
        description: 'A play and pause button and a scrubber under the chart step it through one field\'s values, one at a time.',
        gesture: 'widget',
        requiredOptions: ['field'],
        supportedReset: NEVER,
        defaultReset: NEVER,
        create: playback,
    },
    'context-menu': {
        type: 'context-menu',
        label: 'Context menu',
        description: 'Pick marks with a rectangle, lasso, brush, click, right-click, or long press; a menu of host actions opens beside them, and picking one emits the action with the marks.',
        gesture: 'widget',
        requiredOptions: ['items'],
        supportedReset: ANY_RESET,
        defaultReset: SELECTION_RESET,
        create: contextMenu,
    },
};

/** A registry entry without its factory: what a catalogue or an agent needs to choose. */
export interface InteractionPresetSummary {
    readonly type: InteractionPresetType;
    readonly label: string;
    readonly description: string;
    readonly requires: readonly InteractionCapability[];
    readonly gesture: InteractionGestureFamily;
    readonly requiredOptions?: readonly string[];
    readonly supportedReset: readonly InteractionResetGesture[];
    readonly defaultReset: readonly InteractionResetGesture[];
    /** The options the preset accepts under `options`. */
    readonly options: readonly InteractionPresetOption[];
}

export function listInteractionPresets(): readonly InteractionPresetSummary[] {
    return INTERACTION_PRESET_TYPES.map((type) => {
        const definition = INTERACTION_PRESETS[type] as InteractionPresetDefinition;
        return {
            type,
            label: definition.label,
            description: definition.description,
            requires: INTERACTION_PRESET_REQUIREMENTS[type],
            gesture: definition.gesture,
            supportedReset: definition.supportedReset,
            defaultReset: definition.defaultReset,
            ...(definition.requiredOptions ? { requiredOptions: definition.requiredOptions } : {}),
            options: INTERACTION_PRESET_OPTIONS[type],
        };
    });
}

import type { ChartAssemblyInput, ChartWarning } from '../core/types';
import type { ExternalInteractionDef, InteractionDef, TransitionOption } from './interactions';
import {
    PLAY_INTERVAL_MS,
    encodedFields,
    filterControls,
    isFilterControls,
    sameFilterValue,
    type FilterControlsDef,
    type FilterControlsPayload,
    type FilterControlsRuntime,
    type FilterPlacement,
    type PlaybackSettings,
} from './filter-controls';
import { validateTransition } from './transition';

export interface PlaybackOptions extends TransitionOption {
    id?: string;
    /** The field whose values the chart shows one at a time. A play and pause button steps through them in their own order: by time or number where they have one, else as the data lists them. */
    field: string;
    /** Milliseconds each value takes while playing; the chart moves to the next value over that time, at one speed. Defaults to 1000. */
    interval?: number;
    /** After the last value, hold it one interval and start over from the first. Defaults to false: playing stops at the last value. */
    loop?: boolean;
    /** What the axes do across the values. `shared` plans them once for every value, so a mark's position compares from one value to the next; `independent` plans them for the value shown. Defaults to `shared`. */
    axes?: 'shared' | 'independent';
    /** The value shown when the chart mounts. Defaults to the first. */
    initial?: string | number | boolean;
    /** The name beside the control. Defaults to the field's name. */
    label?: string;
    /** Defaults to `auto`. */
    placement?: FilterPlacement;
    /** False draws nothing; the host draws its own control and steps the field through `dispatch`. Defaults to true. */
    render?: boolean;
}

/** What `dispatch(id, payload)` accepts: the value to show, or a reset to the value the chart mounted with. */
export type PlaybackPayload =
    | { readonly value: unknown }
    | { readonly reset: true };

export interface PlaybackDef extends ExternalInteractionDef<PlaybackPayload | FilterControlsPayload> {
    readonly preset: 'playback';
    readonly filterControls: FilterControlsRuntime;
    readonly playback: PlaybackSettings;
}

const AXES = ['shared', 'independent'] as const;

/**
 * Plays one field: the chart shows one of its values at a time, and a timer steps through them.
 * Each step is the change a reader makes by moving the control, so it travels the filter path:
 * the rows of that value are swapped in, and the chart compiles knowing the field holds versions
 * of the same marks.
 */
export function playback(options: PlaybackOptions): PlaybackDef {
    const id = options?.id ?? 'playback';
    const name = `playback "${id}"`;
    if (!options || typeof options.field !== 'string' || options.field === '') {
        throw new Error(`${name}: "field" must name the field to play.`);
    }
    const { field, interval = PLAY_INTERVAL_MS, loop = false, axes = 'shared', initial } = options;
    if (typeof interval !== 'number' || !Number.isFinite(interval) || interval <= 0) {
        throw new Error(`${name}: "interval" must be a positive number of milliseconds.`);
    }
    if (typeof loop !== 'boolean') throw new Error(`${name}: "loop" must be true or false.`);
    if (!AXES.includes(axes)) throw new Error(`${name}: "axes" must be "shared" or "independent".`);
    validateTransition(name, options.transition);
    const base = filterControls({
        id,
        fields: [{ field, widget: 'select', all: false, ...(options.label !== undefined ? { label: options.label } : {}) }],
        mode: 'filter',
        ...(options.placement !== undefined ? { placement: options.placement } : {}),
        ...(options.render !== undefined ? { render: options.render } : {}),
        ...(initial !== undefined ? { initial: { [field]: { in: [initial] } } } : {}),
        ...(options.transition !== undefined ? { transition: options.transition } : {}),
    });
    return {
        ...base,
        preset: 'playback',
        playback: { field, interval, loop, axes },
        handle(payload, context) {
            if (payload && typeof payload === 'object' && 'value' in payload && !('field' in payload)) {
                return base.handle({ field, value: { in: [payload.value] } }, context);
            }
            if (payload && typeof payload === 'object' && ('reset' in payload || 'filters' in payload || 'field' in payload)) {
                return base.handle(payload, context);
            }
            throw new Error(`${name}: expected { value } or { reset: true }.`);
        },
    };
}

export function isPlayback(interaction: InteractionDef): interaction is PlaybackDef {
    return isFilterControls(interaction) && interaction.playback !== undefined;
}

/** What each playback definition plays, in list order. */
export function playedFields(interactions: readonly InteractionDef[]): PlaybackSettings[] {
    return interactions.filter(isPlayback).map((definition) => definition.playback);
}

export interface PlaybackAdmission {
    /** The definitions the chart keeps, in their original order. */
    readonly admitted: readonly InteractionDef[];
    /** One warning per dropped spec entry. */
    readonly warnings: readonly ChartWarning[];
}

const DROPPED = 'The interaction was dropped.';

function heldBy(definition: FilterControlsDef, field: string): boolean {
    if (definition.playback) return definition.playback.field === field;
    return (definition.filterControls.options.fields ?? [])
        .some((entry) => (typeof entry === 'string' ? entry : entry.field) === field);
}

/**
 * Decide which playback definitions a chart and its data can honour: the field must have values
 * to step through, one value must leave the marks something to draw, and no earlier control may
 * hold the field. A spec entry that fails is dropped with a warning; a definition made in code throws.
 */
export function admitPlayback(input: ChartAssemblyInput, interactions: readonly InteractionDef[]): PlaybackAdmission {
    const rows = input.data?.values ?? [];
    const chartType = input.chart_spec?.chartType ?? 'this chart';
    const channels = encodedFields(input);
    const warnings: ChartWarning[] = [];
    const admitted: InteractionDef[] = [];
    for (const interaction of interactions) {
        if (!isPlayback(interaction)) {
            admitted.push(interaction);
            continue;
        }
        const { field } = interaction.playback;
        const reject = (code: 'unsupported_interaction' | 'conflicting_interactions', message: string): void => {
            if ((interaction as { origin?: string }).origin !== 'spec') throw new Error(message);
            warnings.push({ severity: 'warning', code, message: `${message} ${DROPPED}`, field });
        };
        const holder = admitted.filter(isFilterControls).find((earlier) => heldBy(earlier, field));
        if (holder) {
            reject('conflicting_interactions', `Interaction "${interaction.id}" plays "${field}", which "${holder.id}" already holds.`);
            continue;
        }
        if (rows.length > 0) {
            const values: unknown[] = [];
            for (const row of rows) {
                const value = row[field];
                if (value != null && !values.some((seen) => sameFilterValue(seen, value))) values.push(value);
                if (values.length > 1) break;
            }
            if (values.length < 2) {
                reject('unsupported_interaction', values.length === 0
                    ? `Interaction "${interaction.id}" plays "${field}", which the data does not have.`
                    : `Interaction "${interaction.id}" plays "${field}", which has one value, so there is nothing to step through.`);
                continue;
            }
        }
        if (channels.get(field) === 'x' && /line|area/i.test(chartType)) {
            reject('unsupported_interaction',
                `Interaction "${interaction.id}" plays "${field}", the x field of ${chartType}: one value at a time leaves each series one point, which draws no line.`);
            continue;
        }
        admitted.push(interaction);
    }
    return { admitted, warnings };
}

/**
 * What a backend that runs no interactions says when it drops them. A playback entry changes what
 * the chart shows, so the message names what the static chart draws in its place.
 */
export function interactionsIgnoredMessage(backend: string, played: readonly string[]): string {
    const base = `Interactions are ignored: backend "${backend}" does not run interactions, so the chart renders static.`;
    const fields = [...new Set(played)];
    if (fields.length === 0) return base;
    const names = fields.map((field) => `"${field}"`).join(', ');
    return `${base} Playback of ${names} is dropped with them, so the chart draws every value of ${names} at once.`;
}

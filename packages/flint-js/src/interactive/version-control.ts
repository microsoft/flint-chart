// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import type { ChartAssemblyInput, ChartWarning } from '../core/types';
import { baselineOn, type InteractionDefaults } from '../core/interaction-spec';
import { chartVersions } from '../core/versions';
import type { InteractionDef } from './interactions';
import {
    describeFilterFields,
    filterControls,
    isFilterControls,
    type FilterControlsDef,
    type FilterFieldOptions,
} from './filter-controls';

export interface VersionControlAdmission {
    /** The definitions the chart keeps, in their original order; one filter-controls definition holds the version field's row. */
    readonly admitted: readonly InteractionDef[];
    /** One warning per spec entry that loses the version field. */
    readonly warnings: readonly ChartWarning[];
}

const named = (entry: string | FilterFieldOptions): string => typeof entry === 'string' ? entry : entry.field;
const originOf = (interaction: InteractionDef): string | undefined => (interaction as { origin?: string }).origin;

/**
 * Give the chart's version field (`chart_spec.encodings.version`) its control: one row of a
 * filter-controls definition that always holds one version, starts on the version the chart
 * draws, and plays. The row joins the first filter-mode definition that lists the field, or else
 * the first filter-mode definition; a chart with none gets a definition of its own. `defaults`
 * turns off a row no entry lists. Any other definition that lists the field loses it: a spec
 * entry with a warning, a definition made in code by throwing.
 */
export function admitVersionControl(
    input: ChartAssemblyInput,
    interactions: readonly InteractionDef[],
    defaults?: InteractionDefaults,
): VersionControlAdmission {
    const versions = chartVersions(input.chart_spec?.encodings as Record<string, unknown> | undefined, input.data?.values ?? []);
    if (!versions || versions.values.length < 2) return { admitted: interactions, warnings: [] };
    const { field, drawn } = versions;
    const lists = (definition: FilterControlsDef): boolean =>
        definition.filterControls.options.fields?.some((entry) => named(entry) === field) ?? false;
    const filtering = (definition: FilterControlsDef): boolean => (definition.filterControls.options.mode ?? 'filter') === 'filter';
    const controls = interactions.filter(isFilterControls);
    const offered = baselineOn(defaults, 'version');
    const host = controls.find((definition) => filtering(definition) && lists(definition))
        ?? (offered ? controls.find(filtering) : undefined);
    const row = (entry?: string | FilterFieldOptions): FilterFieldOptions => ({
        ...(typeof entry === 'object' ? entry : {}),
        field,
        widget: 'select',
        all: false,
        play: (typeof entry === 'object' ? entry.play : undefined) ?? true,
    });
    const rebuilt = (definition: FilterControlsDef, fields: readonly (string | FilterFieldOptions)[], held: boolean): InteractionDef => {
        const options = definition.filterControls.options;
        const { [field]: _stated, ...initial } = options.initial ?? {};
        const origin = originOf(definition);
        return {
            ...filterControls({
                ...options,
                id: definition.id,
                fields,
                initial: held ? { ...initial, [field]: { in: [drawn as string | number | boolean] } } : initial,
            }),
            ...(origin ? { origin } : {}),
        } as InteractionDef;
    };
    const warnings: ChartWarning[] = [];
    const admitted: InteractionDef[] = [];
    for (const interaction of interactions) {
        if (!isFilterControls(interaction)) {
            admitted.push(interaction);
            continue;
        }
        const options = interaction.filterControls.options;
        if (interaction === host) {
            const listed = options.fields
                ?? describeFilterFields(input, options, interactions).map((descriptor) => descriptor.field);
            admitted.push(rebuilt(interaction, lists(interaction)
                ? listed.map((entry) => named(entry) === field ? row(entry) : entry)
                : [...listed.filter((entry) => named(entry) !== field), row()], true));
            continue;
        }
        if (!lists(interaction)) {
            admitted.push(interaction);
            continue;
        }
        const message = filtering(interaction)
            ? `Interaction "${interaction.id}" lists "${field}", the chart's version field, which "${host!.id}" already holds.`
            : `Interaction "${interaction.id}" highlights by "${field}", the chart's version field, and the chart draws one version at a time.`;
        if (originOf(interaction) !== 'spec') throw new Error(message);
        const fields = options.fields!.filter((entry) => named(entry) !== field);
        warnings.push({
            severity: 'warning',
            code: 'conflicting_interactions',
            message: `${message} ${fields.length > 0 ? 'The field was left out of it.' : 'The interaction was dropped.'}`,
            field,
        });
        if (fields.length > 0) admitted.push(rebuilt(interaction, fields, false));
    }
    if (!host && offered) {
        const id = admitted.some((interaction) => interaction.id === 'filter-controls') ? 'version' : 'filter-controls';
        admitted.push({
            ...filterControls({ id, fields: [row()], initial: { [field]: { in: [drawn as string | number | boolean] } } }),
            origin: 'baseline',
        } as InteractionDef);
    }
    return { admitted, warnings };
}

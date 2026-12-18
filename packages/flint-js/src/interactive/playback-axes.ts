import type { FilterControlsOptions } from './filter-controls';

/** Whether a playing field holds the chart's measure axes over all its values, or lets them follow each one. */
export function playbackAxes(options: Readonly<FilterControlsOptions>, field: string): 'shared' | 'independent' {
    const entry = options.fields?.find((candidate) => typeof candidate !== 'string' && candidate.field === field);
    return typeof entry === 'object' && entry.axes === 'independent' ? 'independent' : 'shared';
}

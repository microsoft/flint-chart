// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/**
 * A guide (axis or legend) with its ticks stated outright. The count goes with them: given
 * `values` and a smaller `tickCount` (a house's config sets one per axis), Vega thins the values
 * down to about that count, dropping ticks Flint chose (a 1–4 scale read `1 · 4`).
 */
export function withTickValues<G extends Record<string, any>, V>(guide: G | undefined, values: V[]): G & { values: V[]; tickCount: number } {
    return { ...(guide ?? ({} as G)), values, tickCount: values.length };
}

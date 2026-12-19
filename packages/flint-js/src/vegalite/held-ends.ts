// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

/** The signal that holds each panel's y span, by the value that names the panel. */
export const PANEL_Y_SPANS = '__flint_ends_panel_y';

const addParam = (root: any, name: string, value: unknown): void => {
    root.params = [...(root.params ?? []).filter((param: any) => param.name !== name), { name, value }];
};

/**
 * The ends of a scale a template builds for itself, read from a span the plan holds: the span is a
 * parameter of the chart, so a later plan sets it in place.
 */
export function heldEnds(root: any, channel: 'x' | 'y', extent: readonly [number, number]): { domainMin: { expr: string }; domainMax: { expr: string } } {
    const name = `__flint_ends_${channel}_held`;
    addParam(root, name, [...extent]);
    return { domainMin: { expr: `${name}[0]` }, domainMax: { expr: `${name}[1]` } };
}

/**
 * Ends each panel's own y scale under `node` on the span the plan holds for that panel; a panel
 * with none reads its rows. `zero` keeps zero in every panel's span.
 */
export function holdPanelSpans(
    root: any,
    node: any,
    panels: { y: Record<string, readonly [number, number]> } | undefined,
    options: { zero?: boolean } = {},
): void {
    if (!panels || Object.keys(panels.y).length === 0) return;
    const facet = node.encoding?.column ?? node.encoding?.facet ?? node.facet?.column ?? node.facet?.row ?? node.facet;
    if (!facet?.field || facet.bin || facet.timeUnit) return;
    const span = `(${PANEL_Y_SPANS}[toString(parent[${JSON.stringify(facet.field)}])] || [null, null])`;
    const end = (at: 0 | 1): string => options.zero
        ? `${span}[${at}] === null ? null : ${at === 0 ? 'min' : 'max'}(0, ${span}[${at}])`
        : `${span}[${at}]`;
    let bound = false;
    const visit = (scope: any): void => {
        if (!scope || typeof scope !== 'object') return;
        const y = scope.encoding?.y;
        if (y?.type === 'quantitative' && y.field && y.scale !== null && y.scale?.domain === undefined) {
            y.scale = { ...y.scale, domainMin: { expr: end(0) }, domainMax: { expr: end(1) } };
            bound = true;
        }
        for (const child of [...(scope.layer ?? []), scope.spec]) visit(child);
    };
    visit(node);
    if (bound) addParam(root, PANEL_Y_SPANS, panels.y);
}

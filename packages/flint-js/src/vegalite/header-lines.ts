// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import type { HeaderLines } from '../core/header-lines';

/**
 * The panels' names on the lines the plan broke them into: a header label that is an array draws one
 * line per item, `labelLineHeight` apart. Names that stand on one line keep the label as it was.
 */
export function vlSetHeaderLines(spec: any, lines: HeaderLines | undefined): void {
    if (!lines || !spec) return;
    const config = (spec.config ??= {});
    const fallback = config.header?.labelExpr ?? 'datum.label';
    const labelExpr = `${JSON.stringify(lines.lines)}['' + datum.value] || (${fallback})`;
    for (const key of ['headerFacet', 'headerColumn'] as const) {
        config[key] = { ...(config[key] ?? {}), labelExpr, labelLineHeight: lines.lineHeight };
    }
}

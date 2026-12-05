import type { ReactNode } from 'react';

/**
 * What stands between a hand-made d3 chart and its Flint version:
 * - `missing`: Flint has no way to say it.
 * - `workaround`: Flint can only fake it (overlays placed by hand in data space, pixel guesses), so it breaks when the data or size changes.
 * - `knob`: an option Flint already has closes it; the author did not find it.
 * - `default`: Flint can do it, but decides otherwise unless told; a better default closes it.
 * - `bug`: Flint draws it wrong.
 */
export type GapKind = 'missing' | 'workaround' | 'knob' | 'default' | 'bug';

/** The part of Flint a gap is about, so gaps across apps add up to a plan. */
export type GapArea =
  | 'direct-labels' // names and values at line ends, bar ends, beside points
  | 'annotations' // notes, reference lines and bands, callouts, leader lines
  | 'emphasis' // one thing in colour, the rest grey; highlight rows; bold the picked label
  | 'axes' // ticks, tick format, unit stubs, which axes to draw
  | 'text-size' // text shrinking with the chart, sizes that do not match the page
  | 'layout' // plot fill, aspect, margins, legends taking room
  | 'marks' // mark styles: hollow points, segment colour, area between series, halos
  | 'composition' // small multiples, extra columns, marginal totals, two-line row labels
  | 'maps'
  | 'interaction';

export interface Gap {
  kind: GapKind;
  area: GapArea;
  text: string;
}

/** The colours the app's own visuals used (DF `useInks()`), captured from the running app. */
export interface Inks {
  palette: string[];
  accent: string;
  text: string;
  muted: string;
  faint: string;
  page: string;
  surface: string;
  grid: string;
  rule: string;
  positive: string;
  negative: string;
  warning: string;
  font: string;
  dark: boolean;
}

export interface CaseDef {
  id: string;
  /** The chart's heading in the app (the finding it states). */
  title: string;
  /** The card's width the chart was drawn at, px; both sides draw at it. */
  width: number;
  /** The d3 chart, by hand, as in the app. */
  d3: ReactNode;
  /** The Flint chart as hand-tuned in the app (DF props through `DfFlint`). */
  flint: ReactNode;
  /** Optional: the same chart with every Flint option that helps, to tell a missing feature from an unused one. */
  flintBest?: ReactNode;
  /** What the best Flint version changed, in a line. */
  flintBestNote?: string;
  gaps: Gap[];
}

export interface AppDef {
  id: string;
  /** e.g. "Monitoring dashboard · storms". */
  title: string;
  /** The prompt's style and what the hand-tuned page set out to do. */
  summary: string;
  inks: Inks;
  cases: CaseDef[];
}

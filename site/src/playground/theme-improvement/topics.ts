/**
 * The topics the style guides' findings add up to. Each topic lists what is still wrong, as improvement
 * candidates with concrete charts, and what has been fixed, as stages with their before and after.
 */
import type { ReactElement } from 'react';
import type { StyleGuideTheme } from '../new-theme-test/types';

export interface CandidateExample {
  house: string;
  /** An earlier gap of the house: its card draws Flint beside the hand-made guide chart. */
  gap?: string;
  /** Else a gallery case, drawn with the house theme. */
  chart?: string;
  note: string;
}

export interface Candidate {
  id: string;
  title: string;
  status: 'regression' | 'open';
  type: 'bug' | 'vocabulary' | 'visual';
  severity: 'high' | 'medium' | 'low';
  houses: string[];
  problem: string;
  proposal: string;
  examples: CandidateExample[];
  /**
   * Set when a fix lands: the stage that fixed it and the issue chart as it was drawn (compiled
   * Vega-Lite), kept so the page can set it beside the D3 reference and the chart as Flint draws it now.
   */
  resolved?: { stage: string; date: string; note: string; before: Record<string, unknown> };
}

/**
 * A chart drawn by hand with D3 the way the guide asks, from the same data as the candidate's first
 * example: the reference Flint is measured against.
 */
export interface D3Reference {
  /** What the reference shows, in a sentence: the rule it draws. */
  caption: string;
  render: () => ReactElement;
}

export interface TopicFile {
  id: string;
  title: string;
  summary: string;
  candidates: Candidate[];
  vocabulary: { term: string; need: string; proposal: string; houses: string[] }[];
}

/** The topics, in reading order, and the issue ids each one gathers (stages are filed under them by issue). */
export const TOPIC_ORDER: { id: string; label: string; issues: string[] }[] = [
  { id: 'values', label: 'Value labels vs the axis', issues: ['labels-replace-axis', 'value-label-placement', 'labels-above-bars'] },
  { id: 'axis-titles', label: 'Axis titles and units', issues: ['axis-title-relocation', 'unit-placement'] },
  { id: 'keys', label: 'Keys', issues: ['legend-placement', 'legend-content', 'legend-swatch'] },
  { id: 'type', label: 'Headlines and type', issues: ['title-block', 'type-weight-scale', 'type-case', 'font-source'] },
  { id: 'rulers', label: 'Rulers', issues: ['gridline-style', 'zero-line', 'tick-label-fit', 'number-format', 'date-label-format', 'axis-structure', 'axis-label-on-gridline', 'axis-label-alignment', 'domain-policy'] },
  { id: 'colour', label: 'Colour', issues: ['count-palette', 'per-mark-palette', 'category-color-binding', 'status-colors', 'text-ink-contrast', 'palette-structure', 'ramp-choice', 'gradient-fill', 'pattern-fill', 'office-theme-import', 'preset-drift'] },
  { id: 'marks', label: 'Marks', issues: ['bar-shape', 'pie-rules', 'point-visibility', 'ordering', 'fill-and-outline', 'redundant-encoding', 'chart-type-policy', 'missing-data', 'small-multiples', 'plot-surface-layout'] },
  { id: 'furniture', label: 'Furniture', issues: ['source-line', 'brand-mark', 'brand-rule', 'figure-number'] },
  { id: 'emphasis', label: 'Emphasis and annotation', issues: ['highlight', 'annotation', 'forecast-style', 'scenario-notation', 'in-text-legend'] },
  { id: 'product-ui', label: 'Product UI', issues: ['card-container', 'tooltip-style', 'focus-hover-state', 'dark-mode', 'accessible-alternatives', 'responsive', 'motion', 'link-style'] },
];

export const TOPIC_OF_ISSUE = new Map(TOPIC_ORDER.flatMap((topic) => topic.issues.map((issue) => [issue, topic.id] as const)));

export const TOPICS = new Map(
  Object.values(import.meta.glob('./topics/*.json', { eager: true, import: 'default' }) as Record<string, TopicFile>)
    .map((topic) => [topic.id, topic]),
);

const SEVERITY = { high: 3, medium: 2, low: 1 } as const;

/** How much a candidate matters: regressions first, then houses affected times severity. */
export const weight = (candidate: Candidate) =>
  (candidate.status === 'regression' ? 1000 : 0) + candidate.houses.length * SEVERITY[candidate.severity];

export const themeFor = (themes: StyleGuideTheme[], house: string) => themes.find((theme) => theme.id === house);

/** Every topic's D3 references (`refs/<topic>.tsx`, or split as `refs/<topic>.<part>.tsx`), by `<topic>/<candidate>`. */
export const REFERENCES = new Map(
  Object.entries(import.meta.glob('./refs/*.tsx', { eager: true, import: 'REFS' }) as Record<string, Record<string, D3Reference>>)
    .flatMap(([path, refs]) => Object.entries(refs ?? {}).map(([candidate, ref]) => [`${path.replace(/^.*\//, '').split('.')[0]}/${candidate}`, ref] as const)),
);

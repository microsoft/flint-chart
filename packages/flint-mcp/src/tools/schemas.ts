// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import { z } from 'zod';
import {
  CHART_UPDATE_OPS,
  DEPRECATED_UPDATE_OPS,
  INTERACTION_PRESET_TYPES,
  TRANSITION_EASINGS,
  type ChartAssemblyInput,
  type InteractionPresetType,
} from 'flint-chart';

/** The three backends this server can compile, validate, and render. */
export const SUPPORTED_BACKENDS = ['vegalite', 'echarts', 'chartjs'] as const;
export type SupportedBackend = (typeof SUPPORTED_BACKENDS)[number];

/**
 * Build the `data` source schema. When `disableFileReference` is set (e.g. on a
 * remote/hosted server) the field descriptions tell the agent NOT to use
 * `data.url` and to pass rows inline via `data.values`, so the guidance lives
 * right next to where the argument is authored.
 */
export function makeDataSchema(disableFileReference = false) {
  return z
    .object({
      values: z
        .array(z.record(z.string(), z.any()))
        .optional()
        .describe(
          disableFileReference
            ? 'Inline data rows (array of row objects), like Vega-Lite data.values. ' +
                'REQUIRED on this server: the only supported way to provide data.'
            : 'Inline data rows (array of row objects), like Vega-Lite data.values.',
        ),
      url: z
        .string()
        .optional()
        .describe(
          disableFileReference
            ? 'DISABLED on this server — do NOT set. This server cannot read local ' +
                'files; provide the rows inline via `values` instead. Remote URLs are ' +
                'never fetched.'
            : 'Local JSON/CSV/TSV file path (relative paths resolve against the working ' +
                'directory; file:// URLs allowed). Remote URLs are not fetched.',
        ),
    })
    .describe(
      disableFileReference
        ? 'Data source. Provide rows inline via `values`. Local file `url` references ' +
            'are disabled on this server.'
        : 'Data source. Provide inline `values`, or a local file `url`.',
    );
}

/** Default data schema (local file references allowed). */
export const dataSchema = makeDataSchema(false);

export const chartSpecSchema = z
  .object({
    chartType: z
      .string()
      .describe('Chart template name, e.g. "Bar Chart", "Scatter Plot", "Heatmap".'),
    title: z
      .string()
      .optional()
      .describe(
        'Headline: what this chart says, in words. Strongly recommended — many design languages drop axis titles and rely on the headline to name the measure, so a chart without one reads as unlabelled numbers.',
      ),
    subtitle: z
      .string()
      .optional()
      .describe('Deck: what is measured, of whom, when, and in what units. E.g. "US population by age and sex, 2020, millions".'),
    label: z
      .string()
      .optional()
      .describe('A short line above the headline: a figure label ("Figure 2") or a kicker. Only when the chart sits in a numbered sequence or under a section name.'),
    source: z
      .union([z.string(), z.object({ text: z.string(), href: z.string().optional() })])
      .optional()
      .describe(
        'Optional. Where the data comes from, drawn as the chart\'s source line in the theme\'s style ("Source: …"). Give it only when the user names the source or asks for one, or the data states it; never invent one. A string, or { text, href } to link it.',
      ),
    chrome: z
      .union([z.literal(false), z.object({ header: z.boolean().optional(), footer: z.boolean().optional(), logos: z.boolean().optional() })])
      .optional()
      .describe(
        'Optional. Chrome is the house decoration the theme draws around the chart (header rules, tabs, wordmarks, logos, the footer rule and house credit), not the data or the chart\'s own title, label and source. Omit to follow the theme. false drops it all; or turn off parts: { logos: false } (every house logo), { header: false } (rules, tabs, wordmarks and logos above or beside the title), { footer: false } (the closing rule and the house credit; a given source still prints). Use only when the user asks to remove them.',
      ),
    encodings: z
      .record(z.string(), z.any())
      .describe(
        'Channel → encoding map, e.g. { x: { field: "region" }, y: { field: "revenue" } }. A bare string is shorthand for { field: "..." }. On x or y, `axis: false` hides the axis and `labels: false` its tick labels.',
      ),
    baseSize: z
      .object({ width: z.number(), height: z.number() })
      .optional()
      .describe(
        'Target canvas size in px (default 400×320). Flint\'s layout model stretches around this base up to the ceiling. Set it to suit where the chart is shown when you know; when omitted the MCP card starts at 300×300, grows up to 1.5× for dense data, and fits the host\'s width.',
      ),
    canvasSize: z
      .object({ width: z.number(), height: z.number() })
      .optional()
      .describe(
        'Optional hard ceiling in px. Caps how far the chart may stretch beyond baseSize. When omitted, the cap is baseSize × the maxStretch option (default 2×).',
      ),
    chartProperties: z
      .record(z.string(), z.any())
      .optional()
      .describe('Template-specific properties (e.g. bar corner radius, show labels).'),
  })
  .describe('What to draw.');

/**
 * The five fields of a {@link ChartAssemblyInput}, expressed as a flat MCP tool
 * parameter shape so each part is self-documenting in the JSON schema.
 *
 * `show` takes these fields for a chart and again for each chart on a board. zod writes a schema
 * out in full at every use unless it carries an id, so each large one has one: the tool's JSON
 * Schema defines it once and refers to it.
 */
export function buildAssemblyInputShape(disableFileReference = false) {
  return {
    data: makeDataSchema(disableFileReference).meta({ id: 'ChartData' }),
    semantic_types: z
      .record(z.string(), z.any())
      .optional()
      .describe(
        'Field name → semantic type, e.g. { revenue: "Quantity", country: "Country" }. A value may instead be an annotation object when the type alone understates what you know, e.g. { rating: { semanticType: "Score", intrinsicDomain: [1, 5] } } — see get_flint_skill with skill "chart", section "Semantic types".',
      )
      .meta({ id: 'SemanticTypes' }),
    chart_spec: chartSpecSchema.meta({ id: 'ChartSpec' }),
    theme_spec: z
      .union([z.string(), z.record(z.string(), z.any())])
      .optional()
      .describe(
        'Visual theme for Vega-Lite. Prefer a preset id from list_themes (e.g. "economist"). To customize it, pass an object with `extends` plus a small set of overrides. Full guide: https://microsoft.github.io/flint-chart/#/documentation/theme-spec',
      ),
    interaction_spec: z
      .object({
        interactions: z
          .array(
            z.object({
              type: z
                .enum(INTERACTION_PRESET_TYPES as unknown as [InteractionPresetType, ...InteractionPresetType[]])
                .describe('The preset that makes this interaction; also its default id.'),
              id: z.string().optional().describe('Names the interaction when one chart uses the same preset twice.'),
              options: z
                .record(z.string(), z.any())
                .optional()
                .describe('The preset\'s own options, including its `reset` gesture list ("click-none", "double-click", "escape").'),
            }),
          )
          .describe('One entry per behaviour: a gesture the user named, or a question their goal asks of the chart. Take the presets and their options from list_interaction_presets with the chosen chartType.'),
        assistedTargeting: z.union([z.boolean(), z.record(z.string(), z.any())]).optional(),
        keyboardTargeting: z.boolean().optional(),
        transition: z
          .union([
            z.literal(false),
            z.object({
              duration: z.number().min(0).optional(),
              easing: z.enum(TRANSITION_EASINGS).optional(),
              reveal: z.union([z.boolean(), z.object({ by: z.string().optional() })]).optional(),
            }),
          ])
          .optional()
          .describe('How every committed change animates unless an interaction names its own. Defaults to 300 ms; false or { duration: 0 } jumps. reveal: true animates the first paint, each mark built from its own zero in the order the data has; reveal: { by: field } brings that field\'s values in one group after another.'),
      })
      .optional()
      .describe(
        'How the chart behaves on screen (Vega-Lite only). Lists interaction presets by type with their options nested under `options`. An entry the chart type cannot honour is dropped with a warning and the chart still renders; validate_chart reports the same warnings. Call get_flint_skill with skill "interaction", section "Add interactions", before you write one.',
      )
      .meta({ id: 'InteractionSpec' }),
    options: z
      .record(z.string(), z.any())
      .optional()
      .describe('Assembler options (e.g. { addTooltips: true } and layout tuning).')
      .meta({ id: 'AssemblerOptions' }),
    field_display_names: z
      .record(z.string(), z.string())
      .optional()
      .describe('Field name → display label, used for axis titles and legend headers.')
      .meta({ id: 'FieldDisplayNames' }),
  };
}

/** Default flat tool parameter shape (local file references allowed). */
export const assemblyInputShape = buildAssemblyInputShape(false);

/** The `updates` argument: ChartUpdate layers the view applies at open, beside the chart input. */
/** The view a chart opens in: the chart, or the table of what it draws. */
export type ChartView = 'chart' | 'table';

/** The view a chart opens in: the chart, or the table of what it draws. A table chart type is a table either way. */
export const viewShape = {
  view: z
    .enum(['chart', 'table'])
    .optional()
    .describe('Open the chart as its table of the rows it draws ("table"), or as the chart ("chart", the default). The reader can switch between the two; to draw a table without a chart, use chartType "Table" instead.')
    .meta({ id: 'ChartView' }),
};

export const updatesShape = {
  updates: z
    .array(
      z.object({
        id: z.string().describe('The layer this update holds. A later call with the same id replaces it.'),
        ops: z
          .array(
            z
              .object({
                op: z
                  .enum([...CHART_UPDATE_OPS, ...(Object.keys(DEPRECATED_UPDATE_OPS) as Extract<keyof typeof DEPRECATED_UPDATE_OPS, string>[])])
                  .describe('The op. set-annotation is deprecated, still read until 2.0: it means annotate-text. Write annotate-text.'),
              })
              .passthrough()
              .describe(
                'One ChartUpdate op, by op: ' +
                  'set-style { targets: UpdateTarget[], value: { state?, emphasis?: "light" | "strong" | "exclusive" (how far the rest recede when state is "emphasized"; default "light"), opacity?, visible?, fill?, stroke? } }; ' +
                  "annotate-text { target: UpdateTarget, value: { text, anchor?: 'segment' | 'point', highlight?: 'none' | 'light' | 'strong' | 'exclusive' } | null }: words beside one mark, never a card (draw a card or callout with set-overlay or set-freeform-overlay). The chart may already print the mark's value (showValueLabels, or a theme that labels by habit, which you may not have chosen): never put the bare value in the text; text \"\" draws the highlight alone; " +
                  "annotate-region { name, value: { x?: [lo, hi] | categories, y?: [lo, hi] | categories, text?, color?, opacity?, layer?: 'under' | 'over', placement? } | null }; " +
                  "annotate-reference { name, value: { y?: value, x?: value, text?, style?: 'dashed' | 'solid', color? } | null }: a line at one value, its text in a gutter past the plot; " +
                  "annotate-enclosure { name, value: { targets: UpdateTarget[], text?, shape?: 'hull' | 'rect' | 'ellipse' | 'circle', connect?: 'auto' | 'all' | 'none', color? } | null }; " +
                  "set-viewport { axes: 'x' | 'y' | 'xy', value: { x?: [lo, hi], y?: [lo, hi] } }; " +
                  "set-order { scope: 'category', field, values }; " +
                  'set-overlay { name, value: { mark, data: { values }, encodings: { x?, y?, x2?, y2? }, role, style? } | null }; ' +
                  "set-freeform-overlay { name, value: { coordinateSpace: 'plot' | 'renderer', body } | null }; " +
                  "set-data { source: 'main', value: { rows } }. " +
                  "UpdateTarget is { select: { key: { field: value } } } for marks with those values, or, in set-style and an enclosure's targets, { select: { where: { field: { in: [...] } | { range: [low, high] } } } } for a set: a period, a band, several categories.",
              ),
          )
          .describe('The ops of this layer, applied in order.'),
      }),
    )
    .optional()
    .describe(
      'ChartUpdate layers the chart shows at open: state, where interaction_spec is behaviour. Call get_flint_skill with skill "interaction", section "Update the chart", before you write one. To change them, pass the chart again with new layers to show.',
    )
    .meta({ id: 'ChartUpdates' }),
};

export type AssemblyInputArgs = {
  data: { values?: unknown[]; url?: string };
  semantic_types?: Record<string, unknown>;
  chart_spec: {
    chartType: string;
    encodings: Record<string, unknown>;
    title?: string;
    subtitle?: string;
    label?: string;
    source?: string | { text: string; href?: string };
    chrome?: false | { header?: boolean; footer?: boolean; logos?: boolean };
    baseSize?: { width: number; height: number };
    canvasSize?: { width: number; height: number };
    chartProperties?: Record<string, unknown>;
  };
  options?: Record<string, unknown>;
  theme_spec?: string | Record<string, unknown>;
  interaction_spec?: Record<string, unknown>;
  field_display_names?: Record<string, string>;
};

/** Reassemble the flat tool args into a {@link ChartAssemblyInput} object. */
export function toAssemblyInput(args: AssemblyInputArgs): ChartAssemblyInput {
  return {
    data: args.data,
    semantic_types: args.semantic_types,
    chart_spec: args.chart_spec,
    theme_spec: args.theme_spec,
    interaction_spec: args.interaction_spec,
    options: args.options,
    field_display_names: args.field_display_names,
  } as ChartAssemblyInput;
}

/**
 * A tool's arguments that take the same fields as another tool's full schema, written as references
 * to it: every tool definition rides in the model's prompt, so one full copy (on `show`) serves them
 * all. Fields keep their names and whether they are required; the full schema checks them in the
 * handler ({@link checkArgs}).
 */
export function referencedShape(shape: z.ZodRawShape, where: string): z.ZodRawShape {
  return Object.fromEntries((Object.entries(shape) as [string, z.ZodType][]).map(([key, schema]) => {
    const loose = z.any().describe(`As \`${where}.${key}\` on the show tool.`);
    return [key, schema.isOptional() ? loose.optional() : loose.refine((value) => value !== undefined, { message: 'Required' })];
  }));
}

/** Arguments checked against a full schema, with every problem named by its path. */
export function checkArgs<T extends z.ZodRawShape>(shape: T, args: unknown): z.infer<z.ZodObject<T>> {
  const parsed = z.object(shape).safeParse(args);
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((issue) => `${issue.path.join('.') || '(arguments)'}: ${issue.message}`);
  throw new Error(`Invalid arguments: ${problems.join('; ')}.`);
}

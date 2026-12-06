import type { CSSProperties, ReactNode } from 'react';
import type { AppDef, Inks } from '../types';
import type { ChartUpdate } from 'flint-chart';
import { DfFlint, FlintDirect, dfFlintInput, type DfFlintProps } from '../df-flint';
import data from '../../../data/d3-vs-flint/neurips.json';

/**
 * Explorer (NeurIPS) · neurips (DF neurips_2026_country_explorer.{d3,flint}.app.jsx): the eight countries
 * with the most NeurIPS 2026 papers, United States picked. A one-third column with the country picker and a
 * two-thirds column with the organization mix per country and the picked country's top 10 institutions.
 * The d3 version draws all three as HTML (divs), as the app does.
 */

const inks = data.inks as Inks;
const LEFT = 291;
const RIGHT = 620;

// The app's own KINDS: the order they stack, and the small kinds folded into "Other".
const KINDS = [
  { key: 'University', label: 'Universities', color: '#2f5bea' },
  { key: 'Company', label: 'Companies', color: '#f2a03d' },
  { key: 'Research Institute', label: 'Research institutes', color: '#18a87b' },
  { key: 'Other', label: 'Other', color: '#b9bdc9' },
];
const kindOf = (kind: string) => (KINDS.some((entry) => entry.key === kind) ? kind : 'Other');
const colorOf = (kind: string) => KINDS.find((entry) => entry.key === kindOf(kind))!.color;
const pct = (value: number) => `${Math.round(100 * value)}%`;
const num = (value: number) => Math.round(value).toLocaleString('en-US');

interface Country { country: string; papers: number; paper_share: number }
interface Mix { country: string; kind: string; share: number }
interface Institution { institution: string; papers: number; primary_kind: string }

const countries = data.countries as Country[];
const mix = data.mix as Mix[];
const institutions = data.institutions as Institution[];
const picked = data.picked;
const tabular: CSSProperties = { fontVariantNumeric: 'tabular-nums' };

// A ranked list that picks one: name, count and share on a line, a thin bar under it; the picked row banded in the accent.
function CountryPicker({ rows, value, width }: { rows: Country[]; value: string; width: number }) {
  const top = Math.max(...rows.map((row) => row.papers), 1);
  return (
    <div role="listbox" style={{ width, display: 'flex', flexDirection: 'column', gap: 4, color: inks.text, lineHeight: 1.5 }}>
      {rows.map((row) => {
        const on = row.country === value;
        return (
          <div key={row.country} role="option" aria-selected={on}
            style={{ padding: '7.2px 10px', borderRadius: 6, background: on ? `${inks.accent}14` : 'transparent' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <span style={{ fontSize: 15, fontWeight: on ? 700 : 500 }}>{row.country}</span>
              <span style={{ ...tabular, fontSize: 14, color: on ? inks.accent : inks.text, fontWeight: on ? 700 : 500 }}>
                {num(row.papers)}
                <span style={{ color: inks.muted, fontWeight: 400, marginLeft: 8 }}>{pct(row.paper_share)}</span>
              </span>
            </div>
            <div style={{ marginTop: 4.8, height: 6, borderRadius: 3, background: inks.grid }}>
              <div style={{ height: 6, borderRadius: 3, width: `${(100 * row.papers) / top}%`, background: on ? inks.accent : inks.faint }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

// One 100% bar per country, the picked one taller, in full colour and with its shares written in; the key as coloured words.
function KindBars({ rows, shares, value, width }: { rows: Country[]; shares: Mix[]; value: string; width: number }) {
  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap: 6, color: inks.text, lineHeight: 1.5 }}>
      <div style={{ display: 'flex', gap: 16, paddingLeft: 128, marginBottom: 4, flexWrap: 'wrap' }}>
        {KINDS.map((kind) => (
          <span key={kind.key} style={{ fontSize: 13, fontWeight: 700, color: kind.key === 'Other' ? inks.muted : kind.color }}>{kind.label}</span>
        ))}
      </div>
      {rows.map((country) => {
        const on = country.country === value;
        const parts = KINDS.map((kind) => ({
          ...kind,
          share: shares.filter((row) => row.country === country.country && kindOf(row.kind) === kind.key).reduce((sum, row) => sum + row.share, 0),
        }));
        return (
          <div key={country.country} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span style={{ width: 116, flexShrink: 0, fontSize: 14, textAlign: 'right', fontWeight: on ? 700 : 400 }}>{country.country}</span>
            <div style={{ flex: 1, display: 'flex', height: on ? 30 : 18, borderRadius: 4, overflow: 'hidden', opacity: on ? 1 : 0.4 }}>
              {parts.map((part) => (
                <div key={part.key} title={`${country.country}, ${part.label.toLowerCase()}: ${pct(part.share)} of authorship credit`}
                  style={{ width: `${100 * part.share}%`, background: part.color, borderRight: `1.5px solid ${inks.page}`, display: 'flex',
                    alignItems: 'center', padding: '0 6px', overflow: 'hidden', boxSizing: 'border-box' }}>
                  {on && part.share >= 0.06 && (
                    <span style={{ fontSize: 13, fontWeight: 700, color: part.key === 'Other' ? inks.text : '#fff' }}>{pct(part.share)}</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Institutions ranked by papers, each bar in its kind's colour, the count at its end.
function InstitutionBars({ rows, width }: { rows: Institution[]; width: number }) {
  const top = Math.max(...rows.map((row) => row.papers), 1);
  return (
    <div style={{ width, display: 'flex', flexDirection: 'column', gap: 4.8, color: inks.text, lineHeight: 1.5 }}>
      {rows.map((row) => (
        <div key={row.institution} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span title={row.institution} style={{ width: 250, flexShrink: 0, fontSize: 14, textAlign: 'right', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis' }}>{row.institution}</span>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: 8 }}>
            <div style={{ height: 16, width: `${(88 * row.papers) / top}%`, background: colorOf(row.primary_kind), borderRadius: '0 3px 3px 0' }} />
            <span style={{ ...tabular, fontSize: 13.5, fontWeight: 600 }}>{num(row.papers)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

const df = (props: Record<string, unknown>, width: number, extra: Partial<DfFlintProps> = {}): ReactNode => (
  <DfFlint {...(props as unknown as DfFlintProps)} width={width} surface={inks.surface}
    noteInks={{ strong: inks.text, quiet: inks.muted }} {...extra} />
);

const flint = data.flint as Record<string, Record<string, unknown>>;

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const merge = (base: Record<string, unknown>, over: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(
  [...new Set([...Object.keys(base), ...Object.keys(over)])].map((key) => [key,
    isObject(base[key]) && isObject(over[key]) ? merge(base[key] as Record<string, unknown>, over[key] as Record<string, unknown>) : key in over ? over[key] : base[key]]),
);
const withTheme = (props: Record<string, unknown>, over: Record<string, unknown>) => ({ ...props, theme: merge(props.theme as Record<string, unknown>, over) });

// A DF chart through DF's own input, with the focus note DF adds left out and Flint updates of our own added.
const direct = (props: Record<string, unknown>, width: number, extra: unknown[] = []): ReactNode => {
  const { spec, updates } = dfFlintInput({ ...(props as unknown as DfFlintProps), width, surface: inks.surface,
    noteInks: { strong: inks.text, quiet: inks.muted } });
  const kept = updates.filter((update) => update.id !== 'df-focus-label');
  return <FlintDirect spec={spec} updates={[...kept, ...(extra as ChartUpdate[])]} width={width} height={props.height as number} surface={inks.surface} />;
};

// Names over their bars (the datawrapper default here) at the 13 px asked, in the page's ink, thinner bars; the picked row banded.
const countriesBest = withTheme(flint.countries, {
  layout: { targetWidth: 231 },
  type: { axisLabel: { color: inks.text } },
  marks: { bandFraction: 0.4 },
});
const band = { id: 'picked-band', ops: [{ op: 'annotate-region', name: 'picked', value: { y: [picked], color: inks.accent, opacity: 0.08 } }] };

// Segments and key in the app's order, the rest fainter, names in the page's ink.
const kindsBest = {
  ...withTheme(flint.kinds, { type: { axisLabel: { color: inks.text } } }),
  encodings: { ...(flint.kinds.encodings as object), color: { field: 'kind', sortBy: JSON.stringify(KINDS.map((kind) => kind.key)) } },
};
const fainter = { id: 'fainter', ops: [{ op: 'set-style', targets: [{ select: { where: { country: { in: [picked] } } } }], value: { state: 'emphasized', mutedOpacity: 0.4 } }] };

// Names in the page's ink, values in semibold, no baseline. (`labels.fit.rowLimit: 250` changes nothing: see the gaps.)
const institutionsBest = withTheme(flint.institutions, {
  type: { axisLabel: { color: inks.text }, valueLabel: { weight: 600 } },
  structure: { baseline: 'omit' },
});

export const app: AppDef = {
  id: 'neurips',
  title: 'Explorer (NeurIPS) · neurips',
  summary: 'Where NeurIPS 2026 authors work, United States picked: the eight countries with the most papers as a list that picks one, each country\'s authorship credit split by kind of organization with the picked one in full colour, and the picked country\'s top 10 institutions coloured by kind. Both versions take the NeurIPS look (datawrapper, blue accent); the d3 version draws all three as HTML, the Flint version as bar, stacked-bar and bar charts with the pick as a focus.',
  inks,
  cases: [
    {
      id: 'countries',
      title: 'Papers by country',
      width: LEFT,
      d3: <CountryPicker rows={countries} value={picked} width={LEFT} />,
      flint: df(flint.countries, LEFT),
      flintBest: direct(countriesBest, LEFT, [band]),
      flintBestNote: 'Without DF\'s focus note; `layout.targetWidth: 231` (the plot\'s width, so the 13 px asked is drawn at 13 px), `type.axisLabel.color`, `marks.bandFraction: 0.4`, and an `annotate-region` band on the picked row.',
      gaps: [
        { kind: 'default', area: 'direct-labels', text: 'The picked value is printed twice ("4,175" at the bar end and again above it): DF\'s `focus` adds an `annotate-text` note with the bar\'s value while `showValueLabels` already prints it. A note on a mark whose value label says the same should take that label\'s place (and DF should skip its focus note when the chart prints values).' },
        { kind: 'default', area: 'text-size', text: 'Names and values are drawn at 11.5 px though `type.axisLabel.size` and `valueLabel.size` ask 13: grounding rescales every size by (plot width / `layout.targetWidth`)^0.3, and the plot is 231 px against datawrapper\'s 360 (the SVG itself is 1:1, not scaled down). A size the author states in px should be drawn at that size; setting `targetWidth` to the plot\'s width is a pixel guess.' },
        { kind: 'bug', area: 'layout', text: 'With names above their bars (datawrapper\'s `labels.rowNames: "auto"`, the d3 layout too) the plot keeps the width it had with a name gutter beside it: a 231 px plot and a 255 px drawing in the 291 px card (canvas − 60 at 400 px too), so the chart sits shrunken and centred. The gutter the names gave up should go back to the plot.' },
        { kind: 'missing', area: 'direct-labels', text: 'Each d3 row writes the count and the share ("4,175 46%") at the right end of the name line, over a grey full-length track; Flint prints one value at the bar end and has no track (a `set-overlay` rect per row from 0 to the maximum would fake it in data space).' },
        { kind: 'knob', area: 'emphasis', text: 'The picked row banded in a tint of the accent: `annotate-region` with `y: ["United States"]` draws it and follows the category (shown in the best version).' },
        { kind: 'missing', area: 'emphasis', text: 'The picked name in bold and its count in the accent: Flint colours the picked bar but has no per-mark weight or ink for its row name or value label.' },
      ],
    },
    {
      id: 'kinds',
      title: 'In the United States, 24% of authorship credit goes to companies',
      width: RIGHT,
      d3: <KindBars rows={countries} shares={mix} value={picked} width={RIGHT} />,
      flint: df(flint.kinds, RIGHT),
      flintBest: df(kindsBest, RIGHT, { updates: [fainter] }),
      flintBestNote: '`encodings.color.sortBy` as a JSON order array puts the segments and key in the app\'s order; `set-style` `mutedOpacity: 0.4` fades the other countries as d3 does; names in the page ink.',
      gaps: [
        { kind: 'bug', area: 'marks', text: 'Segments and key run alphabetically (Company, Other, Research Institute, University) though `semanticTypes.kind.sortOrder` states University, Company, Research institute, Other. `encodings.color.sortBy` with the order as a JSON array fixes it (best version); `set-order` with `scope: "series"` is dropped by the runtime, which takes only `category`.' },
        { kind: 'missing', area: 'emphasis', text: 'd3 writes the shares only into the picked bar (segments of 6% or more); Flint prints every segment\'s share on every row, the faded rows included (by design their labels "stay legible"). There is no way to print value labels only on the emphasized marks.' },
        { kind: 'missing', area: 'emphasis', text: 'The picked bar is drawn taller (30 px against 18) and its country name bold; Flint\'s focus only recolours, with no per-mark thickness or row-name weight.' },
        { kind: 'knob', area: 'emphasis', text: 'The other countries fade to 0.4 in d3; DF\'s focus uses the light emphasis (0.6), so they read nearly as strong as the pick. `set-style` `{ state: "emphasized", mutedOpacity: 0.4 }` matches it.' },
        { kind: 'missing', area: 'layout', text: 'The key is the kind names written in their colours ("Universities" in blue …), in a row aligned with the bars; Flint\'s key always draws a swatch beside a label in the key ink (`legend.swatch` is auto, square, circle or line), centred over the chart.' },
        { kind: 'bug', area: 'text-size', text: 'The theme asks `type.keyLabel: { size: 13, weight: "bold" }`; the key entries are drawn at 13.5 px in weight 400 (the bold reaches only the empty key title). d3 sets them bold.' },
        { kind: 'missing', area: 'axes', text: 'Flint draws a 0% · 50% · 100% axis under the bars, because the thin segments go unlabelled and `suppressWhenValuesPrinted` then keeps it; d3 has no axis, the shares are written in. No theme option removes a measure axis.' },
      ],
    },
    {
      id: 'institutions',
      title: 'Stanford University leads the United States, with 298 papers',
      width: RIGHT,
      d3: <InstitutionBars rows={institutions} width={RIGHT} />,
      flint: df(flint.institutions, RIGHT),
      flintBest: df(institutionsBest, RIGHT),
      flintBestNote: '`type.axisLabel.color` (page ink), `type.valueLabel.weight: 600`, `structure.baseline: "omit"`. Names stay cut: `labels.fit.rowLimit` does not reach them.',
      gaps: [
        { kind: 'bug', area: 'axes', text: 'Two names are cut ("Massachusetts Institute of Technol…") at a 220 px label limit while d3 gives them 250 px: the adaptive row-name cap (0.6 of the plot\'s width) wins over the theme, so `labels.fit.rowLimit: 250` (or 300, or "50%") leaves the limit at 220, and datawrapper\'s `truncation: "never"` does not stop the cut either.' },
        { kind: 'knob', area: 'direct-labels', text: 'Names in the muted axis ink and values in regular weight; d3 sets names in the page text and counts in semibold. `type.axisLabel.color` and `type.valueLabel.weight: 600` close it.' },
        { kind: 'knob', area: 'axes', text: 'A dark baseline runs down the bars\' base (datawrapper\'s `structure.baseline`); the d3 bars stand on nothing. `structure.baseline: "omit"` drops it.' },
      ],
    },
  ],
};

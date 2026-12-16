import { useMemo, type ReactNode } from 'react';
import { assembleVegaLite, type ChartAssemblyInput, type ChartWarning } from 'flint-chart';
import { FlintView } from '../components/FlintView';
import { siteTheme } from '../shared/theme';
import { GymEntry, GymGroup, type EntryStatus } from './GymEntry';
import keywordBars from '../data/df-layout/keyword-bars-crowded.json';
import smallMultiples from '../data/df-layout/small-multiples-dropped.json';
import stripPlot from '../data/df-layout/strip-legend-crowds-plot.json';
import ratingBars from '../data/df-layout/long-names-bars.json';
import longNames from '../data/df-layout/long-names-built.json';

/**
 * Layout problems Data Formulator hit with Flint 1.2.1, on the inputs it captured (datawrapper,
 * base 400 × 300, canvas 600 × 450). Each draws live from source inside its canvas's outline, so a
 * drawing that runs past the canvas shows it; before is the 1.2.1 drawing.
 */

const CANVAS = { width: 600, height: 450 };
const before = (name: string) => `${import.meta.env.BASE_URL}debug-gym/df-1.2.1/${name}.png`;

function InCanvas({ input }: { input: ChartAssemblyInput }) {
  // The compile's warnings: what a host reads to give the chart more room.
  const listed = useMemo(() => {
    try {
      const warnings: ChartWarning[] = (assembleVegaLite(input) as any)._warnings ?? [];
      return warnings.filter((warning) => warning.code === 'overflow' || warning.code === 'color-folded');
    } catch { return []; }
  }, [input]);
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ position: 'relative', width: CANVAS.width, height: CANVAS.height, outline: `1px dashed ${siteTheme.border}`, overflow: 'hidden', background: '#fff' }}>
        <FlintView spec={input} renderer="svg" compact width={CANVAS.width} height={CANVAS.height} fit="scale-down" />
      </div>
      <div style={{ marginTop: 6, fontSize: 11, color: siteTheme.textMuted }}>dashed: the {CANVAS.width} × {CANVAS.height} canvas; a larger chart is scaled down into it, as a host card does</div>
      {listed.length ? (
        <pre style={{ margin: '6px 0 0', fontSize: 11, lineHeight: 1.4, whiteSpace: 'pre-wrap', color: siteTheme.text, background: siteTheme.surface, padding: 8, borderRadius: 6 }}>
          {listed.map((warning) => JSON.stringify(warning, null, 1).replace(/\n\s*/g, ' ')).join('\n')}
        </pre>
      ) : null}
    </div>
  );
}

function Pane({ label, tone, children }: { label: string; tone: string; children: ReactNode }) {
  return (
    <div style={{ width: CANVAS.width, flex: '0 0 auto' }}>
      <div style={{ fontSize: 11, fontWeight: 600, textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 6, color: tone }}>{label}</div>
      {children}
    </div>
  );
}

function Before({ name }: { name: string }) {
  return <img src={before(name)} alt={`${name} in Flint 1.2.1`} style={{ width: CANVAS.width, maxWidth: '100%', height: 'auto' }} />;
}

interface Case {
  id: string;
  title: string;
  status: EntryStatus;
  input: unknown;
  image: string;
  summary: ReactNode;
}

const CASES: Case[] = [
  {
    id: 'df-crowded-rows',
    title: 'Rows never closer than their names',
    status: 'fixed',
    input: keywordBars,
    image: 'keyword-bars-crowded',
    summary: <>43 keywords. 1.2.1 kept 39 rows 8 px apart under 11 px names, which overlapped. A banded y axis that names
      every band now takes no band thinner than a name&apos;s line (<code>nameStep</code>, 1.25 em of the drawn label size),
      the overflow budget uses the same floor, and the layout search lets the measured furniture set how many rows a cut
      axis keeps: 22 rows 14 px apart, “…21 items omitted”, and <code>needed.height</code> in the warning. Open: the cut
      keeps the first rows in sort order, so every negative bar is the part left out.</>,
  },
  {
    id: 'df-dropped-panels',
    title: 'Dropped panels said on the chart; ruled bins; one-axis deck',
    status: 'open',
    input: smallMultiples,
    image: 'small-multiples-dropped',
    summary: <>21 panels, 15 drawn. Now the foot says “6 more panels not shown” and the warning carries
      <code>total</code>, <code>shown</code> and <code>needed.height</code>; bins centred at 1.124 … 3.875 are ruled at
      round values (1 · 2 · 3 · 4), not ticked at three of them; the deck names one axis (“count”), not “X: …; Y: …”.
      Open: the grid still draws 956 × 587 in its 600 × 450 canvas.</>,
  },
  {
    id: 'df-header-lines',
    title: 'Panel names on a second line, where it pays',
    status: 'open',
    input: smallMultiples,
    image: 'small-multiples-dropped',
    summary: <>A name wider than its panel may break onto a second line (<code>facets.header.lines</code>, default 2;
      a chart&apos;s own cap in <code>chartProperties.facetLabelLines</code>, 1 never wraps). Whether the grid takes it is a
      cost over every name: the share of text the cuts lose, a small charge per wrapped name, and the height a line takes
      from every row of panels. Here 17 of 21 names are cut on one line, so every row takes a second; one long name among
      many stays cut on one.</>,
  },
  {
    id: 'df-strip-key',
    title: 'Strip plot: ticks on a round step, the scale a bound',
    status: 'open',
    input: stripPlot,
    image: 'strip-legend-crowds-plot',
    summary: <>The ticks read 1 · 3 · 5 · 7 · 9 because every integer of the stated [1, 10] was ticked and Vega thinned
      them from 1. The measured ruler now rules intrinsic-domain axes, and a stated scale bounds the axis rather than
      framing it (it snaps to a bound only where the data nears it), with no zero on a scale that starts above 0:
      1 · 2 · 3 · 4 over data in 1–4. (The [1, 10] itself is a wrong guess by DF&apos;s inference, fixed there.) Open: the key
      still takes the canvas and leaves the strip a sliver; “Others (10)” is not in <code>_warnings</code>.</>,
  },
  {
    id: 'df-long-names',
    title: 'Long names (phone number + Chinese name) at the left edge',
    status: 'open',
    input: longNames,
    image: 'long-names-built',
    summary: <>Built to the report (DF did not capture it): 15 names <code>&quot;18000195062\n成都市…（客户）&quot;</code>, ¥ amounts, value
      labels. Not reproduced: with the browser&apos;s measure the names truncate on the right and none is clipped. The
      <code>\n</code> never broke a line — Vega draws one string as one line. Open: take <code>\n</code> as a line break, and
      check the real DF input.</>,
  },
  {
    id: 'df-rating-bars',
    title: 'Average rating by area: names cut with room to spare',
    status: 'check',
    input: ratingBars,
    image: 'long-names-bars',
    summary: <>The capture named “long-names-bars”: 21 areas, values 2.07–2.33. Names cut at about 14 characters while the bars
      use under half the width. To look at with issue 4.</>,
  },
];

export function DfLayoutGym() {
  return (
    <GymGroup title="Data Formulator layout cases" note="Captured from DF on Flint 1.2.1: datawrapper, base 400 × 300, canvas 600 × 450. After draws live from source.">
      {CASES.map((item) => (
        <GymEntry key={item.id} id={item.id} title={item.title} status={item.status} date="2026-12-15" summary={item.summary}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
            <Pane label="After" tone="#1a7f37"><InCanvas input={item.input as ChartAssemblyInput} /></Pane>
            <Pane label="Flint 1.2.1" tone={siteTheme.textMuted}><Before name={item.image} /></Pane>
          </div>
        </GymEntry>
      ))}
    </GymGroup>
  );
}

import type { ReactNode } from 'react';
import { TEST_GENERATORS } from 'flint-chart/test-data';
import { FlintView } from '../components/FlintView';
import { ScaleToFit } from '../components/ScaleToFit';
import { testCaseToAssemblyInput } from '../shared/test-case-utils';
import { siteTheme } from '../shared/theme';
import { BeforeAfter, GymEntry } from './GymEntry';

const HOURS = Array.from({ length: 24 }, (_, hour) => ({
  Time: `2020-01-15T${String(hour).padStart(2, '0')}:00:00`,
  Visits: 120 + Math.round(80 * Math.sin((hour / 24) * Math.PI * 2 - 1.2) + 40 * Math.sin(hour)),
}));

const hourlyBars = {
  data: { values: HOURS },
  semantic_types: { Time: 'DateTime', Visits: 'Quantity' },
  chart_spec: { chartType: 'Bar Chart', encodings: { x: 'Time', y: 'Visits' }, title: 'Visits by hour, 15 January 2020', canvasSize: { width: 460, height: 260 } },
};

const heatmapCase = (generator: string, pattern: RegExp) => {
  const found = TEST_GENERATORS[generator]?.().find((tc) => pattern.test(tc.title));
  if (!found) return null;
  const input = testCaseToAssemblyInput(found, { width: 460, height: 260 });
  return { ...input, chart_spec: { ...input.chart_spec, title: found.title } };
};
const irregularHeatmap = heatmapCase('Heatmap', /80.5/);
const monthlyHeatmap = heatmapCase('Omni: Heatmap', /Heatmap/);

// The theme lab's "Shipments over time": 24 dates about 45 days apart, on a bar chart.
const shipmentsCase = TEST_GENERATORS['Bar Chart']?.()[9];
const shipments = shipmentsCase ? (() => {
  const input = testCaseToAssemblyInput(shipmentsCase, { width: 460, height: 260 });
  return { ...input, chart_spec: { ...input.chart_spec, title: 'Shipments over time', subtitle: 'Units, 2020–2022' } };
})() : null;
const shipmentsBefore = shipments
  ? { ...shipments, chart_spec: { ...shipments.chart_spec, chartProperties: { ...(shipments.chart_spec as any).chartProperties, xAxisType: 'nominal' } } }
  : null;
const shipmentDates = shipmentsCase ? [...new Set(shipmentsCase.data.map((row) => String(row[Object.keys(row).find((k) => /date/i.test(k)) ?? ''])))].slice(0, 6) : [];

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const offset = -new Date('2020-01-15T00:00:00').getTimezoneOffset() / 60;

function Figure({ caption, children }: { caption?: string; children: ReactNode }) {
  return (
    <figure style={{ margin: 0, minWidth: 0 }}>
      {caption ? <figcaption style={{ fontSize: 12, color: siteTheme.textMuted, marginBottom: 6 }}>{caption}</figcaption> : null}
      <ScaleToFit adaptiveHeight height={360} minHeight={160} padding={0}>{children}</ScaleToFit>
    </figure>
  );
}

const missing = <p style={{ fontSize: 12, color: '#b42318' }}>Test case not found.</p>;

/** What the 1.1 release check found (15 Nov), drawn live by the current code. */
export function ReleaseBlockers() {
  return (
    <>
      <GymEntry
        id="dates-as-time"
        title="Bars over dates about 45 days apart stand on a time scale"
        status="decided"
        date="2026-11-15"
        summary={<>The theme lab&apos;s “Shipments over time”: 24 dates ({shipmentDates.slice(0, 3).join(', ')}, …). Dates that keep
          about one step apart are a run of time, so each bar stands at its date under readable labels. Eight or fewer dates
          on a bar chart are still one band each.</>}
      >
        <BeforeAfter
          after={shipments ? <Figure><FlintView spec={shipments as never} renderer="svg" /></Figure> : missing}
          before={shipmentsBefore ? <Figure><FlintView spec={shipmentsBefore as never} renderer="svg" /></Figure> : missing}
          beforeLabel="Before · one band per date"
        />
      </GymEntry>

      <GymEntry
        id="wall-clock-times"
        title="Times of day keep their wall-clock hour outside UTC"
        status="fixed"
        date="2026-11-15"
        summary={<>Hours from 00:00 to 23:00 on 15 January, written without a zone, label the first bar <b>Jan 15, 12 AM</b> in
          any time zone (this browser: <code>{zone}</code>, UTC{offset >= 0 ? '+' : ''}{offset}). Before, they were read as UTC
          and shifted: in Pacific time the axis started at Jan 14, 4 PM.</>}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 14 }}>
          <Figure caption="Hourly bars, wall-clock times with no zone">
            <FlintView spec={hourlyBars as never} renderer="svg" showWarnings />
          </Figure>
          <figure style={{ margin: 0, minWidth: 0 }}>
            <figcaption style={{ fontSize: 12, color: siteTheme.textMuted, marginBottom: 6 }}>The rows as written</figcaption>
            <pre style={{ margin: 0, fontSize: 11.5, lineHeight: 1.5, background: siteTheme.bg, padding: 10, borderRadius: 6, maxHeight: 280, overflow: 'auto' }}>
              {HOURS.slice(0, 6).map((row) => JSON.stringify(row)).join('\n')}{'\n'}…{'\n'}{JSON.stringify(HOURS[23])}
            </pre>
          </figure>
        </div>
      </GymEntry>

      <GymEntry
        id="heatmap-time-cells"
        title="Heatmap cells over irregular dates tile the row"
        status="fixed"
        date="2026-11-15"
        summary={<>Each date stands for the period it repeats at (its month, an exact step, or until the next date), so cells
          13 or 14 days apart no longer draw as one-day slivers. The x title no longer shows the internal end field
          (“Date, __cell_x_end”). More cases in Layout → Heatmaps.</>}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 420px), 1fr))', gap: 14 }}>
          <Figure caption="Dates 13 or 14 days apart (80 × 5)">
            {irregularHeatmap ? <FlintView spec={irregularHeatmap as never} renderer="svg" /> : missing}
          </Figure>
          <Figure caption="One row a month">
            {monthlyHeatmap ? <FlintView spec={monthlyHeatmap as never} renderer="svg" /> : missing}
          </Figure>
        </div>
      </GymEntry>
    </>
  );
}

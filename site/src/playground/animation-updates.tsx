import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { ChartAssemblyInput } from 'flint-chart';
import { mountChart, type ChartState, type ChartUpdate, type InteractiveChartSurface } from 'flint-chart/interactive';
import { Artifact, Process } from './AnimationArchitectureIllustration';
import { where, type Renderer } from './animation-case';
import './architecture-illustrations.css';

const WIDTH = 1560;
const HEIGHT = 540;
const TOP = 150;
const BOTTOM = 430;
const MIDDLE = (TOP + BOTTOM) / 2;

/** How a change reaches the chart: held by the runtime, then drawn in place or handed to a chart built again. */
export function UpdateFlow() {
  const id = useId().replace(/:/g, '');
  const arrow = `${id}-arrow`;
  const flow = (d: string, dashed = false) => (
    <path d={d} className={dashed ? 'iai-flow iai-flow-dashed' : 'iai-flow'} markerEnd={`url(#${arrow})`} />
  );
  const line = (d: string) => <path d={d} className="iai-flow" />;
  return (
    <div className="architecture-page">
      <figure className="iai-figure">
        <div className="iai-stage">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            role="img"
            aria-label="An update is held by the runtime, which plans again for the rows the held updates show. The same build updates in place; another build is mounted by the surface, takes the held updates in order, and replaces the old chart"
          >
            <defs>
              <marker id={arrow} viewBox="0 0 8 10" refX="7" refY="5" markerWidth="8" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto">
                <path d="M1 1L7 5L1 9" className="iai-arrow-head" />
              </marker>
            </defs>

            <g className="iai-boundary">
              <path d={`M282 ${TOP - 74}H1108V${TOP + 74}H282Z`} />
              <text x="300" y={TOP - 84}>runtime</text>
            </g>
            <g className="iai-boundary">
              <path d={`M532 ${BOTTOM - 74}H1358V${BOTTOM + 74}H532Z`} />
              <text x="550" y={BOTTOM + 96}>surface</text>
            </g>

            <Artifact x={20} y={TOP - 48} width={240} height={96} title="An update" lines={[{ text: 'applyUpdate, clearUpdate,' }, { text: 'setUpdates, a gesture, a filter' }]} />
            <Artifact x={20} y={MIDDLE - 36} width={240} height={72} title="A new room" lines={[{ text: 'relayout: the host resized' }]} />
            <Artifact x={20} y={BOTTOM - 36} width={240} height={72} title="A new spec" lines={[{ text: 'setInput: another chart' }]} />

            {flow(`M260 ${TOP}H300`)}
            <Process x={300} y={TOP - 48} width={210} height={96} title="Hold it" lines={['every committed update,', 'in the order they came']} />
            {flow(`M510 ${TOP}H550`)}
            <Process x={550} y={TOP - 58} width={250} height={116} title="Still the same build?" lines={['plan again for the rows', 'the held updates show,', 'compare the structure']} />
            {flow(`M260 ${MIDDLE}H610V${TOP + 58}`)}

            {flow(`M800 ${TOP}H840`)}
            <text x="808" y={TOP - 12} className="iai-flow-label">yes</text>
            <Process x={840} y={TOP - 48} width={250} height={96} title="Update in place" qualifier="(one chart)" lines={['rows, sizes and scales move,', 'held updates apply again']} />

            {flow(`M720 ${TOP + 58}V${BOTTOM - 48}`)}
            <text x="732" y={TOP + 96} className="iai-flow-label">no</text>
            {flow(`M260 ${BOTTOM}H550`)}
            <Process x={550} y={BOTTOM - 48} width={250} height={96} title="Build again" qualifier="(a new chart)" lines={['mount the same input', 'for those rows']} />
            {flow(`M800 ${BOTTOM}H840`)}
            <Artifact
              x={840}
              y={BOTTOM - 60}
              width={250}
              height={120}
              title="Hand over, in order"
              lines={[{ text: '- host updates' }, { text: '- filters, over the rows' }, { text: "- reader's selection, zoom" }]}
            />
            {flow(`M1090 ${BOTTOM}H1130`)}
            <Process x={1130} y={BOTTOM - 48} width={210} height={96} title="Swap" lines={['the old chart fades or', 'morphs into the new']} />

            <Artifact
              x={840}
              y={MIDDLE - 54}
              width={250}
              height={100}
              title="Zoom after new rows"
              lines={[{ text: 'kept while it fits the new range,' }, { text: 'released when it does not', key: true }]}
            />
            {flow(`M965 ${MIDDLE - 54}V${TOP + 48}`, true)}
            {flow(`M965 ${MIDDLE + 46}V${BOTTOM - 60}`, true)}

            {line(`M1090 ${TOP}H1360`)}
            {line(`M1340 ${BOTTOM}H1360`)}
            {line(`M1360 ${TOP}V${BOTTOM}`)}
            {flow(`M1360 ${MIDDLE}H1380`)}
            <Artifact x={1380} y={MIDDLE - 48} width={160} height={96} title="Chart at rest" lines={[{ text: 'getState reports it' }]} centred />
          </svg>
        </div>
        <figcaption style={{ maxWidth: 960, margin: '14px auto 0', fontSize: 13, lineHeight: 1.6 }}>
          Only rows can ask for another build: a note, an emphasis, an order or a zoom always applies in place, and is
          handed over like the rest when rows build the chart again. A new spec is always another chart. A resize the
          mounted chart cannot take returns <code>false</code> from <code>relayout</code>, and the host mounts again.
        </figcaption>
      </figure>
    </div>
  );
}

const NATIONS: readonly (readonly [string, string, number, number])[] = [
  ['India', 'Asia', 12, 0.07], ['Vietnam', 'Asia', 8, 0.085], ['Japan', 'Asia', 40, 0.002],
  ['Poland', 'Europe', 18, 0.045], ['Spain', 'Europe', 30, 0.015], ['Chile', 'Americas', 22, 0.03], ['Peru', 'Americas', 9, 0.04],
];
const YEARS = [2000, 2008, 2016, 2024] as const;
type Row = { Year: number; Country: string; Region: string; Output: number };
const ALL: Row[] = YEARS.flatMap((Year) => NATIONS.map(([Country, Region, base, growth]) =>
  ({ Year, Country, Region, Output: Math.round(base * (1 + growth) ** (Year - 2000)) })));
const yearRows = (year: number): Row[] => ALL.filter((row) => row.Year === year);
const LOW: Row[] = yearRows(2000).map((row) => ({ ...row, Output: Math.round(row.Output / 4) }));
const HALVED: Row[] = ALL.map((row) => ({ ...row, Output: Math.round(row.Output / 2) }));
const RECENT: Row[] = ALL.filter((row) => row.Year >= 2016);
const THREE: Row[] = yearRows(2024).filter((row) => ['Japan', 'India', 'Poland'].includes(row.Country));
const FOURTEEN: Row[] = [...yearRows(2008), ...yearRows(2008).map((row) => ({ ...row, Country: `${row.Country} B`, Output: Math.round(row.Output * 0.6) }))];
const MILLIONS: Row[] = yearRows(2024).map((row) => ({ ...row, Output: row.Output * 1e6 }));

const signature = (rows: readonly Row[]) => rows.map((row) => row.Output).join(',');
const KNOWN: readonly (readonly [string, string])[] = [
  [signature(ALL), 'all four years'],
  ...YEARS.map((year) => [signature(yearRows(year)), `${year}`] as const),
  [signature(LOW), 'low rows'],
  ...YEARS.map((year) => [signature(HALVED.filter((row) => row.Year === year)), `${year}, halved`] as const),
  [signature(THREE), 'three countries'],
  [signature(FOURTEEN), 'fourteen countries'],
  [signature(MILLIONS), '2024 ×1,000,000'],
];

const spec = (interactions: readonly Record<string, unknown>[], values: readonly Row[] = ALL, chartType = 'Bar Chart'): ChartAssemblyInput => ({
  data: { values },
  semantic_types: { Year: 'Year', Country: 'Country', Region: 'Category', Output: 'Amount' },
  chart_spec: { chartType, title: 'Output', encodings: { x: 'Country', y: 'Output', color: 'Region' }, baseSize: { width: 340, height: 210 } },
  theme_spec: 'economist',
  interaction_spec: { interactions },
} as unknown as ChartAssemblyInput);

const hostRows = (rows: readonly Row[]): ChartUpdate => ({ id: 'host-rows', ops: [{ op: 'set-data', source: 'main', value: { rows } }] } as unknown as ChartUpdate);

interface Readout {
  path: 'in place' | 'built again' | null;
  action: string;
  builds: number;
  rows: string;
  facts: readonly string[];
}

const round = (value: unknown) => typeof value === 'number' ? Math.round(value * 10) / 10 : String(value);

function describe(state: ChartState | undefined, mount: HTMLElement | null): Pick<Readout, 'rows' | 'facts'> {
  const drawn = (state as (ChartState & { available?: readonly { value: Record<string, unknown> }[] }) | undefined)?.available ?? [];
  const available = drawn.map((element) => element.value.Output);
  const rows = KNOWN.find(([key]) => key === available.join(','))?.[1] ?? (available.length > FOURTEEN.length ? 'all four years' : `${available.length} marks`);
  const facts: string[] = [];
  if (state?.selected.length) facts.push(`${state.selected.length} emphasized`);
  const y = (state?.viewport as { y?: { start: unknown; end: unknown } } | undefined)?.y;
  if (y) facts.push(`y axis ${round(y.start)} to ${round(y.end)}`);
  if (state?.annotations?.length) facts.push(`${state.annotations.length} note${state.annotations.length > 1 ? 's' : ''}`);
  if (state?.categoryOrder?.length) facts.push(`order starts ${String(state.categoryOrder[0])}`);
  const year = (state?.filters?.Year as { in?: readonly unknown[] } | undefined)?.in;
  if (year) facts.push(`filter ${year.join(', ')}`);
  const width = mount?.querySelector('[data-flint-chart]')?.getBoundingClientRect().width;
  if (width) facts.push(`${Math.round(width)} px wide`);
  return { rows, facts };
}

type Run = (action: string, work: (surface: InteractiveChartSurface) => unknown) => void;

interface UpdateCaseProps {
  id: string;
  title: string;
  op: string;
  note: string;
  input: ChartAssemblyInput;
  steps: readonly (readonly [string, string])[];
  gaps?: readonly string[];
  availableSize?: { width: number; height: number };
  duration: number;
  renderer: Renderer;
  controls: (run: Run) => ReactNode;
}

function UpdateCase({ id, title, op, note, input, steps, gaps, availableSize, duration, renderer, controls }: UpdateCaseProps) {
  const ref = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<InteractiveChartSurface | null>(null);
  const seen = useRef(new WeakSet<Element>());
  const builds = useRef(0);
  const running = useRef(0);
  const [ready, setReady] = useState(false);
  const [readout, setReadout] = useState<Readout>({ path: null, action: 'mounted', builds: 0, rows: '', facts: [] });

  const count = useCallback(() => {
    let fresh = false;
    for (const element of ref.current?.querySelectorAll('[data-flint-chart]') ?? []) {
      if (seen.current.has(element)) continue;
      seen.current.add(element);
      builds.current += 1;
      fresh = true;
    }
    return fresh;
  }, []);
  const report = useCallback((next: Partial<Pick<Readout, 'path' | 'action'>>) => {
    setReadout((last) => ({ ...last, ...next, builds: builds.current, ...describe(surfaceRef.current?.getState(), ref.current) }));
  }, []);

  useEffect(() => {
    const mount = ref.current;
    if (!mount) return;
    const surface = mountChart(mount, input, { backend: 'vegalite', renderer, transition: { duration }, ...(availableSize ? { availableSize } : {}) });
    let live = true;
    builds.current = 0;
    const observer = new MutationObserver(() => {
      if (count() && !running.current && live) report({ path: 'built again' });
    });
    observer.observe(mount, { childList: true, subtree: true });
    const unsubscribe = surface.onChange((change) => {
      if (running.current || !surfaceRef.current || change.phase !== 'commit' || !change.changed.length) return;
      const before = builds.current;
      const action = `reader · ${change.changed.join(', ') || 'no change'}`;
      window.setTimeout(() => {
        if (!live || running.current) return;
        count();
        report({ action, path: builds.current > before ? 'built again' : 'in place' });
      }, duration + 80);
    });
    void surface.ready.then(() => {
      if (!live) return;
      surfaceRef.current = surface;
      (window as unknown as { flintUpdates?: Record<string, InteractiveChartSurface> }).flintUpdates = {
        ...(window as unknown as { flintUpdates?: Record<string, InteractiveChartSurface> }).flintUpdates,
        [id]: surface,
      };
      count();
      setReady(true);
      report({ path: null, action: 'mounted' });
    });
    return () => {
      live = false;
      observer.disconnect();
      unsubscribe();
      surfaceRef.current = null;
      setReady(false);
      surface.destroy();
    };
  }, [id, input, renderer, duration, availableSize, count, report]);

  const run: Run = (action, work) => {
    const surface = surfaceRef.current;
    if (!surface) return;
    void (async () => {
      running.current += 1;
      const before = builds.current;
      try {
        await work(surface);
      } finally {
        await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
        running.current -= 1;
        count();
        report({ action, path: builds.current > before ? 'built again' : 'in place' });
      }
    })();
  };

  return (
    <article className="cf-probe ua-case" data-case={id}>
      <header className="cf-probe-header">
        <div>
          <h2>{title}</h2>
          <p>{note}</p>
          <code className="ua-op">{op}</code>
        </div>
      </header>
      <ol className="uu-steps">
        {steps.map(([action, expected], at) => <li key={at}><span>{action}</span><em>{expected}</em></li>)}
      </ol>
      {gaps?.map((gap) => <p key={gap} className="uu-gap"><strong>Known gap</strong> {gap}</p>)}
      <div className="cf-stage ua-stage">
        <div ref={ref} className="ua-mount" />
      </div>
      <div className="ua-controls">{ready ? controls(run) : <span className="ua-wait">Mounting…</span>}</div>
      <p className="uu-readout" aria-live="polite">
        <span className="uu-path" data-path={readout.path ?? 'none'}>{readout.path ?? 'at rest'}</span>
        <span>{readout.action}</span>
        <span>build {readout.builds}</span>
        <span>shows {readout.rows}</span>
        {readout.facts.map((fact) => <span key={fact}>{fact}</span>)}
      </p>
    </article>
  );
}

function Group({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <>
      <div className="ov-section-heading lp-group-heading ua-section-heading">
        <span>{title}</span>
      </div>
      <p className="ua-section-note">{note}</p>
      <div className="cf-grid">{children}</div>
    </>
  );
}

const INPUTS = {
  gate: spec([{ type: 'click-highlight' }]),
  selection: spec([{ type: 'click-highlight' }]),
  zoom: spec([{ type: 'navigate' }]),
  filter: spec([{ type: 'filter-controls', options: { fields: [{ field: 'Year', widget: 'select', all: false }], initial: { Year: { in: [2008] } } } }]),
  held: spec([{ type: 'click-highlight' }, { type: 'drag-reorder' }], yearRows(2008)),
  room: spec([{ type: 'click-highlight' }, { type: 'filter-controls', options: { fields: [{ field: 'Year', widget: 'select', all: false }], initial: { Year: { in: [2008] } } } }]),
  retype: spec([{ type: 'click-highlight' }]),
};
const LOLLIPOP = spec([{ type: 'click-highlight' }], ALL, 'Lollipop Chart');
const ROOM = { width: 420, height: 320 };

const rowButtons = (run: Run, entries: readonly (readonly [string, readonly Row[]])[]) => entries.map(([label, rows]) => (
  <button key={label} type="button" onClick={() => run(`host rows · ${label}`, (surface) => surface.applyUpdate(hostRows(rows)))}>{label}</button>
));
const clearRows = (run: Run) => (
  <button type="button" onClick={() => run('clear host rows', (surface) => surface.clearUpdate('host-rows'))}>Clear rows</button>
);
const zoomTo = (run: Run, label: string, y: readonly [number, number] | null) => (
  <button
    type="button"
    onClick={() => run(label, (surface) => surface.applyUpdate({ id: 'navigate', ops: [{ op: 'set-viewport', axes: 'y', value: y ? { y } : {} }] } as unknown as ChartUpdate))}
  >{label}</button>
);

/** One card per case of an update: which ones the chart takes in place, which build it again, and what the new chart keeps. */
export function UpdateCases({ duration, renderer }: { duration: number; renderer: Renderer }) {
  const shared = { duration, renderer };
  return (
    <>
      <Group title="The gate · rows decide" note="The chart is built for the rows it shows. Rows of the same shape draw in place; rows of another shape build the chart again. The readout under each chart says which path the last change took, and counts the builds.">
        <UpdateCase
          id="gate"
          title="Rows it fits, rows it does not"
          op="applyUpdate · clearUpdate · setUpdates"
          note="The chart mounts with all four years stacked per country. A year of rows, or fourteen countries, is the same shape, so it draws in place; values a million times larger change the axis, another shape."
          input={INPUTS.gate}
          steps={[
            ['2000, 2008, 2016, 2024', 'in place'],
            ['Fourteen countries', 'in place'],
            ['×1,000,000', 'built again'],
            ['Clear rows', 'built again, back to four years'],
            ['Only 2016, then No updates', 'in place each time'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              {rowButtons(run, [...YEARS.map((year) => [`${year}`, yearRows(year)] as const), ['Fourteen countries', FOURTEEN] as const, ['×1,000,000', MILLIONS] as const])}
              {clearRows(run)}
              <button type="button" onClick={() => run('setUpdates · 2016 rows', (surface) => surface.setUpdates([hostRows(yearRows(2016))]))}>Only 2016</button>
              <button type="button" onClick={() => run('setUpdates · none', (surface) => surface.setUpdates([]))}>No updates</button>
            </>
          )}
        />
        <UpdateCase
          id="filter"
          title="The host's rows under a filter"
          op="dispatch · set-data · filter controls"
          note="A host that wants another year of the same data moves the filter, as a reader would. Rows the host sends are new data: the filter narrows them, and its options follow the values they hold."
          input={INPUTS.filter}
          steps={[
            ['Show 2024', 'in place, the filter moves to 2024'],
            ['Halved rows', 'in place, shows 2024 halved'],
            ['Pick 2008 in the filter', 'in place, shows 2008 halved'],
            ['Two years only', 'the filter offers 2016 and 2024, and moves to 2016'],
            ['Clear rows', 'the filter offers four years again, shows 2016'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              <button
                type="button"
                onClick={() => run('dispatch · filter 2024', (surface) => {
                  const filter = surface.interactions?.find((interaction) => 'filterControls' in interaction);
                  return filter && surface.dispatch(filter.id, { filters: { Year: { in: [2024] } } });
                })}
              >Show 2024</button>
              {rowButtons(run, [['Halved rows', HALVED], ['Two years only', RECENT]])}
              {clearRows(run)}
            </>
          )}
        />
      </Group>

      <Group title="What the new chart keeps" note="A chart built again takes every update the old one held, in the order they came: the host's and the reader's, with the filters narrowing the rows. Only rows can cause the build; everything else rides along.">
        <UpdateCase
          id="selection"
          title="The reader's selection"
          op="click-highlight · set-data"
          note="Click a bar first. The emphasis is the reader's: it survives the chart being built again under it, and the host replacing its own updates."
          input={INPUTS.selection}
          steps={[
            ['Click a bar, then 2000', 'in place, still emphasized'],
            ['2008', 'in place, the emphasis follows its country'],
            ['×1,000,000', 'built again, still emphasized'],
            ['Clear rows', 'built again, still emphasized'],
            ['Only 2016', 'in place, still emphasized'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              {rowButtons(run, [['2000', yearRows(2000)], ['2008', yearRows(2008)], ['×1,000,000', MILLIONS]])}
              {clearRows(run)}
              <button type="button" onClick={() => run('setUpdates · 2016 rows', (surface) => surface.setUpdates([hostRows(yearRows(2016))]))}>Only 2016</button>
            </>
          )}
        />
        <UpdateCase
          id="held"
          title="A note, an emphasis and an order"
          op="set-annotation · set-style · set-order · set-data"
          note="None of these can cause a build. Hold all three, then change the rows: they apply again in place, and on the chart built again."
          input={INPUTS.held}
          steps={[
            ['Hold all three', 'in place'],
            ['2016', 'in place, all three kept'],
            ['Three countries', 'in place, all three kept'],
            ['Fourteen countries', 'in place, all three kept'],
            ['×1,000,000', 'built again, all three kept'],
            ['Clear rows', 'built again, all three kept'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              <button
                type="button"
                onClick={() => run('hold note, emphasis, order', async (surface) => {
                  await surface.applyUpdate({ id: 'order', ops: [{ op: 'set-order', scope: 'category', field: 'Country', values: ['Japan', 'Spain', 'Chile', 'Poland', 'India', 'Peru', 'Vietnam'] }] } as unknown as ChartUpdate);
                  await surface.applyUpdate({ id: 'emphasis', ops: [{ op: 'set-style', targets: [where('Country', ['Japan'])], value: { state: 'emphasized', mutedOpacity: 0.3 } }] } as unknown as ChartUpdate);
                  await surface.applyUpdate({ id: 'note', ops: [{ op: 'set-annotation', target: { select: { key: { Country: 'Japan' } } }, value: { text: 'Japan' } }] } as unknown as ChartUpdate);
                })}
              >Hold all three</button>
              {rowButtons(run, [['2016', yearRows(2016)], ['Three countries', THREE], ['Fourteen countries', FOURTEEN], ['×1,000,000', MILLIONS]])}
              {clearRows(run)}
              <button type="button" onClick={() => run('release note, emphasis, order', async (surface) => { for (const held of ['note', 'emphasis', 'order']) await surface.clearUpdate(held); })}>Release</button>
            </>
          )}
        />
        <UpdateCase
          id="zoom"
          title="A zoom, kept or released"
          op="navigate · set-viewport · set-data"
          note="Scroll over the plot to zoom the value axis, or use the buttons. A window on the value axis frames the values it was chosen on: new rows keep it only while every bar they share keeps its value, as rows streaming in do; new values for the same bars release it."
          input={INPUTS.zoom}
          steps={[
            ['2024, Zoom 20 to 40, then 2016', 'in place, zoom released: new values'],
            ['2024, Zoom 40 to 65, then 2016', 'in place, zoom released'],
            ['2024, Zoom 20 to 40, then Low rows', 'in place, zoom released'],
            ['2024, Zoom 20 to 40, Clear rows', 'in place, zoom kept: the 2024 rows continue'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              {rowButtons(run, [['2024', yearRows(2024)], ['2016', yearRows(2016)], ['Low rows', LOW]])}
              {clearRows(run)}
              {zoomTo(run, 'Zoom 20 to 40', [20, 40])}
              {zoomTo(run, 'Zoom 40 to 65', [40, 65])}
              {zoomTo(run, 'Whole axis', null)}
            </>
          )}
        />
      </Group>

      <Group title="A new room, a new spec" note="A resize goes through the same question as rows: the mounted chart takes the new room when the build is the same. A new spec is always another chart; it keeps the host's updates and lets the reader's go.">
        <UpdateCase
          id="room"
          title="A resize after a filtered mount"
          op="relayout"
          note="The chart is mounted for one year of rows in a 420 px room. Click a bar, then give it more room."
          input={INPUTS.room}
          availableSize={ROOM}
          steps={[
            ['Click a bar, then Wide', 'in place, wider, still emphasized'],
            ['Narrow', 'in place, back to the first width'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              <button type="button" onClick={() => run('relayout · 620 px', (surface) => surface.relayout({ width: 620, height: 320 }))}>Wide</button>
              <button type="button" onClick={() => run('relayout · 420 px', (surface) => surface.relayout(ROOM))}>Narrow</button>
            </>
          )}
        />
        <UpdateCase
          id="retype"
          title="A new spec"
          op="setInput"
          note="Bars become lollipops. What the host sent carries to the new chart, its rows included; a bar the reader clicked does not."
          input={INPUTS.retype}
          steps={[
            ['Emphasize Japan, then Lollipop', 'built again, still emphasized'],
            ['Clear, Bar, click a bar, then Lollipop', 'built again, the click is gone'],
            ['Bar, 2000, then Lollipop', 'built again, shows 2000'],
            ['Bar', 'built again, still shows 2000'],
          ]}
          {...shared}
          controls={(run) => (
            <>
              <button type="button" onClick={() => run('host emphasis · Japan', (surface) => surface.applyUpdate({ id: 'japan', ops: [{ op: 'set-style', targets: [where('Country', ['Japan'])], value: { state: 'emphasized', mutedOpacity: 0.3 } }] } as unknown as ChartUpdate))}>Emphasize Japan</button>
              {rowButtons(run, [['2000', yearRows(2000)]])}
              <button type="button" onClick={() => run('setInput · lollipop', (surface) => surface.setInput(LOLLIPOP))}>Lollipop</button>
              <button type="button" onClick={() => run('setInput · bar', (surface) => surface.setInput(INPUTS.retype))}>Bar</button>
              <button type="button" onClick={() => run('clear host updates', (surface) => surface.setUpdates([]))}>Clear</button>
            </>
          )}
        />
      </Group>
    </>
  );
}
